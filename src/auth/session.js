import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import { pool } from "../data/database.js";

const PgSession = connectPgSimple(session);

if (!pool) {
  throw new Error("DATABASE_URL is required for authenticated sessions.");
}

const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret || sessionSecret.length < 32) {
  throw new Error("SESSION_SECRET must contain at least 32 characters.");
}

export const sessionMiddleware = session({
  name: "instep.sid",
  secret: sessionSecret,
  store: new PgSession({
    pool,
    tableName: "sessions",
    createTableIfMissing: false,
    pruneSessionInterval: 15 * 60
  }),
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 8 * 60 * 60 * 1000
  }
});

export function requireAuth(req, res, next) {
  if (!req.session?.user) return res.status(401).json({ error: "Sign in to continue." });
  return next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session?.user) return res.status(401).json({ error: "Sign in to continue." });
    if (!roles.includes(req.session.user.role)) {
      return res.status(403).json({ error: "You do not have permission to perform this action." });
    }
    return next();
  };
}

export function requireCsrf(req, res, next) {
  const expected = req.session?.csrfToken;
  const supplied = req.get("x-csrf-token");
  if (!expected || !supplied || supplied !== expected) {
    return res.status(403).json({ error: "Your security token is missing or expired. Refresh and try again." });
  }
  return next();
}