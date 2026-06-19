// Client API for Daily Notes.
//
// One free-form Markdown file per day, stored on disk inside an Obsidian vault
// via the /api/daily-notes routes (so notes open directly in Obsidian and edits
// sync both ways). The whole file body is the note — there are no labels/tabs.
// See src/lib/daily-notes-fs.ts for the server side + on-disk format.

// Debounce window for autosave PUTs (also makes writes safe against rapid keys).
const SAVE_DEBOUNCE_MS = 500;

// ── Day content (disk via API) ────────────────────────────────────────────────
export type DayNote = { content: string; mtime: number };

/** Fetch a day's note + the file mtime (0 if no file). Flushes any pending
 *  autosave for that date first so reads see the latest writes. */
export async function getDayNote(dateKey: string): Promise<DayNote> {
  if (typeof window === "undefined") return { content: "", mtime: 0 };
  await flushKey(dateKey);
  try {
    const r = await fetch(`/api/daily-notes/${dateKey}`);
    if (!r.ok) return { content: "", mtime: 0 };
    const data = await r.json();
    return { content: data.content ?? "", mtime: data.mtime ?? 0 };
  } catch {
    return { content: "", mtime: 0 };
  }
}

export async function loadNote(dateKey: string): Promise<string> {
  return (await getDayNote(dateKey)).content;
}

// ── Autosave (debounced, fire-and-forget) ─────────────────────────────────────
type Pending = { content: string; timer: ReturnType<typeof setTimeout> };
const pending = new Map<string, Pending>(); // key: dateKey

/** Queue a debounced write of a day's note. Callers don't await — saving is
 *  fire-and-forget, exactly as it was with localStorage. */
export function saveNote(dateKey: string, text: string): void {
  if (typeof window === "undefined") return;
  const existing = pending.get(dateKey);
  if (existing) clearTimeout(existing.timer);
  const timer = setTimeout(() => void flushKey(dateKey), SAVE_DEBOUNCE_MS);
  pending.set(dateKey, { content: text, timer });
}

async function flushKey(dateKey: string): Promise<void> {
  const item = pending.get(dateKey);
  if (!item) return;
  clearTimeout(item.timer);
  pending.delete(dateKey);
  try {
    await fetch(`/api/daily-notes/${dateKey}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: item.content }),
    });
  } catch {
    /* best-effort; next keystroke re-queues */
  }
}

/** Flush every queued write. Call before navigating away / before a reload. */
export async function flushPendingSaves(): Promise<void> {
  await Promise.all([...pending.keys()].map(flushKey));
}

// Best-effort flush when the tab is closing/hiding.
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => void flushPendingSaves());
  window.addEventListener("beforeunload", () => void flushPendingSaves());
}

// ── Attachments (images) ──────────────────────────────────────────────────────
/** Upload a base64 image data URL to the vault's attachment folder. */
export async function uploadAttachment(
  dateKey: string,
  dataUrl: string,
): Promise<{ name: string; url: string } | null> {
  if (typeof window === "undefined") return null;
  try {
    const r = await fetch("/api/daily-notes/attachment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date: dateKey, dataUrl }),
    });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

/** URL the editor / Obsidian-style wikilink resolves to for an attachment. */
export function attachmentUrl(name: string): string {
  return `/api/daily-notes/attachment/${encodeURIComponent(name)}`;
}

// ── Report / cross-date queries (disk via API) ────────────────────────────────
export type DailyNoteEntry = {
  dateKey: string; // YYYY-MM-DD
  labelId: string; // always "general" (kept for the report builder)
  labelName: string;
  content: string;
};

/** Every non-empty note whose date falls within [startDate, endDate] inclusive. */
export async function getDailyNotesByDateRange(
  startDate: string,
  endDate: string,
): Promise<DailyNoteEntry[]> {
  if (typeof window === "undefined") return [];
  await flushPendingSaves();
  try {
    const r = await fetch(
      `/api/daily-notes/range?start=${encodeURIComponent(startDate)}&end=${encodeURIComponent(endDate)}`,
    );
    if (!r.ok) return [];
    const data = await r.json();
    return Array.isArray(data.entries) ? data.entries : [];
  } catch {
    return [];
  }
}

// ── One-time import of legacy browser notes into the vault ────────────────────
// The pre-vault format kept notes in localStorage keyed by date(+label), with
// inline images as ":::img:<id>:::" markers and base64 in separate keys. This
// merges each date's notes into one day file and converts images to attachments.
// Run once after pointing the vault at a folder; localStorage is left intact.
const LEGACY_PREFIX = "daily-note-";
const LEGACY_IMG_PREFIX = "daily-note-img-";
const LEGACY_LABELS_KEY = "daily-note-labels";

export async function importLocalStorageNotes(): Promise<{
  days: number;
  images: number;
}> {
  if (typeof window === "undefined") return { days: 0, images: 0 };

  // Collect legacy content keys grouped by date (general first, then others).
  const byDate = new Map<string, { labelId: string; raw: string }[]>();
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k || !k.startsWith(LEGACY_PREFIX)) continue;
    if (k.startsWith(LEGACY_IMG_PREFIX) || k === LEGACY_LABELS_KEY) continue;
    const rest = k.slice(LEGACY_PREFIX.length); // "<date>" or "<date>::<labelId>"
    let date = rest;
    let labelId = "general";
    const sep = rest.indexOf("::");
    if (sep !== -1) {
      date = rest.slice(0, sep);
      labelId = rest.slice(sep + 2);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const raw = localStorage.getItem(k) || "";
    if (!raw.trim()) continue;
    const list = byDate.get(date) || [];
    list.push({ labelId, raw });
    byDate.set(date, list);
  }

  let days = 0;
  let images = 0;
  for (const [date, parts] of byDate) {
    // general first for a stable order, then any other labels
    parts.sort((a, b) =>
      a.labelId === "general" ? -1 : b.labelId === "general" ? 1 : 0,
    );
    const pieces: string[] = [];
    for (const p of parts) {
      let content = p.raw;
      for (const m of [...content.matchAll(/:::img:([^:]+):::/g)]) {
        const dataUrl = localStorage.getItem(LEGACY_IMG_PREFIX + m[1]);
        if (dataUrl) {
          const res = await uploadAttachment(date, dataUrl);
          if (res) {
            content = content.replace(m[0], `![[${res.name}]]`);
            images++;
            continue;
          }
        }
        content = content.replace(m[0], ""); // drop lost image references
      }
      pieces.push(content.trim());
    }
    const merged = pieces.filter(Boolean).join("\n\n");
    if (!merged) continue;
    try {
      await fetch(`/api/daily-notes/${date}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: merged }),
      });
      days++;
    } catch {
      /* skip on failure */
    }
  }
  return { days, images };
}
