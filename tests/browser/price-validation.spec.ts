import { test, expect } from "@playwright/test";
import { resolve } from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { launchTestBrowser } from "./browser";
import { connectFixture, service } from "./service-backend";
import { face } from "../fixtures/data";
import { singleSellFixture } from "../fixtures/sell-many";
import { serviceDetails } from "../fixtures/services";
import { parseServicesCard } from "../../src/shared/services";

test("mixed grid restores unchanged prices in place and marks only unsuccessful checks", async () => {
  const profile = await mkdtemp(resolve(tmpdir(), "kosmore-validate-"));
  const bundle = resolve("dist");
  const context = await launchTestBrowser(profile, {
    channel: "chromium",
    headless: true,
    args: ["--disable-extensions-except=" + bundle, "--load-extension=" + bundle],
  });
  try {
    const worker = context.serviceWorkers()[0];
    await connectFixture(worker, context);
    const ids = ["101", "102", "103", "104", "105"];
    const cards = ids.map((id) => {
      const details = serviceDetails(id);
      details.auctions[0].price = "9000000";
      details.sales.plain.lastSale.price = "18000000";
      return parseServicesCard(details, id);
    });
    const fixture = await worker.evaluateHandle(
      async ({ cards, service }) => {
        const settings = (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"];
        await chrome.storage.local.set({
          "kosmore.settings": {
            ...(settings as object),
            showSaleHistoryOverlay: true,
            showLastSalePriceOverlay: true,
          },
        });
        const now = Date.now();
        await new Promise<void>((done, fail) => {
          const req = indexedDB.open("kosmore.services", 2);
          req.onerror = () => fail(req.error);
          req.onsuccess = () => {
            const tx = req.result.transaction("cards", "readwrite");
            for (const card of cards) {
              const fresh = card.id === "101" || card.id === "105";
              tx.objectStore("cards").put({
                key: JSON.stringify([service, card.id]),
                card,
                fetchedAt: now - (fresh ? 0 : 360000),
                freshUntil: now + (card.id === "105" ? 3500 : fresh ? 300000 : -60000),
              });
            }
            tx.oncomplete = () => {
              req.result.close();
              done();
            };
            tx.onabort = () => fail(tx.error);
          };
        });
        let release!: () => void;
        const wait = new Promise<void>((resolve) => {
          release = resolve;
        });
        const original = globalThis.fetch;
        const times: Record<string, number> = {};
        globalThis.fetch = async (input, init) => {
          const response = await original(input, init);
          if (String(input) !== service + "/v1/cards/details") return response;
          const data = await response.json();
          await wait;
          for (const row of data.cards) {
            times[row.id] = Date.now();
            row.fetchedAtUtc = new Date().toISOString();
            row.freshUntilUtc = new Date(Date.now() + 300000).toISOString();
            if (row.id === "103") row.details.auctions[0].price = "11000000";
            if (row.id === "104") row.status = "unavailable";
          }
          if (data.cards.some((r: { id: string }) => r.id === "105"))
            return Response.json({}, { status: 429, headers: { "Retry-After": "120" } });
          return Response.json({ ...data, retryAfterSeconds: 120 });
        };
        return { release, times };
      },
      { cards, service },
    );
    const native: string[] = [];
    await context.route("https://kosmora.io/**", (route) => {
      if (route.request().isNavigationRequest()) {
        if (route.request().url().includes("/market/sell"))
          return route.fulfill({ contentType: "text/html", body: singleSellFixture("102") });
        if (route.request().url().includes("tooltip"))
          return route.fulfill({
            contentType: "text/html",
            body: '<main><a href="/card/102">' + face("102") + "</a></main>",
          });
        return route.fulfill({
          contentType: "text/html",
          body:
            "<style>main{display:grid;grid-template-columns:repeat(5,1fr)}article{height:240px}</style><main>" +
            ids.map((id) => face(id)).join("") +
            "</main>",
        });
      }
      if (route.request().url().includes("/api/")) native.push(route.request().url());
      return route.fulfill({ status: 204 });
    });
    const page = await context.newPage();
    await page.goto("https://kosmora.io/collection");
    const prices = page.locator("[data-price-status]");
    await expect(prices).toHaveCount(10);
    const tile = (i: number) => page.locator(".kc-article").nth(i);
    await expect(tile(0).locator('[data-price-status="fresh"]')).toHaveCount(2);
    await expect(tile(1).locator('[data-price-status="pending"]')).toHaveCount(2);
    const unchanged = tile(1).locator(".auction");
    await expect(unchanged).toHaveCSS("opacity", "1");
    await worker.evaluate(async () => {
      const key = "kosmore.settings";
      const saved = await chrome.storage.local.get(key);
      await chrome.storage.local.set({
        [key]: {
          ...(saved[key] as object),
          enabled: true,
          showSalesMyLastListing: false,
          salesDiscountEnabled: false,
          salesCustomPricingEnabled: false,
          showSalesLastSale: true,
          showSalesLowestListing: true,
        },
      });
    });
    const sales = await context.newPage();
    await sales.goto("https://kosmora.io/market/sell");
    const price = sales.locator("[data-kosmore-sales-overlay] .auction");
    await expect(price).toHaveAttribute("data-price-status", "pending");
    await expect(price).toHaveAttribute("role", "img");
    const tooltip = await context.newPage();
    await tooltip.goto("https://kosmora.io/collection?tooltip");
    await tooltip.locator(".kc-article").hover();
    const listed = tooltip.locator("#kosmore-root .listed-for");
    await expect(listed).toHaveAttribute("data-price-status", "pending");
    await page.bringToFront();
    const settled = await unchanged.evaluateHandle((node) => {
      const result = { at: 0, original: node };
      const observer = new MutationObserver(() => {
        if (node.getAttribute("data-price-status") === "fresh") {
          result.at = Date.now();
          observer.disconnect();
        }
      });
      observer.observe(node, { attributes: true });
      return result;
    });
    await fixture.evaluate((f) => f.release());
    await expect(tile(1).locator('[data-price-status="fresh"]')).toHaveCount(2);
    await expect(unchanged).toHaveAttribute("aria-description", /Last checked/);
    const recovered = await settled.evaluate((r) => ({
      at: r.at,
      connected: r.original.isConnected,
    }));
    const validated = await fixture.evaluate((f) => f.times["102"]);
    expect(recovered.connected).toBe(true);
    expect(recovered.at - validated).toBeGreaterThanOrEqual(0);
    expect(recovered.at - validated).toBeLessThanOrEqual(250);
    console.log("Unchanged badge recovery ms", recovered.at - validated);
    await expect(listed).toHaveAttribute("data-price-status", "fresh");
    await expect(price).toHaveAttribute("data-price-status", "fresh");
    await expect(price).toHaveJSProperty("tagName", "BUTTON");
    await expect(tile(2).locator(".auction")).toContainText("$11");
    await expect(tile(3).locator('[data-price-status="deferred"]')).toHaveCount(2);
    await expect(tile(4).locator('[data-price-status="deferred"]')).toHaveCount(2);
    await expect(tile(4).locator(".sale")).toHaveCSS("opacity", "1");
    expect(
      await tile(4)
        .locator(".sale")
        .evaluate((el) => getComputedStyle(el, "::after").content),
    ).toBe('""');
    expect(native).toEqual([]);
    expect(await worker.evaluate(() => collectionFixture.batches.flat().sort())).toEqual(
      ids.slice(1),
    );
    const options = await context.newPage();
    await options.goto(new URL("options.html", worker.url()).href);
    const panel = options.locator(".performance-diagnostics");
    await panel.locator("summary").click();
    await expect(panel).toContainText("Unchanged price validations");
    await expect(panel).toContainText("Price recovery ms");
    await expect(
      panel.locator("tr").filter({ hasText: "Visible prices · deferred" }).locator("td").last(),
    ).toHaveText("4");
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});
