import {
  HOST_ID,
  FRIEND_TOOLTIP_ID,
  OVERLAY_ATTR,
  isCardGridPage,
  isCollectionPage,
} from "../kosmora/dom";
import { FRIEND_REMINDERS_ID } from "../kosmora/social";
import { PACK_SUMMARY_STATUS_ATTR } from "./pack-summary-status";
import { REVIEW_STATUS } from "./fusion-review-status";

const OWN_UI = `[data-kosmore-focus],[data-kosmore-card-actions],[data-kosmore-views],.kmv-dialog,#${HOST_ID},#${FRIEND_TOOLTIP_ID},#${FRIEND_REMINDERS_ID},[${OVERLAY_ATTR}],[${PACK_SUMMARY_STATUS_ATTR}],[${REVIEW_STATUS}],[data-kosmore-remaining-packs],[data-kosmore-tooltip-buttons],[data-kosmore-sales-overlay],[data-kosmore-sales-warning],[data-kosmore-price-source],[data-kosmore-profile],[data-kosmore-fusion-family],[data-kosmore-trade]`;
export interface PageChanges {
  roots: Element[];
  full: boolean;
}
const listeners = new Set<(changes: PageChanges) => void>();
let observer: MutationObserver | undefined;
let frame = 0;
let previousUrl = "";
const dirty = new Set<Element>();

function outerRoots(roots: Set<Element>) {
  return [...roots].filter((root) => {
    if (!root.isConnected) return false;
    for (let parent = root.parentElement; parent; parent = parent.parentElement)
      if (roots.has(parent)) return false;
    return true;
  });
}

function own(node: Node) {
  return node instanceof Element && node.matches(OWN_UI);
}
/** One observer and one frame callback for the extension's page features. */
export function observePage(listener: (changes: PageChanges) => void) {
  listeners.add(listener);
  if (!observer) {
    previousUrl = location.href;
    observer = new MutationObserver((records) => {
      for (const record of records) {
        const target =
          record.target instanceof Element ? record.target : record.target.parentElement;
        if (!target || target.closest(OWN_UI)) continue;
        const nodes = [...record.addedNodes, ...record.removedNodes];
        // Our own overlay insertion/removal must not schedule another page scan.
        // An externally removed host still needs to be restored.
        if (
          record.type === "childList" &&
          nodes.length &&
          nodes.every(own) &&
          !record.removedNodes.length
        )
          continue;
        const added = [...record.addedNodes].filter(
          (node): node is Element => node instanceof Element && !own(node),
        );
        if (
          record.type === "childList" &&
          added.length &&
          !target.closest(".kc-article,.ko-summary,.ko-card,.ko-viewer-sheet")
        ) {
          for (const node of added) dirty.add(node);
        } else dirty.add(target);
      }
      if (!dirty.size || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const roots = outerRoots(dirty);
        dirty.clear();
        const changes = {
          roots,
          full: location.href !== previousUrl,
        };
        previousUrl = location.href;
        for (const notify of listeners) notify(changes);
      });
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [
        "class",
        "href",
        "src",
        "hidden",
        "aria-hidden",
        "aria-label",
        "aria-checked",
        "aria-busy",
        "aria-pressed",
        "inert",
        "style",
        "open",
        "disabled",
        "readonly",
        "aria-readonly",
        "data-ended",
        "data-instance-id",
      ],
    });
  }
  return () => listeners.delete(listener);
}

export function affected(root: Element, changes: PageChanges) {
  if (changes.full || !root.isConnected) return true;
  if (changes.roots.length > 8) {
    let index = changedElements.get(changes);
    if (!index) {
      const roots = new Set(changes.roots),
        ancestors = new Set<Element>();
      for (const element of roots)
        for (let p = element.parentElement; p && !ancestors.has(p); p = p.parentElement)
          ancestors.add(p);
      index = { roots, ancestors };
      changedElements.set(changes, index);
    }
    if (index.ancestors.has(root)) return true;
    for (let p: Element | null = root; p; p = p.parentElement) if (index.roots.has(p)) return true;
    return false;
  }
  return changes.roots.some((changed) => changed.contains(root) || root.contains(changed));
}

const changedElements = new WeakMap<
  PageChanges,
  { roots: Set<Element>; ancestors: Set<Element> }
>();

/** Run large grid scans in short slices. Merge changes arriving during a scan. */
export class CardGridScan {
  private frame = 0;
  private work?: Generator<void>;
  private pending?: Set<Element>;
  private href = "";

  constructor(private scan: (changes?: PageChanges) => Generator<void>) {}

  run(changes?: PageChanges) {
    if (!changes || changes.full || this.href !== location.href) {
      this.href = location.href;
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.work = undefined;
      this.pending = undefined;
      changes = undefined;
    }
    if (!isCardGridPage()) {
      for (const _ of this.scan(changes)) {
        /* Small surfaces finish immediately. */
      }
      return;
    }
    if (this.work && changes) {
      this.pending ??= new Set();
      for (const root of changes.roots) this.pending.add(root);
      return;
    }
    this.work = this.scan(changes);
    // Collection discovery can wait a frame so a newly inserted native grid paints first.
    if (isCollectionPage()) this.frame = requestAnimationFrame(this.step);
    else this.step();
  }

  private step = () => {
    this.frame = 0;
    if (this.href !== location.href) return this.run();
    const end = performance.now() + 4;
    while (this.work && performance.now() < end) {
      if (this.work.next().done) {
        this.work = undefined;
        if (this.pending) {
          this.work = this.scan({ roots: outerRoots(this.pending), full: false });
          this.pending = undefined;
        }
      }
    }
    if (this.work) this.frame = requestAnimationFrame(this.step);
  };
}
