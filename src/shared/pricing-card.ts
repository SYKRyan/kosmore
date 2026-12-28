import {
  marketKey,
  marketHistory,
  numbering,
  originalCopy,
  type MarketKey,
} from "./market-selection";
import { copyStacks, type StackCounts } from "./finish-ownership";
import {
  FINISH_LABEL,
  type CardInsights,
  type Finish,
  type MarketSale,
  type MarketHistory,
  type OwnedCopy,
  type Settings,
  type Variant,
} from "./types";
import { decimal, rarityFlags, type Values } from "./expression-values";
import { finishOf } from "./sale-observations";
import { policyLastSale } from "./last-sale";
import { summarizeAuctions } from "./auction-summary";
import { discountedSalePrice, SALE_MINIMUMS, type SaleRarity } from "./sales-prices";
import type { CardView } from "./services";
import type { TrackedListing } from "../kosmora/my-listings";

// These card fields draw on the same data sources in both policy runners.
export const copyDetailFields = [
  "Serial",
  "State",
  "IsInTrade",
  "IsAlbumLocked",
  "IsExclusive",
  "AcquiredAt",
] as const;
export const nativeCardFields = [
  ...copyDetailFields,
  "OwnedCopyCount",
  "Interest",
  "HasInterest",
  "Readership",
] as const;
export const listingHistoryFields = [
  "MyLastListing",
  "HasMyLastListing",
  "DiscountPrice",
  "IsEligibleForDiscount",
] as const;
export const auctionFields = [
  "LowestListed",
  "ActiveListingCount",
  "HasActiveListings",
  "LowestListingBids",
] as const;

export interface PricingCopy {
  isMine?: boolean;
  subjectId: string;
  displayedOwnedMinimum?: number;
  name: string;
  rarity?: string;
  copyId?: string;
  variant?: Variant;
  numberOne?: boolean;
  serial?: number;
}
export interface PricingData {
  isMine?: boolean;
  /** Incomplete or filtered observations can prove a minimum without an exact total. */
  ownedMinimum?: number;
  ownedCount?: number;
  ownedStacks?: StackCounts;
  copyId?: string;
  observedCopy?: Partial<PricingCopy>;
  history?: MarketHistory;
  observedSales?: MarketSale[];
  native?: CardInsights;
  view?: CardView;
  personalMarkets?: Partial<
    Record<MarketKey, { myLast?: string; discountBase?: string; discountKnown: boolean }>
  >;
  myLast?: string;
  discountBase?: string;
  discountKnown?: boolean;
  asOf?: number;
}
export function discountBase(listings: TrackedListing[], threshold: number) {
  let failed = 0,
    price: string | undefined;
  for (const row of listings) {
    if (/cancel/i.test(row.state ?? "")) continue;
    if (row.group !== "unsold") break;
    price ??= row.startPrice;
    if (++failed >= threshold) return price;
  }
}
export function availabilityFields(values: Values) {
  const count = (key: string) => {
    const value = values[key];
    return typeof value === "bigint" && value > 0n;
  };
  const families = values["Card.Families"];
  return {
    "Card.HasActiveListings": count("Card.ActiveListingCount"),
    "Card.HasFamilies": Array.isArray(families) && families.length > 0,
    "Card.HasInterest": count("Card.Interest"),
    "Card.HasMyLastListing": values["Card.MyLastListing"] != null,
  };
}
const scaled = (n: number | undefined | null) => (n == null ? null : decimal(n.toFixed(6)));
const price = (s: string | undefined | null) => (s == null ? null : BigInt(s));

export function marketValues(
  finish: Finish | undefined,
  numberOne: boolean | undefined,
  data: PricingData,
) {
  const key = finish && marketKey(finish, numberOne);
  const history = key && marketHistory(key, data.view?.card, data.history);
  const sale = policyLastSale(finish, numberOne, history, data.observedSales);
  const auctions =
    key && data.view?.card && summarizeAuctions(data.view, data.view, key, data.asOf ?? Date.now());
  return {
    LastSale: price(sale?.price),
    LastSaleDate: sale?.soldAt ?? null,
    Median: price(history?.median),
    LowSale: price(history?.low),
    HighSale: price(history?.high),
    SaleCount: scaled(history?.count),
    LowestListed: price(auctions?.lowestListing?.price),
    ActiveListingCount: scaled(auctions?.count),
    LowestListingBids: scaled(auctions?.lowestListing?.bids),
  };
}
export function personalValues(
  finish: Finish | undefined,
  numberOne: boolean | undefined,
  data: PricingData,
  settings: Settings,
  rarity?: string,
) {
  const selected = (finish && data.personalMarkets?.[marketKey(finish, numberOne)]) ?? data;
  return {
    MyLastListing: price(selected.myLast),
    IsEligibleForDiscount: selected.discountKnown ? !!selected.discountBase : null,
    DiscountPrice: selected.discountBase
      ? decimal(
          discountedSalePrice(
            selected.discountBase,
            settings.salesDiscountAmount,
            settings.salesDiscountMode,
            SALE_MINIMUMS[rarity as SaleRarity] ?? 1,
          ),
        )
      : null,
  };
}
export function pricingValues(
  target: PricingCopy,
  data: PricingData,
  settings: Settings,
  displayedVariant?: Variant,
): Values {
  const native = data.native,
    card = data.view?.card;
  const copyId = target.copyId ?? data.copyId;
  const observed = data.observedCopy;
  const copy = native?.copies.find((c) => c.id.toLowerCase() === copyId?.toLowerCase());
  const serial = observed?.serial ?? copy?.serial ?? target.serial;
  const variant =
    displayedVariant ??
    observed?.variant ??
    (copy?.finishKnown !== false ? (copy?.variant ?? target.variant) : target.variant);
  const finish = variant && finishOf(variant);
  const original = copyId && !variant?.fullArt && native && originalCopy(native.copies);
  const numberOne =
    (observed && numbering(observed)) ??
    (copy && numbering(copy)) ??
    (serial !== undefined
      ? serial === 1
      : original
        ? original === copyId?.toLowerCase()
        : target.numberOne);
  const families = card?.families ?? native?.families,
    rarity = target.rarity ?? observed?.rarity ?? card?.rarity ?? native?.rarity;
  const flag = (key: "inTrade" | "lockedInAlbum" | "exclusive") => copy?.[key] ?? null;
  const stacks =
    data.ownedStacks ??
    (native && native.copiesKnown !== false ? copyStacks(native.copies, 0) : undefined);
  const stack = finish && stacks?.[finish];
  const minimum = Math.max(
    data.ownedMinimum ?? 0,
    stack && !stack.exact ? stack.quantity : 0,
    target.displayedOwnedMinimum ?? 0,
  );
  const exact = data.ownedCount ?? (stack?.exact ? stack.quantity : undefined);
  const result: Values = {
    Id: target.subjectId,
    Name: card?.name ?? native?.name ?? target.name,
    CopyId: copyId,
    IsMine: target.isMine ?? data.isMine ?? false,
    Rarity: rarity,
    Finish: finish && FINISH_LABEL[finish],
    IsStandard: variant && !variant.fullArt && !variant.veil,
    IsShiny: variant?.veil,
    IsFullArt: variant?.fullArt,
    IsNumberOne: numberOne,
    Serial: scaled(serial),
    State: copy?.state,
    IsInTrade: flag("inTrade"),
    IsAlbumLocked: flag("lockedInAlbum"),
    IsExclusive: flag("exclusive"),
    AcquiredAt: copy?.acquiredAt,
    Families: families?.map((f) => f.name),
    FamilyIds: families?.map((f) => f.id),
    IsQuest: card ? !!card.quests.length : native?.questMember,
    QuestIds: card?.quests,
    OwnedCopyCount: scaled(exact !== undefined && exact >= minimum ? exact : undefined),
    Interest: scaled(native?.interested),
    Readership: scaled(native?.readership),
    ...marketValues(finish, numberOne, data),
    ...personalValues(finish, numberOne, data, settings, rarity),
  };
  const values = Object.fromEntries(
    Object.entries(result).map(([k, v]) => ["Card." + k, v ?? null]),
  );
  return {
    ...values,
    ...availabilityFields(values),
    ...rarityFlags(rarity),
    ...((data.ownedMinimum !== undefined || minimum > 0) && { ownedMinimum: scaled(minimum) }),
  };
}
export function targetCopy(native: CardInsights, copy: OwnedCopy): PricingCopy {
  return {
    subjectId: native.subjectId,
    name: native.name,
    rarity: native.rarity,
    copyId: copy.id,
    serial: copy.serial,
    variant: copy.finishKnown !== false ? copy.variant : undefined,
    numberOne: numbering(copy),
  };
}
