# INSTEP roadmap

INSTEP is being completed as a focused, single-institution academic scheduling product. The goal is a reliable end-to-end project that can be demonstrated locally, not an enterprise multi-tenant platform.

## Completed foundation
- [x] Project identity, synthetic catalogue and documented codebase provenance.
- [x] Deterministic timetable generation with hard-constraint validation.
- [x] Gap-aware placement and balanced section/faculty daily loads.
- [x] Faculty absence, room unavailability, section cancellation and campus-closure simulations.
- [x] PostgreSQL academic records, resource CRUD and transactional CSV import.
- [x] Faculty availability, workload limits and section blocked periods.
- [x] Admin/faculty authentication, role-based access and faculty-scoped timetable reads.
- [x] Saved timetables, numbered versions, restore-as-new-version and audit-event persistence.
- [x] Automated tests and PostgreSQL-backed CI.

## In progress: UI redesign (`/v2`, branch `ui-redesign`)
- [x] Client-routed shell, per-module pages, Light/Dark/System themes, Inter, token-based design system.
- [x] Overview, Timetable (+ Versions), Scenario planner, Resources (+ Utilisation, CSV import), Availability, Accounts.
- [x] Backend: scenario simulation admin-only; faculty receive scoped catalogue data.
- [ ] Cutover: serve v2 at `/`, remove the legacy `public/index.html`, `app.js` and `styles.css`.
- [ ] Real-browser responsive and assistive-technology review. See `docs/UI-REDESIGN.md`.

## Short completion checklist
- [ ] Add a small repeatable scheduler benchmark using synthetic data; record runtime and scheduled/unscheduled counts without brittle timing assertions.
- [ ] Add a basic timetable draft/approved/published lifecycle for administrators.
- [ ] Add a simple scenario comparison/history view using the existing disruption alternatives and saved schedule versions.
- [ ] Finish API error handling, health checks, logging and a focused security review.
- [ ] Verify clean setup from the README and prepare a seeded demo deployment or reproducible local demo.
- [ ] Run a functional accessibility and responsive-layout check (visual redesign is intentionally separate).
- [ ] Update screenshots and a concise portfolio case study after the functional work is stable.

## Explicitly deferred
- Multi-institution tenant isolation: out of scope for this single-institution release.
- Advanced approval chains, notifications and complex audit analytics.
- Global-optimization scheduling algorithms and large-scale performance tuning.


## Completion rule
Do not mark the project complete until the short checklist is implemented or explicitly documented as deferred, automated CI is green on the final commit, and the documented setup has been checked.