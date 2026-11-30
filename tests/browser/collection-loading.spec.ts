import { test, expect, type Worker } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { face, friends, me } from "../fixtures/data";
import { serviceRow } from "../fixtures/services";
import { launchTestBrowser } from "./browser";

const service = "https://services.example.com/test";
interface Fixture {
  batches: string[][];
  delay: number;
  pending: number;
}
declare global {
  var collectionFixture: Fixture;
  interface Window {
    nativePaint: Promise<void>;
    marks: { paint: number; click: number; clicks: number; badge: number; clones: number };
  }
}

async function mockServices(worker: Worker) {
  await worker.evaluate(async ({ service, row }) => {
    await chrome.storage.local.set({ "kosmore.settings": {
      schemaVersion: 1, enabled: false, pinnedAlbumsEnabled: false,
      showFriendInterestOverlay: false, showOnSaleOverlay: false,
      showQuestOverlay: false, showSaleHistoryOverlay: false,
      showActiveAuctionsOverlay: true, showLowestListingPriceOverlay: true,
    } });
    let state = "";
    const fixture = globalThis.collectionFixture = { batches: [] as string[][], pending: 0, delay: 0 };
    chrome.permissions.contains = async () => true;
    chrome.identity.launchWebAuthFlow = async () =>
      chrome.identity.getRedirectURL("kosmore-services") + "?code=test&state=" + state;
    const original = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      if (!String(input).startsWith(service)) return original(input, init);
      const path = String(input).slice(service.length);
      const body = init?.body && JSON.parse(String(init.body));
      if (path === "/v1/connect/start") {
        state = body.state;
        return Response.json({ authorizationUrl: "https://kosmora.io/oauth/authorize" });
      }
      if (path === "/v1/connect/exchange") return Response.json({ accessToken: "fixture", expiresAtUtc: "2099-11-25T00:00:00Z" });
      if (path === "/v1/me") return Response.json({ id: "000000000000000000000001", handle: "FixturePlayer" });
      if (path === "/v1/cards/details") {
        fixture.batches.push(body.ids);
        fixture.pending++;
        if (fixture.delay) await new Promise(r => setTimeout(r, fixture.delay));
        fixture.pending--;
        return Response.json({ cards: body.ids.map((id: string) => ({
          ...row, id, details: { ...row.details, card: { ...row.details.card, id } },
        })) });
      }
      return Response.json({ records: [], auctions: [], hasMore: false, generation: 0, cursor: 0 });
    };
  }, { service, row: serviceRow("42") });
}

// Four columns, four visible rows, twelve rows returned by the native page.
// Element Timing reports the first card's painted title. The badge is sampled
// on the first animation frame where its visible shadow content exists.
function fixturePage(firstId: number) {
  const tiles = Array.from({ length: 48 }, (_, i) => face(String(firstId + i)));
  tiles[0] = tiles[0].replace("<h3 ", '<h3 elementtiming="native-card" ');
  return `<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body,h3{margin:0}
    main{display:grid;width:calc(100% - 24px);grid-template-columns:repeat(4,1fr)}article{height:150px}.kc{height:100%}</style>
    <main>Loading collection…</main><script>
    window.marks = { paint: 0, click: 0, clicks: 0, badge: 0, clones: 0 };
    const originalClone = Response.prototype.clone;
    Response.prototype.clone = function() {
      if (this.url.includes('/api/collection?')) marks.clones++;
      return originalClone.call(this);
    };
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) if (e.identifier === 'native-card') marks.paint = e.startTime;
    }).observe({type:'element',buffered:true});
    document.addEventListener('click', e => {
      if (e.isTrusted && e.target.closest('article')) { marks.click ||= performance.now(); marks.clicks++; }
    });
    window.nativePaint = fetch('/api/collection?split=1&limit=48').then(r => r.json()).then(data => {
      const tiles = ${JSON.stringify(tiles)};
      document.querySelector('main').innerHTML = data.items.map((v,i) => tiles[i]).join('');
      document.querySelector('article').tabIndex = 0;
      function badgeFrame() {
        for (const host of document.querySelectorAll('[data-kosmore-card-overlays]')) {
          if (host.shadowRoot?.querySelector('.signal-badge') && host.getBoundingClientRect().top < innerHeight) {
            marks.badge = performance.now(); return;
          }
        }
        requestAnimationFrame(badgeFrame);
      }
      requestAnimationFrame(badgeFrame);
      return new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    });
    </script>`;
}

const modes = ["disabled", ...(process.env.KOSMORE_COLLECTION_BASELINE ? ["baseline"] : []), "updated"];
for (const mode of modes) test("collection first screen and card requests: " + mode, async () => {
  test.setTimeout(120_000);
  const profile = await mkdtemp(resolve(tmpdir(), "kosmore-collection-"));
  const bundle = resolve((mode === "baseline" ? process.env.KOSMORE_COLLECTION_BASELINE : process.env.KOSMORE_TEST_BUNDLE) ?? "dist");
  const enabled = mode !== "disabled";
  const context = await launchTestBrowser(profile, { channel: "chromium", headless: true,
    viewport: { width: 900, height: 600 },
    args: enabled ? [`--disable-extensions-except=${bundle}`, `--load-extension=${bundle}`] : [],
  });
  try {
    let worker: Worker | undefined;
    if (enabled) {
      worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      await mockServices(worker);
      const options = await context.newPage();
      await options.goto(new URL("options.html", worker.url()).href);
      const link = await options.evaluate(base => chrome.runtime.sendMessage({
        op: "servicesConnect", base, inviteCode: "fixture", requestId: "benchmark",
      }), service);
      expect(link.ok, link.error).toBe(true);
      await options.close();
    }
    let firstId = 50000, nativeDelay = 40, nativeRequests = 0;
    await context.route("https://kosmora.io/**", async route => {
      const url = new URL(route.request().url());
      if (url.pathname === "/collection") return route.fulfill({ contentType: "text/html", body: fixturePage(firstId) });
      if (url.pathname === "/api/collection") {
        nativeRequests++;
        await new Promise(r => setTimeout(r, nativeDelay));
        return route.fulfill({ json: { items: Array.from({ length: 48 }, (_, i) => ({ card: { subjectId: String(firstId + i) } })) } });
      }
      if (url.pathname.startsWith("/media/")) return route.fulfill({ status: 204 });
      if (url.pathname === "/api/friends") return route.fulfill({ json: friends });
      return route.fulfill({ json: url.pathname === "/api/me" ? me : {} });
    });
    const page = await context.newPage();
    const batches = async () => worker ? worker.evaluate(() => collectionFixture.batches) : [];
    const land = async () => {
      await page.goto("https://kosmora.io/collection", { waitUntil: "domcontentloaded" });
      await page.evaluate(() => window.nativePaint);
      await page.mouse.click(30, 18);
      expect(await page.evaluate(() => window.marks.click)).toBeGreaterThan(0);
    };
    const metrics = async () => {
      await page.waitForFunction(enabled => window.marks.paint && (!enabled || window.marks.badge), enabled);
      return page.evaluate(() => {
        const response = performance.getEntriesByType("resource").find(e => e.name.includes("/api/collection?")) as PerformanceResourceTiming;
        return [response.responseEnd, window.marks.paint - response.responseEnd, window.marks.click, window.marks.badge];
      });
    };
    const runs: number[][][] = [[], []];
    const group = (offset: number, count: number) => Array.from({ length: count }, (_, i) => String(firstId + offset + i));
    const trials = 7;
    for (let i = 0; i < trials; i++) {
      firstId += 100;
      for (const warm of [0, 1]) {
        const before = (await batches()).length;
        await land();
        runs[warm].push(await metrics());
        await page.waitForTimeout(225); // Covers both the idle and worker coalescing windows.
        if (mode === "updated") expect((await batches()).slice(before)).toEqual(warm ? [] : [group(0, 16)]);
        if (mode === "baseline")
          expect((await batches()).slice(before).map(ids => [...ids].sort())).toEqual(warm ? [] : [group(0, 48)]);
        expect(await page.evaluate(() => window.marks.clones)).toBe(mode === "baseline" ? 1 : 0);
      }
    }
    expect(nativeRequests).toBe(trials * 2);
    for (const [i, rows] of runs.entries())
      console.log(mode, i ? "warm" : "cold", "median ms [navigation→native, native→paint, navigation→click, navigation→badge]",
        rows[0].map((_, j) => Math.round(rows.map(r => r[j]).sort((a,b) => a-b)[Math.floor(trials / 2)])));
    if (mode !== "updated" || !worker) return;

    // Scroll half a screen. Two new rows appear, four more can warm at idle,
    // and the final two rows stay cold even with room in the batch.
    await page.mouse.wheel(0, 300);
    await expect.poll(async () => (await batches()).flat().filter(id => Number(id) >= firstId).length).toBe(40);
    expect((await batches()).slice(-2)).toEqual([group(16, 8), group(24, 16)]);
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(250);
    expect((await batches()).flat().filter(id => Number(id) >= firstId)).toHaveLength(40);
    expect(nativeRequests).toBe(trials * 2);

    firstId += 100;
    await worker.evaluate(() => { collectionFixture.delay = 5000; });
    await land();
    await expect.poll(() => worker!.evaluate(() => collectionFixture.pending)).toBe(1);
    await page.mouse.click(20, 30);
    expect(await page.evaluate(() => window.marks.clicks)).toBe(2);
    await page.mouse.wheel(0, 300);
    await page.waitForFunction(() => scrollY > 0);
    expect(await worker.evaluate(() => collectionFixture.pending)).toBe(1);
    expect(await page.evaluate(() => window.marks.badge)).toBe(0);
    await worker.evaluate(() => { collectionFixture.delay = 0; });
    console.log("Five-second Services delay", await metrics());
    expect(nativeRequests).toBe(trials * 2 + 1);

    firstId += 100;
    nativeDelay = 5000;
    const loading = land();
    await expect(page.getByText("Loading collection…")).toBeVisible();
    expect((await batches()).flat().every(id => Number(id) < firstId)).toBe(true);
    await loading;
    const delayed = await metrics();
    expect(delayed[0]).toBeGreaterThanOrEqual(5000);
    console.log("Five-second native delay", delayed);
    expect(nativeRequests).toBe(trials * 2 + 2);

    // The first two IDs are cold while their neighbor is already in IndexedDB.
    firstId -= 2;
    nativeDelay = 40;
    await worker.evaluate(() => { collectionFixture.delay = 1500; });
    await land();
    await expect(page.locator("article").nth(2).locator(".signal-badge").first()).toBeVisible();
    await expect.poll(() => worker!.evaluate(() => collectionFixture.pending)).toBe(1);
    await expect(page.locator("article").first().locator(".signal-badge")).toHaveCount(0);
    await expect(page.locator("article").first().locator(".signal-badge").first()).toBeVisible();
    await worker.evaluate(() => { collectionFixture.delay = 0; });

    await worker.evaluate(async () => {
      const key = "kosmore.settings";
      const saved = await chrome.storage.local.get(key);
      await chrome.storage.local.set({ [key]: { ...saved[key] as object, enabled: true, cardOverlaysEnabled: false } });
    });
    firstId += 100;
    nativeDelay = 40;
    await page.mouse.move(899, 599);
    await page.goto("https://kosmora.io/collection", { waitUntil: "domcontentloaded" });
    await page.evaluate(() => window.nativePaint);
    await page.waitForTimeout(450);
    expect((await batches()).flat().every(id => Number(id) < firstId)).toBe(true);
    await page.locator("article").first().focus();
    await expect.poll(async () => (await batches()).flat().filter(id => Number(id) >= firstId)).toEqual(group(0, 1));
    expect(nativeRequests).toBe(trials * 2 + 4);
    // Explicit sendable-family reads still reach the relay for interest lookups.
    await page.evaluate(() => fetch("/api/collection?sendable=1&family=space&status=available").then(r => r.json()));
    expect(await page.evaluate(() => window.marks.clones)).toBe(1);

    // With only friend badges enabled, details are needed once someone on
    // the signed-in player's friend list has a saved family preference.
    firstId += 100;
    await worker.evaluate(async () => {
      const key = "kosmore.settings";
      const saved = await chrome.storage.local.get(key);
      await chrome.storage.local.set({ [key]: { ...saved[key] as object, enabled: false,
        cardOverlaysEnabled: true, showActiveAuctionsOverlay: false, showFriendInterestOverlay: true } });
    });
    await land();
    await page.waitForTimeout(250);
    expect((await batches()).flat().every(id => Number(id) < firstId)).toBe(true);
    await worker.evaluate(() => chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": { schemaVersion: 1, notes: "", families: ["Astronomy"] },
    }));
    await expect.poll(async () => (await batches()).filter(ids => ids.some(id => Number(id) >= firstId))).toEqual([group(0, 16)]);
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});
