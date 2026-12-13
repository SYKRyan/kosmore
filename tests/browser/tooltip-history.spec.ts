import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

import { myListing, myListingPage } from "../fixtures/my-listings";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();
const gameHistory = (unsold = 50) =>
  fx.page.evaluate(async (n) => {
    const response = await fetch("/api/me/auctions?selling=50&sold=50&unsold=" + n);
    await response.json();
    return response.status;
  }, unsold);
const empty = /No saved or open single-card listings/;

test("my listing history loads only on demand, keeps native newest order, refreshes and remembers its tab", async () => {
  await fx.marketData();
  await fx.pulsarSettings({ hoverTooltipHotkeys: fx.shortcutBindings({ refresh: "KeyR" }) });
  let reads = 0,
    latest = "17000000";
  await fx.page.route("**/api/me/auctions?**", (route) => {
    reads++;
    return route.fulfill({
      json: myListingPage([
        ...(latest === "19000000" ? [myListing(79, "42", { startPrice: latest })] : []),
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
    await fx.page.goto("https://kosmora.io/collection");
    await fx.verifyGameAccount(fx.page);
    await fx.page.locator(".kc-article").hover();
    const popup = fx.page.locator("#kosmore-root");
    await expect(popup.locator(".metric").first()).toBeVisible();
    expect(reads).toBe(0);
    expect(
      await popup
        .getByRole("tab")
        .evaluateAll((tabs) => tabs.map((tab) => tab.getAttribute("aria-label"))),
    ).toEqual(["Market", "My listing history", "Trade", "Notes"]);
    await popup.getByRole("tab", { name: "My listing history", exact: true }).click();
    const list = popup.getByRole("list", {
      name: "My previous listings",
      exact: true,
    });
    await expect(popup.getByText(empty)).toBeVisible();
    expect(reads).toBe(0);
    await gameHistory();
    await fx.refreshTooltip(popup);
    await expect(list.locator("b")).toHaveText(["$17", "$11"]);
    await expect(list.locator("time").first()).toHaveAttribute(
      "datetime",
      "2026-11-06T16:15:30.000Z",
    );
    expect(reads).toBe(1);
    latest = "19000000";
    await gameHistory();
    await fx.refreshTooltip(popup);
    await expect(list.locator("b").first()).toHaveText("$19");
    expect(reads).toBe(2);
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await fx.worker.evaluate(async () => {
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
      await fx.worker.evaluate(async (popupWidth) => {
        const saved = (await chrome.storage.local.get("kosmore.settings"))[
          "kosmore.settings"
        ] as object;
        await chrome.storage.local.set({
          "kosmore.settings": { ...saved, popupWidth },
        });
      }, width);
      await expect.poll(async () => (await popup.boundingBox())?.width).toBe(width);
      const left = (await list.locator("time").first().boundingBox())!,
        right = (await list.locator("b").first().boundingBox())!;
      expect(left.x + left.width).toBeLessThanOrEqual(right.x);
      await popup.screenshot({
        path: `test-results/screenshots/my-listing-history-${width}.png`,
      });
    }
    await fx.page.reload();
    await fx.verifyGameAccount(fx.page);
    await fx.page.locator(".kc-article").hover();
    await expect(
      popup.getByRole("tab", { name: "My listing history", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(list.locator("b")).toHaveText(["$19", "$17", "$11"]);
    expect(fx.writeRequests).toBe(0);
  } finally {
    await fx.page.unroute("**/api/me/auctions?**");
  }
});

test("listing performance: history uses observed game pages and finds older matches without initiating reads", async () => {
  await fx.marketData();
  await fx.pulsarSettings({ hoverTooltipHotkeys: fx.shortcutBindings({ refresh: "KeyR" }) });
  const limits: number[] = [];
  const all = Array.from({ length: 151 }, (_, i) => myListing(1000 + i, i === 100 ? "42" : "46"));
  await fx.page.route("**/api/me/auctions?**", (route) => {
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
    await fx.page.goto("https://kosmora.io/collection");
    await fx.verifyGameAccount(fx.page);
    await fx.page.locator(".kc-article").hover();
    const popup = fx.page.locator("#kosmore-root"),
      history = popup.getByRole("tab", {
        name: "My listing history",
        exact: true,
      });
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await fx.refreshTooltip(popup);
    expect(limits).toEqual([]);
    await history.click();
    await expect(popup.getByText(empty)).toBeVisible();
    expect(limits).toEqual([]);
    await gameHistory(50);
    await fx.refreshTooltip(popup);
    await expect(popup.locator(".my-listing")).toHaveCount(0);
    await gameHistory(100);
    await popup.getByRole("tab", { name: "Market", exact: true }).click();
    await fx.refreshTooltip(popup);
    await history.click();
    await expect(popup.getByText(empty)).toBeVisible();
    expect(limits).toEqual([50, 100]);
    await gameHistory(151);
    await expect(popup.locator(".my-listing b")).toHaveText("$17");
    expect(limits).toEqual([50, 100, 151]);
    await mkdir("test-results/screenshots", { recursive: true });
    await popup.screenshot({
      path: "test-results/screenshots/listing-history-demand.png",
    });
    await fx.page.reload();
    await fx.verifyGameAccount(fx.page);
    await fx.page.locator(".kc-article").hover();
    await expect(popup.locator(".my-listing b")).toHaveText("$17");
    expect(limits).toHaveLength(3);
  } finally {
    await fx.page.unroute("**/api/me/auctions?**");
  }
});

test("listing performance: leaving History ignores late UI updates and keeps the game response available on reload", async () => {
  await fx.marketData();
  let reads = 0,
    release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const all = Array.from({ length: 150 }, (_, i) => myListing(2000 + i));
  await fx.page.route("**/api/me/auctions?**", async (route) => {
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
    await fx.page.goto("https://kosmora.io/collection");
    await fx.verifyGameAccount(fx.page);
    await fx.page.locator(".kc-article").hover();
    const popup = fx.page.locator("#kosmore-root"),
      history = popup.getByRole("tab", {
        name: "My listing history",
        exact: true,
      });
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await history.click();
    await gameHistory(50);
    await expect(popup.locator(".my-listing")).toHaveCount(50);
    const pending = gameHistory(100);
    await expect.poll(() => reads).toBe(2);
    await popup.getByRole("tab", { name: "Market", exact: true }).click();
    release();
    expect(await pending).toBe(200);
    await expect(popup.locator(".my-listing").first()).toBeHidden();
    await history.click();
    await expect(popup.locator(".my-listing")).toHaveCount(100);
    await fx.page.reload();
    await fx.page.locator(".kc-article").hover();
    await expect(popup.locator(".my-listing")).toHaveCount(100);
    expect(reads).toBe(2);
  } finally {
    release();
    await fx.page.unroute("**/api/me/auctions?**");
  }
});

test("listing performance: concurrent tabs use the same observed history without duplicate reads", async () => {
  await fx.marketData();
  await fx.pulsarSettings({ hoverTooltipHotkeys: fx.shortcutBindings({ refresh: "KeyR" }) });
  let reads = 0,
    release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await fx.context.route("**/api/me/auctions?**", async (route) => {
    reads++;
    await held;
    await route.fulfill({ json: myListingPage([myListing(3000)]) }).catch(() => {});
  });
  const other = await fx.context.newPage();
  try {
    for (const target of [fx.page, other]) {
      await target.goto("https://kosmora.io/collection");
      await fx.verifyGameAccount(target);
      await target.locator(".kc-article").hover();
      const popup = target.locator("#kosmore-root");
      if (target === fx.page)
        await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
      await popup.getByRole("tab", { name: "My listing history", exact: true }).click();
      await expect(popup.getByText(empty)).toBeVisible();
      await fx.refreshTooltip(popup);
    }
    const pending = gameHistory();
    await expect.poll(() => reads).toBe(1);
    await fx.page
      .locator("#kosmore-root")
      .getByRole("tab", { name: "Market", exact: true })
      .click();
    release();
    await pending;
    await expect(other.locator("#kosmore-root .my-listing b")).toHaveText("$17");
    expect(reads).toBe(1);
  } finally {
    release();
    await other.close();
    await fx.context.unroute("**/api/me/auctions?**");
  }
});

test("a failed game history read never reports a complete empty listing history or retries automatically", async () => {
  await fx.marketData();
  await fx.pulsarSettings({ hoverTooltipHotkeys: fx.shortcutBindings({ refresh: "KeyR" }) });
  let fail = true;
  await fx.page.route("**/api/me/auctions?**", (route) =>
    fail ? route.fulfill({ status: 503, json: {} }) : route.fulfill({ json: myListingPage() }),
  );
  try {
    await fx.page.goto("https://kosmora.io/collection");
    await fx.verifyGameAccount(fx.page);
    await fx.page.locator(".kc-article").hover();
    const popup = fx.page.locator("#kosmore-root");
    await popup.getByRole("tab", { name: "My listing history", exact: true }).click();
    await expect(popup.getByText(empty)).toBeVisible();
    expect(await gameHistory()).toBe(503);
    await fx.refreshTooltip(popup);
    await expect(popup.getByText(empty)).toBeVisible();
    await expect(popup.locator(".my-listing")).toHaveCount(0);
    fail = false;
    expect(await gameHistory()).toBe(200);
    await fx.refreshTooltip(popup);
    await expect(popup.getByText(empty)).toBeVisible();
  } finally {
    await fx.page.unroute("**/api/me/auctions?**");
  }
});

test("Trade has an empty state when no current friend's saved families match", async () => {
  await fx.marketData();
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-article").hover();
  const popup = fx.page.locator("#kosmore-root");
  await popup.getByRole("tab", { name: "Trade", exact: true }).click();
  await expect(
    popup.getByText("No saved family preferences for your current friends yet.", { exact: true }),
  ).toBeVisible();
  await expect(
    popup.getByRole("link", {
      name: "Edit friends' family preferences on Social",
      exact: true,
    }),
  ).toHaveAttribute("href", "/social");
  expect(fx.writeRequests).toBe(0);
});
test("a failed friend read leaves the Market tab usable and offers Retry", async () => {
  await fx.marketData();
  await fx.worker.evaluate(() =>
    chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": { schemaVersion: 1, families: ["Astronomy"], notes: "" },
    }),
  );
  await fx.page.route("**/api/friends", (route) =>
    route.fulfill({ status: 503, json: { error: "unavailable" } }),
  );
  try {
    await fx.page.goto("https://kosmora.io/collection");
    await fx.verifyGameAccount(fx.page);
    await fx.page.locator(".kc-article").hover();
    const popup = fx.page.locator("#kosmore-root");
    await popup.getByRole("tab", { name: "Trade", exact: true }).click();
    await expect(popup.getByRole("button", { name: "Retry matches", exact: true })).toBeVisible();
    await popup.getByRole("tab", { name: "Market", exact: true }).click();
    await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
    expect(fx.writeRequests).toBe(0);
  } finally {
    await fx.page.unroute("**/api/friends");
  }
});
test("card notes persist per subject while switching tabs never resizes the popup", async () => {
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-article").hover();
  const popup = fx.page.locator("#kosmore-root");
  const dimensions = () =>
    popup.evaluate((e) => ({
      width: (e as HTMLElement).offsetWidth,
      height: (e as HTMLElement).offsetHeight,
    }));
  await expect(popup.getByRole("tab", { name: "Market", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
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
  expect(await popup.locator(".tab-content").evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(
    true,
  );
  expect(await popup.locator(".tabs").evaluate((e) => e.getBoundingClientRect().y)).toBeGreaterThan(
    await popup.locator(".pinned-albums").evaluate((e) => e.getBoundingClientRect().bottom),
  );
  await popup.getByRole("tab", { name: "Market", exact: true }).press("End");
  await expect(popup.getByRole("tab", { name: "Notes", exact: true })).toBeFocused();
  const input = popup.getByRole("textbox", { name: "Card notes", exact: true });
  await input.fill("Keep one copy for trading.");
  await popup.getByRole("button", { name: "Save notes", exact: true }).click();
  await expect(popup.getByRole("status")).toHaveText("Saved locally");
  expect(await dimensions()).toEqual(size);
  expect(await commonPosition()).toBe(statsY);
  await fx.page.keyboard.press("Escape");
  await fx.page.locator(".kc-article").hover();
  await popup.getByRole("tab", { name: "Notes", exact: true }).click();
  await expect(input).toHaveValue("Keep one copy for trading.");
  expect(fx.writeRequests).toBe(0);
});
