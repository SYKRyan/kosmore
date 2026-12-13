import { mockServiceCard } from "./service-card";
import { serviceDetails } from "../fixtures/services";
import { parseServicesCard } from "../../src/shared/services";
import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { auction } from "../fixtures/auctions";
import { ALBUM_A, OPENING, face, prices } from "../fixtures/data";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();

test("card market indicators remain independent while tooltip headers use price badges", async () => {
  await fx.marketData(true, {
    price: "10000000",
    history: (id) => ["43", "46"].includes(id),
    listed: (id) => ["42", "46"].includes(id),
  });
  await fx.worker.evaluate(async () => {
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
  await fx.page.route("**/api/auctions?**", (route) =>
    route.fulfill({
      json: {
        items: [auction(1), auction(2, "46")],
        nextOffset: null,
        total: 2,
      },
    }),
  );
  await fx.page.route("**/api/cards/*/prices?**", (route) => {
    const id = new URL(route.request().url()).pathname.split("/")[3];
    return route.fulfill({ json: prices(id === "43" || id === "46" ? 3 : 0) });
  });
  try {
    await fx.page.goto("https://kosmora.io/collection");
    await fx.page.evaluate(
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
    const popup = fx.page.locator("#kosmore-root");
    for (const [id, auctions, history] of [
      ["42", true, false],
      ["43", false, true],
      ["46", true, true],
      ["47", false, false],
    ] as const) {
      const card = fx.page.locator(`#card-${id}`);
      await card.hover();
      await expect(popup.locator("h2")).toHaveText(await card.locator(".kc-name").innerText());
      await expect(card.locator("[data-kosmore-card-overlays] .auction")).toHaveCount(
        auctions ? 1 : 0,
      );
      await expect(card.locator("[data-kosmore-card-overlays] .sale")).toHaveCount(history ? 1 : 0);
      await expect(popup.locator(".header-signals .auction,.header-signals .sale")).toHaveCount(0);
      await expect(popup.locator(".last-sold")).toHaveText(
        history ? "Last Sale: $12.00" : "Last Sale: -",
      );
      await expect(popup.locator(".listed-for")).toHaveText(
        auctions ? "Listed For: $10" : "Listed For: -",
      );
      await fx.page.keyboard.press("Escape");
      await fx.page.mouse.move(10, 10);
    }
    await fx.page.locator("#card-46").hover();
    await expect(popup.locator(".header-prices .sale")).toBeVisible();
    await expect(popup.locator(".header-prices .auction")).toBeVisible();
    const paths = await popup
      .locator(".header-prices svg path")
      .evaluateAll((elements) => elements.map((e) => e.getAttribute("d")));
    expect(new Set(paths).size).toBe(2);
    await mkdir("test-results/screenshots", { recursive: true });
    await fx.page.screenshot({
      path: "test-results/screenshots/auction-history-badges.png",
    });
    expect(fx.writeRequests).toBe(0);
  } finally {
    await fx.page.unroute("**/api/auctions?**");
    await fx.page.unroute("**/api/cards/*/prices?**");
  }
});
test("For Sale marks only your listings, centers in albums and honors overlay settings", async () => {
  await fx.worker.evaluate(async () => {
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
  const marketFixtures = await Promise.all(
    ["42", "43"].map((id) => {
      const data = parseServicesCard(serviceDetails(id), id);
      data.families = [{ id: "space.astronomy", name: "Astronomy" }];
      data.quests = ["wanderers"];
      return mockServiceCard(
        fx.worker,
        data,
        id === "42"
          ? [
              {
                id: id.padStart(24, "0"),
                finish: "plain",
                startPrice: "7500000",
                endsAt: "2099-01-01",
              },
            ]
          : [],
      );
    }),
  );
  const options = await fx.context.newPage();
  try {
    const albumUrl = `https://kosmora.io/albums/${ALBUM_A}`;
    await fx.page.route(albumUrl, (route) =>
      route.fulfill({ contentType: "text/html", body: fx.fixture("page") }),
    );
    const showCards = () =>
      fx.page.evaluate(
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
    await fx.page.goto("https://kosmora.io/collection");
    await showCards();
    const own = fx.page.locator("#card-42"),
      label = own.locator("[data-kosmore-card-overlays] .on-sale");
    await expect(label).toHaveText("For Sale");
    await expect(label).toHaveAttribute(
      "aria-label",
      /^You have this finish for sale on the market\b/,
    );
    await expect(own.locator("[data-kosmore-card-overlays] .signal-badge")).toHaveCount(4);
    await expect(fx.page.locator("#card-43 [data-kosmore-card-overlays] .auction")).toBeVisible();
    await expect(fx.page.locator("#card-43 [data-kosmore-card-overlays] .on-sale")).toHaveCount(0);
    const checkAlignment = async () => {
      const bounds = (await own.locator("[data-kosmore-card-overlays]").boundingBox())!,
        sale = (await label.boundingBox())!,
        icons = await own.locator("[data-kosmore-card-overlays] .top-row .signal-badge").all();
      expect(Math.abs(sale.x - bounds.x)).toBeLessThanOrEqual(1);
      for (const icon of icons) {
        const box = (await icon.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(bounds.x);
        expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width + 1);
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
              [...b.classList].find((c) => ["quest", "sale", "auction"].includes(c)),
            ),
          ),
      ).toEqual(["sale", "auction"]);
      const friend = (await own.locator(".bottom-row .friend").boundingBox())!;
      const quest = (await own.locator(".bottom-row .quest").boundingBox())!;
      expect(quest.x + quest.width).toBeLessThan(friend.x);
      expect(Math.abs(quest.y - friend.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(friend.x + friend.width - bounds.x - bounds.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(friend.y + friend.height - bounds.y - bounds.height)).toBeLessThanOrEqual(1);
      const right = (await icons.at(-1)!.boundingBox())!;
      expect(Math.abs(bounds.x + bounds.width - (right.x + right.width))).toBeLessThanOrEqual(1);
      expect(await label.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
        "rgb(0, 0, 0)",
      );
      expect(await label.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(255, 255, 255)");
      expect(await label.evaluate((el) => getComputedStyle(el).borderColor)).toBe(
        "rgb(255, 255, 255)",
      );
    };
    for (const width of [200, 160, 144]) {
      await own.evaluate((el, width) => (el.style.width = `${width}px`), width);
      await checkAlignment();
    }
    await mkdir("test-results/screenshots", { recursive: true });
    await fx.page.screenshot({
      path: "test-results/screenshots/for-sale-overlay.png",
    });
    // Overlay elements must not intercept the card's normal hover behavior.
    const labelBox = (await label.boundingBox())!;
    await fx.page.mouse.move(labelBox.x + labelBox.width / 2, labelBox.y + labelBox.height / 2);
    await expect(fx.page.locator("#kosmore-root h2")).toHaveText("Northern Lights");
    await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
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
    await expect(own.locator("[data-kosmore-card-overlays] .auction")).toBeVisible();
    await toggle.check();
    await options
      .locator("#card-overlays")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(label).toBeVisible();

    await fx.page.goto(albumUrl);
    await showCards();
    await expect(label).toBeVisible();
    await expect(label).toHaveCSS("background-color", "rgba(0, 0, 0, 0.62)");
    await expect(fx.page.locator("#card-43 .on-sale")).toHaveCount(0);
    await own.locator("footer").evaluate((footer) => {
      footer.style.minHeight = "55px";
    });
    for (const width of [200, 144]) {
      await own.evaluate((el, width) => (el.style.width = `${width}px`), width);
      const bounds = (await own.locator(".kc-img").boundingBox())!;
      const sale = (await label.boundingBox())!;
      expect(Math.abs(sale.x + sale.width / 2 - bounds.x - bounds.width / 2)).toBeLessThanOrEqual(
        1,
      );
      expect(Math.abs(sale.y + sale.height / 2 - bounds.y - bounds.height / 2)).toBeLessThanOrEqual(
        1,
      );
      expect(sale.width).toBeGreaterThan(45);
      await expect(label).toHaveText(/For Sale/i);
      expect(sale.width).toBeLessThan(bounds.width);
    }
    await expect(label).toHaveCSS("pointer-events", "auto");
    await fx.page.screenshot({
      path: "test-results/screenshots/album-for-sale-overlay.png",
    });
    await options.getByLabel("Enable card overlays", { exact: true }).uncheck();
    await expect(fx.page.locator("[data-kosmore-card-overlays]")).toHaveCount(0);
    await expect(toggle).toBeDisabled();
    expect(fx.writeRequests).toBe(0);
  } finally {
    await options.close();
    for (const handle of marketFixtures) await handle.evaluate((remove) => remove());
  }
});
test("market overlays show sale and listing prices at top right and quest before friends at bottom right with independent price switches", async () => {
  await fx.marketData(true, { last: () => "99000000" });
  await fx.worker.evaluate(async () => {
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
  await fx.page.route("**/api/cards/*/prices?**", async (route) => {
    const finish = new URL(route.request().url()).searchParams.get("finish");
    const data = prices(1);
    data.prices.sales[0].price = finish === "veil" ? "99000000" : "12000000";
    data.prices.sales[0].soldAt = new Date(
      Date.now() - (finish === "veil" ? 3600000 : 86400000),
    ).toISOString();
    await route.fulfill({ json: data });
  });
  await fx.page.route("**/api/auctions?**", async (route) => {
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
  const options = await fx.context.newPage();
  try {
    await fx.page.goto("https://kosmora.io/collection");
    const card = fx.page.locator(".kc-article"),
      overlay = card.locator("[data-kosmore-card-overlays]"),
      sale = overlay.locator(".top-row .sale"),
      gavel = overlay.locator(".top-row .auction");
    await expect(sale.locator(".badge-price")).toHaveText("$99");
    await expect(gavel.locator(".badge-price")).toHaveText("$8");
    await expect(overlay.locator(".bottom-row .quest")).toHaveCount(1);
    await expect(
      overlay.locator(".bottom-row .sale,.bottom-row .auction,.top-row .friend,.top-row .quest"),
    ).toHaveCount(0);
    const alignment = async () => {
      const bounds = (await overlay.boundingBox())!,
        history = (await sale.boundingBox())!,
        auction = (await gavel.boundingBox())!;
      const quest = (await overlay.locator(".bottom-row .quest").boundingBox())!;
      expect(Math.abs(history.y - bounds.y)).toBeLessThanOrEqual(1);
      expect(auction.x).toBeGreaterThan(history.x + history.width);
      expect(Math.abs(history.y - auction.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(auction.x + auction.width - bounds.x - bounds.width)).toBeLessThanOrEqual(1);
      const friend = (await overlay.locator(".bottom-row .friend").boundingBox())!;
      expect(quest.x + quest.width).toBeLessThan(friend.x);
      expect(Math.abs(quest.y - friend.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(friend.x + friend.width - bounds.x - bounds.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(friend.y + friend.height - bounds.y - bounds.height)).toBeLessThanOrEqual(1);
      for (const icon of await overlay.locator(".top-row .signal-badge").all())
        expect(Math.abs((await icon.boundingBox())!.y - bounds.y)).toBeLessThanOrEqual(1);
      expect(await gavel.evaluate((el) => getComputedStyle(el).borderColor)).toBe(
        "rgb(255, 113, 133)",
      );
    };
    await mkdir("test-results/screenshots", { recursive: true });
    for (const width of [270, 144]) {
      await fx.page
        .locator('a[href="/card/42"]')
        .evaluate((el, width) => (el.style.width = `${width}px`), width);
      await alignment();
      await card.screenshot({
        path: `test-results/screenshots/overlay-prices-${width}.png`,
      });
    }
    await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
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
    await options.getByRole("link", { name: "Card Overlays", exact: true }).click();
    await options.screenshot({
      path: "test-results/screenshots/overlay-price-settings.png",
    });
    await options.setViewportSize({ width: 390, height: 900 });
    await options.getByRole("link", { name: "Card Overlays", exact: true }).click();
    await options.screenshot({
      path: "test-results/screenshots/overlay-price-settings-390.png",
    });
    expect(await options.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await options.setViewportSize({ width: 1440, height: 1000 });
    await expect(lastPrice).toBeChecked();
    await expect(listingPrice).toBeChecked();
    await expect(
      options
        .locator("#card-overlays")
        .getByText("Show the selected sale price beside the gavel.", { exact: true }),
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
    await options.getByLabel("Show sale history icon on cards", { exact: true }).uncheck();
    await expect(lastPrice).toBeDisabled();
    await options.getByLabel("Show active auctions icon on cards", { exact: true }).uncheck();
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
    expect(fx.writeRequests).toBe(0);
  } finally {
    await options.close();
    await fx.page.unroute("**/api/cards/*/prices?**");
    await fx.page.unroute("**/api/auctions?**");
  }
});
test("saved settings independently remove the four card overlays in existing tabs", async () => {
  await fx.marketData();
  await fx.worker.evaluate(async () => {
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
  await fx.worker.evaluate(async () => {
    await chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "",
        families: ["Astronomy"],
      },
    });
  });
  await fx.page.goto("https://kosmora.io/collection");
  await expect(fx.page.locator("[data-kosmore-card-overlays] .sale")).toBeVisible();
  await expect(fx.page.locator("[data-kosmore-card-overlays] .auction")).toBeVisible();
  await expect(fx.page.locator("[data-kosmore-card-overlays] .friend")).toBeVisible();
  const options = await fx.context.newPage();
  await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
  await options.getByLabel("Show sale history icon on cards", { exact: true }).uncheck();
  await options
    .locator("#card-overlays")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await expect(fx.page.locator("[data-kosmore-card-overlays] .sale")).toHaveCount(0);
  await expect(fx.page.locator("[data-kosmore-card-overlays] .auction")).toBeVisible();
  await options.getByLabel("Show active auctions icon on cards", { exact: true }).uncheck();
  await options
    .locator("#card-overlays")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await expect(fx.page.locator("[data-kosmore-card-overlays] .auction")).toHaveCount(0);
  await expect(fx.page.locator("[data-kosmore-card-overlays] .friend")).toBeVisible();
  await options.getByLabel("Show interested friends icon on cards", { exact: true }).uncheck();
  await options
    .locator("#card-overlays")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await expect(fx.page.locator("[data-kosmore-card-overlays] .quest")).toBeVisible();
  await options.getByLabel("Show quest icon on cards", { exact: true }).uncheck();
  await options
    .locator("#card-overlays")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await expect(fx.page.locator("[data-kosmore-card-overlays]")).toHaveCount(0);
  await options.close();
  expect(fx.writeRequests).toBe(0);
});
test("popup dimensions and dismiss delay save, cancel and apply in an open tab", async () => {
  await mkdir("test-results/screenshots", { recursive: true });
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-article").hover();
  const popup = fx.page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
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
      options.getByRole("region", { name: "tooltip settings", exact: true }).getByRole("status"),
    ).toContainText("Choose a tooltip width");
    await width.fill("560");
    await height.fill("760");
    await dismiss.fill("1200");
    await options
      .locator("#hover-tooltip")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(
      options.getByRole("region", { name: "tooltip settings", exact: true }).getByRole("status"),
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
  expect(fx.writeRequests).toBe(0);
});
test("the configured dismiss delay starts after leaving and cancels on reentry", async () => {
  await fx.marketData();
  await fx.worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": { ...settings, dismissDelayMs: 1000 },
    });
  });
  await fx.page.goto("https://kosmora.io/collection");
  const card = fx.page.locator(".kc-article"),
    popup = fx.page.locator("#kosmore-root");
  await card.hover();
  await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
  await fx.page.mouse.move(10, 10);
  await fx.page.waitForTimeout(350);
  await expect(popup).toBeVisible();
  await card.hover();
  await fx.page.waitForTimeout(750);
  await expect(popup).toBeVisible();
  await fx.page.mouse.move(10, 10);
  await expect(popup).toHaveCount(0);
  expect(fx.writeRequests).toBe(0);
});
test("a pinned popup drags, stays visible, and updates cards without moving or accepting stale results", async () => {
  await fx.marketData();
  await fx.pulsarSettings({ hoverTooltipHotkeys: fx.shortcutBindings({ refresh: "KeyR" }) });
  await mkdir("test-results/screenshots", { recursive: true });
  fx.holdSlow = true;
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await fx.page.locator(".ko-grid-open").first().hover();
  const popup = fx.page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await expect(popup.getByRole("button", { name: "Unpin popup", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const before = (await popup.boundingBox())!;
  const header = (await popup.locator(".top").boundingBox())!;
  await fx.page.mouse.move(header.x + 8, header.y + 8);
  await fx.page.mouse.down();
  await fx.page.mouse.move(1020, 45, { steps: 8 });
  await fx.page.mouse.up();
  const moved = (await popup.boundingBox())!;
  expect(moved.x).toBeGreaterThan(before.x + 100);
  await popup.getByRole("tab", { name: "Trade", exact: true }).click();
  await fx.page.mouse.move(10, 10);
  await expect(popup).toBeVisible();
  await fx.page.locator(".ko-grid-open").nth(3).hover();
  await expect(popup.locator("h2")).toHaveText("Andromeda");
  await expect(popup.locator(".subtitle")).toContainText("No. 46");
  await expect(popup.getByRole("tab", { name: "Trade", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(popup.getByRole("button", { name: "Unpin popup", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await fx.page.waitForTimeout(700);
  await expect(popup.locator(".subtitle")).toContainText("No. 46");
  const updated = (await popup.boundingBox())!;
  expect(updated).toEqual(moved);
  await popup.getByRole("tab", { name: "Market", exact: true }).click();
  await fx.refreshTooltip(popup);
  await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
  expect(await popup.boundingBox()).toEqual(moved);
  await fx.page.screenshot({ path: "test-results/screenshots/pinned-popup.png" });
  await fx.page.evaluate(() => {
    document.querySelectorAll(".ko-grid > li")[3].remove();
  });
  await expect(popup).toBeVisible();
  await fx.page.setViewportSize({ width: 650, height: 700 });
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
  await fx.page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await fx.page.setViewportSize({ width: 1440, height: 1000 });
  expect(fx.writeRequests).toBe(0);
});
