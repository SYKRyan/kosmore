import { FAMILY_IMPACT_AVAILABLE } from "../../src/shared/feature-availability";
import { questCatalog } from "../fixtures/quests";
import { mockServiceCard, mockServiceCards } from "./service-card";
import { serviceDetails } from "../fixtures/services";
import { parseServicesCard } from "../../src/shared/services";
import {
  test,
  expect,
  type BrowserContext,
  type Page,
  type Route,
  type Request as PlaywrightRequest,
  type Worker,
  type Locator,
} from "@playwright/test";
import { mkdtemp, rm, mkdir } from "node:fs/promises";
import { resolve, dirname, basename } from "node:path";
import { tmpdir } from "node:os";
import { launchTestBrowser } from "./browser";
import { socialFixture } from "../fixtures/social";
import { familyCatalog } from "../fixtures/families";
import { NAVIGATION } from "../../src/shared/hotkeys";
import { packOpeningFixture } from "../fixtures/pack-opening";
import { vortexFixture } from "../fixtures/vortex";
import {
  batchSellRow,
  sellManyFixture,
  singleSellFixture,
} from "../fixtures/sell-many";
import { multiSelectFixture } from "../fixtures/multi-select";
import { auction, auctionPage } from "../fixtures/auctions";
import { myListing, myListingPage } from "../fixtures/my-listings";
import type { TrackedListing } from "../../src/kosmora/my-listings";
import {
  FUSION_FAMILIES,
  familyMilestones,
  fusionFixture,
  fusionGrid,
  fusionMembership,
  fusionRecipes,
  myFamilies,
} from "../fixtures/fusion";
import {
  activityRow,
  journalRow,
  marketActivityFixture,
} from "../fixtures/market-activity";
import {
  ALBUM_A,
  ALBUM_B,
  COPY_A,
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
let context: BrowserContext,
  worker: Worker,
  page: Page,
  extensionId: string,
  profile: string;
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
  await page.evaluate(async opening => {
    await (await fetch("/api/me")).json();
    if (opening) await (await fetch("/api/openings/" + opening)).json();
    await (await fetch("/api/collection/42")).json();
  }, pack ? OPENING : "");
}
async function refreshTooltip(popup: Locator) {
  await popup.getByRole("button", { name: "Close KosMore popup", exact: true }).press("r");
}
async function chooseCopy(popup: Locator, id: string) {
  const picker = popup.getByRole("combobox", { name: "Owned copy" });
  if (await picker.getAttribute("aria-expanded") !== "true") await picker.click();
  await popup.locator(`[role="option"][data-copy-id="${id}"]`).click();
}

test.beforeAll(async () => {
  profile = await mkdtemp(resolve(tmpdir(), "kosmore-test-"));
  context = await launchTestBrowser(profile, {
    channel: "chromium",
    headless: true,
    viewport: { width: 1440, height: 1000 },
    args: [
      `--disable-extensions-except=${bundle}`,
      `--load-extension=${bundle}`,
    ],
  });
  worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent("serviceworker"));
  extensionId = new URL(worker.url()).host;
  await context.route("https://kosmora.io/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname;
    let body: unknown;
    if (path.startsWith("/api/")) {
      if (req.method() !== "GET") {
        writeRequests++;
        if (
          path === `/api/albums/${ALBUM_A}/items` &&
          req.method() === "POST"
        ) {
          const added = membership ? 0 : 1;
          membership = true;
          await route.fulfill({ json: { added } });
          return;
        }
        if (
          path === `/api/albums/${ALBUM_A}/items/42` &&
          req.method() === "DELETE"
        ) {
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
        if (id === "42" && holdSlow)
          await new Promise((r) => setTimeout(r, 650));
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
      } else if (path === "/api/albums") body = albums(membership, albumItems + Number(membership));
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
        path === "/collection"
          ? "page"
          : url.searchParams.get("recap")
            ? "summary"
            : "reveal",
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
      for (const name of ["kosmore.confirmed-listings", "kosmore.pricing-collection"]) {
        if (!databases.some(db => db.name === name)) continue;
        await new Promise<void>((resolve, reject) => {
          const open = indexedDB.open(name);
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const stores = [...db.objectStoreNames];
            const tx = db.transaction(stores, "readwrite");
            for (const store of stores)
              tx.objectStore(store).clear();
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
            key.startsWith("kosmore.friend.") ||
            key.startsWith("kosmore.albumCatalog.") ||
            key.startsWith("kosmore.albumMembership.") ||
            key.startsWith("kosmore.listingRecord."),
        ),
      );
      await chrome.storage.local.set({
        "kosmore.marketFinishes": ["plain", "veil", "fullart"],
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
    if (
      dirname(target) !== resolve(tmpdir()) ||
      !basename(target).startsWith("kosmore-test-")
    )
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
  const reply = await worker.evaluate(async url => {
    const [tab] = await chrome.tabs.query({url});
    return chrome.tabs.sendMessage(tab.id!, {op:"session", requestId:crypto.randomUUID()}, {frameId:0});
  }, game.url());
  expect(reply.ok).toBe(true);
}
async function seedPolicyTestCard(options: Page, stale = { ...parseServicesCard(serviceDetails("77"), "77"), name: "Archived Nebula" }, fetchedAt = 1) {
  await options.evaluate(async ({card, fetchedAt}) => {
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
        connection.onsuccess = () => tx.objectStore("cards").put({
          card, key: JSON.stringify([connection.result?.base ?? "https://kosmore-api.syksystem.com", card.id]),
          fetchedAt, freshUntil: fetchedAt + 1,
        });
      });
    } finally { db.close(); }
  }, {card: stale, fetchedAt});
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

test("Vortex exclusions: settings follow Pulsar controls and independently save, cancel and update open tabs", async () => {
  const fixture = await mockQuestCard();
  await pulsarSettings({ showQuestOverlay: true });
  await page.goto("https://kosmora.io/collection");
  await navigatePulsar("/vortex");
  const popup = page.locator("#kosmore-root"),
    overlay = page.locator("[data-kosmore-card-overlays] .quest");
  await page.locator(".kc-article").hover();
  await expect(popup).toBeVisible();
  await expect(overlay).toBeVisible();
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    const hoverGroup = options.locator("#hover-tooltip"),
      overlayGroup = options.locator("#card-overlays");
    const hoverToggle = hoverGroup.getByLabel("Disable in Vortex", {
      exact: true,
    });
    const overlayToggle = overlayGroup.getByLabel("Disable in Vortex", {
      exact: true,
    });
    for (const toggle of [hoverToggle, overlayToggle]) {
      await expect(toggle).not.toBeChecked();
      expect(
        await toggle.evaluate(
          (input) =>
            input
              .closest(".row")
              ?.previousElementSibling?.previousElementSibling?.querySelector(
                "label",
              )?.textContent,
        ),
      ).toBe("Disable in Pulsar");
    }
    await overlayToggle.check();
    await overlayGroup
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(overlayToggle).not.toBeChecked();
    await overlayToggle.check();
    await overlayGroup
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(overlay).toHaveCount(0);
    await expect(popup).toBeVisible();
    await expect(popup.locator(".quest")).toHaveCount(0);
    await hoverToggle.check();
    await hoverGroup
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(hoverToggle).not.toBeChecked();
    await hoverToggle.check();
    await hoverGroup.getByRole("button", { name: "Save", exact: true }).click();
    await expect(popup).toHaveCount(0);
    await options.reload();
    await expect(hoverToggle).toBeChecked();
    await expect(overlayToggle).toBeChecked();
    await expect(
      hoverGroup.getByRole("switch", {
        name: "Enable card hover tooltips",
        exact: true,
      }),
    ).toBeChecked();
    await expect(
      overlayGroup.getByRole("switch", {
        name: "Enable card overlays",
        exact: true,
      }),
    ).toBeChecked();
    await navigatePulsar("/vortex/inventory");
    await expect(overlay).toHaveCount(0);
    await navigatePulsar("/collection");
    await expect(overlay).toBeVisible();
    await page.mouse.move(0, 0);
    await page.locator(".kc-article").hover();
    await expect(popup).toBeVisible();
    await expect(popup.locator(".quest")).toBeVisible();
  } finally {
    await options.close();
    await fixture.evaluate(remove => remove());
  }
});

test("Vortex exclusions: pinned tooltips stay hidden on entry and reload, and tooltip buttons follow only the hover control", async () => {
  const fixture = await mockQuestCard();
  try {
    await pulsarSettings({
      disableHoverTooltipInVortex: true,
      disableCardOverlaysInVortex: true,
      showQuestOverlay: true,
    });
    await page.goto("https://kosmora.io/collection");
    await page.locator(".kc-article").hover();
    const popup = page.locator("#kosmore-root"),
      overlay = page.locator("[data-kosmore-card-overlays] .quest");
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await navigatePulsar("/vortex");
    await expect(popup).toHaveCount(0);
    await expect(overlay).toHaveCount(0);
    await page.reload();
    await expect(popup).toHaveCount(0);
    await expect(overlay).toHaveCount(0);
    await navigatePulsar("/collection");
    await expect(popup).toHaveAttribute("data-pinned", "");
    await expect(overlay).toBeVisible();
    await popup
      .getByRole("button", { name: "Close KosMore popup", exact: true })
      .click();
    await pulsarSettings({ useOverlayButtonInsteadOfHover: true });
    await expect(tooltipButton()).toBeVisible();
    await navigatePulsar("/vortex");
    await expect(tooltipButtonLayer()).toHaveCount(0);
    await expect(overlay).toHaveCount(0);
    await pulsarSettings({ disableHoverTooltipInVortex: false });
    await expect(tooltipButton()).toBeVisible();
    await expect(overlay).toHaveCount(0);
    await tooltipButton().click();
    await expect(popup).toBeVisible();
    await expect(popup.locator(".quest")).toHaveCount(0);
    await navigatePulsar("/aion");
    await expect(tooltipButton()).toBeVisible();
    await expect(overlay).toBeVisible();
  } finally {
    await fixture.evaluate(remove => remove());
  }
});

test("Pulsar: independent options save, cancel and hide their feature in open tabs", async () => {
  await pulsarSettings({ showQuestOverlay: true });
  await page.goto("https://kosmora.io/collection");
  const popup = page.locator("#kosmore-root");
  const overlay = page.locator("[data-kosmore-card-overlays] .quest");
  await navigatePulsar("/constellation");
  await expect(overlay).toBeVisible();
  await page.locator(".kc-article").hover();
  await expect(popup).toBeVisible();
  await expect(popup.locator(".quest")).toBeVisible();
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    const hoverGroup = options.locator("#hover-tooltip");
    const overlayGroup = options.locator("#card-overlays");
    const hoverToggle = hoverGroup.getByLabel("Disable in Pulsar", {
      exact: true,
    });
    const overlayToggle = overlayGroup.getByLabel("Disable in Pulsar", {
      exact: true,
    });
    await expect(hoverToggle).not.toBeChecked();
    await expect(overlayToggle).not.toBeChecked();
    await overlayToggle.check();
    await overlayGroup
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(overlayToggle).not.toBeChecked();
    await overlayToggle.check();
    await overlayGroup
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(overlay).toHaveCount(0);
    await expect(popup).toBeVisible();
    await expect(popup.locator(".quest")).toHaveCount(0);
    await hoverToggle.check();
    await hoverGroup.getByRole("button", { name: "Save", exact: true }).click();
    await expect(popup).toHaveCount(0);
    await page.mouse.move(0, 0);
    await page.locator(".kc-article").hover();
    await page.waitForTimeout(250);
    await expect(popup).toHaveCount(0);
    await options.reload();
    await expect(hoverToggle).toBeChecked();
    await expect(overlayToggle).toBeChecked();
    await mkdir("test-results/screenshots", { recursive: true });
    for (const width of [1440, 390]) {
      await options.setViewportSize({ width, height: 1000 });
      for (const [group, name] of [
        [hoverGroup, "hover"],
        [overlayGroup, "overlays"],
      ] as const) {
        await group.screenshot({
          path: `test-results/screenshots/pulsar-${name}-${width}.png`,
        });
      }
      expect(
        await options.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
    await navigatePulsar("/collection");
    await expect(overlay).toBeVisible();
    await page.mouse.move(0, 0);
    await page.locator(".kc-article").hover();
    await expect(popup).toBeVisible();
    await expect(popup.locator(".quest")).toBeVisible();
  } finally {
    await options.close();
  }
});

test("Pulsar: pinned tooltips stay hidden on entry and reload and return on exit", async () => {
  await pulsarSettings({
    disableHoverTooltipInPulsar: true,
    disableCardOverlaysInPulsar: true,
    showQuestOverlay: true,
  });
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  const popup = page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await navigatePulsar("/aion");
  await expect(popup).toHaveCount(0);
  await expect(page.locator("[data-kosmore-card-overlays]")).toHaveCount(0);
  await page.reload();
  await page.waitForTimeout(250);
  await expect(popup).toHaveCount(0);
  await navigatePulsar("/collection");
  await expect(popup).toHaveAttribute("data-pinned", "");
  await expect(
    page.locator("[data-kosmore-card-overlays] .quest"),
  ).toBeVisible();
});

test("Pulsar: tooltip buttons follow only the hover exclusion and return on exit", async () => {
  const fixture = await mockQuestCard();
  try {
    await enableTooltipButtons();
    await pulsarSettings({
      cardOverlaysEnabled: true,
      disableHoverTooltipInPulsar: true,
      showQuestOverlay: true,
    });
    await page.goto("https://kosmora.io/collection");
    await expect(tooltipButton()).toBeVisible();
    await navigatePulsar("/umbra");
    await expect(tooltipButtonLayer()).toHaveCount(0);
    await expect(
      page.locator("[data-kosmore-card-overlays] .quest"),
    ).toBeVisible();
    await pulsarSettings({
      disableHoverTooltipInPulsar: false,
      disableCardOverlaysInPulsar: true,
    });
    await expect(tooltipButton()).toBeVisible();
    await expect(page.locator("[data-kosmore-card-overlays]")).toHaveCount(0);
    await tooltipButton().click();
    const popup = page.locator("#kosmore-root");
    await expect(popup).toBeVisible();
    await expect(popup.locator(".quest")).toHaveCount(0);
    await navigatePulsar("/collection");
    await expect(tooltipButton()).toBeVisible();
    await expect(
      page.locator("[data-kosmore-card-overlays] .quest"),
    ).toBeVisible();
  } finally {
    await fixture.evaluate(remove => remove());
  }
});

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

test("Pulsar: exclusions leave Vortex and the hub enabled while disabling the other game routes", async () => {
  const fixture = await mockQuestCard();
  try {
    await pulsarSettings({
      disableHoverTooltipInPulsar: true,
      disableCardOverlaysInPulsar: true,
      showQuestOverlay: true,
    });
    await page.goto("https://kosmora.io/collection");
    const popup = page.locator("#kosmore-root");
    const overlay = page.locator("[data-kosmore-card-overlays] .quest");
    for (const path of ["/games", "/vortex"]) {
      await navigatePulsar(path);
      await expect(overlay).toBeVisible();
      await page.mouse.move(0, 0);
      await page.locator(".kc-article").hover();
      await expect(popup).toBeVisible();
      await expect(popup.locator(".quest")).toBeVisible();
    }
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await navigatePulsar("/aion");
    await expect(popup).toHaveCount(0);
    await expect(overlay).toHaveCount(0);
    await navigatePulsar("/vortex");
    await expect(popup).toHaveAttribute("data-pinned", "");
    await popup
      .getByRole("button", { name: "Close KosMore popup", exact: true })
      .click();
    await pulsarSettings({ useOverlayButtonInsteadOfHover: true });
    await expect(tooltipButton()).toBeVisible();
    await tooltipButton().click();
    await expect(popup).toBeVisible();
    for (const path of [
      "/constellation",
      "/aion/challenge/test",
      "/photon",
      "/horizon",
      "/umbra",
      "/parallax",
      "/nadir/challenge/test",
      "/kepler",
    ]) {
      await navigatePulsar(path);
      await expect(popup).toHaveCount(0);
      await expect(tooltipButtonLayer()).toHaveCount(0);
      await expect(overlay).toHaveCount(0);
    }
    await navigatePulsar("/vortex");
    await expect(tooltipButton()).toBeVisible();
    await expect(overlay).toBeVisible();
    await tooltipButton().click();
    await expect(popup).toBeVisible();
  } finally {
    await fixture.evaluate((remove) => remove());
  }
});

test("tooltip icon tabs remember the last selection across cards, dismissal, refresh and navigation", async () => {
  await enableTooltipButtons();
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await tooltipButton().first().click();
  const popup = page.locator("#kosmore-root");
  for (const name of ["Market", "My listing history", "Trade", "Notes"]) {
    const tab = popup.getByRole("tab", { name, exact: true });
    await expect(tab.locator("svg")).toHaveCount(1);
    await expect(tab).toHaveText("");
  }
  await expect(
    popup.getByRole("button", { name: "Settings", exact: true }).locator("svg"),
  ).toHaveCount(1);
  await popup.getByRole("tab", { name: "Notes", exact: true }).click();
  await popup
    .getByRole("button", { name: "Close KosMore popup", exact: true })
    .click();
  await tooltipButton("Voyager 1").click();
  await expect(
    popup.getByRole("tab", { name: "Notes", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await popup
    .getByRole("button", { name: "Close KosMore popup", exact: true })
    .click();
  await tooltipButton().first().click();
  await expect(
    popup.getByRole("tab", { name: "Notes", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await popup.getByRole("tab", { name: "Trade", exact: true }).click();
  await expect
    .poll(() =>
      worker.evaluate(async () =>
        Object.values(await chrome.storage.session.get(null)).some(
          (value) => (value as { tab?: string }).tab === "trade",
        ),
      ),
    )
    .toBe(true);
  await page.reload();
  await tooltipButton().first().click();
  await expect(
    popup.getByRole("tab", { name: "Trade", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await page.goto("https://kosmora.io/collection");
  await expect(popup).toHaveAttribute("data-empty", "");
  await tooltipButton().click();
  await expect(
    popup.getByRole("tab", { name: "Trade", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await popup.getByRole("tab", { name: "Trade", exact: true }).press("Home");
  await expect(
    popup.getByRole("tab", { name: "Market", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await popup.getByRole("button", { name: "Unpin popup", exact: true }).click();
  await popup
    .getByRole("button", { name: "Close KosMore popup", exact: true })
    .click();
  await tooltipButton().click();
  await expect(
    popup.getByRole("tab", { name: "Market", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  expect(writeRequests).toBe(0);
});

test("profile bio cards open on hover while showcase and card detail overlays stay available", async () => {
  const questCard = await mockQuestCard();
  try {
    await pulsarSettings({ showQuestOverlay: true, useOverlayButtonInsteadOfHover: true });
    await page.route("https://kosmora.io/u/batu", route => route.fulfill({
      contentType: "text/html",
      body: `<main><header class="pf-banner"><div class="pb" data-testid="bio" role="group">
        <p class="pb-text">My favourite card is <a class="pt-v pt-card" href="/card/42" data-rarity="Rare">
          <span class="pt-face r-rare" data-finish="veil" aria-hidden="true"><span class="pt-face-pic"><img class="kc-img" src="/media/cards/42/fixture/card.webp" width="32" height="32"></span></span>
          <span class="pt-name">Northern Lights</span></a></p></div><ul class="pf-stats"><li>42 cards</li></ul></header>
        <div class="pf-showcase"><a href="/card/42">${face()}</a></div></main>`,
    }));
    await page.route("https://kosmora.io/card/42", route => route.fulfill({
      contentType: "text/html",
      body: `<main><div class="cd-card cd-spin">${face()}</div></main>`,
    }));
    await page.goto("https://kosmora.io/u/batu");
    const bio = page.getByTestId("bio");
    const showcase = page.locator(".pf-showcase");
    await expect(showcase.locator("[data-kosmore-card-overlays] .quest")).toBeVisible();
    await expect(showcase.locator("[data-kosmore-tooltip-buttons]")).toBeVisible();
    await bio.locator(".kc-img").hover();
    await expect(page.locator("#kosmore-root h2")).toHaveText("Northern Lights");
    await expect(bio.locator("[data-kosmore-card-overlays], [data-kosmore-tooltip-buttons]")).toHaveCount(0);
    await bio.locator(".pt-name").click();
    await expect(page.locator(".cd-card [data-kosmore-card-overlays] .quest")).toBeVisible();
    await expect(page.locator(".cd-card [data-kosmore-tooltip-buttons]")).toBeVisible();
  } finally {
    await questCard.evaluate(remove => remove());
  }
});

test("Tome exclusions save independently and apply only on individual tome routes", async () => {
  const fixture = await mockQuestCard();
  const options = await context.newPage();
  try {
    await pulsarSettings({ showQuestOverlay: true, useOverlayButtonInsteadOfHover: true });
    await page.goto("https://kosmora.io/collection");
    const tome = "/tomes/abcdef01-2345-6789-abcd-ef0123456789";
    await navigatePulsar(tome);
    const badge = page.locator("[data-kosmore-card-overlays] .quest");
    await expect(badge).toBeVisible();
    await tooltipButton().click();
    const popup = page.locator("#kosmore-root");
    await expect(popup.locator(".quest")).toBeVisible();
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    const overlays = options.locator("#card-overlays"), hover = options.locator("#hover-tooltip");
    for (const group of [overlays, hover])
      await expect(group.getByLabel("Disable in Tomes", { exact: true })).not.toBeChecked();
    await overlays.getByLabel("Disable in Tomes").check();
    await overlays.getByRole("button", { name: "Save", exact: true }).click();
    await expect(badge).toHaveCount(0);
    await expect(popup.locator(".quest")).toHaveCount(0);
    await expect(popup).toBeVisible();
    await hover.getByLabel("Disable in Tomes").check();
    await hover.getByRole("button", { name: "Save", exact: true }).click();
    await expect(popup).toHaveCount(0);
    await expect(tooltipButtonLayer()).toHaveCount(0);
    for (const path of ["/tomes", "/tomes/library", tome + "/edit"]) {
      await navigatePulsar(path);
      await expect(badge).toBeVisible();
      await expect(tooltipButton()).toBeVisible();
    }
    await navigatePulsar(tome + "/?page=2");
    await expect(badge).toHaveCount(0);
    await expect(tooltipButtonLayer()).toHaveCount(0);
    await options.reload();
    for (const group of [overlays, hover])
      await expect(group.getByLabel("Disable in Tomes")).toBeChecked();
    await overlays.getByLabel("Disable in Tomes").uncheck();
    await overlays.getByRole("button", { name: "Save", exact: true }).click();
    await expect(badge).toBeVisible();
    await expect(tooltipButtonLayer()).toHaveCount(0);
  } finally {
    await options.close();
    await fixture.evaluate(remove => remove());
  }
});

test("full art and user profile exclusions independently control card badges, hover and tooltip buttons", async () => {
  const questCard = await mockQuestCard();
  const options = await context.newPage();
  try {
    await pulsarSettings({ showQuestOverlay: true });
    await page.route("https://kosmora.io/u/batu", route => route.fulfill({
      contentType: "text/html",
      body: `<main><h1>Profile</h1><div class="pf-showcase">${face()}</div>
        <div class="album-preview">${face("42", "Northern Lights", "kc-rare kc-fa")}</div></main>`,
    }));
    await page.goto("https://kosmora.io/u/batu");
    const plain = page.locator(".pf-showcase"), art = page.locator(".album-preview");
    const badge = "[data-kosmore-card-overlays] .quest", button = "[data-kosmore-tooltip-buttons]";
    const popup = page.locator("#kosmore-root");
    await expect(plain.locator(badge)).toBeVisible();
    await expect(art.locator(badge)).toBeVisible();
    await art.locator(".kc-name").hover();
    await expect(popup.locator(".quest")).toBeVisible();
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    const overlays = options.locator("#card-overlays"), hover = options.locator("#hover-tooltip");
    for (const group of [overlays, hover]) {
      for (const name of ["Disable on Full Arts", "Disable on User Profiles"])
        await expect(group.getByLabel(name, { exact: true })).not.toBeChecked();
    }
    await overlays.getByLabel("Disable on Full Arts").check();
    await overlays.getByRole("button", { name: "Save", exact: true }).click();
    await expect(art.locator(badge)).toHaveCount(0);
    await expect(popup).toBeVisible();
    await expect(popup.locator(".quest")).toHaveCount(0);
    await expect(plain.locator(badge)).toBeVisible();
    await hover.getByLabel("Disable on Full Arts").check();
    await hover.getByRole("button", { name: "Save", exact: true }).click();
    await expect(popup).toHaveCount(0);
    await plain.locator(".kc-name").hover();
    await expect(popup.locator(".quest")).toBeVisible();
    await art.locator(".kc-name").hover();
    await expect(popup).toHaveCount(0);
    await hover.getByLabel("Use Overlay Button Instead of Hover").check();
    await hover.getByRole("button", { name: "Save", exact: true }).click();
    await expect(popup).toHaveCount(0);
    await expect(plain.locator(button)).toBeVisible();
    await expect(art.locator(button)).toHaveCount(0);
    await overlays.getByLabel("Disable on User Profiles").check();
    await overlays.getByRole("button", { name: "Save", exact: true }).click();
    await expect(plain.locator(badge)).toHaveCount(0);
    await expect(plain.locator(button)).toBeVisible();
    await hover.getByLabel("Disable on User Profiles").check();
    await hover.getByRole("button", { name: "Save", exact: true }).click();
    await expect(plain.locator(button)).toHaveCount(0);
    await navigatePulsar("/collection");
    await expect(plain.locator(badge)).toBeVisible();
    await expect(plain.locator(button)).toBeVisible();
    await expect(art.locator(badge)).toHaveCount(0);
    await expect(art.locator(button)).toHaveCount(0);
  } finally {
    await options.close();
    await questCard.evaluate(remove => remove());
  }
});

test("overlay button: setting defaults off, cancels drafts, saves independently, and follows the tooltip master", async () => {
  await page.goto("https://kosmora.io/collection");
  await expect(tooltipButtonLayer()).toHaveCount(0);
  const options = await context.newPage();
  try {
    await options.goto(
      `chrome-extension://${extensionId}/options.html#hover-tooltip`,
    );
    const group = options.locator("#hover-tooltip"),
      toggle = group.getByLabel("Use Overlay Button Instead of Hover", {
        exact: true,
      });
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await group
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await group.getByRole("button", { name: "Save", exact: true }).click();
    await expect(tooltipButton()).toBeVisible();
    await options.reload();
    await expect(toggle).toBeChecked();
    await group
      .getByRole("switch", { name: "Enable card hover tooltips", exact: true })
      .uncheck();
    await expect(tooltipButtonLayer()).toHaveCount(0);
    await expect(toggle).toBeDisabled();
    await group
      .getByRole("switch", { name: "Enable card hover tooltips", exact: true })
      .check();
    await expect(tooltipButton()).toBeVisible();
    await toggle.uncheck();
    await group.getByRole("button", { name: "Save", exact: true }).click();
    await expect(tooltipButtonLayer()).toHaveCount(0);
    await page.locator(".kc-article").hover();
    await expect(page.locator("#kosmore-root")).toBeVisible();
  } finally {
    await options.close();
  }
});

test("overlay button: hover and focus wait for a press, recap copies stay exact, and native controls remain independent", async () => {
  await enableTooltipButtons();
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await loadGameCopies(true);
  await expect(tooltipButton()).toHaveCount(2);
  await expect(tooltipButton().first()).toBeVisible();
  await page.locator(".ko-grid-open").nth(1).hover();
  await tooltipButton().nth(1).focus();
  await page.waitForTimeout(200);
  await expect(page.locator("#kosmore-root")).toHaveCount(0);
  await tooltipButton().nth(1).press("Enter");
  const popup = page.locator("#kosmore-root");
  await expect(popup).toContainText("Northern Lights");
  await expect(popup.getByRole("combobox", { name: "Owned copy" })).toHaveAttribute("data-copy-id", COPY_B);
  await page.mouse.move(1400, 950);
  await page.waitForTimeout(300);
  await expect(popup).toBeVisible();
  expect(await page.locator("body").getAttribute("data-opens")).toBe("0");
  await popup
    .getByRole("button", { name: "Close KosMore popup", exact: true })
    .click();
  await expect(tooltipButton().nth(1)).toBeFocused();
  await page.locator(".ko-grid-open").first().click();
  expect(await page.locator("body").getAttribute("data-opens")).toBe("1");
});

test("overlay button: pack summary labels stay below the card-corner button", async () => {
  await enableTooltipButtons();
  const phone = await context.newPage();
  try {
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await phone.addStyleTag({ content: ".ko-grid-open { z-index: 10 }" });
    const tile = phone.locator(".ko-grid > li").first();
    const button = tile.getByRole("button", {
      name: "Open card tooltip for Northern Lights",
    });
    const face = tile.locator(".kc-article");
    const expectCardCorner = async () => {
      await expect.poll(async () => {
        const card = (await face.boundingBox())!;
        const icon = (await button.boundingBox())!;
        return Math.max(
          Math.abs(icon.x + icon.width / 2 - (card.x + 8)),
          Math.abs(icon.y + icon.height / 2 - (card.y + card.height - 8)),
        );
      }).toBeLessThan(1);
    };
    await expect(button).toBeVisible();
    await expectCardCorner();
    await tile.locator(".new").evaluate((label) => {
      label.append(document.createElement("br"), "✦ NEW FOR EVERYONE ✦");
    });
    await face.evaluate((card) => (card.style.marginLeft = "9px"));
    await expectCardCorner();
    await button.click();
    await expect(phone.locator("#kosmore-root")).toContainText("Northern Lights");
    await expect(phone.locator("body")).toHaveAttribute("data-opens", "0");
  } finally {
    await phone.close();
  }
});

test("overlay button: touch opens a linked card without navigation, overlaps its corner, and dismisses on outside tap", async () => {
  await enableTooltipButtons();
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 844 });
  const touch = await context.newCDPSession(phone);
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const tap = async (target: Locator) => {
    const box = (await target.boundingBox())!;
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  };
  try {
    await phone.goto("https://kosmora.io/collection");
    // Keep the existing native card fully visible on this narrow fixture.
    await phone.locator("a").evaluate((e) => (e.style.margin = "16px"));
    const button = phone.locator("[data-kosmore-tooltip-buttons] button"),
      card = phone.locator(".kc-article");
    await expect(button).toBeVisible();
    const bounds = (await button.boundingBox())!,
      faceBounds = (await card.boundingBox())!;
    expect(
      Math.abs(bounds.x + bounds.width / 2 - (faceBounds.x + 8)),
    ).toBeLessThan(1);
    expect(
      Math.abs(
        bounds.y + bounds.height / 2 - (faceBounds.y + faceBounds.height - 8),
      ),
    ).toBeLessThan(1);
    expect(bounds.x).toBeLessThan(faceBounds.x);
    expect(bounds.y + bounds.height).toBeGreaterThan(
      faceBounds.y + faceBounds.height,
    );
    const img = button.locator("img");
    await expect(img).toHaveJSProperty("complete", true);
    expect(
      await img.evaluate((e) => (e as HTMLImageElement).naturalWidth),
    ).toBeGreaterThan(0);
    await mkdir("test-results/screenshots", { recursive: true });
    await phone.screenshot({
      path: "test-results/screenshots/tooltip-button-phone.png",
    });
    const covered = await button.evaluate(element => {
      const r = element.getBoundingClientRect();
      const cover = document.createElement("div");
      cover.style.cssText = "position:fixed;inset:0;z-index:2";
      document.body.append(cover);
      const above = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === cover;
      cover.remove();
      return above;
    });
    expect(covered).toBe(true);
    await tap(button);
    await expect(phone.locator("#kosmore-root")).toContainText(
      "Northern Lights",
    );
    expect(new URL(phone.url()).pathname).toBe("/collection");
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: 2, y: 2 }],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(phone.locator("#kosmore-root")).toHaveCount(0);
  } finally {
    await phone.close();
  }
});

test("overlay button: native multi-select and dialog pickers are not selected by tooltip presses", async () => {
  await enableTooltipButtons();
  await page.route("https://kosmora.io/collection", (route) =>
    route.fulfill({ contentType: "text/html", body: multiSelectFixture() }),
  );
  await page.goto("https://kosmora.io/collection");
  await expect(tooltipButton()).toBeVisible();
  await page.locator(".kc-link").first().dispatchEvent("pointerdown");
  await expect(page.locator(".pick-hit")).toHaveCount(2);
  await expect(tooltipButton()).toBeVisible();
  await tooltipButton().click();
  await expect(page.locator("#kosmore-root")).toContainText("Northern Lights");
  await expect(page.locator(".pick-hit").first()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator(".pick-hit").nth(1)).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await page.keyboard.press("Escape");
  sellMany = true;
  await page.goto("https://kosmora.io/market");
  await expect(tooltipButton()).toBeVisible();
  await tooltipButton().click();
  await expect(page.locator("#kosmore-root")).toContainText("Northern Lights");
  await expect(page.locator("dialog")).toBeVisible();
  await expect(page.locator(".pick-hit[aria-pressed=true]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog")).toBeVisible();
  await expect(tooltipButton()).toBeFocused();
  await page.unroute("https://kosmora.io/collection");
});

for (const surface of ["Collection", "What Goes"]) {
  test(`tooltip button scrolling prioritizes visible cards on ${surface}`, async () => {
    const fusion = surface === "What Goes";
    const url = "https://kosmora.io/" + (fusion ? "fusion" : "collection") + "?buttonTiming=1";
    await pulsarSettings({
      useOverlayButtonInsteadOfHover: !fusion, fusionReviewOverlayButton: fusion,
      cardOverlaysEnabled: false, fusionSettingsEnabled: true,
    });
    const cards = Array.from({ length: 360 }, (_, i) =>
      `<li>${face("42", "Card " + i)}</li>`).join("");
    const body = `<style>*{box-sizing:border-box}body,ul{margin:0;padding:0}
      dialog{padding:0;width:80vw} ul{display:grid;grid-template-columns:repeat(6,1fr);list-style:none}
      dialog ul{height:60vh;overflow:auto} li{height:${fusion ? 15 : 25}vh;padding:12px}
      article{position:relative;height:100%}.kc-img{width:12px;height:12px}</style>
      <dialog aria-label="What Goes"></dialog><template><ul data-testid="mf-list">${cards}</ul></template>`;
    await page.route(url, route => route.fulfill({ contentType: "text/html", body }));
    try {
      await page.goto(url);
      await expect(page.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
      const timing = await page.evaluate(async fusion => {
        const frame = () => new Promise<number>(requestAnimationFrame);
        const dialog = document.querySelector("dialog")!;
        const parent = fusion ? dialog : document.body;
        let previous = await frame();
        parent.append(document.querySelector("template")!.content.cloneNode(true));
        if (fusion) dialog.showModal();
        const grid = parent.querySelector("ul")!;
        grid.addEventListener("click", () => grid.dataset.nativeClick = "1");
        const scroller = fusion ? grid : document.scrollingElement!;
        const tiles = Array.from(grid.children);
        const intervals: number[] = [];
        const tick = async () => {
          const now = await frame();
          intervals.push(now - previous);
          previous = now;
        };
        async function measure(row: number) {
          const start = performance.now();
          scroller.scrollTop = tiles[0].clientHeight * row;
          const visible = tiles.slice(row * 6, (row + 4) * 6);
          for (let frames = 0; performance.now() - start < 5000; frames++) {
            if (visible.every(tile => {
              const host = tile.querySelector("[data-kosmore-tooltip-buttons]");
              const button = host?.shadowRoot?.querySelector("button");
              if (!button || button.hidden || button.disabled) return false;
              const rect = button.getBoundingClientRect();
              return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === host;
            })) return { frames, ms: Math.round(performance.now() - start) };
            await tick();
          }
          throw new Error("Visible tooltip buttons never became clickable at row " + row);
        }
        const opening = await measure(0);
        await tick();
        await tick();
        const scroll = await measure(1);
        const jump = await measure(48);
        const reverse = await measure(0);
        for (let i = 0; i < 18; i++) await tick();
        intervals.sort((a, b) => a - b);
        return { opening, scroll, jump, reverse, frameP95: intervals[Math.ceil(intervals.length * .95) - 1] };
      }, fusion);
      console.log(surface, "tooltip readiness", JSON.stringify(timing));
      if (!process.env.KOSMORE_TEST_BUNDLE) {
        expect(timing.scroll.frames).toBe(0);
        expect(timing.jump.frames).toBeLessThanOrEqual(2);
        expect(timing.reverse.frames).toBe(0);
      }
      await page.getByRole("button", { name: "Open card tooltip for Card 288", exact: true }).click();
      await expect(page.locator("#kosmore-root")).toHaveAttribute("aria-label", "KosMore · Card 288");
      await expect(page.locator("[data-native-click]")).toHaveCount(0);
    } finally {
      await page.unroute(url);
    }
  });
}

test("overlay button: follows replaced cards and scroll clipping without changing native layout", async () => {
  await enableTooltipButtons();
  await page.goto("https://kosmora.io/collection");
  await expect(tooltipButton()).toBeVisible();
  await page.locator("a").evaluate((e) => {
    const clip = document.createElement("div");
    clip.id = "clip";
    clip.style.cssText = "height:160px;overflow:auto;width:350px";
    e.before(clip);
    clip.append(e);
  });
  await expect(tooltipButton()).not.toBeInViewport();
  await page.locator("#clip").evaluate((e) => (e.scrollTop = e.scrollHeight));
  await expect(tooltipButton()).toBeVisible();
  await page
    .locator("a")
    .evaluate(
      (e, html) =>
        (e.outerHTML = `<a href="/card/46" style="display:block;width:270px;margin:30px">${html}</a>`),
      face("46", "Andromeda"),
    );
  await expect(tooltipButton()).toHaveCount(0);
  await expect(tooltipButton("Andromeda")).toBeVisible();
  await tooltipButton("Andromeda").click();
  await expect(page.locator("#kosmore-root")).toContainText("Andromeda");
  await page.locator("#clip > a").evaluate((e) => e.remove());
  await expect(tooltipButton("Andromeda")).toHaveCount(0);
  await expect(page.locator("#kosmore-root")).toHaveCount(0);
});

test("overlay button: pinned details change only on a press and reveal buttons never advance the pack", async () => {
  await enableTooltipButtons();
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await tooltipButton().first().click();
  const popup = page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await page.locator(".ko-grid-open").nth(3).hover();
  await page.waitForTimeout(200);
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await tooltipButton("Andromeda").click();
  await expect(popup.locator("h2")).toHaveText("Andromeda");
  await expect(popup).toHaveAttribute("data-pinned", "");
  await page.keyboard.press("Escape");
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}`);
  await tooltipButton().click();
  await expect(popup).toContainText("Northern Lights");
  await expect(page.locator("body")).toHaveAttribute("data-advances", "0");
  await page.keyboard.press("Escape");
  await page.locator(".ko-card").click();
  await expect(page.locator("body")).toHaveAttribute("data-advances", "1");
});

test("overlay button: stays attached through synchronous nested scrolling without waiting for a frame", async () => {
  await enableTooltipButtons();
  await page.goto("https://kosmora.io/collection");
  await expect(tooltipButton()).toBeVisible();
  await page.locator("a").evaluate((link) => {
    const scroller = document.createElement("div"),
      content = document.createElement("div");
    scroller.id = "glued-scroll";
    scroller.style.cssText = "width:450px;height:450px;overflow:auto";
    content.style.cssText =
      "box-sizing:border-box;width:900px;height:1600px;padding:120px;position:relative";
    link.before(scroller);
    scroller.append(content);
    content.append(link);
    link.style.margin = "0";
  });
  await expect(tooltipButton()).toBeVisible();
  await expect(
    page.locator("#glued-scroll [data-kosmore-tooltip-buttons]"),
  ).toHaveCount(1);
  const offsets = await page.evaluate(() => {
    const scroller = document.querySelector<HTMLElement>("#glued-scroll")!;
    const card = document.querySelector(".kc-article")!;
    const host = document.querySelector("[data-kosmore-tooltip-buttons]")!;
    const button = host.shadowRoot!.querySelector("button")!;
    const values = [];
    for (const amount of [0, 37, 80, 15, 55, 0]) {
      // All samples happen in one JS task, before any scroll/animation callback.
      scroller.scrollTop = amount;
      scroller.scrollLeft = amount / 2;
      const face = card.getBoundingClientRect(),
        rect = button.getBoundingClientRect();
      values.push({
        x: rect.left + rect.width / 2 - face.left,
        y: rect.top + rect.height / 2 - face.bottom,
      });
    }
    return values;
  });
  for (const offset of offsets) {
    expect(Math.abs(offset.x - 8)).toBeLessThan(1);
    expect(Math.abs(offset.y + 8)).toBeLessThan(1);
  }
});

test("overlay button: many-sale cards use the thumbnail corner and leave price and copy controls unchanged", async () => {
  await enableTooltipButtons();
  await page.goto("https://kosmora.io/market/sell/batch");
  const rows = page.locator(".bsell-row"),
    first = tooltipButton(),
    second = tooltipButton("Andromeda");
  await expect(tooltipButtonLayer()).toHaveCount(2);
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  await expect(
    rows.locator(".kc-article [data-kosmore-tooltip-buttons]"),
  ).toHaveCount(0);
  const box = (await rows.first().locator(".bsell-thumb").boundingBox())!,
    rect = (await first.boundingBox())!;
  expect(Math.abs(rect.x + rect.width / 2 - (box.x + 8))).toBeLessThan(1);
  expect(
    Math.abs(rect.y + rect.height / 2 - (box.y + box.height - 8)),
  ).toBeLessThan(1);
  await rows.first().locator(".bsell-name").hover();
  await page.waitForTimeout(200);
  await expect(page.locator("#kosmore-root")).toHaveCount(0);
  await first.click();
  await expect(page.locator("#kosmore-root")).toContainText("Northern Lights");
  await expect(page.locator("body")).toHaveAttribute("data-copy-clicks", "0");
  await expect(
    page.getByLabel("Starting price for Northern Lights", { exact: true }),
  ).toHaveValue("12.00");
  await page.keyboard.press("Escape");
  await second.click();
  await expect(page.locator("#kosmore-root")).toContainText("Andromeda");
  await page.keyboard.press("Escape");
  await mkdir("test-results/screenshots", { recursive: true });
  await page.screenshot({
    path: "test-results/screenshots/tooltip-buttons-many-sale.png",
  });
  await page
    .getByRole("button", {
      name: "Choose copy of Northern Lights",
      exact: true,
    })
    .click();
  await expect(page.locator("body")).toHaveAttribute("data-copy-clicks", "1");
  await page
    .getByRole("button", { name: "Remove Northern Lights", exact: true })
    .click();
  await expect(first).toHaveCount(0);
  await expect(second).toBeVisible();
});

test("outside dismissal: preference defaults off, cancels, saves and applies to an open game tab", async () => {
  await enableTooltipButtons();
  await page.goto("https://kosmora.io/collection");
  await tooltipButton().click();
  // The default preserves the existing click-through behavior.
  await page.locator('a[href="/card/42"]').click();
  await expect(page).toHaveURL("https://kosmora.io/card/42");
  const options = await context.newPage();
  try {
    await options.goto(
      `chrome-extension://${extensionId}/options.html#hover-tooltip`,
    );
    const group = options.locator("#hover-tooltip"),
      toggle = group.getByLabel("Outside Click Closes Tooltip Only", {
        exact: true,
      });
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await group
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await group.getByRole("button", { name: "Save", exact: true }).click();
    await expect(group.getByRole("status")).toContainText("Saved.");
    await options.reload();
    await expect(toggle).toBeChecked();
    await mkdir("test-results/screenshots", { recursive: true });
    await group.screenshot({
      path: "test-results/screenshots/outside-click-settings.png",
    });
    await page.goto("https://kosmora.io/collection");
    await tooltipButton().click();
    await expect(page.locator("#kosmore-root")).toBeVisible();
    await page.locator('a[href="/card/42"]').click();
    await expect(page.locator("#kosmore-root")).toHaveCount(0);
    await expect(page).toHaveURL("https://kosmora.io/collection");
    await page.locator('a[href="/card/42"]').click();
    await expect(page).toHaveURL("https://kosmora.io/card/42");
  } finally {
    await options.close();
  }
});

test("outside dismissal: hover tooltips consume a dismissal click while pinned tooltips retain native navigation", async () => {
  await worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": { ...settings, outsideClickClosesTooltipOnly: true },
    });
  });
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  await expect(page.locator("#kosmore-root")).toBeVisible();
  await page.locator('a[href="/card/42"]').click();
  await expect(page.locator("#kosmore-root")).toHaveCount(0);
  await expect(page).toHaveURL("https://kosmora.io/collection");
  await page.mouse.move(10, 10);
  await page.locator(".kc-article").hover();
  const popup = page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await page.locator('a[href="/card/42"]').click();
  await expect(page).toHaveURL("https://kosmora.io/card/42");
  await expect(popup).toHaveAttribute("data-pinned", "");
});

test("outside dismissal: moving to another card does not allow a quick dismissal click to activate it", async () => {
  await worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...settings,
        outsideClickClosesTooltipOnly: true,
        hoverDelayMs: 500,
      },
    });
  });
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await page.locator(".ko-grid-open").first().hover();
  await expect(page.locator("#kosmore-root")).toBeVisible();
  const other = page.locator(".ko-grid-open").nth(3);
  await other.hover();
  await page.locator("#kosmore-root").hover();
  await page.waitForTimeout(550);
  await expect(page.locator("#kosmore-root h2")).toHaveText("Northern Lights");
  await other.click();
  await expect(page.locator("#kosmore-root")).toHaveCount(0);
  await expect(page.locator("body")).toHaveAttribute("data-opens", "0");
  await other.click();
  await expect(page.locator("body")).toHaveAttribute("data-opens", "1");
});

test("outside dismissal: unpinned tooltips consume native multi-select presses and pinned ones permit them", async () => {
  await enableTooltipButtons();
  await worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": { ...settings, outsideClickClosesTooltipOnly: true },
    });
  });
  await page.route("https://kosmora.io/collection", (route) =>
    route.fulfill({ contentType: "text/html", body: multiSelectFixture() }),
  );
  try {
    await page.goto("https://kosmora.io/collection");
    await page.locator(".kc-link").first().dispatchEvent("pointerdown");
    await expect(page.locator(".pick-hit")).toHaveCount(2);
    await tooltipButton().click();
    await expect(page.locator("#kosmore-root")).toBeVisible();
    await page.evaluate(() => {
      document.body.dataset.outsideDowns = "0";
      document.addEventListener(
        "pointerdown",
        () => {
          document.body.dataset.outsideDowns = String(
            Number(document.body.dataset.outsideDowns) + 1,
          );
        },
        true,
      );
    });
    const pick = page.locator(".pick-hit").first();
    await pick.click();
    await expect(page.locator("#kosmore-root")).toHaveCount(0);
    await expect(pick).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("body")).toHaveAttribute(
      "data-outside-downs",
      "0",
    );
    await pick.click();
    await expect(pick).toHaveAttribute("aria-pressed", "false");
    await tooltipButton().click();
    const popup = page.locator("#kosmore-root");
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await pick.click();
    await expect(pick).toHaveAttribute("aria-pressed", "true");
    await expect(popup).toHaveAttribute("data-pinned", "");
  } finally {
    await page.unroute("https://kosmora.io/collection");
  }
});

test("outside dismissal: touch dismisses without following the underlying card link and the next tap works", async () => {
  await enableTooltipButtons();
  await worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...settings,
        outsideClickClosesTooltipOnly: true,
        popupHeight: 480,
      },
    });
  });
  const phone = await context.newPage();
  try {
    await phone.setViewportSize({ width: 390, height: 844 });
    const touch = await context.newCDPSession(phone);
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    const tap = async (x: number, y: number) => {
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    };
    await phone.goto("https://kosmora.io/collection");
    await phone.locator(".kc-img").evaluate((e) => (e.style.height = "550px"));
    const button = phone.locator("[data-kosmore-tooltip-buttons] button");
    await expect(button).toBeVisible();
    const trigger = (await button.boundingBox())!;
    await tap(trigger.x + trigger.width / 2, trigger.y + trigger.height / 2);
    const popup = phone.locator("#kosmore-root");
    await expect(popup).toBeVisible();
    const card = (await phone.locator(".kc-article").boundingBox())!,
      bounds = (await popup.boundingBox())!;
    const x = card.x + card.width / 2,
      y = card.y + card.height - 40;
    expect(y).toBeGreaterThan(bounds.y + bounds.height);
    await tap(x, y);
    await expect(popup).toHaveCount(0);
    await expect(phone).toHaveURL("https://kosmora.io/collection");
    await tap(x, y);
    await expect(phone).toHaveURL("https://kosmora.io/card/42");
  } finally {
    await phone.close();
  }
});

test("mobile friendly: subgroup contains all three opt-in settings and supports save, cancel, and the master switch", async () => {
  await page.goto("https://kosmora.io/collection");
  const options = await context.newPage();
  try {
    await options.goto(
      `chrome-extension://${extensionId}/options.html#hover-tooltip`,
    );
    const group = options.locator("#hover-tooltip"),
      mobile = group.getByRole("group", {
        name: "Mobile Friendly",
        exact: true,
      });
    await expect(mobile).toBeVisible();
    for (const label of [
      "Use Overlay Button Instead of Hover",
      "Outside Click Closes Tooltip Only",
      "Full Screen & Centered on Open",
    ])
      await expect(mobile.getByLabel(label, { exact: true })).not.toBeChecked();
    const full = mobile.getByLabel("Full Screen & Centered on Open", {
      exact: true,
    });
    await full.check();
    await expect(
      group.getByLabel("Tooltip width", { exact: true }),
    ).toBeDisabled();
    await expect(
      group.getByLabel("Tooltip height", { exact: true }),
    ).toBeDisabled();
    await group
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(full).not.toBeChecked();
    await expect(
      group.getByLabel("Tooltip width", { exact: true }),
    ).toBeEnabled();
    await mobile
      .getByLabel("Use Overlay Button Instead of Hover", { exact: true })
      .check();
    await mobile
      .getByLabel("Outside Click Closes Tooltip Only", { exact: true })
      .check();
    await full.check();
    await group.getByRole("button", { name: "Save", exact: true }).click();
    await expect(tooltipButton()).toBeVisible();
    await tooltipButton().click();
    await expect(page.locator("#kosmore-root")).toHaveAttribute(
      "data-full-screen",
      "",
    );
    const rect = (await page.locator("#kosmore-root").boundingBox())!;
    expect(rect.x).toBe(24);
    expect(rect.y).toBe(24);
    await options.reload();
    await expect(full).toBeChecked();
    await group
      .getByRole("switch", { name: "Enable card hover tooltips", exact: true })
      .uncheck();
    await expect(full).toBeDisabled();
    await expect(page.locator("#kosmore-root")).toHaveCount(0);
    await group
      .getByRole("switch", { name: "Enable card hover tooltips", exact: true })
      .check();
    await options.setViewportSize({ width: 390, height: 900 });
    await group.scrollIntoViewIfNeeded();
    await mkdir("test-results/screenshots", { recursive: true });
    await group.screenshot({
      path: "test-results/screenshots/mobile-friendly-settings-390.png",
    });
    expect(
      await options.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  } finally {
    await options.close();
  }
});

test("hover tooltip UI scale compensates for browser zoom and scales resize limits", async () => {
  await enableTooltipButtons();
  await pulsarSettings({ popupHeight: 600 });
  await page.goto("https://kosmora.io/collection");
  await tooltipButton().click();
  const popup = page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const control = popup.getByRole("button", { name: "Unpin popup" });
  const controlHeight = () => control.evaluate(el => el.getBoundingClientRect().height);
  const originalHeight = await controlHeight();
  const options = await context.newPage();
  const zoomGame = (zoom: number) => worker.evaluate(async factor => {
    const [tab] = await chrome.tabs.query({ url: "https://kosmora.io/collection" });
    await chrome.tabs.setZoom(tab.id!, factor);
  }, zoom);
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html#hover-tooltip`);
    const group = options.locator("#hover-tooltip");
    const scale = group.getByRole("spinbutton", { name: "UI Scale" });
    const lock = group.getByRole("switch", { name: "Lock to browser zoom" });
    const save = group.getByRole("button", { name: "Save", exact: true });
    await expect(scale).toHaveValue("100");
    const adjust = popup.getByRole("button", { name: "Adjust tooltip scale" });
    const gear = popup.getByRole("button", { name: "Settings", exact: true });
    const left = (await adjust.boundingBox())!, right = (await gear.boundingBox())!;
    expect(left.x).toBeLessThan(right.x);
    expect(left.y).toBeCloseTo(right.y, 0);
    expect(left.width).toBeCloseTo(right.width, 0);
    await adjust.click();
    const picker = popup.getByRole("dialog", { name: "Tooltip scale", exact: true });
    const slider = picker.getByRole("slider"), percent = picker.getByRole("spinbutton");
    await expect(slider).toBeFocused();
    await expect(percent).toHaveValue("100");
    await expect(picker.getByText("Tooltip scale", { exact: true })).toHaveCSS("font-size", "11px");
    await expect(percent).toHaveCSS("width", "32.5px");
    const fitsMaximum = await percent.evaluate((input: HTMLInputElement) => {
      const style = getComputedStyle(input);
      const canvas = document.createElement("canvas").getContext("2d")!;
      canvas.font = style.fontSize + " " + style.fontFamily;
      return canvas.measureText(input.max).width <= input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    });
    expect(fitsMaximum).toBe(true);
    await slider.press("ArrowRight");
    await expect(scale).toHaveValue("101");
    await expect(percent).toHaveValue("101");
    await percent.fill("20");
    await percent.press("Enter");
    await expect(scale).toHaveValue("20");
    await expect(popup).toHaveCSS("--popup-scale", "0.2");
    expect((await picker.boundingBox())!.width).toBeGreaterThan(180);
    await percent.fill("201");
    await percent.press("Tab");
    await expect(scale).toHaveValue("20");
    if (!(await picker.isVisible())) await adjust.click();
    await expect(percent).toHaveValue("20");
    await slider.press("Escape");
    await expect(picker).toBeHidden();
    await expect(popup).toBeVisible();
    await scale.fill("33");
    await save.click();
    const width = () => popup.evaluate(el => el.getBoundingClientRect().width);
    await expect.poll(width).toBeCloseTo(440 * 0.33, 0);
    await adjust.click();
    await expect(slider).toHaveValue("33");
    await adjust.click();
    await expect(picker).toBeHidden();
    await lock.check();
    await expect(scale).toBeEditable();
    await expect(scale).toHaveValue("33");
    await save.click();
    await zoomGame(3);
    await expect.poll(width).toBeCloseTo(440 * 0.11, 0);
    await scale.fill("75");
    await expect(group.getByText(/effective scale is 25%/)).toBeVisible();
    await save.click();
    await expect.poll(width).toBeCloseTo(440 * 0.25, 0);
    await expect.poll(async () => (await controlHeight()) * 3).toBeCloseTo(originalHeight * 0.75, 0);
    for (const [edge, key] of [["e", "ArrowLeft"], ["s", "ArrowUp"]]) {
      const handle = popup.getByLabel(`Resize popup ${edge} edge`, { exact: true });
      for (let step = 0; step < 3; step++) await handle.press(`Shift+${key}`);
    }
    await expect.poll(width).toBeCloseTo(160 * 0.25, 0);
    await expect.poll(() => popup.evaluate(el => el.getBoundingClientRect().height)).toBeCloseTo(120 * 0.25, 0);
    await zoomGame(1);
    await expect(scale).toHaveValue("75");
    await expect.poll(width).toBeCloseTo(160 * 0.75, 0);
    await options.reload();
    await expect(lock).toBeChecked();
    await lock.uncheck();
    await expect(scale).toBeEnabled();
    await expect(scale).toHaveValue("75");
  } finally {
    await zoomGame(1);
    await options.close();
  }
});

test("mobile friendly: full-screen fills and centers in the viewport on every open and resize without overwriting saved size", async () => {
  await enableTooltipButtons();
  await worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...settings,
        fullScreenCenteredOnOpen: true,
        outsideClickClosesTooltipOnly: true,
        popupWidth: 510,
        popupHeight: 700,
        popupPosition: { left: 180, top: 95 },
      },
    });
  });
  const popup = page.locator("#kosmore-root");
  for (const size of [
    { width: 390, height: 844 },
    { width: 844, height: 390 },
    { width: 1200, height: 900 },
  ]) {
    await page.setViewportSize(size);
    await page.goto("https://kosmora.io/collection");
    await tooltipButton().click();
    await expect(popup).toBeVisible();
    await expect
      .poll(async () => await popup.boundingBox())
      .toEqual({
        x: 24,
        y: 24,
        width: size.width - 48,
        height: size.height - 48,
      });
    await expect(
      popup.getByRole("button", { name: "Close KosMore popup", exact: true }),
    ).toBeVisible();
    await expect(popup.locator(".resize-handle:visible")).toHaveCount(0);
    await popup.getByRole("tab", { name: "Notes", exact: true }).click();
    await expect(popup.getByLabel("Card notes", { exact: true })).toBeVisible();
    await page.mouse.click(12, 12);
    await expect(popup).toHaveCount(0);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("https://kosmora.io/collection");
  await tooltipButton().click();
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 500 });
  await expect
    .poll(async () => await popup.boundingBox())
    .toEqual({ x: 24, y: 24, width: 342, height: 452 });
  await page.mouse.click(12, 12);
  await expect(popup).toBeVisible();
  const stored = await worker.evaluate(
    async () =>
      (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"],
  );
  expect(stored).toMatchObject({
    popupWidth: 510,
    popupHeight: 700,
    popupPosition: { left: 180, top: 95 },
  });
  await popup.getByRole("button", { name: "Unpin popup", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(async () => await popup.boundingBox())
    .toEqual({ x: 24, y: 24, width: 342, height: 796 });
  const viewportSession = await context.newCDPSession(page);
  await viewportSession.send("Emulation.setPageScaleFactor", {
    pageScaleFactor: 1.25,
  });
  await expect
    .poll(() => page.evaluate(() => visualViewport!.width))
    .toBeLessThan(390);
  await expect
    .poll(async () => {
      const viewport = await page.evaluate(() => ({
        width: visualViewport!.width,
        height: visualViewport!.height,
        left: visualViewport!.offsetLeft,
        top: visualViewport!.offsetTop,
      }));
      const bounds = (await popup.boundingBox())!;
      return Math.max(
        Math.abs(bounds.x - viewport.left - 24),
        Math.abs(bounds.y - viewport.top - 24),
        Math.abs(bounds.width - viewport.width + 48),
        Math.abs(bounds.height - viewport.height + 48),
      );
    })
    .toBeLessThan(1);
  await viewportSession.send("Emulation.setPageScaleFactor", {
    pageScaleFactor: 1,
  });
  await viewportSession.detach();
  await expect
    .poll(async () => await popup.boundingBox())
    .toEqual({ x: 24, y: 24, width: 342, height: 796 });
  await mkdir("test-results/screenshots", { recursive: true });
  await page.screenshot({
    path: "test-results/screenshots/full-screen-tooltip-phone.png",
  });
  await worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": { ...settings, fullScreenCenteredOnOpen: false },
    });
  });
  await expect(popup).not.toHaveAttribute("data-full-screen", "");
  expect((await popup.boundingBox())!.height).toBeCloseTo(700, 1);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.keyboard.press("Escape");
});

test("mobile friendly: full-screen hover tooltips close from the buffer even without the click-only preference", async () => {
  await worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": { ...settings, fullScreenCenteredOnOpen: true },
    });
  });
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  const popup = page.locator("#kosmore-root");
  await expect(popup).toHaveAttribute("data-full-screen", "");
  await page.mouse.click(12, 12);
  await expect(popup).toHaveCount(0);
});

async function cacheMembership(contains: boolean, ageMs = 0) {
  await worker.evaluate(async ({ id, contains, ageMs }) => {
    await chrome.storage.local.set({
      "kosmore.albumMembership.fixtureplayer": { "42": { [id]: { contains, confirmedAt: Date.now() - ageMs } } },
    });
  }, { id: ALBUM_A, contains, ageMs });
}

test("open pinned albums age locally and share duplicate, added and removed membership across tabs", async () => {
  const other = await context.newPage();
  const membershipReads: string[] = [];
  const count = (req: import("@playwright/test").Request) => {
    const url = new URL(req.url());
    if (url.pathname === "/api/albums" && url.searchParams.has("contains")) membershipReads.push(url.href);
  };
  context.on("request", count);
  try {
    await cacheMembership(false, 310_000);
    await pulsarSettings({ closeTooltipWhenAddedToAlbum: true });
    for (const tab of [page, other]) {
      await tab.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
      await tab.locator(".ko-grid-open").first().hover();
      const tile = tab.locator(".album-add").first();
      await expect(tile).toContainText("Last known: not added");
      await expect(tile).toBeEnabled();
      await expect(tile).toHaveAccessibleDescription("Unverified. Based on last-known album membership.");
      await expect(tile.locator("time")).toHaveCount(0);
      await expect(tile).toHaveAttribute("title", "Space & discovery. Unverified. Based on last-known album membership.");
    }
    const tile = other.locator(".album-add").first();
    membership = true;
    await tile.click();
    await expect(other.locator(".album-status")).toHaveText("Already added.");
    await expect(page.locator(".album-add").first()).toBeDisabled();
    expect(writeRequests).toBe(1);
    expect(membershipReads).toHaveLength(0);

    // Replicate evidence near each boundary while both popups remain open.
    await cacheMembership(true, 298_500);
    await expect(tile).toBeDisabled();
    await expect(tile).toContainText("Last known: already added");
    await expect(tile).toBeEnabled();
    await expect(other.locator(".album-remove")).toBeEnabled();
    await expect(other.locator(".album-remove")).toHaveAccessibleDescription(/Unverified/);
    expect(await tile.locator("small").evaluate(el => getComputedStyle(el).opacity)).toBe("0.72");
    expect(await tile.evaluate(el => getComputedStyle(el).opacity)).toBe("1");
    expect(await other.locator(".album-remove").evaluate(el => getComputedStyle(el).opacity)).toBe("1");
    await cacheMembership(false, 86_700_000 - 1500);
    await expect(tile).toContainText("Last known: not added");
    await expect(tile.locator("small")).toHaveCount(0);
    await expect(tile).toBeEnabled();
    await expect(tile).not.toHaveAttribute("aria-description");
    await expect(tile.locator("time")).toHaveCount(0);
    expect(membershipReads).toHaveLength(0);

    await cacheMembership(true, 310_000);
    membership = false;
    await other.locator(".album-remove").click();
    await expect(other.locator(".album-remove")).toHaveCount(0);
    await expect(page.locator(".album-remove")).toHaveCount(0);
    expect(membershipReads).toHaveLength(1);
    expect(writeRequests).toBe(1);
    await cacheMembership(true, 310_000);
    await expect(tile).toContainText("Last known: already added");
    await tile.click();
    await expect(other.locator("#kosmore-root")).toHaveCount(0);
    await expect(page.locator(".album-add").first()).toBeDisabled();
    expect(membershipReads).toHaveLength(1);
    expect(writeRequests).toBe(2);
  } finally {
    context.off("request", count);
    await other.close();
  }
});

test("two tabs share a pending album list and serialize competing adds for the same subject", async () => {
  const other = await context.newPage();
  let releaseList!: () => void, releasePost!: () => void;
  const list = new Promise<void>(done => { releaseList = done; });
  const post = new Promise<void>(done => { releasePost = done; });
  let lists = 0, posts = 0;
  const catalog = async (route: Route) => {
    lists++;
    await list;
    await route.fulfill({ json: albums() });
  };
  const add = async (route: Route) => {
    posts++;
    await post;
    await route.fulfill({ json: { added: 1 } });
  };
  await context.route("**/api/albums", catalog);
  await context.route(`**/api/albums/${ALBUM_A}/items`, add);
  try {
    for (const tab of [page, other]) {
      await tab.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
      await tab.locator(".ko-grid-open").first().hover();
      await expect(tab.locator(".pinned-albums")).toContainText("Loading your albums");
    }
    releaseList();
    const first = page.locator(".album-add").first(), second = other.locator(".album-add").first();
    await expect(first).toBeEnabled();
    await expect(second).toBeEnabled();
    expect(lists).toBe(1);
    await first.evaluate(el => (el as HTMLButtonElement).click());
    await expect.poll(() => posts).toBe(1);
    await second.click();
    await expect(other.locator(".album-status.error")).toContainText("already in progress");
    releasePost();
    await expect(first).toBeDisabled();
    await expect(second).toBeDisabled();
    expect(posts).toBe(1);
  } finally {
    releaseList();
    releasePost();
    await context.unroute("**/api/albums", catalog);
    await context.unroute(`**/api/albums/${ALBUM_A}/items`, add);
    await other.close();
  }
});

test("album picker orders copies by acquisition and uses the newest available copy on first Add", async () => {
  await pulsarSettings({ hoverTooltipHotkeys: shortcutBindings({ refresh: "KeyR" }) });
  const escrow = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const undated = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const inventory = [
    { id: undated, state: "available", acquired_at: "unknown", inAlbum: true },
    { id: COPY_A, state: "available", acquired_at: "2026-10-01", fullArt: "art" },
    { id: escrow, state: "escrow", acquired_at: "2026-12-01" },
    { id: COPY_B, state: "available", acquired_at: "2026-11-01", veil: true, numberOne: true },
  ];
  await page.route("**/api/collection/42", route => route.fulfill({
    json: { ...card(), copies: inventory.map(copy => ({ ...card().copies[0], ...copy })) },
  }));
  await pulsarSettings({ popupWidth: 320 });
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  const popup = page.locator("#kosmore-root");
  const picker = popup.getByRole("combobox", { name: "Owned copy" });
  const added = page.waitForRequest(req => req.method() === "POST" && req.url().endsWith("/items"));
  await popup.locator(".album-add").first().click();
  expect((await added).postDataJSON().copyId).toBe(COPY_B);
  await expect(picker).toHaveAttribute("data-copy-id", COPY_B);
  const requests: string[] = [];
  const count = (r: import("@playwright/test").Request) => {
    if (/\/api\/(albums|collection)/.test(r.url())) requests.push(r.url());
  };
  page.on("request", count);
  try {
    await picker.press("ArrowDown");
    const rows = popup.getByRole("option");
    expect(await rows.evaluateAll(items => items.map(el => el.getAttribute("data-copy-id")))).toEqual([escrow, COPY_B, COPY_A, undated]);
    await expect(rows.nth(0).getByText("Escrow", { exact: true })).toBeVisible();
    await expect(rows.nth(0).getByText("Standard", { exact: true })).toBeVisible();
    await expect(rows.nth(1).getByText("Shiny", { exact: true })).toBeVisible();
    await expect(rows.nth(1)).toContainText("#1");
    await expect(rows.nth(2).getByText("Full art", { exact: true })).toBeVisible();
    await expect(rows.nth(3).getByTitle("Locked in an album or tome")).toHaveText("Locked");
    for (const control of [picker, ...await rows.all()]) {
      const layout = await control.evaluate(element => {
        const id = element.querySelector(".copy-id")!;
        const text = document.createRange();
        text.selectNodeContents(id);
        const suffix = id.getBoundingClientRect();
        const bounds = element.getBoundingClientRect();
        return {
          offset: Math.abs((suffix.left + suffix.right - bounds.left - bounds.right) / 2),
          extraWidth: Math.abs(suffix.width - text.getBoundingClientRect().width),
          clippedLabels: [...element.querySelectorAll(".copy-symbol > span")]
            .filter(label => label.scrollWidth > label.clientWidth).map(label => label.textContent),
        };
      });
      expect(layout.offset).toBeLessThan(1);
      expect(layout.extraWidth).toBeLessThan(1);
      expect(layout.clippedLabels).toEqual([]);
    }
    for (const copyRow of [rows.nth(1), picker]) {
      await expect(copyRow.locator(".copy-id")).toHaveText("bbbbbbbbbbbb");
      await expect(copyRow.locator(".copy-id")).toHaveCSS("font-weight", "700");
      await expect(copyRow.locator(".copy-id")).toHaveCSS("color", "rgb(255, 220, 102)");
      await expect(copyRow).not.toContainText(COPY_B);
      await expect(copyRow).not.toContainText("Northern Lights");
      await expect(copyRow.locator(".copy-row > :first-child")).toHaveText("Shiny#1");
      await expect(copyRow.locator(".copy-row > :last-child")).toHaveText("Available");
      expect(await copyRow.locator(".copy-row").evaluate(row => {
        const status = row.lastElementChild!;
        const label = status.querySelector("span")!.getBoundingClientRect();
        const icon = status.querySelector("svg")!.getBoundingClientRect();
        const bounds = [...row.querySelectorAll("strong, small, .copy-symbol > span, .copy-first")]
          .map(el => el.getBoundingClientRect());
        return label.right <= icon.left && row.scrollWidth <= row.clientWidth + 1 &&
          Math.max(...bounds.map(rect => rect.top)) < Math.min(...bounds.map(rect => rect.bottom));
      })).toBe(true);
    }
    await picker.press("Escape");
    await expect(picker).toBeFocused();
    await expect(picker).toHaveAttribute("aria-expanded", "false");
    await picker.press("ArrowDown");
    await picker.press("ArrowDown");
    await picker.press("Enter");
    await expect(picker).toHaveAttribute("data-copy-id", COPY_A);
    expect(requests).toEqual([]);
    await refreshTooltip(popup);
    await expect(picker).toHaveAttribute("data-copy-id", COPY_A);
    // A native detail response rebuilds the open tooltip for the same card.
    const original = await popup.elementHandle();
    await page.evaluate(() => fetch("/api/collection/42").then(response => response.json()));
    await expect.poll(() => original!.evaluate(el => el.isConnected)).toBe(false);
    await expect(picker).toHaveAttribute("data-copy-id", COPY_A);
  } finally {
    page.off("request", count);
    await page.unroute("**/api/collection/42");
  }
});

test("album binder confirms only its displayed members across tabs without membership lookups", async () => {
  const url = "https://kosmora.io/albums/" + ALBUM_A;
  const item = (id: string) => `<li><a href="/card/${id}">${face(id)}</a></li>`;
  const other = await context.newPage();
  const lookups: string[] = [];
  const count = (r: import("@playwright/test").Request) => {
    if (r.url().includes("/api/albums?contains=")) lookups.push(r.url());
  };
  context.on("request", count);
  const facts = () => worker.evaluate(async () =>
    (await chrome.storage.local.get("kosmore.albumMembership.fixtureplayer"))["kosmore.albumMembership.fixtureplayer"] as Record<string, Record<string, {contains: boolean; confirmedAt: number}>>);
  await page.route(url, route => route.fulfill({ contentType: "text/html", body:
    `<main><header class="alb-hero"><button data-testid="album-profile">Show on profile</button></header>
    <ul class="binder-grid col-grid-select">${item("42")}</ul>
    <dialog><ul class="pick-grid">${item("91")}</ul></dialog><aside>${item("92")}</aside></main>` }));
  try {
    await page.goto(url);
    await expect.poll(async () => (await facts())?.["42"]?.[ALBUM_A]?.contains).toBe(true);
    const first = await facts();
    expect(first["91"]).toBeUndefined();
    expect(first["92"]).toBeUndefined();
    expect(first["42"][ALBUM_B]).toBeUndefined();
    await page.locator(".binder-grid .kc-article").hover();
    await expect(page.getByRole("button", { name: "Remove from Space & discovery" })).toBeVisible();
    await other.goto("https://kosmora.io/collection");
    await other.locator(".kc-article").hover();
    await expect(other.getByRole("button", { name: "Remove from Space & discovery" })).toBeVisible();
    await page.locator(".binder-grid").evaluate((grid, html) => grid.insertAdjacentHTML("beforeend", html), item("43"));
    await expect.poll(async () => (await facts())?.["43"]?.[ALBUM_A]?.contains).toBe(true);
    expect((await facts())["42"]).toEqual(first["42"]);
    expect(lookups).toEqual([]);
    membership = true;
    await other.getByRole("button", { name: "Remove from Space & discovery" }).click();
    await expect.poll(async () => (await facts())?.["42"]?.[ALBUM_A]?.contains).toBe(false);
    await page.locator(".binder-grid").evaluate((grid, html) => { grid.innerHTML = html; }, item("42") + item("44"));
    await expect.poll(async () => (await facts())?.["44"]?.[ALBUM_A]?.contains).toBe(true);
    expect((await facts())["42"][ALBUM_A].contains).toBe(false);
    expect((await facts())["43"][ALBUM_A].contains).toBe(true);
    const priorB = (await facts())["42"][ALBUM_B];
    // During client-side navigation the old binder can remain on screen briefly.
    await page.evaluate(id => history.pushState({}, "", "/albums/" + id), ALBUM_B);
    await page.locator(".binder-grid").evaluate((grid, html) => {
      const replacement = grid.cloneNode(false) as Element;
      replacement.innerHTML = html;
      grid.replaceWith(replacement);
    }, item("45"));
    await expect.poll(async () => (await facts())?.["45"]?.[ALBUM_B]?.contains).toBe(true);
    expect((await facts())["42"][ALBUM_B]).toEqual(priorB);
    await page.route("**/api/albums/" + ALBUM_B, route => route.fulfill({ json: {
      id: ALBUM_B, items: [{ card: { subjectId: "46" } }],
    } }));
    await page.evaluate(id => fetch("/api/albums/" + id).then(r => r.json()), ALBUM_B);
    await expect.poll(async () => (await facts())?.["46"]?.[ALBUM_B]?.contains).toBe(true);

    account = "OtherPlayer";
    await page.evaluate(() => fetch("/api/me").then(r => r.json()));
    const owners = () => worker.evaluate(async () => (await chrome.storage.local.get("kosmore.gameAccountHint"))["kosmore.gameAccountHint"]);
    await expect.poll(owners).toBe("otherplayer");
    await page.locator(".binder-grid").evaluate((grid, html) => {
      const replacement = grid.cloneNode(false) as Element;
      replacement.innerHTML = html;
      grid.replaceWith(replacement);
    }, item("47"));
    const otherFacts = () => worker.evaluate(async () =>
      (await chrome.storage.local.get("kosmore.albumMembership.otherplayer"))["kosmore.albumMembership.otherplayer"] as Record<string, Record<string, {contains: boolean}>>);
    await expect.poll(async () => (await otherFacts())?.["47"]?.[ALBUM_B]?.contains).toBe(true);
    expect((await otherFacts())["45"]).toBeUndefined();
    expect((await facts())["47"]).toBeUndefined();
  } finally {
    context.off("request", count);
    await page.unroute("**/api/albums/" + ALBUM_B);
    await other.close();
    await page.unroute(url);
  }
});

test("recap overlay resolves repeated subjects to their exact copies and adds to an album above 2,000 cards on an explicit click", async () => {
  albumItems = 2100;
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await loadGameCopies(true);
  await page.locator(".ko-grid-open").nth(1).hover();
  const popup = page.locator("#kosmore-root");
  await expect(popup).toBeVisible();
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
  expect(writeRequests).toBe(0);
  const added = page.waitForRequest(
    (req) =>
      req.method() === "POST" &&
      new URL(req.url()).pathname === `/api/albums/${ALBUM_A}/items`,
  );
  await popup
    .getByRole("button", { name: "Space & discovery", exact: true })
    .click();
  expect((await added).postDataJSON()).toEqual({
    subjectIds: ["42"],
    copyId: COPY_B,
  });
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
  await popup.getByRole("combobox", { name: "Owned copy" }).click();
  await expect(popup.locator('[role="option"]').first()).toHaveAttribute("data-copy-id", COPY_A);
  await popup.getByRole("combobox", { name: "Owned copy" }).press("Escape");
  await expect(
    popup.getByRole("button", { name: /Space & discovery.*Already added/ }),
  ).toBeDisabled();
  expect(writeRequests).toBe(1);
  await expect(page.locator("body")).toHaveAttribute("data-opens", "0");
  await expect(page.locator("body")).toHaveAttribute("data-advances", "0");
  await mkdir("test-results/screenshots", { recursive: true });
  await page.screenshot({ path: "test-results/screenshots/recap.png" });
});
test("a second recap tab displays the observed opening slot without rereading the opening or ownership", async () => {
  await page.goto("https://kosmora.io/collection");
  await verifyGameAccount(page);
  await page.route("**/api/collection/42", route => route.fulfill({ json: {
    ...card(), copies: [COPY_A, COPY_B].map(id => ({ ...card().copies[0], id })) } }));
  await page.evaluate(async id => {
    await (await fetch("/api/collection/42")).json();
    await (await fetch("/api/openings/" + id)).json();
  }, OPENING);
  const other = await context.newPage();
  try {
    const reads: string[] = [];
    other.on("request", r => { const path = new URL(r.url()).pathname;
      if (path.startsWith("/api/openings/") || path.startsWith("/api/collection/")) reads.push(path); });
    await other.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await verifyGameAccount(other);
    await other.locator(".ko-grid-open").nth(1).hover();
    await expect(other.locator("#kosmore-root").getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
    expect(reads).toEqual([]);
  } finally { await other.close(); }
});
test("a recap without a cached opening adds the first available copy with the existing ownership check", async () => {
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await page.locator(".ko-grid-open").nth(1).hover();
  const popup = page.locator("#kosmore-root");
  const add = popup.locator(".album-add").first();
  await expect(add).toBeEnabled();
  const copyReads: string[] = [];
  const count = (req: PlaywrightRequest) => {
    const path = new URL(req.url()).pathname;
    if (path.startsWith("/api/openings/") || path.startsWith("/api/collection/")) copyReads.push(path);
  };
  page.on("request", count);
  try {
    const posted = page.waitForRequest(req => req.method() === "POST" && req.url().endsWith(`/api/albums/${ALBUM_A}/items`));
    await add.click();
    expect((await posted).postDataJSON()).toEqual({ subjectIds: ["42"], copyId: COPY_A });
    await expect(popup.locator(".album-status")).toHaveText("Added to album.");
    await expect(popup.getByLabel("Owned copy")).toHaveAttribute("aria-expanded", "false");
    expect(copyReads).toEqual(["/api/collection/42"]);
    expect(writeRequests).toBe(1);
    await chooseCopy(popup, COPY_B);
    await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
    await popup.getByRole("button", { name: "Remove from Space & discovery" }).click();
    await expect(add).toBeEnabled();
    const override = page.waitForRequest(req => req.method() === "POST" && req.url().endsWith(`/api/albums/${ALBUM_A}/items`));
    await add.click();
    expect((await override).postDataJSON()).toEqual({ subjectIds: ["42"], copyId: COPY_B });
  } finally { page.off("request", count); }
});
test("already-added albums show a small red removal action on the right and refresh without closing", async () => {
  membership = true;
  await cacheMembership(true);
  await worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...saved,
        closeTooltipWhenAddedToAlbum: true,
        applyCloseBehaviorToPinnedTooltips: true,
      },
    });
  });
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await page.locator(".ko-grid-open").first().hover();
  const popup = page.locator("#kosmore-root"),
    remove = popup.getByRole("button", {
      name: "Remove from Space & discovery",
      exact: true,
    });
  await expect(remove).toBeEnabled();
  await expect(
    popup.getByRole("button", { name: /Space & discovery.*Already added/ }),
  ).toBeDisabled();
  await expect(
    popup.getByRole("button", { name: "Remove from Favourites", exact: true }),
  ).toHaveCount(0);
  await expect(popup.locator("button button")).toHaveCount(0);
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await page.mouse.move(10, 10);
  await mkdir("test-results/screenshots", { recursive: true });
  for (const width of [440, 320]) {
    await worker.evaluate(async (popupWidth) => {
      const saved = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as object;
      await chrome.storage.local.set({
        "kosmore.settings": { ...saved, popupWidth },
      });
    }, width);
    await expect
      .poll(async () => (await popup.boundingBox())?.width)
      .toBe(width);
    await expect(popup.locator(".subtitle")).toContainText("No. 42");
    await expect(popup.locator(".footer")).toHaveCSS("padding-bottom", "3px");
    await expect(popup.locator(".footer")).toHaveCSS("row-gap", "3px");
    const icon = (await remove.boundingBox())!,
      tile = (await remove.locator("..").boundingBox())!;
    expect(tile.x + tile.width - (icon.x + icon.width)).toBeLessThanOrEqual(8);
    expect(icon.width).toBeLessThanOrEqual(26);
    expect(await remove.evaluate((el) => getComputedStyle(el).color)).toBe(
      "rgb(241, 118, 131)",
    );
    const layout = await popup.evaluate((host) => {
      const root = host.shadowRoot!;
      const rect = (selector: string) =>
        root.querySelector(selector)!.getBoundingClientRect();
      const album = rect(".album-add"),
        metric = rect(".metric"),
        footer = rect(".footer"),
        sell = rect(".sell-button"),
        gift = rect('[aria-label="Gift card"]'),
        settings = rect(".settings-button"),
        brand = rect(".footer .brand"),
        status = rect(".album-add small"),
        trash = rect(".album-remove");
      const buttons = [...root.querySelectorAll(".copy-actions button")];
      const style = getComputedStyle(root.querySelector(".footer")!);
      const gearStyle = getComputedStyle(
        root.querySelector(".settings-button")!,
      );
      return {
        gridOffset: Math.abs(album.left - metric.left),
        columnDifference: Math.abs(album.width - metric.width),
        actionCenterOffset: Math.abs(
          (sell.left + gift.right) / 2 - (footer.left + footer.right) / 2,
        ),
        settingsOffset: Math.abs(
          footer.right - settings.right - parseFloat(style.paddingRight),
        ),
        settingsRowOffset: Math.abs(
          (settings.top + settings.bottom) / 2 - (brand.top + brand.bottom) / 2,
        ),
        gearBackground: gearStyle.backgroundColor,
        gearBorder: gearStyle.borderTopWidth,
        brandOffset: Math.abs(
          brand.left + brand.width / 2 - footer.left - footer.width / 2,
        ),
        buttonOrder: buttons.map((button) => button.textContent),
        iconWidths: buttons.map(
          (button) =>
            button.querySelector("svg")?.getBoundingClientRect().width,
        ),
        brandBelowButtons: buttons.every(
          (button) => button.getBoundingClientRect().bottom < brand.top,
        ),
        singleButtonRow: buttons.every(
          (button) =>
            Math.abs(button.getBoundingClientRect().top - sell.top) < 1,
        ),
        statusOffset: Math.abs(
          status.top + status.height / 2 - trash.top - trash.height / 2,
        ),
        footerBelowBody: footer.top >= rect(".body").bottom - 1,
        divider: getComputedStyle(root.querySelector(".pinned-albums")!)
          .borderBottom,
        footerDivider: getComputedStyle(root.querySelector(".footer")!)
          .borderTop,
        titleAlign: getComputedStyle(root.querySelector(".album-name")!)
          .textAlign,
        statusAlign: getComputedStyle(root.querySelector(".album-add small")!)
          .textAlign,
      };
    });
    expect(layout.gridOffset).toBeLessThan(1);
    expect(layout.columnDifference).toBeLessThan(1);
    expect(layout.actionCenterOffset).toBeLessThan(1);
    expect(layout.settingsOffset).toBeLessThan(1);
    expect(layout.settingsRowOffset).toBeLessThan(1);
    expect(layout.gearBackground).toBe("rgba(0, 0, 0, 0)");
    expect(layout.gearBorder).toBe("0px");
    expect(layout.brandOffset).toBeLessThan(1);
    expect(layout.buttonOrder).toEqual(["Sell", "Trade", "Gift"]);
    expect(layout.iconWidths).toEqual([20, 20, 20]);
    expect(layout.brandBelowButtons).toBe(true);
    expect(layout.singleButtonRow).toBe(true);
    expect(layout.statusOffset).toBeLessThan(1);
    expect(layout.footerBelowBody).toBe(true);
    expect(layout.divider).toBe(layout.footerDivider);
    expect(layout.titleAlign).toBe("center");
    expect(layout.statusAlign).toBe("left");
    await popup.screenshot({
      path: `test-results/screenshots/album-removal-${width}.png`,
    });
  }
  await remove.click();
  await expect(remove).toHaveCount(0);
  await expect(popup.locator(".album-status")).toHaveText(
    "Removed from album.",
  );
  await expect(popup).toHaveAttribute("data-pinned", "");
  await expect(
    popup.getByRole("button", { name: "Space & discovery", exact: true }),
  ).toBeEnabled();
  expect(writeRequests).toBe(1);
  await expect(page.locator("body")).toHaveAttribute("data-opens", "0");
  await popup
    .getByRole("button", { name: "Space & discovery", exact: true })
    .click();
  await expect(popup).toHaveCount(0);
  expect(writeRequests).toBe(2);
});
test("album removal keeps the default owned copy selected", async () => {
  membership = true;
  await cacheMembership(true);
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  const popup = page.locator("#kosmore-root");
  await expect(popup.locator(".album-remove")).toBeEnabled();
  await page.evaluate(() => fetch("/api/collection/42"));
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_A);
  await popup
    .getByRole("button", { name: "Remove from Space & discovery", exact: true })
    .click();
  await expect(popup.locator(".album-status")).toHaveText(
    "Removed from album.",
  );
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_A);
  await expect(
    popup.getByRole("button", { name: "Space & discovery", exact: true }),
  ).toBeEnabled();
  expect(writeRequests).toBe(1);
});
test("a recap album hotkey skips an unavailable copy without opening the picker", async () => {
  await pulsarSettings({ pinnedAlbumHotkeys: { fixtureplayer: {
    [ALBUM_A]: { code: "KeyJ", ctrl: false, alt: false, shift: false, meta: false },
  } } });
  const first = card().copies[0];
  await page.route("**/api/collection/42", route => route.fulfill({ json: {
    ...card(), copies: [{ ...first, state: "escrow" }, { ...first, id: COPY_B }],
  } }));
  try {
    await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await page.locator(".ko-grid-open").nth(1).hover();
    const popup = page.locator("#kosmore-root");
    await expect(popup.locator(".album-add").first()).toBeEnabled();
    const posted = page.waitForRequest(req => req.method() === "POST" &&
      new URL(req.url()).pathname === `/api/albums/${ALBUM_A}/items`);
    await page.keyboard.press("j");
    expect((await posted).postDataJSON()).toEqual({ subjectIds: ["42"], copyId: COPY_B });
    await expect(popup.getByLabel("Owned copy")).toHaveAttribute("aria-expanded", "false");
    expect(writeRequests).toBe(1);
  } finally { await page.unroute("**/api/collection/42"); }
});
test("opening the copy selector selects the only owned copy", async () => {
  await page.route("**/api/collection/42", route => route.fulfill({
    json: { ...card(), copies: [{ ...card().copies[0], id: COPY_A }] },
  }));
  try {
    await page.goto("https://kosmora.io/collection");
    await page.locator(".kc-article").hover();
    const popup = page.locator("#kosmore-root");
    const picker = popup.getByRole("combobox", { name: "Owned copy" });
    await picker.click();
    await expect(picker).toHaveAttribute("data-copy-id", COPY_A);
    await expect(popup.getByRole("option")).toHaveCount(1);
    await expect(popup.getByRole("option")).toHaveAttribute("aria-selected", "true");
    expect(writeRequests).toBe(0);
  } finally {
    await page.unroute("**/api/collection/42");
  }
});
test("pending removal disables album actions, failure stays visible, and keyboard retry removes membership", async () => {
  membership = true;
  await cacheMembership(true);
  let release!: () => void,
    started!: () => void,
    failed = true;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  await page.route(`**/api/albums/${ALBUM_A}/items/42`, async (route) => {
    expect(route.request().method()).toBe("DELETE");
    expect(route.request().postData()).toBe("{}");
    writeRequests++;
    started();
    await held;
    if (failed)
      await route.fulfill({ status: 503, json: { error: "unavailable" } });
    else {
      membership = false;
      await route.fulfill({ json: { position: 1 } });
    }
  });
  try {
    await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await page.locator(".ko-grid-open").first().hover();
    const popup = page.locator("#kosmore-root"),
      remove = popup.getByRole("button", {
        name: "Remove from Space & discovery",
        exact: true,
      });
    await expect(remove).toBeEnabled();
    const status = popup.locator(".album-status");
    const statusLayout = () => status.evaluate(el => ({
      height: el.getBoundingClientRect().height,
      sectionHeight: el.parentElement!.getBoundingClientRect().height,
    }));
    await expect(status).toBeHidden();
    const reserved = await statusLayout();
    expect(reserved.height).toBeGreaterThan(0);
    await remove.click();
    await ready;
    await expect(remove).toBeDisabled();
    await expect(
      popup.getByRole("button", { name: "Favourites", exact: true }),
    ).toBeDisabled();
    await expect(popup.locator(".album-status")).toHaveText(
      "Removing from album…",
    );
    await expect(status).toHaveCSS("text-align", "center");
    expect(await statusLayout()).toEqual(reserved);
    release();
    await expect(popup.locator(".album-status.error")).toContainText("503");
    expect(await statusLayout()).toEqual(reserved);
    await expect(remove).toBeEnabled();
    expect(writeRequests).toBe(1);
    failed = false;
    await remove.focus();
    await remove.press("Enter");
    await expect(remove).toHaveCount(0);
    await expect(popup.locator(".album-status")).toHaveText(
      "Removed from album.",
    );
    expect(writeRequests).toBe(2);
  } finally {
    release();
    await page.unroute(`**/api/albums/${ALBUM_A}/items/42`);
  }
});
test("the opt-in album setting saves, cancels and closes a pinned tooltip only after the addition succeeds", async () => {
  const options = await context.newPage();
  let release!: () => void, posted!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    posted = resolve;
  });
  await page.route(`**/api/albums/${ALBUM_A}/items`, async (route) => {
    writeRequests++;
    expect(route.request().postDataJSON()).toEqual({
      subjectIds: ["42"],
      copyId: COPY_A,
    });
    posted();
    await held;
    membership = true;
    await route.fulfill({ json: { added: 1 } });
  });
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    const toggle = options.getByLabel(
      "Close Unpinned Tooltips When Added to Album",
      {
        exact: true,
      },
    );
    const pinnedToggle = options.getByLabel("Also Close Pinned Tooltips", {
      exact: true,
    });
    await expect(toggle).not.toBeChecked();
    await expect(pinnedToggle).not.toBeChecked();
    await expect(pinnedToggle).toBeDisabled();
    await toggle.check();
    await expect(pinnedToggle).toBeEnabled();
    await pinnedToggle.check();
    await options
      .locator("#hover-tooltip")
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(toggle).not.toBeChecked();
    await expect(pinnedToggle).not.toBeChecked();
    await expect(pinnedToggle).toBeDisabled();
    await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await page.locator(".ko-grid-open").first().hover();
    const popup = page.locator("#kosmore-root");
    await expect(popup.locator(".album-add").first()).toBeEnabled();
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await toggle.check();
    await pinnedToggle.check();
    await toggle.uncheck();
    await expect(pinnedToggle).toBeDisabled();
    await expect(pinnedToggle).toBeChecked();
    await toggle.check();
    await expect(pinnedToggle).toBeEnabled();
    await options
      .locator("#hover-tooltip")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(
      options
        .getByRole("region", { name: "tooltip settings", exact: true })
        .getByRole("status"),
    ).toContainText("Saved.");
    await options.reload();
    await expect(toggle).toBeChecked();
    await expect(pinnedToggle).toBeChecked();
    await expect(pinnedToggle).toBeEnabled();
    await popup
      .getByRole("button", { name: "Space & discovery", exact: true })
      .click();
    await ready;
    await expect(popup).toBeVisible();
    await expect(popup.locator(".album-status")).toHaveText("Adding to album…");
    release();
    await expect(popup).toHaveCount(0);
    await expect
      .poll(() =>
        worker.evaluate(async () =>
          (await chrome.storage.local.get("kosmore.popupPin"))["kosmore.popupPin"],
        ),
      )
      .toMatchObject({ pinned: true });
    expect(writeRequests).toBe(1);
    await expect(page.locator("body")).toHaveAttribute("data-opens", "0");
    await expect(page.locator("body")).toHaveAttribute("data-advances", "0");
    await mkdir("test-results/screenshots", { recursive: true });
    await options
      .getByRole("region", { name: "tooltip settings", exact: true })
      .screenshot({
        path: "test-results/screenshots/close-tooltip-after-album-setting.png",
      });
  } finally {
    release();
    await page.unroute(`**/api/albums/${ALBUM_A}/items`);
    await options.close();
  }
});
test("pinned tooltips stay open unless both album close settings are enabled", async () => {
  let additions = 0;
  for (const settings of [
    {
      closeTooltipWhenAddedToAlbum: true,
      applyCloseBehaviorToPinnedTooltips: false,
    },
    {
      closeTooltipWhenAddedToAlbum: false,
      applyCloseBehaviorToPinnedTooltips: true,
    },
  ]) {
    membership = false;
    await cacheMembership(false);
    await worker.evaluate(async (changes) => {
      const saved = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as object;
      await chrome.storage.local.set({
        "kosmore.settings": { ...saved, ...changes },
      });
    }, settings);
    await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await page.locator(".ko-grid-open").first().hover();
    const popup = page.locator("#kosmore-root");
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await popup
      .getByRole("button", { name: "Space & discovery", exact: true })
      .click();
    await expect(
      popup.getByRole("button", { name: /Space & discovery.*Already added/ }),
    ).toBeDisabled();
    await expect(popup).toHaveAttribute("data-pinned", "");
    await expect(popup.locator(".album-status")).toHaveText("Added to album.");
    expect(writeRequests).toBe(++additions);
    await popup.getByRole("button", { name: "Unpin popup", exact: true }).click();
    await page.keyboard.press("Escape");
  }
});
test("a failed album addition keeps the tooltip open and a successful retry closes it", async () => {
  await worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": { ...saved, closeTooltipWhenAddedToAlbum: true },
    });
  });
  let failureStatus = 409;
  await page.route(`**/api/albums/${ALBUM_A}/items`, async (route) => {
    writeRequests++;
    if (failureStatus)
      await route.fulfill({ status: failureStatus, json: {} });
    else {
      membership = true;
      await route.fulfill({ json: { added: 1 } });
    }
  });
  try {
    await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await page.locator(".ko-grid-open").first().hover();
    const popup = page.locator("#kosmore-root"),
      album = popup.getByRole("button", {
        name: "Space & discovery",
        exact: true,
      });
    await expect(album).toBeEnabled();
    await album.click();
    const error = popup.locator(".album-status.error");
    await expect(error).toHaveText("This album may be full (409).");
    await expect(error).toHaveCSS("color", "rgb(241, 170, 181)");
    expect(writeRequests).toBe(1);
    failureStatus = 503;
    await album.click();
    await expect(error).toHaveText("Kosmora could not complete the request (503).");
    await expect(popup).toBeVisible();
    expect(writeRequests).toBe(2);
    failureStatus = 0;
    await expect(album).toBeEnabled();
    await album.click();
    await expect(popup).toHaveCount(0);
    expect(writeRequests).toBe(3);
  } finally {
    await page.unroute(`**/api/albums/${ALBUM_A}/items`);
  }
});
test("an earlier album addition cannot close a newer card tooltip", async () => {
  await worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": { ...saved, closeTooltipWhenAddedToAlbum: true },
    });
  });
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await loadGameCopies(true);
  await page.locator(".ko-grid-open").first().hover();
  const popup = page.locator("#kosmore-root");
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_A);
  let release!: () => void, verifying!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    verifying = resolve;
  });
  await page.route("**/api/collection/42", async (route) => {
    verifying();
    await held;
    await route.fulfill({ json: card() });
  });
  try {
    await popup
      .getByRole("button", { name: "Space & discovery", exact: true })
      .click();
    await ready;
    await page.keyboard.press("Escape");
    await page.locator(".ko-grid-open").nth(2).hover();
    await expect(popup.locator("h2")).toHaveText("Voyager 1");
    const confirmed = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === `/api/albums/${ALBUM_A}/items`,
    );
    release();
    await confirmed;
    await page.waitForTimeout(250);
    await expect(popup.locator("h2")).toHaveText("Voyager 1");
    expect(writeRequests).toBe(1);
  } finally {
    release();
    await page.unroute("**/api/collection/42");
  }
});
test("reveal popup controls do not advance a card; a repeated subject changes copy after the tray advances", async () => {
  await pulsarSettings({ hoverTooltipHotkeys: shortcutBindings({ refresh: "KeyR" }) });
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}`);
  await loadGameCopies(true);
  await page.locator(".kc-article").hover();
  let popup = page.locator("#kosmore-root");
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_A);
  await refreshTooltip(popup);
  await expect(page.locator("body")).toHaveAttribute("data-advances", "0");
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_A);
  await page.locator(".kc-article").hover();
  await page.evaluate(() => {
    document.querySelectorAll(".ko-tray li")[1].classList.add("on");
  });
  popup = page.locator("#kosmore-root");
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
  expect(writeRequests).toBe(0);
});
test("late responses never replace the currently hovered card", async () => {
  holdSlow = true;
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await page.locator(".ko-grid-open").first().hover();
  await expect(page.locator("#kosmore-root")).toBeVisible();
  await page.locator(".ko-grid-open").nth(3).hover();
  await expect(page.locator("#kosmore-root h2")).toHaveText("Andromeda");
  await expect(page.locator("#kosmore-root .subtitle")).toContainText("No. 46");
  await page.waitForTimeout(700);
  await expect(page.locator("#kosmore-root h2")).toHaveText("Andromeda");
});
test("a failed variant stays separate from empty history and does not disable album controls", async () => {
  variantFailure = true;
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await page.locator(".ko-grid-open").first().hover();
  const popup = page.locator("#kosmore-root");
  await expect(
    popup.locator(".error").filter({ hasText: "Shiny:" }),
  ).toBeVisible();
  await expect(
    popup.getByRole("button", { name: "Space & discovery", exact: true }),
  ).toBeEnabled();
  await expect(popup.locator(".stats")).toContainText("Full art");
  expect(writeRequests).toBe(0);
});
test("popup stays inside a narrow viewport and works above an open native dialog", async () => {
  await page.setViewportSize({ width: 650, height: 900 });
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await page.evaluate(() => {
    const d = document.createElement("dialog");
    d.className = "ko-viewer-sheet";
    d.innerHTML =
      '<p class="ko-viewer-count">1 OF 6</p>' +
      document.querySelector(".kc-article")!.outerHTML;
    document.body.append(d);
    d.showModal();
  });
  await page.locator("dialog .kc-article").hover();
  const popup = page.locator("#kosmore-root");
  await expect(popup).toBeVisible();
  await expect(
    popup.getByRole("button", { name: "Refresh", exact: true }),
  ).toHaveCount(0);
  // Async sections resize the popup; allow its ResizeObserver to reposition it.
  await expect
    .poll(async () => {
      const box = await popup.boundingBox();
      return box!.y + box!.height;
    })
    .toBeLessThanOrEqual(900);
  const box = await popup.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(650);
  expect(box!.y + box!.height).toBeLessThanOrEqual(900);
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(page.locator("dialog")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
});
test("pack hotkeys record, cancel, clear and validate like navigation hotkeys", async () => {
  const options = await context.newPage();
  try {
    await options.goto(
      `chrome-extension://${extensionId}/options.html#pack-opening-hotkeys`,
    );
    const pack = options.locator("#pack-opening-hotkeys");
    const behavior = options.locator("#pack-openings");
    const nav = options.locator("#navigation-hotkeys");
    const record = pack.getByRole("button", {
      name: "Set shortcut for Next Card",
      exact: true,
    });
    const hotkeys = options.locator("#hotkeys");
    const save = hotkeys.getByRole("button", {
      name: "Save",
      exact: true,
    });
    const toggle = pack.getByRole("switch", {
      name: "Enable pack opening hotkeys",
    });
    await expect(hotkeys.locator(".tab-panels .savebar")).toHaveCount(0);
    await expect(hotkeys.locator(".savebar")).toHaveCount(1);
    const anyKey = behavior.getByRole("checkbox", {
      name: "Any key dismisses found pack",
    });
    const autoSkip = behavior.getByRole("checkbox", {
      name: "Auto-skip on next pack",
    });
    const autoDismiss = behavior.getByRole("checkbox", {
      name: "Auto-dismiss found pack",
    });
    await expect(toggle).not.toBeChecked();
    await expect(anyKey).toBeChecked();
    await expect(autoSkip).not.toBeChecked();
    await expect(autoDismiss).not.toBeChecked();
    await expect(anyKey).toBeDisabled();
    await toggle.check();
    await record.click();
    await record.press("ArrowRight");
    await options.getByRole("radio", { name: "Navigation" }).click();
    const navSwitch = nav.getByRole("switch", { name: "Enable navigation hotkey" });
    await navSwitch.uncheck();
    await hotkeys.getByRole("button", { name: "Cancel" }).click();
    await expect(navSwitch).toBeChecked();
    await options.getByRole("radio", { name: "Pack Opening" }).click();
    await expect(toggle).not.toBeChecked();
    await expect(record).toHaveText("Not set");
    await toggle.check();
    await expect(anyKey).toBeDisabled();
    await save.click();
    await expect(anyKey).toBeEnabled();
    await anyKey.uncheck();
    await autoSkip.check();
    await autoDismiss.check();
    await hotkeys.getByRole("button", { name: "Cancel" }).click();
    await behavior.getByRole("button", { name: "Cancel" }).click();
    await expect(anyKey).toBeChecked();
    await expect(autoSkip).not.toBeChecked();
    await expect(autoDismiss).not.toBeChecked();
    await anyKey.uncheck();
    await autoSkip.check();
    await autoDismiss.check();
    await save.click();
    await expect(hotkeys.locator(".savebar .status")).toContainText("Saved");
    await behavior.getByRole("button", { name: "Save" }).click();
    await expect(behavior.locator(".savebar .status")).toContainText("Saved");
    await options.reload();
    await expect(toggle).toBeChecked();
    await expect(anyKey).not.toBeChecked();
    await expect(autoSkip).toBeChecked();
    await expect(autoDismiss).toBeChecked();
    await expect(pack.getByRole("button", { name: "Set shortcut for Open 10 at once" })).toHaveCount(0);
    await expect(
      pack.getByRole("button", {
        name: "Set shortcut for Next Pack/Back to Packs",
        exact: true,
      }),
    ).toHaveText("Not set");
    await expect(record).toHaveText("Not set");
    await record.click();
    await record.press("ArrowRight");
    await expect(record).toHaveText("Arrow Right");
    await hotkeys.getByRole("button", { name: "Cancel" }).click();
    await expect(record).toHaveText("Not set");
    await options.getByRole("radio", { name: "Navigation" }).click();
    const home = nav.getByRole("button", {
      name: "Set shortcut for Home",
      exact: true,
    });
    await home.click();
    await home.press("h");
    // Both bindings are drafts until the single Hotkeys save.
    await options.getByRole("radio", { name: "Pack Opening" }).click();
    await record.click();
    await record.press("h");
    await save.click();
    await expect(hotkeys.locator(".savebar .status")).toContainText("both use H");
    await record.click();
    await record.press("ArrowRight");
    await save.click();
    await expect(hotkeys.locator(".savebar .status")).toContainText("Saved");
    await toggle.uncheck();
    await save.click();
    await expect(record).toBeDisabled();
    await expect(hotkeys.locator(".savebar .status")).toContainText("Saved");
    await options.reload();
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await expect(record).toBeEnabled();
    await expect(record).toHaveText("Arrow Right");
    await pack
      .getByRole("button", { name: "Clear shortcut for Next Card" })
      .click();
    await save.click();
    await expect(hotkeys.locator(".savebar .status")).toContainText("Saved");
    await options.reload();
    await expect(record).toHaveText("Not set");
  } finally {
    await options.close();
  }
});

test("tooltip hotkeys record independently and Escape cancels the recorder", async () => {
  await pulsarSettings({ hotkeys: shortcutBindings({ home: "KeyH" }) });
  const options = await context.newPage();
  try {
    await options.goto(
      `chrome-extension://${extensionId}/options.html#hover-tooltip-hotkeys`,
    );
    const group = options.locator("#hover-tooltip-hotkeys");
    const record = group.getByRole("button", {
      name: "Set shortcut for Close Tooltip",
    });
    const hotkeys = options.locator("#hotkeys");
    const save = hotkeys.getByRole("button", { name: "Save", exact: true });
    await expect(
      group.getByText(
        "Escape always closes the tooltip, even when this shortcut is unset.",
      ),
    ).toBeVisible();
    await expect(group.locator(".shortcut-record")).toHaveCount(15);
    await record.click();
    await record.press("Escape");
    await expect(record).toHaveText("Not set");
    await record.click();
    await record.press("h");
    await save.click();
    await expect(hotkeys.getByRole("status")).toContainText("both use H");
    await record.click();
    await record.press("x");
    await save.click();
    await expect(hotkeys.getByRole("status")).toContainText("Saved");
    await options.reload();
    await expect(record).toHaveText("X");
    await group
      .getByRole("button", { name: "Clear shortcut for Close Tooltip" })
      .click();
    await save.click();
    await expect(hotkeys.getByRole("status")).toContainText("Saved");
    await options.reload();
    await expect(record).toHaveText("Not set");
    await expect(
      options.locator('#navigation-hotkeys [data-shortcut="home"]'),
    ).toHaveText("H");
  } finally {
    await options.close();
  }
});

test("Hotkeys switches pause live shortcuts and preserve individual settings", async () => {
  await enableTooltipButtons();
  await pulsarSettings({
    packOpeningHotkeysEnabled: true,
    hotkeys: shortcutBindings({ home: "KeyH" }),
    hoverTooltipHotkeys: shortcutBindings({ pin: "KeyP" }),
    pinnedAlbumHotkeys: {
      fixtureplayer: shortcutBindings({ [ALBUM_A]: "KeyA" }),
    },
  });
  const options = await context.newPage();
  try {
    await options.goto(
      `chrome-extension://${extensionId}/options.html#hotkeys`,
    );
    const hotkeys = options.locator("#hotkeys");
    const hover = options.locator("#hover-tooltip-hotkeys");
    const master = hotkeys.getByRole("switch", { name: "Enable all hotkeys" });
    const tooltipSwitch = hover.getByRole("switch", {
      name: "Enable hover tooltip hotkeys",
    });
    const navigation = options.locator("#navigation-hotkeys");
    const anyKey = options
      .locator("#pack-openings")
      .getByRole("checkbox", { name: "Any key dismisses found pack" });
    await expect(
      navigation.getByRole("heading", { name: "Navigation", exact: true }),
    ).toBeVisible();
    const subtitle = hotkeys.locator(".hotkeys-subtitle");
    await expect(subtitle).toHaveCount(1);
    await expect(
      hotkeys.locator(".settings-subgroup .sub:not(:empty):not(.hotkey-help)"),
    ).toHaveCount(0);
    const subtitleBox = (await subtitle.boundingBox())!;
    const navigationBox = (await navigation.boundingBox())!;
    expect(
      navigationBox.y - (subtitleBox.y + subtitleBox.height),
    ).toBeGreaterThanOrEqual(12);
    const navigationTab = hotkeys.getByRole("radio", { name: "Navigation" });
    await navigationTab.press("End");
    await expect(hover).toBeVisible();
    await expect(navigation).toBeHidden();
    await tooltipSwitch.uncheck();
    await hotkeys.getByRole("button", { name: "Save", exact: true }).click();
    await expect(hotkeys.getByRole("status")).toContainText("Saved.");
    await expect(
      hover.getByRole("button", { name: "Set shortcut for Pin/Unpin" }),
    ).toBeDisabled();
    await master.uncheck();
    await expect(hotkeys.getByRole("status")).toContainText(
      "Saved.",
    );
    await expect(tooltipSwitch).toBeDisabled();
    await navigationTab.click();
    await expect(navigation.getByRole("switch")).toBeDisabled();
    await expect(anyKey).toBeDisabled();
    await expect(
      options.getByRole("checkbox", { name: "Auto-skip on next pack" }),
    ).toBeEnabled();

    const collection = "https://kosmora.io/collection";
    const popup = page.locator("#kosmore-root");
    const openCard = async () => {
      await page.bringToFront();
      await page.goto(collection);
      await tooltipButton().click();
      const copy = popup.getByLabel("Owned copy");
      await chooseCopy(popup, COPY_A);
      await copy.blur();
    };
    await openCard();
    await page.keyboard.press("p");
    await page.keyboard.press("a");
    await page.keyboard.press("h");
    await expect(popup).not.toHaveAttribute("data-pinned", "");
    await expect(page).toHaveURL(collection);
    expect(writeRequests).toBe(0);
    await page.keyboard.press("Escape");
    await expect(popup).toHaveCount(0);

    const openingUrl = `https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1`;
    await page.goto(openingUrl);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".ko-beat-shown")).toBeVisible();
    await page.keyboard.press("ArrowRight");
    const prompt = page.locator(".ko-drop");
    await expect(prompt).toBeVisible();
    await page.keyboard.press("d");
    await expect(page.locator("body")).not.toHaveAttribute("data-dismiss", "1");

    await options.bringToFront();
    await master.check();
    await expect(hotkeys.getByRole("status")).toContainText(
      "Saved.",
    );
    await expect(navigation.getByRole("switch")).toBeChecked();
    await hotkeys.getByRole("radio", { name: "Hover Tooltip" }).click();
    await expect(tooltipSwitch).not.toBeChecked();
    await expect(anyKey).toBeEnabled();
    await page.bringToFront();
    await page.keyboard.press("d");
    await expect(page.locator("body")).toHaveAttribute("data-dismiss", "1");

    await openCard();
    await page.keyboard.press("p");
    await expect(popup).not.toHaveAttribute("data-pinned", "");
    await page.keyboard.press("a");
    await expect(
      popup.getByRole("button", { name: /Space & discovery.*Already added/ }),
    ).toBeDisabled();
    expect(writeRequests).toBe(1);
    await page.keyboard.press("h");
    await expect(page).toHaveURL("https://kosmora.io/home");

    await options.bringToFront();
    await tooltipSwitch.check();
    await hotkeys.getByRole("button", { name: "Save", exact: true }).click();
    await expect(hotkeys.getByRole("status")).toContainText("Saved.");
    await openCard();
    await page.keyboard.press("p");
    await expect(popup).toHaveAttribute("data-pinned", "");
  } finally {
    await options.close();
  }
});

test("tooltip hotkeys reuse popup actions, respect typing and native dialogs, and navigate tabs", async () => {
  await enableTooltipButtons();
  await pulsarSettings({
    hoverTooltipHotkeys: shortcutBindings({
      close: "KeyX",
      pin: "KeyP",
      refresh: "KeyR",
      settings: "KeyO",
      listedFor: "KeyL",
      marketTab: "KeyM",
      historyTab: "KeyH",
      tradeTab: "KeyT",
      notesTab: "KeyN",
      cycleTabs: "KeyC",
      previousTab: "ArrowLeft",
      nextTab: "ArrowRight",
    }),
  });
  await page.goto("https://kosmora.io/collection");
  const popup = page.locator("#kosmore-root");
  await page.keyboard.press("p");
  await expect(popup).toHaveCount(0);
  await tooltipButton().click();
  await page.keyboard.press("p");
  await expect(popup).toHaveAttribute("data-pinned", "");
  await page.keyboard.press("p");
  await expect(popup).not.toHaveAttribute("data-pinned", "");
  await page.keyboard.press("p");
  await expect(popup).toHaveAttribute("data-pinned", "");
  const selected = (name: string) =>
    expect(popup.getByRole("tab", { name, exact: true })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  await popup.getByRole("tab", { name: "Market", exact: true }).focus();
  await page.keyboard.press("ArrowLeft");
  await selected("Market");
  await page.keyboard.down("ArrowRight");
  await page.keyboard.down("ArrowRight");
  await page.keyboard.up("ArrowRight");
  await selected("My listing history");
  await page.keyboard.press("ArrowLeft");
  await selected("Market");
  await page.keyboard.press("t");
  await selected("Trade");
  await page.keyboard.press("n");
  await selected("Notes");
  await page.keyboard.press("ArrowRight");
  await selected("Notes");
  await page.keyboard.press("c");
  await selected("Market");
  await page.keyboard.press("h");
  await selected("My listing history");
  await page.keyboard.press("m");
  await selected("Market");
  await expect(popup.getByLabel("Owned copy")).toBeVisible();
  const fresh = page.waitForRequest("**/api/collection/42");
  await page.keyboard.press("r");
  await fresh;
  await page.keyboard.press("n");
  const notes = popup.getByRole("textbox", { name: "Card notes" });
  await notes.press("x");
  await expect(notes).toHaveValue("x");
  await selected("Notes");

  await page.evaluate(() => {
    const modal = document.createElement("dialog");
    modal.innerHTML = "<button>Native action</button>";
    document.body.append(modal);
    modal.showModal();
    modal.querySelector("button")!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "x",
        code: "KeyX",
        bubbles: true,
        cancelable: true,
      }),
    );
    modal.close();
    modal.remove();
  });
  await expect(popup).toBeVisible();
  await notes.blur();
  await page.keyboard.press("x");
  await expect(popup).toHaveCount(0);
  await tooltipButton().click();
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await tooltipButton().click();
  const optionsOpened = context.waitForEvent("page");
  await page.keyboard.press("o");
  const options = await optionsOpened;
  try {
    await expect(options).toHaveURL(
      `chrome-extension://${extensionId}/options.html`,
    );
  } finally {
    await options.close();
  }
  await page.bringToFront();
  const listed = popup.locator(".listed-for");
  await expect(listed).toContainText("Listed For: $");
  const marketPath = await listed.getAttribute("href");
  await listed.evaluate((link: HTMLElement) => {
    link.hidden = true;
  });
  await page.keyboard.press("l");
  await expect(page).toHaveURL("https://kosmora.io/collection");
  await listed.evaluate((link: HTMLElement) => {
    link.hidden = false;
  });
  await page.keyboard.press("l");
  await expect(page).toHaveURL(`https://kosmora.io${marketPath}`);
});

test("native Pack Spree works alongside the count after upgrading old pack shortcuts", async () => {
  await pulsarSettings({
    packOpeningHotkeysEnabled: true,
    showRemainingPackCount: true,
    packOpeningHotkeys: shortcutBindings({ openTen: "KeyB", nextPack: "KeyN" }),
  });
  const tab = await context.newPage();
  const another = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  let ready = [OPENING], reads = 0;
  const talentCalls: string[] = [];
  try {
    await tab.route("**/api/talents3**", route => {
      talentCalls.push(route.request().url());
      return route.fulfill({ json: {} });
    });
    await tab.route("**/api/packs/inventory", route => {
      reads++;
      return route.fulfill({ json: { packs: ready.map(openingId => ({ status: "ready", openingId })) } });
    });
    await tab.route("**/packs/open?*", route => route.fulfill({
      contentType: "text/html",
      body: '<main class="ko-summary"><div class="op-actions-stack"><button class="btn-gold btn-lg" onclick="this.dataset.used=1">Open 10 at once</button><button class="btn-gold btn-lg" onclick="this.dataset.used=1">Open the next pack</button></div></main>',
    }));
    await tab.goto(`https://kosmora.io/packs/open?id=${OPENING}`);
    const spree = tab.getByRole("button", { name: "Open 10 at once", exact: true });
    const count = tab.locator("[data-kosmore-remaining-packs]");
    await expect(count).toHaveText("0 packs ready");
    ready = [OPENING, another];
    await count.getByRole("button", { name: "Refresh available pack count" }).click();
    await expect(count).toHaveText("1 pack ready");
    await tab.keyboard.press("b");
    await tab.keyboard.press("n");
    await expect(tab.getByRole("button", { name: "Open the next pack" })).toHaveAttribute("data-used", "1");
    await expect(spree).not.toHaveAttribute("data-used", "1");
    await spree.click();
    await expect(spree).toHaveAttribute("data-used", "1");
    // With Pack Spree, the native continuation button opens the next batch.
    const next = tab.getByRole("button", { name: "Open the next pack", exact: true });
    await next.evaluate(button => {
      button.textContent = "Open the next 10 packs";
      button.removeAttribute("data-used");
    });
    await tab.keyboard.press("n");
    await expect(tab.getByRole("button", { name: "Open the next 10 packs" })).toHaveAttribute("data-used", "1");
    await expect(count).toHaveText("1 pack ready");
    expect(talentCalls).toEqual([]);
    expect(reads).toBe(2);
  } finally { await tab.close(); }
});

test("Pack Openings shows the ready-pack count below the native summary buttons", async () => {
  const path = "**/api/packs/inventory";
  const nextId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  let checks = 0;
  await page.route(path, (route) => {
    checks++;
    return route.fulfill({
      json: {
        packs: [
          { status: "ready", openingId: OPENING },
          { status: "ready", openingId: nextId },
          { status: "ready", openingId: nextId },
          {
            status: "ready",
            openingId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
          },
          {
            status: "crafting",
            openingId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          },
        ],
      },
    });
  });
  const options = await context.newPage();
  try {
    await page.goto(
      `https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1`,
    );
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".ko-beat-shown")).toBeVisible();
    await page.keyboard.press("ArrowRight");
    const count = page.locator(
      ".op-actions-stack > [data-kosmore-remaining-packs]:last-child",
    );
    await expect(count).toHaveText("2 packs ready");
    await expect(count).toHaveCSS("margin-block-start", "0px");
    await options.goto(
      `chrome-extension://${extensionId}/options.html#pack-opening-hotkeys`,
    );
    const pack = options.getByRole("region", {
      name: "pack openings",
      exact: true,
    });
    await expect(
      options
        .locator("#pack-opening-hotkeys")
        .getByRole("switch", { name: "Enable pack opening hotkeys" }),
    ).not.toBeChecked();
    await expect(pack.getByLabel("Show Pack Spree button")).toHaveCount(0);
    await expect(pack.getByRole("checkbox", { name: "Any key dismisses found pack" })).toBeDisabled();
    const setting = pack.getByRole("checkbox", {
      name: "Show remaining pack count",
    });
    const master = pack.getByRole("switch", { name: "Enable pack openings" });
    await expect(master).toBeChecked();
    await master.uncheck();
    await expect(count).toHaveCount(0);
    await options.reload();
    await expect(master).not.toBeChecked();
    await expect(pack.getByText("Disabled", { exact: true })).toBeVisible();
    for (const control of await pack.getByRole("checkbox").all())
      await expect(control).toBeDisabled();
    await expect(pack.getByRole("button", { name: "Save" })).toBeDisabled();
    await expect(setting).toBeChecked();
    await master.check();
    await expect(count).toHaveText("2 packs ready");
    await expect(setting).toBeChecked();
    await setting.uncheck();
    await expect(count).toHaveCount(0);
    await setting.check();
    await expect(count).toHaveText("2 packs ready");
    expect(checks).toBe(1);
    await page.bringToFront();
    const prompt = page.getByRole("button", { name: "Continue", exact: true });
    await prompt.click();
    await prompt.click();
    await page
      .getByRole("button", { name: "Open the next pack", exact: true })
      .click();
    await expect(
      page.getByRole("link", { name: "Back to Packs", exact: true }),
    ).toBeVisible();
    await expect(page.locator("[data-kosmore-remaining-packs]")).toHaveCount(0);
  } finally {
    await options.close();
    await page.unroute(path);
  }
});

test("pinned album hotkeys record in the album row and use the available tooltip button", async () => {
  await page.goto("https://kosmora.io/collection");
  const options = await context.newPage();
  await mockLinkedAccount(options);
  try {
    await options.goto(
      `chrome-extension://${extensionId}/options.html#pinned-albums`,
    );
    const pins = options.getByRole("region", {
      name: "album shortcuts",
      exact: true,
    });
    const album = pins.getByRole("button", {
      name: "Set shortcut for Space & discovery",
      exact: true,
    });
    const other = pins.getByRole("button", {
      name: "Set shortcut for Favourites",
      exact: true,
    });
    const save = pins.getByRole("button", { name: "Save", exact: true });
    await expect(album).toHaveText("Not set");
    await album.click();
    await album.press("j");
    await other.click();
    await other.press("j");
    await save.click();
    await expect(pins.locator(".savebar .status")).toContainText("both use J");
    await pins
      .getByRole("button", {
        name: "Clear shortcut for Favourites",
        exact: true,
      })
      .click();
    await save.click();
    await expect(pins.locator(".savebar .status")).toContainText("Saved");
    await options.reload();
    await expect(album).toHaveText("J");
    const nav = options.locator("#hotkeys");
    const home = nav.getByRole("button", {
      name: "Set shortcut for Home",
      exact: true,
    });
    await home.click();
    await home.press("j");
    await nav.getByRole("button", { name: "Save", exact: true }).click();
    await expect(nav.locator(".savebar .status")).toContainText(
      "Space & discovery both use J",
    );

    await page.bringToFront();
    await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await page.keyboard.press("j");
    expect(writeRequests).toBe(0);
    await page.locator(".ko-grid-open").nth(1).hover();
    const popup = page.locator("#kosmore-root");
    await expect(popup.locator(".album-add").first()).toBeEnabled();
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await popup.getByRole("tab", { name: "Notes", exact: true }).click();
    const notes = popup.getByRole("textbox", {
      name: "Card notes",
      exact: true,
    });
    await notes.click();
    await page.keyboard.press("j");
    await expect(notes).toHaveValue("j");
    expect(writeRequests).toBe(0);
    await notes.fill("");
    await popup.getByRole("tab", { name: "Market", exact: true }).click();
    await page.keyboard.press("j");
    await expect(
      popup.getByRole("button", { name: /Space & discovery.*Already added/ }),
    ).toBeDisabled();
    await page.keyboard.press("j");
    expect(writeRequests).toBe(1);
    await pins
      .getByRole("button", {
        name: "Clear shortcut for Space & discovery",
        exact: true,
      })
      .click();
    await save.click();
    await expect(pins.locator(".savebar .status")).toContainText("Saved");
    await options.reload();
    await expect(album).toHaveText("Not set");
  } finally {
    await options.close();
  }
});

for (const poppedOut of [false, true])
test(`album hotkeys work on ${poppedOut ? "popped-out" : "collection"} tooltips before the page handles the key`, async () => {
  await pulsarSettings({
    popOutMode: "window",
    pinnedAlbumHotkeys: {
      fixtureplayer: {
        [ALBUM_A]: {
          code: "KeyJ",
          ctrl: false,
          alt: false,
          shift: false,
          meta: false,
        },
      },
    },
  });
  await page.route("https://kosmora.io/collection?albumHotkeys=1", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: fixture("page").replace(
        "</head>",
        `<script>document.addEventListener("keydown", (event) => {
          if (event.code === "KeyJ") event.stopImmediatePropagation();
        }, true);</script></head>`,
      ),
    }),
  );
  await page.goto("https://kosmora.io/collection?albumHotkeys=1");
  await page.locator(".kc-article").hover();
  let detached: Page | undefined;
  try {
    if (poppedOut) {
      const opened = context.waitForEvent("page");
      await page.getByRole("button", { name: "Pop out card tooltip" }).click();
      detached = await opened;
      await page.bringToFront();
    }
    const popup = (detached ?? page).locator("#kosmore-root");
    await expect(popup.locator(".album-add").first()).toBeEnabled();
    const added = page.waitForRequest(req => req.method() === "POST" && req.url().endsWith("/items"));
    await page.keyboard.press("j");
    expect((await added).postDataJSON().copyId).toBe(COPY_A);
    await expect(
      popup.getByRole("button", { name: /Space & discovery.*Already added/ }),
    ).toBeDisabled();
    expect(writeRequests).toBe(1);
  } finally { await detached?.close(); }
});

test("Tooltip takes focus clears the active control on hover, including pinned updates", async () => {
  await pulsarSettings({
    popupPosition: { left: 900, top: 40 },
    pinnedAlbumHotkeys: {
      fixtureplayer: {
        [ALBUM_A]: {
          code: "KeyJ",
          ctrl: false,
          alt: false,
          shift: false,
          meta: false,
        },
      },
    },
  });
  await page.goto("https://kosmora.io/collection");
  await page.evaluate(
    ({ firstCopy, secondCopy }) => {
      const first = document.querySelector<HTMLAnchorElement>("main a")!;
      first.href = `/card/42?copy=${firstCopy}`;
      const second = first.cloneNode(true) as HTMLAnchorElement;
      second.href = `/card/42?copy=${secondCopy}`;
      first.after(second);
      const input = document.createElement("input");
      input.setAttribute("aria-label", "Search collection");
      first.before(input);
    },
    { firstCopy: COPY_A, secondCopy: COPY_B },
  );

  const editor = page.getByRole("textbox", { name: "Search collection" });
  const cards = page.locator("main .kc-article");
  const popup = page.locator("#kosmore-root");
  await editor.fill("keep this text");
  await cards.first().hover();
  await expect(popup).toBeVisible();
  await expect(editor).toBeFocused();
  await page.keyboard.press("j");
  await expect(editor).toHaveValue("keep this textj");
  expect(writeRequests).toBe(0);
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);

  const options = await context.newPage();
  try {
    await options.goto(
      `chrome-extension://${extensionId}/options.html#hover-tooltip`,
    );
    const group = options.locator("#hover-tooltip");
    const toggle = group.getByRole("checkbox", { name: "Tooltip takes focus" });
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await group.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await group.getByRole("button", { name: "Save", exact: true }).click();
    await expect(group.getByRole("status")).toContainText("Saved.");
    await options.reload();
    await expect(toggle).toBeChecked();
  } finally {
    await options.close();
  }

  await editor.hover();
  await editor.fill("keep this text");
  await cards.first().hover();
  await expect(page.locator("body")).toBeFocused();
  await expect(
    popup.getByRole("button", { name: "Space & discovery", exact: true }),
  ).toBeEnabled();
  await page.keyboard.press("j");
  await expect(
    popup.getByRole("button", { name: /Space & discovery.*Already added/ }),
  ).toBeDisabled();
  await expect(editor).toHaveValue("keep this text");
  expect(writeRequests).toBe(1);

  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await editor.focus();
  await cards.nth(1).hover();
  await expect(page.locator("body")).toBeFocused();
  await expect(popup).toHaveAttribute("data-pinned", "");
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
});

async function mockScrollableFusionHistory() {
  const details = serviceDetails("42");
  const day = details.history.plain[0];
  details.history.plain = Array.from({ length: 6 }, (_, i) => ({
    ...day, day: `2026-11-${20 - i}`,
  }));
  return mockServiceCard(worker, parseServicesCard(details, "42"));
}

test("tooltip content scrolls over fusion results when the page locks the wheel", async () => {
  await pulsarSettings({ popupWidth: 320, popupHeight: 480, tooltipUiScale: 80 });
  await page.route("https://kosmora.io/fusion?result=fixture", (route) =>
    route.fulfill({ contentType: "text/html", body: fixture("page") }),
  );
  await page.goto("https://kosmora.io/fusion?result=fixture");
  await page.evaluate(() => {
    const result = document.createElement("dialog");
    result.dataset.testid = "fusion-summary";
    result.setAttribute("aria-label", "Fusion results");
    result.innerHTML =
      "<h2>Fusion complete</h2>" + document.querySelector("main a")!.outerHTML;
    document.body.append(result);
    result.showModal();
    document.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
      },
      { capture: true, passive: false },
    );
  });
  const popup = page.locator("#kosmore-root");
  const service = await mockScrollableFusionHistory();
  try {
    await page.getByTestId("fusion-summary").locator(".kc-article").hover();
    await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
  } finally {
    await service.evaluate(remove => remove());
  }
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const content = popup.locator(".tab-content");
  await expect
    .poll(() => content.evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBeGreaterThan(0);
  await content.hover({ position: { x: 24, y: 15 } });
  await page.mouse.wheel(0, 200);
  await expect
    .poll(() => content.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0);
  await page.mouse.wheel(0, -200);
  await expect.poll(() => content.evaluate((el) => el.scrollTop)).toBe(0);
  await expect(page.getByTestId("fusion-summary")).toBeVisible();
});

test("mobile tooltip scrolls over Fusion results when the page cancels touch scrolling", async () => {
  await enableTooltipButtons();
  await pulsarSettings({
    fullScreenCenteredOnOpen: true,
    outsideClickClosesTooltipOnly: true,
  });
  const phone = await context.newPage();
  const service = await mockScrollableFusionHistory();
  try {
    await phone.setViewportSize({ width: 390, height: 600 });
    const touch = await context.newCDPSession(phone);
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    await phone.route("https://kosmora.io/fusion?result=fixture", (route) =>
      route.fulfill({ contentType: "text/html", body: fixture("page") }),
    );
    await phone.goto("https://kosmora.io/fusion?result=fixture");
    await phone.evaluate(() => {
      const result = document.createElement("dialog");
      result.setAttribute("aria-label", "Fusion results");
      result.style.height = "360px";
      result.innerHTML =
        "<h2>Fusion complete</h2>" +
        document.querySelector("main a")!.outerHTML +
        '<div style="height:600px"></div>';
      document.body.append(result);
      result.showModal();
      document.addEventListener(
        "touchmove",
        (event) => {
          event.preventDefault();
          event.stopImmediatePropagation();
        },
        { capture: true, passive: false },
      );
    });
    const sendTouch = (
      type: "touchStart" | "touchMove" | "touchEnd",
      point?: { x: number; y: number },
    ) =>
      touch.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: point ? [point] : [],
      });
    const tap = async (x: number, y: number) => {
      await sendTouch("touchStart", { x, y });
      await sendTouch("touchEnd");
    };
    const button = phone.getByRole("button", {
      name: "Open card tooltip for Northern Lights",
    });
    await expect(button).toBeVisible();
    const trigger = (await button.boundingBox())!;
    await tap(trigger.x + trigger.width / 2, trigger.y + trigger.height / 2);

    const popup = phone.locator("#kosmore-root");
    await expect(popup).toHaveAttribute("data-full-screen", "");
    await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
    const content = popup.locator(".body");
    await expect
      .poll(() => content.evaluate((el) => el.scrollHeight - el.clientHeight))
      .toBeGreaterThan(0);
    const bounds = (await content.boundingBox())!;
    const x = bounds.x + 24;
    const y = bounds.y + bounds.height / 2;
    const swipe = async (offset: number) => {
      await sendTouch("touchStart", { x, y });
      await sendTouch("touchMove", { x, y: y + offset / 2 });
      await sendTouch("touchMove", { x, y: y + offset });
      await sendTouch("touchEnd");
    };
    await swipe(-120);
    const scrollTop = () => content.evaluate((el) => el.scrollTop);
    await expect.poll(scrollTop).toBeGreaterThan(0);
    const afterSwipe = await scrollTop();
    await swipe(120);
    await expect.poll(scrollTop).toBeLessThan(afterSwipe);
    const result = phone.getByRole("dialog", { name: "Fusion results" });
    expect(await result.evaluate((el) => el.scrollTop)).toBe(0);
    await tap(12, 12);
    await expect(popup).toHaveCount(0);
    await expect(result).toBeVisible();
  } finally {
    await service.evaluate(remove => remove());
    await phone.close();
  }
});

test("auto-skip on next pack works by mouse and hotkey and leaves rare-pack warnings in place", async () => {
  await worker.evaluate(async () => {
    const key = "kosmore.settings";
    const saved = (await chrome.storage.local.get(key))[key] as object;
    await chrome.storage.local.set({
      [key]: {
        ...saved,
        packOpeningHotkeysEnabled: true,
        autoSkipOpening: true,
        packOpeningHotkeys: {
          nextPack: {
            code: "KeyN",
            ctrl: false,
            alt: false,
            shift: false,
            meta: false,
          },
        },
      },
    });
  });
  const body = page.locator("body");
  const ready = page.locator("#kosmore-pack-hotkeys-style");
  const nextPack = page.getByRole("button", {
    name: "Open the next pack",
    exact: true,
  });
  const protectedId = "92f1841b-cd1e-439b-a309-6b9db2aa9c46";
  const showSummary = async (
    id: string,
    nextSkipCase = "normal",
    nextRevealHints = "on",
  ) => {
    await page.goto(
      `https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1&autoSkipCase=normal&nextOpening=${id}&nextSkipCase=${nextSkipCase}&nextRevealHints=${nextRevealHints}`,
    );
    await expect(ready).toHaveCount(1);
    await expect(page.locator(".ko-pack-ready")).toBeVisible();
    await expect(body).not.toHaveAttribute("data-skip", "1");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".ko-beat-shown")).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".ko-drop")).toBeVisible();
    await page.keyboard.press("d");
    await page.keyboard.press("d");
    await expect(page.locator(".ko-drop")).toHaveCount(0);
  };
  await showSummary(protectedId, "protected");
  await nextPack.click();
  await expect(page.getByTestId("skip-note")).toBeVisible();
  await expect(body).toHaveAttribute("data-skip", "1");

  // The game can remove the warning and rerender the reveal. That must
  // never cause a second automatic click for the same opening.
  await page.evaluate(async () => {
    document.querySelector("[data-testid='skip-note']")!.remove();
    const scene = document.querySelector("main")!;
    scene.replaceWith(scene.cloneNode(true));
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
  });
  await expect(body).toHaveAttribute("data-skip", "1");
  await expect(page.locator(".ko-summary")).toHaveCount(0);

  await page.reload();
  await expect(ready).toHaveCount(1);
  await expect(body).not.toHaveAttribute("data-skip", "1");
  await expect(page.getByTestId("skip-note")).toHaveCount(0);

  await showSummary("a2f1841b-cd1e-439b-a309-6b9db2aa9c46");
  await page.keyboard.press("n");
  await expect(body).toHaveAttribute("data-skip", "1");
  await expect(page.locator(".ko-summary")).toBeVisible();

  await showSummary("32f1841b-cd1e-439b-a309-6b9db2aa9c46", "normal", "off");
  await page.keyboard.press("n");
  await expect(page.locator(".ko-pack-ready")).toBeVisible();
  await expect(body).not.toHaveAttribute("data-skip", "1");
});

for (const [name, switches] of [
  ["pack hotkeys off", { hotkeysEnabled: true, packOpeningHotkeysEnabled: false }],
  ["all hotkeys off", { hotkeysEnabled: false, packOpeningHotkeysEnabled: true }],
] as const) {
  test(`pack automation saves and runs with ${name}`, async () => {
    await pulsarSettings(switches);
    const tab = await context.newPage();
    try {
      await tab.goto(`chrome-extension://${extensionId}/options.html#pack-openings`);
      const behavior = tab.locator("#pack-openings");
      const autoSkip = behavior.getByRole("checkbox", { name: "Auto-skip on next pack" });
      const autoDismiss = behavior.getByRole("checkbox", { name: "Auto-dismiss found pack" });
      await expect(behavior.getByRole("checkbox", { name: "Any key dismisses found pack" })).toBeDisabled();
      await autoSkip.check();
      await autoDismiss.check();
      await behavior.getByRole("button", { name: "Save" }).click();
      await expect(behavior.getByRole("status")).toContainText("Saved");
      await tab.reload();
      await expect(autoSkip).toBeChecked();
      await expect(autoDismiss).toBeChecked();

      const nextId = "75fd28ca-5bdb-4108-b4ca-0c36632b80b0";
      await tab.goto(`https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1&autoSkipCase=normal&nextOpening=${nextId}`);
      await expect(tab.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
      await tab.getByRole("button", { name: "Skip", exact: true }).click();
      const body = tab.locator("body");
      await expect(body).toHaveAttribute("data-dismiss", "2");
      const notices = tab.getByRole("list", { name: "Found packs" });
      await expect(notices.getByText("Rogue Pack")).toBeVisible();
      await expect(notices.getByText("Mega Pack")).toBeVisible();
      await tab.getByRole("button", { name: "Open the next pack" }).click();
      await expect(body).toHaveAttribute("data-skip", "2");
      await expect(tab.locator(".ko-summary")).toBeVisible();
    } finally {
      await tab.close();
    }
  });
}

test("auto-dismiss closes both found-pack alerts while keeping both summary notices", async () => {
  await pulsarSettings({
    packOpeningsEnabled: false,
    packOpeningHotkeysEnabled: true,
    autoDismissFoundPack: true,
  });
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1`);
  await expect(page.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".ko-beat-shown")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".ko-drop-rogue")).toBeVisible();
  await page.keyboard.press("d");
  await expect(page.locator(".ko-drop-rogue")).toBeVisible();
  await expect(page.locator("body")).not.toHaveAttribute("data-dismiss", /.+/);

  await pulsarSettings({ packOpeningsEnabled: true });
  await expect(page.locator(".ko-drop")).toHaveCount(0);
  await expect(page.locator("body")).toHaveAttribute("data-dismiss", "2");
  const notices = page.getByRole("list", { name: "Found packs" });
  await expect(notices.getByText("Rogue Pack", { exact: true })).toBeVisible();
  await expect(notices.getByText("Mega Pack", { exact: true })).toBeVisible();
  await page.locator(".ko-grid-open").first().click();
  await expect(page.locator("dialog")).toBeVisible();
});

test("Pack Openings off pauses auto-skip and auto-dismiss", async () => {
  await pulsarSettings({
    packOpeningsEnabled: false,
    autoSkipOpening: true,
    autoDismissFoundPack: true,
  });
  const nextId = "9de6c599-23f6-4497-bbfd-4e2e98dfe574";
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1&autoSkipCase=normal&nextOpening=${nextId}`);
  await expect(page.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await page.locator(".ko-drop-rogue").getByRole("button", { name: "Continue" }).click();
  await page.locator(".ko-drop-mega").getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Open the next pack" }).click();
  await expect(page.locator(".ko-pack-ready")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-skip", "1");
});

test("a late Rogue Pack prompt leaves the fifth hotkey-selected card and its pinned tooltip in place", async () => {
  await pulsarSettings({
    packOpeningHotkeysEnabled: true,
    autoDismissFoundPack: true,
    packOpeningHotkeys: shortcutBindings({ nextCard: "ArrowRight", previousCard: "ArrowLeft" }),
  });
  await worker.evaluate(() => chrome.storage.local.set({ "kosmore.popupPin": { pinned: true } }));
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  const cards = page.locator(".ko-grid-open");
  const popup = page.locator("#kosmore-root");
  await expect(cards.first()).toBeFocused();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  await expect(cards.nth(4)).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Orion Nebula");

  const result = await cards.nth(4).evaluate(async (card) => {
    const tooltip = document.querySelector("#kosmore-root");
    let blurs = 0;
    card.addEventListener("blur", () => blurs++, { once: true });
    // Kosmora mounts the reward after the grid entrance and autofocuses Continue.
    const drop = document.createElement("div");
    drop.className = "ko-drop ko-drop-rogue";
    drop.setAttribute("role", "dialog");
    drop.setAttribute("aria-modal", "true");
    const button = document.createElement("button");
    button.className = "ko-drop-btn";
    button.textContent = "Continue";
    drop.append(button);
    const dismissed = new Promise<void>((done) => {
      button.addEventListener("click", () => requestAnimationFrame(() => {
        drop.remove();
        requestAnimationFrame(() => done());
      }), { once: true });
    });
    card.closest(".ko-summary")!.prepend(drop);
    button.focus();
    await dismissed;
    return { blurs, sameTooltip: tooltip === document.querySelector("#kosmore-root"),
      selected: card === document.activeElement && card.hasAttribute("data-kosmore-pack-focus") };
  });
  expect(result).toEqual({ blurs: 0, sameTooltip: true, selected: true });
  await expect(popup.locator("h2")).toHaveText("Orion Nebula");
  await page.keyboard.press("ArrowLeft");
  await expect(cards.nth(3)).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Andromeda");
});

test("pack hotkeys dismiss found packs with an unassigned key by default", async () => {
  await worker.evaluate(async () => {
    const key = "kosmore.settings";
    const saved = (await chrome.storage.local.get(key))[key] as object;
    await chrome.storage.local.set({
      [key]: {
        ...saved,
        packOpeningHotkeysEnabled: true,
        hotkeys: {
          home: {
            code: "KeyH",
            ctrl: false,
            alt: false,
            shift: false,
            meta: false,
          },
        },
      },
    });
  });
  const url = `https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1`;
  await page.goto(url);
  await expect(page.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
  for (let press = 0; press < 3; press++) {
    await page.keyboard.press("ArrowRight");
    if (press === 1) await expect(page.locator(".ko-beat-shown")).toBeVisible();
  }
  await expect(page.locator(".ko-drop")).toBeVisible();
  await page.keyboard.press("Shift");
  await expect(page.locator("body")).not.toHaveAttribute("data-dismiss", "1");
  await page.keyboard.down("Escape");
  await page.keyboard.down("Escape");
  await page.keyboard.up("Escape");
  await expect(page.locator("body")).toHaveAttribute("data-dismiss", "1");
  await page.keyboard.press("h");
  await expect(page.locator(".ko-drop")).toHaveCount(0);
  await expect(page.locator("body")).toHaveAttribute("data-dismiss", "2");
  await expect(page).toHaveURL(url);
});

test("pack hotkeys use native controls and keep card inspection on keyboard focus", async () => {
  await worker.evaluate(async () => {
    const key = "kosmore.settings";
    const saved = (await chrome.storage.local.get(key))[key] as object;
    const codes = {
      nextCard: "ArrowRight",
      previousCard: "ArrowLeft",
      focusFirstCard: "Home",
      focusLastCard: "End",
      dismissFoundPack: "KeyD",
      skipOpening: "KeyS",
      later: "KeyL",
      nextPack: "KeyN",
      share: "KeyH",
      home: "KeyG",
      seeCard: "KeyC",
    };
    await chrome.storage.local.set({
      [key]: {
        ...saved,
        useOverlayButtonInsteadOfHover: true,
        outsideClickClosesTooltipOnly: true,
        packOpeningHotkeysEnabled: true,
        anyKeyDismissesFoundPack: false,
        packOpeningHotkeys: Object.fromEntries(
          Object.entries(codes).map(([action, code]) => [
            action,
            { code, ctrl: false, alt: false, shift: false, meta: false },
          ]),
        ),
      },
    });
  });
  await page.goto(
    `https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1&slowTear=1&secondCard=1`,
  );
  await expect(page.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
  const body = page.locator("body");
  const popup = page.locator("#kosmore-root");
  const press = (key: string) => page.keyboard.press(key);
  const focusMarker = (card: Locator) =>
    card.evaluate((element) => {
      const marker = getComputedStyle(element, "::after");
      return {
        hasStar: marker.backgroundImage.includes("data:image/svg+xml"),
        centered: marker.backgroundPosition === "50% 50%",
        matchesOutline:
          marker.borderTopStyle === "solid" &&
          marker.borderTopColor === getComputedStyle(element).outlineColor,
      };
    });
  await press("s");
  await press("l");
  await expect(body).toHaveAttribute("data-skip", "1");
  await expect(body).toHaveAttribute("data-later", "1");
  const pack = page.locator(".ko-pack-ready");
  await pack.evaluate((element) => element.classList.add("ko-pack-hold"));
  await page.keyboard.down("ArrowRight");
  await page.keyboard.down("ArrowRight");
  await page.keyboard.up("ArrowRight");
  await expect(body).not.toHaveAttribute("data-advances");
  await pack.evaluate((element) => element.classList.remove("ko-pack-hold"));
  const revealedCard = page.locator(".ko-card");
  await expect(revealedCard).toBeFocused();
  await expect(body).toHaveAttribute("data-advances", "2");
  await expect(revealedCard).toHaveCSS("outline-style", "none");
  await expect
    .poll(() => focusMarker(revealedCard))
    .toMatchObject({ hasStar: false });
  await expect(popup).toHaveCount(0);
  await tooltipButton().click();
  await expect(popup).toContainText("Northern Lights");
  await press("ArrowRight");
  await expect(revealedCard).toBeFocused();
  await expect(revealedCard).toHaveCSS("outline-style", "none");
  await expect
    .poll(() => focusMarker(revealedCard))
    .toMatchObject({ hasStar: false });
  await expect(revealedCard).toContainText("Voyager 1");
  await expect(popup).toHaveCount(0);
  await press("ArrowRight");
  await expect(page.locator(".ko-drop")).toBeVisible();
  await expect(popup).toHaveCount(0);
  await press("n");
  await expect(body).not.toHaveAttribute("data-next", "1");
  await press("d");
  await expect(page.locator(".ko-drop")).toBeVisible();
  await press("d");
  await expect(page.locator(".ko-drop")).toHaveCount(0);
  await expect(body).toHaveAttribute("data-dismiss", "2");
  const cards = page.locator(".ko-grid-open");
  const tiles = page.locator(".ko-summary .ko-grid > li");
  const faces = tiles.locator(".kc-article");
  await expect(tiles.nth(0).getByText("New For Everyone")).toBeVisible();
  await expect(tiles.nth(0).getByText("New For You")).toBeVisible();
  await expect(tiles.nth(1).getByText(/New For/)).toHaveCount(0);
  await expect(cards.nth(0)).toBeFocused();
  await expect(popup).toHaveCount(0);
  await expect(cards.nth(0)).toHaveCSS("outline-style", "none");
  await expect(faces.nth(0)).toHaveCSS("outline-width", "3px");
  await expect
    .poll(() => focusMarker(faces.nth(0)))
    .toEqual({ hasStar: true, centered: true, matchesOutline: true });
  await expect
    .poll(() => focusMarker(cards.nth(0)))
    .toMatchObject({ hasStar: false });
  await press("ArrowRight");
  await expect(cards.nth(1)).toBeFocused();
  await expect(cards.nth(1)).toHaveCSS("outline-style", "none");
  await expect(faces.nth(1)).toHaveCSS("outline-width", "3px");
  await expect(faces.nth(0)).toHaveCSS("outline-style", "none");
  await expect
    .poll(() => focusMarker(faces.nth(1)))
    .toMatchObject({ hasStar: true });
  await expect
    .poll(() => focusMarker(faces.nth(0)))
    .toMatchObject({ hasStar: false });
  await expect(popup).toContainText("Northern Lights");
  await press("Enter");
  await expect(body).toHaveAttribute("data-opens", "1");
  await expect(page.locator("dialog")).toBeVisible();
  await press("End");
  await expect(page.locator("[data-kosmore-pack-focus]")).toHaveCount(0);
  await press("Escape");
  await press("End");
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(2)).toBeFocused();
  await press("ArrowRight");
  await expect(cards.nth(2)).toBeFocused();
  await press("ArrowLeft");
  await expect(cards.nth(1)).toBeFocused();
  await press("Home");
  await press("ArrowLeft");
  await expect(cards.nth(0)).toBeFocused();
  await press("c");
  await expect(body).toHaveAttribute("data-card", "1");
  await press("h");
  await press("g");
  await expect(body).toHaveAttribute("data-share", "1");
  await expect(body).toHaveAttribute("data-home", "1");
  await page.locator("input").focus();
  await press("n");
  await expect(body).not.toHaveAttribute("data-next", "1");
  await expect(popup).toHaveCount(0);
  await page.locator("input").blur();
  await press("n");
  await expect(body).toHaveAttribute("data-next", "1");
  await press("n");
  await expect(body).toHaveAttribute("data-back", "1");
  await expect(body).toHaveAttribute("data-next", "1");
  await press("s");
  await press("l");
  await expect(body).toHaveAttribute("data-skip", "1");
  await expect(body).toHaveAttribute("data-later", "1");
  await worker.evaluate(async () => {
    const key = "kosmore.settings";
    const saved = (await chrome.storage.local.get(key))[key] as object;
    await chrome.storage.local.set({ [key]: { ...saved, enabled: false } });
  });
  // Wait for the overlay mode to react to the live tooltip switch.
  await expect(page.locator("[data-kosmore-tooltip-buttons]")).toHaveCount(0);
  await press("End");
  await expect(cards.nth(2)).toBeFocused();
  await expect(popup).toHaveCount(0);
  await press("c");
  await expect(page).toHaveURL("https://kosmora.io/card/43");
});

test("a pinned tooltip follows card reveals and focuses the first summary card after the found-pack prompt", async () => {
  await pulsarSettings({
    packOpeningHotkeysEnabled: true,
    packOpeningHotkeys: {
      nextCard: {
        code: "ArrowRight",
        ctrl: false,
        alt: false,
        shift: false,
        meta: false,
      },
    },
  });
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  const popup = page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await expect(popup).toHaveAttribute("data-pinned", "");
  await expect
    .poll(() =>
      worker.evaluate(async () =>
        (await chrome.storage.local.get("kosmore.popupPin"))["kosmore.popupPin"],
      ),
    )
    .toMatchObject({ pinned: true });

  await page.goto(
    `https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1&secondCard=1`,
  );
  await expect(
    popup.getByText("No Card Selected", { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await page.keyboard.press("ArrowRight");
  await expect(popup.locator("h2")).toHaveText("Voyager 1");
  await expect(popup).toHaveAttribute("data-pinned", "");
  await page.keyboard.press("ArrowRight");
  const prompt = page.getByRole("button", { name: "Continue", exact: true });
  const cards = page.locator(".ko-grid-open");
  await expect(prompt).toBeVisible();
  await expect(cards.first()).not.toBeFocused();
  await cards.first().evaluate((button: HTMLButtonElement) => {
    button.disabled = true;
  });
  await prompt.click();
  await prompt.click();
  await expect(prompt).toHaveCount(0);
  await cards.first().evaluate(async (button: HTMLButtonElement) => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    if (document.activeElement?.matches(".ko-grid-open"))
      throw new Error(
        "Focused a later card while the first card was unavailable",
      );
    button.disabled = false;
  });
  await expect(cards.first()).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await expect(popup).toHaveAttribute("data-pinned", "");

  // Kosmora can update the recap URL after rendering the summary.
  await page.evaluate(() => {
    const url = new URL(location.href);
    url.searchParams.set("recap", "1");
    history.replaceState(history.state, "", url);
  });
  await expect(cards.first()).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  // Kosmora can announce a found pack after the summary has already appeared.
  const showLateDrop = () =>
    page.locator(".ko-summary").evaluate((summary) => {
      const drop = document.createElement("div");
      drop.className = "ko-drop";
      drop.setAttribute("aria-modal", "true");
      const button = document.createElement("button");
      button.textContent = "Continue";
      button.addEventListener("click", () => drop.remove());
      drop.append(button);
      summary.prepend(drop);
      button.focus();
    });
  await showLateDrop();
  await expect(prompt).toBeFocused();
  await prompt.click();
  await expect(cards.first()).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");

  await cards.nth(1).hover({ position: { x: 220, y: 40 } });
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
  await showLateDrop();
  await expect(prompt).toBeFocused();
  await prompt.click();
  await expect(prompt).toHaveCount(0);
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
  await expect(cards.first()).not.toBeFocused();

  await cards.nth(1).focus();
  await page.locator(".ko-summary").evaluate(async (summary) => {
    summary.append(document.createElement("span"));
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
  await expect(cards.nth(1)).toBeFocused();
});

test("a quick hover or last-card shortcut wins over pending pack summary autofocus", async () => {
  await pulsarSettings({
    packOpeningHotkeysEnabled: true,
    packOpeningHotkeys: { focusLastCard: { code: "End", ctrl: false, alt: false, shift: false, meta: false } },
  });
  await worker.evaluate(() => chrome.storage.local.set({ "kosmore.popupPin": { pinned: true } }));
  for (const action of ["hover", "hotkey"]) {
    await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1&autoSkipCase=normal`);
    await expect(page.locator("#kosmore-root")).toHaveAttribute("data-pinned", "");
    await page.evaluate(async action => {
      document.querySelector<HTMLButtonElement>(".ko-skip:not(.ko-later,.ko-talents,[hidden])")!.click();
      document.querySelector(".ko-drop")!.remove();
      const [first, second] = document.querySelectorAll<HTMLButtonElement>(".ko-grid-open");
      first.addEventListener("focus", () => document.body.dataset.focusStolen = "yes");
      if (action === "hover") {
        const face = second.parentElement!.querySelector(".kc-article")!;
        face.remove();
        second.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
        second.before(face);
      } else {
        document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "End", code: "End", bubbles: true, cancelable: true }));
      }
      await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    }, action);
    if (action === "hotkey") await expect(page.locator(".ko-grid-open").last()).toBeFocused();
    await expect(page.locator("body")).not.toHaveAttribute("data-focus-stolen");
  }
});

for (const action of ["hotkey", "hover", "overlay"] as const) {
  test(`pack summary animation preserves a card selected by ${action}`, async () => {
    await pulsarSettings({
      packOpeningHotkeysEnabled: true,
      packOpeningHotkeys: shortcutBindings({ nextCard: "ArrowRight", focusFirstCard: "Home" }),
      useOverlayButtonInsteadOfHover: action === "overlay",
    });
    await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    const cards = page.locator(".ko-grid-open");
    const selected = cards.nth(2);
    await expect(page.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
    const summary = page.locator(".ko-summary");
    await summary.evaluate((element) => {
      const animation = element.animate([{ opacity: 0.95 }, { opacity: 1 }], 1000);
      animation.id = "summary-entrance";
      animation.pause();
      animation.onfinish = () => element.querySelector<HTMLButtonElement>(".ko-grid-open")!.focus();
    });
    if (action === "hotkey") {
      await page.keyboard.press("Home");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      await expect(selected).toBeFocused();
    } else if (action === "hover") {
      await selected.hover();
    } else {
      await tooltipButton("Voyager 1").click();
    }
    const title = page.locator("#kosmore-root h2");
    await expect(title).toHaveText("Voyager 1");
    const focusEvents = await summary.evaluate(async (element) => {
      const events: string[] = [];
      const listeners = new AbortController();
      for (const type of ["focusin", "focusout"])
        document.addEventListener(type, () => events.push(type), { capture: true, signal: listeners.signal });
      const animation = element.getAnimations().find((entry) => entry.id === "summary-entrance")!;
      const finished = new Promise((done) => animation.addEventListener("finish", done, { once: true }));
      animation.finish();
      await finished;
      await new Promise<void>((done) => requestAnimationFrame(() => done()));
      listeners.abort();
      return events;
    });
    expect(focusEvents).toEqual([]);
    await expect(cards.first()).not.toBeFocused();
    await expect(title).toHaveText("Voyager 1");
    if (action === "hotkey") await expect(selected).toBeFocused();
    if (action === "overlay") await expect(tooltipButton("Voyager 1")).toBeFocused();
    await page.keyboard.press("Home");
    await expect(cards.first()).toBeFocused();
    if (action === "hotkey") {
      await page.keyboard.press("ArrowRight");
      await expect(cards.nth(1)).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(cards.first()).toBeFocused();
    }
  });
}

test("a summary card moving under a stationary mouse preserves hotkey inspection", async () => {
  await pulsarSettings({
    packOpeningHotkeysEnabled: true,
    packOpeningHotkeys: shortcutBindings({ focusFirstCard: "Home", nextCard: "ArrowRight" }),
    hoverDelayMs: 20,
  });
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  const cards = page.locator(".ko-grid-open");
  const point = await cards.first().evaluate((button) => {
    const { x, y } = button.getBoundingClientRect();
    button.parentElement!.style.transform = "translateX(-900px)";
    return { x: x + 40, y: y + 40 };
  });
  await page.mouse.move(point.x, point.y);
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  const title = page.locator("#kosmore-root h2");
  await expect(title).toHaveText("Voyager 1");
  await cards.first().evaluate(async (button) => {
    const tile = button.parentElement!;
    tile.style.transform = "";
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  });
  await expect.poll(() => cards.first().evaluate((card) => card.matches(":hover"))).toBe(true);
  await expect(cards.nth(2)).toBeFocused();
  // Wait through the hover delay so the assertion sees any scheduled tooltip change.
  await page.waitForTimeout(300);
  await expect(title).toHaveText("Voyager 1");
  await page.mouse.move(point.x + 5, point.y);
  await expect(title).toHaveText("Northern Lights");
});

test("an unpinned pack tooltip follows the mouse without changing keyboard focus", async () => {
  await pulsarSettings({
    tooltipTakesFocus: true,
    packOpeningHotkeysEnabled: true,
    packOpeningHotkeys: {
      nextCard: {
        code: "ArrowRight",
        ctrl: false,
        alt: false,
        shift: false,
        meta: false,
      },
    },
  });
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await expect(page.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
  const cards = page.locator(".ko-grid-open");
  const popup = page.locator("#kosmore-root");
  await page.keyboard.press("ArrowRight");
  await expect(cards.first()).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");

  await cards.nth(2).hover({ position: { x: 220, y: 40 } });
  await expect(popup.locator("h2")).toHaveText("Voyager 1");
  await expect(cards.first()).toBeFocused();

  await page.keyboard.press("ArrowRight");
  await expect(cards.nth(1)).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");

  const tiles = page.locator(".ko-grid > li");
  await tiles.evaluateAll((items) => {
    items.forEach((item, index) => {
      (item as HTMLElement).hidden = index !== 1;
    });
  });
  const face = tiles.nth(1).locator(".kc-article");
  await expect(cards.nth(1)).toBeFocused();
  await expect(face).toHaveCSS("outline-style", "none");
  expect(
    await face.evaluate(
      (element) => getComputedStyle(element, "::after").backgroundImage,
    ),
  ).toBe("none");
});

test("pinning a keyboard-opened tooltip preserves card focus and uses the saved position", async () => {
  await worker.evaluate(async () => {
    const key = "kosmore.settings";
    const saved = (await chrome.storage.local.get(key))[key] as object;
    await chrome.storage.local.set({
      [key]: {
        ...saved,
        popupPosition: { left: 900, top: 40 },
        outsideClickClosesTooltipOnly: true,
        packOpeningHotkeysEnabled: true,
        packOpeningHotkeys: {
          nextCard: {
            code: "ArrowRight",
            ctrl: false,
            alt: false,
            shift: false,
            meta: false,
          },
        },
      },
    });
  });
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await loadGameCopies(true);
  await expect(page.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
  const cards = page.locator(".ko-grid-open");
  const popup = page.locator("#kosmore-root");
  const pin = popup.getByRole("button", { name: "Pin popup", exact: true });
  const unpin = popup.getByRole("button", { name: "Unpin popup", exact: true });

  await page.keyboard.press("ArrowRight");
  await expect(cards.first()).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await expect(popup).not.toHaveCSS("left", "900px");
  await pin.click();
  await expect(unpin).toHaveAttribute("aria-pressed", "true");
  await expect(popup).toHaveCSS("left", "900px");
  await expect(popup).toHaveCSS("top", "40px");
  await expect(cards.first()).toBeFocused();

  const copyPicker = popup.getByLabel("Owned copy", { exact: true });
  await expect(copyPicker).toHaveAttribute("data-copy-id", COPY_A);
  await chooseCopy(popup, COPY_B);
  await expect(copyPicker).toHaveAttribute("data-copy-id", COPY_B);
  await expect(cards.first()).toBeFocused();

  await popup
    .getByRole("button", { name: "Space & discovery", exact: true })
    .click();
  await expect(
    popup.getByRole("button", { name: /Space & discovery.*Already added/ }),
  ).toBeDisabled();
  await expect(cards.first()).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  expect(writeRequests).toBe(1);
  await popup
    .getByRole("button", { name: "Remove from Space & discovery", exact: true })
    .click();
  await expect(
    popup.getByRole("button", { name: "Space & discovery", exact: true }),
  ).toBeEnabled();
  await expect(cards.first()).toBeFocused();
  const shiny = popup.getByRole("checkbox", { name: "Shiny", exact: true });
  await expect(shiny).toBeChecked();
  await popup.locator(".legend label").filter({ hasText: "Shiny" }).click();
  await expect(shiny).not.toBeChecked();
  await expect(cards.first()).toBeFocused();

  await unpin.click();
  await pin.focus();
  await page.keyboard.press("Space");
  await expect(unpin).toHaveAttribute("aria-pressed", "true");
  await expect(cards.first()).toBeFocused();

  // The pinned tooltip covers the right side of the third card.
  await cards.nth(2).hover({ position: { x: 10, y: 40 } });
  await expect(popup.locator("h2")).toHaveText("Voyager 1");
  await expect(unpin).toHaveAttribute("aria-pressed", "true");
  await expect(cards.first()).toBeFocused();

  await page.keyboard.press("ArrowRight");
  await expect(cards.nth(1)).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await page.keyboard.press("ArrowRight");
  await expect(cards.nth(2)).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Voyager 1");
  await expect(popup).toHaveCSS("left", "900px");
  await popup.getByRole("tab", { name: "Notes", exact: true }).click();
  await expect(cards.nth(2)).toBeFocused();
  const notes = popup.getByRole("textbox", { name: "Card notes", exact: true });
  await notes.click();
  await expect(notes).toBeFocused();
});

test("settings list labels have room above their actions on phones", async () => {
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html#sales-overlay`);
    const policies = options.getByRole("group", { name: "Pricing Policies", exact: true });
    const policy = policies.locator(".stat-choice").first();
    await expect(policy).toBeVisible();
    for (const width of [320, 390, 600, 1440]) {
      await options.setViewportSize({ width, height: 844 });
      for (const row of [policy, options.locator(".stat-settings .stat-choice").first()]) {
        const label = (await row.locator(":scope > :first-child").boundingBox())!;
        const actions = (await row.locator(".album-actions").boundingBox())!;
        if (width === 1440) {
          expect(actions.x).toBeGreaterThanOrEqual(label.x + label.width);
        } else {
          expect(actions.y).toBeGreaterThanOrEqual(label.y + label.height);
          expect(label.width).toBeGreaterThan(150);
          const target = (await row.getByRole("button").last().boundingBox())!;
          expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44);
        }
      }
    }
  } finally {
    await options.close();
  }
});

test("Social and Hotkeys tab bars meet their selected panels on desktop and phone", async () => {
  const options = await context.newPage();
  try {
    for (const width of [1440, 390]) {
      await options.setViewportSize({ width, height: 900 });
      for (const id of ["social", "hotkeys"]) {
        await options.goto(`chrome-extension://${extensionId}/options.html#${id}`);
        const group = options.locator("#" + id);
        const tabs = group.getByRole("radiogroup").first();
        const panel = group.locator(".tab-panels > .settings-subgroup:visible");
        for (const radio of await tabs.getByRole("radio").all()) {
          await radio.check();
          await expect(panel).toHaveAttribute("id", (await radio.getAttribute("aria-controls"))!);
          const bar = (await tabs.boundingBox())!;
          const body = (await panel.boundingBox())!;
          expect(body.y).toBeCloseTo(bar.y + bar.height, 0);
          expect(body.x).toBeCloseTo(bar.x, 0);
          expect(body.width).toBeCloseTo(bar.width, 0);
        }
      }
    }
  } finally { await options.close(); }
});

test("settings groups are ordered with separate account controls and a fixed anchor navigation", async () => {
  await mkdir("test-results/screenshots", { recursive: true });
  await page.goto("https://kosmora.io/collection");
  const options = await context.newPage();
  try {
    await options.goto(
      `chrome-extension://${extensionId}/options.html#pinned-albums`,
    );
    const groups = [
      ["Hover Tooltip", "hover-tooltip"],
      ["Pinned Albums", "pinned-albums"],
      ["Tooltip Stat Boxes", "stat-boxes"],
      ["Card Overlays", "card-overlays"],
      ["Pack Openings", "pack-openings"],
      ["Sales Overlay", "sales-overlay"],
      ["Collection Views", "collection-views"],
      ["Fusion", "fusion"],
      ["Social", "social"],
      ["Hotkeys", "hotkeys"],
      ["Connected Account", "connected-account"],
      ["Backup & Restore", "backup-restore"],
    ];
    const labels = groups.map(([label]) => label);
    expect(
      await options
        .locator("#app > section")
        .evaluateAll((sections) =>
          sections.map((section) => section.querySelector("h2")?.textContent),
        ),
    ).toEqual(labels);
    const connection = options.locator("#connected-account"),
      albums = options.locator("#pinned-albums"),
      nav = options.getByRole("navigation", { name: "Settings groups" });
    await expect(nav.getByRole("link")).toHaveText(labels);
    const settingNameSize = await options.locator("#hover-tooltip .settings-toggle").first()
      .evaluate((label) => getComputedStyle(label).fontSize);
    for (const section of ["hover-tooltip", "friend-tooltip", "trade-reminders"]) {
      const labelSizes = await options.locator(`#${section} input[type=number]`).evaluateAll(
        (inputs) => inputs.map((input) => getComputedStyle((input as HTMLInputElement).labels![0]).fontSize),
      );
      expect(labelSizes).toEqual(Array(section === "trade-reminders" ? 4 : 5).fill(settingNameSize));
    }
    const socialSelector = options.getByRole("radiogroup", { name: "Social settings" });
    await expect(socialSelector.locator("label")).toHaveText(["Reminders", "Trade", "Tooltip"]);
    const reminders = socialSelector.getByRole("radio", { name: "Reminders" });
    await expect(reminders).toBeChecked();
    await reminders.press("ArrowRight");
    await expect(socialSelector.getByRole("radio", { name: "Trade" })).toBeChecked();
    await expect(options.locator("#trade-reminders")).toBeVisible();
    await expect(options.getByRole("radio", { name: "Navigation" })).toBeChecked();
    await socialSelector.getByRole("radio", { name: "Trade" }).press("Home");
    await expect(reminders).toBeChecked();
    await expect(connection.getByRole("combobox")).toHaveCount(0);
    await expect(connection.getByRole("button", { name: "Refresh accounts" })).toHaveCount(0);
    await expect(connection.getByLabel("KosMore Services API base URL")).toHaveAttribute("type", "password");
    await expect(
      connection.locator(".album-list,.pin-list,.savebar"),
    ).toHaveCount(0);
    await expect(albums.getByLabel("Search albums")).toBeVisible();
    await expect(albums.locator(".album-account")).toHaveCount(0);
    for (const selector of [
      "#hotkeys > .settings-tabs + .tab-panels",
      "#backup-restore .sub + .rule + .notice",
      "#trade-reminders .rule + .row:has(#tradeNotesHoverDelayMs)",
      "#trade-reminders .rule + .row:has(#tradeNotesDismissDelayMs)",
      "#trade-reminders .rule + .row:has(#tradeNotesWidth)",
      "#trade-reminders .rule + .row:has(#tradeNotesHeight)",
      "#pack-opening-hotkeys .hotkey-row:has([data-shortcut='nextPack']) + .hotkey-row [data-shortcut='dismissFoundPack']",
    ])
      await expect(options.locator(selector)).toHaveCount(1);
    for (const label of [
      "Enable navigation hotkey",
      "Enable card overlays",
      "Enable pack openings",
      "Enable Fusion",
      "Enable social reminders",
      "Enable sales overlay",
      "Enable stat boxes",
      "Enable pinned albums",
    ])
      await expect(options.getByLabel(label, { exact: true })).toBeChecked();
    await expect(
      options.getByLabel("Enable pack opening hotkeys", { exact: true }),
    ).not.toBeChecked();
    await expect(
      options.locator(".settings-group-heading").getByRole("switch", { includeHidden: true }),
    ).toHaveCount(16);
    for (const [name, id] of [
      ["Show on social page", "socialRemindersEnabled"],
      ["Show on profile page", "profileRemindersEnabled"],
    ]) {
      const checkbox = options.getByRole("checkbox", { name, exact: true });
      await expect(checkbox).toBeChecked();
      await expect(checkbox).toHaveAttribute("id", id);
    }
    for (const name of [
      "Show Last Sale price",
      "Show Lowest Listed price",
      "Close Unpinned Tooltips When Added to Album",
    ])
      await expect(
        options.getByRole("checkbox", { name, exact: true }),
      ).toBeVisible();
    for (const name of [
      "Set price when Last Sale is clicked",
      "Set price when Lowest Listed is clicked",
      "Also Close Pinned Tooltips",
    ])
      await expect(
        options.getByRole("switch", { name, exact: true }),
      ).toBeVisible();
    const checkSwitchLayout = async () => {
      for (const input of await options
        .locator(".settings-group-heading")
        .getByRole("switch")
        .all()) {
        const alignment = await input.evaluate((input) => {
          const row = input.parentElement!.getBoundingClientRect(),
            control = input.getBoundingClientRect(),
            heading = input
              .parentElement!.querySelector("h2, h3")!
              .getBoundingClientRect();
          return {
            right: Math.abs(row.right - control.right),
            vertical: Math.abs(
              heading.y + heading.height / 2 - (control.y + control.height / 2),
            ),
            overlap: heading.right > control.left,
          };
        });
        expect(alignment.right).toBeLessThanOrEqual(1);
        expect(alignment.vertical).toBeLessThanOrEqual(1);
        expect(alignment.overlap).toBe(false);
      }
    };
    const checkContentAlignment = async () => {
      const alignment = await options
        .locator("#app > section")
        .evaluateAll((sections) =>
          sections.map((section) => {
            const heading = section.querySelector("h2")!;
            const content = section.querySelector(".settings-group-content")!;
            const controls = content.querySelectorAll(
              ":scope > :is(.sub, .notice, .row, .hotkey-list, .backup-actions, label, input, .account-row):not([hidden])",
            );
            const text = document.createRange();
            text.selectNodeContents(heading.lastChild!);
            const headingLeft = text.getBoundingClientRect().left;
            const panel = section.getBoundingClientRect();
            const body = content.getBoundingClientRect();
            const selector = section.querySelector(":scope > .settings-tabs")?.getBoundingClientRect();
            const save = section
              .querySelector(":scope > .savebar")
              ?.getBoundingClientRect();
            const masterSwitch = section
              .querySelector(":scope > .settings-group-heading > input")
              ?.getBoundingClientRect();
            const icon = heading.querySelector("svg")!.getBoundingClientRect();
            return {
              label: heading.textContent,
              icon: { width: icon.width, height: icon.height },
              offsets: [
                body.left - headingLeft,
                ...(selector ? [selector.left - body.left, selector.right - body.right] : []),
                body.left - panel.left - (panel.right - body.right),
                ...(save
                  ? [save.left - body.left, save.right - body.right]
                  : []),
                ...(masterSwitch ? [masterSwitch.right - body.right] : []),
                ...[...controls].map(
                  (control) => control.getBoundingClientRect().left - body.left,
                ),
              ],
            };
          }),
        );
      const iconSize = options.viewportSize()!.width <= 480 ? 22 : 24;
      const overlayContent = await options.locator("#card-overlays > .settings-group-content").boundingBox();
      const threshold = await options.locator("#fusion-warning-threshold").boundingBox();
      expect(threshold!.x + threshold!.width).toBeCloseTo(overlayContent!.x + overlayContent!.width, 0);
      for (const { label, icon, offsets } of alignment) {
        expect(icon, label ?? undefined).toEqual({
          width: iconSize,
          height: iconSize,
        });
        for (const offset of offsets)
          expect(Math.abs(offset), label ?? undefined).toBeLessThanOrEqual(1);
      }
      const packHintOffset = await options
        .locator("#anyKeyDismissesFoundPack")
        .evaluate((input) => {
          const label = input.parentElement!;
          const text = document.createRange();
          text.selectNodeContents(label.lastChild!);
          return Math.abs(
            text.getBoundingClientRect().left -
              label.nextElementSibling!.getBoundingClientRect().left -
              parseFloat(
                getComputedStyle(label.nextElementSibling!).paddingInlineStart,
              ),
          );
        });
      expect(packHintOffset).toBeLessThanOrEqual(1);
      const salesOffsets = await options
        .locator(
          "#sales-overlay > .settings-group-content > .settings-subsetting-text",
        )
        .evaluateAll((rows) =>
          rows.map((row) => {
            const label = row.previousElementSibling!.querySelector("label")!;
            const text = document.createRange();
            text.selectNodeContents(label.lastChild!);
            return Math.abs(
              text.getBoundingClientRect().left -
                row.querySelector("label")!.getBoundingClientRect().left,
            );
          }),
        );
      expect(salesOffsets).toHaveLength(4);
      for (const offset of salesOffsets) expect(offset).toBeLessThanOrEqual(1);
    };
    const checkActionSizes = async () => {
      const groups = await options
        .locator("#app .save-actions:visible")
        .evaluateAll((rows) =>
          rows.map((row) => ({
            nested: !!row.closest(".tab-panels"),
            sizes: [...row.children].map((button) => {
              const { width, height } = button.getBoundingClientRect();
              return { width, height };
            }),
          })),
        );
      const standard = groups.find(({ nested }) => !nested)!.sizes[0];
      for (const { nested, sizes } of groups) {
        expect(sizes[0].width).toBeLessThanOrEqual(112);
        for (const size of sizes)
          expect(size).toEqual(nested ? sizes[0] : standard);
      }
    };
    await checkSwitchLayout();
    await checkContentAlignment();
    await checkActionSizes();
    const packIcon = options.locator("#pack-openings h2 svg path");
    const navigationIcon = options.locator("#hotkeys h2 svg path");
    await expect(packIcon).not.toHaveAttribute(
      "d",
      (await navigationIcon.getAttribute("d"))!,
    );
    const initial = (await nav.boundingBox())!;
    for (const [label, id] of groups) {
      const link = nav.getByRole("link", { name: label, exact: true });
      const heading = options.locator(`#${id} h2`).first();
      const icon = heading.locator("svg");
      await expect(icon).toHaveAttribute("aria-hidden", "true");
      await expect(icon.locator("path")).toHaveAttribute(
        "d",
        (await link.locator("svg path").getAttribute("d"))!,
      );
      await link.click();
      await expect(options).toHaveURL(new RegExp(`#${id}$`));
      await expect(heading).toBeInViewport();
      const now = (await nav.boundingBox())!;
      expect({ x: now.x, y: now.y }).toEqual({ x: initial.x, y: initial.y });
    }
    const socialIcon = options.locator("#social h2 svg");
    const socialLink = nav.getByRole("link", {
      name: "Social",
      exact: true,
    });
    await expect(socialIcon).toHaveCSS("color", "rgb(164, 191, 210)");
    await socialLink.click();
    await expect(socialLink).toHaveAttribute("aria-current", "location");
    await expect(socialIcon).toHaveCSS("color", "rgb(66, 239, 220)");
    await options
      .getByRole("checkbox", { name: "Show on social page" })
      .focus();
    await options.evaluate(() => window.scrollTo(0, 0));
    await expect(socialLink).not.toHaveAttribute("aria-current", "location");
    await expect(socialIcon).toHaveCSS("color", "rgb(66, 239, 220)");
    const accountBadge = options.locator("header").getByRole("button", { name: "Connect Account" });
    await expect(accountBadge).toHaveCSS("border-top-color", "rgb(240, 128, 128)");
    const accountLink = nav.getByRole("link", { name: "Connected Account", exact: true });
    await expect(nav.getByRole("link", { name: "Backup & Restore", exact: true })).toHaveCSS("animation-name", "none");
    for (const control of [accountBadge, accountLink])
      await expect(control).toHaveCSS("animation-name", "connection-pulse");
    await expect(connection).toHaveCSS("animation-name", "connection-border-pulse");
    await options.emulateMedia({ reducedMotion: "reduce" });
    await expect(connection).toHaveCSS("animation-name", "none");
    await expect(connection).toHaveCSS("border-top-color", "rgb(240, 128, 128)");
    for (const control of [accountBadge, accountLink]) {
      await expect(control).toHaveCSS("background-color", "rgb(70, 37, 44)");
      await expect(control).toHaveCSS("animation-name", "none");
    }
    await options.emulateMedia({ reducedMotion: "no-preference" });
    await accountBadge.click({ position: { x: 5, y: 10 } });
    await expect(options).toHaveURL(/#connected-account$/);
    await expect(connection.getByRole("heading", { name: "Connected Account" })).toBeInViewport();
    await options.screenshot({
      path: "test-results/screenshots/settings-connected-account.png",
    });
    await nav.getByRole("link", { name: "Hover Tooltip", exact: true }).click();
    await options.screenshot({
      path: "test-results/screenshots/settings-navigation-desktop.png",
    });
    for (const width of [640, 390, 320]) {
      await options.setViewportSize({ width, height: 900 });
      await expect(accountBadge).toBeVisible();
      await nav.getByRole("link", { name: "Hotkeys", exact: true }).click();
      await expect(options.locator("#hotkeys h2")).toBeInViewport();
      await nav
        .getByRole("link", { name: "Pack Openings", exact: true })
        .click();
      await expect(options.locator("#pack-openings h2")).toBeInViewport();
      if (width === 390)
        await options.screenshot({
          path: "test-results/screenshots/settings-pack-opening-390.png",
        });
      await checkSwitchLayout();
      await checkContentAlignment();
      await checkActionSizes();
      const overflowing = await options.evaluate(() =>
        [...document.querySelectorAll("#app *")]
          .filter((element) => element.getBoundingClientRect().right > innerWidth + 1)
          .map((element) => element.id || element.className || element.tagName),
      );
      expect(overflowing, `Controls outside the ${width}px viewport`).toEqual([]);
      const before = (await nav.boundingBox())!;
      await nav
        .getByRole("link", { name: "Connected Account", exact: true })
        .click();
      await expect(options.locator("#connected-account > h2")).toBeInViewport();
      const after = (await nav.boundingBox())!;
      expect({ x: after.x, y: after.y }).toEqual({ x: before.x, y: before.y });
      await nav
        .getByRole("link", { name: "Hover Tooltip", exact: true })
        .click();
      await options.screenshot({
        path: `test-results/screenshots/settings-navigation-${width}.png`,
      });
    }
    expect(writeRequests).toBe(0);
  } finally {
    await options.close();
  }
});
test("feature switches save immediately and disabled settings groups are read-only", async () => {
  await page.goto("https://kosmora.io/collection");
  const options = await context.newPage();
  await mockLinkedAccount(options);
  const groups = [
    ["hover-tooltip", "Enable card hover tooltips", "Hover delay"],
    ["pinned-albums", "Enable pinned albums", "Search albums"],
    ["stat-boxes", "Enable stat boxes", "Show Min Price"],
    ["friend-tooltip", "Enable friend tooltip", "Friend hover delay"],
    ["social-reminders", "Enable social reminders", "Show on social page"],
    [
      "trade-reminders",
      "Enable trade reminders",
      "Show possible interest counts",
    ],
    [
      "card-overlays",
      "Enable card overlays",
      "Show sale history icon on cards",
    ],
    ["sales-overlay", "Enable sales overlay", "Show Last Sale price"],
  ];
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html#pinned-albums`);
    await expect(
      options.getByRole("button", { name: "Move up Favourites" }),
    ).toBeVisible();
    const showGroup = async (id: string) => {
      const tab = options.locator("#" + id + "-tab");
      if (await tab.count()) await tab.click();
    };
    const checkDisabled = async (id: string) => {
      await showGroup(id);
      const group = options.locator(`#${id}`);
      await expect(group).toHaveClass(/settings-group-disabled/);
      await expect(group.locator(".settings-group-state")).toHaveText(
        "Disabled",
      );
      await expect(group.locator(".settings-group-state")).toBeVisible();
      await expect(
        group.locator(".settings-group-heading").getByRole("switch"),
      ).toBeEnabled();
      const controls = await group
        .locator("fieldset")
        .locator("input,button,select")
        .all();
      expect(controls.length).toBeGreaterThan(0);
      for (const control of controls) await expect(control).toBeDisabled();
      for (const button of await group.locator(".savebar button").all())
        await expect(button).toBeDisabled();
    };
    for (const [id, label, editable] of groups) {
      await showGroup(id);
      const group = options.locator(`#${id}`);
      await group.getByRole("switch", { name: label, exact: true }).uncheck();
      await checkDisabled(id);
      await expect(group.getByRole("status")).toContainText("Saved.");
      await group.getByRole("switch", { name: label, exact: true }).check();
      await expect(group.getByLabel(editable, { exact: true })).toBeEnabled();
      await expect(group.locator(".settings-group-state")).toBeHidden();
      await group.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(
        group.getByRole("switch", { name: label, exact: true }),
      ).toBeChecked();
      await group.getByRole("switch", { name: label, exact: true }).uncheck();
      await expect(group.getByRole("status")).toContainText("Saved.");
      await checkDisabled(id);
    }
    await options.reload();
    await options.locator("#pinned-albums").scrollIntoViewIfNeeded();
    await expect(
      options.getByRole("button", { name: "Move up Favourites" }),
    ).toBeDisabled();
    for (const [id] of groups) await checkDisabled(id);
    await expect(options.getByLabel("KosMore Services API base URL")).toBeEnabled();
    await mkdir("test-results/screenshots", { recursive: true });
    await options
      .getByRole("link", { name: "Hover Tooltip", exact: true })
      .click();
    await options.screenshot({
      path: "test-results/screenshots/settings-disabled-desktop.png",
    });
    await options.setViewportSize({ width: 390, height: 900 });
    await options.screenshot({
      path: "test-results/screenshots/settings-disabled-390.png",
    });
    expect(
      await options.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(writeRequests).toBe(0);
  } finally {
    await options.close();
  }
});
test("feature switches preserve drafts, recover from storage failures, and stay in sync across settings tabs", async () => {
  const options = await context.newPage(),
    other = await context.newPage();
  try {
    for (const tab of [options, other])
      await tab.goto(`chrome-extension://${extensionId}/options.html`);
    await expect(
      options.getByLabel("Hover delay", { exact: true }),
    ).toHaveValue("100");
    const group = options.locator("#hover-tooltip"),
      toggle = group.getByRole("switch", {
        name: "Enable card hover tooltips",
        exact: true,
      });
    await options.getByLabel("Hover delay", { exact: true }).fill("");
    await options.getByLabel("Tooltip width", { exact: true }).fill("720");
    await toggle.uncheck();
    await expect(group.getByRole("status")).toContainText("Saved.");
    await expect(
      other.getByLabel("Enable card hover tooltips", { exact: true }),
    ).not.toBeChecked();
    await expect(
      other
        .locator("#hover-tooltip")
        .getByRole("button", { name: "Save", exact: true }),
    ).toBeDisabled();
    const stored = await worker.evaluate(
      async () =>
        (await chrome.storage.local.get("kosmore.settings"))[
          "kosmore.settings"
        ],
    );
    expect(stored).toMatchObject({
      enabled: false,
      hoverDelayMs: 100,
      popupWidth: 440,
    });
    await toggle.check();
    await expect(
      options.getByLabel("Hover delay", { exact: true }),
    ).toBeEnabled();
    await expect(
      options.getByLabel("Hover delay", { exact: true }),
    ).toHaveValue("");
    await expect(
      options.getByLabel("Tooltip width", { exact: true }),
    ).toHaveValue("720");
    await group
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(toggle).toBeChecked();
    await expect(
      options.getByLabel("Hover delay", { exact: true }),
    ).toHaveValue("100");
    await expect(
      options.getByLabel("Tooltip width", { exact: true }),
    ).toHaveValue("440");
    await options.evaluate(() => {
      const original = chrome.storage.local.set.bind(chrome.storage.local);
      let fail = true;
      chrome.storage.local.set = ((items: Record<string, unknown>) => {
        if (fail) {
          fail = false;
          return Promise.reject(new Error("Fixture storage failure"));
        }
        return original(items);
      }) as typeof chrome.storage.local.set;
    });
    // A failed save restores the checked state before Playwright's uncheck assertion.
    await toggle.click();
    await expect(group.getByRole("status")).toContainText(
      "Could not save the feature switch",
    );
    await expect(toggle).toBeChecked();
    await expect(toggle).toBeEnabled();
    await expect(
      group.getByRole("button", { name: "Save", exact: true }),
    ).toBeEnabled();
    await toggle.uncheck();
    await expect(group.getByRole("status")).toContainText("Saved.");
    await expect(toggle).not.toBeChecked();
  } finally {
    await options.close();
    await other.close();
  }
});

test("queued feature switches and group saves retain every change", async () => {
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    await expect(
      options.getByLabel("Hover delay", { exact: true }),
    ).toHaveValue("100");
    await options.evaluate(() => {
      const original = chrome.storage.local.set.bind(chrome.storage.local);
      const held = new Promise<void>((resolve) => {
        (
          window as unknown as { releaseSettingsWrite: () => void }
        ).releaseSettingsWrite = resolve;
      });
      chrome.storage.local.set = (async (items: Record<string, unknown>) => {
        await held;
        await original(items);
      }) as typeof chrome.storage.local.set;
    });
    const tooltip = options.locator("#hover-tooltip"),
      overlays = options.locator("#card-overlays"),
      sales = options.locator("#sales-overlay");
    await tooltip
      .getByRole("switch", { name: "Enable card hover tooltips", exact: true })
      .uncheck();
    await overlays
      .getByRole("switch", { name: "Enable card overlays", exact: true })
      .uncheck();
    await sales
      .getByLabel("Last Sale price adjustment", { exact: true })
      .fill("5");
    await sales.getByRole("button", { name: "Save", exact: true }).click();
    await expect(
      tooltip.getByRole("switch", {
        name: "Enable card hover tooltips",
        exact: true,
      }),
    ).toBeDisabled();
    await expect(
      overlays.getByRole("switch", {
        name: "Enable card overlays",
        exact: true,
      }),
    ).toBeDisabled();
    await options.evaluate(() =>
      (
        window as unknown as { releaseSettingsWrite: () => void }
      ).releaseSettingsWrite(),
    );
    for (const group of [tooltip, overlays, sales])
      await expect(group.getByRole("status")).toContainText("Saved.");
    expect(
      await worker.evaluate(
        async () =>
          (await chrome.storage.local.get("kosmore.settings"))[
            "kosmore.settings"
          ],
      ),
    ).toMatchObject({
      enabled: false,
      cardOverlaysEnabled: false,
      salesLastSaleAdjustment: 5,
    });
    await expect(
      tooltip.getByRole("button", {
        name: "Save",
        exact: true,
      }),
    ).toBeDisabled();
  } finally {
    await options.close();
  }
});

test("section enable settings apply live and preserve shortcuts, stat choices and pinned albums", async () => {
  await worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...saved,
        showSaleHistoryOverlay: true,
        hotkeys: {
          home: {
            code: "KeyH",
            alt: true,
            shift: true,
            ctrl: false,
            meta: false,
          },
        },
      },
    });
  });
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  const popup = page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await expect(popup.locator(".metric")).toHaveCount(8);
  await expect(
    page.locator("[data-kosmore-card-overlays] .sale"),
  ).toBeVisible();
  await expect(popup.locator(".header-prices .sale")).toBeVisible();
  await chooseCopy(popup, COPY_A);
  const original = await worker.evaluate(
    async () =>
      (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as { hotkeys: unknown; pinnedAlbums: unknown; stats: unknown },
  );
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    const set = async (label: string, group: string, on: boolean) => {
      await options.getByLabel(label, { exact: true }).setChecked(on);
      const section = options.getByRole("region", { name: group, exact: true });
      if (group === "Hotkeys") await section.getByRole("button", { name: "Save", exact: true }).click();
      await expect(section.getByRole("status")).toContainText("Saved.");
    };
    await set("Enable navigation hotkey", "Hotkeys", false);
    await set("Enable card overlays", "overlay settings", false);
    await expect(page.locator("[data-kosmore-card-overlays]")).toHaveCount(0);
    await expect(popup.locator(".header-signals .signal-badge")).toHaveCount(0);
    await set("Enable stat boxes", "stat layout", false);
    await expect(popup.locator(".metric")).toHaveCount(0);
    await expect(
      popup.getByRole("tab", { name: "Market", exact: true }),
    ).toBeVisible();
    await set("Enable pinned albums", "album shortcuts", false);
    await expect(popup.locator(".albums")).toHaveCount(0);
    await expect(
      popup.getByRole("heading", { name: "Pinned albums", exact: true }),
    ).toHaveCount(0);
    await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_A);
    await expect(
      popup.getByRole("button", { name: "Sell card", exact: true }),
    ).toBeEnabled();
    await page.locator("h1").click();
    await page.keyboard.press("Alt+Shift+H");
    await expect(page).toHaveURL("https://kosmora.io/collection");
    const disabled = await worker.evaluate(
      async () =>
        (await chrome.storage.local.get("kosmore.settings"))[
          "kosmore.settings"
        ] as { hotkeys: unknown; pinnedAlbums: unknown; stats: unknown },
    );
    expect(disabled.hotkeys).toEqual(original.hotkeys);
    expect(disabled.stats).toEqual(original.stats);
    expect(disabled.pinnedAlbums).toEqual(original.pinnedAlbums);
    await options.getByLabel("Enable stat boxes", { exact: true }).check();
    await options
      .locator("#stat-boxes")
      .getByRole("button", { name: "Cancel", exact: true })
      .click();
    await expect(
      options.getByLabel("Enable stat boxes", { exact: true }),
    ).toBeChecked();
    await set("Enable stat boxes", "stat layout", false);
    await options.reload();
    for (const label of [
      "Enable navigation hotkey",
      "Enable card overlays",
      "Enable stat boxes",
      "Enable pinned albums",
    ])
      await expect(
        options.getByLabel(label, { exact: true }),
      ).not.toBeChecked();
    await expect(
      options.getByLabel("Show sale history icon on cards", { exact: true }),
    ).toBeChecked();
    await set("Enable stat boxes", "stat layout", true);
    await expect(popup.locator(".metric")).toHaveCount(8);
    await set("Enable card overlays", "overlay settings", true);
    await expect(
      page.locator("[data-kosmore-card-overlays] .sale"),
    ).toBeVisible();
    await expect(popup.locator(".header-signals .sale")).toHaveCount(0);
    await set("Enable pinned albums", "album shortcuts", true);
    await expect(popup.locator(".album-add")).toHaveCount(2);
    await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_A);
    await set("Enable navigation hotkey", "Hotkeys", true);
    await page.locator("h1").click();
    await page.keyboard.press("Alt+Shift+H");
    await expect(page).toHaveURL("https://kosmora.io/home");
    expect(writeRequests).toBe(0);
  } finally {
    await options.close();
  }
});
test("options discovers the real content-script session, saves ordered pins and cancels drafts", async () => {
  account = "AnotherPlayer";
  await page.goto("https://kosmora.io/collection");
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html#pinned-albums`);
  const catalog = options.locator("#pinned-albums .album-list");
  await expect(catalog).toContainText("Link your Kosmora account");
  await mockLinkedAccount(options);
  await options.reload();
  await expect(catalog).toContainText("sign in as FixturePlayer");
  account = "FixturePlayer";
  await page.reload();
  await options.reload();
  const catalogUnpin = catalog.getByRole("button", { name: "Unpin Favourites", exact: true });
  const pinsList = options.locator("#pinned-albums .pin-list");
  const pinnedUnpin = pinsList.getByRole("button", { name: "Unpin Favourites", exact: true });
  await expect(pinnedUnpin.locator("+ button")).toHaveAccessibleName("Move up Favourites");
  for (const icon of [pinnedUnpin, catalogUnpin]) {
    await expect(icon).toHaveText("");
    await expect(icon.locator("svg")).toBeVisible();
    await icon.hover();
    await expect(icon).toHaveCSS("color", "rgb(255, 118, 126)");
  }
  const unpinPath = await catalogUnpin.locator("svg path").getAttribute("d");
  await expect(pinnedUnpin.locator("svg path")).not.toHaveAttribute("d", unpinPath!);
  await catalogUnpin.click();
  const pin = catalog.getByRole("button", { name: "Pin Favourites", exact: true });
  await expect(pin.locator("svg")).toBeVisible();
  await pin.click();
  await options
    .getByRole("button", { name: "Move up Favourites", exact: true })
    .click();
  await options
    .locator("#pinned-albums")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await expect(
    options
      .getByRole("region", { name: "album shortcuts", exact: true })
      .getByRole("status"),
  ).toContainText("Saved.");
  const pins = await worker.evaluate(
    async () =>
      (
        (await chrome.storage.local.get("kosmore.settings"))[
          "kosmore.settings"
        ] as { pinnedAlbums: Record<string, string[]> }
      ).pinnedAlbums.fixtureplayer,
  );
  expect(pins).toEqual([ALBUM_B, ALBUM_A]);
  await options.getByLabel("Hover delay", { exact: true }).fill("900");
  await options
    .locator("#hover-tooltip")
    .getByRole("button", {
      name: "Cancel",
      exact: true,
    })
    .click();
  await expect(options.getByLabel("Hover delay", { exact: true })).toHaveValue(
    "100",
  );
  await options.screenshot({ path: "test-results/screenshots/options.png" });
  await options.close();
  expect(writeRequests).toBe(0);
});
test("unowned cards show insights but cannot submit an album write", async () => {
  inventoryEmpty = true;
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  const popup = page.locator("#kosmore-root");
  await popup.locator(".album-add").first().click();
  await expect(
    popup.locator(".album-status"),
  ).toHaveText("Own a copy of this card to add it to an album.");
  await expect(popup.locator(".stats")).toContainText("Standard");
  await expect(
    popup.getByRole("button", { name: "Sell card", exact: true }),
  ).toBeDisabled();
  expect(writeRequests).toBe(0);
});
test("replacing an anchor removes its popup and newly inserted cards work without reinitialization", async () => {
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  await expect(page.locator("#kosmore-root")).toBeVisible();
  await page.evaluate(() => {
    document.querySelector(".kc-article")!.remove();
  });
  await expect(page.locator("#kosmore-root")).toHaveCount(0);
  await page.evaluate(
    (html) => {
      document.querySelector("main")!.insertAdjacentHTML("beforeend", html);
    },
    face("46", "Andromeda"),
  );
  await page.locator(".kc-article").hover();
  await expect(page.locator("#kosmore-root h2")).toHaveText("Andromeda");
  expect(writeRequests).toBe(0);
});
test("disabling hover tooltips immediately closes an existing popup in an already-open tab", async () => {
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  await expect(page.locator("#kosmore-root")).toBeVisible();
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options
    .getByLabel("Enable card hover tooltips", { exact: true })
    .uncheck();
  await expect(
    options
      .getByRole("region", { name: "tooltip settings", exact: true })
      .getByRole("status"),
  ).toContainText("Saved.");
  await expect(page.locator("#kosmore-root")).toHaveCount(0);
  await options.close();
  expect(writeRequests).toBe(0);
});
test("Active Auctions counts exact-card listings, refreshes and keeps failures distinct from zero", async () => {
  await pulsarSettings({ hoverTooltipHotkeys: shortcutBindings({ refresh: "KeyR" }) });
  await worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": { ...saved, showActiveAuctionsOverlay: true },
    });
  });
  let mode = "listed",
    reads = 0;
  await page.route("**/api/auctions?**", async (route) => {
    reads++;
    expect(route.request().method()).toBe("GET");
    expect(new URL(route.request().url()).searchParams.get("q")).toBe(
      "Northern Lights",
    );
    if (mode === "failed")
      await route.fulfill({ status: 503, json: { error: "unavailable" } });
    else
      await route.fulfill({
        json: {
          items:
            mode === "empty"
              ? []
              : [
                  auction(1),
                  auction(2, "42", { veil: true }),
                  auction(3, "43"),
                  auction(4, "42", { state: "sold" }),
                  auction(5, "42", {
                    endsAt: new Date(Date.now() - 1000).toISOString(),
                  }),
                ],
          nextOffset: null,
          total: 5,
        },
      });
  });
  try {
    await page.goto("https://kosmora.io/collection");
    await page.locator(".kc-article").hover();
    const popup = page.locator("#kosmore-root"),
      metric = popup.locator('[data-stat-id="activeAuctions"]');
    await expect(metric.locator("strong")).toHaveText("2");
    await expect(popup.locator(".listed-for")).toContainText("Listed For: $");
    await expect(metric.locator("span")).toHaveText("Active Auctions");
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await popup.getByLabel("Shiny", { exact: true }).uncheck();
    await expect(metric.locator("strong")).toHaveText("2");
    expect(reads).toBe(1);
    const before = await popup.boundingBox();
    mode = "empty";
    await refreshTooltip(popup);
    await expect(metric.locator("strong")).toHaveText("0");
    await expect(popup.locator(".header-signals .auction")).toHaveCount(0);
    mode = "failed";
    await refreshTooltip(popup);
    await expect(metric.locator("strong")).toHaveText("—");
    await expect(metric).toHaveAttribute("title", /503/);
    await expect(popup.locator('[data-stat-id="interest"] strong')).toHaveText(
      "18",
    );
    mode = "listed";
    await refreshTooltip(popup);
    await expect(metric.locator("strong")).toHaveText("2");
    expect(await popup.boundingBox()).toEqual(before);
    expect(reads).toBe(4);
    await mkdir("test-results/screenshots", { recursive: true });
    await page.screenshot({
      path: "test-results/screenshots/active-auctions.png",
    });
    expect(writeRequests).toBe(0);
  } finally {
    await page.unroute("**/api/auctions?**");
  }
});
test("Active Auctions can be hidden and enabled in an open popup through stat settings", async () => {
  let reads = 0;
  await page.route("**/api/auctions?**", async (route) => {
    reads++;
    await route.fulfill({ json: auctionPage() });
  });
  await worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...saved,
        stats: [{ id: "activeAuctions", enabled: false }],
      },
    });
  });
  const options = await context.newPage();
  try {
    await page.goto("https://kosmora.io/collection");
    await page.locator(".kc-article").hover();
    const popup = page.locator("#kosmore-root"),
      metric = popup.locator('[data-stat-id="activeAuctions"]');
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await expect(popup.locator('[data-stat-id="interest"] strong')).toHaveText(
      "18",
    );
    await expect(metric).toHaveCount(0);
    // The independent header fetches its price even while the metric is hidden.
    await expect(popup.locator(".listed-for")).toHaveText("Listed For: $10");
    expect(reads).toBe(1);
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    await options.getByLabel("Show Active Auctions", { exact: true }).check();
    await options
      .locator("#stat-boxes")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(metric.locator("strong")).toHaveText("2");
    await expect(popup.locator(".metric").first()).toHaveAttribute(
      "data-stat-id",
      "activeAuctions",
    );
    await options.getByLabel("Show Active Auctions", { exact: true }).uncheck();
    await options
      .locator("#stat-boxes")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(metric).toHaveCount(0);
    expect(reads).toBe(1);
    expect(writeRequests).toBe(0);
  } finally {
    await options.close();
    await page.unroute("**/api/auctions?**");
  }
});
test("pinned albums precede stat boxes and market history", async () => {
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await page.locator(".ko-grid-open").first().hover();
  const popup = page.locator("#kosmore-root");
  await expect(
    popup.locator('.metric[data-stat-id$="Price"] strong'),
  ).toHaveText(["12", "18", "24"]);
  await expect(popup.locator('.metric[data-stat-id$="Price"] span')).toHaveText(
    ["Min Price", "Median Price", "Max Price"],
  );
  expect(
    await popup
      .locator(".body")
      .evaluate((body) => [...body.children].map((e) => e.className)),
  ).toEqual(["pinned-albums", "stat-area", "tab-workspace"]);
  await expect(popup.locator(".body + .footer")).toHaveCount(1);
  expect(
    await popup
      .locator(".stat-area")
      .evaluate((stats) => [...stats.children].map((e) => e.className)),
  ).toEqual([
    "metrics",
    "summary-label price-scope",
    "note error metric-error",
  ]);
  await expect(
    popup.getByRole("button", { name: "Sell card", exact: true }),
  ).toBeEnabled();
  await popup.evaluate((element) => {
    element.scrollTop = 0;
  });
  await mkdir("test-results/screenshots", { recursive: true });
  await page.screenshot({ path: "test-results/screenshots/popup-updated.png" });
});
test("daily sale prices group the selected variants by day, newest first", async () => {
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await page.locator(".ko-grid-open").first().hover();
  const days = page.locator("#kosmore-root .daily-prices tbody");
  await expect(days).toHaveCount(3);
  await expect(days.first().locator("tr")).toHaveCount(2);
  const dates = await days
    .locator("time")
    .evaluateAll((times) => times.map((t) => t.getAttribute("datetime")));
  expect(dates).toEqual([...dates].sort().reverse());
  expect(writeRequests).toBe(0);
});
test("popup dimensions stay fixed while data loads, filters hide content, and a new card opens", async () => {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  const pause = async (route: Route) => {
    await ready;
    await route.fallback();
  };
  await page.route("**/api/**", pause);
  try {
    await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await page.locator(".ko-grid-open").first().hover();
    const popup = page.locator("#kosmore-root");
    await expect(popup).toBeVisible();
    const initial = await popup.boundingBox();
    expect(initial!.width).toBeCloseTo(440, 2);
    expect(initial!.height).toBeCloseTo(900, 2);
    release();
    await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_A);
    await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
    const dimensions = async () => {
      return popup.evaluate((element) => ({
        width: (element as HTMLElement).offsetWidth,
        height: (element as HTMLElement).offsetHeight,
      }));
    };
    const expected = {
      width: Math.round(initial!.width),
      height: Math.round(initial!.height),
    };
    expect(await dimensions()).toEqual(expected);
    const bodyWidth = await popup
      .locator(".body")
      .evaluate((e) => e.clientWidth);
    for (const finish of ["Standard", "Shiny", "Full art"])
      await popup.getByLabel(finish, { exact: true }).uncheck();
    await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(0);
    expect(await dimensions()).toEqual(expected);
    expect(await popup.locator(".body").evaluate((e) => e.clientWidth)).toBe(
      bodyWidth,
    );
    await page.keyboard.press("Escape");
    await page.locator(".ko-grid-open").nth(3).hover();
    await expect(popup.locator("h2")).toHaveText("Andromeda");
    expect(await dimensions()).toEqual(expected);
    expect(writeRequests).toBe(0);
  } finally {
    release();
    await page.unroute("**/api/**", pause);
  }
});
test("variant checkboxes persist across popups and options saves without closing the current popup", async () => {
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await page.locator(".ko-grid-open").first().hover();
  const popup = page.locator("#kosmore-root");
  await popup.getByLabel("Shiny", { exact: true }).uncheck();
  await expect(popup).toBeVisible();
  await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(3);
  await expect
    .poll(() =>
      worker.evaluate(
        async () =>
          (await chrome.storage.local.get("kosmore.marketFinishes"))[
            "kosmore.marketFinishes"
          ],
      ),
    )
    .toEqual(["plain", "fullart"]);
  await page.keyboard.press("Escape");
  await page.locator(".ko-grid-open").nth(3).hover();
  await expect(popup.getByLabel("Shiny", { exact: true })).not.toBeChecked();
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options
    .locator("#hover-tooltip")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await options.close();
  await page.locator(".ko-grid-open").nth(3).hover();
  await expect(popup.getByLabel("Shiny", { exact: true })).not.toBeChecked();
});
test("the Sell shortcut opens the native form for the exact recap copy without submitting a sale", async () => {
  await pulsarSettings({
    hoverTooltipHotkeys: shortcutBindings({ sell: "KeyS" }),
  });
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await loadGameCopies(true);
  await page.locator(".ko-grid-open").nth(1).hover();
  const popup = page.locator("#kosmore-root");
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
  const sell = popup.getByRole("button", { name: "Sell card", exact: true });
  await expect(sell).toBeEnabled();
  await page.bringToFront();
  await sell.focus();
  await page.keyboard.press("s");
  await expect(page).toHaveURL(
    `https://kosmora.io/market/sell?subject=42&instance=${COPY_B}`,
  );
  expect(writeRequests).toBe(0);
});
test("Gift and Trade open native flows for the exact copy without submitting", async () => {
  await pulsarSettings({
    hoverTooltipHotkeys: shortcutBindings({ gift: "KeyG", trade: "KeyT" }),
  });
  const giftRoute = `https://kosmora.io/card/42?copy=${COPY_B}`;
  await page.route(giftRoute, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><main><div class="cd-actions">
      <button class="cd-act" onclick="document.querySelector('dialog').showModal()">
        <svg class="gicon"><path d="M2.5 9h19v-3.5h-19Z" /></svg>Send
      </button></div><dialog aria-label="Choose gift recipient"><input autofocus></dialog></main>`,
    }),
  );
  const recap = `https://kosmora.io/packs/open?id=${OPENING}&recap=1`;
  const popup = page.locator("#kosmore-root");
  const openCopy = async () => {
    await page.goto(recap);
    await loadGameCopies(true);
    await page.locator(".ko-grid-open").nth(1).hover();
    await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
  };
  try {
    await openCopy();
    await expect(
      popup.getByRole("button", { name: "Gift card" }),
    ).toBeEnabled();
    await page.keyboard.press("g");
    await expect(page).toHaveURL(giftRoute);
    await expect(
      page.getByRole("dialog", { name: "Choose gift recipient" }),
    ).toBeVisible();
    await page.reload();
    await expect(page.locator("dialog")).not.toBeVisible();

    await openCopy();
    await popup.getByRole("button", { name: "Trade card" }).click();
    await expect(page).toHaveURL(
      `https://kosmora.io/trades/new?give=${COPY_B}&card=42`,
    );
    await openCopy();
    await expect(
      popup.getByRole("button", { name: "Trade card" }),
    ).toBeEnabled();
    await page.keyboard.press("t");
    await expect(page).toHaveURL(
      `https://kosmora.io/trades/new?give=${COPY_B}&card=42`,
    );
    expect(writeRequests).toBe(0);
  } finally {
    await page.unroute(giftRoute);
  }
});

test("Gift and Trade explain copy locks and recheck ownership before opening", async () => {
  const inventory = "**/api/collection/42";
  let mode: "locked" | "available" | "missing" = "locked";
  let ownershipReads = 0;
  await page.route(inventory, (route) => {
    ownershipReads++;
    const source = card("42");
    return route.fulfill({
      json: {
        ...source,
        copies:
          mode === "missing"
            ? []
            : [
                {
                  ...source.copies[0],
                  ...(mode === "locked"
                    ? { inAlbum: { id: ALBUM_A, kind: "album" } }
                    : {}),
                },
              ],
      },
    });
  });
  try {
    await pulsarSettings({
      hoverTooltipHotkeys: shortcutBindings({ gift: "KeyG", trade: "KeyT" }),
    });
    const collection = "https://kosmora.io/collection";
    await page.goto(collection);
    await loadGameCopies();
    await page.locator(".kc-article").hover();
    const popup = page.locator("#kosmore-root");
    const gift = popup.getByRole("button", { name: "Gift card" });
    const trade = popup.getByRole("button", { name: "Trade card" });
    const picker = popup.getByRole("combobox", { name: "Owned copy" });
    await expect(picker).toHaveAttribute("data-copy-id", COPY_A);
    await expect(picker).toContainText("Locked");
    await expect(picker).toHaveAttribute("aria-expanded", "false");
    await expect(popup.locator(".pinned-albums .error")).toHaveCount(0);
    expect(ownershipReads).toBe(1); // The game's inventory response supplied the copy.
    for (const action of [gift, trade]) {
      await expect(action).toBeDisabled();
      await expect(action).toHaveAttribute("title", /Remove this copy/);
    }
    await page.keyboard.press("g");
    await page.keyboard.press("t");
    await expect(page).toHaveURL(collection);

    mode = "available";
    await page.reload();
    await loadGameCopies();
    await page.locator(".kc-article").hover();
    await expect(gift).toBeEnabled();
    await expect(trade).toBeEnabled();
    await expect(picker).toHaveAttribute("data-copy-id", COPY_A);
    expect(ownershipReads).toBe(2);
    mode = "missing";
    await page.keyboard.press("t");
    await expect(popup.getByText("You no longer own this copy.")).toBeVisible();
    await expect(page).toHaveURL(collection);
    expect(writeRequests).toBe(0);
  } finally {
    await page.unroute(inventory);
  }
});

test("Gift stays on the selected copy if the native Send control is unavailable", async () => {
  const giftRoute = `https://kosmora.io/card/42?copy=${COPY_B}`;
  await page.route(giftRoute, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><main>Owned card detail</main>",
    }),
  );
  try {
    await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await page.locator(".ko-grid-open").nth(1).hover();
    await page.getByRole("button", { name: "Gift card" }).click();
    await expect(page).toHaveURL(giftRoute);
    await expect(
      page.getByRole("status").filter({ hasText: "Could not open Gift" }),
    ).toBeVisible({ timeout: 17_000 });
    expect(writeRequests).toBe(0);
  } finally {
    await page.unroute(giftRoute);
  }
});
test("the gavel uses the first observed owned copy by default without pinned albums", async () => {
  await worker.evaluate(async () => {
    const s = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as { pinnedAlbums: Record<string, string[]> };
    s.pinnedAlbums.fixtureplayer = [];
    await chrome.storage.local.set({ "kosmore.settings": s });
  });
  const service = await mockServiceCard(worker, parseServicesCard(serviceDetails("42"), "42"));
  try {
    await page.goto("https://kosmora.io/collection");
    await page.evaluate(async () => {
      await fetch("/api/me").then(response => response.json());
      await fetch("/api/collection/42").then(response => response.json());
    });
    await page.locator(".kc-article").hover();
    const popup = page.locator("#kosmore-root");
    await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_A);
    await popup.getByRole("button", { name: "Sell card", exact: true }).click();
    await expect(page).toHaveURL(
      `https://kosmora.io/market/sell?subject=42&instance=${COPY_A}`,
    );
    expect(writeRequests).toBe(0);
  } finally {
    await service.evaluate(remove => remove());
  }
});
test("closing the popup after pressing the gavel still opens sale details", async () => {
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await page.locator(".ko-grid-open").nth(1).hover();
  const popup = page.locator("#kosmore-root");
  const sell = popup.getByRole("button", { name: "Sell card", exact: true });
  await expect(sell).toBeEnabled();
  holdSlow = true;
  const verification = page.waitForRequest("**/api/collection/42");
  await sell.click();
  await verification;
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(page).toHaveURL(
    `https://kosmora.io/market/sell?subject=42&instance=${COPY_B}`,
  );
  expect(writeRequests).toBe(0);
});
test("pending sell navigation does not override another page the user opens", async () => {
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await page.locator(".ko-grid-open").nth(1).hover();
  const sell = page
    .locator("#kosmore-root")
    .getByRole("button", { name: "Sell card", exact: true });
  await expect(sell).toBeEnabled();
  holdSlow = true;
  const verification = page.waitForResponse("**/api/collection/42");
  await sell.click();
  // Exercise same-document navigation: the content script remains alive.
  await page.evaluate(() => {
    history.pushState({}, "", "/collection");
  });
  await verification;
  await page.waitForTimeout(100);
  await expect(page).toHaveURL("https://kosmora.io/collection");
  expect(writeRequests).toBe(0);
});
test("friend notes and family tokens save below Collection/Profile and above Between You and survive reload", async () => {
  await page.goto("https://kosmora.io/social?f=batu");
  const editor = page.locator("#kosmore-friend-reminders");
  await expect(editor.getByLabel("Notes", { exact: true })).toBeEnabled();
  await expect(editor.locator(".content")).toHaveAttribute(
    "aria-label",
    "Private reminders for batu",
  );
  expect(
    await editor
      .locator(".section")
      .evaluateAll((sections) =>
        sections.map((s) => s.querySelector("h3")?.textContent),
      ),
  ).toEqual(["Families they like", "Notes"]);
  expect(
    await editor.evaluate((e) => ({
      parent: e.parentElement?.getAttribute("data-testid"),
      links:
        e.previousElementSibling?.previousElementSibling?.classList.contains(
          "sb-links",
        ),
      next: e.nextElementSibling?.textContent,
    })),
  ).toEqual({ parent: "sb-friend-card", links: true, next: "Between you" });
  await editor
    .getByLabel("Notes", { exact: true })
    .fill("Prefers ships. Ask before sending duplicates.");
  const families = editor.getByLabel("Families they like", { exact: true });
  await families.fill("Ships and Boats");
  await families.press("Enter");
  await families.fill("Fish");
  await families.press("Enter");
  await families.fill("fish");
  await editor.getByRole("button", { name: "Add", exact: true }).click();
  await expect(
    editor.getByRole("list", { name: "Preferred families" }).locator("li"),
  ).toHaveCount(2);
  await editor
    .getByRole("button", { name: "Save reminders", exact: true })
    .click();
  await expect(editor.getByRole("status")).toHaveText("Saved locally");
  expect(
    await worker.evaluate(
      async () =>
        (await chrome.storage.local.get("kosmore.friend.fixtureplayer.batu"))[
          "kosmore.friend.fixtureplayer.batu"
        ],
    ),
  ).toEqual({
    schemaVersion: 1,
    notes: "Prefers ships. Ask before sending duplicates.",
    families: ["Ships and Boats", "Fish"],
  });
  await editor.getByLabel("Notes", { exact: true }).fill("Discard this edit");
  await editor
    .getByRole("button", { name: "Remove family Fish", exact: true })
    .click();
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(editor.getByLabel("Notes", { exact: true })).toHaveValue(
    "Prefers ships. Ask before sending duplicates.",
  );
  await expect(
    editor.getByRole("button", { name: "Remove family Fish", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(editor.getByLabel("Notes", { exact: true })).toHaveValue(
    "Prefers ships. Ask before sending duplicates.",
  );
  await expect(
    editor.getByRole("button", {
      name: "Remove family Ships and Boats",
      exact: true,
    }),
  ).toBeVisible();
  await editor.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: "test-results/screenshots/friend-reminders.png",
    fullPage: true,
  });
  await expect(page.locator("body")).toHaveAttribute("data-native-action", "");
  expect(writeRequests).toBe(0);
});
test("reminders follow friend selection and remain separate between signed-in accounts", async () => {
  await page.goto("https://kosmora.io/social");
  const editor = page.locator("#kosmore-friend-reminders");
  const notes = editor.getByLabel("Notes", { exact: true });
  await expect(notes).toBeEnabled();
  await notes.fill("Batu reminder");
  await editor
    .getByRole("button", { name: "Save reminders", exact: true })
    .click();
  await expect(editor.getByRole("status")).toHaveText("Saved locally");
  await page.locator('[data-friend="FriendB"]').click();
  await expect(editor.locator(".content")).toHaveAttribute(
    "aria-label",
    "Private reminders for FriendB",
  );
  await expect(notes).toBeEnabled();
  await expect(notes).toHaveValue("");
  await notes.fill("Other friend reminder");
  await editor
    .getByRole("button", { name: "Save reminders", exact: true })
    .click();
  await expect(editor.getByRole("status")).toHaveText("Saved locally");
  await page.locator('[data-friend="batu"]').click();
  await expect(notes).toHaveValue("Batu reminder");
  account = "OtherPlayer";
  await page.evaluate(() => {
    document.querySelector(".rail a")!.setAttribute("href", "/u/OtherPlayer");
  });
  await expect(notes).toHaveValue("");
  await expect(notes).toBeEnabled();
  await notes.fill("Different account reminder");
  await editor
    .getByRole("button", { name: "Save reminders", exact: true })
    .click();
  await expect(editor.getByRole("status")).toHaveText("Saved locally");
  account = "FixturePlayer";
  await page.evaluate(() => {
    document.querySelector(".rail a")!.setAttribute("href", "/u/FixturePlayer");
  });
  await expect(notes).toHaveValue("Batu reminder");
  expect(
    await worker.evaluate(
      async () =>
        (await chrome.storage.local.get("kosmore.friend.otherplayer.batu"))[
          "kosmore.friend.otherplayer.batu"
        ],
    ),
  ).toMatchObject({ notes: "Different account reminder" });
  expect(writeRequests).toBe(0);
});
test("a save after an account change cannot put a draft into either account's reminders", async () => {
  await page.goto("https://kosmora.io/social?f=batu");
  const editor = page.locator("#kosmore-friend-reminders");
  const notes = editor.getByLabel("Notes", { exact: true });
  await expect(notes).toBeEnabled();
  await notes.fill("Do not save across accounts");
  account = "OtherPlayer";
  await editor
    .getByRole("button", { name: "Save reminders", exact: true })
    .click();
  await expect(editor.getByRole("status")).toContainText(
    "Your account is changing",
  );
  await expect(notes).toBeDisabled();
  expect(
    await worker.evaluate(async () =>
      Object.keys(await chrome.storage.local.get(null)).filter((k) =>
        k.startsWith("kosmore.friend."),
      ),
    ),
  ).toEqual([]);
  expect(writeRequests).toBe(0);
});
test("reminders receive other-tab saves while preserving an unsaved local draft", async () => {
  await page.goto("https://kosmora.io/social?f=batu");
  const editor = page.locator("#kosmore-friend-reminders");
  const notes = editor.getByLabel("Notes", { exact: true });
  await expect(notes).toBeEnabled();
  await worker.evaluate(async () => {
    await chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "From another tab",
        families: ["Fish"],
      },
    });
  });
  await expect(notes).toHaveValue("From another tab");
  await notes.fill("My unsaved draft");
  await worker.evaluate(async () => {
    await chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "Newer remote edit",
        families: ["Ships and Boats"],
      },
    });
  });
  await expect(editor.getByRole("status")).toContainText(
    "Updated in another tab",
  );
  await expect(notes).toHaveValue("My unsaved draft");
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(notes).toHaveValue("Newer remote edit");
  await expect(
    editor.getByRole("button", {
      name: "Remove family Ships and Boats",
      exact: true,
    }),
  ).toBeVisible();
  expect(writeRequests).toBe(0);
});
test("a delayed account read never populates a different friend's editor", async () => {
  await worker.evaluate(async () => {
    await chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "Batu only",
        families: [],
      },
      "kosmore.friend.fixtureplayer.friendb": {
        schemaVersion: 1,
        notes: "FriendB only",
        families: [],
      },
    });
  });
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  let held = false;
  const pause = async (route: Route) => {
    if (!held) {
      held = true;
      await ready;
    }
    await route.fallback();
  };
  await page.route("**/api/me", pause);
  try {
    await page.goto("https://kosmora.io/social?f=batu");
    const editor = page.locator("#kosmore-friend-reminders");
    await expect(editor.getByLabel("Notes", { exact: true })).toBeDisabled();
    await page.locator('[data-friend="FriendB"]').click();
    await expect(editor.getByLabel("Notes", { exact: true })).toHaveValue(
      "FriendB only",
    );
    release();
    await expect(editor.locator(".content")).toHaveAttribute(
      "aria-label",
      "Private reminders for FriendB",
    );
    await expect(editor.getByLabel("Notes", { exact: true })).toHaveValue(
      "FriendB only",
    );
  } finally {
    release();
    await page.unroute("**/api/me", pause);
  }
  expect(writeRequests).toBe(0);
});
test("reminders stay within a narrow screen and disappear on other social subpages", async () => {
  await page.setViewportSize({ width: 650, height: 900 });
  try {
    await page.goto("https://kosmora.io/social?f=batu");
    const editor = page.locator("#kosmore-friend-reminders");
    await expect(editor.getByLabel("Notes", { exact: true })).toBeEnabled();
    const box = await editor.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(650);
    await page.evaluate(() => {
      history.pushState({}, "", "/social?v=give&f=batu");
      document
        .querySelector(".sb-side")!
        .setAttribute("class", "sb-side giving");
    });
    await expect(editor).toHaveCount(0);
    await page.evaluate(() => {
      history.pushState({}, "", "/social?f=batu");
      document.querySelector(".sb-side")!.setAttribute("class", "sb-side");
    });
    await expect(editor).toHaveCount(1);
    expect(writeRequests).toBe(0);
  } finally {
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
});
test("family search accepts only catalog choices and preserves commas in names", async () => {
  await page.goto("https://kosmora.io/social?f=batu");
  const editor = page.locator("#kosmore-friend-reminders");
  const family = editor.getByRole("combobox", {
    name: "Families they like",
    exact: true,
  });
  await family.fill("Invented invalid family");
  await editor.getByRole("button", { name: "Add", exact: true }).click();
  await expect(editor.getByRole("status")).toContainText(
    "Choose a valid family",
  );
  await expect(editor.locator(".tokens li")).toHaveCount(0);
  await family.fill("ducks");
  await expect(
    editor.getByRole("option", {
      name: "Ducks, Geese and Swans · Animals",
      exact: true,
    }),
  ).toBeVisible();
  await family.press("ArrowDown");
  await family.press("Enter");
  await editor
    .getByRole("button", { name: "Save reminders", exact: true })
    .click();
  await expect(editor.getByRole("status")).toHaveText("Saved locally");
  await page.reload();
  await expect(
    editor.getByRole("button", {
      name: "Remove family Ducks, Geese and Swans",
      exact: true,
    }),
  ).toBeVisible();
  await family.fill("cinema");
  await editor
    .getByRole("option", { name: "Cinéma · Arts", exact: true })
    .click();
  await expect(
    editor.getByRole("button", { name: "Remove family Cinéma", exact: true }),
  ).toBeVisible();
  expect(writeRequests).toBe(0);
});
test("a catalog failure preserves old tokens and notes remain editable while retry restores choices", async () => {
  familyCatalogFailure = true;
  await worker.evaluate(async () => {
    await chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "Keep this",
        families: ["Previously entered family"],
      },
    });
  });
  await page.goto("https://kosmora.io/social?f=batu");
  const editor = page.locator("#kosmore-friend-reminders");
  await expect(editor.getByText(/Family list unavailable/)).toBeVisible();
  await expect(
    editor.getByRole("combobox", { name: "Families they like", exact: true }),
  ).toBeDisabled();
  await expect(
    editor.getByRole("button", {
      name: "Remove family Previously entered family",
      exact: true,
    }),
  ).toBeVisible();
  await editor
    .getByLabel("Notes", { exact: true })
    .fill("Notes can still save");
  await editor
    .getByRole("button", { name: "Save reminders", exact: true })
    .click();
  await expect(editor.getByRole("status")).toHaveText("Saved locally");
  familyCatalogFailure = false;
  await editor
    .getByRole("button", { name: "Retry families", exact: true })
    .click();
  await expect(
    editor.getByRole("combobox", { name: "Families they like", exact: true }),
  ).toBeEnabled();
  await expect(
    editor.getByRole("button", {
      name: "Remove family Previously entered family",
      exact: true,
    }),
  ).toBeVisible();
  expect(writeRequests).toBe(0);
});
test("Market is selected by default and Trade matches only current friends' saved families", async () => {
  await worker.evaluate(async () => {
    const r = (families: string[]) => ({
      schemaVersion: 1,
      notes: "private",
      families,
    });
    await chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": r(["Astronomy"]),
      "kosmore.friend.fixtureplayer.friendb": r([
        "Astronomy",
        "Space Exploration",
      ]),
      "kosmore.friend.otherplayer.nomatch": r(["Astronomy"]),
      "kosmore.friend.fixtureplayer.formerfriend": r(["Astronomy"]),
    });
  });
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  const popup = page.locator("#kosmore-root");
  await expect(
    popup.getByRole("tab", { name: "Market", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  const before = await popup.evaluate((e) => ({
    width: (e as HTMLElement).offsetWidth,
    height: (e as HTMLElement).offsetHeight,
  }));
  await popup
    .getByRole("tab", { name: "Market", exact: true })
    .press("ArrowRight");
  await expect(
    popup.getByRole("tab", { name: "My listing history", exact: true }),
  ).toBeFocused();
  await popup
    .getByRole("tab", { name: "My listing history", exact: true })
    .press("ArrowRight");
  await expect(
    popup.getByRole("tab", { name: "Trade", exact: true }),
  ).toBeFocused();
  await expect(
    popup
      .getByRole("list", { name: "Matching friends", exact: true })
      .locator(".friend-name"),
  ).toHaveText(["FriendB", "batu"]);
  await expect(
    popup.getByRole("tabpanel", { name: "Market", exact: true }),
  ).toBeHidden();
  expect(
    await popup.evaluate((e) => ({
      width: (e as HTMLElement).offsetWidth,
      height: (e as HTMLElement).offsetHeight,
    })),
  ).toEqual(before);
  await worker.evaluate(async () => {
    await chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "private",
        families: [],
      },
    });
  });
  await expect(
    popup
      .getByRole("list", { name: "Matching friends", exact: true })
      .locator(".friend-name"),
  ).toHaveText(["FriendB"]);
  await popup.getByRole("tab", { name: "Trade", exact: true }).press("Home");
  await expect(
    popup.getByRole("tabpanel", { name: "Market", exact: true }),
  ).toBeVisible();
  await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
  expect(writeRequests).toBe(0);
});
test("my listing history loads only on demand, keeps native newest order, refreshes and remembers its tab", async () => {
  await pulsarSettings({ hoverTooltipHotkeys: shortcutBindings({ refresh: "KeyR" }) });
  let reads = 0,
    latest = "17000000";
  await page.route("**/api/me/auctions?**", (route) => {
    reads++;
    return route.fulfill({
      json: myListingPage([
        ...(latest === "19000000"
          ? [myListing(79, "42", { startPrice: latest })]
          : []),
        myListing(80, "42", {
          startPrice: "17000000",
          group: "sold",
          state: "sold",
          finalPrice: "99000000",
          veil: true,
        }),
        myListing(81, "46"),
        myListing(82, "42", {
          endsAt: "2026-11-01T10:20:00.000Z",
          startPrice: "11000000",
        }),
      ]),
    });
  });
  try {
    await page.goto("https://kosmora.io/collection");
    await page.locator(".kc-article").hover();
    const popup = page.locator("#kosmore-root");
    await expect(popup.locator(".metric").first()).toBeVisible();
    expect(reads).toBe(0);
    expect(
      await popup
        .getByRole("tab")
        .evaluateAll((tabs) =>
          tabs.map((tab) => tab.getAttribute("aria-label")),
        ),
    ).toEqual(["Market", "My listing history", "Trade", "Notes"]);
    await popup
      .getByRole("tab", { name: "My listing history", exact: true })
      .click();
    const list = popup.getByRole("list", {
      name: "My previous listings",
      exact: true,
    });
    await expect(
      popup.getByText("No saved listings for this card."),
    ).toBeVisible();
    expect(reads).toBe(0);
    await refreshTooltip(popup);
    await expect(list.locator("b")).toHaveText(["$17", "$11"]);
    await expect(list.locator("time").first()).toHaveAttribute(
      "datetime",
      "2026-11-06T16:15:30.000Z",
    );
    expect(reads).toBe(1);
    latest = "19000000";
    await refreshTooltip(popup);
    await expect(list.locator("b").first()).toHaveText("$19");
    expect(reads).toBe(2);
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await worker.evaluate(async () => {
      const saved = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as object;
      await chrome.storage.local.set({
        "kosmore.settings": {
          ...saved,
          statBoxesEnabled: false,
          pinnedAlbumsEnabled: false,
        },
      });
    });
    await mkdir("test-results/screenshots", { recursive: true });
    for (const width of [440, 320]) {
      await worker.evaluate(async (popupWidth) => {
        const saved = (await chrome.storage.local.get("kosmore.settings"))[
          "kosmore.settings"
        ] as object;
        await chrome.storage.local.set({
          "kosmore.settings": { ...saved, popupWidth },
        });
      }, width);
      await expect
        .poll(async () => (await popup.boundingBox())?.width)
        .toBe(width);
      const left = (await list.locator("time").first().boundingBox())!,
        right = (await list.locator("b").first().boundingBox())!;
      expect(left.x + left.width).toBeLessThanOrEqual(right.x);
      await popup.screenshot({
        path: `test-results/screenshots/my-listing-history-${width}.png`,
      });
    }
    await page.reload();
    await page.locator(".kc-article").hover();
    await expect(
      popup.getByRole("tab", { name: "My listing history", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(list.locator("b")).toHaveText(["$19", "$17", "$11"]);
    expect(writeRequests).toBe(0);
  } finally {
    await page.unroute("**/api/me/auctions?**");
  }
});

test("listing performance: history fetches one batch only while selected and loads older matches on demand", async () => {
  await pulsarSettings({ hoverTooltipHotkeys: shortcutBindings({ refresh: "KeyR" }) });
  const limits: number[] = [];
  const all = Array.from({ length: 151 }, (_, i) =>
    myListing(1000 + i, i === 100 ? "42" : "46"),
  );
  await page.route("**/api/me/auctions?**", (route) => {
    const n = Number(new URL(route.request().url()).searchParams.get("unsold"));
    limits.push(n);
    return route.fulfill({
      json: {
        ...myListingPage(all.slice(0, n)),
        groups: { selling: 0, sold: 0, unsold: all.length },
      },
    });
  });
  try {
    await page.goto("https://kosmora.io/collection");
    await page.locator(".kc-article").hover();
    const popup = page.locator("#kosmore-root"),
      history = popup.getByRole("tab", {
        name: "My listing history",
        exact: true,
      });
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await refreshTooltip(popup);
    expect(limits).toEqual([]);
    await history.click();
    const more = popup.getByRole("button", { name: "Load more", exact: true });
    await expect(more).toBeEnabled();
    await expect(
      popup.getByText("No saved listings for this card."),
    ).toBeVisible();
    expect(limits).toEqual([]);
    await more.click();
    await expect(more).toBeEnabled();
    expect(limits).toEqual([50]);
    await mkdir("test-results/screenshots", { recursive: true });
    await popup.screenshot({
      path: "test-results/screenshots/listing-history-incomplete.png",
    });
    await more.click();
    await expect(more).toBeEnabled();
    expect(limits).toEqual([50, 100]);
    await popup.getByRole("tab", { name: "Market", exact: true }).click();
    await refreshTooltip(popup);
    await history.click();
    await expect(more).toBeEnabled();
    expect(limits).toEqual([50, 100]);
    await more.click();
    await expect(popup.locator(".my-listing b")).toHaveText("$17");
    expect(limits).toEqual([50, 100, 151]);
    await expect(more).toHaveCount(0);
    await mkdir("test-results/screenshots", { recursive: true });
    await popup.screenshot({
      path: "test-results/screenshots/listing-history-demand.png",
    });
    await page.reload();
    await page.locator(".kc-article").hover();
    await expect(popup.locator(".my-listing b")).toHaveText("$17");
    expect(limits).toHaveLength(3);
  } finally {
    await page.unroute("**/api/me/auctions?**");
  }
});

test("listing performance: leaving History cancels its fetch and preserves already loaded coverage", async () => {
  let reads = 0,
    release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const all = Array.from({ length: 150 }, (_, i) => myListing(2000 + i));
  await page.route("**/api/me/auctions?**", async (route) => {
    reads++;
    const n = Number(new URL(route.request().url()).searchParams.get("unsold"));
    if (reads === 2) await held;
    await route
      .fulfill({
        json: {
          ...myListingPage(all.slice(0, n)),
          groups: { selling: 0, sold: 0, unsold: 150 },
        },
      })
      .catch(() => {});
  });
  try {
    await page.goto("https://kosmora.io/collection");
    await page.locator(".kc-article").hover();
    const popup = page.locator("#kosmore-root"),
      history = popup.getByRole("tab", {
        name: "My listing history",
        exact: true,
      });
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await history.click();
    await popup.getByRole("button", { name: "Load more", exact: true }).click();
    await expect(popup.locator(".my-listing")).toHaveCount(50);
    const failed = page.waitForEvent(
      "requestfailed",
      (request) => new URL(request.url()).pathname === "/api/me/auctions",
    );
    await popup.getByRole("button", { name: "Load more", exact: true }).click();
    await expect.poll(() => reads).toBe(2);
    await popup.getByRole("tab", { name: "Market", exact: true }).click();
    await failed;
    release();
    await history.click();
    await expect(popup.locator(".my-listing")).toHaveCount(50);
    expect(reads).toBe(2);
    await popup.getByRole("button", { name: "Load more", exact: true }).click();
    await expect(popup.locator(".my-listing")).toHaveCount(100);
    expect(reads).toBe(3);
    await popup.getByRole("button", { name: "Load more", exact: true }).click();
    await expect(popup.locator(".my-listing")).toHaveCount(150);
    expect(reads).toBe(4);
    await page.reload();
    await page.locator(".kc-article").hover();
    await expect(popup.locator(".my-listing")).toHaveCount(100);
    await expect(
      popup.getByRole("button", { name: "Load more", exact: true }),
    ).toBeEnabled();
    expect(reads).toBe(4);
  } finally {
    release();
    await page.unroute("**/api/me/auctions?**");
  }
});

test("listing performance: concurrent game tabs share their in-flight history request", async () => {
  await pulsarSettings({ hoverTooltipHotkeys: shortcutBindings({ refresh: "KeyR" }) });
  let reads = 0,
    release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await context.route("**/api/me/auctions?**", async (route) => {
    reads++;
    await held;
    await route
      .fulfill({ json: myListingPage([myListing(3000)]) })
      .catch(() => {});
  });
  const other = await context.newPage();
  try {
    for (const target of [page, other]) {
      await target.goto("https://kosmora.io/collection");
      await target.locator(".kc-article").hover();
      const popup = target.locator("#kosmore-root");
      if (target === page)
        await popup
          .getByRole("button", { name: "Pin popup", exact: true })
          .click();
      await popup
        .getByRole("tab", { name: "My listing history", exact: true })
        .click();
      await popup.getByText("No saved listings for this card.").waitFor();
      await refreshTooltip(popup);
    }
    await expect.poll(() => reads).toBe(1);
    await page
      .locator("#kosmore-root")
      .getByRole("tab", { name: "Market", exact: true })
      .click();
    release();
    await expect(other.locator("#kosmore-root .my-listing b")).toHaveText(
      "$17",
    );
    expect(reads).toBe(1);
  } finally {
    release();
    await other.close();
    await context.unroute("**/api/me/auctions?**");
  }
});

test("my listing history keeps unavailable and empty states distinct and retries without exposing partial results", async () => {
  await pulsarSettings({ hoverTooltipHotkeys: shortcutBindings({ refresh: "KeyR" }) });
  let fail = true;
  await page.route("**/api/me/auctions?**", (route) =>
    fail
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({ json: myListingPage() }),
  );
  try {
    await page.goto("https://kosmora.io/collection");
    await page.locator(".kc-article").hover();
    const popup = page.locator("#kosmore-root");
    await popup
      .getByRole("tab", { name: "My listing history", exact: true })
      .click();
    await popup.getByText("No saved listings for this card.").waitFor();
    await refreshTooltip(popup);
    await expect(
      popup.getByRole("button", { name: "Retry listing history", exact: true }),
    ).toBeVisible();
    await expect(popup.locator(".my-listing")).toHaveCount(0);
    fail = false;
    await popup
      .getByRole("button", { name: "Retry listing history", exact: true })
      .click();
    await expect(
      popup.getByText("You haven't listed this card yet.", { exact: true }),
    ).toBeVisible();
  } finally {
    await page.unroute("**/api/me/auctions?**");
  }
});

test("Trade has an empty state when no current friend's saved families match", async () => {
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  const popup = page.locator("#kosmore-root");
  await popup.getByRole("tab", { name: "Trade", exact: true }).click();
  await expect(
    popup.getByText(
      "No saved family preferences for your current friends yet.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    popup.getByRole("link", {
      name: "Edit friends' family preferences on Social",
      exact: true,
    }),
  ).toHaveAttribute("href", "/social");
  expect(writeRequests).toBe(0);
});
test("a failed friend read leaves the Market tab usable and offers Retry", async () => {
  await page.route("**/api/friends", (route) =>
    route.fulfill({ status: 503, json: { error: "unavailable" } }),
  );
  try {
    await page.goto("https://kosmora.io/collection");
    await page.locator(".kc-article").hover();
    const popup = page.locator("#kosmore-root");
    await popup.getByRole("tab", { name: "Trade", exact: true }).click();
    await expect(
      popup.getByRole("button", { name: "Retry matches", exact: true }),
    ).toBeVisible();
    await popup.getByRole("tab", { name: "Market", exact: true }).click();
    await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
    expect(writeRequests).toBe(0);
  } finally {
    await page.unroute("**/api/friends");
  }
});
test("card notes persist per subject while switching tabs never resizes the popup", async () => {
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  const popup = page.locator("#kosmore-root");
  const dimensions = () =>
    popup.evaluate((e) => ({
      width: (e as HTMLElement).offsetWidth,
      height: (e as HTMLElement).offsetHeight,
    }));
  await expect(
    popup.getByRole("tab", { name: "Market", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await popup.evaluate((element) =>
    Promise.all(element.getAnimations().map((animation) => animation.finished)),
  );
  const size = await dimensions();
  const commonPosition = () =>
    popup.locator(".stat-area").evaluate((e) => e.getBoundingClientRect().y);
  const statsY = await commonPosition();
  await popup.locator(".tab-content").evaluate((e) => {
    e.scrollTop = e.scrollHeight;
  });
  expect(await commonPosition()).toBe(statsY);
  expect(
    await popup
      .locator(".tab-content")
      .evaluate((e) => e.scrollWidth <= e.clientWidth),
  ).toBe(true);
  expect(
    await popup.locator(".tabs").evaluate((e) => e.getBoundingClientRect().y),
  ).toBeGreaterThan(
    await popup
      .locator(".pinned-albums")
      .evaluate((e) => e.getBoundingClientRect().bottom),
  );
  await popup.getByRole("tab", { name: "Market", exact: true }).press("End");
  await expect(
    popup.getByRole("tab", { name: "Notes", exact: true }),
  ).toBeFocused();
  const input = popup.getByRole("textbox", { name: "Card notes", exact: true });
  await input.fill("Keep one copy for trading.");
  await popup.getByRole("button", { name: "Save notes", exact: true }).click();
  await expect(popup.getByRole("status")).toHaveText("Saved locally");
  expect(await dimensions()).toEqual(size);
  expect(await commonPosition()).toBe(statsY);
  await page.keyboard.press("Escape");
  await page.locator(".kc-article").hover();
  await popup.getByRole("tab", { name: "Notes", exact: true }).click();
  await expect(input).toHaveValue("Keep one copy for trading.");
  expect(writeRequests).toBe(0);
});
test("card market indicators remain independent while tooltip headers use price badges", async () => {
  await worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...saved,
        showActiveAuctionsOverlay: true,
        showSaleHistoryOverlay: true,
      },
    });
  });
  await page.route("**/api/auctions?**", (route) =>
    route.fulfill({
      json: {
        items: [auction(1), auction(2, "46")],
        nextOffset: null,
        total: 2,
      },
    }),
  );
  await page.route("**/api/cards/*/prices?**", (route) => {
    const id = new URL(route.request().url()).pathname.split("/")[3];
    return route.fulfill({ json: prices(id === "43" || id === "46" ? 3 : 0) });
  });
  try {
    await page.goto("https://kosmora.io/collection");
    await page.evaluate(
      (html) => {
        document.querySelector("main")!.innerHTML = html;
      },
      '<h1>Market badges</h1><div style="display:grid;grid-template-columns:repeat(4,160px);gap:20px">' +
        [
          ["42", "Auctions only"],
          ["43", "History only"],
          ["46", "Both signals"],
          ["47", "Neither signal"],
        ]
          .map(
            ([id, name]) =>
              `<a id="card-${id}" href="/card/${id}" style="display:block;color:inherit;text-decoration:none">${face(id, name)}</a>`,
          )
          .join("") +
        "</div>",
    );
    const popup = page.locator("#kosmore-root");
    for (const [id, auctions, history] of [
      ["42", true, false],
      ["43", false, true],
      ["46", true, true],
      ["47", false, false],
    ] as const) {
      const card = page.locator(`#card-${id}`);
      await card.hover();
      await expect(popup.locator("h2")).toHaveText(
        await card.locator(".kc-name").innerText(),
      );
      await expect(
        card.locator("[data-kosmore-card-overlays] .auction"),
      ).toHaveCount(auctions ? 1 : 0);
      await expect(
        card.locator("[data-kosmore-card-overlays] .sale"),
      ).toHaveCount(history ? 1 : 0);
      await expect(
        popup.locator(".header-signals .auction,.header-signals .sale"),
      ).toHaveCount(0);
      await expect(popup.locator(".last-sold")).toHaveText(
        history ? "Last Sale: $12.00" : "Last Sale: -",
      );
      await expect(popup.locator(".listed-for")).toHaveText(
        auctions ? "Listed For: $10" : "Listed For: -",
      );
      await page.keyboard.press("Escape");
      await page.mouse.move(10, 10);
    }
    await page.locator("#card-46").hover();
    await expect(popup.locator(".header-prices .sale")).toBeVisible();
    await expect(popup.locator(".header-prices .auction")).toBeVisible();
    const paths = await popup
      .locator(".header-prices svg path")
      .evaluateAll((elements) => elements.map((e) => e.getAttribute("d")));
    expect(new Set(paths).size).toBe(2);
    await mkdir("test-results/screenshots", { recursive: true });
    await page.screenshot({
      path: "test-results/screenshots/auction-history-badges.png",
    });
    expect(writeRequests).toBe(0);
  } finally {
    await page.unroute("**/api/auctions?**");
    await page.unroute("**/api/cards/*/prices?**");
  }
});
test("For Sale marks only your listings, centers in albums and honors overlay settings", async () => {
  await worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...saved,
        showOnSaleOverlay: true,
        showSaleHistoryOverlay: true,
        showActiveAuctionsOverlay: true,
        showFriendInterestOverlay: true,
        showQuestOverlay: true,
      },
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "",
        families: ["Astronomy"],
      },
    });
  });
  const marketFixtures = await Promise.all(["42", "43"].map(id => {
    const data = parseServicesCard(serviceDetails(id), id);
    data.families = [{ id: "space.astronomy", name: "Astronomy" }];
    data.quests = ["wanderers"];
    return mockServiceCard(worker, data, id === "42" ? [{
      id: id.padStart(24, "0"), finish: "plain", startPrice: "7500000", endsAt: "2099-01-01",
    }] : []);
  }));
  const options = await context.newPage();
  try {
    const albumUrl = `https://kosmora.io/albums/${ALBUM_A}`;
    await page.route(albumUrl, (route) =>
      route.fulfill({ contentType: "text/html", body: fixture("page") }),
    );
    const showCards = () =>
      page.evaluate(
        (html) => {
          document.querySelector("main")!.innerHTML = html;
        },
        "<style>.kc-window > .kc-img { display:block }</style>" +
          '<h1>For Sale overlay</h1><div style="display:flex;gap:20px">' +
          ["42", "43"]
            .map(
              (id) =>
                `<a id="card-${id}" href="/card/${id}" style="display:block;width:200px">${face(id)}</a>`,
            )
            .join("") +
          "</div>",
      );
    await page.goto("https://kosmora.io/collection");
    await showCards();
    const own = page.locator("#card-42"),
      label = own.locator("[data-kosmore-card-overlays] .on-sale");
    await expect(label).toHaveText("For Sale");
    await expect(label).toHaveAttribute(
      "aria-label",
      "You have this finish for sale on the market",
    );
    await expect(
      own.locator("[data-kosmore-card-overlays] .signal-badge"),
    ).toHaveCount(4);
    await expect(
      page.locator("#card-43 [data-kosmore-card-overlays] .auction"),
    ).toBeVisible();
    await expect(
      page.locator("#card-43 [data-kosmore-card-overlays] .on-sale"),
    ).toHaveCount(0);
    const checkAlignment = async () => {
      const bounds = (await own
          .locator("[data-kosmore-card-overlays]")
          .boundingBox())!,
        sale = (await label.boundingBox())!,
        icons = await own
          .locator("[data-kosmore-card-overlays] .top-row .signal-badge")
          .all();
      expect(Math.abs(sale.x - bounds.x)).toBeLessThanOrEqual(1);
      for (const icon of icons) {
        const box = (await icon.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(bounds.x);
        expect(box.x + box.width).toBeLessThanOrEqual(
          bounds.x + bounds.width + 1,
        );
        expect(box.y).toBeGreaterThanOrEqual(bounds.y);
        expect(box.y + box.height).toBeLessThan(bounds.y + bounds.height / 2);
        if (box.y < sale.y + sale.height)
          expect(box.x).toBeGreaterThanOrEqual(sale.x + sale.width + 3);
      }
      expect(
        await own
          .locator(".top-row .signal-badge")
          .evaluateAll((badges) =>
            badges.map((b) =>
              [...b.classList].find((c) =>
                ["quest", "sale", "auction"].includes(c),
              ),
            ),
          ),
      ).toEqual(["sale", "auction"]);
      const friend = (await own.locator(".bottom-row .friend").boundingBox())!;
      const quest = (await own.locator(".bottom-row .quest").boundingBox())!;
      expect(quest.x + quest.width).toBeLessThan(friend.x);
      expect(Math.abs(quest.y - friend.y)).toBeLessThanOrEqual(1);
      expect(
        Math.abs(friend.x + friend.width - bounds.x - bounds.width),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(friend.y + friend.height - bounds.y - bounds.height),
      ).toBeLessThanOrEqual(1);
      const right = (await icons.at(-1)!.boundingBox())!;
      expect(
        Math.abs(bounds.x + bounds.width - (right.x + right.width)),
      ).toBeLessThanOrEqual(1);
      expect(
        await label.evaluate((el) => getComputedStyle(el).backgroundColor),
      ).toBe("rgb(0, 0, 0)");
      expect(await label.evaluate((el) => getComputedStyle(el).color)).toBe(
        "rgb(255, 255, 255)",
      );
      expect(
        await label.evaluate((el) => getComputedStyle(el).borderColor),
      ).toBe("rgb(255, 255, 255)");
    };
    for (const width of [200, 160, 144]) {
      await own.evaluate((el, width) => (el.style.width = `${width}px`), width);
      await checkAlignment();
    }
    await mkdir("test-results/screenshots", { recursive: true });
    await page.screenshot({
      path: "test-results/screenshots/for-sale-overlay.png",
    });
    // Overlay elements must not intercept the card's normal hover behavior.
    const labelBox = (await label.boundingBox())!;
    await page.mouse.move(
      labelBox.x + labelBox.width / 2,
      labelBox.y + labelBox.height / 2,
    );
    await expect(page.locator("#kosmore-root h2")).toHaveText(
      "Northern Lights",
    );
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    const toggle = options.getByLabel("Show For Sale label on cards", {
      exact: true,
    });
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await options
      .locator("#card-overlays")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(label).toHaveCount(0);
    await expect(
      own.locator("[data-kosmore-card-overlays] .auction"),
    ).toBeVisible();
    await toggle.check();
    await options
      .locator("#card-overlays")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(label).toBeVisible();

    await page.goto(albumUrl);
    await showCards();
    await expect(label).toBeVisible();
    await expect(label).toHaveCSS("background-color", "rgba(0, 0, 0, 0.62)");
    await expect(page.locator("#card-43 .on-sale")).toHaveCount(0);
    await own.locator("footer").evaluate((footer) => {
      footer.style.minHeight = "55px";
    });
    for (const width of [200, 144]) {
      await own.evaluate((el, width) => (el.style.width = `${width}px`), width);
      const bounds = (await own.locator(".kc-img").boundingBox())!;
      const sale = (await label.boundingBox())!;
      expect(
        Math.abs(sale.x + sale.width / 2 - bounds.x - bounds.width / 2),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(sale.y + sale.height / 2 - bounds.y - bounds.height / 2),
      ).toBeLessThanOrEqual(1);
      expect(sale.width).toBeGreaterThan(55);
      expect(sale.width).toBeLessThan(bounds.width);
    }
    await expect(label).toHaveCSS("pointer-events", "none");
    await page.screenshot({
      path: "test-results/screenshots/album-for-sale-overlay.png",
    });
    await options.getByLabel("Enable card overlays", { exact: true }).uncheck();
    await expect(page.locator("[data-kosmore-card-overlays]")).toHaveCount(0);
    await expect(toggle).toBeDisabled();
    expect(writeRequests).toBe(0);
  } finally {
    await options.close();
    for (const handle of marketFixtures) await handle.evaluate(remove => remove());
  }
});
test("market overlays show sale and listing prices at top right and quest before friends at bottom right with independent price switches", async () => {
  await worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...saved,
        showSaleHistoryOverlay: true,
        showActiveAuctionsOverlay: true,
        showFriendInterestOverlay: true,
        showQuestOverlay: true,
      },
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "",
        families: ["Astronomy"],
      },
    });
  });
  await page.route("**/api/cards/*/prices?**", async (route) => {
    const finish = new URL(route.request().url()).searchParams.get("finish");
    const data = prices(1);
    data.prices.sales[0].price = finish === "veil" ? "99000000" : "12000000";
    data.prices.sales[0].soldAt = new Date(
      Date.now() - (finish === "veil" ? 3600000 : 86400000),
    ).toISOString();
    await route.fulfill({ json: data });
  });
  await page.route("**/api/auctions?**", async (route) => {
    await route.fulfill({
      json: {
        items: [
          auction(1, "42", { startPrice: "1000000", bestBid: "25000000" }),
          auction(2, "42", { startPrice: "8000000" }),
          auction(3, "43", { startPrice: "1" }),
          auction(4, "42", { startPrice: "1", state: "sold" }),
        ],
        nextOffset: null,
      },
    });
  });
  const options = await context.newPage();
  try {
    await page.goto("https://kosmora.io/collection");
    const card = page.locator(".kc-article"),
      overlay = card.locator("[data-kosmore-card-overlays]"),
      sale = overlay.locator(".top-row .sale"),
      gavel = overlay.locator(".top-row .auction");
    await expect(sale.locator(".badge-price")).toHaveText("$99");
    await expect(gavel.locator(".badge-price")).toHaveText("$8");
    await expect(overlay.locator(".bottom-row .quest")).toHaveCount(1);
    await expect(
      overlay.locator(
        ".bottom-row .sale,.bottom-row .auction,.top-row .friend,.top-row .quest",
      ),
    ).toHaveCount(0);
    const alignment = async () => {
      const bounds = (await overlay.boundingBox())!,
        history = (await sale.boundingBox())!,
        auction = (await gavel.boundingBox())!;
      const quest = (await overlay
        .locator(".bottom-row .quest")
        .boundingBox())!;
      expect(Math.abs(history.y - bounds.y)).toBeLessThanOrEqual(1);
      expect(auction.x).toBeGreaterThan(history.x + history.width);
      expect(Math.abs(history.y - auction.y)).toBeLessThanOrEqual(1);
      expect(
        Math.abs(auction.x + auction.width - bounds.x - bounds.width),
      ).toBeLessThanOrEqual(1);
      const friend = (await overlay
        .locator(".bottom-row .friend")
        .boundingBox())!;
      expect(quest.x + quest.width).toBeLessThan(friend.x);
      expect(Math.abs(quest.y - friend.y)).toBeLessThanOrEqual(1);
      expect(
        Math.abs(friend.x + friend.width - bounds.x - bounds.width),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(friend.y + friend.height - bounds.y - bounds.height),
      ).toBeLessThanOrEqual(1);
      for (const icon of await overlay.locator(".top-row .signal-badge").all())
        expect(
          Math.abs((await icon.boundingBox())!.y - bounds.y),
        ).toBeLessThanOrEqual(1);
      expect(
        await gavel.evaluate((el) => getComputedStyle(el).borderColor),
      ).toBe("rgb(255, 113, 133)");
    };
    await mkdir("test-results/screenshots", { recursive: true });
    for (const width of [270, 144]) {
      await page
        .locator('a[href="/card/42"]')
        .evaluate((el, width) => (el.style.width = `${width}px`), width);
      await alignment();
      await card.screenshot({
        path: `test-results/screenshots/overlay-prices-${width}.png`,
      });
    }
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    const lastPrice = options.getByRole("switch", {
        name: "Show price",
        exact: true,
      }),
      listingPrice = options.getByRole("switch", {
        name: "Show lowest listed price",
        exact: true,
      }),
      save = options.locator("#card-overlays").getByRole("button", {
        name: "Save",
        exact: true,
      });
    await options
      .getByRole("link", { name: "Card Overlays", exact: true })
      .click();
    await options.screenshot({
      path: "test-results/screenshots/overlay-price-settings.png",
    });
    await options.setViewportSize({ width: 390, height: 900 });
    await options
      .getByRole("link", { name: "Card Overlays", exact: true })
      .click();
    await options.screenshot({
      path: "test-results/screenshots/overlay-price-settings-390.png",
    });
    expect(
      await options.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await options.setViewportSize({ width: 1440, height: 1000 });
    await expect(lastPrice).toBeChecked();
    await expect(listingPrice).toBeChecked();
    await expect(
      options
        .locator("#card-overlays")
        .getByText(
          "Show the selected sale price beside the gavel.",
          { exact: true },
        ),
    ).toBeVisible();
    await lastPrice.uncheck();
    await save.click();
    await expect(sale.locator(".badge-price")).toHaveCount(0);
    await expect(gavel.locator(".badge-price")).toHaveText("$8");
    await listingPrice.uncheck();
    await save.click();
    await expect(gavel.locator(".badge-price")).toHaveCount(0);
    await expect(sale).toBeVisible();
    await expect(gavel).toBeVisible();
    await alignment();
    await options
      .getByLabel("Show sale history icon on cards", { exact: true })
      .uncheck();
    await expect(lastPrice).toBeDisabled();
    await options
      .getByLabel("Show active auctions icon on cards", { exact: true })
      .uncheck();
    await expect(listingPrice).toBeDisabled();
    await options
      .locator("#card-overlays")
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(lastPrice).toBeEnabled();
    await expect(listingPrice).toBeEnabled();
    await expect(lastPrice).not.toBeChecked();
    await expect(listingPrice).not.toBeChecked();
    await options.reload();
    await expect(lastPrice).not.toBeChecked();
    await expect(listingPrice).not.toBeChecked();
    expect(writeRequests).toBe(0);
  } finally {
    await options.close();
    await page.unroute("**/api/cards/*/prices?**");
    await page.unroute("**/api/auctions?**");
  }
});
test("saved settings independently remove the four card overlays in existing tabs", async () => {
  await worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...settings,
        showSaleHistoryOverlay: true,
        showActiveAuctionsOverlay: true,
        showFriendInterestOverlay: true,
        showQuestOverlay: true,
      },
    });
  });
  await worker.evaluate(async () => {
    await chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "",
        families: ["Astronomy"],
      },
    });
  });
  await page.goto("https://kosmora.io/collection");
  await expect(
    page.locator("[data-kosmore-card-overlays] .sale"),
  ).toBeVisible();
  await expect(
    page.locator("[data-kosmore-card-overlays] .auction"),
  ).toBeVisible();
  await expect(
    page.locator("[data-kosmore-card-overlays] .friend"),
  ).toBeVisible();
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options
    .getByLabel("Show sale history icon on cards", { exact: true })
    .uncheck();
  await options
    .locator("#card-overlays")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await expect(page.locator("[data-kosmore-card-overlays] .sale")).toHaveCount(
    0,
  );
  await expect(
    page.locator("[data-kosmore-card-overlays] .auction"),
  ).toBeVisible();
  await options
    .getByLabel("Show active auctions icon on cards", { exact: true })
    .uncheck();
  await options
    .locator("#card-overlays")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await expect(
    page.locator("[data-kosmore-card-overlays] .auction"),
  ).toHaveCount(0);
  await expect(
    page.locator("[data-kosmore-card-overlays] .friend"),
  ).toBeVisible();
  await options
    .getByLabel("Show interested friends icon on cards", { exact: true })
    .uncheck();
  await options
    .locator("#card-overlays")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await expect(
    page.locator("[data-kosmore-card-overlays] .quest"),
  ).toBeVisible();
  await options
    .getByLabel("Show quest icon on cards", { exact: true })
    .uncheck();
  await options
    .locator("#card-overlays")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await expect(page.locator("[data-kosmore-card-overlays]")).toHaveCount(0);
  await options.close();
  expect(writeRequests).toBe(0);
});
test("popup dimensions and dismiss delay save, cancel and apply in an open tab", async () => {
  await mkdir("test-results/screenshots", { recursive: true });
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  const popup = page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    const width = options.getByLabel("Tooltip width", { exact: true });
    const height = options.getByLabel("Tooltip height", { exact: true });
    const dismiss = options.getByLabel("Dismiss delay", { exact: true });
    await expect(width).toHaveValue("440");
    await width.fill("100");
    await options
      .locator("#hover-tooltip")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(
      options
        .getByRole("region", { name: "tooltip settings", exact: true })
        .getByRole("status"),
    ).toContainText("Choose a tooltip width");
    await width.fill("560");
    await height.fill("760");
    await dismiss.fill("1200");
    await options
      .locator("#hover-tooltip")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(
      options
        .getByRole("region", { name: "tooltip settings", exact: true })
        .getByRole("status"),
    ).toContainText("Saved.");
    await expect
      .poll(async () => {
        const bounds = await popup.boundingBox();
        return { width: bounds?.width, height: bounds?.height };
      })
      .toEqual({ width: 560, height: 760 });
    await width.fill("600");
    await dismiss.fill("0");
    await options
      .locator("#hover-tooltip")
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(width).toHaveValue("560");
    await expect(dismiss).toHaveValue("1200");
    await options.reload();
    await expect(height).toHaveValue("760");
    await expect(dismiss).toHaveValue("1200");
    await options.screenshot({
      path: "test-results/screenshots/popup-settings.png",
      fullPage: true,
    });
  } finally {
    await options.close();
  }
  expect(writeRequests).toBe(0);
});
test("the configured dismiss delay starts after leaving and cancels on reentry", async () => {
  await worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": { ...settings, dismissDelayMs: 1000 },
    });
  });
  await page.goto("https://kosmora.io/collection");
  const card = page.locator(".kc-article"),
    popup = page.locator("#kosmore-root");
  await card.hover();
  await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
  await page.mouse.move(10, 10);
  await page.waitForTimeout(350);
  await expect(popup).toBeVisible();
  await card.hover();
  await page.waitForTimeout(750);
  await expect(popup).toBeVisible();
  await page.mouse.move(10, 10);
  await expect(popup).toHaveCount(0);
  expect(writeRequests).toBe(0);
});
test("a pinned popup drags, stays visible, and updates cards without moving or accepting stale results", async () => {
  await pulsarSettings({ hoverTooltipHotkeys: shortcutBindings({ refresh: "KeyR" }) });
  await mkdir("test-results/screenshots", { recursive: true });
  holdSlow = true;
  await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await page.locator(".ko-grid-open").first().hover();
  const popup = page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await expect(
    popup.getByRole("button", { name: "Unpin popup", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  const before = (await popup.boundingBox())!;
  const header = (await popup.locator(".top").boundingBox())!;
  await page.mouse.move(header.x + 35, header.y + 20);
  await page.mouse.down();
  await page.mouse.move(1020, 45, { steps: 8 });
  await page.mouse.up();
  const moved = (await popup.boundingBox())!;
  expect(moved.x).toBeGreaterThan(before.x + 100);
  await popup.getByRole("tab", { name: "Trade", exact: true }).click();
  await page.mouse.move(10, 10);
  await expect(popup).toBeVisible();
  await page.locator(".ko-grid-open").nth(3).hover();
  await expect(popup.locator("h2")).toHaveText("Andromeda");
  await expect(popup.locator(".subtitle")).toContainText("No. 46");
  await expect(
    popup.getByRole("tab", { name: "Trade", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(
    popup.getByRole("button", { name: "Unpin popup", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(700);
  await expect(popup.locator(".subtitle")).toContainText("No. 46");
  const updated = (await popup.boundingBox())!;
  expect(updated).toEqual(moved);
  await popup.getByRole("tab", { name: "Market", exact: true }).click();
  await refreshTooltip(popup);
  await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
  expect(await popup.boundingBox()).toEqual(moved);
  await page.screenshot({ path: "test-results/screenshots/pinned-popup.png" });
  await page.evaluate(() => {
    document.querySelectorAll(".ko-grid > li")[3].remove();
  });
  await expect(popup).toBeVisible();
  await page.setViewportSize({ width: 650, height: 700 });
  await expect
    .poll(async () => {
      const clamped = (await popup.boundingBox())!;
      return clamped.x + clamped.width;
    })
    .toBeLessThanOrEqual(650);
  await expect
    .poll(async () => {
      const clamped = (await popup.boundingBox())!;
      return clamped.y + clamped.height;
    })
    .toBeLessThanOrEqual(700);
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 1000 });
  expect(writeRequests).toBe(0);
});
test("unpin restores automatic dismissal and Close also dismisses a pinned popup", async () => {
  await page.goto("https://kosmora.io/collection");
  const popup = page.locator("#kosmore-root");
  await page.locator(".kc-article").hover();
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await popup.getByRole("button", { name: "Unpin popup", exact: true }).click();
  await page.locator("h1").click();
  await expect(popup).toHaveCount(0);
  await page.locator(".kc-article").hover();
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await popup
    .getByRole("button", { name: "Close KosMore popup", exact: true })
    .click();
  await expect(popup).toHaveCount(0);
  expect(writeRequests).toBe(0);
});
test("the smallest popup keeps its tabs and footer accessible by scrolling", async () => {
  await mkdir("test-results/screenshots", { recursive: true });
  await worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": { ...settings, popupWidth: 320, popupHeight: 480 },
    });
  });
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  const popup = page.locator("#kosmore-root");
  await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const bounds = (await popup.boundingBox())!;
  expect({ width: bounds.width, height: bounds.height }).toEqual({
    width: 320,
    height: 480,
  });
  await popup.getByRole("tab", { name: "Notes", exact: true }).click();
  await popup
    .getByRole("textbox", { name: "Card notes", exact: true })
    .fill("Notes at the smallest size");
  await popup.getByRole("button", { name: "Save notes", exact: true }).click();
  await expect(popup.getByRole("status")).toHaveText("Saved locally");
  await popup
    .getByRole("button", { name: "Settings", exact: true })
    .scrollIntoViewIfNeeded();
  await expect(
    popup.getByRole("button", { name: "Settings", exact: true }),
  ).toBeInViewport();
  for (const name of ["Sell card", "Gift card", "Trade card"])
    await expect(
      popup.getByRole("button", { name, exact: true }),
    ).toBeInViewport();
  expect(
    await popup.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: "test-results/screenshots/small-popup.png" });
  const [options] = await Promise.all([
    context.waitForEvent("page"),
    popup.getByRole("button", { name: "Settings", exact: true }).click(),
  ]);
  try {
    await expect(options).toHaveURL(
      `chrome-extension://${extensionId}/options.html`,
    );
  } finally {
    await options.close();
  }
  expect(writeRequests).toBe(0);
});
test("all navigation hotkeys open their destination, including both market views and the alerts dialog", async () => {
  await worker.evaluate(
    async (ids) => {
      const settings = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as Record<string, unknown>;
      const hotkeys = Object.fromEntries(
        ids.map((id, i) => [
          id,
          {
            code: `Key${String.fromCharCode(65 + i)}`,
            ctrl: false,
            alt: true,
            shift: true,
            meta: false,
          },
        ]),
      );
      await chrome.storage.local.set({
        "kosmore.settings": { ...settings, enabled: false, hotkeys },
      });
    },
    NAVIGATION.map((item) => item.id),
  );
  for (const [index, item] of NAVIGATION.entries()) {
    await page.goto("https://kosmora.io/collection");
    await expect(async () => {
      await page.keyboard.press(
        `Alt+Shift+Key${String.fromCharCode(65 + index)}`,
      );
      if (item.id === "marketAlerts")
        await expect(
          page.getByRole("dialog", { name: "Market Alerts" }),
        ).toBeVisible({ timeout: 1000 });
      else
        await expect(page).toHaveURL(
          `https://kosmora.io${item.path ?? "/u/FixturePlayer"}`,
          { timeout: 1000 },
        );
    }).toPass({ timeout: 6000 });
  }
  expect(writeRequests).toBe(0);
});
test("Market Alerts works on the current market page and with the older search-bell layout", async () => {
  await worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...settings,
        hotkeys: {
          marketAlerts: {
            code: "KeyA",
            ctrl: false,
            alt: true,
            shift: true,
            meta: false,
          },
        },
      },
    });
  });
  for (const legacy of [false, true]) {
    legacyMarket = legacy;
    await page.goto("https://kosmora.io/market");
    await expect(async () => {
      await page.keyboard.press("Alt+Shift+KeyA");
      await expect(
        page.getByRole("dialog", { name: "Market Alerts" }),
      ).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 6000 });
    await expect(page).toHaveURL("https://kosmora.io/market");
  }
  expect(writeRequests).toBe(0);
});
test("hotkeys ignore typing, shadow editors, composition, repeats, and extra modifiers", async () => {
  await worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...settings,
        hotkeys: {
          home: {
            code: "KeyH",
            ctrl: false,
            alt: false,
            shift: false,
            meta: false,
          },
        },
      },
    });
  });
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  const popup = page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await popup.getByRole("tab", { name: "Notes", exact: true }).click();
  const notes = popup.getByRole("textbox", { name: "Card notes", exact: true });
  await notes.fill("");
  await notes.press("h");
  await expect(notes).toHaveValue("h");
  await page.evaluate(() => {
    const fields = document.createElement("div");
    fields.id = "hotkey-inputs";
    fields.innerHTML =
      '<input aria-label="Search cards"><select aria-label="Filter"><option>One</option></select><div contenteditable="true" role="textbox" aria-label="Rich notes"></div>';
    document.body.prepend(fields);
  });
  await page
    .getByRole("textbox", { name: "Search cards", exact: true })
    .press("h");
  await page
    .getByRole("textbox", { name: "Rich notes", exact: true })
    .press("h");
  await page.getByRole("combobox", { name: "Filter", exact: true }).press("h");
  await page.locator("h1").click();
  await page.evaluate(() => {
    for (const options of [
      { repeat: true },
      { isComposing: true },
      { ctrlKey: true },
    ])
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "h",
          code: "KeyH",
          bubbles: true,
          composed: true,
          ...options,
        }),
      );
  });
  await page.keyboard.press("Shift+H");
  await expect(page).toHaveURL("https://kosmora.io/collection");
  await page.keyboard.press("h");
  await expect(page).toHaveURL("https://kosmora.io/home");
  expect(writeRequests).toBe(0);
});
test("shortcut recording detects conflicts and group saves preserve other drafts", async () => {
  await mkdir("test-results/screenshots", { recursive: true });
  await page.goto("https://kosmora.io/collection");
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    const hotkeys = options.locator("#hotkeys");
    const record = (label: string) =>
      hotkeys.getByRole("button", {
        name: `Set shortcut for ${label}`,
        exact: true,
      });
    await expect(hotkeys.locator("#navigation-hotkeys .hotkey-row")).toHaveCount(NAVIGATION.length);
    await options.getByLabel("Tooltip width", { exact: true }).fill("600");
    await record("Home").click();
    await record("Home").press("Alt+Shift+H");
    await record("Collection").click();
    await record("Collection").press("Alt+Shift+H");
    await hotkeys.getByRole("button", { name: "Save", exact: true }).click();
    await expect(hotkeys.getByRole("status")).toContainText(
      "Home and Collection both use",
    );
    await hotkeys
      .getByRole("button", {
        name: "Clear shortcut for Collection",
        exact: true,
      })
      .click();
    await record("Atlas").click();
    await record("Atlas").press("Escape");
    await expect(record("Atlas")).toHaveText("Not set");
    await hotkeys.getByRole("button", { name: "Save", exact: true }).click();
    await expect(hotkeys.getByRole("status")).toContainText("Saved.");
    const stored = await worker.evaluate(
      async () =>
        (await chrome.storage.local.get("kosmore.settings"))[
          "kosmore.settings"
        ] as { popupWidth: number; hotkeys: object },
    );
    expect(stored.popupWidth).toBe(440);
    expect(Object.keys(stored.hotkeys)).toEqual(["home"]);
    await record("Atlas").click();
    await record("Atlas").press("Alt+Shift+X");
    await options
      .locator("#hover-tooltip")
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(
      options.getByLabel("Tooltip width", { exact: true }),
    ).toHaveValue("440");
    await expect(record("Atlas")).toHaveText("Alt + Shift + X");
    await options
      .getByLabel("Show sale history icon on cards", { exact: true })
      .check();
    await options
      .locator("#card-overlays")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(
      options
        .getByRole("region", { name: "overlay settings", exact: true })
        .getByRole("status"),
    ).toContainText("Saved.");
    await hotkeys.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(record("Atlas")).toHaveText("Not set");
    await options.getByLabel("Show Min Price", { exact: true }).uncheck();
    await options
      .locator("#stat-boxes")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(
      options
        .getByRole("region", { name: "stat layout", exact: true })
        .getByRole("status"),
    ).toContainText("Saved.");
    await hotkeys.screenshot({
      path: "test-results/screenshots/navigation-hotkeys.png",
    });
    await options
      .getByRole("region", { name: "tooltip settings", exact: true })
      .screenshot({ path: "test-results/screenshots/popup-group-save.png" });
    await page.locator("h1").click();
    await page.keyboard.press("Alt+Shift+H");
    await expect(page).toHaveURL("https://kosmora.io/home");
    await hotkeys
      .getByRole("button", { name: "Clear shortcut for Home", exact: true })
      .click();
    await hotkeys.getByRole("button", { name: "Save", exact: true }).click();
    await expect(hotkeys.getByRole("status")).toContainText("Saved.");
    await options.reload();
    await expect(record("Home")).toHaveText("Not set");
    await expect(
      options.getByLabel("Show sale history icon on cards", { exact: true }),
    ).toBeChecked();
    await expect(
      options.getByLabel("Show Min Price", { exact: true }),
    ).not.toBeChecked();
  } finally {
    await options.close();
  }
  expect(writeRequests).toBe(0);
});
test("pinned albums use three columns at default and minimum popup widths", async () => {
  await mkdir("test-results/screenshots", { recursive: true });
  const extras = [
    "00000000-0000-4000-8000-000000000003",
    "00000000-0000-4000-8000-000000000004",
  ];
  await page.route("**/api/albums**", async (route) => {
    await route.fulfill({
      json: {
        albums: [
          ...albums().albums,
          ...extras.map((id, i) => ({
            id,
            name:
              i === 0
                ? "An extra album with a very long name that must stay on one line"
                : `Extra album ${i + 1}`,
            items: 2,
            contains: false,
            containsCount: 0,
          })),
        ],
      },
    });
  });
  try {
    await worker.evaluate(
      async (ids) => {
        const settings = (await chrome.storage.local.get("kosmore.settings"))[
          "kosmore.settings"
        ] as Record<string, unknown>;
        await chrome.storage.local.set({
          "kosmore.settings": {
            ...settings,
            pinnedAlbums: { fixtureplayer: ids },
          },
        });
      },
      [ALBUM_A, ALBUM_B, ...extras],
    );
    await page.goto("https://kosmora.io/collection");
    await page.locator(".kc-article").hover();
    const popup = page.locator("#kosmore-root");
    await expect(popup.locator(".albums button")).toHaveCount(4);
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    for (const width of [440, 320]) {
      await worker.evaluate(async (popupWidth) => {
        const settings = (await chrome.storage.local.get("kosmore.settings"))[
          "kosmore.settings"
        ] as Record<string, unknown>;
        await chrome.storage.local.set({
          "kosmore.settings": { ...settings, popupWidth },
        });
      }, width);
      await expect
        .poll(async () => (await popup.boundingBox())?.width)
        .toBe(width);
      const buttons = await popup
        .locator(".albums button")
        .evaluateAll((elements) =>
          elements.map((element) => {
            const r = element.getBoundingClientRect();
            return { x: r.x, y: r.y };
          }),
        );
      expect(buttons[0].y).toBe(buttons[1].y);
      expect(buttons[1].y).toBe(buttons[2].y);
      expect(buttons[3].y).toBeGreaterThan(buttons[0].y);
      expect(buttons[3].x).toBe(buttons[0].x);
      const longName = popup.locator(".album-name").nth(2);
      await expect(longName).toHaveCSS("white-space", "nowrap");
      await expect(longName).toHaveCSS("text-overflow", "ellipsis");
      expect(
        await longName.evaluate((el) => el.scrollWidth > el.clientWidth),
      ).toBe(true);
      await popup.screenshot({
        path: `test-results/screenshots/three-albums-${width}.png`,
      });
    }
  } finally {
    await page.unroute("**/api/albums**");
  }
  expect(writeRequests).toBe(0);
});
test("My Profile uses the current account and a delayed lookup cannot override later navigation", async () => {
  await worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...settings,
        hotkeys: {
          profile: {
            code: "KeyP",
            ctrl: false,
            alt: true,
            shift: true,
            meta: false,
          },
        },
      },
    });
  });
  account = "OtherPlayer";
  await page.goto("https://kosmora.io/collection");
  await expect(async () => {
    await page.keyboard.press("Alt+Shift+P");
    await expect(page).toHaveURL("https://kosmora.io/u/OtherPlayer", {
      timeout: 1000,
    });
  }).toPass({ timeout: 6000 });
  let release!: () => void, started!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  const pause = async (route: Route) => {
    started();
    await held;
    await route.fallback();
  };
  await page.goto("https://kosmora.io/collection");
  await page.route("**/api/me", pause);
  try {
    await page.keyboard.press("Alt+Shift+P");
    await ready;
    await page.evaluate(() => history.pushState({}, "", "/atlas"));
    release();
    await page.waitForTimeout(200);
    await expect(page).toHaveURL("https://kosmora.io/atlas");
  } finally {
    release();
    await page.unroute("**/api/me", pause);
  }
  expect(writeRequests).toBe(0);
});
test("new tabs inherit the last interacted tab’s pin and position while open tabs keep their own", async () => {
  await mkdir("test-results/screenshots", { recursive: true });
  await worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": { ...settings, popupHeight: 640 },
    });
  });
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  const popup = page.locator("#kosmore-root");
  await expect(popup.locator(".last-sold")).toBeVisible();
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const header = (await popup.locator(".top").boundingBox())!;
  await page.mouse.move(header.x + 25, header.y + 20);
  await page.mouse.down();
  await page.mouse.move(925, 120, { steps: 5 });
  await page.mouse.up();
  const pinned = (await popup.boundingBox())!;
  await expect
    .poll(() =>
      worker.evaluate(async () =>
        (await chrome.storage.local.get("kosmore.popupPin"))["kosmore.popupPin"],
      ),
    )
    .toMatchObject({ pinned: true, position: { left: pinned.x, top: pinned.y } });
  await page.mouse.move(10, 10);
  await page.goto("https://kosmora.io/home");
  await expect(
    popup.getByText("No Card Selected", { exact: true }),
  ).toBeVisible();
  expect(await popup.boundingBox()).toEqual(pinned);
  await expect(popup.locator(".body")).toBeHidden();
  await expect(popup.locator(".last-sold")).toBeHidden();
  await expect(
    popup.getByRole("button", { name: "Refresh", exact: true }),
  ).toHaveCount(0);
  const centered = await popup.locator(".empty-state").evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const text = range.getBoundingClientRect(),
      area = element.getBoundingClientRect();
    return {
      x: (text.left + text.right - area.left - area.right) / 2,
      y: (text.top + text.bottom - area.top - area.bottom) / 2,
    };
  });
  expect(Math.abs(centered.x)).toBeLessThan(1);
  expect(Math.abs(centered.y)).toBeLessThan(1);
  await page.screenshot({ path: "test-results/screenshots/pinned-empty.png" });
  const other = await context.newPage();
  try {
    await other.goto("https://kosmora.io/collection");
    const otherPopup = other.locator("#kosmore-root");
    await expect(otherPopup.getByText("No Card Selected", { exact: true })).toBeVisible();
    expect(await otherPopup.boundingBox()).toEqual(pinned);
    await other.locator(".kc-article").hover();
    await expect(otherPopup.locator("h2")).toHaveText("Northern Lights");
    const otherHeader = (await otherPopup.locator(".top").boundingBox())!;
    await other.mouse.move(otherHeader.x + 25, otherHeader.y + 20);
    await other.mouse.down();
    await other.mouse.move(otherHeader.x - 75, otherHeader.y + 20, { steps: 4 });
    await other.mouse.up();
    expect((await otherPopup.boundingBox())!.x).toBe(pinned.x - 100);
    expect(await popup.boundingBox()).toEqual(pinned);
    await otherPopup.getByRole("button", { name: "Close KosMore popup", exact: true }).click();
    await expect(otherPopup).toHaveCount(0);
    await expect(popup).toHaveAttribute("data-pinned", "");
    const latestPin = () => worker.evaluate(async () =>
      (await chrome.storage.local.get("kosmore.popupPin"))["kosmore.popupPin"],
    );
    await expect.poll(latestPin).toMatchObject({ pinned: false });
    await other.reload();
    await other.locator(".kc-article").hover();
    await expect(otherPopup.getByRole("button", { name: "Pin popup", exact: true })).toBeVisible();
    const next = await context.newPage();
    try {
      await next.goto("https://kosmora.io/collection");
      await next.locator(".kc-article").hover();
      await expect(next.getByRole("button", { name: "Pin popup", exact: true })).toBeVisible();
      await page.bringToFront();
      await page.keyboard.press("Shift");
      await expect.poll(latestPin).toMatchObject({ pinned: true });
      const fromPinned = await context.newPage();
      try {
        await fromPinned.goto("https://kosmora.io/collection");
        await expect(fromPinned.locator("#kosmore-root")).toHaveAttribute("data-pinned", "");
        expect(await fromPinned.locator("#kosmore-root").boundingBox()).toEqual(pinned);
      } finally {
        await fromPinned.close();
      }
      await next.reload();
      await next.locator(".kc-article").hover();
      await expect(next.getByRole("button", { name: "Pin popup", exact: true })).toBeVisible();
    } finally {
      await next.close();
    }
    await other.locator(".kc-article").hover();
    await otherPopup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await otherPopup.getByRole("button", { name: "Unpin popup", exact: true }).click();
    await expect.poll(latestPin).toMatchObject({ pinned: false });
    await expect(popup).toHaveAttribute("data-pinned", "");
    expect(await popup.boundingBox()).toEqual(pinned);
  } finally {
    await other.close();
  }
  await page.locator(".kc-article").hover();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  expect(await popup.boundingBox()).toEqual(pinned);
  await popup.getByRole("button", { name: "Unpin popup", exact: true }).click();
  expect((await popup.boundingBox())!.x).not.toBe(pinned.x);
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  expect(await popup.boundingBox()).toEqual(pinned);
  await page.mouse.move(10, 10);
  await page.reload();
  await expect(
    popup.getByText("No Card Selected", { exact: true }),
  ).toBeVisible();
  expect(await popup.boundingBox()).toEqual(pinned);
  await popup.getByRole("button", { name: "Unpin popup", exact: true }).click();
  await expect(popup).toHaveCount(0);
  await page.goto("https://kosmora.io/collection");
  await expect(popup).toHaveCount(0);
  expect(writeRequests).toBe(0);
});
test("same-document navigation clears pinned details and discards delayed card responses", async () => {
  holdSlow = true;
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  const popup = page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await page.mouse.move(10, 10);
  await page.evaluate(() => {
    history.pushState({}, "", "/atlas");
    document.querySelector("main")!.innerHTML = "<h1>Atlas</h1>";
  });
  await expect(
    popup.getByText("No Card Selected", { exact: true }),
  ).toBeVisible();
  await page.waitForTimeout(800);
  await expect(
    popup.getByText("No Card Selected", { exact: true }),
  ).toBeVisible();
  await page.evaluate(
    (html) => {
      document
        .querySelector("main")!
        .insertAdjacentHTML(
          "beforeend",
          `<a href="/card/46" style="display:block;width:270px;margin:30px">${html}</a>`,
        );
    },
    face("46", "Andromeda"),
  );
  await page.locator(".kc-article").hover();
  await expect(popup.locator("h2")).toHaveText("Andromeda");
  await expect(popup.locator(".subtitle")).toContainText("No. 46");
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(popup).toHaveCount(0);
  expect(writeRequests).toBe(0);
});
test("all popup edges resize and autosave dimensions while preserving dirty settings fields", async () => {
  await mkdir("test-results/screenshots", { recursive: true });
  await worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": { ...settings, popupWidth: 460, popupHeight: 640 },
    });
  });
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-article").hover();
  const popup = page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    await expect(
      options.getByLabel("Tooltip width", { exact: true }),
    ).toHaveValue("460");
    for (const edge of ["e", "s", "w", "n", "se", "nw", "ne", "sw"]) {
      const before = (await popup.boundingBox())!,
        handle = (await popup.locator(`[data-edge="${edge}"]`).boundingBox())!;
      const x = handle.x + handle.width / 2,
        y = handle.y + handle.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(
        x + (edge.includes("e") ? -10 : edge.includes("w") ? 10 : 0),
        y + (edge.includes("s") ? -10 : edge.includes("n") ? 10 : 0),
        { steps: 3 },
      );
      await page.mouse.up();
      const after = (await popup.boundingBox())!;
      expect(after.width).toBe(
        before.width - (edge.includes("e") || edge.includes("w") ? 10 : 0),
      );
      expect(after.height).toBe(
        before.height - (edge.includes("s") || edge.includes("n") ? 10 : 0),
      );
      await expect(
        options.getByLabel("Tooltip width", { exact: true }),
      ).toHaveValue(String(after.width));
      await expect(
        options.getByLabel("Tooltip height", { exact: true }),
      ).toHaveValue(String(after.height));
    }
    await options.getByLabel("Tooltip width", { exact: true }).fill("555");
    const edge = popup.locator('[data-edge="e"]');
    await edge.focus();
    await page.keyboard.press("ArrowRight");
    await expect(
      options.getByLabel("Tooltip width", { exact: true }),
    ).toHaveValue("555");
    const size = (await popup.boundingBox())!;
    await options
      .locator("#hover-tooltip")
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(
      options.getByLabel("Tooltip width", { exact: true }),
    ).toHaveValue(String(size.width));
    await page.mouse.move(10, 10);
    await popup.screenshot({
      path: "test-results/screenshots/popup-resized.png",
    });
    await page.goto("https://kosmora.io/home");
    await expect(
      popup.getByText("No Card Selected", { exact: true }),
    ).toBeVisible();
    expect(await popup.boundingBox()).toEqual(size);
    await page.setViewportSize({ width: 400, height: 400 });
    await expect
      .poll(async () => (await popup.boundingBox())!.width)
      .toBeLessThanOrEqual(376);
    expect((await popup.boundingBox())!.height).toBeLessThanOrEqual(376);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await expect
      .poll(async () => (await popup.boundingBox())!.width)
      .toBe(size.width);
    await expect.poll(() => popup.boundingBox()).toEqual(size);
    await options.reload();
    await expect(
      options.getByLabel("Tooltip width", { exact: true }),
    ).toHaveValue(String(size.width));
    await expect(
      options.getByLabel("Tooltip height", { exact: true }),
    ).toHaveValue(String(size.height));
    await page.keyboard.press("Escape");
  } finally {
    await options.close();
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  expect(writeRequests).toBe(0);
});
test("family badge links open your collection's family page by mouse and keyboard", async () => {
  const families = [
    { id: "film-television.actors", name: "Film and Television Actors" },
    { id: "space.astronomy", name: "Astronomy" },
  ];
  await page.route("**/api/collection/*", async (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1)!;
    await route.fulfill({ json: { ...card(id), families } });
  });
  await page.route("**/families/*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<html><body><h1>Family collection</h1></body></html>",
    }),
  );
  try {
    for (const keyboard of [false, true]) {
      await page.goto(`https://kosmora.io/packs/open?recap=1&batch=${OPENING}`);
      await page.locator(".ko-grid > li").first().hover();
      const popup = page.locator("#kosmore-root");
      const list = popup.getByRole("list", {
        name: "Card families",
        exact: true,
      });
      const link = list.getByRole("link", {
        name: "Film and Television Actors",
        exact: true,
      });
      await expect(link).toHaveAttribute(
        "href",
        "/families/film-television.actors",
      );
      await expect(
        list.getByRole("link", { name: "Astronomy", exact: true }),
      ).toHaveAttribute("href", "/families/space.astronomy");
      if (keyboard) {
        await link.focus();
        await link.press("Enter");
      } else await link.click();
      await expect(page).toHaveURL(
        "https://kosmora.io/families/film-television.actors",
      );
      await expect(
        page.getByRole("heading", { name: "Family collection" }),
      ).toBeVisible();
      expect(writeRequests).toBe(0);
    }
  } finally {
    await page.unroute("**/api/collection/*");
    await page.unroute("**/families/*");
  }
});

test("tooltip header shows family badges and matching inline market prices independently of overlay and stat settings", async () => {
  await pulsarSettings({ hoverTooltipHotkeys: shortcutBindings({ refresh: "KeyR" }) });
  await worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...saved,
        statBoxesEnabled: false,
        cardOverlaysEnabled: false,
      },
    });
  });
  const families = [
    { id: "space.astronomy", name: "Astronomy" },
    { id: "space.exploration", name: "Space Exploration" },
    {
      id: "nature.sky",
      name: "Earth’s Atmosphere and Natural Light Phenomena",
    },
  ];
  await page.route("**/api/collection/*", async (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1)!;
    await route.fulfill({
      json: { ...card(id), families: id === "42" ? families : [] },
    });
  });
  let price = "8000000",
    reads = 0,
    mode = "listed";
  await page.route("**/api/auctions?**", async (route) => {
    reads++;
    if (mode === "failed") {
      await route.fulfill({ status: 503, json: { error: "unavailable" } });
      return;
    }
    await route.fulfill({
      json: {
        items:
          mode === "none"
            ? []
            : [
                auction(1, "42", { startPrice: price }),
                auction(2, "43", { startPrice: "1" }),
              ],
        nextOffset: null,
      },
    });
  });
  try {
    await page.goto("https://kosmora.io/collection");
    await page.locator(".kc-article").hover();
    const popup = page.locator("#kosmore-root"),
      header = popup.locator(".top"),
      last = header.locator(".last-sold"),
      listed = header.locator(".listed-for");
    await expect(
      header
        .getByRole("list", { name: "Card families", exact: true })
        .getByRole("listitem"),
    ).toHaveText(families.map((f) => f.name));
    await expect(last).toHaveText("Last Sale: $12.00");
    await expect(listed).toHaveText("Listed For: $8");
    expect(reads).toBe(1);
    await expect(popup.locator(".metric")).toHaveCount(0);
    await expect(last.locator("svg")).toHaveCount(1);
    await expect(listed.locator("svg")).toHaveCount(1);
    expect(await last.evaluate((el) => getComputedStyle(el).borderColor)).toBe(
      "rgb(182, 149, 90)",
    );
    expect(
      await listed.evaluate((el) => getComputedStyle(el).borderColor),
    ).toBe("rgb(255, 113, 133)");
    await mkdir("test-results/screenshots", { recursive: true });
    for (const width of [440, 320]) {
      await worker.evaluate(async (popupWidth) => {
        const saved = (await chrome.storage.local.get("kosmore.settings"))[
          "kosmore.settings"
        ] as object;
        await chrome.storage.local.set({
          "kosmore.settings": { ...saved, popupWidth },
        });
      }, width);
      await expect
        .poll(async () => (await popup.boundingBox())!.width)
        .toBe(width);
      const name = (await header.locator("h2").boundingBox())!,
        subtitle = (await header.locator(".subtitle").boundingBox())!,
        family = (await header.locator(".family-badge").first().boundingBox())!,
        lastBox = (await last.boundingBox())!,
        listedBox = (await listed.boundingBox())!,
        headerBox = (await header.boundingBox())!;
      expect(Math.abs(name.x - subtitle.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(subtitle.x - family.x)).toBeLessThanOrEqual(1);
      expect(family.y).toBeGreaterThanOrEqual(subtitle.y + subtitle.height);
      expect(lastBox.y).toBeGreaterThan(family.y);
      expect(Math.abs(lastBox.x - name.x)).toBeLessThanOrEqual(1);
      expect(listedBox.x).toBeGreaterThan(lastBox.x + lastBox.width);
      expect(Math.abs(lastBox.y - listedBox.y)).toBeLessThanOrEqual(1);
      expect(listedBox.x + listedBox.width).toBeLessThan(
        headerBox.x + headerBox.width,
      );
      expect(
        headerBox.y + headerBox.height - lastBox.y - lastBox.height,
      ).toBeLessThanOrEqual(15);
      await header.screenshot({
        path: `test-results/screenshots/tooltip-header-families-${width}.png`,
      });
    }
    price = "6000000";
    await refreshTooltip(popup);
    await expect(listed).toHaveText("Listed For: $6");
    mode = "failed";
    await refreshTooltip(popup);
    await expect(listed).toHaveText("Listed For: $6");
    await expect(listed).toHaveAttribute("data-stale-price", "");
    await expect(listed).toHaveAttribute("title", /Last known/);
    mode = "none";
    await refreshTooltip(popup);
    await expect(listed).toHaveText("Listed For: -");
    await expect(last).toBeVisible();
    mode = "listed";
    await refreshTooltip(popup);
    await expect(listed).toBeVisible();
    await expect(listed).toHaveText("Listed For: $6");
    await page.evaluate(
      (html) => (document.querySelector("main")!.innerHTML = html),
      face("46", "Andromeda"),
    );
    await page.locator(".kc-article").hover();
    await expect(popup.locator("h2")).toHaveText("Andromeda");
    await expect(popup.locator(".subtitle")).toContainText("No. 46");
    await expect(popup.locator(".family-badge")).toHaveCount(0);
    expect(writeRequests).toBe(0);
  } finally {
    await page.unroute("**/api/collection/*");
    await page.unroute("**/api/auctions?**");
  }
});
test("tooltip price badges keep their positions as history and listings change", async () => {
  await pulsarSettings({ hoverTooltipHotkeys: shortcutBindings({ refresh: "KeyR" }) });
  let hasHistory = false,
    hasListings = false;
  await page.route("**/api/cards/*/prices?**", (route) =>
    route.fulfill({ json: prices(hasHistory ? 3 : 0) }),
  );
  await page.route("**/api/auctions?**", (route) =>
    route.fulfill({
      json: {
        items: hasListings ? [auction(1, "42", { startPrice: "8000000" })] : [],
        nextOffset: null,
      },
    }),
  );
  try {
    await page.goto("https://kosmora.io/collection");
    await page.locator(".kc-article").hover();
    const popup = page.locator("#kosmore-root"),
      last = popup.locator(".last-sold"),
      listed = popup.locator(".listed-for"),
      row = popup.locator(".header-prices");
    await expect(last).toHaveText("Last Sale: -");
    await expect(listed).toHaveText("Listed For: -");
    await expect(row).toBeVisible();
    await mkdir("test-results/screenshots", { recursive: true });
    await popup.screenshot({
      path: "test-results/screenshots/tooltip-empty-prices.png",
    });
    hasListings = true;
    await refreshTooltip(popup);
    await expect(listed).toBeVisible();
    await expect(listed).toHaveText("Listed For: $8");
    await expect(last).toHaveText("Last Sale: -");
    await expect(row).toBeVisible();
    hasHistory = true;
    hasListings = false;
    await refreshTooltip(popup);
    await expect(last).toBeVisible();
    await expect(last).toHaveText("Last Sale: $12.00");
    await expect(listed).toHaveText("Listed For: -");
    await expect(row).toBeVisible();
    hasListings = true;
    await refreshTooltip(popup);
    await expect(last).toBeVisible();
    await expect(listed).toBeVisible();
    hasHistory = false;
    hasListings = false;
    await refreshTooltip(popup);
    await expect(last).toHaveText("Last Sale: -");
    await expect(listed).toHaveText("Listed For: -");
    await expect(row).toBeVisible();
    expect(writeRequests).toBe(0);
  } finally {
    await page.unroute("**/api/cards/*/prices?**");
    await page.unroute("**/api/auctions?**");
  }
});
test("empty market history is a centered bold message while pending and failed histories remain distinct", async () => {
  await pulsarSettings({ hoverTooltipHotkeys: shortcutBindings({ refresh: "KeyR" }) });
  let release!: () => void,
    started!: () => void,
    fail = false;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  await page.route("**/api/cards/*/prices?**", async (route) => {
    const finish = new URL(route.request().url()).searchParams.get("finish");
    if (finish === "fullart") {
      started();
      await held;
    }
    if (fail && finish === "veil")
      await route.fulfill({ status: 503, json: { error: "unavailable" } });
    else await route.fulfill({ json: prices(0) });
  });
  try {
    await page.goto("https://kosmora.io/collection");
    await page.locator(".kc-article").hover();
    await ready;
    const popup = page.locator("#kosmore-root"),
      market = popup.getByRole("tabpanel", { name: "Market", exact: true });
    await expect(
      market.getByText("No Market History", { exact: true }),
    ).toHaveCount(0);
    release();
    const empty = market.locator("strong");
    await expect(empty).toHaveText("No Market History");
    await expect(popup.locator(".last-sold")).toHaveText("Last Sale: -");
    await expect(
      market.locator(".chart,.stats,.daily-prices,.legend,.section-head"),
    ).toHaveCount(0);
    await expect(market.locator(":scope > *")).toHaveCount(1);
    expect(
      Number(await empty.evaluate((el) => getComputedStyle(el).fontWeight)),
    ).toBeGreaterThanOrEqual(600);
    const box = (await market.boundingBox())!,
      message = (await empty.boundingBox())!;
    expect(
      Math.abs(box.x + box.width / 2 - message.x - message.width / 2),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(box.y + box.height / 2 - message.y - message.height / 2),
    ).toBeLessThanOrEqual(1);
    await mkdir("test-results/screenshots", { recursive: true });
    await popup.screenshot({
      path: "test-results/screenshots/tooltip-no-market-history.png",
    });
    await popup.getByRole("tab", { name: "Trade", exact: true }).click();
    await expect(empty).toBeHidden();
    await popup.getByRole("tab", { name: "Market", exact: true }).click();
    await expect(empty).toBeVisible();
    fail = true;
    await refreshTooltip(popup);
    await expect(market).toContainText("503");
    await expect(popup.locator(".last-sold")).toBeVisible();
    await expect(popup.locator(".last-sold")).toHaveText(
      "Last Sale: -",
    );
    await expect(
      market.getByText("No Market History", { exact: true }),
    ).toHaveCount(0);
    expect(writeRequests).toBe(0);
  } finally {
    release();
    await page.unroute("**/api/cards/*/prices?**");
  }
});
test("activity buttons replace hover and focus across boxes and journal rows without activating native controls", async () => {
  await page.goto("https://kosmora.io/market?tab=overview&view=mine");
  const controls = page.locator(".mk-act,.md-lot,.md-ledger > li");
  const before = await controls.evaluateAll((elements) =>
    elements.map((el) => ({
      width: el.getBoundingClientRect().width,
      height: el.getBoundingClientRect().height,
    })),
  );
  await enableTooltipButtons();
  await expect(tooltipButtonLayer()).toHaveCount(5);
  expect(
    await controls.evaluateAll((elements) =>
      elements.map((el) => ({
        width: el.getBoundingClientRect().width,
        height: el.getBoundingClientRect().height,
      })),
    ),
  ).toEqual(before);
  const popup = page.locator("#kosmore-root");
  for (const [index, name, id] of [
    [0, "Northern Lights", "42"],
    [1, "Andromeda", "46"],
    [2, "Orion Nebula", "47"],
    [3, "Cassini", "48"],
    [4, "Voyager 1", "49"],
  ] as const) {
    const row = controls.nth(index),
      layer = row.locator("[data-kosmore-tooltip-buttons]"),
      button = layer.getByRole("button", {
        name: `Open card tooltip for ${name}`,
        exact: true,
      });
    await row.scrollIntoViewIfNeeded();
    await expect(button).toBeVisible();
    await row.locator(".kc-img").hover();
    await page.waitForTimeout(140);
    await expect(popup).toHaveCount(0);
    await row.locator("a").focus();
    await page.waitForTimeout(140);
    await expect(popup).toHaveCount(0);
    expect(await layer.evaluate((host) => host.closest("a,button"))).toBeNull();
    const root = (await row.boundingBox())!,
      icon = (await layer.boundingBox())!;
    expect(Math.abs(icon.x + icon.width / 2 - root.x - 8)).toBeLessThan(1);
    expect(
      Math.abs(icon.y + icon.height / 2 - root.y - root.height + 8),
    ).toBeLessThan(1);
    await button.focus();
    await button.press("Enter");
    await expect(popup.locator("h2")).toHaveText(name);
    await expect(popup.locator(".subtitle")).toContainText(`No. ${id}`);
    await expect(page).toHaveURL(
      "https://kosmora.io/market?tab=overview&view=mine",
    );
    await popup
      .getByRole("button", { name: "Close KosMore popup", exact: true })
      .click();
  }
  await page.getByTestId("rebid").first().click();
  await expect(page.locator("body")).toHaveAttribute("data-bids", "1");
  await page.getByTestId("dash-results").scrollIntoViewIfNeeded();
  await mkdir("test-results/screenshots", { recursive: true });
  await page.screenshot({
    path: "test-results/screenshots/activity-buttons-journal.png",
  });
  await worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": { ...saved, useOverlayButtonInsteadOfHover: false },
    });
  });
  await expect(tooltipButtonLayer()).toHaveCount(0);
  await page.locator(".md-ledger-name").first().hover();
  await expect(popup.locator("h2")).toHaveText("Cassini");
  await page.keyboard.press("Escape");
  const link = page.locator(".md-ledger > li > a").first(),
    href = await link.getAttribute("href");
  await link.click();
  await expect(page).toHaveURL(`https://kosmora.io${href}`);
  expect(writeRequests).toBe(0);
});

test("activity buttons follow journal replacements, collapsed view and hidden controls on a phone width", async () => {
  await enableTooltipButtons();
  await page.setViewportSize({ width: 390, height: 900 });
  try {
    await page.goto("https://kosmora.io/market?tab=overview&view=mine");
    const journal = page.getByTestId("dash-results");
    await journal.scrollIntoViewIfNeeded();
    await expect(
      journal.getByRole("button", {
        name: "Open card tooltip for Cassini",
        exact: true,
      }),
    ).toBeVisible();
    await page.evaluate(
      (html) => {
        document.querySelector(".md-journal")!.outerHTML =
          `<ul class="md-ledger">${html}</ul>`;
      },
      journalRow("50", "Replacement journal card", "kc-fa"),
    );
    await expect(tooltipButton("Cassini")).toHaveCount(0);
    const row = journal.locator(".md-ledger > li"),
      button = journal.getByRole("button", {
        name: "Open card tooltip for Replacement journal card",
        exact: true,
      });
    await row.scrollIntoViewIfNeeded();
    await expect(button).toBeVisible();
    await expect(journal.locator("[data-kosmore-tooltip-buttons]")).toHaveCount(
      1,
    );
    await row.evaluate((el) => {
      (el as HTMLElement).hidden = true;
    });
    await expect(journal.locator("[data-kosmore-tooltip-buttons]")).toHaveCount(
      0,
    );
    await row.evaluate((el) => {
      (el as HTMLElement).hidden = false;
    });
    await expect(button).toBeVisible();
    await button.click();
    const popup = page.locator("#kosmore-root");
    await expect(popup.locator("h2")).toHaveText("Replacement journal card");
    await expect(popup.locator(".subtitle")).toContainText("No. 50 · Full art");
    await popup
      .getByRole("button", { name: "Close KosMore popup", exact: true })
      .click();
    await page.screenshot({
      path: "test-results/screenshots/activity-buttons-phone.png",
    });
    expect(writeRequests).toBe(0);
  } finally {
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
});

test("market activity thumbnails and names open card details in all three sections without bidding", async () => {
  await mkdir("test-results/screenshots", { recursive: true });
  await page.goto("https://kosmora.io/market?tab=overview&view=mine");
  const popup = page.locator("#kosmore-root");
  for (const [section, name, id, variant] of [
    ["dash-turn", "Northern Lights", "42", "Shiny"],
    ["dash-bids", "Andromeda", "46", "Full art"],
    ["dash-sale", "Orion Nebula", "47", "Standard"],
  ] as const) {
    const row = page.getByTestId(section);
    for (const target of [row.locator(".kc-img"), row.locator(".ui-line")]) {
      await target.hover();
      await expect(popup.locator("h2")).toHaveText(name);
      await expect(popup.locator(".subtitle")).toContainText(
        `No. ${id} · ${variant}`,
      );
      await expect(popup.locator(".last-sold")).toContainText("Last Sale: $");
      await page.keyboard.press("Escape");
    }
    await row.locator("a").focus();
    await expect(popup.locator("h2")).toHaveText(name);
    await page.keyboard.press("Escape");
  }
  await page.getByTestId("dash-turn").locator(".mk-act-summary").hover();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const before = await popup.boundingBox();
  await page.getByTestId("dash-sale").locator(".ui-line").hover();
  await expect(popup.locator("h2")).toHaveText("Orion Nebula");
  expect(await popup.boundingBox()).toEqual(before);
  await page.screenshot({
    path: "test-results/screenshots/market-activity-hover.png",
  });
  await expect(page.locator("body")).toHaveAttribute("data-bids", "0");
  expect(writeRequests).toBe(0);
});
test("compact market activity thumbnails omit overlays while ordinary cards and popup headers retain them", async () => {
  await mkdir("test-results/screenshots", { recursive: true });
  await worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...settings,
        showSaleHistoryOverlay: true,
        showFriendInterestOverlay: true,
        showQuestOverlay: true,
      },
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "",
        families: ["Astronomy"],
      },
    });
  });
  await page.goto("https://kosmora.io/market?tab=overview&view=mine");
  await page.evaluate(
    (html) =>
      document.body.insertAdjacentHTML(
        "afterbegin",
        `<a id="ordinary-card" href="/card/42" style="position:fixed;right:24px;top:24px;width:140px">${html}</a>`,
      ),
    face(),
  );
  await expect(
    page.locator("#ordinary-card [data-kosmore-card-overlays] .sale"),
  ).toBeVisible();
  await expect(
    page.locator("#ordinary-card [data-kosmore-card-overlays] .friend"),
  ).toBeVisible();
  await expect(
    page.locator("#ordinary-card [data-kosmore-card-overlays] .quest"),
  ).toBeVisible();
  for (const section of ["dash-turn", "dash-bids", "dash-sale"]) {
    await expect(
      page.getByTestId(section).locator("[data-kosmore-card-overlays]"),
    ).toHaveCount(0);
  }
  await page.getByTestId("dash-turn").locator(".kc-img").hover();
  const popup = page.locator("#kosmore-root");
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await expect(popup.locator(".header-prices .sale")).toBeVisible();
  await expect(popup.locator(".header-signals .friend")).toBeVisible();
  await page.screenshot({
    path: "test-results/screenshots/market-activity-no-overlays.png",
  });
  expect(writeRequests).toBe(0);
});
test("market activity detection follows replaced rows and leaves action controls clickable", async () => {
  await page.goto("https://kosmora.io/market?tab=overview&view=mine");
  const row = page.getByTestId("dash-turn"),
    popup = page.locator("#kosmore-root");
  await row.locator(".kc-img").hover();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await page.keyboard.press("Escape");
  await row.getByTestId("rebid").hover();
  await page.waitForTimeout(200);
  await expect(popup).toHaveCount(0);
  await row.getByTestId("rebid").click();
  await expect(page.locator("body")).toHaveAttribute("data-bids", "1");
  await page.evaluate(
    (html) => {
      document.querySelector('[data-testid="dash-turn"] .mk-acts')!.innerHTML =
        html;
    },
    activityRow("48", "Cassini", "kc-veil"),
  );
  await row.locator(".mk-act-name").hover();
  await expect(popup.locator("h2")).toHaveText("Cassini");
  await expect(popup.locator(".subtitle")).toContainText("No. 48 · Shiny");
  expect(writeRequests).toBe(0);
});
test("long-press multi-select supports popup hover, focus and pinning while preserving selection", async () => {
  await pulsarSettings({ hoverTooltipHotkeys: shortcutBindings({ refresh: "KeyR" }) });
  await mkdir("test-results/screenshots", { recursive: true });
  await page.route("https://kosmora.io/collection?multi-select", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: multiSelectFixture(),
    }),
  );
  await page.goto("https://kosmora.io/collection?multi-select");
  const popup = page.locator("#kosmore-root"),
    picks = page.locator(".pick-hit");
  await page.locator("a.kc-link").first().hover();
  await page.mouse.down();
  await expect(picks).toHaveCount(2);
  await page.mouse.up();
  for (const [index, name, finish] of [
    [0, "Northern Lights", "Shiny"],
    [1, "Andromeda", "Full art"],
  ] as const) {
    await page.mouse.move(10, 10);
    await picks.nth(index).hover();
    await expect(popup.locator("h2")).toHaveText(name);
    await expect(popup.locator(".subtitle")).toContainText(finish);
    await refreshTooltip(popup);
    await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
    await page.keyboard.press("Escape");
    await picks.nth(index).focus();
    await expect(popup.locator("h2")).toHaveText(name);
    await page.keyboard.press("Escape");
  }
  await picks.nth(0).hover();
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const header = (await popup.locator(".top").boundingBox())!;
  await page.mouse.move(header.x + 25, header.y + 20);
  await page.mouse.down();
  await page.mouse.move(1040, 45, { steps: 5 });
  await page.mouse.up();
  const before = await popup.boundingBox();
  await picks.nth(1).hover();
  await expect(popup.locator("h2")).toHaveText("Andromeda");
  expect(await popup.boundingBox()).toEqual(before);
  await expect(picks.nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(picks.nth(1)).toHaveAttribute("aria-pressed", "false");
  await page.screenshot({
    path: "test-results/screenshots/multi-select-popup.png",
  });
  await page.keyboard.press("Escape");
  await picks.nth(1).click();
  await expect(picks.nth(1)).toHaveAttribute("aria-pressed", "true");
  await picks.nth(0).click();
  await expect(picks.nth(0)).toHaveAttribute("aria-pressed", "false");
  expect(writeRequests).toBe(0);
});
test("Sell Many picker supports hover and focus without selecting cards or closing its dialog", async () => {
  await pulsarSettings({ hoverTooltipHotkeys: shortcutBindings({ refresh: "KeyR" }) });
  await mkdir("test-results/screenshots", { recursive: true });
  sellMany = true;
  await page.goto("https://kosmora.io/market");
  const dialog = page.locator("dialog.mk-sell-sheet"),
    popup = page.locator("#kosmore-root");
  for (const [name, id, variant] of [
    ["Northern Lights", "42", "Shiny"],
    ["Andromeda", "46", "Full art"],
  ] as const) {
    const pick = dialog.getByRole("button", {
      name: `Pick ${name}`,
      exact: true,
    });
    await pick.hover();
    await expect(popup.locator("h2")).toHaveText(name);
    await expect(popup.locator(".subtitle")).toContainText(
      `No. ${id} · ${variant}`,
    );
    await expect(pick).toHaveAttribute("aria-pressed", "false");
    await expect(popup.locator(".last-sold")).toContainText("Last Sale: $");
    await refreshTooltip(popup);
    await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
    await page.keyboard.press("Escape");
    await expect(popup).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await pick.focus();
    await expect(popup.locator("h2")).toHaveText(name);
    await page.keyboard.press("Escape");
  }
  const first = dialog.getByRole("button", {
    name: "Pick Northern Lights",
    exact: true,
  });
  await first.hover();
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const header = (await popup.locator(".top").boundingBox())!;
  await page.mouse.move(header.x + 25, header.y + 20);
  await page.mouse.down();
  await page.mouse.move(1040, 45, { steps: 5 });
  await page.mouse.up();
  const before = await popup.boundingBox();
  await dialog
    .getByRole("button", { name: "Pick Andromeda", exact: true })
    .hover();
  await expect(popup.locator("h2")).toHaveText("Andromeda");
  expect(await popup.boundingBox()).toEqual(before);
  await expect(first).toHaveAttribute("aria-pressed", "false");
  await expect(
    dialog.getByRole("button", { name: "Pick Andromeda", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  await page.screenshot({
    path: "test-results/screenshots/sell-many-picker.png",
  });
  await page.keyboard.press("Escape");
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("body")).not.toHaveAttribute(
    "data-continued",
    "true",
  );
  expect(writeRequests).toBe(0);
});
test("Sell Many boxes update the floating and pinned popup without changing sale inputs", async () => {
  await mkdir("test-results/screenshots", { recursive: true });
  await page.goto(
    "https://kosmora.io/market/sell/batch?s=42.v,46.f&from=market",
  );
  const rows = page.locator(".bsell-row"),
    popup = page.locator("#kosmore-root");
  await rows.nth(0).hover({ position: { x: 4, y: 4 } });
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await expect(popup.locator(".subtitle")).toContainText("No. 42 · Shiny");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const before = await popup.boundingBox();
  for (const selector of ["input", ".bsell-name", ".kc-img"]) {
    await rows.nth(1).locator(selector).hover();
    await expect(popup.locator("h2")).toHaveText("Andromeda");
    await expect(popup.locator(".subtitle")).toContainText("No. 46 · Full art");
    expect(await popup.boundingBox()).toEqual(before);
  }
  await expect(
    page.getByLabel("Starting price for Northern Lights", { exact: true }),
  ).toHaveValue("12.00");
  await expect(
    page.getByLabel("Starting price for Andromeda", { exact: true }),
  ).toHaveValue("12.00");
  await expect(page.locator("body")).toHaveAttribute("data-copy-clicks", "0");
  await page.screenshot({
    path: "test-results/screenshots/sell-many-batch.png",
  });
  await page
    .getByLabel("Starting price for Northern Lights", { exact: true })
    .fill("17.50");
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await page
    .getByRole("button", {
      name: "Choose copy of Northern Lights",
      exact: true,
    })
    .click();
  await expect(page.locator("body")).toHaveAttribute("data-copy-clicks", "1");
  await expect(
    page.getByLabel("Starting price for Northern Lights", { exact: true }),
  ).toHaveValue("17.50");
  await expect(page.locator("body")).not.toHaveAttribute(
    "data-submitted",
    "true",
  );
  expect(writeRequests).toBe(0);
});
test("Sell Single loads the pinned card on entry and keeps it while editing in button mode", async () => {
  await enableTooltipButtons();
  await worker.evaluate(() => chrome.storage.local.set({ "kosmore.popupPin": { pinned: true } }));
  await page.goto("https://kosmora.io/market/sell?subject=42");
  const popup = page.locator("#kosmore-root[data-pinned]");
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  const input = page.getByRole("textbox", { name: "Starting price" });
  await input.fill("18.50");
  await expect(input).toBeFocused();
  await tooltipButton().click();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await expect(input).toHaveValue("18.50");
  await page.evaluate(() => {
    history.pushState({}, "", "/market");
    document.querySelector(".deal")!.remove();
  });
  await expect(popup).toBeVisible();
  await expect(popup).not.toContainText("Northern Lights");
});
test("Sell Single inherits the new-tab pin and follows a card rendered after navigation", async () => {
  await worker.evaluate(() => chrome.storage.local.set({ "kosmore.popupPin": { pinned: true } }));
  await page.goto("https://kosmora.io/market/sell?subject=42");
  const popup = page.locator("#kosmore-root[data-pinned]");
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await page.evaluate(() => history.pushState({}, "", "/market/sell?subject=46"));
  await expect(popup).not.toContainText("Northern Lights");
  await page.locator(".deal-visual").evaluate((visual, nextCard) => {
    visual.innerHTML = nextCard;
  }, face("46", "Andromeda"));
  await expect(popup.locator("h2")).toHaveText("Andromeda");
  await page.locator(".sell-form").hover();
  await expect(popup.locator("h2")).toHaveText("Andromeda");
});
test("sales badges fill only their own controlled batch price fields with independent adjustments", async () => {
  await page.route("**/api/auctions?**", async (route) => {
    const first =
      new URL(route.request().url()).searchParams.get("q") ===
      "Northern Lights";
    await route.fulfill({
      json: {
        items: [
          auction(1, first ? "42" : "46", {
            startPrice: first ? "8000000" : "20000000",
          }),
        ],
        nextOffset: null,
      },
    });
  });
  const options = await context.newPage();
  try {
    await page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
    const rows = page.locator(".bsell-row"),
      first = rows.nth(0),
      second = rows.nth(1);
    const lastSale = first.getByRole("button", { name: /^Last Sale: \$12/ });
    const lowest = first.getByRole("button", { name: /^Lowest Listed: \$8/ });
    await expect(lastSale).toBeEnabled();
    await expect(lowest).toBeEnabled();
    await expect(first.locator("input")).toHaveValue("12.00");
    const group = (await first.locator(".bsell-prices").boundingBox())!,
      badges = (await first
        .locator("[data-kosmore-sales-overlay]")
        .boundingBox())!;
    expect(badges.y).toBeGreaterThanOrEqual(group.y + group.height);
    await lastSale.click();
    await expect(first.locator("input")).toHaveValue("12");
    await expect(second.locator("input")).toHaveValue("12.00");
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { priceModel: Record<string, string> })
            .priceModel["Starting price for Northern Lights"],
      ),
    ).toBe("12");
    await lowest.click();
    await expect(first.locator("input")).toHaveValue("8");
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    const settings = options.locator("#sales-overlay");
    await expect(
      settings.getByLabel("Last Sale price adjustment", { exact: true }),
    ).toHaveValue("0");
    await expect(
      settings.getByLabel("Lowest Listed price adjustment", { exact: true }),
    ).toHaveValue("0");
    await settings
      .getByLabel("Last Sale price adjustment", { exact: true })
      .fill("-1");
    await settings
      .getByLabel("Lowest Listed price adjustment", { exact: true })
      .fill("2");
    await settings.getByRole("button", { name: "Save", exact: true }).click();
    await expect(settings.getByRole("status")).toContainText("Saved.");
    await first.getByRole("button", { name: /^Last Sale: \$12/ }).click();
    await expect(first.locator("input")).toHaveValue("11");
    await second.getByRole("button", { name: /^Lowest Listed: \$20/ }).click();
    await expect(second.locator("input")).toHaveValue("22");
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { priceModel: Record<string, string> })
            .priceModel["Starting price for Andromeda"],
      ),
    ).toBe("22");
    await expect(first.locator(".price-badge.sale")).toContainText("$12");
    await expect(second.locator(".price-badge.auction")).toContainText("$20");
    await mkdir("test-results/screenshots", { recursive: true });
    await page.screenshot({
      path: "test-results/screenshots/sales-badges-batch.png",
    });
    await options
      .getByRole("link", { name: "Sales Overlay", exact: true })
      .click();
    await options.screenshot({
      path: "test-results/screenshots/sales-overlay-settings.png",
    });
    await options.setViewportSize({ width: 390, height: 900 });
    await options
      .getByRole("link", { name: "Sales Overlay", exact: true })
      .click();
    await options.screenshot({
      path: "test-results/screenshots/sales-overlay-settings-390.png",
    });
    expect(
      await options.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(page.locator("body")).not.toHaveAttribute(
      "data-submitted",
      "true",
    );
    await expect(page.locator("body")).toHaveAttribute("data-copy-clicks", "0");
    expect(writeRequests).toBe(0);
  } finally {
    await options.close();
    await page.unroute("**/api/auctions?**");
  }
});
test("Custom Pricing can be the only system price on all sale controls", async () => {
  await pulsarSettings({ showSalesMyLastListing: false, showSalesLastSale: false, showSalesLowestListing: false });
  for (const batch of [false, true]) {
    await page.goto("https://kosmora.io/market/sell" + (batch ? "/batch?s=42.v,46.f" : "?subject=42"));
    const buttons = page.getByRole("button", { name: "Custom Pricing", exact: true });
    await expect(buttons).toHaveCount(batch ? 3 : 1);
    for (const btn of await buttons.all()) {
      await expect(btn).toBeEnabled();
      await expect(btn.locator("..").getByRole("button",{name:"Choose pricing policy"})).toBeVisible();
      await btn.click();
    }
    const start = batch ? page.locator(".bsell-row input").first() : page.getByTestId("sell-start");
    await expect(start).toHaveValue("12.00");
    const btn = buttons.first();
    const star = btn.locator(".kosmore-star");
    await expect(star).toHaveCSS("animation-name", "none");
    await btn.evaluate(el => el.setAttribute("aria-busy", "true"));
    await expect(star).toHaveCSS("animation-name", "spin");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(star).toHaveCSS("animation-name", "none");
    await page.emulateMedia({ reducedMotion: null });
    await pulsarSettings({ salesCustomPricingEnabled: false });
    await expect(buttons).toHaveCount(0);
    await pulsarSettings({ salesCustomPricingEnabled: true });
    await expect(buttons).toHaveCount(batch ? 3 : 1);
  }
});

test("pricing expressions agree across Test, single sell, row and Every Card", async () => {
  const base = { id:"base",name:"Base",enabled:true,expression:{version:1,source:'if (IsNorthernLights()) { return 6000.125; } else { return 123; }'} };
  const standard = {id:"normal",name:"Standard policy",isDefault:true,rules:[base]};
  await pulsarSettings({salesCustomPricingEnabled:true, salesPricingFunctions:[
    {name:"IsNorthernLights",description:"Match the test subject",returns:"boolean",source:'return CardLabel() == "Northern Lights";'},
    {name:"CardLabel",description:"Current subject name",returns:"text",source:'ClearAll(); SuccessMessage = "Priced by card name"; return Card.Name;'},
  ], salesPricingPolicies:[
    standard,{id:"alt",name:"Override policy",rules:[{...base,expression:{version:1,source:"return 250000;"}}]},
    {id:"off",name:"Disabled policy",enabled:false,rules:[]},
  ]});
  await page.goto("https://kosmora.io/market/sell?subject=42&instance="+COPY_A);
  await page.getByRole("button",{name:"Custom Pricing",exact:true}).click();
  await expect(page.getByTestId("sell-start")).toHaveValue("6000.125");
  await expect(page.locator("[data-kosmore-price-source]")).toHaveText("Priced by card name");
  await verifyGameAccount(page);
  await page.evaluate(async () => {await (await fetch("/api/collection/42")).json();});
  const options=await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html#sales-overlay`);
    const badges = options.locator("#sales-overlay .pricing-list .album-count");
    const disabledBadge = badges.filter({hasText:"Disabled"});
    await expect(disabledBadge).toHaveCSS("color", "rgb(255, 156, 156)");
    await expect(badges.filter({hasText:"Default"})).not.toHaveCSS("color", "rgb(255, 156, 156)");
    await options.getByRole("button",{name:"Edit Standard policy"}).click();
    const editor=options.locator(".pricing-policy-page");
    await editor.getByRole("button",{name:"Edit Base"}).click();
    const rule=options.getByRole("dialog",{name:"Edit Rule"});
    await rule.getByRole("tab",{name:"Expression Editor"}).click();
    const script=rule.getByLabel("Rule script");
    expect((await script.boundingBox())!.height).toBeGreaterThan(330);
    const original=await script.inputValue();
    await script.focus();
    await script.press("Control+a");
    await script.press("Tab");
    await expect(script).toHaveValue("    "+original);
    await script.press("Shift+Tab");
    await expect(script).toHaveValue(original);
    await script.press("Home");
    await script.press("Tab");
    await expect(script).toHaveValue("    "+original);
    await script.press("Escape");
    await script.press("Tab");
    await expect(script).not.toBeFocused();
    const multiline="if (Card.IsShiny) {\n  return 10;\n}";
    await script.fill(multiline);
    await script.press("Control+a");
    await script.press("Tab");
    await expect(script).toHaveValue("    if (Card.IsShiny) {\n      return 10;\n    }");
    await script.press("Shift+Tab");
    await expect(script).toHaveValue(multiline);
    await script.fill(original);
    await rule.getByLabel("Rule script").fill("if (Card.");
    await expect(rule.getByRole("listbox")).toContainText("Card.IsShiny");
    await script.press("Tab");
    await expect(script).toHaveValue("if (Card.Id");
    await script.fill("if (Card.");
    await rule.getByRole("tab",{name:"Expression Builder"}).click();
    await rule.getByRole("button",{name:"Discard invalid script changes"}).click();
    await expect(rule.getByRole("combobox")).toHaveCount(0);
    await rule.getByRole("button",{name:"Edit return value"}).first().click();
    await expect(rule.getByRole("textbox",{name:"Number value"}).first()).toHaveValue("6000.125");
    await rule.getByRole("button",{name:"Edit condition"}).first().click();
    await expect(rule.locator(".expr-edit-panel")).toHaveCount(1);
    await expect(rule.getByRole("textbox",{name:"Number value"})).toHaveCount(0);
    await rule.getByRole("button",{name:"Save",exact:true}).click();
    let requests=0;
    const count=(request: import("@playwright/test").Request)=>{if(/^https?:/.test(request.url()))requests++;};
    options.on("request",count);
    await editor.getByRole("tab",{name:"Test",exact:true}).click();
    const picker=editor.getByRole("combobox",{name:"Test card"});
    await seedPolicyTestCard(options);
    await picker.fill("archived neb");
    await expect(editor.getByRole("option",{name:/Archived Nebula/})).toBeVisible();
    await picker.press("ArrowDown");
    await picker.press("Enter");
    const inspector = editor.getByText("Card values and overrides", {exact:true});
    const overrideNumberOne = editor.getByRole("checkbox", {name:"Override Card.IsNumberOne", exact:true});
    const numberOne = editor.getByRole("combobox", {name:"Card.IsNumberOne", exact:true});
    const run = editor.getByRole("button", {name:"Run", exact:true});
    await inspector.click();
    const interest = editor.getByRole("textbox", {name:"Card.Interest", exact:true});
    await editor.getByRole("checkbox", {name:"Override Card.Interest", exact:true}).check();
    await interest.fill("4");
    await expect(editor.getByRole("combobox", {name:"Card.HasInterest",exact:true})).toHaveValue("true");
    await interest.fill("0");
    await expect(editor.getByRole("combobox", {name:"Card.HasInterest",exact:true})).toHaveValue("false");
    await expect(overrideNumberOne).not.toBeChecked();
    await expect(numberOne).toHaveValue("");
    await overrideNumberOne.check();
    await numberOne.selectOption("false");
    await run.click();
    await expect(editor.locator(".result-price")).toHaveText("Final price123 Kosmo");
    await numberOne.selectOption("true");
    await run.click();
    await expect(editor.locator(".result-price")).toHaveText("Final price5,000 Kosmo");
    await overrideNumberOne.uncheck();
    await expect(numberOne).toBeDisabled();
    await expect(numberOne).toHaveValue("");
    await overrideNumberOne.check();
    await numberOne.selectOption("true");
    await editor.getByRole("button", {name:"Reset overrides"}).click();
    await expect(overrideNumberOne).not.toBeChecked();
    await expect(numberOne).toHaveValue("");
    await inspector.click();
    await editor.getByLabel("Test finish").selectOption("fullart");
    await editor.getByRole("button",{name:"Run",exact:true}).click();
    await expect(editor.locator(".result-price")).toHaveText("Final price100,000 Kosmo");
    await expect(editor.locator(".decision-result")).toHaveText("False");
    await expect(editor.locator(".decision-branch")).toHaveText(["If","Else"]);
    await picker.fill("northern");
    await editor.getByRole("option").filter({hasText:COPY_A}).click();
    await editor.getByRole("button",{name:"Run",exact:true}).click();
    await expect(editor.locator(".result-price")).toHaveText("Final price6,000.125 Kosmo");
    await expect(editor.locator(".policy-result")).toContainText("Listing successPriced by card name");
    const assigned = editor.locator(".decision-list li").filter({has: editor.page().locator("code", {hasText: /^SuccessMessage =/})});
    await expect(assigned.locator(".changed")).toHaveText('SuccessMessage"Priced by card name"');
    await expect(editor.locator(".rule-outcome .trace-variables dd")).toHaveText(["6000.125", "null", '"Priced by card name"']);
    await editor.getByText("Card values and overrides",{exact:true}).click();
    await expect(overrideNumberOne).not.toBeChecked();
    await expect(numberOne).toHaveValue("");
    await editor.getByRole("checkbox",{name:"Override Card.IsFullArt",exact:true}).check();
    await editor.getByRole("combobox",{name:"Card.IsFullArt",exact:true}).selectOption("true");
    await editor.getByRole("button",{name:"Run",exact:true}).click();
    await expect(editor.getByRole("status")).toContainText("Full art · 100,000 Kosmo");
    await editor.getByText("Card values and overrides",{exact:true}).click();
    expect(requests).toBe(0);
  } finally {await options.close();}
  await page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
  const rows=page.locator(".bsell-row"),first=rows.first(),panel=page.locator("[data-kosmore-batch-prices]");
  await first.getByRole("button",{name:"Custom Pricing",exact:true}).click();
  await expect(first.locator("input")).toHaveValue("6000.125");
  await panel.getByRole("button",{name:"Choose pricing policy"}).click();
  const appendExample = process.env.KOSMORE_EXAMPLE_POLICY_MODE === "always";
  await expect(panel.getByRole("menuitem")).toHaveCount(appendExample ? 3 : 2);
  await expect(panel.getByRole("menuitem",{name:"Example Policy"})).toHaveCount(appendExample ? 1 : 0);
  await panel.getByRole("menuitem",{name:"Override policy"}).press("Enter");
  await expect(rows.last().locator("input")).toHaveValue("250000");
  await panel.getByRole("button",{name:"Custom Pricing",exact:true}).click();
  await expect(first.locator("input")).toHaveValue("6000.125");
  await expect(rows.last().locator("input")).toHaveValue("100000");
  await expect(rows.locator("[data-kosmore-price-source]")).toHaveText(["Priced by card name", "Priced by card name"]);
  await pulsarSettings({
    cardOverlaysEnabled:true, showCustomHighlights:true, packShowHighlights:true,
    highlightPolicies:[{id:"name-check",name:"Name check",isDefault:true,defaultColor:"#123ABC",
      rules:[{id:"match",name:"Match",enabled:true,expression:{version:1,source:"return Card.Name == \"Northern Lights\";"}}]}],
  });
  await page.goto("https://kosmora.io/packs/open?recap=1&id="+OPENING);
  await expect(page.locator("[data-kosmore-custom-highlight]")).toHaveCount(2);
});

test("rule failure reasons preserve listing prices and stay local to their batch row", async () => {
  const reason = "No price for this copy";
  const source = 'if (Card.Name == "Northern Lights") { SuccessMessage = "Price found"; return Percentage(120, 2); } FailureMessage = "No price for this copy"; return null;';
  await pulsarSettings({salesCustomPricingEnabled:true, salesPricingPolicies:[{
    id:"p", name:"Per copy", isDefault:true, rules:[{id:"r", name:"Check", enabled:true, expression:{version:1,source}}],
  }, {id:"f", name:"Always unavailable", rules:[{id:"f1", name:"Explain", enabled:true, stopProcessing:true,
    expression:{version:1,source:'return "No price for this copy";'}}]}]});
  await page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
  const rows = page.locator(".bsell-row"), failed = rows.last();
  const amount = await failed.locator("input").inputValue();
  await page.locator("[data-kosmore-batch-prices]").getByRole("button",{name:"Custom Pricing",exact:true}).click();
  await expect(rows.first().locator("[data-kosmore-price-source]")).toHaveText("Price found");
  await expect(failed.getByText(reason,{exact:true})).toBeVisible();
  await expect(failed.locator("input")).toHaveValue(amount);
  await expect(failed.locator("[data-kosmore-price-source]")).toHaveCount(0);

  await page.goto("https://kosmora.io/market/sell?subject=42&instance="+COPY_A);
  await page.getByRole("button",{name:"Custom Pricing",exact:true}).click();
  await expect(page.locator("[data-kosmore-price-source]")).toHaveText("Price found");
  const before = await page.getByTestId("sell-start").inputValue();
  await page.getByRole("button",{name:"Choose pricing policy"}).click();
  await page.getByRole("menuitem",{name:"Always unavailable"}).click();
  await expect(page.getByText(reason,{exact:true})).toBeVisible();
  await expect(page.getByTestId("sell-start")).toHaveValue(before);
  await expect(page.locator("[data-kosmore-price-source]")).toHaveCount(0);
  await verifyGameAccount(page);
  await page.evaluate(async () => { await (await fetch("/api/collection/42")).json(); });
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html#sales-overlay`);
    await options.getByRole("button",{name:"Edit Always unavailable"}).click();
    const editor = options.locator(".pricing-policy-page");
    await editor.getByRole("tab",{name:"Test",exact:true}).click();
    await editor.getByRole("combobox",{name:"Test card"}).fill("northern");
    await editor.getByRole("option").filter({hasText:COPY_A}).click();
    await editor.getByRole("button",{name:"Run",exact:true}).click();
    await expect(editor.locator(".rule-state")).toHaveText("Failure");
    await expect(editor.locator(".policy-result")).toContainText("Listing warning" + reason);
    await expect(editor.locator(".policy-result .trace-variables dd")).toHaveText(["null", JSON.stringify(reason), "null"]);
  } finally { await options.close(); }
});

test("observed duplicate quantities agree in Test, single sale and Every Card", async () => {
  await pulsarSettings({ salesCustomPricingEnabled:true, salesPricingPolicies:[{
    id:"duplicates",name:"Duplicate copies",isDefault:true,rules:[{id:"r",name:"Price",enabled:true,
      expression:{version:1,source:"if (Card.OwnedCopyCount > 1) { return 123456; }"}}]
  }]});
  await page.goto("https://kosmora.io/market/sell?subject=42&instance="+COPY_A);
  await verifyGameAccount(page);
  const input = page.getByTestId("sell-start");
  await page.route("**/api/collection?split=1", route => route.fulfill({ json: { items: [
    {card:{subjectId:"42", name:"Northern Lights", rarity:"Rare"},copy:COPY_A,veil:false,quantity:2}
  ]}}));
  await input.fill("71.25");
  await page.evaluate(async () => { await (await fetch("/api/collection?split=1")).json(); });
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html#sales-overlay`);
    await options.getByRole("button",{name:"Edit Duplicate copies"}).click();
    const editor=options.locator(".pricing-policy-page");
    await editor.getByRole("tab",{name:"Test",exact:true}).click();
    const picker=editor.getByRole("combobox",{name:"Test card"});
    await picker.fill("Northern Lights");
    await editor.getByRole("option").filter({hasText:COPY_A}).first().click();
    await editor.getByRole("button",{name:"Run",exact:true}).click();
    await expect(editor.locator(".result-price")).toContainText("123,456 Kosmo");
  } finally { await options.close(); }
  await expect(input).toHaveValue("71.25");
  await page.getByRole("button",{name:"Custom Pricing",exact:true}).click();
  await expect(input).toHaveValue("123456");
  await page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
  await verifyGameAccount(page);
  const rows=page.locator(".bsell-row");
  await rows.last().locator("input").fill("72.25");
  await page.locator("[data-kosmore-batch-prices]").getByRole("button",{name:"Custom Pricing",exact:true}).click();
  await expect(rows.first().locator("input")).toHaveValue("123456");
  await expect(rows.last().locator("input")).toHaveValue("72.25");
});

test("pending pricing respects a manual edit and an account switch", async () => {
  await pulsarSettings({ salesCustomPricingEnabled:true, salesPricingPolicies:[{
    id:"p",name:"Policy",isDefault:true,rules:[{id:"r",name:"Price",enabled:true,
      expression:{version:1,source:"return Coalesce(Card.Serial, 55);"}}]
  }]});
  for(const change of ["edit","account"]){
    await page.goto("https://kosmora.io/market/sell?subject=42&instance="+COPY_A);
    const input=page.getByTestId("sell-start");
    await verifyGameAccount(page);
    // Hold the actual local snapshot read across the edit, without delaying any network call.
    const gate = await worker.evaluateHandle(() => {
      const open = indexedDB.open.bind(indexedDB);
      let db: IDBDatabase, released = false, received = false;
      const hold = open("kosmore.services");
      const ready = new Promise<void>(resolve => {
        hold.onsuccess = () => {
          db = hold.result;
          const store = db.transaction("connection","readwrite").objectStore("connection");
          function keepAlive() {
            if (released) return;
            store.get("current").onsuccess = keepAlive;
          }
          keepAlive(); resolve();
        };
      });
      const watch = (message: {op:string}) => { if (message.op === "policySnapshots") received = true; };
      chrome.runtime.onMessage.addListener(watch);
      return {ready, received: () => received, release: () => {
        released = true; db.close(); chrome.runtime.onMessage.removeListener(watch);
      }};
    });
    await gate.evaluate(g => g.ready);
    try {
      await page.getByRole("button",{name:"Custom Pricing",exact:true}).click();
      await expect.poll(() => gate.evaluate(g => g.received())).toBe(true);
      if(change==="edit")await input.fill("71.25");
      else {
        account="OtherPlayer";
        await page.evaluate(()=>fetch("/api/me").then(r=>r.json()));
        await expect.poll(()=>worker.evaluate(async()=>(await chrome.storage.local.get("kosmore.gameAccountHint"))["kosmore.gameAccountHint"])).toBe("otherplayer");
      }
    } finally {await gate.evaluate(g => g.release()); await gate.dispose();}
    await expect(page.getByRole("button",{name:"Custom Pricing",exact:true})).toHaveAttribute("aria-busy","false");
    await expect(input).toHaveValue(change==="edit"?"71.25":"12.00");
  }
});

test("pricing code editor numbers lines and highlights selections beside the searchable catalog", async () => {
  const options = await context.newPage();
  try {
    await options.setViewportSize({width:1440,height:900});
    await options.goto(`chrome-extension://${extensionId}/options.html#sales-overlay`);
    await options.locator("#sales-overlay").getByRole("button",{name:"New Policy"}).click();
    await options.getByRole("button",{name:"New Rule"}).click();
    const rule=options.getByRole("dialog",{name:"New Rule"});
    await rule.getByRole("tab",{name:"Expression Editor"}).click();
    const script=rule.getByLabel("Rule script"), pane=rule.getByRole("complementary",{name:"Fields and functions"});
    const bounds=(await script.boundingBox())!, side=(await pane.boundingBox())!;
    expect(side.x).toBeGreaterThan(bounds.x+bounds.width);
    const sample='if (Card.Median > 0) {\n  return Avg(Card.Median, Card.LastSale);\n}\nif (Card.Name == "Median") { return Card.Median; }\n';
    await script.fill(sample);
    await script.press("Control+Home");
    await script.press("ArrowRight",{});
    await script.evaluate((input:HTMLTextAreaElement)=>{
      const start=input.value.indexOf("Median");
      input.setSelectionRange(start,start+6);
    });
    const hits=rule.locator(".expr-occurrence");
    await expect(hits).toHaveText(["Median","Median","Median"]);
    await expect(rule.locator(".expr-line-numbers")).toHaveText("1\n2\n3\n4\n5");
    expect(await script.evaluate(input=>getComputedStyle(input,"::selection").backgroundColor))
      .not.toBe(await hits.first().evaluate(mark=>getComputedStyle(mark).backgroundColor));
    await rule.locator(".expr-workspace").screenshot({path:test.info().outputPath("code-editor.png")});
    await script.press("ArrowRight");
    await expect(hits).toHaveCount(0);
    await script.fill(sample.repeat(12)+"return Card.");
    await script.evaluate((input:HTMLTextAreaElement)=>{input.scrollTop=input.scrollHeight;});
    await expect.poll(()=>script.evaluate((input:HTMLTextAreaElement)=>{
      const gutter=input.closest(".expr-stage")!.querySelector(".expr-line-numbers")!;
      return input.scrollTop>0 && Math.abs(new DOMMatrix(getComputedStyle(gutter).transform).m42+input.scrollTop)<1;
    })).toBe(true);
    await expect(script).toHaveAttribute("aria-invalid","true");
    await script.evaluate((input:HTMLTextAreaElement)=>input.setSelectionRange(0,3));
    await expect(hits.first()).toHaveText("if");
    await expect(script).toHaveAttribute("aria-invalid","true");
    await options.setViewportSize({width:390,height:900});
    await expect(pane).toBeHidden();
    const toggle=rule.getByRole("button",{name:"Fields and functions",exact:true});
    await toggle.click();
    const search=pane.getByRole("textbox",{name:"Search fields and functions"});
    await expect(search).toBeFocused();
    await search.fill("Round");
    const fn=pane.getByRole("option",{name:/^Round\(/});
    await fn.click();
    await expect(script).toBeFocused();
    await expect(pane).toBeHidden();
    expect(await script.inputValue()).toMatch(/^Round\(/);
    await script.fill("return Card.Is");
    await expect(pane).toBeVisible();
    await expect(rule.locator(".expr-suggestions")).toHaveCount(0);
    await expect(script).toBeFocused();
    const choices=pane.getByRole("option");
    expect(await choices.count()).toBeGreaterThan(1);
    await expect(choices.first()).toHaveAttribute("aria-selected","true");
    await script.press("ArrowDown");
    await expect(choices.nth(1)).toHaveAttribute("aria-selected","true");
    const field=(await choices.nth(1).getAttribute("aria-label"))!.split(" · ")[0];
    await script.press("Enter");
    await expect(script).toHaveValue("return "+field);
    await expect(pane).toBeHidden();
    await options.setViewportSize({width:1440,height:900});
    await script.fill("return Card.Me");
    await expect(choices).toHaveCount(1);
    await expect(pane.getByRole("textbox")).toHaveValue("Card.Me");
    await choices.first().click();
    await expect(script).toHaveValue("return Card.Median");
    await script.fill("return ");
    await script.press("Control+Space");
    expect(await choices.count()).toBeGreaterThan(20);
    await expect(choices.first()).toHaveAttribute("aria-selected","true");
    await script.press("Escape");
    await expect(pane.locator('[aria-selected="true"]')).toHaveCount(1);
    await expect(pane.getByRole("textbox")).toHaveValue("Round");
  } finally { await options.close(); }
});

test("pricing scripts indent branch bodies, match structural braces and fit the function toolbar", async () => {
  const options = await context.newPage();
  try {
    await options.setViewportSize({width:1440,height:900});
    await options.goto(`chrome-extension://${extensionId}/options.html#sales-overlay`);
    await options.locator("#sales-overlay").getByRole("button",{name:"New Policy"}).click();
    await options.getByRole("button",{name:"New Rule"}).click();
    const rule = options.getByRole("dialog",{name:"New Rule"});
    await rule.getByRole("tab",{name:"Expression Editor"}).click();
    const script = rule.getByLabel("Rule script");
    const toolbar = rule.locator(".expr-function-tools");
    const checkButtons = async () => {
      const first = (await toolbar.getByRole("button",{name:"Import Function"}).boundingBox())!;
      const second = (await toolbar.getByRole("button",{name:"New Function"}).boundingBox())!;
      expect(first.y).toBeCloseTo(second.y, 0);
      expect(first.height).toBeLessThan(30);
      expect(first.x + first.width).toBeLessThanOrEqual(second.x);
      const bounds = (await toolbar.boundingBox())!;
      expect(second.x + second.width).toBeCloseTo(bounds.x + bounds.width, 0);
    };
    await checkButtons();
    const editorMetrics = await rule.locator(".expr-stage pre, .expr-stage textarea").evaluateAll(nodes =>
      nodes.map(node => {
        const { fontFamily, fontSize, lineHeight, tabSize } = getComputedStyle(node);
        return { fontFamily, fontSize, lineHeight, tabSize };
      }));
    expect(editorMetrics).toHaveLength(3);
    for (const metrics of editorMetrics) {
      expect(metrics).toEqual(editorMetrics[0]);
      expect(metrics.fontFamily).toContain("monospace");
      expect(metrics.tabSize).toBe("4");
    }
    expect((await rule.boundingBox())!.width).toBeGreaterThan(1100);
    expect((await script.boundingBox())!.width).toBeGreaterThan(800);
    const setCaret = (at: number, end = at) =>
      script.evaluate((input: HTMLTextAreaElement,[start,end]) => input.setSelectionRange(start,end), [at,end]);
    const selection = () => script.evaluate((input:HTMLTextAreaElement) => input.selectionStart);
    for (const header of ["if (IsNull(Card.Median))", "} else if (Card.HasInterest)", "} else"]) {
      await script.fill("  " + header + " ");
      await script.press("{");
      const prefix = await script.inputValue();
      await script.press("Enter");
      await expect(script).toHaveValue(prefix + "\n      \n  }");
      expect(await selection()).toBe(prefix.length + 7);
      await script.press("Control+z");
      await expect(script).toHaveValue(prefix);
    }
    const nested = 'if (true) {\n  if (true) {\n}';
    await script.fill(nested);
    await setCaret(nested.lastIndexOf("{") + 1);
    await script.press("Enter");
    await expect(script).toHaveValue('if (true) {\n  if (true) {\n      \n  }\n}');
    for (const block of ["if (true) { }", "if (true) {\n}"]) {
      await script.fill(block);
      await setCaret(block.indexOf("{") + 1);
      await script.press("Enter");
      await expect(script).toHaveValue("if (true) {\n    \n}");
    }
    const sample = 'if (true) { // }\n  if (Card.Name == "{") { return 3; }\n}';
    await script.fill(sample);
    await expect(script).toHaveAttribute("aria-invalid","false");
    const pair = rule.locator(".brace-match");
    const offsets = () => pair.evaluateAll(nodes => nodes.map(node => {
      const range = document.createRange();
      range.setStart(node.parentNode!,0);
      range.setEndBefore(node);
      return range.toString().length;
    }));
    const inner = sample.indexOf("{ return"), end = sample.indexOf("}",inner);
    for (const [start,stop] of [[inner,inner],[inner+1,inner+1],[end,end+1]]) {
      await setCaret(start,stop);
      await expect.poll(offsets).toEqual([inner,end]);
    }
    await setCaret(sample.indexOf("// }") + 4);
    await expect(pair).toHaveCount(0);
    await setCaret(sample.indexOf('"{') + 2);
    await expect(pair).toHaveCount(0);
    await script.fill("// if (true) {");
    await script.press("Enter");
    await expect(script).toHaveValue("// if (true) {\n");
    await options.setViewportSize({width:390,height:800});
    await rule.getByRole("button",{name:"Fields and functions",exact:true}).click();
    await checkButtons();
    const mobile = (await rule.boundingBox())!;
    expect(mobile.x).toBeGreaterThanOrEqual(0);
    expect(mobile.x + mobile.width).toBeLessThanOrEqual(390);
  } finally { await options.close(); }
});

test("My Functions preserves rule drafts and stages policy dependencies until Save", async () => {
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html#sales-overlay`);
    await options.locator("#sales-overlay").getByRole("button", {name:"Edit Example Policy"}).click();
    const policy = options.locator(".pricing-policy-page");
    const rulePencil = policy.getByRole("button", {name:"Edit Undercut Active Listing"});
    await expect(rulePencil).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(rulePencil).toHaveCSS("border-top-style", "none");
    const idlePencilColor = await rulePencil.evaluate(node => getComputedStyle(node).color);
    await rulePencil.hover();
    await expect(rulePencil).not.toHaveCSS("color", idlePencilColor);
    await expect(rulePencil).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await options.mouse.move(0, 0);
    await rulePencil.focus();
    await rulePencil.press("Tab");
    await options.keyboard.press("Shift+Tab");
    await expect(rulePencil).toBeFocused();
    await expect(rulePencil).not.toHaveCSS("color", idlePencilColor);
    await rulePencil.press("Enter");
    const rule = options.getByRole("dialog", {name:"Edit Rule", exact:true});
    await rule.getByRole("tab", {name:"Expression Editor"}).click();
    const script = rule.getByLabel("Rule script");
    await script.fill("return 42;");
    await rule.getByRole("button", {name:"New Function"}).click();
    const create = options.getByRole("dialog", {name:"New Function",exact:true});
    await create.getByLabel("Function name", {exact:true}).fill("TargetPrice");
    await create.getByLabel("Function description (optional)").fill("Reusable price");
    await create.getByRole("tab", {name:"Expression Editor"}).click();
    await create.getByLabel("Function script").fill("return 123;");
    await create.getByRole("button", {name:"Save",exact:true}).click();
    await expect(create).toHaveCount(0);
    await expect(script).toHaveValue("return 42;");
    await script.fill("return Targ");
    await script.press("Tab");
    await expect(script).toHaveValue("return TargetPrice()");
    const entry = rule.locator(".expr-function-entry").filter({hasText:"TargetPrice"});
    const pencil = entry.getByRole("button",{name:"Edit function TargetPrice"});
    await expect(pencil.locator('[data-icon="edit"]')).toBeVisible();
    const entryBounds = (await entry.boundingBox())!;
    expect((await rule.locator(".expr-function-tools").boundingBox())!.y).toBeGreaterThanOrEqual(entryBounds.y + entryBounds.height - 1);
    const pencilColor = () => pencil.evaluate(node => getComputedStyle(node).color);
    const idleColor = await pencilColor();
    const checkBareIcon = async () => {
      await expect(pencil).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(pencil).toHaveCSS("border-top-style", "none");
      await expect(pencil).toHaveCSS("box-shadow", "none");
    };
    await checkBareIcon();
    await pencil.hover();
    await checkBareIcon();
    await expect.poll(pencilColor).not.toBe(idleColor);
    await pencil.click();
    const edit = options.getByRole("dialog",{name:"Edit Function"});
    for (const width of [390, 1440]) {
      await options.setViewportSize({ width, height: 900 });
      const title = (await edit.getByRole("heading", { name: "Edit Function" }).boundingBox())!;
      const share = (await edit.getByRole("button", { name: "Export Function" }).boundingBox())!;
      const name = (await edit.getByLabel("Function name", { exact: true }).boundingBox())!;
      const type = (await edit.getByLabel("Return type").boundingBox())!;
      const description = (await edit.getByLabel("Function description (optional)").boundingBox())!;
      expect(share.y + share.height / 2).toBeCloseTo(title.y + title.height / 2, 0);
      expect(share.y + share.height).toBeLessThan(name.y);
      expect(name.y + name.height / 2).toBeCloseTo(type.y + type.height / 2, 0);
      expect(name.x + name.width).toBeLessThan(type.x);
      expect(type.x + type.width).toBeCloseTo(description.x + description.width, 0);
      await edit.screenshot({ path: test.info().outputPath(`function-editor-${width}.png`) });
    }
    await edit.getByLabel("Function name",{exact:true}).fill("Offer");
    await edit.getByRole("button",{name:"Save",exact:true}).click();
    await expect(script).toHaveValue("return Offer()");
    await rule.getByRole("button",{name:"Edit function Offer"}).click();
    const functionDownload = options.waitForEvent("download");
    await edit.getByRole("button",{name:"Export Function"}).click();
    const functionPath = (await (await functionDownload).path())!;
    await edit.getByRole("button",{name:"Delete",exact:true}).click();
    await options.getByRole("alertdialog").getByRole("button",{name:"Delete",exact:true}).click();
    await expect(edit.getByRole("alert")).toContainText("uses Offer");
    await edit.getByLabel("Return type").selectOption("boolean");
    await edit.getByRole("tab",{name:"Expression Editor"}).click();
    await edit.getByLabel("Function script").fill("return false;");
    await edit.getByRole("button",{name:"Save",exact:true}).click();
    await expect(edit.locator(".kmv-editor-footer [role=alert]")).toContainText("expected decimal", {ignoreCase:true});
    await edit.getByRole("button",{name:"Cancel",exact:true}).click();
    const importFunction = options.waitForEvent("filechooser");
    await rule.getByRole("button",{name:"Import Function",exact:true}).click();
    await (await importFunction).setFiles(functionPath);
    await expect(rule.getByRole("button",{name:"Edit function Offer"})).toHaveCount(1);
    await rule.getByRole("button",{name:"Save",exact:true}).click();
    const download = options.waitForEvent("download");
    await policy.getByRole("button",{name:"Export Policy"}).click();
    const path = (await (await download).path())!;
    await policy.getByRole("button",{name:"Cancel",exact:true}).click();
    await pulsarSettings({salesPricingFunctions:[]});
    await options.reload();
    const savedFunctions = () => options.evaluate(async () => {
      const settings = (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"] as { salesPricingFunctions: unknown[] };
      return settings.salesPricingFunctions;
    });
    for (const action of ["Cancel","Save"]) {
      const chooser = options.waitForEvent("filechooser");
      await options.locator("#sales-overlay").getByRole("button",{name:"Import Policy",exact:true}).click();
      await (await chooser).setFiles(path);
      await expect(policy.getByRole("heading",{name:"Import Policy"})).toBeVisible();
      expect(await savedFunctions()).toEqual([]);
      await policy.getByRole("button",{name:action,exact:true}).click();
      await expect(policy).toHaveCount(0);
    }
    expect(await savedFunctions()).toMatchObject([{name:"Offer",source:"return 123;"}]);
  } finally { await options.close(); }
});

test("pricing policies can be shared as files and reviewed before saving", async () => {
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html#sales-overlay`);
    const editor = options.locator(".pricing-policy-page");
    await options.locator("#sales-overlay").getByRole("button", { name: "Edit Example Policy" }).click();
    await editor.getByLabel("Policy name", { exact: true }).fill("Market fallback");
    await editor.getByRole("tab", { name: "Minimums" }).click();
    await editor.getByLabel("Shiny minimum", { exact: true }).fill("5700");
    const pendingDownload = options.waitForEvent("download");
    await editor.getByRole("button", { name: "Export Policy" }).click();
    const download = await pendingDownload;
    expect(download.suggestedFilename()).toBe("kosmore-Market-fallback.json");
    const path = (await download.path())!;
    await editor.getByRole("button", { name: "Cancel" }).click();
    const importButton = options.locator("#sales-overlay").getByRole("button", { name: "Import Policy", exact: true });
    const chooseFile = async () => {
      const chooser = options.waitForEvent("filechooser");
      await importButton.click();
      return chooser;
    };
    await (await chooseFile()).setFiles({ name: "invalid.json", mimeType: "application/json", buffer: Buffer.from("{}") });
    await expect(options.locator("#sales-overlay .pricing-list [role=alert]")).toHaveText("Choose a KosMore expression policy file.");
    await (await chooseFile()).setFiles(path);
    await expect(editor.getByLabel("Policy name", { exact: true })).toHaveValue("Market fallback");
    await expect(editor.getByRole("switch", { name: "Default", exact: true })).not.toBeChecked();
    await expect(editor.getByRole("button", { name: "Edit Undercut Active Listing" })).toBeVisible();
    await editor.getByRole("button", { name: "Cancel" }).click();
    await expect(options.getByRole("button", { name: "Edit Market fallback" })).toHaveCount(0);
    await (await chooseFile()).setFiles(path);
    await editor.getByRole("tab", { name: "Minimums" }).click();
    await expect(editor.getByLabel("Shiny minimum", { exact: true })).toHaveValue("5700");
    await editor.getByRole("button", { name: "Save", exact: true }).click();
    await options.reload();
    await expect(options.getByRole("button", { name: "Edit Market fallback" })).toBeVisible();
    await expect(options.locator("#sales-overlay").getByRole("listitem").filter({ hasText: "Example Policy" }).getByText("Default", { exact: true })).toBeVisible();
  } finally {
    await options.close();
  }
});

test("pricing editors share the Settings content area and align their detail switches", async () => {
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html#sales-overlay`);
    const sales = options.locator("#sales-overlay");
    const policy = options.locator(".pricing-policy-page");
    const rule = options.getByRole("dialog", { name: "New Rule" });
    const checkSwitch = async (scope: typeof policy, label: string) => {
      const control = scope.getByRole("switch", { name: label, exact: true });
      const input = (await control.boundingBox())!;
      const text = (await scope.locator(".pricing-switch").getByText(label, { exact: true }).boundingBox())!;
      const name = (await scope.getByRole("textbox",{name:/^(Policy|Rule) name$/}).boundingBox())!;
      const memo = scope.getByRole("textbox",{name:/description \(optional\)/});
      const description = (await memo.boundingBox())!;
      expect(await memo.evaluate(el=>el instanceof HTMLTextAreaElement && el.rows>=2)).toBe(true);
      const enabled=(await scope.getByRole("switch",{name:"Enabled",exact:true}).boundingBox())!;
      const last=(await scope.getByRole("switch",{name:scope===rule?"Stop Processing":"Default",exact:true}).boundingBox())!;
      expect(enabled.y+enabled.height/2).toBeCloseTo(name.y+name.height/2,0);
      expect(enabled.x+enabled.width).toBeCloseTo(description.x+description.width,0);
      const enabledLabel=(await scope.locator(".pricing-name-row .pricing-switch").boundingBox())!;
      expect(name.x+name.width).toBeLessThan(enabledLabel.x);
      expect(enabledLabel.width).toBeLessThan(115);
      expect(name.y+name.height).toBeLessThan(description.y);
      expect(description.y+description.height).toBeLessThan(last.y);
      expect(input.x - (text.x + text.width)).toBeCloseTo(10, 0);
      expect(input.x + input.width).toBeCloseTo(description.x + description.width, 0);
    };
    for (const width of [1440, 390]) {
      await options.setViewportSize({ width, height: 900 });
      const toolbar = sales.locator(".pricing-toolbar-actions").first();
      const help = (await sales.getByText("Show Custom Pricing alongside the system quick prices on sale screens.", { exact: true }).boundingBox())!;
      const heading = (await sales.getByText("Pricing Policies", { exact: true }).boundingBox())!;
      expect(heading.y - (help.y + help.height)).toBeGreaterThanOrEqual(8);
      await expect(toolbar.getByRole("button")).toHaveText(["Import Policy", "New Policy"]);
      const importBox = (await toolbar.getByRole("button", { name: "Import Policy" }).boundingBox())!;
      const newBox = (await toolbar.getByRole("button", { name: "New Policy" }).boundingBox())!;
      expect(importBox.y).toBeCloseTo(newBox.y, 0);
      expect(importBox.x + importBox.width).toBeLessThan(newBox.x);
      const content = (await sales.boundingBox())!;
      await sales.getByRole("button", { name: width === 1440 ? "New Policy" : "Edit Standard" }).click();
      const editor = (await policy.boundingBox())!;
      const share = (await policy.getByRole("button", { name: "Export Policy" }).boundingBox())!;
      const details = (await policy.locator(".kmv-details").boundingBox())!;
      expect(share.x + share.width).toBeCloseTo(details.x + details.width, 0);
      expect(editor.x).toBeCloseTo(content.x, 0);
      expect(editor.width).toBeCloseTo(content.width, 0);
      await checkSwitch(policy, "Default");
      await policy.getByRole("button", { name: "New Rule" }).click();
      await checkSwitch(rule, "Enabled");
      const modal = (await rule.boundingBox())!;
      if (width === 1440) {
        // Allow the native scrollbar and viewport gutters on desktop.
        expect(modal.width).toBeGreaterThan(width * 0.9);
      }
      expect(modal.x).toBeGreaterThanOrEqual(12);
      expect(modal.x + modal.width).toBeLessThanOrEqual(width - 12);
      await rule.getByRole("tab", {name:"Expression Editor"}).click();
      await rule.getByLabel("Rule script").fill(
        "if (Card.ActiveListingCount > 0) { if (Card.LastSale != null && Card.Median != null) { if (Card.LowestListed > Avg(Card.LastSale, Card.Median)) { return Floor(Avg(Card.LastSale, Card.Median)); } else { return Floor(Card.LastSale - 25); } } else { return Floor(Card.LastSale - 25); } }"
      );
      await rule.getByRole("tab", {name:"Expression Builder"}).click();
      const builder=rule.locator(".expression-builder");
      const nested=builder.locator(".conditional-step").nth(1);
      const branches=nested.locator(":scope > .expr-branch > .expr-line");
      const outerIf=(await branches.first().boundingBox())!,outerElse=(await branches.last().boundingBox())!;
      expect(outerElse.x).toEqual(outerIf.x);
      expect(outerElse.y).toBeGreaterThan(outerIf.y+outerIf.height);
      expect(await builder.evaluate(b=>b.scrollWidth-b.clientWidth)).toBeLessThanOrEqual(1);
      await expect(builder.getByRole("combobox")).toHaveCount(0);
      await expect(builder.locator(".return-step")).toHaveCount(3);
      await builder.screenshot({path:test.info().outputPath("rule-blocks-"+width+".png")});
      await branches.first().getByRole("button",{name:"Collapse If block"}).click();
      await expect(nested.locator(".return-step:visible")).toHaveCount(1);
      await branches.first().getByRole("button",{name:"Expand If block"}).click();
      await expect(nested.locator(".return-step:visible")).toHaveCount(3);
      if(width===1440) {
        await branches.first().getByRole("button",{name:"Edit condition"}).click();
        const group=builder.locator('.expr-edit-panel [data-mode="all"]');
        await group.getByRole("button",{name:"Add condition"}).click();
        await expect(group.locator(":scope > .expr-condition")).toHaveCount(3);
        await group.getByRole("button",{name:"Remove condition 3"}).click();
        await expect(group.locator(":scope > .expr-condition")).toHaveCount(2);
      }
      await rule.getByRole("button", { name: "Cancel" }).click();
      await policy.getByRole("tab",{name:"Minimums"}).click();
      const sections=policy.locator(".minimum-group");
      const rarity=(await sections.first().boundingBox())!,special=(await sections.last().boundingBox())!;
      if(width===1440)expect(special.y).toEqual(rarity.y);
      else expect(special.y).toBeGreaterThanOrEqual(rarity.y+rarity.height);
      if (width === 1440) {
        await policy.getByLabel("Policy name").fill("Standard");
        await policy.getByRole("button", { name: "Save", exact: true }).click();
      } else {
        await options.getByRole("link", { name: "Sales Overlay", exact: true }).click();
        await expect(policy).toHaveCount(0);
        await expect(sales.getByRole("button", { name: "Edit Standard" })).toBeVisible();
      }
    }
  } finally {
    await options.close();
  }
});

test("example pricing policy follows the packaged seeding mode after deletion", async () => {
  const always = process.env.KOSMORE_EXAMPLE_POLICY_MODE === "always";
  await pulsarSettings({salesPricingPolicies:[],hasHadPricingPolicy:false, salesDiscountEnabled:false,
    showSalesMyLastListing:false, showSalesLowestListing:false, showSalesLastSale:false, showSalesMedian:false});
  const options=await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html#sales-overlay`);
    const group=options.getByRole("group",{name:"Pricing Policies",exact:true});
    const example=group.getByRole("button",{name:"Edit Example Policy"});
    const id = "71492";
    const details=serviceDetails(id);
    details.auctions[0].price="123750000";
    await seedPolicyTestCard(options, parseServicesCard(details,id), Date.now());
    const market=await mockServiceCard(worker,parseServicesCard(details,id));
    try {
      await page.goto(`https://kosmora.io/market/sell?subject=${id}&instance=${COPY_A}`);
      await verifyGameAccount(page);
      await page.getByRole("button",{name:"Custom Pricing",exact:true}).click();
      await expect(page.getByTestId("sell-start")).toHaveValue("122");
    } finally {await market.evaluate(remove=>remove());await market.dispose();}
    await example.click();
    const policy=options.locator(".pricing-policy-page");
    await expect(policy.getByRole("switch",{name:"Default",exact:true})).toBeChecked();
    await expect(policy.getByRole("listitem").first()).toContainText("Undercut Active Listing");
    await expect(policy.getByRole("listitem").nth(1)).toContainText("Undercut Last Sale/Median");
    await expect(policy.locator(".pricing-description")).toHaveCount(2);
    await policy.getByRole("button",{name:"Edit Undercut Active Listing"}).click();
    const rule=options.getByRole("dialog",{name:"Edit Rule"});
    await expect(rule.getByLabel("Rule description (optional)")).toHaveValue(/lowest price/);
    await rule.locator(".kmv-details").screenshot({path:test.info().outputPath("rule-details.png")});
    await rule.getByRole("button",{name:"Cancel"}).click();
    await policy.getByRole("button",{name:"Delete",exact:true}).click();
    await options.getByRole("alertdialog").getByRole("button",{name:"Delete",exact:true}).click();
    await expect(policy).toHaveCount(0);
    for(const reload of [false,true]){
      if(reload)await options.reload();
      await expect(group).toBeVisible();
      await expect(example).toHaveCount(always?1:0);
    }
    expect(await worker.evaluate(async()=>((await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"] as {hasHadPricingPolicy:boolean}).hasHadPricingPolicy)).toBe(true);
  } finally { await options.close(); }
});

test("Custom Pricing policy drafts, defaults and rule priority survive save and cancel at each level", async () => {
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html#sales-overlay`);
    const sales = options.locator("#sales-overlay");
    const group = sales.getByRole("group", { name: "Pricing Policies", exact: true });
    const create = group.getByRole("button", { name: "New Policy" });
    const policy = options.locator(".pricing-policy-page");
    const rule = options.getByRole("dialog");
    const save = (scope: typeof sales) => scope.getByRole("button", { name: "Save", exact: true }).click();
    const cancel = (scope: typeof sales) => scope.getByRole("button", { name: "Cancel", exact: true }).click();
    const show = sales.getByRole("checkbox", { name: "Show Custom Pricing button", exact: true });
    const defaultRow = group.getByRole("listitem").filter({ has: options.getByText("Default", { exact: true }) });
    await expect(show).toBeChecked();
    await expect(defaultRow).toContainText("Example Policy");
    await expect(defaultRow.locator(".pricing-description")).toContainText("Undercut the lowest active listing");
    await create.click();
    await policy.getByRole("switch", { name: "Default" }).check();
    await policy.getByLabel("Policy name").fill("Standard");
    await policy.getByLabel("Policy description (optional)").fill("Prices for my collection.");
    for (const name of ["Recent sale", "Floor"]) {
      await policy.getByRole("button", { name: "New Rule" }).click();
      await rule.getByLabel("Rule name").fill(name);
      if(name==="Floor")await rule.getByLabel("Rule description (optional)").fill("Apply my minimum.\nUse the cached sale price.");
      await expect(rule.getByRole("switch",{name:"Stop Processing"})).toBeChecked();
      if(name==="Floor")await rule.getByRole("switch",{name:"Stop Processing"}).uncheck();
      await expect(rule.getByRole("tab", { name: "Expression Builder" })).toHaveAttribute("aria-selected", "true");
      await rule.getByRole("tab", { name: "Expression Builder" }).press("ArrowRight");
      await expect(rule.getByRole("tab", { name: "Expression Editor" })).toBeFocused();
      await expect(rule.getByRole("tabpanel", { name: "Expression Editor" })).toBeVisible();
      if (name === "Floor") await rule.getByRole("switch", { name: "Enabled" }).uncheck();
      await save(rule);
      await expect(policy.getByRole("button", { name: "Move up Recent sale" })).toBeDisabled();
      await expect(policy.getByRole("button", { name: "Move down " + name })).toBeDisabled();
    }
    await policy.getByRole("button", { name: "Move up Floor" }).click();
    await expect(policy.getByRole("button", { name: "Move up Floor" })).toBeDisabled();
    await expect(policy.getByRole("button", { name: "Move down Recent sale" })).toBeDisabled();
    const floorRow = policy.getByRole("listitem").first();
    await expect(floorRow.getByRole("img", { name: "Stop Processing" })).toHaveCount(0);
    await expect(policy.getByRole("listitem").last().getByRole("img", { name: "Stop Processing" })).toBeVisible();
    const description = floorRow.locator(".pricing-description");
    await expect(description).toHaveText("Apply my minimum.\nUse the cached sale price.");
    const originalSize = options.viewportSize()!;
    for (const width of [1440, 390]) {
      await options.setViewportSize({ width, height: originalSize.height });
      const name = await floorRow.getByText("Floor", { exact: true }).boundingBox();
      expect((await description.boundingBox())!.x).toBeCloseTo(name!.x, 0);
    }
    await options.setViewportSize(originalSize);
    await policy.getByRole("button", { name: "Edit Floor" }).click();
    await expect(rule.getByRole("switch",{name:"Stop Processing"})).not.toBeChecked();
    await rule.getByLabel("Rule name").fill("Discarded");
    await cancel(rule);
    await expect(policy.getByRole("button", { name: "Edit Floor" })).toBeFocused();
    await save(policy);
    await expect(defaultRow).toContainText("Standard");
    await expect(defaultRow.locator(".pricing-description")).toHaveText("Prices for my collection.");
    await group.getByRole("button",{name:"Move up Standard"}).click();
    await create.click();
    await policy.getByLabel("Policy name").fill("Special");
    await policy.getByRole("switch", { name: "Default" }).check();
    await save(policy);
    await expect(defaultRow).toContainText("Special");
    await group.getByRole("button", { name: "Move up Special" }).click();
    await expect(group.getByRole("listitem").nth(1)).toContainText("Special");
    await group.getByRole("button", { name: "Move up Special" }).click();
    await expect(group.getByRole("listitem").first()).toContainText("Special");
    await expect(defaultRow).toContainText("Special");
    await show.uncheck();
    await expect(create).toBeDisabled();
    await save(sales);
    await expect(sales.getByRole("status")).toContainText("Saved.");
    await options.reload();
    await expect(create).toBeDisabled();
    await show.check();
    await expect(group.getByRole("listitem").first()).toContainText("Special");
    const edit = group.getByRole("button", { name: "Edit Standard" });
    await edit.click();
    await expect(policy.getByRole("listitem").first()).toContainText("Floor");
    await expect(policy.getByRole("switch", { name: "Enable Floor" })).not.toBeChecked();
    await policy.getByRole("switch", { name: "Enable Floor" }).check();
    await policy.getByRole("switch", { name: "Default" }).check();
    await cancel(policy);
    await expect(edit).toBeFocused();
    await expect(defaultRow).toContainText("Special");
    await edit.click();
    await expect(policy.getByRole("switch", { name: "Enable Floor" })).not.toBeChecked();
    await policy.getByRole("button", { name: "Edit Floor" }).click();
    const removeRule = rule.getByRole("button", { name: "Delete", exact: true });
    await removeRule.click();
    const rulePrompt = options.getByRole("alertdialog", { name: "Delete rule “Floor”?" });
    await rulePrompt.getByRole("button", { name: "Cancel" }).click();
    await expect(removeRule).toBeFocused();
    await removeRule.click();
    await rulePrompt.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(policy.getByRole("button", { name: "Edit Floor" })).toHaveCount(0);
    await cancel(policy);
    await group.getByRole("button", { name: "Edit Special" }).click();
    await policy.getByRole("button", { name: "Delete" }).click();
    const policyPrompt = options.getByRole("alertdialog", { name: "Delete policy “Special”?" });
    await policyPrompt.press("Escape");
    await expect(policy.getByLabel("Policy name")).toHaveValue("Special");
    await policy.getByRole("button", { name: "Delete" }).click();
    await policyPrompt.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(defaultRow).toContainText("Standard");
    await cancel(sales);
    await expect(defaultRow).toContainText("Standard");
    await expect(group.getByRole("button", { name: "Edit Special" })).toHaveCount(0);
    await expect(show).not.toBeChecked();
  } finally {
    await options.close();
  }
});

test("Every Card quick prices fill shared rows, cap single buttons at half width, and center Duration in the wide layout", async () => {
  await pulsarSettings({ showSalesMedian: true, salesDiscountEnabled: true });
  await page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
  const globals = page.locator(".bsell-globals");
  const panel = globals.locator("[data-kosmore-batch-prices]");
  const buttons = panel.locator(".buttons > *");
  await expect(panel.getByText("Quick Prices", { exact: true })).toBeVisible();
  await expect(buttons).toHaveCount(6);
  await expect(buttons.last().getByRole("button",{name:"Custom Pricing",exact:true})).toBeVisible();
  const originalViewport = page.viewportSize()!;
  try {
    for (const width of [1100, 585, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const duration = (await globals.locator(".fld").first().boundingBox())!;
      const every = (await globals.locator(".fld").last().boundingBox())!;
      if (width >= 900) {
        expect(every.x).toBeGreaterThan(duration.x + duration.width);
        expect(Math.abs(duration.y + duration.height / 2 - every.y - every.height / 2)).toBeLessThan(1);
      } else {
        expect(every.y).toBeGreaterThan(duration.y + duration.height);
      }
      const rows = new Map<number, DOMRect[]>();
      for (const box of await buttons.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()))) {
        const row = rows.get(box.y) ?? [];
        row.push(box);
        rows.set(box.y, row);
      }
      const firstRow = [...rows.values()][0];
      if (width === 1100) expect(firstRow).toHaveLength(3);
      if (width === 585) expect(firstRow).toHaveLength(4);
      for (const row of rows.values()) {
        expect(Math.abs(row[0].left - every.x)).toBeLessThan(1);
        const expectedWidth = row.length === 1 ? every.width / 2 : every.width;
        expect(Math.abs(row.at(-1)!.right - every.x - expectedWidth)).toBeLessThan(1);
        for (let i = 1; i < row.length; i++)
          expect(row[i].left - row[i - 1].right).toBeCloseTo(8, 0);
      }
      const custom = (await buttons.last().boundingBox())!;
      expect(custom.width).toBeLessThanOrEqual(every.width / 2 + 1);
      expect(custom.height).toBe((await buttons.first().boundingBox())!.height);
    }
  } finally {
    await page.setViewportSize(originalViewport);
  }
});

test("Every Card quick prices include filtered and offscreen cards and flag missing values", async () => {
  await pulsarSettings({ showSalesMedian: true, salesMedianAdjustment: -1, salesLastSaleSetsPrice: false });
  const details = serviceDetails("46");
  const fixture = await mockServiceCards(worker, [
    { card: parseServicesCard(serviceDetails("42"), "42") },
    { card: parseServicesCard({
    ...details,
    sales: {
      ...details.sales,
      fullart: { ...details.sales.plain, last30Days: { count: 3, median: "18000000" } },
    },
    auctions: [{ ...details.auctions[0], finish: "fullart", price: "20000000" }],
    }, "46") },
  ]);
  try {
    await page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
    const panel = page.locator(".bsell-globals .bsell-all + [data-kosmore-batch-prices]");
    const custom = panel.getByRole("button", { name: "Custom Pricing" });
    await expect(custom).toBeVisible();
    await expect(panel.getByRole("button", { name: "Last Sale", exact: true })).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "Discount", exact: true })).toHaveCount(0);
    await expect(custom).toBeEnabled();
    const rows = page.locator(".bsell-row");
    await page.evaluate(() => {
      const row = document.querySelector<HTMLElement>(".bsell-row:last-child")!;
      const list = row.parentElement!;
      row.remove();
      row.style.marginTop = "200vh";
      const notice = document.createElement("p");
      notice.className = "bsell-shown";
      const showAll = document.createElement("button");
      showAll.className = "link-btn";
      showAll.onclick = () => { list.append(row); notice.remove(); };
      notice.append(showAll);
      list.before(notice);
    });
    await panel.getByRole("button", { name: "Median", exact: true }).click();
    await expect(rows.nth(1).locator("input")).toHaveValue("17");
    await expect(rows.first().locator("input")).toHaveValue("12.00");
    const warnings = rows.first().getByRole("list", { name: "Unavailable quick prices" });
    await expect(warnings.getByRole("listitem")).toHaveText(["No Median available"]);
    await custom.click();
    await rows.first().getByRole("button", { name: "Custom Pricing" }).click();
    await expect(warnings.getByRole("listitem")).toHaveText(["No Median available"]);
    await expect(rows.first().locator("input")).toHaveValue("12.00");
    await expect(panel.getByRole("status")).toContainText("Some cards did not have an available value");
    await rows.first().locator("input").fill("7");
    await expect(panel.getByRole("status")).toBeHidden();
    await expect(warnings).toHaveCount(0);
    await panel.getByRole("button", { name: "Lowest Listed", exact: true }).click();
    await expect(rows.nth(1).locator("input")).toHaveValue("20");
    await pulsarSettings({ salesLastSaleSetsPrice: true });
    await panel.getByRole("button", { name: "Last Sale", exact: true }).click();
    await expect(rows.nth(1).locator("input")).toHaveValue("6.5");
    await expect(page.locator("body")).not.toHaveAttribute("data-submitted", "true");
  } finally {
    await fixture.evaluate(remove => remove());
  }
});

test("Every Card retains distinct missing sources when a later quick price succeeds", async () => {
  await pulsarSettings({ showSalesMedian: true });
  const details = serviceDetails("46");
  const fixture = await mockServiceCard(worker, parseServicesCard({
    ...details,
    auctions: [{ ...details.auctions[0], finish: "fullart", price: "20000000" }],
  }, "46"));
  try {
    await page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
    const panel = page.locator("[data-kosmore-batch-prices]");
    await expect(panel.getByRole("button", { name: "Median", exact: true })).toBeVisible();
    await panel.evaluate(host => {
      const buttons = [...host.shadowRoot!.querySelectorAll<HTMLButtonElement>(".buttons button")];
      for (const label of ["Last Sale", "Median", "Last Sale", "Lowest Listed", "Custom Pricing"])
        buttons.find(button => button.textContent === label)!.click();
    });
    const row = page.locator(".bsell-row").nth(1);
    const list = row.getByRole("list", { name: "Unavailable quick prices" });
    await expect(row.locator("input")).toHaveValue("20");
    const success = row.locator("[data-kosmore-price-source]");
    await expect(success).toHaveText("Lowest Listed · 20 Kosmo");
    await expect(success).toHaveCSS("color", "rgb(130, 223, 162)");
    await expect(list.getByRole("listitem")).toHaveText(["No Last Sale available", "No Median available"]);
    await expect(list.locator("li > svg")).toHaveCount(2);
    const close = (await row.locator(".bsell-x").boundingBox())!;
    const warnings = (await list.boundingBox())!;
    expect(warnings.y).toBeGreaterThanOrEqual(close.y + close.height);
    expect(warnings.x + warnings.width).toBeCloseTo(close.x + close.width, 0);
    const custom = (await panel.getByRole("button", { name: "Custom Pricing" }).boundingBox())!;
    const summary = (await panel.getByRole("status").boundingBox())!;
    expect(summary.y).toBeGreaterThanOrEqual(custom.y + custom.height);
    await panel.getByRole("button", { name: "Median", exact: true }).click();
    await expect(success).toHaveText("Lowest Listed · 20 Kosmo");
    await row.getByRole("button", { name: "Suggested price for Andromeda" }).click();
    await expect(success).toHaveText("Suggested · 18.00 Kosmo");
    await row.getByRole("button", { name: /^Lowest Listed:/ }).click();
    await expect(success).toHaveText("Lowest Listed · 20 Kosmo");
    await page.locator(".bsell-all").getByRole("button", { name: "Suggested prices" }).click();
    await expect(success).toHaveText("Suggested prices · 18.00 Kosmo");
    const other = page.locator(".bsell-row").first().locator("[data-kosmore-price-source]");
    await expect(other).toHaveText("Suggested prices · 18.00 Kosmo");
    await row.locator("input").fill("21");
    await expect(success).toHaveCount(0);
    await expect(other).toHaveCount(1);
  } finally {
    await fixture.evaluate(remove => remove());
  }
});

test("my last listing fills only its card, shares sale settings, and uses starting prices on both sale screens", async () => {
  let reads = 0;
  await page.route("**/api/me/auctions?**", (route) => {
    reads++;
    return route.fulfill({
      json: myListingPage([
        myListing(90, "42", {
          startPrice: "17123456",
          finalPrice: "999000000",
          state: "sold",
          group: "sold",
        }),
        myListing(91, "46", { startPrice: "23000000" }),
      ]),
    });
  });
  const options = await context.newPage();
  try {
    await worker.evaluate(async () => {
      const saved = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as object;
      await chrome.storage.local.set({
        "kosmore.settings": {
          ...saved,
          showSalesLastSale: false,
          showSalesLowestListing: false,
        },
      });
    });
    await page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
    const first = page.locator(".bsell-row").nth(0),
      second = page.locator(".bsell-row").nth(1);
    await expect(first.locator(".price-badge.history")).toContainText("—");
    expect(reads).toBe(0);
    await page.route("**/api/market/listings/batch", (route) =>
      route.fulfill({
        json: {
          results: [
            { ok: true, auctionId: myListing(90).id, instanceId: COPY_A },
            { ok: true, auctionId: myListing(91).id, instanceId: COPY_B },
          ],
        },
      }),
    );
    await first.getByRole("button", { name: "Verify account" }).click();
    await page.evaluate(
      async ([a, b]) => {
        await fetch("/api/market/listings/batch", {
          method: "POST",
          body: JSON.stringify({
            items: [
              { instanceId: a, subjectId: "42", startPrice: "17123456" },
              { instanceId: b, subjectId: "46", startPrice: "23000000" },
            ],
          }),
        });
      },
      [COPY_A, COPY_B],
    );
    await expect(
      first.getByRole("button", { name: /^My Last Listing: \$17/ }),
    ).toBeEnabled();
    await expect(
      second.getByRole("button", { name: /^My Last Listing: \$23/ }),
    ).toBeEnabled();
    expect(reads).toBe(0);
    await expect(first.locator("input")).toHaveValue("12.00");
    await first.getByRole("button", { name: /^My Last Listing: \$17/ }).click();
    await expect(first.locator("input")).toHaveValue("17.123456");
    await expect(second.locator("input")).toHaveValue("12.00");
    await options.goto(
      `chrome-extension://${extensionId}/options.html#sales-overlay`,
    );
    const group = options.locator("#sales-overlay"),
      adjust = group.getByLabel("My Last Listing price adjustment", {
        exact: true,
      });
    await expect(adjust).toHaveValue("0");
    await adjust.fill("-0.123456");
    await group.getByRole("button", { name: "Save", exact: true }).click();
    await first.getByRole("button", { name: /^My Last Listing: \$17/ }).click();
    await expect(first.locator("input")).toHaveValue("17");
    await page.getByRole("button", { name: "My Last Listing", exact: true }).click();
    await expect(second.locator("input")).toHaveValue("22.876544");
    const click = group.getByRole("switch", {
      name: "Set price when My Last Listing is clicked",
      exact: true,
    });
    await click.uncheck();
    await expect(adjust).toBeDisabled();
    await group.getByRole("button", { name: "Save", exact: true }).click();
    await expect(first.locator(".price-badge.history")).toHaveAttribute(
      "role",
      "img",
    );
    await click.check();
    await group.getByRole("button", { name: "Save", exact: true }).click();
    await mkdir("test-results/screenshots", { recursive: true });
    await page.screenshot({
      path: "test-results/screenshots/my-last-listing-batch.png",
    });
    await group.screenshot({
      path: "test-results/screenshots/my-last-listing-settings.png",
    });
    await page.goto("https://kosmora.io/market/sell?subject=42");
    await page.getByRole("button", { name: "Verify account" }).click();
    const start = page.getByTestId("sell-start"),
      badge = page.getByRole("button", { name: /^My Last Listing: \$17/ });
    await expect(badge).toBeEnabled();
    await badge.click();
    await expect(start).toHaveValue("17");
    await expect(page.getByTestId("t3-sell-reserve")).toHaveValue("20");
    await start.evaluate((el) => el.setAttribute("readonly", ""));
    await expect(badge).toBeDisabled();
    await expect(page.locator("body")).not.toHaveAttribute(
      "data-submitted",
      "true",
    );
    expect(writeRequests).toBe(0);
    account = "OtherPlayer";
    await page.evaluate(() => fetch("/api/me").then((r) => r.json()));
    await expect(page.locator(".price-badge.history")).toHaveText(/^My Last Listing: (?:—|No recorded listing)$/);
    expect(reads).toBe(0);
    await group
      .getByLabel("Show My Last Listing price", { exact: true })
      .uncheck();
    await group.getByRole("checkbox", { name: "Show Custom Pricing button", exact: true }).uncheck();
    await group.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator("[data-kosmore-sales-overlay]")).toHaveCount(0);
  } finally {
    await page.unroute("**/api/market/listings/batch");
    await options.close();
    await page.unroute("**/api/me/auctions?**");
  }
});

test("listing performance: confirmed writes update the saved sale price without history reads", async () => {
  let reads = 0;
  await page.route("**/api/me/auctions?**", (route) => {
    reads++;
    return route.fulfill({ json: myListingPage([myListing(4000, "42")]) });
  });
  await page.route("https://kosmora.io/api/auctions", (route) =>
    route.fulfill({
      json: {
        auctionId: myListing(4001).id,
        subjectId: "42",
        startPrice: "29000000",
      },
    }),
  );
  await page.route("**/api/auctions/" + myListing(4001).id, (route) =>
    route.fulfill({
      json: { auction: myListing(4001, "42", { startPrice: "29000000" }) },
    }),
  );
  await page.route("https://kosmora.io/api/auctions/quote", (route) =>
    route.fulfill({ json: { auctionId: myListing(4001).id } }),
  );
  try {
    await worker.evaluate(async () => {
      const saved = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as object;
      await chrome.storage.local.set({
        "kosmore.settings": {
          ...saved,
          showSalesLastSale: false,
          showSalesLowestListing: false,
        },
      });
    });
    await page.goto("https://kosmora.io/market/sell?subject=42");
    const badge = page.locator(
      "[data-kosmore-sales-overlay] .price-badge.history",
    );
    await expect(badge).toContainText("—");
    expect(reads).toBe(0);
    await page.getByRole("button", { name: "Verify account" }).click();
    await expect(badge).toContainText("No recorded listing");
    await page.reload();
    await page.getByRole("button", { name: "Verify account" }).click();
    await expect(badge).toContainText("No recorded listing");
    expect(reads).toBe(0);
    await page.getByTestId("sell-start").fill("99");
    await page.evaluate(() =>
      fetch("/api/auctions/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }),
    );
    await page.waitForTimeout(180);
    expect(reads).toBe(0);
    await page.evaluate(() =>
      fetch("/api/auctions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }),
    );
    await expect(badge).toContainText("$29");
    expect(reads).toBe(0);
    await expect(page.getByTestId("sell-start")).toHaveValue("99");
    await badge.click();
    await expect(page.getByTestId("sell-start")).toHaveValue("29");
    await expect(page.locator("body")).not.toHaveAttribute(
      "data-submitted",
      "true",
    );
    await mkdir("test-results/screenshots", { recursive: true });
    await page.screenshot({
      path: "test-results/screenshots/last-listing-cached-single.png",
    });
  } finally {
    await page.unroute("**/api/me/auctions?**");
    await page.unroute("https://kosmora.io/api/auctions");
    await page.unroute("https://kosmora.io/api/auctions/quote");
    await page.unroute("**/api/auctions/" + myListing(4001).id);
  }
});

test("card and sales overlays remain independent of the hover-tooltip switch", async () => {
  await worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...settings,
        enabled: false,
        showQuestOverlay: true,
      },
    });
  });
  await page.goto("https://kosmora.io/collection");
  const quest = page.locator("[data-kosmore-card-overlays] .quest");
  await expect(quest).toBeVisible();
  await page.locator(".kc-article").hover();
  await expect(page.locator("#kosmore-root")).toHaveCount(0);
  await page.goto(
    `https://kosmora.io/market/sell?subject=42&instance=${COPY_A}`,
  );
  const sales = page.locator("[data-kosmore-sales-overlay]");
  await expect(sales.getByRole("button", { name: /^Last Sale/ })).toBeEnabled();
  await expect(
    sales.getByRole("button", { name: /^Lowest Listed/ }),
  ).toBeEnabled();
  await worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...settings,
        salesOverlaysEnabled: false,
        cardOverlaysEnabled: false,
      },
    });
  });
  await expect(sales).toHaveCount(0);
  await page.goto("https://kosmora.io/collection");
  await expect(quest).toHaveCount(0);
  expect(writeRequests).toBe(0);
});

test("single-sale badges share settings and respect click toggles, visibility, readonly inputs and minimum prices", async () => {
  const details = serviceDetails("42");
  details.sales.plain.lastSale.price = "12000000";
  details.auctions[0].price = "10000000";
  const fixture = await mockServiceCard(worker, parseServicesCard(details, "42"));
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    const settings = options.locator("#sales-overlay"),
      save = settings.getByRole("button", {
        name: "Save",
        exact: true,
      });
    await settings
      .getByLabel("Last Sale price adjustment", { exact: true })
      .fill("-1");
    await settings
      .getByLabel("Lowest Listed price adjustment", { exact: true })
      .fill("2");
    await save.click();
    await page.goto(
      `https://kosmora.io/market/sell?subject=42&instance=${COPY_A}`,
    );
    const input = page.getByTestId("sell-start"),
      widget = page.locator("[data-kosmore-sales-overlay]");
    await widget.getByRole("button", { name: /^Last Sale: \$12/ }).click();
    await expect(input).toHaveValue("11");
    await widget.getByRole("button", { name: /^Lowest Listed: \$10/ }).click();
    await expect(input).toHaveValue("12");
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { priceModel: Record<string, string> })
            .priceModel["Starting price"],
      ),
    ).toBe("12");
    await expect(page.getByTestId("t3-sell-reserve")).toHaveValue("20");
    await input.evaluate((el) => {
      (el as HTMLInputElement).readOnly = true;
    });
    await expect(
      widget.getByRole("button", { name: /^Last Sale/ }),
    ).toBeDisabled();
    await input.evaluate((el) => {
      (el as HTMLInputElement).readOnly = false;
    });
    await expect(
      widget.getByRole("button", { name: /^Last Sale/ }),
    ).toBeEnabled();
    await mkdir("test-results/screenshots", { recursive: true });
    await page.screenshot({
      path: "test-results/screenshots/sales-badges-single.png",
    });
    await settings
      .getByLabel("Last Sale price adjustment", { exact: true })
      .fill("-20");
    await save.click();
    await widget.getByRole("button", { name: /^Last Sale/ }).click();
    await expect(input).toHaveValue("1");
    await expect(widget.locator("[data-kosmore-price-source]")).toContainText(
      "Starting price set to 1 Kosmo",
    );
    await settings
      .getByRole("switch", {
        name: "Set price when Last Sale is clicked",
        exact: true,
      })
      .uncheck();
    await expect(
      settings.getByLabel("Last Sale price adjustment", { exact: true }),
    ).toBeDisabled();
    await save.click();
    await expect(widget.locator(".sale")).toContainText("$12");
    await expect(
      widget.getByRole("button", { name: /^Last Sale/ }),
    ).toHaveCount(0);
    await widget.locator(".sale").click();
    await expect(input).toHaveValue("1");
    await settings
      .getByRole("checkbox", { name: "Show Lowest Listed price", exact: true })
      .uncheck();
    await expect(
      settings.getByRole("switch", {
        name: "Set price when Lowest Listed is clicked",
        exact: true,
      }),
    ).toBeDisabled();
    await save.click();
    await expect(widget.locator(".auction")).toHaveCount(0);
    await settings
      .getByRole("switch", { name: "Enable sales overlay", exact: true })
      .uncheck();
    await expect(settings).toHaveClass(/settings-group-disabled/);
    await expect(save).toBeDisabled();
    await expect(widget).toHaveCount(0);
    await options.reload();
    await expect(
      settings.getByLabel("Last Sale price adjustment", { exact: true }),
    ).toHaveValue("-20");
    await expect(
      settings.getByRole("switch", {
        name: "Enable sales overlay",
        exact: true,
      }),
    ).not.toBeChecked();
    await expect(page.locator("body")).not.toHaveAttribute(
      "data-submitted",
      "true",
    );
    expect(writeRequests).toBe(0);
  } finally {
    await fixture.evaluate(remove => remove());
    await options.close();
  }
});
test("Discount type preserves saved settings and verified sell screens omit the history refresh", async () => {
  await pulsarSettings({
    salesDiscountEnabled: true,
    salesDiscountMode: "percent",
    salesDiscountAmount: 18,
  });
  const options = await context.newPage();
  let historyReads = 0;
  await page.route("**/api/me/auctions?**", (route) => {
    historyReads++;
    return route.abort();
  });
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html#sales-overlay`);
    const sales = options.locator("#sales-overlay");
    const type = sales.getByRole("group", { name: "Discount type", exact: true });
    const flat = type.getByRole("radio", { name: "Flat", exact: true });
    const percent = type.getByRole("radio", { name: "Percent", exact: true });
    await expect(percent).toBeChecked();
    await percent.press("ArrowLeft");
    await expect(flat).toBeChecked();
    await sales.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(percent).toBeChecked();
    await flat.click();
    await sales.getByRole("button", { name: "Save", exact: true }).click();
    await expect(sales.getByRole("status")).toContainText("Saved");
    await options.reload();
    await expect(flat).toBeChecked();
    await expect(percent).not.toBeChecked();
    await expect(sales.getByLabel("Amount", { exact: true })).toHaveValue("18");
    for (const path of ["/market/sell?subject=42", "/market/sell/batch?s=42.v,46.f"]) {
      await page.goto("https://kosmora.io" + path);
      const row = page.locator("[data-kosmore-sales-overlay]").first();
      await expect(row.locator(".price-badge.history")).toContainText("No recorded listing");
      await expect(row.getByRole("button", { name: "Refresh my listing history" })).toHaveCount(0);
    }
    expect(historyReads).toBe(0);
  } finally {
    await page.unroute("**/api/me/auctions?**");
    await options.close();
  }
});

test("Quick Prices retain their order and nodes through refreshes, and rarity warnings leave submission available", async () => {
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    const settings = options.locator("#sales-overlay"),
      quickSwitch = settings.getByRole("checkbox", {
        name: "Show Custom Quick Prices",
        exact: true,
      });
    await expect(quickSwitch).not.toBeChecked();
    const discount = settings.getByRole("checkbox", {
      name: "Show Discount button",
    });
    const amount = settings.getByLabel("Amount", { exact: true }),
      type = settings.getByRole("group", { name: "Discount type", exact: true }),
      threshold = settings.getByLabel("Threshold", { exact: true });
    await expect(discount).not.toBeChecked();
    await expect(amount).toBeVisible();
    await expect(amount).toBeDisabled();
    await discount.check();
    await expect(amount).toHaveValue("25");
    await expect(type.getByRole("radio", { name: "Flat" })).toBeChecked();
    await expect(threshold).toHaveValue("5");
    const amountBox = (await amount.boundingBox())!,
      typeBox = (await type.boundingBox())!,
      thresholdBox = (await threshold.boundingBox())!;
    expect(typeBox.x + typeBox.width).toBeCloseTo(amountBox.x + amountBox.width, 0);
    expect(typeBox.y).toBeGreaterThan(amountBox.y + amountBox.height);
    expect(thresholdBox.y).toBeGreaterThan(typeBox.y + typeBox.height);
    await discount.uncheck();
    const quick = settings.getByRole("group", { name: "Show Custom Quick Prices" }),
      priceInput = quick.getByLabel("New Price", { exact: true }),
      addPrice = quick.getByRole("button", { name: "Add price" });
    await expect(priceInput).toBeVisible();
    await expect(priceInput).toBeDisabled();
    await expect(addPrice).toBeDisabled();
    await quickSwitch.check();
    const priceBox = (await priceInput.boundingBox())!,
      addBox = (await addPrice.boundingBox())!;
    const labelBox = (await quick.getByText("New Price", { exact: true }).boundingBox())!;
    expect(labelBox.x).toBe(priceBox.x);
    expect(labelBox.y + labelBox.height).toBeLessThanOrEqual(priceBox.y);
    expect(priceBox.x).toBe(amountBox.x);
    expect(addBox.x + addBox.width).toBeCloseTo(priceBox.x + priceBox.width, 0);
    expect(addBox.y).toBeGreaterThan(priceBox.y + priceBox.height);
    for (const price of ["50", "2.25", "60"]) {
      await priceInput.fill(price);
      await addPrice.click();
    }
    const firstPrice = quick.getByRole("listitem").first();
    await expect(firstPrice.getByRole("button").first()).toHaveAccessibleName("Remove price 1");
    await expect(firstPrice.getByRole("button").first().locator("svg")).toBeVisible();
    await firstPrice.getByRole("button").first().hover();
    await expect(firstPrice.getByRole("button").first()).toHaveCSS("color", "rgb(255, 118, 126)");
    await expect(firstPrice.getByRole("button").nth(1)).toHaveAccessibleName("Move price 1 up");
    await quick.getByRole("button", { name: "Move price 2 up" }).click();
    await quick.getByRole("button", { name: "Remove price 3" }).click();
    await settings
      .getByRole("checkbox", { name: "Use Custom Rarity Minimums" })
      .check();
    const minimums = settings.getByRole("group", {
      name: "Use Custom Rarity Minimums",
    });
    const commonBox = (await minimums
        .getByLabel("Common", { exact: true })
        .boundingBox())!,
      uncommonBox = (await minimums
        .getByLabel("Uncommon", { exact: true })
        .boundingBox())!;
    expect(uncommonBox.y).toBeGreaterThan(commonBox.y + commonBox.height);
    const epic = minimums.getByLabel("Epic", { exact: true });
    await expect(epic).toHaveValue("20");
    await epic.fill("19");
    const save = settings.getByRole("button", { name: "Save", exact: true });
    await save.click();
    await expect(settings.getByRole("status")).toContainText(
      "Epic minimum of at least 20",
    );
    await epic.fill("40");
    await save.click();
    await expect(settings.getByRole("status")).toContainText("Saved");
    await page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
    const row = page.locator(".bsell-row").first(),
      prices = row
        .getByRole("region", { name: "Quick Prices" })
        .getByRole("button"),
      start = row.getByRole("textbox", { name: /Starting price/ }),
      refresh = row.getByRole("button", { name: "Refresh my listing history" });
    await start.evaluate((input) => {
      const box = document.createElement("span");
      box.className = "bsell-input";
      input.before(box);
      box.append(input);
    });
    await page.getByTestId("submit-sales").evaluate((button) => {
      const screen = button.closest(".bsell")!;
      const footer = document.createElement("div");
      footer.className = "dock action-bar bsell-bar";
      const info = document.createElement("span");
      info.className = "action-bar-info";
      info.textContent = "2 cards";
      button.removeAttribute("data-testid");
      button.setAttribute("class", "ui-btn ui-btn-primary");
      button.textContent = "Put on sale";
      footer.append(info, button);
      screen.after(footer);
    });
    await page.addStyleTag({
      content: `
        .bsell-prices { display:grid; grid-template-columns:155px 1fr; align-items:end; gap:10px }
        .bsell-prices label { display:grid; gap:6px }
        .bsell-prices label > span { color:#bea9d4 }
        .bsell-bar { display:flex; flex-wrap:wrap; gap:12px }
        .bsell-bar > .action-bar-info { flex:1 }
      `,
    });
    await row.locator(".kc").evaluate((card) => card.classList.add("kc-epic"));
    await expect(prices).toHaveText(["$2.25", "$50"]);
    const overlay = row.locator("[data-kosmore-sales-overlay]");
    await expect(
      overlay.locator(".quick-prices-label:has(+ .badges + .quick-prices)"),
    ).toHaveText("Quick Prices");
    await prices
      .first()
      .evaluate((node) => node.setAttribute("data-test-original", ""));
    await expect(refresh).toHaveCount(0);
    await settings
      .getByLabel("Last Sale price adjustment", { exact: true })
      .fill("-1");
    await save.click();
    await expect(settings.getByRole("status")).toContainText("Saved");
    await expect(prices.first()).toHaveAttribute("data-test-original", "");
    const rowWarning = overlay.locator('[data-kosmore-sales-warning="row"]');
    const controlsOffset = () =>
      row.evaluate((element) => {
        const box = element
          .querySelector(".bsell-input")!
          .getBoundingClientRect();
        const tools = element
          .querySelector(".suggested")!
          .getBoundingClientRect();
        return tools.y - box.y;
      });
    await start.fill("50");
    await expect(rowWarning).toHaveCount(0);
    const offset = await controlsOffset();
    await prices.first().click();
    await expect(start).toHaveValue("20");
    await expect(row.locator("[data-kosmore-price-source]")).toHaveText("Quick Price $2.25 · 20 Kosmo");
    await expect(rowWarning).toHaveText("Below Epic minimum of 40");
    await expect(rowWarning).toHaveCSS("color", "rgb(255, 130, 139)");
    expect(await controlsOffset()).toBeCloseTo(offset, 1);
    const startBox = (await start.boundingBox())!,
      warningBox = (await rowWarning.boundingBox())!;
    expect(warningBox.y).toBeGreaterThanOrEqual(startBox.y + startBox.height);
    const submit = page.getByRole("button", {
        name: "Put on sale",
        exact: true,
      }),
      summary = page.locator(
        '.bsell-bar > button + [data-kosmore-sales-warning="summary"]',
      );
    await expect(summary).toHaveText(
      "Some cards are below their configured minimums",
    );
    const summaryBox = (await summary.boundingBox())!,
      submitBox = (await submit.boundingBox())!;
    await expect(summary).toHaveCSS("text-align", "end");
    expect(summaryBox.y - submitBox.y - submitBox.height).toBeCloseTo(4, 0);
    await prices.last().click();
    await expect(start).toHaveValue("50");
    await expect(row.locator("[data-kosmore-price-source]")).toHaveText("Quick Price $50 · 50 Kosmo");
    await expect(rowWarning).toHaveCount(0);
    await expect(summary).toHaveCount(0);
    await start.fill("30");
    await expect(rowWarning).toBeVisible();
    await expect(summary).toBeVisible();
    await submit.click();
    await expect(page.locator("body")).toHaveAttribute(
      "data-submitted",
      "true",
    );
    expect(writeRequests).toBe(0);
  } finally {
    await options.close();
  }
});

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

test("Discount uses saved unsold listings on both sell screens without refreshing history", async () => {
  await pulsarSettings({
    salesDiscountEnabled: true,
    salesDiscountMode: "percent",
    salesDiscountThreshold: 2,
  });
  await seedDiscountHistory([
    {
      id: myListing(20).id,
      copyId: COPY_A,
      startPrice: "102500000",
      group: "unsold",
    },
    {
      id: myListing(19).id,
      copyId: COPY_A,
      startPrice: "110000000",
      group: "unsold",
    },
  ]);
  let historyReads = 0;
  await page.route("**/api/me/auctions?**", (route) => {
    historyReads++;
    return route.abort();
  });
  const fixture = await mockServiceCard(worker, parseServicesCard(serviceDetails("42"), "42"));
  try {
    await page.goto(
      `https://kosmora.io/market/sell?subject=42&instance=${COPY_A}`,
    );
    const historyButtons = ".history-controls > .history + .discount:last-child";
    await expect(page.locator(historyButtons)).toBeVisible();
    await page
      .getByRole("button", { name: "Discount: $76.5", exact: true })
      .click();
    await expect(page.getByTestId("sell-start")).toHaveValue("76.5");
    await page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
    await page.route("**/api/market/listings/batch?**", (route) =>
      route.fulfill({
        json: {
          items: [
            {
              key: "42.v",
              instanceId: COPY_A,
              card: { subjectId: "42" },
              rarity: "Rare",
              suggestion: "100",
            },
          ],
        },
      }),
    );
    await page.evaluate(() =>
      fetch("/api/market/listings/batch?subjects=42.v").then((response) =>
        response.json(),
      ),
    );
    const first = page.locator(".bsell-row").first();
    await expect(first.locator(historyButtons)).toBeVisible();
    await page.getByRole("button", { name: "Discount", exact: true }).click();
    await expect(first.locator("input")).toHaveValue("76.5");
    await expect(page.locator(".bsell-row").nth(1).getByText("No Discount available", { exact: true })).toBeVisible();
    await first
      .getByRole("button", { name: "Discount: $76.5", exact: true })
      .click();
    await expect(
      first.getByRole("textbox", { name: /Starting price/ }),
    ).toHaveValue("76.5");
    expect(historyReads).toBe(0);
  } finally {
    await fixture.evaluate((remove) => remove());
    await page.unroute("**/api/me/auctions?**");
    await page.unroute("**/api/market/listings/batch?**");
  }
});

test("Discount checks the outcomes of saved submissions without a history refresh", async () => {
  await pulsarSettings({ salesDiscountEnabled: true });
  const listings = Array.from({ length: 6 }, (_, index) =>
    myListing(510 + index, "42"),
  );
  await seedDiscountHistory(
    listings.map(({ id, endsAt }, index) => ({
      id,
      copyId: COPY_A,
      startPrice: index === 0 ? "498000000" : "325000000",
      ...(index < 4
        ? { submittedAt: Date.now() - (index + 1) * 3_600_000 }
        : { group: "unsold" as const, state: "expired", endsAt }),
    })),
  );
  let historyReads = 0,
    detailReads = 0;
  await page.route("**/api/me/auctions?**", (route) => {
    historyReads++;
    return route.abort();
  });
  await page.route("**/api/auctions/*", (route) => {
    const listing = listings.find(({ id }) =>
      route.request().url().endsWith(id),
    );
    if (!listing) return route.fallback();
    detailReads++;
    return route.fulfill({ json: { ...listing, copy: { id: COPY_A } } });
  });
  await page.goto(
    `https://kosmora.io/market/sell?subject=42&instance=${COPY_A}`,
  );
  await page
    .getByRole("button", { name: "Discount: $473", exact: true })
    .click();
  await expect(page.getByTestId("sell-start")).toHaveValue("473");
  const saved = await worker.evaluate(async (key) => {
    return (
      (await chrome.storage.local.get(key))[key] as {
        listings: TrackedListing[];
      }
    ).listings;
  }, savedDiscountHistoryKey);
  expect(
    saved
      .slice(0, 4)
      .every(({ state, group }) => state === "expired" && group === "unsold"),
  ).toBe(true);
  expect(saved[0].startPrice).toBe("498000000");
  expect(detailReads).toBe(4);
  expect(historyReads).toBe(0);
});

test("Discount does not probe older auction details when the saved history is insufficient", async () => {
  await pulsarSettings({ salesDiscountEnabled: true });
  const listings = Array.from({ length: 6 }, (_, i) =>
    myListing(460 + i, "42", {
      startPrice: i === 0 ? "420000000" : "399000000",
    }),
  );
  await seedDiscountHistory(
    [listings[0], ...listings.slice(4)].map(({ id, startPrice, endsAt }) => ({
      id,
      startPrice,
      endsAt,
      state: "expired",
      group: "unsold",
    })),
  );
  await page.route("**/api/me/auctions?**", (route) =>
    route.fulfill({
      json: {
        ...myListingPage(listings.slice(0, 4)),
        relistAll: {
          items: [{ auctionId: listings[0].id, instanceId: COPY_A }],
        },
      },
    }),
  );
  let detailReads = 0;
  await page.route("**/api/auctions/*", (route) => {
    const index = listings.findIndex(({ id }) =>
      route.request().url().endsWith(id),
    );
    if (index < 0) return route.fallback();
    detailReads++;
    return route.fulfill({
      json: { ...listings[index], copy: { id: index === 2 ? COPY_B : COPY_A } },
    });
  });
  await page.route("**/api/market/listings/batch?**", (route) =>
    route.fulfill({
      json: {
        items: [
          {
            key: "42.v",
            instanceId: COPY_A,
            card: { subjectId: "42" },
            rarity: "Epic",
            suggestion: { start: "210000000" },
          },
        ],
      },
    }),
  );
  await page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
  await page.evaluate(() =>
    fetch("/api/market/listings/batch?subjects=42.v").then((response) =>
      response.json(),
    ),
  );
  const row = page.locator(".bsell-row").first();
  await expect(row.locator(".price-badge.history")).toContainText("No recorded listing");
  await expect(row.getByRole("button", { name: "Refresh my listing history" })).toHaveCount(0);
  await expect(row.locator(".discount")).toHaveCount(0);
  expect(detailReads).toBe(0);
});

test("late sales prices cannot populate a replaced batch row or edit a new card automatically", async () => {
  let release!: () => void, started!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  await page.route("**/api/collection/42", async (route) => {
    started();
    await held;
    await route.fulfill({ json: card("42") });
  });
  await page.route("**/api/cards/*/prices?**", async (route) => {
    const id = new URL(route.request().url()).pathname.split("/")[3],
      data = prices(1);
    data.prices.sales[0].price = id === "42" ? "90000000" : "7000000";
    await route.fulfill({ json: data });
  });
  try {
    await page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
    await ready;
    const oldInput = await page
      .locator(".bsell-row input")
      .first()
      .elementHandle();
    await page
      .locator(".bsell-row")
      .first()
      .evaluate(
        (row, html) => {
          row.outerHTML = html;
        },
        batchSellRow("47", "Orion Nebula"),
      );
    release();
    const first = page.locator(".bsell-row").first();
    await expect(first.locator("[data-kosmore-sales-overlay]")).toHaveAttribute(
      "data-subject",
      "47",
    );
    await expect(
      first.getByRole("button", { name: /^Last Sale: \$7/ }),
    ).toBeEnabled();
    await expect(first.locator(".price-badge.sale")).not.toContainText("$90");
    await expect(first.locator("input")).toHaveValue("12.00");
    expect(await oldInput!.evaluate((el) => el.isConnected)).toBe(false);
    await first.getByRole("button", { name: /^Last Sale: \$7/ }).click();
    await expect(first.locator("input")).toHaveValue("7");
    await expect(
      page.locator(".bsell-row").nth(1).locator("input"),
    ).toHaveValue("12.00");
    await expect(page.locator("body")).not.toHaveAttribute(
      "data-submitted",
      "true",
    );
    expect(writeRequests).toBe(0);
  } finally {
    release();
    await page.unroute("**/api/collection/42");
    await page.unroute("**/api/cards/*/prices?**");
  }
});
test("listed-price links open encoded market searches and header indicators match their card overlays", async () => {
  await worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...saved,
        showActiveAuctionsOverlay: true,
        showSaleHistoryOverlay: true,
        showFriendInterestOverlay: true,
        showQuestOverlay: true,
      },
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "",
        families: ["Astronomy"],
      },
    });
  });
  let name = "George Wade",
    nativeClicks = 0;
  await page.exposeFunction("recordNativeCardClick", () => {
    nativeClicks++;
  });
  await page.route("**/api/collection/*", async (route) =>
    route.fulfill({ json: { ...card(), name } }),
  );
  await page.route("**/market?**", async (route) => {
    await route.fulfill({
      contentType: "text/html",
      body: "<html><body><h1>Market</h1></body></html>",
    });
  });
  try {
    await page.goto("https://kosmora.io/collection");
    await page.evaluate(
      (html) => {
        document.body.dataset.nativeClicks = "0";
        document.querySelector("main")!.innerHTML = html;
      },
      `<a href="/card/42" style="display:block;width:270px" onclick="window.recordNativeCardClick()">${face("42", name)}</a>`,
    );
    const cardRoot = page.locator(".kc-article"),
      link = cardRoot.locator("[data-kosmore-card-overlays] a.auction");
    await expect(link).toHaveAttribute("href", "/market?q=George+Wade");
    await cardRoot.hover();
    const popup = page.locator("#kosmore-root");
    await expect(popup.locator(".header-signals .signal-badge")).toHaveCount(2);
    await expect(
      popup.locator(
        ".header-signals .auction,.header-signals .sale,.top .sell-button",
      ),
    ).toHaveCount(0);
    await expect(
      popup
        .locator(".footer")
        .getByRole("button", { name: "Sell card", exact: true }),
    ).toBeVisible();
    for (const kind of ["quest", "friend"]) {
      const styles = (el: Element) => {
        const badge = getComputedStyle(el),
          icon = getComputedStyle(el.querySelector("svg")!);
        return {
          color: icon.color,
          border: badge.borderColor,
          background: badge.backgroundColor,
        };
      };
      expect(
        await popup.locator(`.header-signals .${kind}`).evaluate(styles),
      ).toEqual(
        await cardRoot
          .locator(`[data-kosmore-card-overlays] .${kind}`)
          .evaluate(styles),
      );
    }
    for (const [kind, selector] of [
      ["sale", ".last-sold"],
      ["auction", ".listed-for"],
    ])
      expect(
        await popup
          .locator(selector)
          .evaluate((el) => getComputedStyle(el.querySelector("svg")!).color),
      ).toBe(
        await cardRoot
          .locator(`[data-kosmore-card-overlays] .${kind} svg`)
          .evaluate((el) => getComputedStyle(el).color),
      );
    await mkdir("test-results/screenshots", { recursive: true });
    await popup.screenshot({
      path: "test-results/screenshots/tooltip-market-links.png",
    });
    await page.keyboard.press("Escape");
    await link.click();
    await expect(page).toHaveURL("https://kosmora.io/market?q=George+Wade");
    expect(nativeClicks).toBe(0);
    name = "A & B, C / D?";
    await page.goto("https://kosmora.io/collection");
    await page.locator(".kc-article").hover();
    const listed = page.locator("#kosmore-root .listed-for");
    await expect(listed).toHaveAttribute(
      "href",
      "/market?q=A+%26+B%2C+C+%2F+D%3F",
    );
    await listed.focus();
    await listed.press("Enter");
    await expect(page).toHaveURL(
      "https://kosmora.io/market?q=A+%26+B%2C+C+%2F+D%3F",
    );
    expect(new URL(page.url()).searchParams.get("q")).toBe(name);
    expect(writeRequests).toBe(0);
  } finally {
    await page.unroute("**/api/collection/*");
    await page.unroute("**/market?**");
  }
});
test("listed-price links work through multi-select without toggling a card selection", async () => {
  await worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": { ...saved, showActiveAuctionsOverlay: true },
    });
  });
  await page.route("**/collection", (route) =>
    route.fulfill({ contentType: "text/html", body: multiSelectFixture() }),
  );
  let selection: (string | null)[] = [];
  await page.exposeFunction(
    "recordMarketSelection",
    (values: (string | null)[]) => {
      selection = values;
    },
  );
  await page.route("**/market?**", async (route) => {
    await route.fulfill({
      contentType: "text/html",
      body: "<html><body><h1>Market</h1></body></html>",
    });
  });
  try {
    await page.goto("https://kosmora.io/collection");
    const first = page.locator(".kc-article").first();
    await first.hover();
    await page.mouse.down();
    await page.waitForTimeout(550);
    await page.mouse.up();
    await expect(page.locator(".pick-hit").first()).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.evaluate(() => {
      window.addEventListener(
        "beforeunload",
        () => {
          void (
            window as unknown as {
              recordMarketSelection: (
                values: (string | null)[],
              ) => Promise<void>;
            }
          ).recordMarketSelection(
            [...document.querySelectorAll(".pick-hit")].map((b) =>
              b.getAttribute("aria-pressed"),
            ),
          );
        },
        { once: true },
      );
    });
    await page
      .locator(".pick")
      .first()
      .locator("[data-kosmore-card-overlays] a.auction")
      .click();
    await expect(page).toHaveURL("https://kosmora.io/market?q=Northern+Lights");
    await expect.poll(() => selection).toEqual(["true", "false"]);
    expect(writeRequests).toBe(0);
  } finally {
    await page.unroute("**/collection");
    await page.unroute("**/market?**");
  }
});
test("sale screens show only badges for confirmed market history and active auctions", async () => {
  await pulsarSettings({ showSalesMyLastListing: false, salesCustomPricingEnabled: false });
  const first = page.locator(".bsell-row").nth(0),
    second = page.locator(".bsell-row").nth(1);
  await page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
  await expect(first.locator("[data-kosmore-sales-overlay]")).toHaveCount(1);
  await expect(first.locator(".price-badge")).toHaveCount(0);
  const cards = ["42", "46", "47"].map(id => {
    const details = serviceDetails(id);
    const sales = id === "46" ? details.sales.plain : details.sales.fullart;
    return { card: parseServicesCard({
      ...details,
      sales: { plain: sales, shiny: sales, fullart: sales },
      auctions: id === "42" ? ["plain", "shiny"].map(finish => ({ ...details.auctions[0], finish })) : [],
    }, id) };
  });
  const fixture = await mockServiceCards(worker, cards);
  try {
    await page.reload();
    await expect(first.locator(".price-badge.auction")).toBeVisible();
    await expect(second.locator(".price-badge.sale")).toBeVisible();
    await expect(first.locator(".price-badge.sale")).toHaveCount(0);
    await expect(second.locator(".price-badge.auction")).toHaveCount(0);
    await expect(first.locator("input")).toHaveValue("12.00");
    await expect(second.locator("input")).toHaveValue("12.00");
    await mkdir("test-results/screenshots", { recursive: true });
    await page.screenshot({
      path: "test-results/screenshots/sales-badges-confirmed-only.png",
    });
    await page.goto(
      `https://kosmora.io/market/sell?subject=42&instance=${COPY_A}`,
    );
    await expect(
      page.locator("[data-kosmore-sales-overlay] .auction"),
    ).toBeVisible();
    await expect(
      page.locator("[data-kosmore-sales-overlay] .sale"),
    ).toHaveCount(0);
    await page.goto(
      `https://kosmora.io/market/sell?subject=46&instance=${COPY_A}`,
    );
    await expect(
      page.locator("[data-kosmore-sales-overlay] .sale"),
    ).toBeVisible();
    await expect(
      page.locator("[data-kosmore-sales-overlay] .auction"),
    ).toHaveCount(0);
    await page.goto(
      `https://kosmora.io/market/sell?subject=47&instance=${COPY_A}`,
    );
    await expect(page.locator("[data-kosmore-sales-overlay]")).toHaveAttribute(
      "hidden",
      "",
    );
    await expect(page.locator("[data-kosmore-sales-overlay]")).toBeHidden();
    await expect(
      page.locator("[data-kosmore-sales-overlay] .price-badge"),
    ).toHaveCount(0);
    await expect(page.getByTestId("sell-start")).toHaveValue("12.00");
    expect(writeRequests).toBe(0);
  } finally {
    await fixture.evaluate(remove => remove());
  }
});
test("pack summary star stops when offscreen overlays finish during a card entrance", async () => {
  await worker.evaluate(async () => {
    const key = "kosmore.settings";
    const saved = (await chrome.storage.local.get(key))[key] as object;
    await chrome.storage.local.set({
      [key]: { ...saved, showSaleHistoryOverlay: true },
    });
  });
  const viewport = page.viewportSize()!;
  let releaseFirst!: () => void, releaseSecond!: () => void;
  const first = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  const second = new Promise<void>((resolve) => {
    releaseSecond = resolve;
  });
  const priceRoute = "**/api/cards/*/prices?**";
  let lastRequestStarted = false;
  await page.route(priceRoute, async (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-2);
    if (id === "42") await first;
    if (id === "47") {
      lastRequestStarted = true;
      await second;
    }
    await route.fulfill({ json: prices(3) });
  });
  try {
    await page.setViewportSize({ width: 1440, height: 335 });
    await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    const badge = page.locator(
      ".ko-summary > [data-kosmore-pack-summary-status]:has(+ .ko-grid)",
    );
    const star = badge.locator(".kosmore-star");
    const grid = page.locator(".ko-grid");
    const cards = page.locator(".ko-grid > li");
    await expect(badge.getByText("KosMore", { exact: true })).toBeVisible();
    const gridTop = await grid.evaluate(
      (element) => element.getBoundingClientRect().top,
    );
    await expect(badge.getByRole("status")).toContainText(
      "Loading card overlays",
    );
    await expect(badge.getByRole("status")).toHaveCSS(
      "clip-path",
      "inset(50%)",
    );
    await expect(star).toHaveCSS("animation-name", "spin");
    await expect(star).toHaveCSS("color", "rgb(222, 193, 127)");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(star).toHaveCSS("animation-name", "none");
    await expect(badge.getByRole("status")).toContainText(
      "Loading card overlays",
    );
    await page.emulateMedia({ reducedMotion: "no-preference" });

    releaseFirst();
    await expect(
      cards.first().locator("[data-kosmore-card-overlays] .sale"),
    ).toBeVisible();
    const last = cards.nth(4);
    await expect(last).not.toBeInViewport();
    await expect.poll(() => lastRequestStarted).toBe(true);
    await expect(star).toHaveCSS("animation-name", "spin");
    await page.addStyleTag({
      content: `@keyframes recap-card-entrance { from { opacity: 0 } to { opacity: 1 } }
        .ko-grid > li:nth-child(5) { animation: recap-card-entrance 60s both; }`,
    });
    releaseSecond();
    await expect(
      grid.locator("[data-kosmore-card-overlays] .sale"),
    ).toHaveCount(6);
    await expect(star).toHaveCSS("animation-name", "none");
    expect(await last.evaluate((element) =>
      element.getAnimations().some((animation) => animation.playState === "running"))).toBe(true);
    await expect(star).toHaveCSS("color", "rgb(134, 239, 172)");
    await expect(badge.getByText("KosMore")).toHaveCSS(
      "color",
      "rgb(134, 239, 172)",
    );
    await expect(badge.getByRole("status")).toBeEmpty();
    expect(
      await grid.evaluate((element) => element.getBoundingClientRect().top),
    ).toBe(gridTop);

    await page.goto(`https://kosmora.io/packs/open?id=${OPENING}`);
    await expect(
      page.locator("[data-kosmore-pack-summary-status]"),
    ).toHaveCount(0);
  } finally {
    releaseFirst();
    releaseSecond();
    await page.goto("about:blank");
    await page.unroute(priceRoute);
    await page.emulateMedia({ reducedMotion: null });
    await page.setViewportSize(viewport);
  }
});

test("pack summary star shows first and repeated cooldowns until overlays finish", async () => {
  await worker.evaluate(async () => {
    const key = "kosmore.settings";
    const saved = (await chrome.storage.local.get(key))[key] as object;
    await chrome.storage.local.set({
      [key]: {
        ...saved,
        showSaleHistoryOverlay: true,
        showLastSalePriceOverlay: true,
        collectSaleRateData: false,
      },
    });
  });
  const priceRoute = "**/api/cards/42/prices?finish=fullart";
  let requests = 0;
  let releaseSuccess!: () => void;
  const success = new Promise<void>((resolve) => {
    releaseSuccess = resolve;
  });
  await page.route(priceRoute, async (route) => {
    if (++requests <= 2) {
      await route.fulfill({
        status: 429,
        headers: { "Retry-After": "1" },
        json: {},
      });
      return;
    }
    await success;
    await route.fulfill({ json: prices(3) });
  });
  try {
    await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    const badge = page.locator("[data-kosmore-pack-summary-status]");
    const star = badge.locator(".kosmore-star");
    const label = badge.getByText("KosMore", { exact: true });
    await expect(star).toHaveCSS("color", "rgb(253, 186, 116)");
    await expect(label).toHaveCSS("color", "rgb(253, 186, 116)");
    await expect(star).toHaveCSS("animation-name", "spin");
    await expect(badge.getByRole("status")).toContainText("Rate limited.");

    await expect(star).toHaveCSS("color", "rgb(252, 165, 165)");
    await expect(label).toHaveCSS("color", "rgb(252, 165, 165)");
    await expect(badge.getByRole("status")).toContainText(
      "Rate limited again.",
    );
    await expect.poll(() => requests).toBe(3);
    await expect(star).toHaveCSS("animation-name", "spin");

    releaseSuccess();
    await expect(
      page.locator(".ko-grid [data-kosmore-card-overlays] .sale"),
    ).toHaveCount(6);
    await expect(star).toHaveCSS("color", "rgb(134, 239, 172)");
    await expect(star).toHaveCSS("animation-name", "none");
  } finally {
    releaseSuccess();
    await page.unroute(priceRoute);
  }
});

test("20-card pack summary loads all badges without scrolling", async () => {
  await worker.evaluate(async () => {
    const key = "kosmore.settings";
    const saved = (await chrome.storage.local.get(key))[key] as object;
    await chrome.storage.local.set({
      [key]: {
        ...saved,
        showSaleHistoryOverlay: true,
        showLastSalePriceOverlay: false,
        collectSaleRateData: false,
      },
    });
  });
  const viewport = page.viewportSize()!;
  const recapRoute = "**/packs/open?*recap20=1";
  const priceRoute = "**/api/cards/*/prices?**";
  const stagger = Array.from(
    { length: 20 },
    (_, i) =>
      `.ko-grid > li:nth-child(${i + 1}) { animation-delay: ${i * 25}ms; }`,
  ).join("\n");
  const html = fixture("summary", 20).replace(
    "</body>",
    `
    <style>
      .ko-grid { grid-template-columns: repeat(5, minmax(0, 1fr)); }
      @keyframes entrance { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
      .ko-grid > li { animation: entrance 200ms both; }
      ${stagger}
    </style>
    <script>
      const grid = document.querySelector('.ko-grid');
      const badgeSelector = '[data-kosmore-card-overlays]';
      const markOnce = (name, ready) => {
        if (ready && !performance.getEntriesByName(name).length) performance.mark(name);
      };
      performance.mark('recap-start');
      const observer = new MutationObserver(() => {
        const visible = grid.querySelectorAll('li:nth-child(-n+5) ' + badgeSelector).length;
        const total = grid.querySelectorAll(badgeSelector).length;
        markOnce('first-badge', visible > 0);
        markOnce('last-visible-badge', visible === 5);
        markOnce('first-offscreen-badge', total > visible);
        if (total === 20) {
          performance.mark('last-badge');
          observer.disconnect();
        }
      });
      observer.observe(grid, { subtree: true, childList: true });
      const frames = [];
      requestAnimationFrame(function sample(now) {
        frames.push(now);
        if (now - frames[0] < 675) requestAnimationFrame(sample);
        else grid.dataset.frameTimes = JSON.stringify(frames.slice(1).map((t, i) => t - frames[i]));
      });
    </script></body>`,
  );
  let offscreen = 0,
    peakOffscreen = 0;
  await page.route(recapRoute, (route) =>
    route.fulfill({ contentType: "text/html", body: html }),
  );
  await page.route(priceRoute, async (route) => {
    const id = Number(
      new URL(route.request().url()).pathname.split("/").at(-2),
    );
    const belowFold = id >= 65;
    if (belowFold) peakOffscreen = Math.max(peakOffscreen, ++offscreen);
    await new Promise((resolve) => setTimeout(resolve, 15));
    if (belowFold) offscreen--;
    await route.fulfill({ json: prices(3) });
  });
  try {
    await page.setViewportSize({ width: 1440, height: 335 });
    await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap20=1`);
    const grid = page.locator(".ko-grid");
    const cards = grid.locator(":scope > li");
    await expect(cards.nth(4)).toBeInViewport();
    await expect(cards.nth(5)).not.toBeInViewport();
    await expect(
      grid.locator("[data-kosmore-card-overlays] .sale"),
    ).toHaveCount(20);
    await expect(grid).toHaveAttribute("data-frame-times", /\[/);
    expect(peakOffscreen).toBe(1);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    if (process.env.KOSMORE_RECAP_BENCHMARK) {
      const timing = await grid.evaluate((element) => {
        const mark = (name: string) =>
          performance.getEntriesByName(name)[0].startTime;
        const frames = (
          JSON.parse(element.getAttribute("data-frame-times")!) as number[]
        ).sort((a, b) => a - b);
        return {
          firstBadgeMs: Math.round(mark("first-badge") - mark("recap-start")),
          offscreenBadgeGapMs: Math.round(
            mark("first-offscreen-badge") - mark("last-visible-badge"),
          ),
          lastBadgeMs: Math.round(mark("last-badge") - mark("recap-start")),
          entranceP95FrameMs: frames[Math.ceil(frames.length * 0.95) - 1],
          entranceMaxFrameMs: frames.at(-1),
        };
      });
      console.log(`recap benchmark ${JSON.stringify(timing)}`);
    }
  } finally {
    await page.unroute(recapRoute);
    await page.unroute(priceRoute);
    await page.setViewportSize(viewport);
  }
});

test("live recap prices do not hold up badges on later visible cards", async () => {
  const benchmark = !!process.env.KOSMORE_LIVE_RECAP_BENCHMARK;
  await worker.evaluate(async () => {
    const key = "kosmore.settings";
    const saved = (await chrome.storage.local.get(key))[key] as object;
    await chrome.storage.local.set({
      [key]: {
        ...saved,
        showSaleHistoryOverlay: true,
        showLastSalePriceOverlay: true,
        showActiveAuctionsOverlay: true,
        showLowestListingPriceOverlay: true,
        collectSaleRateData: false,
      },
    });
  });
  const viewport = page.viewportSize()!;
  const recapRoute = "**/packs/open?*liveRecap=1";
  const cardRoute = "**/api/collection/*";
  const priceRoute = "**/api/cards/*/prices?**";
  const auctionRoute = "**/api/auctions?**";
  const openingRoute = "**/api/openings/*";
  const html = fixture("summary", 20).replace(
    "</body>",
    `<style>.ko-grid { grid-template-columns: repeat(5, minmax(0, 1fr)); }</style>
    <script>
      performance.mark('recap-start');
      const cards = [...document.querySelectorAll('.ko-grid > li')];
      const mark = (name, ready) => {
        if (ready && !performance.getEntriesByName(name).length) performance.mark(name);
      };
      requestAnimationFrame(function sample() {
        const badges = cards.map(card => card.querySelector('[data-kosmore-card-overlays]')?.shadowRoot);
        const visible = badges.slice(0, 5);
        mark('first-badge', visible.some(badge => badge?.querySelector('.sale,.auction')));
        mark('visible-badges', visible.every(badge => badge?.querySelector('.sale') && badge.querySelector('.auction')));
        const priced = badges.every(badge => badge?.querySelectorAll('.badge-price').length === 2);
        mark('all-prices', priced);
        if (!priced) requestAnimationFrame(sample);
      });
    </script></body>`,
  );
  const delay = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));
  let releasePrice!: () => void;
  const heldPrice = new Promise<void>((resolve) => {
    releasePrice = resolve;
  });
  const priceReads: string[] = [],
    auctionReads: string[] = [];
  let openingReads = 0;
  const priceLatency = (slow: boolean) =>
    slow && !benchmark ? heldPrice : delay(slow ? 350 : 18);
  await page.route(recapRoute, (route) =>
    route.fulfill({ contentType: "text/html", body: html }),
  );
  await page.route(openingRoute, (route) => {
    openingReads++;
    return route.fulfill({ json: opening });
  });
  await page.route(cardRoute, async (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1)!;
    await delay(18);
    await route.fulfill({ json: { ...card(id), name: `Card ${id}` } });
  });
  await page.route(priceRoute, async (route) => {
    const url = new URL(route.request().url());
    const id = url.pathname.split("/").at(-2)!;
    const finish = url.searchParams.get("finish");
    priceReads.push(`${id}:${finish}`);
    await priceLatency(id === "60" && finish === "fullart");
    const data = prices(1);
    if (finish === "fullart") {
      data.prices.sales[0].price = "18000000";
      data.prices.sales[0].soldAt = new Date(
        Date.now() - 3_600_000,
      ).toISOString();
    }
    await route.fulfill({ json: data });
  });
  await page.route(auctionRoute, async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const id = query.get("q")!.split(" ").at(-1)!;
    const next = query.get("offset") === "1";
    auctionReads.push(`${id}:${Number(next)}`);
    await priceLatency(id === "61" && next);
    await route.fulfill({
      json: {
        items: [
          auction(Number(id) + (next ? 100 : 0), id, {
            startPrice: next ? "9000000" : "20000000",
          }),
        ],
        nextOffset: next ? null : 1,
      },
    });
  });
  try {
    await page.setViewportSize({ width: 1440, height: 335 });
    await page.mouse.move(1, 1);
    await page.goto(`https://kosmora.io/packs/open?id=${OPENING}&liveRecap=1`);
    const grid = page.locator(".ko-grid");
    const cards = grid.locator(":scope > li");
    const overlays = grid.locator("[data-kosmore-card-overlays]");
    const star = page.locator("[data-kosmore-pack-summary-status]");
    if (!benchmark) {
      const laterCard = cards.nth(4);
      await expect(laterCard).toBeInViewport();
      await expect(laterCard.locator(".signal-badge.sale")).toBeVisible();
      await expect(laterCard.locator(".signal-badge.auction")).toBeVisible();
      await expect(cards.first().locator(".sale .badge-price")).toHaveCount(0);
      await expect(cards.nth(1).locator(".auction .badge-price")).toHaveCount(
        0,
      );
      await expect(star).toHaveAttribute("data-loading", "");
      await expect(page.locator("#kosmore-root")).toHaveCount(0);
      expect(openingReads).toBe(0);
      await cards.nth(1).locator(".ko-grid-open").hover();
      const popup = page.locator("#kosmore-root");
      await expect(popup).toBeVisible();
      await expect(popup.getByText("Listed For: -")).toBeVisible();
      await expect.poll(() => openingReads).toBe(1);
    }
    releasePrice();
    await expect(overlays.locator(".sale .badge-price")).toHaveText(
      Array(20).fill("$18"),
    );
    await expect(overlays.locator(".auction .badge-price")).toHaveText(
      Array(20).fill("$9"),
    );
    await expect(star).not.toHaveAttribute("data-loading", "");
    if (!benchmark)
      await expect(
        page.locator("#kosmore-root").getByText("Listed For: $9"),
      ).toBeVisible();
    expect(priceReads).toHaveLength(60);
    expect(new Set(priceReads).size).toBe(60);
    expect(auctionReads).toHaveLength(40);
    expect(new Set(auctionReads).size).toBe(40);
    if (benchmark) {
      const timing = await page.evaluate(() => {
        const stamp = (name: string) =>
          performance.getEntriesByName(name)[0].startTime;
        const start = stamp("recap-start");
        return Object.fromEntries(
          ["first-badge", "visible-badges", "all-prices"].map((name) => [
            name,
            Math.round(stamp(name) - start),
          ]),
        );
      });
      console.log(`live recap benchmark ${JSON.stringify(timing)}`);
    }
  } finally {
    releasePrice();
    for (const route of [
      recapRoute,
      cardRoute,
      priceRoute,
      auctionRoute,
      openingRoute,
    ])
      await page.unroute(route);
    await page.setViewportSize(viewport);
  }
});

test("performance: visible cards load concurrently without per-card pauses or full scans for unrelated updates", async () => {
  await worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": { ...saved, showOnSaleOverlay: true },
    });
  });
  let active = 0,
    peak = 0,
    requests = 0,
    firstRequest = 0;
  await page.route("**/api/collection/*", async (route) => {
    if (!firstRequest) firstRequest = Date.now();
    requests++;
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setTimeout(resolve, 15));
    const id = new URL(route.request().url()).pathname.split("/").at(-1)!;
    const data = card(id);
    await route.fulfill({
      json: {
        ...data,
        copies: data.copies.map((copy) => ({
          ...copy,
          auction_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        })),
      },
    });
    active--;
  });
  try {
    await page.goto("https://kosmora.io/collection");
    await page.mouse.move(0, 0);
    await page.locator("main").evaluate(
      (main, html) => {
        main.innerHTML = html;
      },
      '<div id="clock">Loading</div><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">' +
        Array.from(
          { length: 20 },
          (_, i) =>
            '<a href="/card/' +
            (100 + i) +
            '">' +
            face(String(100 + i), "Card " + i) +
            "</a>",
        ).join("") +
        "</div><style>.kc-img{height:50px}.kc-name{font-size:12px;margin:0}.kc-article{padding:2px}</style>",
    );
    await expect(
      page.locator("[data-kosmore-card-overlays] .on-sale"),
    ).toHaveCount(20);
    const elapsed = Date.now() - firstRequest;
    expect(peak).toBeGreaterThanOrEqual(2);
    expect(peak).toBeLessThanOrEqual(3);
    expect(elapsed).toBeLessThan(4000);
    expect(requests).toBeGreaterThanOrEqual(20);
    console.log(
      JSON.stringify({
        visibleCards: 20,
        overlayLoadMs: elapsed,
        peakConcurrentCardReads: peak,
      }),
    );
    const scans = await page.evaluate(async () => {
      let scans = 0;
      const query = Document.prototype.querySelectorAll;
      Document.prototype.querySelectorAll = function <
        T extends Element = Element,
      >(selector: string): NodeListOf<T> {
        if (selector.includes(".kc-article")) scans++;
        return query.call(this, selector) as NodeListOf<T>;
      };
      try {
        document.querySelector("#clock")!.textContent = "Updated";
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        return scans;
      } finally {
        Document.prototype.querySelectorAll = query;
      }
    });
    expect(scans).toBe(0);
    expect(writeRequests).toBe(0);
  } finally {
    await page.unroute("**/api/collection/*");
  }
});

test("performance: repeat hovers reuse reads and album data loads only when pinned albums need it", async () => {
  const counts = new Map<string, number>();
  const count = (request: import("@playwright/test").Request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/"))
      counts.set(
        url.pathname + url.search,
        (counts.get(url.pathname + url.search) ?? 0) + 1,
      );
  };
  page.on("request", count);
  try {
    await page.goto("https://kosmora.io/collection");
    const cardRoot = page.locator(".kc-article");
    const popup = page.locator("#kosmore-root");
    await cardRoot.hover();
    await expect(popup.locator(".listed-for")).toContainText("$10");
    await expect(popup.locator(".album-add")).toHaveCount(2);
    await expect(popup.locator(".last-sold")).toContainText("$12");
    const first = [...counts.entries()];
    await page.keyboard.press("Escape");
    await page.mouse.move(0, 0);
    await cardRoot.hover();
    await expect(popup.locator(".listed-for")).toContainText("$10");
    await expect(popup.locator(".album-add")).toHaveCount(2);
    expect([...counts.entries()]).toEqual(first);
    await page.keyboard.press("Escape");
    await worker.evaluate(async () => {
      const saved = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as object;
      await chrome.storage.local.set({
        "kosmore.settings": { ...saved, pinnedAlbums: {} },
      });
    });
    await page.reload();
    counts.clear();
    await cardRoot.hover();
    await expect(
      popup.getByRole("button", { name: "Choose pinned albums", exact: true }),
    ).toBeVisible();
    await expect(popup.locator(".listed-for")).toContainText("$10");
    expect(
      [...counts.keys()].some((path) => path.startsWith("/api/albums")),
    ).toBe(false);
    // Enabling pins reuses the catalog fetched before the reload.
    await worker.evaluate(async (a) => {
      const saved = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as object;
      await chrome.storage.local.set({
        "kosmore.settings": { ...saved, pinnedAlbums: { fixtureplayer: [a] } },
      });
    }, ALBUM_A);
    await expect(popup.locator(".album-add")).toContainText(
      "Space & discovery",
    );
    expect(
      [...counts.keys()].some((path) => path.startsWith("/api/albums")),
    ).toBe(false);
    expect(writeRequests).toBe(0);
  } finally {
    page.off("request", count);
  }
});

test("performance: quest badges appear before slow market results and survive a focus refresh", async () => {
  await worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...saved,
        showQuestOverlay: true,
        showActiveAuctionsOverlay: true,
      },
    });
  });
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/auctions?**", async (route) => {
    await held;
    await route.fulfill({ json: auctionPage() });
  });
  try {
    await page.goto("https://kosmora.io/collection");
    const quest = page.locator("[data-kosmore-card-overlays] .quest");
    await expect(quest).toBeVisible();
    const host = await page
      .locator("[data-kosmore-card-overlays]")
      .elementHandle();
    await expect(
      page.locator("[data-kosmore-card-overlays] .auction"),
    ).toHaveCount(0);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    expect(await host!.evaluate((el) => el.isConnected)).toBe(true);
    release();
    await expect(
      page.locator("[data-kosmore-card-overlays] .auction"),
    ).toBeVisible();
    expect(await host!.evaluate((el) => el.isConnected)).toBe(true);
    expect(writeRequests).toBe(0);
  } finally {
    release();
    await page.unroute("**/api/auctions?**");
  }
});

test("sale rate: relays the page's own auction reads and settles them per finish from fresh histories", async () => {
  await pulsarSettings({ hoverTooltipHotkeys: shortcutBindings({ refresh: "KeyR" }) });
  // Start from an empty observation log.
  await worker.evaluate(async () => {
    const keys = Object.keys(await chrome.storage.local.get(null)).filter((k) =>
      k.startsWith("kosmore.marketOutcomes."),
    );
    await chrome.storage.local.remove(keys);
  });
  const ended = new Date(Date.now() - 30 * 60_000).toISOString();
  const listings = {
    items: [
      // In the fixture's sales (prices(3) sells auction IDs ...000-...002): sold.
      auction(1, "42", { endsAt: ended }),
      // Absent from complete Standard and Shiny histories: unsold.
      auction(905, "42", { endsAt: ended }),
      auction(906, "42", { endsAt: ended, veil: true }),
      // Another card: must not count for card 42.
      auction(907, "43", { endsAt: ended }),
    ],
    nextOffset: null,
  };
  const offsets: string[] = [];
  await page.route("https://kosmora.io/api/auctions*", (route) => {
    const offset = new URL(route.request().url()).searchParams.get("offset");
    if (new URL(route.request().url()).searchParams.get("q"))
      return route.fulfill({ json: { items: [], nextOffset: null } });
    offsets.push(offset ?? "");
    return route.fulfill({
      json:
        offset === "2"
          ? { ...listings, items: listings.items.slice(2) }
          : { nextOffset: 2, items: listings.items.slice(0, 2) },
    });
  });
  try {
    await page.goto("https://kosmora.io/collection");
    await page.locator(".kc-article").hover();
    const popup = page.locator("#kosmore-root");
    await expect(popup.locator(".stats")).toContainText("Standard");
    // The page itself reads the market; the relay forwards a copy.
    const status = await page.evaluate(async () => {
      const res = await fetch("/api/auctions?sort=ending&offset=0");
      const first = await res.json();
      const second = await fetch(
        "/api/auctions?sort=ending&offset=" + first.nextOffset,
      );
      return first.items.length + (await second.json()).items.length;
    });
    expect(offsets).toEqual(["0", "2"]);
    expect(status).toBe(4); // the page still receives its full response
    const bucket = `kosmore.marketOutcomes.${ended.slice(0, 10)}`;
    await expect
      .poll(
        () =>
          worker.evaluate(async (key) => {
            const value = (await chrome.storage.local.get(key))[key] as
              { a?: Record<string, unknown> } | undefined;
            return Object.keys(value?.a ?? {});
          }, bucket),
        { timeout: 8000 },
      )
      .toEqual(expect.arrayContaining(listings.items.map((item) => item.id)));
    // Fresh histories settle the ended listings after both pages are observed.
    await refreshTooltip(popup);
    const rows = popup.locator(".stats tbody tr");
    await expect(
      rows.filter({ hasText: "Standard" }).locator(".sale-rate"),
    ).toHaveText("50% (2)");
    await expect(
      rows.filter({ hasText: "Shiny" }).locator(".sale-rate"),
    ).toHaveText("0% (1)");
    await expect(
      rows.filter({ hasText: "Full art" }).locator(".sale-rate"),
    ).toHaveText("—");
    await expect(
      popup.locator('.metric[data-stat-id="saleRate"] strong'),
    ).toHaveText("33% · 3");
    // Persisted (after the save delay) per day of listing end.
    await expect
      .poll(
        () =>
          worker.evaluate(async () =>
            Object.keys(await chrome.storage.local.get(null)).filter((k) =>
              k.startsWith("kosmore.marketOutcomes."),
            ),
          ),
        { timeout: 8000 },
      )
      .toEqual([`kosmore.marketOutcomes.${ended.slice(0, 10)}`]);
  } finally {
    await page.unroute("https://kosmora.io/api/auctions*");
  }
});

test("Vortex family impact: marks stakes and picker cards, preserves native picks and saves its independent setting", async () => {
  test.skip(
    !FAMILY_IMPACT_AVAILABLE,
    "Family Impact is currently unavailable.",
  );
  let copies = 2;
  await pulsarSettings({
    enabled: false,
    showFusionFamilyOverlay: false,
    showTradeFamilyOverlay: false,
    disableHoverTooltipInPulsar: true,
    disableCardOverlaysInPulsar: true,
  });
  await page.route("https://kosmora.io/vortex", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: vortexFixture(),
    }),
  );
  await page.route("https://kosmora.io/api/families", (route) =>
    route.fulfill({ json: familyMilestones }),
  );
  await page.route("https://kosmora.io/api/me/families*", (route) =>
    route.fulfill({ json: myFamilies }),
  );
  await page.route("https://kosmora.io/api/collection/30*", (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1)!;
    const detail = card(id);
    return route.fulfill({
      json: {
        ...detail,
        copies:
          id === "304" && copies === 2
            ? [...detail.copies, { ...detail.copies[0], id: COPY_B }]
            : detail.copies,
        families: fusionMembership[id],
      },
    });
  });
  const tile = (id: string) =>
    page.locator(`[data-testid="vx-stake-card"][data-subject="${id}"]`);
  const badge = (id: string) => tile(id).locator(".verdict");
  const options = await context.newPage();
  try {
    await page.goto("https://kosmora.io/vortex");
    await expect(badge("304")).toHaveText("✓ Safe");
    await expect(badge("304")).toHaveAttribute(
      "aria-label",
      /you keep another copy/,
    );
    await expect(badge("307")).toHaveText("⚠ LosesMAMA AwardsI");
    await expect(badge("307")).toHaveAttribute(
      "aria-label",
      "Not safe: losing this card in the Vortex drops MAMA Awards from tier I to no tier.",
    );
    await expect(badge("305")).toHaveText("✓ Safe");
    await expect(
      page.locator('[data-testid="vx-choices"] [data-kosmore-fusion-family]'),
    ).toHaveCount(0);
    const box = (await badge("307").boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(tile("307")).toHaveAttribute("aria-checked", "true");
    await mkdir("test-results/screenshots", { recursive: true });
    await page.screenshot({
      path: "test-results/screenshots/vortex-family-impact.png",
    });
    await page.setViewportSize({ width: 390, height: 900 });
    await page.getByTestId("vx-more").click();
    const picker = page.getByTestId("vx-picker-grid");
    const pickerBadge = picker.locator('[data-subject="307"] .verdict');
    await pickerBadge.scrollIntoViewIfNeeded();
    await expect(pickerBadge).toHaveText("⚠ LosesMAMA AwardsI");
    const art = (await picker
      .locator('[data-subject="307"] .kc-window')
      .boundingBox())!;
    const bounds = (await pickerBadge.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(art.x);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(art.x + art.width);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(art.y + art.height);
    await page.screenshot({
      path: "test-results/screenshots/vortex-family-picker-390.png",
    });
    await page.mouse.click(
      bounds.x + bounds.width / 2,
      bounds.y + bounds.height / 2,
    );
    await expect(page.locator("body")).toHaveAttribute("data-picked", "307");

    // The native lobby refresh after a spin invalidates cached ownership and counts.
    await page.route("https://kosmora.io/api/vortex/lobby", (route) =>
      route.fulfill({ json: {} }),
    );
    copies = 1;
    await page.evaluate(async () => {
      await fetch("/api/vortex/lobby");
    });
    await expect(page.locator("[data-kosmore-fusion-family]")).toHaveCount(0);
    await tile("304").scrollIntoViewIfNeeded();
    await expect(badge("304")).toHaveText("⚠ LosesParrotsI", {
      timeout: 20_000,
    });

    await options.goto(
      `chrome-extension://${extensionId}/options.html#family-impact-overlay`,
    );
    const group = options.locator("#family-impact-overlay");
    const toggle = group.getByLabel("Show on Vortex page", {
      exact: true,
    });
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await group
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await group.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator("[data-kosmore-fusion-family]")).toHaveCount(0);
    await options.reload();
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await group.getByRole("button", { name: "Save", exact: true }).click();
    await tile("307").scrollIntoViewIfNeeded();
    await expect(badge("307")).toBeVisible();
    await options.setViewportSize({ width: 390, height: 900 });
    await group.screenshot({
      path: "test-results/screenshots/vortex-family-settings-390.png",
    });
    expect(
      await options.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await group
      .getByRole("switch", {
        name: "Enable family impact overlays",
        exact: true,
      })
      .uncheck();
    await expect(page.locator("[data-kosmore-fusion-family]")).toHaveCount(0);
    expect(writeRequests).toBe(0);
  } finally {
    await options.close();
    await page.setViewportSize({ width: 1440, height: 1000 });
    for (const url of [
      "https://kosmora.io/vortex",
      "https://kosmora.io/api/families",
      "https://kosmora.io/api/me/families*",
      "https://kosmora.io/api/collection/30*",
      "https://kosmora.io/api/vortex/lobby",
    ])
      await page.unroute(url);
  }
});

test("fusion family impact: marks tiles safe or not from the page's own reads, follows the tray, never blocks picks, and fits narrow cards", async () => {
  test.skip(
    !FAMILY_IMPACT_AVAILABLE,
    "Family Impact is currently unavailable.",
  );
  const familyReads: string[][] = [];
  await page.route("https://kosmora.io/fusion", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: fusionFixture(),
    }),
  );
  await page.route("https://kosmora.io/api/fusion/cards*", (route) =>
    route.fulfill({ json: fusionGrid }),
  );
  await page.route("https://kosmora.io/api/fusion", (route) =>
    route.fulfill({ json: fusionRecipes }),
  );
  await page.route("https://kosmora.io/api/families", (route) =>
    route.fulfill({ json: familyMilestones }),
  );
  let cardReads = 0;
  await page.route("https://kosmora.io/api/collection/30*", (route) => {
    cardReads++;
    const id = new URL(route.request().url()).pathname.split("/").at(-1)!;
    return route.fulfill({
      json: { ...card(id), families: fusionMembership[id] },
    });
  });
  await page.route("https://kosmora.io/api/me/families*", (route) => {
    const ids =
      new URL(route.request().url()).searchParams.get("ids")?.split(",") ?? [];
    familyReads.push(ids);
    const families = myFamilies.families.filter((row) => ids.includes(row.id));
    return route.fulfill({ json: { families, total: families.length } });
  });
  const tile = (id: string) => page.locator(`.grid .pick[data-id="${id}"]`);
  const badge = (id: string) =>
    tile(id).locator(".kc-article [data-kosmore-fusion-family] .verdict");
  try {
    await page.goto("https://kosmora.io/fusion");
    // Asteroids 4 (floor 2): two can go. Parrots 2: its only card drops it.
    await expect(badge("304")).toHaveText("⚠ LosesParrotsI");
    await expect(badge("304")).toHaveClass(/drop/);
    await expect(badge("304")).toHaveAttribute(
      "aria-label",
      "Not safe: picking this card drops Parrots from tier I to no tier.",
    );
    // Its primary family keeps tier II, but its sub-family MAMA Awards drops.
    await expect(badge("307")).toHaveText("⚠ LosesMAMA AwardsI");
    // Asteroids, no family (305) and room to spare (306): safe.
    for (const id of ["301", "302", "303", "305", "306"]) {
      await expect(badge(id)).toHaveText("✓ Safe");
      await expect(badge(id)).toHaveClass(/safe/);
    }
    expect(familyReads.flat().sort()).toEqual(
      myFamilies.families.map((row) => row.id).sort(),
    );
    expect(cardReads).toBeLessThanOrEqual(7); // once per card at most
    expect(writeRequests).toBe(0);

    // Clicking right on a badge still picks the card underneath.
    const at = (await badge("301").boundingBox())!;
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    await expect(tile("301")).toHaveClass(/pick-on/);
    await expect(badge("302")).toHaveText("✓ Safe");
    await tile("302").locator(".pick-hit").click();
    await expect(badge("303")).toHaveText("⚠ LosesAsteroidsI");
    await expect(badge("303")).toHaveClass(/drop/);
    await expect(badge("301")).toHaveText("✓ Safe");
    // A third pick waits for a partner (two per fusion): marked as waiting,
    // and it does not count against the two being fused.
    await tile("303").locator(".pick-hit").click();
    await expect(badge("303")).toHaveClass(/wait/);
    await expect(badge("303")).toHaveAttribute(
      "aria-label",
      /^Not in this fusion yet: the game fuses 2 cards at a time/,
    );
    await expect(badge("301")).toHaveText("✓ Safe");
    await expect(badge("301")).not.toHaveClass(/wait/);
    await tile("303").locator(".pick-hit").click();
    await expect(badge("303")).not.toHaveClass(/wait/);
    // Taking a card back out restores the third one.
    await tile("302").locator(".pick-hit").click();
    await expect(badge("303")).toHaveText("✓ Safe");
    await tile("301").locator(".pick-hit").click();
    await expect(badge("303")).toHaveText("✓ Safe");
    expect(writeRequests).toBe(0);

    // Narrow cards: the badge stays inside the card, leaves the bottom-right
    // badge slots clear, and shortens a long family name.
    // The long family exactly at 25: its card drops tier IV.
    await page.unroute("https://kosmora.io/api/me/families*");
    await page.route("https://kosmora.io/api/me/families*", (route) =>
      route.fulfill({
        json: {
          ...myFamilies,
          families: myFamilies.families.map((f) =>
            f.id === "sports.long" ? { ...f, collected: 25 } : f,
          ),
        },
      }),
    );
    await page.setViewportSize({ width: 420, height: 1000 });
    await page.reload();
    await tile("306").waitFor();
    await page.evaluate(() => {
      const g = document.querySelector(".grid") as HTMLElement;
      g.style.gridTemplateColumns = "repeat(2, 144px)";
    });
    // Badges appear as cards come into view.
    await tile("306").scrollIntoViewIfNeeded();
    await expect(badge("306")).toHaveText(
      `⚠ Loses${FUSION_FAMILIES.long.name}IV`,
    );
    for (const id of ["304", "306"]) {
      await tile(id).scrollIntoViewIfNeeded();
      await expect(badge(id)).toHaveClass(/drop/);
      // On the card art: inside it, so no card text is covered.
      const art = (await tile(id).locator(".kc-window").boundingBox())!;
      const box = (await badge(id).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(art.x);
      expect(box.x + box.width).toBeLessThanOrEqual(art.x + art.width);
      expect(box.y).toBeGreaterThanOrEqual(art.y);
      expect(box.y + box.height).toBeLessThanOrEqual(art.y + art.height);
    }
    expect(
      await badge("306")
        .locator(".name")
        .evaluate((n) => n.scrollWidth > n.clientWidth),
    ).toBe(true);
    for (const fixed of await badge("306").locator(".fixed").all())
      await expect(fixed).toBeVisible();

    // Family impact has its own master switch, independent of hover tooltips.
    await worker.evaluate(async () => {
      const saved = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as object;
      await chrome.storage.local.set({
        "kosmore.settings": { ...saved, enabled: false },
      });
    });
    await expect(badge("306")).toBeVisible();

    // The setting turns it off without a reload.
    await worker.evaluate(async () => {
      const saved = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as object;
      await chrome.storage.local.set({
        "kosmore.settings": { ...saved, showFusionFamilyOverlay: false },
      });
    });
    await expect(page.locator("[data-kosmore-fusion-family]")).toHaveCount(0);
  } finally {
    await page.setViewportSize({ width: 1440, height: 1000 });
    for (const url of [
      "https://kosmora.io/fusion",
      "https://kosmora.io/api/fusion/cards*",
      "https://kosmora.io/api/fusion",
      "https://kosmora.io/api/families",
      "https://kosmora.io/api/me/families*",
      "https://kosmora.io/api/collection/30*",
    ])
      await page.unroute(url);
  }
});

test("persisted settings and listing prices survive a browser restart", async () => {
  const id = myListing(5000).id;
  await page.route("https://kosmora.io/api/auctions", (route) =>
    route.fulfill({ json: { auctionId: id } }),
  );
  await page.route("**/api/auctions/" + id, (route) =>
    route.fulfill({ json: { auction: myListing(5000) } }),
  );
  await page.goto("https://kosmora.io/market/sell?subject=42");
  // A sale receipt is private. Establish its owner before the game submits it.
  await verifyGameAccount(page);
  await page.evaluate(async (instanceId) => {
    await fetch("/api/collection/42").then((response) => response.json());
    await fetch("/api/auctions", {
      method: "POST",
      body: JSON.stringify({ instanceId, startPrice: "17000000" }),
    }).then((response) => response.json());
  }, COPY_A);
  await expect(page.locator(".price-badge.history")).toContainText("$17");
  await worker.evaluate(async () => {
    await chrome.storage.local.set({ "kosmore.marketFinishes": ["veil"] });
    await chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "Remember after restart",
        families: ["Fish"],
      },
    });
  });
  await context.close();
  context = await launchTestBrowser(profile, {
    channel: "chromium",
    headless: true,
    args: [
      `--disable-extensions-except=${bundle}`,
      `--load-extension=${bundle}`,
    ],
  });
  worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent("serviceworker"));
  let personalReads = 0;
  await context.route("https://kosmora.io/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me") return route.fulfill({ json: me });
    if (path === "/api/me/auctions") {
      personalReads++;
      return route.fulfill({ json: myListingPage() });
    }
    if (path.startsWith("/api/")) return route.fulfill({ json: {} });
    if (path.startsWith("/media/"))
      return route.fulfill({ contentType: "image/svg+xml", body: artwork });
    return route.fulfill({
      contentType: "text/html",
      body: singleSellFixture(),
    });
  });
  page = await context.newPage();
  await page.goto("https://kosmora.io/market/sell?subject=42");
  await page.getByRole("button", { name: "Verify account" }).click();
  await expect(page.locator(".price-badge.history")).toContainText("$17");
  expect(personalReads).toBe(0);
  const pins = await worker.evaluate(
    async () =>
      (
        (await chrome.storage.local.get("kosmore.settings"))[
          "kosmore.settings"
        ] as { pinnedAlbums: Record<string, string[]> }
      ).pinnedAlbums.fixtureplayer,
  );
  expect(pins).toEqual([ALBUM_A, ALBUM_B]);
  expect(
    await worker.evaluate(
      async () =>
        (await chrome.storage.local.get("kosmore.marketFinishes"))[
          "kosmore.marketFinishes"
        ],
    ),
  ).toEqual(["veil"]);
  expect(
    await worker.evaluate(
      async () =>
        (await chrome.storage.local.get("kosmore.friend.fixtureplayer.batu"))[
          "kosmore.friend.fixtureplayer.batu"
        ],
    ),
  ).toEqual({
    schemaVersion: 1,
    notes: "Remember after restart",
    families: ["Fish"],
  });
});

test("read budget: native listing capture avoids deep history on the next sell form", async () => {
  const baseline = !!process.env.KOSMORE_TEST_BUNDLE;
  let requests = 0,
    bytes = 0;
  const recent = Array.from({ length: 799 }, (_, i) => myListing(i + 1, "46"));
  const last = myListing(900, "42", { startPrice: "27000000" });
  await pulsarSettings({
    showSalesMyLastListing: !baseline,
    showSalesLowestListing: false,
    showSalesLastSale: false,
  });
  await page.route("**/api/me/auctions?**", async (route) => {
    const limit = Number(
      new URL(route.request().url()).searchParams.get("unsold"),
    );
    const response = myListingPage([...recent, last].slice(0, limit));
    response.groups.unsold = 800;
    const body = JSON.stringify(response);
    requests++;
    bytes += Buffer.byteLength(body);
    await new Promise((done) => setTimeout(done, 70));
    await route.fulfill({ body, contentType: "application/json" });
  });
  await page.route("https://kosmora.io/api/auctions", (route) =>
    route.fulfill({ json: { auctionId: last.id } }),
  );
  await page.route("**/api/collection/42", (route) =>
    route.fulfill({ json: card("42") }),
  );
  await page.route("**/api/auctions/" + last.id, (route) =>
    route.fulfill({ json: { auction: last } }),
  );
  try {
    await page.goto("https://kosmora.io/collection");
    await page.evaluate(async () => {
      await fetch("/api/collection/42").then((res) => res.json());
    });
    await page.evaluate(async (instanceId) => {
      await fetch("/api/auctions", {
        method: "POST",
        body: JSON.stringify({
          instanceId,
          startPrice: "27000000",
        }),
      }).then((res) => res.json());
    }, COPY_A);
    if (!baseline)
      await expect
        .poll(() =>
          worker.evaluate(
            async () =>
              !!(
                await chrome.storage.local.get(
                  "kosmore.listingRecord.fixtureplayer.42",
                )
              )["kosmore.listingRecord.fixtureplayer.42"],
          ),
        )
        .toBe(true);
    if (baseline) await pulsarSettings({ showSalesMyLastListing: true });
    const started = performance.now();
    await page.goto("https://kosmora.io/market/sell?subject=42");
    if (!baseline)
      await page.getByRole("button", { name: "Verify account" }).click();
    await expect(
      page.getByRole("button", { name: /^My Last Listing: \$27/ }),
    ).toBeEnabled();
    console.log(
      "KOSMORE_LISTING_BUDGET " +
        JSON.stringify({
          requests,
          bytes,
          priceMs: Math.round(performance.now() - started),
        }),
    );
    if (!baseline) expect(requests).toBe(0);
  } finally {
    await page.unroute("**/api/me/auctions?**");
    await page.unroute("https://kosmora.io/api/auctions");
    await page.unroute("**/api/collection/42");
    await page.unroute("**/api/auctions/" + last.id);
  }
});

test("read budget: first market badge, price and tooltip data on a paginated grid", async () => {
  let requests = 0,
    bytes = 0;
  const tally = (body: unknown) => {
    requests++;
    bytes += Buffer.byteLength(JSON.stringify(body));
    return body;
  };
  const delay = () => new Promise((done) => setTimeout(done, 100));
  await pulsarSettings({
    showSaleHistoryOverlay: true,
    showActiveAuctionsOverlay: true,
    showLastSalePriceOverlay: true,
    showLowestListingPriceOverlay: true,
  });
  await page.route("https://kosmora.io/collection", (route) =>
    route.fulfill({ contentType: "text/html", body: fixture("page") }),
  );
  await page.route("**/api/collection/42", (route) =>
    route.fulfill({ json: card("42") }),
  );
  await page.route("**/api/auctions?**", async (route) => {
    const offset = Number(
      new URL(route.request().url()).searchParams.get("offset"),
    );
    await delay();
    await route.fulfill({
      json: tally({
        items: [auction(810 + offset)],
        nextOffset: offset ? null : 1,
      }),
    });
  });
  await page.route("**/api/cards/*/prices?**", async (route) => {
    await delay();
    await route.fulfill({ json: tally(prices(3)) });
  });
  try {
    const samples: Array<{
      badgeMs: number;
      priceMs: number;
      tooltipMs: number;
    }> = [];
    for (let i = 0; i < 3; i++) {
      await page.mouse.move(0, 0);
      await page.goto("https://kosmora.io/collection");
      const measureBadge = async (selector: string) =>
        Math.round(
          await (
            await page.waitForFunction((selector) => {
              const badge = document
                .querySelector("[data-kosmore-card-overlays]")
                ?.shadowRoot?.querySelector(selector);
              return badge?.getBoundingClientRect().height
                ? performance.now()
                : 0;
            }, selector)
          ).jsonValue(),
        );
      const badgeMs = await measureBadge(".sale");
      const priceMs = await measureBadge(".sale .badge-price");
      const card = page.locator(".kc-article");
      await card.evaluate((el) =>
        el.addEventListener(
          "pointerover",
          () => performance.mark("fixture-card-hover"),
          { once: true },
        ),
      );
      await card.hover();
      const tooltipMs = Math.round(
        await (
          await page.waitForFunction(() => {
            const hovered =
              performance.getEntriesByName("fixture-card-hover")[0];
            const price = document
              .querySelector("#kosmore-root")
              ?.shadowRoot?.querySelector(".last-sold");
            return hovered &&
              price?.getBoundingClientRect().height &&
              price.textContent?.startsWith("Last Sale: $")
              ? performance.now() - hovered.startTime
              : 0;
          })
        ).jsonValue(),
      );
      await expect(page.locator("#kosmore-root .listed-for")).toContainText(
        "$10",
      );
      samples.push({ badgeMs, priceMs, tooltipMs });
    }
    const median = (key: keyof (typeof samples)[number]) =>
      samples.map((sample) => sample[key]).sort((a, b) => a - b)[1];
    console.log(
      "KOSMORE_MARKET_BUDGET " +
        JSON.stringify({
          requestsPerRun: requests / samples.length,
          bytesPerRun: bytes / samples.length,
          badgeMs: median("badgeMs"),
          priceMs: median("priceMs"),
          tooltipMs: median("tooltipMs"),
          samples,
        }),
    );
  } finally {
    await page.unroute("https://kosmora.io/collection");
    await page.unroute("**/api/collection/42");
    await page.unroute("**/api/auctions?**");
    await page.unroute("**/api/cards/*/prices?**");
  }
});

test("native relists use the game’s observed auction to save the accepted starting price", async () => {
  const previous = myListing(999);
  const relisted = myListing(1000, "42", { startPrice: "31000000" });
  let detailReads = 0;
  await pulsarSettings({
    showSalesLowestListing: false,
    showSalesLastSale: false,
  });
  await page.route("**/api/auctions/" + previous.id + "/relist", (route) =>
    route.fulfill({ json: { auctionId: relisted.id } }),
  );
  await page.route("**/api/auctions/" + relisted.id, (route) => {
    detailReads++;
    return route.fulfill({ json: { auction: relisted } });
  });
  try {
    await page.goto("https://kosmora.io/market/sell?subject=42");
    await page.getByRole("button", { name: "Verify account" }).click();
    for (let i = 0; i < 2; i++) {
      await page.evaluate(async (id) => {
        await fetch("/api/auctions/" + id + "/relist", {
          method: "POST",
          body: "{}",
        });
      }, previous.id);
      if (i === 0) {
        expect(detailReads).toBe(0);
        await page.evaluate(
          (id) => fetch("/api/auctions/" + id).then((r) => r.json()),
          relisted.id,
        );
      }
      await expect(page.locator(".price-badge.history")).toContainText("$31");
    }
    expect(detailReads).toBe(1);
  } finally {
    await page.unroute("**/api/auctions/" + previous.id + "/relist");
    await page.unroute("**/api/auctions/" + relisted.id);
  }
});

test("Sell Many shows one reconnect notice when the tab outlives an extension reload", async () => {
  await page.goto("https://kosmora.io/collection");
  await page.locator(".kc-img").hover();
  const popup = page.locator("#kosmore-root");
  await expect(popup).toBeVisible();

  const session = await context.newCDPSession(page);
  const errors: string[] = [];
  session.on("Runtime.exceptionThrown", ({ exceptionDetails }) => {
    errors.push(
      exceptionDetails.exception?.description ?? exceptionDetails.text,
    );
  });
  try {
    await session.send("Runtime.enable");
    const nextWorker = context.waitForEvent("serviceworker");
    await worker.evaluate(() => setTimeout(() => chrome.runtime.reload(), 0));
    worker = await nextWorker;
    await page.evaluate((markup) => {
      history.pushState({}, "", "/market/sell/batch?s=42.v,46.f");
      const batch = new DOMParser().parseFromString(markup, "text/html");
      document.querySelector("main")!.replaceWith(batch.querySelector("main")!);
    }, sellManyFixture(true));
    const notice = page.locator('[data-kosmore-sales-warning="reconnect"]'),
      refresh = page.getByRole("button", {
        name: "Refresh my listing history",
      });
    await expect(popup).toHaveCount(0);
    await expect(notice).toHaveText(
      "Refresh this Kosmora tab to reconnect your listing history.",
    );
    await expect(refresh).toHaveCount(0);
    await expect(page.getByText(/Extension context invalidated/i)).toHaveCount(
      0,
    );
    expect(errors).toEqual([]);

    await page.reload();
    await expect(page.locator("[data-kosmore-sales-overlay]")).toHaveCount(2);
    await expect(notice).toHaveCount(0);
    await expect(refresh).toHaveCount(0);
  } finally {
    await session.detach();
  }
});

test("Fusion settings replace Family Impact and support save, cancel and the master switch", async () => {
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html#fusion`);
    const group = options.locator("#fusion");
    await expect(
      options.getByRole("heading", { name: "Family Impact Overlay" }),
    ).toHaveCount(0);
    await expect(
      options.getByRole("link", { name: "Family Impact Overlay" }),
    ).toHaveCount(0);
    const review = group.getByRole("group", {
      name: "Show Them All and Keep Some",
      exact: true,
    });
    const overlays = options.locator("#card-overlays");
    const warning = overlays.getByRole("switch", { name: "Show in Fusion" });
    const threshold = overlays.getByLabel("Fusion threshold");
    const master = group.getByRole("switch", {
      name: "Enable Fusion",
      exact: true,
    });
    await expect(master).toBeChecked();
    await expect(group.getByText("Show Price Warning", { exact: true })).toHaveCount(0);
    await expect(warning).toBeChecked();
    await expect(threshold).toHaveValue("200");
    await expect(review.getByRole("checkbox")).toHaveCount(2);
    for (const input of await review.getByRole("checkbox").all())
      await expect(input).toBeChecked();
    const exceptions = review.getByRole("switch", { name: "Disable when popped out", exact: true });
    await expect(exceptions).toHaveCount(2);
    for (const toggle of await exceptions.all()) await expect(toggle).toBeChecked();
    await exceptions.first().uncheck();
    await review.getByRole("checkbox").first().uncheck();
    await expect(exceptions.first()).toBeDisabled();
    await expect(exceptions.last()).toBeEnabled();
    await group.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(exceptions.first()).toBeEnabled();
    await expect(exceptions.first()).toBeChecked();
    await exceptions.last().uncheck();
    await group.getByRole("button", { name: "Save", exact: true }).click();
    await expect(group.getByRole("status")).toContainText("Saved.");
    await options.reload();
    await expect(exceptions.first()).toBeChecked();
    await expect(exceptions.last()).not.toBeChecked();
    await warning.uncheck();
    await expect(threshold).toBeDisabled();
    await overlays.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(threshold).toBeEnabled();
    await threshold.fill("12.75");
    await overlays.getByRole("button", { name: "Save", exact: true }).click();
    await expect(overlays.getByRole("status")).toContainText("Saved.");
    await options.reload();
    await expect(threshold).toHaveValue("12.75");
    await master.uncheck();
    await expect(review.getByRole("checkbox").first()).toBeDisabled();
  } finally {
    await options.close();
  }
});

test("Median mode updates card and tooltip prices and the separate Sales badge fills both sell screens", async () => {
  await pulsarSettings({ showSaleHistoryOverlay: true });
  const details = serviceDetails("42");
  details.sales.plain.lastSale.price = "12000000";
  details.sales.plain.lastSale.numberOne = true;
  const fixture = await mockServiceCard(worker, parseServicesCard({
    ...details,
    sales: {
      ...details.sales,
      shiny: { ...details.sales.plain, last30Days: { count: 3, median: "17500000" } },
    },
  }, "42"));
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    const overlays = options.locator("#card-overlays");
    const modes = overlays.getByRole("group", { name: "Card overlay price" });
    const lastSaleMode = modes.getByRole("radio", { name: "Last Sale" });
    const medianMode = modes.getByRole("radio", { name: "Median" });
    await expect(lastSaleMode).toBeChecked();
    await expect(medianMode).not.toBeChecked();
    await lastSaleMode.press("ArrowRight");
    await expect(medianMode).toBeChecked();
    await overlays.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(lastSaleMode).toBeChecked();
    await page.goto("https://kosmora.io/collection");
    const badge = page.locator("[data-kosmore-card-overlays] .sale");
    await expect(badge.locator(".badge-price")).toHaveText("$12");
    await expect(badge.locator(".number-one")).toBeVisible();
    await page.locator(".kc-article").hover();
    const heading = page.locator("#kosmore-root .last-sold");
    await expect(heading).toContainText("Last Sale: $12.00");
    await medianMode.click();
    await medianMode.click();
    await expect(medianMode).toBeChecked();
    await expect(lastSaleMode).not.toBeChecked();
    await overlays.getByRole("button", { name: "Save", exact: true }).click();
    await expect(badge.locator(".badge-price")).toHaveText("$6.5");
    await expect(badge.locator(".number-one")).toHaveCount(0);
    await expect(heading).toHaveText("Median: $6.50");
    await options.reload();
    await expect(medianMode).toBeChecked();

    const sales = options.locator("#sales-overlay");
    const showMedian = sales.getByLabel("Show Median price", { exact: true });
    const adjustment = sales.getByLabel("Median price adjustment", { exact: true });
    await expect(showMedian).not.toBeChecked();
    await expect(adjustment).toBeDisabled();
    await page.goto(`https://kosmora.io/market/sell?subject=42&instance=${COPY_A}`);
    const last = page.getByRole("button", { name: /^Last Sale: \$12/ });
    await expect(last).toBeEnabled();
    const median = page.getByRole("button", { name: /^Median:/ });
    await expect(median).toHaveCount(0);
    await showMedian.check();
    await adjustment.fill("-0.5");
    await sales.getByRole("button", { name: "Save", exact: true }).click();
    await expect(last).toBeEnabled();
    await median.click();
    await expect(page.getByTestId("sell-start")).toHaveValue("6");
    await sales.getByLabel("Show Last Sale price", { exact: true }).uncheck();
    await sales.getByLabel("Show Lowest Listed price", { exact: true }).uncheck();
    await sales.getByRole("button", { name: "Save", exact: true }).click();
    await page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
    await median.click();
    await expect(page.locator(".bsell-row input").first()).toHaveValue("17");
    await expect(page.locator(".bsell-row input").nth(1)).toHaveValue("12.00");
  } finally {
    await options.close();
    await fixture.evaluate((remove) => remove());
  }
});

test("Fusion What Goes temporarily closes pinned tooltips in only the review tab", async () => {
  await pulsarSettings({ popupHeight: 480, showFriendInterestOverlay: true, cardOverlaysEnabled: true });
  const other = await context.newPage();
  const path = "https://kosmora.io/fusion?test=what-goes";
  const pin = { pinned: true, position: { left: 36, top: 78 } };
  const friendPin = { pinned: true, position: { left: 520, top: 50 } };
  await page.route(path, route => route.fulfill({
    contentType: "text/html",
    body: `<main>${face()}</main><dialog aria-label="What Goes"><ul data-testid="mf-list"><li>${face()}</li></ul></dialog>`,
  }));
  try {
    await worker.evaluate(async pin => { await chrome.storage.local.set({ "kosmore.popupPin": pin }); }, pin);
    await other.goto("https://kosmora.io/collection");
    await page.goto(path);
    await worker.evaluate(async ({ path, friendPin }) => {
      const [tab] = await chrome.tabs.query({ url: path });
      await chrome.storage.session.set({ [`kosmore.friendPopup.${tab.id}`]: friendPin });
    }, { path, friendPin });
    await page.reload();
    const popup = page.locator("#kosmore-root");
    const friend = page.locator("#kosmore-friend-tooltip");
    const otherPopup = other.locator("#kosmore-root");
    await expect(popup).toHaveAttribute("data-pinned", "");
    await expect(friend).toHaveAttribute("data-pinned", "");
    await expect(otherPopup).toHaveAttribute("data-pinned", "");
    await expect.poll(() => friend.boundingBox()).toMatchObject({ x: friendPin.position.left, y: friendPin.position.top });
    const bounds = await popup.boundingBox(), friendBounds = await friend.boundingBox();
    const otherHost = await otherPopup.elementHandle();
    await page.locator("main .kc-article").hover({ position: { x: 5, y: 5 } });
    await expect(popup).toHaveAccessibleName(/Northern Lights/);
    const open = () => page.locator("dialog[aria-label='What Goes']").evaluate((el: HTMLDialogElement) => el.showModal());
    const close = () => page.locator("dialog[aria-label='What Goes']").evaluate((el: HTMLDialogElement) => el.close());
    for (const [overlay, outside] of [[true, false], [false, true], [true, true]]) {
      await pulsarSettings({ fusionReviewOverlayButton: overlay, fusionReviewOutsideClickOnly: outside });
      await open();
      await expect(popup).toHaveCount(0);
      await expect(friend).toHaveCount(0);
      await expect(otherPopup).toHaveAttribute("data-pinned", "");
      expect(await otherPopup.evaluate((el, original) => el === original, otherHost)).toBe(true);
      if (overlay) {
        await page.getByRole("button", { name: "Open card tooltip for Northern Lights" }).click();
        await expect(popup).toBeVisible();
        await expect(popup).not.toHaveAttribute("data-pinned", "");
      }
      await close();
      await expect(popup).toHaveAttribute("data-pinned", "");
      await expect(popup).toHaveAccessibleName(/Northern Lights/);
      await expect(friend).toHaveAttribute("data-pinned", "");
      expect(await popup.boundingBox()).toEqual(bounds);
      await expect.poll(() => friend.boundingBox()).toEqual(friendBounds);
    }
    await pulsarSettings({ fusionReviewOverlayButton: false, fusionReviewOutsideClickOnly: false });
    await open();
    await expect(page.locator("dialog[open] #kosmore-root")).toHaveAttribute("data-pinned", "");
    await pulsarSettings({ fusionReviewOverlayButton: true });
    await expect(popup).toHaveCount(0);
    await page.evaluate(() => history.pushState({}, "", "/collection"));
    await expect(popup).toHaveAttribute("data-pinned", "");
    expect(await popup.boundingBox()).toEqual(bounds);
    expect(await worker.evaluate(async () => (await chrome.storage.local.get("kosmore.popupPin"))["kosmore.popupPin"])).toEqual(pin);
    await page.goto(path);
    await popup.getByRole("button", { name: "Unpin popup", exact: true }).click();
    await page.locator("main .kc-article").hover({ position: { x: 5, y: 5 } });
    await expect(popup).toHaveAccessibleName(/Northern Lights/);
    await open();
    await expect(popup).toHaveCount(0);
    await page.mouse.move(1, 1);
    await close();
    await expect(friend).toHaveAttribute("data-pinned", "");
    await expect(popup).toHaveCount(0);
  } finally {
    await other.close();
    await page.unroute(path);
    await worker.evaluate(() => chrome.storage.local.remove("kosmore.popupPin"));
  }
});

for (const [section, name, path] of [
  ["collection", "Collection", "/collection"],
  ["albums", "Albums", "/albums/fixture"],
  ["pack", "Pack Openings", "/packs/open"],
] as const) {
  test(`${name} price warning can exclude Mythic cards`, async () => {
    const details = serviceDetails("42");
    details.sales.plain.lastSale.price = "200000001";
    const service = await mockServiceCard(worker, parseServicesCard(details, "42"));
    const options = await context.newPage();
    const url = `https://kosmora.io${path}?omitMythic=1`;
    const mythic = face("42", "Northern Lights", "kc-mythic").replace(", Rare", ", Mythic");
    const html = section === "pack" ? `<div class="ko-summary"><ul class="ko-grid"><li>${mythic}</li></ul></div>` : mythic;
    await page.route(url, route => route.fulfill({ contentType: "text/html", body: html }));
    try {
      await options.goto(`chrome-extension://${extensionId}/options.html#card-overlays`);
      const panel = options.locator("#card-overlays");
      const omit = panel.getByRole("group", { name: `${name} price warning`, exact: true }).getByLabel("Exclude Mythics");
      const save = panel.getByRole("button", { name: "Save", exact: true });
      await expect(omit).not.toBeChecked();
      await panel.getByRole("switch", { name: `Show in ${name}`, exact: true }).check();
      if (await save.isEnabled()) await save.click();
      await page.goto(url);
      const card = page.locator(".kc-article");
      const warning = `data-kosmore-${section}-price-warning`;
      await expect(card).toHaveAttribute(warning, "");
      await omit.check();
      await save.click();
      await expect(card).not.toHaveAttribute(warning);
      await options.reload();
      await expect(omit).toBeChecked();
      await expect(panel.getByLabel("Exclude Mythics", { exact: true }).and(panel.locator(":checked"))).toHaveCount(1);
      await card.locator(".kc").evaluate(face => face.classList.remove("kc-mythic"));
      await expect(card).not.toHaveAttribute(warning);
      await card.evaluate(node => node.setAttribute("aria-label", "Northern Lights, Legendary"));
      await expect(card).toHaveAttribute(warning, "");
    } finally {
      await page.unroute(url);
      await service.evaluate(remove => remove());
      await options.close();
    }
  });
}

test("custom highlights use the selected policy on collection, albums and pack recaps", async () => {
  const options = await context.newPage();
  const album = "https://kosmora.io/albums/highlight-fixture";
  const albumIndex = "https://kosmora.io/albums";
  const pack = "https://kosmora.io/packs/open?highlight-fixture=1";
  await page.route(album, route => route.fulfill({ contentType: "text/html", body: face() }));
  await page.route(albumIndex, route => route.fulfill({ contentType: "text/html", body: '<div class="album-fan" aria-hidden="true">' + face() + "</div>" }));
  const summary = fixture("summary").replace(face(), '<div class="ko-new-box ko-new-on">' + face() +
    '</div><span class="ko-new-caption">New For You</span>').replace("</main>", face() + "</main>");
  await page.route(pack, route => route.fulfill({ contentType: "text/html", body: summary }));
  const service = await mockServiceCard(worker, parseServicesCard(serviceDetails("42"), "42"));
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html#card-overlays`);
    const group = options.locator("#card-overlays");
    await group.getByLabel("Show Custom Highlights", {exact:true}).check();
    const originalViewport = options.viewportSize()!;
    const locations = group.getByRole("group", {name:"Custom highlight locations"});
    const policies = group.getByRole("group", {name:"Highlight Policies", exact:true});
    await expect(policies).toHaveCSS("margin-block-start", await options.locator("#sales-overlay .pricing-list").evaluate(el => getComputedStyle(el).marginBlockStart));
    for (const width of [1280, 390]) {
      await options.setViewportSize({width, height:originalViewport.height});
      const boxes = await locations.getByRole("combobox").evaluateAll(selects => selects.map(select => {
        const label = (select as HTMLSelectElement).labels![0];
        const text = document.createRange();
        text.selectNodeContents(label);
        const box = select.getBoundingClientRect();
        return {x: box.x, width: box.width, right: box.right, lines: text.getClientRects().length,
          labelRight: text.getBoundingClientRect().right};
      }));
      expect(boxes).toHaveLength(5);
      for (const box of boxes) {
        expect(box.lines).toBe(1);
        expect(box.labelRight).toBeLessThan(box.x);
        expect(box.x).toBeCloseTo(boxes[0].x, 0);
        expect(box.width).toBeCloseTo(boxes[0].width, 0);
        expect(box.width).toBeGreaterThan(60);
        expect(box.right).toBeLessThanOrEqual(width);
      }
    }
    await options.setViewportSize(originalViewport);
    for (const location of ["Collection", "Albums", "Pack Openings"])
      await group.getByRole("switch", {name: "Highlight cards in " + location}).check();
    const save = group.getByRole("button", {name:"Save", exact:true});
    await save.click();
    await group.getByRole("button", {name:"Edit Example Policy"}).click();
    const editor = options.locator(".pricing-policy-page");
    const color = editor.getByLabel("Default Highlight Color", {exact:true});
    const swatch = editor.locator(".highlight-color-controls .highlight-color-swatch");
    const viewport = options.viewportSize()!;
    for (const width of [1280, 390]) {
      await options.setViewportSize({width, height:viewport.height});
      const input = (await color.boundingBox())!;
      const preview = (await swatch.boundingBox())!;
      const toggle = (await editor.getByRole("switch", {name:"Default", exact:true}).boundingBox())!;
      const enabled = (await editor.getByRole("switch", {name:"Enabled", exact:true}).boundingBox())!;
      const name = (await editor.getByLabel("Policy name", {exact:true}).boundingBox())!;
      expect(input.x).toBeCloseTo(name.x, 0);
      expect(input.width).toBeLessThan(125);
      expect(preview.x - input.x - input.width).toBeCloseTo(4, 0);
      expect(input.y + input.height / 2).toBeCloseTo(toggle.y + toggle.height / 2, 0);
      expect(input.y + input.height / 2).toBeCloseTo(preview.y + preview.height / 2, 0);
      expect(toggle.x).toBeCloseTo(enabled.x, 0);
    }
    await options.setViewportSize(viewport);
    await color.fill("");
    await expect(color).toHaveValue("#");
    await color.press("Backspace");
    await expect(color).toHaveValue("#");
    await color.pressSequentially("a1zB");
    await expect(color).toHaveValue("#a1B");
    await expect(swatch).toHaveCSS("background-color", "rgb(170, 17, 187)");
    await color.fill("#123456789");
    await expect(color).toHaveValue("#12345678");
    await color.fill("12345");
    await expect(color).toHaveJSProperty("validationMessage", "Enter a valid hex color.");
    await color.fill("123ABC");
    await expect(color).toHaveValue("#123ABC");
    await expect(editor.getByRole("list", {name:"Rules"}).getByRole("img", {name:"Stop Processing"})).toBeVisible();
    await editor.getByRole("button", {name:"Edit Shiny cards"}).click();
    const rule = options.getByRole("dialog", {name:"Edit Rule"});
    await rule.getByText("+ Variable", {exact:true}).click();
    await rule.getByRole("button", {name:"Set HighlightColor", exact:true}).click();
    const hex = rule.getByRole("textbox", {name:"Hex color", exact:true});
    await hex.fill("purple");
    await expect(hex).toHaveJSProperty("validationMessage", "Enter a valid hex color.");
    await hex.fill("#C0F");
    await expect(hex).toHaveJSProperty("validationMessage", "");
    await rule.getByRole("tab", {name:"Expression Editor"}).click();
    await rule.getByLabel("Rule script", {exact:true}).fill("if (Card.IsShiny) { HighlightColor = Red(); }\nreturn true;");
    await rule.getByRole("button", {name:"Save", exact:true}).click();
    await editor.getByRole("tab", {name:"Test", exact:true}).click();
    await seedPolicyTestCard(options);
    const picker = editor.getByRole("combobox", {name:"Test card"});
    await picker.fill("archived neb");
    await editor.getByRole("option", {name:/Archived Nebula/}).click();
    await editor.getByRole("button", {name:"Run", exact:true}).click();
    const result = editor.getByRole("status").locator(".test-highlight-result");
    await expect(result.getByText("Apply Highlight", {exact:true})).toBeVisible();
    await expect(result.locator(".test-color-preview")).toHaveText("#123ABC");
    await expect(result.locator(".highlight-color-swatch")).toHaveCSS("background-color", "rgb(18, 58, 188)");
    await expect(editor.locator(".test-rule").getByRole("img", {name:"Stop Processing"})).toBeVisible();
    await editor.getByLabel("Test finish").selectOption("veil");
    await editor.getByRole("button", {name:"Run", exact:true}).click();
    await expect(result.locator(".test-color-preview")).toHaveText("#FF0000");
    await expect(result.locator(".highlight-color-swatch")).toHaveCSS("background-color", "rgb(255, 0, 0)");
    const previewBeforeHex = await result.locator(".test-color-preview").evaluate(node => {
      const range = document.createRange();
      range.selectNodeContents(node.lastChild!);
      return node.firstElementChild!.getBoundingClientRect().right <= range.getBoundingClientRect().left;
    });
    expect(previewBeforeHex).toBe(true);
    await editor.getByRole("button", {name:"Save", exact:true}).click();
    await expect(group.getByLabel("Collection policy", {exact:true})).toHaveValue("");
    await pulsarSettings({collectionShowPriceWarning:true, collectionWarningThreshold:0});
    await page.goto("https://kosmora.io/collection");
    const card = page.locator(".kc-article").first();
    await expect(card).toHaveAttribute("data-kosmore-collection-price-warning", "");
    await expect(card).toHaveCSS("outline-color", "rgb(18, 58, 188)");
    await card.locator(".kc").evaluate(node => node.classList.add("kc-veil"));
    await expect(card).toHaveCSS("outline-color", "rgb(255, 0, 0)");
    await pulsarSettings({collectionShowHighlights:false});
    await card.locator(".kc").evaluate(node => node.classList.remove("kc-veil"));
    await expect(card).toHaveCSS("outline-color", "rgb(255, 69, 79)");
    await pulsarSettings({showPriceWarning:false});
    await page.goto(album);
    await expect(page.locator(".kc-article")).toHaveCSS("outline-color", "rgb(18, 58, 188)");
    await page.goto(albumIndex);
    await expect(page.locator(".album-fan .kc-article")).toHaveCSS("outline-color", "rgb(18, 58, 188)");
    await page.goto(pack);
    await expect(page.locator(".ko-grid [data-kosmore-custom-highlight]")).toHaveCount(6);
    await expect(page.locator(".ko-new-caption")).toHaveCSS("color", "rgb(18, 58, 188)");
    expect(await page.locator(".ko-new-box").evaluate(frame => getComputedStyle(frame, "::after").borderTopColor))
      .toBe("rgb(18, 58, 188)");
    await expect(page.locator("main > .kc-article")).not.toHaveAttribute("data-kosmore-custom-highlight");
    await pulsarSettings({ showPriceWarning:true, packShowPriceWarning:true, packWarningThreshold:0,
      highlightPolicies:[{id:"decline", name:"Decline", isDefault:true, defaultColor:"#123ABC",
        rules:[{id:"false", name:"False", enabled:true, expression:{version:1, source:"return false;"}}]}] });
    const warned = page.locator(".ko-grid [data-kosmore-pack-price-warning]").first();
    await expect(warned).toHaveCSS("outline-color", "rgb(255, 69, 79)");
    await expect(warned).not.toHaveAttribute("data-kosmore-custom-highlight");
    await pulsarSettings({showCustomHighlights:false});
    await expect(page.locator("[data-kosmore-custom-highlight]")).toHaveCount(0);
  } finally {
    await service.evaluate(remove => remove());
    await page.unroute(album);
    await page.unroute(albumIndex);
    await page.unroute(pack);
    await options.close();
  }
});

test("Fusion Preview and Fusion Results save and apply independent highlight policies", async () => {
  const url = "https://kosmora.io/fusion?highlight-fixture=1";
  const card = face();
  const body = `<style>main{display:grid;grid-template-columns:repeat(4,1fr)}.kc-img{width:40px;height:60px}</style>
    <main><div class="fu-slots">${card}</div><div class="mf-peek">${card}</div>
    <ul data-testid="mf-list"><li>${card}</li></ul><div class="fu-result">${card}</div>
    <div class="fh-grid">${card}</div><div class="mf-scene">${card}</div>${card}</main>`;
  await page.route(url, route => route.fulfill({contentType:"text/html", body}));
  const options = await context.newPage();
  try {
    const policy = (id: string, defaultColor: string) => ({id, name:id, defaultColor,
      isDefault:id === "Red", rules:[{id:"match", name:"Match", enabled:true, expression:{version:1, source:"return true;"}}]});
    await pulsarSettings({showCustomHighlights:true, showPriceWarning:false,
      showQuestOverlay:false, showSaleHistoryOverlay:false, showOnSaleOverlay:false,
      showActiveAuctionsOverlay:false, showFriendInterestOverlay:false,
      highlightPolicies:[policy("Red", "#FF0000"), policy("Blue", "#0000FF")]});
    await options.goto(`chrome-extension://${extensionId}/options.html#card-overlays`);
    const group = options.locator("#card-overlays");
    const preview = group.getByLabel("Fusion Preview policy", {exact:true});
    const results = group.getByLabel("Fusion Results policy", {exact:true});
    await expect(preview).toBeDisabled();
    await expect(results).toBeDisabled();
    await group.getByRole("switch", {name:"Highlight cards in Fusion Preview"}).check();
    await group.getByRole("switch", {name:"Highlight cards in Fusion Results"}).check();
    await preview.selectOption("Red");
    await results.selectOption("Blue");
    await group.getByRole("button", {name:"Save", exact:true}).click();
    await page.goto(url);
    const glow = "[data-kosmore-custom-highlight]";
    for (const selector of [".fu-slots", ".mf-peek", '[data-testid="mf-list"]'])
      await expect(page.locator(selector).locator(glow)).toHaveCSS("outline-color", "rgb(255, 0, 0)");
    for (const selector of [".fu-result", ".fh-grid"])
      await expect(page.locator(selector).locator(glow)).toHaveCSS("outline-color", "rgb(0, 0, 255)");
    await expect(page.locator(glow)).toHaveCount(5);
    await page.locator(".mf-peek .kc-article").evaluate(root => document.querySelector(".fh-grid")!.append(root));
    await expect(page.locator(".fh-grid .kc-article").nth(1)).toHaveCSS("outline-color", "rgb(0, 0, 255)");
    await pulsarSettings({fusionPreviewShowHighlights:false});
    await expect(page.locator(glow)).toHaveCount(3);
    await options.reload();
    await expect(preview).toBeDisabled();
    await expect(preview).toHaveValue("Red");
    await expect(results).toHaveValue("Blue");
    await pulsarSettings({fusionSettingsEnabled:false});
    await expect(page.locator(glow)).toHaveCount(0);
  } finally {
    await options.close();
    await page.unroute(url);
  }
});

test("the highlight tester compares the retained Squirtle sale and listing for the selected finish", async () => {
  await pulsarSettings({ showCustomHighlights: true, highlightPolicies: [{
    id: "threshold", name: "Threshold", isDefault: true, defaultColor: "#AABBCC",
    rules: [{ id: "prices", name: "Prices", enabled: true, stopProcessing: true,
      expression: { version: 1, source: "if (Card.LowestListed >= Card.LastSale) { return true; } return false;" } }],
  }] });
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html#card-overlays`);
    await options.getByRole("button", { name: "Edit Threshold", exact: true }).click();
    const editor = options.locator(".pricing-policy-page");
    await editor.getByRole("tab", { name: "Test", exact: true }).click();
    const card = { ...parseServicesCard(serviceDetails("159575"), "159575"), name: "Squirtle" };
    card.markets.plain.lastSale!.price = "696690000";
    card.markets.plain.daily![0].median = "1200000000";
    card.auctions[0].price = "969690000";
    await seedPolicyTestCard(options, card);
    await editor.getByRole("combobox", { name: "Test card" }).fill("Squirtle");
    await editor.getByRole("option", { name: /Squirtle/ }).click();
    await editor.getByRole("button", { name: "Run", exact: true }).click();
    await expect(editor.locator(".decision-result")).toHaveText("True");
    await expect(editor.locator(".decision-value")).toHaveText(["LowestListed = 969.69", "LastSale = 696.69"]);
    await editor.getByText("Card values and overrides", { exact: true }).click();
    await editor.getByLabel("Override Card.Finish", { exact: true }).check();
    await editor.getByLabel("Card.Finish", { exact: true }).fill("Shiny");
    await expect(editor.getByLabel("Card.LowestListed", { exact: true })).toHaveValue("");
    await expect(editor.getByLabel("Card.HasActiveListings", { exact: true })).toHaveValue("false");
  } finally { await options.close(); }
});
for (const kind of ["Pricing", "Highlight"] as const) {
  test(kind + " policy duplication preserves the source and supports rarity and sale overrides", async () => {
    const highlights = kind === "Highlight";
    const key = highlights ? "highlightPolicies" : "salesPricingPolicies";
    const script = "if (Matches()) { return " + (highlights ? "true" : "10") + "; }" + (highlights ? " return false;" : "");
    const source = { id:"original", name:"Original", description:"Original description", isDefault:true,
      ...(highlights ? {defaultColor:"#AABBCC"} : {minimums:{Epic:42}}),
      rules:[{id:"first", name:"Match", enabled:true, stopProcessing:true, expression:{version:1, source:script}},
        {id:"second", name:"Disabled", enabled:false}] };
    await pulsarSettings({ [key]:[source], showCustomHighlights:true,
      salesPricingFunctions:[{name:"Matches", description:"", returns:"boolean", source:"return Card.IsLegendary;"}] });
    const options = await context.newPage();
    try {
      await options.goto(`chrome-extension://${extensionId}/options.html#${highlights ? "card-overlays" : "sales-overlay"}`);
      const group = options.getByRole("group", {name:kind + " Policies", exact:true});
      const duplicate = group.getByRole("button", {name:"Duplicate Original"});
      expect(await duplicate.evaluate(b => b.nextElementSibling?.getAttribute("aria-label"))).toBe("Edit Original");
      const editor = options.locator(".pricing-policy-page");
      const name = editor.getByLabel("Policy name", {exact:true});
      await duplicate.click();
      await expect(editor.getByRole("heading", {name:"New Policy"})).toBeVisible();
      await expect(name).toHaveValue("Copy of Original");
      expect(await name.evaluate((input: HTMLInputElement) => input.value.slice(input.selectionStart!, input.selectionEnd!))).toBe("Copy of Original");
      await name.fill("Discard");
      await editor.getByRole("button", {name:"Cancel", exact:true}).click();
      await expect(duplicate).toBeFocused();
      await expect(group.getByRole("button", {name:"Edit Discard"})).toHaveCount(0);
      await duplicate.click();
      await expect(editor.getByRole("switch", {name:"Default", exact:true})).not.toBeChecked();
      await name.fill("Second");
      await editor.getByRole("button", {name:"Edit Match", exact:true}).click();
      const rule = options.getByRole("dialog", {name:"Edit Rule"});
      await rule.getByRole("button", {name:"Edit condition"}).first().click();
      await rule.getByRole("combobox", {name:"Value or operation"}).first().selectOption("field:Card.IsEpic");
      await rule.getByRole("tab", {name:"Expression Editor"}).click();
      await expect(rule.getByLabel("Rule script")).toHaveValue(/if \(Card\.IsEpic\)/);
      await rule.getByLabel("Rule script").fill(script);
      await rule.getByRole("button", {name:"Save", exact:true}).click();
      await editor.getByRole("tab", {name:"Test", exact:true}).click();
      await seedPolicyTestCard(options);
      await editor.getByRole("combobox", {name:"Test card"}).fill("archived neb");
      await editor.getByRole("option", {name:/Archived Nebula/}).click();
      await editor.getByText("Card values and overrides", {exact:true}).click();
      const field = (key: string) => editor.getByLabel(key, {exact:true});
      await expect(field("Card.LastSale")).toHaveValue("6.5");
      await field("Override Card.IsNumberOne").check();
      await field("Card.IsNumberOne").selectOption("true");
      await expect(field("Card.LastSale")).toHaveValue("");
      await expect(field("Card.LastSaleDate")).toHaveValue("");
      await field("Override Card.LastSale").check();
      await field("Card.LastSale").fill("22");
      await editor.getByLabel("Test finish").selectOption("veil");
      await expect(field("Card.LastSale")).toHaveValue("22");
      await expect(field("Card.IsNumberOne")).toHaveValue("true");
      await editor.getByLabel("Test finish").selectOption("plain");
      await field("Card.IsNumberOne").selectOption("false");
      await expect(field("Card.LastSaleDate")).toHaveValue("2026-11-20T00:00:00Z");
      await field("Override Card.LastSale").uncheck();
      await expect(field("Card.LastSale")).toHaveValue("6.5");
      await editor.getByRole("button", {name:"Run", exact:true}).click();
      await expect(editor.locator(".decision-result").first()).toHaveText("True");
      await field("Override Card.Rarity").check();
      await field("Card.Rarity").fill("Rare");
      await editor.getByRole("button", {name:"Run", exact:true}).click();
      await expect(editor.locator(".decision-result").first()).toHaveText("False");
      if (highlights) {
        const result = editor.getByRole("status").locator(".test-highlight-result");
        await expect(result.getByText("Don't Apply Highlight", {exact:true})).toBeVisible();
        await expect(result.locator(".test-color-preview")).toHaveText("#AABBCC");
      }
      await editor.getByRole("button", {name:"Save", exact:true}).click();
      await expect(group.getByRole("button", {name:"Edit Second"})).toBeVisible();
      const policies = await worker.evaluate(async (highlights) => {
        const saved = (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"] as import("../../src/shared/types").Settings;
        return highlights ? saved.highlightPolicies : saved.salesPricingPolicies;
      }, highlights);
      const original = policies.find((p: {id:string}) => p.id === source.id);
      const copy = policies.at(-1)!;
      expect(original).toMatchObject(source);
      expect(copy).toMatchObject({...source, id:expect.any(String), name:"Second", isDefault:false,
        rules:source.rules.map(rule => ({...rule, id:expect.any(String)}))});
      expect(copy.id).not.toBe(source.id);
      expect(copy.rules.map((r: {id:string}) => r.id)).not.toContain("first");
      expect(copy.rules.map((r: {id:string}) => r.id)).not.toContain("second");
    } finally { await options.close(); }
  });
}

test("an observed #1 sale supplies the same confirmed price for a live copy and its policy test", async () => {
  const id = "1478";
  const native = card(id);
  native.name = "Number One Fixture";
  const policy = {id:"last", name:"Last matching sale", isDefault:true, rules:[{id:"r",name:"Price",
    enabled:true, expression:{version:1, source:"return Card.LastSale;"}}]};
  const service = await mockServiceCard(worker, parseServicesCard(serviceDetails(id), id));
  const detailPath = "**/api/collection/" + id;
  const historyPath = "**/api/cards/" + id + "/prices?finish=plain";
  const sellUrl = "https://kosmora.io/market/sell?subject=" + id + "&instance=" + COPY_A;
  const data = prices(2);
  const soldAt = "2026-10-08T20:15:00Z";
  Object.assign(data.prices.sales[0], {numberOne:true, price:"7300000000", soldAt});
  Object.assign(data.prices.sales[1], {numberOne:false, price:"8000000", soldAt:"2026-11-11T12:00:00Z"});
  let requests = 0;
  await page.route(detailPath, route => route.fulfill({json:{...native, copies:native.copies.map(copy => ({...copy, serial:1, numberOne:true}))}}));
  await page.route(historyPath, route => { requests++; return route.fulfill({json:data}); });
  const options = await context.newPage();
  try {
    await pulsarSettings({salesOverlaysEnabled:true, salesCustomPricingEnabled:true, salesPricingPolicies:[policy]});
    await page.goto("https://kosmora.io/collection");
    await verifyGameAccount(page);
    await page.evaluate(async id => {
      await (await fetch("/api/collection/" + id)).json();
      await (await fetch("/api/cards/" + id + "/prices?finish=plain")).json();
    }, id);
    await options.goto(`chrome-extension://${extensionId}/options.html#sales-overlay`);
    await options.getByRole("button", {name:"Edit Last matching sale"}).click();
    await options.getByRole("tab", {name:"Test", exact:true}).click();
    const picker = options.getByRole("combobox", {name:"Test card"});
    await picker.fill("number one fixture");
    await options.getByRole("option").filter({hasText:COPY_A}).click();
    await options.getByText("Card values and overrides", {exact:true}).click();
    await expect(options.getByLabel("Card.IsNumberOne", {exact:true})).toHaveValue("true");
    await expect(options.getByLabel("Override Card.IsNumberOne", {exact:true})).not.toBeChecked();
    await expect(options.getByLabel("Card.LastSale", {exact:true})).toHaveValue("7300");
    await expect(options.getByLabel("Card.LastSaleDate", {exact:true})).toHaveValue(soldAt);
    await page.route(sellUrl, route => route.fulfill({contentType:"text/html",
      body:singleSellFixture(id).replace("<h3", '<span class="kc-no1">#1</span><h3')}));
    await page.goto(sellUrl);
    await page.getByRole("button", {name:"Custom Pricing", exact:true}).click();
    await expect(page.getByTestId("sell-start")).toHaveValue("7300");
    expect(requests).toBe(1);
  } finally {
    await options.close();
    await page.unroute(detailPath);
    await page.unroute(historyPath);
    await page.unroute(sellUrl);
    await service.evaluate(remove => remove());
  }
});

test("renaming a compatible function from Highlights updates both policy libraries", async () => {
  const expression = (source: string) => ({ version: 1, source });
  const helper = (name: string, source: string) => ({ name, source, returns:"boolean", description:"" });
  const policy = (name: string, source: string) => ({ name, id:name, isDefault:true,
    rules:[{id:"rule", name:"Check", enabled:true, expression:expression(source)}] });
  await pulsarSettings({
    salesPricingFunctions:[helper("Matches", "return Card.IsShiny;"), helper("PriceOnly", "return !IsNull(CurrentPrice);")],
    salesPricingPolicies:[policy("Sale", "if (Matches()) { return 10; }")],
    highlightPolicies:[{...policy("Glow", "return Matches();"), defaultColor:"#ABC"}],
  });
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html#card-overlays`);
    await options.locator("#card-overlays").getByRole("button", {name:"Edit Glow"}).click();
    await options.getByRole("button", {name:"Edit Check"}).click();
    const rule = options.getByRole("dialog", {name:"Edit Rule", exact:true});
    await rule.getByRole("tab", {name:"Expression Editor"}).click();
    await expect(rule.getByRole("button", {name:"Edit function PriceOnly"})).toHaveCount(0);
    await rule.getByRole("button", {name:"Edit function Matches"}).click();
    const edit = options.getByRole("dialog", {name:"Edit Function", exact:true});
    await edit.getByLabel("Function name", {exact:true}).fill("ShinyCopy");
    await edit.getByRole("button", {name:"Save", exact:true}).click();
    await expect(rule.getByLabel("Rule script")).toHaveValue("return ShinyCopy();");
    const saved = await worker.evaluate(async () => {
      const s = (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"] as import("../../src/shared/types").Settings;
      return [s.salesPricingPolicies, s.highlightPolicies].map(policies => policies[0].rules[0].expression?.source);
    });
    expect(saved).toEqual(["if (ShinyCopy()) { return 10; }", "return ShinyCopy();"]);
  } finally { await options.close(); }
});

test("Collection and Albums price warnings have separate switches and finish thresholds", async () => {
  const details = serviceDetails("42");
  details.sales.plain.lastSale.price = "10500000";
  const service = await mockServiceCard(worker, parseServicesCard(details, "42"));
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html#card-overlays`);
    const group = options.locator("#card-overlays");
    const master = group.getByLabel("Show Price Warning", { exact: true });
    const fusion = group.getByRole("group", { name: "Fusion price warning", exact: true });
    await expect(fusion.getByLabel("Fusion threshold")).toBeVisible();
    await expect(fusion.getByRole("checkbox")).toHaveCount(0);
    const collection = group.getByRole("switch", { name: "Show in Collection" });
    const albums = group.getByRole("switch", { name: "Show in Albums" });
    const save = group.getByRole("button", { name: "Save", exact: true });
    await expect(collection).not.toBeChecked();
    await expect(albums).not.toBeChecked();
    await expect(group.getByLabel("Collection threshold")).toBeDisabled();
    await collection.check();
    await group.getByLabel("Collection threshold").fill("10");
    await albums.check();
    await group.getByLabel("Albums threshold").fill("10.5");
    await save.click();
    await expect(group.getByRole("status")).toContainText("Saved.");
    await page.goto("https://kosmora.io/collection");
    await expect(page.locator("[data-kosmore-collection-price-warning]").first()).toHaveCSS("outline-color", "rgb(255, 69, 79)");
    for (const suffix of ["", "/fixture"]) {
      const url = "https://kosmora.io/albums" + suffix;
      const card = suffix ? face() : `<div class="album-fan" aria-hidden="true">${face()}</div>`;
      await page.route(url, route => route.fulfill({ contentType: "text/html", body: `<main>${card}</main>` }));
      await page.goto(url);
      const target = page.locator("main .kc-article");
      await group.getByLabel("Albums threshold").fill("10.499999");
      await save.click();
      await expect(target).toHaveAttribute("data-kosmore-albums-price-warning", "");
      await group.getByLabel("Albums threshold").fill("10.5");
      await save.click();
      await expect(target).not.toHaveAttribute("data-kosmore-albums-price-warning");
      await page.unroute(url);
    }
    await master.uncheck();
    await save.click();
    await expect(albums).toBeDisabled();
    await page.goto("https://kosmora.io/collection");
    await expect(page.locator("[data-kosmore-collection-price-warning]")).toHaveCount(0);
    await options.reload();
    await expect(master).not.toBeChecked();
    await expect(collection).toBeChecked();
    await expect(group.getByLabel("Collection threshold")).toHaveValue("10");
  } finally {
    await service.evaluate(remove => remove());
    await options.close();
  }
});

for (const surface of ["pack summary", "Fusion results"]) {
  test(`${surface} recolors only New For You frames with a price warning`, async () => {
    const pack = surface === "pack summary";
    const url = pack ? "https://kosmora.io/packs/open?newFrame=1" : "https://kosmora.io/fusion?newFrame=1";
    const framed = (card: string, discovery = false) => `<li>
      <div class="ko-new-box ko-new-on${discovery ? " ko-new-star" : ""}">${card}</div>
      <span class="ko-new-caption${discovery ? " ko-new-disc" : ""}"><span class="ko-new-word">${discovery ? "New For Everyone" : "New For You"}</span></span>
    </li>`;
    const body = `<style>
      .ko-new-on::after { content:""; border:1.5px solid #ffe7a0; --ring:0 0 8px gold; box-shadow:var(--ring) }
      .ko-new-caption { color:#ffe29a }
    </style><main class="${pack ? "ko-summary" : "fu-screen"}"><ul class="${pack ? "ko-grid" : "fh-grid"}">
      ${framed(face())}${framed(face("42", "Northern Lights", "kc-rare kc-fa"))}${framed(face(), true)}
    </ul></main>`;
    const cached = await mockServiceCard(worker, parseServicesCard(serviceDetails("42"), "42"));
    await page.route(url, route => route.fulfill({ contentType: "text/html", body }));
    try {
      await pulsarSettings({ packShowPriceWarning: true, packWarningThreshold: 1, fusionWarningThreshold: 1 });
      await page.goto(url);
      const cards = page.locator("main li");
      const warning = pack ? "data-kosmore-pack-price-warning" : "data-kosmore-fusion-price-warning";
      await expect(page.locator(`[${warning}]`)).toHaveCount(2);
      const frameColor = (index: number) => cards.nth(index).locator(".ko-new-box").evaluate(
        frame => getComputedStyle(frame, "::after").borderTopColor,
      );
      const words = cards.locator(".ko-new-word");
      await expect(words.nth(0)).toHaveCSS("color", "rgb(255, 69, 79)");
      expect(await frameColor(0)).toBe("rgb(255, 69, 79)");
      for (const index of [1, 2]) {
        await expect(words.nth(index)).toHaveCSS("color", "rgb(255, 226, 154)");
        expect(await frameColor(index)).toBe("rgb(255, 231, 160)");
      }
      await pulsarSettings({ showPriceWarning: false });
      await expect(words.first()).toHaveCSS("color", "rgb(255, 226, 154)");
      expect(await frameColor(0)).toBe("rgb(255, 231, 160)");
    } finally {
      await page.unroute(url);
      await cached.evaluate(remove => remove());
    }
  });
}

test("Pack Openings price warning uses its own saved threshold only on summary cards", async () => {
  const details = serviceDetails("42");
  details.sales.plain.lastSale.price = "200000001";
  const cached = await mockServiceCard(worker, parseServicesCard(details, "42"));
  const options = await context.newPage();
  const route = "**/packs/open?packPriceWarning=1";
  const html = fixture("summary").replace("</main>", face() + "</main>");
  await page.route(route, r => r.fulfill({ contentType: "text/html", body: html }));
  try {
    await pulsarSettings({ fusionWarningThreshold: 900 });
    await options.goto(`chrome-extension://${extensionId}/options.html#card-overlays`);
    const pack = options.locator("#pack-openings");
    const overlays = options.locator("#card-overlays");
    const toggle = overlays.getByRole("switch", { name: "Show in Pack Openings" });
    const threshold = overlays.getByLabel("Pack Openings threshold");
    const save = overlays.getByRole("button", { name: "Save", exact: true });
    await expect(toggle).not.toBeChecked();
    await expect(threshold).toBeDisabled();
    await expect(threshold).toHaveValue("200");
    await page.goto("https://kosmora.io/packs/open?packPriceWarning=1");
    const warned = page.locator("[data-kosmore-pack-price-warning]");
    await expect(warned).toHaveCount(0);
    await toggle.check();
    await save.click();
    const first = page.locator(".ko-grid > li").first();
    await expect(first.locator("[data-kosmore-pack-price-warning]")).toHaveCSS("outline-color", "rgb(255, 69, 79)");
    await expect(page.locator("main > [data-kosmore-pack-price-warning]")).toHaveCount(0);
    await page.locator(".ko-grid > li").nth(1).locator(".kc").evaluate(node => node.classList.add("kc-fa"));
    await expect(warned).toHaveCount(1);
    await threshold.fill("200.000001");
    await save.click();
    await expect(warned).toHaveCount(0);
    await threshold.fill("7");
    await save.click();
    await expect(warned).toHaveCount(1);
    await pulsarSettings({ useMedianOverlayPrice: true });
    await expect(warned).toHaveCount(0);
    await options.reload();
    await expect(threshold).toHaveValue("7");
    await expect(options.locator("#fusion-warning-threshold")).toHaveValue("900");
    await threshold.fill("6");
    await save.click();
    await expect(warned).toHaveCount(1);
    const master = pack.getByRole("switch", { name: "Enable pack openings" });
    await master.uncheck();
    await expect(warned).toHaveCount(0);
    await master.check();
    await expect(warned).toHaveCount(1);
    await page.evaluate(() => history.pushState({}, "", "/collection"));
    await expect(warned).toHaveCount(0);
  } finally {
    await options.close();
    await cached.evaluate(remove => remove());
    await page.unroute(route);
  }
});

test("Fusion What Goes suppresses hover before a review card's tooltip button mounts", async () => {
  const url = "https://kosmora.io/fusion?reviewLoading=1";
  await page.route(url, route => route.fulfill({
    contentType: "text/html",
    body: `<dialog open aria-label="What Goes"><ul data-testid="mf-list">
      <li>${face()}</li><li><a href="/card/43">Loading card</a></li>
      </ul></dialog>`,
  }));
  try {
    await page.goto(url);
    const tiles = page.locator("dialog li");
    await expect(tiles.first().getByRole("button")).toBeVisible();
    const loadingCard = tiles.last().getByRole("link");
    await expect(tiles.last().getByRole("button")).toHaveCount(0);
    await loadingCard.hover();
    await loadingCard.focus();
    await page.waitForTimeout(250);
    const popup = page.locator("#kosmore-root");
    await expect(popup).toHaveCount(0);
    await loadingCard.evaluate((link, html) => { link.innerHTML = html; }, face("43", "Voyager"));
    await loadingCard.getByRole("button", { name: "Open card tooltip for Voyager" }).click();
    await expect(popup).toContainText("Voyager");
  } finally {
    await page.unroute(url);
  }
});

test("card tooltip stacks quest and friend badges beside the card name", async () => {
  const details = serviceDetails("42");
  const fixture = await mockServiceCard(worker, parseServicesCard({
    ...details, card: { ...details.card, families: card().families, quests: [{ id: "aurora" }] },
  }, "42"));
  try {
    await worker.evaluate(() => chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": { schemaVersion: 1, notes: "", families: ["Astronomy"] },
    }));
    await page.goto("https://kosmora.io/collection");
    await page.locator(".kc-article").hover();
    const popup = page.locator("#kosmore-root");
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    const bar = popup.locator(".title-bar");
    const title = popup.getByRole("heading", { name: "Northern Lights" });
    const families = popup.getByRole("list", { name: "Card families" });
    await expect(families).toContainText("Astronomy");
    for (const width of [440, 160]) {
      await pulsarSettings({ popupWidth: width, popupHeight: width === 160 ? 120 : 600,
        showFriendInterestOverlay: false, showQuestOverlay: false });
      await expect.poll(async () => (await popup.boundingBox())!.width).toBe(width);
      const stack = popup.locator(".header-signals");
      await expect(stack).toBeHidden();
      const identityBox = (await popup.locator(".header-identity").boundingBox())!;
      expect((await title.boundingBox())!.width).toBeCloseTo(identityBox.width, 0);
      await pulsarSettings({ showFriendInterestOverlay: true, showQuestOverlay: true });
      const quest = stack.locator(".quest"), friend = stack.locator(".friend");
      await expect(quest).toBeVisible();
      await expect(friend).toBeVisible();
      const [questBox, friendBox, popOut, pin, close] = await Promise.all([
        quest, friend, bar.getByLabel("Pop out card tooltip"), bar.getByLabel("Unpin popup"),
        bar.getByLabel("Close KosMore popup"),
      ].map(async control => (await control.boundingBox())!));
      const row = (await bar.boundingBox())!;
      expect(popOut.x).toBeCloseTo(row.x, 0);
      expect(pin.x + pin.width).toBeLessThanOrEqual(close.x);
      expect(close.x + close.width).toBeCloseTo(row.x + row.width, 0);
      const titleBox = (await title.boundingBox())!;
      expect(titleBox.x + titleBox.width).toBeLessThan(questBox.x);
      expect(questBox.y).toBeCloseTo(titleBox.y, 0);
      expect(friendBox.y).toBeGreaterThanOrEqual(questBox.y + questBox.height);
      expect(friendBox.x + friendBox.width / 2).toBeCloseTo(questBox.x + questBox.width / 2, 0);
      expect((await stack.boundingBox())!.width).toBeCloseTo(questBox.width, 0);
      expect((await families.boundingBox())!.width).toBeCloseTo(identityBox.width, 0);
      await popup.screenshot({ path: test.info().outputPath(`title-bar-${width}.png`) });
      await pulsarSettings({ showFriendInterestOverlay: false });
      await expect(friend).toHaveCount(0);
      expect((await title.boundingBox())!.width).toBeCloseTo(titleBox.width, 0);
      await pulsarSettings({ showQuestOverlay: false, showFriendInterestOverlay: true });
      await expect(quest).toHaveCount(0);
      await expect(friend).toBeVisible();
      expect((await stack.boundingBox())!.width).toBeCloseTo(friendBox.width, 0);
      expect((await friend.boundingBox())!.y).toBeCloseTo(titleBox.y, 0);
    }
    await pulsarSettings({ popOutMode: "window", showQuestOverlay: true });
    const opened = context.waitForEvent("page");
    await bar.getByLabel("Pop out card tooltip").click();
    const detached = await opened;
    try {
      const identity = detached.locator("#kosmore-root .header-identity");
      await expect(identity.getByRole("heading", { name: "Northern Lights" })).toBeVisible();
      await expect(identity.locator(".quest")).toBeVisible();
      await expect(identity.locator(".friend")).toBeVisible();
      const detachedTitle = (await identity.getByRole("heading").boundingBox())!;
      const detachedQuest = (await identity.locator(".quest").boundingBox())!;
      expect(detachedTitle.x + detachedTitle.width).toBeLessThan(detachedQuest.x);
      expect((await identity.locator(".friend").boundingBox())!.y).toBeGreaterThanOrEqual(detachedQuest.y + detachedQuest.height);
    } finally { await detached.close(); }
  } finally { await fixture.evaluate(remove => remove()); }
});

test("Fusion pop-out switches independently control hover and outside clicks", async () => {
  const url = "https://kosmora.io/fusion?popout=1";
  await page.route(url, route => route.fulfill({
    contentType: "text/html",
    body: `<style>.kc-article{width:120px;height:120px}.kc-img{width:70px}</style>
      <dialog open aria-label="What Goes"><ul data-testid="mf-list">
      <li>${face()}</li><li>${face("43", "Voyager")}</li></ul>
      <button aria-pressed="false" onclick="this.setAttribute('aria-pressed','true')">Keep</button></dialog>`,
  }));
  let detached: Page | undefined;
  try {
    await pulsarSettings({ popOutMode: "window", useOverlayButtonInsteadOfHover: true, outsideClickClosesTooltipOnly: true });
    await page.goto(url);
    const cards = page.locator("dialog article");
    await tooltipButton().click();
    const opened = context.waitForEvent("page");
    await page.getByRole("button", { name: "Pop out card tooltip" }).click();
    detached = await opened;
    await expect(detached.getByRole("heading", { name: "Northern Lights" })).toBeVisible();
    await expect(tooltipButtonLayer()).toHaveCount(0);
    await cards.last().hover();
    await expect(detached.getByRole("heading", { name: "Voyager" })).toBeVisible();
    const keep = page.getByRole("button", { name: "Keep", exact: true });
    await keep.click();
    await expect(keep).toHaveAttribute("aria-pressed", "true");
    await expect(detached.getByRole("heading", { name: "Voyager" })).toBeVisible();
    await pulsarSettings({ fusionReviewOverlayButtonDisableWhenPoppedOut: false });
    await tooltipButton().click();
    await expect(detached.getByRole("heading", { name: "Northern Lights" })).toBeVisible();
    await pulsarSettings({ fusionReviewOutsideClickOnlyDisableWhenPoppedOut: false });
    await keep.evaluate(el => el.setAttribute("aria-pressed", "false"));
    await keep.click();
    await expect(keep).toHaveAttribute("aria-pressed", "false");
    await expect(detached.getByText("Inspect a card in Kosmora to show it here.")).toBeVisible();
    await keep.click();
    await expect(keep).toHaveAttribute("aria-pressed", "true");
    await pulsarSettings({ fusionReviewOverlayButtonDisableWhenPoppedOut: true });
    await expect(tooltipButtonLayer()).toHaveCount(0);
    await detached.close();
    await expect(tooltipButton()).toBeVisible();
  } finally {
    if (detached && !detached.isClosed()) await detached.close();
    await page.unroute(url);
  }
});

test("Fusion price warnings cover both modes and results, with review-only tooltip controls", async () => {
  const details = serviceDetails("42");
  details.sales.plain.lastSale.price = "200000001";
  const fixture = await mockServiceCard(worker, parseServicesCard(details, "42"));
  const path = "https://kosmora.io/fusion*";
  await page.route(path, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `
    <style>.kc-article,.pick{width:120px;height:170px;position:relative}.kc-img{width:80px}.pick-hit{position:absolute;inset:0}.mf-sheet{width:500px}</style>
    <main class="fu-screen">${face()}</main>
    <button onclick="document.querySelector('dialog').showModal()">See them all and keep some</button>
    <dialog class="mf-sheet"><ul data-testid="mf-list"><li><div class="pick">${face()}
    <button class="pick-hit" aria-pressed="false" onclick="this.setAttribute('aria-pressed','true')">Keep card</button></div></li></ul>
    <button onclick="this.closest('dialog').close()">Done</button></dialog>`,
    }),
  );
  try {
    const warn = "[data-kosmore-fusion-price-warning]";
    for (const mode of ["one", "many"]) {
      await page.goto(`https://kosmora.io/fusion?mode=${mode}`);
      await expect(page.locator("main .kc-article")).toHaveCSS(
        "outline-color",
        "rgb(255, 69, 79)",
      );
      await expect(
        page.locator("main [data-kosmore-tooltip-buttons]"),
      ).toHaveCount(0);
    }
    await page.getByText("See them all and keep some").click();
    const dialog = page.locator("dialog");
    await expect(dialog.locator(warn)).toBeVisible();
    await pulsarSettings({ useMedianOverlayPrice: true });
    await expect(page.locator(warn)).toHaveCount(0);
    await pulsarSettings({ fusionWarningThreshold: 6 });
    await expect(dialog.locator(warn)).toBeVisible();
    await pulsarSettings({ useMedianOverlayPrice: false, fusionWarningThreshold: 200 });
    const keep = dialog.getByRole("button", { name: "Keep card" });
    await keep.hover();
    await page.waitForTimeout(200);
    const popup = page.locator("#kosmore-root");
    await expect(popup).toHaveCount(0);
    await dialog
      .getByRole("button", { name: "Open card tooltip for Northern Lights" })
      .click();
    await expect(popup).toBeVisible();
    await keep.click();
    await expect(popup).toHaveCount(0);
    await expect(keep).toHaveAttribute("aria-pressed", "false");
    await keep.click();
    await expect(keep).toHaveAttribute("aria-pressed", "true");
    await pulsarSettings({
      fusionReviewOverlayButton: false,
      fullScreenCenteredOnOpen: true,
    });
    await expect(dialog.locator("[data-kosmore-tooltip-buttons]")).toHaveCount(
      0,
    );
    await page.mouse.move(0, 0);
    await keep.hover();
    await expect(popup).toHaveAttribute("data-full-screen", "");
    await page.mouse.click(12, 12);
    await expect(popup).toHaveCount(0);
    await dialog.getByText("Done").click();
    for (const surface of ["fu-result", "fh-grid"]) {
      await page.locator("main").evaluate(
        (main, { surface, html }) => {
          main.innerHTML = `<div class="${surface}">${html}</div>`;
        },
        { surface, html: face() },
      );
      await expect(page.locator(`.${surface} ${warn}`)).toBeVisible();
      await expect(
        page.locator(`.${surface} [data-kosmore-tooltip-buttons]`),
      ).toHaveCount(0);
    }
    const resultFace = page.locator("main .kc");
    await resultFace.evaluate((card) => card.classList.add("kc-fa"));
    await expect(page.locator("main").locator(warn)).toHaveCount(0);
    await resultFace.evaluate((card) => card.classList.remove("kc-fa"));
    await expect(page.locator("main").locator(warn)).toBeVisible();
    await pulsarSettings({ fusionSettingsEnabled: false, useOverlayButtonInsteadOfHover: true });
    await expect(page.locator(warn)).toHaveCount(0);
    await expect(page.locator("main [data-kosmore-tooltip-buttons]")).toBeVisible();
    await pulsarSettings({ fusionSettingsEnabled: true, fusionWarningThreshold: 200.000001 });
    await expect(page.locator(warn)).toHaveCount(0);
    await pulsarSettings({ fusionWarningThreshold: 200 });
    await expect(page.locator("main").locator(warn)).toBeVisible();
    await pulsarSettings({ cardOverlaysEnabled: false });
    await expect(page.locator(warn)).toHaveCount(0);
    await pulsarSettings({ cardOverlaysEnabled: true });
    await expect(page.locator("main").locator(warn)).toBeVisible();
    await page.evaluate(() => history.pushState({}, "", "/collection"));
    await expect(page.locator(warn)).toHaveCount(0);
  } finally {
    await fixture.evaluate((remove) => remove());
    await page.unroute(path);
  }
});
