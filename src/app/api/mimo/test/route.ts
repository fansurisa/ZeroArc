import { NextResponse } from "next/server";
import { mimoProvider } from "@/lib/ai/mimo-provider";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mimo/test
 * Quick health check: sends a tiny prompt to MiMo and confirms it answers.
 */
export async function POST() {
  try {
    const result = await mimoProvider.healthCheck();
    if (result.ok) {
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: 200 },
    );
  } catch (e: any) {
    return NextResponse.json(
      { ok: false, error: String(e?.message || e) },
      { status: 200 },
    );
  }
}
