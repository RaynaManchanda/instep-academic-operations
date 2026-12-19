// Syntax-checks every JavaScript file under public/v2/js (no build step, so this is the lint gate).
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const files = walk("public/v2/js").filter(f => f.endsWith(".js"));
let failed = 0;
for (const file of files) {
  const r = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (r.status !== 0) { failed++; console.error(`Syntax error in ${file}\n${r.stderr}`); }
}
console.log(`Checked ${files.length} UI files, ${failed} with errors.`);
process.exitCode = failed ? 1 : 0;
