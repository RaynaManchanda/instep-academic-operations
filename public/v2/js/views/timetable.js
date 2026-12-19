import { h, icon, mount, download, plural } from "../core/dom.js";
import { api } from "../core/api.js";
import { loadCatalog } from "../core/store.js";
import { timetable, countGaps } from "../core/timetable-store.js";
import { buildLookup, entriesToCsv, whenLabel, sessionTitle } from "../core/lookup.js";
import { DAYS } from "../core/config.js";
import { pageHeader, routeTabs } from "../ui/page.js";
import { skeleton, errorState, emptyState, alertBox, badge, field } from "../ui/states.js";
import { drawer, modal, confirmDialog, toast, openMenu } from "../ui/overlay.js";
import { timetableGrid, legendFor } from "../ui/timetable-grid.js";

export default async function timetableView({ main, user, router, query }) {
  const admin = user.role === "ADMIN";
  const ui = { kind: query.view || "section", id: query.id || "all", colorBy: "subject" };
  const host = h("div");
  mount(main, host);
  let unsub = null;

  async function boot() {
    mount(host, skeleton(8));
    try {
      const catalog = await loadCatalog(api);
      await timetable.ensureLoaded();
      draw(catalog);
      unsub?.(); unsub = timetable.subscribe(() => draw(catalog));
    } catch (e) { mount(host, errorState({ message: e.message, onRetry: boot })); }
  }

  function statusChip(t) {
    const s = timetable.status();
    if (s === "unsaved") return badge("Unsaved changes", "warning", true);
    if (s === "saved") return badge(timetable.isOldVersion() ? `Version ${t.version} (older)` : `Saved · version ${t.version}`, timetable.isOldVersion() ? "info" : "success", true);
    return badge("Not generated", "", true);
  }

  async function onGenerate() {
    if (timetable.isDirty() && !(await confirmDialog({ title: "Replace the working timetable?", message: "Generating builds a new timetable from your academic records. Your unsaved changes will be replaced. Saved versions are not affected.", confirmLabel: "Generate", danger: true }))) return;
    const btn = document.getElementById("gen-btn"); btn?.setAttribute("aria-busy", "true");
    try {
      const r = await timetable.generate();
      toast(r.unscheduled?.length ? `Generated with ${plural(r.unscheduled.length, "unplaced session")}.` : "Timetable generated.", r.unscheduled?.length ? "error" : "success");
    } catch (e) { toast(e.message, "error"); }
    finally { btn?.removeAttribute("aria-busy"); }
  }

  async function onSave() {
    const t = timetable.get();
    const hasTarget = Boolean(t.scheduleId);
    const noteIn = h("input", { class: "input", id: "save-note", maxlength: 240, value: "", placeholder: "e.g. Moved labs to the afternoon" });
    const nameIn = h("input", { class: "input", id: "save-name", maxlength: 120, value: hasTarget ? `${t.scheduleName} (copy)` : "CSE weekly timetable" });
    let asNew = !hasTarget;
    const nameField = h("div", { class: asNew ? "" : "hidden" }, field({ label: "Schedule name", id: "save-name", control: nameIn }));
    const choice = hasTarget ? h("div", { class: "stack", style: "gap:8px" },
      h("label", { class: "check" }, h("input", { type: "radio", name: "target", checked: true, onChange: () => { asNew = false; nameField.classList.add("hidden"); } }), h("span", {}, "Save as a new version of ", h("b", {}, t.scheduleName))),
      h("label", { class: "check" }, h("input", { type: "radio", name: "target", onChange: () => { asNew = true; nameField.classList.remove("hidden"); nameIn.focus(); } }), "Save as a new schedule")) : null;
    const err = h("div");
    const ok = await modal({
      title: hasTarget ? "Save timetable" : "Save new timetable",
      content: h("div", { class: "stack", style: "gap:12px" }, h("p", { class: "muted" }, hasTarget ? "Versions are append-only, so earlier versions stay available." : "This creates a new saved schedule with version 1."), choice,
        hasTarget ? field({ label: "Change note (optional)", id: "save-note", control: noteIn }) : null, nameField, err),
      actions: [{ label: "Cancel", value: false }, { label: "Save", value: true, variant: "primary" }],
      validate: () => { if (asNew && !nameIn.value.trim()) { mount(err, alertBox({ kind: "danger", text: "Enter a name for the schedule." })); return false; } return true; }
    });
    if (!ok) return;
    try { const r = await timetable.save({ name: nameIn.value.trim(), note: noteIn.value.trim(), asNew }); toast(`Saved as version ${timetable.get().version}.`); void r; }
    catch (e) { toast(e.message, "error"); }
  }

  function showSession(e, catalog, L) {
    const room = L.rooms.get(e.roomId), fac = L.faculty.get(e.facultyId), sec = L.sections.get(e.sectionId), subj = L.subjects.get(e.subjectId);
    const body = h("div", { class: "stack" },
      h("dl", { class: "dl" },
        h("dt", {}, "When"), h("dd", {}, `${e.day}, ${L.slots.get(e.slotId)?.label}`),
        h("dt", {}, "Section"), h("dd", {}, `${sec?.name} · ${sec?.size ?? "?"} students`),
        h("dt", {}, "Faculty"), h("dd", {}, fac?.name || e.facultyId),
        h("dt", {}, "Room"), h("dd", {}, `${room?.name} · ${room?.type === "LAB" ? "Laboratory" : "Classroom"} · ${room?.capacity} seats`),
        h("dt", {}, "Session ID"), h("dd", { class: "mono" }, e.id)),
      alertBox({ kind: "info", title: "Constraints satisfied", text: "No section, faculty or room clash; the room fits the section and matches the required type; the faculty member is qualified." }));
    const footer = [];
    if (admin) footer.push(h("button", { class: "btn", type: "button", onClick: () => { d.close(); router.go(`/scenarios?type=FACULTY_UNAVAILABLE&entity=${encodeURIComponent(e.facultyId)}&day=${e.day}&slot=${e.slotId}`); } }, icon("git-compare-arrows"), "Simulate disruption"));
    const d = drawer({ title: subj?.name || e.subjectId, subtitle: sec?.name, content: body, footer });
  }

  function draw(catalog) {
    const t = timetable.get();
    const L = buildLookup(catalog);
    const status = timetable.status();
    const entries = t.entries;
    const kindField = { section: "sections", faculty: "faculty", room: "rooms" }[ui.kind];
    const options = catalog[kindField] || [];
    if (ui.id !== "all" && !options.some(o => o.id === ui.id)) ui.id = "all";
    const schedules = timetable.schedules();
    const header = pageHeader({
      title: "Timetable", description: admin ? "Generate, review and save the weekly timetable." : "Your assigned sessions for the week. Read-only.",
      actions: [statusChip(t), admin ? h("button", { class: "btn", id: "gen-btn", type: "button", onClick: onGenerate }, icon("refresh-cw"), "Generate") : null,
        admin ? h("button", { class: "btn btn-primary", type: "button", disabled: !entries.length || status === "saved", onClick: onSave }, icon("save"), "Save") : null,
        h("button", { class: "btn btn-icon", type: "button", "aria-label": "More actions", "aria-haspopup": "menu", onClick: e => openMenu(e.currentTarget, [
          { label: "Export as CSV", icon: "download", disabled: !entries.length, onSelect: () => download("instep-timetable.csv", entriesToCsv(entries, catalog)) },
          { label: "Print", icon: "copy", disabled: !entries.length, onSelect: () => window.print() }]) }, icon("ellipsis"))]
    });
    const tabs = admin ? routeTabs([{ label: "Schedule", href: "/timetable", current: true }, { label: "Versions", href: "/timetable/versions" }], "Timetable sections") : null;

    const banners = [];
    if (status === "unsaved") banners.push(alertBox({ kind: "warning", title: "This timetable has unsaved changes", text: admin ? (t.scheduleId ? "Save to create a new version. Until then it exists only in this browser tab." : "Save it to keep it. Until then it exists only in this browser tab.") : "" }));
    if (timetable.isOldVersion()) banners.push(alertBox({ kind: "info", title: `You're viewing version ${t.version} of ${t.latestVersion}`, text: admin ? "Saving from here creates a new latest version." : "A newer version is available." }));
    if (t.unscheduled?.length) banners.push(alertBox({ kind: "warning", title: `${plural(t.unscheduled.length, "session")} could not be placed`, text: "See the list below for the reason for each." }));

    if (!entries.length) {
      mount(host, header, tabs, h("div", { class: "stack" }, ...banners, h("div", { class: "panel" }, emptyState({ icon: "calendar-days", title: admin ? "No timetable yet" : "No timetable has been published", text: admin ? "Generate a timetable from your sections, faculty, rooms and teaching requirements. Nothing is saved until you choose to." : "Your timetable will appear here once your administrator saves one.", action: admin ? h("button", { class: "btn btn-primary", type: "button", onClick: onGenerate }, icon("refresh-cw"), "Generate timetable") : null }))));
      return;
    }

    const seg = h("div", { class: "seg", role: "group", "aria-label": "View by" }, [["section", "Section"], ["faculty", "Faculty"], ["room", "Room"]].map(([k, l]) => h("button", { type: "button", "aria-pressed": String(ui.kind === k), onClick: () => { ui.kind = k; ui.id = "all"; draw(catalog); } }, l)));
    const entity = h("select", { class: "select input-sm", "aria-label": "Show", style: "width:auto;min-width:180px", onChange: e => { ui.id = e.target.value; draw(catalog); } },
      h("option", { value: "all" }, `All ${kindField}`), options.map(o => h("option", { value: o.id, selected: o.id === ui.id }, o.name)));
    const color = h("select", { class: "select input-sm", "aria-label": "Colour by", style: "width:auto", onChange: e => { ui.colorBy = e.target.value; draw(catalog); } },
      [["subject", "Colour: Subject"], ["section", "Colour: Section"], ["faculty", "Colour: Faculty"], ["roomtype", "Colour: Room type"]].map(([v, l]) => h("option", { value: v, selected: ui.colorBy === v }, l)));
    const picker = admin && schedules.length > 1 ? h("select", { class: "select input-sm", "aria-label": "Saved schedule", style: "width:auto;max-width:220px", onChange: async e => {
      if (timetable.isDirty() && !(await confirmDialog({ title: "Discard unsaved changes?", message: "Opening another schedule replaces the working timetable.", confirmLabel: "Open schedule", danger: true }))) { e.target.value = t.scheduleId; return; }
      try { await timetable.open(e.target.value); } catch (err) { toast(err.message, "error"); }
    } }, schedules.map(s => h("option", { value: s.id, selected: s.id === t.scheduleId }, s.name))) : null;

    const today = DAYS[(new Date().getDay() + 6) % 7] || null;
    const gaps = countGaps(entries, catalog.slots);
    const panel = h("div", { class: "panel" },
      h("div", { class: "panel-head" }, h("div", { class: "toolbar", style: "margin:0" }, seg, entity, color, picker),
        h("div", { class: "muted tnum", style: "font-size:13px" }, `${plural(entries.length, "session")} · ${plural(gaps, "student gap")}`)),
      h("div", { class: "panel-body", style: "padding:0" }, timetableGrid({ catalog, entries, view: { kind: ui.kind, id: ui.id }, colorBy: ui.colorBy, today: DAYS.includes(today) ? today : null, onSelect: e => showSession(e, catalog, L) })),
      h("div", { class: "panel-head", style: "border-top:1px solid var(--color-border);border-bottom:0" }, legendFor({ catalog, colorBy: ui.colorBy }), h("span", { class: "muted", style: "font-size:12px" }, "Select a session for details")));

    const unscheduled = t.unscheduled?.length ? h("div", { class: "panel" },
      h("div", { class: "panel-head" }, h("div", {}, h("h2", {}, "Unscheduled sessions"), h("p", {}, "No valid day, period and room was available for these."))),
      h("ul", { class: "list-rows" }, t.unscheduled.map(u => h("li", {}, h("div", {}, h("b", {}, `${L.subjects.get(u.subjectId)?.name || u.subjectId} · ${L.sections.get(u.sectionId)?.name || u.sectionId}`), h("div", { class: "cell-sub" }, u.reason || "No feasible placement.")), badge(u.sessionId, "warning"))))) : null;

    mount(host, header, tabs, h("div", { class: "stack" }, ...banners, panel, unscheduled));
  }

  await boot();
  return { cleanup: () => unsub?.() };
}
void whenLabel; void sessionTitle;
