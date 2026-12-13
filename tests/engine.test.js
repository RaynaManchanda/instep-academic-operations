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
  const affectedSession = schedule.entries.find(entry => entry.facultyId === "F-01");
  assert.ok(affectedSession, "demo timetable should include a session taught by F-01");
  const result = simulateDisruption({
    entries: schedule.entries,
    disruption: { type: "FACULTY_UNAVAILABLE", entityId: "F-01", day: affectedSession.day },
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

test("scheduler balances section sessions across instructional days", () => {
  const result = generateSchedule(demoCatalog);
  for (const section of demoCatalog.sections) {
    const dailyLoads = Object.values(result.metrics.sectionDayDistribution[section.id] || {});
    assert.ok(Math.max(...dailyLoads) <= 1);
  }
  assert.equal(result.metrics.studentGaps, 0);
});

test("scheduler keeps unavoidable repeated daily sessions adjacent", () => {
  const catalog = structuredClone(demoCatalog);
  catalog.requirements = [{
    id: "REQ-HEAVY",
    sectionId: "CSE-A",
    subjectId: "CS-201",
    facultyId: "F-01",
    sessionsPerWeek: 6
  }];
  const result = generateSchedule(catalog);
  assert.equal(result.entries.length, 6);
  assert.equal(result.unscheduled.length, 0);
  assert.equal(result.metrics.studentGaps, 0);
  const dailyLoads = Object.values(result.metrics.sectionDayDistribution["CSE-A"]);
  assert.deepEqual(dailyLoads.sort((a, b) => b - a), [2, 1, 1, 1, 1]);
});


test("faculty absence alternatives preserve every session and all hard constraints", () => {
  const schedule = generateSchedule(demoCatalog);
  const affectedSession = schedule.entries.find(entry => entry.facultyId === "F-01");
  const result = simulateDisruption({
    entries: schedule.entries,
    disruption: {
      type: "FACULTY_UNAVAILABLE",
      entityId: "F-01",
      day: affectedSession.day,
      slotId: affectedSession.slotId
    },
    catalog: demoCatalog
  });

  assert.equal(result.status, "ALTERNATIVES_FOUND");
  assert.ok(result.alternatives.length > 0);
  for (const alternative of result.alternatives) {
    assert.equal(alternative.entries.length, schedule.entries.length);
    assert.ok(!alternative.entries.some(entry =>
      entry.facultyId === "F-01" &&
      entry.day === affectedSession.day &&
      entry.slotId === affectedSession.slotId
    ));
    for (const entry of alternative.entries) {
      assert.equal(
        validateAssignment(entry, alternative.entries.filter(item => item.id !== entry.id), demoCatalog).valid,
        true
      );
    }
  }
});

test("room unavailability alternatives retain all sessions in valid rooms", () => {
  const catalog = structuredClone(demoCatalog);
  // Give the second classroom enough capacity to be a genuine replacement
  // for sessions from the larger demo section.
  catalog.rooms.find(room => room.id === "R-102").capacity = 60;
  const schedule = generateSchedule(catalog);
  const affectedSession = schedule.entries.find(entry => entry.roomId === "R-101");
  assert.ok(affectedSession, "demo timetable should use R-101");
  const result = simulateDisruption({
    entries: schedule.entries,
    disruption: {
      type: "ROOM_UNAVAILABLE",
      entityId: "R-101",
      day: affectedSession.day,
      slotId: affectedSession.slotId
    },
    catalog
  });

  assert.equal(result.status, "ALTERNATIVES_FOUND");
  assert.ok(result.alternatives.length > 0);
  for (const alternative of result.alternatives) {
    assert.equal(alternative.entries.length, schedule.entries.length);
    assert.ok(!alternative.entries.some(entry =>
      entry.roomId === "R-101" &&
      entry.day === affectedSession.day &&
      entry.slotId === affectedSession.slotId
    ));
    for (const entry of alternative.entries) {
      assert.equal(
        validateAssignment(entry, alternative.entries.filter(item => item.id !== entry.id), catalog).valid,
        true
      );
    }
  }
});
