import type { FinishCounts } from "./collection-ownership";
/** Keep a complete snapshot or proven minimum, then apply observed Fusion membership changes by copy ID. */
interface Baseline {
  minimum: number;
  ids?: string[];
  // A complete grid can prove the number without identifying every copy.
  exact?: boolean;
  finishes?: FinishCounts;
}
export interface OwnershipObservation extends Baseline {
  base?: Baseline & { at: number };
  changes?: Record<string, { at: number; owned: boolean }>;
}
export function mergeOwnership(
  previous: OwnershipObservation | undefined,
  previousAt: number,
  at: number,
  snapshot?: Baseline,
  gained: string[] = [],
  lost: string[] = [],
): OwnershipObservation {
  const oldBase = previous?.base ?? {
    at: previousAt,
    ids: previous?.ids,
    exact: previous?.exact,
    finishes: previous?.finishes,
    minimum: previous?.minimum ?? 0,
  };
  const base = snapshot && at >= oldBase.at ? { ...snapshot, at } : oldBase;
  const changes = { ...previous?.changes };
  for (const [id, change] of Object.entries(changes)) {
    if (change.at <= base.at && base !== oldBase) delete changes[id];
  }
  if (at >= base.at) {
    for (const [ids, owned] of [
      [lost, false],
      [gained, true],
    ] as const)
      for (const id of ids) if (!changes[id] || at >= changes[id].at) changes[id] = { at, owned };
  }
  if (!Object.keys(changes).length)
    return {
      minimum: base.minimum,
      ids: base.ids,
      exact: base.exact,
      finishes: base.finishes,
      base,
    };
  if (base.ids) {
    const ids = new Set(base.ids);
    for (const [id, change] of Object.entries(changes)) {
      if (change.owned) ids.add(id);
      else ids.delete(id);
    }
    return { minimum: ids.size, ids: [...ids], base, changes };
  }
  const states = Object.values(changes);
  const present = states.filter((change) => change.owned).length;
  return {
    minimum: Math.max(present, base.minimum - (states.length - present)),
    base,
    changes,
  };
}
