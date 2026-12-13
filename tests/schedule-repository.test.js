import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { pool, isDatabaseConfigured } from "../src/data/database.js";
import { createSchedule, addScheduleVersion, getSchedule, listSchedules, restoreScheduleVersion } from "../src/data/schedule-repository.js";
import { generateSchedule } from "../src/domain/scheduler.js";
import { demoCatalog } from "../src/data/demo-catalog.js";
import { getAcademicCatalog, listAcademicResources, saveAcademicResource, deleteAcademicResource } from "../src/data/academic-resource-repository.js";

const enabled = isDatabaseConfigured();
const currentDir = path.dirname(fileURLToPath(import.meta.url));

if (!enabled) {
  test("PostgreSQL persistence integration (set DATABASE_URL to run)", { skip: "DATABASE_URL is not configured" }, () => {});
} else {
  before(async () => {
    const migrationDir = path.join(currentDir, "../src/data/migrations");
    const migrations = (await readdir(migrationDir)).filter(file => file.endsWith(".sql")).sort();
    for (const file of migrations) {
      await pool.query(await readFile(path.join(migrationDir, file), "utf8"));
    }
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

    const assignedFacultyId = entries[0].facultyId;
    const facultySchedules = await listSchedules({ facultyId: assignedFacultyId });
    assert.equal(facultySchedules.length, 1);
    const facultyView = await getSchedule(created.id, { facultyId: assignedFacultyId });
    assert.ok(facultyView.versions[0].entries.length > 0);
    assert.ok(facultyView.versions.every(version => version.entries.every(entry => entry.facultyId === assignedFacultyId)));
    assert.deepEqual(facultyView.audit, []);
    assert.equal((await listSchedules({ facultyId: "NO-SUCH-FACULTY" })).length, 0);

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

  test("academic records can be created, edited and removed with their relationships", async () => {
    const subject = { id: "TST-SUB", name: "Test Systems", roomType: "CLASSROOM" };
    const faculty = { id: "TST-FAC", name: "Test Faculty", maxSessionsPerWeek: 18, qualifiedSubjectIds: [subject.id] };
    const section = { id: "TST-SEC", name: "Test Section", size: 24 };
    const requirement = {
      id: "TST-REQ",
      name: "Test Systems · Test Section",
      sectionId: section.id,
      subjectId: subject.id,
      facultyId: faculty.id,
      sessionsPerWeek: 2,
      roomType: "CLASSROOM"
    };

    await saveAcademicResource("subjects", subject);
    await saveAcademicResource("faculty", faculty);
    await saveAcademicResource("sections", section);
    await saveAcademicResource("requirements", requirement);

    let catalog = await getAcademicCatalog();
    assert.ok(catalog.subjects.some(item => item.id === subject.id));
    assert.ok(catalog.faculty.find(item => item.id === faculty.id).qualifiedSubjectIds.includes(subject.id));
    assert.ok(catalog.requirements.some(item => item.id === requirement.id));

    const updatedSection = { ...section, size: 28 };
    await saveAcademicResource("sections", updatedSection, section.id);
    catalog = await getAcademicCatalog();
    assert.equal(catalog.sections.find(item => item.id === section.id).size, 28);

    assert.equal((await listAcademicResources("requirements")).some(item => item.id === requirement.id), true);
    await assert.rejects(() => deleteAcademicResource("sections", section.id), { code: "23503" });

    await deleteAcademicResource("requirements", requirement.id);
    await deleteAcademicResource("sections", section.id);
    await deleteAcademicResource("faculty", faculty.id);
    await deleteAcademicResource("subjects", subject.id);

    catalog = await getAcademicCatalog();
    assert.equal(catalog.sections.some(item => item.id === section.id), false);
    assert.equal(catalog.subjects.some(item => item.id === subject.id), false);
  });
}
