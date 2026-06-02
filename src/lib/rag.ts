import db from './db';
import { extractText } from './extract';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export type DocRow = {
  id: number;
  filename: string;
  stored_path: string;
  ext: string;
  size: number;
  pages: number;
  created_at: number;
};

export type SearchResult = {
  id: number;
  document_id: number;
  page: number | null;
  content: string;
  filename: string;
  stored_path: string;
  score: number;
};

const UPLOAD_DIR = path.join(process.cwd(), 'data', 'uploads');

function ensureUploadDir() {
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// ---- Ingestion --------------------------------------------------------------
export async function ingestDocument(buffer: Buffer, filename: string) {
  ensureUploadDir();

  const ext = path.extname(filename).toLowerCase();
  const safeName = filename.replace(/[^\w.\- ]+/g, '_').slice(0, 120);
  const unique = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}_${safeName}`;
  const storedPath = path.join(UPLOAD_DIR, unique);
  fs.writeFileSync(storedPath, buffer);

  const pages = await extractText(buffer, filename);
  const pageCount = pages.filter((p) => p.page != null).length || pages.length;

  const now = Date.now();
  const info = db
    .prepare(
      `INSERT INTO documents (filename, stored_path, ext, size, pages, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(filename, storedPath, ext, buffer.length, pageCount, now);
  const documentId = Number(info.lastInsertRowid);

  // Chunk every page and store.
  const insert = db.prepare(
    'INSERT INTO chunks (document_id, page, ord, content) VALUES (?, ?, ?, ?)'
  );
  let ord = 0;
  db.exec('BEGIN');
  try {
    for (const p of pages) {
      for (const piece of chunkText(p.text)) {
        insert.run(documentId, p.page, ord++, piece);
      }
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  return { id: documentId, filename, pages: pageCount, chunks: ord, stored_path: storedPath };
}

// Split text into ~1000-char chunks on word boundaries, with a little overlap.
function chunkText(text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const size = 1000;
  const overlap = 150;
  const out: string[] = [];
  let i = 0;
  while (i < clean.length) {
    let end = Math.min(i + size, clean.length);
    if (end < clean.length) {
      const sp = clean.lastIndexOf(' ', end);
      if (sp > i + size * 0.5) end = sp;
    }
    const piece = clean.slice(i, end).trim();
    if (piece) out.push(piece);
    if (end >= clean.length) break;
    i = Math.max(end - overlap, i + 1);
  }
  return out;
}

// ---- Document management ----------------------------------------------------
export function listDocuments(): DocRow[] {
  return db
    .prepare('SELECT * FROM documents ORDER BY created_at DESC')
    .all() as DocRow[];
}

export function getDocument(id: number): DocRow | undefined {
  return db.prepare('SELECT * FROM documents WHERE id = ?').get(id) as DocRow | undefined;
}

export function deleteDocument(id: number) {
  const doc = getDocument(id);
  if (doc?.stored_path && fs.existsSync(doc.stored_path)) {
    try {
      fs.unlinkSync(doc.stored_path);
    } catch {
      /* file may already be gone */
    }
  }
  db.prepare('DELETE FROM chunks WHERE document_id = ?').run(id);
  db.prepare('DELETE FROM documents WHERE id = ?').run(id);
}

// ---- Retrieval (BM25 keyword search) ---------------------------------------
const STOPWORDS = new Set(
  'the a an and or but if then else of to in on for with as at by from is are was were be been being it its this that these those i you he she they we my your our their what which who how why when where do does did can could will would should there here not no yes'.split(
    ' '
  )
);

function tokenize(s: string): string[] {
  return (s.toLowerCase().match(/[a-z0-9]+/g) || []).filter(
    (t) => t.length > 1 && !STOPWORDS.has(t)
  );
}

export function searchChunks(
  query: string,
  documentId?: number,
  k = 5
): SearchResult[] {
  const qTokens = tokenize(query);
  if (qTokens.length === 0) return [];

  const rows = (
    documentId
      ? db
          .prepare(
            `SELECT c.id, c.document_id, c.page, c.content, d.filename, d.stored_path
             FROM chunks c JOIN documents d ON d.id = c.document_id
             WHERE c.document_id = ?`
          )
          .all(documentId)
      : db
          .prepare(
            `SELECT c.id, c.document_id, c.page, c.content, d.filename, d.stored_path
             FROM chunks c JOIN documents d ON d.id = c.document_id`
          )
          .all()
  ) as Omit<SearchResult, 'score'>[];

  if (rows.length === 0) return [];

  // Precompute per-chunk term frequencies once.
  const docs = rows.map((r) => {
    const tokens = tokenize(r.content);
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
    return { row: r, dl: tokens.length || 1, tf };
  });

  const N = docs.length;
  const avgdl = docs.reduce((s, d) => s + d.dl, 0) / N || 1;

  const df = new Map<string, number>();
  for (const term of new Set(qTokens)) {
    let c = 0;
    for (const d of docs) if (d.tf.has(term)) c++;
    df.set(term, c);
  }

  const k1 = 1.5;
  const b = 0.75;

  return docs
    .map((d) => {
      let score = 0;
      for (const term of qTokens) {
        const dfreq = df.get(term) || 0;
        const f = d.tf.get(term) || 0;
        if (dfreq === 0 || f === 0) continue;
        const idf = Math.log(1 + (N - dfreq + 0.5) / (dfreq + 0.5));
        score += (idf * (f * (k1 + 1))) / (f + k1 * (1 - b + (b * d.dl) / avgdl));
      }
      return { ...d.row, score };
    })
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}
