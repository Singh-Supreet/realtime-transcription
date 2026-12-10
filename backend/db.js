const { Pool } = require('pg');

// Relational database (PostgreSQL). Connection string is read from
// DATABASE_URL (see .env.example); defaults to a local instance so this
// still runs with `docker run -e POSTGRES_PASSWORD=postgres -e
// POSTGRES_DB=transcriptions -p 5432:5432 postgres:16` and nothing else.
const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ||
    'postgresql://postgres:postgres@localhost:5432/transcriptions',
});

async function ensureSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS transcriptions (
      id SERIAL PRIMARY KEY,
      text TEXT NOT NULL,
      language TEXT DEFAULT 'auto',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
}

module.exports = { pool, ensureSchema };
