# Changelog

All notable changes to ZeroArc will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Added
- Public GitHub release preparation
- README, LICENSE (MIT), CONTRIBUTING, SECURITY docs
- GitHub issue templates (bug report, feature request)
- GitHub pull request template
- `.env.example` with safe placeholder values
- `docs/monetization.md` — monetization strategy
- Enhanced `.gitignore` for broader data/secret protection
- **Telegram polling auto-start** — Telegram bot polling now starts automatically when ZeroArc starts (if enabled and token configured). No manual "Start" button press needed.
- `src/lib/telegram-autostart.ts` — idempotent server-side auto-start initializer with singleton guard.

### Changed
- Settings page: Telegram status display updated with richer state labels and auto-start explanation.
- Settings API: auto-starts/stops Telegram polling when Telegram settings are saved.
- RUN.md, index.md, AGENTS.md: documented Telegram auto-start lifecycle and singleton requirements.

### Fixed

- **MiMo V2 Omni (Vision) responses being truncated** — the model silently consumed
  `max_tokens` on internal `reasoning_content` tokens, leaving little budget for visible
  `content`. Increased the token budget for chat/vision models from 4 096 to 16 384
  while keeping reasoning models (Pro, RL, Reasoner) at 4 096 to prevent loops.
  Added `reasoning_content` tracking and `finish_reason` truncation detection in the
  SSE stream parser.

- TypeScript errors: `result.changes` bigint coercion, Lucide `title` prop removal, `AIModel` provider union missing `"ollama"`, `ChatMessage` type mismatch, `MIMO_MODEL_DEFS` declaration ordering.

---

## [0.1.0] — Initial Release

### Added
- **AI Chat** — streaming conversations with DeepSeek API (`deepseek-chat` and `deepseek-reasoner`)
- **BYO API Key** — user provides their own DeepSeek key, stored server-side
- **Chat History** — conversations saved in local SQLite, with rename and delete
- **Memory System** — cross-chat memory with Temporary (expiring) and Fundamental (durable) types
- **AI Memory Extraction** — auto-extract facts from chat conversations
- **Memory Lifecycle** — expiry dates, auto-archiving, type migration, "Review memories" classification
- **Document Chat / RAG** — upload PDF, DOCX, TXT, MD files; BM25 keyword search for grounded answers
- **Dashboard** — personalized landing page with greeting, quick actions, recent chats, daily notes preview
- **Daily Notes** — local scratchpad with week view, three-column layout, and focus mode
- **Calendar** — local event tracking with agenda view and chat reminder parsing
- **Settings** — API key, display name, default model, system prompt, shift+enter toggle
- **Light / Dark Theme** — toggle with system preference detection
- **Mobile Access** — reachable from any device on the same Wi-Fi network
- **Keyboard Shortcuts** — Alt+J global search, Ctrl+. focus mode, Escape to close
- **Global Search** — command palette for chats, notes, and recent items
- **Sidebar** — navigation with chat history and right-click context menu
- **One-Click Launcher** — `START-ZeroArc.bat` for Windows

### Technical
- Next.js 14.2 (App Router)
- Node.js built-in `node:sqlite` for storage (no native build tools needed)
- DeepSeek API client with streaming
- Local BM25 document search (no embeddings API required)
- PDF, DOCX, and text extraction via `pdf-parse` and `mammoth`
- In-memory webpack cache for dev stability on Windows
- Design system with CSS custom properties (light/dark), WCAG-compliant active states
