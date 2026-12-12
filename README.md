# INSTEP

**Intelligent Academic Operations & Scheduling Platform**

*Every class. Every resource. In sync.*

INSTEP is an independently developed academic operations platform for constraint-aware scheduling, disruption simulation and explainable rescheduling.

## What works today

- A deterministic timetable generator using section, faculty, room and time-slot constraints.
- A weekly timetable dashboard with section filters and CSV export.
- A scenario planner for faculty absence, room unavailability, section cancellation and campus closure.
- Ranked rescheduling alternatives that can be previewed without changing the current timetable.
- PostgreSQL-backed timetable storage, version history and restore-as-new-version.
- An audit trail for schedule creation and version changes.
- Synthetic sample data and automated tests for scheduling rules and persistence validation.

## Run locally

Requirements: Node.js 20+ and PostgreSQL 13+.

1. Create a PostgreSQL database named `instep`.
2. Copy `.env.example` to `.env` and update `DATABASE_URL` with your local credentials.
3. Install dependencies and create the database tables:

```bash
npm install
npm run db:migrate
npm run dev
```

Open [http://localhost:4000](http://localhost:4000).

Run the automated checks in a separate terminal:

```bash
npm run check
```

The timetable generator and scenario planner can still be explored using the synthetic catalogue without a database. Saving schedules and version history require PostgreSQL to be configured.

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Service and database health |
| GET | `/api/demo` | Synthetic catalogue |
| POST | `/api/schedule/generate` | Generate a weekly timetable |
| POST | `/api/scenarios/simulate` | Evaluate a disruption |
| GET | `/api/schedules` | List saved timetables |
| POST | `/api/schedules` | Save a new timetable |
| GET | `/api/schedules/:id` | Read versions and audit history |
| POST | `/api/schedules/:id/versions` | Save a new version |
| POST | `/api/schedules/:id/restore` | Restore a version as a new version |

## Design decisions

- Hard constraints are checked before a timetable can be saved.
- Schedule versions are append-only; restoring an earlier version creates a new version rather than overwriting history.
- Schedule writes and audit events are committed in one database transaction.
- The current scheduler is a deterministic heuristic baseline, not an optimal or production-grade solver.
- Demo data is synthetic. Institutional exports and database dumps do not belong in this public repository.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/ROADMAP.md](docs/ROADMAP.md).

## Project ownership and origin

INSTEP is independently developed and individually maintained. It evolves the earlier TIMORA academic scheduling codebase into a broader academic operations platform. The architecture, roadmap, implementation decisions and ongoing development of INSTEP are managed independently in this repository.
