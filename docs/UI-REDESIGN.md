# INSTEP UI redesign (`/v2`)

Vanilla ES modules and the History API. No framework and no build step. Served from `public/v2`; the legacy UI at `/` is untouched until cutover.

## Routes and access

| Route | Module | Admin | Faculty |
| --- | --- | --- | --- |
| `/v2/overview` | Overview ("My week" for faculty) | yes | yes |
| `/v2/timetable` | Timetable | generate, save | read-only, own sessions |
| `/v2/timetable/versions` | Versions | yes | no |
| `/v2/scenarios` | Scenario planner | yes | no |
| `/v2/resources/:type` | sections, faculty, rooms, subjects, requirements | edit | read-only, scoped |
| `/v2/resources/utilisation`, `/v2/resources/import` | Utilisation, CSV import | yes | no |
| `/v2/availability/:kind` | faculty, sections | yes | no |
| `/v2/accounts` | Accounts | yes | no |

Access is enforced on the server as well as in the router and navigation:

- `POST /api/scenarios/simulate` requires an administrator.
- For faculty, `GET /api/catalog`, `/api/demo` and `/api/catalog/:type` omit availability data, other faculty members' limits and qualifications, and other faculty members' teaching requirements (`src/auth/catalog-access.js`).
- For faculty, saved-schedule metrics (which include unscheduled-session detail) are withheld.
- Extension-less `GET /v2/*` returns the app shell; missing assets return 404.

## Structure

- `css/tokens.css`: primitives, then semantic tokens. Light is the default; Dark and System override the semantic layer only.
- `js/core`: router, route table (single source for navigation, breadcrumbs, titles and roles), API client (CSRF), store, theme, the shared timetable state.
- `js/ui`: shell, overlays (drawer, dialog, toast, menu), table, states, timetable grid.
- `js/views`: one module per page.

## Timetable states

The shared working timetable is either **saved** (matches a stored version), **unsaved** (generated, or changed by a scenario, and not stored) or an **older version** being viewed. Saving always appends a version. Unscheduled-session reasons are stored in the version's `metrics.unscheduledSessions`, so they survive a reload for timetables saved from this UI.

## Checks

`npm run check` runs a syntax check of every UI file and the full test suite (routing, permissions, WCAG contrast computed from the tokens, no-text-below-12px, server data scoping, and `/v2` routing and permissions against PostgreSQL). `scripts/ui-smoke/` is an optional jsdom walkthrough of every page for both roles (`npm install --no-save jsdom`; it resets a test database).

## Known gaps

No side-by-side version comparison (Open and Restore only). No password reset or change (out of scope by decision). Real-browser visual and assistive-technology review has not been done. Content-Security-Policy is still disabled.
