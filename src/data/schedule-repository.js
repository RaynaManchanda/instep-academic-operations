import { pool } from "./database.js";

function requireDatabase() {
  if (!pool) {
    const error = new Error("Timetable storage is not configured. Add DATABASE_URL and run npm run db:migrate.");
    error.code = "DATABASE_NOT_CONFIGURED";
    throw error;
  }
}

export async function listSchedules({ facultyId = null } = {}) {
  requireDatabase();
  const result = await pool.query(`
    SELECT
      schedule.id,
      schedule.name,
      schedule.created_at AS "createdAt",
      schedule.updated_at AS "updatedAt",
      latest.id AS "latestVersionId",
      latest.version_number AS "latestVersion",
      latest.created_at AS "latestVersionAt",
      latest.metrics
    FROM timetable_schedules AS schedule
    LEFT JOIN LATERAL (
      SELECT id, version_number, created_at, metrics
      FROM timetable_versions
      WHERE schedule_id = schedule.id
      ORDER BY version_number DESC
      LIMIT 1
    ) AS latest ON TRUE
    WHERE ($1::text IS NULL OR EXISTS (
      SELECT 1 FROM timetable_versions AS faculty_version,
           LATERAL jsonb_array_elements(faculty_version.entries) AS entries(entry)
      WHERE faculty_version.schedule_id = schedule.id AND entry->>'facultyId' = $1
    ))
    ORDER BY schedule.updated_at DESC
  `, [facultyId]);
  return result.rows;
}

export async function createSchedule({ name, entries, metrics = {}, changeNote = "Initial timetable saved" }) {
  requireDatabase();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const scheduleResult = await client.query(
      "INSERT INTO timetable_schedules (name) VALUES ($1) RETURNING id, name, created_at AS \"createdAt\"",
      [name]
    );
    const schedule = scheduleResult.rows[0];
    const version = await insertVersion(client, schedule.id, 1, entries, metrics, changeNote);
    await client.query(
      "INSERT INTO schedule_audit_events (schedule_id, version_id, event_type, details) VALUES ($1, $2, $3, $4::jsonb)",
      [schedule.id, version.id, "SCHEDULE_CREATED", JSON.stringify({ versionNumber: 1, note: changeNote })]
    );
    await client.query("COMMIT");
    return { ...schedule, latestVersion: 1, versionId: version.id, entries, metrics };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function addScheduleVersion(scheduleId, { entries, metrics = {}, changeNote = "Timetable updated" }) {
  requireDatabase();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const scheduleResult = await client.query(
      "SELECT id FROM timetable_schedules WHERE id = $1 FOR UPDATE",
      [scheduleId]
    );
    if (!scheduleResult.rowCount) {
      await client.query("ROLLBACK");
      return null;
    }
    const current = await client.query(
      "SELECT COALESCE(MAX(version_number), 0) AS version FROM timetable_versions WHERE schedule_id = $1",
      [scheduleId]
    );
    const nextVersion = Number(current.rows[0].version) + 1;
    const version = await insertVersion(client, scheduleId, nextVersion, entries, metrics, changeNote);
    await client.query(
      "UPDATE timetable_schedules SET updated_at = NOW() WHERE id = $1",
      [scheduleId]
    );
    await client.query(
      "INSERT INTO schedule_audit_events (schedule_id, version_id, event_type, details) VALUES ($1, $2, $3, $4::jsonb)",
      [scheduleId, version.id, "VERSION_CREATED", JSON.stringify({ versionNumber: nextVersion, note: changeNote })]
    );
    await client.query("COMMIT");
    return { id: scheduleId, versionId: version.id, version: nextVersion, entries, metrics, changeNote };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getSchedule(scheduleId, { facultyId = null } = {}) {
  requireDatabase();
  const scheduleResult = await pool.query(
    "SELECT id, name, created_at AS \"createdAt\", updated_at AS \"updatedAt\" FROM timetable_schedules WHERE id = $1",
    [scheduleId]
  );
  if (!scheduleResult.rowCount) return null;
  const versions = await pool.query(
    `SELECT id, version_number AS "version", entries, metrics, change_note AS "changeNote", created_at AS "createdAt"
     FROM timetable_versions WHERE schedule_id = $1 ORDER BY version_number DESC`,
    [scheduleId]
  );
  const audit = await pool.query(
    `SELECT id, event_type AS "eventType", details, created_at AS "createdAt"
     FROM schedule_audit_events WHERE schedule_id = $1 ORDER BY created_at DESC LIMIT 20`,
    [scheduleId]
  );
  const visibleVersions = facultyId ? versions.rows.map(version => ({ ...version, entries: version.entries.filter(entry => entry.facultyId === facultyId) })) : versions.rows;
  return { ...scheduleResult.rows[0], versions: visibleVersions, audit: facultyId ? [] : audit.rows };
}

export async function restoreScheduleVersion(scheduleId, versionId) {
  requireDatabase();
  const source = await pool.query(
    "SELECT entries, metrics, version_number FROM timetable_versions WHERE id = $1 AND schedule_id = $2",
    [versionId, scheduleId]
  );
  if (!source.rowCount) return null;
  return addScheduleVersion(scheduleId, {
    entries: source.rows[0].entries,
    metrics: source.rows[0].metrics,
    changeNote: `Restored from version ${source.rows[0].version_number}`
  });
}

async function insertVersion(client, scheduleId, versionNumber, entries, metrics, changeNote) {
  const result = await client.query(
    `INSERT INTO timetable_versions (schedule_id, version_number, entries, metrics, change_note)
     VALUES ($1, $2, $3::jsonb, $4::jsonb, $5)
     RETURNING id, version_number AS "version"`,
    [scheduleId, versionNumber, JSON.stringify(entries), JSON.stringify(metrics), changeNote]
  );
  return result.rows[0];
}
