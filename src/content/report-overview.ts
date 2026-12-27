import { marketOverview } from "./report-archive";
import type { ActivityView } from "./report-activity";
import { fmt, delta, price, rounded, box, chart, item, picker } from "./report-controls";
import { el, button } from "./ui";
import {
  finishNames,
  panelKeys,
  panelNames,
  type Panel,
  type ReportOptions,
} from "../shared/market-reports";
import {
  total,
  groups,
  observed,
  sellerRankings,
  type MarketDay,
  type SaleRow,
  type Segment,
} from "../shared/seller-market";

function cardDetail(row: SaleRow, history: MarketDay[]) {
  const detail = el("div", "detail");
  detail.append(el("b", "", "#" + row.id + " · " + row.rarity + " · " + finishNames[row.finish]));
  if (row.families.length)
    detail.append(el("small", "", "Families · " + row.families.map((f) => f.name).join(", ")));
  if (row.quests.length)
    detail.append(el("small", "", "Quests · " + row.quests.map((f) => f.name).join(", ")));
  const plot = el("div");
  function change(key: string) {
    plot.replaceChildren(
      chart(
        history,
        history.map((h) =>
          key === "sales" ? observed(h, row) : (h.rows.get(row.key)?.median ?? undefined),
        ),
        key === "sales" ? "sold" : "Kosmo",
      ),
    );
  }
  change("sales");
  detail.append(
    picker("Card history", { sales: "Copies sold", median: "Median price" }, "sales", change),
    plot,
  );
  const table = el("table");
  const head = el("tr");
  for (const title of ["UTC", "Sold", "Low", "Median", "High"]) head.append(el("th", "", title));
  table.append(head);
  for (const h of [...history].reverse()) {
    const r = h.rows.get(row.key),
      tr = el("tr");
    for (const v of [h.day.slice(5), observed(h, row) ?? "—", r?.low, r?.median, r?.high])
      tr.append(el("td", "", typeof v === "number" ? fmt(v) : (v ?? "—")));
    table.append(tr);
  }
  detail.append(table);
  return detail;
}
export type Filters = {
  search: string;
  family: string;
  quest: string;
  rarity: string;
  sales: string;
  min: string;
  max: string;
  sort: string;
};
export const blankFilters = (): Filters => ({
  search: "",
  family: "",
  quest: "",
  rarity: "",
  sales: "",
  min: "",
  max: "",
  sort: "sales",
});
function listCards(target: HTMLElement, rows: SaleRow[], history: MarketDay[]) {
  target.replaceChildren();
  let start = 0;
  function more() {
    for (const r of rows.slice(start, start + 40))
      target.append(
        item(
          r.name,
          fmt(r.sales) + " sold",
          r.rarity + " · " + finishNames[r.finish],
          "Median " + price(r.median),
          () => cardDetail(r, history),
        ),
      );
    start += 40;
    if (start < rows.length) {
      const next = button("Show more", () => {
        next.remove();
        more();
      });
      target.append(next);
    }
  }
  more();
  if (!rows.length) target.append(el("small", "", "No matching cards."));
}
function explorer(history: MarketDay[], filters: Filters, save: () => void) {
  const latest = history.at(-1)!,
    section = box("Card explorer", "Prices in Kosmo · One row per finish");
  const controls = el("div", "filters"),
    results = el("div"),
    count = el("small", "result-count");
  section.append(controls, count, results);
  const rows = [...latest.rows.values()];
  function update() {
    const query = filters.search.toLowerCase().trim();
    const matched = rows.filter(
      (r) =>
        (!query || (r.name + " #" + r.id).toLowerCase().includes(query)) &&
        (!filters.family || r.families.some((f) => f.id === filters.family)) &&
        (!filters.quest || r.quests.some((q) => q.id === filters.quest)) &&
        (!filters.rarity || r.rarity === filters.rarity) &&
        r.sales >= Number(filters.sales) &&
        (!filters.min || (r.median !== null && r.median >= Number(filters.min))) &&
        (!filters.max || (r.median !== null && r.median <= Number(filters.max))),
    );
    matched.sort(
      (a, b) =>
        (filters.sort === "name"
          ? 0
          : filters.sort === "median"
            ? (b.median ?? -1) - (a.median ?? -1)
            : filters.sort === "low"
              ? a.low - b.low
              : filters.sort === "volume"
                ? b.volume - a.volume
                : b.sales - a.sales) ||
        a.name.localeCompare(b.name) ||
        a.key.localeCompare(b.key),
    );
    count.textContent = fmt(matched.length) + (matched.length === 1 ? " match" : " matches");
    listCards(results, matched, history);
  }
  function draw() {
    controls.replaceChildren();
    function field(k: keyof Filters, title: string) {
      const input = el("input");
      input.type = k === "search" ? "search" : "number";
      input.min = "0";
      input.step = k === "sales" ? "1" : "any";
      input.placeholder = title;
      input.setAttribute("aria-label", title);
      input.value = filters[k];
      input.oninput = () => {
        filters[k] = input.value;
        save();
        update();
      };
      controls.append(input);
    }
    field("search", "Card name or ID");
    for (const [k, group, label] of [
      ["family", "families", "families"],
      ["quest", "quests", "quests"],
      ["rarity", "rarity", "rarities"],
    ] as const) {
      const choices = [...groups(latest, group).values()].sort((a, b) =>
        a.name.localeCompare(b.name),
      );
      const opts = Object.fromEntries([
        ["", "All " + label],
        ...choices.map((g) => [g.id, g.name]),
      ]);
      if (filters[k] && !Object.hasOwn(opts, filters[k])) opts[filters[k]] = "Unavailable " + k;
      controls.append(
        picker("Filter by " + k, opts, filters[k], (v) => {
          filters[k] = v;
          save();
          update();
        }),
      );
    }
    field("sales", "Min. sales");
    field("min", "Min. median");
    field("max", "Max. median");
    controls.append(
      picker(
        "Sort cards",
        {
          sales: "Most sold",
          median: "Highest median",
          low: "Lowest price",
          volume: "Highest volume",
          name: "Card name",
        },
        filters.sort,
        (v) => {
          filters.sort = v;
          save();
          update();
        },
      ),
      button("Clear filters", () => {
        Object.assign(filters, blankFilters());
        save();
        draw();
      }),
    );
    update();
  }
  draw();
  return {
    section,
    open: (family: string) => {
      Object.assign(filters, blankFilters(), { family });
      draw();
      save();
      section.scrollIntoView({ block: "start" });
      controls.querySelector("input")?.focus({ preventScroll: true });
    },
  };
}
export function overview(
  history: MarketDay[],
  opts: ReportOptions,
  filters: Filters,
  save: () => void,
  activity: ActivityView,
) {
  const day = history.at(-1)!;
  const start = marketOverview(history, opts, activity, (detail, group) => {
    const cards = el("div");
    detail.append(
      el(
        "small",
        "",
        group.distinct === 1 ? "1 distinct card" : fmt(group.distinct) + " distinct cards",
      ),
      cards,
    );
    listCards(
      cards,
      group.rows.sort((a, b) => b.sales - a.sales),
      history,
    );
  });
  if (!day.report!.seller) return start;
  const host = el("div", "overview");
  host.append(start);
  const ranks = sellerRankings(history, opts),
    sum = total(day.rows.values()),
    prior = history.at(-2);
  const period = history.slice(-7);
  const duration = period.length === 1 ? "1 day" : period.length + " days";
  if (opts.summary) {
    const metrics = el("div", "metrics card-metrics");
    function tile(label: string, value: string, sub: string | HTMLElement) {
      const card = el("div", "box");
      const note = el("small");
      note.append(sub);
      card.append(el("small", "", label), el("strong", "", value), note);
      metrics.append(card);
    }
    const prev = prior?.report?.seller ? total(prior.rows.values()) : null;
    const compare = opts.comparisons && prev && day.complete && prior?.complete;
    tile(
      "Distinct cards",
      fmt(sum.distinct),
      compare ? delta(sum.distinct - prev.distinct, " vs prior day") : "Card IDs",
    );
    tile(
      "Sold daily",
      period.length > 1 && period.every((d) => d.complete)
        ? fmt(
            new Set(ranks.consistent.filter((c) => c.days === period.length).map((c) => c.row.id))
              .size,
          )
        : "—",
      duration + " · same finish",
    );
    host.append(metrics);
  }
  const browse = opts.explorer ? explorer(history, filters, save) : undefined;
  const cardGrid = el("div", "panels"),
    familyGrid = el("div", "panels");
  const captions: Record<Panel, string> = {
    sales: "Copies sold · Median in Kosmo",
    demand: "More copies sold than the prior day",
    price: "Median change · " + opts.minSales + "+ sales each day",
    consistent: "Days with sales · Last " + duration,
    copies: "Total copies · Distinct cards",
    distinct: "Different cards · All copies",
    rising: "Increase in " + (opts.risingDistinct ? "distinct cards" : "copies sold"),
    falling: "Decrease in " + (opts.fallingDistinct ? "distinct cards" : "copies sold"),
  };
  const familyHistory = history.map((h) => groups(h, "families"));
  function familyDetail(id: string, current?: Segment, before?: Segment) {
    const detail = el("div", "detail");
    detail.append(
      chart(
        history,
        familyHistory.map((map, i) => map.get(id)?.sales ?? (history[i].complete ? 0 : undefined)),
        "sold",
      ),
    );
    if (current)
      detail.append(
        el(
          "small",
          "",
          "Top card · " +
            rounded((current.top * 100) / current.sales) +
            "% of sales · " +
            (current.estimated ? "≈ " : "") +
            fmt(current.volume) +
            " Kosmo · Avg. " +
            (current.estimated ? "≈ " : "") +
            rounded(current.volume / current.sales) +
            " Kosmo",
        ),
      );
    if (browse && current) detail.append(button("Explore family", () => browse.open(id)));
    const members = new Map(
      [...(before?.rows ?? []), ...(current?.rows ?? [])].map((r) => [r.key, r]),
    );
    const change = (r: SaleRow) => {
      const previous = observed(prior, r),
        now = observed(day, r);
      return now === undefined || previous === undefined ? 0 : now - previous;
    };
    for (const r of [...members.values()].sort(
      (a, b) => Math.abs(change(b)) - Math.abs(change(a)) || b.sales - a.sales,
    )) {
      const prev = observed(prior, r),
        now = observed(day, r);
      detail.append(
        item(
          r.name,
          (now ?? "—") + " sold",
          finishNames[r.finish],
          prev !== undefined && now !== undefined
            ? delta(now - prev, " vs prior day")
            : "No comparison",
          () => cardDetail(r, history),
        ),
      );
    }
    return detail;
  }
  for (const key of panelKeys) {
    const pref = opts.panels[key];
    if (!pref.visible) continue;
    const section = box(panelNames[key], captions[key]);
    const family = key === "copies" || key === "distinct" || key === "rising" || key === "falling";
    for (const c of ranks[key].slice(0, pref.limit)) {
      if ("row" in c) {
        const r = c.row;
        const value =
          key === "price"
            ? delta(Math.round(c.increase! * 100) / 100, "%")
            : key === "consistent"
              ? c.days + " of " + c.covered
              : key === "demand"
                ? delta(c.change!, " sold")
                : fmt(r.sales) + " sold";
        const sub =
          key === "price"
            ? price(c.before!.median) + " → " + price(r.median) + " Kosmo"
            : key === "demand"
              ? c.previous + " → " + r.sales + " sold"
              : key === "consistent"
                ? fmt(c.periodSales) + " sold"
                : "Median " + price(r.median);
        section.append(
          item(
            r.name,
            value,
            finishNames[r.finish] +
              " · " +
              (key === "price" ? c.previous + " → " + r.sales + " sold" : r.rarity),
            sub,
            () => cardDetail(r, history),
          ),
        );
      } else {
        const breadth =
          key === "distinct" ||
          (key === "rising" && opts.risingDistinct) ||
          (key === "falling" && opts.fallingDistinct);
        const trend = key === "rising" || key === "falling";
        const unit = breadth ? " cards" : " sold";
        const value = trend
          ? delta(breadth ? c.breadth! : c.change!, unit)
          : fmt(breadth ? c.distinct : c.copies) + unit;
        const context = trend
          ? c.before
            ? c.before.sales + " → " + c.copies + " sold"
            : "New activity · " + c.copies + " sold"
          : fmt(c.distinct) + " cards · " + fmt(c.copies) + " sold";
        section.append(
          item(
            c.name,
            value,
            context,
            trend
              ? breadth
                ? (c.before?.distinct ?? 0) + " → " + c.distinct + " cards"
                : delta(c.breadth!, " distinct")
              : c.now
                ? "Top card " + rounded((c.now.top * 100) / c.copies) + "%"
                : "",
            () => familyDetail(c.id, c.now, c.before),
          ),
        );
      }
    }
    if (!ranks[key].length)
      section.append(
        el(
          "p",
          "empty",
          !prior?.report?.seller && key !== "sales" && key !== "copies" && key !== "distinct"
            ? "Waiting for comparable history."
            : "No qualifying sales.",
        ),
      );
    (family ? familyGrid : cardGrid).append(section);
  }
  if (cardGrid.childElementCount) host.append(el("h2", "", "Card rankings"), cardGrid);
  if (familyGrid.childElementCount) host.append(el("h2", "", "Family breakdown"), familyGrid);
  if (opts.rarity) {
    const panel = box("Rarity breakdown");
    const list = [...groups(day, "rarity").values()].sort((a, b) => b.sales - a.sales);
    for (const g of list)
      panel.append(
        item(
          g.name,
          fmt(g.sales) + " sold",
          g.distinct + " cards",
          (g.estimated ? "≈ " : "") + fmt(g.volume) + " Kosmo",
          () => {
            const detail = el("div", "detail");
            listCards(
              detail,
              g.rows.sort((a, b) => b.sales - a.sales),
              history,
            );
            return detail;
          },
        ),
      );
    if (!list.length) panel.append(el("p", "empty", "No recorded sales."));
    host.append(panel);
  }
  if (browse) host.append(browse.section);
  host.append(
    el(
      "small",
      "foot",
      "Completed sales in Kosmo · #1 copies excluded · ≈ Estimated · Shared cards count once per group.",
    ),
  );
  return host;
}
