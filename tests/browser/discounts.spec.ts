import { mockServiceCard, mockServiceCards } from "./service-card";
import { serviceDetails } from "../fixtures/services";
import { parseServicesCard } from "../../src/shared/services";
import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

import { batchSellRow } from "../fixtures/sell-many";
import { multiSelectFixture } from "../fixtures/multi-select";
import { myListing, myListingPage } from "../fixtures/my-listings";
import type { TrackedListing } from "../../src/kosmora/my-listings";
import { COPY_A, COPY_B, card, face, prices } from "../fixtures/data";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();

test("Discount uses saved unsold listings on both sell screens without refreshing history", async () => {
  await fx.pulsarSettings({
    salesDiscountEnabled: true,
    salesDiscountMode: "percent",
    salesDiscountThreshold: 2,
  });
  await fx.seedDiscountHistory([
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
  await fx.page.route("**/api/me/auctions?**", (route) => {
    historyReads++;
    return route.abort();
  });
  const fixture = await mockServiceCard(fx.worker, parseServicesCard(serviceDetails("42"), "42"));
  try {
    await fx.page.goto(`https://kosmora.io/market/sell?subject=42&instance=${COPY_A}`);
    const historyButtons = ".history-controls > .history + .discount:last-child";
    await expect(fx.page.locator(historyButtons)).toBeVisible();
    await fx.page.getByRole("button", { name: "Discount: $76.5", exact: true }).click();
    await expect(fx.page.getByTestId("sell-start")).toHaveValue("76.5");
    await fx.page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
    await fx.page.route("**/api/market/listings/batch?**", (route) =>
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
    await fx.page.evaluate(() =>
      fetch("/api/market/listings/batch?subjects=42.v").then((response) => response.json()),
    );
    const first = fx.page.locator(".bsell-row").first();
    await expect(first.locator(historyButtons)).toBeVisible();
    await fx.page.getByRole("button", { name: "Discount", exact: true }).click();
    await expect(first.locator("input")).toHaveValue("76.5");
    await expect(
      fx.page.locator(".bsell-row").nth(1).getByText("No Discount available", { exact: true }),
    ).toBeVisible();
    await first.getByRole("button", { name: "Discount: $76.5", exact: true }).click();
    await expect(first.getByRole("textbox", { name: /Starting price/ })).toHaveValue("76.5");
    expect(historyReads).toBe(0);
  } finally {
    await fixture.evaluate((remove) => remove());
    await fx.page.unroute("**/api/me/auctions?**");
    await fx.page.unroute("**/api/market/listings/batch?**");
  }
});

test("Discount checks the outcomes of saved submissions without a history refresh", async () => {
  await fx.marketData();
  await fx.pulsarSettings({ salesDiscountEnabled: true });
  const listings = Array.from({ length: 6 }, (_, index) => myListing(510 + index, "42"));
  await fx.seedDiscountHistory(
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
  await fx.page.route("**/api/me/auctions?**", (route) => {
    historyReads++;
    return route.abort();
  });
  await fx.page.route("**/api/auctions/*", (route) => {
    const listing = listings.find(({ id }) => route.request().url().endsWith(id));
    if (!listing) return route.fallback();
    detailReads++;
    return route.fulfill({ json: { auction: { ...listing, copy: { id: COPY_A } } } });
  });
  await fx.page.goto(`https://kosmora.io/market/sell?subject=42&instance=${COPY_A}`);
  await fx.verifyGameAccount(fx.page);
  await fx.page.evaluate(
    async (ids) => {
      for (const id of ids) await (await fetch("/api/auctions/" + id)).json();
    },
    listings.slice(0, 4).map((row) => row.id),
  );
  await fx.page.getByRole("button", { name: "Discount: $473", exact: true }).click();
  await expect(fx.page.getByTestId("sell-start")).toHaveValue("473");
  const saved = await fx.worker.evaluate(async (key) => {
    return (
      (await chrome.storage.local.get(key))[key] as {
        listings: TrackedListing[];
      }
    ).listings;
  }, fx.savedDiscountHistoryKey);
  expect(
    saved.slice(0, 4).every(({ state, group }) => state === "expired" && group === "unsold"),
  ).toBe(true);
  expect(saved[0].startPrice).toBe("498000000");
  expect(detailReads).toBe(4);
  expect(historyReads).toBe(0);
});

test("Discount does not probe older auction details when the saved history is insufficient", async () => {
  await fx.pulsarSettings({ salesDiscountEnabled: true });
  const listings = Array.from({ length: 6 }, (_, i) =>
    myListing(460 + i, "42", {
      startPrice: i === 0 ? "420000000" : "399000000",
    }),
  );
  await fx.seedDiscountHistory(
    [listings[0], ...listings.slice(4)].map(({ id, startPrice, endsAt }) => ({
      id,
      startPrice,
      endsAt,
      state: "expired",
      group: "unsold",
    })),
  );
  await fx.page.route("**/api/me/auctions?**", (route) =>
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
  await fx.page.route("**/api/auctions/*", (route) => {
    const index = listings.findIndex(({ id }) => route.request().url().endsWith(id));
    if (index < 0) return route.fallback();
    detailReads++;
    return route.fulfill({
      json: { ...listings[index], copy: { id: index === 2 ? COPY_B : COPY_A } },
    });
  });
  await fx.page.route("**/api/market/listings/batch?**", (route) =>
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
  await fx.page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
  await fx.page.evaluate(() =>
    fetch("/api/market/listings/batch?subjects=42.v").then((response) => response.json()),
  );
  const row = fx.page.locator(".bsell-row").first();
  await expect(row.locator(".price-badge.history")).toContainText("No recorded listing");
  await expect(row.getByRole("button", { name: "Refresh my listing history" })).toHaveCount(0);
  await expect(row.locator(".discount")).toHaveCount(0);
  expect(detailReads).toBe(0);
});

test("late sales prices cannot populate a replaced batch row or edit a new card automatically", async () => {
  await fx.marketData(true, { last: (id) => (id === "42" ? "90000000" : "7000000") });
  let release!: () => void, started!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  await fx.page.route("**/api/collection/42", async (route) => {
    started();
    await held;
    await route.fulfill({ json: card("42") });
  });
  await fx.page.route("**/api/cards/*/prices?**", async (route) => {
    const id = new URL(route.request().url()).pathname.split("/")[3],
      data = prices(1);
    data.prices.sales[0].price = id === "42" ? "90000000" : "7000000";
    await route.fulfill({ json: data });
  });
  try {
    await fx.page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
    await fx.page.locator(".bsell-row input").first().waitFor();
    await Promise.race([
      ready,
      fx.page
        .locator(".bsell-row")
        .first()
        .getByRole("button", { name: /^Last Sale: \$90/ })
        .waitFor(),
    ]);
    const oldInput = await fx.page.locator(".bsell-row input").first().elementHandle();
    await fx.page
      .locator(".bsell-row")
      .first()
      .evaluate(
        (row, html) => {
          row.outerHTML = html;
        },
        batchSellRow("47", "Orion Nebula"),
      );
    release();
    const first = fx.page.locator(".bsell-row").first();
    await expect(first.locator("[data-kosmore-sales-overlay]")).toHaveAttribute(
      "data-subject",
      "47",
    );
    await expect(first.getByRole("button", { name: /^Last Sale: \$7/ })).toBeEnabled();
    await expect(first.locator(".price-badge.sale")).not.toContainText("$90");
    await expect(first.locator("input")).toHaveValue("12.00");
    expect(await oldInput!.evaluate((el) => el.isConnected)).toBe(false);
    await first.getByRole("button", { name: /^Last Sale: \$7/ }).click();
    await expect(first.locator("input")).toHaveValue("7");
    await expect(fx.page.locator(".bsell-row").nth(1).locator("input")).toHaveValue("12.00");
    await expect(fx.page.locator("body")).not.toHaveAttribute("data-submitted", "true");
    expect(fx.writeRequests).toBe(0);
  } finally {
    release();
    await fx.page.unroute("**/api/collection/42");
    await fx.page.unroute("**/api/cards/*/prices?**");
  }
});
test("listed-price links open encoded market searches and header indicators match their card overlays", async () => {
  await fx.marketData();
  await fx.worker.evaluate(async () => {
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
  await fx.marketData(true, { name });
  await fx.page.exposeFunction("recordNativeCardClick", () => {
    nativeClicks++;
  });
  await fx.page.route("**/api/collection/*", async (route) =>
    route.fulfill({ json: { ...card(), name } }),
  );
  await fx.page.route("**/market?**", async (route) => {
    await route.fulfill({
      contentType: "text/html",
      body: "<html><body><h1>Market</h1></body></html>",
    });
  });
  try {
    await fx.page.goto("https://kosmora.io/collection");
    await fx.page.evaluate(
      (html) => {
        document.body.dataset.nativeClicks = "0";
        document.querySelector("main")!.innerHTML = html;
      },
      `<a href="/card/42" style="display:block;width:270px" onclick="window.recordNativeCardClick()">${face("42", name)}</a>`,
    );
    const cardRoot = fx.page.locator(".kc-article"),
      link = cardRoot.locator("[data-kosmore-card-overlays] a.auction");
    await expect(link).toHaveAttribute("href", "/market?q=George+Wade");
    await cardRoot.hover();
    const popup = fx.page.locator("#kosmore-root");
    await expect(popup.locator(".header-signals .signal-badge")).toHaveCount(2);
    await expect(
      popup.locator(".header-signals .auction,.header-signals .sale,.top .sell-button"),
    ).toHaveCount(0);
    await expect(
      popup.locator(".footer").getByRole("button", { name: "Sell card", exact: true }),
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
      expect(await popup.locator(`.header-signals .${kind}`).evaluate(styles)).toEqual(
        await cardRoot.locator(`[data-kosmore-card-overlays] .${kind}`).evaluate(styles),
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
    await fx.page.keyboard.press("Escape");
    await link.click();
    await expect(fx.page).toHaveURL("https://kosmora.io/market?q=George+Wade");
    expect(nativeClicks).toBe(0);
    name = "A & B, C / D?";
    await fx.marketData(true, { name });
    await fx.page.goto("https://kosmora.io/collection");
    await fx.page.locator(".kc-article").hover();
    const listed = fx.page.locator("#kosmore-root .listed-for");
    await expect(listed).toHaveAttribute("href", "/market?q=A+%26+B%2C+C+%2F+D%3F");
    await listed.focus();
    await listed.press("Enter");
    await expect(fx.page).toHaveURL("https://kosmora.io/market?q=A+%26+B%2C+C+%2F+D%3F");
    expect(new URL(fx.page.url()).searchParams.get("q")).toBe(name);
    expect(fx.writeRequests).toBe(0);
  } finally {
    await fx.page.unroute("**/api/collection/*");
    await fx.page.unroute("**/market?**");
  }
});
test("listed-price links work through multi-select without toggling a card selection", async () => {
  await fx.marketData();
  await fx.worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": { ...saved, showActiveAuctionsOverlay: true },
    });
  });
  await fx.page.route("**/collection", (route) =>
    route.fulfill({ contentType: "text/html", body: multiSelectFixture() }),
  );
  let selection: (string | null)[] = [];
  await fx.page.exposeFunction("recordMarketSelection", (values: (string | null)[]) => {
    selection = values;
  });
  await fx.page.route("**/market?**", async (route) => {
    await route.fulfill({
      contentType: "text/html",
      body: "<html><body><h1>Market</h1></body></html>",
    });
  });
  try {
    await fx.page.goto("https://kosmora.io/collection");
    const first = fx.page.locator(".kc-article").first();
    await first.hover();
    await fx.page.mouse.down();
    await fx.page.waitForTimeout(550);
    await fx.page.mouse.up();
    await expect(fx.page.locator(".pick-hit").first()).toHaveAttribute("aria-pressed", "true");
    await fx.page.evaluate(() => {
      window.addEventListener(
        "beforeunload",
        () => {
          void (
            window as unknown as {
              recordMarketSelection: (values: (string | null)[]) => Promise<void>;
            }
          ).recordMarketSelection(
            [...document.querySelectorAll(".pick-hit")].map((b) => b.getAttribute("aria-pressed")),
          );
        },
        { once: true },
      );
    });
    await fx.page
      .locator(".pick")
      .first()
      .locator("[data-kosmore-card-overlays] a.auction")
      .click();
    await expect(fx.page).toHaveURL("https://kosmora.io/market?q=Northern+Lights");
    await expect.poll(() => selection).toEqual(["true", "false"]);
    expect(fx.writeRequests).toBe(0);
  } finally {
    await fx.page.unroute("**/collection");
    await fx.page.unroute("**/market?**");
  }
});
test("sale screens show only badges for confirmed market history and active auctions", async () => {
  await fx.pulsarSettings({ showSalesMyLastListing: false, salesCustomPricingEnabled: false });
  const first = fx.page.locator(".bsell-row").nth(0),
    second = fx.page.locator(".bsell-row").nth(1);
  await fx.page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
  await expect(first.locator("[data-kosmore-sales-overlay]")).toHaveCount(1);
  await expect(first.locator(".price-badge")).toHaveCount(0);
  const cards = ["42", "46", "47"].map((id) => {
    const details = serviceDetails(id);
    const sales = id === "46" ? details.sales.plain : details.sales.fullart;
    return {
      card: parseServicesCard(
        {
          ...details,
          sales: { plain: sales, shiny: sales, fullart: sales },
          auctions:
            id === "42"
              ? ["plain", "shiny"].map((finish) => ({ ...details.auctions[0], finish }))
              : [],
        },
        id,
      ),
    };
  });
  const fixture = await mockServiceCards(fx.worker, cards);
  try {
    await fx.page.reload();
    await expect(first.locator(".price-badge.auction")).toBeVisible();
    await expect(second.locator(".price-badge.sale")).toBeVisible();
    await expect(first.locator(".price-badge.sale")).toHaveCount(0);
    await expect(second.locator(".price-badge.auction")).toHaveCount(0);
    await expect(first.locator("input")).toHaveValue("12.00");
    await expect(second.locator("input")).toHaveValue("12.00");
    await mkdir("test-results/screenshots", { recursive: true });
    await fx.page.screenshot({
      path: "test-results/screenshots/sales-badges-confirmed-only.png",
    });
    await fx.page.goto(`https://kosmora.io/market/sell?subject=42&instance=${COPY_A}`);
    await expect(fx.page.locator("[data-kosmore-sales-overlay] .auction")).toBeVisible();
    await expect(fx.page.locator("[data-kosmore-sales-overlay] .sale")).toHaveCount(0);
    await fx.page.goto(`https://kosmora.io/market/sell?subject=46&instance=${COPY_A}`);
    await expect(fx.page.locator("[data-kosmore-sales-overlay] .sale")).toBeVisible();
    await expect(fx.page.locator("[data-kosmore-sales-overlay] .auction")).toHaveCount(0);
    await fx.page.goto(`https://kosmora.io/market/sell?subject=47&instance=${COPY_A}`);
    await expect(fx.page.locator("[data-kosmore-sales-overlay]")).toHaveAttribute("hidden", "");
    await expect(fx.page.locator("[data-kosmore-sales-overlay]")).toBeHidden();
    await expect(fx.page.locator("[data-kosmore-sales-overlay] .price-badge")).toHaveCount(0);
    await expect(fx.page.getByTestId("sell-start")).toHaveValue("12.00");
    expect(fx.writeRequests).toBe(0);
  } finally {
    await fixture.evaluate((remove) => remove());
  }
});
