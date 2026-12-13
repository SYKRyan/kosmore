import { expect, test } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { launchTestBrowser } from "./browser";
import { face } from "../fixtures/data";
import { serviceDetails } from "../fixtures/services";
import { parseServicesCard } from "../../src/shared/services";

test("Fusion review paints cached visible cards on opening and scrolling", async () => {
  test.slow();
  const bundle = resolve(process.env.KOSMORE_TEST_BUNDLE ?? "dist");
  const profile = await mkdtemp(resolve(tmpdir(), "kosmore-review-"));
  const context = await launchTestBrowser(profile, {
    channel: "chromium",
    headless: true,
    viewport: { width: 1100, height: 800 },
    args: [`--disable-extensions-except=${bundle}`, `--load-extension=${bundle}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const ids = Array.from({ length: 200 }, (_, i) => String(1001 + i));
    const { defaultBaseUrl: base } = JSON.parse(
      await readFile(resolve(bundle, "services-config.json"), "utf8"),
    );
    await worker.evaluate(
      async ({ ids, base, card }) => {
        await chrome.storage.local.set({
          "kosmore.settings": {
            schemaVersion: 1,
            showSaleHistoryOverlay: true,
            showLastSalePriceOverlay: true,
            showActiveAuctionsOverlay: false,
            showOnSaleOverlay: false,
            showFriendInterestOverlay: false,
            showQuestOverlay: false,
            fusionReviewOverlayButton: true,
            fusionWarningThreshold: 1,
          },
        });
        await new Promise<void>((resolve, reject) => {
          const open = indexedDB.open("kosmore.services");
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result,
              tx = db.transaction("cards", "readwrite");
            for (const id of ids)
              tx.objectStore("cards").put({
                key: JSON.stringify([base, id]),
                fetchedAt: Date.now(),
                freshUntil: Date.now() + 300_000,
                card: { ...card, id },
              });
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onabort = () => reject(tx.error);
          };
        });
      },
      { ids, base, card: parseServicesCard(serviceDetails("42"), "42") },
    );
    const page = await context.newPage();
    const html = `<style>dialog{width:900px}ul{display:grid;grid-template-columns:repeat(6,1fr);
      height:450px;overflow:auto;list-style:none;margin:0;padding:0}li{height:150px}
      article{height:140px;position:relative}img{width:24px;height:18px}</style>
      <button id="review">See them all and keep some</button><dialog><h2>What Goes</h2></dialog>
      <template><ul data-testid="mf-list">${ids.map((id) => "<li>" + face(id).replace(/src="[^"]+"/, 'src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs="') + "</li>").join("")}</ul></template>
      <script>review.onclick=()=>{const d=document.querySelector("dialog");d.append(document.querySelector("template").content.cloneNode(true));d.showModal()}</script>`;
    await page.route("https://kosmora.io/**", (route) =>
      route.fulfill(
        route.request().isNavigationRequest()
          ? { contentType: "text/html", body: html }
          : { json: {} },
      ),
    );
    const samples: { first: number; all: number; scroll: number; frameP95: number }[] = [];
    const trials = process.env.KOSMORE_FUSION_BENCHMARK ? 7 : 1;
    for (let i = 0; i < trials; i++) {
      await page.goto("https://kosmora.io/fusion?mode=many");
      await page.waitForTimeout(150);
      await page.evaluate(
        (ids) =>
          window.postMessage(
            {
              type: "kosmore.servicesCards",
              path: "/api/fusion/cards",
              ids,
            },
            location.origin,
          ),
        ids,
      );
      await page.waitForTimeout(500);
      const result = await page.evaluate(async () => {
        const frame = () => new Promise<number>(requestAnimationFrame);
        await frame();
        const start = performance.now();
        document.querySelector<HTMLButtonElement>("#review")!.click();
        const grid = document.querySelector<HTMLUListElement>("dialog ul")!;
        const intervals: number[] = [];
        let previous = start;
        async function measure(first: number, since: number) {
          const cards = Array.from(grid.children).slice(first, first + 18);
          let firstMs: number | undefined;
          while (performance.now() - since < 5000) {
            await frame();
            const now = performance.now();
            if (now > previous) intervals.push(now - previous);
            previous = now;
            const hits = cards.filter((card) =>
              card
                .querySelector("[data-kosmore-card-overlays]")
                ?.shadowRoot?.querySelector(".sale"),
            );
            if (hits.length) firstMs ??= Math.max(0, now - since);
            if (hits.length === cards.length)
              return { first: firstMs!, all: Math.max(0, now - since) };
          }
          throw new Error("Visible sale badges did not finish painting");
        }
        const opening = await measure(0, start);
        const scrollStart = performance.now();
        grid.scrollTop = 450;
        const scroll = await measure(18, scrollStart);
        // Include the remaining grid work after the next viewport has painted.
        while (performance.now() - start < 350) {
          await frame();
          const now = performance.now();
          intervals.push(now - previous);
          previous = now;
        }
        intervals.sort((a, b) => a - b);
        return {
          first: opening.first,
          all: opening.all,
          scroll: scroll.all,
          frameP95: intervals[Math.ceil(intervals.length * 0.95) - 1],
        };
      });
      samples.push(result);
      await expect(page.locator("[data-kosmore-review-status]")).toHaveCount(0);
    }
    if (trials > 1) {
      const median = (key: keyof (typeof samples)[number]) =>
        samples.map((s) => s[key]).sort((a, b) => a - b)[Math.floor(trials / 2)];
      console.log(
        "Fusion review benchmark",
        await worker.evaluate(() => chrome.runtime.getManifest().version),
        {
          first: median("first"),
          all: median("all"),
          scroll: median("scroll"),
          frameP95: median("frameP95"),
        },
        samples,
      );
    }
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});
