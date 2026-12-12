import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFile, readdir } from "node:fs/promises";
import { pool, isDatabaseConfigured, closeDatabase } from "./database.js";

if (!isDatabaseConfigured()) {
  console.error("DATABASE_URL is required to run migrations.");
  process.exitCode = 1;
} else {
  try {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const migrationDir = path.join(currentDir, "migrations");
    const files = (await readdir(migrationDir)).filter(file => file.endsWith(".sql")).sort();
    for (const file of files) {
      const sql = await readFile(path.join(migrationDir, file), "utf8");
      await pool.query(sql);
      console.log(`Applied ${file}`);
    }
    console.log("INSTEP database schema is up to date.");
  } catch (error) {
    console.error("Database migration failed:", error.message);
    process.exitCode = 1;
  } finally {
    await closeDatabase();
  }
}
