# ZeroArc — Design System

> Canonical design tokens, component patterns, and accessibility rules.
> Theme definitions live in `src/app/globals.css`; the authoritative final token layer is near the bottom of the file.
>
> ⚠️ **Keep in sync:** when you add/change/remove a CSS custom property in
> `globals.css`, update the Design Tokens table below. Both files must agree.

---

## Design Tokens

All colors, spacing, and radii are CSS custom properties defined in `:root` (light) and
`[data-theme="dark"]` (dark), with a `@media (prefers-color-scheme: dark)` fallback.

| Token | Light | Dark | Usage |
|---|---|---|---|
| `--bg` | `#f3f4f6` | `#181c23` | Page background |
| `--panel` | `#fbfbfc` | `#1f242d` | Card / panel background |
| `--panel-2` | `#eef0f3` | `#262d37` | Secondary surface / segmented-control track |
| `--surface` | `#fbfbfc` | `rgba(255,255,255,0.045)` | Translucent/elevated surface |
| `--surface-soft` | `#f1f3f6` | `rgba(255,255,255,0.07)` | Hover surface |
| `--surface-solid` | `#fbfbfc` | `#1a1f27` | Solid panels that need consistent contrast |
| `--card-bg` | `#fbfbfc` | `rgba(255,255,255,0.035)` | Card background |
| `--card-border` | `#cfd5de` | `rgba(255,255,255,0.12)` | Card border |
| `--border` | `#cbd1da` | `rgba(255,255,255,0.14)` | Standard dividers / grid lines |
| `--border-strong` | `#b7bfcb` | `rgba(255,255,255,0.24)` | Emphasized dividers / active borders |
| `--border-card` | `#cfd5de` | `rgba(255,255,255,0.14)` | Card-compatible border alias |
| `--text` | `#2d323b` | `#d6dde7` | Primary text |
| `--text-primary` | `#2d323b` | `#d6dde7` | Primary text alias |
| `--text-secondary` | `#505865` | `#aeb7c4` | Secondary labels / metadata |
| `--text-muted` | `#68727f` | `#98a2b0` | Muted labels that still need readable contrast |
| `--muted` | `#68727f` | `#98a2b0` | Muted text alias |
| `--accent` | `#272c34` | `#d4dae2` | Monochrome primary action/accent |
| `--accent-2` | `#454b56` | `#a4acb8` | Secondary accent |
| `--accent-soft` | `rgba(39,44,52,0.06)` | `rgba(255,255,255,0.09)` | Soft accent fills |
| `--hl` | `#3b6ef5` | `#5b86f7` | Blue highlight for today/active date states |
| `--hl-soft` | `rgba(59,110,245,0.1)` | `rgba(91,134,247,0.16)` | Soft highlight fill |
| `--hl-border` | `rgba(59,110,245,0.35)` | `rgba(91,134,247,0.4)` | Highlight borders |
| `--hover-bg` | `#f1f3f6` | `rgba(255,255,255,0.06)` | Hover state background |
| `--hover-border` | `#cfd4dc` | `rgba(255,255,255,0.14)` | Hover border |
| `--active-bg` | `#e8ebf0` | `rgba(255,255,255,0.04)` | Pressed/active background |
| `--focus-ring` | `rgba(59,110,245,0.45)` | `rgba(91,134,247,0.5)` | Keyboard focus ring |
| `--danger` | `#e5484d` | `#f85149` | Destructive actions |
| `--danger-bg` | `rgba(229,72,77,0.08)` | `rgba(248,81,73,0.1)` | Danger hover background |
| `--shadow-sm` | `0 1px 2px rgba(16,24,40,0.05)` | `0 1px 2px rgba(0,0,0,0.3)` | Subtle elevation |
| `--shadow` | `0 4px 16px rgba(16,24,40,0.08)` | `0 4px 16px rgba(0,0,0,0.4)` | Card / modal elevation |
| `--shadow-soft` | `0 6px 22px rgba(16,24,40,0.08)` | `0 8px 28px rgba(0,0,0,0.45)` | Soft elevated panels |
| `--shadow-card` | `0 1px 3px rgba(16,24,40,0.05), 0 1px 2px rgba(16,24,40,0.04)` | `0 1px 2px rgba(0,0,0,0.35)` | Cards / calendar surfaces |
| `--shadow-card-hover` | `0 10px 28px rgba(16,24,40,0.1)` | `0 10px 28px rgba(0,0,0,0.5)` | Hovered cards |
| `--shadow-modal` | `0 24px 64px rgba(16,24,40,0.18)` | `0 24px 64px rgba(0,0,0,0.6)` | Modal / floating surfaces |
| `--radius` | `16px` | — | Card border radius |
| `--radius-sm` | `10px` | — | Small element radius |
| `--transition` | `200ms cubic-bezier(0.4,0,0.2,1)` | — | Default transition |

---

## Component Patterns

### Active / selected state

The project uses a single consistent pattern for every tab, nav item, and
selection control. **All** of these components share the same active style:

- `sidebar-nav-item`
- `sidebar-chat-item`
- `sidebar-link`
- `day-btn`
- `gs-tab`
- `mem-tab`
- `cal-view-switch button`

```css
.active {
    background: var(--panel);
    color: var(--text);
    font-weight: 500;
}
```

**Rationale:** `var(--panel)` on a `var(--panel-2)` container provides a
clear but subtle elevation difference. `var(--text)` guarantees WCAG AAA
contrast in both themes. This pattern avoids the accessibility trap of
white text on a light accent background.

### Inactive state

```css
color: var(--muted);           /* secondary text */
/* icons inside tabs */
svg { opacity: 0.7; }          /* dimmed when inactive */
```

### Hover state

```css
background: var(--panel);
color: var(--text);
```

### Focus state (keyboard)

```css
:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
}
```

This is applied globally via `button:focus-visible, a:focus-visible, …`.
Individual components add `outline-offset: -2px` for inset rings inside
containers.

---

## Accessibility Rules

### Contrast targets

| Text size | Minimum | Target |
|---|---|---|
| Normal text (< 14pt bold) | WCAG AA **4.5:1** | AAA 7:1 |
| Large text (≥ 14pt bold / ≥ 18pt) | WCAG AA **3:1** | AAA 4.5:1 |

### Segmented control / tab rules

1. **Active tab** must use `background: var(--panel); color: var(--text);`
   — never accent background with white text.
2. **Inactive tab** uses `var(--muted)` with icon opacity at `0.7`.
3. **Keyboard focus** must show a visible ring (`outline: 2px solid var(--accent)`).
4. **Hover** uses `background: var(--panel); color: var(--text)`.
5. Active/inactive distinction must not rely solely on color — also use
   font-weight and icon opacity.

### Never do this

```css
/* ❌ Fails WCAG AA in dark mode — ~2.7:1 contrast */
.active {
    background: var(--accent);  /* #58a6ff in dark */
    color: #fff;
}
```

### Sidebar button rules

The `.sidebar-new-btn` must never use:
- `background: var(--accent)` — the monochrome accent token is too light in dark mode
- `color: #fff` — white text only works on dark backgrounds; the sidebar uses dark surfaces
- `--btn-primary-bg` / `--btn-primary-fg` — reserved for `.btn` primary actions and user message bubbles

Instead, always use:

```css
.sidebar-new-btn {
    background: var(--panel-2);
    color: var(--text);
    border: 1px solid var(--border);
}
.sidebar-new-btn:hover {
    background: var(--panel);
    color: var(--text);
}
```

A readability guard in `globals.css` (bottom of file) uses `!important`
on `[data-theme="dark"] .sidebar-new-btn` to prevent regressions. If
you add new dark-mode sidebar overrides, they must match this pattern.

---

## Theme Files

| File | Purpose |
|---|---|
| `src/app/globals.css` | CSS custom property definitions and final theme override layer |
| `src/components/ThemeToggle.tsx` | Light/dark toggle in sidebar |
| `src/app/layout.tsx` | Applies `data-theme` attribute to `<html>` |

Theme preference is persisted in `localStorage` under the key `theme`
(`"light"` / `"dark"`).
