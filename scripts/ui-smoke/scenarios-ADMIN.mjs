const REPO = new URL("../..", import.meta.url).pathname.replace(/\/$/, "");
export default async function run(t) {
  const { $, $$, click, setVal, byText, submit, go, sleep, waitFor, check, window, mainText, noErrorState } = t;
  const { timetable } = await import(`${REPO}/public/v2/js/core/timetable-store.js`);
  const dlgBtn = text => byText(".dialog button, .drawer button", text);
  const chip = () => $(".page-header .badge")?.textContent.trim();

  // ---- every route renders under its own page, with title/breadcrumb/nav state
  for (const [path, id, h1] of [["/overview", "overview", ""], ["/timetable", "timetable", "Timetable"], ["/timetable/versions", "timetable-versions", "Versions"], ["/scenarios", "scenarios", "Scenario planner"], ["/resources/sections", "resources", "Resources"], ["/availability/faculty", "availability", "Availability"], ["/accounts", "accounts", "Accounts"]]) {
    await go(path); await waitFor(() => $("#page-title") && !$(".skeleton"));
    check(`${path}: heading`, !h1 || $("#page-title")?.textContent === h1, $("#page-title")?.textContent);
    check(`${path}: document title`, document.title.endsWith("· INSTEP"), document.title);
    check(`${path}: breadcrumb`, Boolean($(".breadcrumb [aria-current=page]")));
    check(`${path}: URL`, location.pathname === "/v2" + path, location.pathname);
    noErrorState(path);
  }
  await go("/overview");
  check("overview: 4 KPIs", $$(".kpi").length === 4);
  check("overview: setup checklist shows for fresh deployment", mainText().includes("Finish setting up"));

  // ---- Timetable: generate, unsaved state, save
  await go("/timetable");
  check("timetable: empty state offers Generate", Boolean(byText("#main button", "Generate timetable")));
  click(byText("#main button", "Generate timetable")); await waitFor(() => $(".tt .session"));
  check("timetable: sessions rendered", $$(".tt .session").length >= 10, String($$(".tt .session").length));
  check("timetable: chip says unsaved", chip() === "Unsaved changes", chip());
  check("shell: nav shows unsaved dot", Boolean($(".nav-link[data-route=timetable] .nav-dot")));
  click($(".tt .session")); await waitFor(() => $(".drawer"));
  check("timetable: session drawer opens", Boolean($(".drawer .dl")) && mainText() !== undefined);
  click($(".drawer [aria-label=Close]")); await sleep(30);
  check("timetable: drawer closes", !$(".drawer"));
  click(byText("#main button", "Faculty")); await sleep(30);
  check("timetable: faculty view switch", $(".seg button[aria-pressed=true]")?.textContent === "Faculty");
  click(byText("#main button", "Save")); await waitFor(() => $(".dialog"));
  setVal($("#save-name"), "Smoke timetable"); click(dlgBtn("Save")); await waitFor(() => chip()?.startsWith("Saved"));
  check("timetable: saved as version 1", chip() === "Saved · version 1", chip());
  check("shell: unsaved dot cleared", !$(".nav-link[data-route=timetable] .nav-dot"));

  // ---- Scenario on a real F-01 session
  const f01 = timetable.get().entries.find(e => e.facultyId === "F-01");
  await go(`/scenarios?type=FACULTY_UNAVAILABLE&entity=F-01&day=${f01.day}&slot=${f01.slotId}`); await waitFor(() => $("#sc-type"));
  check("scenarios: query prefill", $("#sc-day").value === f01.day && $("#sc-entity").value === "F-01");
  submit($("form.panel")); await waitFor(() => $("#sc-results"));
  check("scenarios: impact lists affected session", mainText().includes("1 session affected"), mainText().slice(0, 0));
  check("scenarios: options + comparison", Boolean(byText("#main h2", "Current vs proposed")) && $$("input[name=alt]").length > 0);
  check("scenarios: comparison grid highlights changes", $$(".tt .session.is-changed").length >= 1 || $$(".tt .session.ghost").length >= 1);
  click(byText("#main button", "Apply as new version")); await waitFor(() => $(".dialog"));
  click(dlgBtn("Apply as new version")); await waitFor(() => location.pathname === "/v2/timetable" && chip()?.includes("version 2"));
  check("scenarios: applied as version 2 and navigated to timetable", chip() === "Saved · version 2", chip());

  // ---- Versions: restore v1
  await go("/timetable/versions"); await waitFor(() => $(".table tbody tr"));
  check("versions: lists 2 versions", $$(".table tbody tr").length === 2);
  click(byText("#main button", "Restore")); await waitFor(() => $(".dialog"));
  click(dlgBtn("Restore as new version")); await waitFor(() => $$(".table tbody tr").length === 3);
  check("versions: restore appends version 3", $$(".table tbody tr").length === 3);
  check("versions: activity feed shows events", $$(".list-rows li").length >= 3);

  // ---- Overview with data
  await go("/overview"); await waitFor(() => $(".kpi"));
  check("overview: checklist gone once set up", !mainText().includes("Finish setting up"));
  check("overview: sessions KPI = 10", $$(".kpi-value")[0]?.textContent === "10", $$(".kpi-value")[0]?.textContent);
  check("overview: utilisation + activity panels", mainText().includes("Utilisation") && mainText().includes("Recent activity"));

  // ---- Resources
  for (const [type, min] of [["sections", 2], ["faculty", 3], ["rooms", 3], ["subjects", 3], ["requirements", 4]]) {
    await go("/resources/" + type); await waitFor(() => $(".table tbody tr"));
    check(`resources/${type}: rows`, $$(".table tbody tr").length >= min, String($$(".table tbody tr").length));
    check(`resources/${type}: tab current`, Boolean($(".tab[aria-current=page]")));
  }
  await go("/resources/sections"); await waitFor(() => $(".table tbody tr"));
  setVal($(".input[type=search]"), "CSE B"); await sleep(260);
  check("resources: search filters", $$(".table tbody tr").length === 1);
  setVal($(".input[type=search]"), ""); await sleep(260);
  click(byText("#main button", "Add section")); await waitFor(() => $(".drawer form"));
  submit($("#res-form")); await sleep(40);
  check("resources: empty form shows validation, no request", Boolean($(".drawer .alert-danger")));
  setVal($("#f-id"), "CSE-Z"); setVal($("#f-name"), "CSE Z"); setVal($("#f-size"), "30"); submit($("#res-form"));
  await waitFor(() => !$(".drawer") && byText(".table tbody td", "CSE Z"));
  check("resources: add section works", Boolean(byText(".table tbody td", "CSE Z")));
  click($$(".table tbody tr").find(r => r.textContent.includes("CSE Z")).querySelector("[aria-label^=Edit]")); await waitFor(() => $(".drawer form"));
  check("resources: edit locks ID", $("#f-id").disabled);
  setVal($("#f-size"), "31"); submit($("#res-form")); await waitFor(() => !$(".drawer"));
  await waitFor(() => $$(".table tbody tr").find(r => r.textContent.includes("CSE Z"))?.textContent.includes("31"));
  check("resources: edit persisted", $$(".table tbody tr").find(r => r.textContent.includes("CSE Z")).textContent.includes("31"));
  click($$(".table tbody tr").find(r => r.textContent.includes("CSE-A")).querySelector("[aria-label^=Delete]")); await waitFor(() => $(".dialog"));
  check("resources: delete blocked by dependencies", $(".dialog").textContent.includes("Can't delete") && !byText(".dialog button", "Delete"));
  click(dlgBtn("Close")); await sleep(30);
  click($$(".table tbody tr").find(r => r.textContent.includes("CSE Z")).querySelector("[aria-label^=Delete]")); await waitFor(() => $(".dialog"));
  click(byText(".dialog button", "Delete")); await waitFor(() => !byText(".table tbody td", "CSE Z"));
  check("resources: delete unused section works", !byText(".table tbody td", "CSE Z"));
  await go("/resources/requirements"); await waitFor(() => $(".table tbody tr"));
  click(byText("#main button", "Add teaching requirement")); await waitFor(() => $("#f-subjectId"));
  setVal($("#f-subjectId"), "CS-202"); await sleep(20);
  check("requirements: faculty list filtered to qualified", [...$("#f-facultyId").options].map(o => o.value).join() === "F-02", [...$("#f-facultyId").options].map(o => o.value).join());
  click(dlgBtn("Cancel")); await sleep(20);
  await go("/resources/utilisation"); await waitFor(() => $(".bar"));
  check("utilisation: bars for rooms and faculty", $$(".bar").length >= 6);
  // import wizard
  await go("/resources/import"); await waitFor(() => $("#imp-type"));
  click(byText("#main button", "Continue")); await waitFor(() => $("#imp-file"));
  const file = new window.File(["id,name,size\nIMP-1,Imported One,25\nIMP-2,Imported Two,26\n"], "s.csv", { type: "text/csv" });
  Object.defineProperty($("#imp-file"), "files", { value: [file] }); $("#imp-file").dispatchEvent(new window.Event("change", { bubbles: true }));
  await waitFor(() => byText("#main button", "Import 2 records"));
  check("import: validation passes and previews rows", Boolean(byText("#main button", "Import 2 records")) && mainText().includes("2 records passed"));
  click(byText("#main button", "Import 2 records")); await waitFor(() => mainText().includes("2 records imported"));
  check("import: commit succeeds", mainText().includes("2 records imported"));
  const bad = new window.File(["id,name,size\nCSE-A,Dup,5\n"], "b.csv", { type: "text/csv" });
  click(byText("#main button", "Import another file")); await waitFor(() => $("#imp-type")); click(byText("#main button", "Continue")); await waitFor(() => $("#imp-file"));
  Object.defineProperty($("#imp-file"), "files", { value: [bad] }); $("#imp-file").dispatchEvent(new window.Event("change", { bubbles: true }));
  await waitFor(() => $(".alert-danger"));
  check("import: duplicate ID reported with row number", $(".alert-danger").textContent.includes("Row 2"));
  for (const id of ["IMP-1", "IMP-2"]) await window.fetch?.call; // cleanup via API below
  const del = async id => { const s = (await import(`${REPO}/public/v2/js/core/store.js`)).store.get().session; await fetch(`/api/catalog/sections/${id}`, { method: "DELETE", headers: { "X-CSRF-Token": s.csrfToken } }); };
  await del("IMP-1"); await del("IMP-2");

  // ---- Availability
  await go("/availability/faculty"); await waitFor(() => $(".avail .cell"));
  check("availability: master list + grid", $$(".master button").length === 3 && $$(".avail .cell").length === 25);
  check("availability: no save bar when clean", !$(".save-bar"));
  const busy = timetable.get().entries.find(e => e.facultyId === "F-01" || true);
  const target = $$(".avail .cell").find(c => c.getAttribute("aria-label") === `${busy.day} ${timetable.get().entries.length ? $$(".avail tbody th")[0].textContent.trim() : ""}`) || $(".avail .cell");
  const sel = $(".master [aria-current=true]").textContent.includes("Asha") ? "F-01" : "other";
  const mine = timetable.get().entries.find(e => e.facultyId === (sel === "F-01" ? "F-01" : "F-01"));
  const cellFor = e => $$(".avail .cell").find(c => c.dataset.k === `${e.day}|${e.slotId}`);
  click(target); await sleep(30);
  check("availability: toggling shows unsaved bar", Boolean($(".save-bar")));
  click(byText(".avail thead button", "Mon")); await sleep(20);
  check("availability: day header toggles a whole column", $$('.avail .cell[aria-pressed=true]').length >= 5);
  click(byText(".save-bar button", "Discard")); await waitFor(() => !$(".save-bar"));
  check("availability: discard resets grid", $$('.avail .cell[aria-pressed=true]').length === 0);
  // conflict feedback + save
  const first = $(".master button").textContent.includes("Asha") ? null : null;
  const facOrder = $$(".master button").map(b => b.textContent);
  const sess = timetable.get().entries.find(e => e.facultyId === $$(".master button").findIndex(b => b.getAttribute("aria-current") === "true") + "");
  const selectedName = $(".master [aria-current=true] span").textContent;
  const selFac = (await import(`${REPO}/public/v2/js/core/store.js`)).store.get().catalog.faculty.find(f => f.name === selectedName);
  const used = timetable.get().entries.find(e => e.facultyId === selFac.id);
  if (used) {
    click(cellFor(used)); await waitFor(() => $(".alert-warning"));
    check("availability: live conflict warning for a scheduled period", $(".alert-warning").textContent.includes("fall"));
    check("availability: conflicting cell highlighted", cellFor(used).classList.contains("is-conflict"));
  } else check("availability: (selected faculty has no sessions; conflict path skipped)", true);
  const free = $$(".avail .cell").find(c => c.getAttribute("aria-pressed") === "false");
  if (!used) click(free);
  click(byText(".save-bar button", "Save changes")); await waitFor(() => $(".alert-success, .alert-warning[role=status] a, .alert-warning"));
  await waitFor(() => $(".master [aria-current=true] .badge"));
  check("availability: save persists (badge count appears)", Boolean($(".master [aria-current=true] .badge")), $(".master [aria-current=true]")?.textContent);
  // unsaved-change protection when switching
  click($$(".avail .cell").find(c => c.getAttribute("aria-pressed") === "false")); await sleep(20);
  click($$(".master button").find(b => b.getAttribute("aria-current") !== "true")); await waitFor(() => $(".dialog"));
  check("availability: switching with unsaved edits asks first", $(".dialog").textContent.includes("Discard unsaved changes"));
  click(dlgBtn("Keep editing")); await sleep(20);
  check("availability: keep editing keeps the edit", Boolean($(".save-bar")));
  const ok = window.instep.router.go("/overview"); // guarded, not forced (stays pending on the dialog)
  await sleep(40);
  check("router guard prompts when leaving with unsaved availability", Boolean($(".dialog")) && location.pathname.includes("/availability"));
  click(dlgBtn("Stay")); await sleep(20);
  click(byText(".save-bar button", "Discard")); await sleep(20);
  // clear what we saved so later state is clean
  const clearSel = $$(".avail .cell").filter(c => c.getAttribute("aria-pressed") === "true"); clearSel.forEach(click); await sleep(20);
  if ($(".save-bar")) { click(byText(".save-bar button", "Save changes")); await sleep(300); }
  await go("/availability/sections"); await waitFor(() => $(".avail .cell"));
  click($(".avail .cell")); await sleep(30);
  check("availability/sections: reason input appears for blocked period", Boolean($('input[aria-label^="Reason for"]')));
  setVal($('input[aria-label^="Reason for"]'), "Department activity"); await sleep(200);
  click(byText(".save-bar button", "Save changes")); await waitFor(() => !$(".save-bar"));
  const catalog = (await import(`${REPO}/public/v2/js/core/store.js`)).store.get().catalog;
  check("availability/sections: reason saved per slot", catalog.sectionBlockedSlots.some(s => s.reason === "Department activity"));
  click($(".avail .cell[aria-pressed=true]")); await sleep(20); click(byText(".save-bar button", "Save changes")); await waitFor(() => !$(".save-bar"));
  await go("/availability/nonsense"); check("availability: unknown kind shows not-found", mainText().includes("Page not found"));

  // ---- Accounts
  await go("/accounts"); await waitFor(() => $(".table tbody tr"));
  const self = $$(".table tbody tr").find(r => r.textContent.includes("(you)"));
  check("accounts: own row present, deactivate disabled", Boolean(self) && self.querySelector("button").disabled);
  click(byText("#main button", "Create account")); await waitFor(() => $("#acct-form"));
  submit($("#acct-form")); await sleep(30);
  check("accounts: invalid form blocked client-side", Boolean($(".drawer .alert-danger")));
  setVal($("#a-name"), "Smoke Created"); setVal($("#a-email"), "smoke-created@example.test"); click(byText(".drawer button", "Generate"));
  check("accounts: password generator meets policy", $$(".drawer li.muted").length === 0, String($$(".drawer li.muted").length));
  submit($("#acct-form")); await waitFor(() => $("#given-pw"));
  check("accounts: created, temp password shown once", ($("#given-pw")?.textContent.length || 0) >= 12);
  click(dlgBtn("Done")); await waitFor(() => byText(".table tbody td", "Smoke Created"));
  const row = $$(".table tbody tr").find(r => r.textContent.includes("Smoke Created"));
  check("accounts: new account listed active with 'Never' sign-in", row.textContent.includes("Active") && row.textContent.includes("Never"));
  click(row.querySelector("button")); await waitFor(() => $(".dialog")); click(byText(".dialog button", "Deactivate")); await waitFor(() => $$(".table tbody tr").find(r => r.textContent.includes("Smoke Created"))?.textContent.includes("Inactive"));
  check("accounts: deactivate works", $$(".table tbody tr").find(r => r.textContent.includes("Smoke Created")).textContent.includes("Inactive"));
  const { pool } = await import(`${REPO}/src/data/database.js`); await pool.query("DELETE FROM app_users WHERE email='smoke-created@example.test'");

  // ---- faculty delete blocked when an account is linked
  await go("/resources/faculty"); await waitFor(() => $(".table tbody tr"));
  const { pool: pool2 } = await import(`${REPO}/src/data/database.js`);
  await pool2.query("INSERT INTO app_users (email,display_name,password_hash,role,faculty_id) VALUES ('smoke-linked@example.test','Linked','h','FACULTY','F-03')");
  click($$(".table tbody tr").find(r => r.textContent.includes("Meera")).querySelector("[aria-label^=Delete]")); await waitFor(() => $(".dialog"));
  check("resources: faculty with linked account can't be deleted (explained)", $(".dialog").textContent.includes("user account is linked") && !byText(".dialog button", "Delete"));
  click(dlgBtn("Close")); await sleep(20); await pool2.query("DELETE FROM app_users WHERE email='smoke-linked@example.test'");

  // ---- Shell behaviour
  click($(".sidebar-toggle")); check("shell: sidebar collapses", document.documentElement.dataset.sidebar === "collapsed" && localStorage.getItem("instep-sidebar") === "collapsed");
  click(byText(".sidebar-foot button", "Collapse")); check("shell: sidebar expands again", document.documentElement.dataset.sidebar === "expanded");
  click($("[aria-label=Appearance]")); await waitFor(() => $(".menu")); click(byText(".menu button", "Dark"));
  check("theme: dark applies and persists", document.documentElement.dataset.theme === "dark" && localStorage.getItem("instep-theme") === "dark");
  click($("[aria-label=Appearance]")); await waitFor(() => $(".menu")); click(byText(".menu button", "System")); check("theme: system", document.documentElement.dataset.theme === "system");
  click($("[aria-label=Appearance]")); await waitFor(() => $(".menu")); click(byText(".menu button", "Light")); check("theme: light", document.documentElement.dataset.theme === "light");
  await go("/nonsense"); check("404: unknown route", mainText().includes("Page not found") && document.title.startsWith("Page not found"));
  click($("[aria-label='Open navigation']")); check("shell: mobile nav opens", document.documentElement.dataset.navOpen === "true");
  click($(".scrim")); check("shell: scrim closes mobile nav", document.documentElement.dataset.navOpen === "false");
  void ok; void first; void facOrder; void sess; void mine; void sel;
}
