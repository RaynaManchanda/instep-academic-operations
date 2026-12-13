export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

export function validateAssignment(candidate, entries, catalog) {
  const { day, slotId, sectionId, facultyId, roomId, subjectId } = candidate;
  const slot = catalog.slots.find(item => item.id === slotId);
  const section = catalog.sections.find(item => item.id === sectionId);
  const subject = catalog.subjects.find(item => item.id === subjectId);
  const room = catalog.rooms.find(item => item.id === roomId);

  if (!DAYS.includes(day)) return fail("INVALID_DAY", "The selected day is not an instructional day.");
  if (!slot) return fail("UNKNOWN_SLOT", "The selected time slot does not exist.");
  if (slot.isBreak) return fail("BREAK_SLOT", "Classes cannot be assigned during a protected break.");
  if (!section || !subject || !room) return fail("UNKNOWN_RESOURCE", "Section, subject or room was not found.");
  const faculty = catalog.faculty.find(item => item.id === facultyId);
  if (!faculty) return fail("UNKNOWN_FACULTY", "Faculty member was not found.");
  if (faculty.qualifiedSubjectIds && !faculty.qualifiedSubjectIds.includes(subjectId)) return fail("FACULTY_NOT_QUALIFIED", "Faculty member is not assigned to teach this subject.");
  const facultySessions = entries.filter(entry => entry.facultyId === facultyId).length;
  if (facultySessions >= (faculty.maxSessionsPerWeek ?? 40)) return fail("FACULTY_WORKLOAD_LIMIT", "Faculty member has reached their weekly teaching limit.");
  if ((catalog.facultyUnavailableSlots || []).some(item => item.facultyId === facultyId && item.day === day && item.slotId === slotId)) {
    return fail("FACULTY_UNAVAILABLE", "Faculty member is unavailable during this time slot.");
  }
  if ((catalog.sectionBlockedSlots || []).some(item => item.sectionId === sectionId && item.day === day && item.slotId === slotId)) {
    return fail("SECTION_BLOCKED", "This section has a protected block during this time slot.");
  }
  if (room.capacity < section.size) return fail("ROOM_CAPACITY", "Room capacity is below section size.");
  const requiredRoomType = candidate.roomType || subject.roomType;
  if (requiredRoomType && room.type !== requiredRoomType) return fail("ROOM_TYPE", `This session requires a ${requiredRoomType} room.`);

  const collision = entries.find(entry => entry.day === day && entry.slotId === slotId &&
    (entry.sectionId === sectionId || entry.facultyId === facultyId || entry.roomId === roomId));
  if (collision) {
    const resource = collision.sectionId === sectionId ? "SECTION" : collision.facultyId === facultyId ? "FACULTY" : "ROOM";
    return fail(`${resource}_CONFLICT`, `${resource.toLowerCase()} is already scheduled in this slot.`, collision.id);
  }
  return { valid: true, violations: [] };
}

function fail(code, message, conflictingEntryId = null) {
  return { valid: false, violations: [{ code, message, conflictingEntryId }] };
}
