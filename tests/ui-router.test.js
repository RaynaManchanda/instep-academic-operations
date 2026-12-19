import test from "node:test";
import assert from "node:assert/strict";
import { normalizePath, parseQuery, matchRoute, stripBase } from "../public/v2/js/core/router.js";
import { routes } from "../public/v2/js/core/routes.js";

test("normalizePath collapses slashes and strips query, hash and trailing slash", () => {
  assert.equal(normalizePath("//a//b/?x=1#h"), "/a/b");
  assert.equal(normalizePath(""), "/");
});
test("parseQuery reads key/value pairs", () => {
  assert.deepEqual(parseQuery("?type=ROOM_UNAVAILABLE&day=Monday"), { type: "ROOM_UNAVAILABLE", day: "Monday" });
});
test("stripBase handles the base itself, children and foreign paths", () => {
  assert.equal(stripBase("/v2", "/v2"), "/");
  assert.equal(stripBase("/v2/timetable", "/v2"), "/timetable");
  assert.equal(stripBase("/v2x/timetable", "/v2"), "/v2x/timetable");
});
test("every module resolves to its own route", () => {
  for (const [path, id] of [["/overview", "overview"], ["/timetable", "timetable"], ["/timetable/versions", "timetable-versions"], ["/scenarios", "scenarios"], ["/resources/rooms", "resources"], ["/availability/sections", "availability"], ["/accounts", "accounts"], ["/sign-in", "sign-in"]]) {
    assert.equal(matchRoute(routes, path)?.route.id, id, path);
  }
});
test("params are decoded and unknown paths do not match", () => {
  assert.deepEqual(matchRoute(routes, "/resources/rooms").params, { type: "rooms" });
  assert.equal(matchRoute(routes, "/nope"), null);
  assert.equal(matchRoute(routes, "/resources/a/b"), null);
});
test("route table is consistent: redirects resolve, views are loadable, nav routes are titled", () => {
  const ids = new Set();
  for (const r of routes) {
    assert.ok(!ids.has(r.id), "duplicate id " + r.id); ids.add(r.id);
    if (r.redirect) { assert.ok(matchRoute(routes, r.redirect), `redirect target for ${r.id}`); continue; }
    assert.equal(typeof r.load, "function", r.id);
    assert.ok(r.title, r.id);
    if (!r.public) assert.ok(Array.isArray(r.roles) && r.roles.length, `${r.id} must declare roles`);
  }
});
