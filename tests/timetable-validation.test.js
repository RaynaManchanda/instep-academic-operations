import test from "node:test";
import assert from "node:assert/strict";
import { validateTimetableEntries } from "../src/domain/timetable-validation.js";
import { demoCatalog } from "../src/data/demo-catalog.js";
import { generateSchedule } from "../src/domain/scheduler.js";

test("accepts a generated timetable", () => {
  const schedule = generateSchedule(demoCatalog);
  assert.equal(validateTimetableEntries(schedule.entries, demoCatalog).valid, true);
});

test("rejects an empty timetable", () => {
  const result = validateTimetableEntries([], demoCatalog);
  assert.equal(result.valid, false);
  assert.match(result.error, /at least one session/i);
});

test("rejects duplicate session IDs", () => {
  const entries = generateSchedule(demoCatalog).entries;
  const result = validateTimetableEntries([entries[0], { ...entries[1], id: entries[0].id }], demoCatalog);
  assert.equal(result.valid, false);
  assert.match(result.error, /duplicate/i);
});

test("rejects a session assigned to an unqualified faculty member", () => {
  const entries = generateSchedule(demoCatalog).entries;
  const unqualifiedFaculty = demoCatalog.faculty.find(item => !item.qualifiedSubjectIds.includes(entries[0].subjectId));\n  const invalid = { ...entries[0], facultyId: unqualifiedFaculty.id };
  const result = validateTimetableEntries([invalid], demoCatalog);
  assert.equal(result.valid, false);
  assert.match(result.error, /not assigned to teach/i);
});

test("rejects conflicting timetable entries", () => {
  const entries = generateSchedule(demoCatalog).entries;
  const first = entries[0];
  const conflicting = {
    ...first,
    id: "CONFLICT-1",
    subjectId: "CS-201",
    facultyId: "F-01",
    roomId: "R-101"
  };
  const result = validateTimetableEntries([first, conflicting], demoCatalog);
  assert.equal(result.valid, false);
  assert.match(result.error, /already scheduled/i);
});
