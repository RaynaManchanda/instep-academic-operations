import test, { before, after } from "node:test";
import assert from "node:assert/strict";
process.env.NODE_ENV = "test";
process.env.SESSION_SECRET ||= "test-session-secret-that-is-at-least-32-chars";
const { pool, isDatabaseConfigured } = await import("../src/data/database.js");

if (!isDatabaseConfigured()) {
  test("v2 routing and permissions (set DATABASE_URL to run)", { skip: "DATABASE_URL is not configured" }, () => {});
} else {
  const { default: app } = await import("../src/server.js");
  const { hashPassword } = await import("../src/auth/passwords.js");
  const { createUser } = await import("../src/auth/user-repository.js");
  const PASSWORD = "Routing-Test-2026!";
  const emails = ["spa-admin@example.test", "spa-faculty@example.test"];
  let server, base, admin, faculty;

  async function login(email) {
    const res = await fetch(base + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: PASSWORD }) });
    assert.equal(res.status, 200);
    const cookie = res.headers.get("set-cookie").split(";")[0];
    const { csrfToken } = await res.json();
    const call = (url, opts = {}) => fetch(base + url, { ...opts, headers: { cookie, "content-type": "application/json", "x-csrf-token": csrfToken, ...opts.headers } });
    return { call };
  }

  before(async () => {
    await pool.query("DELETE FROM app_users WHERE email = ANY($1)", [emails]);
    const passwordHash = await hashPassword(PASSWORD);
    await createUser({ email: emails[0], displayName: "SPA Admin", passwordHash, role: "ADMIN" });
    await createUser({ email: emails[1], displayName: "SPA Faculty", passwordHash, role: "FACULTY", facultyId: "F-01" });
    await new Promise(resolve => { server = app.listen(0, resolve); });
    base = "http://127.0.0.1:" + server.address().port;
    admin = await login(emails[0]); faculty = await login(emails[1]);
  });
  after(async () => {
    await pool.query("DELETE FROM app_users WHERE email = ANY($1)", [emails]);
    await new Promise(resolve => server.close(resolve));
    await pool.end();
  });

  test("deep links under /v2 return the app shell without authentication", async () => {
    for (const p of ["/v2/", "/v2/overview", "/v2/resources/rooms", "/v2/availability/faculty", "/v2/definitely/not/a/page"]) {
      const res = await fetch(base + p);
      assert.equal(res.status, 200, p);
      assert.match(await res.text(), /<div id="root">/, p);
    }
  });
  test("static assets are served and missing assets are a real 404", async () => {
    assert.equal((await fetch(base + "/v2/css/tokens.css")).status, 200);
    assert.equal((await fetch(base + "/v2/assets/icons.svg")).status, 200);
    assert.equal((await fetch(base + "/v2/js/nope.js")).status, 404);
  });
  test("the API is unaffected by the SPA fallback", async () => {
    assert.equal((await fetch(base + "/api/catalog")).status, 401);
    assert.equal((await fetch(base + "/api/health")).status, 200);
  });
  test("scenario simulation is admin-only", async () => {
    const body = JSON.stringify({ disruption: { type: "CAMPUS_CLOSURE", day: "Monday" }, entries: [] });
    assert.equal((await faculty.call("/api/scenarios/simulate", { method: "POST", body })).status, 403);
    const res = await admin.call("/api/scenarios/simulate", { method: "POST", body });
    assert.notEqual(res.status, 403);
  });
  test("faculty cannot reach admin APIs", async () => {
    for (const [method, url] of [["GET", "/api/auth/users"], ["POST", "/api/schedule/generate"], ["PUT", "/api/availability/faculty/F-01"], ["POST", "/api/catalog/rooms/import/preview"]]) {
      assert.equal((await faculty.call(url, { method, body: method === "GET" ? undefined : "{}" })).status, 403, url);
    }
  });
  test("faculty catalogue omits other people's constraints; admin gets everything", async () => {
    const f = await (await faculty.call("/api/catalog")).json();
    assert.deepEqual(f.facultyUnavailableSlots, []);
    assert.ok(f.requirements.every(r => r.facultyId === "F-01"));
    assert.deepEqual(Object.keys(f.faculty.find(x => x.id === "F-02")).sort(), ["id", "name"]);
    const a = await (await admin.call("/api/catalog")).json();
    assert.ok(a.requirements.length >= f.requirements.length);
    assert.ok(a.faculty.find(x => x.id === "F-02").qualifiedSubjectIds);
    const list = await (await faculty.call("/api/catalog/faculty")).json();
    assert.deepEqual(Object.keys(list.items.find(x => x.id === "F-02")).sort(), ["id", "name"]);
  });
}
