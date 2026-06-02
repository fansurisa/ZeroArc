import { NextRequest, NextResponse } from 'next/server';
import { getDocument } from '@/lib/rag';
import fs from 'fs';
import path from 'path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.markdown': 'text/markdown; charset=utf-8',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

// Serve the raw file so it opens in the browser (works on phone and PC).
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const doc = getDocument(Number(params.id));
  if (!doc || !fs.existsSync(doc.stored_path)) {
    return new NextResponse('Not found', { status: 404 });
  }
  const data = fs.readFileSync(doc.stored_path);
  const ext = path.extname(doc.filename).toLowerCase();
  return new NextResponse(data, {
    headers: {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Disposition': `inline; filename="${encodeURIComponent(doc.filename)}"`,
      'Cache-Control': 'no-store',
    },
  });
}
