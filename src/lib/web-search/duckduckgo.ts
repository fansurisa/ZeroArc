/**
 * DuckDuckGo free web search adapter.
 *
 * Uses the DuckDuckGo HTML (non-JS) endpoint at html.duckduckgo.com.
 * Parses the result list from the HTML response.
 *
 * Limitations:
 * - DDG may occasionally return a CAPTCHA / block if the rate is too high.
 * - The HTML structure may change; we try to be resilient with fallback parsing.
 * - This is free-tier, best-effort — no SLA.
 */

import type { SearchResult, SearchOptions } from "./types";

const DDG_HTML_URL = "https://html.duckduckgo.com/html/";
const DEFAULT_UA = "ZeroArc/1.0 (personal AI assistant; web-search)";

/**
 * Search DuckDuckGo and return a list of results.
 * Returns an empty array on failure (caller should fall back to Wikipedia).
 */
export async function searchDuckDuckGo(
  query: string,
  options: SearchOptions = {},
): Promise<SearchResult[]> {
  const { timeoutMs = 10_000, userAgent = DEFAULT_UA } = options;
  const max = Math.min(options.maxResults ?? 5, 20);

  const url = `${DDG_HTML_URL}?q=${encodeURIComponent(query)}`;

  let res: Response;
  try {
    res = await fetch(url, {
      headers: {
        "User-Agent": userAgent,
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    // Network error, DNS failure, timeout — surface as empty.
    return [];
  }

  if (!res.ok) {
    return [];
  }

  const html = await res.text().catch(() => "");
  if (!html) return [];

  return parseDdgHtml(html, max);
}

/**
 * Parse DuckDuckGo HTML results page.
 *
 * The DDG HTML endpoint returns a simple table-less structure:
 * ```
 * <a rel="nofollow" class="result__a" href="...">Title</a>
 * <a class="result__snippet">Snippet text</a>
 * ```
 *
 * Fallback: if the expected classes aren't found, try generic link extraction.
 */
function parseDdgHtml(html: string, max: number): SearchResult[] {
  const results: SearchResult[] = [];

  // Strategy 1: parse known DDG HTML result classes
  // Each result block has a link with class="result__a" and a snippet.
  const linkRe =
    /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRe = /<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;

  const links: Array<{ url: string; title: string }> = [];
  const snippets: string[] = [];

  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(html)) !== null && links.length < max) {
    const url = normalizeDdgUrl(stripHtml(m[1]!));
    if (!url) continue;
    links.push({ url, title: stripHtml(String(m[2]!)) });
  }
  while ((m = snippetRe.exec(html)) !== null && snippets.length < max) {
    snippets.push(stripHtml(String(m[1]!)));
  }

  for (let i = 0; i < links.length; i++) {
    results.push({
      title: links[i]!.title || links[i]!.url,
      url: links[i]!.url,
      snippet: snippets[i] || "",
      source: "duckduckgo" as const,
    });
  }

  // Strategy 2: if the known-class parsing returned nothing, try generic
  // link extraction from the page as a last resort.
  if (results.length === 0) {
    const genericLinks = parseGenericLinks(html, max);
    results.push(...genericLinks);
  }

  return results;
}

/** Normalize DDG result hrefs, including /l/?uddg= redirect URLs. */
function normalizeDdgUrl(raw: string): string {
  const decoded = stripHtml(raw).trim();

  try {
    const absolute = decoded.startsWith("//")
      ? `https:${decoded}`
      : decoded.startsWith("/")
        ? `https://duckduckgo.com${decoded}`
        : decoded;
    const url = new URL(absolute);
    const uddg = url.searchParams.get("uddg");
    if (uddg) return decodeURIComponent(uddg);
    if (url.protocol === "http:" || url.protocol === "https:") {
      return url.toString();
    }
  } catch {
    return "";
  }

  return "";
}

/** Strip HTML tags and decode entities from a raw string. */
function stripHtml(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/\s+/g, " ")
    .trim();
}

/** Crude generic link extraction — last resort when DDG HTML structure changes. */
function parseGenericLinks(html: string, max: number): SearchResult[] {
  const results: SearchResult[] = [];
  const re = /<a[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;

  // Skip internal DDG links and very short snippets
  const skipDomains = [
    "duckduckgo.com",
    "duck.com",
    "spreadprivacy.com",
    "127.0.0.1",
  ];

  while ((m = re.exec(html)) !== null && results.length < max) {
    const url = normalizeDdgUrl(m[1]!);
    if (!url) continue;
    const title = stripHtml(String(m[2]!)) || url;

    try {
      const host = new URL(url).hostname.toLowerCase();
      if (skipDomains.some((d) => host.includes(d))) continue;
    } catch {
      continue;
    }

    if (title.length > 0) {
      results.push({ title, url, snippet: "", source: "duckduckgo" });
    }
  }

  return results;
}
