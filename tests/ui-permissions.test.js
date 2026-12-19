import test from "node:test";
import assert from "node:assert/strict";
import { canAccess } from "../public/v2/js/core/permissions.js";
import { routes, navFor } from "../public/v2/js/core/routes.js";

const admin = { role: "ADMIN" }, faculty = { role: "FACULTY", facultyId: "F-01" };
const byId = id => routes.find(r => r.id === id);

test("anonymous users can only reach public routes", () => {
  for (const r of routes.filter(r => !r.redirect)) assert.equal(canAccess(r, null), Boolean(r.public), r.id);
});
test("faculty can reach Overview, Timetable and Resources only", () => {
  for (const id of ["overview", "timetable", "resources"]) assert.equal(canAccess(byId(id), faculty), true, id);
  for (const id of ["scenarios", "availability", "accounts", "timetable-versions"]) assert.equal(canAccess(byId(id), faculty), false, id);
});
test("administrators can reach every module", () => {
  for (const r of routes.filter(r => !r.redirect)) assert.equal(canAccess(r, admin), true, r.id);
});
test("navigation is filtered by role, not just hidden", () => {
  assert.deepEqual(navFor(faculty).map(r => r.id), ["overview", "timetable", "resources"]);
  assert.deepEqual(navFor(admin).map(r => r.id), ["overview", "timetable", "scenarios", "resources", "availability", "accounts"]);
});
