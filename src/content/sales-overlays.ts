import { markPrice, measureRecovery, nextPriceCheck, PriceDeadline } from "./price-status";
import type { KosmoraClient, Settings } from "../shared/types";
import { messageOf } from "../shared/types";
import {
  SALE_MINIMUMS,
  adjustedSalePrice,
  belowSaleMinimum,
  discountedSalePrice,
  quickSalePrice,
} from "../shared/sales-prices";
import {
  isSaleBatchMessage,
  saleSelectionKey,
  saleSelectionSubject,
} from "../shared/sale-family-selection";
import {
  editableSalesInput,
  fillSalesInput,
  salesTargets,
  salesTarget,
  salesSubmitButton,
  SALES_SUMMARY_WARNING,
  type SalesTarget,
} from "../kosmora/sales";
import { formatKosmo } from "../kosmora/contracts";
import { ApiError, type GameClient } from "../kosmora/client";
import { copyMarket, personalRows } from "../shared/market-selection";
import { latestSale } from "../shared/last-sale";
import {
  CardSignalProvider,
  timedSignals,
  sameOverlaySignals,
  type CardSignals,
  type OverlaySettings,
} from "./card-signals";
import { auctionIcon, cardIcon } from "./icons";
import {
  MARKET_BADGE_CSS,
  numberOneIcon,
  auctionBidSuffix,
  highlightOwnPrice,
} from "./signal-badges";
import { el } from "./ui";
import { observePage, affected, type PageChanges } from "./page-changes";
import {
  BatchQuickPrices,
  customPricingButton,
  ROW_PRICE_WARNINGS,
  SALE_BADGES,
  updateRowPriceWarning,
  type PriceSource,
} from "./batch-quick-prices";
import { loadingStarCss } from "./loading-star";
import { SPLIT_STYLE } from "./batch-quick-prices";
import { listingSuccessText, preparePolicy, runPolicy } from "../shared/pricing-evaluator";
import { pricingValues, type PricingCopy, type PricingData } from "../shared/pricing-card";
import type { PricingPolicy } from "../shared/pricing-policies";

import overlayStyles from "./sales-overlays.css?inline";
const STYLE = overlayStyles + MARKET_BADGE_CSS;
interface OverlaySize {
  width: number;
  height: number;
}

const PRICE_SOURCE = "[data-kosmore-price-source]";
const ROW_FEEDBACK = `:is(${ROW_PRICE_WARNINGS},${PRICE_SOURCE})`;
const PRICE_SOURCE_STYLE = `
  ${PRICE_SOURCE}{display:flex;align-items:baseline;gap:4px;color:#82dfa2;font:600 12px/1.4 system-ui,sans-serif;overflow-wrap:anywhere}
  ${PRICE_SOURCE} svg{flex:none;align-self:flex-start;margin-top:1px}
`;

function priceAmount(value: string) {
  // Native fields can add grouping separators or trailing fractional zeros on blur.
  return value
    .trim()
    .replaceAll(",", "")
    .replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1");
}

interface Entry {
  target: SalesTarget;
  host: HTMLElement;
  batchRow?: HTMLElement;
  settledSize?: OverlaySize;
  reservedSize?: OverlaySize;
  body: HTMLElement;
  status: HTMLElement;
  visible: boolean;
  loading: boolean;
  marketRequest?: AbortController;
  marketJob?: Promise<void>;
  refreshAt?: number;
  auctionTimer?: ReturnType<typeof setTimeout>;
  mineJob?: Promise<void>;
  actions: Map<PriceSource, () => void>;
  priceWarnings?: HTMLUListElement;
  priceSuccess?: { message: HTMLElement; amount: string };
  priceRevision: number;
  editable: boolean;
  quickHeading?: HTMLElement;
  quickSection?: HTMLElement;
  quickPrices: HTMLButtonElement[];
  warning?: HTMLElement;
  signals?: CardSignals;
  error?: string;
  myPrice?: string;
  myAccount?: string;
  recordedAt?: number;
  mineDirty?: boolean;
  mineRequest?: AbortController;
  mineLoading?: boolean;
  mineResolved?: boolean;
  mineError?: string;
  copyId?: string;
  discountPrice?: string;
}
import { SALES_SETTINGS_KEYS } from "../shared/sales-settings";
import { SalePriceQueue } from "./sale-price-queue";
const KEYS = SALES_SETTINGS_KEYS.filter(
  (key) => key !== "salesCustomMinimums" && key !== "salesQuickPrices",
);
export class SalesOverlays {
  private priceReads: SalePriceQueue;
  private batchPage?: string;
  private priceSequence = 0;
  private batchPrices = new BatchQuickPrices((source, policy) => {
    const revision = ++this.priceSequence;
    return (signal) => this.applyBatchPrice(source, signal, revision, policy);
  });
  private provider: CardSignalProvider;
  private settings?: Settings;
  private entries = new Map<HTMLInputElement, Entry>();
  private relist?: SalesTarget;
  private queue = new Set<Entry>();
  private intersection: IntersectionObserver;
  private batchHosts = new WeakMap<Element, Entry>();
  private batchSizes = new ResizeObserver((records) => {
    for (const { target, contentRect } of records) {
      const entry = this.batchHosts.get(target);
      if (!entry || !contentRect.width) continue;
      const { width } = contentRect;
      let { height } = contentRect;
      if (entry.reservedSize && Math.abs(entry.reservedSize.width - width) > 0.5) {
        entry.reservedSize = entry.settledSize = undefined;
        entry.host.style.removeProperty("min-block-size");
        this.updateVisibility(entry);
        // The natural height can equal the old minimum, so another resize is not guaranteed.
        height = entry.host.getBoundingClientRect().height;
      }
      if (height && !entry.loading && !entry.mineLoading && entry.body.childElementCount)
        entry.settledSize = { width, height };
    }
  });
  private generation = 0;
  private running = 0;
  private scheduled = false;
  private refreshTimer?: ReturnType<typeof setInterval>;
  private saleSpacing?: HTMLStyleElement;
  private notBefore = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private summaryWarning?: HTMLElement;
  private listingContextLost = false;
  private historyNotice?: HTMLElement;
  private warningFrame = 0;
  private batchCopies?: {
    page: string;
    batch?: { revision: number; keys: string[]; copies: Map<string, string> };
    draft?: { revision: number; keys: string[]; copies: Map<string, string> };
  };
  constructor(
    private client: KosmoraClient &
      Pick<GameClient, "readBatchSalePrices" | "pricingData" | "pricingBatch">,
  ) {
    this.priceReads = new SalePriceQueue(
      client,
      () => !!this.settings?.showSalesLowestListing,
      (ids) => this.refreshCachedPrices(ids),
    );
    this.provider = new CardSignalProvider(client);
    this.intersection = new IntersectionObserver((records) => {
      for (const record of records) {
        const entry = this.entries.get(record.target as HTMLInputElement);
        if (!entry) continue;
        entry.visible = record.isIntersecting;
        if (entry.visible && entry.signals) {
          this.deadline.schedule(this.timing(entry)?.until ?? Infinity);
          const signals = timedSignals(entry.signals, this.timing(entry));
          if (!sameOverlaySignals(entry.signals, signals)) this.render(entry);
        }
        if (entry.visible && this.expired(entry)) {
          this.provider.invalidateCards(new Set([entry.target.context.subjectId]));
          this.priceReads.invalidate(entry.target.context.subjectId);
          entry.loading = true;
        }
        if (entry.visible && entry.loading) this.queue.add(entry);
        else this.queue.delete(entry);
        if (entry.visible) void this.loadMyPrice(entry);
      }
      this.pump();
    });
  }
  start() {
    window.addEventListener("pagehide", () => {
      this.batchPrices.cancel();
      this.resetBatchReads();
      this.generation++;
      this.provider.reset();
      for (const entry of this.entries.values()) entry.mineRequest?.abort();
    });
    window.addEventListener("message", (event) => {
      if (
        event.source !== window ||
        event.origin !== location.origin ||
        location.pathname !== "/market/sell/batch" ||
        !isSaleBatchMessage(event.data) ||
        event.data.page !== location.href
      )
        return;
      const { page, source, revision, copies } = event.data;
      if (this.batchCopies?.page !== page) this.batchCopies = { page };
      if (revision <= (this.batchCopies[source]?.revision ?? 0)) return;
      this.batchCopies[source] = { revision, keys: event.data.keys, copies: new Map(copies) };
      if (this.batchPage === page) this.preloadKeys(event.data.keys);
      if (
        (this.settings?.salesDiscountEnabled || this.settings?.salesCustomPricingEnabled) &&
        this.enabled()
      )
        this.schedule();
    });
    const updateWarnings = () => {
      if (this.warningFrame || !this.settings?.salesCustomMinimumsEnabled || !this.enabled())
        return;
      this.warningFrame = requestAnimationFrame(() => {
        this.warningFrame = 0;
        this.refreshWarnings();
      });
    };
    for (const event of ["input", "change", "click"])
      document.addEventListener(event, updateWarnings, true);
    document.addEventListener("click", (event) => this.watchNativePriceClick(event), true);
    document.addEventListener("input", (event) => {
      const input = event.composedPath()[0];
      if (!event.isTrusted || !(input instanceof HTMLInputElement)) return;
      const entry = this.entries.get(input);
      if (!entry) return;
      entry.priceRevision = ++this.priceSequence;
      this.clearPriceSuccess(entry);
      if (entry.priceWarnings) {
        entry.priceWarnings.remove();
        entry.priceWarnings = undefined;
        this.updateBatchWarning();
      }
    });
    observePage((changes) => {
      if (this.enabled() || this.entries.size || this.refreshTimer) this.scan(changes);
    });
    window.addEventListener("popstate", () => this.invalidate());
    let timer: ReturnType<typeof setTimeout> | undefined;
    const resume = () => {
      clearTimeout(timer);
      timer = setTimeout(() => this.refreshExpired(), 60);
    };
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
  }
  private expired(entry: Entry) {
    return (
      this.showsMarketPrices() &&
      !entry.loading &&
      !entry.marketRequest &&
      (entry.refreshAt ?? Infinity) <= Date.now()
    );
  }
  private deadline = new PriceDeadline(() => this.refreshExpired());
  private timing(entry: Entry) {
    const { subjectId } = entry.target.context;
    const finish = copyMarket(entry.target.context);
    return (
      this.client.peekAuction?.(subjectId, finish) ?? this.client.peekHistory?.(subjectId, finish)
    );
  }
  validation(ids: ReadonlySet<string>, receivedAt: number) {
    for (const entry of this.entries.values()) {
      if (!ids.has(entry.target.context.subjectId)) continue;
      const hit = this.timing(entry);
      if (!hit) continue;
      entry.refreshAt = nextPriceCheck(hit);
      if (!entry.visible || !entry.signals) continue;
      const recover = entry.signals.staleLastSale || entry.signals.staleListingPrice;
      const updated = timedSignals(entry.signals, hit);
      if (!sameOverlaySignals(updated, entry.signals)) {
        entry.signals = updated;
        this.render(entry);
      }
      this.scheduleAuction(entry);
      if (!hit.stale) {
        this.deadline.schedule(hit.until);
        if (recover) measureRecovery(entry.host, receivedAt);
      }
    }
  }
  private refreshExpired() {
    if (document.hidden || !this.enabled()) return;
    const ids = new Set<string>();
    for (const entry of this.entries.values())
      if (entry.visible) {
        if (this.expired(entry)) {
          ids.add(entry.target.context.subjectId);
          if (entry.signals) this.render(entry);
        } else this.deadline.schedule(this.timing(entry)?.until ?? Infinity);
        void this.loadMyPrice(entry);
      }
    if (ids.size) this.refreshCards(ids);
  }
  private scheduleAuction(entry: Entry) {
    clearTimeout(entry.auctionTimer);
    if (!this.settings?.showSalesLowestListing) return;
    const { subjectId } = entry.target.context;
    const peek = () =>
      this.client.peekAuction?.(subjectId, copyMarket(entry.target.context))?.value;
    const until = peek()?.until;
    if (!until || !Number.isFinite(until) || until <= Date.now()) return;
    entry.auctionTimer = setTimeout(
      () => {
        if (!this.valid(entry) || !entry.signals) return;
        const value = peek();
        if (!value) return;
        const next = {
          ...entry.signals,
          activeAuctions: !!value.count,
          lowestListing: value.lowestListing,
        };
        if (!sameOverlaySignals(entry.signals, next)) {
          entry.signals = next;
          this.render(entry);
        }
        this.scheduleAuction(entry);
      },
      Math.min(2147483647, Math.max(1, until - Date.now())),
    );
  }
  setSettings(settings: Settings) {
    const quickChanged =
      this.settings?.salesQuickPricesEnabled !== settings.salesQuickPricesEnabled ||
      JSON.stringify(this.settings?.salesQuickPrices) !== JSON.stringify(settings.salesQuickPrices);
    const changed =
      !this.settings ||
      quickChanged ||
      JSON.stringify(this.settings.salesPricingPolicies) !==
        JSON.stringify(settings.salesPricingPolicies) ||
      JSON.stringify(this.settings.salesPricingFunctions) !==
        JSON.stringify(settings.salesPricingFunctions) ||
      KEYS.some((key) => this.settings![key] !== settings[key]) ||
      JSON.stringify(this.settings.salesCustomMinimums) !==
        JSON.stringify(settings.salesCustomMinimums);
    const bidsChanged = this.settings?.showAuctionBidCounts !== settings.showAuctionBidCounts;
    this.settings = settings;
    if (!changed) {
      if (bidsChanged)
        for (const entry of this.entries.values())
          if (entry.signals?.lowestListing?.bids) this.render(entry);
      return;
    }
    this.batchPrices.cancel();
    if (quickChanged) for (const entry of this.entries.values()) this.mountQuickPrices(entry);
    this.invalidate(false);
  }
  // The relist dialog has one verified copy, independent of the underlying game route.
  mountRelist(target: SalesTarget, signal: AbortSignal) {
    this.relist = target;
    signal.addEventListener(
      "abort",
      () => {
        if (this.relist !== target) return;
        this.relist = undefined;
        const entry = this.entries.get(target.input);
        if (entry) this.remove(entry);
        this.schedule();
      },
      { once: true },
    );
    this.schedule();
  }
  private classify(target: SalesTarget) {
    this.client.resolveNumbering?.(target.context, target.copyId ?? this.selectedCopy(target));
    return { ...target, key: target.key + ":" + copyMarket(target.context) };
  }
  private targetFor(input: HTMLInputElement) {
    if (this.relist?.input === input && input.isConnected) return this.classify(this.relist);
    const target = salesTarget(input);
    return target && this.classify(target);
  }
  enabled() {
    return (
      (this.relist?.input.isConnected || /^\/market\/sell(?:\/batch)?$/.test(location.pathname)) &&
      this.settings?.salesOverlaysEnabled &&
      (location.pathname === "/market/sell/batch" ||
        this.showsMarketPrices() ||
        this.settings.showSalesMyLastListing ||
        this.settings.salesDiscountEnabled ||
        this.settings.salesCustomPricingEnabled ||
        this.settings.salesCustomMinimumsEnabled ||
        (this.settings.salesQuickPricesEnabled && this.settings.salesQuickPrices.length > 0))
    );
  }
  invalidate(clear = true) {
    if (clear) this.batchPrices.cancel();
    this.generation++;
    this.provider.reset();
    this.resetBatchReads();
    this.notBefore = 0;
    clearTimeout(this.timer);
    for (const entry of this.entries.values()) {
      if (clear) this.remove(entry);
      else {
        this.reserveBatchSpace(entry);
        entry.mineRequest?.abort();
        entry.mineRequest = undefined;
        entry.mineLoading = false;
        entry.mineResolved = false;
        entry.mineError = undefined;
        entry.loading = this.showsMarketPrices();
        entry.marketRequest = undefined;
        entry.error = undefined;
        entry.myPrice = undefined;
        entry.myAccount = undefined;
        entry.discountPrice = undefined;
        if (entry.visible && entry.loading) this.queue.add(entry);
        this.render(entry);
      }
    }
    this.schedule();
  }
  refreshHistory(ids: ReadonlySet<string>) {
    this.provider.invalidateCards(ids);
    for (const entry of this.entries.values()) {
      const { subjectId } = entry.target.context;
      if (!ids.has(subjectId) || !entry.signals) continue;
      const history = this.client.peekHistory?.(subjectId, copyMarket(entry.target.context))?.value;
      if (!history) continue;
      entry.signals = {
        ...entry.signals,
        saleHistory: !!(history.count || history.lastSale),
        medianPrice: history.median ?? undefined,
        lastSale: latestSale(history),
      };
      this.render(entry);
    }
  }
  refreshCachedPrices(ids: ReadonlySet<string>) {
    for (const entry of this.entries.values()) {
      const { subjectId } = entry.target.context;
      if (!ids.has(subjectId) || !entry.signals?.lowestListing) continue;
      const finish = copyMarket(entry.target.context);
      const hit = this.client.peekAuction?.(subjectId, finish);
      if (hit && entry.signals.lowestListing !== hit.value.lowestListing) {
        entry.signals = { ...entry.signals, lowestListing: hit.value.lowestListing };
        this.render(entry);
      }
    }
  }
  refreshAccountPrices() {
    if (this.settings?.showSalesLowestListing)
      this.refreshCards(
        new Set([...this.entries.values()].map((entry) => entry.target.context.subjectId)),
      );
  }
  refreshCards(ids: ReadonlySet<string>) {
    this.provider.invalidateCards(ids);
    if (!this.showsMarketPrices()) return;
    for (const id of ids) {
      if (this.priceReads.invalidate(id) && this.batchPage === location.href)
        this.priceReads.read(id);
    }
    for (const entry of this.entries.values()) {
      if (!ids.has(entry.target.context.subjectId)) continue;
      entry.marketRequest?.abort();
      entry.marketRequest = undefined;
      entry.loading = true;
      if (entry.batchRow) void this.loadMarket(entry);
      else if (entry.visible) this.queue.add(entry);
    }
    this.pump();
  }
  private reserveBatchSpace(entry: Entry) {
    const size = entry.settledSize;
    if (!size?.height) return;
    entry.reservedSize = size;
    entry.host.style.minBlockSize = `${size.height}px`;
  }
  private remove(entry: Entry) {
    clearTimeout(entry.auctionTimer);
    entry.priceSuccess?.message.remove();
    if (entry.batchRow) {
      entry.priceWarnings?.remove();
      this.batchSizes.unobserve(entry.host);
      this.batchHosts.delete(entry.host);
    }
    entry.marketRequest?.abort();
    entry.mineRequest?.abort();
    this.intersection.unobserve(entry.target.input);
    this.queue.delete(entry);
    entry.host.remove();
    entry.warning?.remove();
    this.entries.delete(entry.target.input);
  }
  private schedule() {
    if (this.scheduled) return;
    this.scheduled = true;
    requestAnimationFrame(() => {
      this.scheduled = false;
      this.scan();
    });
  }
  private scan(changes?: PageChanges) {
    if (this.batchCopies?.page !== location.href) this.batchCopies = undefined;
    const page =
      this.enabled() && this.showsMarketPrices() && location.pathname === "/market/sell/batch"
        ? location.href
        : undefined;
    if (this.batchPage !== page) {
      this.resetBatchReads();
      this.batchPage = page;
      if (page) {
        this.preloadKeys((new URL(page).searchParams.get("s") ?? "").split(","));
        this.preloadKeys(this.batchCopies?.batch?.keys ?? []);
        this.preloadKeys(this.batchCopies?.draft?.keys ?? []);
      }
    }
    if (this.enabled()) {
      this.refreshTimer ??= setInterval(() => {
        this.refreshExpired();
      }, 300_000);
    } else {
      this.deadline.clear();
      clearInterval(this.refreshTimer);
      this.refreshTimer = undefined;
    }
    const targets = new Map<HTMLInputElement, SalesTarget>();
    const replaced = new Map<Element, Entry>();
    const removedByKey = new Map<string, Entry | null>();
    if (this.enabled()) {
      if (this.relist?.input.isConnected)
        targets.set(this.relist.input, this.classify(this.relist));
      for (const scope of !changes || changes.full ? [document] : changes.roots)
        for (const [input, target] of salesTargets(document, scope))
          targets.set(input, this.classify(target));
    }
    for (const [input, entry] of this.entries) {
      if (
        changes &&
        this.enabled() &&
        !affected(input.closest(".bsell-row,.deal") ?? input, changes)
      )
        continue;
      const target = this.enabled() ? this.targetFor(input) : undefined;
      if (!target || target.key !== entry.target.key) {
        if (entry.batchRow?.isConnected) replaced.set(entry.batchRow, entry);
        else if (entry.batchRow)
          removedByKey.set(entry.target.key, removedByKey.has(entry.target.key) ? null : entry);
        this.remove(entry);
        continue;
      }
      entry.target = target;
      this.mountPriceFeedback(entry);
      const copyId = this.selectedCopy(target);
      if (entry.copyId !== copyId) {
        entry.copyId = copyId;
        entry.discountPrice = undefined;
        entry.mineRequest?.abort();
        entry.mineRequest = undefined;
        entry.mineLoading = false;
        entry.mineResolved = false;
        this.render(entry);
      }
      if (target.after.nextElementSibling !== entry.host) target.after.after(entry.host);
      if (entry.editable !== editableSalesInput(input)) this.render(entry);
      if (entry.visible) void this.loadMyPrice(entry);
      if (page && entry.loading) void this.loadMarket(entry);
    }
    const newKeyCounts = new Map<string, number>();
    if (removedByKey.size)
      for (const [input, { key }] of targets)
        if (!this.entries.has(input)) newKeyCounts.set(key, (newKeyCounts.get(key) ?? 0) + 1);
    const discovered = new Set<string>();
    for (const [input, target] of targets) {
      if (this.entries.has(input)) continue;
      discovered.add(target.context.subjectId);
      const host = el("div");
      host.setAttribute("data-kosmore-sales-overlay", "");
      host.setAttribute("data-subject", target.context.subjectId);
      const shadow = host.attachShadow({ mode: "open" }),
        style = el("style"),
        body = el("div", "badges"),
        status = el("div", "status");
      style.textContent = STYLE + PRICE_SOURCE_STYLE + loadingStarCss + SPLIT_STYLE;
      status.setAttribute("role", "status");
      status.setAttribute("aria-live", "polite");
      shadow.append(style, body, status);
      const batchRow = target.after.closest<HTMLElement>(".bsell-row") ?? undefined;
      // A native repaint can replace the row or its price input. Carry geometry
      // only when the old and new row can be matched unambiguously.
      if (!this.saleSpacing) {
        this.saleSpacing = el("style");
        this.saleSpacing.textContent = `
          @media (min-width:900px) {
            .bsell-globals:has([data-kosmore-batch-prices]) > .fld:has(> [data-testid="bsell-durations"]){align-self:center}
          }
          .bsell-row [data-kosmore-sales-overlay]:not([hidden]):has(+ [data-kosmore-fusion-family]:not([hidden])){margin-bottom:2px}
          .bsell-row [data-kosmore-sales-overlay]:not([hidden]) + [data-kosmore-fusion-family]{margin-top:2px}
          [data-kosmore-sales-warning]{display:block;font:600 12px/1.4 system-ui,sans-serif;margin:2px 0 0;grid-column:1/-1}
          .bsell-head:has(> ${ROW_FEEDBACK}){grid-template-rows:auto 1fr;row-gap:4px}
          .bsell-head:has(> ${PRICE_SOURCE}):has(> ${ROW_PRICE_WARNINGS}){grid-template-rows:auto auto 1fr}
          .bsell-head:has(> ${ROW_FEEDBACK}) > :is(.bsell-thumb,.bsell-id){grid-row:1/-1}
          .bsell-head:has(> ${ROW_FEEDBACK}) > .bsell-x{grid-area:1/3;justify-self:end}
          .bsell-head > ${ROW_FEEDBACK}{grid-area:2/3;justify-self:end;max-inline-size:clamp(7rem,38cqi,13rem)}
          .bsell-head:has(> ${PRICE_SOURCE}) > ${ROW_PRICE_WARNINGS}{grid-row:3}
          ${PRICE_SOURCE_STYLE}
          .bsell-head > ${PRICE_SOURCE}{text-align:right}
          .bsell-head > ${ROW_PRICE_WARNINGS}{display:grid;gap:3px;margin:0;padding:0;list-style:none;color:#ff828b}
          ${ROW_PRICE_WARNINGS} > li{display:flex;align-items:baseline;justify-content:flex-end;gap:4px;text-align:right}
          ${ROW_PRICE_WARNINGS} svg{align-self:flex-start;flex:none;margin-top:1px}
          ${SALES_SUMMARY_WARNING}{margin:0;text-align:center;flex:0 0 100%}
          .bsell ${SALES_SUMMARY_WARNING},.bsell-bar > ${SALES_SUMMARY_WARNING}{text-align:end}
          .bsell-bar:has(> ${SALES_SUMMARY_WARNING}){row-gap:4px}
          .sell-form [data-kosmore-fusion-family]:has(+ ${SALES_SUMMARY_WARNING}){margin-bottom:2px}
        `;
        document.head.append(this.saleSpacing);
      }
      const previous =
        batchRow &&
        (replaced.get(batchRow) ??
          (newKeyCounts.get(target.key) === 1 ? removedByKey.get(target.key) : undefined));
      const entry: Entry = {
        target,
        batchRow,
        settledSize: previous?.target.key === target.key ? previous.settledSize : undefined,
        host,
        body,
        status,
        copyId: this.selectedCopy(target),
        quickPrices: [],
        actions: new Map(),
        priceWarnings:
          previous?.target.key === target.key
            ? previous.priceWarnings
            : (batchRow?.querySelector<HTMLUListElement>(ROW_PRICE_WARNINGS) ?? undefined),
        priceSuccess: previous?.target.key === target.key ? previous.priceSuccess : undefined,
        priceRevision: previous?.target.key === target.key ? previous.priceRevision : 0,
        visible: false,
        loading: this.showsMarketPrices(),
        editable: editableSalesInput(input),
      };
      this.entries.set(input, entry);
      this.mountPriceFeedback(entry);
      this.mountQuickPrices(entry);
      this.reserveBatchSpace(entry);
      target.after.after(host);
      if (batchRow) {
        this.batchHosts.set(host, entry);
        this.batchSizes.observe(host);
      }
      this.render(entry);
      this.intersection.observe(input);
      if (page && entry.loading) void this.loadMarket(entry);
    }
    if (discovered.size && this.settings?.salesCustomPricingEnabled && !this.showsMarketPrices())
      void this.client.observeCardIds?.([...discovered], true);
    else if (!page && discovered.size && this.showsMarketPrices())
      this.client.observeCardIds?.([...discovered]);
    this.refreshWarnings();
    this.batchPrices.update(this.settings);
    this.updateBatchWarning();
    this.updateHistoryNotice();
    this.pump();
  }
  private showsMarketPrices() {
    return !!(
      this.settings?.showSalesLastSale ||
      this.settings?.showSalesMedian ||
      this.settings?.showSalesLowestListing
    );
  }
  private preloadKeys(keys: string[]) {
    for (const key of keys) {
      const subject = saleSelectionSubject(key);
      if (subject) this.priceReads.read(subject);
    }
  }
  private resetBatchReads() {
    this.batchPage = undefined;
    this.priceReads.reset();
  }
  private async batchSignals(entry: Entry): Promise<CardSignals> {
    const { subjectId } = entry.target.context;
    const result = await this.priceReads.read(subjectId);
    if (result instanceof Error) throw result;
    const { history, lowestListing } = result.prices.get(copyMarket(entry.target.context))!;
    return {
      onSale: false,
      quest: false,
      interestedFriends: 0,
      saleHistory: !!history && (history.count > 0 || !!history.lastSale || history.median != null),
      medianPrice: history?.median ?? undefined,
      lastSale: history && latestSale(history),
      staleLastSale: result.stale,
      activeAuctions: !!lowestListing,
      lowestListing,
      staleListingPrice: result.stale,
      auctionFetchedAt: result.fetchedAt,
    };
  }
  private selectedCopy(target: SalesTarget) {
    if (!this.settings?.salesDiscountEnabled && !this.settings?.salesCustomPricingEnabled) return;
    if (target.copyId) return target.copyId;
    if (this.batchCopies?.page !== location.href) return;
    const { batch, draft } = this.batchCopies;
    const key = saleSelectionKey(target.context);
    return draft?.copies.get(key) ?? batch?.copies.get(key);
  }
  private valid(entry: Entry, generation = this.generation) {
    return (
      generation === this.generation &&
      this.entries.get(entry.target.input) === entry &&
      this.targetFor(entry.target.input)?.key === entry.target.key &&
      !!this.enabled()
    );
  }
  private priceSettings(): OverlaySettings {
    const s = this.settings!;
    return {
      cardOverlaysEnabled: true,
      showOnSaleOverlay: false,
      showFriendInterestOverlay: false,
      showQuestOverlay: false,
      showSaleHistoryOverlay: s.showSalesLastSale || s.showSalesMedian,
      showLastSalePriceOverlay: true,
      showActiveAuctionsOverlay: s.showSalesLowestListing,
      showLowestListingPriceOverlay: true,
    };
  }
  private pump() {
    if (this.running >= 2 || !this.enabled() || document.hidden || !this.queue.size) return;
    if (Date.now() < this.notBefore) {
      if (Number.isFinite(this.notBefore))
        this.timer = setTimeout(() => this.pump(), this.notBefore - Date.now());
      return;
    }
    const entry = this.queue.values().next().value!;
    this.queue.delete(entry);
    if (!entry.visible || entry.marketRequest || !this.valid(entry)) {
      this.pump();
      return;
    }
    this.running++;
    void this.loadMarket(entry).finally(() => {
      this.running--;
      this.pump();
    });
    this.pump();
  }
  private loadMarket(entry: Entry) {
    if (entry.marketRequest && entry.marketJob) return entry.marketJob;
    const generation = this.generation,
      context = entry.target.context;
    const request = new AbortController();
    entry.marketRequest = request;
    const valid = () => !request.signal.aborted && this.valid(entry, generation);
    const previous = entry.signals;
    const previousError = entry.error;
    const marketJob = this.showsMarketPrices()
      ? (entry.batchRow
          ? this.batchSignals(entry)
          : this.provider.get(
              context.subjectId,
              this.priceSettings(),
              copyMarket(context),
              (signals) => {
                if (!previous && valid() && entry.signals !== signals) {
                  entry.signals = signals;
                  this.render(entry);
                }
              },
              "foreground",
              request.signal,
            )
        ).then(
          (signals) => {
            if (valid()) {
              entry.signals = signals;
              entry.error = undefined;
            }
          },
          (error) => {
            if (!valid()) return;
            if (entry.batchRow) entry.signals = undefined;
            if (/^extension context invalidated\.?$/i.test(messageOf(error))) {
              this.loseListingContext();
              return;
            }
            entry.error = messageOf(error);
            if (error instanceof ApiError && error.status === 429)
              this.notBefore = error.retryAt || Date.now() + 30_000;
            if (error instanceof ApiError && error.status === 401) this.notBefore = Infinity;
          },
        )
      : Promise.resolve();
    return (entry.marketJob = marketJob.finally(() => {
      if (entry.marketRequest === request) {
        entry.marketRequest = undefined;
        if (valid()) {
          entry.loading = false;
          const hit = this.timing(entry);
          entry.refreshAt = entry.error ? Date.now() + 30000 : nextPriceCheck(hit);
          if (entry.visible && hit && !hit.stale) this.deadline.schedule(hit.until);
          if (entry.signals) entry.signals = timedSignals(entry.signals, hit);
          this.scheduleAuction(entry);
          if (
            !previous ||
            !entry.signals ||
            !sameOverlaySignals(previous, entry.signals) ||
            entry.error !== previousError ||
            entry.host.getAttribute("aria-busy") === "true"
          )
            this.render(entry);
        } else if (entry.visible && this.valid(entry, generation)) {
          this.queue.add(entry);
        }
      }
    }));
  }
  invalidateListings() {
    for (const entry of this.entries.values()) {
      entry.mineResolved = false;
      if (entry.mineRequest) entry.mineDirty = true;
      else if (entry.visible) void this.loadMyPrice(entry);
    }
  }
  private loadMyPrice(entry: Entry, verifyAccount = false, batch = false): Promise<void> {
    if (entry.mineRequest && entry.mineJob) return entry.mineJob;
    return (entry.mineJob = this.readMyPrice(entry, verifyAccount, batch));
  }
  private async readMyPrice(entry: Entry, verifyAccount: boolean, batch: boolean) {
    if (
      !(this.settings?.showSalesMyLastListing || this.settings?.salesDiscountEnabled) ||
      this.listingContextLost ||
      document.hidden ||
      (!entry.visible && !batch) ||
      entry.mineRequest ||
      (entry.mineResolved && !verifyAccount) ||
      (verifyAccount && !!entry.myAccount) ||
      !this.valid(entry)
    )
      return;
    if (!chrome.runtime?.id) {
      this.loseListingContext();
      return;
    }
    if (verifyAccount && Date.now() < this.notBefore) {
      entry.mineError = "Your listing history is temporarily unavailable. Try again shortly.";
      this.render(entry);
      return;
    }
    this.reserveBatchSpace(entry);
    const request = new AbortController(),
      generation = this.generation;
    entry.mineRequest = request;
    entry.mineLoading = verifyAccount;
    entry.mineError = undefined;
    entry.discountPrice = undefined;
    const valid = () =>
      !request.signal.aborted && entry.mineRequest === request && this.valid(entry, generation);
    this.render(entry);
    try {
      const account =
        verifyAccount || this.settings!.salesDiscountEnabled
          ? await this.client.account(request.signal, verifyAccount, "sales")
          : this.client.displayAccount;
      if (!account) {
        entry.myAccount = entry.myPrice = entry.recordedAt = undefined;
        return;
      }
      if (!valid()) return;
      const subject = entry.target.context.subjectId;
      entry.mineDirty = false;
      const history =
        this.settings!.salesDiscountEnabled && entry.copyId
          ? await this.client.cachedListings(subject, request.signal)
          : undefined;
      const result = this.settings!.showSalesMyLastListing
        ? await this.client.latestListing(subject, request.signal, copyMarket(entry.target.context))
        : undefined;
      if (!valid()) return;
      entry.myAccount = account.key;
      entry.myPrice = result?.startPrice;
      entry.recordedAt = result?.submittedAt;
      if (history && history.openListingsKnown !== false) {
        this.render(entry);
        const price = await this.client.discountListingPrice(
          subject,
          "",
          this.settings!.salesDiscountThreshold,
          personalRows(copyMarket(entry.target.context), history.listings),
          request.signal,
        );
        if (valid()) entry.discountPrice = price;
      } else entry.discountPrice = undefined;
    } catch (error) {
      if (!valid()) return;
      const message = messageOf(error);
      if (/^extension context invalidated\.?$/i.test(message)) {
        this.loseListingContext();
        return;
      }
      entry.mineError = `Your listing history: ${message}`;
      if (error instanceof ApiError && error.status === 429)
        this.notBefore = error.retryAt || Date.now() + 30_000;
    } finally {
      if (valid()) {
        entry.mineRequest = undefined;
        entry.mineLoading = false;
        entry.mineResolved = !entry.mineDirty;
        entry.mineDirty = false;
        this.render(entry);
        if (!entry.mineResolved) void this.loadMyPrice(entry);
      }
    }
  }
  private loseListingContext() {
    if (this.listingContextLost) return;
    this.listingContextLost = true;
    for (const entry of this.entries.values()) {
      entry.mineRequest?.abort();
      entry.mineRequest = undefined;
      entry.mineLoading = false;
      entry.mineError = undefined;
      entry.error = undefined;
      entry.myPrice = undefined;
      entry.myAccount = undefined;
      entry.recordedAt = undefined;
      entry.discountPrice = undefined;
      this.render(entry);
    }
    this.updateHistoryNotice();
  }
  private updateHistoryNotice() {
    const entry = this.listingContextLost ? this.entries.values().next().value : undefined;
    const anchor = entry?.batchRow?.closest(".bsell-list") ?? entry?.target.after;
    if (!anchor?.isConnected) {
      this.historyNotice?.remove();
      return;
    }
    const notice = (this.historyNotice ??= this.warning(
      "Refresh this Kosmora tab to reconnect your listing history.",
      "reconnect",
    ));
    if (anchor.previousElementSibling !== notice) anchor.before(notice);
  }
  private render(entry: Entry) {
    if (entry.signals) entry.signals = timedSignals(entry.signals, this.timing(entry));
    entry.actions.clear();
    entry.editable = editableSalesInput(entry.target.input);
    for (const button of entry.quickPrices) button.disabled = !entry.editable;
    entry.body.replaceChildren();
    const loading = entry.loading || entry.mineLoading === true;
    entry.host.setAttribute("aria-busy", String(loading));
    if (loading) {
      entry.status.className = "status loading";
      entry.status.textContent = entry.reservedSize ? "" : "Loading market prices…";
    } else if (entry.error || entry.mineError) {
      entry.status.className = "status error";
      entry.status.textContent = entry.error ?? entry.mineError!;
    } else if (entry.status.matches(".loading,.error")) {
      entry.status.className = "status";
      entry.status.textContent = "";
    }
    const s = this.settings!;
    let historyBadge: HTMLElement | undefined;
    const prices = {
      "Last Sale": entry.signals?.lastSale?.price,
      Median: entry.signals?.medianPrice,
      "Lowest Listed": entry.signals?.lowestListing?.price,
      "My Last Listing": entry.myPrice,
    };
    for (const [kind, source, showKey, clickKey, adjustmentKey] of SALE_BADGES) {
      const label = source + ":",
        price = prices[source];
      const hasData =
        kind === "sale"
          ? entry.signals?.saleHistory
          : kind === "history"
            ? true
            : entry.signals?.activeAuctions;
      if (!s[showKey] || !hasData) continue;
      const adjustment = s[adjustmentKey];
      const stale =
        kind === "sale"
          ? entry.signals?.staleLastSale
          : kind === "auction"
            ? entry.signals?.staleListingPrice
            : false;
      const cachedMedian = !!entry.batchRow && source === "Median" && !!stale;
      const canClick = s[clickKey] && price !== undefined && (!stale || cachedMedian);
      const badge = canClick
        ? el("button", `price-badge ${kind}`)
        : el("span", `price-badge ${kind}`);
      const bids =
        kind === "auction" && s.showAuctionBidCounts
          ? auctionBidSuffix(entry.signals?.lowestListing?.bids)
          : "";
      const text =
        price === undefined
          ? kind === "history" && entry.myAccount && !entry.mineError
            ? "No recorded listing"
            : "—"
          : `$${formatKosmo(price)}`;
      badge.append(
        kind === "auction"
          ? auctionIcon(bids ? entry.signals?.lowestListing?.bids : undefined)
          : cardIcon(kind),
        el("span", "amount", `${label} ${text}`),
      );
      if (
        showKey === "showSalesLastSale" &&
        price !== undefined &&
        entry.signals?.lastSale?.numberOne
      )
        badge.append(numberOneIcon());
      badge.toggleAttribute("data-stale-price", !!stale);
      badge.title =
        (kind === "history" ? entry.mineError : entry.error) ??
        `${label.replace(/:$/, "")}: ${price === undefined ? "unavailable" : `${formatKosmo(price)} Kosmo${bids}`}, for this finish and #1 status.${canClick ? ` Click to set the starting price with an adjustment of ${adjustment} Kosmo.` : ""}`;
      if (kind === "auction" && entry.signals?.auctionFetchedAt)
        badge.title += " Provider prices are delayed five minutes.";
      if (kind !== "history" && price !== undefined)
        markPrice(
          badge,
          entry.signals?.priceStatus ?? (stale ? "failed" : "fresh"),
          entry.signals?.auctionFetchedAt,
        );
      const ownership =
        kind === "auction" ? highlightOwnPrice(badge, entry.signals?.lowestListing, stale) : "";
      badge.title += ownership;
      if (canClick && !entry.editable) badge.title += " The starting price is read-only.";
      if (kind === "history" && entry.recordedAt)
        badge.title += ` Submitted ${new Date(entry.recordedAt).toLocaleString()}.`;
      badge.setAttribute(
        "aria-label",
        `${label} ${text}${bids}${canClick ? `; set starting price with ${adjustment} Kosmo adjustment` : ""}${stale ? "; last known price" : ""}${ownership}`,
      );
      if (badge instanceof HTMLButtonElement) {
        badge.type = "button";
        badge.disabled = !entry.editable;
        this.bindPriceAction(entry, badge, source, () => {
          this.setPrice(
            entry,
            adjustedSalePrice(price!, this.settings![adjustmentKey], this.minimum(entry)),
            cachedMedian ? "Median (cached)" : source,
          );
        });
      } else badge.setAttribute("role", "img");
      if (kind === "history") historyBadge = badge;
      else entry.body.append(badge);
    }
    if (historyBadge || s.salesDiscountEnabled) {
      const controls = el("span", "history-controls");
      if (historyBadge) controls.append(historyBadge);
      const discount =
        s.salesDiscountEnabled && entry.discountPrice !== undefined
          ? this.discountButton(entry, entry.discountPrice)
          : undefined;
      if (discount) controls.append(discount);
      if (!entry.myAccount) controls.append(this.verifyAccountButton(entry));
      if (controls.childElementCount) entry.body.append(controls);
    }
    if (s.salesCustomPricingEnabled)
      entry.body.append(
        customPricingButton(
          s.salesPricingPolicies,
          async (policy) => {
            const revision = (entry.priceRevision = ++this.priceSequence);
            await this.applyCustom(
              entry,
              preparePolicy(policy, s.salesPricingFunctions),
              this.priceReads.signal,
              revision,
            );
          },
          !entry.editable,
        ),
      );
    this.updateVisibility(entry);
  }
  private verifyAccountButton(entry: Entry) {
    const check = el("button", "price-badge history-check", "Verify account");
    check.type = "button";
    check.disabled = this.listingContextLost || !!entry.mineRequest;
    check.addEventListener("click", (event) => {
      event.stopPropagation();
      void this.loadMyPrice(entry, true);
    });
    return check;
  }
  private minimum(entry: Entry) {
    return entry.target.rarity ? SALE_MINIMUMS[entry.target.rarity] : 1;
  }
  private setPrice(entry: Entry, value: string, source: string, custom?: string | null) {
    fillSalesInput(entry.target.input, value);
    entry.status.className = "status";
    entry.status.textContent = "";
    this.showPriceSuccess(entry, source, custom);
  }
  private discountButton(entry: Entry, price: string) {
    const settings = this.settings!;
    const minimum = this.minimum(entry);
    const value = discountedSalePrice(
      price,
      settings.salesDiscountAmount,
      settings.salesDiscountMode,
      minimum,
    );
    if (value === adjustedSalePrice(price, 0, minimum)) return;
    const button = el("button", "price-badge discount", `Discount: $${value}`);
    button.type = "button";
    button.disabled = !entry.editable;
    button.title = `Set starting price to ${value} Kosmo.`;
    this.bindPriceAction(entry, button, "Discount", () => {
      this.setPrice(entry, value, "Discount");
    });
    return button;
  }
  private bindPriceAction(
    entry: Entry,
    button: HTMLButtonElement,
    source: PriceSource,
    set: () => void,
  ) {
    const privatePrice = source === "Discount" || source === "My Last Listing";
    entry.actions.set(source, set);
    button.addEventListener("click", async (event) => {
      event.stopPropagation();
      if (!this.valid(entry) || !editableSalesInput(entry.target.input)) return;
      const copy = entry.copyId,
        discount = entry.discountPrice,
        revision = ++this.priceSequence;
      entry.priceRevision = revision;
      try {
        if (source === "Median" && entry.batchRow && entry.loading) await this.loadMarket(entry);
        const account = privatePrice ? (await this.client.account()).key : undefined;
        if (entry.priceRevision !== revision) return;
        if (source === "Discount" && (entry.copyId !== copy || entry.discountPrice !== discount))
          return;
        this.applyRowPrice(entry, source, account);
      } catch (error) {
        entry.status.className = "status error";
        entry.status.textContent = messageOf(error);
      }
    });
  }
  private applyRowPrice(entry: Entry, source: PriceSource, account?: string) {
    if (!this.valid(entry) || !editableSalesInput(entry.target.input)) return false;
    if (
      (source === "My Last Listing" || source === "Discount") &&
      (!account || entry.myAccount !== account)
    )
      return false;
    if (
      source === "Discount" &&
      this.selectedCopy(this.targetFor(entry.target.input)!) !== entry.copyId
    )
      return false;
    const set = entry.actions.get(source);
    if (!set) return false;
    set();
    return true;
  }
  private clearPriceSuccess(entry: Entry) {
    entry.priceSuccess?.message.remove();
    entry.priceSuccess = undefined;
  }
  private showPriceSuccess(entry: Entry, source: string, custom?: string | null) {
    const message = entry.priceSuccess?.message ?? el("div");
    message.setAttribute("data-kosmore-price-source", "");
    message.setAttribute("role", "status");
    const displayed = entry.target.input.value;
    const text = listingSuccessText(source, displayed, !!entry.batchRow, custom);
    message.replaceChildren(cardIcon("check"), el("span", "", text));
    entry.priceSuccess = { message, amount: priceAmount(displayed) };
    this.mountPriceFeedback(entry);
  }
  private mountPriceFeedback(entry: Entry) {
    if (entry.priceSuccess && entry.priceSuccess.amount !== priceAmount(entry.target.input.value))
      this.clearPriceSuccess(entry);
    if (!entry.priceSuccess && !entry.priceWarnings) return;
    const success = entry.priceSuccess?.message;
    if (!entry.batchRow && success) {
      if (success.nextSibling !== entry.status) entry.status.before(success);
      return;
    }
    const close = entry.batchRow?.querySelector(".bsell-head > .bsell-x");
    if (!close) return;
    if (success && close.nextElementSibling !== success) close.after(success);
    const anchor = success ?? close;
    if (entry.priceWarnings && anchor.nextElementSibling !== entry.priceWarnings)
      anchor.after(entry.priceWarnings);
  }
  private watchNativePriceClick(event: MouseEvent) {
    if (
      !this.entries.size ||
      location.pathname !== "/market/sell/batch" ||
      !(event.target instanceof Element)
    )
      return;
    const button = event.target.closest<HTMLButtonElement>(
      ".bsell-all button,.bsell-prices .bsell-tools button",
    );
    const source = button?.textContent?.trim();
    if (!source || !button || button.disabled) return;
    const row = button.closest(".bsell-row");
    const revision = ++this.priceSequence;
    const pending = [...this.entries.values()]
      .filter((entry) => entry.batchRow && (!row || row === entry.batchRow))
      .map((entry) => {
        entry.priceRevision = revision;
        return { entry, before: priceAmount(entry.target.input.value) };
      });
    // The game commits its controlled price inputs after the native click handler.
    requestAnimationFrame(() => {
      for (const { entry, before } of pending) {
        if (entry.priceRevision !== revision || !this.valid(entry)) continue;
        if (priceAmount(entry.target.input.value) !== before) this.showPriceSuccess(entry, source);
      }
    });
  }
  private updateBatchWarning() {
    this.batchPrices.showWarning(!!document.querySelector(ROW_PRICE_WARNINGS));
  }
  private policyTarget(entry: Entry): PricingCopy {
    const { subjectId, name, variant, numberOne, rarity } = entry.target.context;
    return {
      subjectId,
      name,
      variant,
      numberOne,
      rarity,
      isMine: true,
      copyId: this.selectedCopy(entry.target),
    };
  }
  private async applyCustom(
    entry: Entry,
    prepared: ReturnType<typeof preparePolicy>,
    signal: AbortSignal,
    revision: number,
    snapshot?: Promise<PricingData>,
  ) {
    const initial = entry.target.input.value,
      copy = this.selectedCopy(entry.target),
      generation = this.generation;
    const settings = this.settings!;
    const valid = () => {
      const current = this.targetFor(entry.target.input);
      return (
        !!current &&
        !signal.aborted &&
        this.valid(entry, generation) &&
        editableSalesInput(entry.target.input) &&
        entry.priceRevision === revision &&
        entry.target.input.value === initial &&
        this.selectedCopy(current) === copy
      );
    };
    if (!valid()) return;
    let message: string | undefined;
    try {
      const owner = this.client.displayAccount?.key;
      const target = this.policyTarget(entry);
      const data = await (snapshot ??
        this.client.pricingData(target, prepared.fields, settings.salesDiscountThreshold, signal));
      if (!valid() || owner !== this.client.displayAccount?.key) return;
      const run = runPolicy(prepared, pricingValues(target, data, settings), settings);
      let result = run.next();
      while (!result.done) result = run.next();
      if (result.value.price !== undefined)
        this.setPrice(
          entry,
          result.value.price,
          prepared.policy.name,
          result.value.variables.SuccessMessage,
        );
      else message = result.value.message;
    } catch (error) {
      if (!valid()) return;
      message = messageOf(error);
    }
    if (message) this.clearPriceSuccess(entry);
    if (entry.batchRow) {
      entry.priceWarnings = updateRowPriceWarning(
        entry.batchRow,
        "Custom Pricing",
        !!message,
        message,
      );
      this.mountPriceFeedback(entry);
      this.updateBatchWarning();
    } else if (message) {
      entry.status.className = "status error";
      entry.status.textContent = message;
    }
  }
  private async applyBatchPrice(
    source: PriceSource,
    signal: AbortSignal,
    revision: number,
    policy?: PricingPolicy,
  ) {
    const showAll = document.querySelector<HTMLButtonElement>(".bsell-shown button.link-btn");
    if (showAll) {
      showAll.click();
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    if (signal.aborted) return;
    // Discover rows revealed by the native filter before taking the batch snapshot.
    this.scan();
    const rows = [...document.querySelectorAll<HTMLElement>(".bsell-list .bsell-row")];
    const entriesByRow = new Map(
      [...this.entries.values()].map((entry) => [entry.batchRow, entry]),
    );
    const pending = rows.map((row) => {
      const entry = entriesByRow.get(row);
      if (entry && entry.priceRevision < revision) entry.priceRevision = revision;
      return { row, entry, initial: entry?.target.input.value, copy: entry?.copyId };
    });
    const privatePrice = source === "My Last Listing" || source === "Discount";
    if (policy) {
      const prepared = preparePolicy(policy, this.settings?.salesPricingFunctions);
      const selected = pending.flatMap(({ entry, row }) => {
        if (!entry) updateRowPriceWarning(row, "Custom Pricing", true, "Card details unavailable");
        return entry && editableSalesInput(entry.target.input) ? [entry] : [];
      });
      const snapshots = this.client.pricingBatch(
        selected.map((entry) => this.policyTarget(entry)),
        prepared.fields,
        this.settings!.salesDiscountThreshold,
        signal,
      );
      await Promise.all(
        selected.map((entry, i) =>
          this.applyCustom(
            entry,
            prepared,
            signal,
            revision,
            snapshots.then((data) => data[i]),
          ),
        ),
      );
      this.updateBatchWarning();
      return;
    }
    const account = privatePrice
      ? await this.client.account(signal).then(
          (value) => value.key,
          () => undefined,
        )
      : undefined;
    const apply = async ({ row, entry, initial, copy }: (typeof pending)[number]) => {
      if (signal.aborted) return;
      if (entry && (entry.priceRevision !== revision || !editableSalesInput(entry.target.input)))
        return;
      let applied = false;
      if (entry && this.valid(entry)) {
        try {
          if (Date.now() >= this.notBefore && editableSalesInput(entry.target.input)) {
            if (privatePrice && account) {
              if (entry.mineRequest) await entry.mineJob;
              await this.loadMyPrice(entry, !entry.myAccount, true);
            } else if (!privatePrice) {
              // A cache notification can replace the row's job during the click.
              while (entry.loading && !signal.aborted && this.valid(entry) && !document.hidden)
                await this.loadMarket(entry);
              if (entry.loading) return;
            }
          }
          if (signal.aborted) return;
          // Leave a later manual edit or a different selected copy alone.
          if (
            entry.target.input.value !== initial ||
            entry.copyId !== copy ||
            entry.priceRevision !== revision
          )
            return;
          applied = this.applyRowPrice(entry, source, account);
        } catch (error) {
          entry.status.className = "status error";
          entry.status.textContent = messageOf(error);
        }
      }
      if (signal.aborted) return;
      if (
        !row.isConnected ||
        (entry && (!this.valid(entry) || !editableSalesInput(entry.target.input)))
      )
        return;
      const loadFailed =
        source === "Median" &&
        (!entry || entry.error || entry.loading || entry.signals?.staleLastSale);
      const warnings = updateRowPriceWarning(
        row,
        source,
        !applied,
        loadFailed ? "Could not load Median" : undefined,
      );
      if (entry) {
        entry.priceWarnings = warnings;
        this.mountPriceFeedback(entry);
      }
      if (!applied) this.batchPrices.showWarning(true);
    };
    if (privatePrice) {
      for (const row of pending) await apply(row);
    } else {
      await Promise.all(pending.map(apply));
    }
    this.updateBatchWarning();
  }
  private mountQuickPrices(entry: Entry) {
    entry.quickHeading?.remove();
    entry.quickHeading = undefined;
    entry.quickSection?.remove();
    entry.quickSection = undefined;
    entry.quickPrices = [];
    const settings = this.settings!;
    if (!settings.salesQuickPricesEnabled || !settings.salesQuickPrices.length) return;
    const section = el("section", "quick-prices"),
      label = el("b", "quick-prices-label", "Quick Prices"),
      buttons = el("div", "badges");
    label.id = "quick-prices-label";
    section.setAttribute("aria-labelledby", label.id);
    for (const price of settings.salesQuickPrices) {
      const button = el(
        "button",
        "price-badge quick-price",
        `$${price.toLocaleString("en-US", { maximumFractionDigits: 6 })}`,
      );
      button.type = "button";
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        if (!this.valid(entry) || !editableSalesInput(entry.target.input)) return;
        entry.priceRevision = ++this.priceSequence;
        this.setPrice(
          entry,
          quickSalePrice(price, this.minimum(entry)),
          `Quick Price ${button.textContent}`,
        );
      });
      entry.quickPrices.push(button);
      buttons.append(button);
    }
    entry.body.before(label);
    section.append(buttons);
    entry.status.before(section);
    entry.quickHeading = label;
    entry.quickSection = section;
  }
  private warning(text: string, kind: "row" | "summary" | "reconnect") {
    const warning = el("span", "", text);
    warning.setAttribute("data-kosmore-sales-warning", kind);
    warning.setAttribute("aria-live", "polite");
    warning.style.color = "#ff828b";
    return warning;
  }
  private refreshWarnings() {
    let below = false;
    const minimums =
      this.enabled() && this.settings!.salesCustomMinimumsEnabled
        ? this.settings!.salesCustomMinimums
        : undefined;
    for (const entry of this.entries.values()) {
      const { input, rarity, after } = entry.target;
      const minimum = rarity && minimums?.[rarity];
      if (minimum === undefined || !input.isConnected || !belowSaleMinimum(input.value, minimum)) {
        if (entry.warning) {
          entry.warning.remove();
          entry.warning = undefined;
          this.updateVisibility(entry);
        }
        continue;
      }
      const text = `Below ${rarity} minimum of ${minimum}`;
      const warning = (entry.warning ??= this.warning(text, "row"));
      if (warning.textContent !== text) warning.textContent = text;
      if (entry.batchRow) {
        // Keep the warning out of the native price grid so it cannot move its controls.
        if (warning.parentNode !== entry.host.shadowRoot)
          (entry.quickHeading ?? entry.body).before(warning);
        this.updateVisibility(entry);
      } else {
        const parent = input.closest("label") ?? after;
        if (warning.parentElement !== parent) parent.append(warning);
      }
      if (entry.target !== this.relist) below = true;
    }
    const submit = below && salesSubmitButton();
    if (submit) {
      const batch = location.pathname.endsWith("/batch");
      const text = batch
        ? "Some cards are below their configured minimums"
        : "This card is below its configured minimum";
      const warning = (this.summaryWarning ??= this.warning(text, "summary"));
      if (warning.textContent !== text) warning.textContent = text;
      if (batch) {
        if (submit.nextElementSibling !== warning) submit.after(warning);
      } else if (warning.nextElementSibling !== submit) submit.before(warning);
    } else {
      this.summaryWarning?.remove();
      this.summaryWarning = undefined;
    }
  }
  private updateVisibility(entry: Entry) {
    entry.host.hidden =
      !entry.reservedSize &&
      !entry.loading &&
      !entry.mineLoading &&
      !entry.body.children.length &&
      !entry.quickPrices.length &&
      !entry.priceSuccess &&
      !(entry.batchRow && entry.warning) &&
      !entry.error &&
      !entry.mineError;
  }
}
