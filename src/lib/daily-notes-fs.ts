// Obsidian-compatible disk storage for Daily Notes.
//
// One free-form Markdown file per day, inside an existing Obsidian vault, using
// the vault's own Daily Notes path format (e.g. the Obsidian core plugin's
//   [Daily Notes]/YYYY/MM - MMMM/DD - dddd, DD MMMM YYYY
// → "Daily Notes/2026/06 - June/17 - Wednesday, 17 June 2026.md"). The whole
// file body IS the note (plain text + images); existing YAML frontmatter is
// preserved untouched. The .md files are the source of truth — the app and
// Obsidian read/write the same files.
//
// Vault path, date format, and attachment folder are configurable (SQLite
// settings) and auto-detected from the vault's .obsidian config when unset.
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { getSetting } from "./db";

// Reports treat each day as a single entry; labelId/labelName are kept on the
// type (always "general") so the report builder works without change.
export type DailyNoteEntry = {
  dateKey: string;
  labelId: string;
  labelName: string;
  content: string;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_FORMAT = "[Daily Notes]/YYYY-MM-DD";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
];

// ── Config (settings + .obsidian auto-detect) ─────────────────────────────────
export function getVaultPath(): string {
  const configured = getSetting("daily_notes_vault_path");
  if (configured && configured.trim()) return configured.trim();
  return path.join(process.cwd(), "data", "vault");
}

function readObsidianJson(rel: string): any | null {
  try {
    const p = path.join(getVaultPath(), ".obsidian", rel);
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

/** Daily Notes path format (relative to vault root, no .md extension).
 *  Explicit setting wins; otherwise read the vault's own Obsidian config. */
export function getDailyFormat(): string {
  const s = getSetting("daily_notes_format");
  if (s && s.trim()) return s.trim();

  const dn = readObsidianJson("daily-notes.json");
  if (dn && typeof dn.format === "string" && dn.format.trim()) {
    return dn.folder ? `[${dn.folder}]/${dn.format}` : dn.format;
  }
  const pn = readObsidianJson("periodic-notes.json");
  if (pn?.daily && typeof pn.daily.format === "string" && pn.daily.format.trim()) {
    return pn.daily.folder ? `[${pn.daily.folder}]/${pn.daily.format}` : pn.daily.format;
  }
  return DEFAULT_FORMAT;
}

function getAttachmentFolder(): string {
  const s = getSetting("daily_notes_attachment_folder");
  if (s && s.trim()) return s.trim();
  const app = readObsidianJson("app.json");
  const p = app?.attachmentFolderPath;
  if (typeof p === "string" && p.trim() && p !== "/") {
    return p.replace(/^\.\//, "").replace(/^\/+/, "");
  }
  return "Attachments";
}

// ── Date format engine (moment-style subset) ──────────────────────────────────
type Piece = { literal: string } | { token: string };

const TOKEN_RE = /^(YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|dd|HH|mm|ss)/;

function tokenize(fmt: string): Piece[] {
  const out: Piece[] = [];
  let i = 0;
  while (i < fmt.length) {
    if (fmt[i] === "[") {
      const end = fmt.indexOf("]", i + 1);
      if (end === -1) {
        out.push({ literal: fmt.slice(i + 1) });
        break;
      }
      out.push({ literal: fmt.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    const m = TOKEN_RE.exec(fmt.slice(i));
    if (m) {
      out.push({ token: m[1] });
      i += m[1].length;
      continue;
    }
    out.push({ literal: fmt[i] });
    i++;
  }
  return out;
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** dateKey (YYYY-MM-DD) → relative vault path (no .md). */
export function renderDate(dateKey: string, fmt = getDailyFormat()): string {
  const [y, mo, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, mo - 1, d);
  let s = "";
  for (const p of tokenize(fmt)) {
    if ("literal" in p) {
      s += p.literal;
      continue;
    }
    switch (p.token) {
      case "YYYY": s += pad(y, 4); break;
      case "YY": s += pad(y % 100); break;
      case "MMMM": s += MONTHS[mo - 1]; break;
      case "MMM": s += MONTHS[mo - 1].slice(0, 3); break;
      case "MM": s += pad(mo); break;
      case "M": s += String(mo); break;
      case "DD": s += pad(d); break;
      case "D": s += String(d); break;
      case "dddd": s += WEEKDAYS[dt.getDay()]; break;
      case "ddd": s += WEEKDAYS[dt.getDay()].slice(0, 3); break;
      case "dd": s += WEEKDAYS[dt.getDay()].slice(0, 2); break;
      default: s += "00"; // HH/mm/ss unused for daily files
    }
  }
  return s;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

type Parser = { regex: RegExp; comps: string[] };

function buildParser(fmt: string): Parser {
  let re = "^";
  const comps: string[] = [];
  for (const p of tokenize(fmt)) {
    if ("literal" in p) {
      re += escapeRegex(p.literal);
      continue;
    }
    switch (p.token) {
      case "YYYY": re += "(\\d{4})"; comps.push("y4"); break;
      case "YY": re += "(\\d{2})"; comps.push("y2"); break;
      case "MMMM": re += `(${MONTHS.join("|")})`; comps.push("moName"); break;
      case "MMM": re += `(${MONTHS.map((m) => m.slice(0, 3)).join("|")})`; comps.push("moName3"); break;
      case "MM": re += "(\\d{2})"; comps.push("mo"); break;
      case "M": re += "(\\d{1,2})"; comps.push("mo"); break;
      case "DD": re += "(\\d{2})"; comps.push("d"); break;
      case "D": re += "(\\d{1,2})"; comps.push("d"); break;
      default: re += "[A-Za-z]+"; // weekday / time tokens: skip, no capture
    }
  }
  re += "$";
  return { regex: new RegExp(re), comps };
}

/** Relative vault path (no .md) → dateKey, or null if it doesn't match. */
function parsePath(rel: string, parser: Parser): string | null {
  const m = parser.regex.exec(rel.replace(/\\/g, "/"));
  if (!m) return null;
  let y: number | undefined;
  let mo: number | undefined;
  let d: number | undefined;
  parser.comps.forEach((c, i) => {
    const v = m[i + 1];
    if (v == null) return;
    if (c === "y4") y ??= +v;
    else if (c === "y2") y ??= 2000 + +v;
    else if (c === "mo") mo ??= +v;
    else if (c === "moName") {
      const idx = MONTHS.indexOf(v);
      if (idx >= 0) mo ??= idx + 1;
    } else if (c === "moName3") {
      const idx = MONTHS.findIndex((mn) => mn.slice(0, 3) === v);
      if (idx >= 0) mo ??= idx + 1;
    } else if (c === "d") d ??= +v;
  });
  if (!y || !mo || !d) return null;
  return `${pad(y, 4)}-${pad(mo)}-${pad(d)}`;
}

// ── Paths ────────────────────────────────────────────────────────────────────
function dayFile(date: string): string {
  if (!DATE_RE.test(date)) throw new Error(`invalid date: ${date}`);
  const rel = renderDate(date) + ".md";
  return path.join(getVaultPath(), ...rel.split("/"));
}

function attachDir(): string {
  const dir = path.join(getVaultPath(), getAttachmentFolder());
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Static leading folder(s) of the format (e.g. "Daily Notes") to walk for
 *  cross-day queries; falls back to the vault root. */
function dailyRoot(): string {
  let prefix = "";
  for (const p of tokenize(getDailyFormat())) {
    if ("literal" in p) prefix += p.literal;
    else break;
  }
  const cut = prefix.lastIndexOf("/");
  const folder = cut >= 0 ? prefix.slice(0, cut) : "";
  const segs = folder.split("/").filter(Boolean);
  return path.join(getVaultPath(), ...segs);
}

// ── Day file parse / serialize ────────────────────────────────────────────────
type DayDoc = { frontmatter: string; body: string };

/** Split a day's Markdown into its raw frontmatter (incl. fences) and the note
 *  body (everything after it). The whole body is the note. */
function parseDayRaw(raw: string): DayDoc {
  const norm = raw.replace(/\r\n/g, "\n");
  const lines = norm.split("\n");
  let frontmatter = "";
  let start = 0;
  if (lines[0] === "---") {
    for (let i = 1; i < lines.length; i++) {
      if (lines[i] === "---") {
        frontmatter = lines.slice(0, i + 1).join("\n");
        start = i + 1;
        break;
      }
    }
    if (start > 0 && lines[start] === "") start++;
  }
  return { frontmatter, body: lines.slice(start).join("\n").trim() };
}

function serializeDay(doc: DayDoc): string {
  const fm = doc.frontmatter.trim();
  const body = doc.body.trim();
  return (fm ? `${fm}\n\n` : "") + body + "\n";
}

// ── Read / write ──────────────────────────────────────────────────────────────
export function readDay(date: string): { content: string; mtime: number } {
  const file = dayFile(date);
  if (!fs.existsSync(file)) return { content: "", mtime: 0 };
  const raw = fs.readFileSync(file, "utf8");
  const mtime = fs.statSync(file).mtimeMs;
  return { content: parseDayRaw(raw).body, mtime };
}

/** Write the note body for a day, preserving any existing frontmatter. Deletes
 *  the file if the note becomes empty and there's no frontmatter to keep. */
export function writeNote(date: string, content: string): number {
  const file = dayFile(date);
  const existing: DayDoc = fs.existsSync(file)
    ? parseDayRaw(fs.readFileSync(file, "utf8"))
    : { frontmatter: "", body: "" };

  const body = content.trim();
  if (!body && !existing.frontmatter.trim()) {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    return 0;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, serializeDay({ frontmatter: existing.frontmatter, body }), "utf8");
  return fs.statSync(file).mtimeMs;
}

// ── Cross-day queries ─────────────────────────────────────────────────────────
function walkMdFiles(dir: string, out: string[] = []): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walkMdFiles(full, out);
    else if (e.isFile() && e.name.endsWith(".md")) out.push(full);
  }
  return out;
}

/** Every non-empty note whose date is within [start, end] (inclusive). */
export function listDaysInRange(start: string, end: string): DailyNoteEntry[] {
  const vault = getVaultPath();
  const parser = buildParser(getDailyFormat());
  const entries: DailyNoteEntry[] = [];
  for (const file of walkMdFiles(dailyRoot())) {
    const rel = path.relative(vault, file).replace(/\\/g, "/").replace(/\.md$/, "");
    const date = parsePath(rel, parser);
    if (!date || date < start || date > end) continue;
    const body = parseDayRaw(fs.readFileSync(file, "utf8")).body;
    if (!body.trim()) continue;
    entries.push({
      dateKey: date,
      labelId: "general",
      labelName: "General",
      content: body.trim(),
    });
  }
  entries.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  return entries;
}

// ── Attachments ───────────────────────────────────────────────────────────────
const EXT_BY_MIME: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg",
  "image/gif": "gif", "image/webp": "webp", "image/svg+xml": "svg",
  "image/bmp": "bmp",
};
const MIME_BY_EXT: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", svg: "image/svg+xml", bmp: "image/bmp",
};

/** Save a base64 data URL to the vault's attachment folder. Returns the name. */
export function saveAttachment(date: string, dataUrl: string): string {
  const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s.exec(dataUrl);
  if (!m) throw new Error("unsupported image data");
  const ext = EXT_BY_MIME[m[1].toLowerCase()] || "png";
  const stamp = DATE_RE.test(date) ? date : "img";
  const name = `${stamp}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
  fs.writeFileSync(path.join(attachDir(), name), Buffer.from(m[2], "base64"));
  return name;
}

export function readAttachment(
  name: string,
): { buf: Buffer; contentType: string } | null {
  // Guard against path traversal — only a bare file name is allowed.
  if (!name || name.includes("/") || name.includes("\\") || name.includes("..")) {
    return null;
  }
  const file = path.join(attachDir(), name);
  if (!fs.existsSync(file)) return null;
  const ext = name.split(".").pop()?.toLowerCase() || "";
  return {
    buf: fs.readFileSync(file),
    contentType: MIME_BY_EXT[ext] || "application/octet-stream",
  };
}
