import { expect, test, type Page } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { launchTestBrowser } from "./browser";
import { ALBUM_A, albums, card, face, me } from "../fixtures/data";

test("pinned album request counts across card views, revisits, reloads and tabs", async () => {
  test.setTimeout(360_000);
  const bundle = resolve(process.env.KOSMORE_TEST_BUNDLE ?? "dist");
  const profile = await mkdtemp(resolve(tmpdir(), "kosmore-album-counts-"));
  const count = process.env.KOSMORE_ALBUM_BENCHMARK ? 200 : 6;
  const context = await launchTestBrowser(profile, {
    channel: "chromium",
    headless: true,
    viewport: { width: 1440, height: 1000 },
    args: [
      `--disable-extensions-except=${bundle}`,
      `--load-extension=${bundle}`,
    ],
  });
  try {
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker"));
    const version = await worker.evaluate(
      () => chrome.runtime.getManifest().version,
    );
    const ids = Array.from({ length: count }, (_, i) => String(1000 + i));
    await worker.evaluate(
      async ({ ids, album }) => {
        const evidence = Object.fromEntries(
          ids
            .filter((_, i) => i % 5 !== 4)
            .map((id) => {
              const i = Number(id) - 1000;
              return [
                id,
                {
                  [album]: {
                    contains: (i % 5) % 2 === 0,
                    confirmedAt: Date.now() - (i % 5 >= 2 ? 600_000 : 0),
                  },
                },
              ];
            }),
        );
        await navigator.locks.request("kosmore.settings", () => chrome.storage.local.set({
          "kosmore.settings": {
            schemaVersion: 1,
            enabled: true,
            hoverDelayMs: 100,
            showSaleHistoryOverlay: false,
            showActiveAuctionsOverlay: false,
            showOnSaleOverlay: false,
            showFriendInterestOverlay: false,
            showQuestOverlay: false,
            pinnedAlbums: { fixtureplayer: [album] },
          },
          "kosmore.albumMembership.fixtureplayer": evidence,
        }));
      },
      { ids, album: ALBUM_A },
    );
    const html =
      "<!doctype html><main>" +
      ids
        .map(
          (id) =>
            `<a href="/card/${id}" style="display:block;width:240px;height:140px">${face(id, "Card " + id)}</a>`,
        )
        .join("") +
      "</main>";
    const requests: string[] = [];
    await context.route("https://kosmora.io/**", (route) => {
      const { pathname, search, searchParams } = new URL(route.request().url());
      if (pathname.startsWith("/api/")) requests.push(pathname + search);
      if (pathname === "/api/me") return route.fulfill({ json: me });
      if (pathname === "/api/albums")
        return route.fulfill({
          json: albums((Number(searchParams.get("contains")) % 5) % 2 === 0),
        });
      if (pathname.startsWith("/api/collection/"))
        return route.fulfill({ json: card(pathname.split("/").pop()) });
      if (route.request().isNavigationRequest())
        return route.fulfill({ contentType: "text/html", body: html });
      return route.fulfill({ json: {} });
    });
    const totals = [];
    async function visit(page: Page) {
      await page.locator("main article").first().waitFor();
      const start = requests.length;
      await page.evaluate(
        async ({ ids, check }) => {
          for (const [i, id] of ids.entries()) {
            const anchor = document.querySelector<HTMLElement>(
              `a[href="/card/${id}"] article`,
            )!;
            anchor.scrollIntoView({ block: "center" });
            const start = performance.now();
            for (;;) {
              anchor.dispatchEvent(
                new PointerEvent("pointerover", {
                  bubbles: true,
                  pointerType: "mouse",
                  clientX: 80,
                  clientY: 100,
                }),
              );
              await new Promise((done) => setTimeout(done, 130));
              const host = document.querySelector("#kosmore-root");
              const tile =
                host?.shadowRoot?.querySelector<HTMLButtonElement>(
                  ".album-add",
                );
              if (
                host?.getAttribute("aria-label") === "KosMore · Card " + id &&
                tile
              ) {
                if (check) {
                  const status = tile.querySelector("small")?.textContent;
                  const expected = [
                    "Already added",
                    undefined,
                    "Last known: already added",
                    "Last known: not added",
                    undefined,
                  ][i % 5];
                  if (status !== expected)
                    throw Error(
                      id + " status " + status + " expected " + expected,
                    );
                }
                break;
              }
              if (performance.now() - start > 5000)
                throw Error(
                  "Tooltip " +
                    id +
                    ": " +
                    host?.shadowRoot?.textContent?.slice(-800),
                );
            }
          }
        },
        { ids, check: version !== "2.1.5" },
      );
      const calls = requests.slice(start);
      return {
        total: calls.length,
        membership: calls.filter((path) =>
          path.startsWith("/api/albums?contains="),
        ).length,
        catalog: calls.filter((path) => path === "/api/albums").length,
        ownership: calls.filter((path) => path.startsWith("/api/collection/"))
          .length,
      };
    }
    const page = await context.newPage();
    await page.goto("https://kosmora.io/collection");
    totals.push(await visit(page), await visit(page));
    await page.reload();
    totals.push(await visit(page));
    const other = await context.newPage();
    await other.goto(page.url());
    totals.push(await visit(other));
    console.log(
      "Pinned album benchmark",
      version,
      count,
      JSON.stringify(totals),
      "all native calls",
      requests.length,
    );
    if (version !== "2.1.5") {
      expect(
        requests.filter(
          (path) =>
            path.includes("contains=") || path.startsWith("/api/collection/"),
        ),
      ).toEqual([]);
      expect(requests.filter((path) => path === "/api/albums")).toHaveLength(1);
    }
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});
