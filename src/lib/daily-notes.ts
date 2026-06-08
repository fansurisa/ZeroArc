const STORAGE_PREFIX = "daily-note-";
const IMG_PREFIX = "daily-note-img-";
const LABELS_KEY = "daily-note-labels";

// Fired on the window whenever the global label list changes, so every open
// day card can re-read and stay in sync (mirrors the calendar EVENTS_CHANGED).
export const LABELS_CHANGED = "daily-note-labels-changed";

// Fired after a bulk content mutation (e.g. label migration) so open day cards
// reload their editor from storage instead of clobbering it on the next keystroke.
export const NOTES_CHANGED = "daily-note-notes-changed";

export type DailyNoteLabel = { id: string; name: string; isDefault?: boolean };

export const DEFAULT_LABELS: DailyNoteLabel[] = [
  { id: "general", name: "General", isDefault: true },
  { id: "work", name: "Work", isDefault: true },
];

// Content key per date + label. The default "general" label keeps the legacy
// un-suffixed key so all pre-existing notes stay intact and become the General
// page automatically. Other labels are namespaced with "::<labelId>".
function noteKey(dateKey: string, labelId: string): string {
  return labelId === "general"
    ? STORAGE_PREFIX + dateKey
    : `${STORAGE_PREFIX}${dateKey}::${labelId}`;
}

export function loadNote(dateKey: string, labelId = "general"): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(noteKey(dateKey, labelId)) || "";
}

export function saveNote(dateKey: string, labelId: string, text: string): void {
  if (typeof window === "undefined") return;
  const key = noteKey(dateKey, labelId);
  if (text.trim()) {
    localStorage.setItem(key, text);
  } else {
    localStorage.removeItem(key);
  }
}

// ── Global labels ──────────────────────────────────────────────────────────
export function loadLabels(): DailyNoteLabel[] {
  if (typeof window === "undefined") return DEFAULT_LABELS;
  try {
    const raw = localStorage.getItem(LABELS_KEY);
    if (!raw) return DEFAULT_LABELS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_LABELS;
    const valid = parsed.filter(
      (l): l is DailyNoteLabel =>
        l && typeof l.id === "string" && typeof l.name === "string",
    );
    // Guarantee the default labels are always present and lead the list, but
    // honor a stored (renamed) name when one exists for a default id.
    const merged: DailyNoteLabel[] = DEFAULT_LABELS.map((d) => {
      const stored = valid.find((v) => v.id === d.id);
      return stored ? { ...d, name: stored.name } : d;
    });
    for (const l of valid) {
      if (!merged.some((m) => m.id === l.id)) merged.push(l);
    }
    return merged;
  } catch {
    return DEFAULT_LABELS;
  }
}

export function saveLabels(labels: DailyNoteLabel[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(LABELS_KEY, JSON.stringify(labels));
  window.dispatchEvent(new CustomEvent(LABELS_CHANGED));
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "label"
  );
}

// Create a new global label. Returns the created label, or null if the name is
// empty or duplicates an existing one (case-insensitive).
export function addLabel(name: string): DailyNoteLabel | null {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const labels = loadLabels();
  if (labels.some((l) => l.name.toLowerCase() === trimmed.toLowerCase())) {
    return null;
  }
  let id = slugify(trimmed);
  if (labels.some((l) => l.id === id)) {
    let n = 2;
    while (labels.some((l) => l.id === `${id}-${n}`)) n++;
    id = `${id}-${n}`;
  }
  const label: DailyNoteLabel = { id, name: trimmed };
  saveLabels([...labels, label]);
  return label;
}

// Rename an existing label (id is preserved, so content mapping is untouched).
// Returns false on empty name or a case-insensitive duplicate of another label.
export function renameLabel(labelId: string, name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  const labels = loadLabels();
  if (!labels.some((l) => l.id === labelId)) return false;
  if (
    labels.some(
      (l) => l.id !== labelId && l.name.toLowerCase() === trimmed.toLowerCase(),
    )
  ) {
    return false;
  }
  saveLabels(
    labels.map((l) => (l.id === labelId ? { ...l, name: trimmed } : l)),
  );
  return true;
}

// Every full localStorage key holding content for a label, across all dates.
function noteKeysForLabel(labelId: string): string[] {
  if (typeof window === "undefined") return [];
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k || !k.startsWith(STORAGE_PREFIX)) continue;
    if (k.startsWith(IMG_PREFIX) || k === LABELS_KEY) continue;
    const rest = k.slice(STORAGE_PREFIX.length); // "<date>" or "<date>::<labelId>"
    if (labelId === "general") {
      if (!rest.includes("::")) keys.push(k); // un-suffixed → general page
    } else if (rest.endsWith(`::${labelId}`)) {
      keys.push(k);
    }
  }
  return keys;
}

// Date keys that currently have non-empty content under the given label.
export function datesWithNotesForLabel(labelId: string): string[] {
  const suffix = labelId === "general" ? "" : `::${labelId}`;
  const dates: string[] = [];
  for (const k of noteKeysForLabel(labelId)) {
    if (!(localStorage.getItem(k) || "").trim()) continue;
    const rest = k.slice(STORAGE_PREFIX.length);
    const date = suffix ? rest.slice(0, rest.length - suffix.length) : rest;
    if (date) dates.push(date);
  }
  return dates;
}

export function labelHasNotes(labelId: string): boolean {
  return datesWithNotesForLabel(labelId).length > 0;
}

// Separator inserted between preserved target content and migrated content.
const MIGRATE_SEPARATOR = "\n\n---\n\n";

// Append every date's content from `fromLabelId` to the end of the same date's
// content under `toLabelId`, preserving existing target content, then clear the
// source. Works across ALL dates, not just visible cards.
export function migrateLabelNotes(
  fromLabelId: string,
  toLabelId: string,
): void {
  if (typeof window === "undefined" || fromLabelId === toLabelId) return;
  let changed = false;
  for (const date of datesWithNotesForLabel(fromLabelId)) {
    const fromContent = loadNote(date, fromLabelId);
    if (!fromContent.trim()) continue;
    const toContent = loadNote(date, toLabelId);
    const merged = toContent.trim()
      ? toContent + MIGRATE_SEPARATOR + fromContent
      : fromContent;
    saveNote(date, toLabelId, merged);
    saveNote(date, fromLabelId, ""); // clears (removes the key)
    changed = true;
  }
  if (changed) window.dispatchEvent(new CustomEvent(NOTES_CHANGED));
}

// Delete a custom label globally and remove all of its content across dates.
// Refuses to delete a default label or the last remaining label.
export function deleteLabel(labelId: string): boolean {
  if (typeof window === "undefined") return false;
  const labels = loadLabels();
  const target = labels.find((l) => l.id === labelId);
  if (!target || target.isDefault) return false;
  if (labels.length <= 1) return false;
  for (const k of noteKeysForLabel(labelId)) localStorage.removeItem(k);
  saveLabels(labels.filter((l) => l.id !== labelId));
  return true;
}

export function saveImage(imgId: string, src: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    localStorage.setItem(IMG_PREFIX + imgId, src);
    return true;
  } catch {
    return false; // QuotaExceededError
  }
}

export function loadImage(imgId: string): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(IMG_PREFIX + imgId);
}

export function deleteImage(imgId: string): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(IMG_PREFIX + imgId);
}

// ── Report / cross-date queries ───────────────────────────────────────────

export type DailyNoteEntry = {
  dateKey: string; // YYYY-MM-DD
  labelId: string;
  labelName: string;
  content: string;
};

/** Return every non-empty note whose date falls within [startDate, endDate]
 *  (inclusive). Scans all labels (default + user-created). */
export function getDailyNotesByDateRange(
  startDate: string,
  endDate: string,
): DailyNoteEntry[] {
  if (typeof window === "undefined") return [];

  const labels = loadLabels();
  const labelMap = new Map(labels.map((l) => [l.id, l.name]));
  const entries: DailyNoteEntry[] = [];

  const start = new Date(startDate + "T00:00:00");
  const end = new Date(endDate + "T00:00:00");
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return [];

  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith(STORAGE_PREFIX)) continue;
    if (key.startsWith(IMG_PREFIX) || key === LABELS_KEY) continue;

    const rest = key.slice(STORAGE_PREFIX.length);
    let dateStr: string;
    let labelId = "general";

    if (rest.includes("::")) {
      const idx = rest.lastIndexOf("::");
      dateStr = rest.slice(0, idx);
      labelId = rest.slice(idx + 2);
    } else {
      dateStr = rest;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;
    const date = new Date(dateStr + "T00:00:00");
    if (isNaN(date.getTime())) continue;
    if (date < start || date > end) continue;

    const raw = localStorage.getItem(key);
    if (!raw || !raw.trim()) continue;

    entries.push({
      dateKey: dateStr,
      labelId,
      labelName: labelMap.get(labelId) ?? labelId,
      content: raw.trim(),
    });
  }

  entries.sort(
    (a, b) =>
      a.dateKey.localeCompare(b.dateKey) || a.labelId.localeCompare(b.labelId),
  );
  return entries;
}
