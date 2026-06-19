import { NextRequest, NextResponse } from "next/server";
import { readDay, writeNote } from "@/lib/daily-notes-fs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(
  _req: NextRequest,
  { params }: { params: { date: string } },
) {
  if (!DATE_RE.test(params.date)) {
    return NextResponse.json({ error: "invalid date" }, { status: 400 });
  }
  try {
    const { content, mtime } = readDay(params.date);
    return NextResponse.json({ content, mtime });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "read failed" },
      { status: 500 },
    );
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { date: string } },
) {
  if (!DATE_RE.test(params.date)) {
    return NextResponse.json({ error: "invalid date" }, { status: 400 });
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body.content !== "string") {
    return NextResponse.json({ error: "content required" }, { status: 400 });
  }
  try {
    const mtime = writeNote(params.date, body.content);
    return NextResponse.json({ ok: true, mtime });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "write failed" },
      { status: 500 },
    );
  }
}
