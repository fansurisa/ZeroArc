# ZeroArc Monetization Strategy

> **Principle:** Keep the core free and open source. Monetize convenience, not ownership of user data.

---

## Guiding Rules

1. **Do not paywall the core local app.** AI chat, chat history, memory, document chat (RAG), dashboard, daily notes, calendar, and the privacy-first architecture remain free forever.
2. **Trust is the moat.** ZeroArc's value proposition is that users fully own their data. Any monetization that undermines this trust destroys the product.
3. **Monetize convenience, not features.** Users who want a smoother experience can pay for optional convenience layers. Users who want the core features never have to pay.

---

## Current Monetization

### GitHub Sponsors (Donations)

- [GitHub Sponsors](https://github.com/sponsors/fansurisa) — one-time or recurring donations
- Users who find ZeroArc useful can support ongoing development

### Ko-fi / Buy Me a Coffee

- Link to be added once set up
- Low-friction one-time support option

---

## Future Paid Convenience Layer

These are **optional** services and tools that save time or add polish. None are required to use ZeroArc's core features.

### Possible Paid Offerings

| Tier | Features | Rationale |
|------|----------|-----------|
| **Free** | Everything today — chat, memory, RAG, dashboard, settings | Core value stays free |
| **Supporter** | Priority support, supporter badge, early access to new features | Recognition + faster help |
| **Plus (one-time or subscription)** | One-click installer, auto-update, premium themes, workflow templates | Convenience for non-technical users |
| **Pro (subscription)** | Cloud backup/sync, remote access wizard, multi-device sync service | Infrastructure costs (storage, bandwidth) |

### What Each Paid Feature Means

- **One-click installer** — a packaged `.exe` that bundles Node.js and auto-configures everything. Saves ~10 minutes of setup.
- **Auto-update** — background updates so users don't need to `git pull` and `npm install`.
- **Cloud backup / sync** — encrypted backup of chats, memories, and settings to a cloud bucket. User holds the encryption key.
- **Remote access wizard** — guided setup for Tailscale, Cloudflare Tunnel, or similar. Saves technical configuration time.
- **Premium themes** — additional curated color schemes and layout options.
- **Workflow templates** — pre-built system prompts and memory structures for common use cases (writing, coding, study, etc.).
- **Priority support** — faster response on GitHub issues and direct email support.

---

## What Will NEVER Be Paid

- Local AI chat with any supported provider
- Local chat history storage
- Memory system (Temporary + Fundamental)
- Document upload and RAG (local BM25 search)
- Dashboard, daily notes, calendar
- Settings and API key management
- Light/dark theme
- Mobile access over Wi-Fi
- Keyboard shortcuts
- Global search
- Privacy-first architecture (local storage, server-side API key)

---

## Why This Strategy Works

1. **Trust first.** Users need to believe their data is truly theirs. Paywalling core features would signal that ZeroArc wants to control their data — the opposite of the value proposition.
2. **Sustainable without selling out.** Donations + convenience tiers can fund development without compromising privacy.
3. **Wide funnel.** Free core brings users in. A small percentage opting into convenience tiers is enough to sustain the project.
4. **No vendor lock-in.** Since all data is local, users can walk away anytime with their data intact.

---

*Last updated: 2026-06-08*
