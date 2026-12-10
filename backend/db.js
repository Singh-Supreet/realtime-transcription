const path = require('path');
const Database = require('better-sqlite3');

// Relational database (SQLite) — chosen so the assignment runs with zero
// external setup. Swapping to MySQL/PostgreSQL only requires replacing
// this file with a client for that engine; the SQL below is portable.
const db = new Database(path.join(__dirname, 'transcriptions.db'));

db.exec(`
  CREATE TABLE IF NOT EXISTS transcriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    language TEXT DEFAULT 'auto',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

module.exports = db;
