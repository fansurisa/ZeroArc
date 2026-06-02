import { NextRequest, NextResponse } from 'next/server';
import { getDocument, deleteDocument } from '@/lib/rag';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const doc = getDocument(Number(params.id));
  if (!doc) return NextResponse.json({ error: 'not found' }, { status: 404 });
  return NextResponse.json(doc);
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  deleteDocument(Number(params.id));
  return NextResponse.json({ ok: true });
}
