import { h, icon } from "../core/dom.js";
import { pageHeader } from "../ui/page.js";
import { emptyState } from "../ui/states.js";
export default function forbidden({ main }) {
  main.append(pageHeader({ title: "Access denied" }), emptyState({ icon: "lock", title: "You don't have access to this page", text: "This area is limited to administrators. If you need access, ask your administrator.", action: h("a", { class: "btn btn-primary", href: "/v2/overview", "data-link": true }, icon("arrow-right"), "Go to overview") }));
}
