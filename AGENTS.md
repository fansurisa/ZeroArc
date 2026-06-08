# AGENTS.md — Rules for AI coding agents working on ZeroArc

> This file is read automatically by AI coding tools (Zed, Cursor, Claude Code, etc.).
> Follow it to avoid breaking the running app. ZeroArc is a local self-hosted personal AI
> hub: Next.js 14 (App Router) + Node's built-in SQLite + the DeepSeek API. It runs on the
> user's PC and is opened from their phone over Wi-Fi.

---

## 🚨 CRITICAL: avoid the "Cannot find module './NNN.js'" error

This recurring error is **NOT a code bug** — it's a corrupted Next.js dev cache (`.next/`),
caused by the webpack dev server getting confused when many files change at once while it is
recompiling (common when an AI agent edits several files quickly).

**Rules to prevent it:**

1. **Only ONE dev server may run at a time.** Never start a second `npm run dev`. Before
   starting one, stop any existing server first. The safest way to (re)start is the launcher
   `START-ZeroArc.bat`, which kills whatever holds port 3000 and clears `.next` before starting.
2. **Do NOT run `npm run build` while `npm run dev` is running.** They share the `.next` folder
   and will corrupt each other. Stop dev first if you need to build.
3. **After editing `next.config.js`, restart the dev server.** Config changes are not hot-reloaded.
4. **Prefer fewer, larger edits over many rapid tiny saves** when the dev server is live.

**If the error appears anyway, recover like this (do not "debug" the code):**
```
1. Stop the dev server (close its terminal / Ctrl+C).
2. Delete the .next folder.
3. Start it again (double-click START-ZeroArc.bat, or `npm run dev`).
```
On Windows, also make sure no orphaned Next workers survive — kill the whole tree:
`taskkill /F /T /PID <pid>` (in PowerShell the variable must NOT be named `$pid` — that's
read-only; use `$procId`).

---

## How to run

- Dev: `npm run dev` (binds `0.0.0.0:3000` so the phone can reach it). Or `START-ZeroArc.bat`.
- Build: `npm run build` (only when dev is stopped).
- There is no test suite. Verify changes by loading pages and checking the terminal for errors.

---

## Code conventions & gotchas (read before editing)

### Storage = Node's built-in `node:sqlite` (NOT better-sqlite3)
- Defined in `src/lib/db.ts`. `better-sqlite3` is intentionally avoided (it needs Visual
  Studio build tools that aren't installed). Do not add it back.
- The connection opens **lazily** via a Proxy so it never opens at build time.
- ⚠️ `db.prepare(...).get()` / `.all()` return **null-prototype** row objects. Next.js throws
  *"Only plain objects can be passed to Client Components"* if you pass these from a Server
  Component into a Client Component. **Always `.map()` rows into plain `{ ... }` objects first.**
  (See `src/app/chat/[id]/page.tsx` for the pattern.)

### AI provider = DeepSeek (OpenAI-compatible)
- Base URL `https://api.deepseek.com`; models `deepseek-chat` and `deepseek-reasoner`.
  Client in `src/lib/deepseek.ts`. The API key is stored server-side in the SQLite `settings`
  table (Settings page) — **never expose it to the browser/client**.
- ⚠️ **DeepSeek has no embeddings endpoint.** Do not add one. Document search (RAG) uses local
  **BM25 keyword retrieval** in `src/lib/rag.ts`. (A future upgrade could use Ollama embeddings.)

### Framework
- **Stay on Next.js 14.2.x.** Do not upgrade to 15 without care — route handler `params` would
  become async and many files would need changes.
- API route handlers should set `export const runtime = 'nodejs'` and
  `export const dynamic = 'force-dynamic'` (they use SQLite / the file system).


### Design tokens must stay in sync
- CSS custom properties are defined in `src/app/globals.css` (lines 1–52).
- The canonical token table lives in .
- ⚠️ **When you add, change, or remove a design token** in , you **must** update the Design Tokens table in  as well.
- When adding a new component pattern or accessibility rule, document it in .
### Privacy
- All user data lives in the local `data/` folder (chats, memories, documents, settings) and is
  gitignored. Only the prompts the user sends go out to DeepSeek. Keep it that way.

---

## Project map
- `src/app/` — pages: `/` dashboard, `/settings`, `/memory`, `/docs`, `/chat/new`, `/chat/[id]`.
- `src/app/api/` — chat (streaming), conversations, settings, memory (+extract), documents, docs/ask.
- `src/lib/` — `db.ts` (SQLite), `deepseek.ts` (LLM), `memory.ts` (cross-chat memory), `rag.ts`
  (document indexing + BM25 search), `extract.ts` (PDF/DOCX/TXT text extraction).
- `data/` — SQLite db + `data/uploads/` (original document files). Never commit.
- Docs: `PRD.md`, `TASKS.md`, `RUN.md`, this file.
