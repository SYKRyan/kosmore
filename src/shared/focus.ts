import { FINISHES, type Finish } from "./types";
export const goals = { mine: "My Quests", volume: "Quest Volume", profit: "Profitable Quests" };
export type Goal = keyof typeof goals;
export type Chase = {
  subjectId: string;
  finish: Finish | "any";
  requireNumberOne: boolean;
  collected: boolean;
};
export const chaseKey = (c: Chase) => [c.subjectId, c.finish, c.requireNumberOne].join(":");
export type Gain = { subjectId: string; copyId: string; finish?: Finish; serial?: number };
export function hits(c: Chase, g: Gain) {
  return (
    !c.collected &&
    c.subjectId === g.subjectId &&
    (c.finish === "any" || c.finish === g.finish) &&
    (!c.requireNumberOne || g.serial === 1)
  );
}
export const gates = {
  enabled: "Show Focus recommendations during Fusion",
  chase: "Chase tools",
  requests: "Show requested Full Art cards",
  alerts: "Prompt when a chase card is acquired",
  warn: "Warn before buying packs with Fusion focuses",
};
export type Gate = keyof typeof gates;
export const parents: Partial<Record<Gate, Gate>> = {
  requests: "chase",
  alerts: "chase",
};
export type FocusOptions = Partial<Record<Gate, boolean>> & {
  defaults?: string[];
  chases?: Chase[];
  goal?: Goal;
};
export type FocusAccounts = Record<string, FocusOptions>;
export function allowed(f: FocusOptions, k: Gate): boolean {
  const parent = parents[k];
  return f[k] === true && (!parent || allowed(f, parent));
}
export function familyId(id: unknown): id is string {
  return typeof id === "string" && !!id.trim() && id.length <= 160 && !/(^|\.)piracy$/i.test(id);
}
export function validSet(list: unknown): list is string[] {
  return (
    Array.isArray(list) &&
    list.length <= 3 &&
    list.every(familyId) &&
    new Set(list).size === list.length
  );
}
export function readFocus(raw: unknown, strict = false) {
  const accounts: FocusAccounts = {};
  const invalid = () => {
    if (strict) throw Error("Invalid Fusion preferences or chase list.");
  };
  if (raw === undefined) return accounts;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    invalid();
    return accounts;
  }
  for (const [key, obj] of Object.entries(raw)) {
    if (
      !/^[a-z0-9_]{1,24}$/.test(key) ||
      Object.hasOwn(Object.prototype, key) ||
      !obj ||
      typeof obj !== "object" ||
      Array.isArray(obj)
    ) {
      invalid();
      continue;
    }
    const f: FocusOptions = {};
    for (const k of Object.keys(gates) as Gate[])
      if (Object.hasOwn(obj, k)) {
        if (typeof obj[k] === "boolean") f[k] = obj[k];
        else invalid();
      }
    if (obj.goal !== undefined) {
      if (Object.hasOwn(goals, obj.goal)) f.goal = obj.goal;
      else invalid();
    }
    if (obj.defaults !== undefined) {
      if (validSet(obj.defaults)) f.defaults = [...obj.defaults];
      else invalid();
    }
    if (obj.chases !== undefined) {
      if (!Array.isArray(obj.chases)) {
        invalid();
        continue;
      }
      const seen = new Set<string>();
      f.chases = [];
      for (const c of obj.chases) {
        if (
          typeof c?.subjectId !== "string" ||
          !/^[1-9]\d{0,17}$/.test(c.subjectId) ||
          !["any", ...FINISHES].includes(c.finish) ||
          typeof c.requireNumberOne !== "boolean" ||
          typeof c.collected !== "boolean"
        ) {
          invalid();
          continue;
        }
        if (!seen.has(chaseKey(c)))
          f.chases.push({
            subjectId: c.subjectId,
            finish: c.finish,
            requireNumberOne: c.requireNumberOne,
            collected: c.collected,
          });
        seen.add(chaseKey(c));
      }
    }
    accounts[key] = f;
  }
  return accounts;
}
export interface Family {
  id: string;
  name: string;
  focusable: boolean;
}
export interface Subject {
  id: string;
  name: string;
  rarity: string;
  families: string[];
  quests: string[];
  image?: string;
}
export interface Catalog {
  scope?: "drawn-quests" | null;
  coverage?: Record<string, number>;
  generatedAt?: string;
  schemaVersion: 1;
  revision: string;
  families: Family[];
  subjects: Subject[];
  complete: boolean;
}
export interface Prices {
  schemaVersion: 1;
  revision: string;
  reportDate: string;
  plainSalesOnly: true;
  familyPools?: { familyId: string; rarity: string; total: number; questIds: string[] }[] | null;
  prices: Record<string, { sales: number; volume: number; estimated: boolean; sourceDate: string }>;
}
export function eligible(c: Catalog) {
  return c.families.filter(
    (f) => f.focusable && familyId(f.id) && f.name.trim().toLowerCase() !== "piracy",
  );
}
export function coverage(c: Catalog, list: Chase[]) {
  const candidates = new Set(eligible(c).map((f) => f.id)),
    cards = new Map(c.subjects.map((s) => [s.id, s]));
  const masks = new Map<string, bigint>();
  const targets = list.filter((t) => !t.collected);
  targets.forEach((t, i) => {
    for (const id of cards.get(t.subjectId)?.families ?? [])
      if (candidates.has(id))
        masks.set(id, (masks.get(id) ?? 0n) | (1n << BigInt(targets.length - i - 1)));
  });
  const unique = new Map<bigint, string>();
  for (const id of [...masks.keys()].sort()) {
    const mask = masks.get(id)!;
    if (!unique.has(mask)) unique.set(mask, id);
  }
  const choices = [...unique],
    remaining: bigint[] = [...unique.keys()];
  for (let i = remaining.length - 2; i >= 0; i--) remaining[i] |= remaining[i + 1];
  let best: string[] = [],
    score = 0n;
  function visit(start: number, ids: string[], mask: bigint) {
    if (mask > score || (mask === score && ids.length < best.length)) {
      score = mask;
      best = ids;
    }
    if (ids.length === 3) return;
    for (let i = start; i < choices.length; i++) {
      if ((mask | remaining[i]) < score) break;
      const [bits, id] = choices[i];
      if ((mask | bits) !== mask) visit(i + 1, [...ids, id], mask | bits);
    }
  }
  visit(0, [], 0n);
  return {
    best,
    targets: targets.map((t) => {
      const ids = cards.get(t.subjectId)?.families;
      return {
        target: t,
        reason: !ids
          ? "Unknown membership"
          : ids.some((id) => best.includes(id))
            ? "Covered"
            : ids.some((id) => candidates.has(id))
              ? "Outside top three"
              : "No eligible family",
      };
    }),
  };
}
export function rank(
  c: Catalog,
  rarity: string | null,
  goal: Goal,
  current: string[],
  missing?: Set<string>,
  prices?: Prices,
) {
  if (c.complete && (missing || prices)) {
    const members = new Set(c.subjects.filter((s) => s.quests.length).map((s) => s.id));
    if (goal === "mine" && missing && [...missing].some((id) => !members.has(id)))
      throw Error("Quest progress and the family catalog disagree. Refresh before applying.");
    if (goal === "profit" && prices && Object.keys(prices.prices).some((id) => !members.has(id)))
      throw Error("Price report and catalog revisions disagree.");
  }
  const groups = new Map(
    eligible(c).map((f) => [
      f.id,
      { ...f, total: 0, subjects: new Set<string>(), sum: 0, priced: 0, estimates: 0 },
    ]),
  );
  const seen = new Set<string>();
  if (goal === "profit" && !c.complete) {
    // Use the same day's membership and prices. The drawn catalog only supplies eligibility.
    for (const pool of prices?.familyPools ?? []) {
      if (rarity !== null && pool.rarity !== rarity) continue;
      const g = groups.get(pool.familyId);
      if (!g) continue;
      // Pack goals combine the rarity pools before scoring each family once.
      g.total += pool.total;
      for (const id of pool.questIds) g.subjects.add(id);
    }
  } else {
    for (const s of c.subjects) {
      if ((rarity !== null && s.rarity !== rarity) || seen.has(s.id)) continue;
      seen.add(s.id);
      for (const id of new Set(s.families)) {
        const g = groups.get(id);
        if (!g) continue;
        g.total++;
        if (!s.quests.length || (goal === "mine" && !missing?.has(s.id))) continue;
        g.subjects.add(s.id);
      }
    }
  }
  const matches = [...groups.values()].filter((g) => g.subjects.size);
  const rows = matches.flatMap((g) => {
    if (goal !== "profit")
      return [{ ...g, score: g.subjects.size / (c.complete ? Math.sqrt(g.total) : 1) }];
    for (const id of g.subjects) {
      const p = prices?.prices[id];
      if (!p || p.sales <= 0 || p.volume <= 0 || p.sourceDate !== prices?.reportDate) continue;
      g.priced++;
      g.sum += p.volume / p.sales;
      if (p.estimated) g.estimates++;
    }
    if (!g.priced) return [];
    const average = g.sum / g.priced;
    const weight = g.subjects.size / Math.sqrt(g.total);
    return [{ ...g, score: average * weight }];
  });
  rows.sort(
    (a, b) =>
      b.score - a.score ||
      Number(current.includes(b.id)) - Number(current.includes(a.id)) ||
      (a.id < b.id ? -1 : 1),
  );
  const picks = rows.slice(0, 3);
  const proposed = picks.map((g) => g.id);
  const overlap =
    new Set(picks.flatMap((g) => [...g.subjects])).size <
    picks.reduce((n, g) => n + g.subjects.size, 0);
  return {
    picks,
    proposed,
    overlap,
    complete:
      c.complete &&
      seen.size > 0 &&
      (goal !== "profit" || matches.every((g) => g.priced === g.subjects.size)),
  };
}
