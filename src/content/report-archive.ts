import { el, button } from "./ui";
import { marketActivity, type ActivityView } from "./report-activity";
import { chart, picker, strip, fmt, box, delta } from "./report-controls";
import {
  average,
  share,
  archiveData,
  comparableDay,
  marketTotals,
  type ArchivedData,
} from "../shared/archive-market";
import { finishNames, type Totals, type ReportOptions } from "../shared/market-reports";
import type { MarketDay, Segment } from "../shared/seller-market";

const number = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 2 });
const amount = (v: number | undefined, estimated = false) =>
  v === undefined ? "—" : (estimated ? "≈ " : "") + number(v);
const percent = (v: number | undefined) =>
  v === undefined ? "—" : number(Math.round(v * 10) / 10) + "%";
const money = (v: Totals, avg = false) => amount(avg ? average(v) : v.volume, v.estimated);
function headline(data: ArchivedData, opts: ReportOptions) {
  const { today, prior } = data;
  const metrics = el("div", "metrics archive-metrics");
  function tile(
    label: string,
    value: string,
    note: string,
    now: number | undefined,
    then: number | undefined,
  ) {
    const card = el("div", "box");
    const line = el("small");
    if (opts.comparisons && now !== undefined && then !== undefined && then > 0) {
      line.append(delta(Math.round(((now - then) * 1000) / then) / 10, "%"), " vs prior day");
    } else line.textContent = note;
    card.append(el("small", "", label), el("strong", "", value), line);
    metrics.append(card);
  }
  const m = today.market,
    p = prior?.market;
  tile("Copies sold", fmt(m.sales), "Completed sales", m.sales, p?.sales);
  tile("Volume · Kosmo", money(m), "Total traded", m.volume, p?.volume);
  tile("Avg. sale · Kosmo", money(m, true), "Per copy", average(m), p && average(p));
  tile(
    "Active quests",
    fmt(data.ranked.length),
    "With recorded sales",
    data.ranked.length,
    prior && [...prior.quests.values()].filter((q) => q.metrics.sales > 0).length,
  );
  return metrics;
}
function composition({ today }: ArchivedData) {
  const panel = box("Quest share");
  const total = today.market.sales,
    sold = today.questSales;
  const fraction = share(sold, total);
  if (fraction === undefined || sold > total) {
    panel.append(el("p", "empty", "No comparable sales for this date."));
    return panel;
  }
  const content = el("div", "mix"),
    ring = el("div", "ring");
  ring.style.setProperty("--share", fraction + "%");
  ring.append(el("b", "", percent(fraction)));
  const legend = el("div", "legend");
  legend.append(
    strip("Quest cards", el("strong", "", fmt(sold))),
    strip("Other cards", el("b", "", fmt(total - sold))),
  );
  content.append(ring, legend);
  panel.append(
    content,
    el("small", "", "Each sold copy counts once, even across multiple quests."),
  );
  return panel;
}
function prices({ report }: ArchivedData) {
  const { market, questMarket } = report;
  const panel = box("Average sale", "Kosmo per copy");
  const other = {
    sales: market.sales - questMarket.sales,
    volume: market.volume - questMarket.volume,
    estimated: market.estimated || questMarket.estimated,
  };
  const rows = [
    ["Quest cards", questMarket],
    ["Other cards", other],
  ] as const;
  const peak = Math.max(...rows.map(([, v]) => average(v) ?? 0));
  for (const [label, metrics] of rows) {
    const row = el("div", "sale-comparison");
    const value = metrics.sales > 0 && metrics.volume >= 0 ? average(metrics) : undefined;
    row.append(strip(label, el("b", "", amount(value, metrics.estimated))));
    const track = el("div", "quest-track"),
      fill = el("span");
    fill.style.width = (peak > 0 && value !== undefined ? (value * 100) / peak : 0) + "%";
    track.append(fill);
    row.append(track);
    panel.append(row);
  }
  return panel;
}
function activity(data: ArchivedData, selected: MarketDay, view: ActivityView) {
  const reports = view.history.map((d, index) => {
    if (index < data.days.length) {
      const entry = data.days[index];
      return entry?.complete || entry?.market.sales ? entry : undefined;
    }
    const day = comparableDay(d, selected);
    if (!day) return;
    const totals = marketTotals(day);
    if (day.report?.seller && !day.complete && !totals.market.sales) return;
    return totals;
  });
  const choices = {
    sales: "Copies sold",
    ...(selected.report?.seller ? { distinct: "Distinct cards" } : {}),
    volume: "Volume",
    average: "Average sale",
    share: "Quest share",
  };
  return marketActivity(
    view,
    choices,
    (k) =>
      reports.map((report) => {
        if (!report) return;
        const m = report.market;
        if (k === "sales") return m.sales;
        if (k === "distinct") return report.distinct;
        const n =
          k === "volume"
            ? m.volume
            : k === "average"
              ? average(m)
              : share(report.questSales, m.sales);
        return n === undefined ? undefined : Math.round(n * 100) / 100;
      }),
    (k) =>
      (k === "volume" || k === "average") && reports.some((r) => r?.market.estimated)
        ? "Includes estimated prices"
        : "",
  );
}
type ShowCards = (target: HTMLElement, group: Segment) => void;
function questTable(
  data: ArchivedData,
  history: MarketDay[],
  opts: ReportOptions,
  showCards: ShowCards,
) {
  const panel = box("Quest demand");
  const query = el("input");
  query.type = "search";
  query.placeholder = "Find a quest";
  query.setAttribute("aria-label", "Find a quest");
  const results = el("div", "quest-results"),
    count = el("small", "quest-count");
  const controls = el("div", "quest-tools");
  let limit = 8;
  const comparable = opts.comparisons && data.ranked.some((q) => q.change !== undefined);
  const order = picker(
    "Rank quests by",
    {
      sales: "Most sold",
      volume: "Highest volume",
      average: "Highest average",
      ...(comparable ? { rise: "Biggest gains", fall: "Biggest drops" } : {}),
    },
    "sales",
    reset,
  );
  const minimum = picker(
    "Minimum quest sales",
    { "1": "All sales", "5": "5+ sales", "10": "10+ sales", "25": "25+ sales", "50": "50+ sales" },
    "1",
    reset,
  );
  controls.append(query, order, minimum);
  const title = strip(panel.firstElementChild as HTMLElement, count);
  panel.append(title, controls, results);
  query.oninput = reset;
  function reset() {
    limit = 8;
    draw();
  }
  function draw() {
    const key = order.value;
    const rows = data.ranked.filter(
      (q) =>
        q.name.toLowerCase().includes(query.value.trim().toLowerCase()) &&
        q.metrics.sales >= Number(minimum.value) &&
        (key !== "rise" || (q.change ?? 0) > 0) &&
        (key !== "fall" || (q.change ?? 0) < 0),
    );
    const score = (r: (typeof rows)[number]) =>
      key === "average"
        ? average(r.metrics)!
        : key === "volume"
          ? r.metrics.volume
          : key === "rise"
            ? r.change!
            : key === "fall"
              ? -r.change!
              : r.metrics.sales;
    rows.sort(
      (a, b) =>
        score(b) - score(a) ||
        b.metrics.sales - a.metrics.sales ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id),
    );
    count.textContent = rows.length === 1 ? "1 quest" : fmt(rows.length) + " quests";
    results.replaceChildren();
    if (!rows.length) {
      results.append(
        el("p", "empty", data.ranked.length ? "No matching quests." : "No quest sales recorded."),
      );
      return;
    }
    const labels = el("div", "quest-grid quest-head");
    for (const heading of ["Quest", "Sold", "Daily change", "Avg. Kosmo", "Volume · Kosmo"])
      labels.append(el("span", "", heading));
    results.classList.toggle("no-compare", !comparable);
    results.append(labels);
    const max = score(rows[0]) || 1;
    for (const [i, row] of rows.slice(0, limit).entries()) {
      const line = el("details", "quest-row"),
        summary = el("summary", "quest-grid");
      const name = el("div", "quest-label"),
        track = el("div", "quest-track"),
        bar = el("span");
      bar.style.width = (100 * score(row)) / max + "%";
      track.append(bar);
      name.append(el("b", "", row.name), track);
      const sold = el("strong", "", fmt(row.metrics.sales));
      const diff = row.change === undefined ? el("span", "flat", "—") : delta(row.change);
      const avg = el("span", "avg", money(row.metrics, true)),
        gross = el("span", "gross", money(row.metrics));
      summary.append(name, sold, diff, avg, gross);
      summary.children[
        key === "sales" ? 1 : key === "average" ? 3 : key === "volume" ? 4 : 2
      ].classList.add("ranked");
      summary.setAttribute(
        "aria-label",
        [
          String(i + 1) + ". " + row.name,
          fmt(row.metrics.sales) + " sold",
          comparable && row.change !== undefined ? diff.textContent + " vs prior day" : "",
          "Average " + avg.textContent + " Kosmo",
          "Volume " + gross.textContent + " Kosmo",
        ]
          .filter(Boolean)
          .join(", "),
      );
      line.append(summary);
      line.ontoggle = () => {
        if (!line.open || line.childElementCount > 1) return;
        const detail = el("div", "detail quest-detail");
        const t = row.metrics;
        detail.append(
          strip(
            "Share of all sales",
            el("b", "", percent(share(t.sales, data.today.market.sales))),
          ),
          strip("Volume", el("b", "", money(t) + " Kosmo")),
          strip("Average sale", el("b", "", money(t, true) + " Kosmo")),
        );
        if (typeof t.low === "number" && typeof t.high === "number")
          detail.append(
            strip("Sale range", el("b", "", fmt(t.low) + " – " + fmt(t.high) + " Kosmo")),
          );
        if (comparable && row.previous)
          detail.append(strip("Prior day", el("b", "", fmt(row.previous.sales) + " sold")));
        if (opts.trends && data.days.filter((d) => d?.quests.has(row.id)).length > 1) {
          const graph = el("div");
          function plot(k: string) {
            const series = data.days.map((d) => {
              const m = d?.quests.get(row.id)?.metrics;
              if (!m) return;
              if (k === "sales") return m.sales;
              const v = average(m);
              return v === undefined ? undefined : Math.round(v * 100) / 100;
            });
            graph.replaceChildren(chart(history, series, k === "sales" ? "sold" : "Kosmo"));
          }
          detail.append(
            picker(
              "Quest history",
              { sales: "Copies sold", average: "Average sale" },
              "sales",
              plot,
            ),
            graph,
          );
          plot("sales");
        }
        if (row.cards) showCards(detail, row.cards);
        line.append(detail);
      };
      results.append(line);
    }
    if (rows.length > 8) {
      const expand = limit < rows.length;
      results.append(
        button(
          expand ? "Show all " + rows.length + " quests" : "Show top 8",
          () => {
            limit = expand ? rows.length : 8;
            draw();
            if (!expand) panel.scrollIntoView({ block: "nearest" });
          },
          "quest-more",
        ),
      );
    }
  }
  draw();
  return panel;
}
export function marketOverview(
  history: MarketDay[],
  opts: ReportOptions,
  view: ActivityView,
  showCards: ShowCards,
) {
  const selected = history.at(-1)!;
  const data = archiveData(history);
  const host = el("div", "overview archive");
  const title = el("div", "archive-heading");
  title.append(
    el("h2", "", "Market overview"),
    el(
      "span",
      "archive-tag",
      data.report.seller
        ? finishNames[selected.finish]
        : data.report.plainSalesOnly
          ? "Plain archive"
          : "Mixed finishes archive",
    ),
  );
  host.append(title);
  if (data.report.seller && !selected.complete)
    host.append(
      el(
        "p",
        "notice",
        "Limited data · " +
          fmt(data.report.seller.observed) +
          " of " +
          fmt(data.report.seller.total) +
          " cards covered. Missing observations are gaps.",
      ),
    );
  if (opts.summary) host.append(headline(data, opts));
  const plots = el("div", "archive-plots");
  if (opts.trends) plots.append(activity(data, selected, view));
  else if (!data.report.seller && opts.quests && opts.summary && data.report.market.sales > 0)
    plots.append(prices(data));
  if (opts.quests) plots.append(composition(data));
  if (plots.childElementCount) host.append(plots);
  if (opts.quests) host.append(questTable(data, history, opts, showCards));
  if (data.report.seller) return host;
  host.append(
    el(
      "small",
      "foot",
      "Archive includes market and quest totals. Card and family rankings require individual card records.  ·  ≈ Estimated  ·  UTC",
    ),
  );
  return host;
}
