import type { MarketKey } from "./market-selection";
import type { CollectionAccounts, ViewSwitches } from "./collection-views";
import type { DiscountMode, SaleRarity } from "./sales-prices";
import type { PricingPolicy } from "./pricing-policies";

export type Finish = "plain" | "veil" | "fullart";
export const FINISHES: Finish[] = ["plain", "veil", "fullart"];
export const FINISH_LABEL: Record<Finish, string> = {
  plain: "Standard",
  veil: "Shiny",
  fullart: "Full art",
};
// The tooltip compares the original #1 alongside the three physical finishes.
export type MarketVariant = Finish | "numberOne";
export const MARKET_VARIANTS: MarketVariant[] = ["plain", "numberOne", "veil", "fullart"];
export const MARKET_LABEL = { ...FINISH_LABEL, numberOne: "#1" };
export function marketVariant(finish: Finish, numberOne?: boolean): MarketVariant {
  return finish !== "fullart" && numberOne ? "numberOne" : finish;
}
export interface Variant {
  veil: boolean;
  fullArt: boolean;
}
export interface CardContext {
  isMine?: boolean;
  serial?: number;
  finishKnown?: boolean;
  fromPackHistory?: boolean;
  subjectId: string;
  displayedOwnedMinimum?: number;
  rarity?: SaleRarity;
  numberOne?: boolean;
  copyId?: string;
  name: string;
  variant: Variant;
  surface: "reveal" | "summary" | "viewer" | "page";
  anchor: HTMLElement;
  openingIds: string[];
  entryIndex?: number;
}
export interface Account {
  key: string;
  handle: string;
  currentOpeningId?: string;
}
export interface OwnedCopy {
  id: string;
  subjectId: string;
  state: string;
  auctionId?: string;
  finishKnown?: false;
  lockedInAlbum?: boolean;
  exclusive?: boolean;
  inTrade?: boolean;
  variant: Variant;
  serial?: number;
  numberOne?: boolean;
  acquiredAt?: string;
}
export interface TooltipCopies {
  copies?: OwnedCopy[];
  chosen?: OwnedCopy;
  problem?: string;
}
export interface AlbumAddResult {
  outcome: "added" | "present" | "unavailable";
  selection: TooltipCopies;
}
export interface CardInsights {
  subjectId: string;
  name: string;
  rarity: string;
  interested: number | null;
  readership: number | null;
  readershipSource?: string;
  copies: OwnedCopy[];
  copiesKnown?: boolean;
  onSale?: boolean;
  questMember?: boolean;
  families: CardFamily[] | null;
}
export interface CardFamily {
  id: string;
  name: string;
  /** false when this card does not count toward the family's tiers. */
  economic?: false;
}
export interface Friend {
  handle: string;
  key: string;
}
export type SaleHighlight = "bid" | "lowest" | "undercut";
export interface AuctionPrice {
  price: string;
  bids?: number;
  soleOwnListing?: true;
}
export interface MarketSale {
  price: string;
  soldAt: string;
  finish: Finish;
  numberOne?: boolean;
}
export interface Sale extends MarketSale {
  auctionId: string;
}
export interface MarketHistory {
  numberOne?: boolean;
  // Original sample times for aggregate fields inherited from an earlier response.
  inheritedAt?: Partial<Record<"low" | "median" | "high", number>>;
  finish: Finish;
  days: number;
  count: number;
  low: string | null;
  median: string | null;
  high: string | null;
  sales: Sale[];
  complete: boolean;
  lastSale?: MarketSale;
  daily?: {
    day: string;
    count: number;
    low: string;
    median: string;
    high: string;
  }[];
}
export interface Album {
  id: string;
  name: string;
  items: number;
  contains?: boolean;
  confirmedAt?: number;
  containsCount?: number;
}
export interface AlbumMembership {
  albumId: string;
  contains: boolean;
}
export interface OpeningCard {
  finishKnown?: false;
  serial?: number;
  openingId: string;
  slot: number;
  subjectId: string;
  instanceId: string;
  rarity: string;
  variant: Variant;
}
import type { Placement } from "./card-layout";
export interface Settings extends ViewSwitches, Placement {
  focusAccounts?: import("./focus").FocusAccounts;
  collectionViewsEnabled: boolean;
  collectionViews: CollectionAccounts;
  schemaVersion: 1;
  enabled: boolean;
  disableHoverTooltipInPulsar: boolean;
  disableHoverTooltipInVortex: boolean;
  disableHoverTooltipOnFullArts: boolean;
  disableHoverTooltipOnUserProfiles: boolean;
  disableHoverTooltipInTomes: boolean;
  useOverlayButtonInsteadOfHover: boolean;
  tooltipTakesFocus: boolean;
  outsideClickClosesTooltipOnly: boolean;
  fullScreenCenteredOnOpen: boolean;
  tooltipUiScale: number;
  lockTooltipToBrowserZoom: boolean;
  enablePopOuts: boolean;
  popOutMode: "window" | "pictureInPicture";
  socialEnabled: boolean;
  socialRemindersMasterEnabled: boolean;
  profileRemindersEnabled: boolean;
  profileRemindersPinned: boolean;
  socialRemindersEnabled: boolean;
  socialRemindersPinned: boolean;
  tradeRemindersEnabled: boolean;
  showTradeFamilyBadges: boolean;
  showTradePossibleInterest: boolean;
  tradeRaritySymbols: boolean;
  showTradeNotes: boolean;
  tradeNotesPinned: boolean;
  tradeNotesHoverDelayMs: number;
  tradeNotesDismissDelayMs: number;
  tradeNotesWidth: number;
  tradeNotesHeight: number;
  friendTooltipEnabled: boolean;
  friendHoverDelayMs: number;
  friendDismissDelayMs: number;
  friendTooltipWidth: number;
  lockFriendTooltipToBrowserZoom: boolean;
  friendTooltipHeight: number;
  friendTooltipPosition: import("./popup-layout").PopupPosition | null;
  hotkeysEnabled: boolean;
  navigationHotkeysEnabled: boolean;
  hoverTooltipHotkeysEnabled: boolean;
  packOpeningsEnabled: boolean;
  packHistoryEnabled: boolean;
  packHistoryHotkeysEnabled: boolean;
  packHistoryHeight: number;
  showPackHistoryButton: boolean;
  packOpeningHotkeysEnabled: boolean;
  anyKeyDismissesFoundPack: boolean;
  autoSkipOpening: boolean;
  autoDismissFoundPack: boolean;
  showRemainingPackCount: boolean;
  showCustomHighlights: boolean;
  packShowHighlights: boolean;
  packHistoryShowHighlights: boolean;
  marketShowHighlights: boolean;
  collectionShowHighlights: boolean;
  albumsShowHighlights: boolean;
  fusionPreviewShowHighlights: boolean;
  fusionResultsShowHighlights: boolean;
  packHighlightPolicy: string;
  packHistoryHighlightPolicy: string;
  marketHighlightPolicy: string;
  collectionHighlightPolicy: string;
  albumsHighlightPolicy: string;
  fusionPreviewHighlightPolicy: string;
  fusionResultsHighlightPolicy: string;
  highlightPolicies: import("./pricing-policies").PricingPolicy[];
  hasHadHighlightPolicy: boolean;
  packShowPriceWarning: boolean;
  showPriceWarning: boolean;
  collectionShowPriceWarning: boolean;
  collectionWarningThreshold: number;
  collectionWarningOmitMythic: boolean;
  albumsShowPriceWarning: boolean;
  albumsWarningThreshold: number;
  albumsWarningOmitMythic: boolean;
  packWarningThreshold: number;
  packWarningOmitMythic: boolean;
  cardOverlaysEnabled: boolean;
  disableCardOverlaysInPulsar: boolean;
  disableCardOverlaysInVortex: boolean;
  disableCardOverlaysOnFullArts: boolean;
  disableCardOverlaysOnUserProfiles: boolean;
  disableCardOverlaysInTomes: boolean;
  salesOverlaysEnabled: boolean;
  showSalesLastSale: boolean;
  salesLastSaleSetsPrice: boolean;
  salesLastSaleAdjustment: number;
  showSalesMedian: boolean;
  salesMedianSetsPrice: boolean;
  salesMedianAdjustment: number;
  showSalesLowestListing: boolean;
  salesLowestListingSetsPrice: boolean;
  salesLowestListingAdjustment: number;
  showSalesMyLastListing: boolean;
  salesMyLastListingSetsPrice: boolean;
  salesMyLastListingAdjustment: number;
  salesDiscountEnabled: boolean;
  salesDiscountAmount: number;
  salesDiscountMode: DiscountMode;
  salesDiscountThreshold: number;
  salesCustomPricingEnabled: boolean;
  salesPricingPolicies: PricingPolicy[];
  salesPricingFunctions: import("./pricing-functions").PricingFunction[];
  hasHadPricingPolicy: boolean;
  salesCustomMinimumsEnabled: boolean;
  salesCustomMinimums: Record<SaleRarity, number>;
  salesQuickPricesEnabled: boolean;
  salesQuickPrices: number[];
  statBoxesEnabled: boolean;
  pinnedAlbumsEnabled: boolean;
  closeTooltipWhenAddedToAlbum: boolean;
  applyCloseBehaviorToPinnedTooltips: boolean;
  hoverDelayMs: number;
  dismissDelayMs: number;
  popupWidth: number;
  popupHeight: number;
  popupPosition: import("./popup-layout").PopupPosition | null;
  showSaleHistoryOverlay: boolean;
  showLastSalePriceOverlay: boolean;
  useMedianOverlayPrice: boolean;
  showActiveAuctionsOverlay: boolean;
  showLowestListingPriceOverlay: boolean;
  showAuctionBidCounts: boolean;
  showOnSaleOverlay: boolean;
  highlightLowestListings: boolean;
  disableLowestListingPulse: boolean;
  warnUndercutListings: boolean;
  disableUndercutPulse: boolean;
  showFriendInterestOverlay: boolean;
  showQuestOverlay: boolean;
  reportsEnabled: boolean;
  reports: import("./market-reports").ReportOptions;
  fusionSettingsEnabled: boolean;
  fusionShowPriceWarning: boolean;
  fusionWarningThreshold: number;
  fusionReviewOverlayButton: boolean;
  fusionReviewOverlayButtonDisableWhenPoppedOut: boolean;
  fusionReviewOutsideClickOnly: boolean;
  fusionReviewOutsideClickOnlyDisableWhenPoppedOut: boolean;
  familyImpactOverlaysEnabled: boolean;
  useFamilyBlacklist: boolean;
  familyBlacklist: string[];
  showSalesFamilyOverlay: boolean;
  showFusionFamilyOverlay: boolean;
  showTradeFamilyOverlay: boolean;
  showVortexFamilyOverlay: boolean;
  stats: import("./stat-catalog").StatPreference[];
  hotkeys: import("./hotkeys").Hotkeys;
  packOpeningHotkeys: import("./hotkeys").Hotkeys<import("./hotkeys").PackOpeningId>;
  packHistoryHotkeys: import("./hotkeys").Hotkeys<import("./hotkeys").PackHistoryId>;
  hoverTooltipHotkeys: import("./hotkeys").Hotkeys<import("./hotkeys").HoverTooltipId>;
  pinnedAlbums: Record<string, string[]>;
  pinnedAlbumHotkeys: import("./hotkeys").PinnedAlbumHotkeys;
}
export interface KosmoraClient {
  resolveNumbering?(context: CardContext, copyId?: string): void;
  questRosters?(
    id: string,
    signal: AbortSignal,
    currentRarity?: SaleRarity,
  ): Promise<import("../kosmora/quests").QuestRoster[]>;
  highlightValues?(
    card: CardContext,
    fields: Set<string>,
    settings: Settings,
    signal: AbortSignal,
    onExpiry?: (at: number) => void,
  ): Promise<import("./expression-values").Values>;
  listingChoices?(
    id: string,
    name: string,
    finish: MarketKey,
    account: string,
    signal: AbortSignal,
    verify: boolean,
  ): Promise<import("../kosmora/overlay-listings").Candidate[]>;
  endListing?(
    row: import("../kosmora/overlay-listings").Candidate,
    name: string,
    account: string,
    signal: AbortSignal,
    permitted: () => boolean,
  ): Promise<void>;
  ownAuctionFor?(
    id: string,
    finish: MarketKey,
    expectedAccount: string,
    signal: AbortSignal,
    displayed?: import("./services").ServicesListing,
  ): Promise<string>;
  saleStatus?(id: string, finish?: MarketKey): boolean | undefined;
  saleHighlight?(
    id: string,
    finish: MarketKey,
  ): { state?: SaleHighlight; listing?: import("./services").ServicesListing } | undefined;
  observeCardIds?(ids: string[], prefetch?: boolean): void | Promise<void>;
  prepareReviewCards?(ids: string[], signal: AbortSignal): Promise<void>;
  peekReviewCard?(id: string): import("./services").ServicesCard | undefined;
  collectionCards?(ids: string[], ahead: boolean): Promise<string[]>;
  readonly displayAccount?: Account;
  hasInteractiveReads?(): boolean;
  hasActiveAuctions?(
    id: string,
    finish: MarketKey,
    signal?: AbortSignal,
    onMatch?: () => void,
  ): Promise<boolean>;
  hasSaleHistory?(id: string, finish: MarketKey, signal?: AbortSignal): Promise<boolean>;
  peekAuction?(
    id: string,
    finish: MarketKey,
  ):
    | (import("./services").PriceTiming & {
        value: {
          count: number;
          lowestListing?: AuctionPrice;
          lowestIsYours?: boolean;
          until?: number;
        };
      })
    | undefined;
  peekHistory?(
    id: string,
    finish: MarketKey,
  ): (import("./services").PriceTiming & { value: MarketHistory }) | undefined;
  cachedListings(
    id: string,
    signal?: AbortSignal,
    cacheOnly?: boolean,
  ): Promise<import("../kosmora/my-listings").TrackedListingHistory>;
  latestListing(
    id: string,
    signal?: AbortSignal,
    market?: MarketKey,
  ): Promise<import("../kosmora/my-listings").TrackedListing | undefined>;
  discountListingPrice(
    subject: string,
    copyId: string,
    threshold: number,
    listings: import("../kosmora/my-listings").TrackedListing[],
    signal: AbortSignal,
  ): Promise<string | undefined>;
  possibleInterest(
    familyIds: string[],
    signal?: AbortSignal,
    fresh?: boolean,
  ): Promise<import("../kosmora/trade-interest").InterestCounts>;
  verifiedCopy(
    subject: string,
    copyId: string,
    expectedAccount: string,
    signal?: AbortSignal,
  ): Promise<OwnedCopy>;
  account(
    signal?: AbortSignal,
    fresh?: boolean,
    feature?: import("./diagnostics").NativeFeature,
  ): Promise<Account>;
  friends(signal?: AbortSignal, fresh?: boolean): Promise<Friend[]>;
  families(
    signal?: AbortSignal,
    fresh?: boolean,
  ): Promise<import("../kosmora/families").FamilyChoice[]>;
  insights(
    subjectId: string,
    signal?: AbortSignal,
    fresh?: boolean,
    includeMyListings?: boolean,
  ): Promise<CardInsights>;
  activeAuctions(
    subjectId: string,
    finish: MarketKey,
    signal?: AbortSignal,
    fresh?: boolean,
    onMatch?: () => void,
  ): Promise<number>;
  lowestListing(
    subjectId: string,
    finish: MarketKey,
    signal?: AbortSignal,
    fresh?: boolean,
  ): Promise<AuctionPrice | undefined>;
  history(
    subjectId: string,
    finish: MarketKey,
    signal?: AbortSignal,
    fresh?: boolean,
  ): Promise<MarketHistory>;
  albums(subjectId?: string, signal?: AbortSignal): Promise<Album[]>;
  tooltipCopies(
    context: CardContext,
    account: string,
    pinnedAlbums: boolean,
    signal?: AbortSignal,
  ): Promise<TooltipCopies>;
  add(
    albumId: string,
    context: CardContext,
    expectedAccount: string,
    manualCopyId?: string,
    signal?: AbortSignal,
  ): Promise<AlbumAddResult>;
  remove(albumId: string, subjectId: string, expectedAccount: string): Promise<void>;
}
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "The request failed. Please try again.";
}
