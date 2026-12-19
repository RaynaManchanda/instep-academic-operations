import { STORAGE } from "./config.js";
const MODES = ["light", "dark", "system"];
export function getTheme() {
  try { const v = localStorage.getItem(STORAGE.theme); return MODES.includes(v) ? v : "light"; } catch { return "light"; }
}
export function setTheme(mode) {
  const m = MODES.includes(mode) ? mode : "light";
  document.documentElement.dataset.theme = m;
  try { localStorage.setItem(STORAGE.theme, m); } catch { /* storage may be unavailable */ }
  return m;
}
export function applyTheme() { document.documentElement.dataset.theme = getTheme(); }
