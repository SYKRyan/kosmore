import {
  collectionChoices,
  collectionFields,
  rarities,
} from "../shared/collection-views";
import type { FamilyChoice } from "../kosmora/families";
import { button, el } from "./ui";
import { materialIcon } from "./material-icon";

const rarityMarks: Record<string, [string, string]> = {
  Common: ["circle", "#c4c8d5"],
  Uncommon: ["diamond", "#5de4c6"],
  Rare: ["change_history", "#85b9ff"],
  Epic: ["hexagon", "#b789ff"],
  Legendary: ["star", "#f8d471"],
  Mythic: ["auto_awesome", "#fa9bdd"],
};
export function collectionFilterEditor(
  filters: Record<string, string>,
  expert: boolean,
  includeSearch: boolean,
  families: () => Promise<FamilyChoice[]>,
) {
  const panel = el("div", "kmv-filters");
  function choices(key: string, first: string, segmented = false) {
    const group = el(
      "fieldset",
      segmented ? "kmv-segment-row" : "kmv-filter-group",
    );
    group.append(el("legend", "", collectionFields[key]));
    const buttons = el("div", segmented ? "kmv-segments" : "kmv-pills");
    const multi = key === "rarity";
    const options = multi
      ? Object.fromEntries(rarities.map((r) => [r, r]))
      : collectionChoices[key];
    const refresh = () => {
      for (const b of buttons.querySelectorAll("button")) {
        const values = filters[key] ? filters[key].split(",") : [];
        b.setAttribute(
          "aria-pressed",
          String(b.value ? values.includes(b.value) : !values.length),
        );
      }
    };
    for (const [id, label] of [["", first], ...Object.entries(options)]) {
      if (id === "median" && !expert && filters.sort !== "median") continue;
      const b = button(label, () => {
        if (multi && id) {
          const next = new Set(filters[key] ? filters[key].split(",") : []);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          filters[key] =
            next.size === rarities.length
              ? ""
              : rarities.filter((r) => next.has(r)).join(",");
        } else filters[key] = id;
        refresh();
      });
      b.value = id;
      if (multi && rarityMarks[id]) {
        const [name, color] = rarityMarks[id];
        const mark = materialIcon(name);
        mark.style.color = color;
        b.prepend(mark);
      }
      if (id === "median" && !expert) {
        b.disabled = true;
        b.title = "Requires active Expert Eye";
      }
      buttons.append(b);
    }
    refresh();
    group.append(buttons);
    return group;
  }
  const domain = el("select"),
    family = el("select"),
    catalog = el("div", "kmv-catalog");
  function fill(
    select: HTMLSelectElement,
    entries: Map<string, string>,
    key: string,
    empty: string,
  ) {
    const id = filters[key] ?? "";
    const options = [...entries]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([id, name]) => new Option(name, id));
    if (id && !entries.has(id)) options.unshift(new Option("Saved " + key, id));
    select.replaceChildren(new Option(empty, ""), ...options);
    select.value = id;
  }
  let rows: FamilyChoice[] = [];
  function refreshCatalog() {
    const domains = new Map<string, string>();
    for (const row of rows)
      if (row.domainId && row.domainName)
        domains.set(row.domainId, row.domainName);
    fill(domain, domains, "domain", "All domains");
    fill(
      family,
      new Map(
        rows
          .filter((r) => !filters.domain || r.domainId === filters.domain)
          .map((r) => [r.id, r.name]),
      ),
      "family",
      "Any family",
    );
  }
  for (const [key, input] of [
    ["domain", domain],
    ["family", family],
  ] as const) {
    const label = el("label", "kmv-field-label", collectionFields[key]);
    input.setAttribute("aria-label", collectionFields[key]);
    label.append(input);
    catalog.append(label);
    input.addEventListener("change", () => {
      filters[key] = input.value;
      if (
        key === "domain" &&
        input.value &&
        !rows.some((r) => r.id === filters.family && r.domainId === input.value)
      )
        delete filters.family;
      refreshCatalog();
    });
  }
  refreshCatalog();
  const catalogStatus = el("small", "kmv-catalog-status");
  void families()
    .then((data) => {
      if (!Array.isArray(data)) throw new Error();
      rows = data;
      refreshCatalog();
    })
    .catch(() => {
      catalogStatus.textContent =
        "Open Kosmora to load domain and family choices.";
    });
  const show = el("section", "kmv-show");
  show.append(el("h3", "", "Show"));
  const showFilters = {
    questAll: ["auto_awesome", "Cards from any quest."],
    quest: ["stars", "Cards that count toward a quest you follow."],
    veil: ["flare", "Shiny copies."],
    fullArt: ["crop_original", "Full art copies."],
    modified: ["brush", "Copies with a permanent effect or appearance change."],
    numberOne: [
      "emoji_events",
      "The first copy of a card or its full art variant.",
    ],
  };
  for (const [key, [icon, description]] of Object.entries(showFilters)) {
    const row = choices(key, "All", true);
    row.querySelector("legend")!.prepend(materialIcon(icon));
    row.querySelector("legend")!.after(el("p", "kmv-show-detail", description));
    show.append(row);
  }
  const search = el("input");
  search.type = "search";
  search.value = filters.q ?? "";
  search.addEventListener("input", () => {
    filters.q = search.value;
  });
  const searchRow = el("label", "kmv-field-label", "Search text");
  searchRow.append(search);
  const setIncludeSearch = (include: boolean) => {
    searchRow.hidden = !include;
  };
  setIncludeSearch(includeSearch);
  panel.append(
    choices("sort", "Automatic"),
    choices("rarity", "All"),
    catalog,
    catalogStatus,
    choices("duplicates", "All"),
    show,
    choices("status", "Any"),
    choices("provenance", "Anywhere"),
    choices("album", "All cards"),
    searchRow,
  );
  return { panel, setIncludeSearch };
}
