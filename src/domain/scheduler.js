import { DAYS, validateAssignment } from "./constraints.js";
import { scoreScenario, countSectionGaps } from "./scoring.js";

export function generateSchedule(catalog) {
  const entries = [];
  const unscheduled = [];
  const slots = catalog.slots.filter(slot => !slot.isBreak).sort((a, b) => a.order - b.order);
  const sessions = catalog.requirements.flatMap(requirement =>
    Array.from({ length: requirement.sessionsPerWeek }, (_, index) => ({
      ...requirement, id: `${requirement.id}-${index + 1}`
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
    const requiredRoomType = session.roomType || subject.roomType;
    const candidateRooms = catalog.rooms.filter(room =>
      room.capacity >= section.size && (!requiredRoomType || room.type === requiredRoomType));
    let bestCandidate = null;
    let bestCost = Infinity;

    for (const day of DAYS) {
      for (const slot of slots) {
        for (const room of candidateRooms) {
          const candidate = {
            id: session.id, requirementId: session.id, day, slotId: slot.id,
            sectionId: section.id, subjectId: subject.id, facultyId: faculty.id,
            roomId: room.id, roomType: requiredRoomType
          };
          if (!validateAssignment(candidate, entries, catalog).valid) continue;
          const cost = placementCost([...entries, candidate], catalog);
          if (cost < bestCost) {
            bestCost = cost;
            bestCandidate = candidate;
          }
        }
      }
    }

    if (bestCandidate) entries.push(bestCandidate);
    else unscheduled.push({
      sessionId: session.id,
      sectionId: session.sectionId,
      subjectId: session.subjectId,
      reason: "No feasible day, slot and room combination was found."
    });
  }

  const score = scoreScenario(entries, entries, [], catalog);
  const distribution = getSectionDayDistribution(entries);
  return {
    status: unscheduled.length ? "PARTIAL" : "FEASIBLE",
    entries,
    unscheduled,
    metrics: {
      scheduled: entries.length,
      unscheduled: unscheduled.length,
      studentGaps: score.gapCount,
      sectionDayDistribution: distribution
    }
  };
}


function placementCost(entries, catalog) {
  const gaps = countSectionGaps(entries, catalog.slots);
  const sectionLoads = new Map();
  const facultyLoads = new Map();

  for (const entry of entries) {
    const sectionKey = `${entry.sectionId}|${entry.day}`;
    const facultyKey = `${entry.facultyId}|${entry.day}`;
    sectionLoads.set(sectionKey, (sectionLoads.get(sectionKey) || 0) + 1);
    facultyLoads.set(facultyKey, (facultyLoads.get(facultyKey) || 0) + 1);
  }

  const sectionConcentration = [...sectionLoads.values()].reduce((sum, load) => sum + load * load, 0);
  const facultyConcentration = [...facultyLoads.values()].reduce((sum, load) => sum + load * load, 0);
  return gaps * 20 + sectionConcentration * 2 + facultyConcentration;
}

function getSectionDayDistribution(entries) {
  const distribution = {};
  for (const entry of entries) {
    distribution[entry.sectionId] ||= {};
    distribution[entry.sectionId][entry.day] = (distribution[entry.sectionId][entry.day] || 0) + 1;
  }
  return distribution;
}

export function simulateDisruption({ entries, disruption, catalog }) {
  const affected = entries.filter(entry => isAffected(entry, disruption));
  const affectedIds = affected.map(entry => entry.id);
  if (!affected.length) {
    return { status: "NO_IMPACT", disruption, affectedIds, alternatives: [{ id: "ALT-0", label: "No changes required", score: { totalCost: 0, changes: [] }, entries }] };
  }

  const base = entries.filter(entry => !affectedIds.includes(entry.id));

  // A cancellation is an explicit proposal to remove affected sessions, not silently
  // move them elsewhere. The original timetable remains untouched.
  if (disruption.type === "SECTION_CANCELLATION") {
    return {
      status: "CANCELLATION_PROPOSAL",
      disruption,
      affectedIds,
      alternatives: [{
        id: "ALT-CANCEL",
        rank: 1,
        recommended: true,
        label: "Cancel the affected sessions",
        score: { totalCost: affected.length * 10, cancelledSessions: affected.length, changes: [] },
        entries: base
      }]
    };
  }

  // Beam search assigns every affected session. This avoids the earlier failure mode
  // where alternatives for one affected class accidentally dropped the other affected
  // classes from the proposed timetable.
  let beam = [{ entries: base, moved: [] }];
  const beamWidth = 30;
  for (const original of affected) {
    const nextBeam = [];
    for (const state of beam) {
      const candidates = candidateAssignments(original, disruption, state.entries, catalog)
        .sort((a, b) => localChangeCost(a, original) - localChangeCost(b, original))
        .slice(0, 80);
      for (const candidate of candidates) {
        if (!validateAssignment(candidate, state.entries, catalog).valid) continue;
        nextBeam.push({ entries: [...state.entries, candidate], moved: [...state.moved, candidate.id] });
      }
    }
    nextBeam.sort((a, b) =>
      scoreScenario(entries, a.entries, affectedIds, catalog).totalCost -
      scoreScenario(entries, b.entries, affectedIds, catalog).totalCost
    );
    beam = nextBeam.slice(0, beamWidth);
    if (!beam.length) break;
  }

  const alternatives = beam.map((state, index) => ({
    id: `ALT-${index + 1}`,
    label: `Reschedule all ${affected.length} affected session(s)`,
    score: scoreScenario(entries, state.entries, affectedIds, catalog),
    entries: state.entries
  })).sort((a, b) => a.score.totalCost - b.score.totalCost);

  return {
    status: alternatives.length ? "ALTERNATIVES_FOUND" : "NO_FEASIBLE_ALTERNATIVE",
    disruption, affectedIds,
    alternatives: alternatives.slice(0, 5).map((item, index) => ({ ...item, rank: index + 1, recommended: index === 0 }))
  };
}

function localChangeCost(candidate, original) {
  return (candidate.day !== original.day ? 4 : 0) +
    (candidate.slotId !== original.slotId ? 2 : 0) +
    (candidate.roomId !== original.roomId ? 1 : 0) +
    (candidate.facultyId !== original.facultyId ? 3 : 0);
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
  const days = DAYS;
  const facultyOptions = disruption.type === "FACULTY_UNAVAILABLE"
    ? catalog.faculty.filter(item => item.id !== disruption.entityId && (!item.qualifiedSubjectIds || item.qualifiedSubjectIds.includes(entry.subjectId))).map(item => item.id)
    : [entry.facultyId];
  const roomOptions = disruption.type === "ROOM_UNAVAILABLE"
    ? catalog.rooms.filter(item => item.id !== disruption.entityId).map(item => item.id)
    : [entry.roomId];

  for (const day of days) for (const slot of catalog.slots.filter(item => !item.isBreak)) {
    for (const facultyId of facultyOptions) for (const roomId of roomOptions) {
      const candidate = { ...entry, day, slotId: slot.id, facultyId, roomId };
      if (disruption.type === "CAMPUS_CLOSURE" &&
          candidate.day === disruption.day &&
          (!disruption.slotId || candidate.slotId === disruption.slotId)) continue;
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
