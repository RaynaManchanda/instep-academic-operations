# INSTEP roadmap

## Milestone 1 — Working scheduling prototype
- [x] Establish project identity and provenance.
- [x] Create synthetic academic catalogue.
- [x] Add hard-constraint validation and deterministic baseline scheduler.
- [x] Add disruption scenario proposals and transparent scoring baseline.
- [x] Add responsive dashboard, timetable view and appearance themes.

## Milestone 2 — Persistent timetable workflow
- [x] Add PostgreSQL connection and schema migration.
- [x] Save named timetables and append numbered versions.
- [x] Read timetable history and restore an earlier version as a new version.
- [x] Record schedule creation and version changes in an audit table.
- [x] Validate schedules before persistence.
- [ ] Add PostgreSQL integration tests and verify against a live database.

## Milestone 3 — Academic data management and access
- [ ] Move sections, faculty, rooms, subjects and requirements into PostgreSQL.
- [ ] Add admin and faculty authentication with secure password hashing.
- [ ] Add role-based access and institution-level data isolation.
- [ ] Add management screens for academic resources.

## Milestone 4 — Scheduling quality and governance
- [ ] Model faculty availability, workload limits and section blocks.
- [ ] Improve search and benchmark scheduling quality.
- [ ] Add approval workflow, audit views and controlled publishing.
- [ ] Add scenario comparison and what-if history.

## Milestone 5 — Product finish and release
- [ ] Complete responsive user experience and accessibility review.
- [ ] Add observability, rate limits and security review.
- [ ] Deploy a demo environment with seeded synthetic data.
- [ ] Prepare screenshots, demo video and portfolio case study.
