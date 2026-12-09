import { ListingHistoryStore } from "./listing-history-store";
import { ServicesCardStore } from "./services-card-store";
import {
  cachedMarketSales,
  observedMarket,
  observedOpening,
  observedRecord,
} from "./pricing-collection";
import { ListingCacheService } from "./shared/listing-cache";
import {
  discountBase,
  type PricingCopy,
  type PricingData,
} from "./shared/pricing-card";
import { policyInputs, type PolicyTarget } from "./shared/policy-inputs";
import { finishOf } from "./shared/sale-observations";
import { validCardId } from "./shared/services";
import type { OpeningCard } from "./shared/types";
import {
  localSaleStatus,
  nativeSaleBaseline,
  saleStatusKey,
  type SaleStatusCache,
} from "./shared/sale-status";
import config from "../public/services-config.json";

const market = new ServicesCardStore();
const personal = new ListingHistoryStore();

type Opening = NonNullable<Awaited<ReturnType<typeof observedOpening>>>;
function openingCopy(target: PolicyTarget, batches: (Opening | undefined)[]) {
  const matches = (card: OpeningCard) =>
    card.subjectId === target.subjectId &&
    card.finishKnown !== false &&
    target.variant &&
    finishOf(target.variant) === finishOf(card.variant);
  let index = target.entryIndex;
  for (const batch of batches) {
    if (!batch) break;
    const { cards, at } = batch;
    if (index !== undefined && index < cards.length) {
      const slot = cards.filter((card) => card.slot === index);
      if (slot.length === 1 && matches(slot[0])) return { card: slot[0], at };
      break;
    }
    if (index !== undefined) index -= cards.length;
  }
  if (batches.some((batch) => !batch?.cards.length)) return;
  const candidates = batches.flatMap((batch) =>
    batch!.cards.filter(matches).map((card) => ({ card, at: batch!.at })),
  );
  return candidates.length === 1 ? candidates[0] : undefined;
}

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
  const listings = new ListingCacheService(
    chrome.storage.local,
    chrome.storage.session,
  );
  const inputs = targets.map((target) =>
    policyInputs(target, fields, minimums),
  );
  const ids = [
    ...new Set(
      targets.flatMap((target, i) =>
        inputs[i].market ? [target.subjectId] : [],
      ),
    ),
  ];
  const cards =
    base && ids.length
      ? await market.getCards(ids.map((id) => JSON.stringify([base, id])))
      : [];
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
      openIds.map(
        async (id) => [id, await observedOpening(account!, id)] as const,
      ),
    ),
  );
  const allListings =
    player && inputs.some((input) => input.listings)
      ? await market.get("listings", JSON.stringify([base, player, "all"]))
      : undefined;

  const statusKey =
    account && inputs.some((input) => input.discount)
      ? saleStatusKey(account)
      : undefined;
  const status: SaleStatusCache | undefined = statusKey
    ? ((await chrome.storage.local.get(statusKey))[statusKey] as
        SaleStatusCache | undefined)
    : undefined;
  const observations = new Map<string, ReturnType<typeof observedRecord>>();
  function record(subject: string, key: string) {
    const index = subject + ":" + key;
    const pending =
      observations.get(index) ?? observedRecord(account!, subject, key);
    observations.set(index, pending);
    return pending;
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
      const copyId = target.copyId ?? opening?.card.instanceId;
      const [details, grid, latest, tracked, observedSales, mine] =
        await Promise.all([
          account && needs.native ? record(id, "details") : undefined,
          account &&
          needs.native &&
          (copyId || (!target.rarity && target.variant))
            ? record(
                id,
                copyId?.toLowerCase() ?? "group:" + finishOf(target.variant!),
              )
            : undefined,
          account && needs.latest
            ? personal.latest(account, scope, id)
            : undefined,
          account && needs.discount && copyId
            ? listings.tracked(account, id)
            : undefined,
          fields.has("Card.LastSale") || fields.has("Card.LastSaleDate")
            ? cachedMarketSales(id)
            : undefined,
          needs.listings && player
            ? market.get("listings", JSON.stringify([base, player, id]))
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
      const ownership = details?.native;
      const listedCopies = status?.copies[id];
      const observed =
        ownership &&
        ownership.copiesKnown !== false &&
        (!listedCopies || details!.at >= listedCopies.at)
          ? {
              at: details!.at,
              auctionIds: ownership.copies.flatMap((c) =>
                c.auctionId ? [c.auctionId] : [],
              ),
            }
          : listedCopies;
      const nativeBaseline = observed && nativeSaleBaseline(observed);
      const privateAt = privateRow?.startedAt ?? privateRow?.fetchedAt ?? 0;
      const baseline =
        nativeBaseline && nativeBaseline.at > privateAt
          ? nativeBaseline
          : open && { at: privateAt, count: open.length };
      const onSale =
        needs.discount &&
        (localSaleStatus(
          status?.changes ?? {},
          id,
          baseline,
          now,
          nativeBaseline,
        ) ??
          (baseline && baseline.count > 0));
      const observedCopy: Partial<PricingCopy> = {};
      const sourceCopy = details?.native?.copies.find(
        (copy) => copy.id.toLowerCase() === copyId?.toLowerCase(),
      );
      function latestFact<
        K extends "serial" | "numberOne" | "variant" | "rarity",
      >(key: K, native: PricingCopy[K], pack: PricingCopy[K]) {
        const nativeKey =
          key === "numberOne" && sourceCopy?.numberOne === undefined
            ? "serial"
            : key;
        let at =
          native === undefined
            ? -1
            : (details!.nativeTimes?.[sourceCopy?.id + ":" + nativeKey] ??
              details!.at);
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
          (sourceCopy?.serial !== undefined
            ? sourceCopy.serial === 1
            : undefined),
        opening?.card.serial !== undefined
          ? opening.card.serial === 1
          : undefined,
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
      const history =
        needs.sales && finish ? await observedMarket(id, finish) : undefined;
      return {
        copyId,
        observedCopy,
        native: details?.native,
        observedSales,
        asOf: now,
        history:
          history && history.at >= (shared?.fetchedAt ?? 0)
            ? { ...recorded, ...history.history }
            : undefined,
        view: {
          card:
            shared?.card &&
            details?.native?.families &&
            (details.nativeTimes?.families ?? details.at) > shared.fetchedAt
              ? { ...shared.card, families: details.native.families }
              : shared?.card,
          listings: open,
          stale: false,
          until: Number.MAX_SAFE_INTEGER,
          listingsUntil: privateRow && Number.MAX_SAFE_INTEGER,
        },
        myLast: latest?.startPrice,
        discountKnown: needs.discount && !!copyId && onSale !== undefined,
        discountBase:
          onSale === false && tracked
            ? discountBase(tracked.listings, threshold)
            : undefined,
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
    void readPolicySnapshots(
      m.targets,
      new Set(m.fields),
      m.account,
      m.threshold,
      m.minimums,
    ).then(reply, () => reply(null));
    return true;
  });
}
