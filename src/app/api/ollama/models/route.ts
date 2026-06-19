import { NextResponse } from "next/server";
import { getSetting } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/ollama/models
 * Lists installed Ollama models by calling GET /api/tags.
 */
export async function GET() {
  const baseUrl = getSetting("ollama_base_url") || "http://localhost:11434";

  try {
    const res = await fetch(`${baseUrl}/api/tags`, {
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      return NextResponse.json({
        models: [],
        error: `Ollama returned status ${res.status}`,
      });
    }

    const json = await res.json();
    const models: { name: string; size?: number }[] = (json?.models || []).map(
      (m: { name: string; size?: number }) => ({
        name: m.name,
        size: m.size,
      }),
    );

    return NextResponse.json({ models });
  } catch {
    return NextResponse.json({
      models: [],
      error:
        "Cannot reach Ollama. Is it running at " + baseUrl + "?",
    });
  }
}
