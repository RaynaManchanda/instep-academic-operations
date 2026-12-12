# INSTEP

**Intelligent Academic Operations & Scheduling Platform**

*Every class. Every resource. In sync.*

INSTEP is an evolving academic operations platform focused on constraint-aware scheduling, disruption simulation, explainable rescheduling, and resource intelligence.

## Project ownership and origin

INSTEP is an independently developed and individually maintained project. It evolves the earlier TIMORA academic scheduling codebase into a broader academic operations platform, with INSTEP's architecture, roadmap, implementation decisions and ongoing development managed independently in this repository.

## Current milestone

The first implementation milestone establishes a deterministic scheduling domain, hard-constraint validation, disruption simulation, ranked rescheduling alternatives, an HTTP API, synthetic demo data, and automated tests.

## Principles

- Hard constraints are never traded away for a better score.
- Simulations do not mutate the active timetable.
- Recommendations expose their score breakdown and changed entries.
- Ambiguous disruption requests must be clarified, not guessed.
- Demo data is synthetic; institutional exports and database dumps do not belong here.

## Run locally

Requirements: Node.js 20 or newer.

```bash
npm install
npm run dev
npm test
```

API health: `GET /api/health`  
Demo data: `GET /api/demo`  
Generate a timetable: `POST /api/schedule/generate`  
Simulate a disruption: `POST /api/scenarios/simulate`

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/ROADMAP.md](docs/ROADMAP.md).

## Status

Early development. The initial engine is a transparent heuristic baseline, not an industrial solver. Quality metrics and constraints will be expanded with tests as the product evolves.
