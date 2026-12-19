// Smoke harness: runs the real v2 modules in jsdom against a live INSTEP server.
// Optional UI smoke test. Runs the real v2 modules in jsdom against a live app and database.
//   npm install --no-save jsdom
//   DATABASE_URL=postgresql://... node scripts/ui-smoke/harness.mjs ADMIN     (then FACULTY)
// WARNING: resets schedules, availability and non-seed sections in the target database. Use a test database.
import { JSDOM } from "jsdom";
const REPO = new URL("../..", import.meta.url).pathname.replace(/\/$/, "");
process.env.NODE_ENV = "test";
process.env.SESSION_SECRET = "smoke-test-session-secret-0123456789abcdef";
const role = process.argv[2] || "ADMIN";

const { pool } = await import(`${REPO}/src/data/database.js`);
const { default: app } = await import(`${REPO}/src/server.js`);
const { hashPassword } = await import(`${REPO}/src/auth/passwords.js`);
const { createUser } = await import(`${REPO}/src/auth/user-repository.js`);
const PASSWORD = "Smoke-Test-2026!";
const email = role === "ADMIN" ? "smoke-admin@example.test" : "smoke-fac@example.test";
await pool.query("TRUNCATE schedule_audit_events, timetable_versions, timetable_schedules CASCADE");
await pool.query("DELETE FROM section_blocked_slots"); await pool.query("DELETE FROM faculty_unavailable_slots");
await pool.query("DELETE FROM teaching_requirements WHERE id NOT LIKE 'REQ-%'"); await pool.query("DELETE FROM academic_sections WHERE id NOT IN ('CSE-A','CSE-B')");
await pool.query("DELETE FROM app_users WHERE email LIKE 'smoke-%'");
await createUser({ email, displayName: role === "ADMIN" ? "Smoke Admin" : "Smoke Faculty", passwordHash: await hashPassword(PASSWORD), role, facultyId: role === "ADMIN" ? null : "F-01" });
const server = await new Promise(r => { const s = app.listen(0, () => r(s)); });
const ORIGIN = "http://127.0.0.1:" + server.address().port;

// jsdom globals
const dom = new JSDOM(await (await fetch(ORIGIN + "/v2/")).text(), { url: ORIGIN + "/v2/overview", pretendToBeVisual: true });
const { window } = dom;
for (const k of ["window", "document", "Node", "HTMLElement", "location", "history", "localStorage", "navigator", "getComputedStyle", "Event", "MouseEvent", "KeyboardEvent", "CustomEvent"]) {
  try { Object.defineProperty(globalThis, k, { value: k === "window" ? window : window[k], configurable: true, writable: true }); } catch { /* some are read-only on globalThis */ }
}
globalThis.window = window; globalThis.document = window.document;
window.scrollTo = () => {}; window.print = () => {}; window.HTMLElement.prototype.scrollIntoView = () => {}; window.HTMLElement.prototype.setPointerCapture = () => {};
let cookie = "";
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  const res = await realFetch(url.startsWith("/") ? ORIGIN + url : url, { ...opts, headers: { ...(opts.headers || {}), ...(cookie ? { cookie } : {}) } });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  return res;
};
const errors = [];
const origErr = console.error; console.error = (...a) => { errors.push(a.map(String).join(" ")); };
window.addEventListener("error", e => errors.push("window error: " + e.message));
process.on("unhandledRejection", e => errors.push("unhandled: " + (e?.stack || e)));

let pass = 0, fail = 0; const failures = [];
export const check = (name, cond, extra = "") => { if (process.env.V) console.log(cond ? "ok  " : "FAIL", name, extra); if (cond) pass++; else { fail++; failures.push(name + (extra ? " — " + extra : "")); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
export const waitFor = async (fn, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = fn(); if (v) return v; } catch { /* retry */ } await sleep(25); } return null; };
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const click = el => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 }));
const setVal = (el, v) => { el.value = v; el.dispatchEvent(new window.Event("input", { bubbles: true })); el.dispatchEvent(new window.Event("change", { bubbles: true })); };
const byText = (sel, text, r = document) => $$(sel, r).find(e => e.textContent.trim().includes(text));
const submit = f => f.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
const go = async path => { await window.instep.router.go(path, { force: true }); await sleep(60); };
const mainText = () => $("#main")?.textContent || "";
const noErrorState = name => check(name + ": no error state", !$("#main .state-error"), $("#main .state-error")?.textContent);

await import(`${REPO}/public/v2/js/main.js`);
await waitFor(() => $("#email"));
check("sign-in page renders", Boolean($("#email")) && Boolean($("#password")));
setVal($("#email"), email); setVal($("#password"), "wrong-password-123!");
submit($("form.auth-card"));
await waitFor(() => $(".alert-danger"));
check("wrong password shows an inline error", Boolean($(".alert-danger")));
setVal($("#password"), PASSWORD); submit($("form.auth-card"));
await waitFor(() => $(".sidebar"));
check("sign-in lands in the shell", Boolean($(".sidebar")));
await waitFor(() => $("#page-title"));

const navLabels = $$(".nav-link[data-route]").map(a => a.textContent.trim());
if (role === "ADMIN") check("admin nav has 6 modules", navLabels.length === 6, navLabels.join(","));
else check("faculty nav has Overview, Timetable, Resources only", navLabels.join(",") === "Overview,Timetable,Resources", navLabels.join(","));
check("overview heading present", /Good (morning|afternoon|evening)/.test($("#page-title")?.textContent || ""));
check("overview current nav link", $(".nav-link[aria-current=page]")?.dataset.route === "overview");

await (async () => { const m = await import("./scenarios-" + role + ".mjs").catch(() => null); if (m) await m.default({ $, $$, click, setVal, byText, submit, go, sleep, waitFor, check, window, mainText, noErrorState, errors }); })();

console.log(`\n[${role}] checks passed: ${pass}, failed: ${fail}`);
failures.forEach(f => console.log("  FAIL:", f));
const real = errors.filter(e => !/Not implemented|Could not parse CSS|navigation/i.test(e));
console.log(`[${role}] console/JS errors captured: ${real.length}`); real.slice(0, 8).forEach(e => console.log("  ERR:", e.slice(0, 300)));
await pool.query("DELETE FROM app_users WHERE email LIKE 'smoke-%'");
await new Promise(r => server.close(r)); await pool.end(); console.error = origErr;
process.exit(fail || real.length ? 1 : 0);
