import { el } from "../content/ui";
import { cachedCopies, type TestCopy } from "../pricing-collection";
import type { ServicesCardStore } from "../services-card-store";
import { FINISH_LABEL } from "../shared/types";
import { finishOf } from "../shared/sale-observations";

export interface CardMatch extends TestCopy {
  source: "Collection" | "Card cache";
}
export function matchDetails({ target: t, source }: CardMatch) {
  return [
    source,
    t.rarity,
    t.variant && FINISH_LABEL[finishOf(t.variant)],
    t.numberOne ? "#1" : t.serial != null ? "#" + t.serial : undefined,
    "ID " + t.subjectId,
    t.copyId,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function pricingCardSearch(
  store: ServicesCardStore,
  scope: () => { account?: string; base: string },
  select: (match?: CardMatch) => void,
) {
  const host = el("div", "card-search"),
    input = el("input"),
    results = el("div", "card-matches"),
    label = el("label", "", "Test card");
  input.id = "pricing-card-query";
  label.htmlFor = input.id;
  input.placeholder = "Search local cards by name or ID…";
  input.autocomplete = "off";
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", "pricing-card-matches");
  results.id = "pricing-card-matches";
  results.setAttribute("role", "listbox");
  let matches: CardMatch[] = [],
    index = -1,
    request: AbortController | undefined,
    timer: ReturnType<typeof setTimeout> | undefined;
  function close() {
    clearTimeout(timer);
    request?.abort();
    matches = [];
    index = -1;
    results.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function pick(i: number) {
    const match = matches[i];
    if (!match) return;
    input.value = match.target.name;
    close();
    select(match);
  }
  function highlight(i: number) {
    index = i;
    const nodes = results.querySelectorAll<HTMLElement>('[role="option"]');
    nodes.forEach((node, n) =>
      node.setAttribute("aria-selected", String(n === index)),
    );
    if (nodes[i]) {
      input.setAttribute("aria-activedescendant", nodes[i].id);
      nodes[i].scrollIntoView({ block: "nearest" });
    }
  }
  async function search(query: string, signal: AbortSignal) {
    try {
      const { account, base } = scope(),
        words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const [owned, market] = await Promise.all([
        account ? cachedCopies(account) : [],
        store.searchCards(base, words, 32, signal),
      ]);
      if (signal.aborted) return;
      const collection: CardMatch[] = owned
        .map((copy) => ({ ...copy, source: "Collection" as const }))
        .filter((copy) => {
          const terms = (
            copy.target.name +
            " " +
            matchDetails(copy)
          ).toLowerCase();
          return words.every((word) => terms.includes(word));
        });
      const shared: CardMatch[] = market.map((card) => ({
        source: "Card cache",
        target: { subjectId: card.id, name: card.name, rarity: card.rarity },
      }));
      matches = [...collection.slice(0, 24), ...shared.slice(0, 24)];
      results.replaceChildren();
      for (const [i, match] of matches.entries()) {
        if (i === 0 || matches[i - 1].source !== match.source)
          results.append(
            el(
              "div",
              "match-group",
              match.source === "Collection"
                ? "Your collection"
                : "Local card cache",
            ),
          );
        const row = el("div", "card-match");
        row.setAttribute("role", "option");
        row.setAttribute("aria-selected", "false");
        row.id = "pricing-match-" + i;
        row.append(
          el("strong", "", match.target.name),
          el("small", "", matchDetails(match)),
        );
        row.onmousedown = (e) => e.preventDefault();
        row.onclick = () => pick(i);
        results.append(row);
      }
      if (collection.length > 24 || shared.length > 24)
        results.append(
          el(
            "p",
            "hint",
            "More matches are available. Narrow your search by name or ID.",
          ),
        );
      if (!matches.length)
        results.append(
          el(
            "p",
            "hint",
            query
              ? "No local cards match this search."
              : "No cards in the local cache yet.",
          ),
        );
    } catch (error) {
      if (!signal.aborted)
        results.replaceChildren(el("p", "error", (error as Error).message));
    }
  }
  function refresh() {
    close();
    results.hidden = false;
    input.setAttribute("aria-expanded", "true");
    results.replaceChildren(el("p", "hint", "Searching local cache…"));
    const pending = (request = new AbortController());
    timer = setTimeout(() => void search(input.value, pending.signal), 90);
  }
  input.onfocus = refresh;
  input.onclick = () => {
    if (results.hidden) refresh();
  };
  input.oninput = () => {
    select();
    refresh();
  };
  input.onkeydown = (e) => {
    if (e.key === "Escape" && !results.hidden) {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
    if (["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      if (results.hidden) refresh();
      else if (matches.length)
        highlight(
          index < 0
            ? e.key === "ArrowDown"
              ? 0
              : matches.length - 1
            : (index + (e.key === "ArrowDown" ? 1 : -1) + matches.length) %
                matches.length,
        );
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (!results.hidden) pick(Math.max(0, index));
    }
  };
  input.onblur = close;
  host.append(label, input, results);
  close();
  return {
    host,
    close,
    resetPending() {
      close();
      input.disabled = true;
    },
    ready() {
      input.disabled = false;
    },
    reset() {
      close();
      input.value = "";
    },
  };
}
