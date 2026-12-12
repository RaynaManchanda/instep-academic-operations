import bcrypt from "bcryptjs";

const COST_FACTOR = 12;

export async function hashPassword(password) {
  return bcrypt.hash(password, COST_FACTOR);
}

export async function verifyPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash);
}

export function isStrongPassword(password) {
  return typeof password === "string" &&
    password.length >= 12 &&
    password.length <= 72 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /\d/.test(password) &&
    /[^A-Za-z0-9]/.test(password);
}