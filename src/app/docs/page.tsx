'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { FileText, ChevronLeft } from 'lucide-react';
import ThemeToggle from '@/components/ThemeToggle';

type Doc = {
  id: number;
  filename: string;
  stored_path: string;
  ext: string;
  size: number;
  pages: number;
  created_at: number;
};

type Source = {
  n: number;
  documentId: number;
  filename: string;
  page: number | null;
  stored_path: string;
  snippet: string;
};

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default function DocsPage() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [question, setQuestion] = useState('');
  const [scope, setScope] = useState<string>('all');
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState('');
  const [sources, setSources] = useState<Source[]>([]);
  const [askError, setAskError] = useState('');

  async function loadDocs() {
    const d = await fetch('/api/documents').then((r) => r.json());
    setDocs(d);
  }
  useEffect(() => {
    loadDocs();
  }, []);

  async function onUpload() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/documents', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok || data.error) {
        setUploadMsg({ ok: false, text: data.error || 'Upload failed.' });
      } else {
        setUploadMsg({
          ok: true,
          text: `Added "${data.filename}" — ${data.pages} page(s), ${data.chunks} chunks indexed.`,
        });
        if (fileRef.current) fileRef.current.value = '';
        loadDocs();
      }
    } catch (e) {
      setUploadMsg({ ok: false, text: String(e) });
    } finally {
      setUploading(false);
    }
  }

  async function ask() {
    const q = question.trim();
    if (!q || asking) return;
    setAsking(true);
    setAnswer('');
    setSources([]);
    setAskError('');
    try {
      const res = await fetch('/api/docs/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, documentId: scope === 'all' ? undefined : Number(scope) }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setAskError(data.error || 'Something went wrong.');
      } else {
        setAnswer(data.answer);
        setSources(data.sources || []);
      }
    } catch (e) {
      setAskError(String(e));
    } finally {
      setAsking(false);
    }
  }

  async function openOnPc(id: number) {
    const res = await fetch(`/api/documents/${id}/open`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok || data.error) alert(data.error || 'Could not open the file.');
  }

  async function removeDoc(id: number) {
    if (!confirm('Delete this document and its index?')) return;
    await fetch(`/api/documents/${id}`, { method: 'DELETE' });
    loadDocs();
  }

  return (
    <div className="container">
      <div className="topbar">
        <Link href="/" className="brand">
          ZeroArc
        </Link>
        <div className="row">
          <ThemeToggle />
          <Link href="/" className="pill">
            <ChevronLeft size={15} /> Home
          </Link>
        </div>
      </div>

      <h2 className="page-title">
        <FileText /> Documents
      </h2>
      <p className="sub">
        Upload your files, then ask questions about them. Answers cite the exact source — with the
        file path, a View link, and an Open-on-PC button. Everything stays on your PC.
      </p>

      {/* Upload */}
      <div className="card" style={{ marginBottom: 20 }}>
        <h3>Upload a document</h3>
        <p style={{ marginBottom: 12 }}>PDF, TXT, MD, or DOCX.</p>
        <div className="row">
          <input ref={fileRef} type="file" accept=".pdf,.txt,.md,.markdown,.docx" className="input" style={{ flex: 1 }} />
          <button className="btn" onClick={onUpload} disabled={uploading}>
            {uploading ? 'Indexing…' : 'Upload'}
          </button>
        </div>
        {uploadMsg && (
          <p className={`note ${uploadMsg.ok ? 'ok' : 'err'}`} style={{ marginTop: 10 }}>
            {uploadMsg.text}
          </p>
        )}
      </div>

      {/* Ask */}
      {docs.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3>Ask your documents</h3>
          <textarea
            className="textarea"
            style={{ minHeight: 60, marginTop: 8 }}
            placeholder="e.g. What are the key dates mentioned?"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) ask();
            }}
          />
          <div className="row" style={{ marginTop: 10 }}>
            <select value={scope} onChange={(e) => setScope(e.target.value)} style={{ width: 'auto', flex: 1 }}>
              <option value="all">All documents</option>
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.filename}
                </option>
              ))}
            </select>
            <button className="btn" onClick={ask} disabled={asking}>
              {asking ? 'Searching…' : 'Ask'}
            </button>
          </div>

          {askError && <p className="note err" style={{ marginTop: 10 }}>{askError}</p>}

          {answer && (
            <div style={{ marginTop: 16 }}>
              <div className="bubble" style={{ maxWidth: '100%' }}>
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{answer}</ReactMarkdown>
              </div>

              {sources.length > 0 && (
                <div style={{ marginTop: 14 }}>
                  <div className="muted note" style={{ marginBottom: 6 }}>SOURCES</div>
                  {sources.map((s) => (
                    <div key={s.n} className="source">
                      <div className="row" style={{ justifyContent: 'space-between' }}>
                        <strong>
                          [{s.n}] {s.filename}
                          {s.page != null ? ` · p.${s.page}` : ''}
                        </strong>
                        <div className="row">
                          <a className="btn secondary" href={`/api/documents/${s.documentId}/file`} target="_blank" rel="noreferrer" style={{ padding: '5px 10px' }}>
                            View
                          </a>
                          <button className="btn secondary" onClick={() => openOnPc(s.documentId)} style={{ padding: '5px 10px' }}>
                            Open on PC
                          </button>
                        </div>
                      </div>
                      <div className="path">{s.stored_path}</div>
                      <div className="snippet muted">{s.snippet}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Library */}
      <div className="row" style={{ marginBottom: 10 }}>
        <h3 style={{ margin: 0 }}>Your library</h3>
        <div className="spacer" />
        <span className="pill">{docs.length} doc(s)</span>
      </div>

      {docs.length === 0 ? (
        <p className="muted">No documents yet. Upload one above to get started.</p>
      ) : (
        docs.map((d) => (
          <div key={d.id} className="doc-item">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="title doc-title">
                <FileText size={15} /> {d.filename}
              </span>
              <span className="meta">
                {d.pages} page(s) · {fmtSize(d.size)}
              </span>
            </div>
            <div className="path">{d.stored_path}</div>
            <div className="row" style={{ marginTop: 8 }}>
              <a className="btn secondary" href={`/api/documents/${d.id}/file`} target="_blank" rel="noreferrer" style={{ padding: '6px 12px' }}>
                View
              </a>
              <button className="btn secondary" onClick={() => openOnPc(d.id)} style={{ padding: '6px 12px' }}>
                Open on PC
              </button>
              <div className="spacer" />
              <button className="btn danger" onClick={() => removeDoc(d.id)} style={{ padding: '6px 12px' }}>
                Delete
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
