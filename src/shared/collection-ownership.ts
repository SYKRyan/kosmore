import { stackCounts, type StackCounts } from "./finish-ownership";
import { listingCopyId } from "../kosmora/my-listings";
import { validCardId } from "./services";
import { finishOf } from "./sale-observations";
import type { Finish } from "./types";

export type FinishCounts = Partial<Record<Finish, number>>;
export interface GridCount {
  subject: string;
  at: number;
  minimum: number;
  finishes: FinishCounts;
  exact: boolean;
  ids?: string[];
  stacks: StackCounts;
}

// These predicates select subjects, not individual copies. Unknown predicates,
// sale/album status, provenance and finish filters can hide other copies.
const subjectFilters = new Set([
  "sort",
  "limit",
  "cursor",
  "split",
  "q",
  "domain",
  "family",
  "rarity",
  "quest",
  "questAll",
]);
export function coversAllCopies(params: URLSearchParams) {
  return (
    [...params.keys()].every((key) => subjectFilters.has(key)) &&
    (!params.has("split") || params.get("split") === "1")
  );
}
interface Group {
  at: number;
  valid: boolean;
  groups: Map<Finish, number>;
  stacks: StackCounts;
  singles: Map<string, Finish>;
  ids: Set<string>;
  minimum: number;
}
function toCount(subject: string, group: Group, complete: boolean): GridCount {
  const finishes: FinishCounts = Object.fromEntries(group.groups);
  let overlap = false;
  for (const finish of group.singles.values()) {
    if (group.groups.has(finish)) {
      overlap = true;
      continue;
    }
    finishes[finish] = (finishes[finish] ?? 0) + 1;
  }
  const total = Object.values(finishes).reduce((sum, n) => sum + n, 0);
  const minimum = Math.max(total, group.minimum, group.ids.size);
  const exact = complete && group.valid && !overlap && total === minimum;
  return {
    subject,
    at: group.at,
    stacks: { ...stackCounts(finishes, group.at, exact), ...group.stacks },
    minimum,
    finishes,
    exact,
    ...(exact && group.ids.size === total && { ids: [...group.ids] }),
  };
}

/** Reconcile the game's own pages, without fetching cursors. Only a contiguous
 * result can establish an exact total across finishes. Retain no response bodies. */
export class CollectionPages {
  private rows = new Map<string, Group>();
  private scope = "";
  private cursor?: string;
  private latest = -1;
  private valid = false;
  get latestAt() {
    return this.latest;
  }
  get complete() {
    return this.valid && this.cursor === undefined;
  }
  clear() {
    this.rows.clear();
    this.scope = "";
    this.cursor = undefined;
    this.latest = -1;
    this.valid = false;
  }
  observe(path: string, raw: unknown, at: number, retainIds = true): GridCount[] {
    const query = new URL(path, "https://kosmora.io").searchParams;
    if (
      query.has("sendable") ||
      !raw ||
      typeof raw !== "object" ||
      !("items" in raw) ||
      !Array.isArray(raw.items) ||
      at < this.latest
    )
      return [];
    const cursor = query.get("cursor");
    const allowed = coversAllCopies(query);
    const split = query.get("split") === "1";
    query.delete("cursor");
    query.delete("limit");
    query.sort();
    const scope = query.toString();
    if (!cursor) {
      this.rows.clear();
      this.scope = scope;
      this.valid = allowed;
    } else if (cursor !== this.cursor || scope !== this.scope) {
      // An isolated continuation is positive evidence, but can never prove absence.
      this.valid = false;
      this.latest = at;
      return new CollectionPages().observePartial(raw.items, at, retainIds, split);
    }
    this.latest = at;
    const next = "nextCursor" in raw ? raw.nextCursor : undefined;
    this.cursor = typeof next === "string" && next ? next : undefined;
    if (
      (!this.cursor && next !== null && !("hasMore" in raw && raw.hasMore === false)) ||
      ("hasMore" in raw && raw.hasMore === true && !this.cursor)
    )
      this.valid = false;
    const changed = this.add(raw.items, at, retainIds, split);
    const oversized = this.rows.size > 10000;
    if (oversized) this.valid = false;
    const counts: GridCount[] = [];
    for (const subject of this.complete ? this.rows.keys() : changed) {
      counts.push(toCount(subject, this.rows.get(subject)!, this.complete));
    }
    // A broken or excessively long cursor chain must never produce an exact total.
    if (oversized) this.rows.clear();
    return counts;
  }
  private observePartial(items: unknown[], at: number, retainIds: boolean, split: boolean) {
    return [...this.add(items, at, retainIds, split)].map((subject) =>
      toCount(subject, this.rows.get(subject)!, false),
    );
  }
  private add(items: unknown[], at: number, retainIds: boolean, split: boolean) {
    const changed = new Set<string>();
    for (const value of items) {
      const item = value as {
        card?: { subjectId?: unknown; fullArt?: unknown };
        quantity?: number;
        available?: number;
        veil?: unknown;
        copy?: unknown;
        oneCopy?: boolean;
      } | null;
      const subject = String(item?.card?.subjectId ?? "");
      if (!item?.card || !validCardId(subject)) {
        this.valid = false;
        continue;
      }
      const id = retainIds ? listingCopyId(item.copy) : undefined;
      const quantity = item.oneCopy === true && id ? 1 : item.quantity;
      const valid = typeof quantity === "number" && Number.isSafeInteger(quantity) && quantity > 0;
      if (!valid && !(Number(item.available) > 0)) {
        this.valid = false;
        continue;
      }
      const n = valid ? quantity : 1;
      const group: Group = this.rows.get(subject) ?? {
        at,
        groups: new Map(),
        stacks: {},
        singles: new Map(),
        ids: new Set(),
        minimum: 0,
        valid: true,
      };
      changed.add(subject);
      this.rows.set(subject, group);
      group.minimum = Math.max(group.minimum, n);
      if (id) group.ids.add(id);
      if (!valid || (typeof item.veil !== "boolean" && !item.card.fullArt)) {
        group.valid = false;
        continue;
      }
      const finish = finishOf({ veil: item.veil, fullArt: item.card.fullArt });
      if (item.oneCopy) {
        if (!id) {
          group.valid = false;
          continue;
        }
        if (group.singles.has(id) && group.singles.get(id) !== finish) group.valid = false;
        group.singles.set(id, finish);
      } else {
        // The game keys split rows by subject and finish. This row is
        // complete for its own stack even if another page contains a shiny.
        if (split) group.stacks[finish] = { at, quantity: n, exact: true };
        const old = group.groups.get(finish);
        if (old !== undefined && old !== n) group.valid = false;
        group.groups.set(finish, Math.max(old ?? 0, n));
      }
    }
    return changed;
  }
}
