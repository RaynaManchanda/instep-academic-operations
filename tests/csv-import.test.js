import test from "node:test";
import assert from "node:assert/strict";
import { parseCsv } from "../src/domain/csv-import.js";

test("CSV parser maps section records and converts numeric fields", () => {
  const result = parseCsv("id,name,size\\r\\nCSE-C,Computer Science C,42\\r\\n", "sections");
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.rows, [{ id: "CSE-C", name: "Computer Science C", size: 42 }]);
});

test("CSV parser preserves commas and escaped quotes in quoted names", () => {
  const result = parseCsv('id,name,size\\nCSE-C,"Computing, " "Advanced" " Group",42', "sections");
  assert.deepEqual(result.errors, []);
  assert.equal(result.rows[0].name, 'Computing, "Advanced"  Group');
});

test("faculty qualification lists use a pipe-delimited column", () => {
  const result = parseCsv("id,name,maxSessionsPerWeek,qualifiedSubjectIds\\nF-10,Faculty Ten,16,CS-201|CS-203", "faculty");
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.rows[0].qualifiedSubjectIds, ["CS-201", "CS-203"]);
  assert.equal(result.rows[0].maxSessionsPerWeek, 16);
});

test("CSV parser reports missing and unknown headers", () => {
  const result = parseCsv("id,name,students\\nCSE-C,Computer Science,42", "sections");
  assert.equal(result.rows.length, 0);
  assert.match(result.errors.join(" "), /Missing columns: size/);
  assert.match(result.errors.join(" "), /Unknown columns: students/);
});

test("CSV parser rejects unclosed quotes and inconsistent row widths", () => {
  const unclosed = parseCsv('id,name,size\\nCSE-C,"Computer Science,42', "sections");
  assert.match(unclosed.errors.join(" "), /unclosed quoted field/i);
  const uneven = parseCsv("id,name,size\\nCSE-C,Computer Science", "sections");
  assert.match(uneven.errors.join(" "), /expected 3 columns/i);
});

test("CSV parser enforces the 500-row limit", () => {
  const rows = Array.from({ length: 501 }, (_, index) => `SEC-${index},Section ${index},30`);
  const result = parseCsv("id,name,size\\n" + rows.join("\\n"), "sections");
  assert.match(result.errors.join(" "), /up to 500 records/i);
});
