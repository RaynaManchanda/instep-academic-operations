import { h, icon, mount, plural } from "../core/dom.js";
import { api } from "../core/api.js";
import { loadCatalog } from "../core/store.js";
import { timetable, countGaps } from "../core/timetable-store.js";
import { buildLookup, sessionTitle, whenLabel } from "../core/lookup.js";
import { DAYS } from "../core/config.js";
import { pageHeader } from "../ui/page.js";
import { skeleton, errorState, emptyState, alertBox, badge, field } from "../ui/states.js";
import { toast, confirmDialog } from "../ui/overlay.js";
import { timetableGrid } from "../ui/timetable-grid.js";

const TYPES = [
  ["FACULTY_UNAVAILABLE", "Faculty member unavailable", "faculty"],
  ["ROOM_UNAVAILABLE", "Room unavailable", "rooms"],
  ["SECTION_CANCELLATION", "Section classes cancelled", "sections"],
  ["CAMPUS_CLOSURE", "Campus closure", null]
];
const REASON = { "day changed": "different day", "time slot changed": "different period", "room changed": "different room", "faculty changed": "different faculty member" };

export default async function scenariosView({ main, query, router }) {
  const host = h("div");
  mount(main, host);
  const form = { type: TYPES.some(t => t[0] === query.type) ? query.type : "FACULTY_UNAVAILABLE", entity: query.entity || "", day: DAYS.includes(query.day) ? query.day : "Monday", slot: query.slot || "" };
  let result = null, chosen = 0, running = false, formError = null, catalog, L;

  async function boot() {
    mount(host, skeleton(6));
    try {
      catalog = await loadCatalog(api); L = buildLookup(catalog);
      await timetable.ensureLoaded();
      draw();
    } catch (e) { mount(host, errorState({ message: e.message, onRetry: boot })); }
  }

  const listFor = type => ({ faculty: catalog.faculty, rooms: catalog.rooms, sections: catalog.sections }[TYPES.find(t => t[0] === type)[2]] || []);

  function formPanel() {
    const resList = listFor(form.type);
    if (resList.length && !resList.some(r => r.id === form.entity)) form.entity = resList[0].id;
    const typeSel = h("select", { class: "select", id: "sc-type", onChange: e => { form.type = e.target.value; form.entity = ""; result = null; draw(); } }, TYPES.map(([v, l]) => h("option", { value: v, selected: v === form.type }, l)));
    const entSel = resList.length ? h("select", { class: "select", id: "sc-entity", onChange: e => { form.entity = e.target.value; } }, resList.map(r => h("option", { value: r.id, selected: r.id === form.entity }, r.name))) : null;
    const daySel = h("select", { class: "select", id: "sc-day", onChange: e => { form.day = e.target.value; } }, DAYS.map(d => h("option", { value: d, selected: d === form.day }, d)));
    const slotSel = h("select", { class: "select", id: "sc-slot", onChange: e => { form.slot = e.target.value; } }, h("option", { value: "" }, "Entire day"), L.teachingSlots.map(s => h("option", { value: s.id, selected: s.id === form.slot }, s.label)));
    return h("form", { class: "panel", onSubmit: simulate },
      h("div", { class: "panel-head" }, h("div", {}, h("h2", {}, "1 · Define the disruption"), h("p", {}, "Your current timetable is never changed by a simulation."))),
      h("div", { class: "panel-body form-grid" },
        field({ label: "What happens?", id: "sc-type", control: typeSel }),
        entSel ? field({ label: { FACULTY_UNAVAILABLE: "Faculty member", ROOM_UNAVAILABLE: "Room", SECTION_CANCELLATION: "Section" }[form.type], id: "sc-entity", control: entSel }) : null,
        h("div", { class: "form-grid two" }, field({ label: "Day", id: "sc-day", control: daySel }), field({ label: "Period", id: "sc-slot", control: slotSel })),
        formError ? alertBox({ kind: "danger", text: formError }) : null,
        h("button", { class: "btn btn-primary", type: "submit", disabled: running, "aria-busy": running ? "true" : false }, icon("git-compare-arrows"), running ? "Analysing…" : "Analyse impact")));
  }

  async function simulate(event) {
    event.preventDefault();
    formError = null; running = true; result = null; chosen = 0; draw();
    const disruption = { type: form.type, day: form.day, ...(form.type === "CAMPUS_CLOSURE" ? {} : { entityId: form.entity }), ...(form.slot ? { slotId: form.slot } : {}) };
    try { result = { ...(await api("/api/scenarios/simulate", { method: "POST", body: { disruption, entries: timetable.get().entries } })), disruption }; }
    catch (e) { formError = e.message; }
    running = false; draw();
    document.getElementById("sc-results")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function describeDisruption(d) {
    const label = TYPES.find(t => t[0] === d.type)[1];
    const name = d.entityId ? listFor(d.type).find(r => r.id === d.entityId)?.name : "All sections";
    return `${label}${d.entityId ? ` · ${name}` : ""} · ${d.day}${d.slotId ? ", " + L.slots.get(d.slotId)?.label : ", all periods"}`;
  }

  function summarize(alt, baseGaps) {
    const changes = alt.score?.changes || [];
    if (alt.score?.cancelledSessions) return `${plural(alt.score.cancelledSessions, "session")} cancelled`;
    const facultyChanges = changes.filter(c => c.reasons.includes("faculty changed")).length;
    const newGaps = (alt.score?.gapCount ?? 0) - baseGaps;
    return [plural(changes.length, "session") + " move", newGaps > 0 ? plural(newGaps, "new student gap") : newGaps < 0 ? plural(-newGaps, "fewer student gap") : "no new student gaps", facultyChanges ? plural(facultyChanges, "faculty change") : "same faculty"].join(" · ");
  }

  function resultsPanel() {
    if (!result) return h("div", { class: "panel" }, emptyState({ icon: "git-compare-arrows", title: "Run an analysis to see options", text: "Choose a disruption on the left. INSTEP will list the affected sessions and rank ways to reschedule them." }));
    const t = timetable.get();
    const byId = new Map(t.entries.map(e => [e.id, e]));
    const affected = (result.affectedIds || []).map(id => byId.get(id)).filter(Boolean);
    const baseGaps = countGaps(t.entries, catalog.slots);
    const parts = [h("div", { class: "panel" }, h("div", { class: "panel-head" }, h("div", {}, h("h2", {}, "2 · Impact"), h("p", {}, describeDisruption(result.disruption))), badge(plural(affected.length, "session") + " affected", affected.length ? "warning" : "success")),
      affected.length ? h("ul", { class: "list-rows" }, affected.map(e => h("li", {}, h("div", {}, h("b", {}, sessionTitle(e, L)), h("div", { class: "cell-sub" }, `${L.faculty.get(e.facultyId)?.name} · ${L.rooms.get(e.roomId)?.name}`)), h("span", { class: "cell-sub tnum" }, whenLabel(e, L))))) : h("div", { class: "panel-body" }, "Nothing in the current timetable is affected. No changes are needed."))];
    if (!result.alternatives?.length) { parts.push(alertBox({ kind: "warning", title: "No feasible alternative", text: "No rescheduling keeps every hard constraint satisfied. The original timetable is unchanged." })); return h("div", { class: "stack", id: "sc-results" }, parts); }
    if (result.status === "NO_IMPACT") return h("div", { class: "stack", id: "sc-results" }, parts);
    const alt = result.alternatives[chosen];
    parts.push(h("div", { class: "panel" }, h("div", { class: "panel-head" }, h("div", {}, h("h2", {}, "3 · Options"), h("p", {}, "Ranked by least disruption. Choose one to compare it with the current timetable."))),
      h("div", { role: "radiogroup", "aria-label": "Rescheduling options" }, result.alternatives.map((a, i) => h("label", { class: "list-rows", style: "display:flex;gap:12px;align-items:flex-start;padding:12px 16px;border-bottom:1px solid var(--color-border);cursor:pointer" },
        h("input", { type: "radio", name: "alt", checked: i === chosen, style: "margin-top:4px", onChange: () => { chosen = i; draw(); } }),
        h("div", { style: "flex:1" }, h("div", { class: "row" }, h("b", {}, a.label), a.recommended ? badge("Least disruption", "primary") : null, h("span", { class: "cell-sub" }, `Option ${a.rank || i + 1}`)), h("div", { class: "cell-sub" }, summarize(a, baseGaps))))))));
    parts.push(comparison(alt, byId));
    parts.push(actions(alt));
    return h("div", { class: "stack", id: "sc-results" }, parts);
  }

  function comparison(alt, byId) {
    const nextById = new Map(alt.entries.map(e => [e.id, e]));
    const moved = (alt.score?.changes || []).map(c => ({ before: byId.get(c.entryId), after: nextById.get(c.entryId), reasons: c.reasons })).filter(m => m.before && m.after);
    const removed = result.status === "CANCELLATION_PROPOSAL" ? (result.affectedIds || []).map(id => byId.get(id)).filter(Boolean) : [];
    const where = e => `${e.day.slice(0, 3)} ${L.slots.get(e.slotId)?.label} · ${L.rooms.get(e.roomId)?.id}${e.facultyId ? " · " + (L.faculty.get(e.facultyId)?.name || e.facultyId) : ""}`;
    const rows = removed.length ? removed.map(e => h("tr", {}, h("td", {}, h("b", {}, sessionTitle(e, L))), h("td", {}, where(e)), h("td", {}, badge("Removed", "danger")), h("td", { class: "muted" }, "Class cancelled")))
      : moved.map(m => h("tr", {}, h("td", {}, h("b", {}, sessionTitle(m.before, L))), h("td", {}, where(m.before)), h("td", {}, h("span", { style: "display:inline-flex;gap:6px;align-items:center" }, icon("arrow-right"), where(m.after))), h("td", { class: "muted" }, m.reasons.map(r => REASON[r] || r).join(", ") || "Moved")));
    const changed = new Set(moved.map(m => m.after.id));
    const sectionIds = [...new Set([...moved.map(m => m.after.sectionId), ...removed.map(e => e.sectionId)])];
    const sectionId = sectionIds[0] || "all";
    const grid = timetableGrid({ catalog, entries: alt.entries, view: { kind: "section", id: sectionId }, changedIds: changed, ghosts: removed, colorBy: "subject" });
    return h("div", { class: "panel" },
      h("div", { class: "panel-head" }, h("div", {}, h("h2", {}, "Current vs proposed"), h("p", {}, removed.length ? "Sessions that would be removed." : "Sessions that would change. Everything else stays where it is."))),
      h("div", { class: "table-wrap" }, h("table", { class: "table", "aria-label": "Changes" }, h("thead", {}, h("tr", {}, ["Session", "Current", "Proposed", "What changes"].map(x => h("th", { scope: "col" }, x)))), h("tbody", {}, rows))),
      h("div", { class: "panel-head", style: "border-top:1px solid var(--color-border);border-bottom:0" }, h("h3", {}, `Proposed timetable${sectionId !== "all" ? " · " + L.sections.get(sectionId)?.name : ""}`), h("span", { class: "cell-sub" }, "Highlighted sessions are changed")),
      grid);
  }

  function actions(alt) {
    const t = timetable.get();
    const canApply = Boolean(t.scheduleId);
    return h("div", { class: "panel" }, h("div", { class: "panel-body stack", style: "gap:12px" },
      !canApply ? alertBox({ kind: "info", text: "This timetable hasn't been saved yet, so it can't receive a new version. Load the proposal into the timetable, then save it from there." }) : null,
      timetable.isDirty() && canApply ? alertBox({ kind: "warning", text: "The working timetable has unsaved changes. Applying saves the proposal as a new version, including those changes." }) : null,
      h("div", { class: "row" },
        h("button", { class: "btn btn-primary", type: "button", disabled: !canApply, onClick: () => apply(alt, true) }, icon("save"), "Apply as new version"),
        h("button", { class: "btn", type: "button", onClick: () => apply(alt, false) }, icon("calendar-days"), "Load as unsaved changes"),
        h("button", { class: "btn btn-ghost", type: "button", onClick: discard }, icon("x"), "Discard"))));
  }

  async function apply(alt, persist) {
    const previous = timetable.get();
    const keep = { entries: previous.entries, unscheduled: previous.unscheduled, origin: previous.origin };
    if (persist && !(await confirmDialog({ title: "Apply this option?", message: "A new version of the timetable is saved with these changes. Earlier versions remain available.", confirmLabel: "Apply as new version" }))) return;
    timetable.setEntries(alt.entries, "scenario");
    if (persist) {
      try { await timetable.save({ note: `Scenario: ${describeDisruption(result.disruption)}`.slice(0, 240) }); toast(`Saved as version ${timetable.get().version}.`); }
      catch (e) { timetable.setEntries(keep.entries, keep.origin, keep.unscheduled); formError = e.message; draw(); toast(e.message, "error"); return; }
    } else toast("Proposal loaded as unsaved changes.");
    router.go("/timetable");
  }
  function discard() { result = null; chosen = 0; draw(); toast("Simulation discarded. The timetable is unchanged."); }

  function draw() {
    const t = timetable.get();
    const header = pageHeader({ title: "Scenario planner", description: "Test a disruption before it happens, compare the options and apply one as a new version." });
    if (!t.entries.length) { mount(host, header, h("div", { class: "panel" }, emptyState({ icon: "calendar-days", title: "There's no timetable to test", text: "Generate and save a timetable first. Scenarios run against the full working timetable.", action: h("a", { class: "btn btn-primary", href: "/v2/timetable", "data-link": true }, "Go to timetable") }))); return; }
    const note = timetable.isDirty() ? alertBox({ kind: "warning", text: "Scenarios run on your working timetable, which has unsaved changes." }) : null;
    mount(host, header, note, h("div", { class: "grid-scn" }, formPanel(), resultsPanel()));
  }
  await boot();
}
