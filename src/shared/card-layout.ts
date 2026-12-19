import type { Settings } from "./types";

export const corners = {
  topLeft: "Top left",
  topRight: "Top right",
  bottomLeft: "Bottom left",
  bottomRight: "Bottom right",
};
export const values = {
  forSale: "For Sale",
  lowestListed: "Lowest Listed",
  bidCount: "Bid count",
  lastSale: "Last Sale",
  median: "Median",
  auctionIcon: "Auction icon",
  historyIcon: "History icon",
  quest: "Quest",
  friends: "Friends",
};
export type Corner = keyof typeof corners;
export type Badge = keyof typeof values;
export type Layout = { version: 1; corners: Record<Corner, Badge[]> };
export interface Placement {
  overlayLayout?: Layout;
  overlayClickMode?: "direct" | "contextual";
  allowOverlayCancel?: boolean;
  allowOverlayCancelAndRelist?: boolean;
}
export const placementKeys = [
  "overlayLayout",
  "overlayClickMode",
  "allowOverlayCancel",
  "allowOverlayCancelAndRelist",
] as const;
export const positions = Object.keys(corners) as Corner[];
export const badges = Object.keys(values) as Badge[];
export function layout(
  topLeft: Badge[] = [],
  topRight: Badge[] = [],
  bottomLeft: Badge[] = [],
  bottomRight: Badge[] = [],
): Layout {
  return { version: 1, corners: { topLeft, topRight, bottomLeft, bottomRight } };
}
export function readLayout(raw: unknown): Layout | undefined {
  const l = raw as Layout;
  if (l?.version !== 1 || !l.corners || Object.keys(l.corners).length !== 4) return;
  const result = layout(),
    seen = new Set<Badge>();
  for (const c of positions) {
    const items = l.corners[c];
    if (!Array.isArray(items) || items.some((v) => !badges.includes(v))) return;
    for (const v of items)
      if (!seen.has(v)) {
        seen.add(v);
        result.corners[c].push(v);
      }
  }
  return result;
}
export function placement(s: Placement, strict = false) {
  const p: Placement = {};
  if (s.overlayLayout !== undefined) {
    const l = readLayout(s.overlayLayout);
    if (l) p.overlayLayout = l;
    else if (strict) throw Error("Invalid overlay layout. Choose four corners and known badges.");
  }
  if (s.overlayClickMode === "contextual" || s.overlayClickMode === "direct")
    p.overlayClickMode = s.overlayClickMode;
  else if (strict && s.overlayClickMode !== undefined) throw Error("Invalid overlay click mode.");
  for (const k of ["allowOverlayCancel", "allowOverlayCancelAndRelist"] as const) {
    if (typeof s[k] === "boolean") p[k] = s[k];
    else if (strict && s[k] !== undefined) throw Error("Invalid seller permission.");
  }
  return p;
}
export function effectiveLayout(s: import("./collection-overlay-settings").ViewOverlaySettings) {
  if (s.overlayLayout) return s.overlayLayout;
  const l = layout(),
    c = l.corners;
  if (s.showOnSaleOverlay) c.topLeft.push("forSale");
  if (s.showSaleHistoryOverlay)
    c.topRight.push(
      s.showLastSalePriceOverlay
        ? s.useMedianOverlayPrice
          ? "median"
          : "lastSale"
        : "historyIcon",
    );
  if (s.showActiveAuctionsOverlay)
    c.topRight.push(s.showLowestListingPriceOverlay ? "lowestListed" : "auctionIcon");
  if (s.showQuestOverlay) c.bottomRight.push("quest");
  if (s.showFriendInterestOverlay) c.bottomRight.push("friends");
  return l;
}
// Derive reads only for the card surface. The tooltip and warning price source stay independent.
export function layoutReads<T extends Pick<Settings, "overlayLayout">>(s: T) {
  if (!s.overlayLayout) return s;
  const v = new Set(Object.values(s.overlayLayout.corners).flat());
  const priced = v.has("lastSale") || v.has("median");
  return {
    ...s,
    showOnSaleOverlay: v.has("forSale"),
    showActiveAuctionsOverlay: v.has("lowestListed") || v.has("bidCount") || v.has("auctionIcon"),
    showLowestListingPriceOverlay: v.has("lowestListed") || v.has("bidCount"),
    showSaleHistoryOverlay: priced || v.has("historyIcon"),
    showLastSalePriceOverlay: priced,
    showQuestOverlay: v.has("quest"),
    showFriendInterestOverlay: v.has("friends"),
  };
}
