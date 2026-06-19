import { NextResponse } from "next/server";
import { normalizeMimoModelId } from "@/lib/ai/mimo-provider";
import { getSetting } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/mimo/status
 * Returns whether MiMo is configured and its base URL.
 * Never returns the API key.
 */
export async function GET() {
  const apiKey = getSetting("mimo_api_key") || "";
  const baseUrl =
    getSetting("mimo_base_url") || "https://api.xiaomimimo.com/v1";
  const defaultModel = normalizeMimoModelId(
    getSetting("mimo_default_model") || "mimo-v2.5-pro",
  );

  return NextResponse.json({
    configured: apiKey.length > 0,
    baseUrl,
    defaultModel,
  });
}
