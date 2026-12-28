import type { Finish, MarketHistory, Sale } from "./types";
export interface Sample {
  at: number;
  history: MarketHistory;
}
// Aggregates describe a reporting window. A missing field can inherit a
// compatible value, but a zero-count observation explicitly clears the window.
export function resolveMarket(
  finish: Finish,
  base?: MarketHistory,
  at = 0,
  other?: Sample,
): MarketHistory | undefined {
  const first = base?.finish === finish ? base : undefined;
  const second = other?.history.finish === finish ? other.history : undefined;
  if (!first) return second;
  if (!second) return first;
  const newer = other!.at >= at ? second : first;
  const older = newer === first ? second : first;
  if (newer.days !== older.days || !!newer.numberOne !== !!older.numberOne) return newer;
  const cutoff = Math.max(at, other!.at) - newer.days * 86400000;
  const byId = new Map<string, Sale>();
  for (const source of [newer, older]) {
    for (const sale of source.sales) {
      if (sale.finish !== finish || byId.has(sale.auctionId)) continue;
      if (source === older && (newer.complete || !newer.count || Date.parse(sale.soldAt) < cutoff))
        continue;
      byId.set(sale.auctionId, sale);
    }
  }
  const sales = [...byId.values()].sort((a, b) => Date.parse(b.soldAt) - Date.parse(a.soldAt));
  const lastSale = [newer.lastSale, older.lastSale]
    .filter((s) => s?.finish === finish)
    .sort((a, b) => Date.parse(b!.soldAt) - Date.parse(a!.soldAt))[0];
  const result = { ...newer, sales, lastSale, daily: newer.daily ?? older.daily };
  const latest = Math.max(at, other!.at);
  const inheritedAt: MarketHistory["inheritedAt"] = {};
  for (const field of ["low", "median", "high"] as const) {
    if (!newer.count) {
      result[field] = null;
      continue;
    }
    const firstAt = first[field] == null ? -1 : (first.inheritedAt?.[field] ?? at);
    const secondAt = second[field] == null ? -1 : (second.inheritedAt?.[field] ?? other!.at);
    const selectedAt = Math.max(firstAt, secondAt);
    result[field] = selectedAt < cutoff ? null : secondAt >= firstAt ? second[field] : first[field];
    if (result[field] !== null && selectedAt < latest) inheritedAt[field] = selectedAt;
  }
  if (Object.keys(inheritedAt).length) result.inheritedAt = inheritedAt;
  else delete result.inheritedAt;
  return result;
}
export function mergeSample(next: Sample, previous?: Sample): Sample {
  if (!previous) return next;
  const history = resolveMarket(next.history.finish, previous.history, previous.at, next)!;
  return { at: Math.max(previous.at, next.at), history };
}
