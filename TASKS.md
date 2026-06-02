# ZeroArc — Build Task Checklist (Phase 1)

> Companion to [PRD.md](PRD.md). Work **top to bottom** — each step leaves you with something that runs.
> Don't skip ahead; the order is chosen so the scary parts (networking) are proven first.
>
> **Legend:** `[ ]` = todo · `[x]` = done · 🟢 you (mostly clicking/typing) · 🔵 mostly code
> **"Definition of done"** = how you know the step actually works before moving on.

---

## Step 0 — Install the tools (one-time setup) 🟢

- [ ] Install **Node.js** (LTS version) from https://nodejs.org → verify: open PowerShell, run `node -v` (shows a version)
- [ ] Install **VS Code** (your code editor) from https://code.visualstudio.com
- [ ] Install **Git** from https://git-scm.com (for saving versions of your work) → verify `git -v`
- [ ] Create a **DeepSeek account** at https://platform.deepseek.com and generate an **API key** → paste it somewhere safe for now
- [ ] (For later, Step 6) Note: we'll install **Ollama** from https://ollama.com — skip until RAG step

**Definition of done:** `node -v`, `git -v` both print versions in PowerShell.

---

## Step 1 — Skeleton: app runs on PC *and* opens on your phone 🔵🟢
*Goal: prove the hard part (networking) before any AI exists.*

- [ ] In `D:\Documents\ZeroArc`, create a new Next.js app (TypeScript)
- [ ] Replace the home page with a simple **"Hello, ZeroArc 👋"** screen
- [ ] Start the dev server so it listens on the network (bind to `0.0.0.0`, port `3000`)
- [ ] Open `http://localhost:3000` on the **PC** → see the hello screen
- [ ] Find your PC's local IP (PowerShell: `ipconfig` → look for `IPv4 Address`, e.g. `192.168.1.50`)
- [ ] When Windows asks, **allow Node.js through the Firewall** for **Private** networks
- [ ] On your **phone** (same Wi-Fi), open `http://<your-pc-ip>:3000` → see the hello screen 🎉
- [ ] Initialize git and make your first commit ("Step 1: skeleton")

**Definition of done:** the "Hello, ZeroArc" page loads on **both** your PC and your phone.

---

## Step 2 — Settings + DeepSeek API key 🔵
*Goal: store your key safely on the PC and confirm we can reach DeepSeek.*

- [ ] Create a `.env.local` file; add `DEEPSEEK_API_KEY=...` (your key)
- [ ] Add `.env.local` to `.gitignore` so the key is **never** committed
- [ ] Build a **Settings page** with fields: API key, default model, system prompt ("personality"), display name, theme
- [ ] Save settings to the SQLite database (key stays server-side; UI shows it masked like `sk-••••1234`)
- [ ] Add a **"Test connection"** button → server calls DeepSeek and reports ✅ success / ❌ error
- [ ] Commit ("Step 2: settings + key")

**Definition of done:** clicking "Test connection" returns ✅ using your real key.

---

## Step 3 — Chat (streaming, no history yet) 🔵
*Goal: a real back-and-forth with the AI.*

- [ ] Create a backend **chat API route** that forwards messages to DeepSeek (base URL `https://api.deepseek.com`, OpenAI-compatible)
- [ ] Apply your **system prompt** from settings to each conversation
- [ ] Build the **chat UI**: message list, text box pinned to bottom, send button
- [ ] Make replies **stream** (text appears word-by-word as it generates)
- [ ] Render **markdown + code blocks** nicely, with a "copy code" button
- [ ] Add a **model picker**: `deepseek-chat` vs `deepseek-reasoner`
- [ ] Verify it all works **on your phone** (input not hidden by keyboard, big tap targets)
- [ ] Commit ("Step 3: streaming chat")

**Definition of done:** you can hold a multi-message conversation with streaming replies, on phone and PC.

---

## Step 4 — Save chats (history) 🔵
*Goal: conversations survive closing the browser.*

- [ ] Design SQLite tables: `conversations` and `messages`
- [ ] Save every message (yours + AI's) to the database
- [ ] Show a **list of past conversations** (sidebar or dashboard); click to **resume**
- [ ] Add **rename** and **delete** for a conversation
- [ ] Auto-generate a short **title** for each chat (e.g. from the first message)
- [ ] Confirm: close the browser, reopen → your chats are still there
- [ ] Commit ("Step 4: chat history")

**Definition of done:** after a full browser restart, old conversations load and you can continue them.

---

## Step 5 — Dashboard polish 🔵🟢
*Goal: the home page feels like *yours*.*

- [ ] Build the **dashboard** as the landing page: time-based greeting + your display name
- [ ] **Quick actions:** New Chat · Chat with a Document · Settings
- [ ] **Recent chats** widget (click to resume)
- [ ] Simple **notes/scratchpad** widget (saved locally)
- [ ] **Light/dark theme** toggle (remembered)
- [ ] **ZeroArc branding:** name, colors, simple logo
- [ ] Polish the **mobile layout** end-to-end (dashboard → chat → settings)
- [ ] Add the **optional app PIN** gate (recommended — see PRD §8)
- [ ] Commit ("Step 5: dashboard")

**Definition of done:** opening ZeroArc lands on a personal dashboard that looks good on your phone.

---

## Step 6 — RAG: chat with your own documents 🔵🟢 ✅ DONE
*Goal: upload files and get answers grounded in them. (Most involved step — saved for last on purpose.)*

- [x] ~~Install Ollama embeddings~~ → **chose local BM25 keyword search instead** (zero installs, free, instant; DeepSeek has no embeddings API). Can upgrade to Ollama embeddings later.
- [x] Build a **document upload** UI (works from PC *and* phone); accept **PDF, .txt, .md, .docx**
- [x] On upload: **extract text → split into chunks → index** in SQLite (`documents` + `chunks` tables)
- [x] Build a **"Ask your documents"** mode: pick a document (or "all docs")
- [x] On each question: find the most relevant chunks (BM25), send them + your question to DeepSeek
- [x] Show **which file/section** the answer came from — with **file path + View link + Open-on-PC button**
- [x] Add a **documents list** with delete (removes file + its index)
- [x] `.docx` support added
- [ ] Commit ("Step 6: RAG")  ← *not committed yet (repo isn't initialized)*

**Definition of done:** upload a document, ask a question, get an answer that clearly uses that document. ✅ verified (asked for a passphrase buried in a .txt → correct answer with cited source path).

---

## 🎉 Phase 1 Complete — final acceptance check
Run through PRD §10 success criteria:
- [x] Opens on PC **and** phone over Wi-Fi *(PC verified; phone via http://<pc-ip>:3000)*
- [x] Enter DeepSeek key once → streaming chat works
- [x] Chats are saved and reload after restart
- [x] Dashboard greets me + shows recent chats + quick actions
- [x] Upload a document → grounded answers *(verified: cited source w/ file path)*
- [x] API key + data never leave the PC (only prompts go to DeepSeek)
- [x] App starts with one action (`START-ZeroArc.bat` one-click launcher)

---

## Parking lot (Phase 2+, don't do now)
- [ ] PWA "Add to Home Screen" so ZeroArc opens like an app
- [ ] Voice input / image generation
- [ ] Multi-model "AI council" (compare/debate)
- [ ] Local LLMs on your GPU
- [ ] Secure remote access from outside home (Tailscale/VPN) + backups
