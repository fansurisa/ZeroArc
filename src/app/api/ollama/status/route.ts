import { NextResponse } from "next/server";
import { getSetting } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/ollama/status
 * Checks whether Ollama is running at the configured base URL.
 * Calls GET /api/version on the Ollama instance.
 */
export async function GET() {
  const baseUrl = getSetting("ollama_base_url") || "http://localhost:11434";

  try {
    const res = await fetch(`${baseUrl}/api/version`, {
      signal: AbortSignal.timeout(5_000),
    });

    if (!res.ok) {
      return NextResponse.json({
        running: false,
        error: `Ollama returned status ${res.status}`,
      });
    }

    const json = await res.json();
    return NextResponse.json({
      running: true,
      version: json?.version || null,
      baseUrl,
    });
  } catch {
    return NextResponse.json({
      running: false,
      error: "Ollama is not running. Start Ollama, then try again.",
      baseUrl,
    });
  }
}
