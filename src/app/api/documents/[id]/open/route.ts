import { NextRequest, NextResponse } from 'next/server';
import { getDocument } from '@/lib/rag';
import { spawn } from 'child_process';
import fs from 'fs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Open the original file with its default app — on the PC running the server.
// (Handy when you're sitting at the PC; from your phone, use the View link.)
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const doc = getDocument(Number(params.id));
  if (!doc) return NextResponse.json({ error: 'not found' }, { status: 404 });
  if (!fs.existsSync(doc.stored_path)) {
    return NextResponse.json({ error: 'File is missing on disk.' }, { status: 404 });
  }

  try {
    if (process.platform === 'win32') {
      const child = spawn('cmd', ['/c', 'start', '', doc.stored_path], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [doc.stored_path], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [doc.stored_path], { detached: true, stdio: 'ignore' }).unref();
    }
    return NextResponse.json({ ok: true, path: doc.stored_path });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message || e) }, { status: 500 });
  }
}
