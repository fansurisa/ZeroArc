import { NextRequest, NextResponse } from "next/server";
import { listDaysInRange } from "@/lib/daily-notes-fs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const start = req.nextUrl.searchParams.get("start") || "0000-00-00";
  const end = req.nextUrl.searchParams.get("end") || "9999-99-99";
  try {
    return NextResponse.json({ entries: listDaysInRange(start, end) });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "read failed" },
      { status: 500 },
    );
  }
}
