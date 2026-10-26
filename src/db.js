const { Pool } = require('pg');
const ssl = process.env.DATABASE_SSL === 'false' ? false
  : (process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false);
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl, max: 10 });
const q = (text, params) => pool.query(text, params);
async function tx(fn) {
  const c = await pool.connect();
  try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; }
  catch (e) { try { await c.query('ROLLBACK'); } catch {} throw e; }
  finally { c.release(); }
}
module.exports = { pool, q, tx };
