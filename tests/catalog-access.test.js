import test from "node:test";
import assert from "node:assert/strict";
import { demoCatalog } from "../src/data/demo-catalog.js";
import { catalogForUser, resourceListForUser } from "../src/auth/catalog-access.js";

const faculty = { role: "FACULTY", facultyId: "F-01" };
const cat = { ...structuredClone(demoCatalog), facultyUnavailableSlots: [{ facultyId: "F-02", day: "Monday", slotId: "P1" }], sectionBlockedSlots: [{ sectionId: "CSE-A", day: "Monday", slotId: "P2" }] };

test("admins receive the full catalogue", () => { assert.equal(catalogForUser(cat, { role: "ADMIN" }), cat); });
test("faculty do not receive availability data", () => {
  const out = catalogForUser(cat, faculty);
  assert.deepEqual(out.facultyUnavailableSlots, []); assert.deepEqual(out.sectionBlockedSlots, []);
});
test("faculty only see their own teaching requirements", () => {
  const out = catalogForUser(cat, faculty);
  assert.ok(out.requirements.length > 0 && out.requirements.every(r => r.facultyId === "F-01"));
});
test("faculty see only names for colleagues, but their own full record", () => {
  const out = catalogForUser(cat, faculty);
  assert.deepEqual(Object.keys(out.faculty.find(f => f.id === "F-02")).sort(), ["id", "name"]);
  assert.ok(out.faculty.find(f => f.id === "F-01").maxSessionsPerWeek);
});
test("resource lists are scoped the same way", () => {
  assert.ok(resourceListForUser("requirements", cat.requirements, faculty).every(r => r.facultyId === "F-01"));
  assert.equal(resourceListForUser("rooms", cat.rooms, faculty).length, cat.rooms.length);
});
