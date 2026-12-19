import { h } from "../core/dom.js";

export function breadcrumb(crumbs) {
  return h("nav", { class: "breadcrumb", "aria-label": "Breadcrumb" },
    h("ol", {}, crumbs.map(([label, href], i) => h("li", {}, href && i < crumbs.length - 1 ? h("a", { href: "/v2" + href, "data-link": true }, label) : h("span", i === crumbs.length - 1 ? { "aria-current": "page" } : {}, label)))));
}
export function pageHeader({ title, description, actions = [] }) {
  return h("header", { class: "page-header" },
    h("div", {}, h("h1", { tabindex: "-1", id: "page-title" }, title), description ? h("p", {}, description) : null),
    actions.length ? h("div", { class: "page-actions" }, actions) : null);
}
export function routeTabs(tabs, label = "Sections") {
  return h("nav", { class: "tabs", "aria-label": label }, tabs.map(t => h("a", { class: "tab", href: "/v2" + t.href, "data-link": true, "aria-current": t.current ? "page" : false }, t.label)));
}
