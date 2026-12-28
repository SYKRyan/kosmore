import {
  MARKET_KEYS,
  originalCopy,
  copyMarket,
  marketKey,
  marketFinish,
  matchesMarket,
  marketHistory,
  numbering,
  type MarketKey,
} from "../shared/market-selection";
import { listingChoices, eligibleListing, type Candidate } from "./overlay-listings";
import { byQuestRarity, parseQuestRosters, questRarity, type QuestCard } from "./quests";
import { transferReceipt } from "../shared/transfer-receipt";
import { resolveMarket, mergeSample, type Sample } from "../shared/market-resolver";
import { measure, type NativeFeature } from "../shared/diagnostics";
import type { GridCount } from "../shared/collection-ownership";
import type { FactMessage } from "../shared/game-observations";
import { ALBUM_WRITE } from "../shared/game-observations";
import { FAMILIES_TTL, FRIENDS_TTL, type NativeReadCache } from "../shared/native-read-cache";
import {
  CardNotFoundError,
  validCardId,
  type CardView,
  type ServicesListing,
} from "../shared/services";
import {
  localSaleStatus,
  mostBidListing,
  pendingListingPrice,
  nativeSaleBaseline,
  type SaleBaseline,
  type SaleChange,
  type SaleChanges,
  type SaleStatusCache,
} from "../shared/sale-status";
import { request } from "../shared/messages";
import { summarizeAuctions } from "../shared/auction-summary";

import { finishOf } from "../shared/sale-observations";
import { validFinish } from "../shared/sale-status";
import { validRecordedListing, type ListingReceipt, type RecordedListing } from "./listing-capture";
import { ReadCache } from "../shared/cache";
import { AlbumCache, membershipAge } from "../shared/album-cache";
import { requestPriority, setRequestPriority } from "../shared/request-scheduler";
import { cachedFamilies, parseFamilyChoices } from "./families";
import { parseFamilyCounts, parseFamilyCountsPage, parseMilestones } from "./fusion";
import { parseFriends } from "./friends";
import { openingCopy } from "../shared/observed-copies";
import { availableCopy, newestCopies } from "../shared/owned-copies";
import {
  parseInterestPage,
  interestCounts,
  addInterestPage,
  completeInterestPages,
  interestQuery,
  wholeFamilyPages,
  type InterestPages,
  type InterestEntry,
} from "./trade-interest";
import {
  listingCopyId,
  auctionListingOutcome,
  initialListingLimits,
  listingPath,
  nextListingLimits,
  parseListingBatch,
  type PersonalListing,
  type TrackedListing,
  type TrackedListingHistory,
} from "./my-listings";
import type { Result } from "../shared/messages";
import type {
  Account,
  Album,
  AlbumAddResult,
  CardContext,
  Settings,
  CardInsights,
  KosmoraClient,
  OpeningCard,
  OwnedCopy,
  Finish,
  MarketHistory,
  AuctionPrice,
} from "../shared/types";
import {
  amount,
  object,
  parseAccount,
  parseAlbums,
  parseHistory,
  parseInsights,
  parseOpening,
  parseReadyPackIds,
  subjectId,
  uuid,
  text,
} from "./contracts";
export { ApiError } from "./native-transport";
import { ApiError, NativeTransport, documentTransport } from "./native-transport";
export interface BatchSalePrices {
  prices: Map<MarketKey, { history?: MarketHistory; lowestListing?: AuctionPrice }>;
  stale: boolean;
  fetchedAt?: number;
}
function definitiveWriteFailure(error: unknown) {
  return (
    error instanceof ApiError &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 408 &&
    error.status !== 409
  );
}
export class GameClient implements KosmoraClient {
  private reads = new ReadCache(40, 300_000);
  private familyCatalog = new ReadCache(1, FAMILIES_TTL);
  private pendingViews = new Map<string, Promise<Record<string, CardView>>>();
  private cardViews = new Map<string, CardView>();
  private privateViews = new Map<string, CardView>();
  private summaries = new WeakMap<
    CardView,
    Map<
      MarketKey,
      {
        mine?: CardView;
        changes?: SaleChanges;
        native?: SaleBaseline;
        value: NonNullable<ReturnType<typeof summarizeAuctions>>;
      }
    >
  >();
  private observedAuctions = new Map<string, PersonalListing>();
  private originals = new Map<string, { id: string; at: number }>();
  private observeOriginal(subject: string, copyId: string, at: number) {
    const previous = this.originals.get(subject);
    if (previous && previous.at > at) return;
    this.remember(this.originals, subject, { id: copyId.toLowerCase(), at });
  }
  resolveNumbering(context: CardContext, copyId = context.copyId) {
    if (!copyId || context.variant.fullArt || context.finishKnown === false) return;
    const id = copyId.toLowerCase(),
      subject = context.subjectId;
    const native = this.observedCards
      .get(subject)
      ?.copies.find((copy) => copy.id.toLowerCase() === id);
    const original = this.originals.get(subject);
    const known =
      (native && native.finishKnown !== false && !native.variant.fullArt
        ? numbering(native)
        : undefined) ??
      (context.serial !== undefined ? numbering(context) : undefined) ??
      (original ? original.id === id : undefined);
    if (known !== undefined) context.numberOne = known;
  }
  private observedOwners = new Map<string, string>();
  private observedCards = new Map<string, CardInsights>();
  private observedCardTimes = new Map<string, number>();
  private saleChanges = new Map<string, SaleChanges>();
  private saleBaselines = new Map<string, SaleBaseline>();
  private nativeSaleBaselines = new Map<string, SaleBaseline>();
  private finishBaselines = new WeakMap<SaleBaseline | CardView, Map<MarketKey, SaleBaseline>>();

  setSaleCache(cache?: SaleStatusCache) {
    this.saleChanges.clear();
    for (const [id, change] of Object.entries(cache?.changes ?? {})) {
      if (!change.subjectId) continue;
      const rows = this.saleChanges.get(change.subjectId) ?? {};
      rows[id] = change;
      this.saleChanges.set(change.subjectId, rows);
    }
    for (const [id, copies] of Object.entries(cache?.copies ?? {}))
      this.observeSaleBaseline(id, nativeSaleBaseline(copies));
    for (const id of this.saleChanges.keys()) this.shareListedCopies(id, cache?.copies[id]?.at);
  }
  private shareListedCopies(id: string, savedAt = 0) {
    const baseline = this.nativeSaleBaselines.get(id);
    if (
      !this.lastAccount ||
      !baseline?.auctionIds ||
      baseline.at < this.verifiedSince ||
      baseline.at <= savedAt
    )
      return;
    void this.listingRequest("listingCopiesObserved", this.lastAccount.key, id, undefined, {
      copies: {
        at: baseline.at,
        auctionIds: [...baseline.auctionIds],
        finishes: baseline.finishes,
      },
    }).catch(() => {});
  }
  saleStatus(id: string, finish?: MarketKey) {
    if (!this.lastAccount) return;
    const now = Date.now();
    const stored = finish
      ? this.finishBaseline(this.privateViews.get(id), finish, now)
      : this.saleBaselines.get(id);
    const observed = this.nativeSaleBaselines.get(id);
    const scoped = finish ? this.finishBaseline(observed, finish, now) : observed;
    const service = stored && (stored.until ?? Infinity) > now ? stored : undefined;
    const native = scoped && (scoped.until ?? Infinity) > now ? scoped : undefined;
    const baseline = native && native.at >= (service?.at ?? 0) ? native : service;
    const changes = this.saleChanges.get(id);
    return (
      (changes && localSaleStatus(changes, id, baseline, now, native, finish)) ??
      (baseline && baseline.count > 0)
    );
  }
  private finishBaseline(
    source: CardView | SaleBaseline | undefined,
    finish: MarketKey,
    now: number,
  ) {
    if (!source) return;
    let finishes = this.finishBaselines.get(source);
    const cached = finishes?.get(finish);
    if (cached && (cached.until ?? 0) > now) return cached;
    let baseline: SaleBaseline;
    if ("stale" in source) {
      if (!source.listings || (source.listingsUntil ?? 0) <= now) return;
      const rows = source.listings.filter(
        (row) => matchesMarket(finish, row) && Date.parse(row.endsAt) > now,
      );
      baseline = {
        at: source.listingsAsOf ?? 0,
        count: rows.length,
        topListing: mostBidListing(rows),
        until: Math.min(source.listingsUntil!, ...rows.map((row) => Date.parse(row.endsAt))),
      };
    } else {
      if (!source.finishes || !source.auctionIds || (source.until ?? 0) <= now) return;
      const ids = new Set([...source.auctionIds].filter((id) => source.finishes?.[id] === finish));
      if (!ids.size && [...source.auctionIds].some((id) => !source.finishes?.[id])) return;
      baseline = { ...source, count: ids.size, auctionIds: ids };
    }
    if (!finishes) this.finishBaselines.set(source, (finishes = new Map()));
    finishes.set(finish, baseline);
    return baseline;
  }
  private observeSaleBaseline(id: string, baseline: SaleBaseline) {
    const baselines = baseline.auctionIds ? this.nativeSaleBaselines : this.saleBaselines;
    if (baseline.at >= (baselines.get(id)?.at ?? 0)) this.remember(baselines, id, baseline);
  }
  private observedHistory = new Map<string, { history: MarketHistory; at: number }>();
  private observedInterest = new Map<string, InterestPages[]>();
  private ownedReads = new ReadCache(80, 30_000);
  private openingReads = new ReadCache(60);
  private packReads = new ReadCache(1, 0);
  private nativeOpenings = new Map<string, { at: number; cards: OpeningCard[] }>();
  private privateResetAt = 0;
  private accountReads = new ReadCache(1, 2_000);
  private listingListenersChanged = new Set<(ids?: ReadonlySet<string>) => void>();
  private familyCountReads = new ReadCache(40, 300_000);
  private transport: NativeTransport;
  private get scheduler() {
    return this.transport.scheduler;
  }
  private accountVersion = 0;
  onVerifiedAccount?: (account: Account) => void;
  onUnauthenticated?: () => void;
  private accountListeners = new Set<() => void>();
  private historyListeners = new Set<
    (subjectId: string, history: MarketHistory, loadedAt: number) => void
  >();
  private lastAccount?: Account;
  private verifiedSince = 0;
  private accountObservedAt = 0;
  private identityHint?: string;
  private lastIdentityAt = 0;
  private inventory?: { key: string; at: number; ids: string[] };

  get displayAccount() {
    return this.lastAccount;
  }

  observeIdentity(raw: unknown, at = Date.now()) {
    if (
      !Number.isSafeInteger(at) ||
      at > Date.now() ||
      at < this.lastIdentityAt ||
      at < this.verifiedSince
    )
      return this.identityHint;
    this.lastIdentityAt = at;
    let next: Account | undefined;
    try {
      next = parseAccount(raw);
    } catch {
      /* Signed out or incomplete identity. */
    }
    if (
      !next ||
      (this.lastAccount && next.key !== this.lastAccount.key) ||
      (this.identityHint && next.key !== this.identityHint)
    ) {
      const hadAccount = !!this.lastAccount;
      this.accountReads.clear();
      this.lastAccount = undefined;
      this.clearPrivateReads();
      if (hadAccount) for (const listener of this.accountListeners) listener();
    }
    this.identityHint = next?.key;
    // Page messages can invalidate identity. Only an isolated-world check unlocks private data.

    return next?.key;
  }

  observeInventory(raw: unknown, href: string, at = Date.now()) {
    if (
      href !== location.href ||
      !Number.isSafeInteger(at) ||
      at > Date.now() ||
      at < this.privateResetAt ||
      at < this.lastIdentityAt ||
      at < (this.inventory?.at ?? 0)
    )
      return;
    const data = object(raw);
    if (
      data.next ||
      data.cursor ||
      data.hasMore ||
      !Array.isArray(data.packs) ||
      (typeof data.total === "number" && data.total !== data.packs.length)
    )
      return;
    this.inventory = { key: href, at, ids: parseReadyPackIds(raw) };
    return this.inventory.ids;
  }

  async searchAtlas(query: string, signal: AbortSignal) {
    const q = query.trim();
    if (q.length < 2 || q.length > 100) throw Error("Enter 2–100 characters.");
    const result = object(
      await this.read(
        "/atlas?" + new URLSearchParams({ show: "drawn", q, limit: "36" }),
        signal,
        true,
      ),
    );
    if (!Array.isArray(result.items)) throw Error("Atlas search unavailable.");
    return result.items.slice(0, 36).map((item) => {
      const face = object(item);
      return {
        id: subjectId(face.subjectId),
        name: text(face.name),
        image: typeof face.picture === "string" ? face.picture : undefined,
      };
    });
  }
  async questRosters(id: string, signal: AbortSignal, currentRarity?: QuestCard["rarity"]) {
    const catalog = await this.cached(
      this.reads,
      "quest-rosters",
      async (shared) => parseQuestRosters(await this.read("/quests", shared, true)),
      signal,
      false,
      ["/quests"],
    );
    const matches = catalog.filter((quest) => quest.cards.some((card) => card.id === id));
    // Resolve missing names and rarities only for matching quests, once per subject.
    const details = new Map<string, QuestCard>();
    for (const quest of matches)
      for (const card of quest.cards) {
        const previous = details.get(card.id);
        const cached = this.cardViews.get(card.id)?.card;
        const observed = this.observedCards.get(card.id);
        details.set(card.id, {
          id: card.id,
          name: card.name ?? previous?.name ?? cached?.name ?? observed?.name,
          rarity:
            card.rarity ??
            previous?.rarity ??
            (card.id === id ? currentRarity : undefined) ??
            questRarity(cached?.rarity) ??
            questRarity(observed?.rarity),
        });
      }
    const ids = [...details.values()]
      .filter((card) => !card.rarity || (card.id !== id && !card.name))
      .map((card) => card.id);
    for (let i = 0; i < ids.length; i += 100) {
      signal.throwIfAborted();
      const batch = ids.slice(i, i + 100);
      const views = await request<Record<string, CardView>>({
        op: "servicesRead",
        ids: batch,
        interactive: true,
      }).catch(() => undefined);
      signal.throwIfAborted();
      for (const key of batch) {
        const card = views?.[key]?.card;
        if (!card) continue;
        const detail = details.get(key)!;
        detail.name ??= card.name;
        detail.rarity ??= questRarity(card.rarity);
      }
    }
    return matches.map((quest) => ({
      name: quest.name,
      cards: quest.cards.map((card) => details.get(card.id)!).sort(byQuestRarity),
    }));
  }
  async focusData(
    path: "/preferences" | "/quests" | "/full-art-requests" | "/fusion",
    signal?: AbortSignal,
  ) {
    return this.read(path, signal, true);
  }
  async replaceFocuses(ids: string[], signal: AbortSignal) {
    return this.send("/preferences/focus", "PUT", { focusFamilies: ids }, signal, true);
  }
  async verifiedCopy(
    subject: string,
    copyId: string,
    expectedAccount: string,
    signal?: AbortSignal,
  ) {
    const { copies } = await this.verifiedCard(subject, expectedAccount, signal);
    const copy = copies.find((item) => item.id === copyId);
    if (!copy) throw new Error("You no longer own this copy.");
    return copy;
  }
  private async verifiedCard(
    subject: string,
    expectedAccount: string,
    signal?: AbortSignal,
    feature: NativeFeature = "copy verification",
  ) {
    if ((await this.account(signal, true, feature)).key !== expectedAccount)
      throw new Error("Your Kosmora account changed. Reopen the tooltip.");
    const version = this.accountVersion;
    const at = Date.now();
    const raw = await this.read("/collection/" + subjectId(subject), signal, true, feature);
    const card = parseInsights(raw);
    if (card.subjectId !== subject || version !== this.accountVersion)
      throw new Error("Could not verify this card for the current account.");
    void this.cachePricingCollection(raw, true, at).catch(() => {});
    void this.observeCardDetails(raw, at);
    return card;
  }

  async listingChoices(
    id: string,
    name: string,
    finish: MarketKey,
    account: string,
    signal: AbortSignal,
    verify: boolean,
  ) {
    const { copies } = await this.verifiedCard(id, account, signal);
    const version = this.accountVersion;
    const rows = await listingChoices(
      id,
      name,
      finish,
      account,
      copies,
      (p) => this.read(p, signal, true),
      verify,
    );
    if (this.accountVersion !== version) throw Error("Account changed.");
    return rows;
  }
  async endListing(
    row: Candidate,
    name: string,
    account: string,
    signal: AbortSignal,
    permitted: () => boolean,
  ) {
    return navigator.locks.request(
      "kosmore.cancel." + account + "." + row.id,
      { ifAvailable: true },
      async (lock) => {
        if (!lock || !permitted()) throw Error("This auction is busy or no longer selected.");
        const fresh = (
          await this.listingChoices(
            row.subjectId,
            name,
            marketKey(row.finish, row.numberOne),
            account,
            signal,
            true,
          )
        ).find((v) => v.id === row.id);
        if (!fresh || !eligibleListing(fresh) || JSON.stringify(fresh) !== JSON.stringify(row))
          throw Error("The auction changed. Review the current bids and price.");
        const path = "/auctions/" + uuid(row.id);
        const detail = object(await this.read(path, signal, true));
        const live = object(detail.auction ?? detail);
        if (
          live.id !== row.id ||
          (live.instanceId != null && listingCopyId(live.instanceId) !== row.copyId) ||
          (live.copyId != null && listingCopyId(live.copyId) !== row.copyId) ||
          finishOf({ veil: live.veil, fullArt: live.fullArt ?? object(live.card).fullArt }) !==
            row.finish ||
          live.yours !== true ||
          live.state !== "open" ||
          live.bids !== 0 ||
          live.bestBid != null ||
          live.startPrice !== row.startPrice ||
          live.sealed ||
          Date.parse(String(live.endsAt)) !== Date.parse(row.endsAt) ||
          String(object(live.card).subjectId) !== row.subjectId
        )
          throw Error("Could not verify this open auction with zero bids.");
        if (
          (await this.account(signal, true)).key !== account ||
          !permitted() ||
          !eligibleListing(fresh)
        )
          throw Error("Reopen the listing to verify the current account.");
        signal.throwIfAborted();
        const submittedAt = Date.now();
        try {
          await this.send(path, "DELETE", undefined, undefined, true);
        } catch {
          const response = object(await this.read(path, undefined, true));
          const actual = object(response.auction ?? response);
          if (actual.id !== row.id || actual.state !== "cancelled" || actual.yours !== true)
            throw Error("Cancellation unconfirmed. Check the native auction before trying again.");
        }
        if (this.displayAccount?.key === account) {
          await this.captureListings([{ ...row, auctionId: row.id, submittedAt }], {
            canceled: true,
            confirmedAt: Date.now(),
          }).catch(() => {});
          this.listingsChanged(account, new Set([row.subjectId]));
        }
      },
    );
  }
  async relistCopy(row: Candidate, account: string, signal: AbortSignal) {
    const { copies, rarity } = await this.verifiedCard(row.subjectId, account, signal, "sales");
    const copy = copies.find((item) => item.id === row.copyId);
    if (
      !copy ||
      !availableCopy(copy) ||
      copy.finishKnown === false ||
      finishOf(copy.variant) !== row.finish
    )
      throw Error("The original copy is not available to relist yet.");
    return { copy, rarity };
  }
  async listingQuote(copyId: string, price: string, signal: AbortSignal) {
    const reply = object(
      await this.send(
        "/auctions/quote",
        "POST",
        {
          instanceId: uuid(copyId),
          startPrice: amount(price),
        },
        signal,
      ),
    );
    const fees = Object.entries(object(reply.listingFees))
      .filter(
        ([hours, fee]) =>
          /^[1-9]\d*$/.test(hours) && Number.isSafeInteger(Number(hours)) && fee != null,
      )
      .map(([hours, fee]) => ({ durationHours: Number(hours), expectedFee: amount(fee) }));
    if (!fees.length) throw Error("No listing durations are available for this price.");
    return fees;
  }
  async relist(
    row: Candidate,
    account: string,
    offer: { startPrice: string; durationHours: number; expectedFee: string },
    signal: AbortSignal,
  ) {
    const { copy } = await this.relistCopy(row, account, signal);
    signal.throwIfAborted();
    const submittedAt = Date.now();
    let auctionId: string;
    try {
      const result = object(
        await this.send("/auctions", "POST", { instanceId: copy.id, ...offer }),
      );
      if (
        result.ok === false ||
        result.auctionId === row.id ||
        (result.instanceId != null && result.instanceId !== copy.id)
      )
        throw Error();
      auctionId = uuid(result.auctionId);
    } catch (error) {
      if (
        definitiveWriteFailure(error) ||
        (error instanceof ApiError && error.code === "quote_changed")
      )
        throw error;
      // A timeout or malformed receipt can follow a committed write. Never replay it.
      const fresh = await this.verifiedCopy(row.subjectId, copy.id, account).catch(() => undefined);
      if (!fresh?.auctionId || fresh.auctionId === row.id || fresh.state !== "listed")
        throw Error("Listing unconfirmed. Check My auctions before trying again.");
      auctionId = fresh.auctionId;
      const live = await this.read("/auctions/" + auctionId, undefined, true)
        .then((data) => object(object(data).auction ?? data))
        .catch(() => undefined);
      if (live?.id !== auctionId || live.yours !== true || live.startPrice !== offer.startPrice)
        throw Error("Listing unconfirmed. Check My auctions before trying again.");
    }
    if (this.displayAccount?.key === account) {
      await this.captureListings(
        [
          {
            auctionId,
            subjectId: row.subjectId,
            copyId: copy.id,
            finish: row.finish,
            startPrice: offer.startPrice,
            submittedAt,
          },
        ],
        { confirmedAt: Date.now() },
      ).catch(() => {});
      this.listingsChanged(account, new Set([row.subjectId]));
    }
  }
  async ownAuctionFor(
    id: string,
    finish: MarketKey,
    expectedAccount: string,
    signal: AbortSignal,
    displayed?: ServicesListing,
  ) {
    if ((await this.account(signal, true)).key !== expectedAccount)
      throw new Error("Your Kosmora account changed. Try the badge again.");
    const version = this.accountVersion;
    if (!displayed) {
      const details = parseInsights(await this.read("/collection/" + subjectId(id), signal, true));
      if (details.subjectId !== id || version !== this.accountVersion)
        throw new Error("Could not verify this card for the current account.");
      const listed = details.copies.filter(
        (copy) => copy.auctionId && copy.finishKnown !== false && copyMarket(copy) === finish,
      );
      if (listed.length === 1) return listed[0].auctionId!;
    }

    // Services listing IDs are opaque. Only native owned auctions have game-page URLs.
    let limits = { selling: 50, sold: 1, unsold: 1 };
    for (;;) {
      const batch = parseListingBatch(
        await this.read(listingPath(limits), signal, true),
        expectedAccount,
        limits,
      );
      if (version !== this.accountVersion) throw new Error("Your Kosmora account changed.");
      const matches = batch.listings.filter(
        (row) =>
          row.subjectId === id &&
          matchesMarket(finish, row) &&
          row.group === "selling" &&
          row.state === "open" &&
          Date.parse(row.endsAt) > Date.now(),
      );
      if (batch.counts.selling >= batch.totals.selling) {
        const candidates = displayed
          ? matches.filter(
              (row) =>
                row.startPrice === displayed.startPrice &&
                Date.parse(row.endsAt) === Date.parse(displayed.endsAt),
            )
          : matches;
        // A fresh bid can change the count after the badge was drawn. Use the
        // displayed count to disambiguate otherwise identical listings.
        const sameBids = displayed && candidates.filter((row) => row.bids === displayed.bids);
        const selected = mostBidListing(sameBids?.length ? sameBids : candidates);
        if (!selected) throw new Error("The displayed auction is no longer available.");
        return selected.id;
      }
      limits = nextListingLimits(batch, ["selling"]);
    }
  }

  private writes = new Set<string>();
  constructor(
    fetcher?: typeof fetch,
    private nativeReads?: NativeReadCache,
    private albumCache = new AlbumCache(),
  ) {
    this.transport = fetcher ? new NativeTransport(fetcher) : documentTransport();
  }
  onAccountChange(listener: () => void) {
    this.accountListeners.add(listener);
  }
  /** Price histories as they arrive from the network (not cache hits), with fetch time. */
  onHistoryLoaded(listener: (subjectId: string, history: MarketHistory, loadedAt: number) => void) {
    this.historyListeners.add(listener);
    return () => this.historyListeners.delete(listener);
  }
  private clearPrivateReads() {
    this.accountVersion++;
    this.transport.invalidate();
    this.inventory = undefined;
    this.privateResetAt = Date.now();
    this.nativeOpenings.clear();
    this.clearServiceViews();
    this.observedCards.clear();
    this.originals.clear();
    this.observedCardTimes.clear();
    this.saleChanges.clear();
    this.observedOwners.clear();
    this.observedAuctions.clear();
    this.stageNearby?.([]);
    this.observedInterest.clear();
    this.observedCounts.clear();
    for (const cache of [
      this.reads,
      this.ownedReads,
      this.openingReads,
      this.packReads,
      this.familyCountReads,
    ])
      cache.clear();
  }
  private cached<T>(
    cache: ReadCache,
    key: string,
    load: (signal: AbortSignal) => Promise<T>,
    signal?: AbortSignal,
    fresh = false,
    paths: string[] = [],
  ) {
    const scopedKey = `${this.lastAccount?.key}:${key}`;
    const priority = requestPriority(signal);
    if (priority !== "background") {
      const pending = cache.pendingSignal(scopedKey);
      if (pending && requestPriority(pending) !== "interactive")
        setRequestPriority(pending, priority);
      for (const path of paths) this.scheduler.promote(path, priority);
    }
    if (!fresh && (cache.hasPending(scopedKey) || cache.peek(scopedKey)?.stale === false))
      measure("Display cache hits");
    const version = this.accountVersion;
    return cache.get(
      scopedKey,
      async (shared) => {
        setRequestPriority(shared, requestPriority(signal));
        const result = await load(shared);
        if (version !== this.accountVersion)
          throw new DOMException("Your Kosmora account changed. Reopen the popup.", "AbortError");
        return result;
      },
      fresh,
      signal,
    );
  }
  private read(path: string, signal?: AbortSignal, independent = false, feature?: NativeFeature) {
    return this.send(path, "GET", undefined, signal, independent, feature);
  }
  private async send(
    path: string,
    method: "GET" | "POST" | "DELETE" | "PUT",
    body?: unknown,
    signal?: AbortSignal,
    independent = false,
    feature?: NativeFeature,
  ) {
    const startedAt = Date.now(),
      version = this.accountVersion;
    try {
      return await (method === "GET"
        ? this.transport.read(path, signal, independent, this.lastAccount?.key, feature)
        : this.transport.send(path, method, body, signal));
    } catch (r) {
      if (r instanceof ApiError) {
        if (
          r.status === 401 &&
          version === this.accountVersion &&
          startedAt >= this.verifiedSince
        ) {
          const hadAccount = !!this.lastAccount;
          this.lastAccount = undefined;
          this.accountReads.clear();
          this.clearPrivateReads();
          if (hadAccount || path === "/me") this.onUnauthenticated?.();
          if (hadAccount) for (const listener of this.accountListeners) listener();
        }
      }
      throw r;
    }
  }
  private acceptVerifiedAccount(next: Account) {
    const firstVerification = !this.lastAccount;
    const changed = !!this.lastAccount && next.key !== this.lastAccount.key;
    if (changed || (this.identityHint && this.identityHint !== next.key)) this.clearPrivateReads();
    this.identityHint = next.key;
    this.lastAccount = next;
    this.accountObservedAt = Date.now();
    if (firstVerification || changed) this.verifiedSince = this.accountObservedAt;
    if (changed) for (const listener of this.accountListeners) listener();
    if (firstVerification || changed) this.onVerifiedAccount?.(next);
    if (firstVerification) this.listingsChanged(next.key);
    return next;
  }
  observeCollectionVerification(check: Promise<Account>) {
    const version = this.accountVersion;
    const hint = this.identityHint;
    void check
      .then((next) => {
        if (
          version === this.accountVersion &&
          (this.identityHint === hint || this.identityHint === next.key)
        )
          this.acceptVerifiedAccount(next);
      })
      .catch(() => {});
  }

  async account(signal?: AbortSignal, fresh = true, feature?: NativeFeature): Promise<Account> {
    if (fresh) {
      const version = this.accountVersion;
      const next = parseAccount(await this.read("/me", signal, true, feature));
      if (version !== this.accountVersion)
        throw new DOMException("The account session changed while it was loading.", "AbortError");
      this.accountReads.clear();
      return this.acceptVerifiedAccount(next);
    }
    signal?.throwIfAborted();
    if (this.lastAccount && Date.now() - this.accountObservedAt < 30_000) {
      measure("Display cache hits");
      return this.lastAccount;
    }
    const priority = requestPriority(signal);
    if (priority !== "background") {
      const pending = this.accountReads.pendingSignal("account");
      if (pending && requestPriority(pending) !== "interactive")
        setRequestPriority(pending, priority);
      this.scheduler.promote("/me", priority);
    }
    return this.accountReads.get(
      "account",
      async (shared) => {
        setRequestPriority(shared, requestPriority(signal));
        const version = this.accountVersion;
        const next = parseAccount(await this.read("/me", shared, false, feature));
        if (version !== this.accountVersion)
          throw new DOMException("The account session changed while it was loading.", "AbortError");
        return this.acceptVerifiedAccount(next);
      },
      false,
      signal,
    );
  }
  clearServiceViews() {
    this.reviewPeeks.clear();
    this.cardViews.clear();
    this.privateViews.clear();
    this.pendingViews.clear();
    this.saleBaselines.clear();
    this.nativeSaleBaselines.clear();
  }
  async syncPriceTiming(ids: string[]) {
    // Avoid waking tabs that have no local market view. A delayed public read
    // can still be in flight when the worker commits the revalidation.
    const account = this.lastAccount?.key,
      version = this.accountVersion;
    const interested = ids.filter(
      (id) =>
        this.cardViews.has(id) ||
        this.pendingViews.has(id) ||
        this.pendingViews.has(id + ":mine") ||
        this.reviewPeeks.has(id),
    );
    const applied = new Set<string>();
    if (!interested.length) return applied;
    const views = await request<Record<string, CardView>>({
      op: "servicesPeek",
      ids: interested,
      account,
    });
    if (version !== this.accountVersion) return applied;
    for (const id of interested) {
      const view = views[id],
        old = this.cardViews.get(id);
      if (!view?.card || this.preferCached(old, view)) continue;
      this.remember(this.cardViews, id, { ...view, listings: undefined });
      if (
        account &&
        view.listings &&
        (this.privateViews.get(id)?.listingsAsOf ?? 0) <= (view.listingsAsOf ?? 0)
      )
        this.remember(this.privateViews, id, view);
      applied.add(id);
    }
    return applied;
  }
  private preferCached(old: CardView | undefined, next: CardView) {
    if (!old || next.accessBlocked) return false;
    if (old.fetchedAt !== next.fetchedAt) return (old.fetchedAt ?? 0) > (next.fetchedAt ?? 0);
    if (old.until !== next.until && Math.max(old.until, next.until) > Date.now())
      return old.until > next.until;
    return (old.sampledAt ?? 0) > (next.sampledAt ?? 0);
  }
  serviceCardChanged(id: string, fetchedAt?: number) {
    this.reviewPeeks.delete(id);
    const view = this.cardViews.get(id);
    if (
      view &&
      !view.stale &&
      view.until > Date.now() &&
      view.fetchedAt === fetchedAt &&
      fetchedAt !== undefined
    )
      return false;
    this.cardViews.delete(id);
    this.privateViews.delete(id);
    this.pendingViews.delete(id);
    this.pendingViews.delete(id + ":mine");
    this.pendingViews.delete(id + ":peek");
    return true;
  }
  async observeCardIds(ids: string[], prefetch = false) {
    const batches = [];
    for (let i = 0; i < ids.length; i += 500)
      batches.push(
        request({
          op: prefetch ? "servicesPrefetch" : "servicesObserve",
          ids: ids.slice(i, i + 500),
        }).catch(() => {}),
      );
    await Promise.all(batches);
  }
  private reviewPeeks = new Map<string, Promise<void>>();
  peekReviewCard(id: string) {
    const view = this.cardViews.get(id);
    if (view && !view.stale && view.until > Date.now()) return view.card;
  }
  async prepareReviewCards(ids: string[], signal: AbortSignal) {
    const needed = [...new Set(ids)].filter((id) => !this.peekReviewCard(id));
    const version = this.accountVersion;
    const account = this.lastAccount?.key;
    const waiting = new Set<Promise<void>>();
    const missing = needed.filter((id) => {
      const pending = this.reviewPeeks.get(id);
      if (pending) waiting.add(pending);
      return !pending;
    });
    for (let start = 0; start < missing.length; start += 100) {
      const batch = missing.slice(start, start + 100);
      const pending = request<Record<string, CardView>>({ op: "servicesPeek", ids: batch, account })
        .then((views) => {
          if (signal.aborted || this.accountVersion !== version) return;
          for (const id of batch) {
            const view = views[id];
            if (
              !view?.card ||
              this.reviewPeeks.get(id) !== pending ||
              this.preferCached(this.cardViews.get(id), view)
            )
              continue;
            this.remember(this.cardViews, id, { ...view, listings: undefined });
            if (
              account &&
              this.lastAccount?.key === account &&
              view.listings &&
              (this.privateViews.get(id)?.listingsAsOf ?? -1) <= (view.listingsAsOf ?? 0)
            )
              this.remember(this.privateViews, id, view);
          }
        })
        .finally(() => {
          for (const id of batch)
            if (this.reviewPeeks.get(id) === pending) this.reviewPeeks.delete(id);
        });
      for (const id of batch) this.reviewPeeks.set(id, pending);
      waiting.add(pending);
    }
    await Promise.all(waiting);
  }
  stageNearby?: (ids: string[]) => void;
  collectionCards(ids: string[], ahead: boolean) {
    if (!ahead) this.stageNearby?.(ids);
    return request<string[]>({
      op: ahead ? "servicesCollectionAhead" : "servicesCollectionVisible",
      ids,
    }).catch(() => []);
  }
  async observeCardDetails(raw: unknown, startedAt = Date.now()) {
    try {
      if (this.lastAccount && startedAt < this.verifiedSince) return;
      const card = parseInsights(raw);
      if ((this.observedCardTimes.get(card.subjectId) ?? -1) > startedAt) return;
      this.remember(this.observedCardTimes, card.subjectId, startedAt);
      const owner = this.lastAccount?.key ?? this.identityHint;
      const first = originalCopy(card.copies);
      if (first) this.observeOriginal(card.subjectId, first, startedAt);
      else {
        const known = this.originals.get(card.subjectId);
        if (
          known &&
          card.copies.some(
            (c) => c.id.toLowerCase() === known.id && (numbering(c) === false || c.variant.fullArt),
          )
        )
          this.originals.delete(card.subjectId);
      }
      if (owner) {
        const copies = {
          at: startedAt,
          finishes: Object.fromEntries(
            card.copies.flatMap((copy) =>
              copy.auctionId && copy.finishKnown !== false
                ? [[copy.auctionId.toLowerCase(), copyMarket(copy)]]
                : [],
            ),
          ),
          auctionIds: card.copies.flatMap((copy) =>
            copy.auctionId ? [copy.auctionId.toLowerCase()] : [],
          ),
        };
        const previouslyListed = this.nativeSaleBaselines.get(card.subjectId)?.count;
        this.observeSaleBaseline(card.subjectId, nativeSaleBaseline(copies));
        if (previouslyListed || copies.auctionIds.length || this.saleChanges.has(card.subjectId))
          this.shareListedCopies(card.subjectId);
      }
      this.remember(this.observedCards, card.subjectId, card);
      if (owner) this.remember(this.observedOwners, card.subjectId, owner);
      else this.observedOwners.delete(card.subjectId);
    } catch {}
  }

  async observeFacts({ path, startedAt: at, data }: FactMessage) {
    if (typeof path !== "string" || !Number.isSafeInteger(at) || at <= 0 || at > Date.now()) return;
    const url = new URL(path, "https://kosmora.io");
    if (url.origin !== "https://kosmora.io") return;
    if (path === "/api/atlas/families")
      return this.nativeReads?.observe("families.v2", FAMILIES_TTL, parseFamilyChoices(data), at);
    if (path === "/api/families")
      return this.nativeReads?.observe("milestones", 300_000, parseMilestones(data), at);
    const account = this.lastAccount?.key;
    if (!account || at < this.verifiedSince) return;
    if (path === "/api/transfer-receipt") {
      const receipt = transferReceipt(data);
      if (receipt?.handle === account) await this.cacheCardObservation("transfer", receipt, at);
      return;
    }
    if (path === "/api/friends")
      return this.nativeReads?.observe("friends." + account, FRIENDS_TTL, parseFriends(data), at);
    if (path === "/api/talents3") {
      const expert = object(data).expert;
      if (typeof expert === "boolean")
        return this.nativeReads?.observe("talents." + account, 30_000, expert, at);
    }
    if (url.pathname === "/api/me/families") {
      const counts = parseFamilyCounts(data);
      const key = canonicalFamilyQuery(url.searchParams);
      if ((this.observedCounts.get(key)?.at ?? 0) < at)
        this.remember(this.observedCounts, key, { at, counts, total: object(data).total });
    }
    if (path === "/api/fusion/copies") return this.cachePricingCollection(data, false, at);
    const album = ALBUM_WRITE.exec(path);
    if (album) {
      const id = uuid(album[1]),
        row = object(data),
        subject = album[2] ?? row.subject;
      if (
        validCardId(subject) &&
        (album[2] ? row.removed === true : row.added === 0 || row.added === 1)
      )
        return this.albumCache.confirm(account, subject, { [id]: !album[2] }, at, at);
      return this.albumCache.invalidate(account, id, at);
    }
  }
  private observedCounts = new Map<
    string,
    { at: number; counts: Map<string, number>; total: unknown }
  >();
  private observedFamilyPage(path: string) {
    const found = this.observedCounts.get(
      canonicalFamilyQuery(new URL(path, "https://kosmora.io").searchParams),
    );
    return found && Date.now() - found.at < 300_000 ? found : undefined;
  }
  // While the first verified session is pending, only the current grid may use
  // its own counts. They are never credentials or a source of actionable copy IDs.
  visibleOwnership?: (id: string) => GridCount | undefined;
  canCacheCollection(at: number) {
    return (
      !!this.lastAccount && Number.isSafeInteger(at) && at >= this.verifiedSince && at <= Date.now()
    );
  }
  async cachePricingCollection(
    raw: unknown,
    detail: boolean,
    at: number,
    displayed = false,
    counts?: GridCount[],
  ) {
    if (!Number.isSafeInteger(at) || at > Date.now()) return;
    const owner = this.lastAccount;
    if (!owner || at < this.verifiedSince) return;
    await chrome.runtime.sendMessage({
      op: "pricingCollectionObserved",
      account: owner.key,
      at,
      detail,
      raw,
      displayed,
      counts,
    });
  }
  async cacheCardObservation(
    source: "album" | "fusion" | "transfer" | "sale",
    raw: unknown,
    at: number,
    album?: string,
  ) {
    const owner = this.lastAccount;
    if (!owner || !Number.isSafeInteger(at) || at < this.verifiedSince || at > Date.now()) return;
    await chrome.runtime.sendMessage({
      op: "cardResponseObserved",
      source,
      account: owner.key,
      at,
      raw,
      album,
    });
  }

  private pendingHighlightReads = new Map<
    Set<string>,
    {
      target: PolicyTarget;
      accountVersion: number;
      signal: AbortSignal;
      resolve: (data: PricingData) => void;
      reject: (error: unknown) => void;
    }[]
  >();

  private highlightSnapshot(
    target: PolicyTarget,
    fields: Set<string>,
    threshold: number,
    signal: AbortSignal,
  ) {
    signal.throwIfAborted();
    const needs = policyInputs(target, fields, false);
    if (
      !needs.market &&
      !needs.sales &&
      !(this.lastAccount && (needs.native || needs.latest || needs.discount))
    )
      return Promise.resolve<PricingData>({});
    return new Promise<PricingData>((resolve, reject) => {
      const entry = { target, signal, resolve, reject, accountVersion: this.accountVersion };
      const pending = this.pendingHighlightReads.get(fields);
      if (pending) {
        pending.push(entry);
        return;
      }
      const batch = [entry];
      this.pendingHighlightReads.set(fields, batch);
      queueMicrotask(async () => {
        this.pendingHighlightReads.delete(fields);
        const active = batch.filter((item) => {
          if (!item.signal.aborted && item.accountVersion === this.accountVersion) return true;
          item.reject(new DOMException("Card changed.", "AbortError"));
          return false;
        });
        try {
          const rows = await this.pricingBatch(
            active.map((item) => item.target),
            fields,
            threshold,
            new AbortController().signal,
            false,
          );
          active.forEach((item, index) =>
            item.signal.aborted ? item.reject(item.signal.reason) : item.resolve(rows[index]),
          );
        } catch (error) {
          active.forEach((item) => item.reject(error));
        }
      });
    });
  }

  async highlightValues(
    context: CardContext,
    fields: Set<string>,
    settings: Settings,
    signal: AbortSignal,
    onExpiry?: (at: number) => void,
  ) {
    const target: PolicyTarget = {
      isMine: context.isMine,
      serial: context.serial,
      subjectId: context.subjectId,
      name: context.name,
      rarity: context.rarity,
      displayedOwnedMinimum: context.displayedOwnedMinimum,
      variant: context.finishKnown === false ? undefined : context.variant,
      numberOne: context.numberOne,
      copyId: context.copyId,
      albumId: /^\/albums\/([a-f0-9-]{36})$/i.exec(location.pathname)?.[1]?.toLowerCase(),
    };
    if (!target.copyId && context.surface === "summary") {
      target.openingIds = context.openingIds.length
        ? context.openingIds
        : this.lastAccount?.currentOpeningId
          ? [this.lastAccount.currentOpeningId]
          : [];
      target.entryIndex = context.entryIndex;
    }
    const data = await this.highlightSnapshot(
      target,
      fields,
      settings.salesDiscountThreshold,
      signal,
    );
    if (
      onExpiry &&
      [...auctionFields, "DiscountPrice", "IsEligibleForDiscount"].some((field) =>
        fields.has("Card." + field),
      )
    ) {
      const finish = finishOf(context.variant),
        asOf = data.asOf ?? Date.now();
      let expires = Infinity;
      for (const row of [...(data.view?.card?.auctions ?? []), ...(data.view?.listings ?? [])]) {
        const end = Date.parse(row.endsAt);
        if (
          end > asOf &&
          (matchesMarket(finish, row) ||
            fields.has("Card.DiscountPrice") ||
            fields.has("Card.IsEligibleForDiscount"))
        )
          expires = Math.min(expires, end);
      }
      if (Number.isFinite(expires)) onExpiry(expires);
    }
    if (fields.has("Card.OwnedCopyCount")) {
      if (!this.lastAccount) data.ownedStacks = this.visibleOwnership?.(context.subjectId)?.stacks;
      // A stale badge in another tab cannot override a newer exact observation.
      if (data.ownedStacks?.[finishOf(context.variant)]?.exact)
        target.displayedOwnedMinimum = undefined;
    }
    return pricingValues(target, data, settings, target.variant);
  }

  async pricingBatch(
    targets: PolicyTarget[],
    fields: Set<string>,
    threshold: number,
    signal: AbortSignal,
    minimums = true,
  ): Promise<PricingData[]> {
    signal.throwIfAborted();
    const version = this.accountVersion,
      account = this.lastAccount?.key;
    const result: PricingData[] = targets.map(() => ({}));
    const needed = targets.flatMap((target, index) => {
      const inputs = policyInputs(target, fields, minimums);
      return inputs.market ||
        inputs.sales ||
        (account && (inputs.latest || inputs.discount || inputs.native))
        ? [index]
        : [];
    });
    for (let i = 0; i < needed.length; i += 100) {
      const indices = needed.slice(i, i + 100);
      const snapshots: PricingData[] | null = await chrome.runtime.sendMessage({
        op: "policySnapshots",
        targets: indices.map((index) => targets[index]),
        fields: [...fields],
        threshold,
        minimums,
        account,
      });
      signal.throwIfAborted();
      if (version !== this.accountVersion || account !== this.lastAccount?.key)
        throw new Error("The Kosmora account changed.");
      if (snapshots?.length !== indices.length)
        throw new Error("The local policy cache is unavailable.");
      indices.forEach((index, j) => {
        result[index] = snapshots[j];
      });
    }
    return result;
  }
  async pricingData(
    target: PolicyTarget,
    fields: Set<string>,
    threshold: number,
    signal: AbortSignal,
    minimums = true,
  ) {
    return (await this.pricingBatch([target], fields, threshold, signal, minimums))[0];
  }

  hasObservedCopies(id: string) {
    return !!this.observedOwners.get(id) && !!this.observedCards.get(id)?.copies.length;
  }
  async syncMarket(id: string) {
    const samples = (await chrome.runtime.sendMessage({ op: "marketSamples", id })) as Sample[];
    for (const sample of samples ?? []) this.acceptMarket(id, sample);
  }
  private acceptMarket(id: string, sample: Sample) {
    const key = id + ":" + sample.history.finish;
    this.remember(this.observedHistory, key, mergeSample(sample, this.observedHistory.get(key)));
  }
  private resolved(id: string, key: MarketKey, view?: CardView) {
    const finish = marketFinish(key);
    const local = this.observedHistory.get(id + ":" + finish);
    const saved = view?.samples?.find((s) => s.history.finish === finish);
    return marketHistory(
      key,
      view?.card,
      resolveMarket(
        finish,
        view?.card?.markets[finish],
        view?.fetchedAt,
        local && saved ? mergeSample(local, saved) : (local ?? saved),
      ),
    );
  }
  observeMarketHistory(id: string, finish: Finish, raw: unknown, at = Date.now()) {
    try {
      const history = parseHistory(raw, finish);
      if (!Number.isSafeInteger(at) || at <= 0 || at > Date.now()) return;
      const previous = this.observedHistory.get(id + ":" + finish);
      this.acceptMarket(id, { history, at });
      if (globalThis.chrome?.runtime)
        void chrome.runtime
          .sendMessage({ op: "marketSalesObserved", id, finish, raw, at })
          .catch(() => {});
      if (!previous || previous.at < at)
        for (const listener of this.historyListeners) listener(id, history, at);
    } catch {
      measure("Invalid observations");
    }
  }
  async observeCollection(path: string, raw: unknown, at = Date.now()) {
    const account = this.lastAccount?.key;
    if (!account || !Number.isSafeInteger(at) || at < this.verifiedSince || at > Date.now()) return;
    try {
      const scope = interestQuery(path);
      if (!scope) return;
      const { family, query, cursor } = scope;
      const page = parseInterestPage(raw);
      const key = "kosmore.interestPages." + account + "." + family;
      const version = this.accountVersion;
      const storage = globalThis.chrome?.storage?.local;
      const write = async () => {
        const scopes: InterestPages[] =
          (storage
            ? ((await storage.get(key))[key] as InterestPages[] | undefined)
            : this.observedInterest.get(family)) ?? [];
        const previous = scopes.find((scope) => scope.query === query);
        if (version !== this.accountVersion) return;
        const next = addInterestPage(previous, query, cursor, { at, page });
        if (!next || next === previous) return;
        const updated = [next, ...scopes.filter((scope) => scope.query !== query)].slice(0, 20);
        this.remember(this.observedInterest, family, updated);
        if (storage) await storage.set({ [key]: updated });
      };
      if (storage && navigator.locks) await navigator.locks.request(key, write);
      else await write();
    } catch {}
  }
  private remember<T>(values: Map<string, T>, key: string, value: T) {
    values.delete(key);
    values.set(key, value);
    if (values.size > 500) values.delete(values.keys().next().value!);
  }
  private async serviceView(id: string, signal?: AbortSignal, includeMyListings = false) {
    id = subjectId(id);
    signal?.throwIfAborted();
    const cached = this.cardViews.get(id);
    // Private snapshots are installed only after the worker checks the game account.
    const mine = this.privateViews.get(id);
    if (
      includeMyListings &&
      this.lastAccount &&
      mine &&
      (mine.listingsUntil ?? 0) > Date.now() &&
      cached &&
      !cached.stale &&
      cached.until > Date.now()
    )
      return mine.card === cached.card
        ? mine
        : {
            ...cached,
            listings: mine.listings,
            listingsUntil: mine.listingsUntil,
            listingsAsOf: mine.listingsAsOf,
          };
    if (!includeMyListings && cached && !cached.stale && cached.until > Date.now()) return cached;
    const view = await this.readServiceView(id, includeMyListings ? "mine" : "public", signal);
    if (!view) throw new Error("Connect KosMore Services in Settings to load card data.");
    return view;
  }
  private async readServiceView(
    id: string,
    mode: "public" | "mine" | "peek",
    signal?: AbortSignal,
  ) {
    signal?.throwIfAborted();
    const version = this.accountVersion;
    if (mode === "public") this.stageNearby?.([id]);
    const pendingKey = mode === "public" ? id : id + ":" + mode;
    let pending = this.pendingViews.get(pendingKey);
    if (!pending) {
      const account = this.lastAccount?.key;
      const read = request<Record<string, CardView>>({
        op: mode === "peek" ? "servicesPeek" : "servicesRead",
        ids: [id],
        collection: /^\/collection\/?$/.test(location.pathname),
        account: mode === "public" ? undefined : account,
        includeMyListings: mode === "mine",
        interactive: requestPriority(signal) === "interactive",
      })
        .then((result) => {
          let view = result[id];
          const latest = this.cardViews.get(id);
          if (
            latest &&
            view &&
            (this.preferCached(latest, view) ||
              (latest.card &&
                !view.card &&
                !view.missing &&
                !view.accessBlocked &&
                !latest.stale &&
                latest.until > Date.now()))
          )
            view = result[id] = {
              ...latest,
              listings: view.listings,
              listingsUntil: view.listingsUntil,
              listingsAsOf: view.listingsAsOf,
            };
          if (view?.fetchedAt) measure("Market age ms", Date.now() - view.fetchedAt);
          else measure("Market missing");
          if (mode === "mine" && account) {
            if (view?.listingsAsOf)
              measure("Private listings age ms", Date.now() - view.listingsAsOf);
            else measure("Private listings missing");
          }
          if (
            this.pendingViews.get(pendingKey) === read &&
            view &&
            version === this.accountVersion
          ) {
            this.remember(this.cardViews, id, { ...view, listings: undefined });
            if (
              account &&
              this.lastAccount?.key === account &&
              view.listings &&
              (this.privateViews.get(id)?.listingsAsOf ?? 0) <= (view.listingsAsOf ?? 0) &&
              mode !== "public"
            ) {
              this.remember(this.privateViews, id, view);
            }
          }
          return result;
        })
        .finally(() => {
          if (this.pendingViews.get(pendingKey) === read) this.pendingViews.delete(pendingKey);
        });
      this.pendingViews.set(pendingKey, (pending = read));
    }
    const result = await pending;
    signal?.throwIfAborted();
    if (version !== this.accountVersion)
      throw new DOMException("The Kosmora account changed.", "AbortError");
    return result[id];
  }
  async refreshCachedCard(id: string, signal?: AbortSignal) {
    return this.readServiceView(id, "peek", signal);
  }
  async readBatchSalePrices(
    ids: string[],
    includeAuctions: boolean,
    signal: AbortSignal,
    receive: (id: string, prices: BatchSalePrices | Error) => void,
  ) {
    if (includeAuctions && this.identityHint && !this.lastAccount)
      await this.account(signal, false).catch(() => {});
    signal.throwIfAborted();
    const version = this.accountVersion;
    const account = includeAuctions ? this.lastAccount?.key : undefined;
    const load = async (batch: string[]) => {
      const cached = await request<Record<string, CardView>>({
        op: "servicesPeek",
        ids: batch,
        account,
      });
      const refresh: string[] = [];
      const fresh = new Set<string>();
      const deliver = (id: string, view?: CardView) => {
        signal.throwIfAborted();
        if (version !== this.accountVersion) throw new Error("Your Kosmora account changed.");
        if (
          !view?.card &&
          !view?.samples?.length &&
          !(view?.missing && !view.stale && !view.accessBlocked)
        ) {
          receive(id, new Error("Could not load market prices."));
          return;
        }
        const newer = this.cardViews.get(id);
        if (newer && this.preferCached(newer, view))
          view = {
            ...newer,
            listings: view.listings,
            listingsAsOf: view.listingsAsOf,
            listingsUntil: view.listingsUntil,
          };
        else this.remember(this.cardViews, id, { ...view, listings: undefined });
        if (
          account &&
          view.listings &&
          (this.privateViews.get(id)?.listingsAsOf ?? 0) <= (view.listingsAsOf ?? 0)
        )
          this.remember(this.privateViews, id, view);
        receive(id, this.salePricesFromView(id, view, includeAuctions));
      };
      for (const id of batch) {
        const view = cached[id];
        if (view && !view.stale && (view.card || view.missing)) {
          deliver(id, view);
          fresh.add(id);
          if (view.missing || !account || view.listings !== undefined) continue;
        }
        refresh.push(id);
      }
      if (!refresh.length) return;
      signal.throwIfAborted();
      let refreshed: Record<string, CardView> = {};
      try {
        this.stageNearby?.(refresh);
        refreshed = await request({
          op: "servicesRead",
          ids: refresh,
          account,
          includeMyListings: !!account,
          waitForRefresh: true,
        });
      } finally {
        for (const id of refresh) {
          if (!fresh.has(id) || refreshed[id]?.listings) deliver(id, refreshed[id] ?? cached[id]);
        }
      }
    };
    const batches: Promise<void>[] = [];
    for (let i = 0; i < ids.length; i += 100) batches.push(load(ids.slice(i, i + 100)));
    await Promise.all(batches);
  }
  private salePricesFromView(
    id: string,
    view: CardView,
    includeAuctions: boolean,
  ): BatchSalePrices {
    const prices = new Map(
      MARKET_KEYS.map((finish) => {
        const history = this.resolved(id, finish, view);
        return [
          finish,
          {
            history,
            lowestListing: includeAuctions
              ? this.auctionStats(view, finish)?.lowestListing
              : undefined,
          },
        ] as const;
      }),
    );
    return { prices, stale: view.stale, fetchedAt: view.fetchedAt };
  }
  async insights(
    id: string,
    signal?: AbortSignal,
    _fresh = false,
    includeMyListings = false,
  ): Promise<CardInsights> {
    const view = await this.serviceView(id, signal, includeMyListings);
    if (includeMyListings && view.listings && this.lastAccount)
      this.observeSaleBaseline(id, {
        at: view.listingsAsOf ?? 0,
        count: view.listings.length,
        until: Math.min(
          view.listingsUntil ?? Infinity,
          ...view.listings.map((row) => Date.parse(row.endsAt)),
        ),
      });
    const native = this.observedCards.get(id);
    const copiesKnown =
      !!native && !!this.lastAccount && this.observedOwners.get(id) === this.lastAccount.key;
    const card = view.card;
    if (!card && view.missing && !view.accessBlocked)
      throw new CardNotFoundError("This card is unavailable.");
    if (!card)
      throw new Error(
        view.accessBlocked
          ? "Services access is blocked. Open Settings to retry after approval."
          : "Card data is temporarily unavailable.",
      );
    return {
      subjectId: id,
      name: card.name,
      rarity: card.rarity,
      families: card.families.map((family) =>
        native?.families?.some((value) => value.id === family.id && value.economic === false)
          ? { ...family, economic: false as const }
          : family,
      ),
      questMember: card.quests.length > 0,
      interested: native?.interested ?? null,
      readership: native?.readership ?? null,
      readershipSource: native?.readershipSource,
      copies: copiesKnown ? native.copies : [],
      copiesKnown,
      onSale: includeMyListings
        ? (this.saleStatus(id) ?? (view.listings && view.listings.length > 0))
        : undefined,
    };
  }
  async activeAuctions(
    id: string,
    finish: MarketKey,
    signal?: AbortSignal,
    _fresh = false,
    onMatch?: () => void,
  ) {
    return (await this.auctionSummary(id, finish, signal, onMatch)).count;
  }
  onListingsChanged(listener: (ids?: ReadonlySet<string>) => void) {
    this.listingListenersChanged.add(listener);
  }
  listingsChanged(account: string, ids?: ReadonlySet<string>) {
    if (account === this.lastAccount?.key)
      for (const listener of this.listingListenersChanged) listener(ids);
  }
  async cachedListings(
    id: string,
    signal?: AbortSignal,
    cacheOnly = false,
  ): Promise<TrackedListingHistory> {
    const account = cacheOnly ? this.lastAccount : await this.account(signal, false);
    if (!account) throw new Error("Your cached Kosmora account is unavailable.");
    const [saved, view] = await Promise.all([
      this.listingRequest<TrackedListingHistory>(
        "listingCache",
        account.key,
        subjectId(id),
        signal,
      ),
      (cacheOnly ? this.refreshCachedCard(id, signal) : this.serviceView(id, signal, true)).catch(
        () => undefined,
      ),
    ]);
    signal?.throwIfAborted();
    const open = (view?.listings ?? [])
      .filter((row) => Date.parse(row.endsAt) > Date.now())
      .map((row): TrackedListing => ({
        ...row,
        group: "selling",
        state: "open",
      }));
    const listings = saved.listings.filter(
      (local) =>
        !open.some(
          (row) =>
            row.startPrice === local.startPrice &&
            row.endsAt === local.endsAt &&
            row.finish === local.finish &&
            (row.finish === "fullart" ||
              row.numberOne === undefined ||
              local.numberOne === undefined ||
              row.numberOne === local.numberOne),
        ),
    );
    return {
      listings: [
        ...open.sort((a, b) => Date.parse(b.endsAt!) - Date.parse(a.endsAt!)),
        ...listings,
      ],
      hasMore: false,
      openListingsKnown: view?.listings !== undefined,
    };
  }
  async latestListing(
    id: string,
    signal?: AbortSignal,
    market?: MarketKey,
  ): Promise<TrackedListing | undefined> {
    const account = this.displayAccount;
    if (!account) return;
    return this.listingRequest<TrackedListing | undefined>(
      "listingSavedPrice",
      account.key,
      subjectId(id),
      signal,
      { market },
    );
  }
  async discountListingPrice(
    _subject: string,
    _copyId: string,
    threshold: number,
    listings: TrackedListing[],
    signal: AbortSignal,
  ) {
    signal.throwIfAborted();
    return discountBase(listings, threshold);
  }
  async observeOwnAuction(id: string, raw: unknown, saveHistory = true, startedAt?: number) {
    const row = object(object(raw).auction);
    if (row.id !== id || row.yours !== true || !this.displayAccount) return;
    const outcome = auctionListingOutcome(row);
    if (!outcome) return;
    await this.observeOwnListings(
      {
        items: [{ ...row, group: outcome.group }],
        groups: { selling: 0, sold: 0, unsold: 0, [outcome.group]: 1 },
      },
      saveHistory,
      startedAt,
    );
  }
  async observeOwnListings(raw: unknown, saveHistory = true, startedAt?: number) {
    const account = this.displayAccount;
    if (
      !account ||
      startedAt === undefined ||
      !Number.isSafeInteger(startedAt) ||
      startedAt < this.verifiedSince ||
      startedAt > Date.now()
    )
      return;
    const batch = parseListingBatch(raw, account.key, initialListingLimits());
    for (const row of batch.listings) {
      if (row.copyId && row.finish !== "fullart") {
        const copyId = row.copyId.toLowerCase();
        const original = this.originals.get(row.subjectId);
        if (row.numberOne === true) this.observeOriginal(row.subjectId, copyId, startedAt);
        else if (row.numberOne === undefined && original) row.numberOne = original.id === copyId;
      }
      if (
        row.group === "sold" &&
        row.state === "sold" &&
        row.copyId &&
        Date.parse(row.endsAt) <= startedAt
      ) {
        void this.cacheCardObservation("sale", row, startedAt).catch(() => {});
      }
    }
    for (const row of batch.listings)
      this.remember(this.observedAuctions, row.id.toLowerCase(), row);
    if (batch.listings.length)
      await this.listingRequest("listingObserved", account.key, "0", undefined, {
        rows: batch.listings.slice(0, 500),
        saveHistory,
      });
  }
  async captureListings(
    confirmations: unknown,
    {
      canceled = false,
      savePrices = true,
      confirmedAt,
    }: {
      canceled?: boolean;
      savePrices?: boolean;
      confirmedAt?: number;
    } = {},
  ) {
    const account = this.lastAccount;
    if (!account || !confirmedAt || confirmedAt < this.verifiedSince || confirmedAt > Date.now())
      return;
    const seen = new Set<string>();
    const records: RecordedListing[] = [];
    const changes: SaleChange[] = [];
    const receipts: ListingReceipt[] = [];
    for (const raw of Array.isArray(confirmations) ? confirmations.slice(0, 500) : []) {
      try {
        const row = object(raw);
        const id = uuid(row.auctionId).toLowerCase();
        if (
          seen.has(id) ||
          typeof row.submittedAt !== "number" ||
          !Number.isSafeInteger(row.submittedAt) ||
          row.submittedAt < this.verifiedSince ||
          row.submittedAt > Date.now() ||
          row.submittedAt < Date.now() - 300_000
        )
          continue;
        seen.add(id);
        const observed = this.observedAuctions.get(id);
        const copyId = listingCopyId(row.copyId) ?? observed?.copyId;
        const relistOf = listingCopyId(row.relistOf);
        const subject =
          observed?.subjectId ??
          row.subjectId ??
          (relistOf && this.observedAuctions.get(relistOf)?.subjectId);
        const copy =
          validCardId(subject) && this.observedOwners.get(subject) === account.key
            ? this.observedCards.get(subject)?.copies.find((item) => item.id === copyId)
            : undefined;
        const finish =
          observed?.finish ??
          (validFinish(row.finish) ? row.finish : undefined) ??
          (copy && copy.finishKnown !== false ? finishOf(copy.variant) : undefined) ??
          (relistOf ? this.observedAuctions.get(relistOf)?.finish : undefined);
        const original = validCardId(subject) && this.originals.get(subject);
        const first =
          finish === "fullart"
            ? undefined
            : ((copy && numbering(copy)) ??
              (original && copyId ? original.id === copyId.toLowerCase() : undefined) ??
              observed?.numberOne ??
              numbering(row) ??
              (relistOf ? this.observedAuctions.get(relistOf)?.numberOne : undefined));
        const startPrice = observed?.startPrice ?? row.startPrice;
        changes.push({
          finish,
          ...(first !== undefined && { numberOne: first }),
          ...(!canceled &&
            typeof startPrice === "string" &&
            /^\d+$/.test(startPrice) && { startPrice }),
          auctionId: id,
          copyId,
          relistOf,
          subjectId: validCardId(subject) ? subject : undefined,
          at:
            typeof confirmedAt === "number" &&
            Number.isSafeInteger(confirmedAt) &&
            confirmedAt >= row.submittedAt &&
            confirmedAt <= Date.now()
              ? confirmedAt
              : row.submittedAt,
          kind: canceled ? "canceled" : "listed",
        });
        if (canceled || !savePrices) continue;
        const record = {
          id,
          subjectId: subject,
          startPrice,
          ...(finish && { finish }),
          ...(first !== undefined && { numberOne: first }),
          submittedAt: row.submittedAt,
          copyId,
        };
        if (validRecordedListing(record)) records.push(record);
        else
          receipts.push({
            auctionId: id,
            submittedAt: row.submittedAt,
            copyId,
            startPrice:
              typeof record.startPrice === "string" && /^\d+$/.test(record.startPrice)
                ? record.startPrice
                : undefined,
          });
      } catch {}
    }
    if (changes.length)
      await this.listingRequest("listingRecord", account.key, "0", undefined, {
        records,
        changes,
        ...(receipts.length && { receipts }),
      });
  }

  private async listingRequest<T>(
    op: string,
    accountKey: string,
    id: string,
    signal?: AbortSignal,
    extra = {},
  ): Promise<T> {
    signal?.throwIfAborted();
    const version = this.accountVersion,
      requestId = crypto.randomUUID();
    // An unloaded extension can throw before sendMessage returns a promise.
    const send = async (message: Record<string, unknown>) => chrome.runtime.sendMessage(message);
    return new Promise((resolve, reject) => {
      const cancel = () => {
        reject(signal?.reason ?? new DOMException("Listing lookup canceled.", "AbortError"));
      };
      signal?.addEventListener("abort", cancel, { once: true });
      void send({ requestId, op, accountKey, subjectId: id, ...extra })
        .then((raw: unknown) => {
          if (signal?.aborted) return;
          if (version !== this.accountVersion)
            throw new DOMException("Your Kosmora account changed. Reopen the popup.", "AbortError");
          const result = raw as Result<T> & {
            status?: number;
            retryAt?: number;
          };
          if (!result || result.requestId !== requestId || !result.ok)
            throw new ApiError(
              result && !result.ok ? result.error : "Your listing history is unavailable.",
              result?.status,
              result?.retryAt,
            );
          resolve(result.data);
        })
        .catch(reject)
        .finally(() => signal?.removeEventListener("abort", cancel));
    });
  }
  async lowestListing(id: string, finish: MarketKey, signal?: AbortSignal, _fresh = false) {
    return (await this.auctionSummary(id, finish, signal)).lowestListing;
  }
  async hasActiveAuctions(
    id: string,
    finish: MarketKey,
    signal?: AbortSignal,
    onMatch?: () => void,
  ) {
    return (await this.activeAuctions(id, finish, signal, false, onMatch)) > 0;
  }
  private currentPersonalView(id: string | undefined, finish: MarketKey) {
    if (!id || !this.lastAccount) return;
    const mine = this.privateViews.get(id);
    if (!mine || (mine.listingsUntil ?? 0) <= Date.now()) return;
    // The game and Services use different auction IDs. A cancellation makes this
    // finish's older private prices ambiguous until the next listing snapshot.
    const changes = this.saleChanges.get(id);
    if (
      changes &&
      Object.values(changes).some(
        (row) =>
          row.finish &&
          matchesMarket(finish, { finish: row.finish, numberOne: row.numberOne }) &&
          (row.canceled ?? 0) > (mine.listingsAsOf ?? 0) &&
          (row.listed ?? 0) <= (mine.listingsAsOf ?? 0),
      )
    )
      return;
    return mine;
  }
  private auctionStats(view: CardView, finish: MarketKey) {
    const now = Date.now();
    const id = view.card?.id;
    const mine = this.currentPersonalView(id, finish);
    const changes = id && this.lastAccount ? this.saleChanges.get(id) : undefined;
    const native = id && changes ? this.nativeSaleBaselines.get(id) : undefined;
    let byFinish = this.summaries.get(view);
    if (!byFinish) this.summaries.set(view, (byFinish = new Map()));
    const cached = byFinish.get(finish);
    if (
      cached &&
      cached.mine === mine &&
      cached.changes === changes &&
      cached.native === native &&
      cached.value.until > now
    )
      return cached.value;
    const pending =
      changes &&
      pendingListingPrice(changes, finish, now, native, mine?.listingsAsOf, mine?.listings);
    const value = summarizeAuctions(view, mine, finish, now, pending);
    if (value) byFinish.set(finish, { mine, changes, native, value });
    return value;
  }
  saleHighlight(id: string, finish: MarketKey) {
    const mine = this.currentPersonalView(id, finish);
    const listing = this.finishBaseline(mine, finish, Date.now())?.topListing;
    if (listing?.bids) return { state: "bid" as const, listing };
    const view = this.cardViews.get(id);
    const state = view && this.auctionStats(view, finish)?.highlight;
    return { state, listing };
  }
  private async auctionSummary(
    id: string,
    finish: MarketKey,
    signal?: AbortSignal,
    onMatch?: () => void,
  ) {
    // A native identity hint can start verification, but cannot authorize a private read.
    if (this.identityHint && !this.lastAccount) {
      try {
        await this.account(signal, false);
      } catch {
        signal?.throwIfAborted();
      }
    }
    const view = await this.serviceView(id, signal, !!this.lastAccount);
    if (!view.card) throw new Error("Auction data is unavailable.");
    const value = this.auctionStats(view, finish);
    if (!value) throw new Error("Auction finishes are unavailable in the cached snapshot.");
    if (value.count) onMatch?.();
    return value;
  }
  families(signal?: AbortSignal, _fresh = false) {
    const load = async () => parseFamilyChoices(await this.read("/atlas/families"));
    return this.nativeReads
      ? cachedFamilies(this.nativeReads, load, signal)
      : this.familyCatalog.get("families", load, false, signal);
  }
  expediteCard(id: string) {
    this.observeCardIds([subjectId(id)]);
  }
  invalidateFamilyCounts() {
    this.familyCountReads.clear();
    this.observedCounts.clear();
  }

  /** Cards collected per family, for fusion family impact. */
  familyCounts(signal?: AbortSignal, fresh = false) {
    const page = (offset: number) =>
      `/me/families?sort=closest&limit=1000${offset ? `&offset=${offset}` : ""}`;
    return this.cached(
      this.familyCountReads,
      "family-counts",
      async (shared) => {
        // Kosmora returns at most 1000 families per read; page through the rest.
        const counts = new Map<string, number>();
        for (let offset = 0; offset < 20_000; offset += 1000) {
          const hit = !fresh ? this.observedFamilyPage(page(offset)) : undefined;
          const next =
            hit && typeof hit.total === "number"
              ? { counts: hit.counts, total: hit.total }
              : parseFamilyCountsPage(await this.read(page(offset), shared));
          for (const [id, n] of next.counts) counts.set(id, n);
          if (next.counts.size < 1000 || counts.size >= next.total) break;
        }
        return counts;
      },
      signal,
      fresh,
      [page(0)],
    );
  }
  async familyCountsFor(ids: string[], signal?: AbortSignal, fresh = false) {
    const wanted = [...new Set(ids)].sort();
    const counts = new Map<string, number>();
    for (let offset = 0; offset < wanted.length; offset += 50) {
      const batch = wanted.slice(offset, offset + 50);
      const path =
        "/me/families?" +
        new URLSearchParams({
          tags: "1",
          ids: batch.join(","),
          limit: String(batch.length),
        });
      let scoped: Map<string, number>;
      try {
        scoped =
          (!fresh ? this.observedFamilyPage(path)?.counts : undefined) ??
          (await this.cached(
            this.familyCountReads,
            path,
            async (shared) => parseFamilyCounts(await this.read(path, shared)),
            signal,
            fresh,
            [path],
          ));
      } catch (error) {
        if (
          signal?.aborted ||
          (error instanceof ApiError && (error.status === 401 || error.status === 429))
        )
          throw error;
        return this.familyCounts(signal, fresh);
      }
      if (!batch.every((id) => scoped.has(id))) return this.familyCounts(signal, fresh);
      for (const id of batch) counts.set(id, scoped.get(id)!);
    }
    return counts;
  }

  /** Family tier thresholds, when the relay has not passed on the game's own read. */
  familyMilestones(signal?: AbortSignal) {
    if (this.nativeReads)
      return this.nativeReads.get(
        "milestones",
        300_000,
        async () => parseMilestones(await this.read("/families")),
        signal,
        false,
      );
    return this.cached(
      this.reads,
      "family-milestones",
      async (shared) => parseMilestones(await this.read("/families", shared)),
      signal,
      false,
      ["/families"],
    );
  }
  async possibleInterest(familyIds: string[], signal?: AbortSignal, _fresh = false) {
    signal?.throwIfAborted();
    const entries: InterestEntry[] = [];
    const account = this.lastAccount?.key,
      version = this.accountVersion;
    const storage = globalThis.chrome?.storage?.local;
    const families = [...new Set(familyIds)];
    const prefix = "kosmore.interestPages." + account + ".";
    const saved =
      account && storage ? await storage.get(families.map((id) => prefix + id)) : undefined;
    for (const family of families) {
      const key = prefix + family;
      const scopes = saved
        ? (saved[key] as InterestPages[] | undefined)
        : this.observedInterest.get(family);
      signal?.throwIfAborted();
      if (version !== this.accountVersion) throw new Error("The Kosmora account changed.");
      const observed = completeInterestPages(wholeFamilyPages(scopes ?? []));
      if (!observed) throw new Error("Sendable collection data is unavailable.");
      entries.push(...observed);
    }
    return interestCounts(entries);
  }
  async friends(signal?: AbortSignal, _fresh = false) {
    if (this.nativeReads) {
      const account = await this.account(signal, false);
      return this.nativeReads.get(
        `friends.${account.key}`,
        FRIENDS_TTL,
        async () => parseFriends(await this.read("/friends")),
        signal,
        false,
      );
    }
    return this.cached(
      this.reads,
      "friends",
      async (shared) => parseFriends(await this.read("/friends", shared)),
      signal,
      false,
      ["/friends"],
    );
  }
  hasInteractiveReads() {
    return this.scheduler.hasInteractiveReads();
  }

  peekHistory(id: string, finish: MarketKey) {
    const view = this.cardViews.get(id);
    const value = this.resolved(id, finish, view);
    if (value)
      return {
        value,
        fetchedAt: view?.fetchedAt,
        status: view?.status,
        retryAt: view?.retryAt,
        stale: !view || view.stale || view.until <= Date.now(),
        until: view?.until ?? 0,
      };
  }
  peekAuction(id: string, finish: MarketKey) {
    const view = this.cardViews.get(id);
    const value = view?.card && this.auctionStats(view, finish);
    if (view && value)
      return {
        fetchedAt: view.fetchedAt,
        value,
        status: view.status,
        retryAt: view.retryAt,
        stale: view.stale || view.until <= Date.now(),
        until: view.until,
      };
  }
  async hasSaleHistory(id: string, finish: MarketKey, signal?: AbortSignal) {
    const history = await this.history(id, finish, signal);
    return history.count > 0 || !!history.lastSale;
  }
  async history(id: string, finish: MarketKey, signal?: AbortSignal, _fresh = false) {
    const view = await this.serviceView(id, signal).catch((error) => {
      if (!signal?.aborted && this.observedHistory.has(id + ":" + marketFinish(finish)))
        return undefined;
      throw error;
    });
    const history = this.resolved(id, finish, view);
    if (!history && view?.missing && !view.accessBlocked)
      throw new CardNotFoundError("Market history is unavailable.");
    if (!history) throw new Error("Market history is unavailable.");
    return history;
  }
  async receivePackData(value: unknown, savePolicy = false) {
    const data = object(value);
    if (data.kind !== "opening") return;
    const cards = parseOpening(data.data);
    if (!cards.length) return;
    const at = data.startedAt ?? Date.now(),
      id = cards[0].openingId.toLowerCase();
    if (
      typeof at !== "number" ||
      !Number.isSafeInteger(at) ||
      at > Date.now() ||
      at < this.privateResetAt ||
      at < (this.nativeOpenings.get(id)?.at ?? 0)
    )
      return;
    const inventory = this.inventory;
    const completed = object(data.data).state === "presentation_complete";
    const acquired = !!(
      completed &&
      inventory &&
      inventory.at >= this.verifiedSince &&
      inventory.at <= at &&
      inventory.ids.includes(id)
    );
    if (completed && inventory && inventory.ids.includes(id) && inventory.at <= at) {
      inventory.ids = inventory.ids.filter((item) => item !== id);
      inventory.key = location.href;
    }
    for (const card of cards)
      if (card.serial === 1 && card.finishKnown !== false && !card.variant.fullArt)
        this.observeOriginal(card.subjectId, card.instanceId, at);
    this.invalidateMissingPackCopies(cards);
    this.nativeOpenings.set(id, { at, cards });
    if (this.nativeOpenings.size > 60)
      this.nativeOpenings.delete(this.nativeOpenings.keys().next().value!);
    if (
      savePolicy &&
      this.lastAccount &&
      typeof data.startedAt === "number" &&
      data.startedAt >= this.verifiedSince &&
      data.startedAt <= Date.now()
    )
      await chrome.runtime
        .sendMessage({
          op: "pricingOpeningObserved",
          account: this.lastAccount.key,
          raw: data.data,
          acquired,
          at: data.startedAt,
        })
        .catch(() => {});
    return completed && inventory?.key === location.href && at - inventory.at < 30000
      ? inventory.ids
      : undefined;
  }
  private invalidateMissingPackCopies(cards: OpeningCard[]) {
    for (const card of cards) {
      const key = this.lastAccount?.key + ":" + card.subjectId;
      const hit = this.ownedReads.peek<OwnedCopy[]>(key);
      if (hit && !hit.value.some((copy) => copy.id.toLowerCase() === card.instanceId.toLowerCase()))
        this.ownedReads.delete(key);
    }
  }

  async readyPackIds(signal?: AbortSignal, fresh = false): Promise<string[]> {
    if (fresh) this.inventory = undefined;
    if (
      this.inventory &&
      this.inventory.key === location.href &&
      Date.now() - this.inventory.at < 30_000
    )
      return this.inventory.ids;
    const ids = await this.packReads.get(
      "ready-packs",
      async (shared) => {
        const href = location.href,
          at = Date.now();
        const data = await this.read("/packs/inventory", shared, fresh, "pack inventory");
        return this.observeInventory(data, href, at) ?? parseReadyPackIds(data);
      },
      fresh,
      signal,
    );
    return ids;
  }

  private albumPageWrite: Promise<void> = Promise.resolve();
  async observeAlbumDetail(album: string, raw: unknown, at: number) {
    if (
      !this.lastAccount ||
      !Number.isSafeInteger(at) ||
      at < this.verifiedSince ||
      at > Date.now() ||
      !Array.isArray(raw)
    )
      return;
    const ids = [...new Set(raw.map(subjectId))];
    if (this.lastAccount && at >= this.verifiedSince && ids.length)
      await this.observeAlbumPage(
        uuid(album),
        ids,
        at,
        () => location.pathname === "/albums/" + album,
      );
  }
  observeAlbumPage(album: string, subjects: string[], at: number, current: () => boolean) {
    const account = this.lastAccount
      ? Promise.resolve(this.lastAccount)
      : this.account(undefined, false);
    const write = Promise.all([account, this.albumPageWrite]).then(async ([owner]) => {
      if (current() && this.lastAccount?.key === owner.key)
        await this.albumCache.confirmPage(owner.key, album, subjects, at);
    });
    this.albumPageWrite = write.catch(() => {});
    return write;
  }
  async albums(id?: string, signal?: AbortSignal): Promise<Album[]> {
    const account = (this.lastAccount ?? (await this.account(signal, false))).key;
    const version = this.accountVersion;
    const catalog = await this.albumCache.catalog(account, async () => {
      // Other tabs and subsequent tooltips can use this request even if its opener closes.
      const rows = parseAlbums(await this.read("/albums"));
      this.checkAlbumAccount(account, version);
      return rows;
    });
    if (id) await this.albumPageWrite;
    const evidence = id ? await this.albumCache.forSubject(account, subjectId(id)) : {};
    signal?.throwIfAborted();
    this.checkAlbumAccount(account, version);
    return catalog.map((album) => ({ ...album, ...evidence[album.id] }));
  }
  private checkAlbumAccount(account: string, version: number) {
    if (this.lastAccount?.key !== account || this.accountVersion !== version)
      throw new DOMException("Your Kosmora account changed. Reopen the tooltip.", "AbortError");
  }
  private async checkMembership(account: string, version: number, album: string, id: string) {
    this.checkAlbumAccount(account, version);
    const started = Date.now();
    const rows = parseAlbums(await this.read("/albums?contains=" + id, undefined, true));
    this.checkAlbumAccount(account, version);
    await this.cacheAlbumResponse(account, rows, started, id, Date.now());
    this.checkAlbumAccount(account, version);
    const present = rows.find((row) => row.id === album)?.contains;
    if (present === undefined) throw new Error("Album membership could not be verified.");
    return present;
  }
  async observeAlbums(raw: unknown, observedAt: number, id?: string, confirmedAt = observedAt) {
    const account = this.lastAccount;
    if (
      !account ||
      !Number.isSafeInteger(observedAt) ||
      !Number.isSafeInteger(confirmedAt) ||
      observedAt < this.verifiedSince ||
      observedAt > confirmedAt ||
      confirmedAt > Date.now()
    )
      return;
    await this.cacheAlbumResponse(
      account.key,
      parseAlbums(raw),
      observedAt,
      id && subjectId(id),
      confirmedAt,
    );
  }
  private async cacheAlbumResponse(
    account: string,
    rows: Album[],
    at: number,
    id: string | undefined,
    confirmedAt: number,
  ) {
    await this.albumCache.observeCatalog(account, rows, at);
    if (id) {
      const facts: Record<string, boolean> = {};
      for (const row of rows) if (row.contains !== undefined) facts[row.id] = row.contains;
      if (Object.keys(facts).length)
        await this.albumCache.confirm(account, id, facts, confirmedAt, at);
    }
  }
  async tooltipCopies(
    context: CardContext,
    account: string,
    pinnedAlbums: boolean,
    signal?: AbortSignal,
    verified?: OwnedCopy[],
  ) {
    const version = this.accountVersion;
    if (account !== this.lastAccount?.key) throw new Error("Your Kosmora account changed.");
    const id = context.subjectId;
    let copies =
      verified ??
      (this.observedOwners.get(id) === account ? this.observedCards.get(id)?.copies : undefined);
    if (!copies) {
      const cached = this.ownedReads.peek<OwnedCopy[]>(account + ":" + id);
      if (cached && !cached.stale) copies = cached.value;
    }
    let complete = copies !== undefined;
    let target = context.copyId;
    const albumId = /^\/albums\/([a-f0-9-]{36})$/i.exec(location.pathname)?.[1]?.toLowerCase();
    const openIds =
      context.surface === "page"
        ? []
        : context.openingIds.length
          ? context.openingIds
          : this.lastAccount?.currentOpeningId
            ? [this.lastAccount.currentOpeningId]
            : [];
    let shared:
      | {
          copies: OwnedCopy[];
          id?: string;
          at: number;
          complete: boolean;
          openingKnown: boolean;
          superseded?: boolean;
        }
      | undefined;
    if (globalThis.chrome?.runtime) {
      shared = await Promise.resolve(
        chrome.runtime.sendMessage({
          op: "tooltipObservation",
          account,
          target: {
            subjectId: id,
            variant: context.variant,
            copyId: target,
            openingIds: openIds,
            entryIndex: context.entryIndex,
            reveal: context.surface === "reveal",
            albumId,
          },
        }),
      ).catch(() => undefined);
      signal?.throwIfAborted();
      this.checkAlbumAccount(account, version);
      if (
        !verified &&
        shared &&
        (shared.copies?.length || shared.complete || shared.superseded) &&
        (!copies || shared.at >= (this.observedCardTimes.get(id) ?? 0))
      ) {
        copies = shared.copies;
        complete = shared.complete;
      }
      target ??= shared?.id;
    }
    if (!pinnedAlbums && !copies?.length) return { copies };
    if (!target && !shared?.openingKnown && context.surface !== "page") {
      try {
        target = await this.packCopyId(
          context,
          pinnedAlbums && !(complete && copies?.length === 1),
          signal,
        );
      } catch {
        // An unavailable opening still allows manual selection of an owned copy.
        signal?.throwIfAborted();
      }
    }
    const matches = (copy: OwnedCopy) =>
      copy.id.toLowerCase() === target?.toLowerCase() &&
      copy.subjectId === id &&
      (context.surface === "page" ||
        (copy.variant.veil === context.variant.veil &&
          copy.variant.fullArt === context.variant.fullArt));
    if (
      pinnedAlbums &&
      !shared?.complete &&
      (!copies ||
        (!complete && !target && copies.length === 1) ||
        (!copies.length && context.surface !== "page") ||
        (target && !(complete && copies.length === 1) && !copies.some(matches)))
    ) {
      const path = "/collection/" + subjectId(id);
      copies = await this.cached(
        this.ownedReads,
        id,
        async (shared) => {
          const at = Date.now(),
            raw = await this.read(path, shared);
          const details = parseInsights(raw);
          if (details.subjectId !== id)
            throw new Error("Kosmora returned copies for a different card.");
          if (version === this.accountVersion)
            void this.cachePricingCollection(raw, true, at).catch(() => {});
          return details.copies;
        },
        signal,
        false,
        [path],
      );
      complete = true;
    }
    signal?.throwIfAborted();
    if (version !== this.accountVersion) throw new Error("Your Kosmora account changed.");
    // A previously cached detail can lack the Full Art flag. Only the exact
    // inspected copy can inherit it from the face, never another copy of this subject.
    if (target && context.variant.fullArt && copies) {
      const key = target.toLowerCase();
      copies = copies.map((copy) => {
        if (copy.subjectId !== id || copy.id.toLowerCase() !== key || copy.variant.fullArt)
          return copy;
        const corrected = { ...copy, variant: { ...copy.variant, fullArt: true } };
        delete corrected.finishKnown;
        return corrected;
      });
    }
    const soleOwnedCopy =
      complete && copies?.length === 1 && copies[0].subjectId === id ? copies[0] : undefined;
    const chosen =
      copies?.find(matches) ??
      (!target &&
      soleOwnedCopy &&
      (context.surface === "page" || finishOf(soleOwnedCopy.variant) === finishOf(context.variant))
        ? soleOwnedCopy
        : undefined);
    const problem =
      copies?.length &&
      !chosen &&
      (!complete || context.copyId || albumId || context.surface !== "page")
        ? "Choose an owned copy to use for this card."
        : undefined;
    return { copies, chosen, problem };
  }
  private async packCopyId(context: CardContext, readMissing: boolean, signal?: AbortSignal) {
    const ids = context.openingIds.length
      ? context.openingIds
      : this.lastAccount?.currentOpeningId
        ? [this.lastAccount.currentOpeningId]
        : [];
    const opening = async (id: string) => {
      id = uuid(id).toLowerCase();
      const observed =
        this.nativeOpenings.get(id)?.cards ??
        this.openingReads.peek<OpeningCard[]>(this.lastAccount?.key + ":" + id)?.value;
      if (observed) return observed;
      if (!readMissing) return [];
      const account = this.lastAccount?.key;
      if (account && globalThis.chrome?.runtime) {
        const stored = await Promise.resolve(
          chrome.runtime.sendMessage({ op: "cachedOpening", account, id }),
        ).catch(() => undefined);
        signal?.throwIfAborted();
        if (account !== this.lastAccount?.key)
          throw new DOMException("Session changed", "AbortError");
        if (stored?.cards?.length) {
          this.remember(this.nativeOpenings, id, stored);
          return stored.cards as OpeningCard[];
        }
      }
      const path = "/openings/" + id;
      return this.cached(
        this.openingReads,
        id,
        async (shared) => {
          const at = Date.now(),
            owner = this.lastAccount?.key;
          const raw = await this.read(path, shared);
          const cards = parseOpening(raw);
          if (!cards.length || cards[0].openingId.toLowerCase() !== id)
            throw new Error("The pack opening could not be identified.");
          if (
            owner &&
            owner === this.lastAccount?.key &&
            at >= this.verifiedSince &&
            globalThis.chrome?.runtime
          )
            void chrome.runtime
              .sendMessage({ op: "pricingOpeningObserved", account: owner, at, raw })
              .catch(() => {});
          this.invalidateMissingPackCopies(cards);
          return cards;
        },
        signal,
        false,
        [path],
      );
    };
    signal?.throwIfAborted();
    // Load only as many openings as needed to confirm a recap slot.
    const batches = [];
    let remaining = context.entryIndex;
    for (const id of ids) {
      const cards = await opening(id);
      if (!cards.length) return;
      batches.push({ cards, at: 0 });
      if (context.surface !== "reveal" && remaining !== undefined) {
        if (remaining < cards.length) {
          const slot = cards.filter((card) => card.slot === remaining);
          if (
            slot.length === 1 &&
            slot[0].finishKnown !== false &&
            slot[0].subjectId === context.subjectId &&
            finishOf(slot[0].variant) === finishOf(context.variant)
          )
            return slot[0].instanceId;
          remaining = undefined;
        } else remaining -= cards.length;
      }
    }
    return openingCopy({ ...context, reveal: context.surface === "reveal" }, batches)?.card
      .instanceId;
  }
  private async albumAction<T>(
    account: string,
    album: string,
    subject: string,
    action: () => Promise<T>,
  ) {
    const key = `kosmore.albumAction.${account}.${album}.${subject}`;
    const busy = () => new Error("An album update is already in progress.");
    if (this.writes.has(key)) throw busy();
    this.writes.add(key);
    try {
      if (!globalThis.navigator?.locks) return await action();
      return await navigator.locks.request(key, { ifAvailable: true }, (lock) => {
        if (!lock) throw busy();
        return action();
      });
    } finally {
      this.writes.delete(key);
    }
  }
  async remove(albumId: string, id: string, expectedAccount: string): Promise<void> {
    uuid(albumId);
    id = subjectId(id);
    await this.albumAction(expectedAccount, albumId, id, async () => {
      await this.account(undefined, true, "albums");
      const version = this.accountVersion;
      this.checkAlbumAccount(expectedAccount, version);
      const hit = (await this.albumCache.forSubject(expectedAccount, id))[albumId];
      const present =
        membershipAge(hit?.confirmedAt) === "fresh"
          ? hit.contains
          : await this.checkMembership(expectedAccount, version, albumId, id);
      if (!present) return;
      this.checkAlbumAccount(expectedAccount, version);
      let failure: unknown;
      try {
        await this.send(`/albums/${albumId}/items/${id}`, "DELETE");
      } catch (error) {
        if (definitiveWriteFailure(error)) throw error;
        failure = error;
      }
      // A lost response can follow a committed deletion. Never repeat the write.
      const stillPresent = await this.checkMembership(expectedAccount, version, albumId, id);
      if (stillPresent) throw failure ?? new Error("The removal could not be confirmed.");
    });
  }
  async add(
    albumId: string,
    context: CardContext,
    expectedAccount: string,
    manualCopyId?: string,
    signal?: AbortSignal,
  ): Promise<AlbumAddResult> {
    uuid(albumId);
    const id = subjectId(context.subjectId);
    return this.albumAction(expectedAccount, albumId, id, async () => {
      const { copies } = await this.verifiedCard(id, expectedAccount, signal, "albums");
      const version = this.accountVersion;
      // Resolve the inspected card from local observations against the same list used to verify ownership.
      const selection = await this.tooltipCopies(context, expectedAccount, false, signal, copies);
      const copy = manualCopyId
        ? copies.find((item) => item.id === manualCopyId)
        : (selection.chosen ??
          (context.fromPackHistory ? undefined : newestCopies(copies).find(availableCopy)));
      if (!copy) {
        if (manualCopyId) throw new Error("You no longer own this copy.");
        return { outcome: "unavailable", selection };
      }
      const hit = (await this.albumCache.forSubject(expectedAccount, id))[albumId];
      signal?.throwIfAborted();
      this.checkAlbumAccount(expectedAccount, version);
      if (hit?.contains && membershipAge(hit.confirmedAt) === "fresh")
        return { outcome: "present", selection };
      let added: unknown, failure: unknown;
      try {
        const reply = await this.send(`/albums/${albumId}/items`, "POST", {
          subjectIds: [id],
          copyId: copy.id,
        });
        added = object(reply).added;
      } catch (error) {
        if (definitiveWriteFailure(error)) throw error;
        failure = error;
      }
      this.checkAlbumAccount(expectedAccount, version);
      if (added === 0 || added === 1) {
        await this.albumCache.confirm(expectedAccount, id, { [albumId]: true }, Date.now());
        return { outcome: added === 1 ? "added" : "present", selection };
      }
      // Only an ambiguous outcome needs the native membership endpoint.
      if (await this.checkMembership(expectedAccount, version, albumId, id))
        return { outcome: "present", selection };
      if (failure instanceof ApiError && failure.status === 409)
        throw new ApiError("This album may be full (409).", 409);
      throw failure ?? new Error("The addition could not be confirmed.");
    });
  }
}
import { policyInputs, type PolicyTarget } from "../shared/policy-inputs";
import {
  auctionFields,
  pricingValues,
  discountBase,
  type PricingData,
} from "../shared/pricing-card";

function canonicalFamilyQuery(params: URLSearchParams) {
  params.sort();
  return params.toString();
}
