import { h, icon, mount, plural } from "../core/dom.js";
import { api } from "../core/api.js";
import { loadCatalog, invalidateCatalog } from "../core/store.js";
import { timetable } from "../core/timetable-store.js";
import { RESOURCE_TYPES, RESOURCE_LABELS, DAYS } from "../core/config.js";
import { pageHeader, routeTabs } from "../ui/page.js";
import { skeleton, errorState, emptyState, alertBox, badge, field } from "../ui/states.js";
import { dataTable } from "../ui/table.js";
import { drawer, modal, toast } from "../ui/overlay.js";
import { buildLookup } from "../core/lookup.js";
import importWizard from "./resources-import.js";

const ID_RE = /^[A-Za-z0-9_-]{2,40}$/;
const roomType = t => (t === "LAB" ? "Laboratory" : t === "CLASSROOM" ? "Classroom" : "No preference");

export default async function resourcesView({ main, params, user, router }) {
  const admin = user.role === "ADMIN";
  const type = params.type;
  const tabsAll = [...RESOURCE_TYPES, ...(admin ? ["utilisation", "import"] : [])];
  const host = h("div");
  mount(main, host);
  if (!tabsAll.includes(type)) { const nf = await import("./not-found.js"); mount(main); nf.default({ main }); return; }
  const labels = { ...Object.fromEntries(RESOURCE_TYPES.map(t => [t, RESOURCE_LABELS[t].plural])), utilisation: "Utilisation", import: "Import" };

  const header = () => [
    pageHeader({ title: "Resources", description: admin ? "Sections, faculty, rooms, subjects and teaching requirements that drive scheduling." : "Reference data for the institution. Read-only.",
      actions: admin && RESOURCE_TYPES.includes(type) ? [h("button", { class: "btn btn-primary", type: "button", onClick: () => openForm() }, icon("plus"), `Add ${RESOURCE_LABELS[type].singular}`)] : [] }),
    routeTabs(tabsAll.map(t => ({ label: labels[t], href: "/resources/" + t, current: t === type })), "Resource types")
  ];

  let catalog, table;

  // Reload data and redraw in place (no skeleton flash) after a save or delete.
  async function reload() {
    try { catalog = await loadCatalog(api, { force: true }); mount(host, header(), tableFor()); }
    catch (e) { mount(host, header(), errorState({ message: e.message, onRetry: boot })); }
  }

  async function boot() {
    mount(host, header(), skeleton(7));
    try {
      catalog = await loadCatalog(api, { force: true });
      if (type === "import") { mount(host, header(), importWizard({ catalog, onDone: () => { invalidateCatalog(); } , router })); return; }
      if (type === "utilisation") { await timetable.ensureLoaded(); mount(host, header(), utilisation()); return; }
      mount(host, header(), tableFor());
    } catch (e) { mount(host, header(), errorState({ message: e.message, onRetry: boot })); }
  }

  // ---- tables
  const actionsCol = () => admin ? [{ key: "_a", label: "", sortable: false, className: "col-actions", render: r => h("div", { class: "row", style: "justify-content:flex-end;flex-wrap:nowrap" },
    h("button", { class: "btn btn-ghost btn-sm", type: "button", onClick: () => openForm(r), "aria-label": `Edit ${r.name}` }, icon("pencil"), "Edit"),
    h("button", { class: "btn btn-ghost btn-sm", type: "button", onClick: () => confirmDelete(r), "aria-label": `Delete ${r.name}` }, icon("trash-2"))) }] : [];

  function tableFor() {
    const L = buildLookup(catalog);
    const idCol = { key: "id", label: "ID", render: r => h("span", { class: "mono" }, r.id) };
    const nameCol = { key: "name", label: "Name", render: r => h("b", {}, r.name) };
    const defs = {
      sections: [idCol, nameCol, { key: "size", label: "Students", render: r => h("span", { class: "tnum" }, r.size) }],
      rooms: [idCol, nameCol, { key: "type", label: "Type", render: r => badge(roomType(r.type), r.type === "LAB" ? "info" : "") }, { key: "capacity", label: "Seats", render: r => h("span", { class: "tnum" }, r.capacity) }],
      subjects: [idCol, nameCol, { key: "roomType", label: "Room needed", render: r => roomType(r.roomType) }],
      faculty: [idCol, nameCol,
        ...(admin || true ? [{ key: "max", label: "Weekly limit", value: r => r.maxSessionsPerWeek ?? -1, render: r => r.maxSessionsPerWeek != null ? h("span", { class: "tnum" }, `${r.maxSessionsPerWeek} sessions`) : h("span", { class: "muted" }, "—") }] : []),
        { key: "quals", label: "Can teach", value: r => (r.qualifiedSubjectIds || []).length, className: "hide-sm", render: r => r.qualifiedSubjectIds ? (r.qualifiedSubjectIds.length ? r.qualifiedSubjectIds.map(id => L.subjects.get(id)?.name || id).join(", ") : h("span", { class: "muted" }, "None")) : h("span", { class: "muted" }, "—") }],
      requirements: [nameCol, { key: "sectionId", label: "Section", value: r => L.sections.get(r.sectionId)?.name, render: r => L.sections.get(r.sectionId)?.name || r.sectionId },
        { key: "facultyId", label: "Faculty", value: r => L.faculty.get(r.facultyId)?.name, className: "hide-sm", render: r => L.faculty.get(r.facultyId)?.name || r.facultyId },
        { key: "sessionsPerWeek", label: "Sessions/week", render: r => h("span", { class: "tnum" }, r.sessionsPerWeek) },
        { key: "roomType", label: "Room", className: "hide-sm", render: r => roomType(r.roomType || L.subjects.get(r.subjectId)?.roomType) }]
    };
    const rows = catalog[type];
    const filters = type === "rooms" ? [{ key: "t", label: "Type", options: [{ value: "CLASSROOM", label: "Classroom" }, { value: "LAB", label: "Laboratory" }], test: (r, v) => r.type === v }] : [];
    table = dataTable({ columns: [...defs[type], ...actionsCol()], rows, label: labels[type], pageSize: 10, filters, searchText: r => `${r.id} ${r.name} ${r.sectionId || ""}`,
      empty: emptyState({ icon: "database", title: `No ${labels[type].toLowerCase()} yet`, text: admin ? `Add one, or import many at once from a CSV file.` : "Nothing has been set up yet.",
        action: admin ? h("div", { class: "row" }, h("button", { class: "btn btn-primary", type: "button", onClick: () => openForm() }, icon("plus"), `Add ${RESOURCE_LABELS[type].singular}`), h("a", { class: "btn", href: "/v2/resources/import", "data-link": true }, icon("upload"), "Import CSV")) : null }) });
    return h("div", {}, !admin && type === "requirements" ? alertBox({ kind: "info", text: "You can see your own teaching assignments here." }) : null, table.el);
  }

  // ---- add / edit drawer
  function openForm(record = null) {
    const L = buildLookup(catalog);
    const editing = Boolean(record);
    const errs = h("div");
    const f = {};
    const mk = (name, props) => (f[name] = h("input", { class: "input", id: "f-" + name, name, ...props }));
    const sel = (name, options, value) => (f[name] = h("select", { class: "select", id: "f-" + name, name }, options.map(o => h("option", { value: o.value, selected: String(o.value) === String(value ?? "") }, o.label))));
    const rows = [];
    rows.push(field({ label: "ID", id: "f-id", help: editing ? "IDs can't be changed after creation." : "2–40 letters, numbers, hyphens or underscores, e.g. CSE-C.", control: mk("id", { value: record?.id || "", maxlength: 40, disabled: editing, required: true, autocomplete: "off" }) }));
    if (type !== "requirements") rows.push(field({ label: "Name", id: "f-name", control: mk("name", { value: record?.name || "", maxlength: 120, required: true }) }));
    if (type === "sections") rows.push(field({ label: "Students", id: "f-size", control: mk("size", { type: "number", min: 1, max: 500, value: record?.size ?? 40 }) }));
    if (type === "rooms") {
      rows.push(field({ label: "Room type", id: "f-type", control: sel("type", [{ value: "CLASSROOM", label: "Classroom" }, { value: "LAB", label: "Laboratory" }], record?.type || "CLASSROOM") }));
      rows.push(field({ label: "Seats", id: "f-capacity", control: mk("capacity", { type: "number", min: 1, max: 1000, value: record?.capacity ?? 40 }) }));
    }
    if (type === "subjects") rows.push(field({ label: "Room requirement", id: "f-roomType", control: sel("roomType", [{ value: "", label: "No preference" }, { value: "CLASSROOM", label: "Classroom" }, { value: "LAB", label: "Laboratory" }], record?.roomType || "") }));
    let quals;
    if (type === "faculty") {
      rows.push(field({ label: "Weekly session limit", id: "f-max", help: "The scheduler never assigns more sessions than this.", control: mk("maxSessionsPerWeek", { type: "number", min: 1, max: 40, value: record?.maxSessionsPerWeek ?? 18 }) }));
      const chosen = new Set(record?.qualifiedSubjectIds || []);
      quals = h("div", { class: "check-grid", role: "group", "aria-label": "Subjects this faculty member can teach" }, catalog.subjects.length ? catalog.subjects.map(s => h("label", { class: "check" }, h("input", { type: "checkbox", value: s.id, checked: chosen.has(s.id) }), s.name)) : h("span", { class: "muted" }, "Add subjects first."));
      rows.push(h("div", { class: "field" }, h("span", { class: "field-label" }, "Can teach"), quals));
    }
    if (type === "requirements") {
      rows.push(field({ label: "Section", id: "f-sectionId", control: sel("sectionId", catalog.sections.map(s => ({ value: s.id, label: s.name })), record?.sectionId) }));
      rows.push(field({ label: "Subject", id: "f-subjectId", control: sel("subjectId", catalog.subjects.map(s => ({ value: s.id, label: s.name })), record?.subjectId) }));
      const facHelp = h("div", { class: "field-help", id: "fac-help" });
      rows.push(h("div", { class: "field" }, h("label", { for: "f-facultyId" }, "Faculty"), sel("facultyId", [], ""), facHelp));
      const refresh = () => {
        const subj = f.subjectId.value; const ok = catalog.faculty.filter(x => (x.qualifiedSubjectIds || []).includes(subj));
        const keep = f.facultyId.value || record?.facultyId;
        mount(f.facultyId, ok.map(x => h("option", { value: x.id, selected: x.id === keep }, x.name)));
        facHelp.textContent = ok.length ? "Only faculty qualified for this subject are listed." : "No faculty member is qualified for this subject yet. Edit a faculty member first.";
      };
      f.subjectId.addEventListener("change", () => { f.facultyId.value = ""; refresh(); }); refresh();
      rows.push(field({ label: "Sessions per week", id: "f-sessionsPerWeek", control: mk("sessionsPerWeek", { type: "number", min: 1, max: 10, value: record?.sessionsPerWeek ?? 2 }) }));
      rows.push(field({ label: "Room override", id: "f-roomType", help: "Leave on the default to use the subject's room requirement.", control: sel("roomType", [{ value: "", label: "Use subject requirement" }, { value: "CLASSROOM", label: "Classroom" }, { value: "LAB", label: "Laboratory" }], record?.roomType || "") }));
      rows.push(field({ label: "Name", id: "f-name", help: "Shown in lists. Filled in automatically if left blank.", control: mk("name", { value: record?.name || "", maxlength: 120 }) }));
    }

    function collect() {
      const v = {}; const bad = [];
      v.id = editing ? record.id : f.id.value.trim();
      if (!ID_RE.test(v.id)) bad.push([f.id, "Use 2–40 letters, numbers, hyphens or underscores."]);
      v.name = f.name?.value.trim();
      if (type === "requirements" && !v.name) v.name = `${L.subjects.get(f.subjectId.value)?.name || ""} · ${L.sections.get(f.sectionId.value)?.name || ""}`;
      if (!v.name) bad.push([f.name, "Enter a name."]);
      const num = (el, lo, hi, label) => { const n = Number(el.value); if (!Number.isInteger(n) || n < lo || n > hi) bad.push([el, `${label} must be a whole number from ${lo} to ${hi}.`]); return n; };
      if (type === "sections") v.size = num(f.size, 1, 500, "Students");
      if (type === "rooms") { v.type = f.type.value; v.capacity = num(f.capacity, 1, 1000, "Seats"); }
      if (type === "subjects") v.roomType = f.roomType.value || null;
      if (type === "faculty") { v.maxSessionsPerWeek = num(f.maxSessionsPerWeek, 1, 40, "Weekly limit"); v.qualifiedSubjectIds = [...quals.querySelectorAll("input:checked")].map(i => i.value); }
      if (type === "requirements") { v.sectionId = f.sectionId.value; v.subjectId = f.subjectId.value; v.facultyId = f.facultyId.value; v.sessionsPerWeek = num(f.sessionsPerWeek, 1, 10, "Sessions"); v.roomType = f.roomType.value || null;
        if (!v.facultyId) bad.push([f.facultyId, "Choose a faculty member who is qualified for this subject."]); }
      return { v, bad };
    }

    const form = h("form", { id: "res-form", class: "form-grid", novalidate: true, onSubmit: async e => {
      e.preventDefault();
      Object.values(f).forEach(el => el.removeAttribute("aria-invalid"));
      const { v, bad } = collect();
      if (bad.length) { bad.forEach(([el]) => el?.setAttribute("aria-invalid", "true")); mount(errs, alertBox({ kind: "danger", title: "Check the form", text: bad.map(b => b[1]).join(" ") })); bad[0][0]?.focus(); return; }
      const btn = d.el.querySelector("button[type=submit]"); btn.disabled = true; btn.setAttribute("aria-busy", "true");
      try {
        await api(editing ? `/api/catalog/${type}/${encodeURIComponent(record.id)}` : `/api/catalog/${type}`, { method: editing ? "PUT" : "POST", body: v });
        toast(editing ? "Changes saved." : `${RESOURCE_LABELS[type].singular[0].toUpperCase() + RESOURCE_LABELS[type].singular.slice(1)} added.`);
        d.close(); await reload();
      } catch (err) { mount(errs, alertBox({ kind: "danger", text: err.message })); btn.disabled = false; btn.removeAttribute("aria-busy"); }
    } }, errs, rows);
    const d = drawer({ title: editing ? `Edit ${RESOURCE_LABELS[type].singular}` : `Add ${RESOURCE_LABELS[type].singular}`, subtitle: editing ? record.name : null, content: form,
      footer: [h("button", { class: "btn", type: "button", onClick: () => d.close() }, "Cancel"), h("button", { class: "btn btn-primary", type: "submit", form: "res-form" }, editing ? "Save changes" : `Add ${RESOURCE_LABELS[type].singular}`)] });
  }

  // ---- delete with dependency awareness
  async function confirmDelete(r) {
    const reqs = catalog.requirements;
    const used = type === "sections" ? reqs.filter(x => x.sectionId === r.id) : type === "subjects" ? reqs.filter(x => x.subjectId === r.id) : type === "faculty" ? reqs.filter(x => x.facultyId === r.id) : [];
    const tt = timetable.get();
    const inTimetable = type === "rooms" ? tt.entries.filter(e => e.roomId === r.id).length : 0;
    let linkedUsers = [];
    if (type === "faculty") { try { linkedUsers = (await api("/api/auth/users")).users.filter(u => u.facultyId === r.id); } catch { /* the server still enforces this */ } }
    const blocked = used.length > 0 || linkedUsers.length > 0;
    const body = h("div", { class: "stack", style: "gap:10px" },
      used.length ? alertBox({ kind: "danger", title: `Can't delete ${r.name}`, text: `It's used by ${plural(used.length, "teaching requirement")}. Remove or reassign these first:`, children: h("ul", { style: "margin:6px 0 0;padding-left:18px" }, used.slice(0, 6).map(u => h("li", {}, u.name)), used.length > 6 ? h("li", {}, `and ${used.length - 6} more`) : null) })
        : h("p", {}, `Delete ${r.name}? This can't be undone.`),
      linkedUsers.length ? alertBox({ kind: "danger", title: `Can't delete ${r.name}`, text: `A user account is linked to this faculty member (${linkedUsers.map(u => u.email).join(", ")}). Linked accounts can't be removed or re-linked yet, so this record has to stay.` }) : null,
      !blocked && type === "subjects" ? alertBox({ kind: "info", text: "Faculty qualifications for this subject are removed too." }) : null,
      !blocked && inTimetable ? alertBox({ kind: "warning", text: `The working timetable has ${plural(inTimetable, "session")} in this room. Regenerate it after deleting.` }) : null,
      !blocked && type === "requirements" ? alertBox({ kind: "info", text: "Saved timetables keep their sessions. The next generated timetable will no longer include them." }) : null);
    const ok = await modal({ title: `Delete ${RESOURCE_LABELS[type].singular}`, content: body, actions: blocked ? [{ label: "Close", value: false }] : [{ label: "Cancel", value: false }, { label: "Delete", value: true, variant: "danger" }], initialFocus: ".dialog-foot button" });
    if (!ok) return;
    try { await api(`/api/catalog/${type}/${encodeURIComponent(r.id)}`, { method: "DELETE" }); toast(`${r.name} deleted.`); await reload(); }
    catch (e) { toast(e.message, "error"); }
  }

  // ---- utilisation
  function utilisation() {
    const t = timetable.get();
    const L = buildLookup(catalog);
    const slotsPerWeek = L.teachingSlots.length * DAYS.length;
    if (!t.entries.length) return h("div", { class: "panel" }, emptyState({ icon: "layers", title: "No timetable to measure", text: "Utilisation is calculated from the working timetable.", action: h("a", { class: "btn btn-primary", href: "/v2/timetable", "data-link": true }, "Go to timetable") }));
    const count = (key, id) => t.entries.filter(e => e[key] === id).length;
    const bar = (used, cap) => { const pct = cap ? Math.round(used / cap * 100) : 0; return h("div", { style: "min-width:140px" }, h("div", { class: "row-between", style: "font-size:12px" }, h("span", { class: "tnum" }, `${used} of ${cap}`), h("span", { class: "tnum muted" }, `${pct}%`)), h("div", { class: "bar" + (pct >= 90 ? " warn" : ""), role: "img", "aria-label": `${pct} percent` }, h("span", { style: `width:${Math.min(100, pct)}%` }))); };
    const mk = (label, list, key, cap) => h("div", { class: "panel" }, h("div", { class: "panel-head" }, h("div", {}, h("h2", {}, label), h("p", {}, "Share of weekly capacity used by the working timetable"))),
      h("div", { class: "table-wrap" }, h("table", { class: "table", "aria-label": label }, h("tbody", {}, list.map(x => h("tr", {}, h("td", {}, h("b", {}, x.name)), h("td", {}, bar(count(key, x.id), cap(x)))))))));
    return h("div", { class: "grid-even" }, mk("Rooms", catalog.rooms, "roomId", () => slotsPerWeek), mk("Faculty", catalog.faculty, "facultyId", x => x.maxSessionsPerWeek ?? slotsPerWeek));
  }

  await boot();
}
