const schemas = {
  sections: ["id", "name", "size"],
  faculty: ["id", "name", "maxSessionsPerWeek", "qualifiedSubjectIds"],
  rooms: ["id", "name", "type", "capacity"],
  subjects: ["id", "name", "roomType"],
  requirements: ["id", "name", "sectionId", "subjectId", "facultyId", "sessionsPerWeek", "roomType"]
};

export const importSchemas = schemas;

export function parseCsv(source, type) {
  if (typeof source !== "string" || source.length > 100_000) {
    return { rows: [], errors: ["Upload a CSV file smaller than 100 KB."] };
  }
  const schema = schemas[type];
  if (!schema) return { rows: [], errors: ["Choose a supported resource type."] };

  const input = source.replace(/^\\uFEFF/, "");
  const records = [];
  let record = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (quoted) {
      if (character === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === ",") {
      record.push(field.trim());
      field = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && input[index + 1] === "\n") index += 1;
      record.push(field.trim());
      field = "";
      if (record.some(value => value !== "")) records.push(record);
      record = [];
    } else {
      field += character;
    }
  }
  if (quoted) return { rows: [], errors: ["The CSV contains an unclosed quoted field."] };
  record.push(field.trim());
  if (record.some(value => value !== "")) records.push(record);
  if (records.length < 2) return { rows: [], errors: ["Include a header row and at least one data row."] };
  if (records.length > 501) return { rows: [], errors: ["Import up to 500 records at a time."] };

  const headers = records[0].map(value => value.replace(/^\\s+|\\s+$/g, ""));
  const errors = [];
  if (new Set(headers).size !== headers.length) errors.push("The CSV contains duplicate column headers.");
  const missing = schema.filter(header => !headers.includes(header) && !(type === "faculty" && ["maxSessionsPerWeek", "qualifiedSubjectIds"].includes(header)) && !(["subjects", "requirements"].includes(type) && header === "roomType"));
  const unknown = headers.filter(header => !schema.includes(header));
  if (missing.length) errors.push("Missing columns: " + missing.join(", ") + ".");
  if (unknown.length) errors.push("Unknown columns: " + unknown.join(", ") + ".");
  if (errors.length) return { rows: [], errors };

  const rows = records.slice(1).map((values, index) => {
    if (values.length !== headers.length) {
      errors.push(`Row ${index + 2}: expected ${headers.length} columns but found ${values.length}.`);
      return null;
    }
    const row = Object.fromEntries(headers.map((header, column) => [header, values[column]]));
    if (type === "sections" || type === "rooms") {
      for (const key of ["size", "capacity"]) if (row[key] !== undefined && row[key] !== "") row[key] = Number(row[key]);
    }
    if (type === "faculty") {
      row.maxSessionsPerWeek = row.maxSessionsPerWeek ? Number(row.maxSessionsPerWeek) : 18;
      row.qualifiedSubjectIds = row.qualifiedSubjectIds
        ? row.qualifiedSubjectIds.split("|").map(value => value.trim()).filter(Boolean)
        : [];
    }
    if (type === "requirements") {
      row.sessionsPerWeek = Number(row.sessionsPerWeek);
      if (!row.roomType) row.roomType = null;
    }
    if (type === "subjects" && !row.roomType) row.roomType = null;
    return row;
  }).filter(Boolean);
  return { rows, errors };
}
