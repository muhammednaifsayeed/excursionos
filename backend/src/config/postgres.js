const { Pool } = require('pg');
const config = require('./index');
const logger = require('../utils/logger');

const pool = new Pool({
  connectionString: config.postgres.connectionString,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  logger.error('Unexpected PostgreSQL pool error', { error: err.message });
});

async function connectPostgres() {
  const client = await pool.connect();
  try {
    await client.query('SELECT 1');
    logger.info('PostgreSQL 16 connected');
  } finally {
    client.release();
  }
}

async function query(text, params) {
  return pool.query(text, params);
}

/**
 * Executes a callback inside an ACID PostgreSQL transaction.
 */
async function withTransaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function checkPostgresHealth() {
  const start = Date.now();
  await pool.query('SELECT 1');
  return { status: 'up', latencyMs: Date.now() - start };
}

async function closePostgres() {
  await pool.end();
  logger.info('PostgreSQL pool closed');
}

module.exports = {
  pool,
  query,
  withTransaction,
  connectPostgres,
  checkPostgresHealth,
  closePostgres,
};
