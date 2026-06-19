import { NextRequest, NextResponse } from "next/server";
import { analyzeMemoriesForCleanup } from "@/lib/memory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/memory/cleanup/analyze
 *
 * Loads active memories, runs deterministic duplicate + low-value detection,
 * optionally calls the LLM to refine grouping and merge wording.
 *
 * Returns suggestions only — does NOT modify the database.
 *
 * Body (optional):
 *   { useLLM?: boolean }  — defaults to true
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const useLLM = body.useLLM !== false;

    const analysis = await analyzeMemoriesForCleanup({ useLLM });
    return NextResponse.json(analysis);
  } catch (e: any) {
    return NextResponse.json(
      { error: e?.message || "Analysis failed" },
      { status: 500 },
    );
  }
}
