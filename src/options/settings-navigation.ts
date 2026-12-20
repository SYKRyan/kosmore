import { el } from "../content/ui";

export function settingsNavigation(
  groups: { id: string; label: string; host: HTMLElement; path: string }[],
) {
  const nav = el("nav", "settings-nav");
  nav.setAttribute("aria-label", "Settings groups");
  const navHeading = el("p", "nav-heading", "KosMore");
  const menu = el("div", "settings-nav-items");
  nav.append(navHeading, menu);
  const links = groups.map((group) => {
    group.host.id = group.id;
    group.host.tabIndex = -1;
    const link = el("a", "settings-nav-link");
    link.href = `#${group.id}`;
    link.title = group.label;
    link.setAttribute("aria-label", group.label);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [key, value] of Object.entries({
      viewBox: "0 0 24 24",
      width: "18",
      height: "18",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.7",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    }))
      svg.setAttribute(key, value);
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", group.path);
    svg.append(path);
    const heading = group.host.querySelector("h2")!;
    heading.classList.add("settings-group-title");
    heading.prepend(svg.cloneNode(true));
    link.append(svg, el("span", "nav-label", group.label));
    menu.append(link);
    return link;
  });
  const search = el("input", "settings-search");
  search.type = "search";
  search.placeholder = "Search settings";
  search.setAttribute("aria-label", search.placeholder);
  search.autocomplete = "off";
  const app = document.getElementById("app")!;
  const empty = el("p", "panel settings-empty", "No matching settings. Try another search.");
  empty.setAttribute("role", "status");
  empty.hidden = true;
  groups[0].host.before(empty);
  const compact = matchMedia("(600px < width <= 1000px)");
  const position = () => {
    if (compact.matches) app.prepend(search);
    else navHeading.after(search);
  };
  compact.addEventListener("change", position);
  position();
  requestAnimationFrame(() => search.focus({ preventScroll: true }));
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}#]+/gu, " ")
      .trim();
  function filter() {
    const words = normalize(search.value).split(/ +/).filter(Boolean);
    const active = !!words.length;
    app.classList.toggle("searching", active);
    function visit(node: HTMLElement, context: string): boolean {
      const heading = node.querySelector(
        ":scope > .settings-group-heading, :scope > h3, :scope > legend",
      );
      const parent = node.querySelector<HTMLElement>(":scope > [data-search-parent]");
      const title = normalize(
        context +
          " " +
          (parent?.querySelector("label")?.textContent ?? "") +
          " " +
          (heading?.textContent ?? "") +
          " " +
          [...(heading?.querySelectorAll("[aria-label]") ?? [])]
            .map((x) => x.getAttribute("aria-label"))
            .join(" "),
      );
      const matches = (s: string) => words.every((word) => s.includes(word));
      const children = [...node.children].filter(
        (child): child is HTMLElement =>
          child instanceof HTMLElement &&
          !child.matches(
            "h2,h3,legend,.settings-group-heading,.settings-status,.settings-tabs,.rule,style",
          ),
      );
      const nested =
        node.matches(".panel,.settings-group-content,.tab-panels > *,[data-search-group]") ||
        children.some((child) => child.matches(".row,.settings-group-content,[data-search-group]"));
      let visible = matches(title);
      if (active && node.hidden && !node.matches(".tab-panels > *")) {
        node.toggleAttribute("data-filtered", true);
        return false;
      }
      if (nested && children.length) {
        for (const child of children) if (visit(child, title)) visible = true;
      } else {
        const visibleText = node.querySelector("style,script")
          ? [...node.querySelectorAll("label,button,p,h4,legend,strong,summary")]
              .map((x) => x.textContent)
              .join(" ")
          : node.textContent;
        const labels = [...node.querySelectorAll("[aria-label]")]
          .map((el) => el.getAttribute("aria-label"))
          .join(" ");
        visible ||= matches(
          normalize(
            title +
              " " +
              (visibleText ?? "") +
              " " +
              labels +
              " " +
              (node.getAttribute("aria-label") ?? ""),
          ),
        );
      }
      if (visible && parent) parent.removeAttribute("data-filtered");
      node.toggleAttribute("data-filtered", active && !visible);
      return visible;
    }
    let count = 0;
    groups.forEach(({ host, label }, i) => {
      const found = visit(host, label);
      links[i].toggleAttribute("data-filtered", !found);
      if (found) count++;
    });
    empty.hidden = count !== 0;
    schedule();
  }
  search.addEventListener("input", () => {
    filter();
    window.scrollTo(0, 0);
  });
  const clear = () => {
    search.value = "";
    filter();
  };
  search.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      clear();
    }
  });
  app.addEventListener("invalid", clear, true);
  app.querySelector(".account-badge")?.addEventListener("click", clear);
  new MutationObserver(() => {
    if (search.value) filter();
  }).observe(app, { childList: true, subtree: true });
  let scheduled = false;
  let previousNavWidth = 0;
  const update = () => {
    scheduled = false;
    const bottom = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    let current = groups.findIndex((g) => !g.host.hasAttribute("data-filtered"));
    groups.forEach((group, index) => {
      if (
        !group.host.hasAttribute("data-filtered") &&
        (bottom || group.host.getBoundingClientRect().top <= 48)
      )
        current = index;
    });

    const editingGroup = document.getElementById("app")?.dataset.editingGroup;
    if (editingGroup) current = groups.findIndex((group) => group.id === editingGroup);
    const activeLink = links[current];
    const resized = menu.clientWidth !== previousNavWidth;
    previousNavWidth = menu.clientWidth;
    if (
      activeLink &&
      (resized || !activeLink.hasAttribute("aria-current")) &&
      menu.scrollWidth > menu.clientWidth
    ) {
      const item = activeLink.getBoundingClientRect();
      const bar = menu.getBoundingClientRect();
      if (item.left < bar.left) menu.scrollLeft += item.left - bar.left;
      else if (item.right > bar.right) menu.scrollLeft += item.right - bar.right;
    }
    links.forEach((link, index) => {
      groups[index].host.classList.toggle("settings-group-current", index === current);
      if (index === current) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  };
  const schedule = () => {
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(update);
    }
  };
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  window.addEventListener("hashchange", schedule);
  new MutationObserver(schedule).observe(document.getElementById("app")!, {
    attributes: true,
    attributeFilter: ["data-editing-group"],
  });
  requestAnimationFrame(update);
  return nav;
}
