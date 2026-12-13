import test from "node:test";
import assert from "node:assert/strict";
import { demoCatalog } from "../src/data/demo-catalog.js";
import { validateAssignment } from "../src/domain/constraints.js";
import { generateSchedule, simulateDisruption } from "../src/domain/scheduler.js";

test("faculty, room and section collisions are hard failures", () => {
  const existing = {
    id: "E-1", day: "Monday", slotId: "P1",
    sectionId: "CSE-A", subjectId: "CS-201", facultyId: "F-01", roomId: "R-101"
  };
  const cases = [
    [{ ...existing, id: "E-2", sectionId: "CSE-B", facultyId: "F-01", roomId: "R-102" }, "FACULTY_CONFLICT"],
    [{ ...existing, id: "E-2", sectionId: "CSE-B", facultyId: "F-03", roomId: "R-101" }, "ROOM_CONFLICT"],
    [{ ...existing, id: "E-2", facultyId: "F-02", subjectId: "CS-202", roomId: "LAB-1" }, "SECTION_CONFLICT"]
  ];
  for (const [candidate, expectedCode] of cases) {
    const result = validateAssignment(candidate, [existing], demoCatalog);
    assert.equal(result.valid, false);
    assert.equal(result.violations[0].code, expectedCode);
  }
});

test("faculty cannot be assigned outside their subject eligibility", () => {
  const candidate = { day: "Monday", slotId: "P1", sectionId: "CSE-A", subjectId: "CS-202", facultyId: "F-01", roomId: "LAB-1" };
  const result = validateAssignment(candidate, [], demoCatalog);
  assert.equal(result.valid, false);
  assert.equal(result.violations[0].code, "FACULTY_NOT_QUALIFIED");
});

test("break slots and undersized rooms are rejected", () => {
  const base = { day: "Monday", sectionId: "CSE-A", subjectId: "CS-201", facultyId: "F-01", roomId: "R-101" };
  assert.equal(validateAssignment({ ...base, slotId: "BREAK" }, [], demoCatalog).violations[0].code, "BREAK_SLOT");
  assert.equal(validateAssignment({ ...base, slotId: "P1", roomId: "R-102" }, [], demoCatalog).violations[0].code, "ROOM_CAPACITY");
});

test("multi-session disruption alternatives retain every timetable session", () => {
  const schedule = generateSchedule(demoCatalog);
  const result = simulateDisruption({
    entries: schedule.entries,
    disruption: { type: "FACULTY_UNAVAILABLE", entityId: "F-01", day: "Monday" },
    catalog: demoCatalog
  });
  for (const alternative of result.alternatives) {
    assert.equal(alternative.entries.length, schedule.entries.length);
    assert.deepEqual(new Set(alternative.entries.map(entry => entry.id)), new Set(schedule.entries.map(entry => entry.id)));
    for (const entry of alternative.entries) {
      const faculty = demoCatalog.faculty.find(item => item.id === entry.facultyId);
      assert.ok(faculty.qualifiedSubjectIds.includes(entry.subjectId));
    }
  }
});

test("slot-scoped campus closure permits another slot on the same day", () => {
  const schedule = generateSchedule(demoCatalog);
  const affected = schedule.entries.find(entry => entry.day === "Monday" && entry.slotId === "P1");
  if (!affected) return;
  const result = simulateDisruption({
    entries: [affected],
    disruption: { type: "CAMPUS_CLOSURE", day: "Monday", slotId: "P1" },
    catalog: demoCatalog
  });
  for (const alternative of result.alternatives) {
    assert.ok(alternative.entries.every(entry => entry.day !== "Monday" || entry.slotId !== "P1"));
  }
});

test("a teaching requirement can override the subject's default room type", () => {
  const catalog = structuredClone(demoCatalog);
  const requirement = catalog.requirements.find(item => item.id === "REQ-1");
  requirement.roomType = "LAB";

  const result = generateSchedule(catalog);
  const sessions = result.entries.filter(entry => entry.id.startsWith("REQ-1-"));
  assert.equal(sessions.length, requirement.sessionsPerWeek);
  assert.ok(sessions.every(entry => entry.roomType === "LAB"));
  assert.ok(sessions.every(entry => catalog.rooms.find(room => room.id === entry.roomId).type === "LAB"));
});

test("faculty availability, workload limits and section blocks are hard constraints", () => {
  const base = { day: "Monday", slotId: "P1", sectionId: "CSE-A", subjectId: "CS-201", facultyId: "F-01", roomId: "R-101" };
  const unavailableCatalog = structuredClone(demoCatalog);
  unavailableCatalog.facultyUnavailableSlots.push({ facultyId: "F-01", day: "Monday", slotId: "P1" });
  assert.equal(validateAssignment(base, [], unavailableCatalog).violations[0].code, "FACULTY_UNAVAILABLE");

  const blockedCatalog = structuredClone(demoCatalog);
  blockedCatalog.sectionBlockedSlots.push({ sectionId: "CSE-A", day: "Monday", slotId: "P1" });
  assert.equal(validateAssignment(base, [], blockedCatalog).violations[0].code, "SECTION_BLOCKED");

  const limitedCatalog = structuredClone(demoCatalog);
  limitedCatalog.faculty[0].maxSessionsPerWeek = 1;
  const existing = { ...base, id: "existing", day: "Tuesday", slotId: "P2" };
  assert.equal(validateAssignment(base, [existing], limitedCatalog).violations[0].code, "FACULTY_WORKLOAD_LIMIT");
});
