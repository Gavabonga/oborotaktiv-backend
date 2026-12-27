const fs = require('fs');
const path = require('path');
const { Pool: PostgresPool } = require('pg');
const { newDb } = require('pg-mem');
const config = require('./config');

const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
const useMemory = !config.databaseUrl;
let memoryDb = null;
let pool;

if (useMemory) {
  memoryDb = newDb();
  const { Pool } = memoryDb.adapters.createPg();
  pool = new Pool();
  memoryDb.public.none(schema);
} else {
  pool = new PostgresPool({ connectionString: config.databaseUrl });
}

async function initDb() {
  if (!useMemory) await pool.query(schema);
  // Миграция для существующих баз: новые пользователи unverified=0,
  // существующие сохраняют доступ (DEFAULT 1).
  await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified INTEGER NOT NULL DEFAULT 1');
  await pool.query('ALTER TABLE listings ADD COLUMN IF NOT EXISTS promoted_until TEXT');
  const { seed, seedTariffs } = require('./seed');
  if (config.seedDemo) await seed(pool);
  else await seedTariffs(pool);
}

async function query(text, params = []) {
  return pool.query(text, params);
}

async function closeDb() {
  await pool.end();
}

module.exports = { pool, query, initDb, closeDb, useMemory };
