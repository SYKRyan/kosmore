import { CardActions } from "./card-actions";
import type { RelistOptions } from "./relist";
import { effectiveLayout, layoutReads, positions, type Badge } from "../shared/card-layout";
import { markPrice, measureRecovery, nextPriceCheck, PriceDeadline } from "./price-status";
import { measure } from "../shared/diagnostics";
import {
  cardOverlayCandidates,
  overlayContext,
  cardOverlaysAllowed,
  contextKey,
  isFusionPage,
  inFusionReview,
  FUSION_REVIEW_GRID,
  isCardGridPage,
  isCollectionPage,
  OVERLAY_ATTR,
  resolveCard,
} from "../kosmora/dom";
import { ApiError } from "../kosmora/client";
import { settingMicros } from "../shared/sales-prices";
import { copyMarket, marketHistory } from "../shared/market-selection";
import type { CardContext, KosmoraClient, Settings } from "../shared/types";
import { settingsForPage } from "../shared/page-settings";
import {
  CardSignalProvider,
  signalProfile,
  type OverlaySettings,
  timedSignals,
  cachedSaleSignals,
  overlaySalePrice,
  sameOverlaySignals,
  type CardSignals,
} from "./card-signals";
import { SIGNAL_BADGE_CSS, signalBadges } from "./signal-badges";
import { auctionIcon } from "./icons";
import { isolateMarketControl } from "./market-links";
import { el } from "./ui";
import { observePage, affected, CardGridScan, type PageChanges } from "./page-changes";
import { packSummaryStatus } from "./pack-summary-status";
import { CollectionLookAhead } from "./collection-look-ahead";
import { FusionReviewStatus } from "./fusion-review-status";
import { latestSale } from "../shared/last-sale";
import { customGlow, setCustomGlow, HighlightPolicies, type Highlight } from "./highlight-glow";
import { LocalHighlights, type LocalEntry } from "./local-highlights";
import { displayedOwnership } from "../kosmora/card-ownership";
import { runPolicy } from "../shared/pricing-evaluator";
import { policyInputs } from "../shared/policy-inputs";
import { pricingValues } from "../shared/pricing-card";

export function highlightLocation(settings?: Settings, path = location.pathname) {
  if (!settings?.cardOverlaysEnabled || !settings.showCustomHighlights) return;
  if (path === "/packs/open" && settings.packOpeningsEnabled && settings.packShowHighlights)
    return "pack";
  if (/^\/collection\/?$/.test(path) && settings.collectionShowHighlights) return "collection";
  if (/^\/albums(?:\/[^/]+)?\/?$/.test(path) && settings.albumsShowHighlights) return "albums";
  if (
    isFusionPage(path) &&
    settings.fusionSettingsEnabled &&
    (settings.fusionPreviewShowHighlights || settings.fusionResultsShowHighlights)
  )
    return "fusion";
}

function fusionHighlightLocation(root: HTMLElement) {
  if (
    root.closest('.fu-result,.fh-grid,[data-testid="fusion-haul"],[aria-label="Fusion results" i]')
  )
    return "fusionResults";
  if (root.closest(`${FUSION_REVIEW_GRID},.mf-peek,.fu-slots`)) return "fusionPreview";
}
interface OverlayPosition {
  element: HTMLElement;
  value: string;
  priority: string;
}
interface Entry {
  root: HTMLElement;
  context: CardContext;
  key: string;
  visible: boolean;
  cachePriority?: "checking" | "fresh";
  previewOnly: boolean;
  highlight?: Highlight;
  local?: false;
  highlightRevision?: number;
  refreshAt?: number;
  auctionTimer?: ReturnType<typeof setTimeout>;
  skipHighlight?: boolean;
  dirtyHighlight?: boolean;
  highlightExpiry?: ReturnType<typeof setTimeout>;
  done: boolean;
  hasRenderedResult?: boolean;
  reviewPrepainted?: boolean;
  reviewNearby?: boolean;
  reviewObserver?: IntersectionObserver;
  request?: AbortController;
  signals?: CardSignals;
  host?: HTMLElement;
  positioned?: OverlayPosition;
  saleLabel?: HTMLElement;
}
const FUSION_WARNING = "data-kosmore-fusion-price-warning";
const PACK_WARNING = "data-kosmore-pack-price-warning";
const COLLECTION_WARNING = "data-kosmore-collection-price-warning";
const ALBUMS_WARNING = "data-kosmore-albums-price-warning";
const OMIT_MYTHIC_KEY = {
  [FUSION_WARNING]: undefined,
  [PACK_WARNING]: "packWarningOmitMythic",
  [COLLECTION_WARNING]: "collectionWarningOmitMythic",
  [ALBUMS_WARNING]: "albumsWarningOmitMythic",
} as const;

export function priceWarningForPage(settings?: Settings, pathname = location.pathname) {
  if (!settings?.showPriceWarning || !settings.cardOverlaysEnabled) return;
  if (isFusionPage(pathname) && settings.fusionSettingsEnabled && settings.fusionShowPriceWarning)
    return FUSION_WARNING;
  if (pathname === "/packs/open" && settings.packOpeningsEnabled && settings.packShowPriceWarning)
    return PACK_WARNING;
  if (/^\/collection\/?$/.test(pathname) && settings.collectionShowPriceWarning)
    return COLLECTION_WARNING;
  if (/^\/albums(?:\/[^/]+)?\/?$/.test(pathname) && settings.albumsShowPriceWarning)
    return ALBUMS_WARNING;
}
// Rebuild derived preferences only when the page, active view or settings change.
// Card work only supplies signals and picks the appropriate read profile.
export function overlaySnapshot(input: Settings, path: string) {
  const settings = layoutReads(input);
  const page = settingsForPage(settings, path);
  const layout = effectiveLayout(settings);
  const kinds = positions.flatMap((c) => layout.corners[c]);
  const attachedBids = settings.showAuctionBidCounts && !kinds.includes("bidCount");
  const badgeSettings = new Map<Badge, Parameters<typeof signalBadges>[1]>();
  for (const b of kinds) {
    badgeSettings.set(b, {
      cardOverlaysEnabled: settings.cardOverlaysEnabled,
      showOnSaleOverlay: false,
      showAuctionBidCounts: attachedBids,
      showActiveAuctionsOverlay: b === "lowestListed" || b === "auctionIcon",
      showLowestListingPriceOverlay: b === "lowestListed",
      showSaleHistoryOverlay: b === "lastSale" || b === "median" || b === "historyIcon",
      showLastSalePriceOverlay: b !== "historyIcon",
      useMedianOverlayPrice: b === "median",
      showQuestOverlay: b === "quest",
      showFriendInterestOverlay: b === "friends",
    });
  }
  const warningReads = (preview: boolean) => ({
    cardOverlaysEnabled: true,
    showSaleHistoryOverlay: true,
    showLastSalePriceOverlay: true,
    showLowestListingPriceOverlay: settings.showLowestListingPriceOverlay,
    showAuctionBidCounts: settings.showAuctionBidCounts,
    showOnSaleOverlay: !preview && settings.cardOverlaysEnabled && settings.showOnSaleOverlay,
    showActiveAuctionsOverlay:
      !preview && settings.cardOverlaysEnabled && settings.showActiveAuctionsOverlay,
    showFriendInterestOverlay:
      !preview && settings.cardOverlaysEnabled && settings.showFriendInterestOverlay,
    showQuestOverlay: !preview && settings.cardOverlaysEnabled && settings.showQuestOverlay,
  });
  const profiles = (input: OverlaySettings) => ({
    visible: signalProfile(input),
    offscreen: signalProfile({
      ...input,
      showOnSaleOverlay: false,
      showFriendInterestOverlay: false,
    }),
  });
  const header = {
    cardOverlaysEnabled: page.cardOverlaysEnabled,
    showOnSaleOverlay: false,
    showSaleHistoryOverlay: false,
    showLastSalePriceOverlay: false,
    showActiveAuctionsOverlay: false,
    showLowestListingPriceOverlay: false,
    showFriendInterestOverlay: input.showFriendInterestOverlay,
    showQuestOverlay: input.showQuestOverlay,
  };
  return {
    settings,
    layout,
    badgeSettings,
    reads: profiles(settings),
    header: signalProfile(header),
    fullArtHeader: page.disableCardOverlaysOnFullArts
      ? signalProfile({ ...header, cardOverlaysEnabled: false })
      : signalProfile(header),
    indicators: page.cardOverlaysEnabled && kinds.length > 0,
    warning: priceWarningForPage(settings, path),
    highlight: highlightLocation(settings, path),
    warningReads: profiles(warningReads(false)),
    previewReads: profiles(warningReads(true)),
    stagedPrices:
      (settings.showSaleHistoryOverlay && settings.showLastSalePriceOverlay) ||
      (settings.showActiveAuctionsOverlay && settings.showLowestListingPriceOverlay),
  } as const;
}
const OFFSCREEN_PAUSE_MS = 50;
const HOST_STYLE = `
:host{all:initial;position:absolute;inset:6px;container-type:inline-size;z-index:20;pointer-events:none;user-select:none;font:600 10px/1 system-ui,sans-serif}
`;
const SALE_STYLE = `
.on-sale{box-sizing:border-box;display:flex;align-items:center;justify-content:center;flex-shrink:0;height:22px;margin-right:auto;padding:0 6px;border-radius:5px;background:#000;border:1px solid #fff;box-shadow:0 1px 5px #0009;color:#fff;white-space:nowrap}
button.on-sale{font:inherit;pointer-events:auto;cursor:pointer}button.on-sale:focus-visible{outline:2px solid #e7cb84;outline-offset:2px}
`;
const SALE_STATUS_STYLE = `
.on-sale[data-state]{position:relative;border-color:transparent;color:white}
.on-sale[data-state]::after{content:"";position:absolute;inset:-1px;border:2px solid #57ed8c;border-radius:inherit;pointer-events:none}
.on-sale[data-state="undercut"]::after{border-color:#ff626b}
.on-sale[data-state="bid"]{background:#145834;gap:3px}
.on-sale[data-state="bid"] svg text{fill:#145834}
@media (prefers-reduced-motion:no-preference){
  .on-sale[data-pulse]::after{animation:kosmore-sale-pulse 2.4s ease-in-out infinite}
  .on-sale[data-state="undercut"][data-pulse]::after{animation-duration:1.92s}
}
@keyframes kosmore-sale-pulse{0%,100%{opacity:1}50%{opacity:.32}}
`;
const STYLE = `
${HOST_STYLE}
${SALE_STYLE}
${SALE_STATUS_STYLE}
.corner{display:flex;flex-wrap:wrap;gap:3px;align-items:center;min-width:0;max-width:100%}
.corner:not(.right){margin-right:auto}.corner.right{margin-left:auto;justify-content:flex-end}
.corner .on-sale{margin:0}
.corner .signal-badge.bid-count{width:auto;border-radius:6px;padding:0 4px;gap:3px}
[data-badge]:focus-visible{outline:2px solid #f4d68c}
.top-row,.bottom-row{position:absolute;left:0;right:0;display:flex;align-items:center;gap:4px;min-width:0}
.top-row{top:0;justify-content:flex-end;align-items:flex-start}.bottom-row{bottom:0;justify-content:flex-end}
.icons{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:4px;min-width:0;max-width:100%;margin-left:auto}
.signal-badge{box-sizing:border-box;display:flex;align-items:center;justify-content:center;flex-shrink:0;width:22px;height:22px;border-radius:50%;background:#171027ed;border:1px solid #b6955a;box-shadow:0 1px 5px #0009;color:#f4d68c}
.signal-badge.with-price{flex-shrink:1;width:auto;min-width:22px;max-width:100%;border-radius:6px;padding:0 5px;gap:2px}
.badge-price{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
${SIGNAL_BADGE_CSS}
.market-link{pointer-events:auto;cursor:pointer;text-decoration:none}.market-link:hover{filter:brightness(1.2)}.market-link:focus-visible{outline:2px solid #e7cb84;outline-offset:2px}
svg{display:block;flex-shrink:0}
@container (max-width:150px){.on-sale{font-size:9px;padding:0 4px}.bottom-row{gap:3px}.signal-badge.with-price{padding:0 4px;gap:1.5px;font-size:9px}}
`;
function positionOverlay(element: HTMLElement): OverlayPosition | undefined {
  if (getComputedStyle(element).position !== "static") return;
  const { style } = element;
  const previous = {
    element,
    value: style.getPropertyValue("position"),
    priority: style.getPropertyPriority("position"),
  };
  style.setProperty("position", "relative");
  return previous;
}

function restorePosition(previous?: OverlayPosition) {
  if (!previous) return;
  const { element, value, priority } = previous;
  const { style } = element;
  if (style.position !== "relative" || style.getPropertyPriority("position")) return;
  if (value) style.setProperty("position", value, priority);
  else style.removeProperty("position");
}
export class CardOverlays {
  private provider: CardSignalProvider;
  private snapshot?: ReturnType<typeof overlaySnapshot>;
  private get settings() {
    return this.snapshot?.settings;
  }
  private highlights = new HighlightPolicies();
  private local: LocalHighlights;
  private warningThresholds = {
    [FUSION_WARNING]: 0n,
    [PACK_WARNING]: 0n,
    [COLLECTION_WARNING]: 0n,
    [ALBUMS_WARNING]: 0n,
  };
  private entries = new Map<HTMLElement, Entry>();
  private queue = new Set<Entry>();
  private intersection: IntersectionObserver;
  private lookAhead = new CollectionLookAhead(
    () => this.collectionNeedsDetails(),
    () => this.entries.keys(),
    (root) => this.entries.get(root)?.context.subjectId,
    (ids) => {
      void this.client.collectionCards?.(ids, true);
    },
  );
  private running = 0;
  private friendCardsNeeded = false;
  private auctionNavigation?: AbortController;
  private offscreenTimer?: ReturnType<typeof setTimeout>;
  private scheduled = false;
  private scanner = new CardGridScan((changes) => this.scan(changes));
  private refreshTimer?: ReturnType<typeof setInterval>;
  private generation = 0;
  private notBefore = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private summaryStatus?: ReturnType<typeof packSummaryStatus>;
  private reviewStatus = new FusionReviewStatus();
  private reviewScope = new AbortController();
  private reviewUrl = "";
  private preparing = new Set<string>();
  private visibleReview = new Set<Entry>();
  private reviewPaint = new Set<Entry>();
  private reviewObservers = new WeakMap<Element, IntersectionObserver>();
  private reviewStyles?: CSSStyleSheet;
  private reviewPainter = new CardGridScan(() => this.paintReviewQueue());
  private paintingReview = false;
  private reviewStatusFrame = 0;
  private updateReviewStatus() {
    if (this.reviewStatusFrame) return;
    this.reviewStatusFrame = requestAnimationFrame(() => {
      this.reviewStatusFrame = 0;
      this.reviewStatus.update(
        this.enabled() &&
          isFusionPage() &&
          this.reviewUrl === location.href &&
          (this.preparing.size > 0 ||
            (this.notBefore !== Infinity &&
              [...this.visibleReview].some((entry) => !entry.done && !entry.hasRenderedResult))),
      );
    });
  }
  private resetReview() {
    this.reviewScope.abort();
    this.reviewScope = new AbortController();
    this.preparing.clear();
    this.visibleReview.clear();
    this.reviewPaint.clear();
    this.reviewStatus.update(false);
    this.reviewUrl = isFusionPage() ? location.href : "";
  }
  reviewRouteChanged() {
    if (this.reviewUrl !== (isFusionPage() ? location.href : "")) this.resetReview();
  }
  prepareFusion(ids: string[]) {
    if (!isFusionPage() || !this.enabled() || !this.client.prepareReviewCards) {
      void this.client.observeCardIds?.(ids, true);
      return;
    }
    if (this.reviewUrl !== location.href) this.resetReview();
    const signal = this.reviewScope.signal;
    const needed = [...new Set(ids)].filter(
      (id) => !this.preparing.has(id) && !this.client.peekReviewCard?.(id),
    );
    for (let start = 0; start < needed.length; start += 100) {
      const batch = needed.slice(start, start + 100);
      for (const id of batch) this.preparing.add(id);
      const prepare = async () => {
        await this.client.prepareReviewCards!(batch, signal).catch(() => {});
        if (signal.aborted) return;
        this.paintVisibleReview(batch);
        const misses = batch.filter((id) => !this.client.peekReviewCard?.(id));
        if (!misses.length) return;
        await this.client.observeCardIds?.(misses, true);
        if (signal.aborted) return;
        await this.client.prepareReviewCards!(misses, signal);
        if (!signal.aborted) this.paintVisibleReview(misses);
      };
      void prepare()
        .catch(() => {})
        .finally(() => {
          if (signal.aborted) return;
          for (const id of batch) this.preparing.delete(id);
          this.updateReviewStatus();
        });
    }
    if (needed.length) this.updateReviewStatus();
  }
  private paintVisibleReview(ids: string[]) {
    const ready = new Set(ids);
    for (const entry of this.visibleReview)
      if (!entry.done && ready.has(entry.context.subjectId)) this.reviewPaint.add(entry);
    this.startReviewPaint();
  }
  private startReviewPaint() {
    if (this.paintingReview || !this.reviewPaint.size) return;
    this.paintingReview = true;
    this.reviewPainter.run();
  }
  private *paintReviewQueue() {
    for (const entry of this.reviewPaint) {
      this.reviewPaint.delete(entry);
      if (
        (entry.visible || entry.reviewNearby) &&
        !entry.done &&
        this.current(entry, this.generation)
      )
        this.prepaint(entry);
      yield;
    }
    this.paintingReview = false;
    this.updateReviewStatus();
  }
  private prepaint(entry: Entry) {
    const settings = this.settings!;
    const id = entry.context.subjectId,
      finish = copyMarket(entry.context);
    const card = this.client.peekReviewCard?.(id);
    const prices =
      this.warningForEntry(entry) ||
      (settings.showSaleHistoryOverlay && settings.showLastSalePriceOverlay);
    if (!card) {
      const sale = prices && cachedSaleSignals(this.client.peekHistory?.(id, finish));
      const listing =
        settings.showActiveAuctionsOverlay &&
        (settings.showLowestListingPriceOverlay || settings.showAuctionBidCounts)
          ? this.client.peekAuction?.(id, finish)
          : undefined;
      const cachedListing = listing?.value.lowestListing && Date.now() - listing.until < 86_400_000;
      if (sale || cachedListing) {
        this.render(entry, {
          onSale: false,
          quest: false,
          interestedFriends: 0,
          activeAuctions: false,
          saleHistory: false,
          ...entry.signals,
          ...sale,
          ...(cachedListing && {
            activeAuctions: true,
            lowestListing: listing.value.lowestListing,
            auctionFetchedAt: listing.fetchedAt,
            staleListingPrice: listing.stale,
          }),
        });
        entry.reviewPrepainted = true;
      }
      return;
    }
    const history = this.client.peekHistory?.(id, finish)?.value ?? marketHistory(finish, card);
    const auction = settings.showActiveAuctionsOverlay
      ? this.client.peekAuction?.(id, finish)
      : undefined;
    this.render(entry, {
      ...entry.signals,
      onSale: false,
      interestedFriends: entry.signals?.interestedFriends ?? 0,
      quest: settings.showQuestOverlay && card.quests.length > 0,
      saleHistory:
        !!(prices || settings.showSaleHistoryOverlay) &&
        !!history &&
        (history.count > 0 || !!history.lastSale),
      lastSale: prices && history ? latestSale(history) : undefined,
      medianPrice: prices ? (history?.median ?? undefined) : undefined,
      activeAuctions: !!auction?.value.count,
      lowestListing:
        auction && (settings.showLowestListingPriceOverlay || settings.showAuctionBidCounts)
          ? auction.value.lowestListing
          : undefined,
      auctionFetchedAt: auction?.fetchedAt,
      marketName: card.name,
      staleLastSale: false,
      staleListingPrice: false,
    });
    entry.reviewPrepainted = true;
    entry.hasRenderedResult =
      !settings.showFriendInterestOverlay &&
      (!settings.showOnSaleOverlay || this.client.saleStatus?.(id, finish) !== undefined);
  }
  private observeReview(entry: Entry, grid: Element) {
    let observer = this.reviewObservers.get(grid);
    if (!observer) {
      let scrollport: Element | null = grid;
      while (scrollport && !/(auto|scroll|overlay)/.test(getComputedStyle(scrollport).overflowY))
        scrollport = scrollport.parentElement;
      observer = new IntersectionObserver(
        (records) => {
          for (const record of records) {
            const target = this.entries.get(record.target as HTMLElement);
            if (!target) continue;
            target.reviewNearby = record.isIntersecting;
            if (target.reviewNearby && !target.reviewPrepainted && !target.done)
              this.reviewPaint.add(target);
          }
          this.startReviewPaint();
        },
        { root: scrollport, rootMargin: "100% 0px" },
      );
      this.reviewObservers.set(grid, observer);
    }
    entry.reviewObserver = observer;
    observer.observe(entry.root);
  }
  get showingActions() {
    return this.actions.active;
  }
  constructor(
    private client: KosmoraClient,
    private openHistory?: () => void,
    relist?: (options: RelistOptions) => void,
  ) {
    this.actions = new CardActions(client, relist);
    // Cache-only highlights never enter the badge queue or grid prefetch path.
    this.local = new LocalHighlights((entry) => void this.paintHighlight(entry));
    this.provider = new CardSignalProvider(client, () => {
      if (this.friendCardsNeeded) return;
      const alreadyBatching = this.collectionNeedsDetails();
      this.friendCardsNeeded = true;
      if (!alreadyBatching && this.collectionNeedsDetails() && !document.hidden)
        this.prepareVisible(
          [...this.entries.values()].filter((entry) => entry.visible && !entry.done),
        );
    });
    this.intersection = new IntersectionObserver(
      (records) => {
        const collection = isCollectionPage();
        const visible: Entry[] = [];
        const reviewIds: string[] = [];
        for (const record of records) {
          const entry = this.entries.get(record.target as HTMLElement);
          if (!entry) continue;
          const review = inFusionReview(entry.root);
          entry.visible =
            record.isIntersecting &&
            ((!collection && !review) ||
              record.intersectionRect.width * record.intersectionRect.height > 0);
          if (entry.visible && entry.done) {
            if (entry.dirtyHighlight) void this.paintHighlight(entry);
            if (entry.signals) this.render(entry, entry.signals);
            this.deadline.schedule(this.timing(entry)?.until ?? Infinity);
            this.scheduleExpiration(entry);
            if ((entry.refreshAt ?? Infinity) <= Date.now()) {
              entry.done = false;
              entry.skipHighlight = true;
              this.provider.invalidateCards(new Set([entry.context.subjectId]));
            }
          }
          if (review) {
            if (entry.visible) {
              this.visibleReview.add(entry);
              if (!entry.done && !this.client.peekReviewCard?.(entry.context.subjectId))
                reviewIds.push(entry.context.subjectId);
              else if (!entry.done && !entry.reviewPrepainted) this.reviewPaint.add(entry);
            } else this.visibleReview.delete(entry);
          }
          if (collection && entry.visible && !entry.done && entry.root.isConnected) {
            visible.push(entry);
            if (this.settings?.showOnSaleOverlay) this.renderSaleStatus(entry);
          }
          this.updatePulse(entry);
          if (this.shouldLoad(entry) && !entry.done) this.queue.add(entry);
          // A dispatched Services read continues in the worker. Let it settle
          // into this entry's cache if the user scrolls past it.
          else this.queue.delete(entry);
        }
        if (!document.hidden && this.collectionNeedsDetails()) this.prepareVisible(visible);
        this.startReviewPaint();
        if (reviewIds.length && !document.hidden) this.prepareFusion(reviewIds);
        if (isFusionPage()) this.updateReviewStatus();
        this.pump();
        this.updateSummaryStatus();
      },
      { threshold: [0, 0.0001] },
    );
  }
  private prepareVisible(visible: Entry[]) {
    if (!this.client.collectionCards) return;
    const ids = [...new Set(visible.map((entry) => entry.context.subjectId))];
    for (const entry of visible) entry.cachePriority = "checking";
    // The local cache read returns before the network batch. Give fresh badges
    // a rendering slot even when other visible cards are cold.
    for (let start = 0; start < ids.length; start += 100) {
      const batch = new Set(ids.slice(start, start + 100));
      void this.client.collectionCards([...batch], false).then((freshIds) => {
        const fresh = new Set(freshIds);
        for (const entry of visible) {
          if (batch.has(entry.context.subjectId))
            entry.cachePriority = fresh.has(entry.context.subjectId) ? "fresh" : undefined;
        }
        this.pump();
      });
    }
  }
  start() {
    this.lookAhead.start();
    const style = el("style");
    const warnedCard = `:is([${FUSION_WARNING}], [${PACK_WARNING}], [${COLLECTION_WARNING}], [${ALBUMS_WARNING}], [${customGlow}])`;
    const warnedNewFrame = `.ko-new-box.ko-new-on:not(.ko-new-star):has(${warnedCard})`;
    const warningRed = "var(--kosmore-glow, #ff454f)";
    style.textContent = `${warnedCard} {
      outline: 3px solid ${warningRed} !important;
      outline-offset: 2px;
      box-shadow: 0 0 8px 3px var(--kosmore-near, #ff334bb3), 0 0 18px 4px var(--kosmore-far, #f3233f66) !important;
    }
    ${warnedNewFrame}::after {
      border-color: ${warningRed};
      --ring: 0 0 8px 3px var(--kosmore-near, #ff334bb3), inset 0 0 14px var(--kosmore-inner, #ff454f4d);
    }
    ${warnedNewFrame} + .ko-new-caption:not(.ko-new-off, .ko-new-disc) {
      color: ${warningRed};
      text-shadow: 0 0 10px var(--kosmore-near, #ff454fb3), 0 1px 2px #000c;
    }`;
    document.head.append(style);
    observePage((changes) => {
      this.local.scan(changes);
      this.reviewRouteChanged();
      if (this.preparing.size || this.visibleReview.size) this.updateReviewStatus();
      if (
        this.enabled() ||
        this.entries.size ||
        this.summaryStatus ||
        this.refreshTimer ||
        location.pathname === "/packs/open"
      )
        this.scanner.run(changes);
    });
    window.addEventListener("resize", () => {
      if (this.enabled() || this.summaryStatus) this.schedule();
    });
    window.addEventListener("popstate", () => this.invalidate());
    let resume: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(resume);
      resume = setTimeout(() => this.refreshExpired(), 60);
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", () => {
      for (const entry of this.entries.values()) if (entry.visible) this.updatePulse(entry);
      refresh();
    });
  }
  private deadline = new PriceDeadline(() => this.refreshExpired());
  private timing(entry: Entry) {
    const { subjectId } = entry.context;
    const finish = copyMarket(entry.context);
    return (
      this.client.peekAuction?.(subjectId, finish) ?? this.client.peekHistory?.(subjectId, finish)
    );
  }
  private schedulePrice(entry: Entry) {
    const hit = this.timing(entry);
    entry.refreshAt = nextPriceCheck(hit);
    if (entry.visible && hit && !hit.stale) this.deadline.schedule(hit.until);
  }
  validation(ids: ReadonlySet<string>, receivedAt: number) {
    for (const entry of this.entries.values()) {
      if (!ids.has(entry.context.subjectId)) continue;
      const hit = this.timing(entry);
      if (!hit) continue;
      this.schedulePrice(entry);
      if (!entry.signals || !entry.visible) continue;
      const recover = entry.signals.staleLastSale || entry.signals.staleListingPrice;
      // No value change. Keep the host, highlight, handlers and in-flight reads.
      entry.signals = timedSignals(entry.signals, hit);
      for (const badge of entry.host?.shadowRoot?.querySelectorAll<HTMLElement>(
        "[data-price-status]",
      ) ?? [])
        markPrice(badge, entry.signals.priceStatus!, hit.fetchedAt, badge.dataset.priceTitle);
      this.scheduleExpiration(entry);
      if (entry.signals.onSale) this.renderSaleStatus(entry);
      if (recover && !hit.stale) measureRecovery(entry.host, receivedAt);
    }
  }
  private refreshExpired() {
    if (document.hidden || !this.enabled()) return;
    const expired = new Set<string>();
    for (const entry of this.entries.values()) {
      if (!entry.visible || !entry.done || entry.request) continue;
      this.scheduleExpiration(entry);
      if ((entry.refreshAt ?? Infinity) > Date.now()) {
        const hit = this.timing(entry);
        if (hit && !hit.stale) this.deadline.schedule(hit.until);
        continue;
      }
      if (entry.signals) this.render(entry, entry.signals);
      expired.add(entry.context.subjectId);
      entry.done = false;
      entry.skipHighlight = true;
      this.queue.add(entry);
    }
    if (expired.size) {
      this.provider.invalidateCards(expired);
      this.pump();
    }
  }
  private scheduleExpiration(entry: Entry) {
    clearTimeout(entry.auctionTimer);
    if (!entry.visible || !entry.signals || !this.settings?.showActiveAuctionsOverlay) return;
    const { subjectId } = entry.context;
    const auction = this.client.peekAuction?.(subjectId, copyMarket(entry.context))?.value;
    if (!auction) return;
    const next = auction.until ?? Infinity;
    if (
      entry.signals.activeAuctions !== !!auction.count ||
      (entry.signals.lowestListing &&
        (entry.signals.lowestListing.price !== auction.lowestListing?.price ||
          entry.signals.lowestListing.bids !== auction.lowestListing?.bids ||
          entry.signals.lowestListing.soleOwnListing !== auction.lowestListing?.soleOwnListing))
    ) {
      this.render(entry, {
        ...entry.signals,
        activeAuctions: !!auction.count,
        lowestListing:
          this.settings.showLowestListingPriceOverlay || this.settings.showAuctionBidCounts
            ? auction.lowestListing
            : undefined,
      });
    }
    if (Number.isFinite(next) && next > Date.now())
      entry.auctionTimer = setTimeout(
        () => {
          if (entry.root.isConnected && entry.visible) {
            this.scheduleExpiration(entry);
            if (this.settings?.showOnSaleOverlay) this.renderSaleStatus(entry);
          }
        },
        Math.min(2147483647, Math.max(1, next - Date.now())),
      );
  }
  marketChanged(ids: ReadonlySet<string>) {
    this.provider.invalidateCards(ids);
    for (const entry of this.entries.values()) {
      const { subjectId } = entry.context;
      if (!ids.has(subjectId)) continue;
      if (!this.shouldLoad(entry)) {
        entry.done = false;
        continue;
      }
      const history = this.client.peekHistory?.(subjectId, copyMarket(entry.context))?.value;
      if (!history || !entry.signals || !this.settings?.showSaleHistoryOverlay) continue;
      this.render(entry, {
        ...entry.signals,
        saleHistory: !!(history.count || history.lastSale),
        ...(this.settings.showLastSalePriceOverlay && {
          lastSale: latestSale(history),
          medianPrice: history.median ?? undefined,
        }),
      });
    }
    if (
      this.highlightUses(
        "ActiveListingCount",
        "HasActiveListings",
        "LowestListed",
        "LowestListingBids",
        "LastSale",
        "LastSaleDate",
        "Median",
        "HighSale",
        "LowSale",
        "SaleCount",
      )
    )
      this.refreshHighlights(ids);
  }
  private syncRefreshTimer() {
    if (this.enabled()) {
      this.refreshTimer ??= setInterval(() => {
        this.refreshExpired();
      }, 300_000);
    } else {
      this.deadline.clear();
      clearInterval(this.refreshTimer);
      this.refreshTimer = undefined;
    }
  }
  private albumOwner?: { path: string; handle: string; at: number };
  observeAlbumOwner(owner: unknown, at: number) {
    if (
      typeof owner !== "string" ||
      !/^[a-z0-9_]{1,24}$/i.test(owner) ||
      !Number.isSafeInteger(at) ||
      at > Date.now() ||
      (this.albumOwner && this.albumOwner.at > at)
    )
      return;
    const path = location.pathname,
      handle = owner.toLowerCase();
    const previous = this.albumOwner;
    this.albumOwner = { path, handle, at };
    if (
      (previous?.path !== path || previous.handle !== handle) &&
      this.highlights.get("albums")?.fields.has("Card.IsMine")
    )
      this.refreshHighlights();
  }
  highlightUses(...names: string[]) {
    return [...this.highlights.values(), ...this.local.policies.values()].some((policy) =>
      names.some((name) => policy.fields.has("Card." + name)),
    );
  }
  refreshHighlights(ids?: ReadonlySet<string>, source?: "native" | "market") {
    this.local.refresh(ids, source);
    if (!this.highlights.size) return;
    for (const entry of this.entries.values()) {
      if (
        !entry.highlight ||
        (!entry.done && !entry.request) ||
        (ids && !ids.has(entry.context.subjectId))
      )
        continue;
      if (source && !policyInputs(entry.context, entry.highlight.fields, false)[source]) continue;
      if (this.shouldLoad(entry)) void this.paintHighlight(entry);
      else entry.dirtyHighlight = true;
    }
  }
  private async paintHighlight(entry: Entry | LocalEntry, signal = new AbortController().signal) {
    const settings = entry.local ? this.local.settings : this.settings,
      highlight = entry.highlight,
      generation = this.generation;
    if (
      !settings ||
      !highlight ||
      (!entry.local && this.snapshot?.highlight === "pack" && !this.isSummaryEntry(entry))
    )
      return;
    entry.dirtyHighlight = false;
    clearTimeout(entry.highlightExpiry);
    const revision = (entry.highlightRevision = (entry.highlightRevision ?? 0) + 1);
    const current = () =>
      !signal.aborted &&
      revision === entry.highlightRevision &&
      (entry.local ? this.local.current(entry) : this.current(entry, generation));
    try {
      const context =
        highlight.fields.has("Card.IsMine") && !entry.local
          ? {
              ...entry.context,
              isMine: displayedOwnership(
                entry.context,
                this.client.displayAccount?.key,
                this.albumOwner?.path === location.pathname ? this.albumOwner.handle : undefined,
              ),
            }
          : entry.context;
      const values = this.client.highlightValues
        ? await this.client.highlightValues(context, highlight.fields, settings, signal, (at) => {
            const delay = at - Date.now();
            if (current() && Number.isFinite(delay))
              entry.highlightExpiry = setTimeout(
                () => {
                  if (current()) {
                    if (entry.local ? entry.visible : this.shouldLoad(entry))
                      void this.paintHighlight(entry);
                    else entry.dirtyHighlight = true;
                  }
                },
                Math.min(2147483647, Math.max(0, delay)),
              );
          })
        : pricingValues(context, {}, settings);
      if (!current()) return;
      const evaluation = runPolicy(highlight, values, settings);
      let result = evaluation.next();
      while (!result.done) result = evaluation.next();
      setCustomGlow(entry.root, result.value.color);
    } catch {
      if (current()) setCustomGlow(entry.root);
    }
  }
  private updateHighlight(settings?: Settings) {
    const location = this.snapshot?.highlight;
    return this.highlights.configure(
      settings,
      location === "fusion" ? ["fusionPreview", "fusionResults"] : location ? [location] : [],
    );
  }
  private actions: CardActions;
  // A Collection View can override the layout for its own grid. History is shared
  // with the pack screen and always uses the player's main layout.
  private historyLayout?: ReturnType<typeof overlaySnapshot>;
  private layoutFor(entry: Entry) {
    return (entry.context.fromPackHistory && this.historyLayout) || this.snapshot!;
  }
  setLocalHighlights(global: Settings) {
    this.local.configure(global);
  }
  setSettings(settings: Settings, global = settings) {
    this.setLocalHighlights(global);
    const snapshot = overlaySnapshot(settings, location.pathname);
    const previous = this.historyLayout;
    this.historyLayout = global === settings ? undefined : overlaySnapshot(global, "/packs/open");
    const historyChanged =
      previous?.settings !== this.historyLayout?.settings &&
      [...this.entries.values()].some((entry) => entry.context.fromPackHistory);
    settings = snapshot.settings;
    const changed =
      this.settings?.overlayClickMode !== settings.overlayClickMode ||
      this.settings?.allowOverlayCancel !== settings.allowOverlayCancel ||
      this.settings?.allowOverlayCancelAndRelist !== settings.allowOverlayCancelAndRelist ||
      JSON.stringify(this.settings?.overlayLayout) !== JSON.stringify(settings.overlayLayout) ||
      this.settings?.cardOverlaysEnabled !== settings.cardOverlaysEnabled ||
      this.settings?.disableCardOverlaysInPulsar !== settings.disableCardOverlaysInPulsar ||
      this.settings?.disableCardOverlaysInVortex !== settings.disableCardOverlaysInVortex ||
      this.settings?.disableCardOverlaysOnFullArts !== settings.disableCardOverlaysOnFullArts ||
      this.settings?.disableCardOverlaysOnUserProfiles !==
        settings.disableCardOverlaysOnUserProfiles ||
      this.settings?.disableCardOverlaysInTomes !== settings.disableCardOverlaysInTomes ||
      this.settings?.showOnSaleOverlay !== settings.showOnSaleOverlay ||
      this.settings?.showActiveAuctionsOverlay !== settings.showActiveAuctionsOverlay ||
      this.settings?.showSaleHistoryOverlay !== settings.showSaleHistoryOverlay ||
      this.settings?.showLastSalePriceOverlay !== settings.showLastSalePriceOverlay ||
      this.settings?.showLowestListingPriceOverlay !== settings.showLowestListingPriceOverlay ||
      this.settings?.showFriendInterestOverlay !== settings.showFriendInterestOverlay ||
      this.settings?.showQuestOverlay !== settings.showQuestOverlay;
    const bidsChanged = this.settings?.showAuctionBidCounts !== settings.showAuctionBidCounts;
    const highlightsChanged =
      this.settings?.highlightLowestListings !== settings.highlightLowestListings ||
      this.settings?.warnUndercutListings !== settings.warnUndercutListings ||
      this.settings?.disableLowestListingPulse !== settings.disableLowestListingPulse ||
      this.settings?.disableUndercutPulse !== settings.disableUndercutPulse;
    const priceModeChanged =
      this.settings?.useMedianOverlayPrice !== settings.useMedianOverlayPrice;
    const warning = snapshot.warning;
    const warningChanged = this.snapshot?.warning !== warning;
    const thresholds = {
      [FUSION_WARNING]: settingMicros(settings.fusionWarningThreshold)!,
      [PACK_WARNING]: settingMicros(settings.packWarningThreshold)!,
      [COLLECTION_WARNING]: settingMicros(settings.collectionWarningThreshold)!,
      [ALBUMS_WARNING]: settingMicros(settings.albumsWarningThreshold)!,
    };
    const omitKey = warning && OMIT_MYTHIC_KEY[warning];
    const warningCriteriaChanged =
      warning &&
      (this.warningThresholds[warning] !== thresholds[warning] ||
        (omitKey && this.settings?.[omitKey] !== settings[omitKey]));
    this.warningThresholds = thresholds;
    this.snapshot = snapshot;
    if (this.updateHighlight(settings) || changed || warningChanged || historyChanged) {
      this.invalidate();
      return;
    }
    if (
      bidsChanged &&
      settings.showActiveAuctionsOverlay &&
      !settings.showLowestListingPriceOverlay
    ) {
      this.invalidate(false);
      return;
    }
    if (priceModeChanged || bidsChanged || warningCriteriaChanged || highlightsChanged)
      for (const entry of this.entries.values()) {
        if (
          entry.signals &&
          (priceModeChanged ||
            (highlightsChanged && entry.signals.onSale) ||
            (bidsChanged && entry.signals.lowestListing?.bids))
        )
          this.render(entry, entry.signals, true);
        else if (warningCriteriaChanged) this.renderWarning(entry, entry.signals);
      }
  }
  invalidate(clear = true) {
    this.local.reset();
    this.actions.close();
    this.updateHighlight(this.settings);
    if (clear) this.resetReview();
    else this.reviewRouteChanged();
    this.lookAhead.reset();
    this.friendCardsNeeded = false;
    this.generation++;
    this.notBefore = 0;
    clearTimeout(this.timer);
    clearTimeout(this.offscreenTimer);
    this.offscreenTimer = undefined;
    this.provider.reset();
    this.queue.clear();
    for (const entry of this.entries.values()) {
      if (clear) this.remove(entry);
      else {
        entry.done = false;
        entry.request?.abort();
        entry.request = undefined;
        if (this.shouldLoad(entry)) this.queue.add(entry);
      }
    }
    if (clear) this.entries.clear();
    this.schedule();
  }
  refreshAccountPrices() {
    const ids = new Set<string>();
    for (const entry of this.entries.values())
      if (entry.signals?.activeAuctions) ids.add(entry.context.subjectId);
    if (ids.size) this.refreshCards(ids);
    this.refreshHighlights();
  }
  refreshCards(ids: ReadonlySet<string>) {
    this.local.refresh(ids, "market");
    this.provider.invalidateCards(ids);
    for (const entry of this.entries.values()) {
      if (!ids.has(entry.context.subjectId)) continue;
      entry.done = false;
      entry.request?.abort();
      if (this.shouldLoad(entry)) this.queue.add(entry);
    }
    this.pump();
  }
  refreshSaleStatus(ids: ReadonlySet<string>) {
    if (!this.enabled()) return;
    for (const entry of this.entries.values()) {
      const { settings } = this.layoutFor(entry);
      if (
        settings.cardOverlaysEnabled &&
        settings.showOnSaleOverlay &&
        ids.has(entry.context.subjectId)
      )
        this.renderSaleStatus(entry);
    }
  }
  private renderSaleStatus(entry: Entry) {
    const onSale =
      this.client.saleStatus?.(entry.context.subjectId, copyMarket(entry.context)) ?? false;
    if (!entry.signals && !onSale) return;
    const cached =
      entry.signals?.lowestListing &&
      this.client.peekAuction?.(entry.context.subjectId, copyMarket(entry.context));
    this.render(entry, {
      activeAuctions: false,
      saleHistory: false,
      interestedFriends: 0,
      quest: false,
      ...entry.signals,
      ...(cached && { lowestListing: cached.value.lowestListing }),
      onSale,
    });
  }
  signals(context: CardContext, onProgress?: (signals: CardSignals) => void, signal?: AbortSignal) {
    return this.provider.get(
      context.subjectId,
      context.variant.fullArt ? this.snapshot!.fullArtHeader : this.snapshot!.header,
      copyMarket(context),
      onProgress,
      "interactive",
      signal,
    );
  }
  private cardIndicatorsEnabled() {
    return !!this.snapshot?.indicators;
  }
  private collectionNeedsDetails() {
    const s = this.settings;
    return (
      !!s?.cardOverlaysEnabled &&
      isCollectionPage() &&
      (this.highlights.size > 0 ||
        s.showActiveAuctionsOverlay ||
        s.showSaleHistoryOverlay ||
        s.showQuestOverlay ||
        s.showOnSaleOverlay ||
        (s.showFriendInterestOverlay && this.friendCardsNeeded) ||
        !!this.snapshot?.warning)
    );
  }
  enabled() {
    const warning = this.snapshot?.warning;
    const highlightsEnabled = this.highlights.has("pack")
      ? !!this.summaryStatus
      : this.highlights.size > 0;
    return (
      this.cardIndicatorsEnabled() ||
      (!!this.historyLayout?.indicators && !!document.querySelector("[data-kosmore-history]")) ||
      highlightsEnabled ||
      (warning === PACK_WARNING ? !!this.summaryStatus : !!warning)
    );
  }
  private warningForEntry(entry: Entry) {
    if (entry.context.fromPackHistory) return;
    const warning = this.snapshot?.warning;
    return warning === PACK_WARNING && !this.isSummaryEntry(entry) ? undefined : warning;
  }
  private schedule() {
    if (this.scheduled) return;
    this.scheduled = true;
    requestAnimationFrame(() => {
      this.scheduled = false;
      this.scanner.run();
    });
  }
  private *scan(changes?: PageChanges) {
    this.lookAhead.checkRoute();
    this.mountSummaryStatus();
    this.syncRefreshTimer();
    if (!this.enabled()) {
      for (const entry of this.entries.values()) this.remove(entry);
      this.entries.clear();
      this.queue.clear();
      this.updateSummaryStatus();
      return;
    }
    const location = this.highlights.size ? this.snapshot?.highlight : undefined;
    const warning = this.snapshot?.warning;
    const summaryOnly =
      (warning === PACK_WARNING || location === "pack") && !this.cardIndicatorsEnabled();
    const albumWarnings = warning === ALBUMS_WARNING || location === "albums";
    const fusionHighlightsOnly = location === "fusion" && !warning && !this.cardIndicatorsEnabled();
    const highlightFor = (root: HTMLElement) => {
      if (root.hasAttribute("data-kosmore-history-row")) return;
      const key = location === "fusion" ? fusionHighlightLocation(root) : location;
      return key && this.highlights.get(key);
    };
    const targets = new Map<HTMLElement, CardContext>();
    const discovered = new Set<string>();
    for (const scope of !changes || changes.full ? [document] : changes.roots)
      for (const root of cardOverlayCandidates(document, scope)) {
        yield;
        const highlight = highlightFor(root);
        if (fusionHighlightsOnly && !highlight) continue;
        const context = overlayContext(root, document, albumWarnings);
        if (context) this.client.resolveNumbering?.(context);
        if (context?.fromPackHistory) {
          const layout = this.historyLayout ?? this.snapshot;
          if (
            !layout?.indicators ||
            (context.variant.fullArt && layout.settings.disableCardOverlaysOnFullArts)
          )
            continue;
        } else if (context?.variant.fullArt && this.settings?.disableCardOverlaysOnFullArts)
          continue;
        else if (!this.cardIndicatorsEnabled() && !warning && !location) continue;
        if (
          context &&
          (!summaryOnly ||
            (context.surface === "summary" && this.summaryStatus?.grid.contains(root)))
        ) {
          if (
            !isCollectionPage() &&
            !context.fromPackHistory &&
            this.entries.get(root)?.context.subjectId !== context.subjectId
          )
            discovered.add(context.subjectId);
          const reviewGrid = isFusionPage() && root.closest(FUSION_REVIEW_GRID);
          if (reviewGrid) {
            const previous = this.entries.get(root);
            if (
              previous &&
              (previous.key !== contextKey(context) || previous.highlight !== highlight)
            ) {
              this.remove(previous);
              this.entries.delete(root);
            }
            if (!this.entries.has(root)) {
              const entry = this.register(root, context, false, highlight);
              this.observeReview(entry, reviewGrid);
              // Paint the first screen during discovery. The observer follows the
              // actual scrollport and prepares the next screen as the user moves.
              const rect = root.getBoundingClientRect();
              if (rect.height && rect.bottom > 0 && rect.top < innerHeight) this.prepaint(entry);
            }
          }
          targets.set(root, context);
        }
      }
    if (
      discovered.size &&
      (this.highlights.size || this.cardIndicatorsEnabled() || this.snapshot?.warning)
    )
      this.client.observeCardIds?.([...discovered], this.highlights.size > 0 || isCardGridPage());
    for (const [root, entry] of this.entries) {
      yield;
      if (changes && !affected(root, changes)) continue;
      const next =
        root.isConnected && cardOverlaysAllowed(root)
          ? (targets.get(root) ?? resolveCard(root, document, albumWarnings))
          : null;
      if (
        !next ||
        (summaryOnly && !this.isSummaryEntry(entry)) ||
        entry.highlight !== highlightFor(root) ||
        contextKey(next) !== entry.key ||
        entry.previewOnly !== (albumWarnings && !!root.closest('.album-fan[aria-hidden="true"]'))
      ) {
        this.remove(entry);
        this.entries.delete(root);
        continue;
      }
      if (
        next.rarity !== entry.context.rarity ||
        next.name !== entry.context.name ||
        next.displayedOwnedMinimum !== entry.context.displayedOwnedMinimum
      ) {
        if (entry.highlight) {
          entry.done = false;
          entry.request?.abort();
          if (this.shouldLoad(entry)) this.queue.add(entry);
        }
        entry.context = next;
        this.renderWarning(entry, entry.signals);
      }
      if (entry.host && !entry.host.isConnected) {
        entry.root.append(entry.host);
        if (entry.signals) this.render(entry, entry.signals);
      }
    }
    for (const [root, context] of targets) {
      yield;
      if (!root.isConnected || this.entries.has(root)) continue;
      const entry = this.register(
        root,
        context,
        albumWarnings && !!root.closest('.album-fan[aria-hidden="true"]'),
        highlightFor(root),
      );
      if (isCollectionPage()) this.lookAhead.observe(root);
      if (this.isSummaryEntry(entry)) this.queue.add(entry);
    }
    // A cached recap card must not queue behind a slow first row. Read only
    // the IDs already discovered by this scan and keep the normal refresh jobs.
    const grid = this.summaryStatus?.grid,
      generation = this.generation;
    if (grid && discovered.size && this.cardIndicatorsEnabled() && this.client.prepareReviewCards) {
      const signal = this.reviewScope.signal;
      void this.client
        .prepareReviewCards([...discovered], signal)
        .then(() => {
          if (signal.aborted || generation !== this.generation || grid !== this.summaryStatus?.grid)
            return;
          for (const [root] of targets) {
            const entry = this.entries.get(root);
            if (
              entry &&
              !entry.done &&
              !entry.signals &&
              this.isSummaryEntry(entry) &&
              this.client.peekReviewCard?.(entry.context.subjectId)
            )
              this.prepaint(entry);
          }
        })
        .catch(() => {});
    }
    this.pump();
    this.updateSummaryStatus();
  }
  private register(
    root: HTMLElement,
    context: CardContext,
    previewOnly: boolean,
    highlight?: Highlight,
  ) {
    const entry: Entry = {
      root,
      context,
      key: contextKey(context),
      visible: false,
      previewOnly,
      highlight,
      done: false,
    };
    this.entries.set(root, entry);
    if (
      !isCollectionPage() &&
      !previewOnly &&
      this.settings?.cardOverlaysEnabled &&
      this.settings.showOnSaleOverlay
    )
      this.renderSaleStatus(entry);
    this.intersection.observe(root);
    return entry;
  }
  private mountSummaryStatus() {
    const grid =
      location.pathname === "/packs/open"
        ? document.querySelector<HTMLElement>(".ko-summary > .ko-grid")
        : null;
    if (grid !== this.summaryStatus?.grid) {
      clearTimeout(this.offscreenTimer);
      this.offscreenTimer = undefined;
      this.summaryStatus?.host.remove();
      this.summaryStatus = grid ? packSummaryStatus(grid, this.openHistory) : undefined;
    }
    if (this.summaryStatus && grid?.previousElementSibling !== this.summaryStatus.host)
      grid?.before(this.summaryStatus.host);
  }
  private updateSummaryStatus() {
    const status = this.summaryStatus;
    if (!status?.host.isConnected) return;
    const loading = [...this.entries.values()].some(
      (entry) =>
        this.isSummaryEntry(entry) &&
        !entry.hasRenderedResult &&
        !entry.done &&
        (entry.request || this.notBefore !== Infinity),
    );
    status.setLoading(loading);
    if (loading && Number.isFinite(this.notBefore) && Date.now() < this.notBefore)
      status.rateLimited(this.notBefore);
  }
  private isSummaryEntry(entry: Entry) {
    return entry.context.surface === "summary" && !!this.summaryStatus?.grid.contains(entry.root);
  }
  private shouldLoad(entry: Entry) {
    return entry.visible || this.isSummaryEntry(entry);
  }
  private remove(entry: Entry) {
    clearTimeout(entry.auctionTimer);
    clearTimeout(entry.highlightExpiry);
    entry.reviewObserver?.unobserve(entry.root);
    this.visibleReview.delete(entry);
    this.reviewPaint.delete(entry);
    if (entry.highlight) setCustomGlow(entry.root);
    entry.root.removeAttribute(FUSION_WARNING);
    entry.root.removeAttribute(PACK_WARNING);
    entry.root.removeAttribute(COLLECTION_WARNING);
    entry.root.removeAttribute(ALBUMS_WARNING);
    entry.request?.abort();
    this.intersection.unobserve(entry.root);
    this.lookAhead.remove(entry.root);
    this.queue.delete(entry);
    entry.host?.remove();
    restorePosition(entry.positioned);
  }
  private current(entry: Entry, generation: number) {
    const context = resolveCard(entry.root, document, entry.previewOnly);
    return (
      generation === this.generation &&
      this.enabled() &&
      this.entries.get(entry.root) === entry &&
      entry.root.isConnected &&
      cardOverlaysAllowed(entry.root) &&
      !!context &&
      contextKey(context) === entry.key
    );
  }
  private pump(allowOffscreen = false) {
    if (!this.enabled() || document.hidden || !this.queue.size) return;
    if (Date.now() < this.notBefore) {
      if (Number.isFinite(this.notBefore)) {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.pump(), this.notBefore - Date.now());
      }
      return;
    }
    const queued = [...this.queue];
    let entry = queued.find(
      (candidate) => candidate.visible && candidate.cachePriority === "fresh",
    );
    if (this.running >= (entry ? 3 : 2)) return;
    entry ??= queued.find(
      (candidate) => candidate.visible && candidate.cachePriority !== "checking",
    );
    let offscreenGrid: HTMLElement | undefined;
    if (!entry) {
      if (queued.some((candidate) => candidate.visible)) return;
      if (this.running) return;
      if (!allowOffscreen || this.client.hasInteractiveReads?.()) {
        this.offscreenTimer ??= setTimeout(() => {
          this.offscreenTimer = undefined;
          this.pump(true);
        }, OFFSCREEN_PAUSE_MS);
        return;
      }
      entry = this.queue.values().next().value!;
      offscreenGrid = this.summaryStatus?.grid;
    }
    this.queue.delete(entry);
    entry.cachePriority = undefined;
    if (!this.shouldLoad(entry) || entry.request || !this.current(entry, this.generation)) {
      this.pump();
      return;
    }
    const generation = this.generation,
      snapshot = this.layoutFor(entry);
    const reads = this.warningForEntry(entry)
      ? entry.previewOnly
        ? snapshot.previewReads
        : snapshot.warningReads
      : snapshot.reads;
    this.running++;
    const request = new AbortController();
    entry.request = request;
    const valid = () => !request.signal.aborted && this.current(entry, generation);
    let slotReleased = false;
    const releaseSlot = () => {
      if (slotReleased) return false;
      slotReleased = true;
      this.running--;
      return true;
    };
    const sameOffscreenRecap = () =>
      !!offscreenGrid &&
      offscreenGrid === this.summaryStatus?.grid &&
      offscreenGrid.isConnected &&
      offscreenGrid.contains(entry.root) &&
      generation === this.generation &&
      !request.signal.aborted;
    const stagedRecap = this.isSummaryEntry(entry) && snapshot.stagedPrices;
    const finish = copyMarket(entry.context);
    // Keep a settled overlay intact while refreshing. Only a first load needs
    // progressive badges, coalesced into one update per paint.
    const progressive = !entry.host;
    let frame = 0;
    let latest: CardSignals;
    const highlight = entry.highlight;
    const coloring =
      entry.skipHighlight && !entry.dirtyHighlight
        ? Promise.resolve()
        : this.paintHighlight(entry, request.signal);
    entry.skipHighlight = false;
    const started = performance.now();
    const badges = this.provider.get(
      entry.context.subjectId,
      entry.visible ? reads.visible : reads.offscreen,
      finish,
      (signals) => {
        if (!progressive || entry.reviewPrepainted) return;
        latest = signals;
        frame ||= requestAnimationFrame(() => {
          frame = 0;
          if (valid() && !entry.reviewPrepainted) this.render(entry, latest);
        });
      },
      entry.visible ? "foreground" : "background",
      request.signal,
      stagedRecap
        ? () => {
            if (!highlight && valid() && releaseSlot()) this.pump(sameOffscreenRecap());
          }
        : undefined,
    );
    const rendered = badges.then(
      async (signals) => {
        if (frame) cancelAnimationFrame(frame);
        if (valid()) this.render(entry, signals);
        await coloring;
        if (valid()) {
          measure("Overlay ms", performance.now() - started);
          entry.done = true;
          entry.hasRenderedResult = true;
          this.schedulePrice(entry);
          this.scheduleExpiration(entry);
        }
      },
      async (error) => {
        await coloring;
        if (!valid()) return;
        entry.done = true;
        entry.refreshAt = Date.now() + 30000;
        if (error instanceof ApiError && error.status === 429) {
          const retryAt = error.retryAt || Date.now() + 30_000;
          this.notBefore = Math.max(this.notBefore, retryAt);
          if (this.isSummaryEntry(entry)) {
            entry.done = false;
            this.summaryStatus?.rateLimited(retryAt, error.rateLimitRequestStartedAt);
          }
        }
        if (error instanceof ApiError && error.status === 401) this.notBefore = Infinity;
      },
    );
    void rendered.finally(() => {
      const released = releaseSlot();
      if (entry.request === request) {
        entry.request = undefined;
        if (!entry.done && this.shouldLoad(entry) && this.current(entry, generation))
          this.queue.add(entry);
      }
      // Continue this recap's offscreen queue without another idle pause.
      this.pump(released && entry.done && sameOffscreenRecap());
      this.updateSummaryStatus();
      if (this.visibleReview.has(entry)) this.updateReviewStatus();
    });
    this.pump();
  }
  private renderWarning(entry: Entry, signals?: CardSignals) {
    const price = signals && overlaySalePrice(signals, this.settings!.useMedianOverlayPrice);
    const warning = this.warningForEntry(entry);
    if (warning) {
      const omitKey = OMIT_MYTHIC_KEY[warning];
      const omitted = omitKey && this.settings![omitKey] && entry.context.rarity === "Mythic";
      entry.root.toggleAttribute(
        warning,
        !omitted && !!price && BigInt(price) > this.warningThresholds[warning],
      );
    }
  }
  private updatePulse(entry: Entry) {
    const label = entry.saleLabel;
    if (!label) return;
    const state = label.dataset.state;
    label.toggleAttribute(
      "data-pulse",
      entry.visible &&
        !document.hidden &&
        ((state === "lowest" && !this.settings?.disableLowestListingPulse) ||
          (state === "undercut" && !this.settings?.disableUndercutPulse)),
    );
  }
  private async openOwnAuction(entry: Entry) {
    const account = this.client.displayAccount?.key;
    if (!account || !this.client.ownAuctionFor) return;
    this.auctionNavigation?.abort();
    const controller = new AbortController();
    this.auctionNavigation = controller;
    const url = location.href;
    const current = () =>
      !controller.signal.aborted &&
      url === location.href &&
      entry.root.isConnected &&
      this.entries.get(entry.root) === entry &&
      entry.saleLabel?.isConnected &&
      this.client.displayAccount?.key === account;
    try {
      const auction = await this.client.ownAuctionFor(
        entry.context.subjectId,
        copyMarket(entry.context),
        account,
        controller.signal,
        entry.signals?.ownListing,
      );
      if (current()) location.assign("/market/" + auction);
    } catch (error) {
      if (current() && entry.saleLabel) {
        const message = error instanceof Error ? error.message : "Could not open this listing.";
        entry.saleLabel.textContent = "Retry listing";
        entry.saleLabel.title = message;
        entry.saleLabel.setAttribute("aria-label", message + " Retry listing.");
      }
    } finally {
      if (this.auctionNavigation === controller) this.auctionNavigation = undefined;
    }
  }
  private render(entry: Entry, signals: CardSignals, force = false) {
    if (signals.saleHistory || signals.activeAuctions)
      signals = timedSignals(signals, this.timing(entry));
    this.renderWarning(entry, signals);
    if (entry.previewOnly) {
      entry.signals = signals;
      return;
    }
    const { settings, layout: l, badgeSettings } = this.layoutFor(entry);
    if (settings.cardOverlaysEnabled && settings.showOnSaleOverlay) {
      const finish = copyMarket(entry.context);
      const onSale = this.client.saleStatus
        ? this.client.saleStatus(entry.context.subjectId, finish) === true
        : signals.onSale;
      const highlight = onSale
        ? this.client.saleHighlight?.(entry.context.subjectId, finish)
        : undefined;
      if (
        signals.onSale !== onSale ||
        signals.saleHighlight !== highlight?.state ||
        signals.ownListing !== highlight?.listing
      )
        signals = {
          ...signals,
          onSale,
          saleHighlight: highlight?.state,
          ownListing: highlight?.listing,
        };
    }
    const sameSignals = entry.signals && sameOverlaySignals(entry.signals, signals);
    entry.signals = signals;
    if (!force && sameSignals && entry.host?.isConnected) return;
    entry.saleLabel = undefined;
    if (
      !settings.cardOverlaysEnabled ||
      (!signals.onSale &&
        !signals.activeAuctions &&
        !(signals.saleHistory && settings.showSaleHistoryOverlay) &&
        !signals.interestedFriends &&
        !signals.quest)
    ) {
      entry.host?.remove();
      entry.host = undefined;
      return;
    }
    const host = entry.host ?? el("span");
    host.setAttribute(OVERLAY_ATTR, "");
    const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
    if (entry.reviewObserver) {
      if (!this.reviewStyles) {
        this.reviewStyles = new CSSStyleSheet();
        this.reviewStyles.replaceSync(STYLE);
      }
      if (!shadow.adoptedStyleSheets.length) shadow.adoptedStyleSheets = [this.reviewStyles];
      shadow.replaceChildren();
    } else {
      const style = el("style");
      style.textContent =
        STYLE +
        (entry.context.fromPackHistory
          ? `
        :host{position:static;display:flex;flex-direction:column;gap:3px;grid-column:2;min-width:0}
        .top-row,.bottom-row{position:static;flex-wrap:wrap;justify-content:flex-start}
        .corner.right,.icons{margin-left:0;justify-content:flex-start}
      `
          : "");
      shadow.replaceChildren(style);
    }
    const top = el("div", "top-row"),
      bottom = el("div", "bottom-row");
    if (settings.showOnSaleOverlay && signals.onSale) {
      const label = el("button", "on-sale", "For Sale");
      label.type = "button";
      isolateMarketControl(label);
      label.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        void this.openOwnAuction(entry);
      });
      const state = signals.saleHighlight;
      const enabled =
        state === "undercut" ? settings.warnUndercutListings : settings.highlightLowestListings;
      let description = "You have this finish for sale on the market";
      if (state && enabled) {
        label.dataset.state = state;
        if (state !== "bid")
          description +=
            state === "lowest"
              ? ". Your listing is lowest or tied for lowest."
              : ". Another listing is cheaper.";
      }
      const bids = signals.ownListing?.bids;
      if (bids) {
        if (settings.showAuctionBidCounts) {
          const icon = auctionIcon(bids);
          if (/^\/albums(?:\/|$)/.test(location.pathname)) {
            icon.setAttribute("width", "24");
            icon.setAttribute("height", "24");
            label.style.height = "28px";
          }
          label.prepend(icon);
        }
        description += `. Your listing has ${bids.toLocaleString()} ${bids === 1 ? "bid" : "bids"}.`;
      }
      description += (description.endsWith(".") ? " " : ". ") + "Open your auction listing.";
      label.title = description;
      label.setAttribute("aria-label", description);
      entry.saleLabel = label;
      this.updatePulse(entry);
    }

    const name = signals.marketName ?? entry.context.name;
    function make(b: Badge) {
      if (b === "forSale") return entry.saleLabel;
      if (b === "bidCount") {
        const bids = signals.lowestListing?.bids;
        if (!signals.activeAuctions || bids === undefined) return;
        const badge = el(
          "span",
          "signal-badge auction bid-count",
          bids + (bids === 1 ? " bid" : " bids"),
        );
        badge.title =
          "Lowest Listed · " +
          badge.textContent +
          (signals.auctionFetchedAt ? ". Provider prices are delayed five minutes." : "");
        badge.setAttribute("aria-label", badge.title);
        badge.toggleAttribute("data-stale-price", !!signals.staleListingPrice);
        return badge;
      }
      if (
        settings.overlayLayout &&
        ((b === "lastSale" && !signals.lastSale) ||
          (b === "median" && !signals.medianPrice) ||
          (b === "lowestListed" && !signals.lowestListing))
      )
        return;
      return signalBadges(signals, badgeSettings.get(b)!, true, name)[0];
    }
    for (const c of positions) {
      const row = c.startsWith("top") ? top : bottom;
      const container =
        c === "topRight"
          ? el("div", "icons corner right")
          : (c === "topLeft" && !settings.overlayLayout) ||
              (c === "bottomRight" && !settings.overlayLayout)
            ? row
            : el("div", "corner" + (c.endsWith("Right") ? " right" : ""));
      for (const kind of l.corners[c]) {
        const badge = make(kind);
        if (!badge) continue;
        this.actions.bind(badge, kind, entry.root, entry.context, signals, settings, () =>
          this.current(entry, this.generation),
        );
        container.append(badge);
      }
      if (container !== row && container.children.length) row.append(container);
    }
    if (top.children.length) shadow.append(top);
    if (bottom.children.length) shadow.append(bottom);
    entry.positioned ??= positionOverlay(entry.root);
    entry.host = host;
    if (!host.isConnected) entry.root.append(host);
  }
}
