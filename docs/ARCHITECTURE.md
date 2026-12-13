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
  |-- faculty availability and section block endpoints
  |
  +---- Domain services
  |       |-- deterministic scheduler
  |       |-- hard constraints
  |       |-- faculty weekly workload limits
  |       |-- faculty unavailable periods
  |       |-- section blocked periods
  |       |-- disruption scoring
  |
  +---- Authentication services
  |       |-- bcrypt password hashing
  |       |-- PostgreSQL-backed sessions
  |       |-- CSRF and role middleware
  |
  +---- PostgreSQL
          |-- academic catalogue and qualifications
          |-- faculty_unavailable_slots
          |-- section_blocked_slots
          |-- timetable_schedules and timetable_versions
          |-- schedule_audit_events
          |-- app_users and sessions
```

## Scheduling constraints

The scheduler validates faculty qualification, weekly session limits, faculty unavailable slots, section blocked slots, room capacity and type, and section/faculty/room collisions before placing a session. Availability and blocked-period settings are persisted in PostgreSQL and can be replaced through administrator-only API endpoints. The current slot grid is shared across weekdays.

## Authentication and access

Users sign in with email and password. Passwords are stored as bcrypt hashes, and authenticated sessions are stored in PostgreSQL. Mutating authenticated requests require a CSRF token. Administrator routes manage academic resources, timetable generation and versions, user accounts, faculty availability and section blocks. Faculty timetable results are scoped to sessions assigned to their linked faculty record.

## Current limitations

Institution-level tenant isolation is not implemented. Faculty-specific schedule entries are filtered, but the institution-wide catalogue is shared across authenticated accounts. Availability is currently configured through protected APIs; a dedicated visual availability editor remains to be built. The scheduler remains a deterministic heuristic baseline and does not guarantee a globally optimal timetable.
