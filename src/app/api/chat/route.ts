import { NextRequest } from "next/server";
import db from "@/lib/db";
import { deepseekChat, ChatMessage } from "@/lib/deepseek";
import { buildSystemPrompt } from "@/lib/memory";
import {
  getModelLabel,
  isValidModel,
  findModel,
  DEFAULT_MODEL,
  logModelSelection,
} from "@/lib/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const {
    conversationId,
    message,
    model: rawModel,
    replyContext,
    thinking,
    reportNotes,
  } = await req.json();
  let convId: number = Number(conversationId) || 0;
  const text = String(message || "").trim();

  // ── Model validation with fallback tracking ──────────────────────────
  let model: string;
  let fallbackReason: string | undefined;
  const requestedModelId: string | undefined =
    typeof rawModel === "string" && rawModel.trim()
      ? rawModel.trim()
      : undefined;

  if (requestedModelId && isValidModel(requestedModelId)) {
    model = requestedModelId;
  } else if (requestedModelId) {
    // Invalid model requested — fall back to default and record why
    model = DEFAULT_MODEL;
    fallbackReason = `Unknown model "${requestedModelId}" — using default "${DEFAULT_MODEL}".`;
  } else {
    model = DEFAULT_MODEL;
    fallbackReason = "No model specified — using default.";
  }

  logModelSelection("api/chat", model, thinking);
  if (fallbackReason && process.env.NODE_ENV === "development") {
    console.warn(`[models] api/chat fallback: ${fallbackReason}`);
  }

  if (!text) {
    return new Response("Missing message", { status: 400 });
  }

  const now = Date.now();
  const startTime = performance.now();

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

  // Build user message meta if there's replyContext
  const userMeta =
    replyContext && replyContext.originalMessageId
      ? JSON.stringify({ replyContext })
      : null;

  // Save the user's message.
  db.prepare(
    "INSERT INTO messages (conversation_id, role, content, meta, created_at) VALUES (?, ?, ?, ?, ?)",
  ).run(convId, "user", text, userMeta, now);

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
    ...history.map((m, i) => {
      // If this is the last user message and there's a replyContext,
      // inject the quoted text into the prompt so the AI understands
      // what specific text the user is referencing.
      if (
        replyContext?.selectedText &&
        replyContext?.originalMessageId &&
        m.role === "user" &&
        i === history.length - 1
      ) {
        return {
          role: "user" as const,
          content:
            `The user is replying to this specific text from your earlier response:\n` +
            `---\n${replyContext.selectedText}\n---\n\n` +
            `The user's follow-up message about that text:\n${m.content}`,
        };
      }
      return m;
    }),
  ];

  // Inject report context (Daily Notes data) before the last user message.
  // The report context is NOT saved to the database — it's ephemeral context
  // gathered client-side to help the AI generate a monthly report.
  if (reportNotes && typeof reportNotes === "string" && reportNotes.trim()) {
    messages.splice(messages.length - 1, 0, {
      role: "user",
      content: reportNotes.trim(),
    });
  }

  // Insert an empty assistant placeholder NOW so we can return its id in a
  // header (the row is filled in once streaming completes). Inserted after
  // history is built, so it never leaks into the prompt.
  const assistantMsgId = Number(
    db
      .prepare(
        "INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)",
      )
      .run(convId, "assistant", "", Date.now()).lastInsertRowid,
  );

  let upstream: Response;
  try {
    upstream = await deepseekChat({ messages, model, thinking, stream: true });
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
  let usage: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  } | null = null;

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
              // Capture token usage from DeepSeek (included in final chunk)
              if (json?.usage) {
                usage = json.usage;
              }
            } catch {
              // ignore keep-alive / partial fragments
            }
          }
        }
      } catch (e) {
        controller.enqueue(encoder.encode(`\n\n[stream error: ${String(e)}]`));
      } finally {
        // Build metadata for the assistant message
        const durationMs = Math.round(performance.now() - startTime);
        const modelLabel = getModelLabel(model);
        const modelInfo = findModel(model);
        const meta: Record<string, unknown> = {
          model: modelLabel,
          modelId: model,
          apiName: modelInfo?.apiName ?? model,
          thinking: thinking || false,
          costTier: modelInfo?.costTier ?? "unknown",
          durationMs,
          createdAt: Date.now(),
        };

        // Track fallback if it occurred
        if (fallbackReason) {
          meta.requestedModelId = requestedModelId ?? null;
          meta.usedModelId = model;
          meta.fallbackReason = fallbackReason;
        }

        if (usage?.total_tokens) {
          meta.tokens = usage.total_tokens;
          meta.promptTokens = usage.prompt_tokens;
          meta.completionTokens = usage.completion_tokens;
        } else {
          // Fallback: rough estimate based on character count
          meta.tokens = Math.ceil(full.length / 4);
          meta.estimated = true;
        }

        // Fill in the placeholder assistant row (or drop it if empty).
        if (full.trim()) {
          db.prepare(
            "UPDATE messages SET content = ?, meta = ? WHERE id = ?",
          ).run(full, JSON.stringify(meta), assistantMsgId);
        } else {
          db.prepare("DELETE FROM messages WHERE id = ?").run(assistantMsgId);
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
      "X-Message-Id": String(assistantMsgId),
    },
  });
}
