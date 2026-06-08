import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
import { EventRow as Row, rowToEvent } from "@/lib/eventRow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  const row = db
    .prepare("SELECT * FROM events WHERE id = ?")
    .get(params.id) as Row | undefined;
  if (!row) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ event: rowToEvent(row) });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const b = await req.json();
  // Whitelist of patchable columns → DB column names.
  const map: Record<string, string> = {
    title: "title",
    description: "description",
    date: "date",
    time: "time",
    type: "type",
    completed: "completed",
    notified: "notified",
  };
  const sets: string[] = [];
  const vals: unknown[] = [];
  for (const [key, col] of Object.entries(map)) {
    if (key in b) {
      sets.push(`${col} = ?`);
      if (key === "completed" || key === "notified") {
        vals.push(b[key] ? 1 : 0);
      } else {
        vals.push(b[key] ?? null);
      }
    }
  }
  if (sets.length === 0) return NextResponse.json({ ok: true });
  vals.push(params.id);
  db.prepare(`UPDATE events SET ${sets.join(", ")} WHERE id = ?`).run(...vals);
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  db.prepare("DELETE FROM events WHERE id = ?").run(params.id);
  return NextResponse.json({ ok: true });
}
