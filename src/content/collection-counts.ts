import { ownedQuantityGrid, resolveCard } from "../kosmora/dom";
import type { GameClient } from "../kosmora/client";
import type { PageChanges } from "./page-changes";

// The game can restore a grid without making a collection request. Capture the
// same grouped quantities from its native chips, once per displayed value.
export function collectionCounts(client: GameClient) {
  const seen = new WeakMap<Element, string>();
  return (changes?: PageChanges, discard = false) => {
    const grid = ownedQuantityGrid();
    if (!grid || (!discard && !client.displayAccount)) return;
    const selector = grid + " .kc-article .chip-count";
    const items = [];
    for (const root of changes && !changes.full ? changes.roots : [document]) {
      const enclosing = root instanceof Element ? root.closest(".kc-article") : null;
      for (const chip of (enclosing ?? root).querySelectorAll(selector)) {
        const card = resolveCard(chip);
        if (!card?.displayedOwnedMinimum) continue;
        const signature = [card.subjectId, card.copyId, card.variant.veil, card.variant.fullArt, card.displayedOwnedMinimum].join(":");
        if (seen.get(chip) === signature) continue;
        seen.set(chip, signature);
        if (!discard) items.push({
          card: { subjectId: card.subjectId, name: card.name, rarity: card.rarity, fullArt: card.variant.fullArt },
          copy: card.copyId, veil: card.variant.veil, numberOne: card.numberOne, quantity: card.displayedOwnedMinimum,
        });
      }
    }
    if (items.length) void client.cachePricingCollection({ items }, false, Date.now(), true).catch(() => {});
  };
}
