import path from 'path';

export type ExtractedPage = { page: number | null; text: string };

// Pull plain text out of an uploaded file, keeping page boundaries for PDFs
// (so answers can cite a page number).
export async function extractText(buffer: Buffer, filename: string): Promise<ExtractedPage[]> {
  const ext = path.extname(filename).toLowerCase();

  if (ext === '.pdf') return extractPdf(buffer);
  if (ext === '.docx') return extractDocx(buffer);

  // .txt, .md, and other plain-text files
  return [{ page: null, text: buffer.toString('utf8') }];
}

export const SUPPORTED_EXTS = ['.pdf', '.txt', '.md', '.markdown', '.docx'];

async function extractPdf(buffer: Buffer): Promise<ExtractedPage[]> {
  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const res = await parser.getText();
    const pages = res.pages
      .filter((p) => p.text && p.text.trim())
      .map((p) => ({ page: p.num, text: p.text }));
    // Fallback to the concatenated text if per-page came back empty.
    return pages.length ? pages : [{ page: null, text: res.text || '' }];
  } finally {
    await parser.destroy().catch(() => {});
  }
}

async function extractDocx(buffer: Buffer): Promise<ExtractedPage[]> {
  const mammoth = await import('mammoth');
  const { value } = await mammoth.extractRawText({ buffer });
  return [{ page: null, text: value || '' }];
}
