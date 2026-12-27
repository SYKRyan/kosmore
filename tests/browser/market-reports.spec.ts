import { test, expect, type Locator } from "@playwright/test";
import { useExtensionFixture } from "./extension-fixture";
import { connectFixture, service } from "./service-backend";
import { dateOffset, yesterdayUtc } from "../../src/shared/market-reports";
const fx = useExtensionFixture();

async function expectMarketOverview(host: Locator) {
  await expect(host.locator(".archive-heading h2")).toHaveText("Market overview");
  await expect(host.locator(".archive-metrics .box > small:first-child")).toHaveText([
    "Copies sold",
    "Volume · Kosmo",
    "Avg. sale · Kosmo",
    "Active quests",
  ]);
  await expect(host.locator(".archive-plots h3")).toHaveText(["Market activity", "Quest share"]);
  await expect(host.locator(".archive-plots + section h3")).toHaveText("Quest demand");
  await expect(host.getByRole("heading", { name: "Quest demand" })).toHaveCount(1);
}

async function expectTrendAtTopRight(activity: Locator) {
  const title = (await activity.locator("h3").boundingBox())!;
  const trend = (await activity.getByLabel("Market trend").boundingBox())!;
  const chart = (await activity.locator(".chart").boundingBox())!;
  expect(trend.y).toBeLessThan(title.y + title.height);
  expect(trend.x).toBeGreaterThan(title.x);
  expect(trend.x + trend.width).toBeCloseTo(chart.x + chart.width, 0);
}

test("market reports stream once, stay local, and restore the native tabs", async () => {
  const { page, worker, context } = fx;
  await connectFixture(worker, context);
  const yesterday = yesterdayUtc();
  const reports = Array.from({ length: 7 }, (_, i) => {
    const day = dateOffset(yesterday, -i);
    const cards = ["Amber Finch", "Moonlit Fox", "Glasswing", "Night Orchid", "Sunpetal"].map(
      (name, j) => {
        const n = [54, 3, 3, 25, 15][j] + (j === 0 ? -i * 4 : i),
          value = [22, 88, 150, 100, 42][j] - i;
        const group = j < (i === 0 ? 3 : 2) ? "Orion" : "Lyra";
        return {
          id: String(j + 1),
          name,
          rarity: j % 2 ? "Rare" : "Epic",
          quests: [
            ...(j < 3 ? [{ id: "q", name: "Starlight" }] : []),
            ...(j === 0 ? [{ id: "r", name: "Sunrise" }] : []),
          ],
          families: [{ id: group, name: group }],
          finishes: {
            plain: {
              sales: n,
              low: value - 1,
              median: value,
              high: value + 1,
              volume: n * value,
              estimated: true,
            },
          },
        };
      },
    );
    const market = { sales: 100, volume: 2000, estimated: true };
    return {
      type: "report",
      day,
      published: day + "T12:00:00.0000000+00:00",
      plainSalesOnly: true,
      market,
      questMarket: market,
      seller: { schema: 1, total: 5, observed: 5, cards, uncovered: [], withoutSales: [] },
    };
  });
  await worker.evaluate(
    ({ url, reports, yesterday }) => {
      const old = globalThis.fetch;
      const log: string[] = [];
      Object.assign(globalThis, { reportLog: log });
      globalThis.fetch = async (input, init) => {
        if (!String(input).startsWith(url)) return old(input, init);
        log.push(new Headers(init?.headers).get("X-KosMore-Reports") ?? "");
        if (log.length > 1) return new Response(null, { status: 204 });
        return new Response(
          new ReadableStream({
            start(controller) {
              function send(value: unknown) {
                controller.enqueue(new TextEncoder().encode(JSON.stringify(value) + "\n"));
              }
              send({
                type: "start",
                schema: 1,
                count: 7,
                dates: reports.map((r) => r.day),
                missing: [],
                pending: false,
                yesterday,
              });
              send(reports[0]);
              Object.assign(globalThis, {
                completeReports() {
                  reports.slice(1).forEach(send);
                  send({ type: "end", count: 7 });
                  controller.close();
                },
              });
            },
          }),
        );
      };
    },
    { url: service + "/v1/market-reports", reports, yesterday },
  );
  const log = () =>
    worker.evaluate(() => (globalThis as unknown as { reportLog: string[] }).reportLog);
  await page.route("https://kosmora.io/market?*", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<!doctype html><style>body{background:#120f24;color:white;max-width:940px;margin:12px auto;font:14px system-ui}.ui-seg-btn{background:#2d2646;color:white;border:0;padding:10px;border-radius:8px}.md-views{display:flex;gap:6px}</style><main><div data-testid="market-dashboard"><div class="md-views" role="tablist"><button class="ui-seg-btn" role="tab" aria-selected="true">My auctions</button><button role="tab" class="ui-seg-btn">My activity</button><button class="ui-seg-btn" role="tab" data-testid="dash-view-market">The market</button></div><div id="md-view">Native content</div></div></main>',
    }),
  );
  await page.goto("https://kosmora.io/market?tab=overview");
  const tab = page.getByRole("tab", { name: "KosMore", exact: true }),
    host = page.locator("#kosmore-report");
  await expect(tab).toBeVisible();
  expect(await log()).toHaveLength(0);
  await tab.click();
  await expect(host.getByText(/1 of 7 saved/)).toBeVisible();
  await expect(host.getByText("Most copies sold")).toBeVisible();
  await expect(page.locator("#md-view")).toBeHidden();
  const second = await context.newPage();
  const markup = await page.locator("[data-testid=market-dashboard]").evaluate((node) => {
    const copy = node.cloneNode(true) as HTMLElement;
    copy.querySelector("#kosmore-report-tab")?.remove();
    copy.querySelector("#kosmore-report")?.remove();
    copy.querySelector("#md-view")?.removeAttribute("class");
    return copy.outerHTML;
  });
  await second.route("https://kosmora.io/market?*", (route) =>
    route.fulfill({ contentType: "text/html", body: markup }),
  );
  await second.goto(page.url());
  await second.getByRole("tab", { name: "The market" }).press("ArrowRight");
  await expect(second.getByText(/1 of 7 saved/)).toBeVisible();
  expect(await log()).toHaveLength(1);
  await second.close();
  await page.getByRole("tab", { name: "My auctions" }).click();
  await expect(page.locator("#md-view")).toBeVisible();
  await tab.click();
  await expect(host.getByText(/1 of 7 saved/)).toBeVisible();
  await worker.evaluate(() =>
    (globalThis as unknown as { completeReports: () => void }).completeReports(),
  );
  await expect(host.locator("progress")).toHaveCount(0);
  await expect(host.getByText("Rising families")).toBeVisible();
  await expect(
    host.locator("section").filter({ hasText: "Rising prices" }).locator("summary").first(),
  ).toBeVisible();
  for (const [label, width] of [
    ["Report date", 1080],
    ["Market trend", 360],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    const select = host.getByLabel(label, { exact: true });
    const option = select.locator("option").nth(1);
    await select.click();
    await expect(option).toBeVisible();
    await expect(select).toHaveCSS("background-color", "rgb(43, 36, 67)");
    await expect(option).toHaveCSS("background-color", "rgb(43, 36, 67)");
    await option.hover();
    await expect(option).toHaveCSS("background-color", "rgb(241, 202, 123)");
    if (process.env.KOSMORE_REPORT_SCREENSHOTS)
      await page.screenshot({ path: ".inspection/market-picker-" + width + ".png" });
    await page.mouse.move(0, 0);
    await expect(option).toHaveCSS("background-color", "rgb(43, 36, 67)");
    await page.keyboard.press("Escape");
    await expect(option).toBeHidden();
  }
  const trend = host.getByLabel("Market trend");
  await expectMarketOverview(host);
  await expect(host.locator(".archive-metrics strong")).toHaveText([
    "100",
    "≈ 5,032",
    "≈ 50.32",
    "2",
  ]);
  await expect(host.locator(".ring")).toHaveText("60%");
  await expect(host.locator(".quest-row")).toHaveCount(2);
  await host.getByLabel("Find a quest").fill("star");
  const quest = host.locator(".quest-row");
  await expect(quest).toHaveCount(1);
  await expect(quest.locator("summary .gain")).toHaveText("+2");
  await quest.locator("summary").click();
  await expect(quest.locator(".quest-detail")).toContainText("3 distinct cards");
  await expect(quest.locator(".quest-detail")).toContainText("Amber Finch");
  await quest.getByLabel("Quest history").selectOption("average");
  await host.getByLabel("Find a quest").fill("");
  await trend.press("Space");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(trend).toHaveValue("distinct");
  const activity = host.locator("section").filter({ hasText: "Market activity" });
  await expect(activity.locator("h3")).toHaveCSS("color", "rgb(241, 202, 123)");
  await expect(host.getByText("Card rankings")).toHaveCSS("color", "rgb(194, 187, 216)");
  await expect(host.locator(".metrics strong").first()).toHaveCSS("color", "rgb(241, 202, 123)");
  const rising = host.locator("section").filter({ hasText: "Rising families" });
  const falling = host.locator("section").filter({ hasText: "Falling families" });
  await expect(falling.locator("strong .loss").first()).toHaveCSS("color", "rgb(255, 155, 157)");
  await expect(rising.locator("strong .gain").first()).toHaveCSS("color", "rgb(128, 230, 197)");
  await expect(rising.getByText("+1 distinct")).toHaveCSS("color", "rgb(194, 187, 216)");
  await expect(falling.getByText("−1 distinct")).toHaveCSS("color", "rgb(194, 187, 216)");
  const bars = activity.locator(".column");
  const date = host.getByLabel("Report date");
  const topSales = host
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Most sold", exact: true }) })
    .locator("strong")
    .first();
  await bars.last().click();
  const readout = activity.locator(".readout");
  await expect(readout).toHaveText(reports[0].day + " · 5 cards");
  await bars.nth(5).hover();
  await expect(readout).toHaveText(reports[1].day + " · 5 cards");
  await expect(date).toHaveValue(yesterday);
  await activity.locator("h3").hover();
  await expect(readout).toHaveText(yesterday + " · 5 cards");
  await bars.nth(5).press("Enter");
  await expect(date).toHaveValue(reports[1].day);
  await expect(host.locator(".ring")).toHaveText("58%");
  await expect(topSales).toHaveText("50 sold");
  await expect(trend).toHaveValue("distinct");
  await expect(readout).toHaveText(reports[1].day + " · 5 cards");
  await expect(bars.nth(5)).toBeFocused();
  await expect(bars.nth(5)).toHaveAttribute("aria-current", "date");
  await trend.selectOption("sales");
  await bars.nth(4).click();
  await expect(date).toHaveValue(reports[2].day);
  await expect(topSales).toHaveText("46 sold");
  await expect(readout).toHaveText(reports[2].day + " · 100 sold");
  await expect(bars).toHaveCount(7);
  if (process.env.KOSMORE_REPORT_SCREENSHOTS)
    await page.screenshot({ path: ".inspection/market-selection-360.png" });
  await bars.last().click();
  await expect(date).toHaveValue(yesterday);
  await expect(topSales).toHaveText("54 sold");
  await trend.selectOption("average");
  await expect(trend).toHaveValue("average");
  await page.setViewportSize({ width: 1080, height: 900 });
  await host.getByLabel("Finish", { exact: true }).selectOption("shiny");
  await expectMarketOverview(host);
  await expect(host.getByText("No quest sales recorded.")).toBeVisible();
  await expect(bars.first()).toBeDisabled();
  await bars.first().hover();
  await expect(readout).toHaveText(reports[6].day + " · No data");
  await bars.first().dispatchEvent("click");
  await expect(date).toHaveValue(yesterday);
  await host.getByLabel("Finish", { exact: true }).selectOption("plain");
  await bars.first().click();
  await expect(date).toHaveValue(reports[6].day);
  await expect(rising).toContainText("Waiting for comparable history.");
  await expect(trend).toHaveValue("average");
  if (process.env.KOSMORE_REPORT_SCREENSHOTS)
    await page.screenshot({ path: ".inspection/market-selection-1080.png" });
  await host.getByLabel("Report date").selectOption(reports[1].day);
  await expect(bars.nth(5)).toHaveAttribute("aria-current", "date");
  await host.getByRole("button", { name: "View yesterday" }).click();
  const families = host.locator("section").filter({ hasText: "Most copies sold" });
  await families.locator("summary").first().click();
  await families.getByRole("button", { name: "Explore family" }).click();
  await expect(host.getByText("3 matches")).toBeVisible();
  const explorer = host.locator("section").filter({ hasText: "Card explorer" });
  await explorer.locator("summary").first().click();
  await explorer.getByLabel("Card history").selectOption("median");
  await explorer.locator(".column").first().click();
  await expect(date).toHaveValue(yesterday);
  await expect(explorer.locator("table tr")).toHaveCount(8);
  await host.getByRole("button", { name: "Clear filters" }).click();
  await families.locator("summary").first().click();
  await host.getByPlaceholder("Card name or ID").fill("Fox");
  await expect(host.getByText("1 match")).toBeVisible();
  await host.getByRole("button", { name: "Clear filters" }).click();
  for (const width of [1080, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await expectTrendAtTopRight(activity);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
    if (process.env.KOSMORE_REPORT_SCREENSHOTS) {
      await host
        .locator(".overview.archive")
        .screenshot({ path: ".inspection/market-overview-" + width + ".png" });
      await activity.screenshot({ path: ".inspection/market-activity-" + width + ".png" });
      await page.screenshot({
        path: ".inspection/market-report-" + width + ".png",
        fullPage: true,
      });
    }
  }
  expect(await log()).toHaveLength(1);
  await page.getByRole("tab", { name: "My auctions" }).click();
  await expect(page.locator("#md-view")).toBeVisible();
  await tab.click();
  await expect(host.getByText("Rising families")).toBeVisible();
  expect(await log()).toHaveLength(1);
  await host.getByRole("button", { name: "Refresh" }).click();
  await expect.poll(log).toHaveLength(2);
  expect((await log())[1].split(",")).toHaveLength(7);
  const options = await context.newPage();
  await options.goto(new URL("options.html#market-reports", worker.url()).href);
  const settings = options.locator("#market-reports");
  const storage = settings.getByText(/7 reports ·/);
  await expect(storage).toBeVisible();
  for (const width of [1440, 760, 390, 320]) {
    await options.setViewportSize({ width, height: 900 });
    const groups = settings.locator(".settings-subgroup");
    await expect(groups).toHaveCount(6);
    if (process.env.KOSMORE_REPORT_SCREENSHOTS) {
      await options.setViewportSize({ width, height: 3400 });
      await settings.screenshot({ path: ".inspection/report-settings-" + width + ".png" });
      await options.setViewportSize({ width, height: 900 });
    }
    expect(
      await groups.evaluateAll((items) => items.every((g) => g.scrollWidth <= g.clientWidth)),
    ).toBe(true);
    const edges = await settings
      .locator(".report-choice:last-child select")
      .evaluateAll((selects) =>
        selects.map((select) => Math.round(select.getBoundingClientRect().right)),
      );
    expect(new Set(edges).size).toBe(1);
  }
  await options.setViewportSize({ width: 1440, height: 900 });
  const search = options.getByRole("searchbox", { name: "Search settings" });
  await search.fill("market reports rising prices");
  const prices = settings.getByRole("switch", { name: "Rising prices" });
  await prices.uncheck();
  await expect(settings.getByLabel("Rising prices rows")).toBeDisabled();
  await expect(settings.getByLabel("Minimum sales on each day")).toBeDisabled();
  await prices.check();
  await expect(settings.getByLabel("Minimum sales on each day")).toBeEnabled();
  await search.press("Escape");
  await settings.locator("#km-report-storage").uncheck();
  await expect(storage).toBeHidden();
  await settings.locator("#km-report-storage").check();
  await expect(storage).toBeVisible();
  await settings.getByRole("button", { name: "Clear report cache" }).click();
  await settings.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(storage).toBeVisible();
  await options.locator("#km-report-distinct").uncheck();
  await expect(host.getByText("Most distinct cards sold")).toHaveCount(0);
  await expect(host.getByText("Most copies sold")).toBeVisible();
  await options.getByLabel("Keep reports for (days)").selectOption("3");
  await expect(host.getByLabel("Report date").locator("option")).toHaveCount(3);
  await expect
    .poll(() =>
      options.evaluate(async () => {
        const result = await chrome.runtime.sendMessage({
          op: "reportState",
          requestId: crypto.randomUUID(),
        });
        return Object.keys(result.data.versions).length;
      }),
    )
    .toBe(3);
  expect(await log()).toHaveLength(2);
  await options.getByRole("button", { name: "Clear report cache" }).click();
  await options.getByRole("button", { name: "Clear reports", exact: true }).click();
  await expect(host.getByText("No saved report for this date.")).toBeVisible();
  expect(await log()).toHaveLength(2);
  await options.locator("#reportsEnabled").uncheck();
  await expect(tab).toHaveCount(0);
  await expect(page.locator("#md-view")).toBeVisible();
  await options.close();
});
test("pending days fall back, partial streams resume, and yesterday opens only on request", async () => {
  const { worker, page, context } = fx;
  await connectFixture(worker, context);
  const yesterday = yesterdayUtc(),
    earlier = dateOffset(yesterday, -1);
  await worker.evaluate(
    ({ url, yesterday, earlier }) => {
      const old = globalThis.fetch,
        log: string[] = [];
      Object.assign(globalThis, { reportLog: log });
      globalThis.fetch = async (input, init) => {
        if (!String(input).startsWith(url)) return old(input, init);
        log.push(new Headers(init?.headers).get("X-KosMore-Reports") ?? "");
        const pending = log.length === 1,
          day = pending ? earlier : yesterday;
        const start = {
          type: "start",
          schema: 1,
          count: 1,
          dates: [day],
          yesterday,
          pending,
          missing: pending ? [yesterday] : [],
        };
        const market = { sales: 13, estimated: false, volume: 52 };
        const row = {
          type: "report",
          day,
          published: day + "T12:00:00.0000000+00:00",
          market,
          questMarket: market,
          plainSalesOnly: true,
          seller: pending
            ? null
            : {
                schema: 1,
                observed: 1,
                total: 1,
                uncovered: [],
                withoutSales: [],
                cards: [
                  {
                    id: "1",
                    name: "Aurora",
                    rarity: "Rare",
                    families: [],
                    quests: [{ id: "q", name: "Northern Lights" }],
                    finishes: { plain: { ...market, low: 4, median: 4, high: 4 } },
                  },
                ],
              },
          legacyQuests: [],
        };
        const data = log.length === 2 ? [start] : [start, row, { type: "end", count: 1 }];
        return new Response(data.map((v) => JSON.stringify(v) + "\n").join(""), {
          headers: pending ? { "Retry-After": "1" } : {},
        });
      };
    },
    { url: service + "/v1/market-reports", yesterday, earlier },
  );
  await page.route("https://kosmora.io/market?*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<main data-testid="market-dashboard"><div class="md-views"><button data-testid="dash-view-market" role="tab" aria-selected="true">The market</button></div><div id="md-view">Market</div></main>',
    }),
  );
  await page.goto("https://kosmora.io/market?tab=overview");
  await page.getByRole("tab", { name: "KosMore" }).click();
  const host = page.locator("#kosmore-report");
  await expect(host.getByText(/Latest available report/)).toBeVisible();
  await expect(host.getByText("Plain archive")).toBeVisible();
  await expectMarketOverview(host);
  await expect(host.getByLabel("Report date")).toHaveValue(earlier);
  await expect(host.getByRole("button", { name: "Refresh" })).toBeEnabled({ timeout: 15000 });
  await host.getByRole("button", { name: "Refresh" }).click();
  await expect(host.getByText(/Incomplete or invalid/)).toBeVisible();
  await expect(host.locator(".metrics").getByText("13", { exact: true }).first()).toBeVisible();
  await host.getByRole("button", { name: "Retry" }).click();
  await expect(host.getByRole("button", { name: "View yesterday" })).toBeVisible();
  await expect(host.getByLabel("Report date")).toHaveValue(earlier);
  await host.getByRole("button", { name: "View yesterday" }).click();
  await expect(host.getByLabel("Report date")).toHaveValue(yesterday);
  await expectMarketOverview(host);
  await expect(host.getByText("Card rankings")).toBeVisible();
  const bars = host.locator(".archive-plots .column");
  await bars.first().click();
  await expect(host.getByLabel("Report date")).toHaveValue(earlier);
  await expectMarketOverview(host);
  await expect(host.getByText("Card rankings")).toHaveCount(0);
  await bars.last().click();
  await expect(host.getByLabel("Report date")).toHaveValue(yesterday);
  await expect(host.getByText("Card rankings")).toBeVisible();
  const log = await worker.evaluate(
    () => (globalThis as unknown as { reportLog: string[] }).reportLog,
  );
  expect(log).toEqual([
    "",
    earlier + "=" + earlier + "T12:00:00.0000000+00:00",
    earlier + "=" + earlier + "T12:00:00.0000000+00:00",
  ]);
});
test("archived Plain reports give sellers trends and searchable quest rankings entirely offline after sync", async () => {
  const { page, worker, context } = fx;
  await connectFixture(worker, context);
  const yesterday = yesterdayUtc();
  const names = [
    "Anime Legends",
    "A Galaxy Far Away",
    "Night Prowlers",
    "There and Back Again",
    "Crown Jewels",
    "Starry Brushstrokes",
    "Press Start",
    "Falling Through Time",
    "A Pirate’s Life",
    "Sherwood’s Finest",
    "Trainer’s Journey",
    "Wild West",
    "One and Only",
    "Undead and Loving It",
    "Black Flag",
    "Hollywood Legends",
    "Olympus",
    "It’s Me",
    "Shadows of the Empire",
    "The Wanderers",
    "Itadakimasu",
    "Fab Four",
    "Redline",
    "The Mushroom Kingdom",
    "Warriors of the Arena",
    "Sands of the Pharaohs",
    "Things in the Woods",
    "Longships and Legends",
    "Ring of Fire",
    "Tears of the Realm",
    "Wicked Garden",
    "Springfield",
    "Thunderbolt",
    "Licence to Collect",
    "Prehistoric Planet",
    "The Winter Keep",
    "The Golden Trophy",
  ];
  const counts = [
    68, 53, 51, 44, 43, 39, 34, 32, 31, 31, 30, 28, 28, 27, 26, 26, 24, 24, 23, 21, 19, 17, 17, 17,
    16, 16, 16, 15, 15, 15, 15, 14, 13, 13, 12, 12, 11,
  ];
  const reports = Array.from({ length: 30 }, (_, i) => {
    const day = dateOffset(yesterday, -i);
    const sales =
      i === 0 ? 1877 : Math.round(1540 + 273 * Math.sin(i * 1.64) + 125 * Math.cos(i * 0.41));
    return {
      type: "report",
      day,
      published: day + "T12:00:00.0000000+00:00",
      plainSalesOnly: true,
      market: { sales, estimated: true, volume: i === 0 ? 1879535.07 : sales * (916 + i * 4) },
      questMarket: { sales: i === 0 ? 642 : 560 + i * 3, estimated: true, volume: 532991 },
      seller: null,
      legacyQuests: names.map((name, j) => {
        const n = counts[j] + (i === 0 ? 0 : Math.round(9 * Math.sin(j * 2.2 - i)));
        return {
          id: String(j),
          name,
          metrics: {
            sales: n,
            volume: n * (720.45 + ((j * 315.17) % 1850)),
            low: 12,
            high: 4800,
            estimated: true,
          },
        };
      }),
    };
  });
  await worker.evaluate(
    ({ reports, url, yesterday }) => {
      const old = globalThis.fetch;
      Object.assign(globalThis, { reportCalls: 0 });
      globalThis.fetch = async (input, init) => {
        if (!String(input).startsWith(url)) return old(input, init);
        (globalThis as unknown as { reportCalls: number }).reportCalls++;
        const start = {
          type: "start",
          yesterday,
          schema: 1,
          count: reports.length,
          pending: false,
          missing: [],
          dates: reports.map((r) => r.day),
        };
        return new Response(
          [start, ...reports, { type: "end", count: reports.length }]
            .map((r) => JSON.stringify(r) + "\n")
            .join(""),
        );
      };
    },
    { reports, url: service + "/v1/market-reports", yesterday },
  );
  await page.route("https://kosmora.io/market?*", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<!doctype html><style>body{background:#0b091d;color:white;max-width:1004px;margin:12px auto;font:14px system-ui;padding:0 10px}.md-views{display:inline-flex;background:#080516;padding:3px;max-width:100%;border-radius:10px;gap:3px}.md-views button{background:none;color:#c9c3da;border:none;font-weight:700}</style><main data-testid="market-dashboard"><div class="md-views" role="tablist"><button role="tab" aria-selected="true">My auctions</button><button role="tab">My activity</button><button data-testid="dash-view-market" role="tab">The market</button></div><div id="md-view">Native content</div></main>',
    }),
  );
  await page.goto("https://kosmora.io/market?tab=overview");
  await page.getByRole("tab", { name: "KosMore" }).click();
  const host = page.locator("#kosmore-report");
  await expect(host.locator(".archive-plots .column")).toHaveCount(30);
  await expectMarketOverview(host);
  await expect(host.getByLabel("Finish", { exact: true })).toHaveCount(0);
  await expect(host.getByText("1,877", { exact: true })).toBeVisible();
  await expect(host.getByText("≈ 1,879,535.07", { exact: true })).toBeVisible();
  await expect(host.getByText("34.2%", { exact: true })).toBeVisible();
  await expect(host.locator(".quest-row")).toHaveCount(8);
  const activity = host.locator(".archive-plots section").filter({ hasText: "Market activity" });
  await activity.locator(".column").last().click();
  await expect(activity.locator(".readout")).toHaveText(yesterday + " · 1,877 sold");
  for (const width of [1080, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(activity.locator(".chart")).toBeVisible();
    await expectTrendAtTopRight(activity);
    const refresh = host.getByRole("button", { name: "Refresh", exact: true });
    await expect(refresh).toHaveText("");
    await expect(refresh.locator("svg")).toBeVisible();
    for (const row of [
      host.locator(".tools button, .date select"),
      host.locator(width === 360 ? ".quest-tools select" : ".quest-tools > *"),
    ]) {
      const boxes = await row.evaluateAll((controls) =>
        controls.map((control) => {
          const { top, height } = control.getBoundingClientRect();
          return { top, height };
        }),
      );
      expect(boxes.length).toBeGreaterThan(1);
      for (const box of boxes) expect(box).toEqual(boxes[0]);
    }
    for (const select of await host
      .locator(".date select, .archive-plots select, .quest-tools select")
      .all())
      await expect(select).toHaveCSS("align-items", "center");
    const icons = await host.locator(".tools button svg").evaluateAll((icons) =>
      icons.map((icon) => {
        const rect = icon.getBoundingClientRect();
        const parent = icon.parentElement!.getBoundingClientRect();
        const y = rect.top + rect.height / 2 - (parent.top + parent.height / 2);
        const x = rect.left + rect.width / 2 - (parent.left + parent.width / 2);
        return { x, y };
      }),
    );
    expect(icons).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ]);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
    if (process.env.KOSMORE_REPORT_SCREENSHOTS)
      await page.screenshot({
        path: ".inspection/market-archive-" + width + ".png",
        fullPage: true,
      });
  }
  await host.getByLabel("Market trend").selectOption("share");
  await activity.locator(".column").first().click();
  await expect(host.getByLabel("Report date")).toHaveValue(reports[29].day);
  await expect(host.locator(".metrics strong").first()).toHaveText(
    reports[29].market.sales.toLocaleString("en-US"),
  );
  await expect(host.getByLabel("Market trend")).toHaveValue("share");
  await expect(activity.locator(".column")).toHaveCount(30);
  await activity.locator(".column").last().click();
  await expect(host.getByLabel("Report date")).toHaveValue(yesterday);
  await expect(activity.locator(".readout")).toHaveText(yesterday + " · 34.2 %");
  await host.getByRole("button", { name: "Show all 37 quests" }).click();
  await expect(host.locator(".quest-row")).toHaveCount(37);
  await host.getByLabel("Find a quest").fill("anime");
  await expect(host.locator(".quest-row")).toHaveCount(1);
  await host.locator(".quest-row summary").click();
  await expect(host.locator(".quest-detail")).toContainText("4,800 Kosmo");
  await host.getByLabel("Quest history").selectOption("average");
  await host.getByLabel("Find a quest").fill("");
  await host.getByLabel("Rank quests by").selectOption("fall");
  await expect(host.locator(".quest-row").first().locator(".loss")).toBeVisible();
  await host.getByLabel("Rank quests by").selectOption("volume");
  await host.getByLabel("Minimum quest sales").selectOption("50");
  await expect(host.locator(".quest-row")).toHaveCount(3);
  await host.getByLabel("Market trend").selectOption("average");
  expect(
    await worker.evaluate(() => (globalThis as unknown as { reportCalls: number }).reportCalls),
  ).toBe(1);
});
