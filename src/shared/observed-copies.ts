import type { PricingCopy } from "./pricing-card";
import type { OpeningCard } from "./types";
import { finishOf } from "./sale-observations";

export interface ObservedOpening {
  at: number;
  cards: OpeningCard[];
}
export function openingCopy(
  target: PricingCopy & { entryIndex?: number; reveal?: boolean },
  batches: (ObservedOpening | undefined)[],
) {
  const matches = (card: OpeningCard) =>
    card.subjectId === target.subjectId &&
    card.finishKnown !== false &&
    target.variant &&
    finishOf(target.variant) === finishOf(card.variant);
  let index = target.entryIndex;
  if (!target.reveal && index !== undefined) {
    for (const batch of batches) {
      if (!batch?.cards.length) return;
      if (index < batch.cards.length) {
        const slot = batch.cards.filter((card) => card.slot === index);
        if (slot.length === 1 && matches(slot[0]))
          return { card: slot[0], at: batch.at };
        break;
      }
      index -= batch.cards.length;
    }
  }
  if (batches.some((batch) => !batch?.cards.length)) return;
  const entries = batches.flatMap((batch) =>
    batch!.cards.map((card) => ({ card, at: batch!.at })),
  );
  if (target.reveal && index !== undefined) {
    const ranks = ["Common", "Uncommon", "Rare", "Epic", "Legendary", "Mythic"];
    const rank = (c: OpeningCard) => (c.variant.fullArt ? 2 : +c.variant.veil);
    entries.sort(
      ({ card: a }, { card: b }) =>
        rank(a) - rank(b) ||
        ranks.indexOf(a.rarity) - ranks.indexOf(b.rarity) ||
        a.slot - b.slot,
    );
    const entry = entries[index];
    if (entry && matches(entry.card)) return entry;
  }
  const candidates = entries.filter((entry) => matches(entry.card));
  return candidates.length === 1 ? candidates[0] : undefined;
}
