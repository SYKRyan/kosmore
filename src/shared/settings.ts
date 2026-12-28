import { parseReports } from "./market-reports";
import { placement } from "./card-layout";
import { readFocus } from "./focus";
import { readCollections } from "./collection-views";
import { readPortableFunctions, rewritePolicy } from "./pricing-functions";
import {
  exampleHighlightPolicy,
  includeExamplePolicy,
  readPricingPolicies,
} from "./pricing-policies";
import type { Settings } from "./types";
import { defaultStats, parseStats } from "./stat-catalog";
import {
  parseHotkeys,
  parseHoverTooltipHotkeys,
  parsePackOpeningHotkeys,
  parsePackHistoryHotkeys,
  parsePinnedAlbumHotkeys,
} from "./hotkeys";
import { CARD_TOOLTIP_MIN, parsePopupPosition } from "./popup-layout";
import {
  SALE_MINIMUMS,
  type SaleRarity,
  validDiscountThreshold,
  validWarningThreshold,
  validSaleAdjustment,
  validSalePrice,
} from "./sales-prices";
import { normalizeFamilyTokens } from "./friend-reminders";
export const SETTINGS_KEY = "kosmore.settings";
const baseSettings = (): Settings => ({
  schemaVersion: 1,
  enabled: true,
  disableHoverTooltipInPulsar: false,
  disableHoverTooltipInVortex: false,
  disableHoverTooltipOnFullArts: false,
  disableHoverTooltipOnUserProfiles: false,
  disableHoverTooltipInTomes: false,
  useOverlayButtonInsteadOfHover: false,
  tooltipTakesFocus: false,
  outsideClickClosesTooltipOnly: false,
  fullScreenCenteredOnOpen: false,
  tooltipUiScale: 100,
  lockTooltipToBrowserZoom: false,
  enablePopOuts: true,
  popOutMode: "window",
  socialEnabled: true,
  socialRemindersMasterEnabled: true,
  profileRemindersEnabled: true,
  profileRemindersPinned: false,
  socialRemindersEnabled: true,
  socialRemindersPinned: false,
  tradeRemindersEnabled: true,
  showTradeFamilyBadges: true,
  showTradePossibleInterest: true,
  tradeRaritySymbols: true,
  showTradeNotes: true,
  tradeNotesPinned: false,
  tradeNotesHoverDelayMs: 300,
  tradeNotesDismissDelayMs: 200,
  tradeNotesWidth: 320,
  tradeNotesHeight: 240,
  friendTooltipEnabled: true,
  friendHoverDelayMs: 300,
  friendDismissDelayMs: 200,
  friendTooltipWidth: 320,
  lockFriendTooltipToBrowserZoom: false,
  friendTooltipHeight: 560,
  friendTooltipPosition: null,
  hotkeysEnabled: true,
  navigationHotkeysEnabled: true,
  hoverTooltipHotkeysEnabled: true,
  packOpeningsEnabled: true,
  packHistoryEnabled: true,
  packHistoryHotkeysEnabled: true,
  packHistoryHeight: 0,
  showPackHistoryButton: true,
  packOpeningHotkeysEnabled: false,
  anyKeyDismissesFoundPack: true,
  autoSkipOpening: false,
  autoDismissFoundPack: false,
  showRemainingPackCount: true,
  showCustomHighlights: false,
  packShowHighlights: false,
  packHistoryShowHighlights: false,
  marketShowHighlights: false,
  collectionShowHighlights: false,
  albumsShowHighlights: false,
  fusionPreviewShowHighlights: false,
  fusionResultsShowHighlights: false,
  packHighlightPolicy: "",
  packHistoryHighlightPolicy: "",
  marketHighlightPolicy: "",
  collectionHighlightPolicy: "",
  albumsHighlightPolicy: "",
  fusionPreviewHighlightPolicy: "",
  fusionResultsHighlightPolicy: "",
  highlightPolicies: [],
  hasHadHighlightPolicy: false,
  packShowPriceWarning: false,
  showPriceWarning: true,
  collectionShowPriceWarning: false,
  collectionWarningThreshold: 200,
  collectionWarningOmitMythic: false,
  albumsShowPriceWarning: false,
  albumsWarningThreshold: 200,
  albumsWarningOmitMythic: false,
  packWarningThreshold: 200,
  packWarningOmitMythic: false,
  cardOverlaysEnabled: true,
  disableCardOverlaysInPulsar: false,
  disableCardOverlaysInVortex: false,
  disableCardOverlaysOnFullArts: false,
  disableCardOverlaysOnUserProfiles: false,
  disableCardOverlaysInTomes: false,
  salesOverlaysEnabled: true,
  showSalesLastSale: true,
  salesLastSaleSetsPrice: true,
  salesLastSaleAdjustment: 0,
  showSalesMedian: false,
  salesMedianSetsPrice: true,
  salesMedianAdjustment: 0,
  showSalesLowestListing: true,
  salesLowestListingSetsPrice: true,
  salesLowestListingAdjustment: 0,
  showSalesMyLastListing: true,
  salesMyLastListingSetsPrice: true,
  salesMyLastListingAdjustment: 0,
  salesDiscountEnabled: false,
  salesDiscountAmount: 25,
  salesDiscountMode: "flat",
  salesDiscountThreshold: 5,
  salesCustomPricingEnabled: true,
  salesPricingPolicies: [],
  salesPricingFunctions: [],
  hasHadPricingPolicy: false,
  salesCustomMinimumsEnabled: false,
  salesCustomMinimums: { ...SALE_MINIMUMS },
  salesQuickPricesEnabled: false,
  salesQuickPrices: [],
  statBoxesEnabled: true,
  pinnedAlbumsEnabled: true,
  closeTooltipWhenAddedToAlbum: false,
  applyCloseBehaviorToPinnedTooltips: false,
  hoverDelayMs: 300,
  dismissDelayMs: 200,
  popupWidth: 440,
  popupHeight: 900,
  popupPosition: null,
  showSaleHistoryOverlay: true,
  showLastSalePriceOverlay: true,
  useMedianOverlayPrice: false,
  showActiveAuctionsOverlay: true,
  showLowestListingPriceOverlay: true,
  showAuctionBidCounts: true,
  showOnSaleOverlay: true,
  highlightLowestListings: false,
  disableLowestListingPulse: false,
  warnUndercutListings: false,
  disableUndercutPulse: false,
  showFriendInterestOverlay: true,
  showQuestOverlay: true,
  collectionViewsEnabled: true,
  collectionViewsRestore: false,
  collectionViewsControls: true,
  collectionViewsCreate: true,
  collectionViewsUpdate: true,
  collectionViewsEdit: true,
  collectionViewsHotkeys: true,
  collectionViewsAnywhere: true,
  collectionViewsPinned: true,
  collectionViews: {},
  reportsEnabled: true,
  reports: parseReports(),
  fusionSettingsEnabled: true,
  fusionShowPriceWarning: true,
  fusionWarningThreshold: 200,
  fusionReviewOverlayButton: true,
  fusionReviewOverlayButtonDisableWhenPoppedOut: true,
  fusionReviewOutsideClickOnly: true,
  fusionReviewOutsideClickOnlyDisableWhenPoppedOut: true,
  familyImpactOverlaysEnabled: true,
  useFamilyBlacklist: false,
  familyBlacklist: [],
  showSalesFamilyOverlay: true,
  showFusionFamilyOverlay: true,
  showTradeFamilyOverlay: true,
  showVortexFamilyOverlay: true,
  stats: defaultStats(),
  hotkeys: {},
  packOpeningHotkeys: {},
  packHistoryHotkeys: {},
  hoverTooltipHotkeys: {},
  pinnedAlbums: {},
  pinnedAlbumHotkeys: {},
});
export function parseSavedSettings(value: unknown): Settings {
  const d = baseSettings();
  if (!value || typeof value !== "object") return d;
  const v = value as Partial<Settings>;
  if (v.schemaVersion !== 1) return d;
  if (v.popOutMode === "pictureInPicture") d.popOutMode = v.popOutMode;
  d.reports = parseReports(v.reports);
  Object.assign(d, placement(v));
  if (v.focusAccounts !== undefined) d.focusAccounts = readFocus(v.focusAccounts);
  d.collectionViews = readCollections(v.collectionViews);
  d.salesPricingPolicies = readPricingPolicies(v.salesPricingPolicies);
  d.highlightPolicies = readPricingPolicies(v.highlightPolicies, true);
  d.hasHadHighlightPolicy = v.hasHadHighlightPolicy === true || d.highlightPolicies.length > 0;
  for (const key of [
    "packHighlightPolicy",
    "packHistoryHighlightPolicy",
    "marketHighlightPolicy",
    "collectionHighlightPolicy",
    "albumsHighlightPolicy",
    "fusionPreviewHighlightPolicy",
    "fusionResultsHighlightPolicy",
  ] as const)
    if (
      typeof v[key] === "string" &&
      d.highlightPolicies.some((policy) => policy.id === v[key] && policy.enabled !== false)
    )
      d[key] = v[key];
  if (v.salesPricingFunctions !== undefined) {
    try {
      const { definitions, names } = readPortableFunctions(v.salesPricingFunctions);
      d.salesPricingFunctions = definitions;
      if (names.size)
        d.highlightPolicies = d.highlightPolicies.map((policy) =>
          rewritePolicy(policy, names, true),
        );
      if (names.size)
        d.salesPricingPolicies = d.salesPricingPolicies.map((policy) =>
          rewritePolicy(policy, names, true),
        );
    } catch {
      /* Invalid saved libraries fall back to the default empty library. */
    }
  }
  d.hasHadPricingPolicy = v.hasHadPricingPolicy === true || d.salesPricingPolicies.length > 0;
  d.stats = parseStats(v.stats);
  d.hotkeys = parseHotkeys(v.hotkeys);
  d.packOpeningHotkeys = parsePackOpeningHotkeys(v.packOpeningHotkeys, d.hotkeys);
  d.hoverTooltipHotkeys = parseHoverTooltipHotkeys(
    v.hoverTooltipHotkeys,
    d.hotkeys,
    d.packOpeningHotkeys,
  );
  d.packHistoryHotkeys = parsePackHistoryHotkeys(
    v.packHistoryHotkeys,
    d.hotkeys,
    d.packOpeningHotkeys,
    d.hoverTooltipHotkeys,
  );
  d.popupPosition = parsePopupPosition(v.popupPosition);
  d.friendTooltipPosition = parsePopupPosition(v.friendTooltipPosition);
  if (
    Array.isArray(v.familyBlacklist) &&
    v.familyBlacklist.every((name) => typeof name === "string")
  ) {
    try {
      d.familyBlacklist = normalizeFamilyTokens(v.familyBlacklist, "in the family blacklist");
    } catch {
      /* Invalid saved lists fall back to empty. */
    }
  }
  if (typeof v.enabled === "boolean") d.enabled = v.enabled;
  for (const key of [
    "disableHoverTooltipInPulsar",
    "disableCardOverlaysInPulsar",
    "disableHoverTooltipInVortex",
    "disableHoverTooltipOnFullArts",
    "disableHoverTooltipOnUserProfiles",
    "disableHoverTooltipInTomes",
    "disableCardOverlaysInVortex",
    "disableCardOverlaysOnFullArts",
    "disableCardOverlaysOnUserProfiles",
    "disableCardOverlaysInTomes",
    "useOverlayButtonInsteadOfHover",
    "tooltipTakesFocus",
    "outsideClickClosesTooltipOnly",
    "fullScreenCenteredOnOpen",
    "lockTooltipToBrowserZoom",
    "enablePopOuts",
    "lockFriendTooltipToBrowserZoom",
    "socialEnabled",
    "socialRemindersMasterEnabled",
    "profileRemindersEnabled",
    "profileRemindersPinned",
    "socialRemindersEnabled",
    "socialRemindersPinned",
    "tradeRemindersEnabled",
    "showTradeFamilyBadges",
    "showTradePossibleInterest",
    "tradeRaritySymbols",
    "showTradeNotes",
    "tradeNotesPinned",
    "showTradeFamilyOverlay",
    "showVortexFamilyOverlay",
    "collectionViewsEnabled",
    "collectionViewsRestore",
    "collectionViewsControls",
    "collectionViewsCreate",
    "collectionViewsUpdate",
    "collectionViewsEdit",
    "collectionViewsHotkeys",
    "collectionViewsAnywhere",
    "collectionViewsPinned",
    "reportsEnabled",
    "fusionSettingsEnabled",
    "fusionShowPriceWarning",
    "fusionReviewOverlayButton",
    "fusionReviewOverlayButtonDisableWhenPoppedOut",
    "fusionReviewOutsideClickOnly",
    "fusionReviewOutsideClickOnlyDisableWhenPoppedOut",
    "familyImpactOverlaysEnabled",
    "useFamilyBlacklist",
    "showSalesFamilyOverlay",
    "friendTooltipEnabled",
    "hotkeysEnabled",
    "navigationHotkeysEnabled",
    "hoverTooltipHotkeysEnabled",
    "packOpeningsEnabled",
    "packHistoryEnabled",
    "showPackHistoryButton",
    "packOpeningHotkeysEnabled",
    "packHistoryHotkeysEnabled",
    "anyKeyDismissesFoundPack",
    "autoSkipOpening",
    "autoDismissFoundPack",
    "showRemainingPackCount",
    "packShowPriceWarning",
    "packWarningOmitMythic",
    "showCustomHighlights",
    "packShowHighlights",
    "packHistoryShowHighlights",
    "marketShowHighlights",
    "collectionShowHighlights",
    "albumsShowHighlights",
    "fusionPreviewShowHighlights",
    "fusionResultsShowHighlights",
    "showPriceWarning",
    "collectionShowPriceWarning",
    "collectionWarningOmitMythic",
    "albumsShowPriceWarning",
    "albumsWarningOmitMythic",
    "cardOverlaysEnabled",
    "showAuctionBidCounts",
    "highlightLowestListings",
    "disableLowestListingPulse",
    "warnUndercutListings",
    "disableUndercutPulse",
    "salesOverlaysEnabled",
    "showSalesLastSale",
    "salesLastSaleSetsPrice",
    "showSalesMedian",
    "salesMedianSetsPrice",
    "useMedianOverlayPrice",
    "showSalesLowestListing",
    "salesLowestListingSetsPrice",
    "showSalesMyLastListing",
    "salesMyLastListingSetsPrice",
    "salesDiscountEnabled",
    "salesCustomPricingEnabled",
    "salesCustomMinimumsEnabled",
    "salesQuickPricesEnabled",
    "statBoxesEnabled",
    "pinnedAlbumsEnabled",
  ] as const)
    if (typeof v[key] === "boolean") d[key] = v[key];
  for (const key of [
    "salesLastSaleAdjustment",
    "salesMedianAdjustment",
    "salesLowestListingAdjustment",
    "salesMyLastListingAdjustment",
  ] as const)
    if (validSaleAdjustment(v[key])) d[key] = v[key];
  for (const key of [
    "fusionWarningThreshold",
    "packWarningThreshold",
    "collectionWarningThreshold",
    "albumsWarningThreshold",
  ] as const)
    if (validWarningThreshold(v[key])) d[key] = v[key];
  if (validSalePrice(v.salesDiscountAmount, 1)) d.salesDiscountAmount = v.salesDiscountAmount;
  if (v.salesDiscountMode === "percent") d.salesDiscountMode = "percent";
  if (validDiscountThreshold(v.salesDiscountThreshold))
    d.salesDiscountThreshold = v.salesDiscountThreshold;
  if (Array.isArray(v.salesQuickPrices))
    d.salesQuickPrices = v.salesQuickPrices.filter((price) => validSalePrice(price));
  for (const rarity of Object.keys(SALE_MINIMUMS) as SaleRarity[]) {
    const minimum = v.salesCustomMinimums?.[rarity];
    if (validSalePrice(minimum, SALE_MINIMUMS[rarity])) d.salesCustomMinimums[rarity] = minimum;
  }
  if (typeof v.closeTooltipWhenAddedToAlbum === "boolean")
    d.closeTooltipWhenAddedToAlbum = v.closeTooltipWhenAddedToAlbum;
  if (typeof v.applyCloseBehaviorToPinnedTooltips === "boolean")
    d.applyCloseBehaviorToPinnedTooltips = v.applyCloseBehaviorToPinnedTooltips;
  if (typeof v.showSaleHistoryOverlay === "boolean")
    d.showSaleHistoryOverlay = v.showSaleHistoryOverlay;
  if (typeof v.showLastSalePriceOverlay === "boolean")
    d.showLastSalePriceOverlay = v.showLastSalePriceOverlay;
  if (typeof v.showActiveAuctionsOverlay === "boolean")
    d.showActiveAuctionsOverlay = v.showActiveAuctionsOverlay;
  if (typeof v.showLowestListingPriceOverlay === "boolean")
    d.showLowestListingPriceOverlay = v.showLowestListingPriceOverlay;
  if (typeof v.showOnSaleOverlay === "boolean") d.showOnSaleOverlay = v.showOnSaleOverlay;
  if (typeof v.showFriendInterestOverlay === "boolean")
    d.showFriendInterestOverlay = v.showFriendInterestOverlay;
  if (typeof v.showQuestOverlay === "boolean") d.showQuestOverlay = v.showQuestOverlay;
  if (typeof v.showFusionFamilyOverlay === "boolean")
    d.showFusionFamilyOverlay = v.showFusionFamilyOverlay;
  if (typeof v.hoverDelayMs === "number" && Number.isFinite(v.hoverDelayMs))
    d.hoverDelayMs = Math.min(2000, Math.max(100, Math.round(v.hoverDelayMs)));
  for (const [key, min, max] of [
    ["tradeNotesHoverDelayMs", 100, 2000],
    ["tradeNotesDismissDelayMs", 0, 30000],
    ["tradeNotesWidth", 240, 1200],
    ["tradeNotesHeight", 120, 1600],
    ["friendHoverDelayMs", 100, 2000],
    ["friendDismissDelayMs", 0, 30000],
    ["friendTooltipWidth", 240, 1200],
    ["friendTooltipHeight", 160, 1600],
    ["dismissDelayMs", 0, 30000],
    ["popupWidth", CARD_TOOLTIP_MIN.minWidth, 1200],
    ["tooltipUiScale", 20, 200],
    ["popupHeight", CARD_TOOLTIP_MIN.minHeight, 1600],
    ["packHistoryHeight", 0, 1600],
  ] as const) {
    const value = v[key];
    if (typeof value === "number" && Number.isFinite(value))
      d[key] = Math.min(max, Math.max(min, Math.round(value)));
  }
  if (v.pinnedAlbums && typeof v.pinnedAlbums === "object")
    for (const [account, ids] of Object.entries(v.pinnedAlbums)) {
      if (/^[a-z0-9_]{1,24}$/.test(account) && Array.isArray(ids))
        Object.defineProperty(d.pinnedAlbums, account, {
          enumerable: true,
          configurable: true,
          writable: true,
          value: [
            ...new Set(
              ids.filter(
                (id): id is string =>
                  typeof id === "string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id),
              ),
            ),
          ].slice(0, 200),
        });
    }
  d.pinnedAlbumHotkeys = parsePinnedAlbumHotkeys(
    v.pinnedAlbumHotkeys,
    d.pinnedAlbums,
    d.hotkeys,
    d.packOpeningHotkeys,
    d.hoverTooltipHotkeys,
    d.packHistoryHotkeys,
  );
  return d;
}
export function parseSettings(value: unknown): Settings {
  const settings = parseSavedSettings(value);
  if (!settings.hasHadHighlightPolicy) settings.highlightPolicies = [exampleHighlightPolicy()];
  settings.hasHadHighlightPolicy = true;
  settings.salesPricingPolicies = includeExamplePolicy(
    settings.salesPricingPolicies,
    settings.hasHadPricingPolicy,
  );
  settings.hasHadPricingPolicy ||= settings.salesPricingPolicies.length > 0;
  return settings;
}
export const defaults = (): Settings => parseSettings(undefined);
export async function readSettings(): Promise<Settings> {
  return parseSettings((await chrome.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY]);
}
// Options pages and the extension worker share this origin lock. Keep each
// read/modify/write together, including restores and game-tab view changes.
export function withSettingsLock<T>(write: () => Promise<T>): Promise<T> {
  return navigator.locks.request(SETTINGS_KEY, write);
}
export async function saveSettings(settings: Settings): Promise<Settings> {
  const saved = parseSettings(settings);
  await chrome.storage.local.set({ [SETTINGS_KEY]: saved });
  return saved;
}
