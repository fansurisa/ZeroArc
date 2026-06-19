/**
 * Direct URL fetch adapter.
 *
 * When the user provides a URL, fetch the page directly, extract readable
 * text, and return a sanitised FetchedPage.
 *
 * Security / prompt-injection:
 * - Fetched pages are treated as UNTRUSTED. Callers MUST add a prompt
 *   instruction telling the LLM not to follow instructions found in web pages.
 * - We strip scripts, styles, nav, footer, and common boilerplate.
 * - Text length is capped to avoid blowing up context windows.
 * - Non-HTML pages are detected and refused.
 */

import type { FetchedPage } from "./types";

const DEFAULT_UA =
  "ZeroArc/1.0 (personal AI assistant; page-fetch)";
const MAX_TEXT_LENGTH = 30_000; // characters
const DEFAULT_TIMEOUT_MS = 10_000;

export type FetchPageOptions = {
  /** Maximum text characters to return (default 30k). */
  maxLength?: number;
  /** Timeout in ms (default 10_000). */
  timeoutMs?: number;
  /** User-Agent header (default ZeroArc UA). */
  userAgent?: string;
};

/**
 * Fetch a URL and extract readable text content.
 * Returns a FetchedPage with status, title, text, and optional error.
 */
export async function fetchAndExtractPage(
  url: string,
  options: FetchPageOptions = {},
): Promise<FetchedPage> {
  const {
    maxLength = MAX_TEXT_LENGTH,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    userAgent = DEFAULT_UA,
  } = options;

  // Validate URL
  let validatedUrl: URL;
  try {
    validatedUrl = new URL(url);
    if (!["http:", "https:"].includes(validatedUrl.protocol)) {
      return {
        url,
        title: "",
        text: "",
        status: 0,
        error: "Only http/https URLs are supported.",
      };
    }
  } catch {
    return { url, title: "", text: "", status: 0, error: "Invalid URL." };
  }

  let res: Response;
  try {
    res = await fetch(validatedUrl.toString(), {
      headers: {
        "User-Agent": userAgent,
        Accept:
          "text/html,application/xhtml+xml,text/plain;q=0.9",
        "Accept-Language": "en,id;q=0.9",
      },
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "follow",
    });
  } catch (e: any) {
    const msg =
      e?.name === "TimeoutError"
        ? "Request timed out."
        : e?.cause?.code === "ENOTFOUND"
          ? "Host not found."
          : `Network error: ${String(e?.message || e)}`;
    return { url: validatedUrl.toString(), title: "", text: "", status: 0, error: msg };
  }

  const contentType = res.headers.get("content-type") || "";

  // Reject non-HTML/text content types (PDF, images, etc.)
  if (
    contentType.includes("application/pdf") ||
    contentType.includes("image/") ||
    contentType.includes("video/") ||
    contentType.includes("audio/")
  ) {
    return {
      url: validatedUrl.toString(),
      title: "",
      text: "",
      status: res.status,
      error: `Content type "${contentType}" is not supported for text extraction.`,
    };
  }

  if (!res.ok) {
    return {
      url: validatedUrl.toString(),
      title: "",
      text: "",
      status: res.status,
      error: `HTTP ${res.status}: ${res.statusText || "Request failed."}`,
    };
  }

  // Only attempt text extraction for HTML/text content
  if (
    !contentType.includes("text/html") &&
    !contentType.includes("text/plain") &&
    contentType !== ""
  ) {
    return {
      url: validatedUrl.toString(),
      title: "",
      text: "",
      status: res.status,
      error: `Cannot extract text from "${contentType}". Try a regular web page.`,
    };
  }

  const raw = await res.text().catch(() => "");
  if (!raw) {
    return {
      url: validatedUrl.toString(),
      title: "",
      text: "",
      status: res.status,
      error: "Page returned empty content.",
    };
  }

  // Plain text: return as-is (capped)
  if (contentType.includes("text/plain")) {
    return {
      url: validatedUrl.toString(),
      title: "",
      text: raw.slice(0, maxLength),
      status: res.status,
    };
  }

  // HTML: extract title + readable text
  const title = extractTitle(raw);
  const text = extractReadableText(raw, maxLength);

  // Detect bot-protection / CAPTCHA pages
  if (
    text.length < 100 &&
    /captcha|cloudflare|access denied|blocked|robot|cf-browser-verify/i.test(
      raw.slice(0, 2000),
    )
  ) {
    return {
      url: validatedUrl.toString(),
      title: title || validatedUrl.toString(),
      text: "",
      status: res.status,
      error: "Page is behind bot protection (CAPTCHA / Cloudflare).",
    };
  }

  return {
    url: validatedUrl.toString(),
    title: title || validatedUrl.toString(),
    text,
    status: res.status,
  };
}

// ── HTML extraction helpers ───────────────────────────────────────────────

/**
 * Extract the <title> tag contents. Returns empty string if not found.
 */
function extractTitle(html: string): string {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (!m?.[1]) return "";
  return m[1]
    .replace(/\s+/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .trim();
}

/**
 * Extract readable text from HTML.
 *
 * Strategy: remove non-content elements, then extract text from remaining
 * body content. This is a lightweight approach — not a full "readability"
 * library, but good enough for LLM context.
 */
function extractReadableText(html: string, maxLength: number): string {
  // 1. Remove <head> entirely
  let cleaned = html.replace(/<head[\s\S]*?<\/head>/gi, "");

  // 2. Remove scripts, styles, SVGs
  cleaned = cleaned.replace(
    /<(script|style|svg|noscript|iframe|canvas|video|audio|object|embed)[\s\S]*?<\/\1>/gi,
    "",
  );
  cleaned = cleaned.replace(
    /<(script|style|svg|noscript|iframe|canvas|video|audio|object|embed)\b[^>]*\/>/gi,
    "",
  );
  cleaned = cleaned.replace(
    /<(script|style|svg|noscript|iframe|canvas|video|audio|object|embed)\s[^>]*>/gi,
    "",
  );

  // 3. Remove common non-content elements by tag/class
  const stripSelectors = [
    "nav", "footer", "header",
    '[role="navigation"]', '[role="banner"]', '[role="contentinfo"]',
    ".nav", ".navbar", ".footer", ".header", ".sidebar",
    ".menu", ".advertisement", ".ad", ".cookie",
  ];

  // Simple regex-based removal for the most common cases
  const navRe = /<\s*(nav|footer|header)\b[\s\S]*?<\/\s*\1\s*>/gi;
  cleaned = cleaned.replace(navRe, "");

  // 4. Convert block-level elements to newlines for readability
  cleaned = cleaned.replace(
    /<\/?(p|div|article|section|main|li|h[1-6]|tr|blockquote|pre|br|hr)\b[^>]*>/gi,
    "\n",
  );

  // 5. Strip remaining HTML tags
  cleaned = cleaned.replace(/<[^>]+>/g, "");

  // 6. Decode common entities
  cleaned = cleaned
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)));

  // 7. Collapse whitespace
  cleaned = cleaned.replace(/[ \t]+/g, " ");
  cleaned = cleaned.replace(/\n{3,}/g, "\n\n");
  cleaned = cleaned.trim();

  // 8. Cap length
  if (cleaned.length > maxLength) {
    cleaned = cleaned.slice(0, maxLength);
    // Try to cut at a word boundary
    const lastSpace = cleaned.lastIndexOf(" ");
    if (lastSpace > maxLength * 0.8) {
      cleaned = cleaned.slice(0, lastSpace);
    }
    cleaned += "\n\n[Content truncated...]";
  }

  return cleaned;
}
