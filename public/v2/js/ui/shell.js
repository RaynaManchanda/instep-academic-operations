import { h, icon, initials, clear } from "../core/dom.js";
import { navFor } from "../core/routes.js";
import { STORAGE } from "../core/config.js";
import { getTheme, setTheme } from "../core/theme.js";
import { openMenu } from "./overlay.js";
import { breadcrumb } from "./page.js";

export function buildShell({ user, onSignOut }) {
  const root = document.documentElement;
  try { root.dataset.sidebar = localStorage.getItem(STORAGE.sidebar) === "collapsed" ? "collapsed" : "expanded"; } catch { root.dataset.sidebar = "expanded"; }
  const links = navFor(user).map(r => h("a", { class: "nav-link", href: "/v2" + (r.nav.href || r.path), "data-link": true, dataset: { route: r.id }, title: r.nav.label },
    icon(r.nav.icon, "icon-lg"), h("span", { class: "nav-text" }, r.nav.label)));
  const toggle = h("button", { class: "btn btn-ghost btn-icon btn-sm sidebar-toggle", type: "button", "aria-label": "Collapse sidebar", onClick: () => {
    const next = root.dataset.sidebar === "collapsed" ? "expanded" : "collapsed";
    root.dataset.sidebar = next; try { localStorage.setItem(STORAGE.sidebar, next); } catch { /* ignore */ }
  } }, icon("panel-left-close"));
  const sidebar = h("aside", { class: "sidebar", id: "sidebar", "aria-label": "Primary" },
    h("div", { class: "sidebar-head" }, h("a", { class: "brand", href: "/v2/overview", "data-link": true }, h("span", { class: "brand-mark" }, "in"), h("span", { class: "brand-text" }, "instep")), toggle),
    h("nav", { class: "nav", "aria-label": "Main" }, h("div", { class: "nav-label" }, "Workspace"), links),
    h("div", { class: "sidebar-foot" }, h("button", { class: "nav-link", type: "button", style: "width:100%;background:none;border:0;font:inherit", onClick: () => { root.dataset.sidebar = root.dataset.sidebar === "collapsed" ? "expanded" : "collapsed"; try { localStorage.setItem(STORAGE.sidebar, root.dataset.sidebar); } catch { /* ignore */ } }, "aria-label": "Toggle sidebar width" }, icon("panel-left-open", "icon-lg"), h("span", { class: "nav-text" }, "Collapse"))));
  const crumbHost = h("div", {});
  const menuBtn = h("button", { class: "btn btn-ghost btn-icon mobile-only", type: "button", "aria-label": "Open navigation", "aria-controls": "sidebar", onClick: () => setNav(true) }, icon("menu", "icon-lg"));
  const themeBtn = h("button", { class: "btn btn-ghost btn-icon", type: "button", "aria-label": "Appearance", "aria-haspopup": "menu", onClick: () => {
    const cur = getTheme();
    openMenu(themeBtn, [{ heading: "Appearance" }, ...[["light", "Light", "sun"], ["dark", "Dark", "moon"], ["system", "System", "monitor"]].map(([v, l, i]) => ({ label: l, icon: i, checked: cur === v, onSelect: () => setTheme(v) }))]);
  } }, icon("sun", "icon-lg"));
  const acct = h("button", { class: "account-btn", type: "button", "aria-haspopup": "menu", onClick: () => openMenu(acct, [
    { heading: user.displayName + " · " + (user.role === "ADMIN" ? "Administrator" : "Faculty") },
    { heading: user.email },
    "sep", { label: "Sign out", icon: "log-out", onSelect: onSignOut }
  ]) }, h("span", { class: "avatar" }, initials(user.displayName)), h("span", { class: "hide-sm", style: "font-size:13px;font-weight:500" }, user.displayName), icon("chevron-down"));
  const topbar = h("header", { class: "topbar" }, menuBtn, crumbHost, h("div", { class: "topbar-spacer" }), h("div", { class: "topbar-actions" }, themeBtn, acct));
  const main = h("main", { class: "main", id: "main", tabindex: "-1" });
  const live = h("div", { class: "sr-only", role: "status", "aria-live": "polite", id: "route-live" });
  const scrim = h("div", { class: "scrim hidden", onClick: () => setNav(false) });
  const wrap = h("div", { class: "main-wrap" }, topbar, main);
  const app = h("div", { class: "app" }, sidebar, scrim, wrap, live);

  function setNav(open) { root.dataset.navOpen = String(open); scrim.classList.toggle("hidden", !open); if (open) sidebar.querySelector("a")?.focus(); else menuBtn.focus(); }
  sidebar.addEventListener("click", e => { if (e.target.closest("a[data-link]")) { root.dataset.navOpen = "false"; scrim.classList.add("hidden"); } });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && root.dataset.navOpen === "true") setNav(false); });

  return {
    el: app, main,
    setPage({ route, crumbs, title }) {
      links.forEach(a => { const on = a.dataset.route === route.id; on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); });
      clear(crumbHost); if (crumbs) crumbHost.append(breadcrumb([["INSTEP", "/overview"], ...crumbs]));
      document.title = `${title} · INSTEP`;
      live.textContent = `${title} page loaded`;
    }
  };
}
