const A = ["ADMIN"], ALL = ["ADMIN", "FACULTY"];
const view = name => () => import(`../views/${name}.js`);

// Single source of truth for navigation, breadcrumbs, titles and access.
export const routes = [
  { id: "root", path: "/", redirect: "/overview" },
  { id: "sign-in", path: "/sign-in", title: "Sign in", public: true, load: view("sign-in") },
  { id: "overview", path: "/overview", title: "Overview", roles: ALL, nav: { label: "Overview", icon: "layout-dashboard" }, crumbs: [["Overview"]], load: view("overview") },
  { id: "timetable", path: "/timetable", title: "Timetable", roles: ALL, nav: { label: "Timetable", icon: "calendar-days" }, crumbs: [["Timetable"]], load: view("timetable") },
  { id: "timetable-versions", path: "/timetable/versions", title: "Versions", roles: A, nav: false, crumbs: [["Timetable", "/timetable"], ["Versions"]], load: view("versions") },
  { id: "scenarios", path: "/scenarios", title: "Scenario planner", roles: A, nav: { label: "Scenarios", icon: "git-compare-arrows" }, crumbs: [["Scenario planner"]], load: view("scenarios") },
  { id: "resources-root", path: "/resources", redirect: "/resources/sections" },
  { id: "resources", path: "/resources/:type", title: "Resources", roles: ALL, nav: { label: "Resources", icon: "database", href: "/resources/sections" }, crumbs: [["Resources", "/resources/sections"]], load: view("resources") },
  { id: "availability-root", path: "/availability", redirect: "/availability/faculty" },
  { id: "availability", path: "/availability/:kind", title: "Availability", roles: A, nav: { label: "Availability", icon: "clock", href: "/availability/faculty" }, crumbs: [["Availability", "/availability/faculty"]], load: view("availability") },
  { id: "accounts", path: "/accounts", title: "Accounts", roles: A, nav: { label: "Accounts", icon: "users" }, crumbs: [["Accounts"]], load: view("accounts") }
];
export const notFoundRoute = { id: "not-found", title: "Page not found", roles: ALL, crumbs: [["Not found"]], load: view("not-found") };
export const forbiddenRoute = { id: "forbidden", title: "Access denied", roles: ALL, crumbs: [["Access denied"]], load: view("forbidden") };
export function navFor(user) { return routes.filter(r => r.nav && (!r.roles || r.roles.includes(user?.role))); }
