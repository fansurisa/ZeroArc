/**
 * Wikipedia free search adapter.
 *
 * Uses the official Wikipedia REST API (no key required, rate-limited).
 * Serves as a stable fallback when DuckDuckGo is unavailable and the
 * query looks encyclopedic.
 *
 * API docs: https://en.wikipedia.org/api/rest_v1/
 */

import type { SearchResult, SearchOptions } from "./types";

const WIKI_API = "https://en.wikipedia.org/w/api.php";
const DEFAULT_UA =
  "ZeroArc/1.0 (personal AI assistant; wikipedia-search)";

/**
 * Search Wikipedia for a query. Returns article titles, snippets, and URLs.
 * Falls back gracefully — returns an empty array on any error.
 */
export async function searchWikipedia(
  query: string,
  options: SearchOptions = {},
): Promise<SearchResult[]> {
  const { timeoutMs = 10_000, userAgent = DEFAULT_UA } = options;
  const max = Math.min(options.maxResults ?? 5, 20);

  // Wikipedia's opensearch-like API via `action=query&list=search`
  const params = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: query,
    srlimit: String(max),
    format: "json",
    origin: "*",
  });

  let res: Response;
  try {
    res = await fetch(`${WIKI_API}?${params.toString()}`, {
      headers: {
        "User-Agent": userAgent,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return [];
  }

  if (!res.ok) return [];

  let data: WikipediaSearchResponse;
  try {
    data = await res.json();
  } catch {
    return [];
  }

  if (!data?.query?.search?.length) return [];

  return data.query.search.slice(0, max).map((item) => ({
    title: item.title,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, "_"))}`,
    snippet: stripHtml(item.snippet),
    source: "wikipedia" as const,
  }));
}

/**
 * Heuristic: is this query likely encyclopedic?
 * Used by the orchestrator to decide whether to try Wikipedia as fallback.
 */
export function isEncyclopedicQuery(query: string): boolean {
  const lower = query.toLowerCase();

  // Named entities, definitions, concepts — typically encyclopedic
  const encyclopedicPatterns = [
    /^what (is|are|was|were)\s/i,
    /^who (is|are|was|were)\s/i,
    /^define\s/i,
    /^definition of\s/i,
    /^tell me about\s/i,
    /history of\s/i,
    /biography of\s/i,
    /meaning of\s/i,
    /explain\s/i,
  ];

  // Current events / real-time queries — NOT encyclopedic
  const realtimePatterns = [
    /\b(latest|sekarang|hari ini|today|current|recent|news|berita)\b/i,
    /\b(harga|price|stock|cuaca|weather)\b/i,
    /\b(202[4-9]|2030)\b/, // recent/future year mentions
  ];

  // If it matches a realtime pattern, it's not encyclopedic
  if (realtimePatterns.some((p) => p.test(lower))) return false;

  // If it matches an encyclopedic pattern, it likely is
  if (encyclopedicPatterns.some((p) => p.test(lower))) return true;

  // Default: if the query is a short noun phrase (no question words, no
  // action verbs), treat as potentially encyclopedic.
  const wordCount = lower.split(/\s+/).length;
  if (wordCount <= 5 && !/[?!]/.test(lower)) return true;

  return false;
}

// ── Internal helpers ──────────────────────────────────────────────────────

interface WikipediaSearchResponse {
  query?: {
    search?: Array<{
      title: string;
      snippet: string;
    }>;
  };
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/\s+/g, " ")
    .trim();
}
