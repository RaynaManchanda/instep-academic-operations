import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const css = readFileSync("public/v2/css/tokens.css", "utf8");
const block = selector => { const i = css.indexOf(selector + " {"); assert.ok(i >= 0, selector); return css.slice(i, css.indexOf("\n}", i)); };
const vars = text => Object.fromEntries([...text.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]));
const light = vars(block(":root")), dark = { ...light, ...vars(block('[data-theme="dark"]')) };
const sysStart = css.indexOf('[data-theme="system"] {'); const system = { ...light, ...vars(css.slice(sysStart, css.indexOf("\n  }", sysStart))) };

const lum = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const TEXT = [["--color-text", "--color-bg"], ["--color-text", "--color-surface"], ["--color-text-muted", "--color-surface"], ["--color-text-muted", "--color-bg"], ["--color-text-faint", "--color-surface"], ["--color-text-faint", "--color-bg"],
  ["--color-primary-text", "--color-primary-soft"], ["--color-primary-text", "--color-surface"], ["--color-on-primary", "--color-primary"], ["--color-on-primary", "--color-primary-hover"],
  ["--color-success", "--color-success-bg"], ["--color-warning", "--color-warning-bg"], ["--color-danger", "--color-danger-bg"], ["--color-info", "--color-info-bg"],
  ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => [`--dc${i}-text`, `--dc${i}-bg`])];
const UI = [["--color-control-border", "--color-surface"], ["--color-focus", "--color-surface"], ["--color-focus", "--color-bg"], ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => [`--dc${i}-edge`, `--dc${i}-bg`])];

for (const [name, theme] of [["light", light], ["dark", dark]]) {
  test(`${name}: text pairs meet WCAG AA (4.5:1)`, () => { for (const [f, b] of TEXT) assert.ok(ratio(theme[f], theme[b]) >= 4.5, `${f} on ${b} = ${ratio(theme[f], theme[b]).toFixed(2)}`); });
  test(`${name}: UI component pairs meet 3:1`, () => { for (const [f, b] of UI) assert.ok(ratio(theme[f], theme[b]) >= 3, `${f} on ${b} = ${ratio(theme[f], theme[b]).toFixed(2)}`); });
}
test("the System theme's dark values match the explicit Dark theme (no drift)", () => {
  for (const k of Object.keys(vars(block('[data-theme="dark"]')))) if (k.startsWith("--color-") || k.startsWith("--dc")) assert.equal(system[k], dark[k], k);
});
test("no text smaller than 12px anywhere in the v2 stylesheets", () => {
  const dir = "public/v2/css";
  for (const f of readdirSync(dir)) {
    const text = readFileSync(path.join(dir, f), "utf8");
    for (const m of text.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) assert.ok(Number(m[1]) >= 12, `${f}: ${m[0]}`);
    for (const m of text.matchAll(/font:\s*[^;]*?(\d+(?:\.\d+)?)px/g)) assert.ok(Number(m[1]) >= 12, `${f}: ${m[0]}`);
  }
});
test("v2 views use no inline font sizes below 12px", () => {
  const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  for (const f of walk("public/v2/js").filter(f => f.endsWith(".js"))) for (const m of readFileSync(f, "utf8").matchAll(/font-size:\s*(\d+)px/g)) assert.ok(Number(m[1]) >= 12, `${f}: ${m[0]}`);
});
