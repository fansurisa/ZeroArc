import { NextRequest, NextResponse } from "next/server";
import { getSetting, setSetting } from "@/lib/db";
import { normalizeMimoModelId } from "@/lib/ai/mimo-provider";
import { DEFAULT_MODEL } from "@/lib/models";
import { ensureTelegramPollingStarted } from "@/lib/telegram-autostart";
import {
  startPolling,
  stopPolling,
  isTelegramEnabled,
  getTelegramToken,
} from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function maskToken(raw: string): string {
  if (raw.length <= 8) return "••••••••";
  return `${raw.slice(0, 6)}••••${raw.slice(-4)}`;
}

export async function GET() {
  // Lazy auto-start: on the first request after server startup,
  // attempt to start Telegram polling if enabled + token exists.
  ensureTelegramPollingStarted();

  const key = getSetting("deepseek_api_key") || "";
  const tgToken = getSetting("telegram_bot_token") || "";
  return NextResponse.json({
    // Never send the full key to the browser — just whether it's set + a hint.
    hasApiKey: key.length > 0,
    apiKeyHint: key ? `${key.slice(0, 3)}••••${key.slice(-4)}` : "",
    defaultModel:
      getSetting("deepseek_default_model") ||
      getSetting("default_model") ||
      DEFAULT_MODEL,
    systemPrompt: getSetting("system_prompt") || "",
    displayName: getSetting("display_name") || "",

    // Daily Notes → Obsidian vault. Blank values auto-detect from the vault's
    // own .obsidian config (daily-notes.json format, app.json attachment folder).
    dailyNotesVaultPath: getSetting("daily_notes_vault_path") || "",
    dailyNotesFormat: getSetting("daily_notes_format") || "",
    dailyNotesAttachmentFolder: getSetting("daily_notes_attachment_folder") || "",

    // ── AI Provider settings ────────────────────────────────────────────
    aiProvider: getSetting("ai_provider") || "deepseek",
    deepseekDefaultModel: getSetting("deepseek_default_model") || DEFAULT_MODEL,
    ollamaBaseUrl: getSetting("ollama_base_url") || "http://localhost:11434",
    ollamaDefaultModel: getSetting("ollama_default_model") || "gemma3:4b",

    // MiMo settings — tokens never exposed in full
    hasMimoKey: (getSetting("mimo_api_key") || "").length > 0,
    mimoKeyHint: maskToken(getSetting("mimo_api_key") || ""),
    mimoBaseUrl: getSetting("mimo_base_url") || "https://api.xiaomimimo.com/v1",
    mimoDefaultModel: normalizeMimoModelId(
      getSetting("mimo_default_model") || "mimo-v2.5-pro",
    ),

    // Telegram settings — tokens never exposed in full
    telegramEnabled: getSetting("telegram_enabled") === "true",
    telegramTokenHint: tgToken ? maskToken(tgToken) : "",
    telegramAllowedChatIds: getSetting("telegram_allowed_chat_ids") || "",

    // ── Web search settings ─────────────────────────────────────────────
    webSearchEnabled: getSetting("web_search_enabled") || "true",
    webSearchAuto: getSetting("web_search_auto") || "true",
    webSearchProvider: getSetting("web_search_provider") || "duckduckgo",
    webSearchMaxResults: getSetting("web_search_max_results") || "5",
    webSearchMaxPages: getSetting("web_search_max_pages") || "3",
    webSearchTimeout: getSetting("web_search_timeout") || "10",
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json();

  // Only overwrite the key if a new non-empty one was actually provided.
  if (typeof body.apiKey === "string" && body.apiKey.trim()) {
    setSetting("deepseek_api_key", body.apiKey.trim());
  }
  if (typeof body.defaultModel === "string") {
    setSetting("deepseek_default_model", body.defaultModel);
    // Also save to legacy key for backward compatibility
    setSetting("default_model", body.defaultModel);
  }
  if (typeof body.systemPrompt === "string")
    setSetting("system_prompt", body.systemPrompt);
  if (typeof body.displayName === "string")
    setSetting("display_name", body.displayName);
  if (typeof body.dailyNotesVaultPath === "string")
    setSetting("daily_notes_vault_path", body.dailyNotesVaultPath.trim());
  if (typeof body.dailyNotesFormat === "string")
    setSetting("daily_notes_format", body.dailyNotesFormat.trim());
  if (typeof body.dailyNotesAttachmentFolder === "string")
    setSetting("daily_notes_attachment_folder", body.dailyNotesAttachmentFolder.trim());

  // ── AI Provider settings ──────────────────────────────────────────────
  if (
    typeof body.aiProvider === "string" &&
    (body.aiProvider === "deepseek" ||
      body.aiProvider === "ollama" ||
      body.aiProvider === "mimo")
  ) {
    setSetting("ai_provider", body.aiProvider);
  }
  if (typeof body.deepseekDefaultModel === "string")
    setSetting("deepseek_default_model", body.deepseekDefaultModel);
  if (typeof body.ollamaBaseUrl === "string")
    setSetting("ollama_base_url", body.ollamaBaseUrl.trim());
  if (typeof body.ollamaDefaultModel === "string")
    setSetting("ollama_default_model", body.ollamaDefaultModel.trim());

  // ── MiMo settings ─────────────────────────────────────────────────────
  if (typeof body.mimoApiKey === "string" && body.mimoApiKey.trim()) {
    setSetting("mimo_api_key", body.mimoApiKey.trim());
  }
  if (typeof body.mimoBaseUrl === "string")
    setSetting("mimo_base_url", body.mimoBaseUrl.trim());
  if (typeof body.mimoDefaultModel === "string")
    setSetting(
      "mimo_default_model",
      normalizeMimoModelId(body.mimoDefaultModel),
    );

  // ═══ Telegram settings ════════════════════════════════════════════
  const wasEnabled = isTelegramEnabled();
  const wasToken = getTelegramToken();

  if (typeof body.telegramEnabled === "boolean")
    setSetting("telegram_enabled", body.telegramEnabled ? "true" : "false");
  if (typeof body.telegramToken === "string" && body.telegramToken.trim()) {
    setSetting("telegram_bot_token", body.telegramToken.trim());
  }
  if (typeof body.telegramAllowedChatIds === "string")
    setSetting("telegram_allowed_chat_ids", body.telegramAllowedChatIds.trim());

  // ═══ Web search settings ════════════════════════════════════════════
  if (typeof body.webSearchEnabled === "string")
    setSetting(
      "web_search_enabled",
      body.webSearchEnabled === "true" ? "true" : "false",
    );
  if (typeof body.webSearchAuto === "string")
    setSetting(
      "web_search_auto",
      body.webSearchAuto === "true" ? "true" : "false",
    );
  if (typeof body.webSearchProvider === "string")
    setSetting("web_search_provider", body.webSearchProvider);
  if (typeof body.webSearchMaxResults === "string")
    setSetting("web_search_max_results", body.webSearchMaxResults);
  if (typeof body.webSearchMaxPages === "string")
    setSetting("web_search_max_pages", body.webSearchMaxPages);
  if (typeof body.webSearchTimeout === "string")
    setSetting("web_search_timeout", body.webSearchTimeout);

  // Auto-start / stop based on new settings
  const nowEnabled = isTelegramEnabled();
  const nowToken = getTelegramToken();
  const tokenChanged =
    typeof body.telegramToken === "string" &&
    body.telegramToken.trim() &&
    body.telegramToken.trim() !== wasToken;

  if (!nowEnabled) {
    // User disabled Telegram — stop polling immediately
    stopPolling();
  } else if (nowEnabled && nowToken && (tokenChanged || !wasEnabled)) {
    // User enabled Telegram or changed the token — (re)start polling
    startPolling();
  }

  return NextResponse.json({ ok: true });
}
