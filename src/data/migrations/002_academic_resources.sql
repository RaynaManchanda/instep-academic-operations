CREATE TABLE IF NOT EXISTS academic_sections (
  id VARCHAR(40) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  size INTEGER NOT NULL CHECK (size > 0)
);

CREATE TABLE IF NOT EXISTS academic_faculty (
  id VARCHAR(40) PRIMARY KEY,
  name VARCHAR(120) NOT NULL
);

CREATE TABLE IF NOT EXISTS academic_rooms (
  id VARCHAR(40) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  type VARCHAR(20) NOT NULL CHECK (type IN ('CLASSROOM', 'LAB')),
  capacity INTEGER NOT NULL CHECK (capacity > 0)
);

CREATE TABLE IF NOT EXISTS academic_subjects (
  id VARCHAR(40) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  room_type VARCHAR(20) CHECK (room_type IN ('CLASSROOM', 'LAB'))
);

CREATE TABLE IF NOT EXISTS faculty_subject_qualifications (
  faculty_id VARCHAR(40) NOT NULL REFERENCES academic_faculty(id) ON DELETE CASCADE,
  subject_id VARCHAR(40) NOT NULL REFERENCES academic_subjects(id) ON DELETE CASCADE,
  PRIMARY KEY (faculty_id, subject_id)
);

CREATE TABLE IF NOT EXISTS teaching_requirements (
  id VARCHAR(40) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  section_id VARCHAR(40) NOT NULL REFERENCES academic_sections(id) ON DELETE RESTRICT,
  subject_id VARCHAR(40) NOT NULL REFERENCES academic_subjects(id) ON DELETE RESTRICT,
  faculty_id VARCHAR(40) NOT NULL REFERENCES academic_faculty(id) ON DELETE RESTRICT,
  sessions_per_week INTEGER NOT NULL CHECK (sessions_per_week BETWEEN 1 AND 10),
  room_type VARCHAR(20) CHECK (room_type IN ('CLASSROOM', 'LAB'))
);

CREATE INDEX IF NOT EXISTS idx_teaching_requirements_section
  ON teaching_requirements(section_id);
CREATE INDEX IF NOT EXISTS idx_faculty_qualifications_subject
  ON faculty_subject_qualifications(subject_id);

INSERT INTO academic_sections (id, name, size) VALUES
  ('CSE-A', 'CSE A', 42),
  ('CSE-B', 'CSE B', 36)
ON CONFLICT (id) DO NOTHING;

INSERT INTO academic_faculty (id, name) VALUES
  ('F-01', 'Dr. Asha Rao'),
  ('F-02', 'Prof. Kabir Sen'),
  ('F-03', 'Dr. Meera Iyer')
ON CONFLICT (id) DO NOTHING;

INSERT INTO academic_rooms (id, name, type, capacity) VALUES
  ('R-101', 'Lecture Hall 101', 'CLASSROOM', 60),
  ('R-102', 'Room 102', 'CLASSROOM', 40),
  ('LAB-1', 'Computing Lab 1', 'LAB', 48)
ON CONFLICT (id) DO NOTHING;

INSERT INTO academic_subjects (id, name, room_type) VALUES
  ('CS-201', 'Data Structures', 'CLASSROOM'),
  ('CS-202', 'Database Systems Lab', 'LAB'),
  ('CS-203', 'Computer Networks', 'CLASSROOM')
ON CONFLICT (id) DO NOTHING;

INSERT INTO faculty_subject_qualifications (faculty_id, subject_id) VALUES
  ('F-01', 'CS-201'),
  ('F-02', 'CS-202'),
  ('F-03', 'CS-203'),
  ('F-03', 'CS-201')
ON CONFLICT DO NOTHING;

INSERT INTO teaching_requirements (id, name, section_id, subject_id, faculty_id, sessions_per_week, room_type) VALUES
  ('REQ-1', 'Data Structures · CSE A', 'CSE-A', 'CS-201', 'F-01', 3, 'CLASSROOM'),
  ('REQ-2', 'Database Systems Lab · CSE A', 'CSE-A', 'CS-202', 'F-02', 2, 'LAB'),
  ('REQ-3', 'Computer Networks · CSE B', 'CSE-B', 'CS-203', 'F-03', 3, 'CLASSROOM'),
  ('REQ-4', 'Database Systems Lab · CSE B', 'CSE-B', 'CS-202', 'F-02', 2, 'LAB')
ON CONFLICT (id) DO NOTHING;
