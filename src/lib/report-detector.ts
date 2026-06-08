// ── Monthly report intent detection ──────────────────────────────────────────
// Detects when a user is asking for a monthly activity report and extracts the
// target month/year from the prompt. Supports Indonesian and English month names.
// Used by the chat UI to gather Daily Notes context before sending to the AI.

import type { DailyNoteEntry } from "./daily-notes";

// ── Month name → number mapping (Indonesian + English) ──────────────────────
const MONTH_NAMES: Record<string, number> = {
  january: 1, januari: 1, jan: 1,
  february: 2, februari: 2, feb: 2,
  march: 3, maret: 3, mar: 3,
  april: 4, apr: 4,
  may: 5, mei: 5,
  june: 6, juni: 6, jun: 6,
  july: 7, juli: 7, jul: 7,
  august: 8, agustus: 8, aug: 8, agu: 8,
  september: 9, sep: 9, sept: 9,
  october: 10, oktober: 10, oct: 10, okt: 10,
  november: 11, nov: 11, nop: 11,
  december: 12, desember: 12, dec: 12, des: 12,
};

const FULL_MONTH_NAMES: Record<number, string> = {
  1: "January", 2: "February", 3: "March", 4: "April",
  5: "May", 6: "June", 7: "July", 8: "August",
  9: "September", 10: "October", 11: "November", 12: "December",
};

// ── Report intent patterns ─────────────────────────────────────────────────
const REPORT_PATTERNS = [
  /buat\s*(?:laporan|report)/i,
  /(?:monthly|bulanan)\s*(?:laporan|report)/i,
  /(?:laporan|report)\s*(?:bulan\w*|monthly|bulanan)/i,
  /(?:gw|aku|saya|gue)\s+(?:ngapain|ngerjain|kerjain|kerjakan)\s*(?:aja|saja)?/i,
  /(?:apa|what)\s+(?:aja|saja|yang)\s+(?:aku|gw|saya|gue)\s+(?:kerjain|kerjakan|lakuin|ngerjain|lakukan)/i,
  /(?:summary|ringkasan|rangkuman)\s*(?:bulan|month)/i,
  /(?:aktivitas|activity|kegiatan)\s*(?:bulan|month)/i,
  /(?:review|tinjauan?)\s*(?:bulan|month)/i,
  /apa\s+yang\s+(?:sudah|telah)\s+(?:dikerjakan|dilakukan)/i,
  /bulan\s+ini\s+(?:gw|aku|saya)\s+(?:ngapain|kerjain)/i,
  /how\s+was\s+(?:my\s+)?(?:month|.*\bmonth\b)/i,
  /(?:monthly|month)\s+(?:review|recap|summary|wrap)/i,
  /(?:progress|progres)\s*(?:report|laporan)/i,
  /(?:rekap|recap)\s*(?:bulan|month|aktivitas|kegiatan)/i,
  /(?:apa\s+saja\s+yang\s+(?:terjadi|dikerjakan)\s+(?:di\s+)?bulan)/i,
];

// ── Result type ─────────────────────────────────────────────────────────────
export interface ReportIntent {
  isReport: boolean;
  month?: number; // 1-12
  year?: number;
  monthName?: string;
  startDate?: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
}

// ── Detection ───────────────────────────────────────────────────────────────

/** Parse a user message to determine if it's a monthly report request and
 *  extract the target month/year. Returns `{ isReport: false }` when no
 *  report intent is detected. */
export function detectReportIntent(text: string): ReportIntent {
  const lowered = text.toLowerCase();

  // Quick-reject: must match at least one report pattern
  const isReport = REPORT_PATTERNS.some((p) => p.test(lowered));
  if (!isReport) return { isReport: false };

  let month: number | undefined;
  let year: number | undefined;
  let monthName: string | undefined;

  // Strategy 1: "Month YYYY" (e.g. "May 2026", "bulan Mei 2026")
  const m1 = lowered.match(
    /(?:bulan\s+)?(jan(?:uary|uari)?|feb(?:ruary|ruari)?|mar(?:ch|et)?|apr(?:il)?|may|mei|jun[ei]?|jul[iy]?|aug(?:ust|ustus)?|agu(?:stus)?|sep(?:t(?:ember)?)?|oct(?:ober)?|okt(?:ober)?|nov(?:ember)?|nop(?:ember)?|dec(?:ember)?|des(?:ember)?)\s+(\d{4})/i,
  );
  if (m1) {
    for (const [name, num] of Object.entries(MONTH_NAMES)) {
      if (m1[1].toLowerCase() === name || m1[1].toLowerCase().startsWith(name.slice(0, 3))) {
        month = num;
        monthName = FULL_MONTH_NAMES[num];
        break;
      }
    }
    year = parseInt(m1[2]);
  }

  // Strategy 2: "YYYY Month" (e.g. "2026 May", "2026 Mei")
  if (!month) {
    const m2 = lowered.match(/(\d{4})\s+(jan(?:uary|uari)?|feb(?:ruary|ruari)?|mar(?:ch|et)?|apr(?:il)?|may|mei|jun[ei]?|jul[iy]?|aug(?:ust|ustus)?|sep(?:t(?:ember)?)?|oct(?:ober)?|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?|des(?:ember)?)/i);
    if (m2) {
      for (const [name, num] of Object.entries(MONTH_NAMES)) {
        if (m2[2].toLowerCase() === name || m2[2].toLowerCase().startsWith(name.slice(0, 3))) {
          month = num;
          monthName = FULL_MONTH_NAMES[num];
          break;
        }
      }
      year = parseInt(m2[1]);
    }
  }

  // Strategy 3: Numerical "bulan N" or "month N"
  if (!month) {
    const m3 = lowered.match(/(?:bulan|month)\s+(\d{1,2})(?:\s+(\d{4}))?/i);
    if (m3) {
      const m = parseInt(m3[1]);
      if (m >= 1 && m <= 12) {
        month = m;
        monthName = FULL_MONTH_NAMES[m];
        if (m3[2]) year = parseInt(m3[2]);
      }
    }
  }

  // Strategy 4: "bulan ini" / "this month"
  if (!month && /(?:bulan|month)\s+ini|this\s+month/i.test(lowered)) {
    const now = new Date();
    month = now.getMonth() + 1;
    year = now.getFullYear();
    monthName = FULL_MONTH_NAMES[month];
  }

  // Strategy 5: "bulan lalu" / "last month"
  if (!month && /(?:bulan|month)\s+lalu|last\s+month/i.test(lowered)) {
    const now = new Date();
    month = now.getMonth(); // getMonth is 0-based, so this gives previous month
    if (month === 0) { month = 12; year = now.getFullYear() - 1; }
    else { year = now.getFullYear(); }
    monthName = FULL_MONTH_NAMES[month];
  }

  // Strategy 6: Lone month name anywhere in the text (last resort)
  if (!month) {
    for (const [name, num] of Object.entries(MONTH_NAMES)) {
      const pattern = new RegExp(`\\b${name}\\b`, "i");
      if (pattern.test(lowered) && name.length >= 3) {
        month = num;
        monthName = FULL_MONTH_NAMES[num];
        break;
      }
    }
  }

  // Default year to current if not detected
  if (!year) year = new Date().getFullYear();

  // Build date range
  let startDate: string | undefined;
  let endDate: string | undefined;
  if (month) {
    const m = String(month).padStart(2, "0");
    startDate = `${year}-${m}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    endDate = `${year}-${m}-${String(lastDay).padStart(2, "0")}`;
  }

  return { isReport: true, month, year, monthName, startDate, endDate };
}

// ── Context builder ─────────────────────────────────────────────────────────

const MAX_ENTRY_LENGTH = 600; // truncate individual note content
const MAX_TOTAL_LENGTH = 8000; // limit total context sent to AI

/** Build a compact, AI-friendly context string from Daily Notes entries. */
export function buildReportContext(
  entries: DailyNoteEntry[],
  monthName: string,
  year: number,
): string {
  if (entries.length === 0) {
    return (
      `[CONTEXT FOR AI]\n` +
      `The user asked for a monthly activity report for ${monthName} ${year}.\n` +
      `Daily Notes were checked for the period ${year}-${String(monthName ? getMonthNumber(monthName) : "??").padStart(2, "0")}-01 to end of month.\n` +
      `Result: NO notes found — the user has not recorded any activity in Daily Notes for this month.\n` +
      `Please inform the user that no activity was recorded, in a helpful and friendly way.`
    );
  }

  // Group by date, then by label
  const byDate = new Map<string, DailyNoteEntry[]>();
  for (const e of entries) {
    const list = byDate.get(e.dateKey) || [];
    list.push(e);
    byDate.set(e.dateKey, list);
  }

  const sortedDates = [...byDate.keys()].sort();
  let total = 0;
  const lines: string[] = [];

  lines.push(
    `[CONTEXT FOR AI — DO NOT REPEAT THIS HEADER IN YOUR RESPONSE]\n` +
    `The user is asking for a monthly activity report for ${monthName} ${year}.\n` +
    `Below are the user's Daily Notes for ${monthName} ${year}, grouped by date and label/page.\n` +
    `Use these notes to create a comprehensive monthly report. Focus on:\n` +
    `- Main activities and projects\n` +
    `- Meetings and discussions\n` +
    `- Progress and accomplishments\n` +
    `- Issues, blockers, or decisions\n` +
    `- Suggested follow-ups\n\n` +
    `--- DAILY NOTES START ---\n`,
  );

  for (const dateKey of sortedDates) {
    const dayEntries = byDate.get(dateKey)!;

    // Format the date nicely
    const d = new Date(dateKey + "T00:00:00");
    const dayName = d.toLocaleDateString("en-US", { weekday: "long" });
    const dateDisplay = d.toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
    });

    for (const entry of dayEntries) {
      let content = entry.content;
      if (content.length > MAX_ENTRY_LENGTH) {
        content = content.slice(0, MAX_ENTRY_LENGTH) + "…";
      }

      const labelSuffix =
        entry.labelId !== "general" ? ` [${entry.labelName}]` : "";

      const line = `## ${dayName}, ${dateDisplay}${labelSuffix}\n${content}\n`;
      if (total + line.length > MAX_TOTAL_LENGTH) {
        lines.push(`\n[... additional notes truncated — reached context limit ...]\n`);
        break;
      }
      lines.push(line);
      total += line.length;
    }
    if (total > MAX_TOTAL_LENGTH) break;
  }

  lines.push(`--- DAILY NOTES END ---`);
  return lines.join("\n");
}

function getMonthNumber(name: string): number {
  const n = MONTH_NAMES[name.toLowerCase()];
  return n || 1;
}
