import { transferReceipt } from "./shared/transfer-receipt";
import { decoded, observeXHR, relayDiagnostics, type PageResponse } from "./page-response";
import {
  RELAY_LIMIT,
  gameFacts,
  RELAY_FACTS,
  FACT_PATHS,
  ALBUM_WRITE,
  type FactMessage,
} from "./shared/game-observations";
import { validCardId } from "./shared/services";
import { parseOpening } from "./kosmora/contracts";
import { HISTORY_RELAY, openingPayload } from "./shared/pack-history";
import { salesTargets } from "./kosmora/sales";
import {
  listingConfirmations,
  listingSubmission,
  listingSubjectId,
  saleSubjects,
} from "./kosmora/listing-capture";
// Page-world observer only. Never initiate, replace or retry a game request.
import {
  RELAY_BUFFER,
  RELAY_ALBUMS,
  type AlbumRelayMessage,
  RELAY_CARDS,
  RELAY_FUSION_RESULTS,
  type FusionResultsMessage,
  CARD_FEED_PATH,
  CARD_DETAILS_PATH,
  AUCTION_DETAILS_PATH,
  CARD_PRICES_PATH,
  type CardFeedMessage,
  RELAY_PACK,
  type PackRelayMessage,
  RELAY_DATA,
  RELAY_PATH,
  RELAY_READY,
  RELAY_AUCTIONS,
  type RelayPreferences,
  type RelayMessage,
  RELAY_LISTED,
  LISTING_WRITES,
  type ListingChangedMessage,
} from "./shared/page-relay";
import {
  RELAY_SALE_BATCH,
  saleSelection,
  type SaleBatchMessage,
} from "./shared/sale-family-selection";

declare global {
  interface Window {
    __kosmoreRelay?: boolean;
  }
}

export function installPageRelay(win: Window = window) {
  if (win.__kosmoreRelay) return;
  win.__kosmoreRelay = true;
  const original = win.fetch;
  const local = (res: PageResponse) => !res.url || new URL(res.url).origin === win.location.origin;
  const usable = (res: PageResponse) => res.ok && local(res);
  const buffer: (
    | FactMessage
    | { type: typeof RELAY_LIMIT; retry: string | null; at: number }
    | RelayMessage
    | AlbumRelayMessage
    | ListingChangedMessage
    | SaleBatchMessage
    | CardFeedMessage
    | FusionResultsMessage
    | PackRelayMessage
    | (() => void)
  )[] = [];
  let revision = 0;
  const subjects = new Map<string, string>();
  const auctionSubjects = new Map<string, string>();
  const copyFinishes = new Map<string, import("./shared/types").Finish>();
  const rememberSubjects = (value: unknown) => {
    for (const [id, subject] of saleSubjects(value, copyFinishes)) subjects.set(id, subject);
    while (copyFinishes.size > 1000) copyFinishes.delete(copyFinishes.keys().next().value!);
    while (subjects.size > 1000) subjects.delete(subjects.keys().next().value!);
  };
  const decodingSubjects = new Set<Promise<unknown>>();
  function decodeSource(response: PageResponse) {
    const decoding = decoded(response);
    decodingSubjects.add(decoding);
    void decoding.finally(() => decodingSubjects.delete(decoding)).catch(() => {});
    return decoding;
  }
  let ready = false;
  let preferences: RelayPreferences | undefined;
  let reportedFailed = 0,
    reportedInvalid = 0,
    diagnosticTimer = 0;
  const report = () => {
    if (!preferences?.diagnostics || diagnosticTimer) return;
    diagnosticTimer = win.setTimeout(() => {
      diagnosticTimer = 0;
      const failed = relayDiagnostics.failed - reportedFailed,
        invalid = relayDiagnostics.invalid - reportedInvalid;
      if (!failed && !invalid) return;
      reportedFailed += failed;
      reportedInvalid += invalid;
      win.postMessage({ type: "kosmore.observationCounts", failed, invalid }, win.location.origin);
    }, 300);
  };
  const send = (
    message:
      | FactMessage
      | { type: typeof RELAY_LIMIT; retry: string | null; at: number }
      | RelayMessage
      | AlbumRelayMessage
      | ListingChangedMessage
      | SaleBatchMessage
      | CardFeedMessage
      | FusionResultsMessage
      | PackRelayMessage,
  ) => win.postMessage(message, win.location.origin);
  const relay = (
    message:
      | FactMessage
      | { type: typeof RELAY_LIMIT; retry: string | null; at: number }
      | RelayMessage
      | AlbumRelayMessage
      | ListingChangedMessage
      | SaleBatchMessage
      | CardFeedMessage
      | FusionResultsMessage
      | PackRelayMessage,
  ) => {
    if (ready) send(message);
    else {
      buffer.push(message);
      if (buffer.length > RELAY_BUFFER) {
        buffer.shift();
        relayDiagnostics.dropped++;
      }
    }
  };
  win.addEventListener("message", (event) => {
    if (
      event.source !== win ||
      event.origin !== win.location.origin ||
      event.data?.type !== RELAY_READY
    )
      return;
    preferences = event.data.preferences;
    report();
    if (ready) return;
    ready = true;
    for (const item of buffer.splice(0))
      if (typeof item === "function") item();
      else send(item);
  });
  win.fetch = function (this: unknown, ...args: Parameters<typeof fetch>) {
    // fetch consumes a Request body synchronously; clone the specific draft
    // request first, without ever consuming or replacing the original body.
    let draftRequest: Request | undefined;
    let listingRequest: Request | undefined;
    const submittedAt = Date.now();
    try {
      const [input, init] = args;
      if (
        input instanceof Request &&
        init?.body === undefined &&
        (init?.method ?? input.method).toUpperCase() === "POST"
      ) {
        const url = new URL(input.url);
        if (
          url.origin === win.location.origin &&
          LISTING_WRITES.test(url.pathname) &&
          preferences?.listingPrices !== false
        )
          listingRequest = input.clone();
      }
      if (
        input instanceof Request &&
        init?.body === undefined &&
        (init?.method ?? input.method).toUpperCase() === "PUT" &&
        win.location.pathname === "/market/sell/batch"
      ) {
        const url = new URL(input.url);
        if (url.origin === win.location.origin && url.pathname === "/api/market/sell-draft")
          draftRequest = input.clone();
      }
    } catch {}
    const response = original.apply(this, args);
    dispatch(args, response, submittedAt, listingRequest, draftRequest);
    return response;
  } as typeof fetch;
  observeXHR(win, (url, method, body, response, at) =>
    dispatch([url.href, { method, body }], Promise.resolve(response), at),
  );
  function dispatch(
    args: Parameters<typeof fetch>,
    response: Promise<PageResponse>,
    submittedAt: number,
    listingRequest?: Request,
    draftRequest?: Request,
  ) {
    try {
      const [input, init] = args;
      const url = new URL(input instanceof Request ? input.url : String(input), win.location.href);
      const method = (
        init?.method ?? (input instanceof Request ? input.method : "GET")
      ).toUpperCase();
      if (url.origin !== win.location.origin || !url.pathname.startsWith("/api/")) return;
      // Observe the complete native response once, independently of the chunked price feed.
      const fusion = method === "POST" && /^\/api\/fusion(?:\/mass)?$/.test(url.pathname);
      if (method === "PUT" && url.pathname === "/api/preferences/focus")
        void response
          .then((res) => {
            if (usable(res)) win.postMessage({ type: "kosmore.focusChanged" }, win.location.origin);
          })
          .catch(() => {});
      const opening =
        method === "POST" &&
        (/^\/api\/openings\/[a-f0-9-]{36}\/open$/i.test(url.pathname) ||
          url.pathname === "/api/talents3/powers/batch-open");
      if (opening && (!ready || preferences?.packHistory)) {
        const singleId = url.pathname.split("/")[3];
        const batch = url.pathname.endsWith("/batch-open");
        void response
          .then(async (res) => {
            if (!usable(res)) return;
            const packs = openingPayload(await decoded(res), batch ? undefined : singleId);
            if (!packs.length) return;
            const publish = () => {
              if (preferences?.packHistory)
                win.postMessage(
                  { type: HISTORY_RELAY, at: submittedAt, batch, packs },
                  win.location.origin,
                );
            };
            if (ready) publish();
            else {
              buffer.push(publish);
              if (buffer.length > RELAY_BUFFER) buffer.shift();
            }
          })
          .catch(() => {});
      }
      if ((preferences?.focusOperations && fusion) || (preferences?.chaseGains && opening)) {
        const operation = crypto.randomUUID(),
          kind = fusion ? "fusion" : "pack";
        const emit = (phase: string, cards?: unknown[]) =>
          win.postMessage(
            { type: "kosmore.focusOperation", operation, kind, phase, submittedAt, cards },
            win.location.origin,
          );
        emit("start");
        void response
          .then(async (res) => {
            if (!usable(res)) return emit("failed");
            const data = await decoded(res);
            const cards =
              opening && Array.isArray(data?.packs)
                ? data.packs.flatMap((p: { ok?: boolean; opening?: { cards?: unknown[] } }) =>
                    p?.ok && Array.isArray(p.opening?.cards) ? p.opening.cards : [],
                  )
                : (data?.cards ?? data?.opening?.cards ?? (data?.card ? [data.card] : []));
            if (!Array.isArray(cards) || !cards.length || data?.stopped || data?.ok === false)
              return emit("failed");
            emit(
              "done",
              preferences?.chaseGains
                ? cards.map((row) => ({
                    subjectId: row?.subjectId ?? row?.card?.subjectId,
                    instanceId: row?.instanceId,
                    veil: row?.veil,
                    fullArt: Object.hasOwn(row ?? {}, "fullArt") ? row.fullArt : row?.card?.fullArt,
                    serial: row?.serial,
                  }))
                : [],
            );
          })
          .catch(() => emit("failed"));
      }
      const fact = method === "GET" && FACT_PATHS.includes(url.pathname);
      const albumWrite = ALBUM_WRITE.exec(url.pathname);
      if (fact || (albumWrite && (method === "POST" || method === "DELETE"))) {
        void response
          .then(async (res) => {
            if (!usable(res)) return;
            if (albumWrite) {
              let subject = albumWrite[2];
              if (method === "POST" && typeof init?.body === "string") {
                const ids = JSON.parse(init.body)?.subjectIds;
                if (Array.isArray(ids) && ids.length === 1 && validCardId(String(ids[0])))
                  subject = String(ids[0]);
              }
              const reply =
                res.status === 204 ? undefined : await decoded(res).catch(() => undefined);
              relay({
                type: RELAY_FACTS,
                path: url.pathname,
                startedAt: submittedAt,
                data: {
                  subject,
                  added: reply?.added,
                  removed:
                    method === "DELETE" &&
                    (res.status === 204 || !!reply?.copyId || reply?.removed === true),
                },
              });
            } else {
              const data = gameFacts(url.href, await decoded(res));
              if (data)
                relay({
                  type: RELAY_FACTS,
                  path: url.pathname + (url.pathname === "/api/me/families" ? url.search : ""),
                  data,
                  startedAt: submittedAt,
                });
            }
          })
          .catch(() => {
            relayDiagnostics.invalid++;
          });
      }
      if (
        !fact &&
        !albumWrite &&
        !CARD_FEED_PATH.test(url.pathname) &&
        !RELAY_PATH.test(url.pathname) &&
        !LISTING_WRITES.test(url.pathname) &&
        ![
          "/api/albums",
          "/api/me",
          "/api/packs/inventory",
          "/api/market/sell-draft",
          "/api/fusion/mass",
        ].includes(url.pathname) &&
        !url.pathname.startsWith("/api/albums/")
      )
        relayDiagnostics.unknown++;
      void response.then(
        (res) => {
          if (!usable(res)) relayDiagnostics.failed++;
          report();
          if (res.status === 429 && local(res))
            relay({
              type: RELAY_LIMIT,
              retry: res.headers?.get("Retry-After") ?? null,
              at: Date.now(),
            });
        },
        () => {
          relayDiagnostics.failed++;
          report();
        },
      );
      const copySubject = CARD_DETAILS_PATH.exec(url.pathname)?.[1];
      const album = /^\/api\/albums\/([a-f0-9-]{36})$/i.exec(url.pathname)?.[1];
      if (
        album &&
        method === "GET" &&
        url.origin === win.location.origin &&
        win.location.pathname === "/albums/" + album
      ) {
        void response
          .then(async (res) => {
            if (!usable(res)) return;
            const view = await decoded(res);
            if (view?.id !== album || !Array.isArray(view.items)) return;
            const ids = view.items.map(
              (item: { card?: { subjectId?: unknown } } | null) => item?.card?.subjectId,
            );
            relay({
              type: RELAY_ALBUMS,
              album,
              data: ids,
              startedAt: submittedAt,
              confirmedAt: Date.now(),
              page: {
                items: view.items,
                cursor: url.searchParams.get("cursor") ?? "",
                next: view.nextCursor ?? null,
                owner: view.owner?.handle ?? view.ownerHandle ?? view.owner,
              },
            });
          })
          .catch(() => {});
      }
      if (
        method === "GET" &&
        url.origin === win.location.origin &&
        url.pathname === "/api/albums" &&
        (!url.search || /^\?contains=\d+$/.test(url.search))
      ) {
        void response
          .then(async (res) => {
            if (usable(res))
              relay({
                type: RELAY_ALBUMS,
                data: await decoded(res),
                subject: url.searchParams.get("contains") ?? undefined,
                startedAt: submittedAt,
                confirmedAt: Date.now(),
              });
          })
          .catch(() => {});
      }
      if (
        ["POST", "PATCH", "PUT"].includes(method) &&
        /^\/api\/(?:gifts?|trades?)(?:\/|$)/.test(url.pathname)
      ) {
        void response
          .then(async (res) => {
            if (!usable(res) || res.status === 204) return;
            const receipt = transferReceipt(await decoded(res));
            if (receipt)
              relay({
                type: RELAY_FACTS,
                path: "/api/transfer-receipt",
                startedAt: submittedAt,
                data: receipt,
              });
          })
          .catch(() => {
            relayDiagnostics.invalid++;
          });
      }
      const trade = /^\/api\/trades?(?:\/|$)/.test(url.pathname);
      const policyResponse =
        trade ||
        url.pathname === "/api/fusion/cards" ||
        !!copySubject ||
        CARD_PRICES_PATH.test(url.pathname) ||
        AUCTION_DETAILS_PATH.test(url.pathname) ||
        url.pathname === "/api/me/auctions" ||
        url.pathname === "/api/collection";
      const keepObservation = () => policyResponse && preferences?.pricingCollection === true;
      const trackCopies = copySubject && preferences?.listingPrices !== false;
      const collectionGrid =
        method === "GET" &&
        url.origin === win.location.origin &&
        url.pathname === "/api/collection" &&
        /^\/collection\/?$/.test(win.location.pathname) &&
        url.searchParams.get("sendable") !== "1";
      if (collectionGrid) {
        // Preserve pagination evidence even for a final empty page. A missing
        // cursor property is different from an explicit end-of-results marker.
        const gridPage = (data: { items: unknown[]; nextCursor?: unknown; hasMore?: unknown }) => ({
          items: data.items.map((value) => {
            if (!value || typeof value !== "object" || !("card" in value)) return null;
            const { card, quantity, available, copy, veil, oneCopy, serial, numberOne } =
              value as Record<string, unknown>;
            if (!card || typeof card !== "object") return null;
            const face = card as Record<string, unknown>;
            return {
              card: {
                subjectId: face.subjectId,
                name: face.name,
                rarity: face.rarity,
                fullArt: !!face.fullArt,
                numberOne: face.numberOne,
              },
              quantity,
              available,
              copy,
              veil,
              oneCopy,
              serial,
              numberOne,
            };
          }),
          nextCursor: data.nextCursor,
          hasMore: data.hasMore,
        });
        // Observe the game's own decode. Cloning and parsing the first page a
        // second time competes with collection paint on large grids.
        void response
          .then(async (res) => {
            if (!usable(res)) return;
            if (!res.clone) {
              const data = await decoded(res);
              if (Array.isArray(data?.items))
                relay({
                  type: RELAY_CARDS,
                  path: url.pathname + url.search,
                  ids: [],
                  startedAt: submittedAt,
                  data: gridPage(data),
                });
              return;
            }
            const json = res.json;
            res.json = function () {
              const parsed = json.call(this);
              void parsed
                .then((data) => {
                  const deliver = () => {
                    if (!preferences?.pricingCollection || !Array.isArray(data?.items)) return;
                    relay({
                      type: RELAY_CARDS,
                      path: url.pathname + url.search,
                      ids: [],
                      startedAt: submittedAt,
                      data: gridPage(data),
                    });
                  };
                  if (ready) win.setTimeout(deliver, 0);
                  else {
                    buffer.push(deliver);
                    if (buffer.length > RELAY_BUFFER) {
                      buffer.shift();
                      relayDiagnostics.dropped++;
                    }
                  }
                })
                .catch(() => {});
              return parsed;
            };
          })
          .catch(() => {});
      }
      if (
        method === "POST" &&
        url.origin === win.location.origin &&
        (url.pathname === "/api/fusion/mass" || url.pathname === "/api/fusion") &&
        (!ready || preferences?.servicesCards || preferences?.pricingCollection)
      ) {
        void response
          .then(async (res) => {
            if (
              !usable(res) ||
              (ready && !preferences?.servicesCards && !preferences?.pricingCollection)
            )
              return;
            const data = await decoded(res);
            const cards = data?.cards ?? (data?.card ? [data.card] : undefined);
            if (!Array.isArray(cards)) return;
            const ids = new Set<string>();
            for (const row of cards) {
              const subject = row?.subjectId ?? row?.card?.subjectId;
              const id = Number.isSafeInteger(subject) ? String(subject) : subject;
              if (validCardId(id)) ids.add(id);
            }
            const results = [...ids];
            // The haul initially renders only its first twelve new cards.
            for (let i = 0; i < Math.max(1, results.length); i += 500)
              relay({
                type: RELAY_FUSION_RESULTS,
                ids: results.slice(i, i + 500),
                ...(i === 0 && {
                  startedAt: submittedAt,
                  result: {
                    cards,
                    consumed: Array.isArray(data.consumed) ? data.consumed : [],
                    inputsComplete: Array.isArray(data.consumed),
                  },
                }),
              });
          })
          .catch(() => {});
      }
      if (
        (method === "GET" || (trade && ["POST", "PUT", "PATCH", "DELETE"].includes(method))) &&
        url.origin === win.location.origin &&
        CARD_FEED_PATH.test(url.pathname) &&
        !collectionGrid &&
        (!ready || preferences?.servicesCards || trackCopies || keepObservation())
      ) {
        void response
          .then(async (res) => {
            if (
              !usable(res) ||
              (ready && !preferences?.servicesCards && !trackCopies && !keepObservation())
            )
              return;
            const ownListings =
              AUCTION_DETAILS_PATH.test(url.pathname) || url.pathname === "/api/me/auctions";
            if (res.status === 204) return;
            const data = trackCopies || ownListings ? await decodeSource(res) : await decoded(res);
            if (ownListings) {
              const rows = Array.isArray(data?.items) ? data.items : [data?.auction];
              for (const row of rows) {
                const subject = listingSubjectId(row?.card?.subjectId);
                if (row?.yours === true && typeof row.id === "string" && subject)
                  auctionSubjects.set(row.id.toLowerCase(), subject);
              }
              if (Array.isArray(data?.relistAll?.items))
                rememberSubjects({
                  items: data.relistAll.items.map(
                    (item: { auctionId?: string; instanceId?: string }) => ({
                      instanceId: item?.instanceId,
                      subjectId:
                        typeof item?.auctionId === "string"
                          ? auctionSubjects.get(item.auctionId.toLowerCase())
                          : undefined,
                    }),
                  ),
                });
            }
            if (
              trackCopies &&
              preferences?.listingPrices !== false &&
              String(data?.subjectId) === copySubject &&
              Array.isArray(data.copies)
            ) {
              for (const copy of data.copies)
                if (typeof copy?.auction_id === "string")
                  auctionSubjects.set(copy.auction_id.toLowerCase(), copySubject);
              rememberSubjects({
                items: data.copies.map((copy: { id?: unknown }) => ({
                  ...copy,
                  instanceId: copy?.id,
                  subjectId: copySubject,
                })),
              });
            }
            while (auctionSubjects.size > 1000)
              auctionSubjects.delete(auctionSubjects.keys().next().value!);
            if (ready && !preferences?.servicesCards && !keepObservation()) return;
            const ids = observedCardIds(url.pathname, data);
            const needsNativeData =
              CARD_DETAILS_PATH.test(url.pathname) ||
              (preferences?.listingPrices !== false &&
                AUCTION_DETAILS_PATH.test(url.pathname) &&
                (data as { auction?: { yours?: boolean } } | null)?.auction?.yours === true) ||
              CARD_PRICES_PATH.test(url.pathname) ||
              ["/api/fusion/cards", "/api/me/auctions"].includes(url.pathname) ||
              (url.pathname === "/api/collection" &&
                (url.searchParams.get("sendable") === "1" ||
                  !ready ||
                  preferences?.pricingCollection));
            if (!ids.length && !needsNativeData) return;
            const deliver = () => {
              if (!preferences?.servicesCards && !keepObservation()) return;
              for (let start = 0; start < Math.max(1, ids.length); start += 500)
                relay({
                  type: RELAY_CARDS,
                  path: trade ? url.pathname : url.pathname + url.search,
                  ids: ids.slice(start, start + 500),
                  startedAt: submittedAt,
                  ...(needsNativeData && start === 0 && { data }),
                });
            };
            if (ready) deliver();
            else {
              buffer.push(deliver);
              if (buffer.length > RELAY_BUFFER) {
                buffer.shift();
                relayDiagnostics.dropped++;
              }
            }
          })
          .catch(() => {});
      }
      if (
        method === "GET" &&
        url.origin === win.location.origin &&
        (url.pathname === "/api/me" || (url.pathname === "/api/packs/inventory" && !url.search))
      ) {
        const href = win.location.href;
        const identity = url.pathname === "/api/me";
        void response
          .then(async (res) => {
            if (!usable(res) && !(identity && res.status === 401 && local(res))) return;
            if (!identity && ready && !preferences?.inventory) return;
            const data = usable(res) ? await decoded(res) : null;
            const deliver = () => {
              if (identity)
                relay({
                  type: RELAY_PACK,
                  kind: "identity",
                  startedAt: submittedAt,
                  data: data?.handle
                    ? {
                        handle: data.handle,
                        currentOpening: data.currentOpening
                          ? { id: data.currentOpening.id }
                          : undefined,
                      }
                    : null,
                });
              else if (
                preferences?.inventory &&
                Array.isArray(data?.packs) &&
                !data.next &&
                !data.cursor &&
                !data.hasMore &&
                (data.total === undefined || data.total === data.packs.length)
              )
                relay({
                  type: RELAY_PACK,
                  kind: "inventory",
                  startedAt: submittedAt,
                  href,
                  data: {
                    packs: data.packs.map((p: { status?: string; openingId?: string }) => ({
                      status: p.status,
                      openingId: p.openingId,
                    })),
                  },
                });
            };
            if (ready) deliver();
            else {
              buffer.push(deliver);
              if (buffer.length > RELAY_BUFFER) {
                buffer.shift();
                relayDiagnostics.dropped++;
              }
            }
          })
          .catch(() => {});
      }
      const packPath = /^\/api\/openings\/([a-f0-9-]{36})$/i.exec(url.pathname);
      if (
        method === "GET" &&
        packPath &&
        url.origin === win.location.origin &&
        preferences?.packOpenings !== false
      ) {
        void response
          .then(async (res) => {
            if (!usable(res)) return;
            const opening = await decoded(res);
            const cards = parseOpening(opening);
            if (cards.length && cards[0].openingId.toLowerCase() === packPath[1].toLowerCase())
              relay({
                type: RELAY_PACK,
                kind: "opening",
                startedAt: submittedAt,
                data: {
                  id: cards[0].openingId,
                  state: opening.state === "presentation_complete" ? opening.state : undefined,
                  cards: cards.map((card) => ({
                    slot: card.slot,
                    subjectId: card.subjectId,
                    instanceId: card.instanceId,
                    serial: card.serial,
                    rarity: card.rarity,
                    veil: card.finishKnown === false ? undefined : card.variant.veil,
                    card: { fullArt: card.variant.fullArt },
                  })),
                },
              });
          })
          .catch(() => {});
      }
      // Keep filtered-out sale entries in the impact calculation. Observe only
      // the game's own batch reads and draft writes; never request or save one.
      if (
        url.origin === win.location.origin &&
        ((method === "GET" &&
          url.pathname === "/api/market/listings/batch" &&
          (preferences?.saleMarketPrices ||
            preferences?.saleFamily !== false ||
            preferences?.listingPrices !== false)) ||
          (method === "PUT" &&
            win.location.pathname === "/market/sell/batch" &&
            url.pathname === "/api/market/sell-draft" &&
            (preferences?.saleMarketPrices ||
              preferences?.saleFamily !== false ||
              preferences?.listingPrices !== false)))
      ) {
        const page = win.location.href,
          nextRevision = ++revision;
        const onBatchPage = win.location.pathname === "/market/sell/batch";
        const source = method === "GET" ? "batch" : "draft";
        const data =
          source === "batch"
            ? response.then((res) => (usable(res) ? decodeSource(res) : undefined))
            : typeof init?.body === "string"
              ? Promise.resolve().then(() => JSON.parse(init.body as string))
              : draftRequest
                ? draftRequest.json()
                : Promise.resolve(undefined);
        void data
          .then((value: unknown) => {
            if (value && preferences?.listingPrices !== false) rememberSubjects(value);
            if (!onBatchPage) return;
            const selection = saleSelection(value, source);
            if (!selection) return;
            const { keys, copies } = selection;
            const includeCopies = preferences?.listingPrices !== false && copies.length > 0;
            if (
              preferences?.saleMarketPrices ||
              preferences?.saleFamily !== false ||
              includeCopies ||
              (source === "draft" && preferences?.listingPrices !== false)
            )
              relay({
                type: RELAY_SALE_BATCH,
                page,
                revision: nextRevision,
                source,
                keys,
                ...(includeCopies ? { copies } : {}),
              });
          })
          .catch(() => {});
      }
      const canceled = method === "DELETE" && AUCTION_DETAILS_PATH.exec(url.pathname);
      if (canceled && url.origin === win.location.origin && preferences?.listingChanges !== false) {
        const auctionId = canceled[1].toLowerCase();
        void response
          .then(async (res) => {
            if (!usable(res)) return;
            const confirmedAt = Date.now();
            await Promise.allSettled(decodingSubjects);
            relay({
              type: RELAY_LISTED,
              path: url.pathname,
              confirmedAt,
              canceled: {
                auctionId,
                submittedAt,
                subjectId: auctionSubjects.get(auctionId),
              },
            });
          })
          .catch(() => {});
      }
      if (
        method === "POST" &&
        url.origin === win.location.origin &&
        LISTING_WRITES.test(url.pathname) &&
        preferences?.listingChanges !== false
      ) {
        const trackPrices = preferences?.listingPrices !== false;
        const sellPage = new URL(win.location.href);
        if (trackPrices && sellPage.pathname === "/market/sell")
          rememberSubjects({
            instanceId: sellPage.searchParams.get("instance"),
            subjectId: sellPage.searchParams.get("subject"),
          });

        const body = !trackPrices
          ? undefined
          : typeof init?.body === "string"
            ? Promise.resolve()
                .then(() => JSON.parse(init.body as string))
                .catch(() => undefined)
            : listingRequest?.json().catch(() => undefined);
        const submission = Promise.resolve(body).then((request) => {
          const submitted = listingSubmission(url.pathname, request, subjects, auctionSubjects);
          const matchingForm = submitted.batch ? "/market/sell/batch" : "/market/sell";
          if (
            trackPrices &&
            win.document &&
            sellPage.pathname === matchingForm &&
            win.location.href === sellPage.href &&
            (submitted.batch
              ? Array.from(submitted.items.values()).some((item) => !item.subjectId || !item.finish)
              : submitted.single?.copyId &&
                (!submitted.single.subjectId || !submitted.single.finish) &&
                !submitted.single.relistOf)
          ) {
            try {
              const targets = salesTargets(win.document);
              for (const target of targets.values()) {
                const item =
                  submitted.single && targets.size === 1
                    ? submitted.single
                    : target.copyId
                      ? submitted.items.get(target.copyId)
                      : undefined;
                if (
                  item &&
                  (!target.copyId || target.copyId === item.copyId) &&
                  (!item.subjectId || item.subjectId === target.context.subjectId)
                ) {
                  item.subjectId = target.context.subjectId;
                  item.finish ??= target.context.variant.fullArt
                    ? "fullart"
                    : target.context.variant.veil
                      ? "veil"
                      : "plain";
                }
              }
            } catch {
              // The game may already have replaced the form.
            }
          }
          return submitted;
        });
        void response
          .then(async (res) => {
            if (!usable(res)) return;
            const confirmedAt = Date.now();
            const result = await decoded(res);
            // A native sale may follow a collection read before its cloned body finishes decoding.
            if (trackPrices) await Promise.allSettled(decodingSubjects);
            const listings = listingConfirmations(
              await submission,
              result,
              submittedAt,
              subjects,
              auctionSubjects,
              copyFinishes,
            );
            if (listings.length || (url.pathname.endsWith("/batch") && result?.listed > 0))
              relay({
                type: RELAY_LISTED,
                path: url.pathname,
                listings,
                confirmedAt,
              });
          })
          .catch(() => {});
      }
      if (method === "GET" && url.origin === win.location.origin && RELAY_PATH.test(url.pathname)) {
        const auction = RELAY_AUCTIONS.test(url.pathname);
        const enabled = () =>
          auction ||
          (url.pathname === "/api/families"
            ? preferences?.familyMilestones !== false
            : url.pathname === "/api/vortex/lobby"
              ? preferences?.vortex !== false
              : preferences?.fusion !== false);
        if (enabled())
          void response
            .then(async (res) => {
              if (!usable(res) || !enabled()) return;
              const data = await decoded(res);
              if (enabled())
                relay({
                  type: RELAY_DATA,
                  path: url.pathname,
                  data,
                  ...(url.pathname === "/api/fusion/cards" && { fusionQuery: url.search }),
                });
            })
            .catch(() => {});
      }
    } catch {
      // Relaying is best effort and must never affect the page's request.
    }
  }
}

export function observedCardIds(path: string, data: unknown): string[] {
  const ids = new Set<string>();
  function add(value: unknown) {
    const id = typeof value === "number" && Number.isSafeInteger(value) ? String(value) : value;
    if (validCardId(id)) ids.add(id);
  }
  const items = (data as { items?: unknown } | null)?.items;
  if ((path === "/api/fusion/cards" || path === "/api/collection") && Array.isArray(items)) {
    for (const item of items) {
      add(item?.subjectId);
      add(item?.card?.subjectId ?? item?.card?.id);
    }
    return [...ids];
  }
  add(CARD_PRICES_PATH.exec(path)?.[1]);
  add(CARD_DETAILS_PATH.exec(path)?.[1]);
  function visit(value: unknown, depth: number, card = false) {
    if (depth > 10 || !value || typeof value !== "object" || ids.size >= 500) return;
    if (Array.isArray(value)) {
      for (const item of value.slice(0, 500)) visit(item, depth + 1, card);
      return;
    }
    const row = value as Record<string, unknown>;
    add(row.subjectId);
    if (card) add(row.id);
    for (const [name, nested] of Object.entries(row))
      visit(nested, depth + 1, name === "card" || (name === "cards" && path === "/api/cards"));
  }
  visit(data, 0, path === "/api/cards");
  return [...ids];
}
