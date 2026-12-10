import { count, object, subjectId, text, uuid } from "./contracts";

export const RARITIES = [
  "Common",
  "Uncommon",
  "Rare",
  "Epic",
  "Legendary",
  "Mythic",
] as const;
export type Rarity = (typeof RARITIES)[number];
export type InterestCounts = Record<Rarity, number>;
export interface InterestEntry {
  key: string;
  rarity: Rarity;
  quantity: number;
}

// The native send picker uses status=available, split=1, sendable=1.
// Its usable count excludes locked copies; available excludes copies on sale/hold.
export function parseInterestPage(value: unknown) {
  const data = object(value);
  if (!Array.isArray(data.items))
    throw new Error("Your collection is unavailable.");
  const items = data.items.map((value): InterestEntry => {
    const item = object(value),
      card = object(item.card),
      id = subjectId(card.subjectId);
    const rarity = text(card.rarity) as Rarity;
    if (!RARITIES.includes(rarity))
      throw new Error("An unfamiliar card rarity was returned.");
    const key =
      item.oneCopy === true
        ? `${id}.c${uuid(item.copy)}`
        : `${id}.${card.fullArt ? "f" : item.veil === true ? "v" : "n"}`;
    const available = count(item.available);
    const usable = item.usable === undefined ? available : count(item.usable);
    return { key, rarity, quantity: Math.min(available, usable) };
  });
  const cursor = data.nextCursor === null ? null : text(data.nextCursor);
  if (cursor !== null && (!cursor || cursor.length > 4096))
    throw new Error("Unfamiliar collection pagination.");
  return { items, cursor };
}

export function interestCounts(entries: InterestEntry[]): InterestCounts {
  const counts = Object.fromEntries(
    RARITIES.map((r) => [r, 0]),
  ) as InterestCounts;
  const seen = new Map<string, InterestEntry>();
  for (const entry of entries) {
    const previous = seen.get(entry.key);
    if (previous) {
      if (
        previous.rarity !== entry.rarity ||
        previous.quantity !== entry.quantity
      )
        throw new Error("Your collection changed while counting. Try again.");
      continue;
    }
    seen.set(entry.key, entry);
    counts[entry.rarity] += entry.quantity;
    if (!Number.isSafeInteger(counts[entry.rarity]))
      throw new Error("Unfamiliar collection count.");
  }
  return counts;
}

interface ObservedPage {
  at: number;
  page: ReturnType<typeof parseInterestPage>;
}
export interface InterestPages {
  query: string;
  pages: Record<string, ObservedPage>;
}
export function interestQuery(path: string) {
  const params = new URL(path, "https://kosmora.io").searchParams;
  const family = params.get("family");
  const ownPickerFilters = [
    "family",
    "status",
    "sendable",
    "cursor",
    "split",
    "sort",
    "limit",
    "rarity",
    "q",
    "veil",
    "finish",
    "fullArt",
  ];
  if (
    !family ||
    params.get("status") !== "available" ||
    params.get("sendable") !== "1" ||
    [...params.keys()].some(
      (key) =>
        !ownPickerFilters.includes(key) || params.getAll(key).length !== 1,
    )
  )
    return;
  const cursor = params.get("cursor") ?? "";
  params.delete("cursor");
  params.sort();
  return { family, cursor, query: params.toString() };
}
export function wholeFamilyPages(scopes: InterestPages[]) {
  const allowed = ["family", "status", "sendable", "split", "sort", "limit"];
  return scopes
    .filter(
      (scope) =>
        Object.hasOwn(scope.pages, "c:") &&
        [...new URLSearchParams(scope.query).keys()].every((key) =>
          allowed.includes(key),
        ),
    )
    .sort((a, b) => b.pages["c:"].at - a.pages["c:"].at)[0];
}
export function addInterestPage(
  previous: InterestPages | undefined,
  query: string,
  cursor: string,
  incoming: ObservedPage,
): InterestPages | undefined {
  const first = previous?.pages["c:"];
  if (first && incoming.at < first.at) return previous;
  if (previous?.query !== query && cursor && previous) return previous;
  const pages = previous?.query === query ? { ...previous.pages } : {};
  const key = "c:" + cursor;
  if (pages[key] && pages[key].at > incoming.at) return previous;
  if (!cursor) {
    for (const [k, item] of Object.entries(pages))
      if (item.at <= incoming.at) delete pages[k];
  }
  pages[key] = incoming;
  return { query, pages };
}
export function completeInterestPages(observed?: InterestPages) {
  const entries: InterestEntry[] = [];
  const seen = new Set<string>();
  let cursor: string | null = "",
    at = 0;
  while (cursor !== null) {
    const row: ObservedPage | undefined = observed?.pages["c:" + cursor];
    if (!row || seen.has(cursor) || row.at < at) return;
    seen.add(cursor);
    at = row.at;
    entries.push(...row.page.items);
    cursor = row.page.cursor;
  }
  return entries;
}
