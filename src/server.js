import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { demoCatalog } from "./data/demo-catalog.js";
import { generateSchedule, simulateDisruption } from "./domain/scheduler.js";
import { DAYS, validateAssignment } from "./domain/constraints.js";

const app = express();
const currentDir = path.dirname(fileURLToPath(import.meta.url));

app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.resolve(currentDir, "../public")));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "INSTEP API", version: "0.2.0" });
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
    return res.status(400).json({
      error: "Choose a supported disruption and an instructional day."
    });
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
  if (sourceEntries.some(entry => !entry || typeof entry.id !== "string")) {
    return res.status(400).json({ error: "The supplied timetable contains an invalid session." });
  }

  const sessionIds = sourceEntries.map(entry => entry.id);
  if (new Set(sessionIds).size !== sessionIds.length) {
    return res.status(400).json({ error: "The supplied timetable contains duplicate sessions." });
  }

  for (const entry of sourceEntries) {
    const otherEntries = sourceEntries.filter(item => item !== entry);
    const check = validateAssignment(entry, otherEntries, demoCatalog);
    if (!check.valid) {
      return res.status(400).json({ error: `The supplied timetable contains an invalid assignment: ${check.violations[0].message}` });
    }
  }

  const result = simulateDisruption({
    entries: sourceEntries,
    disruption,
    catalog: demoCatalog
  });
  return res.json(result);
});

app.use((error, _req, res, _next) => {
  if (error instanceof SyntaxError && "body" in error) {
    return res.status(400).json({ error: "Request body must contain valid JSON." });
  }
  console.error(error);
  return res.status(500).json({ error: "Something went wrong while processing the request." });
});

const port = Number(process.env.PORT || 4000);
if (process.env.NODE_ENV !== "test") {
  app.listen(port, () => console.log(`INSTEP is ready at http://localhost:${port}`));
}

export default app;
