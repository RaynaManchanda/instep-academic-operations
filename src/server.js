import express from "express";
import helmet from "helmet";
import authRoutes from "./auth/routes.js";
import { sessionMiddleware, requireAuth, requireRole, requireCsrf } from "./auth/session.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateSchedule, simulateDisruption } from "./domain/scheduler.js";
import { DAYS } from "./domain/constraints.js";
import { validateTimetableEntries } from "./domain/timetable-validation.js";
import { checkDatabaseConnection } from "./data/database.js";
import { parseCsv } from "./domain/csv-import.js";
import { catalogForUser, resourceListForUser, scheduleSummaryForUser } from "./auth/catalog-access.js";
import {
  getAcademicCatalog,
  listAcademicResources,
  saveAcademicResource,
  deleteAcademicResource,
  importAcademicResources,
  replaceFacultyUnavailableSlots,
  replaceSectionBlockedSlots
} from "./data/academic-resource-repository.js";
import {
  listSchedules,
  createSchedule,
  getSchedule,
  addScheduleVersion,
  restoreScheduleVersion
} from "./data/schedule-repository.js";

const app = express();
app.set("trust proxy", 1);
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RESOURCE_TYPES = new Set(["sections", "faculty", "rooms", "subjects", "requirements"]);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "100kb" }));
app.use(sessionMiddleware);
app.use("/api/auth", authRoutes);
app.use("/api", (req, res, next) => {
  if (req.path === "/health") return next();
  return requireAuth(req, res, next);
});
app.use(express.static(path.resolve(currentDir, "../public")));

// Client-routed UI: any extension-less GET under /v2 returns the app shell. Missing assets stay 404.
app.get(/^\/v2(\/.*)?$/, (req, res, next) => {
  if (path.extname(req.path)) return next();
  return res.sendFile(path.resolve(currentDir, "../public/v2/index.html"));
});

app.get("/api/health", async (_req, res) => {
  try {
    const database = await checkDatabaseConnection();
    res.json({ status: "ok", service: "INSTEP API", version: "0.4.0", database });
  } catch {
    res.status(503).json({
      status: "degraded",
      service: "INSTEP API",
      database: { configured: true, connected: false }
    });
  }
});

app.get("/api/demo", async (req, res, next) => {
  try { res.json(catalogForUser(await getAcademicCatalog(), req.session.user)); } catch (error) { next(error); }
});

app.post("/api/schedule/generate", requireRole("ADMIN"), requireCsrf, async (_req, res, next) => {
  try {
    const catalog = await getAcademicCatalog();
    const result = generateSchedule(catalog);
    res.json({ ...result, generatedAt: new Date().toISOString() });
  } catch (error) { next(error); }
});

app.post("/api/scenarios/simulate", requireRole("ADMIN"), requireCsrf, async (req, res, next) => {
  try {
    const catalog = await getAcademicCatalog();
    const { disruption, entries } = req.body ?? {};
    const supportedTypes = ["FACULTY_UNAVAILABLE", "ROOM_UNAVAILABLE", "SECTION_CANCELLATION", "CAMPUS_CLOSURE"];

    if (!disruption || !supportedTypes.includes(disruption.type) ||
        (disruption.type !== "CAMPUS_CLOSURE" && !disruption.entityId) ||
        !DAYS.includes(disruption.day) ||
        (disruption.slotId && !catalog.slots.some(slot => slot.id === disruption.slotId && !slot.isBreak))) {
      return res.status(400).json({ error: "Choose a supported disruption and an instructional day." });
    }

    if (disruption.entityId) {
      const resources = disruption.type === "FACULTY_UNAVAILABLE" ? catalog.faculty
        : disruption.type === "ROOM_UNAVAILABLE" ? catalog.rooms
          : disruption.type === "SECTION_CANCELLATION" ? catalog.sections : [];
      if (!resources.some(resource => resource.id === disruption.entityId)) {
        return res.status(400).json({ error: "The selected resource does not exist." });
      }
    }

    const sourceEntries = Array.isArray(entries) ? entries : generateSchedule(catalog).entries;
    const validation = validateTimetableEntries(sourceEntries, catalog);
    if (!validation.valid) return res.status(400).json({ error: validation.error });

    return res.json(simulateDisruption({ entries: sourceEntries, disruption, catalog }));
  } catch (error) { next(error); }
});

app.get("/api/catalog", async (req, res, next) => {
  try { res.json(catalogForUser(await getAcademicCatalog(), req.session.user)); } catch (error) { next(error); }
});

async function validateImportBatch(type, rows) {
  const catalog = await getAcademicCatalog();
  const existing = catalog[type] || [];
  const knownIds = new Set(existing.map(item => item.id));
  const incomingIds = new Set();
  const errors = [];
  for (const [index, record] of rows.entries()) {
    const rowNumber = index + 2;
    const invalid = validateResourceInput(type, record);
    if (invalid) {
      errors.push(`Row ${rowNumber}: ${invalid}`);
      continue;
    }
    if (knownIds.has(record.id) || incomingIds.has(record.id)) {
      errors.push(`Row ${rowNumber}: ID "${record.id}" already exists or is repeated in this file.`);
      continue;
    }
    incomingIds.add(record.id);
    const relationshipError = await validateResourceRelationships(type, record);
    if (relationshipError) errors.push(`Row ${rowNumber}: ${relationshipError}`);
  }
  return errors;
}

async function inspectImport(type, csv) {
  if (!RESOURCE_TYPES.has(type)) return { rows: [], errors: ["Choose a supported resource type."] };
  await listAcademicResources(type);
  const parsed = parseCsv(csv, type);
  if (parsed.errors.length) return parsed;
  const validationErrors = await validateImportBatch(type, parsed.rows);
  return { rows: parsed.rows, errors: validationErrors };
}

app.post("/api/catalog/:type/import/preview", requireRole("ADMIN"), requireCsrf, async (req, res, next) => {
  try {
    const result = await inspectImport(req.params.type, req.body?.csv);
    return res.json({ valid: result.errors.length === 0, rows: result.rows, errors: result.errors });
  } catch (error) { next(error); }
});

app.post("/api/catalog/:type/import", requireRole("ADMIN"), requireCsrf, async (req, res, next) => {
  try {
    const result = await inspectImport(req.params.type, req.body?.csv);
    if (result.errors.length) return res.status(400).json({ error: "Fix the CSV validation errors before importing.", errors: result.errors });
    const imported = await importAcademicResources(req.params.type, result.rows);
    return res.status(201).json({ imported, type: req.params.type });
  } catch (error) { next(error); }
});

app.get("/api/catalog/:type", async (req, res, next) => {
  if (!RESOURCE_TYPES.has(req.params.type)) return res.status(404).json({ error: "Resource type not found." });
  try { res.json({ items: resourceListForUser(req.params.type, await listAcademicResources(req.params.type), req.session.user) }); } catch (error) { next(error); }
});

function validateResourceInput(type, record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return "Provide a valid resource record.";
  if (typeof record.id !== "string" || !/^[A-Za-z0-9_-]{2,40}$/.test(record.id)) return "Use an ID with 2–40 letters, numbers, hyphens or underscores.";
  if (typeof record.name !== "string" || !record.name.trim() || record.name.trim().length > 120) return "Enter a name of up to 120 characters.";
  if (type === "sections" && (!Number.isInteger(record.size) || record.size < 1 || record.size > 500)) return "Section size must be between 1 and 500.";
  if (type === "rooms" && (!["CLASSROOM", "LAB"].includes(record.type) || !Number.isInteger(record.capacity) || record.capacity < 1 || record.capacity > 1000)) return "Choose a room type and a capacity between 1 and 1,000.";
  if (type === "subjects" && record.roomType !== null && record.roomType !== "CLASSROOM" && record.roomType !== "LAB") return "Choose a valid room requirement.";
  if (type === "requirements" && record.roomType !== null && record.roomType !== "CLASSROOM" && record.roomType !== "LAB") return "Choose a valid room requirement.";
  if (type === "faculty" && (!Number.isInteger(record.maxSessionsPerWeek ?? 18) || (record.maxSessionsPerWeek ?? 18) < 1 || (record.maxSessionsPerWeek ?? 18) > 40)) return "Maximum weekly sessions must be between 1 and 40.";
  if (type === "faculty" && (!Array.isArray(record.qualifiedSubjectIds) || record.qualifiedSubjectIds.some(id => typeof id !== "string"))) return "Choose the subjects this faculty member can teach.";
  if (type === "faculty" && new Set(record.qualifiedSubjectIds).size !== record.qualifiedSubjectIds.length) return "A subject qualification must not be repeated.";
  if (type === "requirements" && (!Number.isInteger(record.sessionsPerWeek) || record.sessionsPerWeek < 1 || record.sessionsPerWeek > 10 || !record.sectionId || !record.subjectId || !record.facultyId)) return "Choose a section, subject, faculty member and 1–10 weekly sessions.";
  return null;
}

async function validateResourceRelationships(type, record) {
  const catalog = await getAcademicCatalog();
  if (type === "faculty") {
    if (record.qualifiedSubjectIds.some(id => !catalog.subjects.some(subject => subject.id === id))) {
      return "A selected subject does not exist.";
    }
    const requiredSubjects = catalog.requirements
      .filter(requirement => requirement.facultyId === record.id)
      .map(requirement => requirement.subjectId);
    if (requiredSubjects.some(subjectId => !record.qualifiedSubjectIds.includes(subjectId))) {
      return "This faculty member is still assigned to a teaching requirement for a subject you removed.";
    }
  }
  if (type === "subjects" && catalog.requirements.some(requirement =>
    requirement.subjectId === record.id && requirement.roomType && record.roomType &&
    requirement.roomType !== record.roomType
  )) {
    return "This subject's room type conflicts with an existing teaching requirement.";
  }
  if (type === "requirements") {
    const section = catalog.sections.find(item => item.id === record.sectionId);
    const subject = catalog.subjects.find(item => item.id === record.subjectId);
    const faculty = catalog.faculty.find(item => item.id === record.facultyId);
    if (!section || !subject || !faculty) return "Choose existing section, subject and faculty records.";
    if (!faculty.qualifiedSubjectIds.includes(subject.id)) return "This faculty member is not qualified to teach the selected subject.";
    if (record.roomType && subject.roomType && record.roomType !== subject.roomType) return "The teaching requirement conflicts with the subject's room type.";
  }
  return null;
}

app.post("/api/catalog/:type", requireRole("ADMIN"), requireCsrf, async (req, res, next) => {
  const { type } = req.params;
  if (!RESOURCE_TYPES.has(type)) return res.status(404).json({ error: "Resource type not found." });
  const invalid = validateResourceInput(type, req.body);
  if (invalid) return res.status(400).json({ error: invalid });
  try {
    const relationshipError = await validateResourceRelationships(type, req.body);
    if (relationshipError) return res.status(400).json({ error: relationshipError });
    const item = await saveAcademicResource(type, req.body);
    return res.status(201).json({ item });
  } catch (error) { next(error); }
});

app.put("/api/catalog/:type/:id", requireRole("ADMIN"), requireCsrf, async (req, res, next) => {
  const { type, id } = req.params;
  if (!RESOURCE_TYPES.has(type)) return res.status(404).json({ error: "Resource type not found." });
  if (req.body?.id !== id) return res.status(400).json({ error: "A record ID cannot be changed after creation." });
  const invalid = validateResourceInput(type, req.body);
  if (invalid) return res.status(400).json({ error: invalid });
  try {
    const relationshipError = await validateResourceRelationships(type, req.body);
    if (relationshipError) return res.status(400).json({ error: relationshipError });
    const current = await listAcademicResources(type);
    if (!current.some(item => item.id === id)) return res.status(404).json({ error: "Academic resource not found." });
    const item = await saveAcademicResource(type, req.body, id);
    return res.json({ item });
  } catch (error) { next(error); }
});

app.delete("/api/catalog/:type/:id", requireRole("ADMIN"), requireCsrf, async (req, res, next) => {
  const { type, id } = req.params;
  if (!RESOURCE_TYPES.has(type)) return res.status(404).json({ error: "Resource type not found." });
  try {
    const deleted = await deleteAcademicResource(type, id);
    if (!deleted) return res.status(404).json({ error: "Academic resource not found." });
    return res.status(204).end();
  } catch (error) { next(error); }
});

app.put("/api/availability/faculty/:id", requireRole("ADMIN"), requireCsrf, async (req, res, next) => {
  const slots = req.body?.slots;
  try {
    const catalog = await getAcademicCatalog();
    if (!catalog.faculty.some(item => item.id === req.params.id)) return res.status(404).json({ error: "Faculty record not found." });
    if (!Array.isArray(slots) || slots.length > 25 || slots.some(item => !DAYS.includes(item?.day) || !catalog.slots.some(slot => slot.id === item?.slotId && !slot.isBreak))) {
      return res.status(400).json({ error: "Provide valid instructional day and teaching slot pairs." });
    }
    if (new Set(slots.map(item => item.day + ":" + item.slotId)).size !== slots.length) return res.status(400).json({ error: "Availability slots must not contain duplicates." });
    await replaceFacultyUnavailableSlots(req.params.id, slots);
    return res.json({ facultyId: req.params.id, unavailableSlots: slots.length });
  } catch (error) { next(error); }
});

app.put("/api/availability/sections/:id", requireRole("ADMIN"), requireCsrf, async (req, res, next) => {
  const slots = req.body?.slots;
  try {
    const catalog = await getAcademicCatalog();
    if (!catalog.sections.some(item => item.id === req.params.id)) return res.status(404).json({ error: "Section record not found." });
    if (!Array.isArray(slots) || slots.length > 25 || slots.some(item => !DAYS.includes(item?.day) || !catalog.slots.some(slot => slot.id === item?.slotId && !slot.isBreak) || (item.reason != null && (typeof item.reason !== "string" || item.reason.length > 120)))) {
      return res.status(400).json({ error: "Provide valid instructional day, teaching slot and optional reason values." });
    }
    if (new Set(slots.map(item => item.day + ":" + item.slotId)).size !== slots.length) return res.status(400).json({ error: "Blocked slots must not contain duplicates." });
    await replaceSectionBlockedSlots(req.params.id, slots);
    return res.json({ sectionId: req.params.id, blockedSlots: slots.length });
  } catch (error) { next(error); }
});

app.get("/api/schedules", async (req, res, next) => {
  try {
    const facultyId = req.session.user.role === "FACULTY" ? req.session.user.facultyId : null;
    res.json({ schedules: (await listSchedules({ facultyId })).map(item => scheduleSummaryForUser(item, req.session.user)) });
  } catch (error) { next(error); }
});

app.post("/api/schedules", requireRole("ADMIN"), requireCsrf, async (req, res, next) => {
  try {
    const { name, entries, metrics = {} } = req.body ?? {};
    if (typeof name !== "string" || !name.trim() || name.trim().length > 120) {
      return res.status(400).json({ error: "Give this timetable a name (up to 120 characters)." });
    }
    const validation = validateTimetableEntries(entries, await getAcademicCatalog());
    if (!validation.valid) return res.status(400).json({ error: validation.error });
    const saved = await createSchedule({ name: name.trim(), entries, metrics });
    return res.status(201).json(saved);
  } catch (error) { next(error); }
});

app.get("/api/schedules/:scheduleId", async (req, res, next) => {
  if (!UUID_PATTERN.test(req.params.scheduleId)) return res.status(400).json({ error: "The timetable ID is not valid." });
  try {
    const facultyId = req.session.user.role === "FACULTY" ? req.session.user.facultyId : null;
    const schedule = await getSchedule(req.params.scheduleId, { facultyId });
    if (!schedule) return res.status(404).json({ error: "Timetable not found." });
    return res.json(req.session.user.role === "FACULTY" ? { ...schedule, versions: schedule.versions.map(v => ({ ...v, metrics: {} })) } : schedule);
  } catch (error) { next(error); }
});

app.post("/api/schedules/:scheduleId/versions", requireRole("ADMIN"), requireCsrf, async (req, res, next) => {
  if (!UUID_PATTERN.test(req.params.scheduleId)) return res.status(400).json({ error: "The timetable ID is not valid." });
  try {
    const { entries, metrics = {}, changeNote = "Timetable updated" } = req.body ?? {};
    const validation = validateTimetableEntries(entries, await getAcademicCatalog());
    if (!validation.valid) return res.status(400).json({ error: validation.error });
    if (typeof changeNote !== "string" || changeNote.length > 240) return res.status(400).json({ error: "The change note must be 240 characters or fewer." });
    const saved = await addScheduleVersion(req.params.scheduleId, {
      entries, metrics, changeNote: changeNote.trim() || "Timetable updated"
    });
    if (!saved) return res.status(404).json({ error: "Timetable not found." });
    return res.status(201).json(saved);
  } catch (error) { next(error); }
});

app.post("/api/schedules/:scheduleId/restore", requireRole("ADMIN"), requireCsrf, async (req, res, next) => {
  if (!UUID_PATTERN.test(req.params.scheduleId)) return res.status(400).json({ error: "The timetable ID is not valid." });
  const { versionId } = req.body ?? {};
  if (typeof versionId !== "string" || !UUID_PATTERN.test(versionId)) return res.status(400).json({ error: "Choose a valid timetable version to restore." });
  try {
    const restored = await restoreScheduleVersion(req.params.scheduleId, versionId);
    if (!restored) return res.status(404).json({ error: "Timetable version not found." });
    return res.status(201).json(restored);
  } catch (error) { next(error); }
});

app.use((error, _req, res, _next) => {
  if (error instanceof SyntaxError && "body" in error) return res.status(400).json({ error: "Request body must contain valid JSON." });
  if (error.status) return res.status(error.status).json({ error: error.message });
  if (error.code === "DATABASE_NOT_CONFIGURED") return res.status(503).json({ error: error.message });
  if (error.code === "42P01") return res.status(503).json({ error: "The INSTEP database has not been migrated. Run npm run db:migrate." });
  console.error("INSTEP request failed:", error);
  return res.status(500).json({ error: "Something went wrong while processing the request." });
});

const port = Number(process.env.PORT || 4000);
if (process.env.NODE_ENV !== "test") {
  app.listen(port, () => console.log(`INSTEP is ready at http://localhost:${port}`));
}

export default app;
