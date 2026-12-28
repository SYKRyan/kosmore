import { placement, type Placement } from "./card-layout";
import type { Settings } from "./types";
import { validWarningThreshold } from "./sales-prices";

// The Card Overlays preferences that apply to My cards → Collection.
export const overlaySwitches = {
  cardOverlaysEnabled: "Enable card overlays",
  showActiveAuctionsOverlay: "Show active auctions icon on cards",
  showLowestListingPriceOverlay: "Show lowest listed price",
  showAuctionBidCounts: "Show bid counts",
  showOnSaleOverlay: "Show For Sale label on cards",
  highlightLowestListings: "Highlight my lowest listings",
  disableLowestListingPulse: "Disable Pulse Animation",
  warnUndercutListings: "Warn when my listing is undercut",
  disableUndercutPulse: "Disable Pulse Animation",
  showSaleHistoryOverlay: "Show sale history icon on cards",
  showLastSalePriceOverlay: "Show price",
  useMedianOverlayPrice: "Use median price",
  showFriendInterestOverlay: "Show interested friends icon on cards",
  showQuestOverlay: "Show quest icon on cards",
  showCustomHighlights: "Show Custom Highlights",
  collectionShowHighlights: "Show highlights in Collection",
  showPriceWarning: "Show price warning",
  collectionShowPriceWarning: "Show in Collection",
  collectionWarningOmitMythic: "Exclude Mythics",
};
export type OverlaySwitch = keyof typeof overlaySwitches;
export const overlayKeys = Object.keys(overlaySwitches) as OverlaySwitch[];
export type ViewOverlaySettings = Placement &
  Pick<Settings, OverlaySwitch | "collectionWarningThreshold" | "collectionHighlightPolicy">;
export interface ViewOverlayOverride {
  enabled: boolean;
  settings: ViewOverlaySettings;
}
export function snapshotOverlays(s: ViewOverlaySettings): ViewOverlaySettings {
  return {
    ...placement(s),
    ...Object.fromEntries(overlayKeys.map((k) => [k, s[k]])),
    collectionHighlightPolicy: s.collectionHighlightPolicy,
    collectionWarningThreshold: s.collectionWarningThreshold,
  } as ViewOverlaySettings;
}
export function readOverlayOverride(raw: unknown, strict = false): ViewOverlayOverride | undefined {
  if (
    !raw ||
    typeof raw !== "object" ||
    !("enabled" in raw) ||
    typeof raw.enabled !== "boolean" ||
    !("settings" in raw)
  )
    return;
  if (!raw.settings || typeof raw.settings !== "object") return;
  const s = {
    disableLowestListingPulse: false,
    disableUndercutPulse: false,
    showCustomHighlights: false,
    collectionShowHighlights: false,
    collectionHighlightPolicy: "",
    ...raw.settings,
  } as ViewOverlaySettings;
  if (
    typeof s.collectionHighlightPolicy !== "string" ||
    !overlayKeys.every((k) => typeof s[k] === "boolean") ||
    !validWarningThreshold(s.collectionWarningThreshold)
  )
    return;
  if (strict) placement(s, true);
  return { enabled: raw.enabled, settings: snapshotOverlays(s) };
}
