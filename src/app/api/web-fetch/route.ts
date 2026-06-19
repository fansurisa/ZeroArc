/**
 * POST /api/web-fetch
 *
 * Fetch and extract text from a single URL provided by the user.
 *
 * Body: { url: string }
 * Returns: { url, title, text, status, error? }
 */

import { NextRequest, NextResponse } from "next/server";
import { fetchAndExtractPage } from "@/lib/web-search/fetch-page";
import { getSetting } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  // Check if web search is globally enabled
  const enabled = getSetting("web_search_enabled");
  if (enabled === "false") {
    return NextResponse.json(
      { error: "Web fetch is disabled in Settings." },
      { status: 403 },
    );
  }

  let body: { url?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400 },
    );
  }

  const url = typeof body.url === "string" ? body.url.trim() : "";
  if (!url) {
    return NextResponse.json(
      { error: "Missing `url` in request body." },
      { status: 400 },
    );
  }

  if (url.length > 2048) {
    return NextResponse.json(
      { error: "URL is too long." },
      { status: 400 },
    );
  }

  // Validate protocol
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      return NextResponse.json(
        { error: "Only http/https URLs are supported." },
        { status: 400 },
      );
    }
  } catch {
    return NextResponse.json(
      { error: "Invalid URL." },
      { status: 400 },
    );
  }

  const configuredTimeout = parseInt(
    getSetting("web_search_timeout") || "10",
    10,
  );

  const page = await fetchAndExtractPage(url, {
    maxLength: 30_000,
    timeoutMs: configuredTimeout * 1000 || 10_000,
  });

  return NextResponse.json({
    url: page.url,
    title: page.title,
    text: page.text,
    status: page.status,
    error: page.error || null,
  });
}
