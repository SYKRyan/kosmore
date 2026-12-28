import { MARKET_VARIANTS, type MarketVariant } from "./types";

export const MARKET_FINISHES_KEY = "kosmore.marketFinishes";

export function parseMarketFinishes(value: unknown): MarketVariant[] {
  if (!Array.isArray(value)) return [...MARKET_VARIANTS];
  const selected = MARKET_VARIANTS.filter((finish) => value.includes(finish));
  return value.length && !selected.length ? [...MARKET_VARIANTS] : selected;
}

export async function readMarketFinishes(): Promise<MarketVariant[]> {
  return parseMarketFinishes(
    (await chrome.storage.local.get(MARKET_FINISHES_KEY))[MARKET_FINISHES_KEY],
  );
}

// Keep rapid checkbox changes in order without rewriting unrelated settings.
let writes: Promise<void> = Promise.resolve();
export function saveMarketFinishes(finishes: MarketVariant[]): Promise<void> {
  const selected = parseMarketFinishes(finishes);
  writes = writes
    .catch(() => {})
    .then(() => chrome.storage.local.set({ [MARKET_FINISHES_KEY]: selected }));
  return writes;
}
