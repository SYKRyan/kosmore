import { resolve } from "node:path";
import { launchTestBrowser } from "./browser";
import { test, expect } from "@playwright/test";
import { sellManyFixture } from "../fixtures/sell-many";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();
test("Sell Many shows one reconnect notice when the tab outlives an extension reload", async () => {
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-img").hover();
  const popup = fx.page.locator("#kosmore-root");
  await expect(popup).toBeVisible();

  const session = await fx.context.newCDPSession(fx.page);
  const errors: string[] = [];
  session.on("Runtime.exceptionThrown", ({ exceptionDetails }) => {
    errors.push(exceptionDetails.exception?.description ?? exceptionDetails.text);
  });
  try {
    await session.send("Runtime.enable");
    const nextWorker = fx.worker.waitForEvent("close");
    await fx.worker.evaluate(() => setTimeout(() => chrome.runtime.reload(), 0));
    await nextWorker;
    await fx.page.evaluate((markup) => {
      history.pushState({}, "", "/market/sell/batch?s=42.v,46.f");
      const batch = new DOMParser().parseFromString(markup, "text/html");
      document.querySelector("main")!.replaceWith(batch.querySelector("main")!);
    }, sellManyFixture(true));
    const notice = fx.page.locator('[data-kosmore-sales-warning="reconnect"]'),
      refresh = fx.page.getByRole("button", {
        name: "Refresh my listing history",
      });
    await expect(popup).toHaveCount(0);
    await expect(notice).toHaveText("Refresh this Kosmora tab to reconnect your listing history.");
    await expect(refresh).toHaveCount(0);
    await expect(fx.page.getByText(/Extension context invalidated/i)).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await session.detach();
  }
  // Chrome for Testing unregisters the command-line unpacked extension on runtime.reload().
  // Restart this same temporary profile to exercise recovery with the extension loaded.
  await fx.context.close();
  const bundle = resolve("dist");
  const context = await launchTestBrowser(fx.profile, {
    channel: "chromium",
    headless: true,
    args: ["--disable-extensions-except=" + bundle, "--load-extension=" + bundle],
  });
  try {
    await context.route("https://kosmora.io/**", (route) =>
      new URL(route.request().url()).pathname === "/market/sell/batch"
        ? route.fulfill({ body: sellManyFixture(true), contentType: "text/html" })
        : route.fulfill({ json: {} }),
    );
    const page = await context.newPage();
    await page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
    await expect(page.locator("[data-kosmore-sales-overlay]")).toHaveCount(2);
    await expect(page.locator('[data-kosmore-sales-warning="reconnect"]')).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Refresh my listing history" })).toHaveCount(0);
  } finally {
    await context.close();
  }
});
