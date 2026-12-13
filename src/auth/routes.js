import { Router } from "express";
import { randomBytes } from "node:crypto";
import rateLimit from "express-rate-limit";
import { findUserByEmail, updateLastLogin, createUser, listUsers, setUserActive } from "./user-repository.js";
import { verifyPassword, hashPassword, isStrongPassword } from "./passwords.js";
import { requireAuth, requireRole, requireCsrf } from "./session.js";
import { pool } from "../data/database.js";

const router = Router();
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many sign-in attempts. Try again in 15 minutes." }
});

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    facultyId: user.facultyId || null
  };
}


router.get("/registration-available", async (_req, res, next) => {
  try {
    const result = await pool.query("SELECT EXISTS (SELECT 1 FROM app_users) AS has_users");
    return res.json({ available: !result.rows[0].has_users });
  } catch (error) { return next(error); }
});

router.post("/register", loginLimiter, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const displayName = typeof req.body?.displayName === "string" ? req.body.displayName.trim() : "";
    const password = req.body?.password;
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || !displayName || displayName.length > 120) {
      return res.status(400).json({ error: "Enter a valid email address and display name." });
    }
    if (!isStrongPassword(password)) {
      return res.status(400).json({ error: "Password must be 12–72 characters and include lowercase, uppercase, a number and a symbol." });
    }
    const passwordHash = await hashPassword(password);
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(74190321)");
    const count = await client.query("SELECT COUNT(*)::int AS count FROM app_users");
    if (count.rows[0].count > 0) {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "First-time registration is closed. Ask an administrator to create your account." });
    }
    const created = await client.query(
      "INSERT INTO app_users (email, display_name, password_hash, role) VALUES ($1, $2, $3, 'ADMIN') RETURNING id, email, display_name AS \"displayName\", role, faculty_id AS \"facultyId\"",
      [email, displayName, passwordHash]
    );
    await client.query("COMMIT");
    const user = created.rows[0];
    await new Promise((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
    req.session.user = publicUser(user);
    req.session.csrfToken = randomBytes(32).toString("hex");
    await new Promise((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
    return res.status(201).json({ user: publicUser(user), csrfToken: req.session.csrfToken });
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    if (error.code === "23505") return res.status(409).json({ error: "An account with this email already exists." });
    return next(error);
  } finally { client.release(); }
});

router.post("/login", loginLimiter, async (req, res, next) => {
  try {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = req.body?.password;
    if (!email || typeof password !== "string" || password.length > 72) {
      return res.status(400).json({ error: "Enter your email and password." });
    }
    const user = await findUserByEmail(email);
    if (!user || !user.isActive || !(await verifyPassword(password, user.passwordHash))) {
      return res.status(401).json({ error: "Email or password is incorrect." });
    }
    await new Promise((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
    req.session.user = publicUser(user);
    req.session.csrfToken = randomBytes(32).toString("hex");
    await new Promise((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
    await updateLastLogin(user.id);
    return res.json({ user: publicUser(user), csrfToken: req.session.csrfToken });
  } catch (error) { return next(error); }
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.session.user, csrfToken: req.session.csrfToken });
});

router.post("/logout", requireAuth, requireCsrf, (req, res, next) => {
  req.session.destroy(error => {
    if (error) return next(error);
    res.clearCookie("instep.sid", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax"
    });
    return res.status(204).end();
  });
});

router.get("/users", requireRole("ADMIN"), (req, res, next) => {
  listUsers().then(users => res.json({ users })).catch(next);
});

router.post("/users", requireRole("ADMIN"), requireCsrf, async (req, res, next) => {
  try {
    const { email, displayName, password, role, facultyId = null } = req.body ?? {};
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ||
        typeof displayName !== "string" || !displayName.trim() || displayName.trim().length > 120 ||
        !["ADMIN", "FACULTY"].includes(role) ||
        (role === "FACULTY" && (typeof facultyId !== "string" || !facultyId)) ||
        (role === "ADMIN" && facultyId !== null)) {
      return res.status(400).json({ error: "Provide a valid email, name, role and faculty link where required." });
    }
    if (!isStrongPassword(password)) {
      return res.status(400).json({ error: "Password must be 12–72 characters and include lowercase, uppercase, a number and a symbol." });
    }
    const existing = await findUserByEmail(normalizedEmail);
    if (existing) return res.status(409).json({ error: "An account with this email already exists." });
    const user = await createUser({
      email: normalizedEmail,
      displayName: displayName.trim(),
      passwordHash: await hashPassword(password),
      role,
      facultyId
    });
    return res.status(201).json({ user });
  } catch (error) {
    if (error.code === "23503") return res.status(400).json({ error: "The selected faculty record does not exist." });
    if (error.code === "23505") return res.status(409).json({ error: "An account with this email already exists." });
    return next(error);
  }
});

router.patch("/users/:id/active", requireRole("ADMIN"), requireCsrf, async (req, res, next) => {
  try {
    if (typeof req.body?.isActive !== "boolean") return res.status(400).json({ error: "Provide isActive as true or false." });
    if (req.params.id === req.session.user.id && !req.body.isActive) {
      return res.status(400).json({ error: "You cannot deactivate your own account." });
    }
    const updated = await setUserActive(req.params.id, req.body.isActive);
    return updated ? res.status(204).end() : res.status(404).json({ error: "User not found." });
  } catch (error) { return next(error); }
});

export default router;
