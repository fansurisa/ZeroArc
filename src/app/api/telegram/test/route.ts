import { NextResponse } from "next/server";
import { validateBotToken, getBotStatus } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const result = await validateBotToken();
  const status = getBotStatus();

  return NextResponse.json({
    ok: result.valid,
    botUsername: result.botUsername,
    error: result.error,
    status,
  });
}
