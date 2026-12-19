const REPO = new URL("../..", import.meta.url).pathname.replace(/\/$/, "");
export default async function run(t) {
  const { $, $$, click, byText, go, sleep, waitFor, check, mainText, noErrorState } = t;
  const { timetable } = await import(`${REPO}/public/v2/js/core/timetable-store.js`);
  const { createSchedule } = await import(`${REPO}/src/data/schedule-repository.js`);
  const { generateSchedule } = await import(`${REPO}/src/domain/scheduler.js`);
  const { getAcademicCatalog } = await import(`${REPO}/src/data/academic-resource-repository.js`);
  const all = generateSchedule(await getAcademicCatalog());
  await createSchedule({ name: "Seeded", entries: all.entries, metrics: { unscheduledSessions: [{ sessionId: "SECRET", reason: "admin-only detail" }] } });
  timetable.reset();
  const mine = all.entries.filter(e => e.facultyId === "F-01").length;

  await go("/overview"); await waitFor(() => $(".kpi"));
  check("faculty overview: 'My week' framing", mainText().includes("Your week at a glance") && mainText().includes("My week"));
  check("faculty overview: sessions KPI is their own count", $$(".kpi-value")[0]?.textContent === String(mine), `${$$(".kpi-value")[0]?.textContent} vs ${mine}`);
  check("faculty overview: no admin setup/activity/utilisation panels", !mainText().includes("Finish setting up") && !mainText().includes("Recent activity") && !mainText().includes("Utilisation"));

  await go("/timetable"); await waitFor(() => $(".tt .session"));
  check("faculty timetable: only own sessions rendered", $$(".tt .session").length === mine, `${$$(".tt .session").length} vs ${mine}`);
  check("faculty timetable: read-only (no Generate/Save, no Versions tab)", !byText(".page-actions button", "Generate") && !byText(".page-actions button", "Save") && !byText(".tab", "Versions"));
  check("faculty timetable: unscheduled admin detail not exposed", !mainText().includes("admin-only detail") && !mainText().includes("SECRET"));
  click($(".tt .session")); await waitFor(() => $(".drawer"));
  check("faculty session drawer has no 'Simulate disruption'", !byText(".drawer button", "Simulate"));
  click($(".drawer [aria-label=Close]")); await sleep(20);

  for (const path of ["/scenarios", "/availability/faculty", "/availability/sections", "/accounts", "/timetable/versions", "/resources/import", "/resources/utilisation"]) {
    await go(path); await waitFor(() => $("#page-title"));
    const denied = mainText().includes("Access denied") || mainText().includes("Page not found");
    check(`faculty blocked from ${path}`, denied, mainText().slice(0, 60));
    check(`faculty ${path}: no admin data rendered`, !$(".table") && !$(".avail"));
  }
  await go("/resources/faculty"); await waitFor(() => $(".table tbody tr"));
  check("faculty resources: read-only (no Add, Edit, Delete)", !byText(".page-actions button", "Add") && $$("[aria-label^=Edit]").length === 0 && $$("[aria-label^=Delete]").length === 0);
  check("faculty resources: no Import/Utilisation tabs", !byText(".tab", "Import") && !byText(".tab", "Utilisation"));
  const rows = $$(".table tbody tr");
  check("faculty resources: colleagues' limits & qualifications hidden", rows.filter(r => !r.textContent.includes("Asha")).every(r => !/sessions/.test(r.textContent)), rows.map(r => r.textContent).join(" | ").slice(0, 200));
  await go("/resources/requirements"); await waitFor(() => $(".table tbody tr"));
  check("faculty resources: only own teaching assignments", $$(".table tbody tr").every(r => r.textContent.includes("Asha")), String($$(".table tbody tr").length));
  noErrorState("faculty resources");
}
