import { request } from "./messages";
import type { Catalog, Prices, Subject } from "./focus";
export function yesterday() {
  return new Date(Date.now() - 86400000).toISOString().slice(0, 10);
}
export function validateCatalog(c: Catalog) {
  const invalid = () => {
    throw Error("Family catalog incomplete. Recommendations are unavailable.");
  };
  if (
    c?.schemaVersion !== 1 ||
    (c.scope === "drawn-quests" ? c.complete !== false : c.scope != null || c.complete !== true) ||
    !c.coverage ||
    !c.generatedAt ||
    !Number.isFinite(Date.parse(c.generatedAt)) ||
    !c.revision ||
    !Array.isArray(c.families) ||
    !c.families.length ||
    !Array.isArray(c.subjects) ||
    !c.subjects.length
  )
    invalid();
  const ids = new Set<string>(),
    seen = new Set<string>();
  for (const f of c.families) {
    if (
      typeof f.id !== "string" ||
      !f.id ||
      ids.has(f.id) ||
      typeof f.focusable !== "boolean" ||
      !f.name?.trim()
    )
      invalid();
    ids.add(f.id);
  }
  const counts = new Map<string, number>();
  for (const s of c.subjects) {
    if (
      !/^[1-9]\d{0,17}$/.test(s.id) ||
      seen.has(s.id) ||
      typeof s.id !== "string" ||
      !s.rarity?.trim() ||
      !s.name?.trim() ||
      !Array.isArray(s.quests) ||
      (c.scope === "drawn-quests" && !s.quests.length) ||
      !Array.isArray(s.families) ||
      new Set(s.families).size !== s.families.length ||
      new Set(s.quests).size !== s.quests.length ||
      s.quests.some((q) => !q?.trim()) ||
      s.families.some((id) => !ids.has(id))
    )
      invalid();
    seen.add(s.id);
    counts.set(s.rarity, (counts.get(s.rarity) ?? 0) + 1);
  }
  if (
    Object.keys(c.coverage ?? {}).length !== counts.size ||
    [...counts].some(([rarity, n]) => c.coverage?.[rarity] !== n)
  )
    invalid();
  return c;
}
export function validatePrices(p: Prices) {
  if (
    p?.schemaVersion !== 1 ||
    p.plainSalesOnly !== true ||
    !p.revision ||
    p.reportDate !== yesterday() ||
    !p.prices
  )
    throw Error("Yesterday’s plain sale report is pending.");
  for (const [id, row] of Object.entries(p.prices))
    if (
      !/^[1-9]\d{0,17}$/.test(id) ||
      !Number.isSafeInteger(row.sales) ||
      row.sales < 0 ||
      !Number.isFinite(row.volume) ||
      row.volume < 0 ||
      row.sourceDate !== p.reportDate ||
      typeof row.estimated !== "boolean"
    )
      throw Error("Invalid daily price report.");
  if (p.familyPools != null) {
    if (!Array.isArray(p.familyPools)) throw Error("Invalid daily family counts.");
    const seen = new Set<string>();
    for (const pool of p.familyPools) {
      if (
        typeof pool?.familyId !== "string" ||
        !pool.familyId.trim() ||
        typeof pool.rarity !== "string" ||
        !pool.rarity.trim() ||
        !Number.isSafeInteger(pool.total) ||
        !Array.isArray(pool.questIds) ||
        !pool.questIds.length ||
        pool.questIds.length > pool.total ||
        new Set(pool.questIds).size !== pool.questIds.length ||
        pool.questIds.some((id) => typeof id !== "string" || !Object.hasOwn(p.prices, id))
      )
        throw Error("Invalid daily family counts.");
      const key = JSON.stringify([pool.rarity, pool.familyId]);
      if (seen.has(key)) throw Error("Duplicate family in daily price report.");
      seen.add(key);
    }
  }
  return p;
}
export const loadCatalog = (account: string) => request<Catalog>({ op: "fusionCatalog", account });
export async function loadChaseCards(account: string, ids: string[], valid: () => boolean) {
  const cards: (Subject & { familyNames: Record<string, string> })[] = [];
  for (let start = 0; start < ids.length; start += 100) {
    if (!valid()) return [];
    const batch = await request<typeof cards>({
      op: "fusionChases",
      account,
      ids: ids.slice(start, start + 100),
    }).catch(() => []);
    cards.push(...batch);
  }
  return cards;
}
export const loadPrices = (account: string) => request<Prices>({ op: "fusionPrices", account });
