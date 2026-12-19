import { h, icon } from "../core/dom.js";
import { pageHeader } from "../ui/page.js";
import { emptyState } from "../ui/states.js";
export default function notFound({ main }) {
  main.append(pageHeader({ title: "Page not found" }), emptyState({ icon: "search", title: "We can't find that page", text: "The address may be mistyped or the page may have moved.", action: h("a", { class: "btn btn-primary", href: "/v2/overview", "data-link": true }, icon("arrow-right"), "Go to overview") }));
}
