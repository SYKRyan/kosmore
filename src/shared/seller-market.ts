import {
  dateOffset,
  finishes,
  type Report,
  type ViewFinish,
  type ReportCard,
  type Sales,
  type Group,
  type Panel,
  type ReportOptions,
} from "./market-reports";

export type SaleRow = Omit<ReportCard, "finishes"> & Sales & { key: string; finish: ViewFinish };
export interface MarketDay {
  day: string;
  finish: ViewFinish;
  report?: Report;
  rows: Map<string, SaleRow>;
  covered: Set<string>;
  complete: boolean;
}
export function daily(day: string, report: Report | undefined, finish: ViewFinish): MarketDay {
  const rows = new Map<string, SaleRow>();
  for (const card of report?.seller?.cards ?? []) {
    const { finishes: byFinish, ...meta } = card;
    for (const f of finishes) {
      const sale = byFinish[f];
      if (!sale || (finish !== "all" && f !== finish)) continue;
      const key = card.id + ":" + f;
      rows.set(key, { ...meta, ...sale, finish: f, key });
    }
  }
  const s = report?.seller;
  const unknown = new Set(s?.uncovered);
  return {
    day,
    finish,
    report,
    rows,
    covered: new Set(
      [...(s?.withoutSales ?? []), ...(s?.cards.map((c) => c.id) ?? [])].filter(
        (id) => !unknown.has(id),
      ),
    ),
    complete: !!s && s.total > 0 && s.observed === s.total,
  };
}
export function historyFor(
  reports: Map<string, Report>,
  end: string,
  finish: ViewFinish,
  count: number,
) {
  const history = Array.from({ length: count }, (_, i) => {
    const date = dateOffset(end, i + 1 - count);
    return daily(date, reports.get(date), finish);
  });
  const first = history.findIndex((d) => d.report);
  return first > 0 ? history.slice(first) : history;
}
export function observed(day: MarketDay | undefined, row: SaleRow) {
  if (!day?.report?.seller?.total) return;
  return day.rows.get(row.key)?.sales ?? (day.covered.has(row.id) ? 0 : undefined);
}
export function total(rows: Iterable<SaleRow>) {
  let sales = 0,
    volume = 0,
    estimated = false,
    quests = 0;
  const ids = new Set<string>();
  for (const r of rows) {
    sales += r.sales;
    volume += r.volume;
    estimated ||= r.estimated;
    if (r.quests.length) quests += r.sales;
    ids.add(r.id);
  }
  return { sales, volume, estimated, quests, distinct: ids.size };
}
export interface Segment extends Group {
  sales: number;
  volume: number;
  estimated: boolean;
  distinct: number;
  rows: SaleRow[];
  top: number;
}
export function groups(day: MarketDay | undefined, key: "families" | "quests" | "rarity") {
  const map = new Map<string, Segment>();
  if (!day) return map;
  for (const row of day.rows.values()) {
    const items = key === "rarity" ? [{ id: row.rarity, name: row.rarity || "Unknown" }] : row[key];
    for (const g of new Map(items.map((v) => [v.id, v])).values()) {
      let bucket = map.get(g.id);
      if (!bucket) {
        bucket = { ...g, sales: 0, volume: 0, estimated: false, distinct: 0, rows: [], top: 0 };
        map.set(g.id, bucket);
      }
      bucket.rows.push(row);
    }
  }
  for (const bucket of map.values()) {
    Object.assign(bucket, total(bucket.rows));
    const counts = new Map<string, number>();
    for (const row of bucket.rows) counts.set(row.id, (counts.get(row.id) ?? 0) + row.sales);
    bucket.top = Math.max(...counts.values());
  }
  return map;
}
export function sellerRankings(history: MarketDay[], opts: ReportOptions) {
  const current = history.at(-1)!,
    prior = history.at(-2),
    period = history.slice(-7);
  const cards = Array.from(current.rows.values(), (row) => {
    const before = prior?.rows.get(row.key),
      previous = observed(prior, row);
    const counts = period.map((day) => observed(day, row)).filter((n) => n !== undefined);
    const days = counts.filter((n) => n > 0).length;
    const increase =
      before?.median &&
      row.median !== null &&
      before.sales >= opts.minSales &&
      row.sales >= opts.minSales
        ? ((row.median - before.median) * 100) / before.median
        : undefined;
    return {
      row,
      before,
      previous,
      change: previous === undefined ? undefined : row.sales - previous,
      increase,
      days,
      covered: counts.length,
      periodSales: counts.reduce((a, b) => a + b, 0),
    };
  });
  const now = groups(current, "families"),
    then = groups(prior, "families");
  const families = [...new Set([...now.keys(), ...then.keys()])].map((id) => {
    const a = now.get(id),
      b = then.get(id);
    const known =
      (a || current.complete) &&
      (b || prior?.complete) &&
      (a?.rows ?? []).every((r) => observed(prior, r) !== undefined) &&
      (b?.rows ?? []).every((r) => observed(current, r) !== undefined);
    return {
      id,
      name: (a ?? b)!.name,
      now: a,
      before: b,
      copies: a?.sales ?? 0,
      distinct: a?.distinct ?? 0,
      change: known ? (a?.sales ?? 0) - (b?.sales ?? 0) : undefined,
      breadth: known ? (a?.distinct ?? 0) - (b?.distinct ?? 0) : undefined,
    };
  });
  const tie = (a: (typeof cards)[number], b: (typeof cards)[number]) =>
    b.row.sales - a.row.sales || a.row.key.localeCompare(b.row.key);
  const familyTie = (a: (typeof families)[number], b: (typeof families)[number]) =>
    a.id.localeCompare(b.id);
  const trend = (rise: boolean) => {
    const key = (rise ? opts.risingDistinct : opts.fallingDistinct) ? "breadth" : "change";
    const direction = rise ? 1 : -1;
    return families
      .filter((x) => (x[key] ?? 0) * direction > 0)
      .sort((a, b) => direction * (b[key]! - a[key]!) || familyTie(a, b));
  };
  const ranks = {
    sales: [...cards].sort(tie),
    demand: cards
      .filter((c) => (c.change ?? 0) > 0)
      .sort((a, b) => b.change! - a.change! || tie(a, b)),
    price: cards
      .filter((c) => (c.increase ?? 0) > 0)
      .sort((a, b) => b.increase! - a.increase! || tie(a, b)),
    consistent: cards
      .filter((c) => c.covered >= 2)
      .sort((a, b) => b.days - a.days || b.periodSales - a.periodSales || tie(a, b)),
    copies: families
      .filter((x) => x.now)
      .sort((a, b) => b.copies - a.copies || b.distinct - a.distinct || familyTie(a, b)),
    distinct: families
      .filter((x) => x.now)
      .sort((a, b) => b.distinct - a.distinct || b.copies - a.copies || familyTie(a, b)),
    rising: trend(true),
    falling: trend(false),
  } satisfies Record<Panel, unknown[]>;
  return ranks;
}
