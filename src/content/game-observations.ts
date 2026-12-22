import { RELAY_LIMIT } from "../shared/game-observations";
import { retryDelay } from "../shared/retry-delay";
import { measure } from "../shared/diagnostics";
import type { GameClient } from "../kosmora/client";
import type { CardOverlays } from "./card-overlays";
import { RELAY_FACTS } from "../shared/game-observations";
import { isCollectionPage, isFusionPage } from "../kosmora/dom";
import { FINISHES, type Finish } from "../shared/types";
import { validCardId } from "../shared/services";
import {
  RELAY_LISTED,
  RELAY_ALBUMS,
  RELAY_CARDS,
  RELAY_FUSION_RESULTS,
  CARD_FEED_PATH,
  CARD_DETAILS_PATH,
  AUCTION_DETAILS_PATH,
  CARD_PRICES_PATH,
  RELAY_PACK,
  LISTING_WRITES,
} from "../shared/page-relay";

interface ObservationConsumers {
  client: GameClient;
  overlays: Pick<CardOverlays, "prepareFusion" | "observeAlbumOwner">;
  preferencesReady: Promise<unknown>;
  gridNeedsCards(): boolean;
  needsServicesCards(): boolean;
  tracksListingPrices(): boolean;
  identity(raw: unknown, at: number): void;
  inventory(ids: string[]): void;
  collection(url: URL, raw: unknown, at: number): void;
  detailsChanged(id: string): void;
}

/** One listener for the document lifetime. Page world messages are untrusted. */
export function listenForGameObservations({
  client,
  overlays,
  preferencesReady,
  gridNeedsCards,
  needsServicesCards,
  tracksListingPrices,
  identity,
  inventory,
  collection,
  detailsChanged,
}: ObservationConsumers) {
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== location.origin || !event.data) return;
    if (event.data.type === "kosmore.observationCounts") {
      const { failed, invalid } = event.data;
      if (Number.isSafeInteger(failed) && failed > 0)
        measure("Game response failures", 1, Math.min(10000, failed));
      if (Number.isSafeInteger(invalid) && invalid > 0)
        measure("Game parsing failures", 1, Math.min(10000, invalid));
      return;
    }
    if (event.data.type === RELAY_LIMIT) {
      const { at, retry } = event.data;
      if (
        Number.isSafeInteger(at) &&
        at > 0 &&
        at <= Date.now() &&
        (retry === null || (typeof retry === "string" && retry.length <= 128))
      ) {
        const until =
          (retry && !/^\d+(?:\.\d+)?$/.test(retry.trim()) ? Date.now() : at) +
          retryDelay(retry, undefined, 30000);
        void chrome.runtime.sendMessage({ op: "nativeLimit", game: true, until }).catch(() => {});
      }
      return;
    }
    void preferencesReady.then(() => {
      if (event.data.type === RELAY_FACTS) {
        void client.observeFacts(event.data).catch(() => measure("Invalid observations"));
        return;
      }
      if (event.data.type === RELAY_ALBUMS) {
        if (event.data.album !== undefined) {
          if (location.pathname === "/albums/" + event.data.album && event.data.page) {
            overlays.observeAlbumOwner(event.data.page.owner, event.data.startedAt);
            void client
              .cacheCardObservation(
                "album",
                event.data.page,
                event.data.startedAt,
                event.data.album,
              )
              .catch(() => {});
          }
          if (
            event.data.page?.owner !== undefined &&
            String(event.data.page.owner).toLowerCase() !== client.displayAccount?.key
          )
            return;
          if (location.pathname === "/albums/" + event.data.album)
            void client
              .observeAlbumDetail(event.data.album, event.data.data, event.data.startedAt)
              .catch(() => {});
          return;
        }
        if (!event.data.subject || validCardId(event.data.subject))
          void client
            .observeAlbums(
              event.data.data,
              event.data.startedAt,
              event.data.subject,
              event.data.confirmedAt,
            )
            .catch(() => {});
        return;
      }
      if (event.data.type === RELAY_FUSION_RESULTS) {
        const { ids } = event.data;
        if (event.data.result)
          void client
            .cacheCardObservation("fusion", event.data.result, event.data.startedAt)
            .catch(() => {});
        if (
          isFusionPage() &&
          gridNeedsCards() &&
          Array.isArray(ids) &&
          ids.length <= 500 &&
          ids.every(validCardId)
        )
          void client.observeCardIds(ids, true);
        return;
      }
      if (event.data.type === RELAY_CARDS) {
        if (
          typeof event.data.path !== "string" ||
          !Array.isArray(event.data.ids) ||
          event.data.ids.length > 500
        )
          return;
        let url: URL;
        try {
          url = new URL(event.data.path, location.origin);
        } catch {
          return;
        }
        if (url.origin !== location.origin || !CARD_FEED_PATH.test(url.pathname)) return;
        const gridFeed = url.pathname === "/api/collection" || url.pathname === "/api/fusion/cards";
        if (url.pathname === "/api/fusion/cards" && event.data.data)
          void client
            .cachePricingCollection(event.data.data, false, event.data.startedAt)
            .catch(() => {});
        if (
          url.pathname === "/api/fusion/cards" &&
          isFusionPage() &&
          gridNeedsCards() &&
          new URL(location.href).searchParams.get("mode") !== "one"
        )
          overlays.prepareFusion(event.data.ids.filter(validCardId));
        else if (needsServicesCards() && !isCollectionPage())
          void client.observeCardIds(
            event.data.ids.filter(validCardId),
            gridFeed && gridNeedsCards(),
          );
        const detail = CARD_DETAILS_PATH.exec(url.pathname);
        if (
          event.data.data &&
          url.pathname === "/api/collection" &&
          !url.searchParams.has("sendable")
        ) {
          collection(url, event.data.data, event.data.startedAt);
        }
        if (detail && event.data.data) {
          void client
            .cachePricingCollection(event.data.data, true, event.data.startedAt)
            .catch(() => {});
        }
        if (detail) {
          const at = event.data.startedAt;
          void client
            .observeCardDetails(
              event.data.data,
              Number.isSafeInteger(at) && at > 0 && at <= Date.now() ? at : undefined,
            )
            .then(() => {
              detailsChanged(detail[1]);
            });
        }
        const price = CARD_PRICES_PATH.exec(url.pathname);
        const finish = url.searchParams.get("finish");
        if (price && FINISHES.some((value) => value === finish))
          client.observeMarketHistory(
            price[1],
            finish as Finish,
            event.data.data,
            event.data.startedAt,
          );
        const ownAuction = AUCTION_DETAILS_PATH.exec(url.pathname);
        const saveHistory = tracksListingPrices();
        const trackListings = !!client.displayAccount;
        if (ownAuction && event.data.data && trackListings)
          void client
            .observeOwnAuction(ownAuction[1], event.data.data, saveHistory, event.data.startedAt)
            .catch(() => {});
        if (url.pathname === "/api/me/auctions" && trackListings)
          void client
            .observeOwnListings(event.data.data, saveHistory, event.data.startedAt)
            .catch(() => {});
        if (url.pathname === "/api/collection" && event.data.data)
          void client.observeCollection(url.href, event.data.data, event.data.startedAt);
        return;
      }
      if (event.data.type === RELAY_PACK) {
        if (event.data.kind === "identity") {
          identity(event.data.data, event.data.startedAt);
        }
        if (event.data.kind === "inventory") {
          try {
            const ids = client.observeInventory(
              event.data.data,
              event.data.href,
              event.data.startedAt,
            );
            if (ids) inventory(ids);
          } catch {}
        }
        if (event.data.kind === "opening")
          void client
            .receivePackData(event.data, true)
            .then((ids) => {
              if (ids) inventory(ids);
            })
            .catch(() => {});
        return;
      }
      if (event.data.type !== RELAY_LISTED || typeof event.data.path !== "string") return;
      const trackPrices = tracksListingPrices();
      if (!client.displayAccount) return;
      if (LISTING_WRITES.test(event.data.path))
        void client
          .captureListings(event.data.listings, {
            savePrices: trackPrices,
            confirmedAt: event.data.confirmedAt,
          })
          .catch(() => {});
      else if (
        event.data.canceled &&
        AUCTION_DETAILS_PATH.exec(event.data.path)?.[1]?.toLowerCase() ===
          event.data.canceled.auctionId
      )
        void client
          .captureListings([event.data.canceled], {
            canceled: true,
            confirmedAt: event.data.confirmedAt,
          })
          .catch(() => {});
    });
  });
}
