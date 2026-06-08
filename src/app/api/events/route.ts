import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
import crypto from "crypto";
import { EventRow as Row, rowToEvent } from "@/lib/eventRow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const rows = db
    .prepare("SELECT * FROM events ORDER BY date ASC, time ASC")
    .all() as Row[];
  return NextResponse.json({ events: rows.map(rowToEvent) });
}

export async function POST(req: NextRequest) {
  const b = await req.json();
  if (!b?.title || !b?.date || !b?.type) {
    return NextResponse.json({ error: "missing fields" }, { status: 400 });
  }
  const id =
    typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO events
       (id, title, description, date, time, type, source, chat_id, message_id, completed, notified, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`,
  ).run(
    id,
    String(b.title),
    b.description ?? null,
    String(b.date),
    b.time ?? null,
    String(b.type),
    b.source ?? null,
    b.chatId ?? null,
    b.messageId ?? null,
    createdAt,
  );
  const row = db.prepare("SELECT * FROM events WHERE id = ?").get(id) as Row;
  return NextResponse.json({ event: rowToEvent(row) });
}
