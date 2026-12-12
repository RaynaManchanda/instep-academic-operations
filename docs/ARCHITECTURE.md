# INSTEP architecture

## First implementation slice

```text
HTTP API (Express)
   |-- /api/health
   |-- /api/demo
   |-- /api/schedule/generate
   |-- /api/scenarios/simulate
          |
          v
Domain services
   |-- scheduler: deterministic session placement and scenario search
   |-- constraints: hard-rule validation
   |-- scoring: transparent weighted disruption cost and student-gap penalty
          |
          v
Synthetic academic catalog (demo only)
```

## Design guarantees

- The scheduler validates section, faculty, room, capacity, room type and protected-break rules before placement.
- A disruption scenario is evaluated against an immutable input timetable. Candidate alternatives are returned as proposals; the active timetable is never persisted or changed.
- Hard constraints are validated before an alternative is scored. The score cannot compensate for a hard-rule violation.
- The score breakdown is returned with every alternative so the recommendation can be inspected.

## Current limitations

This is an initial heuristic baseline. It does not yet solve a global optimization problem, guarantee the best possible timetable, support co-taught sessions, model faculty availability/preferences, or persist approved versions. Those are explicit future milestones, not claimed capabilities.
