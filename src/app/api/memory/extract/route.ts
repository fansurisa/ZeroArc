import { NextRequest, NextResponse } from "next/server";
import { extractMemories } from "@/lib/memory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Called by the chat UI after each assistant reply. Best-effort: extracts and
// stores any durable/temporary facts, returns what was newly saved with
// classification info (for a subtle UI hint with type badge).
export async function POST(req: NextRequest) {
  const { conversationId } = await req.json();
  const convId = Number(conversationId);
  if (!convId)
    return NextResponse.json({
      saved: [],
      kinds: [],
      expiries: [],
      skippedLowValue: [],
      skippedDuplicate: [],
      merged: [],
      calendarEvents: [],
    });
  const {
    saved,
    kinds,
    expiries,
    skippedLowValue,
    skippedDuplicate,
    merged,
    calendarEvents,
  } = await extractMemories(convId);
  return NextResponse.json({
    saved,
    kinds,
    expiries,
    skippedLowValue,
    skippedDuplicate,
    merged,
    calendarEvents,
  });
}
