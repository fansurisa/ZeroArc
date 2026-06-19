import { NextResponse } from "next/server";
import { getBotStatus } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getBotStatus());
}
