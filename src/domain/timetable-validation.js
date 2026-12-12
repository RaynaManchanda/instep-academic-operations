export function validateTimetableEntries(entries, catalog) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return { valid: false, error: "A timetable must contain at least one session." };
  }

  const ids = new Set();
  for (const entry of entries) {
    if (!entry || typeof entry.id !== "string" || !entry.id.trim()) {
      return { valid: false, error: "Every timetable session must have an ID." };
    }
    if (ids.has(entry.id)) {
      return { valid: false, error: "The timetable contains duplicate session IDs." };
    }
    ids.add(entry.id);
  }

  for (const entry of entries) {
    const otherEntries = entries.filter(item => item !== entry);
    const result = validateAssignment(entry, otherEntries, catalog);
    if (!result.valid) {
      return { valid: false, error: `Invalid session ${entry.id}: ${result.violations[0].message}` };
    }
  }

  return { valid: true };
}

import { validateAssignment } from "./constraints.js";
