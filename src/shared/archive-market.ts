import type { Totals, Group } from "./market-reports";
import { groups, daily, total, type MarketDay, type Segment } from "./seller-market";

export type Quest = Group & { metrics: Totals; cards?: Segment };
export const average = (v: Totals) => (v.sales ? v.volume / v.sales : undefined);
export const share = (part: number, whole: number) => (whole ? (100 * part) / whole : undefined);

// Archive totals have a fixed finish scope. Full reports can use the selected finish.
export function comparableDay(day: MarketDay, selected: MarketDay) {
  const r = day.report;
  if (!r) return;
  if (!selected.report?.seller) {
    if (r.plainSalesOnly !== selected.report?.plainSalesOnly) return;
    if (r.seller && day.finish !== "plain") return daily(day.day, r, "plain");
  } else if (!r.seller && (!r.plainSalesOnly || selected.finish !== "plain")) return;
  return day;
}

export function marketTotals(day: MarketDay) {
  const report = day.report!;
  if (!report.seller) return { market: report.market, questSales: report.questMarket.sales };
  const market = total(day.rows.values());
  return { market, questSales: market.quests, distinct: market.distinct };
}

function quests(day: MarketDay): Map<string, Quest> {
  const r = day.report!;
  if (!r.seller) return new Map((r.legacyQuests ?? []).map((q) => [q.id, q]));
  const result = new Map<string, Quest>();
  for (const g of groups(day, "quests").values())
    result.set(g.id, { id: g.id, name: g.name, metrics: g, cards: g });
  return result;
}
export function archiveData(history: MarketDay[]) {
  const selected = history.at(-1)!;
  const report = selected.report!;
  const days = history.map((d) => {
    const day = comparableDay(d, selected);
    if (!day) return;
    return {
      ...marketTotals(day),
      quests: quests(day),
      complete: !day.report!.seller || day.complete,
    };
  });
  const today = days.at(-1)!,
    prior = today.complete && days.at(-2)?.complete ? days.at(-2) : undefined;
  const ranked = Array.from(today.quests.values())
    .filter((q) => q.metrics.sales > 0)
    .map((q) => {
      const previous = prior?.quests.get(q.id)?.metrics;
      return { ...q, previous, change: previous ? q.metrics.sales - previous.sales : undefined };
    });
  return { report, today, days, prior, ranked };
}
export type ArchivedData = ReturnType<typeof archiveData>;
