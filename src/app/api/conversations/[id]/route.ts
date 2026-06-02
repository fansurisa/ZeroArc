import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const conversation = db
    .prepare('SELECT id, title FROM conversations WHERE id = ?')
    .get(id);
  if (!conversation) return NextResponse.json({ error: 'not found' }, { status: 404 });

  const messages = db
    .prepare(
      'SELECT id, role, content FROM messages WHERE conversation_id = ? ORDER BY id ASC'
    )
    .all(id);
  return NextResponse.json({ conversation, messages });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const { title } = await req.json();
  if (typeof title === 'string' && title.trim()) {
    db.prepare('UPDATE conversations SET title = ? WHERE id = ?').run(title.trim(), id);
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  db.prepare('DELETE FROM messages WHERE conversation_id = ?').run(id);
  db.prepare('DELETE FROM conversations WHERE id = ?').run(id);
  return NextResponse.json({ ok: true });
}
