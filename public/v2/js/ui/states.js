import { h, icon } from "../core/dom.js";

export function skeleton(rows = 4) {
  return h("div", { class: "skeleton-stack", role: "status", "aria-label": "Loading" },
    Array.from({ length: rows }, (_, i) => h("span", { class: "skeleton", style: `width:${92 - i * 11}%` })));
}
export function emptyState({ icon: name = "layers", title, text, action }) {
  return h("div", { class: "state" }, h("span", { class: "state-icon" }, icon(name, "icon-lg")), h("h3", {}, title), text ? h("p", {}, text) : null, action || null);
}
export function errorState({ message, onRetry, title = "Something went wrong" }) {
  return h("div", { class: "state state-error", role: "alert" },
    h("span", { class: "state-icon" }, icon("circle-alert", "icon-lg")), h("h3", {}, title), h("p", {}, message),
    onRetry ? h("button", { class: "btn", type: "button", onClick: onRetry }, icon("refresh-cw"), "Try again") : null);
}
export function alertBox({ kind = "info", title, text, children, action }) {
  const names = { info: "info", success: "circle-check", warning: "triangle-alert", danger: "circle-alert" };
  return h("div", { class: `alert alert-${kind}`, role: kind === "danger" ? "alert" : "status" },
    icon(names[kind]),
    h("div", { class: "alert-body" }, title ? h("div", { class: "alert-title" }, title) : null, text ? h("div", {}, text) : null, children || null),
    action || null);
}
export function badge(text, kind = "", dot = false) { return h("span", { class: "badge" + (kind ? " badge-" + kind : "") }, dot ? h("span", { class: "dot" }) : null, text); }
export function field({ label, id, help, error, control }) {
  return h("div", { class: "field" }, h("label", { for: id }, label), control, help ? h("div", { class: "field-help", id: id + "-help" }, help) : null,
    error ? h("div", { class: "field-error", id: id + "-err", role: "alert" }, icon("circle-alert"), error) : null);
}
export function button(label, { variant = "", iconName, onClick, small, type = "button", disabled, ariaLabel, title } = {}) {
  return h("button", { class: `btn ${variant ? "btn-" + variant : ""} ${small ? "btn-sm" : ""} ${!label ? "btn-icon" : ""}`.replace(/\s+/g, " ").trim(), type, onClick, disabled, "aria-label": ariaLabel, title },
    iconName ? icon(iconName) : null, label || null);
}
