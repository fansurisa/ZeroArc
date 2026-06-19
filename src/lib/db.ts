import { DatabaseSync } from "node:sqlite";
import path from "path";
import fs from "fs";

// Keep a single DB connection alive across Next.js hot-reloads in dev.
declare global {
  // eslint-disable-next-line no-var
  var __zeroarc_db: DatabaseSync | undefined;
}

function createDb(): DatabaseSync {
  const dataDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

  const database = new DatabaseSync(path.join(dataDir, "zeroarc.db"));
  database.exec("PRAGMA journal_mode = WAL;");
  database.exec("PRAGMA busy_timeout = 5000;");

  database.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      title      TEXT NOT NULL DEFAULT 'New chat',
      source     TEXT NOT NULL DEFAULT 'web',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL,
      role            TEXT NOT NULL,
      content         TEXT NOT NULL,
      meta            TEXT,
      created_at      INTEGER NOT NULL
    );

    -- Smart memory: durable facts about the user, learned across chats.
    -- kind: 'temporary' (short-lived facts, tasks, reminders) or 'fundamental' (stable identity/prefs).
    -- status: 'active' | 'expired' | 'completed'.
    CREATE TABLE IF NOT EXISTS memories (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      content      TEXT NOT NULL UNIQUE,
      kind         TEXT NOT NULL DEFAULT 'fundamental',
      expires_at   INTEGER,
      status       TEXT NOT NULL DEFAULT 'active',
      completed_at INTEGER,
      created_at   INTEGER NOT NULL
    );

    -- RAG: uploaded documents and their indexed text chunks.
    CREATE TABLE IF NOT EXISTS documents (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      filename    TEXT NOT NULL,
      stored_path TEXT NOT NULL,
      ext         TEXT,
      size        INTEGER,
      pages       INTEGER,
      created_at  INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chunks (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER NOT NULL,
      page        INTEGER,
      ord         INTEGER NOT NULL,
      content     TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_chunks_doc ON chunks(document_id);

    -- Calendar: reminders / events / tasks (formerly browser localStorage).
    CREATE TABLE IF NOT EXISTS events (
      id          TEXT PRIMARY KEY,
      title       TEXT NOT NULL,
      description TEXT,
      date        TEXT NOT NULL,   -- YYYY-MM-DD (local)
      time        TEXT,            -- HH:mm (24h)
      type        TEXT NOT NULL,   -- reminder | event | task
      source      TEXT,            -- chat | manual | daily-notes
      chat_id     INTEGER,
      message_id  INTEGER,
      completed   INTEGER NOT NULL DEFAULT 0,
      notified    INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_events_date ON events(date);

    -- Telegram bot: maps Telegram chat IDs to ZeroArc conversations.
    CREATE TABLE IF NOT EXISTS telegram_sessions (
      telegram_chat_id    TEXT PRIMARY KEY,
      conversation_id     INTEGER NOT NULL,
      mode                TEXT NOT NULL DEFAULT 'chat',
      selected_document_id INTEGER,
      created_at          INTEGER NOT NULL,
      updated_at          INTEGER NOT NULL
    );
  `);

  // Migration: add meta column if missing
  try {
    database.exec("ALTER TABLE messages ADD COLUMN meta TEXT");
  } catch {}

  // Migration: add source column to conversations
  try {
    database.exec(
      "ALTER TABLE conversations ADD COLUMN source TEXT NOT NULL DEFAULT 'web'",
    );
  } catch {}

  // Migration: telegram_sessions table
  try {
    database.exec(`
      CREATE TABLE IF NOT EXISTS telegram_sessions (
        telegram_chat_id    TEXT PRIMARY KEY,
        conversation_id     INTEGER NOT NULL,
        mode                TEXT NOT NULL DEFAULT 'chat',
        selected_document_id INTEGER,
        created_at          INTEGER NOT NULL,
        updated_at          INTEGER NOT NULL
      )
    `);
  } catch {}

  // Migration: memory lifecycle columns
  try {
    database.exec(
      "ALTER TABLE memories ADD COLUMN kind TEXT NOT NULL DEFAULT 'fundamental'",
    );
  } catch {}
  try {
    database.exec("ALTER TABLE memories ADD COLUMN expires_at INTEGER");
  } catch {}
  try {
    database.exec(
      "ALTER TABLE memories ADD COLUMN status TEXT NOT NULL DEFAULT 'active'",
    );
  } catch {}
  try {
    database.exec("ALTER TABLE memories ADD COLUMN completed_at INTEGER");
  } catch {}

  // Migration: memory quality/dedup fields
  try {
    database.exec("ALTER TABLE memories ADD COLUMN updated_at INTEGER");
  } catch {}
  try {
    database.exec("ALTER TABLE memories ADD COLUMN merged_into_id INTEGER");
  } catch {}
  try {
    database.exec("ALTER TABLE memories ADD COLUMN confidence REAL");
  } catch {}
  try {
    database.exec("ALTER TABLE memories ADD COLUMN source TEXT DEFAULT 'chat'");
  } catch {}
  try {
    database.exec("ALTER TABLE memories ADD COLUMN review_reason TEXT");
  } catch {}

  return database;
}

// Open the connection lazily — only on first real use at runtime, never at
// import/build time (Next.js build workers would otherwise collide on the file).
function getDb(): DatabaseSync {
  if (!global.__zeroarc_db) global.__zeroarc_db = createDb();
  return global.__zeroarc_db;
}

// A thin proxy so existing `db.prepare(...)` / `db.exec(...)` calls keep working,
// while the actual connection is created on first access.
const db = new Proxy({} as DatabaseSync, {
  get(_target, prop: string) {
    const real = getDb() as unknown as Record<string, unknown>;
    const value = real[prop];
    return typeof value === "function" ? value.bind(real) : value;
  },
});

export default db;

// ---- Settings helpers -------------------------------------------------------
export function getSetting(key: string): string | null {
  const row = db
    .prepare("SELECT value FROM settings WHERE key = ?")
    .get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function setSetting(key: string, value: string): void {
  db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(key, value);
}
