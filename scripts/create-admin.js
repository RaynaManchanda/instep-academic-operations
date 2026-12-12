import "dotenv/config";
import { hashPassword, isStrongPassword } from "../src/auth/passwords.js";
import { createUser, findUserByEmail } from "../src/auth/user-repository.js";
import { closeDatabase } from "../src/data/database.js";

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const displayName = process.env.ADMIN_NAME?.trim();
const password = process.env.ADMIN_PASSWORD;

try {
  if (!email || !displayName || !password) {
    throw new Error("Set ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD in your local environment before running this command.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("ADMIN_EMAIL must be a valid email address.");
  if (!isStrongPassword(password)) {
    throw new Error("ADMIN_PASSWORD must be 12–72 characters and include lowercase, uppercase, a number and a symbol.");
  }
  if (await findUserByEmail(email)) throw new Error("An account with this email already exists.");
  const user = await createUser({
    email,
    displayName,
    passwordHash: await hashPassword(password),
    role: "ADMIN"
  });
  console.log(`Administrator account created for ${user.email}.`);
} catch (error) {
  console.error("Could not create administrator:", error.message);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}