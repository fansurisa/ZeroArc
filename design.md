# ZeroArc — Design System

> Canonical design tokens, component patterns, and accessibility rules.
> Theme definitions live in `src/app/globals.css` lines 1–52.
>
> ⚠️ **Keep in sync:** when you add/change/remove a CSS custom property in
> `globals.css`, update the Design Tokens table below. Both files must agree.

---

## Design Tokens

All colors, spacing, and radii are CSS custom properties defined in `:root` (light) and
`[data-theme="dark"]` (dark), with a `@media (prefers-color-scheme: dark)` fallback.

| Token | Light | Dark | Usage |
|---|---|---|---|
| `--bg` | `#f8f9fa` | `#0d1117` | Page background |
| `--panel` | `#fff` | `#161b22` | Card / panel background |
| `--panel-2` | `#f1f3f5` | `#1c2129` | Secondary surface |
| `--border` | `#dee2e6` | `#30363d` | Borders |
| `--text` | `#212529` | `#e6edf3` | Primary text |
| `--muted` | `#6c757d` | `#7d8590` | Secondary / muted text |
| `--accent` | `#4263eb` | `#58a6ff` | Interactive accent |
| `--accent-2` | `#7950f2` | `#a371f7` | Secondary accent (purple) |
| `--danger` | `#e03131` | `#f85149` | Destructive actions |
| `--danger-bg` | `#fff5f5` | `rgba(248,81,73,0.08)` | Danger hover background |
| `--shadow-sm` | `0 1px 2px rgba(0,0,0,0.04)` | `0 1px 2px rgba(0,0,0,0.2)` | Subtle elevation |
| `--shadow` | `0 2px 8px rgba(0,0,0,0.06)` | `0 2px 12px rgba(0,0,0,0.25)` | Card / modal elevation |
| `--radius` | `12px` | — | Card border radius |
| `--radius-sm` | `8px` | — | Small element radius |
| `--transition` | `0.2s ease` | — | Default transition |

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
    outline: 2px solid var(--accent);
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

---

## Theme Files

| File | Purpose |
|---|---|
| `src/app/globals.css` (L1–52) | CSS custom property definitions |
| `src/components/ThemeToggle.tsx` | Light/dark toggle in sidebar |
| `src/app/layout.tsx` | Applies `data-theme` attribute to `<html>` |

Theme preference is persisted in `localStorage` under the key `theme`
(`"light"` / `"dark"`).
