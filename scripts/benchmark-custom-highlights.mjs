// Run with Node 24 and the repository's pinned Playwright Chromium installed.
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { face, me } from "../tests/fixtures/data.ts";
import { serviceRow } from "../tests/fixtures/services.ts";

const rounds = Number(process.argv[2] ?? 12);
if (!Number.isInteger(rounds) || rounds < 1)
  throw new Error("Expected a positive round count");
const modes = ["off", "shiny", "market"];
const scope = process.argv[3] ?? "all";
if (!["all", "badges", "standalone"].includes(scope))
  throw new Error("Unknown scenario group");
const scenarios = [
  ["collection", true],
  ["album", true],
  ["pack", true],
  ["collection", false],
].filter(([, badges]) => scope === "all" || badges === (scope === "badges"));
const paths = {
  collection: "/collection",
  album: "/albums/benchmark",
  pack: "/packs/open",
};
const folder = resolve("test-results/highlight-benchmark");
const bundle = resolve("dist");
const service = "https://services.example.com/benchmark";
const rows = [];
let context;
try {
  context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    headless: true,
    viewport: { width: 1000, height: 600 },
    args: [
      `--disable-extensions-except=${bundle}`,
      `--load-extension=${bundle}`,
    ],
  });
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent("serviceworker"));
  const version = await worker.evaluate(
    () => chrome.runtime.getManifest().version,
  );
  const browser = await context.newCDPSession(await context.newPage());
  const browserVersion = (await browser.send("Browser.getVersion")).product;
  await browser.detach();
  const game = await context.newPage();
  const cdp = await context.newCDPSession(game);
  await cdp.send("Performance.enable");
  const taskMs = async () =>
    (await cdp.send("Performance.getMetrics")).metrics.find(
      (m) => m.name === "TaskDuration",
    ).value * 1000;

  await worker.evaluate(
    ({ service, row }) => {
      const requests = (globalThis.benchRequests = []);
      let state;
      chrome.permissions.contains = async () => true;
      chrome.identity.launchWebAuthFlow = async () =>
        chrome.identity.getRedirectURL("kosmore-services") +
        "?code=fixture&state=" +
        state;
      globalThis.fetch = async (input, init) => {
        if (!String(input).startsWith(service + "/"))
          throw new Error("Unmocked benchmark request");
        const path = String(input).slice(service.length);
        const body = init?.body && JSON.parse(String(init.body));
        requests.push({ path, ids: body?.ids ?? [] });
        if (path === "/v1/connect/start") {
          state = body.state;
          return Response.json({
            authorizationUrl: "https://kosmora.io/oauth/authorize",
          });
        }
        if (path === "/v1/connect/exchange")
          return Response.json({
            accessToken: "fixture",
            expiresAtUtc: "2099-01-01T00:00:00Z",
          });
        if (path === "/v1/me")
          return Response.json({
            id: "000000000000000000000001",
            handle: "FixturePlayer",
          });
        if (path === "/v1/cards/details") {
          await new Promise((r) => setTimeout(r, 35));
          const now = Date.now();
          return Response.json({
            cards: body.ids.map((id) => ({
              ...row,
              id,
              fetchedAtUtc: new Date(now).toISOString(),
              freshUntilUtc: new Date(now + 300_000).toISOString(),
              details: {
                ...row.details,
                card: { ...row.details.card, id },
                sales: { ...row.details.sales, shiny: row.details.sales.plain },
              },
            })),
          });
        }
        return Response.json({
          records: [],
          auctions: [],
          hasMore: false,
          generation: 0,
          cursor: 0,
        });
      };
    },
    { service, row: serviceRow("42") },
  );
  const options = await context.newPage();
  await options.goto(new URL("options.html", worker.url()).href);
  const connected = await options.evaluate(
    (base) =>
      chrome.runtime.sendMessage({
        op: "servicesConnect",
        base,
        inviteCode: "fixture",
        requestId: "benchmark",
      }),
    service,
  );
  if (!connected.ok) throw new Error(connected.error);
  await options.close();
  let fixture,
    native = [];
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === "chrome-extension:") return route.continue();
    if (url.origin !== "https://kosmora.io") return route.abort();
    if (route.request().isNavigationRequest()) {
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><style>
        *{box-sizing:border-box}body,h3,ul{padding:0;margin:0}main{width:100%}.grid{display:grid;grid-template-columns:repeat(${fixture.surface === "pack" ? 5 : 4},1fr);
        list-style:none}.kc-article{height:150px;overflow:hidden;border:1px solid #555}.kc-img{width:40px;height:40px}body{background:#171321;color:white}</style>
        <main></main>`,
      });
    }
    if (url.pathname.startsWith("/api/")) {
      native.push(url.pathname);
      return route.fulfill({
        json:
          url.pathname === "/api/me"
            ? me
            : url.pathname === "/api/collection"
              ? {
                  items: fixture.ids.map((id) => ({ card: { subjectId: id } })),
                }
              : {},
      });
    }
    return route.fulfill({ status: 204 });
  });
  const baseSettings = {
    schemaVersion: 1,
    enabled: false,
    pinnedAlbumsEnabled: false,
    salesOverlaysEnabled: false,
    collectionViewsEnabled: false,
    showPriceWarning: false,
    cardOverlaysEnabled: true,
    packOpeningsEnabled: true,
    showQuestOverlay: false,
    showOnSaleOverlay: false,
    showFriendInterestOverlay: false,
    showActiveAuctionsOverlay: false,
    showLastSalePriceOverlay: true,
    packShowHighlights: true,
    collectionShowHighlights: true,
    albumsShowHighlights: true,
  };
  async function run(surface, badges, mode, cache, round, firstId) {
    const count = surface === "pack" ? 20 : 48;
    const ids = Array.from({ length: count }, (_, i) => String(firstId + i));
    fixture = { surface, ids };
    await game.goto("about:blank");
    await worker.evaluate(
      async (settings) => {
        await chrome.storage.local.set({ "kosmore.settings": settings });
        globalThis.benchRequests.length = 0;
      },
      {
        ...baseSettings,
        showSaleHistoryOverlay: badges,
        showCustomHighlights: mode !== "off",
        highlightPolicies: [
          {
            id: "bench",
            name: "Benchmark",
            isDefault: true,
            defaultColor: "#42EFDC",
            rules: [
              {
                id: "match",
                name: "Match",
                enabled: true,
                stopProcessing: true,
                expression: {
                  version: 1,
                  source:
                    mode === "market"
                      ? "return Card.Median > 5 && Card.IsShiny;"
                      : "return Card.IsShiny;",
                },
              },
            ],
          },
        ],
      },
    );
    native = [];
    await game.goto("https://kosmora.io" + paths[surface], {
      waitUntil: "load",
    });
    await game.waitForTimeout(80);
    const startCpu = await taskMs();
    const tiles = ids.map((id, i) =>
      face(
        id,
        "Card " + id,
        "kc-rare" + (i % 4 === 0 ? " kc-veil" : ""),
      ).replace(/<img[^>]*>/, ""),
    );
    const html =
      surface === "pack"
        ? '<div class="ko-summary"><ul class="grid ko-grid">' +
          tiles.map((t) => "<li>" + t + "</li>").join("") +
          "</ul></div>"
        : '<div class="grid">' + tiles.join("") + "</div>";
    const phases = await game.evaluate(
      async ({ surface, mode, badges, html }) => {
        // Use the same frame sampler in every arm, including off. Observe the
        // rendered sale badge and the attribute that applies the card glow.
        const frame = () =>
          new Promise((resolve) => requestAnimationFrame(resolve));
        async function sample(first, n, action) {
          const start = performance.now();
          await action();
          const cards = [...document.querySelectorAll("article")].slice(
            first,
            first + n,
          );
          let firstBadge = null,
            allBadges = null,
            allGlows = null,
            frames = [],
            last = performance.now(),
            elapsed;
          for (;;) {
            await frame();
            const now = performance.now();
            frames.push(now - last);
            last = now;
            elapsed = now - start;
            const badgeCount = cards.filter((c) =>
              c
                .querySelector("[data-kosmore-card-overlays]")
                ?.shadowRoot?.querySelector(".signal-badge.sale"),
            ).length;
            const glowCount = cards.filter((c) =>
              c.hasAttribute("data-kosmore-custom-highlight"),
            ).length;
            if (badgeCount) firstBadge ??= elapsed;
            if (badgeCount === n) allBadges ??= elapsed;
            if (glowCount === n / 4) allGlows ??= elapsed;
            // The last matching shiny precedes three nonmatching cards. Leave
            // time for their queued reads before scrolling or taking the warm sample.
            if (
              elapsed >= (badges ? 450 : 1250) &&
              (!badges || allBadges !== null) &&
              (mode === "off" || allGlows !== null)
            ) {
              if (
                cards.length !== n ||
                cards.some(
                  (c) =>
                    c.hasAttribute("data-kosmore-custom-highlight") !==
                    (mode !== "off" && !!c.querySelector(".kc-veil")),
                )
              )
                throw Error("Wrong cards highlighted");
              break;
            }
            if (elapsed > 12000)
              throw Error(
                JSON.stringify({
                  surface,
                  mode,
                  badges,
                  first,
                  n,
                  badgeCount,
                  glowCount,
                  card: cards[0]?.outerHTML.slice(0, 300),
                }),
              );
          }
          return {
            firstBadge,
            allBadges,
            allGlows,
            elapsed,
            p95Frame: frames.sort((a, b) => a - b)[
              Math.ceil(frames.length * 0.95) - 1
            ],
          };
        }
        const open = await sample(0, surface === "pack" ? 20 : 16, async () => {
          if (surface === "collection")
            await (await fetch("/api/collection?split=1&limit=48")).json();
          document.querySelector("main").innerHTML = html;
        });
        const scroll =
          surface === "pack"
            ? null
            : await sample(16, 16, () => window.scrollTo(0, 600));
        return { open, scroll };
      },
      { surface, mode, badges, html },
    );
    const cpu = (await taskMs()) - startCpu;
    const requests = await worker.evaluate(() => globalThis.benchRequests);
    const details = requests.filter((q) => q.path === "/v1/cards/details");
    const fetched = details.flatMap((q) => q.ids);
    return {
      round,
      surface,
      badges,
      mode,
      cache,
      ...phases,
      cpu,
      detailRequests: details.length,
      detailIds: fetched.length,
      uniqueDetailIds: new Set(fetched).size,
      detailBatchSizes: details.map((q) => q.ids.length),
      native: [...native],
      services: requests.map((q) => q.path),
    };
  }
  await mkdir(folder, { recursive: true });
  let next = 100000;
  for (let round = -1; round < rounds; round++) {
    // Discard a complete warm-up block; rotate/reverse condition order within each surface.
    const k = (round + 6) % 6,
      order = [...modes.slice(k % 3), ...modes.slice(0, k % 3)];
    if (k >= 3) order.reverse();
    for (const [surface, badges] of scenarios)
      for (const mode of order) {
        next += 100;
        for (const cache of ["cold", "warm"]) {
          const row = await run(surface, badges, mode, cache, round, next);
          if (round >= 0) rows.push(row);
        }
      }
    console.log(
      round < 0 ? "Warm-up complete" : "Completed round " + (round + 1),
    );
    await writeFile(
      join(folder, scope + "-results.json"),
      JSON.stringify(
        { version, browserVersion, rounds, latencyMs: 35, rows },
        null,
        2,
      ),
    );
  }
  const median = (values) => {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!sorted.length) return null;
    const mid = Math.floor(sorted.length / 2);
    return Number(
      ((sorted[mid] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2).toFixed(
        1,
      ),
    );
  };
  const summary = [];
  for (const [surface, badges] of scenarios) {
    for (const cache of ["cold", "warm"]) {
      for (const mode of modes) {
        const group = rows.filter(
          (r) =>
            r.surface === surface &&
            r.badges === badges &&
            r.cache === cache &&
            r.mode === mode,
        );
        summary.push({
          surface,
          badges,
          cache,
          mode,
          openBadgesMs: median(group.map((r) => r.open.allBadges)),
          scrollBadgesMs: median(group.map((r) => r.scroll?.allBadges)),
          openGlowsMs: median(group.map((r) => r.open.allGlows)),
          taskMs: median(group.map((r) => r.cpu)),
          cardRequests: median(group.map((r) => r.detailRequests)),
        });
      }
    }
  }
  console.table(summary);
  console.log("Results:", join(folder, scope + "-results.json"));
} finally {
  await context?.close();
}
