/**
 * Telegram polling auto-start initializer.
 *
 * Called lazily on the first server request after startup to
 * automatically begin Telegram long polling if the integration
 * is enabled and a bot token is configured.
 *
 * This module is Node-only — do not import into Client Components.
 *
 * Idempotent: safe to call multiple times.
 * Uses the global singleton `globalThis.__zeroarcTelegramBot` from telegram.ts
 * to prevent duplicate pollers during hot reload.
 */

import { isTelegramEnabled, getTelegramToken, startPolling, isPolling } from "./telegram";

let _autoStartAttempted = false;

export function ensureTelegramPollingStarted(): {
  status: "running" | "skipped_disabled" | "skipped_missing_token" | "error";
  detail: string;
} {
  // Already running — nothing to do
  if (isPolling()) {
    return { status: "running", detail: "Polling already active." };
  }

  if (!isTelegramEnabled()) {
    if (!_autoStartAttempted) {
      console.log("[telegram] Polling auto-start skipped: Telegram is disabled in Settings.");
      _autoStartAttempted = true;
    }
    return { status: "skipped_disabled", detail: "Telegram is disabled in Settings." };
  }

  const token = getTelegramToken();
  if (!token) {
    if (!_autoStartAttempted) {
      console.log("[telegram] Polling auto-start skipped: missing bot token.");
      _autoStartAttempted = true;
    }
    return { status: "skipped_missing_token", detail: "No bot token configured." };
  }

  try {
    const result = startPolling();
    if (result.ok) {
      console.log("[telegram] Polling auto-started successfully.");
      _autoStartAttempted = true;
      return { status: "running", detail: "Polling started." };
    } else {
      console.error(`[telegram] Polling auto-start failed: ${result.error}`);
      _autoStartAttempted = true;
      return { status: "error", detail: result.error || "Unknown error." };
    }
  } catch (err: any) {
    const msg = err?.message || String(err);
    console.error(`[telegram] Polling auto-start failed: ${msg}`);
    // If startPolling fails, polling state may be left in an error state.
    // Do not crash the app — log and continue.
    return { status: "error", detail: msg };
  }
}
