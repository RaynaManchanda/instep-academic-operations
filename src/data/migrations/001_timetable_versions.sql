CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS timetable_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS timetable_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID NOT NULL REFERENCES timetable_schedules(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number > 0),
  entries JSONB NOT NULL CHECK (jsonb_typeof(entries) = 'array'),
  metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  change_note VARCHAR(240),
  created_by VARCHAR(120) NOT NULL DEFAULT 'local-demo',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (schedule_id, version_number)
);

CREATE TABLE IF NOT EXISTS schedule_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID NOT NULL REFERENCES timetable_schedules(id) ON DELETE CASCADE,
  version_id UUID REFERENCES timetable_versions(id) ON DELETE SET NULL,
  event_type VARCHAR(40) NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_timetable_versions_schedule
  ON timetable_versions (schedule_id, version_number DESC);

CREATE INDEX IF NOT EXISTS idx_schedule_audit_events_schedule
  ON schedule_audit_events (schedule_id, created_at DESC);
