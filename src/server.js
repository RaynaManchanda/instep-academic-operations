import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { demoCatalog } from "./data/demo-catalog.js";
import { generateSchedule, simulateDisruption } from "./domain/scheduler.js";
import { DAYS, validateAssignment } from "./domain/constraints.js";
import { validateTimetableEntries } from "./domain/timetable-validation.js";
import { checkDatabaseConnection } from "./data/database.js";
import {
  listSchedules,
  createSchedule,
  getSchedule,
  addScheduleVersion,
  restoreScheduleVersion
} from "./data/schedule-repository.js";

const app = express();
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.resolve(currentDir, "../public")));

app.get("/api/health", async (_req, res) => {
  try {
    const database = await checkDatabaseConnection();
    res.json({ status: "ok", service: "INSTEP API", version: "0.3.0", database });
  } catch {
    res.status(503).json({
      status: "degraded",
      service: "INSTEP API",
      database: { configured: true, connected: false }
    });
  }
});

app.get("/api/demo", (_req, res) => res.json(demoCatalog));

app.post("/api/schedule/generate", (_req, res) => {
  const result = generateSchedule(demoCatalog);
  res.json({ ...result, generatedAt: new Date().toISOString() });
});

app.post("/api/scenarios/simulate", (req, res) => {
  const { disruption, entries } = req.body ?? {};
  const supportedTypes = [
    "FACULTY_UNAVAILABLE",
    "ROOM_UNAVAILABLE",
    "SECTION_CANCELLATION",
    "CAMPUS_CLOSURE"
  ];

  if (!disruption || !supportedTypes.includes(disruption.type) ||
      (disruption.type !== "CAMPUS_CLOSURE" && !disruption.entityId) ||
      !DAYS.includes(disruption.day) ||
      (disruption.slotId && !demoCatalog.slots.some(slot => slot.id === disruption.slotId && !slot.isBreak))) {
    return res.status(400).json({ error: "Choose a supported disruption and an instructional day." });
  }

  if (disruption.entityId) {
    const resourceList = disruption.type === "FACULTY_UNAVAILABLE"
      ? demoCatalog.faculty
      : disruption.type === "ROOM_UNAVAILABLE"
        ? demoCatalog.rooms
        : disruption.type === "SECTION_CANCELLATION"
          ? demoCatalog.sections
          : [];
    if (!resourceList.some(resource => resource.id === disruption.entityId)) {
      return res.status(400).json({ error: "The selected resource does not exist." });
    }
  }

  const sourceEntries = Array.isArray(entries) ? entries : generateSchedule(demoCatalog).entries;
  const validation = validateTimetableEntries(sourceEntries, demoCatalog);
  if (!validation.valid) return res.status(400).json({ error: validation.error });

  const result = simulateDisruption({ entries: sourceEntries, disruption, catalog: demoCatalog });
  return res.json(result);
});

app.get("/api/schedules", async (_req, res, next) => {
  try {
    res.json({ schedules: await listSchedules() });
  } catch (error) {
    next(error);
  }
});

app.post("/api/schedules", async (req, res, next) => {
  try {
    const { name, entries, metrics = {} } = req.body ?? {};
    if (typeof name !== "string" || !name.trim() || name.trim().length > 120) {
      return res.status(400).json({ error: "Give this timetable a name (up to 120 characters)." });
    }
    const validation = validateTimetableEntries(entries, demoCatalog);
    if (!validation.valid) return res.status(400).json({ error: validation.error });
    const saved = await createSchedule({ name: name.trim(), entries, metrics });
    return res.status(201).json(saved);
  } catch (error) {
    next(error);
  }
});

app.get("/api/schedules/:scheduleId", async (req, res, next) => {
  if (!UUID_PATTERN.test(req.params.scheduleId)) {
    return res.status(400).json({ error: "The timetable ID is not valid." });
  }
  try {
    const schedule = await getSchedule(req.params.scheduleId);
    if (!schedule) return res.status(404).json({ error: "Timetable not found." });
    return res.json(schedule);
  } catch (error) {
    next(error);
  }
});

app.post("/api/schedules/:scheduleId/versions", async (req, res, next) => {
  if (!UUID_PATTERN.test(req.params.scheduleId)) {
    return res.status(400).json({ error: "The timetable ID is not valid." });
  }
  try {
    const { entries, metrics = {}, changeNote = "Timetable updated" } = req.body ?? {};
    const validation = validateTimetableEntries(entries, demoCatalog);
    if (!validation.valid) return res.status(400).json({ error: validation.error });
    if (typeof changeNote !== "string" || changeNote.length > 240) {
      return res.status(400).json({ error: "The change note must be 240 characters or fewer." });
    }
    const saved = await addScheduleVersion(req.params.scheduleId, {
      entries,
      metrics,
      changeNote: changeNote.trim() || "Timetable updated"
    });
    if (!saved) return res.status(404).json({ error: "Timetable not found." });
    return res.status(201).json(saved);
  } catch (error) {
    next(error);
  }
});

app.post("/api/schedules/:scheduleId/restore", async (req, res, next) => {
  if (!UUID_PATTERN.test(req.params.scheduleId)) {
    return res.status(400).json({ error: "The timetable ID is not valid." });
  }
  const { versionId } = req.body ?? {};
  if (typeof versionId !== "string" || !UUID_PATTERN.test(versionId)) {
    return res.status(400).json({ error: "Choose a valid timetable version to restore." });
  }
  try {
    const restored = await restoreScheduleVersion(req.params.scheduleId, versionId);
    if (!restored) return res.status(404).json({ error: "Timetable version not found." });
    return res.status(201).json(restored);
  } catch (error) {
    next(error);
  }
});

app.use((error, _req, res, _next) => {
  if (error instanceof SyntaxError && "body" in error) {
    return res.status(400).json({ error: "Request body must contain valid JSON." });
  }
  if (error.code === "DATABASE_NOT_CONFIGURED") {
    return res.status(503).json({ error: error.message });
  }
  if (error.code === "42P01") {
    return res.status(503).json({ error: "The INSTEP database has not been migrated. Run npm run db:migrate." });
  }
  console.error("INSTEP request failed:", error);
  return res.status(500).json({ error: "Something went wrong while processing the request." });
});

const port = Number(process.env.PORT || 4000);
if (process.env.NODE_ENV !== "test") {
  app.listen(port, () => console.log(`INSTEP is ready at http://localhost:${port}`));
}

export default app;
