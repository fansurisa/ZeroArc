/**
 * GET /api/web-search?q=...&maxResults=5&maxPages=3
 *
 * Free local-first web search. Uses DuckDuckGo as default with Wikipedia
 * fallback for encyclopedic queries.
 *
 * Query params:
 * - q          (required) search query
 * - maxResults (optional, default 5, max 10) how many search results
 * - maxPages   (optional, default 3, max 5) how many result pages to fetch
 */

import { NextRequest, NextResponse } from "next/server";
import { webSearch, buildWebMeta } from "@/lib/web-search/search";
import { getSetting } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Simple in-memory rate limiter (per-process, resets on restart)
const RATE_WINDOW_MS = 5_000;
const RATE_MAX_REQUESTS = 5; // burst of 5 per 5s window
const rateLog: number[] = [];

function isRateLimited(): boolean {
  const now = Date.now();
  // Prune old entries
  while (rateLog.length > 0 && rateLog[0]! < now - RATE_WINDOW_MS) {
    rateLog.shift();
  }
  if (rateLog.length >= RATE_MAX_REQUESTS) return true;
  rateLog.push(now);
  return false;
}

export async function GET(req: NextRequest) {
  // Check if web search is globally enabled
  const enabled = getSetting("web_search_enabled");
  if (enabled === "false") {
    return NextResponse.json(
      { error: "Web search is disabled in Settings.", results: [], pages: [] },
      { status: 403 },
    );
  }

  if (isRateLimited()) {
    return NextResponse.json(
      {
        error:
          "Too many search requests. Please wait a few seconds before trying again.",
        results: [],
        pages: [],
      },
      { status: 429 },
    );
  }

  const { searchParams } = new URL(req.url);
  const query = searchParams.get("q")?.trim();

  if (!query || query.length < 2) {
    return NextResponse.json(
      {
        error: "Query must be at least 2 characters.",
        results: [],
        pages: [],
      },
      { status: 400 },
    );
  }

  if (query.length > 500) {
    return NextResponse.json(
      {
        error: "Query must be under 500 characters.",
        results: [],
        pages: [],
      },
      { status: 400 },
    );
  }

  const maxResults = Math.min(
    Math.max(parseInt(searchParams.get("maxResults") || "5", 10) || 5, 1),
    10,
  );
  const maxPages = Math.min(
    Math.max(parseInt(searchParams.get("maxPages") || "3", 10) || 0, 0),
    5,
  );

  // Read settings for defaults
  const configuredMaxResults = parseInt(
    getSetting("web_search_max_results") || "5",
    10,
  );
  const configuredMaxPages = parseInt(
    getSetting("web_search_max_pages") || "3",
    10,
  );
  const configuredTimeout = parseInt(
    getSetting("web_search_timeout") || "10",
    10,
  );

  const result = await webSearch({
    query,
    maxResults: maxResults || configuredMaxResults || 5,
    maxPages: maxPages || configuredMaxPages || 3,
    timeoutMs: configuredTimeout * 1000 || 10_000,
  });

  const meta = buildWebMeta(result);

  // Return safe JSON only — no raw HTML
  return NextResponse.json({
    query: result.query,
    results: result.results,
    pages: result.pages.map((p) => ({
      url: p.url,
      title: p.title,
      text: p.text,
      status: p.status,
      error: p.error,
    })),
    provider: result.provider,
    fallbackUsed: result.fallbackUsed ?? false,
    searchedAt: result.searchedAt,
    meta,
    error: result.error ?? null,
  });
}
