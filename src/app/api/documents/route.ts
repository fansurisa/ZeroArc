import { NextRequest, NextResponse } from 'next/server';
import { ingestDocument, listDocuments } from '@/lib/rag';
import { SUPPORTED_EXTS } from '@/lib/extract';
import path from 'path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(listDocuments());
}

export async function POST(req: NextRequest) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Expected a file upload.' }, { status: 400 });
  }

  const file = form.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'No file provided.' }, { status: 400 });
  }

  const ext = path.extname(file.name).toLowerCase();
  if (!SUPPORTED_EXTS.includes(ext)) {
    return NextResponse.json(
      { error: `Unsupported type "${ext}". Allowed: ${SUPPORTED_EXTS.join(', ')}` },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length === 0) {
    return NextResponse.json({ error: 'File is empty.' }, { status: 400 });
  }

  try {
    const result = await ingestDocument(buffer, file.name);
    if (result.chunks === 0) {
      return NextResponse.json(
        { error: 'No readable text found in this file (is it a scanned image?).', ...result },
        { status: 200 }
      );
    }
    return NextResponse.json(result);
  } catch (e: any) {
    return NextResponse.json(
      { error: `Could not read this file: ${String(e?.message || e)}` },
      { status: 500 }
    );
  }
}
