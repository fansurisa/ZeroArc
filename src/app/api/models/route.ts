import { NextResponse } from "next/server";
import { fetchAndMergeModels } from "@/lib/deepseek";
import { getAllModels } from "@/lib/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/models
 * Attempts to fetch the latest model list from the DeepSeek /models endpoint
 * and merges it with the local registry. Falls back to the local list if the
 * upstream request fails.
 */
export async function GET() {
  try {
    await fetchAndMergeModels();
  } catch {
    // Graceful fallback — getAllModels() already has the local defaults
  }
  const models = getAllModels();
  return NextResponse.json({ models });
}
