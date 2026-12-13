import { expect, test } from "@playwright/test";
import { resolve } from "node:path";
import { launchTestBrowser } from "./browser";
import { face, me } from "../fixtures/data";
import { mockServiceCards } from "./service-card";
import { serviceDetails } from "../fixtures/services";
import { parseServicesCard } from "../../src/shared/services";
import { WINDOW_SCALE, WINDOW_SESSION, WINDOW_SIZE } from "../../src/shared/tooltip-window";

test("Picture-in-Picture follows hover, handles shortcuts and restores its size", async () => {
  const bundle = resolve(process.env.KOSMORE_TEST_BUNDLE ?? "dist");
  const context = await launchTestBrowser("", {
    channel: "chromium",
    headless: false,
    viewport: null,
    args: [`--disable-extensions-except=${bundle}`, `--load-extension=${bundle}`],
  });
  try {
    await context.route("https://kosmora.io/**", (route) => {
      if (new URL(route.request().url()).pathname.startsWith("/api/"))
        return route.fulfill({ json: {} });
      return route.fulfill({
        contentType: "text/html",
        body: `<a href="/card/42">${face()}</a><a href="/card/43">${face("43", "Voyager 1")}</a>`,
      });
    });
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    await mockServiceCards(
      worker,
      ["42", "43"].map((id) => ({ card: parseServicesCard(serviceDetails(id), id) })),
    );
    const update = (settings: object) =>
      worker.evaluate(
        (changes) =>
          navigator.locks.request("kosmore.settings", async () => {
            const key = "kosmore.settings";
            const old = (await chrome.storage.local.get(key))[key] as object;
            await chrome.storage.local.set({ [key]: { schemaVersion: 1, ...old, ...changes } });
          }),
        settings,
      );
    await update({
      hoverDelayMs: 100,
      popupWidth: 300,
      hoverTooltipHotkeys: {
        notesTab: { code: "KeyN", ctrl: false, alt: false, shift: false, meta: false },
      },
    });
    const options = await context.newPage();
    await options.goto(new URL("options.html#hover-tooltip", worker.url()).href);
    const section = options.locator("#hover-tooltip");
    const enabled = section.getByRole("checkbox", { name: "Enable Pop Outs" });
    const mode = section.getByRole("group", { name: "Mode", exact: true });
    await expect(enabled).toBeChecked();
    await expect(mode.getByRole("radio").first()).toHaveAccessibleName("Window");
    await expect(mode.getByRole("radio", { name: "Window", exact: true })).toBeChecked();
    await enabled.uncheck();
    await expect(mode).toBeHidden();
    const launch = section.getByRole("button", { name: "Open Tooltip" });
    await expect(launch).toBeHidden();
    await section.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(enabled).toBeChecked();
    const windowOpening = context.waitForEvent("page");
    await launch.click();
    const settingsWindow = await windowOpening;
    await expect(settingsWindow.getByRole("status")).toContainText("Hover over a card");
    await launch.click();
    expect(context.pages().filter((p) => p.url().endsWith("/tooltip.html"))).toHaveLength(1);
    // The button uses the visible mode even before Save. Opening from Settings
    // gives PiP an owner independent of the active game document.
    await mode.getByRole("radio", { name: "Picture-in-Picture" }).check();
    const pipOpening = context.waitForEvent("page");
    await launch.click();
    const settingsPip = await pipOpening;
    const settingsView = settingsPip.frameLocator("iframe");
    await expect(settingsView.getByRole("status")).toContainText("Hover over a card");
    await expect.poll(() => settingsWindow.isClosed()).toBe(true);
    await section.getByRole("button", { name: "Save", exact: true }).click();
    await expect
      .poll(() =>
        worker.evaluate(
          async () =>
            (
              (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"] as {
                popOutMode?: string;
              }
            ).popOutMode,
        ),
      )
      .toBe("pictureInPicture");
    const game = await context.newPage();
    await game.goto("https://kosmora.io/collection");
    await game.locator("a").first().hover();
    await expect(settingsView.getByRole("heading", { name: "Northern Lights" })).toBeVisible();
    await settingsView.getByRole("button", { name: "Adjust tooltip scale", exact: true }).click();
    const settingsScalePanel = settingsView.getByRole("dialog", {
      name: "Tooltip scale",
      exact: true,
    });
    await expect(settingsScalePanel.getByRole("spinbutton")).toHaveCount(1);
    await settingsPip.evaluate(() => window.resizeTo(260, 280));
    await expect.poll(() => settingsPip.evaluate(() => innerWidth)).toBeLessThan(300);
    await game.goto("https://kosmora.io/market");
    await game.locator("a").nth(1).hover();
    await expect(settingsView.getByRole("heading", { name: "Voyager 1" })).toBeVisible();
    await game.reload();
    await game.locator("a").first().hover();
    await expect(settingsView.getByRole("heading", { name: "Northern Lights" })).toBeVisible();
    await options.reload();
    await expect.poll(() => settingsPip.isClosed()).toBe(true);
    await expect
      .poll(() =>
        worker.evaluate(
          async (key) => (await chrome.storage.session.get(key))[key],
          WINDOW_SESSION,
        ),
      )
      .toBeUndefined();
    await expect(mode.getByRole("radio", { name: "Picture-in-Picture" })).toBeChecked();
    const normal = game.locator("#kosmore-root");
    const popOut = normal.getByRole("button", { name: "Pop out card tooltip" });
    await game.bringToFront();
    await game.mouse.move(0, 400);
    await game.locator("a").first().hover();
    await normal.getByRole("button", { name: "Pin popup", exact: true }).click();
    const open = async () => {
      const waiting = context.waitForEvent("page");
      await popOut.click();
      const pip = await waiting;
      return { pip, view: pip.frameLocator("iframe") };
    };
    const { pip, view } = await open();
    await expect(view.getByRole("heading", { name: "Northern Lights" })).toBeVisible();
    await expect(view.getByRole("button", { name: "Pin popup" })).toHaveCount(0);
    await expect(view.locator(".title-bar")).toHaveCount(0);
    await expect(view.getByRole("button", { name: "Close KosMore popup" })).toHaveCount(0);
    await expect(normal).toHaveCount(0);
    await game.bringToFront();
    await game.keyboard.press("n");
    await expect(view.getByRole("tab", { name: "Notes" })).toHaveAttribute("aria-selected", "true");
    const other = await context.newPage();
    await other.goto("https://kosmora.io/collection");
    await other.locator("a").nth(1).hover();
    await expect(view.getByRole("heading", { name: "Voyager 1" })).toBeVisible();
    await view.getByRole("tab", { name: "Market", exact: true }).click();
    await pip.keyboard.press("n");
    await expect(view.getByRole("tab", { name: "Notes" })).toHaveAttribute("aria-selected", "true");
    await view.getByRole("button", { name: "Adjust tooltip scale" }).click();
    const scale = view.getByRole("spinbutton", { name: "Tooltip scale percentage" });
    await scale.fill("75");
    await scale.press("Enter");
    await expect(view.locator("#kosmore-root")).toHaveCSS("--popup-scale", "0.75");
    await pip.evaluate(() => window.resizeTo(245, 265));
    await expect.poll(() => pip.evaluate(() => innerWidth)).toBeLessThan(300);
    const size = await pip.evaluate(() => [innerWidth, innerHeight]);
    await pip.close();
    await expect(popOut).toBeVisible();
    const again = await open();
    await expect(again.view.locator("#kosmore-root")).toHaveCSS("--popup-scale", "0.75");
    await expect.poll(() => again.pip.evaluate(() => [innerWidth, innerHeight])).toEqual(size);
    await update({ enablePopOuts: false });
    await expect.poll(() => again.pip.isClosed()).toBe(true);
    await expect(normal).toBeVisible();
    await expect(popOut).toBeHidden();
    await update({ enablePopOuts: true });
    await expect(popOut).toBeVisible();
  } finally {
    await context.close();
  }
});

test("minimal tooltip window follows game tabs and restores its own size and scale", async () => {
  const bundle = resolve(process.env.KOSMORE_TEST_BUNDLE ?? "dist");
  const context = await launchTestBrowser("", {
    channel: "chromium",
    headless: false,
    viewport: null,
    args: [`--disable-extensions-except=${bundle}`, `--load-extension=${bundle}`],
  });
  try {
    await context.route("https://kosmora.io/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.startsWith("/api/")) return route.fulfill({ json: path === "/api/me" ? me : {} });
      if (path.startsWith("/media/")) return route.fulfill({ status: 204 });
      return route.fulfill({
        contentType: "text/html",
        body: `<main><a style="display:block;width:160px" href="/card/42">${face()}</a><a style="display:block;width:160px" href="/card/43">${face("43", "Voyager 1")}</a><input aria-label="Search cards"></main>`,
      });
    });
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    await mockServiceCards(
      worker,
      ["42", "43"].map((id) => ({ card: parseServicesCard(serviceDetails(id), id) })),
    );
    await worker.evaluate(() =>
      navigator.locks.request("kosmore.settings", () =>
        chrome.storage.local.set({
          "kosmore.settings": {
            schemaVersion: 1,
            popOutMode: "window",
            popupHeight: 560,
            hoverDelayMs: 100,
            hoverTooltipHotkeys: Object.fromEntries(
              Object.entries({
                notesTab: "KeyN",
                marketTab: "KeyM",
                close: "KeyX",
                pin: "KeyP",
              }).map(([action, code]) => [
                action,
                { code, ctrl: false, alt: false, shift: false, meta: false },
              ]),
            ),
          },
        }),
      ),
    );
    const game = await context.newPage();
    await game.goto("https://kosmora.io/collection");
    const first = game.locator("a").first();
    await first.hover();
    const normal = game.locator("#kosmore-root");
    await normal.getByRole("button", { name: "Pin popup", exact: true }).click();
    await normal.getByRole("button", { name: "Adjust tooltip scale" }).click();
    await normal.getByRole("spinbutton").fill("80");
    await normal.getByRole("spinbutton").press("Enter");
    await expect(normal).toHaveCSS("--popup-scale", "0.8");
    await normal.getByRole("tab", { name: "Notes" }).click();
    await expect(normal).toHaveCSS("--popup-scale", "0.8");
    const bounds = await normal.boundingBox();
    const open = async () => {
      const waiting = context.waitForEvent("page");
      await normal.getByRole("button", { name: "Pop out card tooltip" }).click();
      const page = await waiting;
      await page.waitForURL("**/tooltip.html");
      return page;
    };
    const detached = await open();
    const popup = detached.locator("#kosmore-root");
    await expect(popup.locator(".title-bar")).toHaveCount(0);
    await expect(popup.getByRole("heading", { name: "Northern Lights" })).toBeVisible();
    await expect(normal).toHaveCount(0);
    await expect(popup.getByRole("tab", { name: "Notes" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await game.bringToFront();
    await game.keyboard.press("m");
    await expect(popup.getByRole("tab", { name: "Market" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await game.getByLabel("Search cards").press("n");
    await expect(game.getByLabel("Search cards")).toHaveValue("n");
    await expect(popup.getByRole("tab", { name: "Market" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await detached.bringToFront();
    await detached.keyboard.press("n");
    await expect(popup.getByRole("tab", { name: "Notes" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await popup.getByLabel("Card notes").press("x");
    await expect(popup.getByLabel("Card notes")).toHaveValue("x");
    await popup.getByLabel("Card notes").fill("Viewed in a pop-out");
    await popup.getByRole("button", { name: "Save notes" }).click();
    await expect(popup.getByText("Saved locally", { exact: true })).toBeVisible();
    await expect(
      popup.getByRole("button", { name: /pin popup|pop out card tooltip|close kosmore popup/i }),
    ).toHaveCount(0);
    expect(await detached.evaluate(async () => (await chrome.windows.getCurrent()).type)).toBe(
      "popup",
    );
    await expect.poll(() => detached.evaluate(() => innerWidth)).toBeCloseTo(bounds!.width, -1);
    await expect.poll(() => detached.evaluate(() => innerHeight)).toBeCloseTo(bounds!.height, -1);
    await popup.getByRole("button", { name: "Adjust tooltip scale" }).click();
    const percent = popup.getByRole("spinbutton", { name: "Tooltip scale percentage" });
    await expect(percent).toHaveValue("80");
    await percent.fill("115");
    await percent.press("Enter");
    await expect(popup).toHaveCSS("--popup-scale", "1.15");
    expect(await popup.evaluate((el) => [el.clientWidth, el.clientHeight])).toEqual(
      await detached.evaluate(() => [innerWidth, innerHeight]),
    );
    await detached.evaluate(async () => {
      const win = await chrome.windows.getCurrent();
      await chrome.windows.update(win.id!, { width: 240, height: 200 });
    });
    await expect
      .poll(() =>
        worker.evaluate(async (key) => (await chrome.storage.local.get(key))[key], WINDOW_SIZE),
      )
      .toEqual({ width: 240, height: 200, resized: true });
    await expect(popup).toHaveAttribute("data-short", "");
    await popup.getByRole("button", { name: "Adjust tooltip scale" }).scrollIntoViewIfNeeded();
    const other = await context.newPage();
    await other.goto("https://kosmora.io/market");
    await other.locator("a").nth(1).hover();
    await expect(popup.getByRole("heading", { name: "Voyager 1" })).toBeVisible();
    await expect(other.locator("#kosmore-root")).toHaveCount(0);
    expect(await other.evaluate(() => document.hasFocus())).toBe(true);
    await other.mouse.move(300, 320);
    await expect(popup.getByRole("heading", { name: "Voyager 1" })).toBeVisible();
    await expect(popup.getByLabel("Card notes")).toHaveValue("");
    await first.focus();
    await expect(popup.getByLabel("Card notes")).toHaveValue("Viewed in a pop-out");
    await other.locator("a").nth(1).focus();
    await expect(popup.getByRole("heading", { name: "Voyager 1" })).toBeVisible();
    await popup.getByRole("link", { name: /Listed For/ }).click();
    await expect(other).toHaveURL(/\/market\?q=/);
    await expect(game).toHaveURL("https://kosmora.io/collection");
    await other.locator("a").nth(1).focus();
    await expect(popup.getByRole("heading", { name: "Voyager 1" })).toBeVisible();
    await other.close();
    await expect(detached.getByRole("status", { name: "" }).first()).toContainText(
      "Inspect a card",
    );
    await detached.close();
    await expect
      .poll(() =>
        worker.evaluate(
          async (key) => (await chrome.storage.session.get(key))[key],
          WINDOW_SESSION,
        ),
      )
      .toBeUndefined();
    await first.hover();
    await expect(normal.getByRole("button", { name: "Unpin popup" })).toBeVisible();
    await expect(normal).toHaveCSS("--popup-scale", "0.8");
    const again = await open();
    await expect(again.locator("#kosmore-root")).toHaveCSS("--popup-scale", "1.15");
    expect(
      await again.evaluate(async () => {
        const win = await chrome.windows.getCurrent();
        return [win.width, win.height];
      }),
    ).toEqual([240, 200]);
    expect(
      await again.evaluate(async (key) => (await chrome.storage.local.get(key))[key], WINDOW_SCALE),
    ).toBe(115);
    const cdp = await context.newCDPSession(again);
    await cdp.send("ServiceWorker.enable");
    await cdp.send("ServiceWorker.stopAllWorkers");
    const third = await context.newPage();
    await third.goto("https://kosmora.io/collection");
    await third.locator("a").nth(1).focus();
    await expect(again.getByRole("heading", { name: "Voyager 1" })).toBeVisible();
    await expect(third.locator("#kosmore-root")).toHaveCount(0);
    await again.evaluate(async () => {
      const previous = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as object;
      await chrome.storage.local.set({
        "kosmore.settings": { ...previous, useOverlayButtonInsteadOfHover: true },
      });
    });
    await third.getByRole("button", { name: "Open card tooltip for Northern Lights" }).click();
    await expect(again.getByRole("heading", { name: "Northern Lights" })).toBeVisible();
    await again.evaluate((key) => chrome.storage.local.remove(key), WINDOW_SCALE);
    await again.close();
    await expect(normal.getByRole("button", { name: "Unpin popup" })).toBeVisible();
    const sizeOnly = await open();
    await expect(sizeOnly.locator("#kosmore-root")).toHaveCSS("--popup-scale", "0.8");
    expect(await sizeOnly.evaluate(() => [outerWidth, outerHeight])).toEqual([240, 200]);
    // Earlier versions also stored the automatically assigned opening size.
    // Start from the active hover layout when that ambiguous record exists.
    await sizeOnly.evaluate(async (key) => {
      await chrome.storage.local.set({ [key]: { width: 1200, height: 800 } });
      const saved = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as object;
      await chrome.storage.local.set({
        "kosmore.settings": {
          ...saved,
          popupWidth: 260,
          popupHeight: 175,
          fullScreenCenteredOnOpen: true,
        },
      });
    }, WINDOW_SIZE);
    await sizeOnly.close();
    await expect(normal.getByRole("button", { name: "Unpin popup" })).toBeVisible();
    expect((await normal.boundingBox())!.width).toBeGreaterThan(300);
    const fromFullscreen = await open();
    await expect.poll(() => fromFullscreen.evaluate(() => innerWidth)).toBeCloseTo(260 * 0.8, -1);
    await expect.poll(() => fromFullscreen.evaluate(() => innerHeight)).toBeCloseTo(175 * 0.8, -1);
    const firstSize = await fromFullscreen.evaluate(() => [outerWidth, outerHeight]);
    await fromFullscreen.close();
    await expect(normal.getByRole("button", { name: "Unpin popup" })).toBeVisible();
    await game.evaluate(() => window.focus());
    const activeWorker =
      context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    await activeWorker.evaluate(async () => {
      const saved = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as object;
      await chrome.storage.local.set({
        "kosmore.settings": { ...saved, popupWidth: 350, popupHeight: 240 },
      });
    });
    await expect
      .poll(() =>
        normal.evaluate((node) => (node as HTMLElement).style.getPropertyValue("--popup-scale")),
      )
      .toBe("0.8");
    const resizedHover = await open();
    await expect
      .poll(() => resizedHover.evaluate(() => [outerWidth, outerHeight]))
      .toEqual(firstSize);
    await game.getByRole("button", { name: "Open card tooltip for Northern Lights" }).click();
    await resizedHover.getByRole("button", { name: "Adjust tooltip scale" }).click();
    const scalePanel = resizedHover.getByRole("dialog", { name: "Tooltip scale", exact: true });
    await expect(scalePanel.getByRole("spinbutton")).toHaveCount(1);
    await resizedHover.getByRole("button", { name: "Adjust tooltip scale" }).click();
    await resizedHover.evaluate(async () => {
      const win = await chrome.windows.getCurrent();
      await chrome.windows.update(win.id!, { width: 120, height: 96 });
    });
    await expect.poll(() => resizedHover.evaluate(() => outerWidth)).toBeLessThan(240);
    const compactSize = await resizedHover.evaluate(() => [outerWidth, outerHeight]);
    expect(compactSize[0]).toBeLessThan(240);
    expect(compactSize[1]).toBeLessThanOrEqual(120);
    await game.bringToFront();
    await first.focus();
    await Promise.all([resizedHover.waitForEvent("close"), game.keyboard.press("x")]);
    await expect(normal.getByRole("button", { name: "Unpin popup" })).toBeVisible();
    const compact = await open();
    await expect.poll(() => compact.evaluate(() => [outerWidth, outerHeight])).toEqual(compactSize);
    await compact.evaluate(async () => {
      const win = await chrome.windows.getCurrent();
      await chrome.windows.update(win.id!, { width: 321, height: 193 });
    });
    await compact.close();
    await expect(normal.getByRole("button", { name: "Unpin popup" })).toBeVisible();
    const restored = await open();
    await expect.poll(() => restored.evaluate(() => [outerWidth, outerHeight])).toEqual([321, 193]);
    await restored.evaluate(async () => {
      const win = await chrome.windows.getCurrent();
      await chrome.windows.update(win.id!, { width: 620, height: 360 });
    });
    await expect.poll(() => restored.evaluate(() => outerWidth)).toBe(620);
    const grip = restored.getByTitle("Drag to resize pop-out window");
    const corner = (await grip.boundingBox())!;
    const x = corner.x + corner.width / 2,
      y = corner.y + corner.height / 2;
    await restored.mouse.move(x, y);
    await restored.mouse.down();
    await restored.mouse.move(x - 340, y - 120, { steps: 8 });
    await restored.mouse.up();
    await expect.poll(() => restored.evaluate(() => [outerWidth, outerHeight])).toEqual([280, 240]);
    await restored.close();
    await expect(normal.getByRole("button", { name: "Unpin popup" })).toBeVisible();
    const afterDrag = await open();
    await expect
      .poll(() => afterDrag.evaluate(() => [outerWidth, outerHeight]))
      .toEqual([280, 240]);
    await afterDrag.evaluate(async () => {
      const win = await chrome.windows.getCurrent();
      await chrome.windows.update(win.id!, { state: "maximized" });
    });
    await afterDrag.close();
    await expect(normal.getByRole("button", { name: "Unpin popup" })).toBeVisible();
    const maximized = await open();
    await expect
      .poll(() => maximized.evaluate(async () => (await chrome.windows.getCurrent()).state))
      .toBe("maximized");
    await maximized.evaluate(async () => {
      const win = await chrome.windows.getCurrent();
      await chrome.windows.update(win.id!, { state: "normal" });
    });
    await expect
      .poll(() => maximized.evaluate(() => [outerWidth, outerHeight]))
      .toEqual([280, 240]);
  } finally {
    await context.close();
  }
});
