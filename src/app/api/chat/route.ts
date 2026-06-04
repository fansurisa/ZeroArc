import { NextRequest } from "next/server";
import db from "@/lib/db";
import { deepseekChat, ChatMessage } from "@/lib/deepseek";
import { buildSystemPrompt } from "@/lib/memory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const { conversationId, message, model, meta } = await req.json();
  let convId: number = Number(conversationId) || 0;
  const text = String(message || "").trim();

  if (!text) {
    return new Response("Missing message", { status: 400 });
  }

  const now = Date.now();

  // Create the conversation on first message if it doesn't exist yet.
  if (!convId) {
    const title = text.length > 50 ? text.slice(0, 50) + "…" : text;
    const info = db
      .prepare(
        "INSERT INTO conversations (title, created_at, updated_at) VALUES (?, ?, ?)",
      )
      .run(title, now, now);
    convId = Number(info.lastInsertRowid);
  }

  // Save the user's message.
  db.prepare(
    "INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)",
  ).run(convId, "user", text, now);

  // Auto-title the conversation from the first user message.
  const conv = db
    .prepare("SELECT title FROM conversations WHERE id = ?")
    .get(convId) as { title: string } | undefined;
  if (conv && conv.title === "New chat") {
    const title = text.length > 50 ? text.slice(0, 50) + "…" : text;
    db.prepare("UPDATE conversations SET title = ? WHERE id = ?").run(
      title,
      convId,
    );
  }

  // Build the full message list: system prompt (with memory) + conversation history.
  const history = db
    .prepare(
      "SELECT role, content FROM messages WHERE conversation_id = ? AND role IN ('user','assistant') ORDER BY id ASC",
    )
    .all(convId) as { role: "user" | "assistant"; content: string }[];

  const messages: ChatMessage[] = [
    { role: "system", content: buildSystemPrompt() },
    ...history,
  ];

  let upstream: Response;
  try {
    upstream = await deepseekChat({ messages, model, stream: true });
  } catch (e: any) {
    const msg =
      e?.message === "NO_API_KEY"
        ? "No API key saved. Open Settings first."
        : String(e);
    return new Response(msg, { status: 400 });
  }

  if (!upstream.ok || !upstream.body) {
    const errText = await upstream.text().catch(() => "");
    return new Response(
      `DeepSeek error ${upstream.status}: ${errText.slice(0, 300)}`,
      {
        status: 502,
      },
    );
  }

  // Re-stream DeepSeek's SSE as plain text tokens, and save the full reply at the end.
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let full = "";

  const stream = new ReadableStream({
    async start(controller) {
      const reader = upstream.body!.getReader();
      let buffer = "";
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split("\n");
          buffer = lines.pop() || ""; // keep last partial line

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const data = trimmed.slice(5).trim();
            if (data === "[DONE]") continue;
            try {
              const json = JSON.parse(data);
              const token = json?.choices?.[0]?.delta?.content;
              if (token) {
                full += token;
                controller.enqueue(encoder.encode(token));
              }
            } catch {
              // ignore keep-alive / partial fragments
            }
          }
        }
      } catch (e) {
        controller.enqueue(encoder.encode(`\n\n[stream error: ${String(e)}]`));
      } finally {
        // Persist the assistant reply + bump the conversation timestamp.
        if (full.trim()) {
          db.prepare(
            "INSERT INTO messages (conversation_id, role, content, meta, created_at) VALUES (?, ?, ?, ?, ?)",
          ).run(convId, "assistant", full, meta ? JSON.stringify(meta) : null, Date.now());
        }
        db.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").run(
          Date.now(),
          convId,
        );
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache",
      "X-Conversation-Id": String(convId),
    },
  });
}
