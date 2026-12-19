import { h, icon, mount, formatDateTime, plural } from "../core/dom.js";
import { api } from "../core/api.js";
import { timetable } from "../core/timetable-store.js";
import { pageHeader, routeTabs } from "../ui/page.js";
import { skeleton, errorState, emptyState, badge } from "../ui/states.js";
import { confirmDialog, toast } from "../ui/overlay.js";

const AUDIT = { SCHEDULE_CREATED: "Schedule created", VERSION_CREATED: "Version saved" };

export default async function versionsView({ main, router }) {
  const host = h("div");
  mount(main, host);
  let selected = null;

  async function boot() {
    mount(host, skeleton(6));
    try {
      await timetable.ensureLoaded();
      const schedules = timetable.schedules();
      selected = selected || timetable.get().scheduleId || schedules[0]?.id;
      await draw(schedules);
    } catch (e) { mount(host, errorState({ message: e.message, onRetry: boot })); }
  }

  async function draw(schedules) {
    const head = [pageHeader({ title: "Versions", description: "Every save creates a new version. Restoring an earlier version adds it as a new one, so history is never overwritten." }),
      routeTabs([{ label: "Schedule", href: "/timetable" }, { label: "Versions", href: "/timetable/versions", current: true }], "Timetable sections")];
    if (!selected) { mount(host, head, h("div", { class: "panel" }, emptyState({ icon: "history", title: "No saved timetables", text: "Save a timetable and its versions will be listed here.", action: h("a", { class: "btn btn-primary", href: "/v2/timetable", "data-link": true }, "Go to timetable") }))); return; }
    const detail = await api(`/api/schedules/${selected}`);
    const working = timetable.get();
    const picker = schedules.length > 1 ? h("select", { class: "select input-sm", "aria-label": "Schedule", style: "width:auto", onChange: e => { selected = e.target.value; boot(); } }, schedules.map(s => h("option", { value: s.id, selected: s.id === selected }, s.name))) : null;
    const latest = detail.versions[0]?.version;
    const table = h("div", { class: "panel" },
      h("div", { class: "panel-head" }, h("div", {}, h("h2", {}, detail.name), h("p", {}, plural(detail.versions.length, "version"))), picker),
      h("div", { class: "table-wrap" }, h("table", { class: "table", "aria-label": "Versions" },
        h("thead", {}, h("tr", {}, ["Version", "Change note", "Sessions", "Saved", ""].map(t => h("th", { scope: "col" }, t)))),
        h("tbody", {}, detail.versions.map(v => h("tr", {},
          h("td", {}, h("span", { class: "tnum", style: "font-weight:600" }, `v${v.version}`), " ", v.version === latest ? badge("Latest", "primary") : null, working.versionId === v.id ? badge("Open", "success") : null),
          h("td", {}, v.changeNote || "Saved timetable"),
          h("td", { class: "tnum" }, v.entries.length),
          h("td", { class: "muted" }, formatDateTime(v.createdAt)),
          h("td", { class: "col-actions" }, h("div", { class: "row", style: "justify-content:flex-end" },
            h("button", { class: "btn btn-sm", type: "button", onClick: () => openVersion(v) }, icon("eye"), "Open"),
            v.version !== latest ? h("button", { class: "btn btn-sm", type: "button", onClick: () => restore(v) }, icon("rotate-ccw"), "Restore") : null))))))));
    const activity = h("div", { class: "panel" }, h("div", { class: "panel-head" }, h("h2", {}, "Activity")),
      detail.audit.length ? h("ul", { class: "list-rows" }, detail.audit.map(a => h("li", {}, h("div", {}, h("b", {}, AUDIT[a.eventType] || a.eventType), h("div", { class: "cell-sub" }, a.details?.note || (a.details?.versionNumber ? `Version ${a.details.versionNumber}` : ""))), h("span", { class: "cell-sub" }, formatDateTime(a.createdAt)))))
        : emptyState({ title: "No activity yet" }));
    mount(host, head, h("div", { class: "grid-2" }, table, activity));
  }

  async function openVersion(v) {
    if (timetable.isDirty() && !(await confirmDialog({ title: "Discard unsaved changes?", message: "Opening a version replaces the working timetable.", confirmLabel: "Open version", danger: true }))) return;
    try { await timetable.open(selected, v.id); router.go("/timetable"); } catch (e) { toast(e.message, "error"); }
  }
  async function restore(v) {
    if (!(await confirmDialog({ title: `Restore version ${v.version}?`, message: `This saves the contents of version ${v.version} as a new latest version. Nothing is deleted.`, confirmLabel: "Restore as new version" }))) return;
    try { await timetable.restore(selected, v.id); toast("Restored as a new version."); boot(); } catch (e) { toast(e.message, "error"); }
  }
  await boot();
}
