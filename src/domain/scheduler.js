import { DAYS, validateAssignment } from "./constraints.js";
import { scoreScenario } from "./scoring.js";

export function generateSchedule(catalog) {
  const entries = [];
  const unscheduled = [];
  const slots = catalog.slots.filter(slot => !slot.isBreak).sort((a, b) => a.order - b.order);
  const sessions = catalog.requirements.flatMap(requirement =>
    Array.from({ length: requirement.sessionsPerWeek }, (_, index) => ({
      id: `${requirement.id}-${index + 1}`, ...requirement
    }))
  );

  // Most constrained sessions are attempted first: labs, then larger sections.
  sessions.sort((a, b) => Number(b.roomType === "LAB") - Number(a.roomType === "LAB") ||
    (catalog.sections.find(s => s.id === b.sectionId)?.size ?? 0) -
    (catalog.sections.find(s => s.id === a.sectionId)?.size ?? 0));

  for (const session of sessions) {
    const section = catalog.sections.find(item => item.id === session.sectionId);
    const subject = catalog.subjects.find(item => item.id === session.subjectId);
    const faculty = catalog.faculty.find(item => item.id === session.facultyId);
    const candidateRooms = catalog.rooms.filter(room =>
      room.capacity >= section.size && (!subject.roomType || room.type === subject.roomType));
    let placed = false;

    for (const day of DAYS) {
      if (placed) break;
      for (const slot of slots) {
        if (placed) break;
        for (const room of candidateRooms) {
          const candidate = {
            id: session.id, requirementId: session.id, day, slotId: slot.id,
            sectionId: section.id, subjectId: subject.id, facultyId: faculty.id, roomId: room.id
          };
          if (validateAssignment(candidate, entries, catalog).valid) {
            entries.push(candidate);
            placed = true;
            break;
          }
        }
      }
    }
    if (!placed) unscheduled.push({ sessionId: session.id, sectionId: session.sectionId, subjectId: session.subjectId, reason: "No feasible day, slot and room combination was found." });
  }

  const score = scoreScenario(entries, entries, [], catalog);
  return { status: unscheduled.length ? "PARTIAL" : "FEASIBLE", entries, unscheduled, metrics: { scheduled: entries.length, unscheduled: unscheduled.length, studentGaps: score.gapCount } };
}

export function simulateDisruption({ entries, disruption, catalog }) {
  const affected = entries.filter(entry => isAffected(entry, disruption));
  const affectedIds = affected.map(entry => entry.id);
  if (!affected.length) {
    return { status: "NO_IMPACT", disruption, affectedIds, alternatives: [{ id: "ALT-0", label: "No changes required", score: { totalCost: 0, changes: [] }, entries }] };
  }

  const base = entries.filter(entry => !affectedIds.includes(entry.id));
  const alternatives = [];
  for (const entry of affected) {
    const candidates = candidateAssignments(entry, disruption, base, catalog);
    for (const candidate of candidates) {
      const trial = [...base, candidate];
      // Validate the full candidate schedule, not only the moved entry.
      if (!validateAssignment(candidate, base, catalog).valid) continue;
      const score = scoreScenario(entries, trial, affectedIds, catalog);
      alternatives.push({ id: `ALT-${alternatives.length + 1}`, label: describe(candidate, entry), score, entries: trial });
    }
  }

  alternatives.sort((a, b) => a.score.totalCost - b.score.totalCost);
  return {
    status: alternatives.length ? "ALTERNATIVES_FOUND" : "NO_FEASIBLE_ALTERNATIVE",
    disruption, affectedIds,
    alternatives: alternatives.slice(0, 5).map((item, index) => ({ ...item, rank: index + 1, recommended: index === 0 }))
  };
}

function isAffected(entry, disruption) {
  const timeMatches = entry.day === disruption.day && (!disruption.slotId || entry.slotId === disruption.slotId);
  if (disruption.type === "FACULTY_UNAVAILABLE") return entry.facultyId === disruption.entityId && timeMatches;
  if (disruption.type === "ROOM_UNAVAILABLE") return entry.roomId === disruption.entityId && timeMatches;
  if (disruption.type === "SECTION_CANCELLATION") return entry.sectionId === disruption.entityId && timeMatches;
  if (disruption.type === "CAMPUS_CLOSURE") return entry.day === disruption.day && (!disruption.slotId || entry.slotId === disruption.slotId);
  return false;
}

function candidateAssignments(entry, disruption, base, catalog) {
  const candidates = [];
  const days = disruption.type === "CAMPUS_CLOSURE" ? DAYS.filter(day => day !== disruption.day) : DAYS;
  const facultyOptions = disruption.type === "FACULTY_UNAVAILABLE"
    ? catalog.faculty.filter(item => item.id !== disruption.entityId).map(item => item.id)
    : [entry.facultyId];
  const roomOptions = disruption.type === "ROOM_UNAVAILABLE"
    ? catalog.rooms.filter(item => item.id !== disruption.entityId).map(item => item.id)
    : [entry.roomId];

  for (const day of days) for (const slot of catalog.slots.filter(item => !item.isBreak)) {
    for (const facultyId of facultyOptions) for (const roomId of roomOptions) {
      const candidate = { ...entry, day, slotId: slot.id, facultyId, roomId };
      if (candidate.day === entry.day && candidate.slotId === entry.slotId &&
          candidate.facultyId === entry.facultyId && candidate.roomId === entry.roomId) continue;
      if (disruption.type === "FACULTY_UNAVAILABLE" && facultyId === disruption.entityId) continue;
      if (disruption.type === "ROOM_UNAVAILABLE" && roomId === disruption.entityId) continue;
      candidates.push(candidate);
    }
  }
  return candidates;
}

function describe(next, previous) {
  return `Move ${previous.id} to ${next.day}, ${next.slotId}${next.roomId !== previous.roomId ? `, room ${next.roomId}` : ""}${next.facultyId !== previous.facultyId ? `, faculty ${next.facultyId}` : ""}`;
}
