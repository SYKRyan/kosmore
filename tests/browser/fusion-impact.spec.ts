import { FAMILY_IMPACT_AVAILABLE } from "../../src/shared/feature-availability";
import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { launchTestBrowser } from "./browser";
import { vortexFixture } from "../fixtures/vortex";
import { singleSellFixture } from "../fixtures/sell-many";
import { auction } from "../fixtures/auctions";
import { myListing, myListingPage } from "../fixtures/my-listings";
import {
  FUSION_FAMILIES,
  familyMilestones,
  fusionFixture,
  fusionGrid,
  fusionMembership,
  fusionRecipes,
  myFamilies,
} from "../fixtures/fusion";
import { ALBUM_A, ALBUM_B, COPY_A, COPY_B, card, me, prices } from "../fixtures/data";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();

test("Vortex family impact: marks stakes and picker cards, preserves native picks and saves its independent setting", async () => {
  test.skip(!FAMILY_IMPACT_AVAILABLE, "Family Impact is currently unavailable.");
  let copies = 2;
  await fx.pulsarSettings({
    enabled: false,
    showFusionFamilyOverlay: false,
    showTradeFamilyOverlay: false,
    disableHoverTooltipInPulsar: true,
    disableCardOverlaysInPulsar: true,
  });
  await fx.page.route("https://kosmora.io/vortex", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: vortexFixture(),
    }),
  );
  await fx.page.route("https://kosmora.io/api/families", (route) =>
    route.fulfill({ json: familyMilestones }),
  );
  await fx.page.route("https://kosmora.io/api/me/families*", (route) =>
    route.fulfill({ json: myFamilies }),
  );
  await fx.page.route("https://kosmora.io/api/collection/30*", (route) => {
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
    fx.page.locator(`[data-testid="vx-stake-card"][data-subject="${id}"]`);
  const badge = (id: string) => tile(id).locator(".verdict");
  const options = await fx.context.newPage();
  try {
    await fx.page.goto("https://kosmora.io/vortex");
    await expect(badge("304")).toHaveText("✓ Safe");
    await expect(badge("304")).toHaveAttribute("aria-label", /you keep another copy/);
    await expect(badge("307")).toHaveText("⚠ LosesMAMA AwardsI");
    await expect(badge("307")).toHaveAttribute(
      "aria-label",
      "Not safe: losing this card in the Vortex drops MAMA Awards from tier I to no tier.",
    );
    await expect(badge("305")).toHaveText("✓ Safe");
    await expect(
      fx.page.locator('[data-testid="vx-choices"] [data-kosmore-fusion-family]'),
    ).toHaveCount(0);
    const box = (await badge("307").boundingBox())!;
    await fx.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(tile("307")).toHaveAttribute("aria-checked", "true");
    await mkdir("test-results/screenshots", { recursive: true });
    await fx.page.screenshot({
      path: "test-results/screenshots/vortex-family-impact.png",
    });
    await fx.page.setViewportSize({ width: 390, height: 900 });
    await fx.page.getByTestId("vx-more").click();
    const picker = fx.page.getByTestId("vx-picker-grid");
    const pickerBadge = picker.locator('[data-subject="307"] .verdict');
    await pickerBadge.scrollIntoViewIfNeeded();
    await expect(pickerBadge).toHaveText("⚠ LosesMAMA AwardsI");
    const art = (await picker.locator('[data-subject="307"] .kc-window').boundingBox())!;
    const bounds = (await pickerBadge.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(art.x);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(art.x + art.width);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(art.y + art.height);
    await fx.page.screenshot({
      path: "test-results/screenshots/vortex-family-picker-390.png",
    });
    await fx.page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await expect(fx.page.locator("body")).toHaveAttribute("data-picked", "307");

    // The native lobby refresh after a spin invalidates cached ownership and counts.
    await fx.page.route("https://kosmora.io/api/vortex/lobby", (route) =>
      route.fulfill({ json: {} }),
    );
    copies = 1;
    await fx.page.evaluate(async () => {
      await fetch("/api/vortex/lobby");
    });
    await expect(fx.page.locator("[data-kosmore-fusion-family]")).toHaveCount(0);
    await tile("304").scrollIntoViewIfNeeded();
    await expect(badge("304")).toHaveText("⚠ LosesParrotsI", {
      timeout: 20_000,
    });

    await options.goto(`chrome-extension://${fx.extensionId}/options.html#family-impact-overlay`);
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
    await expect(fx.page.locator("[data-kosmore-fusion-family]")).toHaveCount(0);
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
    expect(await options.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await group
      .getByRole("switch", {
        name: "Enable family impact overlays",
        exact: true,
      })
      .uncheck();
    await expect(fx.page.locator("[data-kosmore-fusion-family]")).toHaveCount(0);
    expect(fx.writeRequests).toBe(0);
  } finally {
    await options.close();
    await fx.page.setViewportSize({ width: 1440, height: 1000 });
    for (const url of [
      "https://kosmora.io/vortex",
      "https://kosmora.io/api/families",
      "https://kosmora.io/api/me/families*",
      "https://kosmora.io/api/collection/30*",
      "https://kosmora.io/api/vortex/lobby",
    ])
      await fx.page.unroute(url);
  }
});

test("fusion family impact: marks tiles safe or not from the page's own reads, follows the tray, never blocks picks, and fits narrow cards", async () => {
  test.skip(!FAMILY_IMPACT_AVAILABLE, "Family Impact is currently unavailable.");
  const familyReads: string[][] = [];
  await fx.page.route("https://kosmora.io/fusion", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: fusionFixture(),
    }),
  );
  await fx.page.route("https://kosmora.io/api/fusion/cards*", (route) =>
    route.fulfill({ json: fusionGrid }),
  );
  await fx.page.route("https://kosmora.io/api/fusion", (route) =>
    route.fulfill({ json: fusionRecipes }),
  );
  await fx.page.route("https://kosmora.io/api/families", (route) =>
    route.fulfill({ json: familyMilestones }),
  );
  let cardReads = 0;
  await fx.page.route("https://kosmora.io/api/collection/30*", (route) => {
    cardReads++;
    const id = new URL(route.request().url()).pathname.split("/").at(-1)!;
    return route.fulfill({
      json: { ...card(id), families: fusionMembership[id] },
    });
  });
  await fx.page.route("https://kosmora.io/api/me/families*", (route) => {
    const ids = new URL(route.request().url()).searchParams.get("ids")?.split(",") ?? [];
    familyReads.push(ids);
    const families = myFamilies.families.filter((row) => ids.includes(row.id));
    return route.fulfill({ json: { families, total: families.length } });
  });
  const tile = (id: string) => fx.page.locator(`.grid .pick[data-id="${id}"]`);
  const badge = (id: string) =>
    tile(id).locator(".kc-article [data-kosmore-fusion-family] .verdict");
  try {
    await fx.page.goto("https://kosmora.io/fusion");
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
    expect(familyReads.flat().sort()).toEqual(myFamilies.families.map((row) => row.id).sort());
    expect(cardReads).toBeLessThanOrEqual(7); // once per card at most
    expect(fx.writeRequests).toBe(0);

    // Clicking right on a badge still picks the card underneath.
    const at = (await badge("301").boundingBox())!;
    await fx.page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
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
    expect(fx.writeRequests).toBe(0);

    // Narrow cards: the badge stays inside the card, leaves the bottom-right
    // badge slots clear, and shortens a long family name.
    // The long family exactly at 25: its card drops tier IV.
    await fx.page.unroute("https://kosmora.io/api/me/families*");
    await fx.page.route("https://kosmora.io/api/me/families*", (route) =>
      route.fulfill({
        json: {
          ...myFamilies,
          families: myFamilies.families.map((f) =>
            f.id === "sports.long" ? { ...f, collected: 25 } : f,
          ),
        },
      }),
    );
    await fx.page.setViewportSize({ width: 420, height: 1000 });
    await fx.page.reload();
    await tile("306").waitFor();
    await fx.page.evaluate(() => {
      const g = document.querySelector(".grid") as HTMLElement;
      g.style.gridTemplateColumns = "repeat(2, 144px)";
    });
    // Badges appear as cards come into view.
    await tile("306").scrollIntoViewIfNeeded();
    await expect(badge("306")).toHaveText(`⚠ Loses${FUSION_FAMILIES.long.name}IV`);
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
    await fx.worker.evaluate(async () => {
      const saved = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as object;
      await chrome.storage.local.set({
        "kosmore.settings": { ...saved, enabled: false },
      });
    });
    await expect(badge("306")).toBeVisible();

    // The setting turns it off without a reload.
    await fx.worker.evaluate(async () => {
      const saved = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as object;
      await chrome.storage.local.set({
        "kosmore.settings": { ...saved, showFusionFamilyOverlay: false },
      });
    });
    await expect(fx.page.locator("[data-kosmore-fusion-family]")).toHaveCount(0);
  } finally {
    await fx.page.setViewportSize({ width: 1440, height: 1000 });
    for (const url of [
      "https://kosmora.io/fusion",
      "https://kosmora.io/api/fusion/cards*",
      "https://kosmora.io/api/fusion",
      "https://kosmora.io/api/families",
      "https://kosmora.io/api/me/families*",
      "https://kosmora.io/api/collection/30*",
    ])
      await fx.page.unroute(url);
  }
});

test("persisted settings and listing prices survive a browser restart", async () => {
  const id = myListing(5000).id;
  await fx.page.route("https://kosmora.io/api/auctions", (route) =>
    route.fulfill({ json: { auctionId: id } }),
  );
  await fx.page.route("**/api/auctions/" + id, (route) =>
    route.fulfill({ json: { auction: myListing(5000) } }),
  );
  await fx.page.goto("https://kosmora.io/market/sell?subject=42");
  // A sale receipt is private. Establish its owner before the game submits it.
  await fx.verifyGameAccount(fx.page);
  await fx.page.evaluate(async (instanceId) => {
    await fetch("/api/collection/42").then((response) => response.json());
    await fetch("/api/auctions", {
      method: "POST",
      body: JSON.stringify({ instanceId, startPrice: "17000000" }),
    }).then((response) => response.json());
  }, COPY_A);
  await expect(fx.page.locator(".price-badge.history")).toContainText("$17");
  await fx.worker.evaluate(async () => {
    await chrome.storage.local.set({ "kosmore.marketFinishes": ["veil"] });
    await chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "Remember after restart",
        families: ["Fish"],
      },
    });
  });
  await fx.context.close();
  fx.context = await launchTestBrowser(fx.profile, {
    channel: "chromium",
    headless: true,
    args: [`--disable-extensions-except=${fx.bundle}`, `--load-extension=${fx.bundle}`],
  });
  fx.worker = fx.context.serviceWorkers()[0] ?? (await fx.context.waitForEvent("serviceworker"));
  let personalReads = 0;
  await fx.context.route("https://kosmora.io/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me") return route.fulfill({ json: me });
    if (path === "/api/me/auctions") {
      personalReads++;
      return route.fulfill({ json: myListingPage() });
    }
    if (path.startsWith("/api/")) return route.fulfill({ json: {} });
    if (path.startsWith("/media/"))
      return route.fulfill({ contentType: "image/svg+xml", body: fx.artwork });
    return route.fulfill({
      contentType: "text/html",
      body: singleSellFixture(),
    });
  });
  fx.page = await fx.context.newPage();
  await fx.page.goto("https://kosmora.io/market/sell?subject=42");
  await fx.page.getByRole("button", { name: "Verify account" }).click();
  await expect(fx.page.locator(".price-badge.history")).toContainText("$17");
  expect(personalReads).toBe(0);
  const pins = await fx.worker.evaluate(
    async () =>
      (
        (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"] as {
          pinnedAlbums: Record<string, string[]>;
        }
      ).pinnedAlbums.fixtureplayer,
  );
  expect(pins).toEqual([ALBUM_A, ALBUM_B]);
  expect(
    await fx.worker.evaluate(
      async () =>
        (await chrome.storage.local.get("kosmore.marketFinishes"))["kosmore.marketFinishes"],
    ),
  ).toEqual(["veil"]);
  expect(
    await fx.worker.evaluate(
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
  await fx.pulsarSettings({
    showSalesMyLastListing: !baseline,
    showSalesLowestListing: false,
    showSalesLastSale: false,
  });
  await fx.page.route("**/api/me/auctions?**", async (route) => {
    const limit = Number(new URL(route.request().url()).searchParams.get("unsold"));
    const response = myListingPage([...recent, last].slice(0, limit));
    response.groups.unsold = 800;
    const body = JSON.stringify(response);
    requests++;
    bytes += Buffer.byteLength(body);
    await new Promise((done) => setTimeout(done, 70));
    await route.fulfill({ body, contentType: "application/json" });
  });
  await fx.page.route("https://kosmora.io/api/auctions", (route) =>
    route.fulfill({ json: { auctionId: last.id } }),
  );
  await fx.page.route("**/api/collection/42", (route) => route.fulfill({ json: card("42") }));
  await fx.page.route("**/api/auctions/" + last.id, (route) =>
    route.fulfill({ json: { auction: last } }),
  );
  try {
    await fx.page.goto("https://kosmora.io/collection");
    await fx.verifyGameAccount(fx.page);
    await fx.page.evaluate(async () => {
      await fetch("/api/collection/42").then((res) => res.json());
    });
    await fx.page.evaluate(async (instanceId) => {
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
          fx.worker.evaluate(
            async () =>
              !!(await chrome.storage.local.get("kosmore.listingRecord.fixtureplayer.42"))[
                "kosmore.listingRecord.fixtureplayer.42"
              ],
          ),
        )
        .toBe(true);
    if (baseline) await fx.pulsarSettings({ showSalesMyLastListing: true });
    const started = performance.now();
    await fx.page.goto("https://kosmora.io/market/sell?subject=42");
    if (!baseline) await fx.page.getByRole("button", { name: "Verify account" }).click();
    await expect(fx.page.getByRole("button", { name: /^My Last Listing: \$27/ })).toBeEnabled();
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
    await fx.page.unroute("**/api/me/auctions?**");
    await fx.page.unroute("https://kosmora.io/api/auctions");
    await fx.page.unroute("**/api/collection/42");
    await fx.page.unroute("**/api/auctions/" + last.id);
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
  await fx.marketData(true, { price: "10000000" });
  const delay = () => new Promise((done) => setTimeout(done, 100));
  await fx.pulsarSettings({
    showSaleHistoryOverlay: true,
    showActiveAuctionsOverlay: true,
    showLastSalePriceOverlay: true,
    showLowestListingPriceOverlay: true,
  });
  await fx.page.route("https://kosmora.io/collection", (route) =>
    route.fulfill({ contentType: "text/html", body: fx.fixture("page") }),
  );
  await fx.page.route("**/api/collection/42", (route) => route.fulfill({ json: card("42") }));
  await fx.page.route("**/api/auctions?**", async (route) => {
    const offset = Number(new URL(route.request().url()).searchParams.get("offset"));
    await delay();
    await route.fulfill({
      json: tally({
        items: [auction(810 + offset)],
        nextOffset: offset ? null : 1,
      }),
    });
  });
  await fx.page.route("**/api/cards/*/prices?**", async (route) => {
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
      await fx.page.mouse.move(0, 0);
      await fx.page.goto("https://kosmora.io/collection");
      const measureBadge = async (selector: string) =>
        Math.round(
          await (
            await fx.page.waitForFunction((selector) => {
              const badge = document
                .querySelector("[data-kosmore-card-overlays]")
                ?.shadowRoot?.querySelector(selector);
              return badge?.getBoundingClientRect().height ? performance.now() : 0;
            }, selector)
          ).jsonValue(),
        );
      const badgeMs = await measureBadge(".sale");
      const priceMs = await measureBadge(".sale .badge-price");
      const card = fx.page.locator(".kc-article");
      await card.evaluate((el) =>
        el.addEventListener("pointerover", () => performance.mark("fixture-card-hover"), {
          once: true,
        }),
      );
      await card.hover();
      const tooltipMs = Math.round(
        await (
          await fx.page.waitForFunction(() => {
            const hovered = performance.getEntriesByName("fixture-card-hover")[0];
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
      await expect(fx.page.locator("#kosmore-root .listed-for")).toContainText("$10");
      samples.push({ badgeMs, priceMs, tooltipMs });
    }
    expect(requests).toBe(0);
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
    await fx.page.unroute("https://kosmora.io/collection");
    await fx.page.unroute("**/api/collection/42");
    await fx.page.unroute("**/api/auctions?**");
    await fx.page.unroute("**/api/cards/*/prices?**");
  }
});
