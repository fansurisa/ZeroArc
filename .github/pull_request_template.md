## Pull Request Checklist

Before submitting, please confirm:

- [ ] **App runs locally** — `npm run dev` starts without errors
- [ ] **No secrets committed** — no `.env`, `.env.local`, or API keys in the diff
- [ ] **No user data committed** — no `data/`, `*.db`, or upload files
- [ ] **UI follows design system** — design tokens, active/hover/focus states per [design.md](design.md)
- [ ] **Accessibility checked** — keyboard focus visible, contrast meets WCAG AA minimum
- [ ] **Mobile checked** — layout tested at narrow viewport if UI changed
- [ ] **[INDEX.md](index.md) updated** — if routes, components, API endpoints, or DB tables changed
- [ ] **[design.md](design.md) updated** — if design tokens or component patterns changed
- [ ] **[AGENTS.md](AGENTS.md) respected** — no `better-sqlite3`, null-prototype rows mapped, Next.js 14.2.x, etc.

---

## Description

Briefly describe what this PR does and why.

## Related Issue

Link to the issue this PR addresses (if any):
Fixes #

## Screenshots / Screen Recording

If the PR includes UI changes, add before/after screenshots.
(Do not include screenshots showing your API key or personal chat content.)

## Testing

Describe how you tested your changes:
- What pages / features did you verify?
- Did you test on mobile viewport?
- Did you test in both light and dark themes?

## Notes for Reviewers

Anything the reviewer should pay special attention to?
