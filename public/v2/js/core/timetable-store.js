import { api } from "./api.js";
import { DAYS } from "./config.js";

// One shared "current timetable" so Overview, Timetable, Scenarios and Availability agree.
// Distinguishes: saved (matches a stored version), unsaved (changed or generated, not stored), and old (a non-latest version).
const empty = () => ({ loaded: false, entries: [], unscheduled: [], metrics: {}, scheduleId: null, scheduleName: "", versionId: null, version: null, latestVersion: null, savedKey: null, origin: "none" });
let state = empty();
let schedules = [];
let loading = null;
const listeners = new Set();

export const entriesKey = entries => JSON.stringify([...entries].map(e => [e.id, e.day, e.slotId, e.roomId, e.facultyId]).sort());
const emit = () => listeners.forEach(fn => fn(state));

export const timetable = {
  get: () => state,
  schedules: () => schedules,
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  isDirty: () => state.entries.length > 0 && entriesKey(state.entries) !== state.savedKey,
  isOldVersion: () => Boolean(state.version && state.latestVersion && state.version < state.latestVersion),
  status() {
    if (!state.entries.length && !state.scheduleId) return "none";
    return timetable.isDirty() ? "unsaved" : "saved";
  },
  reset() { state = empty(); schedules = []; loading = null; emit(); },

  async refreshSchedules() { schedules = (await api("/api/schedules")).schedules; return schedules; },

  async ensureLoaded() {
    if (state.loaded) return state;
    if (!loading) {
      loading = (async () => {
        await timetable.refreshSchedules();
        if (schedules.length) await timetable.open(schedules[0].id);
        else { state = { ...empty(), loaded: true }; emit(); }
      })().finally(() => { loading = null; });
    }
    await loading;
    return state;
  },

  async open(scheduleId, versionId = null) {
    const schedule = await api(`/api/schedules/${scheduleId}`);
    const version = (versionId && schedule.versions.find(v => v.id === versionId)) || schedule.versions[0];
    if (!version) throw new Error("This timetable has no saved versions.");
    state = {
      loaded: true, entries: version.entries, unscheduled: version.metrics?.unscheduledSessions || [], metrics: version.metrics || {},
      scheduleId: schedule.id, scheduleName: schedule.name, versionId: version.id, version: version.version,
      latestVersion: schedule.versions[0].version, savedKey: entriesKey(version.entries), origin: "saved", detail: schedule
    };
    emit();
    return state;
  },

  async generate() {
    const result = await api("/api/schedule/generate", { method: "POST", body: {} });
    state = { ...state, loaded: true, entries: result.entries, unscheduled: result.unscheduled || [], metrics: result.metrics || {}, origin: "generated", versionId: null };
    emit();
    return result;
  },

  /** Replace the working entries (e.g. a scenario proposal) without persisting. */
  setEntries(entries, origin = "edited", unscheduled = state.unscheduled) {
    state = { ...state, loaded: true, entries, unscheduled, origin };
    emit();
  },

  async save({ name, note, asNew = false } = {}) {
    const metrics = { ...state.metrics, unscheduledSessions: state.unscheduled };
    let result;
    if (state.scheduleId && !asNew) {
      result = await api(`/api/schedules/${state.scheduleId}/versions`, { method: "POST", body: { entries: state.entries, metrics, changeNote: note || "Saved from the timetable page" } });
      await timetable.refreshSchedules();
      await timetable.open(state.scheduleId);
    } else {
      result = await api("/api/schedules", { method: "POST", body: { name, entries: state.entries, metrics } });
      await timetable.refreshSchedules();
      await timetable.open(result.id);
    }
    return result;
  },

  async restore(scheduleId, versionId) {
    await api(`/api/schedules/${scheduleId}/restore`, { method: "POST", body: { versionId } });
    await timetable.refreshSchedules();
    await timetable.open(scheduleId);
  }
};

export function countGaps(entries, slots) {
  const order = new Map(slots.filter(s => !s.isBreak).map(s => [s.id, s.order]));
  const groups = new Map();
  for (const e of entries) {
    const key = `${e.sectionId}|${e.day}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(order.get(e.slotId));
  }
  let gaps = 0;
  for (const list of groups.values()) {
    const v = list.filter(Number.isFinite).sort((a, b) => a - b);
    for (let i = 1; i < v.length; i++) gaps += Math.max(0, v[i] - v[i - 1] - 1);
  }
  return gaps;
}
export { DAYS };
