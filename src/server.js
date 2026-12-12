import express from "express";
import { demoCatalog } from "./data/demo-catalog.js";
import { generateSchedule, simulateDisruption } from "./domain/scheduler.js";

const app = express();
app.use(express.json({ limit: "100kb" }));

app.get("/api/health", (_req, res) => res.json({ status: "ok", service: "INSTEP API", version: "0.1.0" }));
app.get("/api/demo", (_req, res) => res.json(demoCatalog));

app.post("/api/schedule/generate", (_req, res) => {
  const result = generateSchedule(demoCatalog);
  res.json({ ...result, generatedAt: new Date().toISOString() });
});

app.post("/api/scenarios/simulate", (req, res) => {
  const { disruption } = req.body ?? {};
  if (!disruption || !["FACULTY_UNAVAILABLE", "ROOM_UNAVAILABLE", "SECTION_CANCELLATION", "CAMPUS_CLOSURE"].includes(disruption.type) ||
      (disruption.type !== "CAMPUS_CLOSURE" && !disruption.entityId) || !disruption.day) {
    return res.status(400).json({ error: "Provide a supported disruption with entityId and day." });
  }
  const current = generateSchedule(demoCatalog);
  const result = simulateDisruption({ entries: current.entries, disruption, catalog: demoCatalog });
  return res.json(result);
});

const port = Number(process.env.PORT || 4000);
if (process.env.NODE_ENV !== "test") {
  app.listen(port, () => console.log(`INSTEP API listening on http://localhost:${port}`));
}
export default app;
