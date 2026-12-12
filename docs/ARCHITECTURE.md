# INSTEP architecture

## Current application

```text
Browser dashboard
  |-- weekly timetable and filters
  |-- disruption planner and alternative preview
  |-- saved schedules and version history
  |
  v
Express API
  |-- schedule generation and scenario simulation
  |-- timetable validation
  |-- schedule and version endpoints
  |
  +---- Domain services
  |       |-- scheduler
  |       |-- hard constraints
  |       |-- disruption scoring
  |
  +---- PostgreSQL
          |-- timetable_schedules
          |-- timetable_versions
          |-- schedule_audit_events
```

## Persistence model

A schedule is a named container. Each save creates a new numbered version with a JSONB timetable snapshot and metrics. Versions are not overwritten. Restoring a version appends a new version copied from the selected historical snapshot. The schedule write and audit event are committed together.

## Design guarantees

- Timetable entries are validated against the current synthetic catalogue before they can be saved.
- Hard constraints are checked before alternatives are scored.
- Scenario simulation does not mutate the submitted timetable.
- Database writes use parameterized queries and transactions.
- The API reports database configuration and connectivity separately from the scheduling engine.

## Current limitations

The catalogue is still synthetic and in code. Authentication, tenant isolation, faculty and room management, approval workflow, and institutional data import are not implemented yet. The scheduler remains a deterministic heuristic baseline; it does not guarantee a globally optimal timetable.
