import { NextResponse } from "next/server";
import { stopPolling, getBotStatus } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  stopPolling();
  return NextResponse.json({
    ok: true,
    status: getBotStatus(),
  });
}
