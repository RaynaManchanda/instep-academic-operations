import { h, icon, mount, plural, formatDateTime } from "../core/dom.js";
import { api } from "../core/api.js";
import { loadCatalog } from "../core/store.js";
import { timetable, countGaps } from "../core/timetable-store.js";
import { buildLookup, sessionTitle, startMinutes } from "../core/lookup.js";
import { DAYS } from "../core/config.js";
import { pageHeader } from "../ui/page.js";
import { skeleton, errorState, emptyState, alertBox, badge } from "../ui/states.js";

const AUDIT = { SCHEDULE_CREATED: "Schedule created", VERSION_CREATED: "Version saved" };

export function nextSession(entries, slots, now = new Date()) {
  const dayIdx = (now.getDay() + 6) % 7; const mins = now.getHours() * 60 + now.getMinutes();
  const order = new Map(slots.map(s => [s.id, startMinutes(s.label)]));
  const cand = entries.map(e => ({ e, d: DAYS.indexOf(e.day), m: order.get(e.slotId) ?? 0 })).filter(x => x.d >= 0)
    .map(x => ({ ...x, rank: ((x.d - dayIdx + 7) % 7) * 1440 + x.m - mins })).filter(x => x.rank > 0).sort((a, b) => a.rank - b.rank);
  return cand[0]?.e || null;
}

export default async function overviewView({ main, user }) {
  const admin = user.role === "ADMIN";
  const host = h("div");
  mount(main, host);

  async function boot() {
    mount(host, skeleton(8));
    try {
      const catalog = await loadCatalog(api);
      await timetable.ensureLoaded();
      draw(catalog);
    } catch (e) { mount(host, errorState({ message: e.message, onRetry: boot })); }
  }

  function draw(catalog) {
    const t = timetable.get(); const L = buildLookup(catalog);
    const hour = new Date().getHours();
    const greeting = `${hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"}, ${user.displayName.split(" ")[0]}`;
    const entries = t.entries;
    const todayName = DAYS[(new Date().getDay() + 6) % 7];
    const isWeekday = new Date().getDay() % 6 !== 0;
    const todays = entries.filter(e => e.day === todayName).sort((a, b) => startMinutes(L.slots.get(a.slotId)?.label) - startMinutes(L.slots.get(b.slotId)?.label));
    const perDay = DAYS.map(d => entries.filter(e => e.day === d).length);
    const maxDay = Math.max(1, ...perDay);
    const status = timetable.status();

    const actions = admin
      ? [h("a", { class: "btn", href: "/v2/scenarios", "data-link": true }, icon("git-compare-arrows"), "Run scenario"), h("a", { class: "btn btn-primary", href: "/v2/timetable", "data-link": true }, icon("calendar-days"), "Open timetable")]
      : [h("a", { class: "btn btn-primary", href: "/v2/timetable", "data-link": true }, icon("calendar-days"), "Open my timetable")];
    const header = pageHeader({ title: admin ? greeting : `${greeting}`, description: admin ? "Where the timetable stands and what needs attention." : "Your week at a glance.", actions });

    // Setup checklist for admins on a fresh deployment
    const setup = [["Add sections", catalog.sections.length > 0, "/resources/sections"], ["Add rooms", catalog.rooms.length > 0, "/resources/rooms"], ["Add subjects", catalog.subjects.length > 0, "/resources/subjects"],
      ["Add faculty", catalog.faculty.length > 0, "/resources/faculty"], ["Add teaching requirements", catalog.requirements.length > 0, "/resources/requirements"], ["Generate and save a timetable", entries.length > 0 && Boolean(t.scheduleId), "/timetable"]];
    const setupDone = setup.every(s => s[1]);
    const checklist = admin && !setupDone ? h("div", { class: "panel", style: "margin-bottom:16px" }, h("div", { class: "panel-head" }, h("div", {}, h("h2", {}, "Finish setting up"), h("p", {}, `${setup.filter(s => s[1]).length} of ${setup.length} steps done`))),
      h("ul", { class: "list-rows" }, setup.map(([l, done, href]) => h("li", {}, h("span", { class: "row" }, icon(done ? "circle-check" : "circle-alert"), h("span", { class: done ? "muted" : "" }, l)), done ? badge("Done", "success") : h("a", { class: "btn btn-sm", href: "/v2" + href, "data-link": true }, "Start"))))) : null;

    let kpis;
    if (admin) {
      const facLoads = catalog.faculty.map(f => ({ f, n: entries.filter(e => e.facultyId === f.id).length })).sort((a, b) => b.n - a.n);
      const peak = facLoads[0];
      const gaps = countGaps(entries, catalog.slots);
      kpis = [
        kpi("Sessions placed", entries.length, entries.length ? `${plural(new Set(entries.map(e => e.sectionId)).size, "section")} covered` : "No timetable yet", "/timetable"),
        kpi("Unscheduled", t.unscheduled.length, t.unscheduled.length ? "Need attention" : "Everything placed", "/timetable", t.unscheduled.length ? "is-warn" : ""),
        kpi("Student gaps", gaps, gaps ? "Free periods between classes" : "No free periods between classes", "/timetable", gaps ? "is-warn" : ""),
        kpi("Busiest faculty", peak ? peak.n : 0, peak && peak.n ? `${peak.f.name}${peak.f.maxSessionsPerWeek ? ` · limit ${peak.f.maxSessionsPerWeek}` : ""}` : "—", "/resources/utilisation")];
    } else {
      const next = nextSession(entries, catalog.slots);
      kpis = [kpi("Sessions this week", entries.length, "Assigned to you", "/timetable"), kpi("Today", isWeekday ? todays.length : 0, isWeekday ? todayName : "No classes at the weekend", "/timetable"),
        kpi("Teaching days", new Set(entries.map(e => e.day)).size, "Days with a class", "/timetable"),
        kpi("Next class", next ? L.subjects.get(next.subjectId)?.name || next.subjectId : "—", next ? `${next.day} ${L.slots.get(next.slotId)?.label} · ${L.rooms.get(next.roomId)?.name}` : "Nothing scheduled", "/timetable")];
    }

    const week = h("div", { class: "panel" }, h("div", { class: "panel-head" }, h("div", {}, h("h2", {}, admin ? "This week" : "My week"), h("p", {}, "Sessions per day")), h("a", { href: "/v2/timetable", "data-link": true }, "View timetable")),
      entries.length ? h("div", { class: "panel-body stack", style: "gap:12px" }, DAYS.map((d, i) => h("div", { style: "display:grid;grid-template-columns:48px 1fr 32px;gap:12px;align-items:center" }, h("span", { class: d === todayName ? "" : "muted", style: d === todayName ? "font-weight:600" : "" }, d.slice(0, 3)),
        h("div", { class: "bar", role: "img", "aria-label": `${d}: ${perDay[i]} sessions` }, h("span", { style: `width:${Math.round(perDay[i] / maxDay * 100)}%` })), h("span", { class: "tnum" }, perDay[i]))))
        : emptyState({ icon: "calendar-days", title: admin ? "No timetable yet" : "No timetable published", text: admin ? "Generate one from the Timetable page." : "Your administrator hasn't saved a timetable yet.", action: admin ? h("a", { class: "btn btn-primary", href: "/v2/timetable", "data-link": true }, "Generate timetable") : null }));
    const today = h("div", { class: "panel" }, h("div", { class: "panel-head" }, h("div", {}, h("h2", {}, isWeekday ? `Today · ${todayName}` : "Today"), h("p", {}, isWeekday ? plural(todays.length, "session") : "No classes at the weekend"))),
      isWeekday && todays.length ? h("ul", { class: "list-rows" }, todays.map(e => h("li", {}, h("div", {}, h("b", {}, sessionTitle(e, L)), h("div", { class: "cell-sub" }, `${admin ? L.faculty.get(e.facultyId)?.name + " · " : ""}${L.rooms.get(e.roomId)?.name}`)), h("span", { class: "tnum cell-sub" }, L.slots.get(e.slotId)?.label)))) : emptyState({ icon: "clock", title: "Nothing scheduled today" }));

    // Needs attention
    const att = [];
    if (admin && status === "unsaved") att.push(alertBox({ kind: "warning", title: "Unsaved timetable changes", text: "They exist only in this browser tab.", action: h("a", { class: "btn btn-sm", href: "/v2/timetable", "data-link": true }, "Review") }));
    if (admin && t.unscheduled.length) att.push(alertBox({ kind: "warning", title: plural(t.unscheduled.length, "session") + " unscheduled", children: h("ul", { style: "margin:6px 0 0;padding-left:18px" }, t.unscheduled.slice(0, 3).map(u => h("li", {}, `${L.subjects.get(u.subjectId)?.name || u.subjectId} · ${L.sections.get(u.sectionId)?.name || u.sectionId}: ${u.reason}`))) }));
    if (timetable.isOldVersion()) att.push(alertBox({ kind: "info", text: `Showing version ${t.version}; version ${t.latestVersion} is the latest.` }));
    const attention = h("div", { class: "panel" }, h("div", { class: "panel-head" }, h("h2", {}, "Needs attention")), h("div", { class: "panel-body stack", style: "gap:10px" }, att.length ? att : h("div", { class: "row muted" }, icon("circle-check"), "All clear.")));

    const audit = t.detail?.audit || [];
    const activity = admin ? h("div", { class: "panel" }, h("div", { class: "panel-head" }, h("h2", {}, "Recent activity"), h("a", { href: "/v2/timetable/versions", "data-link": true }, "All versions")),
      audit.length ? h("ul", { class: "list-rows" }, audit.slice(0, 5).map(a => h("li", {}, h("div", {}, h("b", {}, AUDIT[a.eventType] || a.eventType), h("div", { class: "cell-sub" }, a.details?.note || "")), h("span", { class: "cell-sub" }, formatDateTime(a.createdAt))))) : emptyState({ icon: "history", title: "No activity yet", text: "Saved timetables and versions are listed here." })) : null;

    let util = null;
    if (admin && entries.length) {
      const slotsPerWeek = L.teachingSlots.length * DAYS.length;
      const top = (list, key, cap) => list.map(x => ({ x, n: entries.filter(e => e[key] === x.id).length, cap: cap(x) })).sort((a, b) => b.n / b.cap - a.n / a.cap).slice(0, 4);
      const rows = [...top(catalog.rooms, "roomId", () => slotsPerWeek).map(r => ({ ...r, kind: "Room" })), ...top(catalog.faculty, "facultyId", x => x.maxSessionsPerWeek || slotsPerWeek).map(r => ({ ...r, kind: "Faculty" }))];
      util = h("div", { class: "panel" }, h("div", { class: "panel-head" }, h("h2", {}, "Utilisation"), h("a", { href: "/v2/resources/utilisation", "data-link": true }, "Details")),
        h("ul", { class: "list-rows" }, rows.map(r => { const pct = Math.round(r.n / r.cap * 100); return h("li", { style: "display:grid;grid-template-columns:1fr 90px 40px" }, h("span", {}, r.x.name, h("span", { class: "cell-sub" }, " · " + r.kind)), h("div", { class: "bar" + (pct >= 90 ? " warn" : "") }, h("span", { style: `width:${Math.min(100, pct)}%` })), h("span", { class: "tnum cell-sub", style: "text-align:right" }, pct + "%")); })));
    }

    mount(host, header, checklist, h("div", { class: "grid-kpi" }, kpis), h("div", { class: "grid-2" }, h("div", { class: "stack" }, week, today), h("div", { class: "stack" }, attention, activity, util)));
  }
  await boot();
}

function kpi(label, value, sub, href, cls = "") {
  return h("a", { class: "kpi " + cls, href: "/v2" + href, "data-link": true }, h("span", { class: "kpi-label" }, label), h("span", { class: "kpi-value", style: String(value).length > 6 ? "font-size:20px" : null }, value), h("span", { class: "kpi-sub" }, sub));
}
