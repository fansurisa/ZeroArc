/**
 * Web Search — shared types for the free local-first web search adapter.
 *
 * All providers return the same shapes so callers don't care which
 * backend was used (DuckDuckGo, Wikipedia, direct fetch, future paid APIs).
 */

export type SearchResult = {
  /** Result title (may be empty for raw URLs). */
  title: string;
  /** Full URL of the result. */
  url: string;
  /** Short text excerpt / snippet from the search provider. */
  snippet: string;
  /** Which provider returned this result. */
  source: "duckduckgo" | "wikipedia" | "direct";
};

export type FetchedPage = {
  /** The URL that was fetched. */
  url: string;
  /** Extracted page title (or empty string). */
  title: string;
  /** Cleaned / readable text content. */
  text: string;
  /** HTTP status code (200 = success). */
  status: number;
  /** Error message if the fetch failed. */
  error?: string;
};

/** Search options shared across all providers. */
export type SearchOptions = {
  /** Maximum number of results to return (default 5). */
  maxResults?: number;
  /** Timeout in ms for the upstream request (default 10_000). */
  timeoutMs?: number;
  /** User-Agent header sent to upstream servers. */
  userAgent?: string;
};

/** What the orchestrator returns. */
export type WebSearchResult = {
  /** The original query. */
  query: string;
  /** List of search results from the selected provider(s). */
  results: SearchResult[];
  /** Fetched page content for the top N results (may be empty). */
  pages: FetchedPage[];
  /** Which provider was used. */
  provider: SearchResult["source"];
  /** ISO timestamp of when the search was performed. */
  searchedAt: string;
  /** If the primary provider failed and we fell back. */
  fallbackUsed?: boolean;
  /** All queries that were attempted (original + expanded). */
  queriesTried?: string[];
  /** Whether query expansion was used to get results. */
  expansionUsed?: boolean;
  /** Aggregate error message if everything failed. */
  error?: string;
};

/** URL pattern for detecting whether a user message is a direct URL. */
const URL_RE =
  /^https?:\/\/([\w-]+\.)+[\w-]+(\/[/\w\-._~:?#[\]@!$&'()*+,;=%]*)?$/i;

/** Check whether a string is a standalone URL the user wants to fetch. */
export function isDirectUrl(input: string): boolean {
  const trimmed = input.trim();
  return URL_RE.test(trimmed) && trimmed.length < 2048;
}
