import { test, expect } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { launchTestBrowser } from "./browser";
import {
  face,
  card,
  me,
  COPY_A,
  COPY_B,
  OPENING,
  ALBUM_A,
} from "../fixtures/data";
import { parseInsights } from "../../src/kosmora/contracts";
import { serviceRow } from "../fixtures/services";

test("60-card policy recap uses public batches and repaints from cross-tab observations", async () => {
  const profile = await mkdtemp(resolve(tmpdir(), "kosmore-policy-"));
  const bundle = resolve(process.env.KOSMORE_TEST_BUNDLE ?? "dist");
  const context = await launchTestBrowser(profile, {
    channel: "chromium",
    headless: true,
    args: [
      `--disable-extensions-except=${bundle}`,
      `--load-extension=${bundle}`,
    ],
  });
  try {
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker"));
    const ids = Array.from({ length: 60 }, (_, i) => String(70000 + i));
    const native: string[] = [];
    await context.route("https://kosmora.io/**", (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith("/api/")) {
        native.push(url.pathname);
        if (url.pathname === "/api/me") return route.fulfill({ json: me });
        if (url.pathname === "/api/collection")
          return route.fulfill({
            json: {
              items: [
                {
                  quantity: 2,
                  copy: COPY_B,
                  serial: 990,
                  veil: false,
                  card: {
                    subjectId: ids[0],
                    name: "Northern Lights",
                    rarity: "Mythic",
                    fullArt: false,
                  },
                },
              ],
            },
          });
        if (url.pathname === "/api/collection/" + ids[0])
          return route.fulfill({ json: card(ids[0]) });
        if (url.pathname === "/api/openings/" + OPENING)
          return route.fulfill({
            json: {
              id: OPENING,
              cards: [
                COPY_A,
                COPY_B,
                "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
              ].map((instanceId, slot) => ({
                slot,
                subjectId: ids[slot === 2 ? 2 : 0],
                instanceId,
                serial: 872 + slot,
                rarity: "Rare",
                veil: false,
                card: { fullArt: false },
              })),
            },
          });
        return route.fulfill({ status: 429, json: {} });
      }
      if (url.pathname.startsWith("/media/"))
        return route.fulfill({ status: 204 });
      const body =
        url.pathname === "/packs/open"
          ? '<div class="ko-summary"><ul class="ko-grid">' +
            ids
              .map(
                (id) =>
                  "<li>" +
                  (id === ids[0]
                    ? face(id, "Northern Lights", "kc-mythic").replace(
                        ", Rare",
                        ", Mythic",
                      )
                    : face(id)) +
                  '<button class="ko-grid-open"></button></li>',
              )
              .join("") +
            "</ul></div>"
          : "<main></main>";
      return route.fulfill({ contentType: "text/html", body });
    });
    const base = "https://services.example.com/policy";
    const batches = await worker.evaluateHandle(
      ({ base, row }) => {
        const log: { ids: string[]; includeMyListings: boolean }[] = [];
        let release!: () => void;
        const held = new Promise<void>((done) => {
          release = done;
        });
        let state = "";
        const original = globalThis.fetch;
        chrome.permissions.contains = async () => true;
        chrome.identity.launchWebAuthFlow = async () =>
          chrome.identity.getRedirectURL("kosmore-services") +
          "?code=test&state=" +
          state;
        globalThis.fetch = async (input, init) => {
          if (!String(input).startsWith(base)) return original(input, init);
          const path = String(input).slice(base.length),
            body = init?.body && JSON.parse(String(init.body));
          if (path === "/v1/connect/start") {
            state = body.state;
            return Response.json({
              authorizationUrl: "https://kosmora.io/oauth/authorize",
            });
          }
          if (path === "/v1/connect/exchange")
            return Response.json({
              accessToken: "test",
              expiresAtUtc: "2099-01-01T00:00:00Z",
            });
          if (path === "/v1/me")
            return Response.json({
              handle: "FixturePlayer",
              id: "000000000000000000000001",
            });
          if (path === "/v1/cards/details") {
            log.push(body);
            await held;
            return Response.json({
              cards: body.ids.map((id: string) => ({
                ...row,
                id,
                fetchedAtUtc: new Date().toISOString(),
                freshUntilUtc: new Date(Date.now() + 300000).toISOString(),
                details: { ...row.details, card: { ...row.details.card, id } },
              })),
            });
          }
          return Response.json({
            records: [],
            hasMore: false,
            generation: 0,
            cursor: 0,
          });
        };
        return { log, release };
      },
      { base, row: serviceRow("42") },
    );
    const options = await context.newPage();
    await options.goto(new URL("options.html", worker.url()).href);
    // Upgrade a real v2 database with an existing private observation.
    await options.evaluate(
      async (nativeCard) => {
        const req = indexedDB.open("kosmore.pricing-collection", 2);
        req.onupgradeneeded = () => {
          const observed = req.result.createObjectStore("observed", {
            keyPath: ["account", "subject", "key"],
          });
          observed.createIndex("account", "account");
          req.result.createObjectStore("marketSales");
        };
        await new Promise<void>((resolve, reject) => {
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const tx = req.result.transaction("observed", "readwrite");
            tx.objectStore("observed").put({
              account: "fixtureplayer",
              subject: nativeCard.subjectId,
              key: "details",
              at: 1,
              native: nativeCard,
            });
            tx.objectStore("observed").put({
              account: "fixtureplayer", subject: nativeCard.subjectId, key: "ownership",
              at: 2, source: "collection grid", ownership: { minimum: 1 },
            });
            tx.oncomplete = () => {
              req.result.close();
              resolve();
            };
            tx.onabort = () => reject(tx.error);
          };
        });
      },
      { ...parseInsights(card(ids[0])), rarity: "Mythic", interested: 81 },
    );
    expect(
      await options.evaluate(
        async (base) =>
          (
            await chrome.runtime.sendMessage({
              op: "servicesConnect",
              requestId: crypto.randomUUID(),
              base,
              inviteCode: "test",
            })
          ).ok,
        base,
      ),
    ).toBe(true);
    const usePolicy = async (source: string) =>
      worker.evaluate(async (source) => {
        const rule = (id: string, source: string) => ({
          id,
          name: id,
          enabled: true,
          stopProcessing: true,
          expression: { version: 1, source },
        });
        await chrome.storage.local.set({
          "kosmore.settings": {
            schemaVersion: 1,
            enabled: false,
            salesOverlaysEnabled: false,
            showOnSaleOverlay: false,
            showActiveAuctionsOverlay: false,
            showSaleHistoryOverlay: false,
            showFriendInterestOverlay: false,
            showQuestOverlay: false,
            showPriceWarning: false,
            showRemainingPackCount: false,
            showCustomHighlights: true,
            packShowHighlights: true,
            salesPricingFunctions: [
              {
                name: "Available",
                source: "return Card.HasActiveListings;",
                returns: "boolean",
                description: "",
              },
            ],
            highlightPolicies: [
              {
                id: "test",
                name: "Test",
                isDefault: true,
                defaultColor: "#FF0000",
                rules: [
                  rule("first", source),
                  rule("unreached", "return Card.HasInterest;"),
                ],
              },
            ],
          },
        });
      }, source);
    await usePolicy(
      'if (Card.Id == "70000") { return Card.IsStandard; } return Available();',
    );
    const recap = await context.newPage();
    await recap.goto("https://kosmora.io/packs/open?id=" + OPENING);
    const glowing = recap.locator("[data-kosmore-custom-highlight]");
    await expect(glowing).toHaveCount(1);
    expect(native).toEqual([]);
    expect(
      await recap
        .locator(".ko-grid li")
        .last()
        .evaluate((tile) => tile.getBoundingClientRect().top > innerHeight),
    ).toBe(true);
    await batches.evaluate((batch) => batch.release());
    await expect(glowing).toHaveCount(60);
    expect(
      await batches.evaluate(({ log: rows }) =>
        rows.flatMap((row) => row.ids).sort(),
      ),
    ).toEqual([...ids].sort());
    expect(
      await batches.evaluate(({ log: rows }) =>
        rows.every((row) => !row.includeMyListings),
      ),
    ).toBe(true);
    await recap.reload();
    await expect(glowing).toHaveCount(60);
    expect(
      await batches.evaluate(
        ({ log: rows }) => rows.flatMap((row) => row.ids).length,
      ),
    ).toBe(60);
    expect(native).toEqual([]);

    const source = await context.newPage();
    await source.goto("https://kosmora.io/collection");
    // The fixture explicitly requests normal account verification on both tabs.
    await worker.evaluate(async () => {
      for (const tab of await chrome.tabs.query({
        url: "https://kosmora.io/*",
      })) {
        const reply = await chrome.tabs.sendMessage(tab.id!, {
          op: "session",
          requestId: crypto.randomUUID(),
        });
        if (!reply.ok) throw Error("Verification failed");
      }
    });
    native.length = 0;
    // Linking and verifying an account must not promote a policy read to a private batch.
    await usePolicy(
      "if (Card.DiscountPrice != null) { return true; } return Card.LowestListed > 0;",
    );
    await recap.bringToFront();
    await expect(glowing).toHaveCount(60);
    expect(
      await batches.evaluate(({ log }) =>
        log.every((row) => !row.includeMyListings),
      ),
    ).toBe(true);
    expect(native).toEqual([]);
    await usePolicy("return Card.OwnedCopyCount == 1;");
    await expect(glowing).toHaveCount(1);
    await usePolicy("return Card.Interest == 81;");
    await recap.bringToFront();
    await expect(glowing).toHaveCount(1);
    // Two identical faces in adjacent slots must resolve to different copies.
    await recap.evaluate(() => {
      const tiles = document.querySelectorAll(".ko-grid li");
      tiles[1].replaceChildren(
        ...Array.from(tiles[0].cloneNode(true).childNodes),
      );
    });
    await usePolicy("return Card.Serial == 872;");
    await recap.bringToFront();
    await expect(glowing).toHaveCount(0);
    await source.evaluate(async (id) => {
      await (await fetch("/api/openings/" + id)).json();
    }, OPENING);
    await expect(glowing).toHaveCount(1);
    await expect(
      recap
        .locator(".ko-grid li")
        .first()
        .locator("[data-kosmore-custom-highlight]"),
    ).toHaveCount(1);
    expect(native).toEqual(["/api/openings/" + OPENING]);
    await usePolicy("return Card.Serial == 873;");
    await expect(
      recap
        .locator(".ko-grid li")
        .nth(1)
        .locator("[data-kosmore-custom-highlight]"),
    ).toHaveCount(1);
    await expect(glowing).toHaveCount(1);

    await usePolicy(
      'if (Card.Id == "70002") { return Card.Serial == 874 && Card.OwnedCopyCount == null; } return false;',
    );
    await expect(
      recap
        .locator(".ko-grid li")
        .nth(2)
        .locator("[data-kosmore-custom-highlight]"),
    ).toHaveCount(1);

    await usePolicy("return Card.Serial == 990;");
    await expect(glowing).toHaveCount(0);
    await source.evaluate(async () => {
      await (await fetch("/api/collection?page=1")).json();
    });
    await expect(
      recap
        .locator(".ko-grid li")
        .nth(1)
        .locator("[data-kosmore-custom-highlight]"),
    ).toHaveCount(1);
    await expect(glowing).toHaveCount(1);

    // A late response for an older request must not reverse a newer observation.
    await usePolicy("return Card.IsMythic && Card.OwnedCopyCount > 1;");
    await expect(
      recap
        .locator(".ko-grid li")
        .nth(1)
        .locator("[data-kosmore-custom-highlight]"),
    ).toHaveCount(1);
    await usePolicy("return Card.OwnedCopyCount == 2;");
    await expect(glowing).toHaveCount(0);
    expect(native).toEqual(["/api/openings/" + OPENING, "/api/collection"]);
    let release!: () => void, started!: () => void;
    const firstStarted = new Promise<void>((done) => {
      started = done;
    });
    const held = new Promise<void>((done) => {
      release = done;
    });
    let calls = 0;
    await source.route("**/api/collection/" + ids[0], async (route) => {
      native.push(new URL(route.request().url()).pathname);
      const old = ++calls === 1;
      if (old) {
        started();
        await held;
      }
      await route.fulfill({
        json: { ...card(ids[0]), interest: { count: old ? 2 : 9 } },
      });
    });
    const getDetails = () =>
      source.evaluate(async (id) => {
        await (await fetch("/api/collection/" + id)).json();
      }, ids[0]);
    await usePolicy("return Card.Interest == 9;");
    const older = getDetails();
    try {
      await firstStarted;
      await getDetails();
      await expect(glowing).toHaveCount(2);
    } finally {
      release();
      await older;
    }
    await usePolicy("return Card.Interest == 2;");
    await expect(glowing).toHaveCount(0);
    await usePolicy("return Card.Interest == 9;");
    await expect(glowing).toHaveCount(2);
    expect(calls).toBe(2);
    await usePolicy("return Card.OwnedCopyCount > 1;");
    await expect(glowing).toHaveCount(0);
    // A server-rendered collection can paint its count without a collection API
    // response. Only the subject on the tile carrying the chip should update.
    await source.evaluate(html => {
      document.querySelector("main")!.innerHTML = html;
      const chip = document.createElement("span");
      chip.className = "chip-count";
      chip.textContent = "×3";
      document.querySelector(".col-grid-select li:last-child .kc")!.append(chip);
    }, '<ul class="card-grid col-grid-select"><li>' + face(ids[2]) + "</li><li>" + face(ids[3]) + "</li></ul>");
    await expect(recap.locator(".ko-grid li").nth(3).locator("[data-kosmore-custom-highlight]")).toHaveCount(1);
    await expect(glowing).toHaveCount(1);
    await recap.evaluate(() =>
      window.postMessage(
        { type: "kosmore.packData", kind: "identity", data: null },
        location.origin,
      ),
    );
    await expect(glowing).toHaveCount(0);
    expect(native).toEqual([
      "/api/openings/" + OPENING,
      "/api/collection",
      ...Array(2).fill("/api/collection/" + ids[0]),
    ]);

    await usePolicy("return Available();");
    await expect(glowing).toHaveCount(60);
    // Expire one auction in a retained snapshot. A second stale snapshot still has an open auction.
    await worker.evaluate(
      async ({ ids, base }) => {
        const db = await new Promise<IDBDatabase>((done, fail) => {
          const req = indexedDB.open("kosmore.services", 2);
          req.onsuccess = () => done(req.result);
          req.onerror = () => fail(req.error);
        });
        try {
          await new Promise<void>((done, fail) => {
            const tx = db.transaction("cards", "readwrite"),
              store = tx.objectStore("cards");
            for (const [i, id] of ids.entries()) {
              const read = store.get(JSON.stringify([base, id]));
              read.onsuccess = () => {
                const row = read.result;
                row.fetchedAt = 1;
                row.freshUntil = 2;
                if (i === 0)
                  row.card.auctions[0].endsAt = "2000-01-01T00:00:00Z";
                else
                  row.card.auctions[0].endsAt = new Date(
                    Date.now() + 1500,
                  ).toISOString();
                store.put(row);
              };
            }
            tx.oncomplete = () => done();
            tx.onabort = () => fail(tx.error);
          });
        } finally {
          db.close();
        }
        for (const tab of await chrome.tabs.query({
          url: "https://kosmora.io/*",
        }))
          await chrome.tabs
            .sendMessage(tab.id!, {
              op: "policyObservationsChanged",
              ids,
              account: "",
            })
            .catch(() => {});
      },
      { ids: ids.slice(2, 4), base },
    );
    await expect(glowing).toHaveCount(59);
    await expect(
      recap
        .locator(".ko-grid li")
        .nth(3)
        .locator("[data-kosmore-custom-highlight]"),
    ).toHaveCount(1);
    expect(
      await batches.evaluate(
        ({ log: rows }) => rows.flatMap((row) => row.ids).length,
      ),
    ).toBe(60);
    await expect(glowing).toHaveCount(58);
    expect(native.length).toBe(4);
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test("album and Fusion observations resolve copies across tabs and ignore a replay after the total changes", async () => {
  const profile = await mkdtemp(resolve(tmpdir(), "kosmore-owner-"));
  const bundle = resolve(process.env.KOSMORE_TEST_BUNDLE ?? "dist");
  const context = await launchTestBrowser(profile, {
    channel: "chromium",
    headless: true,
    args: [
      `--disable-extensions-except=${bundle}`,
      `--load-extension=${bundle}`,
    ],
  });
  try {
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker"));
    let owner = "AnotherPlayer",
      failed = false;
    const calls: string[] = [];
    await context.route("https://kosmora.io/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.startsWith("/api/")) calls.push(path);
      if (path === "/api/me") return route.fulfill({ json: me });
      if (path === "/api/albums/" + ALBUM_A)
        return route.fulfill({
          json: {
            id: ALBUM_A,
            owner,
            items: [
              {
                card: {
                  subjectId: "42",
                  name: "Northern Lights",
                  rarity: "Rare",
                },
                copy: COPY_B,
              },
            ],
          },
        });
      if (path === "/api/collection/42") return route.fulfill({ json: card() });
      if (path === "/api/fusion")
        return route.fulfill({
          json: {
            card: {
              subjectId: "42",
              instanceId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
              veil: false,
            },
          },
        });
      if (path === "/api/fusion/mass")
        return route.fulfill({
          status: failed ? 409 : 200,
          json: {
            cards: [COPY_B, OPENING].map((instanceId, i) => ({
              instanceId,
              subjectId: "42",
              veil: false,
              serial: i + 9,
            })),
            consumed: [COPY_A],
          },
        });
      if (path.startsWith("/api/"))
        return route.fulfill({ status: 429, json: {} });
      if (route.request().isNavigationRequest())
        return route.fulfill({
          contentType: "text/html",
          body:
            '<main><ul class="card-grid album-grid"><li><a href="/card/42">' +
            face() +
            "</a></li></ul></main>",
        });
      return route.fulfill({ status: 204 });
    });
    const policy = async (source: string) =>
      worker.evaluate(async (source) => {
        await chrome.storage.local.set({
          "kosmore.settings": {
            schemaVersion: 1,
            enabled: false,
            cardOverlaysEnabled: true,
            showCustomHighlights: true,
            albumsShowHighlights: true,
            salesOverlaysEnabled: false,
            showFriendInterestOverlay: false,
            showOnSaleOverlay: false,
            showActiveAuctionsOverlay: false,
            showSaleHistoryOverlay: false,
            showPriceWarning: false,
            showQuestOverlay: false,
            highlightPolicies: [
              {
                id: "test",
                name: "Observation",
                isDefault: true,
                rules: [
                  {
                    id: "r",
                    name: "Match",
                    enabled: true,
                    expression: { version: 1, source },
                  },
                ],
              },
            ],
          },
        });
      }, source);
    await policy('return Card.CopyId == "' + COPY_B + '";');
    const [writer, viewer] = await Promise.all([
      context.newPage(),
      context.newPage(),
    ]);
    const path = "/albums/" + ALBUM_A;
    await Promise.all([
      writer.goto("https://kosmora.io" + path),
      viewer.goto("https://kosmora.io" + path),
    ]);
    await worker.evaluate(async () => {
      for (const tab of await chrome.tabs.query({
        url: "https://kosmora.io/*",
      })) {
        const reply = await chrome.tabs.sendMessage(tab.id!, {
          op: "session",
          requestId: crypto.randomUUID(),
        });
        if (!reply.ok) throw Error("Account verification failed");
      }
    });
    calls.length = 0;
    const fetchGame = (path: string, method = "GET") =>
      writer.evaluate(
        async ({ path, method }) =>
          await (await fetch(path, { method })).json(),
        { path, method },
      );
    const glow = viewer.locator("[data-kosmore-custom-highlight]");
    await viewer.bringToFront();
    await policy("return true;");
    await expect(glow).toHaveCount(1);
    await policy('return Card.CopyId == "' + COPY_B + '";');
    await fetchGame("/api" + path);
    await expect(glow).toHaveCount(0);
    owner = me.handle;
    await fetchGame("/api" + path);
    await expect
      .poll(() =>
        worker.evaluate(async (album) => {
          const db = await new Promise<IDBDatabase>((resolve, reject) => {
            const req = indexedDB.open("kosmore.pricing-collection");
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
          });
          try {
            return await new Promise<string | undefined>((resolve, reject) => {
              const req = db
                .transaction("albums")
                .objectStore("albums")
                .get(["fixtureplayer", album]);
              req.onsuccess = () =>
                resolve(req.result?.["p:"]?.items[0]?.target.copyId);
              req.onerror = () => reject(req.error);
            });
          } finally {
            db.close();
          }
        }, ALBUM_A),
      )
      .toBe(COPY_B);
    await expect(glow).toHaveCount(1);
    await policy("return Card.OwnedCopyCount == 1;");
    await expect(glow).toHaveCount(0);
    await fetchGame("/api/collection/42");
    await expect(glow).toHaveCount(1);
    await writer.evaluate(() => history.pushState({}, "", "/fusion"));
    failed = true;
    await fetchGame("/api/fusion/mass", "POST");
    await expect(glow).toHaveCount(1);
    failed = false;
    await fetchGame("/api/fusion/mass", "POST");
    await expect(glow).toHaveCount(0);
    await policy("return Card.OwnedCopyCount == 2 && Card.Serial == 9;");
    await expect(glow).toHaveCount(1);
    await fetchGame("/api/collection/42");
    await expect(glow).toHaveCount(0);
    await fetchGame("/api/fusion/mass", "POST");
    await policy("return Card.OwnedCopyCount == 1;");
    await expect(glow).toHaveCount(1);
    await fetchGame("/api/fusion", "POST");
    await expect(glow).toHaveCount(0);
    await policy("return Card.OwnedCopyCount >= 1;");
    await expect(glow).toHaveCount(1);
    expect(calls).toEqual([
      "/api" + path,
      "/api" + path,
      "/api/collection/42",
      "/api/fusion/mass",
      "/api/fusion/mass",
      "/api/collection/42",
      "/api/fusion/mass",
      "/api/fusion",
    ]);
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});
