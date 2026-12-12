import "dotenv/config";
import pg from "pg";

const { Pool } = pg;

export const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.DB_POOL_SIZE || 10),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      ...(process.env.DB_SSL === "true" ? { ssl: { rejectUnauthorized: false } } : {})
    })
  : null;

export function isDatabaseConfigured() {
  return Boolean(pool);
}

export async function checkDatabaseConnection() {
  if (!pool) return { configured: false, connected: false };
  await pool.query("SELECT 1");
  return { configured: true, connected: true };
}

export async function closeDatabase() {
  if (pool) await pool.end();
}
