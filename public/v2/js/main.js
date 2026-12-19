import { APP_BASE } from "./core/config.js";
import { api } from "./core/api.js";
import { store } from "./core/store.js";
import { applyTheme } from "./core/theme.js";
import { createRouter, matchRoute } from "./core/router.js";
import { routes, notFoundRoute, forbiddenRoute } from "./core/routes.js";
import { canAccess } from "./core/permissions.js";
import { timetable } from "./core/timetable-store.js";
import { guards } from "./core/guards.js";
import { buildShell } from "./ui/shell.js";
import { skeleton, errorState } from "./ui/states.js";
import { confirmDialog, toast } from "./ui/overlay.js";
import { h, mount } from "./core/dom.js";

applyTheme();
const root = document.getElementById("root");
let shell = null;
let cleanup = null;
let router;

async function signOut() {
  try { await api("/api/auth/logout", { method: "POST", body: {} }); } catch { /* session may already be gone */ }
  location.assign(APP_BASE + "/sign-in");
}

api.onUnauthorized = () => {
  store.set({ session: null, catalog: null });
  timetable.reset(); shell = null;
  toast("Your session has ended. Please sign in again.", "error");
  router.go("/sign-in", { replace: true, force: true });
};

async function restoreSession() {
  try { store.set({ session: await api("/api/auth/me") }); } catch { store.set({ session: null }); }
}

function ensureShell(user) {
  if (shell) return shell;
  shell = buildShell({ user, onSignOut: signOut });
  mount(root, shell.el);
  timetable.subscribe(() => {
    const link = shell?.el.querySelector('[data-route="timetable"]');
    if (!link) return;
    link.querySelector(".nav-dot")?.remove();
    if (timetable.isDirty()) link.append(h("span", { class: "nav-dot", title: "Unsaved timetable changes", role: "img", "aria-label": "Unsaved timetable changes" }));
  });
  return shell;
}

async function resolve({ path, match }) {
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  guards.clear();
  const user = store.user();
  let route = match?.route;
  const params = match?.params || {};
  if (route?.redirect) { router.go(route.redirect, { replace: true, force: true }); return null; }
  if (!route) route = notFoundRoute;
  if (!route.public && !user) { router.go("/sign-in", { replace: true, force: true }); return null; }
  if (route.id === "sign-in" && user) { router.go("/overview", { replace: true, force: true }); return null; }
  if (route.id !== "not-found" && !canAccess(route, user)) route = forbiddenRoute;

  const ctx = { params, query: Object.fromEntries(new URLSearchParams(location.search)), user, router, route };
  try {
    if (route.public) {
      shell = null;
      document.title = `${route.title} · INSTEP`;
      const mod = await route.load();
      const holder = h("div");
      mount(root, holder);
      cleanup = (await mod.default({ ...ctx, root: holder, onSignedIn: () => router.go("/overview", { force: true }) }))?.cleanup || null;
      return route;
    }
    const s = ensureShell(user);
    let crumbs = route.crumbs;
    let title = route.title;
    if (route.id === "resources" && params.type) crumbs = [...route.crumbs];
    s.setPage({ route, crumbs, title });
    mount(s.main, skeleton(6));
    const mod = await route.load();
    mount(s.main);
    const out = await mod.default({ ...ctx, main: s.main, setPage: patch => s.setPage({ route, crumbs: patch.crumbs || crumbs, title: patch.title || title }) });
    cleanup = out?.cleanup || null;
    s.main.focus({ preventScroll: true });
    document.getElementById("page-title")?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  } catch (error) {
    console.error(error);
    if (shell) mount(shell.main, errorState({ message: error.message || "This page failed to load.", onRetry: () => router.go(location.pathname.replace(APP_BASE, "") || "/", { replace: true, force: true }) }));
  }
  return route;
}

async function guard({ to }) {
  if (!guards.isDirty()) return true;
  return confirmDialog({ title: "Leave without saving?", message: guards.message(), confirmLabel: "Leave page", cancelLabel: "Stay", danger: true });
}

window.addEventListener("beforeunload", e => { if (guards.isDirty() || timetable.isDirty()) { e.preventDefault(); e.returnValue = ""; } });

await restoreSession();
router = createRouter({ base: APP_BASE, routes, resolve, guard });
window.instep = { router };
router.start();
void matchRoute;
