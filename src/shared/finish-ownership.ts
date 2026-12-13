import { FINISHES, type Finish, type OwnedCopy, type Variant } from "./types";
import { finishOf } from "./sale-observations";
import type { FinishCounts } from "./collection-ownership";

export type StackCounts = Partial<Record<Finish, { quantity: number; at: number; exact: boolean }>>;

// A complete inventory proves zero for an absent finish. A grouped row
// proves only its own stack, even when it is the only row on the page.
export function stackCounts(finishes: FinishCounts, at: number, complete: boolean): StackCounts {
  const stacks: StackCounts = {};
  for (const finish of FINISHES) {
    const n = finishes[finish];
    if (n !== undefined || complete) stacks[finish] = { quantity: n ?? 0, at, exact: complete };
  }
  return stacks;
}

export function copyStacks(copies: OwnedCopy[], at: number): StackCounts {
  const finishes: FinishCounts = {};
  let complete = true;
  for (const copy of copies) {
    if (copy.finishKnown === false) {
      complete = false;
      continue;
    }
    const finish = finishOf(copy.variant);
    finishes[finish] = (finishes[finish] ?? 0) + 1;
  }
  return stackCounts(finishes, at, complete);
}

export function mergeStacks(previous: StackCounts | undefined, incoming: StackCounts) {
  let result = previous;
  for (const finish of FINISHES) {
    const next = incoming[finish],
      old = previous?.[finish];
    if (
      !next ||
      (old &&
        (old.at > next.at ||
          (!next.exact && old.quantity >= next.quantity) ||
          (old.at === next.at && old.quantity === next.quantity && old.exact === next.exact)))
    )
      continue;
    if (result === previous) result = { ...previous };
    result![finish] = next;
  }
  return result;
}

// Fusion outcomes identify individual copies. Never assign an unknown
// input finish to the output finish, or apply an output to all stacks.
export function fusionStacks(
  previous: StackCounts | undefined,
  at: number,
  incomplete: boolean,
  gained: (Variant | undefined)[],
  lost: (Variant | undefined)[],
) {
  const result: StackCounts = {};
  const unknownLosses = lost.filter((v) => !v).length;
  for (const finish of FINISHES) {
    const old = previous?.[finish];
    if (old && old.at > at) {
      result[finish] = old;
      continue;
    }
    const added = gained.filter((v) => v && finishOf(v) === finish).length;
    const removed = lost.filter((v) => v && finishOf(v) === finish).length;
    const exact =
      !!old?.exact &&
      !incomplete &&
      !unknownLosses &&
      !gained.includes(undefined) &&
      old.quantity >= removed;
    const quantity =
      added + (incomplete ? 0 : Math.max(0, (old?.quantity ?? 0) - removed - unknownLosses));
    if (quantity || exact) result[finish] = { at, quantity, exact };
  }
  return result;
}
