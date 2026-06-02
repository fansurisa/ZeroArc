import { NextRequest, NextResponse } from 'next/server';
import { extractMemories } from '@/lib/memory';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Called by the chat UI after each assistant reply. Best-effort: extracts and
// stores any durable facts, returns what was newly saved (for a subtle UI hint).
export async function POST(req: NextRequest) {
  const { conversationId } = await req.json();
  const convId = Number(conversationId);
  if (!convId) return NextResponse.json({ saved: [] });
  const saved = await extractMemories(convId);
  return NextResponse.json({ saved });
}
