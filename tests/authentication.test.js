import test from "node:test";
import assert from "node:assert/strict";
import { isStrongPassword } from "../src/auth/passwords.js";

test("password policy accepts a strong password", () => {
  assert.equal(isStrongPassword("Academic-Admin-2026!"), true);
});

test("password policy rejects short, simple and oversized passwords", () => {
  assert.equal(isStrongPassword("Short1!"), false);
  assert.equal(isStrongPassword("alllowercase123!"), false);
  assert.equal(isStrongPassword("ALLUPPERCASE123!"), false);
  assert.equal(isStrongPassword("NoDigits-Password!"), false);
  assert.equal(isStrongPassword("NoSymbolsPassword123"), false);
  assert.equal(isStrongPassword("A".repeat(73) + "a1!"), false);
  assert.equal(isStrongPassword(null), false);
});
