import { mockServiceCard } from "./service-card";
import { serviceDetails } from "../fixtures/services";
import { parseServicesCard } from "../../src/shared/services";
import { test, expect, type Route } from "@playwright/test";
import { mkdir } from "node:fs/promises";

import { auction, auctionPage } from "../fixtures/auctions";
import { ALBUM_A, COPY_A, COPY_B, OPENING, card } from "../fixtures/data";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();

test("Active Auctions counts exact-card listings, refreshes and keeps failures distinct from zero", async () => {
  await fx.marketData(true, { duplicate: true, price: "10000000" });
  await fx.pulsarSettings({ hoverTooltipHotkeys: fx.shortcutBindings({ refresh: "KeyR" }) });
  await fx.worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": { ...saved, showActiveAuctionsOverlay: true },
    });
  });
  let mode = "listed",
    reads = 0;
  await fx.page.route("**/api/auctions?**", async (route) => {
    reads++;
    expect(route.request().method()).toBe("GET");
    expect(new URL(route.request().url()).searchParams.get("q")).toBe("Northern Lights");
    if (mode === "failed") await route.fulfill({ status: 503, json: { error: "unavailable" } });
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
    await fx.page.goto("https://kosmora.io/collection");
    await fx.verifyGameAccount(fx.page);
    await fx.loadGameCopies();
    await fx.page.locator(".kc-article").hover();
    const popup = fx.page.locator("#kosmore-root"),
      metric = popup.locator('[data-stat-id="activeAuctions"]');
    await expect(metric.locator("strong")).toHaveText("2");
    await expect(popup.locator(".listed-for")).toContainText("Listed For: $");
    await expect(metric.locator("span")).toHaveText("Active Auctions");
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await popup.getByLabel("Shiny", { exact: true }).uncheck();
    await expect(metric.locator("strong")).toHaveText("2");
    expect(reads).toBe(0);
    const before = await popup.boundingBox();
    mode = "empty";
    await fx.marketData(true, { listed: () => false });
    await expect(metric.locator("strong")).toHaveText("0");
    await expect(popup.locator(".header-signals .auction")).toHaveCount(0);
    // A stale Services snapshot still supplies the last known count.
    mode = "failed";
    await fx.marketData(true, { duplicate: true, stale: true });
    await expect(metric.locator("strong")).toHaveText("2");
    await expect(popup.locator(".listed-for")).toHaveAttribute("data-stale-price", "");
    await expect(popup.locator('[data-stat-id="minPrice"] strong')).toHaveText("12");
    mode = "listed";
    await fx.marketData(true, { duplicate: true });
    await expect(metric.locator("strong")).toHaveText("2");
    expect(await popup.boundingBox()).toEqual(before);
    expect(reads).toBe(0);
    await mkdir("test-results/screenshots", { recursive: true });
    await fx.page.screenshot({
      path: "test-results/screenshots/active-auctions.png",
    });
    expect(fx.writeRequests).toBe(0);
  } finally {
    await fx.page.unroute("**/api/auctions?**");
  }
});
test("Active Auctions can be hidden and enabled in an open popup through stat settings", async () => {
  await fx.marketData(true, { duplicate: true, price: "10000000" });
  let reads = 0;
  await fx.page.route("**/api/auctions?**", async (route) => {
    reads++;
    await route.fulfill({ json: auctionPage() });
  });
  await fx.worker.evaluate(async () => {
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
  const options = await fx.context.newPage();
  try {
    await fx.page.goto("https://kosmora.io/collection");
    await fx.verifyGameAccount(fx.page);
    await fx.loadGameCopies();
    await fx.page.locator(".kc-article").hover();
    const popup = fx.page.locator("#kosmore-root"),
      metric = popup.locator('[data-stat-id="activeAuctions"]');
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await expect(popup.locator('[data-stat-id="minPrice"] strong')).toHaveText("12");
    await expect(metric).toHaveCount(0);
    // The independent header fetches its price even while the metric is hidden.
    await expect(popup.locator(".listed-for")).toHaveText("Listed For: $10");
    expect(reads).toBe(0);
    await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
    await options.getByLabel("Show Active Auctions", { exact: true }).check();
    await options.locator("#stat-boxes").getByRole("button", { name: "Save", exact: true }).click();
    await expect(metric.locator("strong")).toHaveText("2");
    await expect(popup.locator(".metric").first()).toHaveAttribute(
      "data-stat-id",
      "activeAuctions",
    );
    await options.getByLabel("Show Active Auctions", { exact: true }).uncheck();
    await options.locator("#stat-boxes").getByRole("button", { name: "Save", exact: true }).click();
    await expect(metric).toHaveCount(0);
    expect(reads).toBe(0);
    expect(fx.writeRequests).toBe(0);
  } finally {
    await options.close();
    await fx.page.unroute("**/api/auctions?**");
  }
});
test("pinned albums precede stat boxes and market history", async () => {
  await fx.marketData(true, { duplicate: true, price: "10000000" });
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await fx.verifyGameAccount(fx.page);
  await fx.loadGameCopies(true);
  await fx.page.locator(".ko-grid-open").first().hover();
  const popup = fx.page.locator("#kosmore-root");
  await expect(popup.locator('.metric[data-stat-id$="Price"] strong')).toHaveText([
    "12",
    "—",
    "24",
  ]);
  await expect(popup.locator('.metric[data-stat-id$="Price"] span')).toHaveText([
    "Min Price",
    "Median Price",
    "Max Price",
  ]);
  expect(
    await popup.locator(".body").evaluate((body) => [...body.children].map((e) => e.className)),
  ).toEqual(["pinned-albums", "stat-area", "tab-workspace"]);
  await expect(popup.locator(".body + .footer")).toHaveCount(1);
  expect(
    await popup
      .locator(".stat-area")
      .evaluate((stats) => [...stats.children].map((e) => e.className)),
  ).toEqual(["metrics", "summary-label price-scope", "note error metric-error"]);
  await expect(popup.getByRole("button", { name: "Sell card", exact: true })).toBeEnabled();
  await popup.evaluate((element) => {
    element.scrollTop = 0;
  });
  await mkdir("test-results/screenshots", { recursive: true });
  await fx.page.screenshot({ path: "test-results/screenshots/popup-updated.png" });
});
test("daily sale prices group the selected variants by day, newest first", async () => {
  await fx.marketData(true, { duplicate: true, price: "10000000" });
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await fx.page.locator(".ko-grid-open").first().hover();
  const days = fx.page.locator("#kosmore-root .daily-prices tbody");
  await expect(days).toHaveCount(3);
  await expect(days.first().locator("tr")).toHaveCount(2);
  const dates = await days
    .locator("time")
    .evaluateAll((times) => times.map((t) => t.getAttribute("datetime")));
  expect(dates).toEqual([...dates].sort().reverse());
  expect(fx.writeRequests).toBe(0);
});
test("popup dimensions stay fixed while data loads, filters hide content, and a new card opens", async () => {
  await fx.marketData(true, { duplicate: true, price: "10000000" });
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  const pause = async (route: Route) => {
    await ready;
    await route.fallback();
  };
  await fx.page.route("**/api/**", pause);
  try {
    await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await fx.page.locator(".ko-grid-open").first().hover();
    const popup = fx.page.locator("#kosmore-root");
    await expect(popup).toBeVisible();
    const initial = await popup.boundingBox();
    expect(initial!.width).toBeCloseTo(440, 2);
    expect(initial!.height).toBeCloseTo(900, 2);
    release();
    await fx.verifyGameAccount(fx.page);
    await fx.loadGameCopies(true);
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
    const bodyWidth = await popup.locator(".body").evaluate((e) => e.clientWidth);
    for (const finish of ["Standard", "Shiny", "Full art"])
      await popup.getByLabel(finish, { exact: true }).uncheck();
    await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(0);
    expect(await dimensions()).toEqual(expected);
    expect(await popup.locator(".body").evaluate((e) => e.clientWidth)).toBe(bodyWidth);
    await fx.page.keyboard.press("Escape");
    await fx.page.locator(".ko-grid-open").nth(3).hover();
    await expect(popup.locator("h2")).toHaveText("Andromeda");
    expect(await dimensions()).toEqual(expected);
    expect(fx.writeRequests).toBe(0);
  } finally {
    release();
    await fx.page.unroute("**/api/**", pause);
  }
});
test("variant checkboxes persist across popups and options saves without closing the current popup", async () => {
  await fx.marketData(true, { duplicate: true, price: "10000000" });
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await fx.page.locator(".ko-grid-open").first().hover();
  const popup = fx.page.locator("#kosmore-root");
  await popup.getByLabel("Shiny", { exact: true }).uncheck();
  await expect(popup).toBeVisible();
  await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(3);
  await expect
    .poll(() =>
      fx.worker.evaluate(
        async () =>
          (await chrome.storage.local.get("kosmore.marketFinishes"))["kosmore.marketFinishes"],
      ),
    )
    .toEqual(["plain", "fullart"]);
  await fx.page.keyboard.press("Escape");
  await fx.page.locator(".ko-grid-open").nth(3).hover();
  await expect(popup.getByLabel("Shiny", { exact: true })).not.toBeChecked();
  const options = await fx.context.newPage();
  await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
  await options
    .locator("#hover-tooltip")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await options.close();
  await fx.page.locator(".ko-grid-open").nth(3).hover();
  await expect(popup.getByLabel("Shiny", { exact: true })).not.toBeChecked();
});
test("the Sell shortcut opens the native form for the exact recap copy without submitting a sale", async () => {
  await fx.pulsarSettings({
    hoverTooltipHotkeys: fx.shortcutBindings({ sell: "KeyS" }),
  });
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await fx.loadGameCopies(true);
  await fx.page.locator(".ko-grid-open").nth(1).hover();
  const popup = fx.page.locator("#kosmore-root");
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
  const sell = popup.getByRole("button", { name: "Sell card", exact: true });
  await expect(sell).toBeEnabled();
  await fx.page.bringToFront();
  await sell.focus();
  await fx.page.keyboard.press("s");
  await expect(fx.page).toHaveURL(`https://kosmora.io/market/sell?subject=42&instance=${COPY_B}`);
  expect(fx.writeRequests).toBe(0);
});
test("Gift and Trade open native flows for the exact copy without submitting", async () => {
  await fx.pulsarSettings({
    hoverTooltipHotkeys: fx.shortcutBindings({ gift: "KeyG", trade: "KeyT" }),
  });
  const giftRoute = `https://kosmora.io/card/42?copy=${COPY_B}`;
  await fx.page.route(giftRoute, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><main><div class="cd-actions">
      <button class="cd-act" onclick="document.querySelector('dialog').showModal()">
        <svg class="gicon"><path d="M2.5 9h19v-3.5h-19Z" /></svg>Send
      </button></div><dialog aria-label="Choose gift recipient"><input autofocus></dialog></main>`,
    }),
  );
  const recap = `https://kosmora.io/packs/open?id=${OPENING}&recap=1`;
  const popup = fx.page.locator("#kosmore-root");
  const openCopy = async () => {
    await fx.page.goto(recap);
    await fx.loadGameCopies(true);
    await fx.page.locator(".ko-grid-open").nth(1).hover();
    await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
  };
  try {
    await openCopy();
    await expect(popup.getByRole("button", { name: "Gift card" })).toBeEnabled();
    await fx.page.keyboard.press("g");
    await expect(fx.page).toHaveURL(giftRoute);
    await expect(fx.page.getByRole("dialog", { name: "Choose gift recipient" })).toBeVisible();
    await fx.page.reload();
    await expect(fx.page.locator("dialog")).not.toBeVisible();

    await openCopy();
    await popup.getByRole("button", { name: "Trade card" }).click();
    await expect(fx.page).toHaveURL(`https://kosmora.io/trades/new?give=${COPY_B}&card=42`);
    await openCopy();
    await expect(popup.getByRole("button", { name: "Trade card" })).toBeEnabled();
    await fx.page.keyboard.press("t");
    await expect(fx.page).toHaveURL(`https://kosmora.io/trades/new?give=${COPY_B}&card=42`);
    expect(fx.writeRequests).toBe(0);
  } finally {
    await fx.page.unroute(giftRoute);
  }
});

test("Gift and Trade explain copy locks and recheck ownership before opening", async () => {
  const inventory = "**/api/collection/42";
  let mode: "locked" | "available" | "missing" = "locked";
  let ownershipReads = 0;
  await fx.page.route(inventory, (route) => {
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
                  ...(mode === "locked" ? { inAlbum: { id: ALBUM_A, kind: "album" } } : {}),
                },
              ],
      },
    });
  });
  try {
    await fx.pulsarSettings({
      hoverTooltipHotkeys: fx.shortcutBindings({ gift: "KeyG", trade: "KeyT" }),
    });
    const collection = "https://kosmora.io/collection";
    await fx.page.goto(collection);
    await fx.loadGameCopies();
    await fx.page.locator(".kc-article").hover();
    const popup = fx.page.locator("#kosmore-root");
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
    await fx.page.keyboard.press("g");
    await fx.page.keyboard.press("t");
    await expect(fx.page).toHaveURL(collection);

    mode = "available";
    await fx.page.reload();
    await fx.loadGameCopies();
    await fx.page.locator(".kc-article").hover();
    await expect(gift).toBeEnabled();
    await expect(trade).toBeEnabled();
    await expect(picker).toHaveAttribute("data-copy-id", COPY_A);
    expect(ownershipReads).toBe(2);
    mode = "missing";
    await fx.page.keyboard.press("t");
    await expect(popup.getByText("You no longer own this copy.")).toBeVisible();
    await expect(fx.page).toHaveURL(collection);
    expect(fx.writeRequests).toBe(0);
  } finally {
    await fx.page.unroute(inventory);
  }
});

test("Gift stays on the selected copy if the native Send control is unavailable", async () => {
  const giftRoute = `https://kosmora.io/card/42?copy=${COPY_B}`;
  await fx.page.route(giftRoute, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><main>Owned card detail</main>",
    }),
  );
  try {
    await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await fx.page.locator(".ko-grid-open").nth(1).hover();
    await fx.page.getByRole("button", { name: "Gift card" }).click();
    await expect(fx.page).toHaveURL(giftRoute);
    await expect(
      fx.page.getByRole("status").filter({ hasText: "Could not open Gift" }),
    ).toBeVisible({ timeout: 17_000 });
    expect(fx.writeRequests).toBe(0);
  } finally {
    await fx.page.unroute(giftRoute);
  }
});
test("the gavel uses the first observed owned copy by default without pinned albums", async () => {
  await fx.worker.evaluate(async () => {
    const s = (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"] as {
      pinnedAlbums: Record<string, string[]>;
    };
    s.pinnedAlbums.fixtureplayer = [];
    await chrome.storage.local.set({ "kosmore.settings": s });
  });
  const service = await mockServiceCard(fx.worker, parseServicesCard(serviceDetails("42"), "42"));
  try {
    await fx.page.goto("https://kosmora.io/collection");
    await fx.page.evaluate(async () => {
      await fetch("/api/me").then((response) => response.json());
      await fetch("/api/collection/42").then((response) => response.json());
    });
    await fx.verifyGameAccount(fx.page);
    await fx.loadGameCopies();
    await fx.page.locator(".kc-article").hover();
    const popup = fx.page.locator("#kosmore-root");
    await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_A);
    await popup.getByRole("button", { name: "Sell card", exact: true }).click();
    await expect(fx.page).toHaveURL(`https://kosmora.io/market/sell?subject=42&instance=${COPY_A}`);
    expect(fx.writeRequests).toBe(0);
  } finally {
    await service.evaluate((remove) => remove());
  }
});
