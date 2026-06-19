import db from "./db";
import { getPersonality, getDisplayName, ChatMessage } from "./deepseek";
import { getProviderType } from "./ai/providers";
import { deepseekProvider } from "./ai/deepseek-provider";
import { ollamaProvider } from "./ai/ollama-provider";
import { mimoProvider } from "./ai/mimo-provider";
import {
  createCalendarEvent,
  isCalendarEventContent,
  parseCalendarFromMemoryText,
  parseStructuredMemoryOutput,
  migrateScheduledMemoriesToCalendar,
} from "./memory-calendar";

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
  updated_at?: number | null;
  merged_into_id?: number | null;
  confidence?: number | null;
  source?: string | null;
  review_reason?: string | null;
};

export type MemoryFilter = {
  kind?: MemoryKind;
  status?: MemoryStatus | "active-only" | "archived";
};

// ── Queries ──────────────────────────────────────────────────────────────────

export function getMemories(filter?: MemoryFilter): Memory[] {
  // ── Auto-cleanup: mark expired temporary memories ──
  const now = Date.now();
  db.prepare(
    "UPDATE memories SET status = 'expired', updated_at = ? WHERE kind = 'temporary' AND status = 'active' AND expires_at IS NOT NULL AND expires_at <= ?",
  ).run(now, now);

  let sql =
    "SELECT id, content, kind, expires_at, status, completed_at, created_at, updated_at, merged_into_id, confidence, source, review_reason FROM memories";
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
    updated_at: r.updated_at ?? null,
    merged_into_id: r.merged_into_id ?? null,
    confidence: r.confidence ?? null,
    source: r.source ?? null,
    review_reason: r.review_reason ?? null,
  }));
}

// ── Mutations ────────────────────────────────────────────────────────────────

export function addMemory(
  content: string,
  kind: MemoryKind = "fundamental",
  expires_at: number | null = null,
  source: string = "chat",
  confidence?: number,
): Memory | null {
  const clean = content.trim();
  if (!clean) return null;
  const now = Date.now();
  try {
    db.prepare(
      `INSERT OR IGNORE INTO memories (content, kind, expires_at, status, created_at, updated_at, source, confidence)
       VALUES (?, ?, ?, 'active', ?, ?, ?, ?)`,
    ).run(clean, kind, expires_at, now, now, source, confidence ?? null);
    const row = db
      .prepare(
        "SELECT id, content, kind, expires_at, status, completed_at, created_at, updated_at, merged_into_id, confidence, source, review_reason FROM memories WHERE content = ?",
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

  const sets: string[] = ["content = ?", "updated_at = ?"];
  const params: unknown[] = [clean, Date.now()];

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
  /\b(besok|lusa|hari ini|malam ini|minggu depan|bulan depan|senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu)\b/i,
  /\b(deadline|due|due date|by |before |until |ends? on|expires? on)\b/i,
  /\b(remind|reminder|remind me|don't forget|ingatkan|ingetin|jangan lupa)\b/i,
  /\b(schedul|appointment|meeting|call |sync |standup|check-in|checkin|agenda|kalender|jadwal)\b/i,
  /\b(task|todo|to-do|to do|action item|action:|need to|must |have to|should )\b/i,
  /\b(perlu|harus|mau|ingin|butuh)\b.*\b(cek|check|bayar|klaim|claim|request|urus|buat|bikin|submit|kirim|follow up|follow-up)\b/i,
  /\b(event|webinar|workshop|conference|presentation|demo)\b/i,
  /\b(submit|submission|report|deliverable|milestone|sprint)\b/i,
  /\b(plan|planning|fdg|focus group|interview|research session)\b/i,
  /\b(jam|pukul|hackathon|release|launch|shipping|deploy)\b/i,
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

function isReadOnlyCalendarLookup(content: string): boolean {
  const c = content.toLowerCase().trim();

  const mutationPattern =
    /\b(buat|bikin|create|add|tambahkan|tambah|jadwalkan|schedule|ingatkan|remind|update|ubah|reschedule|hapus|delete|cancel|batalkan)\b/i;
  if (mutationPattern.test(c)) return false;

  const calendarLookupPatterns = [
    /\b(cek|check|lihat|liat|show|list|tampilkan|apa|what|ada apa)\b.*\b(agenda|jadwal|schedule|calendar|kalender|event|reminder)\b/i,
    /\b(agenda|jadwal|schedule|calendar|kalender|event|reminder)\b.*\b(hari ini|today|besok|tomorrow|minggu ini|this week|bulan ini|this month)\b/i,
  ];

  return calendarLookupPatterns.some((p) => p.test(c));
}

function isOperationalMemoryNoise(content: string): boolean {
  const c = content.toLowerCase();
  const memoryWord = String.raw`(?:memor(?:y|ies)|memori)`;
  const patterns = [
    new RegExp(
      String.raw`\b${memoryWord} (updated|disimpan|tersimpan|ditambahkan|nambah)\b`,
      "i",
    ),
    /\bnothing new to save\b/i,
    new RegExp(
      String.raw`\b(the )?(assistant|bot|zeroarc)\b.*\b${memoryWord}\b.*\b(updated|saved|stored|disimpan|tersimpan|ditambahkan)\b`,
      "i",
    ),
    /\b(the )?(assistant|bot|zeroarc)\b.*\b(event|calendar|kalender|agenda)\b.*\b(created|added|scheduled|dibuat|ditambahkan|terjadwal)\b/i,
    /\b(event|agenda)\b.*\b(sudah|already)\b.*\b(dibuat|created|terjadwal|scheduled)\b/i,
    /\b(the user|user)\b.*\b(uses|used|is using|pakai|memakai|menggunakan)\b.*\bzeroarc\b.*\b(calendar|kalender|events?|agenda)\b/i,
    /\b(the user|user)\b.*\bzeroarc\b.*\b(calendar|kalender|events?|agenda)\b.*\b(uses|used|is using|pakai|memakai|menggunakan)\b/i,
    new RegExp(
      String.raw`\b(the user|user)\b.*\b(complained|reported|noticed|was annoyed|protested|komplain|mengeluh|protes)\b.*\b(${memoryWord}|fundamental|temporary)\b`,
      "i",
    ),
    new RegExp(
      String.raw`\b(the user|user)\b.*\b(wants|prefers|asked|requested|minta|meminta)\b.*\b(zeroarc|assistant|bot)\b.*\b(not|avoid|stop|jangan|tidak|gak|nggak|ga)\b.*\b(save|store|add|create|menyimpan|simpan|nambah|menambah)\b.*\b(${memoryWord}|fundamental)\b`,
      "i",
    ),
    new RegExp(
      String.raw`\b(the user|user)\b.*\b(wants|prefers|asked|requested|minta|meminta)\b.*\b(zeroarc|assistant|bot)\b.*\b(not|avoid|stop|jangan|tidak|gak|nggak|ga)\b.*\b${memoryWord}\b`,
      "i",
    ),
    new RegExp(
      String.raw`\b(the user|user)\b.*\b(wants|prefers|asked|requested|minta|meminta)\b.*\b(zeroarc|assistant|bot)\b.*\b(only save|save only|save new|only store|store only|not repeat|avoid repeat|do not repeat|jangan ulang|jangan mengulang|tidak mengulang)\b.*\b(${memoryWord}|information|info|informasi)\b`,
      "i",
    ),
    new RegExp(
      String.raw`\b${memoryWord}\b.*\b(noise|redundant|unnecessary|automatic|automatically|tidak penting|gak penting|nggak penting|ga penting|tiba-tiba|tiba tiba)\b`,
      "i",
    ),
    new RegExp(
      String.raw`\b(noise|redundant|unnecessary|automatic|automatically|tidak penting|gak penting|nggak penting|ga penting|tiba-tiba|tiba tiba)\b.*\b${memoryWord}\b`,
      "i",
    ),
  ];

  return patterns.some((p) => p.test(c));
}

export function classifyMemory(content: string): MemoryKind {
  const c = content.toLowerCase();

  if (isReadOnlyCalendarLookup(content)) return "temporary";

  let tempScore = 0;
  let fundScore = 0;

  for (const p of TEMPORAL_PATTERNS) {
    if (p.test(c)) tempScore++;
  }
  for (const p of FUNDAMENTAL_PATTERNS) {
    if (p.test(c)) fundScore++;
  }

  // Strong date/time/task signals → temporary
  if (/\b\d{1,2}[\/\-\.]\d{1,2}([\/\-\.]\d{2,4})?\b/.test(c)) tempScore += 2;
  if (/\b\d{1,2}:\d{2}\b/.test(c)) tempScore += 2; // time like "3:00pm"
  if (/\b\d{1,2}\s*(am|pm|wib|wita|wit)\b/i.test(c)) tempScore += 2;
  if (/\b(besok|lusa|hari ini|malam ini|minggu depan|bulan depan)\b/i.test(c))
    tempScore += 2;
  if (/\b(jam|pukul|pk\.?)\s*\d{1,2}\b/i.test(c)) tempScore += 2;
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

  // "tomorrow" / "besok" → +1 day
  if (/\b(tomorrow|besok)\b/i.test(c)) return Date.now() + 86_400_000;

  // "lusa" → +2 days
  if (/\blusa\b/i.test(c)) return Date.now() + 2 * 86_400_000;

  // "next week" / "minggu depan" → +7 days
  if (/\b(next week|minggu depan)\b/i.test(c))
    return Date.now() + 7 * 86_400_000;

  // "next month" / "bulan depan" → +30 days
  if (/\b(next month|bulan depan)\b/i.test(c))
    return Date.now() + 30 * 86_400_000;

  // "today" or "tonight" → end of day
  if (/\b(today|tonight|hari ini|malam ini)\b/i.test(c)) {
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
    minggu: 0,
    senin: 1,
    selasa: 2,
    rabu: 3,
    kamis: 4,
    jumat: 5,
    "jum'at": 5,
    sabtu: 6,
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

// ── Quality filter: reject low-value / meta memories ──────────────────────

/**
 * Returns `true` if the memory content is low-value and should NOT be stored.
 * Rejects: assistant capability questions, conversation meta, one-off
 * date/time checks, emotional reactions without durable value.
 */
export function isLowValueMemory(content: string): boolean {
  const c = content.toLowerCase();

  if (isReadOnlyCalendarLookup(content)) return true;

  // ── Testing / probing / capability check ── (NEW: catch "test" messages)
  const testPatterns = [
    /\buser (is|was|has been|sedang|telah|baru saja) (testing|test|mengetes|menguji|mencoba|ngecek|nyoba|mencoba|nge-test)\b/i,
    /\buser sent a test\b/i,
    /\buser (is|was) (checking|seeing|verifying|ngecek|nyoba) (if|whether|whether the|if the|apakah|kalau)\b/i,
    /\buser (is|was) (probing|investigating)\b/i,
    /\b(user|the user) (mengirim|kirim) (tes|test|coba)\b/i,
    /\b(user|the user) (is testing|mengetes|menguji|mencoba|ngecek|nyoba|testing|tests|tested)\b.*\b(fungsi|fungsionalitas|functionality|asisten|assistant|bot|zeroarc|system|sistem|telegram)\b/i,
    /\bthe (assistant|bot|system|AI) (responded|replied|works|is working|is functional|is online|is running)\b/i,
    /\b(test|tes|coba|nyoba|ping|nge-ping) (message|pesan|doang|aja|saja)\b/i,
    /\bthe user (is testing|tested|sent|tried|tried out|mencoba|mengetes|menguji) the (assistant|bot|system|AI|telegram)\b/i,
  ];
  for (const p of testPatterns) {
    if (p.test(c)) return true;
  }

  // ── Assistant capability questions ──
  const capPatterns = [
    /\b(can|cannot|can't|is able to|is unable to|does .* have) .*(check|access|create|delete|update|modify|see|view|read|write).*(calendar|event|memory|reminder|schedule)/i,
    /\b(the |)assistant (does not|doesn't|cannot|can't) have (access to|the ability to)/i,
    /\bthe user asked (if|whether) (the |)assistant (can|could|is able to|has)/i,
    /\buser (checking|testing|verifying|confirming).*(capability|ability|feature|function)/i,
    /\bwhat (can|does|could) (you|the assistant) do\b/i,
    /\b(does|doesn't|does not).*(have|has).*(access|ability).*(calendar|event|memory|internet)/i,
    // Indonesian capability questions
    /\bbisakah (anda|kamu|asisten) (membuat|mengecek|mengakses|melihat|menghapus|mengubah)/i,
    /\bapa (yang |)asisten (bisa|dapat) (lakukan|bantu|kerjakan)/i,
  ];
  for (const p of capPatterns) {
    if (p.test(c)) return true;
  }

  // ── One-off date/time/calendar checks ──
  if (
    /\b(the user|user) (asked|checked|wants to know) (about |)(the |)(current |)(date|time|day|today|sekarang|tanggal)\b/i.test(
      c,
    )
  )
    return true;
  if (
    /^(the user|user) (asked|checked|bertanya|mengecek) (what|when|where|apa|kapan) (day|date|time|month|year|hari|tanggal|jam) /i.test(
      c,
    )
  )
    return true;

  const calendarLookupPatterns = [
    /\b(the user|user) (asked|requested|wanted|wants|checked|checks|is checking|minta|meminta|mengecek|cek)\b.*\b(agenda|calendar|kalender|schedule|jadwal|event|events)\b/i,
    /\b(cek|check|lihat|liat|tampilkan|show|list|daftar)\b.*\b(agenda|calendar|kalender|schedule|jadwal|event|events)\b/i,
    /\b(agenda|calendar|kalender|schedule|jadwal)\b.*\b(besok|tomorrow|today|hari ini|minggu depan|next week)\b/i,
    /\b(user|the user)\b.*\b(uses|used|is using|pakai|memakai|menggunakan)\b.*\bzeroarc\b.*\b(calendar|kalender|events?|agenda)\b/i,
  ];
  for (const p of calendarLookupPatterns) {
    if (p.test(c)) return true;
  }

  // ── App / assistant operational feedback is not durable user memory ──
  if (isOperationalMemoryNoise(content)) return true;

  // ── Topic/query interest inferred from a single conversation is usually noise ──
  if (/^user is interested in topics? related to\b/i.test(c)) return true;

  // ── Pure conversation meta (no actionable content) ──
  const metaOnlyPatterns = [
    /\bthe user asked multiple times\b/i,
    /\bthe user (is|was) (confused|surprised|bingung|kaget|heran) (about|that|by|because|karena|kenapa)\b/i,
    /\bthe user (expressed|showed|displayed) (confusion|surprise|frustration)\b/i,
    /\bthe user (bertanya-tanya|penasaran|bingung|heran) (kenapa|mengapa|apakah|bisakah)\b/i,
    /\bthe user (wondered|was curious|penasaran) (whether|if|about|why|kenapa)\b/i,
    /\bassistant (seharusnya|sebaiknya|harusnya|mestinya|tidak bisa|tidak dapat|nggak bisa)\b/i,
  ];
  for (const p of metaOnlyPatterns) {
    if (p.test(c)) return true;
  }

  // ── Emotional reactions without durable value ──
  if (
    /^the user (felt|feels|is|was) (happy|sad|angry|upset|frustrated|annoyed|excited|senang|sedih|marah|kesal|jengkel)\b/i.test(
      c,
    )
  )
    return true;

  // ── "The user replied/responded/agreed" without concrete content ──
  if (
    /^the user (replied|responded|answered|agreed|disagreed|menjawab|setuju|menyetujui|bilang|berkata) (that |to |with |about )/i.test(
      c,
    ) &&
    c.length < 80
  )
    return true;

  // ── Very short/vague memories with no time reference (ported from isCleanupCandidate) ──
  if (
    c.length < 30 &&
    !/\d{1,2}[\/:]\d{2}|tomorrow|besok|next week|next month|deadline/i.test(c)
  )
    return true;

  return false;
}

// ── Near-duplicate detection ─────────────────────────────────────────────

/**
 * Normalize text for similarity comparison:
 * lowercase, remove punctuation, collapse whitespace.
 */
function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\b(asisten|assistant|bot)\b/g, " assistant ")
    .replace(
      /\b(fungsi|fungsionalitas|functionality|feature|fitur)\b/g,
      " functionality ",
    )
    .replace(
      /\b(mengetes|menguji|mencoba|nyoba|ngecek|tes|test|testing|tested)\b/g,
      " testing ",
    )
    .replace(/\b(kalender|calendar|agenda)\b/g, " calendar ")
    .replace(
      /\b(bahasa indonesia|indonesian language|indonesian)\b/g,
      " indonesian ",
    )
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extract meaningful tokens from a string, removing filler/stop words.
 */
function getMeaningfulTokens(text: string): Set<string> {
  const fillerWords = new Set([
    "the",
    "a",
    "an",
    "is",
    "are",
    "was",
    "were",
    "be",
    "been",
    "being",
    "have",
    "has",
    "had",
    "do",
    "does",
    "did",
    "will",
    "would",
    "shall",
    "should",
    "may",
    "might",
    "must",
    "can",
    "could",
    "to",
    "of",
    "in",
    "for",
    "on",
    "with",
    "at",
    "by",
    "from",
    "as",
    "into",
    "about",
    "that",
    "this",
    "these",
    "those",
    "it",
    "its",
    "i",
    "me",
    "my",
    "we",
    "our",
    "you",
    "your",
    "he",
    "she",
    "they",
    "them",
    "their",
    "and",
    "but",
    "or",
    "not",
    "so",
    "if",
    "then",
    "than",
    "also",
    "very",
    "just",
    "really",
    "actually",
    "already",
    "still",
    "yet",
    "user",
    "assistant",
    "dengan",
    "yang",
    "dan",
    "itu",
    "ini",
    "akan",
    "telah",
    "sudah",
    "belum",
    "untuk",
    "dari",
    "ke",
    "di",
    "pada",
    "adalah",
    "sebuah",
    "bisa",
    "dapat",
    "harus",
    "mau",
    "ingin",
    "ada",
  ]);

  return new Set(
    normalizeText(text)
      .split(/\s+/)
      .filter((w) => w.length > 1 && !fillerWords.has(w)),
  );
}

/**
 * Jaccard similarity between two token sets.
 */
function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  const intersection = new Set([...a].filter((x) => b.has(x)));
  const union = new Set([...a, ...b]);
  return intersection.size / union.size;
}

/**
 * Check if two memory contents are likely about the same fact/task/event.
 * Uses normalized text comparison + Jaccard token similarity.
 *
 * Returns the existing Memory if similarity is high enough to be a duplicate,
 * otherwise returns null.
 */
export function findSimilarMemory(
  candidate: string,
  existingMemories: Memory[],
): Memory | null {
  const candNorm = normalizeText(candidate);
  if (candNorm.length < 8) return null;

  const candTokens = getMeaningfulTokens(candidate);
  if (candTokens.size < 2) return null;

  let best: Memory | null = null;
  let bestScore = 0;

  for (const m of existingMemories) {
    // Skip memories merged into other memories
    if (m.merged_into_id) continue;

    const existNorm = normalizeText(m.content);

    // Exact or near-exact normalized match → immediate hit
    if (
      candNorm === existNorm ||
      existNorm.includes(candNorm) ||
      candNorm.includes(existNorm)
    ) {
      return m;
    }

    // Token-based similarity
    const mTokens = getMeaningfulTokens(m.content);
    if (mTokens.size < 2) continue;
    const score = jaccardSimilarity(candTokens, mTokens);

    // Boost score if same kind
    const kindBoost = m.kind === classifyMemory(candidate) ? 0.1 : 0;
    const adjustedScore = score + kindBoost;

    if (adjustedScore > bestScore) {
      bestScore = adjustedScore;
      best = m;
    }
  }

  // Threshold: 0.55+ (or 0.45+ with kind boost) is a likely duplicate
  return bestScore >= 0.55 ? best : null;
}

// ── Bulk migration: classify existing memories ──────────────────────────────

export function migrateExistingMemories(): {
  moved: number;
  kept: number;
  archived: number;
} {
  const all = db
    .prepare(
      "SELECT id, content, kind, expires_at FROM memories WHERE status = 'active'",
    )
    .all() as {
    id: number;
    content: string;
    kind: string;
    expires_at: number | null;
  }[];

  let moved = 0;
  let kept = 0;
  let archived = 0;
  const now = Date.now();

  for (const m of all) {
    if (isLowValueMemory(m.content) || isCalendarEventContent(m.content)) {
      db.prepare(
        "UPDATE memories SET status = 'expired', updated_at = ?, review_reason = ? WHERE id = ?",
      ).run(
        now,
        "Archived during memory review: low-value or non-memory item",
        m.id,
      );
      archived++;
      continue;
    }

    if (m.kind === "fundamental" && m.expires_at === null) {
      const kind = classifyMemory(m.content);
      if (kind === "temporary") {
        const expiry = suggestExpiry(m.content);
        db.prepare(
          "UPDATE memories SET kind = ?, expires_at = ?, updated_at = ? WHERE id = ?",
        ).run(kind, expiry, now, m.id);
        moved++;
        continue;
      }
    }

    kept++;
  }

  return { moved, kept, archived };
}

// ── System prompt ───────────────────────────────────────────────────────────

export function buildSystemPrompt(webContext?: string): string {
  migrateScheduledMemoriesToCalendar();

  const personality = getPersonality();
  const name = getDisplayName();

  // Current server date/time (so the model never hallucinates the date)
  const now = new Date();
  const dateStr = now.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const timeStr = now.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });

  // Active temporary memories
  const tempMemories = db
    .prepare(
      `SELECT content FROM memories
       WHERE kind = 'temporary' AND status = 'active'
       AND (expires_at IS NULL OR expires_at > ?)
       ORDER BY created_at DESC`,
    )
    .all(Date.now()) as { content: string }[];
  const visibleTempMemories = tempMemories.filter(
    (m) =>
      !isCalendarEventContent(m.content) &&
      !isOperationalMemoryNoise(m.content) &&
      !isLowValueMemory(m.content),
  );

  // Fundamental memories (all active)
  const fundMemories = db
    .prepare(
      `SELECT content FROM memories
       WHERE kind = 'fundamental' AND status = 'active'
       ORDER BY created_at DESC`,
    )
    .all() as { content: string }[];
  const visibleFundMemories = fundMemories.filter(
    (m) =>
      !isCalendarEventContent(m.content) &&
      !isOperationalMemoryNoise(m.content) &&
      !isLowValueMemory(m.content),
  );

  let prompt = personality;
  if (name) prompt += `\n\nThe user's name is ${name}.`;

  // Always include the current date/time so the model knows "now"
  prompt += `\n\nCurrent server date/time: ${dateStr} at ${timeStr}.`;

  if (visibleFundMemories.length > 0) {
    prompt +=
      "\n\nLong-term memory — durable facts about the user:\n" +
      visibleFundMemories.map((m) => `- ${m.content}`).join("\n");
  }

  if (visibleTempMemories.length > 0) {
    prompt +=
      "\n\nTemporary context — time-sensitive items the user is tracking:\n" +
      visibleTempMemories.map((m) => `- [TEMPORARY] ${m.content}`).join("\n") +
      "\nThese are temporary. Reference them when relevant, but don't treat them as permanent facts.";
  }

  if (visibleFundMemories.length > 0 || visibleTempMemories.length > 0) {
    prompt +=
      "\n\nUse this memory naturally when relevant. Do not recite it back unprompted.";
  }

  // ── Web search context (injected when available) ─────────────────────
  if (webContext) {
    prompt += "\n\n" + webContext;
    prompt +=
      "\n\nYou have web search results provided by ZeroArc. " +
      "Use them when relevant to answer the user's question. " +
      "Do NOT say you have no internet access — web context has been provided to you. " +
      "Cite sources using the URLs in the search results above. " +
      "If the results are insufficient or conflicting, say so clearly.";
  }

  return prompt;
}

/**
 * Build a system prompt that includes upcoming calendar events.
 * Use for Telegram where the bot should be calendar-aware.
 */
export function buildSystemPromptWithCalendar(webContext?: string): string {
  let prompt = buildSystemPrompt(webContext);

  // Upcoming events (today + next 7 days, non-completed)
  const today = new Date().toISOString().slice(0, 10);
  const weekLater = new Date(Date.now() + 7 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const events = db
    .prepare(
      `SELECT title, date, time, type FROM events
       WHERE date >= ? AND date <= ? AND completed = 0
       ORDER BY date ASC, time ASC
       LIMIT 20`,
    )
    .all(today, weekLater) as {
    title: string;
    date: string;
    time: string | null;
    type: string;
  }[];

  if (events.length > 0) {
    prompt +=
      "\n\nUpcoming calendar events (you have access to the user's ZeroArc calendar):\n" +
      events
        .map((e) => {
          let line = `- [${e.date}] ${e.title}`;
          if (e.time) line += ` at ${e.time}`;
          line += ` (${e.type})`;
          return line;
        })
        .join("\n");
  }

  prompt +=
    "\n\nIf the user asks about creating, updating, or deleting calendar events, " +
    "you can help them. If they provide enough details, confirm you'll create it. " +
    "If details are missing, ask for them clearly. " +
    "Never say you don't have access to the calendar — you do. " +
    "When the user creates/updates/deletes an event, tell them the action was taken " +
    "and show the event details.";

  return prompt;
}

// ── Smart extraction ────────────────────────────────────────────────────────

export type ExtractedCalendarEvent = {
  id?: string;
  title: string;
  date: string;
  time?: string;
  notes?: string;
};

export async function extractMemories(conversationId: number): Promise<{
  saved: string[];
  kinds: MemoryKind[];
  expiries: (number | null)[];
  skippedLowValue: string[];
  skippedDuplicate: string[];
  merged: string[];
  calendarEvents: ExtractedCalendarEvent[];
}> {
  const recent = db
    .prepare(
      `SELECT role, content FROM messages
       WHERE conversation_id = ? AND role IN ('user','assistant')
       ORDER BY id DESC LIMIT 8`,
    )
    .all(conversationId)
    .reverse() as { role: string; content: string }[];

  if (recent.length === 0)
    return {
      saved: [],
      kinds: [],
      expiries: [],
      skippedLowValue: [],
      skippedDuplicate: [],
      merged: [],
      calendarEvents: [],
    };

  // ── Pre-filter: skip extraction for trivial/placeholder messages ──
  // Saves an expensive AI call when the user just sends "test", "halo", etc.
  const userMessages = recent.filter((m) => m.role === "user");
  const allTrivial = userMessages.every((m) => {
    const t = m.content.trim().toLowerCase();
    // Very short single-word or nonsense messages
    if (
      t.length <= 6 &&
      /^(test|tes|halo|hai|hi|hey|ping|pong|ok|oke|ya|yo|eh|heh|woy|woi|assalamualaikum|wsalam|permisi|pagi|siang|sore|malam|malem|bro|gan|min|kak|bang|mbak|bos|dok|dokter|prof|pak|bu|om|tante|mas|mbah)$/i.test(
        t,
      )
    )
      return true;
    return false;
  });
  if (allTrivial && userMessages.length > 0) {
    return {
      saved: [],
      kinds: [],
      expiries: [],
      skippedLowValue: userMessages.map((m) => m.content),
      skippedDuplicate: [],
      merged: [],
      calendarEvents: [],
    };
  }

  const existingMemories = getMemories({ status: "active-only" });
  const existingText = existingMemories
    .map((m) => `- [${m.kind}] ${m.content}`)
    .join("\n");

  const transcript = recent
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
    .join("\n");

  // Current date/time so the model can compute actual dates for calendar events
  const now = new Date();
  const currentDateStr = now.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const instruction: ChatMessage[] = [
    {
      role: "system",
      content: `You maintain a long-term memory about a user. From the conversation snippet, extract facts and classify them.

IMPORTANT: You have TWO output categories — memories AND calendar_events. They are MUTUALLY EXCLUSIVE.

─── MEMORIES (durable knowledge) ───
Classification:
- "temporary": short-lived context, ongoing tasks WITHOUT a specific schedule. Example: "User is researching Next.js deployment options this week."
- "fundamental": durable facts about the user's identity, preferences, work, projects, tools, workflow, personality. Example: "User prefers answers in Indonesian."

─── CALENDAR EVENTS (scheduled items) ───
If the user mentions something that has a specific date, time, or deadline (including relative terms like "besok", "tomorrow", "next Monday", "minggu depan"), classify it as a calendar_event, NOT as memory.

Calendar event examples (DO NOT save as memory):
- "Request Claim Parkir via Darwinbox on 2026-06-10 at 09:00 WIB"
- "Besok jam 8 ingetin bayar listrik"
- "Meeting dengan client Jumat jam 2 siang"
- "Deadline laporan hari Senin"
- "Remind me to call mom tomorrow at 5pm"

For calendar events, compute the actual date (YYYY-MM-DD format) based on the current date: ${currentDateStr}.
- "besok" / "tomorrow" = tomorrow's date
- "hari Senin" / "Monday" = next Monday
- "minggu depan" = 7 days from now
- Explicit dates like "2026-06-10" or "10 Juni 2026" should be normalized to YYYY-MM-DD.

DO NOT extract as memory:
- Scheduled events, reminders, appointments, meetings, deadlines with a date/time
- Requests to check/list/show agenda, calendar, schedule, events, date, or time
- Assistant capability questions
- Testing/probing messages
- Conversation meta, app feedback, bug reports, or complaints about ZeroArc behavior
- Memory-status messages such as "Memory updated" or "nothing new to save"
- One-off date/time checks
- Generic search/capability requests
- Repeated status checks
- Emotional reactions unless the user explicitly states a stable preference

Only save a fundamental memory when the user clearly shares durable personal information or explicitly asks you to remember it. Do not infer a new long-term preference from a single correction, command, or complaint.

Good fundamental memory:
"User prefers answers in Indonesian."

Bad fundamental memory (this is app feedback, not durable user memory):
"User wants ZeroArc to avoid saving unnecessary fundamental memories."

Bad fundamental memory (this is a calendar event):
"User has an event 'Request Claim Parkir via Darwinbox' on 2026-06-10 at 09:00 WIB."

Return ONLY valid JSON with this exact structure:
{"memories": [{"fact": "...", "kind": "fundamental|temporary"}], "calendar_events": [{"title": "...", "date": "YYYY-MM-DD", "time": "HH:mm", "notes": "..."}]}

If nothing to extract: {"memories": [], "calendar_events": []}`,
    },
    {
      role: "user",
      content:
        `Already known (do not repeat):\n${existingText || "(none yet)"}\n\n` +
        `Conversation snippet:\n${transcript}\n\n` +
        `Current date: ${currentDateStr}\n\n` +
        "Extract new memories AND calendar events in the JSON format specified:",
    },
  ];

  let raw = "";
  try {
    const providerType = getProviderType();
    const provider =
      providerType === "ollama"
        ? ollamaProvider
        : providerType === "mimo"
          ? mimoProvider
          : deepseekProvider;
    raw = await provider.chatComplete(instruction);
  } catch {
    return {
      saved: [],
      kinds: [],
      expiries: [],
      skippedLowValue: [],
      skippedDuplicate: [],
      merged: [],
      calendarEvents: [],
    };
  }

  // Parse the new structured format (object with memories + calendar_events),
  // falling back to the legacy JSON array format for compatibility.
  const parsed = parseStructuredMemoryOutput(raw);
  const items = parsed.memories;
  const rawCalendarEvents = parsed.calendarEvents;
  const saved: string[] = [];
  const kinds: MemoryKind[] = [];
  const expiries: (number | null)[] = [];
  const skippedLowValue: string[] = [];
  const skippedDuplicate: string[] = [];
  const merged: string[] = [];
  const calendarEvents: ExtractedCalendarEvent[] = [];

  // ── Process calendar events ─────────────────────────────────────────
  for (const ce of rawCalendarEvents) {
    const title = (ce.title || "").trim();
    if (!title || title.length > 120) continue;
    const date = (ce.date || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const time = ce.time?.trim() || undefined;
    if (time && !/^\d{2}:\d{2}$/.test(time)) continue;
    const notes = ce.notes?.trim() || undefined;

    calendarEvents.push(createCalendarEvent({ title, date, time, notes }));
  }

  // ── Process memories (with backend guardrail) ───────────────────────
  for (const item of items) {
    const clean = item.fact.trim();
    if (!clean || clean.length > 240) continue;

    // ── Quality filter: reject low-value meta memories ──
    if (isLowValueMemory(clean)) {
      skippedLowValue.push(clean);
      continue;
    }

    // ── BACKEND GUARDRAIL: detect calendar-event-like memories ─────
    // If the model still produced a memory that looks like a scheduled
    // event, reject it and try to create a calendar event instead.
    if (isCalendarEventContent(clean)) {
      skippedLowValue.push(clean);
      // Attempt to salvage: try parsing it as a reminder/event from the
      // memory text (which may contain date/time info).
      const salvaged = parseCalendarFromMemoryText(clean);
      if (salvaged) {
        calendarEvents.push(createCalendarEvent(salvaged));
      }
      continue;
    }

    const modelKind: MemoryKind =
      item.kind === "temporary" || item.kind === "fundamental"
        ? item.kind
        : classifyMemory(clean);
    const heuristicKind = classifyMemory(clean);
    const kind: MemoryKind =
      modelKind === "temporary" || heuristicKind === "temporary"
        ? "temporary"
        : "fundamental";
    const expiry = kind === "temporary" ? suggestExpiry(clean) : null;

    // Temporary extracted memories must have a detectable expiry. Otherwise,
    // they are usually one-off tasks/notes and should not become permanent noise.
    if (kind === "temporary" && !expiry) {
      skippedLowValue.push(clean);
      continue;
    }

    // ── Near-duplicate detection ──
    const similar = findSimilarMemory(clean, existingMemories);
    if (similar) {
      // If similar memory is temporary and the new one has better/different expiry, update it
      if (
        similar.kind === "temporary" &&
        expiry &&
        (!similar.expires_at || expiry > similar.expires_at)
      ) {
        db.prepare(
          "UPDATE memories SET expires_at = ?, updated_at = ? WHERE id = ?",
        ).run(expiry, Date.now(), similar.id);
        merged.push(clean);
        kinds.push(kind);
        expiries.push(expiry);
      } else {
        skippedDuplicate.push(clean);
      }
      continue;
    }

    const result = addMemory(clean, kind, expiry, "chat");
    if (result) {
      saved.push(clean);
      kinds.push(kind);
      expiries.push(expiry);
      // Add to in-memory existing list so later items in the same batch
      // won't duplicate each other
      existingMemories.push(result);
    }
  }

  return {
    saved,
    kinds,
    expiries,
    skippedLowValue,
    skippedDuplicate,
    merged,
    calendarEvents,
  };
}

// ── Duplicate cleanup: scan and group similar active memories ─────────────

export type DuplicateGroup = {
  members: Memory[];
  suggestedContent: string;
  similarity: number;
};

/**
 * Scan active memories and group likely duplicates.
 * Used by the Memory page "Clean up duplicates" tool.
 * Never auto-deletes — user must confirm.
 */
export function findDuplicateGroups(): DuplicateGroup[] {
  const allActive = getMemories({ status: "active-only" });
  const groups: DuplicateGroup[] = [];
  const seen = new Set<number>();

  for (let i = 0; i < allActive.length; i++) {
    if (seen.has(allActive[i].id)) continue;
    const group: Memory[] = [allActive[i]];

    for (let j = i + 1; j < allActive.length; j++) {
      if (seen.has(allActive[j].id)) continue;
      const similar = findSimilarMemory(allActive[j].content, [allActive[i]]);
      if (similar) {
        group.push(allActive[j]);
        seen.add(allActive[j].id);
      }
    }

    if (group.length >= 2) {
      seen.add(allActive[i].id);
      // Pick the longest/clearest version as suggested
      const sorted = [...group].sort(
        (a, b) => b.content.length - a.content.length,
      );
      groups.push({
        members: group,
        suggestedContent: sorted[0].content,
        similarity: 1.0,
      });
    }
  }

  return groups;
}

// ── Intelligent Cleanup: API + LLM-assisted analysis ────────────────────────

export type MemoryCleanupSuggestion = {
  id: string;
  type: "merge" | "archive" | "keep" | "needs_review";
  confidence: "high" | "medium" | "low";
  reason: string;
  memoryIds: number[];
  suggestedMemory?: {
    content: string;
    kind: "temporary" | "fundamental";
    expires_at: number | null;
    status: "active";
  };
};

export type MemoryCleanupAnalysis = {
  suggestions: MemoryCleanupSuggestion[];
  stats: {
    totalAnalyzed: number;
    lowValueCount: number;
    duplicateGroupCount: number;
    llmRefined: boolean;
    llmSkippedReason?: string;
  };
};

export type CleanupApplyAction = {
  suggestionId: string; // which suggestion to act on
  memoryIds: number[]; // which memory IDs (subset or full)
  action: "merge" | "archive";
  keepContent?: string; // for merge: the content to keep
};

export type CleanupApplyResult = {
  applied: number;
  merged: number;
  archived: number;
  errors: string[];
};

/**
 * Extended low-value detection for the cleanup pipeline.
 * More aggressive than isLowValueMemory — catches patterns that
 * slipped through at insert time.
 */
function isCleanupCandidate(content: string): {
  archive: boolean;
  reason: string;
} {
  const c = content.toLowerCase();

  if (isLowValueMemory(content)) {
    return {
      archive: true,
      reason:
        "Low-value, duplicate-prone, or operational memory that should not be active",
    };
  }

  // ── Meta / conversation-about-conversation patterns ──
  const metaPatterns: { pattern: RegExp; reason: string }[] = [
    {
      pattern:
        /^the user (asked|questioned|queried) (if|whether|about|multiple times)/i,
      reason:
        "Conversational meta: describes a past interaction, not a durable fact",
    },
    {
      pattern: /^the user (is|was) (surprised|confused|bingung|kaget|heran)/i,
      reason: "Transient emotional state with no durable value",
    },
    {
      pattern:
        /^the user (wondered|was curious|penasaran) (whether|if|about|why|kenapa)/i,
      reason: "Transient curiosity, not an actionable memory",
    },
    {
      pattern:
        /^the user (expressed|showed|displayed) (confusion|surprise|frustration)/i,
      reason: "Transient emotional reaction",
    },
    {
      pattern:
        /^the user (replied|responded|answered|agreed|disagreed|bilang|berkata) /i,
      reason: "Vague interaction description without concrete content",
    },
    {
      pattern:
        /^the user (asked|checked|bertanya|mengecek|menanyakan) (about |)(the |)(current |)(date|time|day|today|sekarang|tanggal|jam)/i,
      reason: "One-off date/time check, not a durable memory",
    },
    {
      pattern:
        /^the user (asked|wants to know) (what|when|where|apa|kapan) (day|date|time|month|year|hari|tanggal|jam)/i,
      reason: "One-off date/time check",
    },
    {
      pattern:
        /^user (checking|testing|verifying|confirming).*(capability|ability|feature|function)/i,
      reason: "Capability testing, not a user fact",
    },
    {
      pattern: /the user bertanya-tanya/i,
      reason: "Conversation meta in Indonesian",
    },
    {
      pattern:
        /assistant (seharusnya|sebaiknya|harusnya|mestinya|tidak bisa|tidak dapat)/i,
      reason: "Meta-commentary about assistant capabilities",
    },
  ];

  for (const { pattern, reason } of metaPatterns) {
    if (pattern.test(c)) return { archive: true, reason };
  }

  // ── Assistant capability questions ──
  const capPatterns = [
    /\b(can|cannot|can't) .*(check|access|create|delete|update|modify|see|view|read|write).*(calendar|event|memory|reminder|schedule)/i,
    /\b(does|doesn't|does not).*(have|has).*(access|ability).*(calendar|event|memory|internet)/i,
    /\bthe .* assistant (does not|doesn't|cannot|can't) (have|access)/i,
    /\bwhat (can|does|could) (you|the assistant) do/i,
    /\bbisakah (anda|kamu|asisten) (membuat|mengecek|mengakses|melihat)/i,
  ];

  for (const p of capPatterns) {
    if (p.test(c))
      return {
        archive: true,
        reason: "Assistant capability question stored as memory",
      };
  }

  // ── Very short/vague memories ──
  if (
    c.length < 30 &&
    !/\d{1,2}[\/:]\d{2}|tomorrow|besok|next week|next month|deadline/i.test(c)
  ) {
    return {
      archive: true,
      reason:
        "Very short memory (<30 chars) with no time reference — likely low-value",
    };
  }

  return { archive: false, reason: "" };
}

/**
 * Deterministic duplicate grouping for cleanup.
 * Uses Jaccard similarity + kind matching + content substring checks.
 * Returns groups of memory IDs that are likely duplicates.
 */
function deterministicFindDuplicates(memories: Memory[]): {
  ids: number[];
  kind: string;
  suggestedContent: string;
  similarity: number;
}[] {
  const groups: {
    ids: number[];
    kind: string;
    suggestedContent: string;
    similarity: number;
  }[] = [];
  const seen = new Set<number>();

  for (let i = 0; i < memories.length; i++) {
    if (seen.has(memories[i].id)) continue;
    const base = memories[i];
    const groupIds: number[] = [base.id];
    const groupMemories: Memory[] = [base];

    for (let j = i + 1; j < memories.length; j++) {
      if (seen.has(memories[j].id)) continue;
      const other = memories[j];

      // Same kind gives a boost
      const sameKind = base.kind === other.kind;

      // Case-insensitive normalized substring check
      const a = base.content
        .toLowerCase()
        .replace(/[^\w\s]/g, "")
        .replace(/\s+/g, " ")
        .trim();
      const b = other.content
        .toLowerCase()
        .replace(/[^\w\s]/g, "")
        .replace(/\s+/g, " ")
        .trim();
      const containsOther = a.includes(b) || b.includes(a);

      // Token-based similarity
      const tokensA = getMeaningfulTokens(base.content);
      const tokensB = getMeaningfulTokens(other.content);
      const jaccard = jaccardSimilarity(tokensA, tokensB);

      // Decide: is this a duplicate?
      const isDup =
        containsOther ||
        (sameKind && jaccard >= 0.55) ||
        (!sameKind && jaccard >= 0.65);

      if (isDup) {
        groupIds.push(other.id);
        groupMemories.push(other);
        seen.add(other.id);
      }
    }

    if (groupIds.length >= 2) {
      seen.add(base.id);
      const sorted = [...groupMemories].sort(
        (a, b) => b.content.length - a.content.length,
      );
      groups.push({
        ids: groupIds,
        kind: base.kind,
        suggestedContent: sorted[0].content,
        similarity: 0.8,
      });
    }
  }

  return groups;
}

/**
 * Analyze active memories and return cleanup suggestions.
 * Uses deterministic filters first, then optionally calls the LLM
 * to refine grouping and merge wording.
 *
 * This is the server-side core of the Memory Cleanup feature.
 * Never auto-deletes — always returns suggestions for user review.
 */
export async function analyzeMemoriesForCleanup(options?: {
  useLLM?: boolean;
}): Promise<MemoryCleanupAnalysis> {
  const useLLM = options?.useLLM !== false; // default true
  const allActive = getMemories({ status: "active-only" });

  const suggestions: MemoryCleanupSuggestion[] = [];
  let lowValueCount = 0;
  let duplicateGroupCount = 0;

  // ── Phase 1: Deterministic low-value detection ──
  for (const m of allActive) {
    const { archive, reason } = isCleanupCandidate(m.content);
    if (archive) {
      suggestions.push({
        id: `lowvalue-${m.id}`,
        type: "archive",
        confidence: "high",
        reason,
        memoryIds: [m.id],
      });
      lowValueCount++;
    }
  }

  // ── Phase 2: Deterministic duplicate detection ──
  const nonLowValue = allActive.filter(
    (m) => !suggestions.some((s) => s.memoryIds.includes(m.id)),
  );
  const dupGroups = deterministicFindDuplicates(nonLowValue);

  for (const group of dupGroups) {
    const members = group.ids
      .map((id) => allActive.find((m) => m.id === id)!)
      .filter(Boolean);
    const kinds = new Set(members.map((m) => m.kind));

    suggestions.push({
      id: `dup-${group.ids.join("-")}`,
      type: "merge",
      confidence: "high",
      reason: `${group.ids.length} near-duplicate ${kinds.size > 1 ? "mixed-kind" : group.kind} memories detected`,
      memoryIds: group.ids,
      suggestedMemory: {
        content: group.suggestedContent,
        kind: group.kind as "temporary" | "fundamental",
        expires_at: members.reduce(
          (best, m) =>
            m.expires_at && (!best || m.expires_at > best)
              ? m.expires_at
              : best,
          null as number | null,
        ),
        status: "active",
      },
    });
    duplicateGroupCount++;
  }

  // ── Phase 3: LLM-assisted refinement (optional) ──
  let llmRefined = false;
  let llmSkippedReason: string | undefined;

  if (useLLM && suggestions.length > 0) {
    try {
      const providerType = getProviderType();
      const provider =
        providerType === "ollama"
          ? ollamaProvider
          : providerType === "mimo"
            ? mimoProvider
            : deepseekProvider;

      // Build context for LLM: list suggestions with their memory texts
      const memoryMap = new Map<number, string>();
      for (const m of allActive) {
        memoryMap.set(m.id, m.content);
      }

      const suggestionsContext = suggestions
        .map((s) => {
          const texts = s.memoryIds
            .map((id) => `  - [${id}] ${memoryMap.get(id) || "?"}`)
            .join("\n");
          return `Suggestion ${s.id} (type: ${s.type}, confidence: ${s.confidence}):\n${texts}`;
        })
        .join("\n\n");

      const llmPrompt = `You are reviewing a deterministic memory cleanup analysis for a personal assistant called ZeroArc.

Your job: review these cleanup suggestions and return refined suggestions in strict JSON.

Rules:
1. For "archive" suggestions: confirm they are truly low-value/meta/transient. If a memory looks like a legitimate durable fact, change its type to "keep".
2. For "merge" suggestions: confirm the memories are truly about the same fact. If they are about different things, split the group or set type to "needs_review".
3. For merged memories, provide the best combined wording as suggestedMemory.content.
4. Only change confidence to "low" if you are very unsure. Default to the original confidence.
5. Return ONLY a JSON array — no markdown, no explanation outside the JSON.

Current suggestions:
${suggestionsContext}

Return JSON array of objects with these fields:
- id (string, original suggestion ID)
- type ("merge" | "archive" | "keep" | "needs_review")
- confidence ("high" | "medium" | "low")
- reason (string, brief explanation)
- memoryIds (number array, the memory IDs this suggestion covers — you may split or merge suggestions)
- suggestedMemory (optional, only for type "merge": { content: string, kind: "temporary"|"fundamental", expires_at: null, status: "active" })`;

      const messages: ChatMessage[] = [
        {
          role: "system",
          content:
            "You are a precise memory cleanup reviewer. Return ONLY valid JSON.",
        },
        { role: "user", content: llmPrompt },
      ];

      const raw = await provider.chatComplete(messages);

      // Extract JSON from possible markdown fences
      const jsonMatch = raw.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        const llmSuggestions: MemoryCleanupSuggestion[] = JSON.parse(
          jsonMatch[0],
        );
        // Validate and merge LLM refinements into our suggestions
        const llmMap = new Map(llmSuggestions.map((s) => [s.id, s]));

        for (const sug of suggestions) {
          const refined = llmMap.get(sug.id);
          if (refined) {
            sug.type = refined.type;
            sug.confidence = refined.confidence;
            sug.reason = refined.reason;
            if (refined.suggestedMemory) {
              sug.suggestedMemory = refined.suggestedMemory;
            }
            // Accept memory ID changes from LLM only if they are a subset of original
            if (refined.memoryIds.every((id) => sug.memoryIds.includes(id))) {
              sug.memoryIds = refined.memoryIds;
            }
          }
        }
        llmRefined = true;
      }
    } catch (e: any) {
      llmSkippedReason = e?.message?.slice(0, 200) || "Unknown LLM error";
      // Continue with deterministic suggestions — LLM is optional
    }
  }

  return {
    suggestions,
    stats: {
      totalAnalyzed: allActive.length,
      lowValueCount,
      duplicateGroupCount,
      llmRefined,
      llmSkippedReason,
    },
  };
}

/**
 * Apply confirmed cleanup actions.
 * This is the ONLY function that modifies the database.
 */
export function applyCleanupActions(
  actions: CleanupApplyAction[],
): CleanupApplyResult {
  const result: CleanupApplyResult = {
    applied: 0,
    merged: 0,
    archived: 0,
    errors: [],
  };
  const now = Date.now();

  for (const action of actions) {
    try {
      if (action.action === "merge") {
        // Keep first ID, archive the rest via merged_into_id
        if (action.memoryIds.length < 2) {
          result.errors.push(
            `merge requires at least 2 IDs, got ${action.memoryIds.length}`,
          );
          continue;
        }

        const keepId = action.memoryIds[0];

        // Update the kept memory with suggested content if provided
        if (action.keepContent && action.keepContent.trim()) {
          db.prepare(
            "UPDATE memories SET content = ?, updated_at = ? WHERE id = ?",
          ).run(action.keepContent.trim(), now, keepId);
        }

        // Archive the rest as merged
        for (let i = 1; i < action.memoryIds.length; i++) {
          const dupId = action.memoryIds[i];
          db.prepare(
            "UPDATE memories SET status = 'expired', merged_into_id = ?, updated_at = ? WHERE id = ?",
          ).run(keepId, now, dupId);
        }
        result.applied++;
        result.merged += action.memoryIds.length - 1;
      } else if (action.action === "archive") {
        for (const id of action.memoryIds) {
          db.prepare(
            "UPDATE memories SET status = 'expired', updated_at = ? WHERE id = ?",
          ).run(now, id);
        }
        result.applied++;
        result.archived += action.memoryIds.length;
      }
    } catch (e: any) {
      result.errors.push(
        `Action ${action.suggestionId}: ${e?.message || String(e)}`,
      );
    }
  }

  return result;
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
