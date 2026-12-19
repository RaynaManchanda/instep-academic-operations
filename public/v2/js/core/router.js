// History API router. Pure helpers are exported separately so they can be unit-tested in Node.
export function normalizePath(path) {
  const clean = ("/" + String(path || "").split(/[?#]/)[0]).replace(/\/+/g, "/");
  return clean.length > 1 ? clean.replace(/\/$/, "") : clean;
}

export function parseQuery(search = "") {
  const out = {};
  for (const [k, v] of new URLSearchParams(search.startsWith("?") ? search : "?" + search)) out[k] = v;
  return out;
}

export function matchRoute(routes, path) {
  const target = normalizePath(path).split("/").filter(Boolean);
  for (const route of routes) {
    const pattern = normalizePath(route.path).split("/").filter(Boolean);
    if (pattern.length !== target.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < pattern.length; i++) {
      if (pattern[i].startsWith(":")) params[pattern[i].slice(1)] = decodeURIComponent(target[i]);
      else if (pattern[i] !== target[i]) { ok = false; break; }
    }
    if (ok) return { route, params };
  }
  return null;
}

export function stripBase(pathname, base) {
  if (pathname === base) return "/";
  return pathname.startsWith(base + "/") ? pathname.slice(base.length) : pathname;
}

export function createRouter({ base, routes, resolve, onNavigate, guard }) {
  let current = null;
  let busy = false;
  const state = { path: null };

  async function go(to, { replace = false, force = false } = {}) {
    const url = new URL(to.startsWith("http") ? to : base + normalizePath(to) + (to.includes("?") ? "?" + to.split("?")[1] : ""), location.origin);
    const path = stripBase(url.pathname, base);
    if (!force && guard) {
      const allowed = await guard({ from: state.path, to: path });
      if (!allowed) return false;
    }
    const full = url.pathname + url.search;
    if (replace) history.replaceState({}, "", full); else if (full !== location.pathname + location.search) history.pushState({}, "", full);
    await render(path, parseQuery(url.search));
    return true;
  }

  async function render(path, query) {
    const match = matchRoute(routes, path);
    state.path = path;
    const token = (busy = {});
    const result = await resolve({ path, query, match });
    if (token !== busy) return;
    current = result;
    if (onNavigate) onNavigate({ path, query, match, result });
  }

  function start() {
    document.addEventListener("click", event => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const a = event.target.closest && event.target.closest("a[data-link]");
      if (!a || a.target === "_blank") return;
      event.preventDefault();
      go(a.getAttribute("href").replace(new RegExp("^" + base), "") || "/");
    });
    let popping = false;
    window.addEventListener("popstate", async () => {
      if (popping) return;
      const path = stripBase(location.pathname, base);
      if (guard) {
        const allowed = await guard({ from: state.path, to: path });
        if (!allowed) { popping = true; history.pushState({}, "", base + state.path); popping = false; return; }
      }
      render(path, parseQuery(location.search));
    });
    return render(stripBase(location.pathname, base), parseQuery(location.search));
  }

  return { start, go, current: () => current, path: () => state.path };
}
