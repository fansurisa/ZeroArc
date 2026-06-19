import { NextRequest, NextResponse } from "next/server";
import { getSetting } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/ollama/test
 * Tests the Ollama connection by calling GET /api/version.
 * Also attempts to list models to confirm the instance is healthy.
 */
export async function POST(req: NextRequest) {
  const baseUrl = getSetting("ollama_base_url") || "http://localhost:11434";

  try {
    const versionRes = await fetch(`${baseUrl}/api/version`, {
      signal: AbortSignal.timeout(5_000),
    });

    if (!versionRes.ok) {
      return NextResponse.json({
        ok: false,
        error: `Ollama returned status ${versionRes.status}`,
      });
    }

    const versionJson = await versionRes.json();
    const version = versionJson?.version || "unknown";

    // Also list models for a richer test result
    let modelCount = 0;
    try {
      const modelsRes = await fetch(`${baseUrl}/api/tags`, {
        signal: AbortSignal.timeout(5_000),
      });
      if (modelsRes.ok) {
        const modelsJson = await modelsRes.json();
        modelCount = (modelsJson?.models || []).length;
      }
    } catch {
      // Models listing is optional for the test result
    }

    return NextResponse.json({
      ok: true,
      version,
      modelCount,
      baseUrl,
    });
  } catch {
    return NextResponse.json({
      ok: false,
      error: "Ollama is not running. Start Ollama, then try again.",
    });
  }
}
