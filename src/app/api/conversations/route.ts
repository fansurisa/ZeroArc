import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const rows = db
    .prepare('SELECT id, title, updated_at FROM conversations ORDER BY updated_at DESC')
    .all();
  return NextResponse.json(rows);
}

export async function POST(req: NextRequest) {
  const now = Date.now();
  const info = db
    .prepare('INSERT INTO conversations (title, created_at, updated_at) VALUES (?, ?, ?)')
    .run('New chat', now, now);
  return NextResponse.json({ id: Number(info.lastInsertRowid) });
}
