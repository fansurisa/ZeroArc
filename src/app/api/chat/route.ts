import { NextRequest } from "next/server";
import db from "@/lib/db";
import type { ChatMessage } from "@/lib/deepseek";
import { buildSystemPromptWithCalendar } from "@/lib/memory";
import {
  getModelLabel,
  isValidModel,
  findModel,
  DEFAULT_MODEL,
  logModelSelection,
  supportsVision,
} from "@/lib/models";
import type { ContentPart } from "@/lib/deepseek";
import {
  getProviderType,
  getDefaultModelForProvider,
} from "@/lib/ai/providers";
import { deepseekProvider } from "@/lib/ai/deepseek-provider";
import { ollamaProvider } from "@/lib/ai/ollama-provider";
import { mimoProvider } from "@/lib/ai/mimo-provider";
import { shouldUseWebSearch } from "@/lib/web-search/triggers";
import {
  webSearch,
  buildWebContext,
  buildWebMeta,
} from "@/lib/web-search/search";
import { getSetting } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getProvider() {
  const type = getProviderType();
  if (type === "ollama") return ollamaProvider;
  if (type === "mimo") return mimoProvider;
  return deepseekProvider;
}

export async function POST(req: NextRequest) {
  const {
    conversationId,
    message,
    model: rawModel,
    replyContext,
    thinking,
    reportNotes,
    provider: requestProvider,
    forceWeb,
    images: rawImages,
  } = await req.json();
  let convId: number = Number(conversationId) || 0;
  const text = String(message || "").trim();

  // Pasted/attached images (base64 data URLs). Only honoured for vision models.
  const images: string[] = Array.isArray(rawImages)
    ? rawImages.filter(
        (u: unknown): u is string =>
          typeof u === "string" && u.startsWith("data:image/"),
      )
    : [];

  // ── Provider selection ─────────────────────────────────────────────────
  const providerType = requestProvider
    ? requestProvider === "ollama"
      ? "ollama"
      : requestProvider === "mimo"
        ? "mimo"
        : "deepseek"
    : getProviderType();
  const provider =
    providerType === "ollama"
      ? ollamaProvider
      : providerType === "mimo"
        ? mimoProvider
        : deepseekProvider;
  const defaultModel = getDefaultModelForProvider();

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
    // Requested model may be an Ollama model not in the DeepSeek registry.
    // For Ollama, allow any model name through (it'll fail on use if invalid).
    if (providerType === "ollama") {
      model = requestedModelId;
    } else {
      model = defaultModel;
      fallbackReason = `Unknown model "${requestedModelId}" — using default "${defaultModel}".`;
    }
  } else {
    model = defaultModel;
    fallbackReason = "No model specified — using default.";
  }

  logModelSelection("api/chat", model, thinking);
  if (fallbackReason && process.env.NODE_ENV === "development") {
    console.warn(`[models] api/chat fallback: ${fallbackReason}`);
  }

  const modelTakesImages = images.length > 0 && supportsVision(model);

  if (!text && !modelTakesImages) {
    return new Response("Missing message", { status: 400 });
  }

  const now = Date.now();
  const startTime = performance.now();

  // Title falls back to a placeholder when the message is image-only.
  const titleFromText = text
    ? text.length > 50
      ? text.slice(0, 50) + "…"
      : text
    : "📷 Image";

  // Create the conversation on first message if it doesn't exist yet.
  if (!convId) {
    const title = titleFromText;
    const info = db
      .prepare(
        "INSERT INTO conversations (title, created_at, updated_at) VALUES (?, ?, ?)",
      )
      .run(title, now, now);
    convId = Number(info.lastInsertRowid);
  }

  // Build user message meta from replyContext and/or pasted images so both
  // survive a reload (images render as thumbnails in the user bubble).
  const userMetaObj: Record<string, unknown> = {};
  if (replyContext && replyContext.originalMessageId) {
    userMetaObj.replyContext = replyContext;
  }
  if (modelTakesImages) {
    userMetaObj.images = images;
  }
  const userMeta = Object.keys(userMetaObj).length
    ? JSON.stringify(userMetaObj)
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
    db.prepare("UPDATE conversations SET title = ? WHERE id = ?").run(
      titleFromText,
      convId,
    );
  }

  // ── Web search ──────────────────────────────────────────────────────────
  let webMeta: Record<string, unknown> | null = null;
  let webContext: string | undefined;
  const webDecision = shouldUseWebSearch(text, !!forceWeb);

  if (webDecision.useSearch) {
    const enabled = getSetting("web_search_enabled");
    if (enabled === "false") {
      // Web search is disabled globally; tell the LLM so it can inform the user
      webContext =
        "[Web search is disabled in Settings. Tell the user they can enable it in Settings → Web Search.]";
    } else {
      try {
        const maxResults = parseInt(
          getSetting("web_search_max_results") || "5",
          10,
        );
        const maxPages = parseInt(
          getSetting("web_search_max_pages") || "3",
          10,
        );
        const timeout = parseInt(getSetting("web_search_timeout") || "10", 10);
        const result = await webSearch({
          query: text,
          maxResults: maxResults || 5,
          maxPages: maxPages || 3,
          timeoutMs: (timeout || 10) * 1000,
        });
        webMeta = buildWebMeta(result) as unknown as Record<string, unknown>;
        if (result.results.length > 0 || result.pages.length > 0) {
          webContext = buildWebContext(result);
        } else if (result.error) {
          // Search ran but gave us nothing usable — inject a user-friendly failure note
          // (not the raw provider error)
          webContext = `[Web search attempted but returned no usable results. You can tell the user: "I couldn't retrieve live web results right now. Try a more specific query, for example 'Makan Bergizi Gratis Indonesia latest news'."]`;
        }
      } catch (err: any) {
        // Search failed entirely — log raw details server-side only.
        console.warn("[web-search] chat search failed", err);
        webContext = `[Web search unavailable. Tell the user: "I couldn't retrieve live web results right now. Try a more specific query, for example 'Makan Bergizi Gratis Indonesia latest news'."]`;
        webMeta = {
          webSearchUsed: true,
          query: text,
          error: "Web search unavailable",
        };
      }
    }
  }

  // Build the full message list: system prompt (with memory) + conversation history.
  const history = db
    .prepare(
      "SELECT role, content FROM messages WHERE conversation_id = ? AND role IN ('user','assistant') ORDER BY id ASC",
    )
    .all(convId) as { role: "user" | "assistant"; content: string }[];

  const messages: ChatMessage[] = [
    { role: "system", content: buildSystemPromptWithCalendar(webContext) },
    ...history.map((m, i) => {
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
  if (reportNotes && typeof reportNotes === "string" && reportNotes.trim()) {
    messages.splice(messages.length - 1, 0, {
      role: "user",
      content: reportNotes.trim(),
    });
  }

  // Attach pasted images to the current (last) user message as OpenAI-style
  // multimodal content. Only when the selected model supports vision.
  if (modelTakesImages) {
    const last = messages[messages.length - 1];
    if (last && last.role === "user") {
      const parts: ContentPart[] = [];
      const lastText = typeof last.content === "string" ? last.content : "";
      if (lastText.trim()) {
        parts.push({ type: "text", text: lastText });
      }
      for (const url of images) {
        parts.push({ type: "image_url", image_url: { url } });
      }
      last.content = parts;
    }
  }

  // Insert an empty assistant placeholder NOW so we can return its id.
  const assistantMsgId = Number(
    db
      .prepare(
        "INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)",
      )
      .run(convId, "assistant", "", Date.now()).lastInsertRowid,
  );

  // ── Use the selected provider to stream a response ─────────────────────
  let stream: ReadableStream<string>;
  try {
    const result = await provider.chatStream({ messages, model, thinking });
    stream = result.stream;
  } catch (e: any) {
    // Provider failed before streaming — drop the empty placeholder so the
    // failed turn doesn't linger in the conversation as a blank message.
    db.prepare("DELETE FROM messages WHERE id = ?").run(assistantMsgId);
    const msg =
      e?.message === "NO_API_KEY"
        ? "No API key saved. Open Settings first."
        : String(e?.message || e);
    return new Response(msg, { status: 400 });
  }

  // Re-stream the provider's tokens as plain text, and save the full reply.
  const encoder = new TextEncoder();
  let full = "";

  const outStream = new ReadableStream({
    async start(controller) {
      const reader = stream.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          full += value;
          controller.enqueue(encoder.encode(value));
        }
      } catch (e) {
        controller.enqueue(encoder.encode(`\n\n[stream error: ${String(e)}]`));
      } finally {
        const durationMs = Math.round(performance.now() - startTime);
        const modelLabel = getModelLabel(model);
        const modelInfo = findModel(model);
        const meta: Record<string, unknown> = {
          model: modelLabel,
          modelId: model,
          apiName: modelInfo?.apiName ?? model,
          provider: providerType,
          thinking: thinking || false,
          costTier: modelInfo?.costTier ?? "unknown",
          durationMs,
          createdAt: Date.now(),
          ...(webMeta || {}),
        };

        if (fallbackReason) {
          meta.requestedModelId = requestedModelId ?? null;
          meta.usedModelId = model;
          meta.fallbackReason = fallbackReason;
        }

        // Rough token estimate
        meta.tokens = Math.ceil(full.length / 4);
        meta.estimated = true;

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

  return new Response(outStream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache",
      "X-Conversation-Id": String(convId),
      "X-Message-Id": String(assistantMsgId),
    },
  });
}
