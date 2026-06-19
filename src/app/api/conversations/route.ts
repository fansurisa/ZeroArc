import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const rows = db
    .prepare(
      "SELECT id, title, updated_at FROM conversations WHERE source = ? ORDER BY updated_at DESC",
    )
    .all("web");
  return NextResponse.json(rows);
}

export async function POST(req: NextRequest) {
  const now = Date.now();
  const info = db
    .prepare(
      "INSERT INTO conversations (title, source, created_at, updated_at) VALUES (?, ?, ?, ?)",
    )
    .run("New chat", "web", now, now);
  return NextResponse.json({ id: Number(info.lastInsertRowid) });
}
