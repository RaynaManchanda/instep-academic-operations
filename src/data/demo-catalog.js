export const demoCatalog = {
  slots: [
    { id: "P1", label: "09:00–10:00", order: 1 },
    { id: "P2", label: "10:00–11:00", order: 2 },
    { id: "BREAK", label: "11:00–11:30", order: 2.5, isBreak: true },
    { id: "P3", label: "11:30–12:30", order: 3 },
    { id: "P4", label: "12:30–13:30", order: 4 },
    { id: "P5", label: "14:00–15:00", order: 5 }
  ],
  sections: [
    { id: "CSE-A", name: "CSE A", size: 42 },
    { id: "CSE-B", name: "CSE B", size: 36 }
  ],
  faculty: [
    { id: "F-01", name: "Dr. Asha Rao", maxSessionsPerWeek: 18, qualifiedSubjectIds: ["CS-201"] },
    { id: "F-02", name: "Prof. Kabir Sen", maxSessionsPerWeek: 16, qualifiedSubjectIds: ["CS-202"] },
    { id: "F-03", name: "Dr. Meera Iyer", maxSessionsPerWeek: 18, qualifiedSubjectIds: ["CS-203", "CS-201"] }
  ],
  rooms: [
    { id: "R-101", name: "Lecture Hall 101", type: "CLASSROOM", capacity: 60 },
    { id: "R-102", name: "Room 102", type: "CLASSROOM", capacity: 40 },
    { id: "LAB-1", name: "Computing Lab 1", type: "LAB", capacity: 48 }
  ],
  subjects: [
    { id: "CS-201", name: "Data Structures", roomType: "CLASSROOM" },
    { id: "CS-202", name: "Database Systems Lab", roomType: "LAB" },
    { id: "CS-203", name: "Computer Networks", roomType: "CLASSROOM" }
  ],
  facultyUnavailableSlots: [],
  sectionBlockedSlots: [],
  requirements: [
    { id: "REQ-1", sectionId: "CSE-A", subjectId: "CS-201", facultyId: "F-01", sessionsPerWeek: 3 },
    { id: "REQ-2", sectionId: "CSE-A", subjectId: "CS-202", facultyId: "F-02", roomType: "LAB", sessionsPerWeek: 2 },
    { id: "REQ-3", sectionId: "CSE-B", subjectId: "CS-203", facultyId: "F-03", sessionsPerWeek: 3 },
    { id: "REQ-4", sectionId: "CSE-B", subjectId: "CS-202", facultyId: "F-02", roomType: "LAB", sessionsPerWeek: 2 }
  ]
};
