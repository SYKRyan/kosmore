import { test, expect } from "@playwright/test";
import { useExtensionFixture } from "./extension-fixture";
import { connectFixture } from "./service-backend";
import { OPENING } from "../fixtures/data";
const fx = useExtensionFixture();
test("pack summary star stops when offscreen overlays finish during a card entrance", async () => {
  await connectFixture(fx.worker, fx.context);
  await fx.worker.evaluate(() => {
    collectionFixture.delay = 2000;
  });
  await fx.worker.evaluate(async () => {
    const key = "kosmore.settings";
    const saved = (await chrome.storage.local.get(key))[key] as object;
    await chrome.storage.local.set({
      [key]: { ...saved, showSaleHistoryOverlay: true },
    });
  });
  const viewport = fx.page.viewportSize()!;
  try {
    await fx.page.setViewportSize({ width: 1440, height: 335 });
    await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    const badge = fx.page.locator(
      ".ko-summary > [data-kosmore-pack-summary-status]:has(+ .ko-grid)",
    );
    const star = badge.locator(".kosmore-star");
    const grid = fx.page.locator(".ko-grid");
    const cards = fx.page.locator(".ko-grid > li");
    await expect(badge.getByText("KosMore", { exact: true })).toBeVisible();
    const gridTop = await grid.evaluate((element) => element.getBoundingClientRect().top);
    await expect(badge.getByRole("status")).toContainText("Loading card overlays");
    await expect(badge.getByRole("status")).toHaveCSS("clip-path", "inset(50%)");
    await expect(star).toHaveCSS("animation-name", "spin");
    await expect(star).toHaveCSS("color", "rgb(222, 193, 127)");
    await fx.page.emulateMedia({ reducedMotion: "reduce" });
    await expect(star).toHaveCSS("animation-name", "none");
    await expect(badge.getByRole("status")).toContainText("Loading card overlays");
    await fx.page.emulateMedia({ reducedMotion: "no-preference" });

    const last = cards.nth(4);
    await expect(last).not.toBeInViewport();
    await expect.poll(() => fx.worker.evaluate(() => collectionFixture.pending)).toBe(1);
    await fx.page.addStyleTag({
      content: `@keyframes recap-card-entrance { from { opacity: 0 } to { opacity: 1 } }
        .ko-grid > li:nth-child(5) { animation: recap-card-entrance 60s both; }`,
    });

    await expect(grid.locator("[data-kosmore-card-overlays] .sale")).toHaveCount(6);
    await expect(star).toHaveCSS("animation-name", "none");
    expect(
      await last.evaluate((element) =>
        element.getAnimations().some((animation) => animation.playState === "running"),
      ),
    ).toBe(true);
    await expect(star).toHaveCSS("color", "rgb(134, 239, 172)");
    await expect(badge.getByText("KosMore")).toHaveCSS("color", "rgb(134, 239, 172)");
    await expect(badge.getByRole("status")).toBeEmpty();
    expect(await grid.evaluate((element) => element.getBoundingClientRect().top)).toBe(gridTop);

    await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}`);
    await expect(fx.page.locator("[data-kosmore-pack-summary-status]")).toHaveCount(0);
  } finally {
    await fx.page.goto("about:blank");

    await fx.page.emulateMedia({ reducedMotion: null });
    await fx.page.setViewportSize(viewport);
  }
});
