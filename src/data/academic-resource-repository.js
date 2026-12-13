import { pool } from "./database.js";
import { demoCatalog } from "./demo-catalog.js";

const resourceConfig = {
  sections: {
    table: "academic_sections",
    fields: ["id", "name", "size"],
    select: 'id, name, size',
    values: record => [record.id, record.name, record.size]
  },
  faculty: {
    table: "academic_faculty",
    fields: ["id", "name", "maxSessionsPerWeek", "qualifiedSubjectIds"],
    select: 'id, name, max_sessions_per_week AS "maxSessionsPerWeek"',
    values: record => [record.id, record.name, record.maxSessionsPerWeek ?? 18]
  },
  rooms: {
    table: "academic_rooms",
    fields: ["id", "name", "type", "capacity"],
    select: "id, name, type, capacity",
    values: record => [record.id, record.name, record.type, record.capacity]
  },
  subjects: {
    table: "academic_subjects",
    fields: ["id", "name", "roomType"],
    select: "id, name, room_type AS \"roomType\"",
    values: record => [record.id, record.name, record.roomType || null]
  },
  requirements: {
    table: "teaching_requirements",
    fields: ["id", "name", "sectionId", "subjectId", "facultyId", "sessionsPerWeek", "roomType"],
    select: 'id, name, section_id AS "sectionId", subject_id AS "subjectId", faculty_id AS "facultyId", sessions_per_week AS "sessionsPerWeek", room_type AS "roomType"',
    values: record => [record.id, record.name, record.sectionId, record.subjectId, record.facultyId, record.sessionsPerWeek, record.roomType || null]
  }
};

function requireDatabase() {
  if (!pool) {
    const error = new Error("Connect PostgreSQL to manage academic records.");
    error.code = "DATABASE_NOT_CONFIGURED";
    throw error;
  }
}

function configFor(type) {
  const config = resourceConfig[type];
  if (!config) {
    const error = new Error("Choose a supported academic resource type.");
    error.status = 404;
    throw error;
  }
  return config;
}

export async function getAcademicCatalog() {
  if (!pool) return demoCatalog;
  const [sections, facultyRows, rooms, subjects, requirements, qualifications, unavailable, blocked] = await Promise.all([
    pool.query("SELECT id, name, size FROM academic_sections ORDER BY name"),
    pool.query('SELECT id, name, max_sessions_per_week AS "maxSessionsPerWeek" FROM academic_faculty ORDER BY name'),
    pool.query("SELECT id, name, type, capacity FROM academic_rooms ORDER BY name"),
    pool.query('SELECT id, name, room_type AS "roomType" FROM academic_subjects ORDER BY name'),
    pool.query('SELECT id, name, section_id AS "sectionId", subject_id AS "subjectId", faculty_id AS "facultyId", sessions_per_week AS "sessionsPerWeek", room_type AS "roomType" FROM teaching_requirements ORDER BY id'),
    pool.query("SELECT faculty_id, subject_id FROM faculty_subject_qualifications ORDER BY faculty_id, subject_id"),
    pool.query('SELECT faculty_id AS "facultyId", day, slot_id AS "slotId" FROM faculty_unavailable_slots ORDER BY faculty_id, day, slot_id'),
    pool.query('SELECT section_id AS "sectionId", day, slot_id AS "slotId", reason FROM section_blocked_slots ORDER BY section_id, day, slot_id')
  ]);
  const qualifiedByFaculty = new Map();
  for (const row of qualifications.rows) {
    const subjects = qualifiedByFaculty.get(row.faculty_id) || [];
    subjects.push(row.subject_id);
    qualifiedByFaculty.set(row.faculty_id, subjects);
  }
  return {
    slots: demoCatalog.slots,
    sections: sections.rows,
    faculty: facultyRows.rows.map(item => ({ ...item, qualifiedSubjectIds: qualifiedByFaculty.get(item.id) || [] })),
    facultyUnavailableSlots: unavailable.rows,
    sectionBlockedSlots: blocked.rows,
    rooms: rooms.rows,
    subjects: subjects.rows,
    requirements: requirements.rows
  };
}

export async function listAcademicResources(type) {
  requireDatabase();
  const config = configFor(type);
  if (type === "faculty") {
    const catalog = await getAcademicCatalog();
    return catalog.faculty;
  }
  const result = await pool.query(`SELECT ${config.select} FROM ${config.table} ORDER BY name NULLS LAST, id`);
  return result.rows;
}

export async function saveAcademicResource(type, record, existingId = null) {
  requireDatabase();
  const config = configFor(type);
  const missing = config.fields.filter(field => record[field] === undefined);
  if (missing.length) {
    const error = new Error(`Missing required fields: ${missing.join(", ")}.`);
    error.status = 400;
    throw error;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (existingId) {
      if (type === "faculty") {
        await client.query("UPDATE academic_faculty SET id = $1, name = $2, max_sessions_per_week = $3 WHERE id = $4", [record.id, record.name, record.maxSessionsPerWeek ?? 18, existingId]);
        await client.query("DELETE FROM faculty_subject_qualifications WHERE faculty_id = $1", [record.id]);
        for (const subjectId of record.qualifiedSubjectIds) {
          await client.query("INSERT INTO faculty_subject_qualifications (faculty_id, subject_id) VALUES ($1, $2)", [record.id, subjectId]);
        }
      } else {
        const values = config.values(record);
        const assignments = config.fields.slice(1).map((field, index) => {
          const column = field.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
          return `${column} = $${index + 2}`;
        });
        await client.query(`UPDATE ${config.table} SET ${assignments.join(", ")} WHERE id = $1`, [existingId, ...values.slice(1)]);
      }
    } else if (type === "faculty") {
      await client.query("INSERT INTO academic_faculty (id, name, max_sessions_per_week) VALUES ($1, $2, $3)", [record.id, record.name, record.maxSessionsPerWeek ?? 18]);
      for (const subjectId of record.qualifiedSubjectIds) {
        await client.query("INSERT INTO faculty_subject_qualifications (faculty_id, subject_id) VALUES ($1, $2)", [record.id, subjectId]);
      }
    } else {
      const values = config.values(record);
      const columns = config.fields.map(field => field.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`));
      const placeholders = values.map((_, index) => `$${index + 1}`);
      await client.query(`INSERT INTO ${config.table} (${columns.join(", ")}) VALUES (${placeholders.join(", ")})`, values);
    }
    await client.query("COMMIT");
    return record;
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") {
      error.status = 409;
      error.message = "That ID is already in use.";
    } else if (error.code === "23503") {
      error.status = 409;
      error.message = "This record is referenced by another academic record.";
    } else if (error.code === "23514" || error.code === "22P02") {
      error.status = 400;
      error.message = "One or more values are outside the allowed range.";
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function deleteAcademicResource(type, id) {
  requireDatabase();
  const config = configFor(type);
  const result = await pool.query(`DELETE FROM ${config.table} WHERE id = $1 RETURNING id`, [id]);
  return result.rowCount > 0;
}

export async function importAcademicResources(type, records) {
  requireDatabase();
  const supported = new Set(["sections", "faculty", "rooms", "subjects", "requirements"]);
  if (!supported.has(type)) {
    const error = new Error("Choose a supported academic resource type.");
    error.status = 404;
    throw error;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const record of records) {
      if (type === "sections") {
        await client.query("INSERT INTO academic_sections (id, name, size) VALUES ($1, $2, $3)", [record.id, record.name, record.size]);
      } else if (type === "faculty") {
        await client.query("INSERT INTO academic_faculty (id, name, max_sessions_per_week) VALUES ($1, $2, $3)", [record.id, record.name, record.maxSessionsPerWeek]);
        for (const subjectId of record.qualifiedSubjectIds) {
          await client.query("INSERT INTO faculty_subject_qualifications (faculty_id, subject_id) VALUES ($1, $2)", [record.id, subjectId]);
        }
      } else if (type === "rooms") {
        await client.query("INSERT INTO academic_rooms (id, name, type, capacity) VALUES ($1, $2, $3, $4)", [record.id, record.name, record.type, record.capacity]);
      } else if (type === "subjects") {
        await client.query("INSERT INTO academic_subjects (id, name, room_type) VALUES ($1, $2, $3)", [record.id, record.name, record.roomType]);
      } else {
        await client.query(
          "INSERT INTO teaching_requirements (id, name, section_id, subject_id, faculty_id, sessions_per_week, room_type) VALUES ($1, $2, $3, $4, $5, $6, $7)",
          [record.id, record.name, record.sectionId, record.subjectId, record.facultyId, record.sessionsPerWeek, record.roomType]
        );
      }
    }
    await client.query("COMMIT");
    return records.length;
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") {
      error.status = 409;
      error.message = "An imported ID or faculty qualification already exists. No records were imported.";
    } else if (error.code === "23503") {
      error.status = 400;
      error.message = "An imported relationship references a record that does not exist. No records were imported.";
    } else if (error.code === "23514" || error.code === "22P02") {
      error.status = 400;
      error.message = "An imported value is outside the allowed range. No records were imported.";
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function replaceFacultyUnavailableSlots(facultyId, slots) {
  requireDatabase();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM faculty_unavailable_slots WHERE faculty_id = $1", [facultyId]);
    for (const item of slots) {
      await client.query(
        "INSERT INTO faculty_unavailable_slots (faculty_id, day, slot_id) VALUES ($1, $2, $3)",
        [facultyId, item.day, item.slotId]
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function replaceSectionBlockedSlots(sectionId, slots) {
  requireDatabase();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM section_blocked_slots WHERE section_id = $1", [sectionId]);
    for (const item of slots) {
      await client.query(
        "INSERT INTO section_blocked_slots (section_id, day, slot_id, reason) VALUES ($1, $2, $3, $4)",
        [sectionId, item.day, item.slotId, item.reason || null]
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
