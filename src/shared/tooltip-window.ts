import type { MarketKey } from "./market-selection";
import type { CardContext, OwnedCopy, MarketVariant, KosmoraClient, Settings } from "./types";
import type { PopupTab } from "./popup-layout";

export const WINDOW_SESSION = "kosmore.tooltipWindow.session";
export const WINDOW_SIZE = "kosmore.tooltipWindow.size";
export const WINDOW_SCALE = "kosmore.tooltipWindow.scale";
export const PIP_SIZE = "kosmore.tooltipWindow.pipSize";
export const WINDOW_PAGE = "tooltip.html";
export const PORT_PREFIX = "kosmore.tooltipWindow:";
export type TooltipChange = "refreshCard" | "albums" | "friends" | "listings" | "accountPrice";

interface Session {
  source?: { tabId: number; documentId: string; token: string };
  scale: number;
}
export interface NativeWindowSession extends Session {
  mode?: "window";
  windowId: number;
  firstContentSize?: { width: number; height: number };
  outerSize?: { width: number; height: number };
  maximized?: boolean;
}
export interface PictureInPictureSession extends Session {
  mode: "pictureInPicture";
  owner: { tabId: number; documentId: string; instance: string; settingsPage?: boolean };
}
export type TooltipWindowSession = NativeWindowSession | PictureInPictureSession;

export interface TooltipSelection {
  card: Omit<CardContext, "anchor"> | null;
  settings: Settings;
  tab: PopupTab;
  manualCopy?: { account: string; id: string };
  finishes: MarketVariant[];
  auctions: Partial<Record<MarketKey, ReturnType<NonNullable<KosmoraClient["peekAuction"]>>>>;
  histories: Partial<Record<MarketKey, ReturnType<NonNullable<KosmoraClient["peekHistory"]>>>>;
}

export type CardRequest =
  | { op: "insights" | "refresh" }
  | { op: "history" | "activeAuctions" | "lowestListing"; finish: MarketKey }
  | { op: "account" | "friends"; fresh?: boolean }
  | { op: "cachedListings"; cacheOnly?: boolean }
  | { op: "albums" }
  | { op: "tooltipCopies"; account: string; forAction: boolean }
  | { op: "verifiedCopy"; account: string; id: string }
  | { op: "add"; album: string; manualCopyId?: string; account: string }
  | { op: "remove"; album: string; account: string }
  | { op: "navigate"; path: string; gift?: { copy: OwnedCopy; account: string } };
