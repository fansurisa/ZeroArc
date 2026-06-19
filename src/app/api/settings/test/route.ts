import { NextResponse } from "next/server";
import { getProviderType } from "@/lib/ai/providers";
import { deepseekProvider } from "@/lib/ai/deepseek-provider";
import { ollamaProvider } from "@/lib/ai/ollama-provider";
import { mimoProvider } from "@/lib/ai/mimo-provider";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/settings/test
 * Tests the connection for the currently selected AI provider.
 * Reads ai_provider from settings to decide which provider to test.
 */
export async function POST() {
  const providerType = getProviderType();
  const provider =
    providerType === "ollama"
      ? ollamaProvider
      : providerType === "mimo"
        ? mimoProvider
        : deepseekProvider;

  try {
    const result = await provider.healthCheck();
    if (result.ok) {
      return NextResponse.json({
        ok: true,
        provider: providerType,
      });
    }
    return NextResponse.json(
      {
        ok: false,
        provider: providerType,
        error: result.error || "Connection test failed",
      },
      { status: 200 },
    );
  } catch (e: any) {
    return NextResponse.json(
      {
        ok: false,
        provider: providerType,
        error: String(e?.message || e),
      },
      { status: 200 },
    );
  }
}
