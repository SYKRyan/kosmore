import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { useExtensionFixture } from "./extension-fixture";
import { connectFixture } from "./service-backend";
const fx = useExtensionFixture();
test("empty market history is a centered bold message while pending and failed histories remain distinct", async () => {
  await connectFixture(fx.worker, fx.context, true);
  await fx.pulsarSettings({ enabled: true, hoverDelayMs: 100, cardOverlaysEnabled: false });
  await fx.worker.evaluate(() => {
    collectionFixture.delay = 1500;
  });
  try {
    await fx.page.goto("https://kosmora.io/collection");
    await fx.page.locator(".kc-article").hover();
    await expect.poll(() => fx.worker.evaluate(() => collectionFixture.pending)).toBe(1);
    const popup = fx.page.locator("#kosmore-root"),
      market = popup.getByRole("tabpanel", { name: "Market", exact: true });
    await expect(market.getByText("No Market History", { exact: true })).toHaveCount(0);

    const empty = market.locator("strong");
    await expect(empty).toHaveText("No Market History");
    await expect(popup.locator(".last-sold")).toHaveText("Last Sale: -");
    await expect(market.locator(".chart,.stats,.daily-prices,.legend,.section-head")).toHaveCount(
      0,
    );
    await expect(market.locator(":scope > *")).toHaveCount(1);
    expect(
      Number(await empty.evaluate((el) => getComputedStyle(el).fontWeight)),
    ).toBeGreaterThanOrEqual(600);
    const box = (await market.boundingBox())!,
      message = (await empty.boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - message.x - message.width / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.y + box.height / 2 - message.y - message.height / 2)).toBeLessThanOrEqual(
      1,
    );
    await mkdir("test-results/screenshots", { recursive: true });
    await popup.screenshot({
      path: "test-results/screenshots/tooltip-no-market-history.png",
    });
    await popup.getByRole("tab", { name: "Trade", exact: true }).click();
    await expect(empty).toBeHidden();
    await popup.getByRole("tab", { name: "Market", exact: true }).click();
    await expect(empty).toBeVisible();
    await fx.worker.evaluate(() => {
      collectionFixture.delay = 0;
      collectionFixture.fail = true;
    });
    await fx.page.goto("https://kosmora.io/packs/open?recap=1");
    await fx.page.locator(".ko-grid-open").nth(3).hover();
    await expect(popup.locator("h2")).toHaveText("Andromeda");
    await expect(market.locator(".error:visible").first()).toBeVisible();
    await expect(popup.locator(".last-sold")).toBeVisible();
    await expect(popup.locator(".last-sold")).toHaveText("Last Sale: -");
    await expect(market.getByText("No Market History", { exact: true })).toHaveCount(0);
    expect(fx.writeRequests).toBe(0);
  } finally {
    await fx.worker.evaluate(() => {
      collectionFixture.fail = false;
    });
  }
});
