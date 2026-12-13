import { test, expect } from "@playwright/test";
import { useExtensionFixture } from "./extension-fixture";
import { connectFixture } from "./service-backend";
import { OPENING, face } from "../fixtures/data";
const fx = useExtensionFixture();
test("live recap prices do not hold up badges on later visible cards", async () => {
  await connectFixture(fx.worker, fx.context);
  await fx.pulsarSettings({ enabled: true, hoverDelayMs: 100, showOnSaleOverlay: false });
  const benchmark = !!process.env.KOSMORE_LIVE_RECAP_BENCHMARK;
  await fx.worker.evaluate(async () => {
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
  const viewport = fx.page.viewportSize()!;
  const recapRoute = "**/packs/open?*liveRecap=1";
  const html = fx.fixture("summary", 20).replace(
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
  const native: string[] = [];
  fx.page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/")) native.push(url.pathname);
  });
  await fx.page.route(recapRoute, (route) =>
    route.fulfill({ contentType: "text/html", body: html }),
  );
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator("main").evaluate((main, markup) => {
    main.innerHTML = markup;
  }, face("64"));
  await expect(fx.page.locator("[data-kosmore-card-overlays] .sale")).toBeVisible();
  await fx.worker.evaluate(
    (ms) => {
      collectionFixture.delay = ms;
    },
    benchmark ? 350 : 2200,
  );
  native.length = 0;
  try {
    await fx.page.setViewportSize({ width: 1440, height: 335 });
    await fx.page.mouse.move(1, 1);
    await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&liveRecap=1`);
    const grid = fx.page.locator(".ko-grid");
    const cards = grid.locator(":scope > li");
    const overlays = grid.locator("[data-kosmore-card-overlays]");
    const star = fx.page.locator("[data-kosmore-pack-summary-status]");
    if (!benchmark) {
      await expect.poll(() => fx.worker.evaluate(() => collectionFixture.pending)).toBe(1);
      const laterCard = cards.nth(4);
      await expect(laterCard).toBeInViewport();
      await expect(laterCard.locator(".signal-badge.sale")).toBeVisible();
      await expect(laterCard.locator(".signal-badge.auction")).toBeVisible();
      await expect(cards.first().locator(".sale .badge-price")).toHaveCount(0);
      await expect(cards.nth(1).locator(".auction .badge-price")).toHaveCount(0);
      await expect(star).toHaveAttribute("data-loading", "");
      await expect(fx.page.locator("#kosmore-root")).toHaveCount(0);
      expect(native.filter((path) => path.startsWith("/api/openings/"))).toEqual([]);
      await cards.nth(1).locator(".ko-grid-open").hover();
      const popup = fx.page.locator("#kosmore-root");
      await expect(popup).toBeVisible();
      await expect(popup.getByText("Listed For: -")).toBeVisible();
    }

    await expect(overlays.locator(".sale .badge-price")).toHaveText(Array(20).fill("$18"));
    await expect(overlays.locator(".auction .badge-price")).toHaveText(Array(20).fill("$9"));
    await expect(star).not.toHaveAttribute("data-loading", "");
    if (!benchmark)
      await expect(fx.page.locator("#kosmore-root").getByText("Listed For: $9")).toBeVisible();
    expect(native.filter((path) => path.includes("/prices") || path === "/api/auctions")).toEqual(
      [],
    );
    if (benchmark) {
      const timing = await fx.page.evaluate(() => {
        const stamp = (name: string) => performance.getEntriesByName(name)[0].startTime;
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
    await fx.page.unroute(recapRoute);
    await fx.page.setViewportSize(viewport);
  }
});
