import { h, icon, mount } from "../core/dom.js";
import { api } from "../core/api.js";
import { store } from "../core/store.js";
import { field, alertBox } from "../ui/states.js";

export default async function signIn({ root, onSignedIn }) {
  let available = false;
  try { available = (await api("/api/auth/registration-available")).available; } catch { /* sign-in still works */ }
  let mode = "login";
  const error = h("div");
  const body = h("div");

  async function submit(event) {
    event.preventDefault();
    const f = event.target;
    const btn = f.querySelector("button[type=submit]");
    btn.disabled = true; btn.setAttribute("aria-busy", "true"); mount(error);
    try {
      const payload = { email: f.querySelector("#email").value, password: f.querySelector("#password").value, ...(mode === "register" ? { displayName: f.querySelector("#displayName").value } : {}) };
      const session = await api(mode === "register" ? "/api/auth/register" : "/api/auth/login", { method: "POST", body: payload });
      store.set({ session });
      onSignedIn();
    } catch (e) {
      mount(error, alertBox({ kind: "danger", text: e.message }));
      btn.disabled = false; btn.removeAttribute("aria-busy");
      f.querySelector("#password").focus();
    }
  }

  function draw() {
    const reg = mode === "register";
    mount(body,
      h("form", { class: "auth-card", onSubmit: submit, novalidate: false },
        h("div", { class: "brand" }, h("span", { class: "brand-mark" }, "in"), h("span", {}, "instep")),
        h("div", {}, h("h1", { id: "page-title" }, reg ? "Create administrator account" : "Sign in"), h("p", { class: "muted" }, reg ? "This one-time setup creates the first administrator for this deployment." : "Use the account provided by your administrator.")),
        error,
        reg ? field({ label: "Your name", id: "displayName", control: h("input", { class: "input", id: "displayName", name: "displayName", maxlength: 120, required: true, autocomplete: "name" }) }) : null,
        field({ label: "Email address", id: "email", control: h("input", { class: "input", id: "email", name: "email", type: "email", required: true, maxlength: 254, autocomplete: "username" }) }),
        field({ label: "Password", id: "password", help: reg ? "12–72 characters with lowercase, uppercase, a number and a symbol." : null, control: h("input", { class: "input", id: "password", name: "password", type: "password", required: true, maxlength: 72, autocomplete: reg ? "new-password" : "current-password" }) }),
        h("button", { class: "btn btn-primary", style: "height:40px", type: "submit" }, reg ? "Create account" : "Sign in"),
        available ? h("button", { class: "btn btn-ghost", type: "button", onClick: () => { mode = reg ? "login" : "register"; draw(); } }, reg ? "Back to sign in" : "First time here? Set up the administrator account") : null));
    body.querySelector("input")?.focus();
  }
  draw();
  mount(root, h("main", { class: "auth-page", id: "main" }, body));
}
void icon;
