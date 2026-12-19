# INSTEP

**Intelligent Academic Operations & Scheduling Platform**

*Every class. Every resource. In sync.*

INSTEP is an independently developed academic operations platform for constraint-aware scheduling, disruption simulation and explainable rescheduling.

## What works today

- A deterministic, quality-scored timetable generator that checks section, faculty, room, time-slot and session-level room constraints while reducing student gaps and balancing daily teaching loads.
- A weekly timetable dashboard with section filters and CSV export.
- A scenario planner for faculty absence, room unavailability, section cancellation and campus closure.
- Ranked rescheduling alternatives that can be previewed without changing the current timetable.
- PostgreSQL-backed academic records for sections, faculty, rooms, subjects, qualifications and weekly teaching requirements.
- Resource management screens to add, edit and remove academic records, with relationship checks.
- CSV templates, server-side preview and validation, duplicate/relationship checks, and all-or-nothing bulk imports for each academic resource type.
- Weekly faculty unavailability and section blocked periods, managed through an admin availability grid and enforced as hard scheduling constraints.
- Faculty weekly workload limits with configurable maximum sessions.
- PostgreSQL-backed timetable storage, numbered versions, restore-as-new-version and schedule audit events.
- Synthetic starter records and automated unit and PostgreSQL integration tests.

## Run locally

Requirements: Node.js 20+ and PostgreSQL 13+.

1. Create a PostgreSQL database named `instep`.
2. Copy `.env.example` to `.env` and update `DATABASE_URL` with your local credentials.
3. Install dependencies and apply the database migrations:

```bash
npm install
npm run db:migrate
npm run dev
```

Open [http://localhost:4000](http://localhost:4000).

Run the automated checks:

```bash
npm run check
```

Without PostgreSQL, the scheduling prototype can still run against the in-code synthetic catalogue. Academic record management and timetable persistence require a configured database.

## Authentication setup

The API requires a signed-in user. Administrator accounts are created explicitly; there is no published default password.

1. Add a unique random `SESSION_SECRET` of at least 32 characters to your local `.env` file.
2. Apply migrations with `npm run db:migrate`.
3. Create the first administrator from PowerShell, using your own values:

```powershell
$env:ADMIN_EMAIL = "admin@example.com"
$env:ADMIN_NAME = "Workspace Administrator"
$env:ADMIN_PASSWORD = "Use-A-Unique-Strong-Password"
npm run admin:create
Remove-Item Env:ADMIN_PASSWORD
```

The administrator password must be 12–72 characters and contain lowercase, uppercase, a number and a symbol. The script stores only a bcrypt password hash. Keep the password private and do not commit `.env`.

Authentication uses PostgreSQL-backed sessions, HTTP-only SameSite cookies, CSRF tokens on state-changing authenticated requests, login rate limiting and security headers. The initial roles are ADMIN and FACULTY. Admins manage academic records and timetable versions; faculty accounts have read-only access to sessions assigned to their linked faculty record. This release is designed for one institution per deployment; separate institutions should use separate deployments and databases.

## New interface (preview at `/v2`)

The redesigned, route-based interface is served at `/v2` (for example `/v2/overview`, `/v2/timetable`, `/v2/resources/rooms`). The original single-page dashboard remains at `/` until the cutover. See [docs/UI-REDESIGN.md](docs/UI-REDESIGN.md).

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Service and database health |
| GET | `/api/catalog` | Current academic catalogue |
| GET | `/api/catalog/:type` | List one resource type |
| POST | `/api/catalog/:type/import/preview` | Validate and preview an academic CSV (admin) |
| POST | `/api/catalog/:type/import` | Import a validated academic CSV in one transaction (admin) |
| POST | `/api/catalog/:type` | Create an academic record |
| PUT | `/api/catalog/:type/:id` | Update an academic record |
| DELETE | `/api/catalog/:type/:id` | Delete an academic record when no protected relationship uses it |
| PUT | `/api/availability/faculty/:id` | Replace a faculty member's unavailable periods (admin) |
| PUT | `/api/availability/sections/:id` | Replace a section's blocked periods (admin) |
| POST | `/api/schedule/generate` | Generate a weekly timetable from current records |
| POST | `/api/scenarios/simulate` | Evaluate a disruption |
| GET | `/api/schedules` | List saved timetables |
| POST | `/api/schedules` | Save a new timetable |
| GET | `/api/schedules/:id` | Read versions and audit history |
| POST | `/api/schedules/:id/versions` | Save a new version |
| POST | `/api/schedules/:id/restore` | Restore a version as a new version |

Resource types are `sections`, `faculty`, `rooms`, `subjects` and `requirements`. CSV templates are available in the resource manager. Import one resource type per file, with no more than 500 records or 100 KB per file. Import dependencies in this order: sections, rooms, subjects, faculty, then teaching requirements. Faculty `qualifiedSubjectIds` uses a pipe (`|`) between subject IDs. Imports are additive; existing IDs are reported as conflicts rather than overwritten. Preview checks run before the commit, and each file is inserted atomically.

## Design decisions

- Hard constraints are checked before a timetable can be saved.
- Faculty qualification is stored as a many-to-many relationship with subjects.
- Teaching requirements can specify their own room type; otherwise the subject's room requirement is used.
- Foreign keys protect academic records that are still referenced by teaching requirements.
- Schedule versions are append-only; restoring an earlier version creates a new version rather than overwriting history.
- Schedule writes and audit events are committed together.
- The scheduler evaluates feasible placements using student-gap and daily-load balance penalties. It is deterministic and explainable, but remains a heuristic rather than a globally optimal solver.
- This release targets a single institution per deployment; it is not a shared multi-tenant service.
- Starter data is synthetic. Institutional exports and database dumps do not belong in this public repository.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/ROADMAP.md](docs/ROADMAP.md).

## Project ownership and origin

INSTEP is independently developed and individually maintained. It evolves the earlier TIMORA academic scheduling codebase into a broader academic operations platform. The architecture, roadmap, implementation decisions and ongoing development of INSTEP are managed independently in this repository.
