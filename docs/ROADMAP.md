# INSTEP roadmap

## Milestone 1 — Domain foundation
- [x] Establish project identity and provenance.
- [x] Create synthetic academic catalog.
- [x] Add hard-constraint validation and deterministic baseline scheduler.
- [x] Add disruption scenario proposals and transparent scoring baseline.
- [x] Add API and initial automated tests.

## Milestone 2 — Correctness and optimization
- [ ] Add comprehensive tests for every hard constraint and disruption type.
- [ ] Model faculty availability, max workload, subject eligibility and section blocks.
- [ ] Improve search to avoid greedy dead ends; compare with constraint-programming approaches.
- [ ] Add schedule quality metrics with clearly defined units and normalization.
- [ ] Add input validation and API error handling.

## Milestone 3 — Academic operations
- [ ] Persist institutions, terms, catalogues and timetable versions in PostgreSQL.
- [ ] Add approval workflow, audit events and safe rollback.
- [ ] Add scenario comparison and what-if history.

## Milestone 4 — Product experience
- [ ] React + TypeScript dashboard.
- [ ] Timetable grid, disruption console and alternative comparison.
- [ ] Resource utilization and workload analytics.

## Milestone 5 — Production readiness
- [ ] Authentication, roles and tenant isolation.
- [ ] Observability, rate limits, security review and deployment.
- [ ] Demo video, screenshots, API documentation and portfolio case study.
