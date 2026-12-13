# INSTEP roadmap

## Milestone 1 — Working scheduling prototype
- [x] Establish project identity and provenance.
- [x] Create synthetic academic catalogue.
- [x] Add hard-constraint validation and deterministic baseline scheduler.
- [x] Add disruption scenario proposals and transparent scoring baseline.
- [x] Add responsive dashboard, timetable view and appearance themes.

## Milestone 2 — Persistent timetable workflow
- [x] Add PostgreSQL connection and ordered schema migrations.
- [x] Save named timetables and append numbered versions.
- [x] Read timetable history and restore an earlier version as a new version.
- [x] Record schedule creation and version changes in an audit table.
- [x] Validate schedules before persistence.
- [x] Run PostgreSQL integration tests in CI.

## Milestone 3 — Academic resource management
- [x] Store sections, faculty, rooms, subjects and weekly teaching requirements in PostgreSQL.
- [x] Manage faculty-to-subject qualifications.
- [x] Add resource management screens and CRUD API endpoints.
- [x] Generate schedules from the database catalogue when configured.
- [x] Validate teaching requirements against faculty qualifications and room constraints.
- [x] Add CSV templates, preview validation and transactional bulk import for institutional data.

## Milestone 4 — Access control and scheduling quality
- [x] Add admin and faculty authentication with bcrypt password hashing and PostgreSQL-backed sessions.
- [x] Add role-based API permissions for administrator writes and authenticated read access.
- [x] Restrict faculty timetable results to sessions assigned to their linked faculty record.
- [ ] Add institution-level data isolation.
- [x] Model faculty availability, workload limits and section blocks.
- [x] Add admin dashboard grids to manage weekly faculty unavailability and section blocked periods.
- [x] Improve timetable placement with gap-aware scoring and balanced section/faculty daily loads.
- [ ] Add repeatable scheduling benchmarks across larger synthetic catalogues.
- [ ] Add approval workflow, audit views and controlled publishing.

## Milestone 5 — Product finish and release
- [ ] Add scenario comparison and what-if history.
- [ ] Complete responsive user experience and accessibility review.
- [ ] Add observability, rate limits and security review.
- [ ] Deploy a demo environment with seeded synthetic data.
- [ ] Prepare screenshots, demo video and portfolio case study.
