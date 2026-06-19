import { NextResponse } from "next/server";
import { normalizeMimoBaseUrl } from "@/lib/ai/mimo-provider";
import { getSetting } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Known Xiaomi MiMo direct API model IDs used as an offline fallback. */
const KNOWN_MIMO_MODELS = [
  "mimo-v2.5-pro",
  "mimo-v2.5",
  "mimo-v2-omni",
  "mimo-v2-flash",
  "mimo-v2-pro",
];

function isMiMoModelId(id: string): boolean {
  const normalized = id.toLowerCase();
  return normalized.includes("mimo") || normalized.includes("xiaomi");
}

/**
 * GET /api/mimo/models
 * Returns MiMo models from the configured OpenAI-compatible endpoint.
 * Falls back to the direct MiMo defaults when the API is unreachable.
 */
export async function GET() {
  const apiKey = getSetting("mimo_api_key") || "";
  if (!apiKey) {
    return NextResponse.json({
      supported: false,
      models: [],
      error: "No MiMo API key configured.",
    });
  }

  const baseUrl = normalizeMimoBaseUrl(
    getSetting("mimo_base_url") || "https://api.xiaomimimo.com/v1",
  );

  try {
    const res = await fetch(`${baseUrl}/v1/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15_000),
    });

    if (res.ok) {
      const json = await res.json();
      const availableIds: string[] = (json?.data || [])
        .map((m: { id: string }) => m.id)
        .filter(Boolean);

      // Prefer known MiMo IDs that the API confirms exist.
      const matched = KNOWN_MIMO_MODELS.filter((id) =>
        availableIds.includes(id),
      );

      if (matched.length > 0) {
        return NextResponse.json({
          supported: true,
          models: matched,
        });
      }

      const mimoIds = availableIds.filter(isMiMoModelId);
      return NextResponse.json({
        supported: true,
        models: mimoIds.length > 0 ? mimoIds : availableIds,
      });
    }

    // API unreachable or returned no matches — return the hardcoded list
    return NextResponse.json({
      supported: true,
      models: KNOWN_MIMO_MODELS,
    });
  } catch {
    // Cannot reach API — still return the known list
    return NextResponse.json({
      supported: true,
      models: KNOWN_MIMO_MODELS,
    });
  }
}
