import { historyContexts, overlayContext, contextKey } from "../kosmora/dom";
import { listingIsMine } from "../kosmora/card-ownership";
import type { CardContext, Settings } from "../shared/types";
import { policyInputs } from "../shared/policy-inputs";
import { HighlightPolicies, setCustomGlow, type Highlight } from "./highlight-glow";
import { affected, type PageChanges } from "./page-changes";

// A label or price can change beside the card, outside the highlight root.
function changedContainers(selector: string, changes?: PageChanges) {
  if (!changes || changes.full) return document.querySelectorAll(selector);
  const containers = new Set<Element>();
  for (const root of changes.roots) {
    const parent = root.closest(selector);
    if (parent) containers.add(parent);
    else for (const item of root.querySelectorAll(selector)) containers.add(item);
  }
  return containers;
}

export interface LocalEntry {
  local: true;
  root: HTMLElement;
  container: Element;
  context: CardContext;
  key: string;
  highlight: Highlight;
  visible: boolean;
  dirtyHighlight: boolean;
  highlightRevision?: number;
  highlightExpiry?: ReturnType<typeof setTimeout>;
}

// These locations can coexist with any regular overlay. Keep their lifetime
// separate so toggling one never schedules card discovery or badge requests.
export class LocalHighlights {
  settings?: Settings;
  readonly policies = new HighlightPolicies();
  private entries = new Map<HTMLElement, LocalEntry>();
  private observer?: IntersectionObserver;
  constructor(private paint: (entry: LocalEntry) => void) {}

  configure(settings: Settings) {
    this.settings = settings;
    if (this.policies.configure(settings, ["packHistory", "market"])) this.reset();
  }
  private remove(entry: LocalEntry) {
    this.observer?.unobserve(entry.root);
    clearTimeout(entry.highlightExpiry);
    setCustomGlow(entry.root);
    this.entries.delete(entry.root);
  }
  reset() {
    for (const entry of this.entries.values()) this.remove(entry);
    this.scan();
  }
  current(entry: LocalEntry) {
    return this.entries.get(entry.root) === entry && entry.root.isConnected;
  }
  refresh(ids?: ReadonlySet<string>, source?: "native" | "market") {
    for (const entry of this.entries.values()) {
      if (ids && !ids.has(entry.context.subjectId)) continue;
      if (source && !policyInputs(entry.context, entry.highlight.fields, false)[source]) continue;
      if (entry.visible) this.paint(entry);
      else entry.dirtyHighlight = true;
    }
  }
  scan(changes?: PageChanges) {
    if (!this.policies.size && !this.entries.size) return;
    const history = this.policies.get("packHistory");
    const market = /^\/market\/?$/.test(location.pathname) && this.policies.get("market");
    const seen = new Set<HTMLElement>();
    const check = (
      container: Element,
      root: HTMLElement | null,
      context: CardContext | null | undefined,
      highlight: Highlight,
    ) => {
      if (
        !root ||
        !context ||
        (context.variant.fullArt && this.settings?.disableCardOverlaysOnFullArts)
      )
        return;
      seen.add(root);
      const key = JSON.stringify([
        contextKey(context),
        context.name,
        context.rarity,
        context.isMine,
        root.getAttribute("href"),
      ]);
      const previous = this.entries.get(root);
      if (previous?.key === key && previous.container === container) return;
      if (previous) this.remove(previous);
      this.entries.set(root, {
        local: true,
        root,
        container,
        context,
        key,
        highlight,
        visible: false,
        dirtyHighlight: true,
      });
      this.observer ??= new IntersectionObserver((records) => {
        for (const record of records) {
          const entry = this.entries.get(record.target as HTMLElement);
          if (!entry) continue;
          entry.visible = record.isIntersecting;
          if (entry.visible && entry.dirtyHighlight) this.paint(entry);
        }
      });
      this.observer.observe(root);
    };
    if (history)
      for (const row of changedContainers("[data-kosmore-history-row]", changes)) {
        check(row, row.querySelector(".kmh-thumb"), historyContexts.get(row), history);
      }
    if (market)
      for (const tile of changedContainers(".mk-pr-tile", changes)) {
        const root = tile.querySelector<HTMLElement>(".kc-article, a.kc-link");
        const card = root && overlayContext(root);
        if (card) {
          if (market.fields.has("Card.IsMine")) card.isMine = listingIsMine(tile);
          check(tile, root, card, market);
        }
      }
    for (const entry of this.entries.values())
      if (
        !seen.has(entry.root) &&
        (!changes || affected(entry.container, changes) || !entry.root.isConnected)
      )
        this.remove(entry);
  }
}
