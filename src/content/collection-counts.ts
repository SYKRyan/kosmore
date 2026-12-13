import { isCollectionPage, ownedQuantityGrid, resolveCard } from "../kosmora/dom";
import type { GameClient } from "../kosmora/client";
import { CollectionPages, type GridCount, type FinishCounts } from "../shared/collection-ownership";
import { GRID_FILTERS } from "../shared/collection-entry-gate";
import { mergeStacks } from "../shared/finish-ownership";
import { finishOf } from "../shared/sale-observations";
import type { PageChanges } from "./page-changes";

// A grouped Collection row describes a finish. A trade picker, an individual
// copy and an album entry do not establish the player's whole collection.
export function collectionCounts(client: GameClient, refresh: (ids: Set<string>) => void) {
  const pages = new CollectionPages();
  const visible = new Map<string, GridCount>();
  const pending = new Map<string, GridCount>();
  let seen = new WeakMap<Element, { key: string; quantity: number; recorded: boolean }>();
  let discardBefore = -1,
    requested: string | undefined;
  document.addEventListener(GRID_FILTERS, (event) => {
    const query = (event as CustomEvent).detail;
    if (typeof query === "string" && !new URLSearchParams(query).has("sendable")) requested = query;
  });
  client.visibleOwnership = (id) => (isCollectionPage() ? visible.get(id) : undefined);

  function reset(discard = false) {
    discardBefore = Date.now();
    pages.clear();
    visible.clear();
    pending.clear();
    requested = undefined;
    seen = new WeakMap();
    if (discard) scan(undefined, true);
  }
  function receive(url: URL, raw: unknown, at: number) {
    if (!Number.isSafeInteger(at) || at <= discardBefore || at > Date.now()) return;
    if (!isCollectionPage()) {
      void client.cachePricingCollection(raw, false, at).catch(() => {});
      return;
    }
    if (at < pages.latestAt || (requested && requested !== url.search)) return;
    requested = undefined;
    const verified = client.canCacheCollection(at);
    const counts = pages.observe(url.href, raw, at, verified);
    const changed = new Set<string>();
    const first = !url.searchParams.has("cursor");
    if (first) {
      if (!client.displayAccount) for (const id of visible.keys()) changed.add(id);
      pending.clear();
      visible.clear();
    }
    // A cursor chain can span verification. Never promote an earlier page
    // into account storage without matching it against the current grid.
    const accepted: GridCount[] = [];
    for (const count of counts) {
      const { subject, minimum, exact, finishes, at } = count;
      const snapshot = { subject, minimum, exact, finishes, at, stacks: count.stacks };
      visible.set(subject, snapshot);
      if (client.canCacheCollection(at)) {
        accepted.push(count);
        pending.delete(subject);
      } else {
        pending.set(subject, snapshot);
        changed.add(subject);
      }
    }
    if (verified && counts.length)
      void client.cachePricingCollection(raw, false, at, false, accepted).catch(() => {});
    if (client.displayAccount) reconcile();
    else if (changed.size) refresh(changed);
  }

  function rendered(ids: Set<string>) {
    const totals = new Map<string, FinishCounts>();
    for (const node of document.querySelectorAll(".col-grid-select .kc-article")) {
      const card = resolveCard(node);
      if (!card || !ids.has(card.subjectId)) continue;
      const finishes = totals.get(card.subjectId) ?? {};
      const finish = finishOf(card.variant);
      finishes[finish] = (finishes[finish] ?? 0) + (card.displayedOwnedMinimum ?? 1);
      totals.set(card.subjectId, finishes);
    }
    return totals;
  }
  function reconcile() {
    if (!pending.size || !isCollectionPage() || !client.displayAccount) return;
    const now = Date.now();
    for (const [subject, count] of pending) if (now - count.at > 60000) pending.delete(subject);
    if (!pending.size) return;
    const confirmed: GridCount[] = [];
    for (const [subject, finishes] of rendered(new Set(pending.keys()))) {
      const count = pending.get(subject)!;
      if (
        !Object.entries(count.finishes).every(
          ([key, n]) => finishes[key as keyof FinishCounts] === n,
        ) ||
        count.minimum !== Object.values(finishes).reduce((sum, n) => sum + n, 0)
      )
        continue;
      pending.delete(subject);
      confirmed.push(count);
    }
    if (confirmed.length)
      void client
        .cachePricingCollection({ items: [] }, false, Date.now(), true, confirmed)
        .catch(() => {});
  }
  function scan(changes?: PageChanges, discard = false) {
    const grid = ownedQuantityGrid();
    if (!grid) return;
    const own = isCollectionPage();
    const items = [];
    const updates = new Map<string, GridCount>();
    const at = Date.now();
    const roots = changes && !changes.full ? changes.roots : [document];
    const nodes = new Set<Element>();
    for (const root of roots) {
      const enclosing = root instanceof Element ? root.closest(grid + " .kc-article") : null;
      if (enclosing) nodes.add(enclosing);
      else
        for (const node of root.querySelectorAll(
          grid + " .kc-article" + (own ? "" : " .chip-count"),
        ))
          nodes.add(own ? node : node.closest(".kc-article")!);
    }
    for (const node of nodes) {
      const previous = seen.get(node);
      if (!own && !node.querySelector(".chip-count")) continue;
      const card = resolveCard(node);
      if (!card || (!card.displayedOwnedMinimum && node.querySelector(".chip-count"))) continue;
      const finish = finishOf(card.variant);
      const key = [card.subjectId, card.copyId, finish].join(":");
      const quantity = card.displayedOwnedMinimum ?? 1;
      if (
        previous?.key === key &&
        previous.quantity === quantity &&
        (previous.recorded || !client.displayAccount) &&
        !discard
      )
        continue;
      seen.set(node, { key, quantity, recorded: discard || !!client.displayAccount });
      if (discard || (own && requested)) continue;
      if (own) {
        // CopiesBadge renders only for quantity > 1. Only the player's
        // Collection grid has this implicit one, never a picker or album.
        const subject = card.subjectId;
        const current = visible.get(subject)?.stacks[finish];
        if (current?.quantity === quantity) continue;
        const update: GridCount = updates.get(subject) ?? {
          subject,
          at,
          minimum: 0,
          exact: false,
          finishes: {},
          stacks: {},
        };
        update.finishes[finish] = quantity;
        update.stacks[finish] = { quantity, at, exact: true };
        update.minimum = Object.values(update.finishes).reduce((sum, n) => sum + n, 0);
        updates.set(subject, update);
      }
      if (!card.displayedOwnedMinimum || !client.displayAccount) continue;
      items.push({
        card: {
          subjectId: card.subjectId,
          name: card.name,
          rarity: card.rarity,
          fullArt: card.variant.fullArt,
        },
        copy: card.copyId,
        veil: card.variant.veil,
        numberOne: card.numberOne,
        quantity,
      });
    }
    if (discard) return;
    const account = client.displayAccount?.key;
    if (own && updates.size) {
      for (const [subject, update] of updates) {
        const stacks = mergeStacks(visible.get(subject)?.stacks, update.stacks) ?? update.stacks;
        visible.set(subject, { ...update, stacks });
        if (!account) pending.set(subject, update);
        else pending.delete(subject);
      }
      if (account)
        void client
          .cachePricingCollection({ items }, false, at, true, [...updates.values()])
          .catch(() => {});
      else refresh(new Set(updates.keys()));
    } else if (items.length) {
      void client.cachePricingCollection({ items }, false, at, true).catch(() => {});
    }
    if (
      pending.size &&
      account &&
      (!changes ||
        changes.full ||
        roots.some(
          (root) => (root instanceof Element && root.closest(grid)) || root.querySelector(grid),
        ))
    )
      reconcile();
  }
  return {
    receive,
    scan,
    reset,
    verified() {
      scan();
    },
  };
}
