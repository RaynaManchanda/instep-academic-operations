// Server-side data scoping. Faculty users get reference data, but not other people's
// availability, workload limits, qualifications or teaching assignments.
export function catalogForUser(catalog, user) {
  if (user?.role !== "FACULTY") return catalog;
  const own = user.facultyId;
  return {
    ...catalog,
    faculty: catalog.faculty.map(item => (item.id === own ? item : { id: item.id, name: item.name })),
    requirements: catalog.requirements.filter(item => item.facultyId === own),
    facultyUnavailableSlots: [],
    sectionBlockedSlots: []
  };
}

export function resourceListForUser(type, items, user) {
  if (user?.role !== "FACULTY") return items;
  if (type === "faculty") return items.map(item => (item.id === user.facultyId ? item : { id: item.id, name: item.name }));
  if (type === "requirements") return items.filter(item => item.facultyId === user.facultyId);
  return items;
}

export function scheduleSummaryForUser(schedule, user) {
  return user?.role === "FACULTY" ? { ...schedule, metrics: {} } : schedule;
}
