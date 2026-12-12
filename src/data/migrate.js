import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { pool, isDatabaseConfigured, closeDatabase } from "./database.js";

if (!isDatabaseConfigured()) {
  console.error("DATABASE_URL is required to run migrations.");
  process.exitCode = 1;
} else {
  try {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const migration = await readFile(path.join(currentDir, "migrations/001_timetable_versions.sql"), "utf8");
    await pool.query(migration);
    console.log("INSTEP database schema is up to date.");
  } catch (error) {
    console.error("Database migration failed:", error.message);
    process.exitCode = 1;
  } finally {
    await closeDatabase();
  }
}
