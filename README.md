# ZeroArc

**An open-source, local-first AI workspace that runs on your own PC, uses your own DeepSeek API key, and keeps your chats, documents, memories, and settings local.**

ZeroArc is a self-hosted personal AI hub. It's a single Next.js app that turns your PC into a private AI server you can reach from any device on your home Wi-Fi — your laptop, your tablet, your phone. Nothing except your prompts ever leaves your machine.

<img width="1808" height="1019" alt="image" src="https://github.com/user-attachments/assets/a0f394da-0748-4e8c-99d4-a43f3d443e28" />
<img width="1813" height="1018" alt="image" src="https://github.com/user-attachments/assets/6d876e9b-20af-4817-823c-f8eef9d82149" />

---

## Why ZeroArc

- **Your PC, your data.** Chats, documents, memories, and settings all live in a local SQLite file. No cloud account needed.
- **Your API key.** You bring your own DeepSeek key. You pay DeepSeek directly (pennies per use). ZeroArc never sees your key — it stays server-side on your machine.
- **Your privacy.** Only the prompts you type go to DeepSeek. Your phone or browser never touches the API key. Documents stay on your PC.
- **Open source.** MIT licensed. No paywalls on core features. No telemetry. No accounts.

---

## Core Features

- **AI Chat** — ChatGPT-style conversations with streaming replies, markdown rendering, and copy-code buttons.
- **BYO DeepSeek API Key** — bring your own credits. Switch between `deepseek-chat` and `deepseek-reasoner` models.
- **Saved Chat History** — conversations persist in local SQLite. Resume, rename, or delete anytime.
- **Memory System** — cross-chat memory with two types: *Temporary* (tasks, reminders, deadlines with expiry) and *Fundamental* (durable preferences, identity, projects). AI auto-extracts memories from chats.
- **Document Chat / RAG** — upload PDF, DOCX, TXT, and MD files. Ask questions grounded in your documents using local BM25 search. No embeddings API needed.
- **Dashboard** — personal landing page with greeting, quick actions, recent chats, and a daily notes preview.
- **Daily Notes** — local scratchpad with a week view, three-column layout, and focus mode.
- **Calendar** — local event tracking with reminder parsing from chat messages.
- **Mobile Access** — open from your phone over the same Wi-Fi. Responsive layout with mobile-friendly tap targets.
- **Light / Dark Theme** — toggle in the sidebar, follows system preference by default.
- **Keyboard Shortcuts** — Alt+J global search, Ctrl+. focus mode, Escape to close.

---

## Privacy-First Architecture

```
  Your Home Wi-Fi
  ┌──────────────────────────────────────────────┐
  │                                              │
  │  Phone ─┐                                    │
  │  Laptop ─┼──► http://<pc-ip>:3000             │
  │  PC    ─┘         │                          │
  │                   ▼                          │
  │         ┌─────────────────────┐              │
  │         │  ZeroArc (your PC)  │              │
  │         │  • Web UI           │              │
  │         │  • SQLite (local)   │────► DeepSeek │
  │         │  • API key (server) │   (prompts)  │
  │         └─────────────────────┘              │
  │                                              │
  │  Your data never leaves this box.            │
  └──────────────────────────────────────────────┘
```

- **Data stays on your PC** — chats, memories, settings, and uploaded documents are in the local `data/` folder.
- **API key is stored server-side** — the browser/phone never sees it. The page talks to your PC; your PC talks to DeepSeek.
- **Only prompts leave your machine** — the minimum needed for the AI to respond.
- **No cloud database, no analytics, no tracking.**

---

## Installation

### Prerequisites
- **Node.js** LTS (v18 or v20) — [download](https://nodejs.org)
- **DeepSeek API key** — [get one here](https://platform.deepseek.com) (free to sign up, pay-as-you-go)

### Setup

```bash
# 1. Clone the repository
git clone https://github.com/fansurisa/ZeroArc.git
cd ZeroArc

# 2. Install dependencies
npm install

# 3. Create your environment file
#    Copy the example and paste your DeepSeek API key:
cp .env.example .env.local
#    Then edit .env.local and replace the placeholder key with your real one.

# 4. Start the dev server
npm run dev
```

Open **http://localhost:3000** in your browser.

### Phone Access (same Wi-Fi)

1. Find your PC's local IP address. On Windows, open PowerShell and run `ipconfig` — look for `IPv4 Address`.
2. On your phone (connected to the same Wi-Fi), open `http://<your-pc-ip>:3000`.
3. On first run, Windows may show a firewall prompt — click **Allow** for private networks.

The `START-ZeroArc.bat` launcher prints your IP automatically at startup.

---

## First-Time Setup

1. Open **Settings** (gear icon, top-right).
2. Paste your **DeepSeek API key**.
3. Optionally set your **display name**, **default model**, and **system prompt**.
4. Click **Test connection** → should show "Connected to DeepSeek ✓".
5. Go Home → **New Chat** → start talking.

---

## Project Structure

| Folder | Purpose |
|--------|---------|
| `src/app/` | Next.js App Router pages and API routes |
| `src/components/` | Shared React components (Chat, Sidebar, Search, etc.) |
| `src/lib/` | Core modules (SQLite, DeepSeek client, memory, RAG, dates) |
| `data/` | Local SQLite database and document uploads (gitignored) |
| `scripts/` | One-off maintenance scripts |
| `docs/` | Project documentation |

See [INDEX.md](index.md) for the full route map, component tree, and database schema.

---

## Roadmap

- [ ] **PWA** — "Add to Home Screen" on mobile for an app-like experience
- [ ] **Backup / Export** — one-click backup of chats, memories, and settings
- [ ] **One-Click Installer** — desktop launcher with no command-line setup
- [ ] **Remote Access Wizard** — guided setup for secure access outside your home network
- [ ] **Multi-Provider Support** — add OpenAI, Anthropic, and other LLM providers
- [ ] **Local LLM Support** — run models directly on your GPU via Ollama

---

## Support & Monetization

**ZeroArc is and will remain free and open source.** The core features — local AI chat, memory, document chat, dashboard, and privacy-first architecture — are never going behind a paywall.

If you find ZeroArc useful, here's how you can support it:

- ⭐ **Star the repo** on GitHub
- 💝 **Sponsor the project** via [GitHub Sponsors](https://github.com/sponsors/fansurisa)
- ☕ **Buy me a coffee** at [Ko-fi](https://ko-fi.com/) (link coming soon)
- 🐛 **Report bugs** and suggest features — real-world feedback is the best support

### Future Paid Convenience Layer

Long-term, optional paid features may include:

- One-click desktop installer (no Node.js setup)
- Auto-update
- Cloud backup / sync service
- Remote access setup wizard
- Premium themes and workflow templates
- Priority support

**These are convenience features, not core features.** Chat, memory, RAG, and local storage will always be free.

> **Trust is the moat.** Monetizing convenience protects users while keeping the product sustainable.

---

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for setup instructions, coding conventions, and how to submit pull requests.

Please also read [AGENTS.md](AGENTS.md) if you're using an AI coding assistant.

---

## Security

Found a vulnerability? See [SECURITY.md](SECURITY.md) for reporting instructions.

**Important:** Never commit your `.env.local`, API keys, or `data/` folder. ZeroArc is designed for local/home network use — exposing it directly to the public internet without proper security is not recommended.

---

## License

MIT — see [LICENSE](LICENSE) for full text.

---

*Built with Next.js 14, React 18, TypeScript, SQLite, and the DeepSeek API.*
