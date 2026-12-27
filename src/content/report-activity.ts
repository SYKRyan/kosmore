import { chart, picker } from "./report-controls";
import { el } from "./ui";
import type { MarketDay } from "../shared/seller-market";

export interface ActivityView {
  history: MarketDay[];
  selected: string;
  metric: string;
  setMetric: (key: string) => void;
  choose: (day: string) => void;
}

export function marketActivity(
  view: ActivityView,
  choices: Record<string, string>,
  series: (key: string) => (number | undefined)[],
  summary: (key: string) => string,
) {
  const panel = el("section", "box");
  const header = el("header", "activity-header");
  const title = el("div");
  title.append(el("h3", "", "Market activity"), el("small", "", "Daily totals · UTC"));
  const graph = el("div");
  const note = el("small");
  const metric = Object.hasOwn(choices, view.metric) ? view.metric : "sales";
  const select = picker("Market trend", choices, metric, (key) => {
    view.setMetric(key);
    draw(key);
  });
  function draw(key: string) {
    const unit =
      key === "sales" ? "sold" : key === "distinct" ? "cards" : key === "share" ? "%" : "Kosmo";
    note.textContent = summary(key);
    graph.replaceChildren(chart(view.history, series(key), unit, view));
  }
  header.append(title, note, select);
  panel.append(header, graph);
  draw(select.value);
  return panel;
}
