import { NextResponse } from "next/server";
import { startPolling, getBotStatus } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const result = startPolling();
  return NextResponse.json({
    ...result,
    status: getBotStatus(),
  });
}
