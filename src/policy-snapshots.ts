import {
  MARKET_KEYS,
  copyMarket,
  matchesMarket,
  personalRows,
  marketKey,
  type MarketKey,
} from "./shared/market-selection";
import { resolveMarket } from "./shared/market-resolver";
import { ListingHistoryStore } from "./listing-history-store";
import { ServicesCardStore } from "./services-card-store";
import {
  cachedMarketSales,
  currentCollectionDetails,
  ownsObservedCopy,
  observedStacks,
  observedMarket,
  observedOpening,
  observedRecord,
  observedAlbum,
  albumCopy,
} from "./pricing-collection";
import { ListingCacheService } from "./shared/listing-cache";
import { discountBase, type PricingCopy, type PricingData } from "./shared/pricing-card";
import { policyInputs, type PolicyTarget } from "./shared/policy-inputs";
import { finishOf } from "./shared/sale-observations";
import { validCardId } from "./shared/services";
import { openingCopy } from "./shared/observed-copies";
import {
  localSaleStatus,
  nativeSaleBaseline,
  saleStatusKey,
  type SaleStatusCache,
} from "./shared/sale-status";
import config from "../public/services-config.json";
import cacheConfig from "../public/card-cache-config.json";

const market = new ServicesCardStore();
const personal = new ListingHistoryStore();

/** Read extension storage only. Discovery and game response observers own every refresh. */
export async function readPolicySnapshots(
  targets: PolicyTarget[],
  fields: Set<string>,
  account: string | undefined,
  threshold: number,
  minimums: boolean,
): Promise<PricingData[]> {
  const connection = await market.connection();
  const base = connection?.base ?? config.defaultBaseUrl;
  const session = connection?.session;
  const player =
    session &&
    !session.blocked &&
    session.handle?.toLowerCase() === account &&
    session.expiresAt > Date.now()
      ? session.playerId
      : undefined;
  const scope = player && JSON.stringify([base, player]);
  const listings = new ListingCacheService(chrome.storage.local, chrome.storage.session);
  const inputs = targets.map((target) => policyInputs(target, fields, minimums));
  const ids = [
    ...new Set(targets.flatMap((target, i) => (inputs[i].market ? [target.subjectId] : []))),
  ];
  const cards =
    base && ids.length ? await market.getCards(ids.map((id) => JSON.stringify([base, id]))) : [];
  const byId = new Map(ids.map((id, i) => [id, cards[i]]));
  const openIds = account
    ? [
        ...new Set(
          targets.flatMap((target, i) =>
            inputs[i].copy && !target.copyId ? (target.openingIds ?? []) : [],
          ),
        ),
      ]
    : [];
  const openings = new Map(
    await Promise.all(
      openIds.map(async (id) => [id, await observedOpening(account!, id)] as const),
    ),
  );
  const allListings =
    player && inputs.some((input) => input.listings)
      ? await market.get("listings", JSON.stringify([base, player, "all"]))
      : undefined;

  const statusKey =
    account && inputs.some((input) => input.listings) ? saleStatusKey(account) : undefined;
  const status: SaleStatusCache | undefined = statusKey
    ? ((await chrome.storage.local.get(statusKey))[statusKey] as SaleStatusCache | undefined)
    : undefined;
  const observations = new Map<string, ReturnType<typeof observedRecord>>();
  const albums = new Map<string, ReturnType<typeof observedAlbum>>();
  function record(subject: string, key: string) {
    const index = subject + ":" + key;
    const pending = observations.get(index) ?? observedRecord(account!, subject, key);
    observations.set(index, pending);
    return pending;
  }
  const priceReads = new Map<string, ReturnType<ListingHistoryStore["prices"]>>();
  function pricesFor(account: string, id: string) {
    let rows = priceReads.get(id);
    if (!rows) priceReads.set(id, (rows = personal.prices(account, scope, id)));
    return rows;
  }
  const snapshots = await Promise.all(
    targets.map(async (target, i) => {
      const id = target.subjectId,
        needs = inputs[i],
        shared = byId.get(id);
      const opening =
        !target.copyId && needs.copy && target.openingIds
          ? openingCopy(
              target,
              target.openingIds.map((key) => openings.get(key)),
            )
          : undefined;
      let placement;
      if (account && needs.copy && !target.copyId && target.albumId) {
        const album = albums.get(target.albumId) ?? observedAlbum(account, target.albumId);
        albums.set(target.albumId, album);
        placement = albumCopy(await album, target);
      }
      const copyId = target.copyId ?? opening?.card.instanceId ?? placement?.copyId;
      const [details, grid, latest, tracked, observedSales, mine, count] = await Promise.all([
        account && needs.native ? record(id, "details") : undefined,
        account && needs.native && (copyId || (!target.rarity && target.variant))
          ? record(id, copyId?.toLowerCase() ?? "group:" + finishOf(target.variant!))
          : undefined,
        account && needs.latest ? pricesFor(account, id) : undefined,
        account && needs.discount && copyId ? listings.tracked(account, id) : undefined,
        fields.has("Card.LastSale") || fields.has("Card.LastSaleDate")
          ? cachedMarketSales(id)
          : undefined,
        needs.listings && player
          ? market.get("listings", JSON.stringify([base, player, id]))
          : undefined,
        account && (needs.copy || fields.has("Card.OwnedCopyCount"))
          ? record(id, "ownership")
          : undefined,
      ]);
      const privateRow =
        (mine?.startedAt ?? mine?.fetchedAt ?? -1) >=
        (allListings?.startedAt ?? allListings?.fetchedAt ?? -1)
          ? mine
          : allListings;
      const now = Date.now();
      const open = privateRow?.listings.filter(
        (row) => row.subjectId === id && Date.parse(row.endsAt) > now,
      );
      // A complete native collection response or a personal Services snapshot can
      // establish an empty listing set. Partial grid rows never establish it.
      let ownership = currentCollectionDetails(details, count);
      if (ownership && count?.source === "fusion" && count.at > details!.at) {
        const ids = count.ownership?.ids;
        ownership = {
          ...ownership,
          copiesKnown: false,
          copies: ownership.copies.filter((c) =>
            ids
              ? ids.includes(c.id.toLowerCase())
              : !(grid?.removed && c.id.toLowerCase() === copyId?.toLowerCase()),
          ),
        };
      }
      const listedCopies = status?.copies[id];
      const observed =
        ownership &&
        ownership.copiesKnown !== false &&
        (!listedCopies || details!.at >= listedCopies.at)
          ? {
              at: details!.at,
              finishes: Object.fromEntries(
                ownership.copies.flatMap((c) =>
                  c.auctionId && c.finishKnown !== false ? [[c.auctionId, copyMarket(c)]] : [],
                ),
              ),
              auctionIds: ownership.copies.flatMap((c) => (c.auctionId ? [c.auctionId] : [])),
            }
          : listedCopies;
      const nativeBaseline = observed && nativeSaleBaseline(observed);
      const privateAt = privateRow?.startedAt ?? privateRow?.fetchedAt ?? 0;
      function personalFor(key: MarketKey) {
        const ids = nativeBaseline?.auctionIds;
        const matches =
          ids &&
          new Set(
            [...ids].filter(
              (auction) =>
                !nativeBaseline?.finishes?.[auction] || nativeBaseline.finishes[auction] === key,
            ),
          );
        const native = matches &&
          nativeBaseline && { ...nativeBaseline, auctionIds: matches, count: matches.size };
        const baseline =
          native && native.at > privateAt
            ? native
            : open && { at: privateAt, count: open.filter((r) => matchesMarket(key, r)).length };
        const onSale =
          needs.discount &&
          (localSaleStatus(status?.changes ?? {}, id, baseline, now, native, key) ??
            (baseline && baseline.count > 0));
        return {
          myLast: latest?.best[key]?.startPrice,
          discountKnown: needs.discount && !!copyId && onSale !== undefined,
          discountBase:
            onSale === false && tracked
              ? discountBase(personalRows(key, tracked.listings), threshold)
              : undefined,
        };
      }
      const observedCopy: Partial<PricingCopy> = {};
      const sourceCopy = ownership?.copies.find(
        (copy) => copy.id.toLowerCase() === copyId?.toLowerCase(),
      );
      function latestFact<K extends "serial" | "numberOne" | "variant" | "rarity">(
        key: K,
        native: PricingCopy[K],
        pack: PricingCopy[K],
      ) {
        const nativeKey =
          key === "numberOne" && sourceCopy?.numberOne === undefined ? "serial" : key;
        let at =
          native === undefined
            ? -1
            : (details!.nativeTimes?.[sourceCopy?.id + ":" + nativeKey] ?? details!.at);
        let value: PricingCopy[K] = native;
        if (pack !== undefined && opening && opening.at > at) {
          value = pack;
          at = opening.at;
        }
        if (
          (copyId || key === "rarity") &&
          grid?.target?.[key] !== undefined &&
          (grid.fieldTimes?.[key] ?? grid.at) > at
        ) {
          value = grid.target[key];
          at = grid.fieldTimes?.[key] ?? grid.at;
        }
        if (key === "rarity" && shared?.card && shared.fetchedAt > at) {
          observedCopy.rarity = shared.card.rarity;
          return;
        }
        if (value !== undefined) observedCopy[key] = value;
      }
      latestFact("serial", sourceCopy?.serial, opening?.card.serial);
      latestFact(
        "numberOne",
        sourceCopy?.numberOne ??
          (sourceCopy?.serial !== undefined ? sourceCopy.serial === 1 : undefined),
        opening?.card.serial !== undefined ? opening.card.serial === 1 : undefined,
      );
      latestFact(
        "variant",
        sourceCopy?.finishKnown === false ? undefined : sourceCopy?.variant,
        opening?.card.variant,
      );
      latestFact("rarity", details?.native?.rarity, opening?.card.rarity);
      const variant = target.variant ?? observedCopy.variant;
      const finish = variant && finishOf(variant);
      const recorded = finish && shared?.card?.markets[finish];
      // The badge applies the competing-listing adjustment only when both
      // snapshots are fresh. An old match must still yield the public price.
      const publicUntil =
        shared &&
        Math.min(shared.freshUntil, shared.fetchedAt + cacheConfig.freshnessSeconds * 1000);
      const priceRow = [allListings, mine]
        .filter((row) => row && (row.freshUntil ?? 0) > now)
        .sort((a, b) => (b!.startedAt ?? b!.fetchedAt) - (a!.startedAt ?? a!.fetchedAt))[0];
      const priceAt = priceRow?.startedAt ?? priceRow?.fetchedAt ?? 0;
      const canceled =
        priceRow &&
        Object.values(status?.changes ?? {}).some(
          (row) =>
            row.subjectId === id &&
            row.finish === finish &&
            (row.canceled ?? 0) > priceAt &&
            (row.listed ?? 0) <= priceAt,
        );
      const history = needs.sales && finish ? await observedMarket(id, finish) : undefined;
      return {
        ownedStacks: observedStacks(count, details),
        ...(fields.has("Card.IsMine") &&
          copyId &&
          target.isMine === undefined && {
            isMine: ownsObservedCopy(copyId, details, count, grid),
          }),
        copyId,
        observedCopy,
        native: ownership,
        observedSales,
        asOf: now,
        history: finish ? resolveMarket(finish, recorded, shared?.fetchedAt, history) : undefined,
        view: {
          card:
            shared?.card &&
            details?.native?.families &&
            (details.nativeTimes?.families ?? details.at) > shared.fetchedAt
              ? { ...shared.card, families: details.native.families }
              : shared?.card,
          listings: canceled
            ? undefined
            : priceRow?.listings.filter(
                (row) => row.subjectId === id && Date.parse(row.endsAt) > now,
              ),
          stale: (publicUntil ?? 0) <= now,
          until: publicUntil ?? 0,
          listingsUntil: priceRow?.freshUntil,
        },
        ...(needs.latest || needs.discount
          ? {
              personalMarkets: Object.fromEntries(
                MARKET_KEYS.map((key) => [key, personalFor(key)]),
              ),
              ...(finish
                ? personalFor(marketKey(finish, observedCopy.numberOne ?? target.numberOne))
                : { myLast: latest?.latest?.startPrice }),
            }
          : {}),
      };
    }),
  );
  if (player && inputs.some((input) => input.latest || input.listings)) {
    const current = await market.connection();
    if (
      current?.base !== base ||
      current.session?.token !== session?.token ||
      current.session?.blocked ||
      current.session?.playerId !== player ||
      (current.session?.expiresAt ?? 0) <= Date.now()
    )
      throw new Error("The KosMore Services account changed.");
  }
  return snapshots;
}
export function installPolicySnapshots() {
  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (
      m?.op !== "policySnapshots" ||
      sender.id !== chrome.runtime.id ||
      sender.frameId !== 0 ||
      !sender.url?.startsWith("https://kosmora.io/")
    )
      return false;
    if (
      !Array.isArray(m.targets) ||
      m.targets.length > 100 ||
      !m.targets.every((t: PolicyTarget) => t && validCardId(t.subjectId)) ||
      !Array.isArray(m.fields) ||
      !m.fields.every((f: unknown) => typeof f === "string") ||
      (m.account !== undefined && !/^[a-z0-9_]{1,24}$/.test(m.account))
    )
      return false;
    void readPolicySnapshots(m.targets, new Set(m.fields), m.account, m.threshold, m.minimums).then(
      reply,
      () => reply(null),
    );
    return true;
  });
}
