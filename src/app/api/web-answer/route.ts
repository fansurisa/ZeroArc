/**
 * POST /api/web-answer
 *
 * Run a web search, build LLM context, and optionally send the context
 * as part of a chat completion (non-streaming). Used for quick Q&A with
 * web grounding.
 *
 * This is OPTIONAL — the primary integration path is through the chat
 * route (POST /api/chat) which can inject web context before the LLM call.
 * This endpoint is for standalone "search + answer" without saving to chat.
 *
 * Body: {
 *   query: string,
 *   maxResults?: number,
 *   maxPages?: number,
 *   generateAnswer?: boolean  // if true, also runs an LLM completion
 * }
 */

import { NextRequest, NextResponse } from "next/server";
import { webSearch, buildWebContext, buildWebMeta } from "@/lib/web-search/search";
import { getSetting } from "@/lib/db";
import { getProviderType, getDefaultModelForProvider } from "@/lib/ai/providers";
import { deepseekProvider } from "@/lib/ai/deepseek-provider";
import { ollamaProvider } from "@/lib/ai/ollama-provider";
import { buildSystemPrompt } from "@/lib/memory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const enabled = getSetting("web_search_enabled");
  if (enabled === "false") {
    return NextResponse.json(
      { error: "Web search is disabled in Settings." },
      { status: 403 },
    );
  }

  let body: {
    query?: string;
    maxResults?: number;
    maxPages?: number;
    generateAnswer?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400 },
    );
  }

  const query = typeof body.query === "string" ? body.query.trim() : "";
  if (!query || query.length < 2) {
    return NextResponse.json(
      { error: "Query must be at least 2 characters." },
      { status: 400 },
    );
  }

  if (query.length > 500) {
    return NextResponse.json(
      { error: "Query is too long." },
      { status: 400 },
    );
  }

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

  // Run search
  const result = await webSearch({
    query,
    maxResults: body.maxResults || configuredMaxResults || 5,
    maxPages: body.maxPages || configuredMaxPages || 3,
    timeoutMs: configuredTimeout * 1000 || 10_000,
  });

  const meta = buildWebMeta(result);
  const context = buildWebContext(result);

  let answer: string | undefined;

  // Optionally generate an LLM answer with web context
  if (body.generateAnswer && context) {
    const providerType = getProviderType();
    const provider =
      providerType === "ollama" ? ollamaProvider : deepseekProvider;
    const model = getDefaultModelForProvider();

    try {
      const systemPrompt = buildSystemPrompt();
      const messages = [
        { role: "system" as const, content: systemPrompt },
        {
          role: "user" as const,
          content: `${context}\n\nUser question: ${query}`,
        },
      ];

      answer = await provider.chatComplete(
        messages,
        model,
      );
    } catch (e: any) {
      answer = `[Could not generate answer: ${String(e?.message || e)}]`;
    }
  }

  return NextResponse.json({
    query: result.query,
    results: result.results,
    pages: result.pages.map((p) => ({
      url: p.url,
      title: p.title,
      text: p.text.slice(0, 500), // don't return full page text to client
      status: p.status,
      error: p.error,
    })),
    provider: result.provider,
    fallbackUsed: result.fallbackUsed ?? false,
    searchedAt: result.searchedAt,
    meta,
    context: context.slice(0, 500), // preview only
    answer,
    error: result.error ?? null,
  });
}
