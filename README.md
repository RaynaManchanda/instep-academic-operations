# INSTEP

**Intelligent Academic Operations & Scheduling Platform**

*Every class. Every resource. In sync.*

INSTEP is an independently developed academic operations platform for constraint-aware scheduling, disruption simulation and explainable rescheduling.

## What works today

- A deterministic timetable generator using section, faculty, room and time-slot constraints.
- A weekly timetable dashboard with section filters and CSV export.
- A scenario planner for faculty absence, room unavailability, section cancellation and campus closure.
- Ranked rescheduling alternatives that can be previewed without changing the current timetable.
- Synthetic sample data and automated tests for scheduling rules and disruption behaviour.

The interface is served by the same Express application as the API. No separate frontend build step is needed.

## Project ownership and origin

INSTEP is independently developed and individually maintained. It evolves the earlier TIMORA academic scheduling codebase into a broader academic operations platform. The architecture, roadmap, implementation decisions and ongoing development of INSTEP are managed independently in this repository.

## Run locally

Requirements: Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open [http://localhost:4000](http://localhost:4000).

Run the automated tests in a separate terminal:

```bash
npm test
```

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Service health |
| GET | `/api/demo` | Synthetic catalogue |
| POST | `/api/schedule/generate` | Generate a weekly timetable |
| POST | `/api/scenarios/simulate` | Evaluate a disruption against a timetable |

Scenario requests accept a `disruption` object and, optionally, the timetable `entries` being evaluated. When entries are omitted, the API generates a fresh demo timetable.

## Design decisions

- Hard constraints are checked before a placement is accepted; the scoring model cannot override them.
- Faculty subject eligibility is checked during both initial scheduling and rescheduling.
- Scenario simulation works on a separate proposal and does not mutate the submitted timetable.
- The current scheduler is a deterministic heuristic baseline. It is not presented as an optimal or production-grade solver.
- Demo data is synthetic. Institutional exports and database dumps do not belong in this public repository.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/ROADMAP.md](docs/ROADMAP.md).

## Status

Early development. The current milestone provides a working end-to-end demo; persistence, institutional configuration, authentication and a stronger optimization strategy remain future work.
