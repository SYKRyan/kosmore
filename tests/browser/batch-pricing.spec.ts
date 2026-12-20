import { mockServiceCard, mockServiceCards } from "./service-card";
import { serviceDetails } from "../fixtures/services";
import { parseServicesCard } from "../../src/shared/services";
import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

import { myListing, myListingPage } from "../fixtures/my-listings";
import { COPY_A, COPY_B } from "../fixtures/data";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();

test("Every Card quick prices fill shared rows, cap single buttons at half width, and center Duration in the wide layout", async () => {
  await fx.pulsarSettings({ showSalesMedian: true, salesDiscountEnabled: true });
  await fx.page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
  const globals = fx.page.locator(".bsell-globals");
  const panel = globals.locator("[data-kosmore-batch-prices]");
  const buttons = panel.locator(".buttons > *");
  await expect(panel.getByText("Quick Prices", { exact: true })).toBeVisible();
  await expect(buttons).toHaveCount(6);
  await expect(
    buttons.last().getByRole("button", { name: "Custom Pricing", exact: true }),
  ).toBeVisible();
  const originalViewport = fx.page.viewportSize()!;
  try {
    for (const width of [1100, 585, 390, 320]) {
      await fx.page.setViewportSize({ width, height: 900 });
      const duration = (await globals.locator(".fld").first().boundingBox())!;
      const every = (await globals.locator(".fld").last().boundingBox())!;
      if (width >= 900) {
        expect(every.x).toBeGreaterThan(duration.x + duration.width);
        expect(
          Math.abs(duration.y + duration.height / 2 - every.y - every.height / 2),
        ).toBeLessThan(1);
      } else {
        expect(every.y).toBeGreaterThan(duration.y + duration.height);
      }
      const rows = new Map<number, DOMRect[]>();
      for (const box of await buttons.evaluateAll((nodes) =>
        nodes.map((node) => node.getBoundingClientRect().toJSON()),
      )) {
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
    await fx.page.setViewportSize(originalViewport);
  }
});

test("Every Card quick prices include filtered and offscreen cards and flag missing values", async () => {
  await fx.pulsarSettings({
    showSalesMedian: true,
    salesMedianAdjustment: -1,
    salesLastSaleSetsPrice: false,
  });
  const details = serviceDetails("46");
  const fixture = await mockServiceCards(fx.worker, [
    { card: parseServicesCard(serviceDetails("42"), "42") },
    {
      card: parseServicesCard(
        {
          ...details,
          sales: {
            ...details.sales,
            fullart: { ...details.sales.plain, last30Days: { count: 3, median: "18000000" } },
          },
          auctions: [{ ...details.auctions[0], finish: "fullart", price: "20000000" }],
        },
        "46",
      ),
    },
  ]);
  try {
    await fx.page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
    const panel = fx.page.locator(".bsell-globals .bsell-all + [data-kosmore-batch-prices]");
    const custom = panel.getByRole("button", { name: "Custom Pricing" });
    await expect(custom).toBeVisible();
    await expect(panel.getByRole("button", { name: "Last Sale", exact: true })).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "Discount", exact: true })).toHaveCount(0);
    await expect(custom).toBeEnabled();
    const rows = fx.page.locator(".bsell-row");
    await fx.page.evaluate(() => {
      const row = document.querySelector<HTMLElement>(".bsell-row:last-child")!;
      const list = row.parentElement!;
      row.remove();
      row.style.marginTop = "200vh";
      const notice = document.createElement("p");
      notice.className = "bsell-shown";
      const showAll = document.createElement("button");
      showAll.className = "link-btn";
      showAll.onclick = () => {
        list.append(row);
        notice.remove();
      };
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
    await expect(warnings.getByRole("listitem")).toHaveText([
      "No Median available",
      "No rule returned a price.",
    ]);
    await expect(rows.first().locator("input")).toHaveValue("12.00");
    await expect(panel.getByRole("status")).toContainText(
      "Some cards did not have an available value",
    );
    await rows.first().locator("input").fill("7");
    await expect(warnings).toHaveCount(0);
    // Other rows keep their own no-price warnings until they are edited.
    await rows.nth(1).locator("input").fill("17.0");
    await expect(panel.getByRole("status")).toBeHidden();
    await panel.getByRole("button", { name: "Lowest Listed", exact: true }).click();
    await expect(rows.nth(1).locator("input")).toHaveValue("20");
    await fx.pulsarSettings({ salesLastSaleSetsPrice: true });
    await panel.getByRole("button", { name: "Last Sale", exact: true }).click();
    await expect(rows.nth(1).locator("input")).toHaveValue("6.5");
    await expect(fx.page.locator("body")).not.toHaveAttribute("data-submitted", "true");
  } finally {
    await fixture.evaluate((remove) => remove());
  }
});

test("Every Card retains distinct missing sources when a later quick price succeeds", async () => {
  await fx.pulsarSettings({ showSalesMedian: true });
  const details = serviceDetails("46");
  const fixture = await mockServiceCard(
    fx.worker,
    parseServicesCard(
      {
        ...details,
        auctions: [{ ...details.auctions[0], finish: "fullart", price: "20000000" }],
      },
      "46",
    ),
  );
  try {
    await fx.page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
    const panel = fx.page.locator("[data-kosmore-batch-prices]");
    await expect(panel.getByRole("button", { name: "Median", exact: true })).toBeVisible();
    await panel.evaluate((host) => {
      const buttons = [...host.shadowRoot!.querySelectorAll<HTMLButtonElement>(".buttons button")];
      for (const label of ["Last Sale", "Median", "Last Sale", "Custom Pricing", "Lowest Listed"])
        buttons.find((button) => button.textContent === label)!.click();
    });
    const row = fx.page.locator(".bsell-row").nth(1);
    const list = row.getByRole("list", { name: "Unavailable quick prices" });
    await expect(row.locator("input")).toHaveValue("20");
    const success = row.locator("[data-kosmore-price-source]");
    await expect(success).toHaveText("Lowest Listed · 20 Kosmo");
    await expect(success).toHaveCSS("color", "rgb(130, 223, 162)");
    await expect(list.getByRole("listitem")).toHaveText([
      "No Last Sale available",
      "No Median available",
      "No rule returned a price.",
    ]);
    await expect(list.locator("li > svg")).toHaveCount(3);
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
    await fx.page.locator(".bsell-all").getByRole("button", { name: "Suggested prices" }).click();
    await expect(success).toHaveText("Suggested prices · 18.00 Kosmo");
    const other = fx.page.locator(".bsell-row").first().locator("[data-kosmore-price-source]");
    await expect(other).toHaveText("Suggested prices · 18.00 Kosmo");
    await row.locator("input").fill("21");
    await expect(success).toHaveCount(0);
    await expect(other).toHaveCount(1);
  } finally {
    await fixture.evaluate((remove) => remove());
  }
});

test("my last listing fills only its card, shares sale settings, and uses starting prices on both sale screens", async () => {
  let reads = 0;
  await fx.page.route("**/api/me/auctions?**", (route) => {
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
  const options = await fx.context.newPage();
  try {
    await fx.worker.evaluate(async () => {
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
    await fx.page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
    const first = fx.page.locator(".bsell-row").nth(0),
      second = fx.page.locator(".bsell-row").nth(1);
    await expect(first.locator(".price-badge.history")).toContainText("—");
    expect(reads).toBe(0);
    await fx.page.route("**/api/market/listings/batch", (route) =>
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
    await fx.page.evaluate(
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
    await expect(first.getByRole("button", { name: /^My Last Listing: \$17/ })).toBeEnabled();
    await expect(second.getByRole("button", { name: /^My Last Listing: \$23/ })).toBeEnabled();
    expect(reads).toBe(0);
    await expect(first.locator("input")).toHaveValue("12.00");
    await first.getByRole("button", { name: /^My Last Listing: \$17/ }).click();
    await expect(first.locator("input")).toHaveValue("17.123456");
    await expect(second.locator("input")).toHaveValue("12.00");
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#sales-overlay`);
    const group = options.locator("#sales-overlay"),
      adjust = group.getByLabel("My Last Listing price adjustment", {
        exact: true,
      });
    await expect(adjust).toHaveValue("0");
    await adjust.fill("-0.123456");
    await adjust.press("Enter");
    await expect(group.locator(":scope > .settings-status")).toHaveText("Saved.");
    await first.getByRole("button", { name: /^My Last Listing: \$17/ }).click();
    await expect(first.locator("input")).toHaveValue("17");
    await fx.page.getByRole("button", { name: "My Last Listing", exact: true }).click();
    await expect(second.locator("input")).toHaveValue("22.876544");
    const click = group.getByRole("checkbox", {
      name: "Set price when My Last Listing is clicked",
      exact: true,
    });
    await click.uncheck();
    await expect(adjust).toBeDisabled();
    await expect(first.locator(".price-badge.history")).toHaveAttribute("role", "img");
    await click.check();
    await mkdir("test-results/screenshots", { recursive: true });
    await fx.page.screenshot({
      path: "test-results/screenshots/my-last-listing-batch.png",
    });
    await group.screenshot({
      path: "test-results/screenshots/my-last-listing-settings.png",
    });
    await fx.page.goto("https://kosmora.io/market/sell?subject=42");
    await fx.page.getByRole("button", { name: "Verify account" }).click();
    const start = fx.page.getByTestId("sell-start"),
      badge = fx.page.getByRole("button", { name: /^My Last Listing: \$17/ });
    await expect(badge).toBeEnabled();
    await badge.click();
    await expect(start).toHaveValue("17");
    await expect(fx.page.getByTestId("t3-sell-reserve")).toHaveValue("20");
    await start.evaluate((el) => el.setAttribute("readonly", ""));
    await expect(badge).toBeDisabled();
    await expect(fx.page.locator("body")).not.toHaveAttribute("data-submitted", "true");
    expect(fx.writeRequests).toBe(0);
    fx.account = "OtherPlayer";
    await fx.page.evaluate(() => fetch("/api/me").then((r) => r.json()));
    await expect(fx.page.locator(".price-badge.history")).toHaveText(
      /^My Last Listing: (?:—|No recorded listing)$/,
    );
    expect(reads).toBe(0);
    await group.getByLabel("Show My Last Listing price", { exact: true }).uncheck();
    await group.getByRole("switch", { name: "Show Custom Pricing button", exact: true }).uncheck();
    await expect(fx.page.locator("[data-kosmore-sales-overlay]")).toHaveCount(0);
  } finally {
    await fx.page.unroute("**/api/market/listings/batch");
    await options.close();
    await fx.page.unroute("**/api/me/auctions?**");
  }
});

test("listing performance: confirmed writes update the saved sale price without history reads", async () => {
  let reads = 0;
  await fx.page.route("**/api/me/auctions?**", (route) => {
    reads++;
    return route.fulfill({ json: myListingPage([myListing(4000, "42")]) });
  });
  await fx.page.route("https://kosmora.io/api/auctions", (route) =>
    route.fulfill({
      json: {
        auctionId: myListing(4001).id,
        subjectId: "42",
        startPrice: "29000000",
      },
    }),
  );
  await fx.page.route("**/api/auctions/" + myListing(4001).id, (route) =>
    route.fulfill({
      json: { auction: myListing(4001, "42", { startPrice: "29000000" }) },
    }),
  );
  await fx.page.route("https://kosmora.io/api/auctions/quote", (route) =>
    route.fulfill({ json: { auctionId: myListing(4001).id } }),
  );
  try {
    await fx.worker.evaluate(async () => {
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
    await fx.page.goto("https://kosmora.io/market/sell?subject=42");
    const badge = fx.page.locator("[data-kosmore-sales-overlay] .price-badge.history");
    await expect(badge).toContainText("—");
    expect(reads).toBe(0);
    await fx.page.getByRole("button", { name: "Verify account" }).click();
    await expect(badge).toContainText("No recorded listing");
    await fx.page.reload();
    await fx.page.getByRole("button", { name: "Verify account" }).click();
    await expect(badge).toContainText("No recorded listing");
    expect(reads).toBe(0);
    await fx.page.getByTestId("sell-start").fill("99");
    await fx.page.evaluate(() =>
      fetch("/api/auctions/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }),
    );
    await fx.page.waitForTimeout(180);
    expect(reads).toBe(0);
    await fx.page.evaluate(() =>
      fetch("/api/auctions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }),
    );
    await expect(badge).toContainText("$29");
    expect(reads).toBe(0);
    await expect(fx.page.getByTestId("sell-start")).toHaveValue("99");
    await badge.click();
    await expect(fx.page.getByTestId("sell-start")).toHaveValue("29");
    await expect(fx.page.locator("body")).not.toHaveAttribute("data-submitted", "true");
    await mkdir("test-results/screenshots", { recursive: true });
    await fx.page.screenshot({
      path: "test-results/screenshots/last-listing-cached-single.png",
    });
  } finally {
    await fx.page.unroute("**/api/me/auctions?**");
    await fx.page.unroute("https://kosmora.io/api/auctions");
    await fx.page.unroute("https://kosmora.io/api/auctions/quote");
    await fx.page.unroute("**/api/auctions/" + myListing(4001).id);
  }
});

test("card and sales overlays remain independent of the hover-tooltip switch", async () => {
  await fx.marketData();
  await fx.worker.evaluate(async () => {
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
  await fx.page.goto("https://kosmora.io/collection");
  const quest = fx.page.locator("[data-kosmore-card-overlays] .quest");
  await expect(quest).toBeVisible();
  await fx.page.locator(".kc-article").hover();
  await expect(fx.page.locator("#kosmore-root")).toHaveCount(0);
  await fx.page.goto(`https://kosmora.io/market/sell?subject=42&instance=${COPY_A}`);
  const sales = fx.page.locator("[data-kosmore-sales-overlay]");
  await expect(sales.getByRole("button", { name: /^Last Sale/ })).toBeEnabled();
  await expect(sales.getByRole("button", { name: /^Lowest Listed/ })).toBeEnabled();
  await fx.worker.evaluate(async () => {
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
  await fx.page.goto("https://kosmora.io/collection");
  await expect(quest).toHaveCount(0);
  expect(fx.writeRequests).toBe(0);
});

test("single-sale badges share settings and respect click toggles, visibility, readonly inputs and minimum prices", async () => {
  const details = serviceDetails("42");
  details.sales.plain.lastSale.price = "12000000";
  details.auctions[0].price = "10000000";
  const fixture = await mockServiceCard(fx.worker, parseServicesCard(details, "42"));
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
    const settings = options.locator("#sales-overlay");
    await settings.getByLabel("Last Sale price adjustment", { exact: true }).fill("-1");
    await settings.getByLabel("Lowest Listed price adjustment", { exact: true }).fill("2");
    await options.keyboard.press("Enter");
    await expect(settings.locator(":scope > .settings-status")).toHaveText("Saved.");
    await fx.page.goto(`https://kosmora.io/market/sell?subject=42&instance=${COPY_A}`);
    const input = fx.page.getByTestId("sell-start"),
      widget = fx.page.locator("[data-kosmore-sales-overlay]");
    await widget.getByRole("button", { name: /^Last Sale: \$12/ }).click();
    await expect(input).toHaveValue("11");
    await widget.getByRole("button", { name: /^Lowest Listed: \$10/ }).click();
    await expect(input).toHaveValue("12");
    expect(
      await fx.page.evaluate(
        () =>
          (window as unknown as { priceModel: Record<string, string> }).priceModel[
            "Starting price"
          ],
      ),
    ).toBe("12");
    await expect(fx.page.getByTestId("t3-sell-reserve")).toHaveValue("20");
    await input.evaluate((el) => {
      (el as HTMLInputElement).readOnly = true;
    });
    await expect(widget.getByRole("button", { name: /^Last Sale/ })).toBeDisabled();
    await input.evaluate((el) => {
      (el as HTMLInputElement).readOnly = false;
    });
    await expect(widget.getByRole("button", { name: /^Last Sale/ })).toBeEnabled();
    await mkdir("test-results/screenshots", { recursive: true });
    await fx.page.screenshot({
      path: "test-results/screenshots/sales-badges-single.png",
    });
    await settings.getByLabel("Last Sale price adjustment", { exact: true }).fill("-20");
    await options.keyboard.press("Enter");
    await expect(settings.locator(":scope > .settings-status")).toHaveText("Saved.");
    await widget.getByRole("button", { name: /^Last Sale/ }).click();
    await expect(input).toHaveValue("1");
    await expect(widget.locator("[data-kosmore-price-source]")).toContainText(
      "Starting price set to 1 Kosmo",
    );
    await settings
      .getByRole("checkbox", {
        name: "Set price when Last Sale is clicked",
        exact: true,
      })
      .uncheck();
    await expect(settings.getByLabel("Last Sale price adjustment", { exact: true })).toBeDisabled();
    await expect(widget.locator(".sale")).toContainText("$12");
    await expect(widget.getByRole("button", { name: /^Last Sale/ })).toHaveCount(0);
    await widget.locator(".sale").click();
    await expect(input).toHaveValue("1");
    await settings.getByRole("switch", { name: "Show Lowest Listed price", exact: true }).uncheck();
    await expect(
      settings.getByRole("checkbox", {
        name: "Set price when Lowest Listed is clicked",
        exact: true,
      }),
    ).toBeDisabled();
    await expect(widget.locator(".auction")).toHaveCount(0);
    await settings.getByRole("switch", { name: "Enable sales overlay", exact: true }).uncheck();
    await expect(settings).toHaveClass(/settings-group-disabled/);
    await expect(settings.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
    await expect(widget).toHaveCount(0);
    await options.reload();
    await expect(settings.getByLabel("Last Sale price adjustment", { exact: true })).toHaveValue(
      "-20",
    );
    await expect(
      settings.getByRole("switch", {
        name: "Enable sales overlay",
        exact: true,
      }),
    ).not.toBeChecked();
    await expect(fx.page.locator("body")).not.toHaveAttribute("data-submitted", "true");
    expect(fx.writeRequests).toBe(0);
  } finally {
    await fixture.evaluate((remove) => remove());
    await options.close();
  }
});
test("Discount type preserves saved settings and verified sell screens omit the history refresh", async () => {
  await fx.pulsarSettings({
    salesDiscountEnabled: true,
    salesDiscountMode: "percent",
    salesDiscountAmount: 18,
  });
  const options = await fx.context.newPage();
  let historyReads = 0;
  await fx.page.route("**/api/me/auctions?**", (route) => {
    historyReads++;
    return route.abort();
  });
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#sales-overlay`);
    const sales = options.locator("#sales-overlay");
    const type = sales.getByRole("group", { name: "Discount type", exact: true });
    const flat = type.getByRole("radio", { name: "Flat", exact: true });
    const percent = type.getByRole("radio", { name: "Percent", exact: true });
    await expect(percent).toBeChecked();
    await percent.press("ArrowLeft");
    await expect(flat).toBeChecked();
    await percent.click();
    await expect(percent).toBeChecked();
    await flat.click();
    await expect(sales.getByRole("status")).toContainText("Saved");
    await options.reload();
    await expect(flat).toBeChecked();
    await expect(percent).not.toBeChecked();
    await expect(sales.getByLabel("Amount", { exact: true })).toHaveValue("18");
    for (const path of ["/market/sell?subject=42", "/market/sell/batch?s=42.v,46.f"]) {
      await fx.page.goto("https://kosmora.io" + path);
      const row = fx.page.locator("[data-kosmore-sales-overlay]").first();
      await expect(row.locator(".price-badge.history")).toContainText("No recorded listing");
      await expect(row.getByRole("button", { name: "Refresh my listing history" })).toHaveCount(0);
    }
    expect(historyReads).toBe(0);
  } finally {
    await fx.page.unroute("**/api/me/auctions?**");
    await options.close();
  }
});

test("Quick Prices retain their order and nodes through refreshes, and rarity warnings leave submission available", async () => {
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
    const settings = options.locator("#sales-overlay"),
      quickSwitch = settings.getByRole("switch", {
        name: "Show Custom Quick Prices",
        exact: true,
      });
    await expect(quickSwitch).not.toBeChecked();
    const discount = settings.getByRole("switch", {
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
    const secondPrice = quick.getByRole("listitem").nth(1);
    const firstBox = (await firstPrice.boundingBox())!;
    expect((await secondPrice.boundingBox())!.y).toBe(firstBox.y);
    expect(firstBox.height).toBeLessThanOrEqual(48);
    await options.setViewportSize({ width: 320, height: 820 });
    expect((await secondPrice.boundingBox())!.y).toBeGreaterThan(
      (await firstPrice.boundingBox())!.y,
    );
    expect(await quick.evaluate((group) => group.scrollWidth <= group.clientWidth)).toBe(true);
    for (const action of await firstPrice.getByRole("button").all()) {
      const box = (await action.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
    await options.setViewportSize({ width: 1440, height: 1000 });
    await expect(firstPrice.getByRole("button").first()).toHaveAccessibleName("Remove price 1");
    await expect(firstPrice.getByRole("button").first().locator("svg")).toBeVisible();
    await firstPrice.getByRole("button").first().hover();
    await expect(firstPrice.getByRole("button").first()).toHaveCSS("color", "rgb(255, 118, 126)");
    await expect(firstPrice.getByRole("button").nth(1)).toHaveAccessibleName("Move price 1 up");
    await quick.getByRole("button", { name: "Move price 2 up" }).click();
    await quick.getByRole("button", { name: "Remove price 3" }).click();
    await settings.getByRole("switch", { name: "Use Custom Rarity Minimums" }).check();
    const minimums = settings.getByRole("group", {
      name: "Use Custom Rarity Minimums",
    });
    const commonBox = (await minimums.getByLabel("Common", { exact: true }).boundingBox())!,
      uncommonBox = (await minimums.getByLabel("Uncommon", { exact: true }).boundingBox())!;
    expect(uncommonBox.y).toBeGreaterThan(commonBox.y + commonBox.height);
    const epic = minimums.getByLabel("Epic", { exact: true });
    await expect(epic).toHaveValue("20");
    await epic.fill("19");
    await epic.blur();
    await expect(epic).toHaveAttribute("aria-invalid", "true");
    await epic.fill("40");
    await epic.press("Enter");
    await expect(settings.getByRole("status")).toContainText("Saved");
    await fx.page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
    const row = fx.page.locator(".bsell-row").first(),
      prices = row.getByRole("region", { name: "Quick Prices" }).getByRole("button"),
      start = row.getByRole("textbox", { name: /Starting price/ }),
      refresh = row.getByRole("button", { name: "Refresh my listing history" });
    await start.evaluate((input) => {
      const box = document.createElement("span");
      box.className = "bsell-input";
      input.before(box);
      box.append(input);
    });
    await fx.page.getByTestId("submit-sales").evaluate((button) => {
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
    await fx.page.addStyleTag({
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
    await expect(overlay.locator(".quick-prices-label:has(+ .badges + .quick-prices)")).toHaveText(
      "Quick Prices",
    );
    await prices.first().evaluate((node) => node.setAttribute("data-test-original", ""));
    await expect(refresh).toHaveCount(0);
    await settings.getByLabel("Last Sale price adjustment", { exact: true }).fill("-1");
    await options.keyboard.press("Enter");
    await expect(settings.getByRole("status")).toContainText("Saved");
    await expect(prices.first()).toHaveAttribute("data-test-original", "");
    const rowWarning = overlay.locator('[data-kosmore-sales-warning="row"]');
    const controlsOffset = () =>
      row.evaluate((element) => {
        const box = element.querySelector(".bsell-input")!.getBoundingClientRect();
        const tools = element.querySelector(".suggested")!.getBoundingClientRect();
        return tools.y - box.y;
      });
    await start.fill("50");
    await expect(rowWarning).toHaveCount(0);
    const offset = await controlsOffset();
    await prices.first().click();
    await expect(start).toHaveValue("20");
    await expect(row.locator("[data-kosmore-price-source]")).toHaveText(
      "Quick Price $2.25 · 20 Kosmo",
    );
    await expect(rowWarning).toHaveText("Below Epic minimum of 40");
    await expect(rowWarning).toHaveCSS("color", "rgb(255, 130, 139)");
    expect(await controlsOffset()).toBeCloseTo(offset, 1);
    const startBox = (await start.boundingBox())!,
      warningBox = (await rowWarning.boundingBox())!;
    expect(warningBox.y).toBeGreaterThanOrEqual(startBox.y + startBox.height);
    const submit = fx.page.getByRole("button", {
        name: "Put on sale",
        exact: true,
      }),
      summary = fx.page.locator('.bsell-bar > button + [data-kosmore-sales-warning="summary"]');
    await expect(summary).toHaveText("Some cards are below their configured minimums");
    const summaryBox = (await summary.boundingBox())!,
      submitBox = (await submit.boundingBox())!;
    await expect(summary).toHaveCSS("text-align", "end");
    expect(summaryBox.y - submitBox.y - submitBox.height).toBeCloseTo(4, 0);
    await prices.last().click();
    await expect(start).toHaveValue("50");
    await expect(row.locator("[data-kosmore-price-source]")).toHaveText(
      "Quick Price $50 · 50 Kosmo",
    );
    await expect(rowWarning).toHaveCount(0);
    await expect(summary).toHaveCount(0);
    await start.fill("30");
    await expect(rowWarning).toBeVisible();
    await expect(summary).toBeVisible();
    await submit.click();
    await expect(fx.page.locator("body")).toHaveAttribute("data-submitted", "true");
    expect(fx.writeRequests).toBe(0);
  } finally {
    await options.close();
  }
});
