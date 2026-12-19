import { h, icon, mount } from "../core/dom.js";
import { DAYS } from "../core/config.js";
import { buildLookup, colorClass } from "../core/lookup.js";

/**
 * Weekly grid. `view` = {kind: "section"|"faculty"|"room", id: string|"all"}.
 * Optional: changedIds / addedIds highlight sessions; ghosts render removed sessions struck through.
 */
export function timetableGrid({ catalog, entries, view = { kind: "section", id: "all" }, colorBy = "subject", onSelect, changedIds = new Set(), ghosts = [], today = null }) {
  const L = buildLookup(catalog);
  const field = { section: "sectionId", faculty: "facultyId", room: "roomId" }[view.kind];
  const shown = entries.filter(e => view.id === "all" || e[field] === view.id);
  const shownGhosts = ghosts.filter(e => view.id === "all" || e[field] === view.id);
  let day = DAYS.includes(today) ? today : DAYS[0];

  function card(e, ghost = false) {
    const subj = L.subjects.get(e.subjectId), room = L.rooms.get(e.roomId), fac = L.faculty.get(e.facultyId), sec = L.sections.get(e.sectionId);
    const lines = view.kind === "section" ? [fac?.name, room?.name] : view.kind === "faculty" ? [sec?.name, room?.name] : [sec?.name, fac?.name];
    const isLab = room?.type === "LAB";
    return h("button", { type: "button", class: `session ${ghost ? "ghost" : colorClass(e, colorBy, catalog, L)} ${changedIds.has(e.id) ? "is-changed" : ""}`, disabled: ghost || !onSelect, onClick: () => onSelect?.(e),
      "aria-label": `${subj?.name || e.subjectId}, ${sec?.name || ""}, ${e.day} ${L.slots.get(e.slotId)?.label || ""}, ${room?.name || ""}${ghost ? ", removed" : ""}` },
      h("b", {}, isLab ? icon("flask-conical") : null, subj?.name || e.subjectId),
      h("small", {}, lines.filter(Boolean).join(" · ")));
  }

  const head = h("tr", {}, h("th", { scope: "col" }, "Time"), DAYS.map(d => h("th", { scope: "col", dataset: { d }, class: d === today ? "is-today" : "" }, d.slice(0, 3))));
  const body = catalog.slots.map(slot => {
    if (slot.isBreak) return h("tr", { class: "tt-break" }, h("td", { colspan: 6 }, `Break · ${slot.label}`));
    return h("tr", {}, h("td", { class: "tt-time" }, slot.label), DAYS.map(d => {
      const here = shown.filter(e => e.day === d && e.slotId === slot.id);
      const gone = shownGhosts.filter(e => e.day === d && e.slotId === slot.id);
      return h("td", { dataset: { d }, class: d === today ? "is-today" : "" }, here.map(e => card(e)), gone.map(e => card(e, true)));
    }));
  });
  const table = h("table", { class: "tt", "aria-label": "Weekly timetable", dataset: { day } }, h("thead", {}, head), h("tbody", {}, body));
  const dayTabs = h("div", { class: "day-tabs" }, h("div", { class: "seg", role: "group", "aria-label": "Day" }, DAYS.map(d => h("button", { type: "button", "aria-pressed": String(d === day), onClick: e => {
    day = d; table.dataset.day = d; e.currentTarget.parentNode.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
  } }, d.slice(0, 3)))));
  return h("div", {}, dayTabs, h("div", { class: "table-wrap" }, table));
}

export function legendFor({ catalog, colorBy }) {
  const L = buildLookup(catalog);
  const items = colorBy === "section" ? catalog.sections : colorBy === "faculty" ? catalog.faculty : colorBy === "roomtype" ? [{ id: "r", name: "Classroom" }, { id: "l", name: "Lab" }] : catalog.subjects;
  return h("div", { class: "legend", "aria-label": "Colour legend" }, items.slice(0, 8).map((it, i) => h("span", { class: "dc-" + i }, h("i"), it.name)));
}
export { mount };
