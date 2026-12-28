import { mockServiceCards } from "./service-card";
import { questCatalog } from "../fixtures/quests";
import { mockServiceCard } from "./service-card";
import { serviceDetails } from "../fixtures/services";
import { parseServicesCard } from "../../src/shared/services";
import {
  test,
  expect,
  type BrowserContext,
  type Page,
  type Worker,
  type Locator,
} from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { resolve, dirname, basename } from "node:path";
import { tmpdir } from "node:os";
import { launchTestBrowser } from "./browser";
import { socialFixture } from "../fixtures/social";
import { familyCatalog } from "../fixtures/families";
import { packOpeningFixture } from "../fixtures/pack-opening";
import { sellManyFixture, singleSellFixture } from "../fixtures/sell-many";
import { auctionPage } from "../fixtures/auctions";
import { myListingPage } from "../fixtures/my-listings";
import type { TrackedListing } from "../../src/kosmora/my-listings";
import { marketActivityFixture } from "../fixtures/market-activity";
import {
  ALBUM_A,
  ALBUM_B,
  COPY_B,
  OPENING,
  albums,
  card,
  face,
  friends,
  me,
  opening,
  prices,
} from "../fixtures/data";
export function useExtensionFixture() {
  let context: BrowserContext, worker: Worker, page: Page, extensionId: string, profile: string;
  let variantFailure = false,
    familyCatalogFailure = false,
    legacyMarket = false,
    sellMany = false,
    holdSlow = false,
    inventoryEmpty = false,
    writeRequests = 0,
    membership = false,
    albumItems = 12,
    account = "FixturePlayer";
  const artwork = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="350"><defs><radialGradient id="g"><stop stop-color="#674b94"/><stop offset="1" stop-color="#16132e"/></radialGradient></defs><rect width="400" height="350" fill="url(#g)"/><g fill="#e8d4a2"><circle cx="75" cy="55" r="2"/><circle cx="330" cy="90" r="3"/><circle cx="125" cy="220" r="2"/><circle cx="270" cy="290" r="2"/><path d="M200 90 212 155 280 175 212 194 200 255 184 194 120 175 184 155Z"/></g></svg>`;
  function fixture(mode: "summary" | "reveal" | "page" = "summary", count = 6) {
    const cards = Array.from(
      { length: count },
      (_, i) =>
        `<li>${count === 6 ? face(i < 2 ? "42" : String(43 + i), ["Northern Lights", "Northern Lights", "Voyager 1", "Andromeda", "Orion Nebula", "Cassini"][i]) : face(String(60 + i), `Card ${i + 1}`)}<button class="ko-grid-open" aria-label="See card up close" onclick="document.body.dataset.opens=String(Number(document.body.dataset.opens||0)+1)"></button><span class="new">✦ NEW FOR YOU ✦</span></li>`,
    ).join("");
    return `<!doctype html><html><head><title>Kosmora fixture · KosMore verification</title><style>body{background:radial-gradient(ellipse at top,#2f2050,#0c081d 65%);color:#f9e6b6;font:14px system-ui;margin:0;padding:40px 24px;min-height:100vh}h1{font:36px Georgia;text-align:center;margin:0 0 25px}.ko-summary{max-width:1150px;margin:auto}.ko-grid{list-style:none;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px;max-width:790px;margin:auto}.ko-grid>li{position:relative}.kc-article{border:2px solid #a8b1cd;border-radius:12px;background:#243147;padding:8px;box-shadow:0 0 0 4px #b8d0e21c;color:#f4f0dd}.kc-name{font:600 16px Georgia;margin:8px}.kc-img{width:100%;height:190px;object-fit:cover;border-radius:6px}.kc footer{font-size:10px;color:#c4b6d5;margin:10px}.ko-grid-open{position:absolute;inset:0;border:0;background:transparent;cursor:pointer}.new{display:block;text-align:center;color:#d8b574;font-size:10px;margin-top:14px}.op-actions{text-align:center;margin:35px}.op-actions button{background:linear-gradient(#fff0b5,#d5ac60);border:0;border-radius:10px;color:#261a24;padding:18px 35px;font-weight:650}.ko-card{width:300px;margin:40px auto;cursor:pointer}.ko-tray{display:flex;justify-content:center;list-style:none;gap:10px}.ko-tray li{width:8px;height:8px;border-radius:50%;background:#55466d}.ko-tray li.on{background:#f3dda8}.ko-viewer-sheet{background:#110d23;color:white}.ko-viewer-sheet::backdrop{background:#100a23bb}</style></head><body data-advances="0" data-opens="0"><main id="main">${mode === "summary" ? `<div class="ko-summary"><h1>Nice pull</h1><ul class="ko-grid">${cards}</ul><div class="op-actions"><button onclick="document.body.dataset.advances='1'">OPEN THE NEXT PACK</button></div></div>` : mode === "reveal" ? `<h1>Your pack</h1><div class="ko-card ko-beat-shown" role="button" tabindex="0" onclick="document.body.dataset.advances=String(Number(document.body.dataset.advances)+1)"><div class="ko-face-front">${face()}</div><div class="ko-face-back" hidden><div class="kc kc-back" aria-hidden="true"></div></div></div><ol class="ko-tray"><li class="on"></li><li></li></ol>` : `<h1>Collection</h1><a href="/card/42" style="display:block;width:270px;margin:30px">${face()}</a>`}</main></body></html>`;
  }
  const bundle = resolve(process.env.KOSMORE_TEST_BUNDLE ?? "dist");
  async function loadGameCopies(pack = false) {
    await page.evaluate(
      async (opening) => {
        await (await fetch("/api/me")).json();
        if (opening) await (await fetch("/api/openings/" + opening)).json();
        await (await fetch("/api/collection/42")).json();
      },
      pack ? OPENING : "",
    );
  }
  async function refreshTooltip(popup: Locator) {
    await popup.getByRole("button", { name: "Close KosMore popup", exact: true }).press("r");
  }
  async function chooseCopy(popup: Locator, id: string) {
    const picker = popup.getByRole("combobox", { name: "Owned copy" });
    if ((await picker.getAttribute("aria-expanded")) !== "true") await picker.click();
    await popup.locator(`[role="option"][data-copy-id="${id}"]`).click();
  }

  test.beforeAll(async () => {
    profile = await mkdtemp(resolve(tmpdir(), "kosmore-test-"));
    context = await launchTestBrowser(profile, {
      channel: "chromium",
      headless: true,
      viewport: { width: 1440, height: 1000 },
      args: [`--disable-extensions-except=${bundle}`, `--load-extension=${bundle}`],
    });
    worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    extensionId = new URL(worker.url()).host;
    await context.route("https://kosmora.io/**", async (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        path = url.pathname;
      let body: unknown;
      if (path.startsWith("/api/")) {
        if (req.method() !== "GET") {
          writeRequests++;
          if (path === `/api/albums/${ALBUM_A}/items` && req.method() === "POST") {
            const added = membership ? 0 : 1;
            membership = true;
            await route.fulfill({ json: { added } });
            return;
          }
          if (path === `/api/albums/${ALBUM_A}/items/42` && req.method() === "DELETE") {
            if (req.postData() !== "{}") {
              await route.fulfill({
                status: 400,
                json: { code: "invalid_json" },
              });
              return;
            }
            membership = false;
            await route.fulfill({ json: { position: 1, copyId: COPY_B } });
            return;
          }
          await route.fulfill({
            status: 400,
            json: { code: "unexpected_write" },
          });
          return;
        }
        if (path === "/api/atlas/families") {
          if (familyCatalogFailure) {
            await route.fulfill({ status: 503, json: { code: "unavailable" } });
            return;
          }
          body = familyCatalog;
        } else if (path === "/api/me/auctions") body = myListingPage();
        else if (path === "/api/me") body = { ...me, handle: account };
        else if (path === "/api/auctions") body = auctionPage();
        else if (path === "/api/friends") body = friends;
        else if (path === "/api/quests") body = questCatalog;
        else if (path.startsWith("/api/collection/")) {
          const id = path.split("/").at(-1)!;
          if (id === "42" && holdSlow) await new Promise((r) => setTimeout(r, 650));
          body = {
            ...card(id),
            copies: inventoryEmpty
              ? []
              : [...card(id).copies, { ...card(id).copies[0], id: COPY_B }],
          };
        } else if (path.startsWith("/api/cards/") && path.endsWith("/prices")) {
          if (variantFailure && url.searchParams.get("finish") === "veil") {
            await route.fulfill({ status: 503, json: { code: "unavailable" } });
            return;
          }
          body = prices(url.searchParams.get("finish") === "fullart" ? 0 : 3);
        } else if (path === "/api/albums")
          body = albums(membership, albumItems + Number(membership));
        else if (path.startsWith("/api/openings/")) body = opening;
        else {
          await route.fulfill({ status: 404, json: { code: "not_found" } });
          return;
        }
        await route.fulfill({ json: body });
        return;
      }
      if (path.startsWith("/media/")) {
        await route.fulfill({ contentType: "image/svg+xml", body: artwork });
        return;
      }
      if (path === "/social") {
        await route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: socialFixture(
            account,
            url.searchParams.get("f") === "FriendB" ? "FriendB" : "batu",
          ),
        });
        return;
      }
      if (path === "/market/sell/batch") {
        await route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: sellManyFixture(true),
        });
        return;
      }
      if (path === "/market/sell") {
        await route.fulfill({
          contentType: "text/html",
          body: singleSellFixture(url.searchParams.get("subject") ?? "42"),
        });
        return;
      }
      if (path === "/market" && sellMany) {
        await route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: sellManyFixture(),
        });
        return;
      }
      if (path === "/market") {
        await route.fulfill({
          contentType: "text/html; charset=utf-8",
          body:
            url.searchParams.get("view") === "mine"
              ? marketActivityFixture()
              : `<!doctype html><html><body><h1>Market</h1><button data-testid="${legacyMarket ? "watch-open" : "market-alerts"}" onclick="document.querySelector('dialog').showModal()">Alerts</button><dialog aria-label="Market Alerts"><p>Watched words</p></dialog></body></html>`,
        });
        return;
      }
      if (path === "/packs/open" && url.searchParams.has("packHotkeys")) {
        await route.fulfill({
          contentType: "text/html",
          body: packOpeningFixture(url.searchParams.get("revealHints") !== "off"),
        });
        return;
      }
      await route.fulfill({
        contentType: "text/html",
        body: fixture(
          path === "/collection" ? "page" : url.searchParams.get("recap") ? "summary" : "reveal",
        ),
      });
    });
    page = await context.newPage();
  });
  test.beforeEach(async () => {
    await page.goto("about:blank");
    variantFailure = false;
    familyCatalogFailure = false;
    legacyMarket = false;
    sellMany = false;
    holdSlow = false;
    inventoryEmpty = false;
    membership = false;
    albumItems = 12;
    writeRequests = 0;
    account = "FixturePlayer";
    await worker.evaluate(
      async ({ a, b }) => {
        await chrome.storage.session.clear();
        // Each test supplies its own game inventory. Keep observations shared within
        // a test, including its other tabs, and start the next fixture cold.
        const databases = await indexedDB.databases();
        for (const name of [
          "kosmore.confirmed-listings",
          "kosmore.pricing-collection",
          "kosmore.pack-history",
          "kosmore-market-reports",
        ]) {
          if (!databases.some((db) => db.name === name)) continue;
          await new Promise<void>((resolve, reject) => {
            const open = indexedDB.open(name);
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const db = open.result;
              const stores = [...db.objectStoreNames];
              const tx = db.transaction(stores, "readwrite");
              for (const store of stores) tx.objectStore(store).clear();
              tx.oncomplete = () => {
                db.close();
                resolve();
              };
              tx.onabort = () => {
                db.close();
                reject(tx.error);
              };
            };
          });
        }
        await chrome.storage.local.remove(["kosmore.myListingPrices", "kosmore.popupPin"]);
        const all = await chrome.storage.local.get(null);
        await chrome.storage.local.remove(
          Object.keys(all).filter(
            (key) =>
              key.startsWith("kosmore.nativeRead.") ||
              key.startsWith("kosmore.friend.") ||
              key.startsWith("kosmore.albumCatalog.") ||
              key.startsWith("kosmore.albumMembership.") ||
              key.startsWith("kosmore.listingRecord."),
          ),
        );
        await chrome.storage.local.set({
          "kosmore.marketFinishes": ["plain", "veil", "fullart", "numberOne"],
          "kosmore.settings": {
            schemaVersion: 1,
            enabled: true,
            socialRemindersPinned: true,
            hoverDelayMs: 100,
            showSaleHistoryOverlay: false,
            showActiveAuctionsOverlay: false,
            showOnSaleOverlay: false,
            showFriendInterestOverlay: false,
            showQuestOverlay: false,
            pinnedAlbums: { fixtureplayer: [a, b] },
          },
        });
      },
      { a: ALBUM_A, b: ALBUM_B },
    );
  });
  test.afterAll(async () => {
    await context?.close();
    if (profile) {
      const target = resolve(profile);
      if (dirname(target) !== resolve(tmpdir()) || !basename(target).startsWith("kosmore-test-"))
        throw new Error("Unexpected browser profile path.");
      await rm(target, { recursive: true, force: true });
    }
  });

  async function mockLinkedAccount(options: Page, handle = "FixturePlayer") {
    await options.addInitScript((handle) => {
      const send = chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage = new Proxy(send, {
        apply(target, receiver, args) {
          const [message] = args;
          if (message?.op === "servicesStatus")
            return Promise.resolve({
              requestId: message.requestId,
              ok: true,
              data: {
                base: "https://services.example.test",
                handle,
                playerId: "000000000000000000000001",
              },
            });
          return Reflect.apply(target, receiver, args);
        },
      });
    }, handle);
  }

  async function enableTooltipButtons() {
    await worker.evaluate(async () => {
      const settings = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as Record<string, unknown>;
      await chrome.storage.local.set({
        "kosmore.settings": {
          ...settings,
          useOverlayButtonInsteadOfHover: true,
          cardOverlaysEnabled: false,
        },
      });
    });
  }
  const tooltipButtonLayer = () => page.locator("[data-kosmore-tooltip-buttons]");
  const tooltipButton = (name = "Northern Lights") =>
    tooltipButtonLayer().getByRole("button", {
      name: `Open card tooltip for ${name}`,
      exact: true,
    });

  async function verifyGameAccount(game: Page) {
    const reply = await worker.evaluate(async (url) => {
      const [tab] = await chrome.tabs.query({ url });
      return chrome.tabs.sendMessage(
        tab.id!,
        { op: "session", requestId: crypto.randomUUID() },
        { frameId: 0 },
      );
    }, game.url());
    expect(reply.ok).toBe(true);
  }
  async function seedPolicyTestCard(
    options: Page,
    stale = { ...parseServicesCard(serviceDetails("77"), "77"), name: "Archived Nebula" },
    fetchedAt = 1,
  ) {
    await options.evaluate(
      async ({ card, fetchedAt }) => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open("kosmore.services");
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        try {
          await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(["cards", "connection"], "readwrite");
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error);
            const connection = tx.objectStore("connection").get("current");
            connection.onsuccess = () =>
              tx.objectStore("cards").put({
                card,
                key: JSON.stringify([
                  connection.result?.base ?? "https://kosmore-api.syksystem.com",
                  card.id,
                ]),
                fetchedAt,
                freshUntil: fetchedAt + 1,
              });
          });
        } finally {
          db.close();
        }
      },
      { card: stale, fetchedAt },
    );
  }

  async function pulsarSettings(update: Record<string, unknown>) {
    await worker.evaluate(async (update) => {
      const saved = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as object;
      await chrome.storage.local.set({
        "kosmore.settings": { ...saved, ...update },
      });
    }, update);
  }

  const shortcutBindings = (codes: Record<string, string>) =>
    Object.fromEntries(
      Object.entries(codes).map(([id, code]) => [
        id,
        { code, ctrl: false, alt: false, shift: false, meta: false },
      ]),
    );

  async function navigatePulsar(path: string) {
    await page.evaluate((path) => {
      history.pushState({}, "", path);
      document.querySelector("h1")!.textContent = path;
    }, path);
  }

  function mockQuestCard() {
    // Quest membership on a card comes from its Services view.
    const details = serviceDetails("42");
    const card = parseServicesCard(
      {
        ...details,
        card: { ...details.card, quests: [{ id: "wanderers" }] },
      },
      "42",
    );
    return mockServiceCard(worker, card);
  }

  async function cacheMembership(contains: boolean, ageMs = 0) {
    await worker.evaluate(
      async ({ id, contains, ageMs }) => {
        await chrome.storage.local.set({
          "kosmore.albumMembership.fixtureplayer": {
            "42": { [id]: { contains, confirmedAt: Date.now() - ageMs } },
          },
        });
      },
      { id: ALBUM_A, contains, ageMs },
    );
  }

  async function mockScrollableFusionHistory() {
    const details = serviceDetails("42");
    const day = details.history.plain[0];
    details.history.plain = Array.from({ length: 6 }, (_, i) => ({
      ...day,
      day: `2026-11-${20 - i}`,
    }));
    return mockServiceCard(worker, parseServicesCard(details, "42"));
  }

  const savedDiscountHistoryKey = "kosmore.listingRecord.fixtureplayer.42";
  async function seedDiscountHistory(listings: TrackedListing[]) {
    await worker.evaluate(
      async ({ key, listings }) => {
        await chrome.storage.local.set({
          [key]: {
            v: 2,
            complete: false,
            pruned: false,
            hasMore: true,
            checkedAt: 0,
            listings,
          },
        });
      },
      { key: savedDiscountHistoryKey, listings },
    );
  }
  let market: Awaited<ReturnType<typeof mockServiceCards>> | undefined;
  test.afterEach(async () => {
    if (market) {
      await market.evaluate((remove) => remove());
      market = undefined;
    }
  });
  async function marketData(
    quest = true,
    options: {
      families?: { name: string; id: string }[];
      history?: (id: string) => boolean;
      listed?: (id: string) => boolean;
      price?: string;
      name?: string;
      last?: (id: string) => string;
      fullArt?: boolean;
      stale?: boolean;
      duplicate?: boolean;
    } = {},
  ) {
    const changed = !!market;
    if (market) await market.evaluate((remove) => remove());
    const cards = [
      "42",
      "43",
      "44",
      "45",
      "46",
      "47",
      "48",
      "49",
      "50",
      ...Array.from({ length: 60 }, (_, i) => String(60 + i)),
    ].map((id) => {
      const base = serviceDetails(id),
        native = card(id);
      const history = prices().prices;
      const sales =
        options.history?.(id) === false
          ? base.sales.shiny
          : {
              ...base.sales.plain,
              low: history.low,
              high: history.high,
              last30Days: { count: 3, median: history.median },
              lastSale: {
                price: options.last?.(id) ?? history.sales[0].price,
                at: history.sales[0].soldAt,
                numberOne: false,
              },
            };
      const daily = sales.lastSale
        ? history.sales.map((s) => ({
            day: s.soldAt.slice(0, 10),
            count: 1,
            low: s.price,
            high: s.price,
            median: s.price,
          }))
        : [];
      return {
        card: parseServicesCard(
          {
            ...base,
            card: {
              ...base.card,
              name: options.name ?? native.name,
              rarity: native.rarity,
              families: options.families ? (id === "42" ? options.families : []) : native.families,
              quests: quest && id === "42" ? [{ id: "wanderers" }] : [],
            },
            auctions:
              options.listed?.(id) === false
                ? []
                : [
                    "plain",
                    "shiny",
                    ...(options.duplicate ? ["plain"] : []),
                    ...(options.fullArt ? ["fullart"] : []),
                  ].map((finish) => ({
                    finish,
                    price:
                      options.price ??
                      (id === "46" && finish === "fullart" ? "20000000" : "8000000"),
                    bids: 0,
                    endsAt: "2099-01-01",
                  })),
            sales: {
              ...base.sales,
              plain: sales,
              shiny: sales,
              ...(options.fullArt ? { fullart: sales } : {}),
            },
            history: { ...base.history, plain: daily, shiny: daily },
          },
          id,
        ),
      };
    });
    market = await mockServiceCards(worker, cards, options.stale);
    if (changed)
      await worker.evaluate(async () => {
        for (const tab of await chrome.tabs.query({ url: "https://kosmora.io/*" }))
          await chrome.tabs
            .sendMessage(tab.id!, { op: "servicesCardsChanged", ids: ["42", "46"] })
            .catch(() => {});
      });
  }
  return {
    marketData,
    get context() {
      return context;
    },
    set context(value: typeof context) {
      context = value;
    },
    get worker() {
      return worker;
    },
    set worker(value: typeof worker) {
      worker = value;
    },
    get page() {
      return page;
    },
    set page(value: typeof page) {
      page = value;
    },
    get extensionId() {
      return extensionId;
    },
    set extensionId(value: typeof extensionId) {
      extensionId = value;
    },
    get profile() {
      return profile;
    },
    set profile(value: typeof profile) {
      profile = value;
    },
    get variantFailure() {
      return variantFailure;
    },
    set variantFailure(value: typeof variantFailure) {
      variantFailure = value;
    },
    get familyCatalogFailure() {
      return familyCatalogFailure;
    },
    set familyCatalogFailure(value: typeof familyCatalogFailure) {
      familyCatalogFailure = value;
    },
    get legacyMarket() {
      return legacyMarket;
    },
    set legacyMarket(value: typeof legacyMarket) {
      legacyMarket = value;
    },
    get sellMany() {
      return sellMany;
    },
    set sellMany(value: typeof sellMany) {
      sellMany = value;
    },
    get holdSlow() {
      return holdSlow;
    },
    set holdSlow(value: typeof holdSlow) {
      holdSlow = value;
    },
    get inventoryEmpty() {
      return inventoryEmpty;
    },
    set inventoryEmpty(value: typeof inventoryEmpty) {
      inventoryEmpty = value;
    },
    get writeRequests() {
      return writeRequests;
    },
    set writeRequests(value: typeof writeRequests) {
      writeRequests = value;
    },
    get membership() {
      return membership;
    },
    set membership(value: typeof membership) {
      membership = value;
    },
    get albumItems() {
      return albumItems;
    },
    set albumItems(value: typeof albumItems) {
      albumItems = value;
    },
    get account() {
      return account;
    },
    set account(value: typeof account) {
      account = value;
    },
    artwork,
    fixture,
    bundle,
    loadGameCopies,
    refreshTooltip,
    chooseCopy,
    mockLinkedAccount,
    enableTooltipButtons,
    tooltipButtonLayer,
    tooltipButton,
    verifyGameAccount,
    seedPolicyTestCard,
    pulsarSettings,
    shortcutBindings,
    navigatePulsar,
    mockQuestCard,
    cacheMembership,
    mockScrollableFusionHistory,
    savedDiscountHistoryKey,
    seedDiscountHistory,
  };
}
