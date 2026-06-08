import db from "./db";
import {
  getPersonality,
  getDisplayName,
  deepseekComplete,
  ChatMessage,
} from "./deepseek";

export type MemoryKind = "temporary" | "fundamental";
export type MemoryStatus = "active" | "expired" | "completed";

export type Memory = {
  id: number;
  content: string;
  kind: MemoryKind;
  expires_at: number | null;
  status: MemoryStatus;
  completed_at: number | null;
  created_at: number;
};

export type MemoryFilter = {
  kind?: MemoryKind;
  status?: MemoryStatus | "active-only" | "archived";
};

// ── Queries ──────────────────────────────────────────────────────────────────

export function getMemories(filter?: MemoryFilter): Memory[] {
  let sql =
    "SELECT id, content, kind, expires_at, status, completed_at, created_at FROM memories";
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filter?.kind) {
    conditions.push("kind = ?");
    params.push(filter.kind);
  }

  if (filter?.status) {
    if (filter.status === "active-only") {
      conditions.push("status = 'active'");
      // Also auto-expire: if expires_at is in the past and status is still active,
      // we treat them as expired but the DB row may not have been updated yet.
      conditions.push("(expires_at IS NULL OR expires_at > ?)");
      params.push(Date.now());
    } else if (filter.status === "archived") {
      conditions.push(
        "(status IN ('expired','completed') OR (status = 'active' AND expires_at IS NOT NULL AND expires_at <= ?))",
      );
      params.push(Date.now());
    } else {
      conditions.push("status = ?");
      params.push(filter.status);
    }
  }

  if (conditions.length > 0) {
    sql += " WHERE " + conditions.join(" AND ");
  }

  sql += " ORDER BY created_at DESC";

  return (db.prepare(sql).all(...params) as Memory[]).map((r) => ({
    ...r,
    expires_at: r.expires_at ?? null,
    completed_at: r.completed_at ?? null,
  }));
}

// ── Mutations ────────────────────────────────────────────────────────────────

export function addMemory(
  content: string,
  kind: MemoryKind = "fundamental",
  expires_at: number | null = null,
): Memory | null {
  const clean = content.trim();
  if (!clean) return null;
  const now = Date.now();
  try {
    db.prepare(
      `INSERT OR IGNORE INTO memories (content, kind, expires_at, status, created_at)
       VALUES (?, ?, ?, 'active', ?)`,
    ).run(clean, kind, expires_at, now);
    const row = db
      .prepare(
        "SELECT id, content, kind, expires_at, status, completed_at, created_at FROM memories WHERE content = ?",
      )
      .get(clean) as Memory | undefined;
    return row ?? null;
  } catch {
    return null;
  }
}

export function updateMemory(
  id: number,
  content: string,
  kind?: MemoryKind,
  expires_at?: number | null,
): void {
  const clean = content.trim();
  if (!clean) return;

  const sets: string[] = ["content = ?"];
  const params: unknown[] = [clean];

  if (kind !== undefined) {
    sets.push("kind = ?");
    params.push(kind);
  }
  if (expires_at !== undefined) {
    sets.push("expires_at = ?");
    params.push(expires_at);
  }

  params.push(id);
  db.prepare(`UPDATE memories SET ${sets.join(", ")} WHERE id = ?`).run(
    ...params,
  );
}

export function deleteMemory(id: number): void {
  db.prepare("DELETE FROM memories WHERE id = ?").run(id);
}

export function moveMemoryKind(id: number, kind: MemoryKind): void {
  // When moving to fundamental, clear expiry
  if (kind === "fundamental") {
    db.prepare(
      "UPDATE memories SET kind = ?, expires_at = NULL, status = 'active', completed_at = NULL WHERE id = ?",
    ).run(kind, id);
  } else {
    db.prepare(
      "UPDATE memories SET kind = ?, status = 'active', completed_at = NULL WHERE id = ?",
    ).run(kind, id);
  }
}

export function extendExpiry(id: number, days: number): number {
  const row = db
    .prepare("SELECT expires_at FROM memories WHERE id = ?")
    .get(id) as { expires_at: number | null } | undefined;
  const base =
    row?.expires_at && row.expires_at > Date.now()
      ? row.expires_at
      : Date.now();
  const newExpiry = base + days * 86_400_000;
  db.prepare(
    "UPDATE memories SET expires_at = ?, status = 'active' WHERE id = ?",
  ).run(newExpiry, id);
  return newExpiry;
}

export function setExpiry(id: number, expires_at: number | null): void {
  db.prepare(
    "UPDATE memories SET expires_at = ?, status = 'active' WHERE id = ?",
  ).run(expires_at, id);
}

export function markDone(id: number): void {
  db.prepare(
    "UPDATE memories SET status = 'completed', completed_at = ? WHERE id = ?",
  ).run(Date.now(), id);
}

export function markActive(id: number): void {
  db.prepare(
    "UPDATE memories SET status = 'active', completed_at = NULL WHERE id = ?",
  ).run(id);
}

// ── Smart classification heuristics ──────────────────────────────────────────

const TEMPORAL_PATTERNS = [
  /\b(tomorrow|today|tonight|next week|next month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
  /\b(deadline|due|due date|by |before |until |ends? on|expires? on)\b/i,
  /\b(remind|reminder|remind me|don't forget)\b/i,
  /\b(schedul|appointment|meeting|call |sync |standup|check-in|checkin)\b/i,
  /\b(task|todo|to-do|to do|action item|action:|need to|must |have to|should )\b/i,
  /\b(event|webinar|workshop|conference|presentation|demo)\b/i,
  /\b(submit|submission|report|deliverable|milestone|sprint)\b/i,
  /\b(plan|planning|fdg|focus group|interview|research session)\b/i,
  /\b(jam|hackathon|release|launch|shipping|deploy)\b/i,
  /\b\d{1,2}[\/\-\.]\d{1,2}([\/\-\.]\d{2,4})?\b/, // dates like 12/25, 12-25-2024
  /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{1,2}\b/i, // "Jan 15"
];

const FUNDAMENTAL_PATTERNS = [
  /\b(my name is|i am |i'm |call me |i go by)\b/i,
  /\b(i (live|reside|stay) in|i'm (from|based in|located in))\b/i,
  /\b(i work|my job|i'm a |i am a |my role|my position|as a |i do )\b/i,
  /\b(i prefer|i like|i love|i enjoy|i'm into|my favorite|i dislike|i hate)\b/i,
  /\b(my (workflow|process|style|approach|methodology|setup|environment|tools?))\b/i,
  /\b(we are|our team|our company|my company|our product|our project)\b/i,
  /\b(we use|we build|we develop|we design|we focus on|we specialize in)\b/i,
  /\b(our (goal|mission|vision|strategy|roadmap|okr|kpi))\b/i,
  /\b(tech stack|stack is|using |built with|written in|powered by)\b/i,
  /\b(always |never |usually |typically |generally |normally )\b/i,
];

export function classifyMemory(content: string): MemoryKind {
  const c = content.toLowerCase();

  let tempScore = 0;
  let fundScore = 0;

  for (const p of TEMPORAL_PATTERNS) {
    if (p.test(c)) tempScore++;
  }
  for (const p of FUNDAMENTAL_PATTERNS) {
    if (p.test(c)) fundScore++;
  }

  // Strong date signals → temporary
  if (/\b\d{1,2}[\/\-\.]\d{1,2}([\/\-\.]\d{2,4})?\b/.test(c)) tempScore += 2;
  if (/\b\d{1,2}:\d{2}\b/.test(c)) tempScore += 2; // time like "3:00pm"
  if (/\b\d{1,2}\s*(am|pm)\b/i.test(c)) tempScore += 2;
  if (
    /\b(next|this|coming|upcoming) (week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(
      c,
    )
  )
    tempScore += 2;

  // Strong identity signals → fundamental
  if (/\b(my name is|i am |i'm |call me )/i.test(c)) fundScore += 2;
  if (/\b(i (live|reside) in|i'm from|i'm based in)/i.test(c)) fundScore += 2;
  if (/\b(i work|my job is|i'm a |i am a (?!student))/i.test(c)) fundScore += 2;

  if (tempScore > fundScore) return "temporary";
  if (fundScore > tempScore) return "fundamental";

  // Default: if any temporal pattern matched, go temporary; else fundamental
  return tempScore > 0 ? "temporary" : "fundamental";
}

export function suggestExpiry(content: string): number | null {
  const c = content.toLowerCase();

  // "tomorrow" → +1 day
  if (/\btomorrow\b/i.test(c)) return Date.now() + 86_400_000;

  // "next week" → +7 days
  if (/\bnext week\b/i.test(c)) return Date.now() + 7 * 86_400_000;

  // "next month" → +30 days
  if (/\bnext month\b/i.test(c)) return Date.now() + 30 * 86_400_000;

  // "today" or "tonight" → end of day
  if (/\b(today|tonight)\b/i.test(c)) {
    const eod = new Date();
    eod.setHours(23, 59, 59, 999);
    return eod.getTime();
  }

  // Specific day of week → next occurrence
  const days: Record<string, number> = {
    sunday: 0,
    monday: 1,
    tuesday: 2,
    wednesday: 3,
    thursday: 4,
    friday: 5,
    saturday: 6,
  };
  for (const [day, target] of Object.entries(days)) {
    if (c.includes(day)) {
      const now = new Date();
      const current = now.getDay();
      let diff = target - current;
      if (diff <= 0) diff += 7;
      const d = new Date(now);
      d.setDate(d.getDate() + diff);
      d.setHours(23, 59, 59, 999);
      return d.getTime();
    }
  }

  // "Monday" vs "on Monday" — capitalize check
  for (const [day, target] of Object.entries(days)) {
    const cap = day.charAt(0).toUpperCase() + day.slice(1);
    if (content.includes(cap)) {
      const now = new Date();
      const current = now.getDay();
      let diff = target - current;
      if (diff <= 0) diff += 7;
      const d = new Date(now);
      d.setDate(d.getDate() + diff);
      d.setHours(23, 59, 59, 999);
      return d.getTime();
    }
  }

  // MM/DD or DD/MM patterns
  const dateMatch = content.match(
    /\b(\d{1,2})[\/\-\.](\d{1,2})(?:[\/\-\.](\d{2,4}))?\b/,
  );
  if (dateMatch) {
    const now = new Date();
    let month = parseInt(dateMatch[1]);
    let day = parseInt(dateMatch[2]);
    const year = dateMatch[3] ? parseInt(dateMatch[3]) : now.getFullYear();
    // Normalize year
    const fullYear = year < 100 ? 2000 + year : year;
    const d = new Date(fullYear, month - 1, day, 23, 59, 59, 999);
    if (!isNaN(d.getTime()) && d.getTime() > now.getTime()) return d.getTime();
  }

  // "Mon DD" patterns like "Jan 15"
  const months: Record<string, number> = {
    jan: 0,
    feb: 1,
    mar: 2,
    apr: 3,
    may: 4,
    jun: 5,
    jul: 6,
    aug: 7,
    sep: 8,
    oct: 9,
    nov: 10,
    dec: 11,
  };
  const monMatch = content.match(
    /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* (\d{1,2})\b/i,
  );
  if (monMatch) {
    const now = new Date();
    const monthIdx = months[monMatch[1].toLowerCase().slice(0, 3)];
    const day = parseInt(monMatch[2]);
    let year = now.getFullYear();
    const d = new Date(year, monthIdx, day, 23, 59, 59, 999);
    if (d.getTime() < now.getTime()) {
      d.setFullYear(year + 1);
    }
    if (!isNaN(d.getTime())) return d.getTime();
  }

  // Default: if temporary but no date found, suggest +7 days
  return null;
}

// ── Bulk migration: classify existing memories ──────────────────────────────

export function migrateExistingMemories(): { moved: number; kept: number } {
  const all = db
    .prepare(
      "SELECT id, content FROM memories WHERE kind = 'fundamental' AND status = 'active' AND expires_at IS NULL",
    )
    .all() as { id: number; content: string }[];

  let moved = 0;
  let kept = 0;

  for (const m of all) {
    const kind = classifyMemory(m.content);
    if (kind === "temporary") {
      const expiry = suggestExpiry(m.content);
      db.prepare(
        "UPDATE memories SET kind = ?, expires_at = ? WHERE id = ?",
      ).run(kind, expiry, m.id);
      moved++;
    } else {
      kept++;
    }
  }

  return { moved, kept };
}

// ── System prompt ───────────────────────────────────────────────────────────

export function buildSystemPrompt(): string {
  const personality = getPersonality();
  const name = getDisplayName();

  // Active temporary memories
  const tempMemories = db
    .prepare(
      `SELECT content FROM memories
       WHERE kind = 'temporary' AND status = 'active'
       AND (expires_at IS NULL OR expires_at > ?)
       ORDER BY created_at DESC`,
    )
    .all(Date.now()) as { content: string }[];

  // Fundamental memories (all active)
  const fundMemories = db
    .prepare(
      `SELECT content FROM memories
       WHERE kind = 'fundamental' AND status = 'active'
       ORDER BY created_at DESC`,
    )
    .all() as { content: string }[];

  let prompt = personality;
  if (name) prompt += `\n\nThe user's name is ${name}.`;

  if (fundMemories.length > 0) {
    prompt +=
      "\n\nLong-term memory — durable facts about the user:\n" +
      fundMemories.map((m) => `- ${m.content}`).join("\n");
  }

  if (tempMemories.length > 0) {
    prompt +=
      "\n\nTemporary context — time-sensitive items the user is tracking:\n" +
      tempMemories.map((m) => `- [TEMPORARY] ${m.content}`).join("\n") +
      "\nThese are temporary. Reference them when relevant, but don't treat them as permanent facts.";
  }

  if (fundMemories.length > 0 || tempMemories.length > 0) {
    prompt +=
      "\n\nUse this memory naturally when relevant. Do not recite it back unprompted.";
  }

  return prompt;
}

// ── Smart extraction ────────────────────────────────────────────────────────

export async function extractMemories(
  conversationId: number,
): Promise<{
  saved: string[];
  kinds: MemoryKind[];
  expiries: (number | null)[];
}> {
  const recent = db
    .prepare(
      `SELECT role, content FROM messages
       WHERE conversation_id = ? AND role IN ('user','assistant')
       ORDER BY id DESC LIMIT 6`,
    )
    .all(conversationId)
    .reverse() as { role: string; content: string }[];

  if (recent.length === 0) return { saved: [], kinds: [], expiries: [] };

  const existing = getMemories({ status: "active-only" })
    .map((m) => `- [${m.kind}] ${m.content}`)
    .join("\n");

  const transcript = recent
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
    .join("\n");

  const instruction: ChatMessage[] = [
    {
      role: "system",
      content:
        "You maintain a long-term memory about a user. From the conversation snippet, extract important facts worth remembering.\n\n" +
        "Classify each fact as:\n" +
        '- "temporary": time-sensitive items like tasks, reminders, deadlines, events, scheduled meetings, pending actions, or anything with a date/time. These have short-lived relevance.\n' +
        '- "fundamental": durable facts about the user\'s identity, preferences, work, projects, tools, workflow, personality, or stable context. These stay relevant indefinitely.\n\n' +
        "Rules:\n" +
        "- Extract only NEW facts not already known.\n" +
        "- Each fact must be a short, self-contained sentence.\n" +
        "- Ignore small talk and one-off questions.\n" +
        '- When in doubt about classification, default to "temporary" for anything time-sensitive and "fundamental" for identity/preferences.\n\n' +
        'Respond with ONLY a JSON array of objects: [{"fact":"...", "kind":"temporary|fundamental"}]. If nothing is worth saving, respond with [].',
    },
    {
      role: "user",
      content:
        `Already known (do not repeat):\n${existing || "(none yet)"}\n\n` +
        `Conversation snippet:\n${transcript}\n\n` +
        "JSON array of new facts with classification:",
    },
  ];

  let raw = "";
  try {
    raw = await deepseekComplete(instruction);
  } catch {
    return { saved: [], kinds: [], expiries: [] };
  }

  const items = parseJsonArrayWithKinds(raw);
  const saved: string[] = [];
  const kinds: MemoryKind[] = [];
  const expiries: (number | null)[] = [];

  for (const item of items) {
    const clean = item.fact.trim();
    if (!clean || clean.length > 240) continue;
    const kind = item.kind === "temporary" ? "temporary" : "fundamental";
    const expiry = kind === "temporary" ? suggestExpiry(clean) : null;
    const result = addMemory(clean, kind, expiry);
    if (result) {
      saved.push(clean);
      kinds.push(kind);
      expiries.push(expiry);
    }
  }

  return { saved, kinds, expiries };
}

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
