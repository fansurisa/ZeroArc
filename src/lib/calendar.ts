export type EventType = "reminder" | "event" | "task";
export type EventSource = "chat" | "manual" | "daily-notes";

export type CalendarEvent = {
  id: string;
  title: string;
  description?: string;
  date: string; // YYYY-MM-DD (local)
  time?: string; // HH:mm (24h)
  type: EventType;
  source?: EventSource;
  chatId?: number; // source conversation id, set when source === "chat"
  messageId?: number; // source assistant message id, set when source === "chat"
  createdAt: string;
  completed?: boolean;
  notified?: boolean; // a due notification has already been fired
};

/** Fired on the window whenever the event store changes (same-tab updates). */
export const EVENTS_CHANGED = "zeroarc:events-changed";

function emitChanged() {
  if (typeof window !== "undefined")
    window.dispatchEvent(new CustomEvent(EVENTS_CHANGED));
}

/** Local (NOT UTC) date key for `d`. Asia/Jakarta-safe. */
export function dateKeyOf(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function todayKey(): string {
  return dateKeyOf(new Date());
}

/** Sort comparator: by date then time (untimed events sort last within a day). */
export function byDateTime(a: CalendarEvent, b: CalendarEvent): number {
  return (a.date + (a.time || "99:99")).localeCompare(
    b.date + (b.time || "99:99"),
  );
}

// ──── Persistence: SQLite via /api/events (was browser localStorage) ────

/** Fetch all events, sorted. Returns [] on any failure (best-effort UI). */
export async function getEvents(): Promise<CalendarEvent[]> {
  try {
    const res = await fetch("/api/events", { cache: "no-store" });
    if (!res.ok) return [];
    const data = (await res.json()) as { events: CalendarEvent[] };
    return (data.events || []).sort(byDateTime);
  } catch {
    return [];
  }
}

export async function getEvent(id: string): Promise<CalendarEvent | null> {
  try {
    const res = await fetch(`/api/events/${id}`, { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as { event: CalendarEvent };
    return data.event ?? null;
  } catch {
    return null;
  }
}

export async function addEvent(
  event: Omit<CalendarEvent, "id" | "createdAt">,
): Promise<CalendarEvent> {
  const res = await fetch("/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(event),
  });
  const data = (await res.json()) as { event: CalendarEvent };
  emitChanged();
  return data.event;
}

export async function updateEvent(
  id: string,
  patch: Partial<Omit<CalendarEvent, "description" | "time">> & {
    description?: string | null;
    time?: string | null;
  },
): Promise<void> {
  await fetch(`/api/events/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  emitChanged();
}

export async function deleteEvent(id: string): Promise<void> {
  await fetch(`/api/events/${id}`, { method: "DELETE" });
  emitChanged();
}

export async function toggleComplete(
  id: string,
  completed: boolean,
): Promise<void> {
  await updateEvent(id, { completed });
}

// Set synchronously before the first await so a re-entrant call (e.g. React
// StrictMode double-mounting the effect) bails before importing a second time.
let migrationStarted = false;

/**
 * One-time import of events from the old browser localStorage store into
 * SQLite. Runs at most once per browser (guarded by a flag + in-memory latch).
 * No-op when there's nothing to migrate. Returns true if any events imported.
 */
export async function migrateLocalEvents(): Promise<boolean> {
  if (typeof window === "undefined" || migrationStarted) return false;
  migrationStarted = true;
  const FLAG = "zeroarc.eventsMigrated";
  const KEY = "zeroarc.calendarEvents";
  try {
    if (localStorage.getItem(FLAG)) return false;
    const raw = localStorage.getItem(KEY);
    const arr = raw ? (JSON.parse(raw) as CalendarEvent[]) : [];
    // Mark migrated up front so a reload mid-import can't import again.
    localStorage.setItem(FLAG, "1");
    if (!Array.isArray(arr) || arr.length === 0) {
      return false;
    }
    for (const e of arr) {
      await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: e.title,
          description: e.description,
          date: e.date,
          time: e.time,
          type: e.type,
          source: e.source,
          chatId: e.chatId,
          messageId: e.messageId,
        }),
      }).catch(() => {});
    }
    localStorage.setItem(FLAG, "1");
    emitChanged();
    return true;
  } catch {
    return false;
  }
}

/** Human label relative to today: Today / Tomorrow / weekday / short date. */
export function relativeLabel(dateKey: string): string {
  const d = new Date(dateKey + "T00:00:00");
  const t = new Date(todayKey() + "T00:00:00");
  const diff = Math.round((d.getTime() - t.getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff > 1 && diff <= 7)
    return d.toLocaleDateString("en-US", { weekday: "long" });
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/** "14:30" -> "2:30 PM". Returns "" for empty. */
export function formatTime(time?: string): string {
  if (!time) return "";
  const [h, m] = time.split(":").map(Number);
  if (Number.isNaN(h)) return time;
  const ampm = h >= 12 ? "PM" : "AM";
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr}:${String(m || 0).padStart(2, "0")} ${ampm}`;
}

// ──── Reminder parsing from chat (Indonesian + English) ────

/** Phrases that signal "put this on my calendar" (type → event). */
const EVENT_TRIGGERS = [
  "buatkan saya event",
  "buatkan event",
  "buat event",
  "bikin event",
  "tambahkan event",
  "tambah event",
  "buatkan acara",
  "buat acara",
  "buatkan jadwal",
  "tambahkan ke kalender",
  "tambah ke kalender",
  "add to calendar",
  "add event",
  "create event",
  "jadwalkan",
  "schedule this",
  "buatkan event ini",
  "catat di kalender",
];

/** Phrases that signal "remind me" (type → reminder). */
const REMINDER_TRIGGERS = [
  "ingetin",
  "ingatin",
  "ingatkan",
  "inget ya",
  "jangan lupa",
  "tolong ingetin",
  "izin remind",
  "remind untuk",
  "remind me",
  "reminder untuk",
  "buatkan reminder",
  "buat reminder",
  "set reminder",
  "set a reminder",
  "reminder",
  "don't let me forget",
  "dont let me forget",
];

/** Explicit calendar intent — loose words like "nanti"/"besok" alone won't trigger. */
const TRIGGER_WORDS = [...EVENT_TRIGGERS, ...REMINDER_TRIGGERS];

const DAY_NAMES: Record<string, number> = {
  minggu: 0,
  senin: 1,
  selasa: 2,
  rabu: 3,
  kamis: 4,
  jumat: 5,
  "jum'at": 5,
  sabtu: 6,
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

/**
 * Detect a reminder request and extract { title, date, time }.
 * Returns null when no explicit reminder intent is present.
 */
export function parseReminderFromMessage(
  message: string,
): Omit<CalendarEvent, "id" | "createdAt"> | null {
  const text = message.toLowerCase();
  if (!TRIGGER_WORDS.some((w) => text.includes(w))) return null;

  const isEvent = EVENT_TRIGGERS.some((w) => text.includes(w));

  const today = new Date();
  const targetDate = new Date(today);

  if (text.includes("besok") || text.includes("tomorrow")) {
    targetDate.setDate(targetDate.getDate() + 1);
  } else if (text.includes("lusa")) {
    targetDate.setDate(targetDate.getDate() + 2);
  } else if (text.includes("minggu depan") || text.includes("next week")) {
    targetDate.setDate(targetDate.getDate() + 7);
  } else {
    for (const [name, dayNum] of Object.entries(DAY_NAMES)) {
      // word-ish boundary so "minggu" in "minggu depan" still works but avoids substrings
      if (new RegExp(`\\b${name}\\b`).test(text)) {
        const currentDay = today.getDay();
        let diff = dayNum - currentDay;
        if (diff <= 0) diff += 7; // next occurrence
        targetDate.setDate(targetDate.getDate() + diff);
        break;
      }
    }
  }

  // Time detection: "jam 3", "pukul 14:00", "pk 08.30 WIB", "at 9pm", "jam 2 siang".
  // First try a prefixed form (jam/pukul/pkl/pk/jm/at); fall back to a bare
  // "HH.MM"/"HH:MM" optionally followed by a period word (e.g. "08.30 WIB").
  let time: string | undefined;
  let tm = message.match(
    /\b(?:jam|pukul|pkl|pk|jm|at)\b\s*\.?\s*(\d{1,2})(?:[:.](\d{2}))?\s*(pagi|siang|sore|malam|am|pm|wib|wita|wit)?/i,
  );
  if (!tm) {
    tm = message.match(
      /\b(\d{1,2})[:.](\d{2})\s*(pagi|siang|sore|malam|am|pm|wib|wita|wit)?\b/i,
    );
  }
  if (tm) {
    let hour = parseInt(tm[1], 10);
    const mins = tm[2] || "00";
    const period = tm[3]?.toLowerCase();
    if (
      (period === "pm" || period === "sore" || period === "malam") &&
      hour < 12
    )
      hour += 12;
    if ((period === "am" || period === "pagi") && hour === 12) hour = 0;
    if (period === "siang" && hour < 11) hour += 12; // "jam 1 siang" -> 13
    if (hour >= 0 && hour <= 23)
      time = `${String(hour).padStart(2, "0")}:${mins}`;
  }

  // Location → description: "lokasi di Lt. 3 Ruang Semeru" / "tempat: Ruang A".
  // Allow internal periods ("Lt.") but cut at commas, newlines, or trailing
  // politeness ("yaa Pak", "thank you", "terima kasih").
  let description: string | undefined;
  const loc = message.match(/(?:lokasi|tempat)(?:\s*(?:di|:))?\s*([^,\n]+)/i);
  if (loc) {
    description = loc[1]
      .split(
        /\b(?:yaa?|ya\b|pak|bu|mas|mbak|thank|thanks|terima kasih|makasih)\b/i,
      )[0]
      .trim()
      .replace(/[.\s]+$/, "")
      .replace(/\s+/g, " ");
    if (description.length < 2) description = undefined;
  }

  // Build a clean title from the message
  let title = message;
  for (const w of [...TRIGGER_WORDS, "minta tolong", "tolong", "minta"]) {
    title = title.replace(new RegExp(w, "gi"), "");
  }
  title = title
    // location & time we already captured
    .replace(/(?:lokasi|tempat)(?:\s*(?:di|:))?\s*[^,\n]+/gi, "")
    .replace(
      /\b(?:jam|pukul|pkl|pk|jm|at)\b\s*\.?\s*\d{1,2}(?:[:.]\d{2})?\s*(pagi|siang|sore|malam|am|pm|wib|wita|wit)?/gi,
      "",
    )
    .replace(
      /\b\d{1,2}[:.]\d{2}\s*(pagi|siang|sore|malam|am|pm|wib|wita|wit)?\b/gi,
      "",
    )
    .replace(/\b(wib|wita|wit)\b/gi, "")
    .replace(
      /\b(besok|lusa|nanti|minggu depan|next week|hari ini|today|tomorrow|hari)\b/gi,
      "",
    )
    .replace(
      /\b(senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi,
      "",
    )
    // greetings & politeness
    .replace(
      /\b(selamat\s+(pagi|siang|sore|malam)|soree?|halo|hai|hi|hello|thank you in advance|thanks?|terima kasih|makasih|in advance)\b/gi,
      "",
    )
    // honorific, optionally followed by a name ("Pak Fansuri")
    .replace(/\b(pak|bu|ibu|mas|mbak|kak|bro|sis)\b\.?(\s+[A-Z][a-z]+)?/gi, "")
    .replace(/\b(izin|mohon|tolong|please|to)\b/gi, "")
    .replace(
      /\b(gw|gue|saya|aku|perlu|harus|mau|ingin|kalo|kalau|yaa?|untuk|di|ke|dari|ini|itu|buat|the|a|my)\b/gi,
      "",
    )
    // flatten leftover sentence breaks, then collapse whitespace
    .replace(/[.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[-–—,:\s]+|[-–—,:\s]+$/g, "");

  if (title.length > 60) title = title.slice(0, 60).trim() + "…";

  if (!title || title.length < 2) title = isEvent ? "Event" : "Reminder";
  title = title.charAt(0).toUpperCase() + title.slice(1);

  return {
    title,
    description,
    date: dateKeyOf(targetDate),
    time,
    type: isEvent ? "event" : "reminder",
    source: "chat",
  };
}
