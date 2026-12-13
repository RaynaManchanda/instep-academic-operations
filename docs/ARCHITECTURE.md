# INSTEP architecture

## Current application

```text
Browser dashboard
  |-- sign-in, sign-out and role-aware workspace
  |-- weekly timetable and filters
  |-- academic resource manager
  |-- administrator account management
  |-- disruption planner and alternative preview
  |-- saved schedules and version history
  |
  v
Express API
  |-- academic catalogue and resource CRUD
  |-- schedule generation and scenario simulation
  |-- timetable validation and persistence
  |-- administrator and faculty account endpoints
  |
  +---- Authentication services
  |       |-- bcrypt password hashing
  |       |-- PostgreSQL-backed sessions
  |       |-- CSRF and role middleware
  |
  +---- Domain services
  |       |-- deterministic scheduler
  |       |-- hard constraints
  |       |-- disruption scoring
  |
  +---- PostgreSQL
          |-- academic_sections
          |-- academic_faculty
          |-- academic_rooms
          |-- academic_subjects
          |-- faculty_subject_qualifications
          |-- teaching_requirements
          |-- timetable_schedules
          |-- timetable_versions
          |-- schedule_audit_events
          |-- app_users
          |-- sessions
```

## Academic catalogue

The catalogue is loaded from PostgreSQL when a database connection is configured. Without a database, the scheduling prototype falls back to the synthetic in-code catalogue. The database catalogue includes sections, faculty, rooms, subjects, faculty-subject qualifications and weekly teaching requirements. The timetable generator uses these records directly.

Faculty qualifications are stored in a join table. A teaching requirement must reference an existing section, subject and faculty member, and the selected faculty member must be qualified for the subject. A requirement may specify a room type; when it does not, the subject's room type is used.

## Authentication and access

Users sign in with email and password. Passwords are stored as bcrypt hashes, and authenticated sessions are stored in PostgreSQL. Mutating authenticated requests require a CSRF token. Administrator routes manage academic resources, timetable generation and versions, and user accounts. Faculty accounts are linked to one academic faculty record; timetable listing and version payloads are filtered to sessions assigned to that faculty record.

## Timetable persistence

A schedule is a named container. Each save creates a new numbered version with a JSONB timetable snapshot and metrics. Versions are not overwritten. Restoring a version appends a new version copied from the selected historical snapshot. The schedule write and audit event are committed together.

## Current limitations

Institution-level tenant isolation is not implemented. Faculty can see their assigned sessions in stored timetable versions, but institution-wide catalogue metadata is currently shared across authenticated accounts. Institutional data import, approval workflow and controlled timetable publishing remain planned. The scheduler remains a deterministic heuristic baseline; it does not guarantee a globally optimal timetable.
