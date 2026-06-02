// Run: node scripts/cleanup-empty-chats.mjs
import { DatabaseSync } from 'node:sqlite';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.join(__dirname, '..', 'data', 'zeroarc.db');
const db = new DatabaseSync(dbPath);

const { changes } = db.prepare(
  `DELETE FROM conversations
   WHERE id NOT IN (SELECT DISTINCT conversation_id FROM messages)`
).run();

console.log(`Deleted ${changes} empty conversation(s).`);
db.close();
