# ZeroArc — Product Requirements Document (PRD)

> **Your own self-hosted AI hub.** Runs on your PC, reachable from any device on your home network (including your phone), powered by *your own* API credits.
> Inspired by PewDiePie's self-hosted AI setup — but built around *you*.

- **Author:** fansurisa@gmail.com
- **Date:** 2026-06-02
- **Status:** Draft v1 (Phase 1 definition)
- **Document type:** Product Requirements Document

---

## 1. Summary (the one-paragraph version)

ZeroArc is a personal, web-based AI workspace that you run **on your own PC**. Your PC acts as the
server; your laptop, phone, or tablet open it in a browser over your home Wi-Fi. Phase 1 delivers
three things: **(1)** a clean, personalized **AI chat** powered by your own **DeepSeek API key**,
**(2)** a **personal dashboard** that acts as your home base, and **(3)** **document chat (RAG)** so you
can upload your own files and ask questions about them. Everything — chat history, documents, settings —
stays **local on your machine**. No third-party app owns your data.

---

## 2. Goals & Non-Goals

### 2.1 Goals (Phase 1)
- Run entirely on the user's own PC and be openable from a phone/tablet on the same Wi-Fi network.
- Let the user chat with AI using **their own DeepSeek API key** (they pay DeepSeek directly, pennies per use).
- Provide a **personalized dashboard** as the landing page (greeting, quick links, widgets, recent chats).
- Allow uploading personal documents and **chatting with them** (RAG).
- Keep all data **local and private** (no cloud account required).
- Be **simple to start** — the user is new to coding, so "double-click / one command to run" matters.

### 2.2 Non-Goals (explicitly *not* in Phase 1)
- ❌ Public internet hosting / exposing ZeroArc to the outside world (LAN only for now).
- ❌ Multi-user accounts / sharing with other people.
- ❌ Mobile app from an app store (it's a website that *works great on mobile*, not a native app).
- ❌ Running local LLMs on the GPU (Phase 1 uses DeepSeek's cloud API; local models = future phase).
- ❌ Image/video generation, voice mode (future phases).

---

## 3. Who it's for (User & Context)

- **Primary user:** You — a single person, semi-technical, building a tool for personal daily use.
- **Devices:** Windows 11 PC (the server) + a phone, possibly a laptop/tablet, all on the same home network.
- **Usage pattern:** Open ZeroArc in the morning on the dashboard, jump into a chat, occasionally upload a
  document and ask about it. Casual, frequent, personal.
- **Technical comfort:** New to coding — so the product must favor **simple setup and clear instructions**
  over maximum flexibility.

---

## 4. Key User Stories

| # | As a user, I want to… | So that… |
|---|------------------------|----------|
| U1 | Open a web page on my PC and see a personal dashboard | I have a home base that feels like *mine* |
| U2 | Open that same page from my phone's browser | I can use it from the couch / bed / anywhere at home |
| U3 | Type my DeepSeek API key once into settings | the app can talk to AI using my credits |
| U4 | Have a back-and-forth chat with the AI | I can get answers, brainstorm, write, etc. |
| U5 | Have my chats saved and come back to them later | I don't lose conversations when I close the tab |
| U6 | Give the AI a custom "personality"/system prompt | it talks to me the way I want |
| U7 | Upload a PDF / text file and ask questions about it | I can use the AI on my own documents (RAG) |
| U8 | Keep all of this private and on my machine | my data isn't sitting in someone else's cloud |
| U9 | Have the app remember which model I prefer | I don't reconfigure it every time |

---

## 5. Phase 1 Scope — Features in Detail

### 5.1 Feature A — Personalized Dashboard (home page)
The landing screen. Should feel personal and fast.
- **Personal greeting** (e.g., "Good evening" + name, based on time of day).
- **Quick action buttons**: "New Chat", "Chat with a Document", "Settings".
- **Recent chats** list (click to resume).
- **Widgets (simple, configurable later):** a notes/scratchpad box, useful links, maybe date/time/weather later.
- **Branding:** the name "ZeroArc", a logo/color theme you can tweak.

### 5.2 Feature B — AI Chat (DeepSeek)
The core experience.
- ChatGPT-style message thread: you type, AI replies, scrollable history.
- **Streaming responses** (text appears as it's generated — feels fast and alive).
- **Model picker:** switch between `deepseek-chat` (general, fast) and `deepseek-reasoner` (deeper reasoning).
- **Custom system prompt** ("personality") editable in settings, applied to every new chat.
- **Conversations saved locally**, listed on the dashboard, renamable/deletable.
- **Markdown + code blocks** rendered nicely (copy-code button).
- **Mobile-friendly layout** (big tap targets, input pinned to bottom, no tiny text).

### 5.3 Feature C — Document Chat / RAG
Upload your own files and ask questions grounded in them.
- **Upload** PDF, `.txt`, `.md` (and `.docx` if easy) from PC *or* phone.
- App **reads the text, splits it into chunks, and indexes it** so the AI can find relevant parts.
- When you ask a question, ZeroArc finds the most relevant chunks and sends them to DeepSeek along with your
  question → answer is **grounded in your document**, with which file/section it came from.
- Documents stored locally; you can list and delete them.

> ⚠️ **Important technical note on RAG:** DeepSeek's API is OpenAI-compatible and great for chat, but
> **DeepSeek does not currently offer an "embeddings" endpoint** (the math step that lets you search documents
> by meaning). ZeroArc solves this with a **small, free embedding model that runs locally on your PC**
> (e.g. `nomic-embed-text` via [Ollama](https://ollama.com), or a built-in JS embedding model). This keeps
> RAG free and private. Because of the extra moving part, **RAG is built last in Phase 1** (see roadmap §9).

### 5.4 Feature D — Settings
- Enter/replace **DeepSeek API key** (stored server-side, never shown to the browser/phone).
- Set **default model** and **system prompt/personality**.
- Theme (light/dark), display name for the greeting.
- Optional **app PIN/passcode** (see Security §8).

---

## 6. How it works (Architecture, in plain language)

```
   ┌─────────────────────────── Your Home Wi-Fi ───────────────────────────┐
   │                                                                        │
   │   📱 Phone browser ─┐                                                   │
   │   💻 Laptop browser ─┼──►  http://<your-pc-ip>:3000                      │
   │   🖥️  PC browser ────┘                  │                                │
   │                                         ▼                                │
   │                            ┌──────────────────────────┐                  │
   │                            │   ZeroArc app (on PC)     │                  │
   │                            │   = the "server"          │                  │
   │                            │                           │                  │
   │   stores locally ◄─────────│  • Web UI (dashboard,     │                  │
   │   • chats (SQLite file)    │    chat, docs)            │                  │
   │   • documents + index      │  • Backend API            │                  │
   │   • settings + API key     │  • Talks to DeepSeek ─────┼───► ☁️ DeepSeek  │
   │   • embeddings (local)     │  • Local embeddings ──────┼───► (your key)   │
   │                            └──────────────────────────┘                  │
   └────────────────────────────────────────────────────────────────────────┘
```

**Key idea:** Your **API key lives only on the PC (server)**. Your phone never sees it — the phone just talks
to your PC, and your PC talks to DeepSeek. This is the secure, correct way to do it.

### Recommended tech stack (chosen for a beginner)
Because you're new to coding, the goal is **one app, one command to run, few moving parts**:

| Part | Choice | Why (beginner-friendly reason) |
|------|--------|--------------------------------|
| Whole app | **Next.js** (React) | One project does *both* the website and the backend. Tons of tutorials. |
| Language | **TypeScript / JavaScript** | Most-documented, runs with Node.js, huge community. |
| Storage | **SQLite** (a single file) | A real database with *zero* setup — it's just a file on your PC. |
| AI chat | **DeepSeek API** | OpenAI-compatible, very cheap, your own key. Base URL `https://api.deepseek.com`. |
| Embeddings (RAG) | **Ollama** `nomic-embed-text` (local, free) | Free, private, no extra API cost. Installed separately, one-time. |
| Run it | `npm run dev` (or a one-click `start.bat`) | You start it once; it keeps running while you use it. |

> Alternative if Next.js feels heavy later: a tiny **Python (FastAPI) + simple HTML** version. But for
> phone-friendly UI + chat streaming, Next.js is the smoother path and better documented. **Recommendation:
> Next.js.**

---

## 7. Phone Access — how you'll actually open it on your phone

1. ZeroArc runs on your PC and listens on a port (e.g. `3000`).
2. Find your PC's **local IP** (e.g. `192.168.1.50`) — one command shows it.
3. On your phone (same Wi-Fi), open `http://192.168.1.50:3000`.
4. (One-time) Allow the app through **Windows Firewall** for private networks.
5. Optional niceties: a fixed/reserved IP so the address never changes, and "Add to Home Screen" on the phone
   so ZeroArc opens like an app (PWA — Phase 2).

*No internet exposure, no port forwarding, no domain needed for Phase 1 — it's all inside your home network.*

---

## 8. Security & Privacy Requirements
- 🔑 **API key stays server-side** in a local `.env` file; never sent to the browser/phone, never committed to git.
- 🔒 **Optional app PIN/passcode**: since anyone on your Wi-Fi could reach the page, a simple passcode gate is
  recommended (low effort, big peace of mind).
- 🏠 **LAN-only** in Phase 1 — not reachable from the public internet by default.
- 🗄️ **All data local**: chats, documents, and settings live on your PC. Nothing leaves your machine except the
  actual prompts you send to DeepSeek (which is required for it to answer).
- 🧹 **Easy delete**: deleting a chat or document removes it from disk.

---

## 9. Roadmap / Build Order

**Phase 1 (this PRD) — build in this order so you always have something working:**
1. **Step 1 — Skeleton:** Next.js app runs on PC, shows a "Hello ZeroArc" page, reachable from phone. ✅ proves the hard part (networking) early.
2. **Step 2 — Settings + API key:** save DeepSeek key locally, test the connection.
3. **Step 3 — Chat (no history):** send a message to DeepSeek, stream the reply.
4. **Step 4 — Save chats:** SQLite storage, list on dashboard, resume conversations.
5. **Step 5 — Dashboard polish:** greeting, recent chats, quick actions, theme, mobile layout.
6. **Step 6 — RAG:** install Ollama embeddings, upload + index docs, document-grounded answers.

**Future phases (out of scope now, noted so we design for them):**
- Phase 2: PWA "add to home screen", voice input, image generation, weather/calendar widgets.
- Phase 3: Multi-model "AI council" (compare/debate across providers), local LLMs on your GPU.
- Phase 4: Secure remote access from outside home (Tailscale/VPN), backups.

---

## 10. Success Criteria (how we know Phase 1 is "done")
- [ ] I can open ZeroArc on my **PC and my phone** over Wi-Fi.
- [ ] I enter my DeepSeek key **once** and can chat with streaming replies.
- [ ] My **chats are saved** and reappear after I close/reopen the browser.
- [ ] The **dashboard** greets me and shows recent chats + quick actions.
- [ ] I can **upload a document and get answers grounded in it**.
- [ ] My **API key and data never leave my PC** (except prompts to DeepSeek).
- [ ] Setup is simple enough that I can **start the app with one action**.

---

## 11. Open Questions / Decisions to confirm
1. **Embeddings approach for RAG:** install **Ollama** (recommended, fully free/local) vs. a JS in-app embedding
   model (no install, slightly heavier app)? → *Default: Ollama.*
2. **App passcode** in Phase 1 — yes (recommended) or skip for now? → *Default: simple optional PIN.*
3. **Name & branding:** keep **"ZeroArc"**, and any color/logo preferences?
4. **`.docx` upload** in Phase 1, or just PDF/TXT/MD first? → *Default: PDF/TXT/MD first.*

---

## 12. Cost expectations
- **ZeroArc software:** free (open-source tools, runs on your PC).
- **DeepSeek API:** pay-as-you-go to DeepSeek with your key — typically **a few cents per day** for personal
  chat use. You set the budget; you hold the key.
- **Embeddings (Ollama):** free (runs locally).
- **Electricity:** your PC needs to be on while you use it.

---

*End of PRD v1. Next step: turn the §9 build order into a task checklist and start with Step 1 (skeleton + phone access).*
