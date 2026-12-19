import { h, icon } from "../core/dom.js";

const FOCUSABLE = 'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])';
let uid = 0;

function trap(root, onEscape) {
  const previous = document.activeElement;
  const onKey = event => {
    if (event.key === "Escape") { event.stopPropagation(); onEscape(); return; }
    if (event.key !== "Tab") return;
    const items = [...root.querySelectorAll(FOCUSABLE)].filter(n => n.offsetParent !== null || n === document.activeElement);
    if (!items.length) { event.preventDefault(); return; }
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };
  root.addEventListener("keydown", onKey);
  return () => { root.removeEventListener("keydown", onKey); if (previous && previous.focus && document.contains(previous)) previous.focus(); };
}

function open({ panel, center, label, onClose, initialFocus }) {
  const overlay = h("div", { class: "overlay" + (center ? " center" : "") }, panel);
  panel.setAttribute("role", center ? "dialog" : "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", label);
  let closed = false;
  const release = trap(overlay, () => close());
  function close(value) {
    if (closed) return; closed = true; release(); overlay.remove();
    document.documentElement.style.overflow = "";
    onClose?.(value);
  }
  overlay.addEventListener("mousedown", e => { if (e.target === overlay) close(); });
  document.body.append(overlay);
  document.documentElement.style.overflow = "hidden";
  const target = (initialFocus && panel.querySelector(initialFocus)) || panel.querySelector("input,select,textarea") || panel.querySelector(FOCUSABLE);
  (target || panel).focus();
  return { close, el: overlay };
}

/** Right-hand side drawer. `content` is a node; `footer` is an array of nodes. */
export function drawer({ title, subtitle, content, footer = [], onClose, initialFocus }) {
  const id = "drawer-title-" + (++uid);
  const handle = { close: () => {} };
  const panel = h("aside", { class: "drawer", tabindex: "-1" },
    h("div", { class: "drawer-head" },
      h("div", {}, h("h2", { id }, title), subtitle ? h("p", { class: "muted" }, subtitle) : null),
      h("button", { class: "btn btn-ghost btn-icon btn-sm", type: "button", "aria-label": "Close", onClick: () => handle.close() }, icon("x"))),
    h("div", { class: "drawer-body" }, content),
    footer.length ? h("div", { class: "drawer-foot" }, footer) : null);
  Object.assign(handle, open({ panel, label: id, onClose, initialFocus }));
  return handle;
}

/** Generic modal dialog. actions: [{label, variant, value}] resolve the returned promise with value. */
export function modal({ title, content, actions, initialFocus, validate }) {
  return new Promise(resolve => {
    const id = "dialog-title-" + (++uid);
    let handle;
    const buttons = actions.map(a => h("button", {
      class: "btn " + (a.variant === "primary" ? "btn-primary" : a.variant === "danger" ? "btn-danger" : ""), type: "button",
      onClick: () => { if (a.value !== false && validate && !validate(a.value)) return; handle.close(a.value); }
    }, a.label));
    const panel = h("div", { class: "dialog", tabindex: "-1" },
      h("div", { class: "dialog-body" }, h("h2", { id }, title), content),
      h("div", { class: "dialog-foot" }, buttons));
    handle = open({ panel, center: true, label: id, initialFocus, onClose: v => resolve(v === undefined ? false : v) });
  });
}

export function confirmDialog({ title, message, detail, confirmLabel = "Confirm", cancelLabel = "Cancel", danger = false }) {
  return modal({
    title,
    content: h("div", { class: "stack", style: "gap:8px" }, h("p", {}, message), detail || null),
    actions: [{ label: cancelLabel, value: false }, { label: confirmLabel, value: true, variant: danger ? "danger" : "primary" }],
    initialFocus: ".dialog-foot button:first-child"
  });
}

export function toast(message, kind = "success") {
  let host = document.querySelector(".toasts");
  if (!host) { host = h("div", { class: "toasts", role: "status", "aria-live": "polite" }); document.body.append(host); }
  const node = h("div", { class: "toast" }, icon(kind === "success" ? "circle-check" : "circle-alert"), message);
  host.append(node);
  setTimeout(() => node.remove(), 3600);
}

/** Dropdown menu anchored below a button. items: [{label, icon, onSelect, danger, checked, disabled} | "sep" | {heading}] */
export function openMenu(anchor, items, { align = "right" } = {}) {
  document.querySelector(".menu")?.remove();
  const menu = h("div", { class: "menu", role: "menu" });
  const close = () => { menu.remove(); document.removeEventListener("mousedown", onDoc, true); document.removeEventListener("keydown", onKey, true); anchor.setAttribute("aria-expanded", "false"); anchor.focus(); };
  const onDoc = e => { if (!menu.contains(e.target) && !anchor.contains(e.target)) close(); };
  const onKey = e => {
    if (e.key === "Escape") { e.preventDefault(); close(); }
    const els = [...menu.querySelectorAll("button:not(:disabled)")], i = els.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); els[(i + 1) % els.length]?.focus(); }
    if (e.key === "ArrowUp") { e.preventDefault(); els[(i - 1 + els.length) % els.length]?.focus(); }
  };
  for (const item of items) {
    if (item === "sep") menu.append(h("div", { class: "menu-sep", role: "separator" }));
    else if (item.heading) menu.append(h("div", { class: "menu-head" }, item.heading));
    else menu.append(h("button", {
      class: "menu-item" + (item.danger ? " danger" : ""), type: "button", role: item.checked === undefined ? "menuitem" : "menuitemradio",
      "aria-checked": item.checked === undefined ? false : String(item.checked), disabled: item.disabled,
      onClick: () => { close(); item.onSelect?.(); }
    }, item.icon ? icon(item.icon) : null, item.label));
  }
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  menu.style.top = r.bottom + 6 + window.scrollY + "px";
  if (align === "right") menu.style.right = Math.max(8, window.innerWidth - r.right) + "px"; else menu.style.left = r.left + "px";
  anchor.setAttribute("aria-expanded", "true");
  document.addEventListener("mousedown", onDoc, true);
  document.addEventListener("keydown", onKey, true);
  (menu.querySelector("button:not(:disabled)") || menu).focus();
  return close;
}
