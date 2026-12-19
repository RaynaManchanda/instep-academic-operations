import { h, icon, mount, debounce } from "../core/dom.js";
import { emptyState } from "./states.js";

/**
 * Searchable, sortable, paginated table.
 * columns: [{ key, label, render(row)->Node|string, value(row)->sortable, sortable, className, align }]
 */
export function dataTable({ columns, rows = [], searchText, pageSize = 10, label, empty, filters = [], toolbarExtra }) {
  const state = { q: "", sort: null, dir: "asc", page: 1, rows };
  const search = h("input", { class: "input", type: "search", placeholder: "Search…", "aria-label": "Search " + label, onInput: debounce(e => { state.q = e.target.value.trim().toLowerCase(); state.page = 1; render(); }, 150) });
  const tbody = h("tbody");
  const thead = h("thead");
  const foot = h("div", { class: "table-foot" });
  const live = h("div", { class: "sr-only", role: "status", "aria-live": "polite" });
  const emptyHost = h("div");
  const filterState = {};
  const filterEls = filters.map(f => {
    const sel = h("select", { class: "select input-sm", "aria-label": f.label, onChange: e => { filterState[f.key] = e.target.value; state.page = 1; render(); } },
      h("option", { value: "" }, f.label + ": all"), f.options.map(o => h("option", { value: o.value }, o.label)));
    return sel;
  });
  const el = h("div", { class: "panel" },
    h("div", { class: "panel-head" },
      h("div", { class: "input-wrap", style: "flex:1;min-width:180px;max-width:360px" }, icon("search"), search),
      h("div", { class: "row" }, filterEls, toolbarExtra || null)),
    h("div", { class: "table-wrap" }, h("table", { class: "table", "aria-label": label }, thead, tbody)), emptyHost, foot, live);

  function visible() {
    let out = state.rows;
    if (state.q) out = out.filter(r => (searchText ? searchText(r) : JSON.stringify(r)).toLowerCase().includes(state.q));
    for (const f of filters) if (filterState[f.key]) out = out.filter(r => f.test(r, filterState[f.key]));
    if (state.sort) {
      const col = columns.find(c => c.key === state.sort);
      const val = r => (col.value ? col.value(r) : r[col.key]);
      out = [...out].sort((a, b) => {
        const x = val(a), y = val(b);
        const c = typeof x === "number" && typeof y === "number" ? x - y : String(x ?? "").localeCompare(String(y ?? ""), undefined, { numeric: true });
        return state.dir === "asc" ? c : -c;
      });
    }
    return out;
  }

  function render() {
    mount(thead, h("tr", {}, columns.map(c => {
      const sorted = state.sort === c.key;
      return h("th", { scope: "col", class: c.className || "", "aria-sort": sorted ? (state.dir === "asc" ? "ascending" : "descending") : (c.sortable === false ? false : "none") },
        c.sortable === false ? c.label : h("button", { type: "button", onClick: () => { state.dir = sorted && state.dir === "asc" ? "desc" : "asc"; state.sort = c.key; render(); } },
          c.label, icon(sorted ? (state.dir === "asc" ? "arrow-up" : "arrow-down") : "chevrons-up-down")));
    })));
    const list = visible();
    const pages = Math.max(1, Math.ceil(list.length / pageSize));
    state.page = Math.min(state.page, pages);
    const slice = list.slice((state.page - 1) * pageSize, state.page * pageSize);
    mount(tbody, slice.map(row => h("tr", {}, columns.map(c => h("td", { class: c.className || "", style: c.align ? `text-align:${c.align}` : null }, c.render ? c.render(row) : String(row[c.key] ?? "")))))); 
    mount(emptyHost, list.length ? null : (state.q || Object.values(filterState).some(Boolean) ? emptyState({ icon: "search", title: "No matches", text: "Try a different search or clear the filters." }) : (empty || emptyState({ title: "Nothing here yet" }))));
    const start = list.length ? (state.page - 1) * pageSize + 1 : 0;
    mount(foot, h("span", { class: "tnum" }, `${start}–${start + slice.length} of ${list.length}`),
      pages > 1 ? h("div", { class: "row" },
        h("button", { class: "btn btn-sm", type: "button", disabled: state.page <= 1, onClick: () => { state.page--; render(); } }, icon("chevron-left"), "Previous"),
        h("span", { class: "tnum" }, `Page ${state.page} of ${pages}`),
        h("button", { class: "btn btn-sm", type: "button", disabled: state.page >= pages, onClick: () => { state.page++; render(); } }, "Next", icon("chevron-right"))) : null);
    live.textContent = `${list.length} result${list.length === 1 ? "" : "s"}`;
  }
  render();
  return { el, setRows(next) { state.rows = next; render(); } };
}
