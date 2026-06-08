# Contributing to ZeroArc

Thanks for your interest in contributing! ZeroArc is a local-first, privacy-first AI workspace. These guidelines help you get set up and make changes that align with the project's goals.

---

## Getting Started

### Run the App Locally

```bash
# Clone your fork
git clone https://github.com/<your-username>/zeroarc.git
cd zeroarc

# Install dependencies
npm install

# Create your env file
cp .env.example .env.local
# Edit .env.local and add your DeepSeek API key

# Start the dev server
npm run dev
```

Open `http://localhost:3000`.

> **⚠️ Only one dev server at a time.** Never start a second `npm run dev`, and never run `npm run build` while the dev server is running. If you encounter `Cannot find module './NNN.js'`, stop the server, delete the `.next` folder, and restart. See [AGENTS.md](AGENTS.md) for more details.

---

## Before Making Changes

1. **Read [AGENTS.md](AGENTS.md)** — it contains critical rules for AI coding agents and developers alike:
   - Storage uses Node's built-in `node:sqlite` (not `better-sqlite3`)
   - `.get()` / `.all()` return null-prototype rows — always `.map()` to plain objects before passing to Client Components
   - DeepSeek has no embeddings endpoint — RAG uses local BM25
   - Stay on Next.js 14.2.x

2. **Read [INDEX.md](index.md)** — the project map with route definitions, component trees, database tables, and keyboard shortcuts.

3. **Read [design.md](design.md)** — design tokens, component patterns (active/hover/focus states), and accessibility rules.

---

## Opening Issues

### Bug Reports
Use the bug report template. Include:
- What happened vs. what you expected
- Steps to reproduce
- Your environment (OS, Node version, browser)
- Whether you've tried restarting the dev server and clearing `.next`

### Feature Requests
Use the feature request template. Consider:
- What problem does it solve?
- Privacy/security impact?
- Does it affect monetization?

---

## Submitting Pull Requests

1. **Fork the repo** and create a branch from `main`.
2. **Keep changes focused** — one feature or fix per PR.
3. **Follow existing code style** — TypeScript, no unnecessary dependencies, consistent naming.
4. **Run the app** and verify your changes work on both desktop and mobile layouts.
5. **Use the PR template** and check all items on the checklist.

### PR Checklist

- [ ] App runs locally with `npm run dev`
- [ ] No secrets, API keys, or user data committed
- [ ] No `data/`, `.env.local`, or `.next/` files included
- [ ] UI follows the design system in [design.md](design.md)
- [ ] Keyboard focus states and contrast meet accessibility rules
- [ ] Mobile layout checked (if UI changed)
- [ ] [INDEX.md](index.md) updated (if routes, components, API endpoints, or DB tables changed)
- [ ] [design.md](design.md) updated (if design tokens or component patterns changed)
- [ ] [AGENTS.md](AGENTS.md) rules respected

---

## What NOT to Commit

- ❌ `.env`, `.env.local`, or any file containing your DeepSeek API key
- ❌ `data/` folder (contains your chats, memories, documents)
- ❌ `.next/` build cache
- ❌ `node_modules/`
- ❌ `*.db`, `*.sqlite`, `*.sqlite3` files
- ❌ Personal screenshots with visible API keys or chat content

---

## Code of Conduct

Be respectful, constructive, and patient. This is a personal project open to the community — keep it welcoming.

---

## Questions?

Open a GitHub Discussion or start with an issue. Label it as a question if you're unsure whether something is a bug.
