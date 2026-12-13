import { test, expect } from "@playwright/test";

import { auction, auctionPage } from "../fixtures/auctions";
import { ALBUM_A, OPENING, card, face, prices } from "../fixtures/data";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();

test("pack summary star shows first and repeated cooldowns until overlays finish", async () => {
  await fx.marketData();
  await fx.worker.evaluate(async () => {
    const key = "kosmore.settings";
    const saved = (await chrome.storage.local.get(key))[key] as object;
    await chrome.storage.local.set({
      [key]: {
        ...saved,
        showSaleHistoryOverlay: true,
        showLastSalePriceOverlay: true,
        collectSaleRateData: false,
      },
    });
  });
  await fx.pulsarSettings({ showOnSaleOverlay: true });
  const priceRoute = "**/api/me";
  let requests = 0;
  let releaseSuccess!: () => void;
  const success = new Promise<void>((resolve) => {
    releaseSuccess = resolve;
  });
  await fx.page.route(priceRoute, async (route) => {
    if (++requests <= 2) {
      await route.fulfill({
        status: 429,
        headers: { "Retry-After": "1" },
        json: {},
      });
      return;
    }
    await success;
    await route.fallback();
  });
  try {
    await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    const badge = fx.page.locator("[data-kosmore-pack-summary-status]");
    const star = badge.locator(".kosmore-star");
    const label = badge.getByText("KosMore", { exact: true });
    await expect(star).toHaveCSS("color", "rgb(253, 186, 116)");
    await expect(label).toHaveCSS("color", "rgb(253, 186, 116)");
    await expect(star).toHaveCSS("animation-name", "spin");
    await expect(badge.getByRole("status")).toContainText("Rate limited.");

    await expect(star).toHaveCSS("color", "rgb(252, 165, 165)");
    await expect(label).toHaveCSS("color", "rgb(252, 165, 165)");
    await expect(badge.getByRole("status")).toContainText("Rate limited again.");
    await expect.poll(() => requests).toBe(3);
    await expect(star).toHaveCSS("animation-name", "spin");

    releaseSuccess();
    await expect(fx.page.locator(".ko-grid [data-kosmore-card-overlays] .sale")).toHaveCount(6);
    await expect(star).toHaveCSS("color", "rgb(134, 239, 172)");
    await expect(star).toHaveCSS("animation-name", "none");
  } finally {
    releaseSuccess();
    await fx.page.unroute(priceRoute);
  }
});

test("20-card pack summary loads all badges without scrolling", async () => {
  await fx.marketData();
  await fx.worker.evaluate(async () => {
    const key = "kosmore.settings";
    const saved = (await chrome.storage.local.get(key))[key] as object;
    await chrome.storage.local.set({
      [key]: {
        ...saved,
        showSaleHistoryOverlay: true,
        showLastSalePriceOverlay: false,
        collectSaleRateData: false,
      },
    });
  });
  const viewport = fx.page.viewportSize()!;
  const recapRoute = "**/packs/open?*recap20=1";
  const priceRoute = "**/api/cards/*/prices?**";
  const stagger = Array.from(
    { length: 20 },
    (_, i) => `.ko-grid > li:nth-child(${i + 1}) { animation-delay: ${i * 25}ms; }`,
  ).join("\n");
  const html = fx.fixture("summary", 20).replace(
    "</body>",
    `
    <style>
      .ko-grid { grid-template-columns: repeat(5, minmax(0, 1fr)); }
      @keyframes entrance { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
      .ko-grid > li { animation: entrance 200ms both; }
      ${stagger}
    </style>
    <script>
      const grid = document.querySelector('.ko-grid');
      const badgeSelector = '[data-kosmore-card-overlays]';
      const markOnce = (name, ready) => {
        if (ready && !performance.getEntriesByName(name).length) performance.mark(name);
      };
      performance.mark('recap-start');
      const observer = new MutationObserver(() => {
        const visible = grid.querySelectorAll('li:nth-child(-n+5) ' + badgeSelector).length;
        const total = grid.querySelectorAll(badgeSelector).length;
        markOnce('first-badge', visible > 0);
        markOnce('last-visible-badge', visible === 5);
        markOnce('first-offscreen-badge', total > visible);
        if (total === 20) {
          performance.mark('last-badge');
          observer.disconnect();
        }
      });
      observer.observe(grid, { subtree: true, childList: true });
      const frames = [];
      requestAnimationFrame(function sample(now) {
        frames.push(now);
        if (now - frames[0] < 675) requestAnimationFrame(sample);
        else grid.dataset.frameTimes = JSON.stringify(frames.slice(1).map((t, i) => t - frames[i]));
      });
    </script></body>`,
  );
  let offscreen = 0,
    peakOffscreen = 0;
  await fx.page.route(recapRoute, (route) =>
    route.fulfill({ contentType: "text/html", body: html }),
  );
  await fx.page.route(priceRoute, async (route) => {
    const id = Number(new URL(route.request().url()).pathname.split("/").at(-2));
    const belowFold = id >= 65;
    if (belowFold) peakOffscreen = Math.max(peakOffscreen, ++offscreen);
    await new Promise((resolve) => setTimeout(resolve, 15));
    if (belowFold) offscreen--;
    await route.fulfill({ json: prices(3) });
  });
  try {
    await fx.page.setViewportSize({ width: 1440, height: 335 });
    await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap20=1`);
    const grid = fx.page.locator(".ko-grid");
    const cards = grid.locator(":scope > li");
    await expect(cards.nth(4)).toBeInViewport();
    await expect(cards.nth(5)).not.toBeInViewport();
    await expect(grid.locator("[data-kosmore-card-overlays] .sale")).toHaveCount(20);
    await expect(grid).toHaveAttribute("data-frame-times", /\[/);
    expect(peakOffscreen).toBe(0);
    expect(await fx.page.evaluate(() => scrollY)).toBe(0);
    if (process.env.KOSMORE_RECAP_BENCHMARK) {
      const timing = await grid.evaluate((element) => {
        const mark = (name: string) => performance.getEntriesByName(name)[0].startTime;
        const frames = (JSON.parse(element.getAttribute("data-frame-times")!) as number[]).sort(
          (a, b) => a - b,
        );
        return {
          firstBadgeMs: Math.round(mark("first-badge") - mark("recap-start")),
          offscreenBadgeGapMs: Math.round(
            mark("first-offscreen-badge") - mark("last-visible-badge"),
          ),
          lastBadgeMs: Math.round(mark("last-badge") - mark("recap-start")),
          entranceP95FrameMs: frames[Math.ceil(frames.length * 0.95) - 1],
          entranceMaxFrameMs: frames.at(-1),
        };
      });
      console.log(`recap benchmark ${JSON.stringify(timing)}`);
    }
  } finally {
    await fx.page.unroute(recapRoute);
    await fx.page.unroute(priceRoute);
    await fx.page.setViewportSize(viewport);
  }
});

test("performance: visible cards load concurrently without per-card pauses or full scans for unrelated updates", async () => {
  await fx.marketData();
  await fx.worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": { ...saved, showActiveAuctionsOverlay: true, showOnSaleOverlay: false },
    });
  });
  let active = 0,
    peak = 0,
    requests = 0,
    firstRequest = 0;
  await fx.page.route("**/api/collection/*", async (route) => {
    if (!firstRequest) firstRequest = Date.now();
    requests++;
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setTimeout(resolve, 15));
    const id = new URL(route.request().url()).pathname.split("/").at(-1)!;
    const data = card(id);
    await route.fulfill({
      json: {
        ...data,
        copies: data.copies.map((copy) => ({
          ...copy,
          auction_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        })),
      },
    });
    active--;
  });
  try {
    await fx.page.goto("https://kosmora.io/collection");
    await fx.page.mouse.move(0, 0);
    firstRequest = Date.now();
    await fx.page.locator("main").evaluate(
      (main, html) => {
        main.innerHTML = html;
      },
      '<div id="clock">Loading</div><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">' +
        Array.from(
          { length: 20 },
          (_, i) =>
            '<a href="/card/' + (100 + i) + '">' + face(String(100 + i), "Card " + i) + "</a>",
        ).join("") +
        "</div><style>.kc-img{height:50px}.kc-name{font-size:12px;margin:0}.kc-article{padding:2px}</style>",
    );
    await expect(fx.page.locator("[data-kosmore-card-overlays] .auction")).toHaveCount(20);
    const elapsed = Date.now() - firstRequest;
    expect(peak).toBe(0);
    expect(peak).toBeLessThanOrEqual(3);
    expect(elapsed).toBeLessThan(4000);
    expect(requests).toBe(0);
    console.log(
      JSON.stringify({
        visibleCards: 20,
        overlayLoadMs: elapsed,
        peakConcurrentCardReads: peak,
      }),
    );
    const scans = await fx.page.evaluate(async () => {
      let scans = 0;
      const query = Document.prototype.querySelectorAll;
      Document.prototype.querySelectorAll = function <T extends Element = Element>(
        selector: string,
      ): NodeListOf<T> {
        if (selector.includes(".kc-article")) scans++;
        return query.call(this, selector) as NodeListOf<T>;
      };
      try {
        document.querySelector("#clock")!.textContent = "Updated";
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        return scans;
      } finally {
        Document.prototype.querySelectorAll = query;
      }
    });
    expect(scans).toBe(0);
    expect(fx.writeRequests).toBe(0);
  } finally {
    await fx.page.unroute("**/api/collection/*");
  }
});

test("performance: repeat hovers reuse reads and album data loads only when pinned albums need it", async () => {
  await fx.marketData(true, { price: "10000000" });
  const counts = new Map<string, number>();
  const count = (request: import("@playwright/test").Request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/"))
      counts.set(url.pathname + url.search, (counts.get(url.pathname + url.search) ?? 0) + 1);
  };
  fx.page.on("request", count);
  try {
    await fx.page.goto("https://kosmora.io/collection");
    const cardRoot = fx.page.locator(".kc-article");
    const popup = fx.page.locator("#kosmore-root");
    await cardRoot.hover();
    await expect(popup.locator(".listed-for")).toContainText("$10");
    await expect(popup.locator(".album-add")).toHaveCount(2);
    await expect(popup.locator(".last-sold")).toContainText("$12");
    const first = [...counts.entries()];
    await fx.page.keyboard.press("Escape");
    await fx.page.mouse.move(0, 0);
    await cardRoot.hover();
    await expect(popup.locator(".listed-for")).toContainText("$10");
    await expect(popup.locator(".album-add")).toHaveCount(2);
    expect([...counts.entries()]).toEqual(first);
    await fx.page.keyboard.press("Escape");
    await fx.worker.evaluate(async () => {
      const saved = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as object;
      await chrome.storage.local.set({
        "kosmore.settings": { ...saved, pinnedAlbums: {} },
      });
    });
    await fx.page.reload();
    await fx.verifyGameAccount(fx.page);
    await fx.loadGameCopies();
    counts.clear();
    await cardRoot.hover();
    await expect(
      popup.getByRole("button", { name: "Choose pinned albums", exact: true }),
    ).toBeVisible();
    await expect(popup.locator(".listed-for")).toContainText("$10");
    expect([...counts.keys()].some((path) => path.startsWith("/api/albums"))).toBe(false);
    // Enabling pins reuses the catalog fetched before the reload.
    await fx.worker.evaluate(async (a) => {
      const saved = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as object;
      await chrome.storage.local.set({
        "kosmore.settings": { ...saved, pinnedAlbums: { fixtureplayer: [a] } },
      });
    }, ALBUM_A);
    await expect(popup.locator(".album-add")).toContainText("Space & discovery");
    expect([...counts.keys()].some((path) => path.startsWith("/api/albums"))).toBe(false);
    expect(fx.writeRequests).toBe(0);
  } finally {
    fx.page.off("request", count);
  }
});

test("performance: quest badges appear before slow market results and survive a focus refresh", async () => {
  await fx.worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...saved,
        showQuestOverlay: true,
        showActiveAuctionsOverlay: true,
      },
    });
  });
  await fx.marketData(true, { listed: () => false });
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await fx.page.route("**/api/auctions?**", async (route) => {
    await held;
    await route.fulfill({ json: auctionPage() });
  });
  try {
    await fx.page.goto("https://kosmora.io/collection");
    const quest = fx.page.locator("[data-kosmore-card-overlays] .quest");
    await expect(quest).toBeVisible();
    const host = await fx.page.locator("[data-kosmore-card-overlays]").elementHandle();
    await expect(fx.page.locator("[data-kosmore-card-overlays] .auction")).toHaveCount(0);
    await fx.page.evaluate(() => window.dispatchEvent(new Event("focus")));
    expect(await host!.evaluate((el) => el.isConnected)).toBe(true);
    release();
    await fx.marketData();
    await expect(fx.page.locator("[data-kosmore-card-overlays] .auction")).toBeVisible();
    expect(await host!.evaluate((el) => el.isConnected)).toBe(true);
    expect(fx.writeRequests).toBe(0);
  } finally {
    release();
    await fx.page.unroute("**/api/auctions?**");
  }
});

test("sale rate: relays the page's own auction reads and settles them per finish from fresh histories", async () => {
  await fx.pulsarSettings({ hoverTooltipHotkeys: fx.shortcutBindings({ refresh: "KeyR" }) });
  await fx.marketData(true, { listed: () => false });
  // Start from an empty observation log.
  await fx.worker.evaluate(async () => {
    const keys = Object.keys(await chrome.storage.local.get(null)).filter((k) =>
      k.startsWith("kosmore.marketOutcomes."),
    );
    await chrome.storage.local.remove(keys);
  });
  const ended = new Date(Date.now() - 30 * 60_000).toISOString();
  const listings = {
    items: [
      // In the fixture's sales (prices(3) sells auction IDs ...000-...002): sold.
      auction(1, "42", { endsAt: ended }),
      // Absent from complete Standard and Shiny histories: unsold.
      auction(905, "42", { endsAt: ended }),
      auction(906, "42", { endsAt: ended, veil: true }),
      // Another card: must not count for card 42.
      auction(907, "43", { endsAt: ended }),
    ],
    nextOffset: null,
  };
  const offsets: string[] = [];
  await fx.page.route("https://kosmora.io/api/auctions*", (route) => {
    const offset = new URL(route.request().url()).searchParams.get("offset");
    if (new URL(route.request().url()).searchParams.get("q"))
      return route.fulfill({ json: { items: [], nextOffset: null } });
    offsets.push(offset ?? "");
    return route.fulfill({
      json:
        offset === "2"
          ? { ...listings, items: listings.items.slice(2) }
          : { nextOffset: 2, items: listings.items.slice(0, 2) },
    });
  });
  try {
    await fx.page.goto("https://kosmora.io/collection");
    await fx.page.locator(".kc-article").hover();
    const popup = fx.page.locator("#kosmore-root");
    await expect(popup.locator(".stats")).toContainText("Standard");
    // The page itself reads the market; the relay forwards a copy.
    const status = await fx.page.evaluate(async () => {
      const res = await fetch("/api/auctions?sort=ending&offset=0");
      const first = await res.json();
      const second = await fetch("/api/auctions?sort=ending&offset=" + first.nextOffset);
      return first.items.length + (await second.json()).items.length;
    });
    expect(offsets).toEqual(["0", "2"]);
    expect(status).toBe(4); // the page still receives its full response
    const bucket = `kosmore.marketOutcomes.${ended.slice(0, 10)}`;
    await expect
      .poll(
        () =>
          fx.worker.evaluate(async (key) => {
            const value = (await chrome.storage.local.get(key))[key] as
              { a?: Record<string, unknown> } | undefined;
            return Object.keys(value?.a ?? {});
          }, bucket),
        { timeout: 8000 },
      )
      .toEqual(expect.arrayContaining(listings.items.map((item) => item.id)));
    await fx.page.route("**/api/cards/42/prices?**", (route) =>
      route.fulfill({
        json: prices(new URL(route.request().url()).searchParams.get("finish") === "plain" ? 2 : 0),
      }),
    );
    await fx.page.evaluate(async () => {
      for (const finish of ["plain", "veil"])
        await (await fetch("/api/cards/42/prices?finish=" + finish)).json();
    });
    // Fresh histories settle the ended listings after both pages are observed.
    await fx.refreshTooltip(popup);
    const rows = popup.locator(".stats tbody tr");
    await expect(rows.filter({ hasText: "Standard" }).locator(".sale-rate")).toHaveText("75% (4)");
    await expect(rows.filter({ hasText: "Shiny" }).locator(".sale-rate")).toHaveText("75% (4)");
    await expect(rows.filter({ hasText: "Full art" }).locator(".sale-rate")).toHaveText("—");
    await expect(popup.locator('.metric[data-stat-id="saleRate"] strong')).toHaveText("75% · 8");
    // Persisted (after the save delay) per day of listing end.
    await expect
      .poll(
        () =>
          fx.worker.evaluate(async () =>
            Object.keys(await chrome.storage.local.get(null)).filter((k) =>
              k.startsWith("kosmore.marketOutcomes."),
            ),
          ),
        { timeout: 8000 },
      )
      .toEqual([`kosmore.marketOutcomes.${ended.slice(0, 10)}`]);
  } finally {
    await fx.page.unroute("**/api/cards/42/prices?**");
    await fx.page.unroute("https://kosmora.io/api/auctions*");
  }
});
