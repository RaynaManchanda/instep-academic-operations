import { h, icon, mount, download, plural } from "../core/dom.js";
import { api } from "../core/api.js";
import { RESOURCE_TYPES, RESOURCE_LABELS } from "../core/config.js";
import { alertBox, field } from "../ui/states.js";

const HEADERS = {
  sections: "id,name,size", faculty: "id,name,maxSessionsPerWeek,qualifiedSubjectIds", rooms: "id,name,type,capacity", subjects: "id,name,roomType",
  requirements: "id,name,sectionId,subjectId,facultyId,sessionsPerWeek,roomType"
};
const ORDER = ["sections", "rooms", "subjects", "faculty", "requirements"];

export default function importWizard({ router, onDone }) {
  const s = { step: 1, type: "sections", csv: null, fileName: "", rows: [], errors: [], busy: false, done: null };
  const host = h("div");

  function stepper() {
    return h("ol", { class: "stepper", style: "list-style:none;padding:0;margin:0 0 16px" }, ["Choose type", "Upload and check", "Import"].map((l, i) => h("li", { class: "step" + (s.step > i + 1 ? " done" : ""), "aria-current": s.step === i + 1 ? "step" : false }, h("b", {}, s.step > i + 1 ? "✓" : i + 1), l)));
  }

  async function check(file) {
    s.errors = []; s.rows = []; s.csv = null; s.fileName = file?.name || "";
    if (!file) { s.errors = ["Choose a CSV file."]; return draw(); }
    if (!file.name.toLowerCase().endsWith(".csv") || file.size > 100_000) { s.errors = ["Choose a .csv file smaller than 100 KB."]; return draw(); }
    s.busy = true; draw();
    try {
      const csv = await file.text();
      const r = await api(`/api/catalog/${s.type}/import/preview`, { method: "POST", body: { csv } });
      s.errors = r.errors || []; s.rows = r.rows || []; if (!s.errors.length) s.csv = csv;
    } catch (e) { s.errors = [e.message]; }
    s.busy = false; draw();
  }

  async function commit() {
    s.busy = true; draw();
    try { const r = await api(`/api/catalog/${s.type}/import`, { method: "POST", body: { csv: s.csv } }); s.done = r.imported; s.step = 3; onDone?.(); }
    catch (e) { s.errors = e.details?.errors || [e.message]; s.step = 2; s.csv = null; }
    s.busy = false; draw();
  }

  function draw() {
    let body;
    if (s.step === 1) {
      const type = h("select", { class: "select", id: "imp-type", onChange: e => { s.type = e.target.value; } }, RESOURCE_TYPES.map(t => h("option", { value: t, selected: t === s.type }, RESOURCE_LABELS[t].plural)));
      body = h("div", { class: "panel-body form-grid", style: "max-width:560px" },
        alertBox({ kind: "info", title: "Import in this order", text: "Records may refer to each other, so import: " + ORDER.map(t => RESOURCE_LABELS[t].plural).join(" → ") + "." }),
        field({ label: "What are you importing?", id: "imp-type", control: type }),
        h("div", { class: "row" }, h("button", { class: "btn", type: "button", onClick: () => download(`instep-${s.type}-template.csv`, HEADERS[s.type] + "\r\n") }, icon("download"), "Download template"),
          h("button", { class: "btn btn-primary", type: "button", onClick: () => { s.step = 2; s.errors = []; s.rows = []; s.csv = null; draw(); } }, "Continue", icon("arrow-right"))),
        h("p", { class: "field-help" }, "Up to 500 rows and 100 KB per file. Existing IDs are never overwritten. Faculty subject lists use a pipe, e.g. CS-201|CS-203."));
    } else if (s.step === 2) {
      const input = h("input", { class: "sr-only", id: "imp-file", type: "file", accept: ".csv,text/csv", onChange: e => check(e.target.files[0]) });
      const zone = h("label", { class: "dropzone", for: "imp-file" }, icon("file-up", "icon-lg"), h("b", {}, s.fileName || "Choose a CSV file"), h("span", {}, "or drop it here"), input);
      zone.addEventListener("dragover", e => { e.preventDefault(); zone.classList.add("is-over"); });
      zone.addEventListener("dragleave", () => zone.classList.remove("is-over"));
      zone.addEventListener("drop", e => { e.preventDefault(); zone.classList.remove("is-over"); check(e.dataTransfer.files[0]); });
      const cols = Object.keys(s.rows[0] || {});
      body = h("div", { class: "panel-body stack" },
        h("p", {}, "Importing ", h("b", {}, RESOURCE_LABELS[s.type].plural.toLowerCase()), ". Nothing is saved until you confirm."), zone,
        s.busy ? h("p", { class: "muted", role: "status" }, "Checking file…") : null,
        s.errors.length ? alertBox({ kind: "danger", title: plural(s.errors.length, "problem") + " found. Fix the file and upload it again.", children: h("ul", { style: "margin:6px 0 0;padding-left:18px;max-height:200px;overflow:auto" }, s.errors.map(x => h("li", {}, x))) }) : null,
        s.csv ? h("div", { class: "stack" }, alertBox({ kind: "success", text: `${plural(s.rows.length, "record")} passed all checks.` }),
          h("div", { class: "table-wrap panel" }, h("table", { class: "table", "aria-label": "Preview" }, h("thead", {}, h("tr", {}, cols.map(c => h("th", { scope: "col" }, c)))), h("tbody", {}, s.rows.slice(0, 8).map(r => h("tr", {}, cols.map(c => h("td", {}, Array.isArray(r[c]) ? r[c].join(" | ") : String(r[c] ?? "")))))))),
          s.rows.length > 8 ? h("p", { class: "cell-sub" }, `Showing 8 of ${s.rows.length} rows.`) : null) : null,
        h("div", { class: "row" }, h("button", { class: "btn", type: "button", onClick: () => { s.step = 1; draw(); } }, icon("chevron-left"), "Back"),
          h("button", { class: "btn btn-primary", type: "button", disabled: !s.csv || s.busy, onClick: commit }, icon("upload"), s.csv ? `Import ${plural(s.rows.length, "record")}` : "Import")));
    } else {
      body = h("div", { class: "panel-body" }, h("div", { class: "state" }, h("span", { class: "state-icon", style: "background:var(--color-success-bg);color:var(--color-success)" }, icon("circle-check", "icon-lg")), h("h3", {}, `${plural(s.done, "record")} imported`), h("p", {}, "All rows were added in a single transaction."),
        h("div", { class: "row" }, h("a", { class: "btn btn-primary", href: "/v2/resources/" + s.type, "data-link": true }, `View ${RESOURCE_LABELS[s.type].plural.toLowerCase()}`), h("button", { class: "btn", type: "button", onClick: () => { s.step = 1; s.csv = null; s.rows = []; draw(); } }, "Import another file"))));
    }
    mount(host, stepper(), h("div", { class: "panel" }, body));
  }
  draw();
  void router;
  return host;
}
