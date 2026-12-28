import { test, expect } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { launchTestBrowser } from "./browser";
import { albums, face, me } from "../fixtures/data";
import { sellManyFixture, singleSellFixture } from "../fixtures/sell-many";
import { serviceRow } from "../fixtures/services";
import { myListing, myListingPage } from "../fixtures/my-listings";

test("uses the unified Services response on a cold cache, then reuses it across tabs", async () => {
  test.slow();
  const profile = await mkdtemp(resolve(tmpdir(), "kosmore-services-"));
  const bundle = resolve(process.env.KOSMORE_TEST_BUNDLE ?? "dist");
  const context = await launchTestBrowser(profile, {
    channel: "chromium",
    headless: true,
    args: [`--disable-extensions-except=${bundle}`, `--load-extension=${bundle}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const extension = new URL(worker.url()).hostname;
    const service = "https://services.example.com/test";
    const paths: string[] = [];
    let gameHandle = me.handle;
    await context.route("https://kosmora.io/**", async (route) => {
      const url = new URL(route.request().url());
      if (!url.pathname.startsWith("/api/")) {
        if (url.pathname.startsWith("/media/")) return route.fulfill({ status: 204 });
        if (url.searchParams.has("scrollGrid"))
          return route.fulfill({
            contentType: "text/html",
            body: `<style>main{display:grid;grid-template-columns:repeat(4,1fr)}article{height:150px}</style><main>${Array.from({ length: 200 }, (_, i) => face(String(1001 + i))).join("")}</main>`,
          });
        const finish = url.searchParams.get("finish");
        const faceClass =
          finish === "shiny" ? "kc-veil" : finish === "fullart" ? "kc-fa" : "kc-rare";
        const sell = url.pathname === "/market/sell";
        const id = url.searchParams.get("card") ?? "42";
        return route.fulfill({
          contentType: "text/html",
          body: sell
            ? singleSellFixture(id)
            : `<main><a href="/card/${id}">${face(id, "Northern Lights", faceClass)}</a></main>`,
        });
      }
      paths.push(url.pathname + url.search);
      if (url.pathname === "/api/me") return route.fulfill({ json: { ...me, handle: gameHandle } });
      if (url.pathname === "/api/albums") return route.fulfill({ json: albums(false) });
      if (url.pathname === "/api/collection" && url.searchParams.has("native")) {
        return route.fulfill({
          json: {
            items: [{ card: { subjectId: "42" } }],
          },
        });
      }
      return route.fulfill({ json: {} });
    });
    const row = serviceRow("42");
    Object.assign(row.details.sales, {
      numberOne: {
        ...row.details.sales.plain,
        lastSale: { ...row.details.sales.plain.lastSale, numberOne: true, price: "9000000000" },
      },
    });
    Object.assign(row.details.history, { numberOne: [] });
    row.myListings.push({
      ...row.myListings[0],
      id: "000000000000000000000043",
      finish: "plain",
      price: "10000000",
      bids: 2,
    });
    Object.assign(row.details.sales.shiny, {
      ...row.details.sales.plain,
      lastSale: {
        price: "12500000",
        at: "2026-11-21T00:00:00Z",
        numberOne: false,
      },
    });
    row.details.auctions.push({
      finish: "shiny",
      price: "1000000",
      bids: 0,
      endsAt: "2099-11-21T00:00:00Z",
    });
    row.details.history.plain.unshift(
      {
        day: "2026-11-17",
        count: 3,
        low: "3000000",
        median: "4000000",
        high: "9000000",
      },
      { day: "2026-11-18", count: 0, low: "0", median: "0", high: "0" },
    );
    row.details.sales.plain.last30Days.count += 3;
    await worker.evaluate(
      async ({ service, row }) => {
        await chrome.storage.local.set({
          "kosmore.settings": {
            schemaVersion: 1,
            collectSaleRateData: false,
            showOnSaleOverlay: false,
            showFriendInterestOverlay: false,
            pinnedAlbumsEnabled: false,
          },
          "kosmore.cardNotes.fixtureplayer.42": {
            schemaVersion: 1,
            text: "Only FixturePlayer can see this note",
          },
        });
        const original = globalThis.fetch;
        const state = {
          value: "",
          blocked: false,
          listingCalls: 0,
          batches: [] as { ids: string[]; includeMyListings: boolean }[],
        };
        Object.assign(globalThis, { servicesFixture: state });
        chrome.permissions.contains = async () => true;
        chrome.identity.launchWebAuthFlow = async () =>
          chrome.identity.getRedirectURL("kosmore-services") + "?code=test&state=" + state.value;
        globalThis.fetch = async (input, init) => {
          if (!String(input).startsWith(service)) return original(input, init);
          const route = String(input).slice(service.length);
          const body = init?.body ? JSON.parse(String(init.body)) : undefined;
          if (route === "/v1/connect/start") {
            if (body.inviteCode !== "fixture-invite")
              return Response.json({ error: "invite_unavailable" }, { status: 400 });
            state.value = body.state;
            return Response.json({
              authorizationUrl: "https://kosmora.io/oauth/authorize",
            });
          }
          if (route === "/v1/connect/exchange")
            return Response.json({
              accessToken: "fixture",
              expiresAtUtc: "2099-11-25T00:00:00Z",
            });
          if (route === "/v1/me")
            return Response.json({
              id: "000000000000000000000001",
              handle: "FixturePlayer",
            });
          if (route.startsWith("/v1/me/listing-history/changes"))
            return Response.json({
              generation: 0,
              erasedAt: 0,
              cursor: 1,
              hasMore: false,
              records: [
                {
                  id: "10000000-0000-4000-8000-000000000001",
                  subjectId: "42",
                  startPrice: "8250000",
                  submittedAt: Date.now() - 1000,
                },
              ],
            });
          if (route === "/v1/me/listings") {
            state.listingCalls++;
            return Response.json({ auctions: row.myListings });
          }
          if (route === "/v1/cards/details") {
            state.batches.push(body);
            if (body.ids.includes("900998")) {
              await new Promise<void>((resolve) =>
                Object.assign(state, { finishReviewRequest: resolve }),
              );
              return Response.json({ cards: [{ id: "900998", status: "notFound" }] });
            }
            if (body.ids.includes("20000"))
              await new Promise<void>((resolve) => Object.assign(state, { releaseHaul: resolve }));
            if (body.ids.includes("502"))
              await new Promise<void>((resolve) => Object.assign(state, { releaseRecap: resolve }));
            if (state.blocked) return new Response(null, { status: 403 });
            const now = Date.now();
            return Response.json({
              myListingsStatus: "fresh",
              cards: body.ids.map((id: string) => ({
                ...row,
                id,
                status: id === "43" ? "notFound" : row.status,
                details: id === "43" ? null : { ...row.details, card: { ...row.details.card, id } },
                fetchedAtUtc: new Date(now).toISOString(),
                freshUntilUtc: new Date(now + 300_000).toISOString(),
                myListings: row.myListings.map((listing) => ({
                  ...listing,
                  card: { id },
                })),
              })),
            });
          }
          throw new Error("Unexpected Services route " + route);
        };
      },
      { service, row },
    );

    const options = await context.newPage();
    await options.goto(`chrome-extension://${extension}/options.html#connected-account`);
    const url = options.getByLabel("KosMore Services API base URL");
    const { defaultBaseUrl } = JSON.parse(
      await readFile(resolve(bundle, "services-config.json"), "utf8"),
    );
    await expect(url).toHaveValue(defaultBaseUrl);
    await expect(url).toHaveAttribute("type", "password");
    await expect(options.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
    const baseDisclosure = options
      .locator("summary")
      .filter({ hasText: "KosMore Services API base URL" });
    const inviteDisclosure = options.locator("summary").filter({ hasText: "Tester invite code" });
    const invite = options.getByLabel("Tester invite code");
    await expect(url).toBeHidden();
    await expect(invite).toBeHidden();
    await baseDisclosure.focus();
    await baseDisclosure.press("Enter");
    await expect(url).toBeVisible();
    await expect(invite).toBeHidden();
    await url.fill(service);
    await url.blur();
    await expect
      .poll(() =>
        options.evaluate(
          async () =>
            (await chrome.runtime.sendMessage({ op: "servicesStatus", requestId: "check-base" }))
              .data.base,
        ),
      )
      .toBe(service);
    await url.fill("");
    await url.blur();
    await expect(url).toHaveValue(defaultBaseUrl);
    await url.fill(service);
    await url.blur();
    await options.evaluate(() => {
      chrome.permissions.request = async () => true;
    });
    await baseDisclosure.click();
    await inviteDisclosure.click();
    await expect(url).toBeHidden();
    await invite.fill("invalid-code");
    await options.getByRole("button", { name: "Connect", exact: true }).click();
    await expect(options.getByText(/This invite is unavailable/)).toBeVisible();
    await invite.fill("fixture-invite");
    await inviteDisclosure.press("Space");
    await expect(invite).toBeHidden();
    await options.getByRole("button", { name: "Connect", exact: true }).click();
    await expect(options.getByText("Linked to FixturePlayer.")).toBeVisible();

    const accountBadge = options.locator("header").locator(".account-badge");
    await expect(accountBadge).toHaveText("Connected to FixturePlayer");
    await expect(accountBadge).toHaveCSS("background-color", "rgb(22, 62, 50)");
    await accountBadge.press("Space");
    await expect(options.locator("#connected-account h2")).toBeInViewport();

    const cards = await context.newPage();
    await cards.goto("https://kosmora.io/collection");
    await cards.evaluate(() =>
      fetch("/api/collection?native=1").then((response) => response.json()),
    );
    await cards.locator('main a[href="/card/42"]').hover();
    await expect(cards.getByText("Last Sale:")).toBeVisible();
    await expect(
      cards.getByRole("dialog").getByText("Last Sale: $6.50", { exact: true }),
    ).toBeVisible();
    await expect(cards.getByRole("dialog").getByText("Listed For: $7.5")).toBeVisible();
    const listedFor = cards.locator(".listed-for .market-badge-label");
    const priceBadge = cards.locator("main .signal-badge.auction .badge-price");
    await expect(listedFor).toHaveText("Listed For: $7.5");
    await expect(priceBadge).toHaveText("$7.5");
    await expect(cards.locator("main .auction svg text")).toHaveText("3");
    await expect(cards.locator("main .auction")).not.toContainText("✓");
    await expect(cards.locator(".listed-for svg text")).toHaveText("3");
    await expect(cards.locator(".listed-for")).not.toContainText("✓");
    const overlaySettings = options.locator("#card-overlays");
    const activeAuctions = overlaySettings.getByLabel("Show active auctions icon on cards", {
      exact: true,
    });
    const bidSwitch = overlaySettings.getByRole("checkbox", {
      name: "Show bid counts",
      exact: true,
    });
    await expect(
      overlaySettings.locator(
        ".settings-subsetting:has(#lowest-listing-price-overlay) + .settings-subsetting #show-auction-bid-counts",
      ),
    ).toBeVisible();
    await activeAuctions.uncheck();
    await expect(bidSwitch).toBeDisabled();
    await activeAuctions.check();
    await expect(bidSwitch).toBeEnabled();
    await bidSwitch.uncheck();
    await expect(listedFor).toHaveText("Listed For: $7.5");
    await expect(priceBadge).toHaveText("$7.5");
    await bidSwitch.check();
    await expect(priceBadge).toHaveText("$7.5");
    const daily = cards.getByRole("table", {
      name: "Daily sale prices by variant in Kosmo",
    });
    await expect(daily.locator("tbody tr")).toHaveCount(2);
    await expect(daily.locator("time").first()).toHaveAttribute("datetime", "2026-11-20");
    await expect(daily.locator("time").last()).toHaveAttribute("datetime", "2026-11-17");
    await expect(daily.locator("tbody tr").last().locator("td")).toHaveText([
      "Standard",
      "3",
      "3",
      "4",
      "9",
    ]);
    const popup = cards.getByRole("dialog");
    await expect(popup.locator(".last-sold .number-one")).toHaveCount(0);
    await expect(cards.locator("main .signal-badge.sale .number-one")).toHaveCount(0);
    const saleRate = popup.locator('[data-stat-id="saleRate"]');
    for (const enabled of [false, true]) {
      await worker.evaluate(async (enabled) => {
        const key = "kosmore.settings";
        const saved = (await chrome.storage.local.get(key))[key] as Record<string, unknown>;
        await chrome.storage.local.set({
          [key]: { ...saved, stats: [{ id: "saleRate", enabled }] },
        });
      }, enabled);
      await expect(saleRate).toHaveCount(enabled ? 1 : 0);
    }
    const point = popup.getByRole("button", {
      name: "17/11 - Sales 3 - Min $3 - Avg $5.333333 - Max $9 - Standard",
      exact: true,
    });
    await point.click();
    await expect(daily.locator("tr[data-selected] button")).toBeFocused();
    await daily.locator("tr[data-daily-row]").first().click();
    await expect(popup.locator("circle[data-selected]")).toBeFocused();
    await expect(popup.locator("circle[data-selected]")).toHaveAttribute(
      "data-daily-point",
      "2026-11-20/plain",
    );
    await popup.getByLabel("Shiny", { exact: true }).uncheck();
    await cards.goto("https://kosmora.io/collection?finish=shiny");
    const tile = cards.locator('main a[href="/card/42"]');
    await tile.hover();
    await expect(popup.getByLabel("Shiny", { exact: true })).not.toBeChecked();
    await expect(popup.locator(".last-sold")).toHaveText("Last Sale: $12.50");
    await expect(popup.locator(".listed-for")).toHaveText("Listed For: $1");
    await expect(tile.locator(".signal-badge.sale .badge-price")).toHaveText("$12.5");
    await expect(tile.locator(".signal-badge.auction .badge-price")).toHaveText("$1");
    const overlay = tile.locator("[data-kosmore-card-overlays]");
    for (const [width, gap] of [
      [200, 2],
      [140, 1.5],
    ]) {
      await overlay.evaluate((host, width) => {
        host.style.width = width + "px";
      }, width);
      for (const kind of ["sale", "auction"]) {
        const badge = overlay.locator(".signal-badge." + kind);
        expect(
          await badge.evaluate(
            (node) =>
              node.querySelector(".badge-price")!.getBoundingClientRect().left -
              node.querySelector("svg")!.getBoundingClientRect().right,
          ),
        ).toBeCloseTo(gap, 1);
      }
    }
    await cards.goto("https://kosmora.io/collection?finish=fullart");
    await tile.hover();
    await expect(popup.getByRole("heading", { name: "Northern Lights" })).toBeVisible();
    await expect(popup.locator(".last-sold")).toHaveText("Last Sale: -");
    await expect(popup.locator(".listed-for")).toHaveText("Listed For: -");
    await expect(popup.locator(".listed-for")).not.toHaveAttribute("href");
    await cards.goto("https://kosmora.io/collection");
    expect(paths).toEqual(["/api/collection?native=1"]);
    expect(await worker.evaluate(() => (globalThis as any).servicesFixture.listingCalls)).toBe(0);
    const sales = await context.newPage();
    await sales.goto("https://kosmora.io/market/sell");
    await expect(sales.getByRole("button", { name: "Verify account" })).toBeVisible();
    expect(paths).toEqual(["/api/collection?native=1"]);
    await expect(
      sales.getByRole("button", { name: /^Last Sale: / }).locator(".number-one"),
    ).toHaveCount(0);
    await sales.getByRole("button", { name: /^Last Sale: / }).click();
    await expect(sales.getByTestId("sell-start")).toHaveValue("6.5");
    const lowestButton = sales.getByRole("button", { name: /^Lowest Listed:/ });
    await expect(lowestButton.locator(".amount")).toHaveText("Lowest Listed: $7.5");
    await expect(lowestButton.locator("svg text")).toHaveText("3");
    await expect(lowestButton).not.toContainText("✓");
    await bidSwitch.uncheck();
    await expect(lowestButton.locator(".amount")).toHaveText("Lowest Listed: $7.5");
    await bidSwitch.check();
    await expect(lowestButton.locator(".amount")).toHaveText("Lowest Listed: $7.5");
    await lowestButton.click();
    await expect(sales.getByTestId("sell-start")).toHaveValue("7.5");
    await sales.getByRole("button", { name: "Verify account" }).click();
    await expect(sales.getByText("My Last Listing:", { exact: false }).first()).toContainText(
      "$8.25",
    );
    const batches = await worker.evaluate(
      () =>
        (
          globalThis as typeof globalThis & {
            servicesFixture: { batches: unknown[] };
          }
        ).servicesFixture.batches,
    );
    expect(batches).toHaveLength(1);
    expect(batches[0]).toEqual({ ids: ["42"], includeMyListings: false });
    // Verification enables the first private read. The public snapshot stays warm.
    await expect
      .poll(() => worker.evaluate(() => (globalThis as any).servicesFixture.listingCalls))
      .toBe(1);
    await expect(lowestButton.locator("svg text")).toHaveText("3");
    await lowestButton.click();
    await expect(sales.getByTestId("sell-start")).toHaveValue("7.5");
    expect(
      paths.filter((path) => /\/api\/(?:collection|cards|auctions|me\/auctions)/.test(path)),
    ).toEqual(["/api/collection?native=1"]);
    await test.step("mass fusion ignores flying cards and fills batches from the completed haul", async () => {
      const fusion = await context.newPage();
      const ids = Array.from({ length: 1000 }, (_, i) => String(20000 + i));
      await fusion.route("**/fusion?mode=many", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: `<style>.fh-grid{display:grid;grid-template-columns:repeat(5,1fr)}.fh-grid article{height:150px}.fh-grid img{width:50px;height:60px}</style>
          <main><div class="mf is-running"><ul class="mf-peek"><li>${face("401")}</li></ul></div>
          <div class="mf-scene"><div class="mf-flight">${face("402")}</div></div></main>`,
        }),
      );
      await fusion.route("**/api/fusion/mass", (route) =>
        route.fulfill({
          json: {
            cards: [...ids, ids[0], "42"].map((subjectId) => ({ subjectId })),
            consumed: Array.from({ length: 2000 }, (_, i) => ({ subjectId: String(30000 + i) })),
          },
        }),
      );
      const requests = (): Promise<string[][]> =>
        worker.evaluate(() =>
          (globalThis as any).servicesFixture.batches
            .slice(1)
            .map((batch: { ids: string[] }) => batch.ids),
        );
      try {
        await fusion.goto("https://kosmora.io/fusion?mode=many");
        await fusion.locator(".mf-flight .kc-article").hover();
        await fusion.evaluate(() =>
          fetch("/api/fusion/mass", { method: "POST" }).then((r) => r.json()),
        );
        await expect
          .poll(() => worker.evaluate(() => !!(globalThis as any).servicesFixture.releaseHaul))
          .toBe(true);
        await fusion.locator("main").evaluate(
          (el, faces) => {
            el.innerHTML =
              '<section data-testid="fusion-haul"><button>See all</button><div class="fh-grid"></div></section>';
            const grid = el.querySelector(".fh-grid")!;
            const preview = faces.slice(0, 12).join("");
            grid.innerHTML = preview;
            el.querySelector("button")!.onclick = () => {
              grid.innerHTML = grid.childElementCount === 12 ? faces.join("") : preview;
            };
          },
          ids.map((id) => face(id).replace("<img ", '<img loading="lazy" ')),
        );
        const haul = fusion.getByTestId("fusion-haul");
        const toggle = haul.getByRole("button", { name: "See all" });
        await toggle.click();
        await expect(haul.locator("article")).toHaveCount(1000);
        await toggle.click();
        await expect(haul.locator("article")).toHaveCount(12);
        expect(await requests()).toHaveLength(1);
        await worker.evaluate(() => (globalThis as any).servicesFixture.releaseHaul());
        await expect(haul.locator(".signal-badge.auction").first()).toBeVisible();
        await expect.poll(async () => (await requests()).length).toBe(10);
        const sent = await requests();
        expect(sent.map((batch) => batch.length)).toEqual(Array(10).fill(100));
        expect(sent.flat().sort()).toEqual([...ids].sort());
        await toggle.click();
        const last = haul.locator("article").last();
        await last.scrollIntoViewIfNeeded();
        await expect(last.locator(".signal-badge.auction")).toBeVisible();
        expect(await requests()).toHaveLength(10);
      } finally {
        await fusion.close();
      }
    });
    await test.step("repeat quick and adjusted market prices on both sale screens", async () => {
      await worker.evaluate(async () => {
        const key = "kosmore.settings";
        const saved = (await chrome.storage.local.get(key))[key] as object;
        await chrome.storage.local.set({
          [key]: {
            ...saved,
            salesQuickPricesEnabled: true,
            salesQuickPrices: [1499],
            salesLastSaleAdjustment: -0.5,
            salesLowestListingAdjustment: -0.25,
          },
        });
      });
      await sales.route("**/market/sell/batch?*", (route) =>
        route.fulfill({ contentType: "text/html", body: sellManyFixture(true) }),
      );
      for (const batch of [false, true]) {
        await sales.goto("https://kosmora.io/market/sell" + (batch ? "/batch?s=42.v,46.f" : ""));
        const listing = sales.locator(batch ? ".bsell-row" : ".sell-form").first();
        const input = listing.getByRole("textbox", { name: /Starting price/ });
        await input.evaluate((el) => {
          el.dataset.edits = "0";
          el.addEventListener("input", () => {
            el.dataset.edits = String(Number(el.dataset.edits) + 1);
          });
        });
        for (const [buttonName, value] of [
          [/^\$1,499$/, "1499"],
          [/^Last Sale:/, batch ? "12" : "6"],
          [/^Lowest Listed:/, batch ? "1" : "7.25"],
        ] as const) {
          await input.fill("149");
          const button = listing.getByRole("button", { name: buttonName });
          await button.click();
          await expect(input).toHaveValue(value);
          const edits = await input.getAttribute("data-edits");
          await button.dblclick();
          await expect(input).toHaveValue(value);
          expect(await input.getAttribute("data-edits")).toBe(edits);
          const model = await input.evaluate(
            (el) =>
              (window as unknown as { priceModel: Record<string, string> }).priceModel[
                el.getAttribute("aria-label")!
              ],
          );
          expect(model).toBe(value);
        }
        if (batch)
          await expect(sales.locator(".bsell-row").nth(1).getByRole("textbox")).toHaveValue(
            "12.00",
          );
      }
    });
    const missingCard = await context.newPage();
    await missingCard.goto("https://kosmora.io/collection?card=43");
    const missingTile = missingCard.locator(".kc-article");
    await missingTile.locator("footer").evaluate((footer) => {
      footer.insertAdjacentHTML("beforeend", '<span class="kc-no1">#1</span>');
    });
    await missingTile.hover();
    const missingPopup = missingCard.getByRole("dialog");
    const market = missingPopup.getByRole("tabpanel", { name: "Market" });
    await expect(market.getByRole("status")).toHaveText("No Market History");
    await expect(market.locator(".note.error:not(:empty)")).toHaveCount(0);
    await expect(missingPopup.locator(".metric-error")).toBeEmpty();
    await expect(missingPopup.locator(".header-prices [aria-disabled=true]")).toHaveCount(2);
    await missingCard.reload();
    await missingTile.hover();
    await expect(missingPopup.locator(".metric-error")).toHaveText("This card is unavailable.");
    await missingCard.close();

    const recap = await context.newPage();
    await recap.route("**/packs/open?recap=1", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<style>@keyframes entrance { from { opacity: .9 } to { opacity: 1 } }
        .ko-grid > li { height: 100vh; animation: entrance 60s both }</style>
        <div class="ko-summary"><ul class="ko-grid"><li>${face("42")}</li><li>${face("502")}</li></ul></div>`,
      }),
    );
    await recap.goto("https://kosmora.io/packs/open?recap=1");
    const star = recap.locator("[data-kosmore-pack-summary-status] .kosmore-star");
    await expect(
      recap.locator(".ko-grid > li").first().locator(".signal-badge.sale"),
    ).toBeVisible();
    await expect(star).toHaveCSS("animation-name", "spin");
    await expect
      .poll(() => worker.evaluate(() => !!(globalThis as any).servicesFixture.releaseRecap))
      .toBe(true);
    await recap.locator(".kc-article").last().hover();
    const recapPopup = recap.getByRole("dialog");
    const last = recapPopup.locator(".last-sold"),
      listed = recapPopup.locator(".listed-for");
    await expect(last).toHaveText("Last Sale: -");
    await expect(listed).toHaveText("Listed For: -");
    await expect(listed).toBeDisabled();
    await expect(listed).not.toHaveAttribute("href");
    await expect(last).toHaveCSS("color", "rgb(177, 173, 184)");
    const layout = () =>
      recapPopup.locator(".header-prices").evaluate((row) => {
        const [sale, listing] = [...row.children].map((badge) => badge.getBoundingClientRect());
        return {
          rowHeight: row.clientHeight,
          sameLine: sale.top === listing.top,
          usedWidth: listing.right - sale.left,
          rowWidth: row.clientWidth,
        };
      });
    const loading = await layout();
    expect(loading.sameLine).toBe(true);
    expect(loading.usedWidth).toBeLessThan(loading.rowWidth);
    await worker.evaluate(() => (globalThis as any).servicesFixture.releaseRecap());
    await expect(last).toContainText("Last Sale: $6.50");
    await expect(listed).toHaveAttribute("href", /\/market\?q=/);
    for (const width of [440, 320]) {
      await recapPopup.evaluate(
        (popup, width) => popup.style.setProperty("--popup-width", width + "px"),
        width,
      );
      const loaded = await layout();
      expect(loaded.sameLine).toBe(true);
      expect(loaded.rowHeight).toBe(loading.rowHeight);
      expect(loaded.usedWidth).toBeGreaterThan(loading.usedWidth);
      expect(loaded.usedWidth).toBeLessThanOrEqual(loaded.rowWidth);
      if (width === 440) expect(loaded.usedWidth).toBeLessThan(loaded.rowWidth);
    }
    await expect(recap.locator(".ko-grid .signal-badge.auction")).toHaveCount(2);
    await expect(star).toHaveCSS("animation-name", "none");
    await expect(star).toHaveCSS("color", "rgb(134, 239, 172)");
    const alignmentError = await star.evaluate((icon) => {
      const label = icon.parentElement!;
      const baseline = document.createElement("span");
      baseline.style.display = "inline-block";
      label.append(baseline);
      const context = document.createElement("canvas").getContext("2d")!;
      context.font = getComputedStyle(label).font;
      const ink = context.measureText("KOSMORE");
      const textCenter =
        baseline.getBoundingClientRect().bottom +
        (ink.actualBoundingBoxDescent - ink.actualBoundingBoxAscent) / 2;
      baseline.remove();
      const box = icon.getBoundingClientRect();
      return Math.abs(box.top + box.height / 2 - textCenter);
    });
    expect(alignmentError).toBeLessThanOrEqual(1);
    expect(
      await recap
        .locator(".ko-grid > li")
        .last()
        .evaluate((el) =>
          el.getAnimations().some((animation) => animation.playState === "running"),
        ),
    ).toBe(true);
    await recap.close();

    const gameAccountPage = await context.newPage();
    await gameAccountPage.goto("https://kosmora.io/account");
    await cards.bringToFront();
    await cards.locator('main a[href="/card/42"]').hover();
    await cards.getByRole("tab", { name: "Notes" }).click();
    await expect(cards.getByLabel("Card notes")).toHaveValue(
      "Only FixturePlayer can see this note",
    );
    gameHandle = "OtherPlayer";
    await gameAccountPage.evaluate(() => fetch("/api/me").then((r) => r.json()));
    await expect(cards.getByLabel("Card notes")).toHaveCount(0);
    await cards.locator('main a[href="/card/42"]').hover();
    await expect(
      cards.getByRole("dialog").getByText("Last Sale: $6.50", { exact: true }),
    ).toBeVisible();
    await cards.getByRole("tab", { name: "Notes" }).click();
    await expect(cards.getByLabel("Card notes")).toHaveValue("");
    await cards.getByRole("tab", { name: "My listing history" }).click();
    await expect(cards.getByText(/No saved or open single-card listings/)).toBeVisible();
    await expect(cards.getByText("$8.25", { exact: true })).toHaveCount(0);
    await expect(cards.getByRole("button", { name: "Sell card" })).toBeDisabled();
    await worker.evaluate(() => {
      (globalThis as any).servicesFixture.blocked = true;
    });
    await cards.goto("https://kosmora.io/collection?card=77");
    await cards.locator('main a[href="/card/77"]').hover();
    await expect(options.getByRole("button", { name: "Retry access" })).toBeVisible();
    const blockedCalls = await worker.evaluate(
      () => (globalThis as any).servicesFixture.batches.length,
    );
    await expect(accountBadge).toHaveText("Connect Account");
    const accountLink = options.getByRole("link", { name: "Connected Account", exact: true });
    const accountPanel = options.locator("#connected-account");
    await expect(accountPanel).toHaveCSS("animation-name", "connection-border-pulse");
    for (const control of [accountBadge, accountLink])
      await expect(control).toHaveCSS("animation-name", "connection-pulse");
    await cards.goto("https://kosmora.io/collection?card=78");
    await cards.locator('main a[href="/card/78"]').hover();
    await expect(cards.getByText(/Services access is blocked/).first()).toBeVisible();
    expect(await worker.evaluate(() => (globalThis as any).servicesFixture.batches.length)).toBe(
      blockedCalls,
    );
    await worker.evaluate(() => {
      (globalThis as any).servicesFixture.blocked = false;
    });
    await options.getByRole("button", { name: "Retry access" }).click();
    await expect(options.getByText("Linked to FixturePlayer.")).toBeVisible();
    await expect(accountBadge).toHaveText("Connected to FixturePlayer");
    for (const control of [accountBadge, accountLink, accountPanel])
      await expect(control).toHaveCSS("animation-name", "none");

    await worker.evaluate(async () => {
      const key = "kosmore.settings";
      const saved = await chrome.storage.local.get(key);
      await chrome.storage.local.set({
        [key]: { ...(saved[key] as object), showOnSaleOverlay: true },
      });
    });
    gameHandle = me.handle;
    const grid = await context.newPage();
    await grid.goto("https://kosmora.io/collection?scrollGrid=1");
    const tiles = grid.locator("main article");
    const first = tiles.first().locator(".signal-badge.auction");
    await expect(first).toBeVisible();
    const originalBadge = await first.elementHandle();
    for (const index of [50, 100, 150, 199, 100, 50, 0]) {
      const tile = tiles.nth(index);
      await tile.scrollIntoViewIfNeeded();
      await expect(tile.locator(".signal-badge.auction")).toBeVisible();
    }
    expect(await first.evaluate((badge, original) => badge === original, originalBadge)).toBe(true);
    const gridBatches: string[][] = await worker.evaluate(() =>
      (globalThis as any).servicesFixture.batches
        .map((batch: { ids: string[] }) => batch.ids)
        .filter((ids: string[]) => ids.some((id) => Number(id) >= 1001 && Number(id) <= 1200)),
    );
    const browsed = gridBatches.flat();
    expect(gridBatches.every((ids) => ids.length <= 100)).toBe(true);
    expect(new Set(browsed).size).toBe(browsed.length);
    console.log(
      "200-card scroll grid batches",
      gridBatches.map((ids) => ids.length),
    );
    expect(new Set(browsed).size).toBe(200);
    expect(gridBatches.some((ids) => ids.length === 100)).toBe(true);
    expect(gridBatches.length).toBeLessThanOrEqual(3);
    for (const id of ["1001", "1051", "1101", "1151", "1200"]) expect(browsed).toContain(id);
    const totals = () =>
      worker.evaluate(() => {
        const fixture = (globalThis as any).servicesFixture;
        return [fixture.batches.length, fixture.listingCalls];
      });
    const warm = await totals();
    await grid.reload();
    await expect(first).toBeVisible();
    await tiles.last().scrollIntoViewIfNeeded();
    await expect(tiles.last().locator(".signal-badge.auction")).toBeVisible();
    expect(await totals()).toEqual(warm);

    // A price update from another tab must still reach this grid while its
    // adjacent card keeps the same clickable badge.
    await tiles.first().scrollIntoViewIfNeeded();
    const neighbor = await first.elementHandle();
    const updated = tiles.nth(1).locator(".signal-badge.auction .badge-price");
    await expect(updated).toHaveText("$7.5");
    await worker.evaluate(async (base) => {
      const id = "1002";
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open("kosmore.services");
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction("cards", "readwrite");
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
          const store = tx.objectStore("cards");
          const get = store.get(JSON.stringify([base, id]));
          get.onsuccess = () => {
            const row = get.result;
            row.card.auctions[0].price = "1234000000";
            row.card.auctions[0].bids = 1;
            store.put(row);
          };
        });
      } finally {
        db.close();
      }
      const [tab] = await chrome.tabs.query({
        url: "https://kosmora.io/collection?scrollGrid=1",
      });
      await chrome.tabs.sendMessage(tab.id!, {
        op: "servicesCardsChanged",
        ids: [id],
      });
    }, service);
    await expect(updated).toHaveText("$1,234");
    expect(await first.evaluate((badge, original) => badge === original, neighbor)).toBe(true);
    expect(await totals()).toEqual(warm);

    await test.step("finish-specific bids, visible-only pulse, and warm-cache scrolling", async () => {
      // Publish a new private snapshot while keeping the public minimum unchanged.
      const publishListings = async (
        bids: number | undefined,
        price: string,
        addCompetitor = false,
      ) =>
        worker.evaluate(
          async ({ service, bids, price, addCompetitor }) => {
            const db = await new Promise<IDBDatabase>((resolve, reject) => {
              const open = indexedDB.open("kosmore.services");
              open.onsuccess = () => resolve(open.result);
              open.onerror = () => reject(open.error);
            });
            const ids = Array.from({ length: 200 }, (_, n) => String(n + 1001));
            try {
              const now = Date.now();
              await new Promise<void>((resolve, reject) => {
                const tx = db.transaction(["cards", "listings"], "readwrite");
                tx.oncomplete = () => resolve();
                tx.onabort = () => reject(tx.error);
                if (addCompetitor) {
                  const cards = tx.objectStore("cards");
                  const read = cards.get(JSON.stringify([service, "1001"]));
                  read.onsuccess = () => {
                    const card = read.result;
                    card.card.auctions.push({
                      finish: "plain",
                      price: "8500000",
                      bids: 4,
                      endsAt: "2099-11-22T00:00:00Z",
                    });
                    cards.put(card);
                  };
                }
                tx.objectStore("listings").put({
                  key: JSON.stringify([service, "000000000000000000000001", "all"]),
                  startedAt: now,
                  fetchedAt: now,
                  freshUntil: now + 300000,
                  listings: ids.map((subjectId) => ({
                    subjectId,
                    id: subjectId.padStart(24, "0"),
                    finish: "plain",
                    startPrice: price,
                    price,
                    bids,
                    endsAt: "2099-11-21T00:00:00Z",
                  })),
                });
              });
            } finally {
              db.close();
            }
            for (const tab of await chrome.tabs.query({ url: "https://kosmora.io/*" }))
              if (tab.id)
                for (let start = 0; start < ids.length; start += 100)
                  await chrome.tabs
                    .sendMessage(
                      tab.id,
                      { op: "servicesCardsChanged", ids: ids.slice(start, start + 100) },
                      { frameId: 0 },
                    )
                    .catch(() => {});
          },
          { service, bids, price, addCompetitor },
        );
      const switches = async (
        green: boolean,
        red = green,
        steadyGreen = false,
        steadyRed = false,
      ) =>
        worker.evaluate(
          async ({ green, red, steadyGreen, steadyRed }) => {
            const key = "kosmore.settings",
              saved = await chrome.storage.local.get(key);
            await chrome.storage.local.set({
              [key]: {
                ...(saved[key] as object),
                highlightLowestListings: green,
                warnUndercutListings: red,
                disableLowestListingPulse: steadyGreen,
                disableUndercutPulse: steadyRed,
              },
            });
          },
          { green, red, steadyGreen, steadyRed },
        );
      await publishListings(0, "7500000");
      await switches(true);
      const label = tiles.first().locator(".on-sale");
      await expect(first).toHaveAttribute("data-sole-own-listing", "");
      await expect(first).toHaveCSS("border-top-color", "rgb(87, 237, 140)");
      await expect(label).toHaveAttribute("data-state", "lowest");
      await expect(label).toHaveAttribute("data-pulse", "");
      await switches(true, true, true);
      await expect(label).not.toHaveAttribute("data-pulse", "");
      await expect(label).toHaveAttribute("data-state", "lowest");
      await switches(true, true, false, true);
      await expect(label).toHaveAttribute("data-pulse", "");
      await grid.emulateMedia({ reducedMotion: "reduce" });
      expect(await label.evaluate((el) => getComputedStyle(el, "::after").animationName)).toBe(
        "none",
      );
      await grid.emulateMedia({ reducedMotion: "no-preference" });
      await tiles.last().scrollIntoViewIfNeeded();
      await expect(label).not.toHaveAttribute("data-pulse", "");
      await tiles.first().scrollIntoViewIfNeeded();
      await publishListings(0, "10000000");
      await expect(label).toHaveAttribute("data-state", "undercut");
      await expect(first).not.toHaveAttribute("data-sole-own-listing");
      await expect(label).not.toHaveAttribute("data-pulse", "");
      await switches(true, true, true, false);
      await expect(label).toHaveAttribute("data-pulse", "");
      await switches(true, false);
      await expect(label).not.toHaveAttribute("data-state");
      await switches(false, true);
      await expect(label).toHaveAttribute("data-state", "undercut");
      await publishListings(2, "10000000");
      await expect(label).not.toHaveAttribute("data-state");
      await switches(true);
      await expect(label).toHaveText("2For Sale");
      await expect(label).toHaveAttribute("aria-label", /2 bids/);
      await label.screenshot({ path: "test-results/screenshots/personal-bid-badge.png" });
      await expect(label).not.toHaveAttribute("data-pulse", "");
      await expect(first.locator("svg text")).toHaveText("3");
      await publishListings(12, "7500000");
      await expect(first.locator("svg text")).toHaveText("9+");
      await expect(first).toHaveAttribute("aria-label", /12 bids/);
      const iconOnly = async (hidePrice: boolean) =>
        worker.evaluate(async (hide) => {
          const key = "kosmore.settings",
            saved = await chrome.storage.local.get(key);
          await chrome.storage.local.set({
            [key]: { ...(saved[key] as object), showLowestListingPriceOverlay: !hide },
          });
        }, hidePrice);
      await iconOnly(true);
      await expect(first.locator(".badge-price")).toHaveCount(0);
      await expect(first.locator("svg text")).toHaveText("9+");
      const geometry = await first.locator("svg text").evaluate((node) => {
        const box = (node as SVGTextElement).getBBox();
        return { left: box.x, right: box.x + box.width, top: box.y, bottom: box.y + box.height };
      });
      expect(Math.abs((geometry.left + geometry.right) / 2 - 12)).toBeLessThan(0.75);
      expect(Math.abs((geometry.top + geometry.bottom) / 2 - 12)).toBeLessThan(0.75);
      expect(geometry.left).toBeGreaterThan(3);
      expect(geometry.top).toBeGreaterThan(3);
      await first.screenshot({ path: "test-results/screenshots/smallest-card-bid-badge.png" });
      await iconOnly(false);
      await tiles.first().hover();
      await expect(grid.locator(".listed-for svg text")).toHaveText("9+");
      const album = await context.newPage();
      await album.goto("https://kosmora.io/albums/fixture?card=1001");
      const albumBadge = album.locator(
        "main [data-kosmore-card-overlays] .on-sale[data-state=bid]",
      );
      await expect(albumBadge).toHaveText("9+For Sale");
      await expect(albumBadge.locator("svg")).toHaveCSS("width", "24px");
      await expect(albumBadge.locator("svg")).toHaveCSS("height", "24px");
      await expect(label.locator("svg")).toHaveCSS("width", "16px");
      const nativeRow = (n: number, bids: number) =>
        myListing(n, "1001", {
          group: "selling",
          state: "open",
          bids,
          startPrice: "7500000",
          endsAt: "2099-11-21T00:00:00Z",
        });
      const winning = nativeRow(32, 12);
      await album.route("**/api/me/auctions?**", (route) =>
        route.fulfill({
          json: myListingPage([nativeRow(31, 2), winning]),
        }),
      );
      await album.locator("main [data-kosmore-card-overlays] .on-sale").click();
      await expect(album).toHaveURL("https://kosmora.io/market/" + winning.id);
      await album.close();
      const sell = await context.newPage();
      await sell.goto("https://kosmora.io/market/sell?card=1001");
      const button = sell.getByRole("button", { name: /^Lowest Listed:/ });
      // The normal game supplies its identity at startup on the sell screen.
      await sell.evaluate(() => fetch("/api/me").then((r) => r.json()));
      await expect(button).toBeVisible();
      await expect(button.locator("svg text")).toHaveText("9+");
      await button.click();
      // The preceding sell-settings test configured a -0.25 adjustment.
      await expect(sell.getByTestId("sell-start")).toHaveValue("7.25");
      for (const bids of [1, 9, 10, 0, undefined]) {
        await publishListings(bids, "7500000");
        await tiles.first().hover();
        for (const badge of [first, grid.locator(".listed-for"), button]) {
          if (bids) {
            await expect(badge.locator("svg text")).toHaveText(bids > 9 ? "9+" : String(bids));
            await expect(badge).toHaveAttribute("title", new RegExp(bids + " bid"));
          } else {
            await expect(badge.locator("svg text")).toHaveCount(0);
            await expect(badge).not.toHaveAttribute("title", /\d+ bids?/);
          }
        }
      }
      await publishListings(2, "7500000", true);
      await expect(label).toHaveText("2For Sale");
      await expect(first.locator(".badge-price")).toHaveText("$8.5");
      await expect(first.locator("svg text")).toHaveText("4");
      await expect(grid.locator(".listed-for .market-badge-label")).toHaveText("Listed For: $8.5");
      await expect(button.locator(".amount")).toHaveText("Lowest Listed: $8.5");
      for (const badge of [first, grid.locator(".listed-for"), button])
        await expect(badge).not.toHaveAttribute("data-sole-own-listing");
      await expect(button.locator("svg text")).toHaveText("4");
      await button.click();
      await expect(sell.getByTestId("sell-start")).toHaveValue("8.25");
      await sell.close();
      await grid.bringToFront();
      await grid.mouse.move(0, 0);
      await publishListings(0, "7500000");
      // The earlier jumps skipped parts of the grid. Visit those rows before
      // measuring the two warm-cache passes through all 200 cards.
      for (let i = 0; i < 200; i += 8) {
        await tiles.nth(i).scrollIntoViewIfNeeded();
        await expect(tiles.nth(i).locator(".signal-badge.auction")).toBeVisible();
      }
      const fullyWarm = await totals();
      const sample = () =>
        grid.evaluate(async () => {
          const times: number[] = [];
          let previous = await new Promise<number>(requestAnimationFrame);
          for (let i = 0; i < 90; i++) {
            window.scrollTo(
              0,
              Math.round(((document.documentElement.scrollHeight - innerHeight) * i) / 89),
            );
            const next = await new Promise<number>(requestAnimationFrame);
            times.push(next - previous);
            previous = next;
          }
          times.sort((a, b) => a - b);
          return { medianMs: times[45], p95Ms: times[85] };
        });
      for (const enabled of [false, true]) {
        await switches(enabled);
        await tiles.first().scrollIntoViewIfNeeded();
        if (enabled) await expect(label).toHaveAttribute("data-state", "lowest");
        else await expect(label).not.toHaveAttribute("data-state");
        console.log("200-card scroll, highlights " + (enabled ? "on" : "off"), await sample());
      }
      expect(await totals()).toEqual(fullyWarm);
    });
    await test.step("What Goes keeps cached finishes selectable while an uncached card is pending", async () => {
      await worker.evaluate(async () => {
        const key = "kosmore.settings",
          saved = await chrome.storage.local.get(key);
        await chrome.storage.local.set({
          [key]: {
            ...(saved[key] as object),
            showPriceWarning: true,
            cardOverlaysEnabled: true,
            fusionSettingsEnabled: true,
            fusionShowPriceWarning: true,
            fusionWarningThreshold: 10,
            useMedianOverlayPrice: false,
            showLastSalePriceOverlay: true,
            showSaleHistoryOverlay: true,
            showOnSaleOverlay: false,
            showActiveAuctionsOverlay: false,
            showFriendInterestOverlay: false,
            showQuestOverlay: false,
          },
        });
      });
      const review = await context.newPage();
      const url = "https://kosmora.io/fusion?reviewPrep=1";
      const tile = (id: string, finish = "kc-rare") => `<li class="pick">${face(id, "Card", finish)}
        <button class="pick-hit" onclick="this.setAttribute('aria-pressed','true')">Keep</button></li>`;
      await review.route(url, (route) =>
        route.fulfill({
          contentType: "text/html",
          body: `
        <style>ul{display:flex;gap:24px}.pick{position:relative;width:140px;height:180px}
        .pick img{width:70px}.pick-hit{position:absolute;inset:0;width:100%;opacity:0}</style>
        <button id="opener" onclick="document.querySelector('dialog').showModal()">See them all and keep some</button>
        <dialog><h2>What Goes</h2><button onclick="this.closest('dialog').close()">Done</button>
        <ul data-testid="mf-list">${tile("900998")}${tile("1001")}${tile("1001", "kc-veil")}</ul></dialog>`,
        }),
      );
      await review.route("**/api/fusion/cards*", (route) =>
        route.fulfill({
          json: {
            items: ["900998", "1001", "1001"].map((subjectId) => ({ subjectId })),
          },
        }),
      );
      await review.goto(url);
      await review.evaluate(() => fetch("/api/fusion/cards").then((r) => r.json()));
      const star = review.getByRole("status", { name: "Preparing What Goes cards." });
      const opener = review.locator("#opener");
      await expect(review.locator("#opener + [data-kosmore-review-status]")).toBeVisible();
      await expect(star.locator(".kosmore-star")).toHaveCSS("animation-name", "spin");
      await review.emulateMedia({ reducedMotion: "reduce" });
      await expect(star.locator(".kosmore-star")).toHaveCSS("animation-name", "none");
      await opener.click();
      await expect(review.locator("h2 > [data-kosmore-review-status]")).toBeVisible();
      await expect(star).toHaveCount(1);
      const tiles = review.locator("dialog li");
      await expect(tiles.nth(1).locator(".sale .badge-price")).toHaveText("$6.5");
      await expect(tiles.nth(2).locator(".sale .badge-price")).toHaveText("$12.5");
      await expect(tiles.nth(2).locator("article")).toHaveAttribute(
        "data-kosmore-fusion-price-warning",
        "",
      );
      await expect(tiles.nth(1).locator("article")).not.toHaveAttribute(
        "data-kosmore-fusion-price-warning",
      );
      await tiles.nth(2).getByRole("button", { name: "Keep" }).click();
      await expect(tiles.nth(2).locator(".pick-hit")).toHaveAttribute("aria-pressed", "true");
      await expect(review.locator("#kosmore-root")).toHaveCount(0);
      await review.locator("h2").evaluate((node) => node.remove());
      await expect(review.locator("[data-kosmore-review-status] + ul")).toBeVisible();
      await review.getByText("Done").click();
      await expect(review.locator("#opener + [data-kosmore-review-status]")).toBeVisible();
      await expect
        .poll(() =>
          worker.evaluate(() => !!(globalThis as any).servicesFixture.finishReviewRequest),
        )
        .toBe(true);
      await worker.evaluate(() => (globalThis as any).servicesFixture.finishReviewRequest());
      await expect(star).toHaveCount(0);
      await tiles.first().evaluate((node) => node.remove());
      const mounted = await review.evaluateHandle(() => {
        let count = 0;
        new MutationObserver((records) => {
          for (const r of records)
            for (const node of r.addedNodes)
              if (node instanceof Element && node.matches("[data-kosmore-review-status]")) count++;
        }).observe(document.body, { childList: true, subtree: true });
        return () => count;
      });
      await opener.click();
      await expect(tiles.last().locator(".sale .badge-price")).toHaveText("$12.5");
      await review.waitForTimeout(250);
      expect(await mounted.evaluate((read) => read())).toBe(0);
      await review.close();
    });
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});
