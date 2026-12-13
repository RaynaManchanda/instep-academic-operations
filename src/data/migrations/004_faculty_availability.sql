ALTER TABLE academic_faculty
  ADD COLUMN IF NOT EXISTS max_sessions_per_week INTEGER NOT NULL DEFAULT 18
  CHECK (max_sessions_per_week BETWEEN 1 AND 40);

CREATE TABLE IF NOT EXISTS faculty_unavailable_slots (
  faculty_id VARCHAR(40) NOT NULL REFERENCES academic_faculty(id) ON DELETE CASCADE,
  day VARCHAR(12) NOT NULL CHECK (day IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday')),
  slot_id VARCHAR(20) NOT NULL,
  PRIMARY KEY (faculty_id, day, slot_id)
);

CREATE TABLE IF NOT EXISTS section_blocked_slots (
  section_id VARCHAR(40) NOT NULL REFERENCES academic_sections(id) ON DELETE CASCADE,
  day VARCHAR(12) NOT NULL CHECK (day IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday')),
  slot_id VARCHAR(20) NOT NULL,
  reason VARCHAR(120),
  PRIMARY KEY (section_id, day, slot_id)
);

CREATE INDEX IF NOT EXISTS idx_faculty_unavailable_day_slot
  ON faculty_unavailable_slots(day, slot_id);
CREATE INDEX IF NOT EXISTS idx_section_blocked_day_slot
  ON section_blocked_slots(day, slot_id);
