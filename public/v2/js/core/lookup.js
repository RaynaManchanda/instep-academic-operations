// Lookup helpers over the academic catalogue.
export function buildLookup(catalog) {
  const by = list => new Map((list || []).map(i => [i.id, i]));
  return {
    sections: by(catalog.sections), faculty: by(catalog.faculty), rooms: by(catalog.rooms), subjects: by(catalog.subjects), slots: by(catalog.slots),
    teachingSlots: catalog.slots.filter(s => !s.isBreak),
    indexOf: (list, id) => Math.max(0, (list || []).findIndex(i => i.id === id))
  };
}
export function colorClass(entry, mode, catalog, L) {
  let i = 0;
  if (mode === "section") i = L.indexOf(catalog.sections, entry.sectionId);
  else if (mode === "faculty") i = L.indexOf(catalog.faculty, entry.facultyId);
  else if (mode === "roomtype") i = L.rooms.get(entry.roomId)?.type === "LAB" ? 1 : 0;
  else i = L.indexOf(catalog.subjects, entry.subjectId);
  return "dc-" + (i % 8);
}
export const csvCell = v => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
export function entriesToCsv(entries, catalog) {
  const L = buildLookup(catalog);
  const rows = [["Day", "Time", "Section", "Subject", "Faculty", "Room"], ...entries.map(e => [e.day, L.slots.get(e.slotId)?.label, L.sections.get(e.sectionId)?.name, L.subjects.get(e.subjectId)?.name, L.faculty.get(e.facultyId)?.name, L.rooms.get(e.roomId)?.name])];
  return rows.map(r => r.map(csvCell).join(",")).join("\r\n");
}
export function sessionTitle(entry, L) {
  return `${L.subjects.get(entry.subjectId)?.name || entry.subjectId} · ${L.sections.get(entry.sectionId)?.name || entry.sectionId}`;
}
export function whenLabel(entry, L) { return `${entry.day.slice(0, 3)} ${L.slots.get(entry.slotId)?.label || entry.slotId}`; }
export function startMinutes(label) { const m = /^(\d{1,2}):(\d{2})/.exec(label || ""); return m ? +m[1] * 60 + +m[2] : 0; }
