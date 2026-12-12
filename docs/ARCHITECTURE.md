# INSTEP architecture

## Current application

```text
Browser dashboard
  |-- sign-in, sign-out and role-aware workspace
  |-- weekly timetable and filters
  |-- academic resource manager
  |-- disruption planner and alternative preview
  |-- saved schedules and version history
  |
  v
Express API
  |-- academic catalogue and resource CRUD
  |-- schedule generation and scenario simulation
  |-- timetable validation
  |-- schedule and version endpoints
  |
  +---- Domain services
  |       |-- deterministic scheduler
  |       |-- hard constraints
  |       |-- disruption scoring
  |
  +---- Authentication services
  |       |-- bcrypt password hashing\n  |       |-- PostgreSQL-backed sessions\n  |       |-- CSRF and role middleware\n  |\n  +---- PostgreSQL\n          |-- academic_sections
          |-- academic_faculty
          |-- academic_rooms
          |-- academic_subjects
          |-- faculty_subject_qualifications
          |-- teaching_requirements
          |-- timetable_schedules
          |-- timetable_versions
          |-- app_users\n          |-- sessions\n          |-- app_users\n          |-- sessions\n          |-- schedule_audit_events
```

## Academic catalogue

The catalogue is loaded from PostgreSQL when a database connection is configured. Without a database, the scheduling prototype falls back to the synthetic in-code catalogue. The database catalogue includes sections, faculty, rooms, subjects, faculty-subject qualifications and weekly teaching requirements. The timetable generator uses these records directly.

Faculty qualifications are stored in a join table. A teaching requirement must reference an existing section, subject and faculty member, and the selected faculty member must be qualified for the subject. A requirement may specify a room type; when it does not, the subject's room type is used.

## Timetable persistence

A schedule is a named container. Each save creates a new numbered version with a JSONB timetable snapshot and metrics. Versions are not overwritten. Restoring a version appends a new version copied from the selected historical snapshot. The schedule write and audit event are committed together.

## Current limitations

The academic catalogue is now database-backed, but institution-level tenant isolation, faculty-specific timetable scoping, institutional data import, approval workflow and controlled timetable publishing are not implemented. The API now requires authentication; administrator-only operations are role protected. The scheduler remains a deterministic heuristic baseline; it does not guarantee a globally optimal timetable.
