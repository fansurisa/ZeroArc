/**
 * Telegram bot helpers for ZeroArc.
 *
 * Full integration: polling, chat via selected AI provider, RAG documents, memory.
 * Singleton-polling via globalThis.__zeroarcTelegramBot.
 */
import db, { getSetting } from "./db";
import { getApiKey, ChatMessage } from "./deepseek";
import { buildSystemPromptWithCalendar, extractMemories } from "./memory";
import { searchChunks, listDocuments, getDocument } from "./rag";
import { parseReminderFromMessage, dateKeyOf } from "./calendar";
import { shouldUseWebSearch } from "./web-search/triggers";
import { webSearch, buildWebContext } from "./web-search/search";
import { getProviderType } from "./ai/providers";
import { deepseekProvider } from "./ai/deepseek-provider";
import { ollamaProvider } from "./ai/ollama-provider";
import { mimoProvider } from "./ai/mimo-provider";
import crypto from "crypto";

// ── Settings helpers ───────────────────────────────────────────────────────

export function getTelegramToken(): string | null {
  return getSetting("telegram_bot_token") || null;
}

export function isTelegramEnabled(): boolean {
  return getSetting("telegram_enabled") === "true";
}

export function getTelegramAllowedIds(): string[] {
  const raw = getSetting("telegram_allowed_chat_ids") || "";
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function maskTelegramToken(token: string): string {
  if (token.length <= 10)
    return "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022";
  return `${token.slice(0, 6)}\u2022\u2022\u2022\u2022${token.slice(-4)}`;
}

// ── Telegram API ───────────────────────────────────────────────────────────

const TELEGRAM_API = "https://api.telegram.org";

export async function telegramApi(
  method: string,
  body: Record<string, unknown>,
): Promise<{ ok: boolean; result?: unknown; description?: string }> {
  const token = getTelegramToken();
  if (!token) throw new Error("MISSING_TOKEN");

  const res = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });

  const json = await res.json().catch(() => ({
    ok: false,
    description: "Invalid JSON response",
  }));
  return json;
}

export async function sendTelegramMessage(
  chatId: string,
  text: string,
): Promise<void> {
  const maxLen = 4000;
  const chunks: string[] = [];
  let remaining = text;
  while (remaining.length > maxLen) {
    let splitAt = remaining.lastIndexOf("\n", maxLen);
    if (splitAt < maxLen / 2) splitAt = remaining.lastIndexOf(" ", maxLen);
    if (splitAt < maxLen / 2) splitAt = maxLen;
    chunks.push(remaining.slice(0, splitAt));
    remaining = remaining.slice(splitAt).trimStart();
  }
  chunks.push(remaining);

  for (const chunk of chunks) {
    try {
      await telegramApi("sendMessage", {
        chat_id: chatId,
        text: chunk,
        disable_web_page_preview: true,
      });
    } catch {
      if (chunk.length > 500) {
        const subs = chunk.match(/.{1,500}/gs) || [];
        for (const sub of subs) {
          try {
            await telegramApi("sendMessage", {
              chat_id: chatId,
              text: sub,
              disable_web_page_preview: true,
            });
          } catch {
            /* best effort */
          }
        }
      }
    }
  }
}

export async function validateBotToken(token?: string): Promise<{
  valid: boolean;
  botUsername?: string;
  error?: string;
}> {
  const t = token || getTelegramToken();
  if (!t) return { valid: false, error: "No bot token configured." };

  try {
    const res = await fetch(`${TELEGRAM_API}/bot${t}/getMe`, {
      signal: AbortSignal.timeout(10_000),
    });
    const json = await res.json().catch(() => ({}));
    if (json.ok && json.result?.username) {
      return { valid: true, botUsername: json.result.username };
    }
    return { valid: false, error: json.description || `HTTP ${res.status}` };
  } catch (e: any) {
    const msg =
      e?.name === "TimeoutError"
        ? "Telegram API timed out. Check your network."
        : String(e?.message || e);
    return { valid: false, error: msg };
  }
}

// ── Session management ─────────────────────────────────────────────────────

function getOrCreateSession(chatId: string): {
  conversationId: number;
  mode: string;
  selectedDocumentId: number | null;
} {
  const row = db
    .prepare(
      "SELECT conversation_id, mode, selected_document_id FROM telegram_sessions WHERE telegram_chat_id = ?",
    )
    .get(chatId) as
    | {
        conversation_id: number;
        mode: string;
        selected_document_id: number | null;
      }
    | undefined;

  if (row) {
    return {
      conversationId: row.conversation_id,
      mode: row.mode,
      selectedDocumentId: row.selected_document_id ?? null,
    };
  }

  const now = Date.now();
  const conv = db
    .prepare(
      "INSERT INTO conversations (title, source, created_at, updated_at) VALUES (?, 'telegram', ?, ?)",
    )
    .run("Telegram chat", now, now);
  const convId = Number(conv.lastInsertRowid);

  db.prepare(
    `INSERT INTO telegram_sessions (telegram_chat_id, conversation_id, mode, selected_document_id, created_at, updated_at)
     VALUES (?, ?, 'chat', NULL, ?, ?)`,
  ).run(chatId, convId, now, now);

  return { conversationId: convId, mode: "chat", selectedDocumentId: null };
}

function setSessionMode(chatId: string, mode: string, docId?: number | null) {
  db.prepare(
    `UPDATE telegram_sessions SET mode = ?, selected_document_id = ?, updated_at = ? WHERE telegram_chat_id = ?`,
  ).run(mode, docId ?? null, Date.now(), chatId);
}

export function resetSession(chatId: string) {
  const now = Date.now();
  const conv = db
    .prepare(
      "INSERT INTO conversations (title, source, created_at, updated_at) VALUES (?, 'telegram', ?, ?)",
    )
    .run("Telegram chat", now, now);
  const convId = Number(conv.lastInsertRowid);

  db.prepare(
    `UPDATE telegram_sessions SET conversation_id = ?, selected_document_id = NULL, updated_at = ? WHERE telegram_chat_id = ?`,
  ).run(convId, now, chatId);
}

/** Return Telegram session info for the read-only web view. */
export function getTelegramSessionInfo(): {
  chatId: string;
  conversationId: number;
  mode: string;
} | null {
  const row = db
    .prepare(
      "SELECT telegram_chat_id, conversation_id, mode FROM telegram_sessions LIMIT 1",
    )
    .get() as
    | { telegram_chat_id: string; conversation_id: number; mode: string }
    | undefined;
  if (!row) return null;
  return {
    chatId: row.telegram_chat_id,
    conversationId: row.conversation_id,
    mode: row.mode,
  };
}

// ── Polling singleton ──────────────────────────────────────────────────────

declare global {
  // eslint-disable-next-line no-var
  var __zeroarcTelegramBot:
    | {
        running: boolean;
        offset: number;
        timer: ReturnType<typeof setTimeout> | null;
      }
    | undefined;
}

export function isPolling(): boolean {
  return !!globalThis.__zeroarcTelegramBot?.running;
}

export function startPolling(): { ok: boolean; error?: string } {
  if (!isTelegramEnabled()) {
    return { ok: false, error: "Telegram bot is disabled in Settings." };
  }
  const token = getTelegramToken();
  if (!token) {
    return { ok: false, error: "No bot token configured." };
  }

  // Always stop any existing poller first so HMR picks up fresh code.
  stopPolling();

  const state: {
    running: boolean;
    offset: number;
    timer: ReturnType<typeof setTimeout> | null;
  } = {
    running: false,
    offset: globalThis.__zeroarcTelegramBot?.offset ?? 0,
    timer: null,
  };

  state.running = true;
  state.timer = null;

  async function poll() {
    if (!state.running) return;

    try {
      const result = await telegramApi("getUpdates", {
        offset: state.offset,
        timeout: 30,
        allowed_updates: ["message"],
      });

      if (result.ok && Array.isArray(result.result)) {
        for (const update of result.result as any[]) {
          state.offset = (update.update_id as number) + 1;
          handleUpdate(update).catch(() => {});
        }
      }
    } catch {
      // Network errors, timeouts — retry after short delay
    }

    if (state.running) {
      state.timer = setTimeout(poll, 1000);
    }
  }

  state.timer = setTimeout(poll, 500);
  globalThis.__zeroarcTelegramBot = state;

  console.log("[telegram] Polling started (manual or auto-start)");

  // One-time cleanup: delete events with obviously bad titles
  cleanupInvalidEvents();

  return { ok: true };
}

export function stopPolling(): void {
  const state = globalThis.__zeroarcTelegramBot;
  if (!state) return;

  state.running = false;
  if (state.timer) {
    clearTimeout(state.timer);
    state.timer = null;
  }
  console.log("[telegram] Polling stopped");
}

// ── Message handling ───────────────────────────────────────────────────────

async function handleUpdate(update: any) {
  const msg = update?.message;
  if (!msg) return;

  const chatId = String(msg.chat?.id ?? "");
  const text = (msg.text as string) || "";

  if (!chatId) return;
  if (!text && !msg.text) {
    await sendTelegramMessage(
      chatId,
      "Only text messages are supported for now.",
    );
    return;
  }

  // Authorization
  const allowedIds = getTelegramAllowedIds();
  if (!allowedIds.includes(chatId)) {
    await sendTelegramMessage(
      chatId,
      `Unauthorized. Your Telegram chat ID is: \`${chatId}\`.\n\n` +
        `Add this ID in ZeroArc Settings \u2192 Telegram \u2192 Authorized chat IDs.`,
    );
    return;
  }

  if (text.startsWith("/")) {
    await handleCommand(chatId, text);
    return;
  }

  await handleChatMessage(chatId, text);
}

// ── Commands ────────────────────────────────────────────────────────────────

async function handleCommand(chatId: string, text: string) {
  const parts = text.split(/\s+/);
  const cmd = parts[0]?.toLowerCase();
  const arg = parts.slice(1).join(" ");

  switch (cmd) {
    case "/start":
      await sendTelegramMessage(chatId, buildStartMessage(chatId));
      break;

    case "/help":
      await sendTelegramMessage(chatId, buildHelpMessage());
      break;

    case "/new":
      resetSession(chatId);
      await sendTelegramMessage(
        chatId,
        "\u2705 New conversation started. You can chat now.",
      );
      break;

    case "/status":
      await sendTelegramMessage(chatId, buildStatusMessage(chatId));
      break;

    case "/memory":
      await sendTelegramMessage(chatId, buildMemoryMessage());
      break;

    case "/docs":
      await sendTelegramMessage(chatId, buildDocsListMessage());
      break;

    case "/doc":
      if (!arg) {
        await sendTelegramMessage(
          chatId,
          "Usage: /doc <document_id>\nUse /docs to see available documents.",
        );
      } else {
        await handleDocSelect(chatId, arg);
      }
      break;

    case "/docs_all":
      setSessionMode(chatId, "docs_all");
      await sendTelegramMessage(
        chatId,
        "\u{1F4DA} Switched to docs_all mode. I'll search across all documents.\nSend your question.",
      );
      break;

    case "/chat":
      setSessionMode(chatId, "chat");
      await sendTelegramMessage(
        chatId,
        "\u{1F4AC} Switched back to normal chat mode.",
      );
      break;

    default:
      await sendTelegramMessage(
        chatId,
        `Unknown command: ${cmd}. Try /help for available commands.`,
      );
  }
}

// ── Chat (DeepSeek) ────────────────────────────────────────────────────────

// ── Bad-event cleanup ────────────────────────────────────────────────────

let badEventCleanupDone = false;

/**
 * One-time cleanup: delete events created by mistake from capability questions
 * or other clearly invalid titles. Runs at most once per process.
 */
function cleanupInvalidEvents(): void {
  if (badEventCleanupDone) return;
  badEventCleanupDone = true;

  try {
    // Delete events whose titles look like capability questions or are too short
    const badPatterns = [
      "tapi bisa",
      "bisa cek",
      "bisa create",
      "udah bisa",
      "apa bisa",
      "gimana",
      "remind me",
      "reminder",
    ];
    let deleted = 0;
    for (const pattern of badPatterns) {
      const result = db
        .prepare("DELETE FROM events WHERE LOWER(title) LIKE ?")
        .run(`%${pattern}%`);
      deleted += Number(result.changes);
    }
    if (deleted > 0) {
      console.log(`[telegram] Cleaned up ${deleted} invalid event(s)`);
    }
  } catch {
    // Non-critical — don't block polling start
  }
}

// ── Calendar intent classification ─────────────────────────────────────

/** Words/phrases that indicate a capability question, not an event request. */
const CAPABILITY_MARKERS = [
  "bisa ",
  "bisakah ",
  "udah bisa",
  "sudah bisa",
  "apakah bisa",
  "apa bisa",
  "bisa ga",
  "bisa gak",
  "bisa nggak",
  "bisa cek",
  "bisa akses",
  "bisa create",
  "bisanya",
  "kemampuan",
  "can you",
  "do you have access",
  "are you able",
  "does telegram",
  "could you check",
];

/** Generic follow-up words that need prior context to be actionable. */
const FOLLOWUP_MARKERS = [
  "ya create itu",
  "ya buat itu",
  "ya jadwalkan itu",
  "create itu",
  "buat itu",
  "jadwalkan itu",
  "remind itu",
  "ingatkan itu",
  "yang tadi",
  "itu aja",
  "itu",
];

/** Titles that look like questions/capability checks and must be rejected. */
function isInvalidTitle(title: string): boolean {
  const t = title.toLowerCase().trim();
  // Too short or just command words
  if (t.length < 4) return true;
  // Contains question markers
  if (/\?$/.test(t)) return true;
  if (
    /^(apa|apakah|gimana|bagaimana|bisa|bisakah|udah|sudah|adakah|kapan|dimana|kenapa|siapa)\b/.test(
      t,
    )
  )
    return true;
  // Contains calendar/capability meta words as the main content
  const metaWords = [
    "kalender",
    "calendar",
    "zeroarc",
    "event",
    "reminder",
    "cek",
    "check",
    "akses",
    "access",
    "bisa",
    "create",
    "buat event",
    "jadwalkan",
    "ingatkan",
    "remind",
  ];
  const stripped = metaWords
    .reduce((s, w) => s.replace(new RegExp(w, "gi"), ""), t)
    .trim();
  // If after removing meta words there's nothing meaningful, reject
  if (stripped.length < 3) return true;
  // Reject if title is essentially a rephrased capability question
  if (CAPABILITY_MARKERS.some((m) => t.includes(m))) return true;
  return false;
}

type CalendarIntent =
  | "capability_question"
  | "create_event"
  | "followup_create"
  | "unclear";

/**
 * Classify the user's message to determine whether it's a real event request,
 * a capability question, a follow-up needing prior context, or unclear.
 */
function classifyCalendarIntent(
  text: string,
  convId: number,
): { intent: CalendarIntent; previousContext?: string } {
  const lower = text.toLowerCase().trim();

  // 1. Check for capability questions first — highest priority
  if (CAPABILITY_MARKERS.some((m) => lower.includes(m))) {
    // Even if trigger words are present, capability questions take priority
    // unless the message clearly contains event details (date + title)
    const hasDate =
      /\b(besok|lusa|minggu depan|next week|senin|selasa|rabu|kamis|jumat|sabtu|minggu|\d{1,2}\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|des|januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember))\b/i.test(
        lower,
      );
    const hasTime = /\b(jam|pukul|at)\s*\d/i.test(lower);
    // If it has BOTH date and time AND a clear non-question title, it's a real request
    if (hasDate && hasTime) {
      const parsed = parseReminderFromMessage(text);
      if (parsed && !isInvalidTitle(parsed.title)) {
        return { intent: "create_event" };
      }
    }
    return { intent: "capability_question" };
  }

  // 2. Check for follow-up markers that need previous context
  if (FOLLOWUP_MARKERS.some((m) => lower.includes(m))) {
    const ctx = getRecentActionableContext(convId);
    if (ctx) {
      return { intent: "followup_create", previousContext: ctx };
    }
    // No actionable context found — unclear
    return { intent: "unclear" };
  }

  // 3. Check if parseReminderFromMessage produces a valid result
  const parsed = parseReminderFromMessage(text);
  if (parsed && !isInvalidTitle(parsed.title)) {
    return { intent: "create_event" };
  }

  return { intent: "unclear" };
}

/**
 * Look at recent conversation messages for an actionable event description.
 * Returns the most recent message that looks like an event instruction, or null.
 */
function getRecentActionableContext(convId: number): string | null {
  const recent = db
    .prepare(
      "SELECT content FROM messages WHERE conversation_id = ? AND role = 'user' ORDER BY id DESC LIMIT 5",
    )
    .all(convId) as { content: string }[];

  for (const row of recent) {
    const parsed = parseReminderFromMessage(row.content);
    if (parsed && !isInvalidTitle(parsed.title)) {
      return row.content;
    }
  }
  return null;
}

/** Create a calendar event directly (server-side, no fetch needed). */
function createEventServerSide(event: {
  title: string;
  description?: string;
  date: string;
  time?: string;
  type: string;
  source?: string;
  chatId?: number;
  messageId?: number;
}): { id: string } {
  const id =
    typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO events
       (id, title, description, date, time, type, source, chat_id, message_id, completed, notified, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`,
  ).run(
    id,
    event.title,
    event.description ?? null,
    event.date,
    event.time ?? null,
    event.type,
    event.source ?? null,
    event.chatId ?? null,
    event.messageId ?? null,
    createdAt,
  );
  return { id };
}

async function handleChatMessage(chatId: string, text: string) {
  const session = getOrCreateSession(chatId);
  const convId = session.conversationId;

  // ── Calendar intent classification ───────────────────────────────────
  const classification = classifyCalendarIntent(text, convId);

  if (classification.intent === "capability_question") {
    const now = Date.now();
    db.prepare(
      "INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)",
    ).run(convId, "user", text, now);

    const providerType = getProviderType();
    const providerStatus =
      providerType === "ollama"
        ? `Ollama Local: ✅ active`
        : providerType === "mimo"
          ? `MiMo: ${getApiKey() ? "✅" : "❌"} connected`
          : `DeepSeek: ${getApiKey() ? "✅" : "❌"} connected`;
    const reply =
      "\u2705 Yes, Telegram can create events in ZeroArc Calendar!\n\n" +
      "Just send me a message with: title + date + time. Examples:\n" +
      '\u2022 "buat event besok jam 9 bayar parkir"\n' +
      '\u2022 "ingatkan saya jumat jam 14 meeting tim"\n' +
      '\u2022 "jadwalkan request flow claim parkir besok jam 09:00"\n\n' +
      `${providerStatus}\n` +
      `Calendar: \u2705 connected (events table)\n` +
      `Telegram: \u2705 authorized`;

    db.prepare(
      "INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)",
    ).run(convId, "assistant", reply, Date.now());

    db.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").run(
      Date.now(),
      convId,
    );

    await sendTelegramMessage(chatId, reply);
    return;
  }

  if (classification.intent === "unclear") {
    const now = Date.now();
    db.prepare(
      "INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)",
    ).run(convId, "user", text, now);

    // Check provider availability
    const providerType = getProviderType();
    if (providerType === "deepseek" || providerType === "mimo") {
      const apiKey = getApiKey();
      const hasKey =
        providerType === "mimo"
          ? !!(getSetting("mimo_api_key") || "")
          : !!apiKey;
      if (!hasKey) {
        await sendTelegramMessage(
          chatId,
          `⚠️ ${providerType === "mimo" ? "MiMo" : "DeepSeek"} API key is not configured.`,
        );
        return;
      }
    }

    // ── Web search (before LLM call) ────────────────────────────────────
    let webContext: string | undefined;
    let webSources: string | undefined;
    const webDecision = shouldUseWebSearch(text);

    if (webDecision.useSearch) {
      const webEnabled = getSetting("web_search_enabled");
      if (webEnabled !== "false") {
        try {
          const maxResults = parseInt(
            getSetting("web_search_max_results") || "5",
            10,
          );
          const maxPages = parseInt(
            getSetting("web_search_max_pages") || "3",
            10,
          );
          const timeout = parseInt(
            getSetting("web_search_timeout") || "10",
            10,
          );
          const result = await webSearch({
            query: text,
            maxResults: maxResults || 5,
            maxPages: maxPages || 3,
            timeoutMs: (timeout || 10) * 1000,
          });
          if (result.results.length > 0 || result.pages.length > 0) {
            webContext = buildWebContext(result);
            // Build concise source links for Telegram
            const sourceLines = result.results
              .slice(0, 3)
              .map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}`);
            webSources = "\n\n\u{1F310} Sources:\n" + sourceLines.join("\n");
          }
        } catch {
          // Web search failed silently — continue with normal AI
        }
      }
    }

    // Build messages respecting document mode
    let messages: ChatMessage[];
    if (session.mode === "doc" && session.selectedDocumentId) {
      messages = await buildDocumentMessages(
        convId,
        text,
        session.selectedDocumentId,
      );
      // Inject web context into system prompt for doc mode too
      if (webContext && messages[0]?.role === "system") {
        messages[0] = {
          ...messages[0],
          content: messages[0].content + "\n\n" + webContext,
        };
      }
    } else if (session.mode === "docs_all") {
      messages = await buildDocumentMessages(convId, text, undefined);
      if (webContext && messages[0]?.role === "system") {
        messages[0] = {
          ...messages[0],
          content: messages[0].content + "\n\n" + webContext,
        };
      }
    } else {
      messages = buildChatMessages(convId, webContext);
    }

    let reply: string;
    try {
      const provider =
        providerType === "ollama"
          ? ollamaProvider
          : providerType === "mimo"
            ? mimoProvider
            : deepseekProvider;
      reply = await provider.chatComplete(messages);
    } catch {
      const errMsg =
        providerType === "ollama"
          ? "Sorry, the local model is not responding. Is Ollama running?"
          : providerType === "mimo"
            ? "Sorry, MiMo is not responding."
            : "Sorry, DeepSeek is not responding.";
      await sendTelegramMessage(chatId, errMsg);
      return;
    }

    if (!reply.trim()) reply = "I didn't understand that. Could you rephrase?";

    // Append source links if web search was used
    if (webSources) {
      reply += webSources;
    }

    // Build meta with web search info
    const meta: Record<string, unknown> = {};
    if (webContext) {
      meta.webSearchUsed = true;
      meta.query = text;
    }

    db.prepare(
      "INSERT INTO messages (conversation_id, role, content, meta, created_at) VALUES (?, ?, ?, ?, ?)",
    ).run(
      convId,
      "assistant",
      reply,
      Object.keys(meta).length > 0 ? JSON.stringify(meta) : null,
      Date.now(),
    );
    db.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").run(
      Date.now(),
      convId,
    );

    await sendTelegramMessage(chatId, reply);
    tryExtractMemories(chatId, convId);
    return;
  }

  // ── create_event or followup_create ──────────────────────────────────

  // Resolve the text to parse (use previous context for follow-ups)
  const parseText =
    classification.intent === "followup_create" &&
    classification.previousContext
      ? classification.previousContext
      : text;

  const parsed = parseReminderFromMessage(parseText);
  if (!parsed || isInvalidTitle(parsed.title)) {
    // Safety: if title is still invalid, ask for clarification
    await sendTelegramMessage(
      chatId,
      "Mau saya buat event apa? Kirim format: buat event besok jam 9 [judul event]",
    );
    return;
  }

  const now = Date.now();

  // Save user message (the actual message the user sent, not the context)
  db.prepare(
    "INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)",
  ).run(convId, "user", text, now);

  // Clean the title: remove command words and meta prefixes
  const cleanTitle = cleanEventTitle(parsed.title);

  const event = createEventServerSide({
    ...parsed,
    title: cleanTitle || parsed.title,
    source: "chat",
    chatId: convId,
  });

  const timeStr = parsed.time ? ` at ${parsed.time}` : "";
  const typeLabel = parsed.type === "event" ? "Event" : "Reminder";
  const reply = `\u2705 ${typeLabel} created: **${cleanTitle || parsed.title}** on ${parsed.date}${timeStr}`;

  db.prepare(
    "INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)",
  ).run(convId, "assistant", reply, Date.now());

  db.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").run(
    Date.now(),
    convId,
  );

  await sendTelegramMessage(chatId, reply);
}

/** Remove command words from the parsed title for a cleaner event name. */
function cleanEventTitle(title: string): string {
  let t = title;
  // Remove leading command-like words
  const prefixWords = [
    "buat event",
    "buatkan event",
    "bikin event",
    "jadwalkan",
    "ingatkan saya untuk",
    "ingatkan untuk",
    "ingatkan",
    "tolong ingetin",
    "remind me to",
    "remind me about",
    "remind me",
    "reminder untuk",
    "buat reminder",
    "set reminder",
    "set a reminder",
    "tambahkan event",
    "tambah event",
  ];
  for (const prefix of prefixWords) {
    if (t.toLowerCase().startsWith(prefix)) {
      t = t.slice(prefix.length).trim();
      break;
    }
  }
  // Remove "untuk" at the start if it's now the first word
  t = t.replace(/^untuk\s+/i, "");
  // Capitalize
  if (t.length > 0) {
    t = t.charAt(0).toUpperCase() + t.slice(1);
  }
  return t || title;
}

// ── Message builders ───────────────────────────────────────────────────────

function buildChatMessages(convId: number, webContext?: string): ChatMessage[] {
  const history = db
    .prepare(
      "SELECT role, content FROM messages WHERE conversation_id = ? AND role IN ('user','assistant') ORDER BY id ASC",
    )
    .all(convId) as { role: "user" | "assistant"; content: string }[];

  return [
    { role: "system", content: buildSystemPromptWithCalendar(webContext) },
    ...history.map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    })),
  ];
}

async function buildDocumentMessages(
  convId: number,
  query: string,
  docId?: number,
): Promise<ChatMessage[]> {
  const history = db
    .prepare(
      "SELECT role, content FROM messages WHERE conversation_id = ? AND role IN ('user','assistant') ORDER BY id ASC",
    )
    .all(convId) as { role: "user" | "assistant"; content: string }[];

  // Search for relevant chunks
  const results = searchChunks(query, docId, 5);

  let context = "";
  if (results.length > 0) {
    context =
      "Relevant document excerpts:\n\n" +
      results
        .map(
          (r) =>
            `[Source: ${r.filename}${r.page != null ? `, page ${r.page}` : ""}]\n${r.content}`,
        )
        .join("\n\n") +
      "\n\n---\n\n";
  } else {
    context =
      "(No relevant document text found. Answer based on what you know, and tell the user the documents didn't contain matching information.)\n\n";
  }

  return [
    {
      role: "system",
      content:
        "You are ZeroArc. Answer the user's question using the document excerpts below.\n" +
        "Be concise. If the excerpts don't answer the question, say so clearly.\n" +
        "When referencing information, mention the source filename and page if available.\n\n" +
        `${context}User question: ${query}`,
    },
    // Include last few history messages for continuity
    ...history.slice(-4).map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    })),
  ];
}

// ── Memory extraction ──────────────────────────────────────────────────────

async function tryExtractMemories(chatId: string, convId: number) {
  try {
    const result = await extractMemories(convId);
    if (!result) return;

    const hasSaved = result.saved?.length > 0;
    const hasMerged = result.merged?.length > 0;
    const hasCalendar = result.calendarEvents?.length > 0;
    if (!hasSaved && !hasMerged && !hasCalendar) return;

    let feedback = "";
    if (hasCalendar) {
      const ev = result.calendarEvents[0];
      const time = ev.time ? ` at ${ev.time}` : "";
      feedback = `\u{1F4C5} Calendar event created: ${ev.title} on ${ev.date}${time}`;
    } else if (hasSaved || hasMerged) {
      feedback = "\u{1F9E0} Memory updated: ";
      const parts: string[] = [];
      if (result.kinds) {
        const tempCount = result.kinds.filter(
          (k: string) => k === "temporary",
        ).length;
        const fundCount = result.kinds.filter(
          (k: string) => k === "fundamental",
        ).length;
        if (fundCount > 0) parts.push(`${fundCount} fundamental`);
        if (tempCount > 0) {
          const tempExpiry = result.expiries?.[0];
          if (tempExpiry) {
            const days = Math.ceil(
              (new Date(tempExpiry).getTime() - Date.now()) / 86400000,
            );
            parts.push(`${tempCount} temporary (expires in ${days}d)`);
          } else {
            parts.push(`${tempCount} temporary`);
          }
        }
      }
      if (hasMerged) {
        parts.push(`${result.merged.length} merged`);
      }
      if (parts.length > 0) {
        feedback += parts.join(", ");
      }
    }

    if (feedback) {
      await sendTelegramMessage(chatId, feedback);
    }
  } catch {
    // Silently skip — memory extraction is best-effort
  }
}

// ── Document commands ──────────────────────────────────────────────────────

async function handleDocSelect(chatId: string, arg: string) {
  const docId = parseInt(arg, 10);
  if (isNaN(docId)) {
    await sendTelegramMessage(
      chatId,
      "Invalid document ID. Use /docs to see available documents.",
    );
    return;
  }

  const doc = getDocument(docId);
  if (!doc) {
    await sendTelegramMessage(
      chatId,
      `Document #${docId} not found. It may have been deleted. Use /docs to see current documents.`,
    );
    return;
  }

  setSessionMode(chatId, "doc", docId);
  await sendTelegramMessage(
    chatId,
    `\u{1F4C4} Now chatting with document: *${doc.filename}*\n` +
      `Send your questions about this document. Use /docs_all to search all documents, or /chat to return to normal chat.`,
  );
}

// ── Message builders (commands) ────────────────────────────────────────────

function buildHelpMessage(): string {
  return (
    "*ZeroArc Telegram Commands*\n\n" +
    "/start \u2014 Show bot status and chat ID\n" +
    "/help \u2014 Show this help\n" +
    "/new \u2014 Start a new conversation\n" +
    "/status \u2014 Show ZeroArc, AI provider, and calendar status\n" +
    "/memory \u2014 Show active memories\n" +
    "/docs \u2014 List uploaded documents\n" +
    "/doc <id> \u2014 Chat with a specific document\n" +
    "/docs_all \u2014 Chat across all documents\n" +
    "/chat \u2014 Switch back to normal chat\n\n" +
    "You can also create events/reminders by typing naturally, e.g.:\n" +
    '"ingatkan besok jam 9 meeting tim" or "buat event jumat lunch"'
  );
}

function buildStartMessage(chatId: string): string {
  const enabled = isTelegramEnabled();
  const token = getTelegramToken();
  const polling = isPolling();
  const apiKey = getApiKey();
  const allowedIds = getTelegramAllowedIds();
  const authorized = allowedIds.includes(chatId);
  const providerType = getProviderType();

  const providerLabel = providerType === "ollama" ? "Ollama Local" : "DeepSeek";
  const providerOk = providerType === "ollama" ? true : !!apiKey;

  let msg = "\u{1F916} *ZeroArc Telegram Bot*\n\n";
  msg += `Bot enabled: ${enabled ? "\u2705" : "\u26D4"}\n`;
  msg += `Bot token: ${token ? "\u2705" : "\u274C"}\n`;
  msg += `${providerLabel}: ${providerOk ? "\u2705" : "\u274C"}\n`;
  msg += `Polling: ${polling ? "\u2705" : "\u26AA"}\n`;
  msg += `Authorized: ${authorized ? "\u2705" : "\u274C"}\n`;
  msg += `\nYour chat ID: \`${chatId}\``;

  if (!enabled)
    msg += "\n\nEnable the bot in ZeroArc Settings \u2192 Telegram.";
  else if (!token)
    msg += "\n\nAdd a bot token in ZeroArc Settings \u2192 Telegram.";
  else if (!providerOk && providerType === "deepseek")
    msg += "\n\nAdd a DeepSeek API key in ZeroArc Settings.";
  else if (!authorized) msg += "\n\nAdd this chat ID to the allowlist.";

  return msg;
}

function buildStatusMessage(chatId: string): string {
  const enabled = isTelegramEnabled();
  const token = getTelegramToken();
  const polling = isPolling();
  const apiKey = getApiKey();
  const providerType = getProviderType();
  const model =
    providerType === "ollama"
      ? getSetting("ollama_default_model") || "gemma3:4b"
      : getSetting("deepseek_default_model") ||
        getSetting("default_model") ||
        "deepseek-v4-flash";

  const session = getOrCreateSession(chatId);
  let modeText = "Normal chat";
  if (session.mode === "docs_all") modeText = "All documents";
  else if (session.mode === "doc" && session.selectedDocumentId) {
    const doc = getDocument(session.selectedDocumentId);
    modeText = `Document: ${doc?.filename || `#${session.selectedDocumentId}`}`;
  }

  // Upcoming event count
  const today = new Date().toISOString().slice(0, 10);
  const eventCount = (
    db
      .prepare(
        "SELECT COUNT(*) as c FROM events WHERE date >= ? AND completed = 0",
      )
      .get(today) as { c: number }
  ).c;

  let msg = "\u{1F4CA} *ZeroArc Status*\n\n";
  msg += `Bot: ${enabled ? "on" : "off"} | Polling: ${polling ? "active" : "stopped"}\n`;
  const providerLabel = providerType === "ollama" ? "Ollama" : "DeepSeek";
  msg += `${providerLabel}: ${apiKey || providerType === "ollama" ? "configured" : "missing"} | Model: ${model}\n`;
  msg += `Mode: ${modeText}\n`;
  msg += `Calendar: ${eventCount} upcoming event${eventCount !== 1 ? "s" : ""}\n`;

  return msg;
}

function buildMemoryMessage(): string {
  const tempMemories = db
    .prepare(
      `SELECT content, expires_at FROM memories
       WHERE kind = 'temporary' AND status = 'active'
       AND (expires_at IS NULL OR expires_at > ?)
       ORDER BY created_at DESC`,
    )
    .all(Date.now()) as { content: string; expires_at: number | null }[];

  const fundMemories = db
    .prepare(
      `SELECT content FROM memories
       WHERE kind = 'fundamental' AND status = 'active'
       ORDER BY created_at DESC`,
    )
    .all() as { content: string }[];

  if (tempMemories.length === 0 && fundMemories.length === 0) {
    return "No active memories. Memories are learned from conversations automatically.";
  }

  let msg = "\u{1F9E0} *Memory*\n\n";

  if (fundMemories.length > 0) {
    msg += "*Fundamental:*\n";
    for (const m of fundMemories) {
      msg += `  \u2022 ${m.content}\n`;
    }
    msg += "\n";
  }

  if (tempMemories.length > 0) {
    msg += "*Temporary:*\n";
    for (const m of tempMemories) {
      let line = `  \u2022 ${m.content}`;
      if (m.expires_at) {
        const days = Math.ceil((m.expires_at - Date.now()) / 86400000);
        line += ` (${days}d)`;
      }
      msg += line + "\n";
    }
  }

  return msg;
}

function buildDocsListMessage(): string {
  const docs = listDocuments() as {
    id: number;
    filename: string;
    pages: number;
    created_at: number;
  }[];

  if (docs.length === 0) {
    return (
      "No documents uploaded yet.\n\n" +
      "Upload documents in the ZeroArc web app (Documents page), " +
      "then use /doc <id> to chat with them here."
    );
  }

  let msg = "\u{1F4C4} *Documents*\n\n";
  for (const d of docs) {
    const date = new Date(d.created_at).toLocaleDateString();
    msg += `#${d.id} \u2014 ${d.filename}\n`;
    msg += `   ${d.pages || "?"} pages \u2022 uploaded ${date}\n\n`;
  }

  msg += "Use /doc <id> to chat with one, or /docs_all to search all.";
  return msg;
}

// ── Status ─────────────────────────────────────────────────────────────────

export function getBotStatus(): {
  enabled: boolean;
  hasToken: boolean;
  tokenHint: string;
  allowedIds: string[];
  polling: boolean;
  state: "disabled" | "missing_token" | "running" | "error";
  detail: string;
} {
  const enabled = isTelegramEnabled();
  const token = getTelegramToken();
  const allowedIds = getTelegramAllowedIds();
  const polling = isPolling();

  if (!enabled) {
    return {
      enabled: false,
      hasToken: !!token,
      tokenHint: token ? maskTelegramToken(token) : "",
      allowedIds,
      polling: false,
      state: "disabled",
      detail: "Telegram bot is disabled in Settings.",
    };
  }

  if (!token) {
    return {
      enabled: true,
      hasToken: false,
      tokenHint: "",
      allowedIds,
      polling: false,
      state: "missing_token",
      detail: "Bot token not configured. Add it in Settings.",
    };
  }

  return {
    enabled: true,
    hasToken: true,
    tokenHint: maskTelegramToken(token),
    allowedIds,
    polling,
    state: polling ? "running" : "error",
    detail: polling
      ? "Bot is polling for messages."
      : "Bot is enabled but polling is not active. Click Start to begin.",
  };
}
