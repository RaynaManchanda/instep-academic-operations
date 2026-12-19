import { h, icon, mount, plural } from "../core/dom.js";
import { api } from "../core/api.js";
import { loadCatalog } from "../core/store.js";
import { timetable } from "../core/timetable-store.js";
import { DAYS } from "../core/config.js";
import { buildLookup } from "../core/lookup.js";
import { guards } from "../core/guards.js";
import { pageHeader, routeTabs } from "../ui/page.js";
import { skeleton, errorState, emptyState, alertBox, badge } from "../ui/states.js";
import { confirmDialog, toast } from "../ui/overlay.js";
import { debounce } from "../core/dom.js";

export default async function availabilityView({ main, params, query, router }) {
  const kind = params.kind;
  if (!["faculty", "sections"].includes(kind)) { const nf = await import("./not-found.js"); nf.default({ main }); return; }
  const isFaculty = kind === "faculty";
  const host = h("div");
  mount(main, host);
  let catalog, L, selectedId = null, working = new Set(), saved = new Set(), reasons = new Map(), savedReasons = new Map(), q = "", saving = false, banner = null;
  const key = (d, s) => d + "|" + s;

  const dirty = () => working.size !== saved.size || [...working].some(k => !saved.has(k)) || (!isFaculty && [...working].some(k => (reasons.get(k) || "") !== (savedReasons.get(k) || "")));
  guards.set({ isDirty: dirty, message: "You have unsaved availability changes. They will be lost if you leave." });

  const records = () => (isFaculty ? catalog.faculty : catalog.sections);
  const slotsFor = id => (isFaculty ? catalog.facultyUnavailableSlots : catalog.sectionBlockedSlots).filter(x => (isFaculty ? x.facultyId : x.sectionId) === id);
  const countFor = id => slotsFor(id).length;

  function select(id) {
    selectedId = id; working = new Set(); reasons = new Map(); savedReasons = new Map();
    for (const s of slotsFor(id)) { const k = key(s.day, s.slotId); working.add(k); if (s.reason) { reasons.set(k, s.reason); savedReasons.set(k, s.reason); } }
    saved = new Set(working); banner = null;
    history.replaceState({}, "", `/v2/availability/${kind}?id=${encodeURIComponent(id)}`);
  }

  async function boot() {
    mount(host, skeleton(8));
    try {
      catalog = await loadCatalog(api, { force: true }); L = buildLookup(catalog);
      await timetable.ensureLoaded().catch(() => {});
      const list = records();
      if (list.length) select(list.some(r => r.id === (selectedId || query.id)) ? (selectedId || query.id) : list[0].id);
      draw();
    } catch (e) { mount(host, errorState({ message: e.message, onRetry: boot })); }
  }

  async function choose(id) {
    if (id === selectedId) return;
    if (dirty() && !(await confirmDialog({ title: "Discard unsaved changes?", message: "You've changed this grid but haven't saved. Switching discards those changes.", confirmLabel: "Discard changes", cancelLabel: "Keep editing", danger: true }))) return;
    select(id); draw();
  }

  function conflicts() {
    const field = isFaculty ? "facultyId" : "sectionId";
    return timetable.get().entries.filter(e => e[field] === selectedId && working.has(key(e.day, e.slotId)));
  }

  function grid() {
    const cells = new Map();
    let painting = null;
    const field = isFaculty ? "facultyId" : "sectionId";
    const conflictKeys = new Set(timetable.get().entries.filter(e => e[field] === selectedId).map(e => key(e.day, e.slotId)));
    const setCell = (k, on) => { on ? working.add(k) : working.delete(k); const b = cells.get(k); if (b) { b.setAttribute("aria-pressed", String(on)); b.classList.toggle("is-conflict", on && conflictKeys.has(k)); } };
    const slots = L.teachingSlots;
    const table = h("table", { class: "avail", role: "grid", "aria-label": `${isFaculty ? "Unavailable" : "Blocked"} periods` },
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, ""), DAYS.map(d => h("th", { scope: "col" }, h("button", { type: "button", "aria-label": `Toggle all of ${d}`, onClick: () => { const all = slots.every(s => working.has(key(d, s.id))); slots.forEach(s => setCell(key(d, s.id), !all)); refreshMeta(); } }, d.slice(0, 3)))))),
      h("tbody", {}, slots.map(s => h("tr", {}, h("th", { scope: "row", class: "rowh" }, h("button", { type: "button", "aria-label": `Toggle all of ${s.label}`, onClick: () => { const all = DAYS.every(d => working.has(key(d, s.id))); DAYS.forEach(d => setCell(key(d, s.id), !all)); refreshMeta(); } }, s.label)),
        DAYS.map(d => { const k = key(d, s.id); const b = h("button", { type: "button", class: "cell" + (working.has(k) && conflictKeys.has(k) ? " is-conflict" : ""), "aria-pressed": String(working.has(k)), "aria-label": `${d} ${s.label}`, dataset: { k },
          onPointerDown: e => { if (e.pointerType === "mouse" && e.button !== 0) return; e.preventDefault(); painting = !working.has(k); setCell(k, painting); b.setPointerCapture?.(e.pointerId); },
          onClick: e => { if (e.detail === 0) { setCell(k, !working.has(k)); refreshMeta(); } } }, working.has(k) ? icon("lock") : null);
          cells.set(k, b); return h("td", {}, b); })))));
    const paintAt = e => { if (painting === null) return; const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.(".cell"); if (el && el.dataset.k) setCell(el.dataset.k, painting); };
    table.addEventListener("pointermove", paintAt);
    const end = () => { if (painting !== null) { painting = null; refreshMeta(); } };
    table.addEventListener("pointerup", end); table.addEventListener("pointercancel", end);
    // Keep the lock icon in sync with state after painting
    const syncIcons = () => cells.forEach((b, k) => { b.querySelector("svg")?.remove(); if (working.has(k)) b.append(icon("lock")); });
    table._sync = syncIcons;
    return table;
  }

  let metaHost;
  function refreshMeta() {
    host.querySelectorAll(".avail")[0]?._sync?.();
    if (!metaHost) return;
    const hit = conflicts();
    mount(metaHost,
      hit.length ? alertBox({ kind: "warning", title: `${plural(hit.length, "scheduled session")} fall${hit.length === 1 ? "s" : ""} on these periods`, text: "Highlighted cells are in use in the working timetable. Saving is allowed; regenerate the timetable afterwards to respect the new constraints.",
        children: h("ul", { style: "margin:6px 0 0;padding-left:18px" }, hit.slice(0, 4).map(e => h("li", {}, `${e.day} ${L.slots.get(e.slotId)?.label} · ${L.subjects.get(e.subjectId)?.name} (${L.sections.get(e.sectionId)?.name})`)), hit.length > 4 ? h("li", {}, `and ${hit.length - 4} more`) : null) }) : null);
    const bar = host.querySelector("#save-slot");
    if (bar) mount(bar, dirty() ? saveBar() : null);
    if (!isFaculty) drawReasons();
  }

  const reasonHost = h("div");
  function drawReasons() {
    const ks = [...working].sort((a, b) => DAYS.indexOf(a.split("|")[0]) - DAYS.indexOf(b.split("|")[0]) || a.localeCompare(b));
    mount(reasonHost, ks.length ? h("div", { class: "stack", style: "gap:8px;margin-top:16px" }, h("h3", {}, "Reasons (optional)"),
      ks.map(k => { const [d, s] = k.split("|"); return h("div", { class: "row", style: "flex-wrap:nowrap" }, h("span", { style: "width:150px;flex:none;font-size:13px" }, `${d.slice(0, 3)} ${L.slots.get(s)?.label}`),
        h("input", { class: "input input-sm", maxlength: 120, "aria-label": `Reason for ${d} ${L.slots.get(s)?.label}`, value: reasons.get(k) || "", placeholder: "e.g. Department activity", onInput: debounce(e => { reasons.set(k, e.target.value.trim()); const bar = host.querySelector("#save-slot"); if (bar) mount(bar, dirty() ? saveBar() : null); }, 120) })); })) : null);
  }

  function saveBar() {
    return h("div", { class: "save-bar", role: "region", "aria-label": "Unsaved changes" }, h("span", {}, "You have unsaved changes"),
      h("div", { class: "row" }, h("button", { class: "btn btn-sm", type: "button", disabled: saving, onClick: () => { select(selectedId); draw(); } }, "Discard"),
        h("button", { class: "btn btn-primary btn-sm", type: "button", disabled: saving, "aria-busy": saving ? "true" : false, onClick: save }, icon("save"), "Save changes")));
  }

  async function save() {
    saving = true; refreshMeta();
    const slots = [...working].map(k => { const [day, slotId] = k.split("|"); const r = reasons.get(k); return { day, slotId, ...(!isFaculty && r ? { reason: r } : {}) }; });
    const hits = conflicts().length;
    try {
      await api(`/api/availability/${kind}/${encodeURIComponent(selectedId)}`, { method: "PUT", body: { slots } });
      catalog = await loadCatalog(api, { force: true });
      select(selectedId);
      banner = hits ? alertBox({ kind: "warning", title: `Saved. ${plural(hits, "session")} in the working timetable now conflict.`, text: "Regenerate the timetable to apply the new constraints.", action: h("a", { class: "btn btn-sm", href: "/v2/timetable", "data-link": true }, "Open timetable") }) : alertBox({ kind: "success", text: "Availability saved. No scheduled sessions are affected." });
      toast("Availability saved.");
    } catch (e) { banner = alertBox({ kind: "danger", text: e.message }); }
    saving = false; draw();
  }

  function draw() {
    const head = [pageHeader({ title: "Availability", description: "Mark periods when a faculty member can't teach or a section can't have classes. Both are hard rules for the scheduler." }),
      routeTabs([{ label: "Faculty", href: "/availability/faculty", current: isFaculty }, { label: "Sections", href: "/availability/sections", current: !isFaculty }], "Availability type")];
    const list = records().filter(r => r.name.toLowerCase().includes(q));
    if (!records().length) { mount(host, head, h("div", { class: "panel" }, emptyState({ icon: "clock", title: `No ${kind} yet`, text: "Add records first.", action: h("a", { class: "btn btn-primary", href: "/v2/resources/" + kind, "data-link": true }, "Go to resources") }))); return; }
    const master = h("div", { class: "panel" }, h("div", { class: "panel-head" }, h("div", { class: "input-wrap", style: "flex:1" }, icon("search"), h("input", { class: "input", type: "search", placeholder: `Search ${kind}…`, "aria-label": `Search ${kind}`, value: q, onInput: debounce(e => { q = e.target.value.trim().toLowerCase(); draw(); document.querySelector('input[type="search"]')?.focus(); }, 150) }))),
      h("div", { class: "master" }, list.length ? list.map(r => h("button", { type: "button", "aria-current": String(r.id === selectedId), onClick: () => choose(r.id) }, h("span", {}, r.name), countFor(r.id) ? badge(plural(countFor(r.id), "period"), r.id === selectedId ? "primary" : "") : h("span", { class: "cell-sub" }, "None"))) : emptyState({ icon: "search", title: "No matches" })));
    const rec = records().find(r => r.id === selectedId);
    metaHost = h("div");
    const detail = h("div", { class: "panel" },
      h("div", { class: "panel-head" }, h("div", {}, h("h2", {}, rec?.name || ""), h("p", {}, isFaculty ? `Weekly limit: ${rec?.maxSessionsPerWeek ?? 18} sessions. Edit it under Resources.` : `${rec?.size ?? ""} students`)),
        h("div", { class: "legend" }, h("span", {}, h("i", { style: "background:var(--color-danger)" }), isFaculty ? "Unavailable" : "Blocked"), h("span", {}, h("i", { style: "background:var(--color-warning)" }), "In use now"))),
      h("div", { class: "panel-body" }, h("div", { class: "stack" }, banner, h("p", { class: "muted", style: "font-size:13px" }, "Click or drag across periods. Use a day or time heading to toggle a whole row or column."),
        h("div", { class: "table-wrap" }, grid()), metaHost, reasonHost)),
      h("div", { id: "save-slot", style: "padding:0 16px 8px" }));
    mount(host, head, h("div", { class: "master-detail" }, master, detail));
    refreshMeta();
  }

  await boot();
  return { cleanup: () => guards.clear() };
}
