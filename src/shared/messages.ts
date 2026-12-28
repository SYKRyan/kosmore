import { MARKET_KEYS, type MarketKey } from "./market-selection";
import { validCardId } from "./services";
import {
  validRecordedListing,
  validReceipt,
  type ListingReceipt,
  type RecordedListing,
} from "../kosmora/listing-capture";
import type { Account } from "./types";
import {
  listingCopyId,
  SAVED_LISTING_LIMIT,
  validListingLimits,
  validPersonalListing,
  type PersonalListing,
  validListingMetadata,
  type ListingLimits,
  type ListingMetadata,
} from "../kosmora/my-listings";
import { isPopupLayoutChange, type PopupLayoutChange } from "./popup-layout";
import { validSaleChange, type ListedCopies, type SaleChange } from "./sale-status";
export type Request =
  | {
      requestId: string;
      op: "reportOpen" | "reportState" | "reportDay" | "reportRefresh" | "reportClear";
      day?: string;
    }
  | {
      requestId: string;
      op: "focusChoice";
      accountKey: string;
      collected?: string;
      goal?: import("./focus").Goal;
    }
  | { requestId: string; op: "servicesPreviewName"; account: string }
  | { requestId: string; op: "fusionCatalog" | "fusionPrices"; account: string }
  | { requestId: string; op: "fusionChases"; account: string; ids: string[] }
  | {
      requestId: string;
      op: "listingCopiesObserved";
      accountKey: string;
      subjectId: string;
      copies: ListedCopies;
    }
  | {
      requestId: string;
      op: "servicesStatus" | "servicesRetry" | "servicesDisconnect" | "servicesEraseHistory";
    }
  | {
      requestId: string;
      op: "servicesSave" | "servicesConnect" | "servicesCopyLink";
      base: string;
    }
  | { requestId: string; op: "servicesFinishLink"; query: string }
  | {
      requestId: string;
      op:
        | "servicesNearby"
        | "servicesObserve"
        | "servicesPrefetch"
        | "servicesRead"
        | "servicesPeek"
        | "servicesCollectionVisible"
        | "servicesCollectionAhead";
      ids: string[];
      account?: string;
    }
  | {
      requestId: string;
      op: "listingObserved";
      accountKey: string;
      subjectId: string;
      rows: PersonalListing[];
      saveHistory?: boolean;
    }
  | {
      requestId: string;
      market?: MarketKey;
      op: "listingCache" | "listingInvalidate" | "listingSavedPrice" | "listingAccountVerified";
      accountKey: string;
      subjectId: string;
    }
  | {
      requestId: string;
      op: "listingHistory";
      accountKey: string;
      subjectId: string;
      mode: "more" | "refresh";
      limits?: ListingLimits;
    }
  | {
      requestId: string;
      op: "listingRecord";
      accountKey: string;
      subjectId: string;
      records: RecordedListing[];
      receipts?: ListingReceipt[];
      changes?: SaleChange[];
    }
  | {
      requestId: string;
      op: "listingMetadata";
      accountKey: string;
      subjectId: string;
      metadata: [auctionId: string, ListingMetadata][];
    }
  | { requestId: string; op: "listingCancel"; target: string }
  | { requestId: string; op: "popupState" }
  | { requestId: string; op: "popupActive" }
  | { requestId: string; op: "browserZoom" }
  | { requestId: string; op: "checkRelease" }
  | {
      requestId: string;
      op: "popupLayout";
      change: PopupLayoutChange;
      view?: { account: string; id: string };
    }
  | {
      requestId: string;
      op: "setTooltipScale";
      percent: number;
      view?: { account: string; id: string };
    }
  | { requestId: string; op: "friendPopupState" }
  | { requestId: string; op: "friendPopupLayout"; change: PopupLayoutChange }
  | { requestId: string; op: "setPackHistoryHeight"; height: number }
  | { requestId: string; op: "sessions"; accountKey?: string }
  | {
      requestId: string;
      op: "albums" | "families";
      tabId: number;
      accountKey: string;
    }
  | { requestId: string; op: "openOptions"; section?: "stat-boxes" | "focus-tools" };
export type TabRequest =
  | {
      requestId: string;
      op: "readListingBatch";
      accountKey: string;
      limits: ListingLimits;
    }
  | { requestId: string; op: "cancelListingBatch"; target: string }
  | { requestId: string; op: "listingCacheChanged"; accountKey: string; ids?: string[] }
  | { requestId: string; op: "session" }
  | {
      requestId: string;
      op: "listAlbums" | "listFamilies";
      accountKey: string;
    };
export interface Session {
  tabId: number;
  account: Account;
}
export type Result<T> =
  { requestId: string; ok: true; data: T } | { requestId: string; ok: false; error: string };
export const validId = (x: unknown): x is string =>
  typeof x === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(x);
export function isRequest(x: unknown): x is Request {
  if (!x || typeof x !== "object") return false;
  const r = x as Request;
  return (
    validId(r.requestId) &&
    ((r.op === "focusChoice" &&
      /^[a-z0-9_]{1,24}$/.test(r.accountKey) &&
      ((typeof r.collected === "string" && r.collected.length <= 64) ||
        ["mine", "volume", "profit"].includes(r.goal ?? ""))) ||
      (r.op === "listingCopiesObserved" &&
        /^[a-z0-9_]{1,24}$/.test(r.accountKey) &&
        /^[1-9]\d{0,17}$/.test(r.subjectId) &&
        r.copies &&
        Number.isSafeInteger(r.copies.at) &&
        r.copies.at > 0 &&
        r.copies.at <= Date.now() &&
        (r.copies.finishes === undefined ||
          (r.copies.finishes !== null &&
            typeof r.copies.finishes === "object" &&
            Object.entries(r.copies.finishes).every(
              ([id, f]) => listingCopyId(id) === id && MARKET_KEYS.includes(f as MarketKey),
            ))) &&
        Array.isArray(r.copies.auctionIds) &&
        r.copies.auctionIds.every((id) => typeof id === "string" && listingCopyId(id) === id)) ||
      (r.op === "listingObserved" &&
        /^[a-z0-9_]{1,24}$/.test(r.accountKey) &&
        r.subjectId === "0" &&
        Array.isArray(r.rows) &&
        (r.saveHistory === undefined || typeof r.saveHistory === "boolean") &&
        r.rows.length <= 500 &&
        r.rows.every(validPersonalListing)) ||
      ([
        "listingCache",
        "listingSavedPrice",
        "listingAccountVerified",
        "listingInvalidate",
        "listingHistory",
        "listingRecord",
        "listingMetadata",
      ].includes(r.op) &&
        "accountKey" in r &&
        "subjectId" in r &&
        /^[a-z0-9_]{1,24}$/.test(r.accountKey) &&
        typeof r.subjectId === "string" &&
        /^\d+$/.test(r.subjectId) &&
        (r.op !== "listingSavedPrice" ||
          r.market === undefined ||
          MARKET_KEYS.includes(r.market)) &&
        (r.op !== "listingRecord" ||
          (Array.isArray(r.records) &&
            r.records.length <= 500 &&
            r.records.every(validRecordedListing) &&
            (r.changes === undefined ||
              (Array.isArray(r.changes) &&
                r.changes.length <= 500 &&
                r.changes.every(validSaleChange))) &&
            (r.receipts === undefined ||
              (Array.isArray(r.receipts) &&
                r.receipts.length <= 500 &&
                r.receipts.every(validReceipt))))) &&
        (r.op !== "listingMetadata" ||
          (Array.isArray(r.metadata) &&
            r.metadata.length <= SAVED_LISTING_LIMIT &&
            r.metadata.every(
              (pair) =>
                Array.isArray(pair) &&
                pair.length === 2 &&
                typeof pair[0] === "string" &&
                listingCopyId(pair[0]) === pair[0] &&
                validListingMetadata(pair[1]),
            ))) &&
        (r.op !== "listingHistory" ||
          (["more", "refresh"].includes(r.mode) &&
            (r.limits === undefined || validListingLimits(r.limits))))) ||
      (r.op === "listingCancel" && validId(r.target)) ||
      (r.op === "openOptions" &&
        (r.section === undefined || r.section === "stat-boxes" || r.section === "focus-tools")) ||
      [
        "sessions",
        "popupState",
        "popupActive",
        "friendPopupState",
        "browserZoom",
        "checkRelease",
      ].includes(r.op) ||
      (((r.op === "popupLayout" && isPopupLayoutChange(r.change)) ||
        (r.op === "setTooltipScale" &&
          Number.isInteger(r.percent) &&
          r.percent >= 20 &&
          r.percent <= 200)) &&
        (r.view === undefined ||
          (typeof r.view?.account === "string" &&
            /^[a-z0-9_]{1,24}$/.test(r.view.account) &&
            typeof r.view.id === "string" &&
            /^[\w-]{1,80}$/.test(r.view.id)))) ||
      (r.op === "setPackHistoryHeight" &&
        Number.isInteger(r.height) &&
        r.height >= 0 &&
        r.height <= 1600) ||
      (r.op === "friendPopupLayout" &&
        isPopupLayoutChange(r.change, { minWidth: 240, minHeight: 160 })) ||
      ((r.op === "albums" || r.op === "families") &&
        Number.isInteger(r.tabId) &&
        r.tabId >= 0 &&
        /^[a-z0-9_]{1,24}$/.test(r.accountKey)))
  );
}
export function isTabRequest(x: unknown): x is TabRequest {
  if (!x || typeof x !== "object") return false;
  const r = x as TabRequest;
  return (
    validId(r.requestId) &&
    (r.op === "session" ||
      (r.op === "cancelListingBatch" && validId(r.target)) ||
      (r.op === "listingCacheChanged" &&
        /^[a-z0-9_]{1,24}$/.test(r.accountKey) &&
        (!r.ids || (Array.isArray(r.ids) && r.ids.every(validCardId)))) ||
      (r.op === "readListingBatch" &&
        /^[a-z0-9_]{1,24}$/.test(r.accountKey) &&
        validListingLimits(r.limits)) ||
      ((r.op === "listAlbums" || r.op === "listFamilies") &&
        /^[a-z0-9_]{1,24}$/.test(r.accountKey)))
  );
}
export async function request<T>(
  message: Omit<Request, "requestId"> & Record<string, unknown>,
): Promise<T> {
  const requestId = crypto.randomUUID();
  const r = (await chrome.runtime.sendMessage({
    ...message,
    requestId,
  })) as Result<T>;
  if (!r || r.requestId !== requestId || !r.ok)
    throw new Error(r && !r.ok ? r.error : "KosMore could not contact the game tab.");
  return r.data;
}
