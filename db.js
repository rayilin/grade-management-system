const { Pool } = require('pg');

const databaseUrl = (process.env.DATABASE_URL || '').trim();
const isConfigured = Boolean(databaseUrl);

function shouldUseSsl(url) {
  if (!url) return false;
  if (process.env.PGSSLMODE === 'disable') return false;
  if (url.includes('localhost') || url.includes('127.0.0.1')) return false;
  return true;
}

const pool = isConfigured
  ? new Pool({
      connectionString: databaseUrl,
      ssl: shouldUseSsl(databaseUrl) ? { rejectUnauthorized: false } : false,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    })
  : null;

async function initDb() {
  if (!pool) {
    return { ok: false, reason: 'DATABASE_URL_MISSING' };
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS grades (
      id SERIAL PRIMARY KEY,
      student_id VARCHAR(32) NOT NULL,
      student_name VARCHAR(100) NOT NULL,
      class_name VARCHAR(64) NOT NULL DEFAULT '',
      subject VARCHAR(100) NOT NULL,
      semester VARCHAR(32) NOT NULL DEFAULT '115-1',
      score NUMERIC(5, 2) NOT NULL CHECK (score >= 0 AND score <= 100),
      note TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_grades_student_id ON grades (student_id);
    CREATE INDEX IF NOT EXISTS idx_grades_subject ON grades (subject);
    CREATE INDEX IF NOT EXISTS idx_grades_created_at ON grades (created_at DESC);
  `);

  return { ok: true };
}

module.exports = {
  pool,
  isConfigured,
  initDb,
};
