import { h, icon, mount, formatDateTime, formatDate } from "../core/dom.js";
import { api } from "../core/api.js";
import { loadCatalog, store } from "../core/store.js";
import { pageHeader } from "../ui/page.js";
import { skeleton, errorState, emptyState, alertBox, badge, field } from "../ui/states.js";
import { dataTable } from "../ui/table.js";
import { drawer, confirmDialog, toast } from "../ui/overlay.js";

const CHECKS = [["At least 12 characters", p => p.length >= 12], ["A lowercase letter", p => /[a-z]/.test(p)], ["An uppercase letter", p => /[A-Z]/.test(p)], ["A number", p => /\d/.test(p)], ["A symbol", p => /[^A-Za-z0-9]/.test(p)], ["No more than 72 characters", p => p.length <= 72]];

export function generatePassword(length = 16) {
  const sets = ["abcdefghijkmnopqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "!@#$%^&*-_=+?"];
  const rnd = n => { const b = new Uint32Array(1); const max = Math.floor(0x100000000 / n) * n; do crypto.getRandomValues(b); while (b[0] >= max); return b[0] % n; };
  const chars = sets.map(s => s[rnd(s.length)]);
  const all = sets.join("");
  while (chars.length < length) chars.push(all[rnd(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) { const j = rnd(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  return chars.join("");
}

export default async function accountsView({ main, user }) {
  const host = h("div");
  mount(main, host);
  let table, catalog;

  const header = () => pageHeader({ title: "Accounts", description: "Administrators manage everything. Faculty accounts see their own timetable and reference data.",
    actions: [h("button", { class: "btn btn-primary", type: "button", onClick: openCreate }, icon("plus"), "Create account")] });

  async function boot() {
    mount(host, header(), skeleton(6));
    try {
      catalog = await loadCatalog(api);
      const { users } = await api("/api/auth/users");
      const facName = id => catalog.faculty.find(f => f.id === id)?.name || id;
      table = dataTable({ label: "User accounts", rows: users, pageSize: 10, searchText: u => `${u.displayName} ${u.email} ${u.role}`,
        filters: [{ key: "role", label: "Role", options: [{ value: "ADMIN", label: "Administrator" }, { value: "FACULTY", label: "Faculty" }], test: (u, v) => u.role === v }, { key: "st", label: "Status", options: [{ value: "on", label: "Active" }, { value: "off", label: "Inactive" }], test: (u, v) => (v === "on") === u.isActive }],
        columns: [
          { key: "displayName", label: "Name", render: u => h("div", {}, h("b", {}, u.displayName, u.id === user.id ? h("span", { class: "muted", style: "font-weight:400" }, " (you)") : null), h("div", { class: "cell-sub" }, u.email)) },
          { key: "role", label: "Role", render: u => badge(u.role === "ADMIN" ? "Administrator" : "Faculty", u.role === "ADMIN" ? "primary" : "") },
          { key: "facultyId", label: "Linked faculty", className: "hide-sm", render: u => u.facultyId ? facName(u.facultyId) : h("span", { class: "muted" }, "—") },
          { key: "isActive", label: "Status", value: u => (u.isActive ? 1 : 0), render: u => badge(u.isActive ? "Active" : "Inactive", u.isActive ? "success" : "danger", true) },
          { key: "lastLoginAt", label: "Last sign-in", className: "hide-sm", value: u => (u.lastLoginAt ? Date.parse(u.lastLoginAt) : 0), render: u => u.lastLoginAt ? formatDateTime(u.lastLoginAt) : h("span", { class: "muted" }, "Never") },
          { key: "createdAt", label: "Created", className: "hide-sm", value: u => Date.parse(u.createdAt), render: u => formatDate(u.createdAt) },
          { key: "_a", label: "", sortable: false, className: "col-actions", render: u => { const self = u.id === user.id;
            return h("button", { class: "btn btn-sm", type: "button", disabled: self && u.isActive, title: self ? "You can't deactivate your own account" : null, onClick: () => toggle(u) }, u.isActive ? "Deactivate" : "Activate"); } }],
        empty: emptyState({ icon: "users", title: "No accounts yet" }) });
      mount(host, header(), table.el);
    } catch (e) { mount(host, header(), errorState({ message: e.message, onRetry: boot })); }
  }

  async function toggle(u) {
    const next = !u.isActive;
    if (!(await confirmDialog({ title: `${next ? "Activate" : "Deactivate"} ${u.displayName}?`, message: next ? "They will be able to sign in again." : "They will be signed out immediately and won't be able to sign in until reactivated.", confirmLabel: next ? "Activate" : "Deactivate", danger: !next }))) return;
    try { await api(`/api/auth/users/${u.id}/active`, { method: "PATCH", body: { isActive: next } }); toast(next ? "Account activated." : "Account deactivated."); boot(); }
    catch (e) { toast(e.message, "error"); }
  }

  function openCreate() {
    const errs = h("div");
    const name = h("input", { class: "input", id: "a-name", maxlength: 120, required: true, autocomplete: "off" });
    const email = h("input", { class: "input", id: "a-email", type: "email", maxlength: 254, required: true, autocomplete: "off" });
    const role = h("select", { class: "select", id: "a-role", onChange: () => { facWrap.classList.toggle("hidden", role.value !== "FACULTY"); } }, h("option", { value: "FACULTY" }, "Faculty"), h("option", { value: "ADMIN" }, "Administrator"));
    const fac = h("select", { class: "select", id: "a-fac" }, catalog.faculty.map(f => h("option", { value: f.id }, `${f.name} · ${f.id}`)));
    const facWrap = field({ label: "Linked faculty record", id: "a-fac", help: "Faculty accounts see only this person's sessions.", control: fac });
    const pw = h("input", { class: "input mono", id: "a-pw", type: "password", maxlength: 72, required: true, autocomplete: "new-password", onInput: () => checkList() });
    const list = h("ul", { style: "list-style:none;margin:0;padding:0;display:grid;gap:4px;font-size:13px" });
    const checkList = () => mount(list, CHECKS.map(([l, t]) => h("li", { class: t(pw.value) ? "" : "muted", style: "display:flex;gap:8px;align-items:center" }, icon(t(pw.value) ? "circle-check" : "circle-alert"), l)));
    checkList();
    if (!catalog.faculty.length) { role.value = "ADMIN"; facWrap.classList.add("hidden"); }
    const show = h("button", { class: "btn btn-sm", type: "button", onClick: () => { pw.type = pw.type === "password" ? "text" : "password"; show.textContent = pw.type === "password" ? "Show" : "Hide"; } }, "Show");
    const gen = h("button", { class: "btn btn-sm", type: "button", onClick: () => { pw.value = generatePassword(); pw.type = "text"; show.textContent = "Hide"; checkList(); } }, icon("key-round"), "Generate");
    const form = h("form", { id: "acct-form", class: "form-grid", novalidate: true, onSubmit: async e => {
      e.preventDefault();
      const problems = [];
      if (!name.value.trim()) problems.push("Enter the person's name.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) problems.push("Enter a valid email address.");
      if (role.value === "FACULTY" && !fac.value) problems.push("Choose a faculty record to link.");
      if (!CHECKS.every(([, t]) => t(pw.value))) problems.push("The password doesn't meet every requirement.");
      if (problems.length) { mount(errs, alertBox({ kind: "danger", title: "Check the form", text: problems.join(" ") })); return; }
      const btn = d.el.querySelector("button[type=submit]"); btn.disabled = true; btn.setAttribute("aria-busy", "true");
      try {
        await api("/api/auth/users", { method: "POST", body: { email: email.value.trim(), displayName: name.value.trim(), password: pw.value, role: role.value, facultyId: role.value === "FACULTY" ? fac.value : null } });
        const given = pw.value;
        mount(d.el.querySelector(".drawer-body"), h("div", { class: "stack" }, alertBox({ kind: "success", title: "Account created", text: `${name.value.trim()} can now sign in.` }),
          h("div", { class: "panel panel-body stack", style: "gap:8px" }, h("span", { class: "field-label" }, "Temporary password"), h("div", { class: "mono", style: "font-size:15px;word-break:break-all", id: "given-pw" }, given),
            h("div", { class: "row" }, h("button", { class: "btn btn-sm", type: "button", onClick: async () => { try { await navigator.clipboard.writeText(given); toast("Copied."); } catch { toast("Couldn't copy. Select the text instead.", "error"); } } }, icon("copy"), "Copy")),
            h("p", { class: "field-help" }, "This is the only time it's shown. Share it securely; there is no password-reset feature yet.")))); 
        mount(d.el.querySelector(".drawer-foot"), h("button", { class: "btn btn-primary", type: "button", onClick: () => d.close() }, "Done"));
        boot();
      } catch (err) { mount(errs, alertBox({ kind: "danger", text: err.message })); btn.disabled = false; btn.removeAttribute("aria-busy"); }
    } }, errs,
      field({ label: "Full name", id: "a-name", control: name }), field({ label: "Email address", id: "a-email", control: email }),
      field({ label: "Role", id: "a-role", control: role }), facWrap,
      h("div", { class: "field" }, h("label", { for: "a-pw" }, "Temporary password"), h("div", { class: "row", style: "flex-wrap:nowrap" }, pw, show, gen), list));
    const d = drawer({ title: "Create account", subtitle: "Share the temporary password securely.", content: form, footer: [h("button", { class: "btn", type: "button", onClick: () => d.close() }, "Cancel"), h("button", { class: "btn btn-primary", type: "submit", form: "acct-form" }, "Create account")] });
  }

  await boot();
}
void store;
