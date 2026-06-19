/**
 * Web search intent detection.
 *
 * Returns `true` when the user's message signals they want real-time or web
 * information. Supports Indonesian and English.
 */

import { getSetting } from "@/lib/db";

// ── Indonesian trigger patterns ─────────────────────────────────────────
const ID_TRIGGERS = [
  /\bcari\s+tahu\b/i,        // "cari tahu"
  /\bcari\s+di\s+internet\b/i, // "cari di internet"
  /\bcari\s+di\s+web\b/i,    // "cari di web"
  /\bsearch\b/i,             // "search" (often used by Indonesian speakers)
  /\bbrowsing\b/i,           // "browsing"
  /\bcek\s+internet\b/i,     // "cek internet"
  /\bcek\s+web\b/i,          // "cek web"
  /\bgoogling\b/i,           // "googling"
  /\bberita\s+terbaru\b/i,   // "berita terbaru"
  /\binfo\s+terbaru\b/i,     // "info terbaru"
  /\bharga\s+terbaru\b/i,    // "harga terbaru"
  /\bsekarang\b/i,           // "sekarang" (now)
  /\bsaat\s+ini\b/i,         // "saat ini" (currently)
  /\btahun\s+ini\b/i,        // "tahun ini" (this year)
  /\bsiapa\s+itu\b/i,        // "siapa itu" (who is)
  /\btentang\s+\w/i,         // "tentang [something]"
];

const ID_TEMPORAL_TRIGGERS = [
  /\bsekarang\b/i,
  /\bsaat\s+ini\b/i,
  /\btahun\s+ini\b/i,
  /\bbulan\s+ini\b/i,
  /\bminggu\s+ini\b/i,
  /\bhari\s+ini\b/i,
  /\bterbaru\b/i,
  /\blatest\b/i,
  /\bupdate\b/i,
];

// ── English trigger patterns ────────────────────────────────────────────
const EN_TRIGGERS = [
  /\bsearch\b/i,
  /\bbrowse\b/i,
  /\blook\s+up\b/i,
  /\blatest\b/i,
  /\bcurrent\b/i,
  /\brecent\b/i,
  /\btoday\b/i,
  /\bnews\b/i,
  /\bwho\s+is\b/i,
  /\bfind\s+information\s+about\b/i,
  /\bwhat\s+is\s+the\s+latest\b/i,
  /\bbreaking\b/i,
  /\bweather\b/i,
  /\bprice\s+of\b/i,
];

/**
 * Check whether the user's message signals web search intent.
 *
 * Checks explicit triggers AND temporal context patterns, then respects
 * the global `web_search_enabled` and `web_search_auto` settings.
 *
 * Returns `true` when:
 * 1. The message matches an explicit web/search intent trigger, OR
 * 2. The message has strong temporal context suggesting real-time data
 *
 * Skips web search when `web_search_enabled` is explicitly `"false"`.
 * When `web_search_auto` is `"false"`, only explicit triggers fire.
 */
export function shouldUseWebSearch(
  message: string,
  forceWeb?: boolean,
): { useSearch: boolean; reason: string } {
  // Manual override from Web toggle
  if (forceWeb) {
    return { useSearch: true, reason: "web_toggle" };
  }

  // Check global settings
  const enabled = getSetting("web_search_enabled");
  if (enabled === "false") {
    return {
      useSearch: false,
      reason: "disabled",
    };
  }

  const auto = getSetting("web_search_auto");
  const explicitOnly = auto === "false";

  // ── Check explicit triggers (always active) ──────────────────────────
  for (const re of [...ID_TRIGGERS, ...EN_TRIGGERS]) {
    if (re.test(message)) {
      return { useSearch: true, reason: "explicit_trigger" };
    }
  }

  // ── Check temporal triggers (only when auto mode is on) ──────────────
  if (!explicitOnly) {
    for (const re of ID_TEMPORAL_TRIGGERS) {
      if (re.test(message)) {
        return { useSearch: true, reason: "temporal_context" };
      }
    }
  }

  return { useSearch: false, reason: "no_trigger" };
}
