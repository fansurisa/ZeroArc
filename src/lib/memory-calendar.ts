/**
 * Calendar-aware memory helpers.
 *
 * Detects when extracted "memories" are actually calendar events (reminders,
 * scheduled tasks, appointments) and creates proper calendar entries instead
 * of polluting the memory store.
 */
import db from "./db";
import type { ExtractedCalendarEvent } from "./memory";

// ── Structured output parsing ──────────────────────────────────────────────

/**
 * Parse the new structured output format (object with memories + calendar_events),
 * falling back to the legacy JSON array format for backward compatibility.
 */
export function parseStructuredMemoryOutput(text: string): {
  memories: { fact: string; kind: string }[];
  calendarEvents: {
    title: string;
    date: string;
    time?: string;
    notes?: string;
  }[];
} {
  if (!text) return { memories: [], calendarEvents: [] };

  // Try to parse as a JSON object with memories + calendar_events fields
  const objMatch = text.match(/\{[\s\S]*\}/);
  if (!objMatch) {
    // No JSON object found, fall back to legacy array format
    return {
      memories: parseJsonArrayWithKinds(text),
      calendarEvents: [],
    };
  }

  try {
    const obj = JSON.parse(objMatch[0]);
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
      return {
        memories: parseJsonArrayWithKinds(text),
        calendarEvents: [],
      };
    }

    // Extract memories
    const memories: { fact: string; kind: string }[] = [];
    if (Array.isArray(obj.memories)) {
      for (const m of obj.memories) {
        if (m && typeof m.fact === "string") {
          memories.push({
            fact: m.fact.trim(),
            kind: typeof m.kind === "string" ? m.kind : "fundamental",
          });
        }
      }
    }

    // Extract calendar events
    const calendarEvents: {
      title: string;
      date: string;
      time?: string;
      notes?: string;
    }[] = [];
    if (Array.isArray(obj.calendar_events)) {
      for (const ce of obj.calendar_events) {
        if (ce && typeof ce.title === "string" && typeof ce.date === "string") {
          calendarEvents.push({
            title: ce.title.trim(),
            date: ce.date.trim(),
            time: typeof ce.time === "string" ? ce.time.trim() : undefined,
            notes: typeof ce.notes === "string" ? ce.notes.trim() : undefined,
          });
        }
      }
    }

    return { memories, calendarEvents };
  } catch {
    return {
      memories: parseJsonArrayWithKinds(text),
      calendarEvents: [],
    };
  }
}

// ── Legacy array parser (mirror from memory.ts so we can use it here) ─────

function parseJsonArrayWithKinds(
  text: string,
): { fact: string; kind: string }[] {
  if (!text) return [];
  const match = text.match(/\[[\s\S]*\]/);
  if (!match) return [];
  try {
    const arr = JSON.parse(match[0]);
    return Array.isArray(arr)
      ? arr
          .filter(
            (x: unknown) =>
              typeof x === "object" &&
              x !== null &&
              typeof (x as Record<string, unknown>).fact === "string",
          )
          .map((x: Record<string, unknown>) => ({
            fact: (x.fact as string).trim(),
            kind: typeof x.kind === "string" ? x.kind : "fundamental",
          }))
      : [];
  } catch {
    return [];
  }
}

// ── Backend guardrail: detect calendar-event-like memories ─────────────────

/**
 * Detect if a memory content looks like it should be a calendar event instead.
 * Uses keyword/pattern matching as a safety net when the AI model misclassifies.
 */
export function isCalendarEventContent(content: string): boolean {
  const c = content.toLowerCase();

  // Wrapper produced by older prompts: definitely not durable memory.
  if (/\buser has an event\b/i.test(c)) return true;

  // Temporal signals strongly indicate the item belongs in Calendar.
  const temporalPatterns: RegExp[] = [
    // Date pattern: YYYY-MM-DD
    /\b\d{4}-\d{2}-\d{2}\b/,
    // Date pattern: DD/MM/YYYY or similar
    /\b\d{1,2}[\/]\d{1,2}[\/]\d{2,4}\b/,
    // Time with timezone: "09:00 WIB", "2:30 PM"
    /\b\d{1,2}[:.]\d{2}\s*(am|pm|wib|wita|wit)\b/i,
    // "on MONTH DAY" (English months)
    /\bon\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2}\b/i,
    // "pada tanggal DD MONTH" (Indonesian)
    /\btanggal\s+\d{1,2}\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)\b/i,
    // "at HH:MM"
    /\bat\s+\d{1,2}[:.]\d{2}\b/i,
    // "jam/pukul/pk HH"
    /\b(jam|pukul|pk\.?)\s+\d{1,2}\b/i,
    // Relative date + time forms
    /\b(besok|lusa|tomorrow)\b.*\b(at|jam|pukul|pk\.?)\s+\d{1,2}\b/i,
    /\bnext\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i,
  ];

  for (const p of temporalPatterns) {
    if (p.test(c)) return true;
  }

  return false;
}

// ── Salvage: parse calendar event from misclassified memory text ──────────

/**
 * Attempt to salvage a calendar event from a memory text that was
 * misclassified by the AI. Tries to extract date, time, and title.
 * Returns null if the text doesn't contain enough calendar information.
 */
export function parseCalendarFromMemoryText(
  content: string,
): ExtractedCalendarEvent | null {
  // Try to parse explicit YYYY-MM-DD date from the content
  const dateMatch = content.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  // Try to parse explicit HH:MM time
  const timeMatch = content.match(/\b(\d{2}:\d{2})\b/);

  let date: string;

  if (dateMatch) {
    date = dateMatch[1];
  } else {
    // Try relative dates (besok, lusa, day names)
    const today = new Date();
    const targetDate = new Date(today);
    const lower = content.toLowerCase();

    if (/\bbesok\b|\btomorrow\b/i.test(lower)) {
      targetDate.setDate(targetDate.getDate() + 1);
    } else if (/\blusa\b/i.test(lower)) {
      targetDate.setDate(targetDate.getDate() + 2);
    } else {
      // Try weekday names
      const dayNames: Record<string, number> = {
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
      let found = false;
      for (const [name, dayNum] of Object.entries(dayNames)) {
        if (new RegExp("\\b" + name + "\\b", "i").test(lower)) {
          const currentDay = today.getDay();
          let diff = dayNum - currentDay;
          if (diff <= 0) diff += 7;
          targetDate.setDate(targetDate.getDate() + diff);
          found = true;
          break;
        }
      }
      if (!found) return null; // Can't determine the date
    }

    const y = targetDate.getFullYear();
    const m = String(targetDate.getMonth() + 1).padStart(2, "0");
    const d = String(targetDate.getDate()).padStart(2, "0");
    date = y + "-" + m + "-" + d;
  }

  const noteMatch = content.match(
    /\b(?:with note(?: to)?|note(?: to)?|catatan|notes?)\b\s*:?\s*(.+)$/i,
  );
  const notes = noteMatch?.[1]
    ?.trim()
    .replace(/[.\s]+$/, "")
    .replace(/^to\s+/i, "");

  // Extract time
  let time: string | undefined;
  if (timeMatch) {
    time = timeMatch[1];
  } else {
    // Try Indonesian time patterns: "jam 9", "pukul 14:00", "pk 08.30"
    const tm = content.match(
      /\b(?:jam|pukul|pkl|pk|jm|at)\b\s*\.?\s*(\d{1,2})(?:[:.](\d{2}))?\s*(pagi|siang|sore|malam|am|pm)?/i,
    );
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
      if (period === "siang" && hour < 11) hour += 12;
      if (hour >= 0 && hour <= 23)
        time = String(hour).padStart(2, "0") + ":" + mins;
    }
  }

  // Build a clean title from the memory text
  let title = content
    // Remove "User has an event '...'" wrapper
    .replace(/user has an event.*?'([^']+)'/i, "$1")
    // Remove date/time fragments we already captured
    .replace(/\bon\s+\d{4}-\d{2}-\d{2}\b.*/i, "")
    .replace(/\bat\s+\d{2}:\d{2}\b.*/i, "")
    .replace(
      /\b(jam|pukul|pkl|pk|jm)\s+\d{1,2}(?:[:.]\d{2})?\s*(pagi|siang|sore|malam|am|pm|wib|wita|wit)?\b/gi,
      "",
    )
    .replace(/\b(besok|lusa|tomorrow|hari ini|today|wib|wita|wit)\b/gi, "")
    .replace(
      /\b(senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi,
      "",
    )
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[-–—,:\s]+|[-–—,:\s]+$/g, "");

  if (title.length > 80) title = title.slice(0, 80).trim() + "…";
  if (!title || title.length < 2) title = "Reminder";
  title = title.charAt(0).toUpperCase() + title.slice(1);

  return { title, date, time, notes };
}

/**
 * Create a calendar event directly in the database.
 * Returns the created event info.
 */
function meaningfulEventTokens(title: string): string[] {
  const stop = new Set([
    "the",
    "user",
    "requested",
    "requesting",
    "request",
    "event",
    "reminder",
    "untuk",
    "buat",
    "bikin",
    "dengan",
    "yang",
    "via",
  ]);

  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 5 && !stop.has(token));
}

export function createCalendarEvent(ev: {
  title: string;
  date: string;
  time?: string;
  notes?: string;
}): ExtractedCalendarEvent {
  const existing = db
    .prepare(
      `SELECT id, title, description, date, time FROM events
       WHERE lower(title) = lower(?)
       AND date = ?
       AND COALESCE(time, '') = COALESCE(?, '')
       LIMIT 1`,
    )
    .get(ev.title, ev.date, ev.time ?? null) as
    | {
        id: string;
        title: string;
        description: string | null;
        date: string;
        time: string | null;
      }
    | undefined;

  if (existing) {
    return {
      id: existing.id,
      title: existing.title,
      date: existing.date,
      time: existing.time ?? undefined,
      notes: existing.description ?? undefined,
    };
  }

  const sameSlot = db
    .prepare(
      `SELECT id, title, description, date, time FROM events
       WHERE date = ?
       AND COALESCE(time, '') = COALESCE(?, '')`,
    )
    .all(ev.date, ev.time ?? null) as {
    id: string;
    title: string;
    description: string | null;
    date: string;
    time: string | null;
  }[];

  const evTokens = meaningfulEventTokens(ev.title);
  const similar = sameSlot.find((candidate) => {
    const candidateTokens = meaningfulEventTokens(candidate.title);
    return evTokens.some((token) => candidateTokens.includes(token));
  });

  if (similar) {
    return {
      id: similar.id,
      title: similar.title,
      date: similar.date,
      time: similar.time ?? undefined,
      notes: similar.description ?? undefined,
    };
  }

  const eventId =
    typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);

  db.prepare(
    `INSERT INTO events (id, title, description, date, time, type, source, completed, notified, created_at)
     VALUES (?, ?, ?, ?, ?, 'reminder', 'chat', 0, 0, ?)`,
  ).run(
    eventId,
    ev.title,
    ev.notes ?? null,
    ev.date,
    ev.time ?? null,
    new Date().toISOString(),
  );

  return {
    id: eventId,
    title: ev.title,
    date: ev.date,
    time: ev.time,
    notes: ev.notes,
  };
}

/**
 * Move existing bad memory entries like "User has an event ..." into Calendar
 * and archive the memory so it no longer pollutes future system prompts.
 */
export function migrateScheduledMemoriesToCalendar(): {
  migrated: number;
  archived: number;
} {
  const rows = db
    .prepare(
      `SELECT id, content FROM memories
       WHERE status = 'active'
       ORDER BY created_at DESC`,
    )
    .all() as { id: number; content: string }[];

  let migrated = 0;
  let archived = 0;
  const now = Date.now();

  for (const row of rows) {
    if (!isCalendarEventContent(row.content)) continue;

    const event = parseCalendarFromMemoryText(row.content);
    if (event) {
      createCalendarEvent(event);
      migrated++;
    }

    db.prepare(
      `UPDATE memories
       SET status = 'expired', updated_at = ?
       WHERE id = ?`,
    ).run(now, row.id);
    archived++;
  }

  return { migrated, archived };
}
