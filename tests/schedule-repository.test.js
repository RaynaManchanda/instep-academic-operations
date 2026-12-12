import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { pool, isDatabaseConfigured } from "../src/data/database.js";
import { createSchedule, addScheduleVersion, getSchedule, listSchedules, restoreScheduleVersion } from "../src/data/schedule-repository.js";
import { generateSchedule } from "../src/domain/scheduler.js";
import { demoCatalog } from "../src/data/demo-catalog.js";

const enabled = isDatabaseConfigured();
const currentDir = path.dirname(fileURLToPath(import.meta.url));

if (!enabled) {
  test("PostgreSQL persistence integration (set DATABASE_URL to run)", { skip: "DATABASE_URL is not configured" }, () => {});
} else {
  before(async () => {
    const migration = await readFile(path.join(currentDir, "../src/data/migrations/001_timetable_versions.sql"), "utf8");
    await pool.query(migration);
    await pool.query("TRUNCATE schedule_audit_events, timetable_versions, timetable_schedules CASCADE");
  });

  after(async () => {
    await pool.end();
  });

  test("creates, versions, lists and restores a timetable without overwriting history", async () => {
    const entries = generateSchedule(demoCatalog).entries;
    const created = await createSchedule({
      name: "Integration test timetable",
      entries,
      metrics: { scheduled: entries.length }
    });

    assert.equal(created.latestVersion, 1);
    assert.ok(created.id);

    const updated = await addScheduleVersion(created.id, {
      entries,
      metrics: { scheduled: entries.length },
      changeNote: "Reviewed version"
    });
    assert.equal(updated.version, 2);

    const beforeRestore = await getSchedule(created.id);
    assert.equal(beforeRestore.versions.length, 2);
    assert.equal(beforeRestore.audit.length, 2);
    assert.equal(beforeRestore.versions[0].version, 2);

    const restored = await restoreScheduleVersion(created.id, beforeRestore.versions[1].id);
    assert.equal(restored.version, 3);

    const afterRestore = await getSchedule(created.id);
    assert.equal(afterRestore.versions.length, 3);
    assert.equal(afterRestore.versions[0].version, 3);
    assert.match(afterRestore.versions[0].changeNote, /restored from version 1/i);

    const listed = await listSchedules();
    assert.equal(listed.length, 1);
    assert.equal(listed[0].latestVersion, 3);
  });
}
