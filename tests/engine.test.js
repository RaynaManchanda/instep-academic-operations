import test from "node:test";
import assert from "node:assert/strict";
import { demoCatalog } from "../src/data/demo-catalog.js";
import { generateSchedule, simulateDisruption } from "../src/domain/scheduler.js";
import { validateAssignment } from "../src/domain/constraints.js";

test("scheduler places all demo sessions without hard conflicts", () => {
  const result = generateSchedule(demoCatalog);
  assert.equal(result.status, "FEASIBLE");
  assert.equal(result.unscheduled.length, 0);
  for (let i = 0; i < result.entries.length; i++) {
    const entry = result.entries[i];
    assert.equal(validateAssignment(entry, result.entries.filter(item => item.id !== entry.id), demoCatalog).valid, true);
  }
});

test("faculty absence simulation preserves the source timetable", () => {
  const schedule = generateSchedule(demoCatalog);
  const before = structuredClone(schedule.entries);
  const result = simulateDisruption({
    entries: schedule.entries,
    disruption: { type: "FACULTY_UNAVAILABLE", entityId: "F-01", day: "Monday" },
    catalog: demoCatalog
  });
  assert.notEqual(result.status, "NO_IMPACT");
  assert.deepEqual(schedule.entries, before);
  for (const option of result.alternatives) {
    assert.equal(option.entries.length, schedule.entries.length);
  }
});

test("unknown resources are rejected", () => {
  const result = validateAssignment({ day: "Monday", slotId: "P1", sectionId: "missing", facultyId: "F-01", roomId: "R-101", subjectId: "CS-201" }, [], demoCatalog);
  assert.equal(result.valid, false);
  assert.equal(result.violations[0].code, "UNKNOWN_RESOURCE");
});
