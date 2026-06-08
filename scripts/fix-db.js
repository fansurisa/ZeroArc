const fs = require('fs');
let f = fs.readFileSync('src/lib/db.ts', 'utf8');

// Add meta column to CREATE TABLE messages
f = f.replace(
  'content         TEXT NOT NULL,\n      created_at      INTEGER NOT NULL',
  'content         TEXT NOT NULL,\n      meta            TEXT,\n      created_at      INTEGER NOT NULL'
);

// Add ALTER TABLE migration
f = f.replace(
  'CREATE INDEX IF NOT EXISTS idx_chunks_doc ON chunks(document_id);',
  'CREATE INDEX IF NOT EXISTS idx_chunks_doc ON chunks(document_id);\n  `);\n\n  // Migration: add meta column if missing\n  try { database.exec("ALTER TABLE messages ADD COLUMN meta TEXT"); } catch {}'
);

fs.writeFileSync('src/lib/db.ts', f);
console.log('done');
