'use strict';

/*
 * One-off, non-destructive demo seed for an existing PostgreSQL database.
 *
 * Dry-run (default): execute the seed in a transaction and roll it back.
 * Apply: require both --apply and CONFIRM_REMOTE_DEMO_SEED=YES.
 *
 * DATABASE_URL is read from the environment or backend/.env. It is never logged.
 */
require('dotenv').config();

const { Pool } = require('pg');
const { seed } = require('../src/seed');

async function tableCounts(client) {
  const [users, listings, deals] = await Promise.all([
    client.query('SELECT COUNT(*) AS count FROM users'),
    client.query('SELECT COUNT(*) AS count FROM listings'),
    client.query('SELECT COUNT(*) AS count FROM deals'),
  ]);
  return {
    users: Number(users.rows[0].count),
    listings: Number(listings.rows[0].count),
    deals: Number(deals.rows[0].count),
  };
}

async function runOnlineDemoSeed(pool, { apply = false } = {}) {
  const client = await pool.connect();
  let transactionOpen = false;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    const before = await tableCounts(client);
    // seed() inserts only missing demo IDs and does not update existing rows.
    await seed(client);
    const after = await tableCounts(client);
    if (apply) {
      await client.query('COMMIT');
    } else {
      await client.query('ROLLBACK');
    }
    transactionOpen = false;
    return { apply, before, after };
  } catch (error) {
    if (transactionOpen) await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required. Set it in the environment; do not paste credentials into chat.');
  }
  const apply = process.argv.includes('--apply');
  if (apply && process.env.CONFIRM_REMOTE_DEMO_SEED !== 'YES') {
    throw new Error('Refusing to apply. Set CONFIRM_REMOTE_DEMO_SEED=YES and pass --apply explicitly.');
  }

  let hostname = 'configured database';
  try { hostname = new URL(databaseUrl).hostname; } catch (error) { /* pg will report invalid connection strings */ }
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    const result = await runOnlineDemoSeed(pool, { apply });
    console.log(JSON.stringify({
      mode: apply ? 'applied' : 'dry-run (rolled back)',
      host: hostname,
      ...result,
    }, null, 2));
    if (!apply) console.log('Dry-run only: no demo rows were saved.');
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error(`Online demo seed failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { runOnlineDemoSeed, tableCounts };
