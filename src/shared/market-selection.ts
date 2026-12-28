import { finishOf } from "./sale-observations";
import type { Finish, MarketHistory, MarketSale, Variant } from "./types";
import type { ServicesCard } from "./services";

// Keys are only for derived views. All five views share one subject response.
export type MarketKey = Finish | "plain#1" | "veil#1";
export const MARKET_KEYS: MarketKey[] = ["plain", "veil", "fullart", "plain#1", "veil#1"];
export function numbered(key: MarketKey) {
  return key.endsWith("#1");
}
export function marketFinish(key: MarketKey): Finish {
  return key === "plain#1" ? "plain" : key === "veil#1" ? "veil" : key;
}
export function marketKey(finish: Finish, first?: boolean): MarketKey {
  if (!first || finish === "fullart") return finish;
  return finish === "veil" ? "veil#1" : "plain#1";
}
export function numbering(row: { serial?: unknown; numberOne?: unknown }) {
  if (typeof row.serial === "number" && Number.isSafeInteger(row.serial) && row.serial > 0)
    return row.serial === 1;
  return typeof row.numberOne === "boolean" ? row.numberOne : undefined;
}
export function copyMarket(copy: { variant: Variant; numberOne?: boolean; serial?: number }) {
  return marketKey(finishOf(copy.variant), numbering(copy));
}
// The first Full Art has its own serial sequence. Only exact non-FA
// identities can establish (or eliminate) the original subject #1.
export function originalCopy(
  copies: readonly {
    id: string;
    serial?: number;
    numberOne?: boolean;
    variant: Variant;
    finishKnown?: boolean;
  }[],
) {
  let first: string | undefined;
  for (const copy of copies) {
    if (copy.finishKnown === false || copy.variant.fullArt || !numbering(copy)) continue;
    const id = copy.id.toLowerCase();
    if (first && first !== id) return;
    first = id;
  }
  return first;
}
export function matchesMarket(key: MarketKey, row: { finish: Finish; numberOne?: boolean }) {
  return marketKey(row.finish, row.numberOne) === key;
}

type Personal = { finish?: Finish; numberOne?: boolean };
export function personalMatch(key: MarketKey, row: Personal) {
  if (row.finish && row.finish !== marketFinish(key)) return 0;
  if (key === "fullart") return row.finish ? 2 : row.numberOne ? 0 : 1;
  if (row.numberOne !== undefined && row.numberOne !== numbered(key)) return 0;
  return row.finish && row.numberOne !== undefined ? 2 : 1;
}
// A synced auction may also exist as an older local record. Resolve it once
// so that the unclassified duplicate cannot match every other market.
export function personalPrices<T extends Personal & { id: string; submittedAt: number }>(
  records: readonly T[],
) {
  const auctions = new Map<string, T>();
  for (const record of records) {
    const prior = auctions.get(record.id);
    auctions.set(
      record.id,
      prior
        ? {
            ...record,
            finish: record.finish ?? prior.finish,
            numberOne: record.numberOne ?? prior.numberOne,
          }
        : record,
    );
  }
  const best: Partial<Record<MarketKey, T>> = {};
  let latest: T | undefined;
  const newer = (a: T, b: T) =>
    a.submittedAt > b.submittedAt || (a.submittedAt === b.submittedAt && a.id > b.id);
  for (const candidate of auctions.values()) {
    if (!latest || newer(candidate, latest)) latest = candidate;
    for (const key of MARKET_KEYS) {
      const previous = best[key],
        rank = personalMatch(key, candidate);
      if (
        rank &&
        (!previous ||
          rank > personalMatch(key, previous) ||
          (rank === personalMatch(key, previous) && newer(candidate, previous)))
      )
        best[key] = candidate;
    }
  }
  return { latest, best };
}

// Unknown outcomes and sales still break a discount streak if they might
// belong to this market. Never count ambiguous failures toward a known streak.
export function personalRows<T extends Personal & { group?: string }>(
  key: MarketKey,
  rows: readonly T[],
) {
  const compatible = rows.filter((row) => personalMatch(key, row));
  return compatible.some((row) => personalMatch(key, row) === 2)
    ? compatible.filter((row) => personalMatch(key, row) === 2 || row.group !== "unsold")
    : compatible;
}

// The dedicated bucket has no finish. Only bind it to the selected original
// copy when projecting a view. Never inherit ordinary aggregates into it.
export function marketHistory(
  key: MarketKey,
  card?: ServicesCard,
  source?: MarketHistory,
): MarketHistory | undefined {
  const finish = marketFinish(key);
  const base = source?.finish === finish ? source : card?.markets[finish];
  if (finish === "fullart") return base;
  const first = numbered(key);
  const bucket = first ? card?.numberOneMarket : undefined;
  const sales = base?.sales.filter((s) => matchesMarket(key, s)) ?? [];
  let lastSale: MarketSale | undefined;
  const consider = (sale?: MarketSale) => {
    if (
      sale &&
      matchesMarket(key, sale) &&
      (!lastSale || Date.parse(sale.soldAt) > Date.parse(lastSale.soldAt))
    )
      lastSale = sale;
  };
  consider(base?.lastSale);
  consider(card?.markets[finish]?.lastSale);
  if (bucket?.lastSale) consider({ ...bucket.lastSale, finish, numberOne: true });
  sales.forEach(consider);
  if (!first) {
    if (!base || base.numberOne) return;
    return { ...base, sales, lastSale };
  }
  if (!base && !bucket) return;
  const stats = bucket ?? (base?.numberOne ? base : undefined);
  return {
    days: 30,
    count: 0,
    low: null,
    high: null,
    median: null,
    complete: false,
    ...stats,
    finish,
    numberOne: true,
    sales,
    lastSale,
  };
}
