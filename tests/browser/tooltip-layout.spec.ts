import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { multiSelectFixture } from "../fixtures/multi-select";
import { OPENING, face } from "../fixtures/data";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();

for (const surface of ["Collection", "What Goes"]) {
  test(`tooltip button scrolling prioritizes visible cards on ${surface}`, async () => {
    const fusion = surface === "What Goes";
    const url = "https://kosmora.io/" + (fusion ? "fusion" : "collection") + "?buttonTiming=1";
    await fx.pulsarSettings({
      useOverlayButtonInsteadOfHover: !fusion,
      fusionReviewOverlayButton: fusion,
      cardOverlaysEnabled: false,
      fusionSettingsEnabled: true,
    });
    const cards = Array.from({ length: 360 }, (_, i) => `<li>${face("42", "Card " + i)}</li>`).join(
      "",
    );
    const body = `<style>*{box-sizing:border-box}body,ul{margin:0;padding:0}
      dialog{padding:0;width:80vw} ul{display:grid;grid-template-columns:repeat(6,1fr);list-style:none}
      dialog ul{height:60vh;overflow:auto} li{height:${fusion ? 15 : 25}vh;padding:12px}
      article{position:relative;height:100%}.kc-img{width:12px;height:12px}</style>
      <dialog aria-label="What Goes"></dialog><template><ul data-testid="mf-list">${cards}</ul></template>`;
    await fx.page.route(url, (route) => route.fulfill({ contentType: "text/html", body }));
    try {
      await fx.page.goto(url);
      await expect(fx.page.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
      const timing = await fx.page.evaluate(async (fusion) => {
        const frame = () => new Promise<number>(requestAnimationFrame);
        const dialog = document.querySelector("dialog")!;
        const parent = fusion ? dialog : document.body;
        let previous = await frame();
        parent.append(document.querySelector("template")!.content.cloneNode(true));
        if (fusion) dialog.showModal();
        const grid = parent.querySelector("ul")!;
        grid.addEventListener("click", () => (grid.dataset.nativeClick = "1"));
        const scroller = fusion ? grid : document.scrollingElement!;
        const tiles = Array.from(grid.children);
        const intervals: number[] = [];
        const tick = async () => {
          const now = await frame();
          intervals.push(now - previous);
          previous = now;
        };
        async function measure(row: number) {
          const start = performance.now();
          scroller.scrollTop = tiles[0].clientHeight * row;
          const visible = tiles.slice(row * 6, (row + 4) * 6);
          for (let frames = 0; performance.now() - start < 5000; frames++) {
            if (
              visible.every((tile) => {
                const host = tile.querySelector("[data-kosmore-tooltip-buttons]");
                const button = host?.shadowRoot?.querySelector("button");
                if (!button || button.hidden || button.disabled) return false;
                const rect = button.getBoundingClientRect();
                return (
                  document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) ===
                  host
                );
              })
            )
              return { frames, ms: Math.round(performance.now() - start) };
            await tick();
          }
          throw new Error("Visible tooltip buttons never became clickable at row " + row);
        }
        const opening = await measure(0);
        await tick();
        await tick();
        const scroll = await measure(1);
        const jump = await measure(48);
        const reverse = await measure(0);
        for (let i = 0; i < 18; i++) await tick();
        intervals.sort((a, b) => a - b);
        return {
          opening,
          scroll,
          jump,
          reverse,
          frameP95: intervals[Math.ceil(intervals.length * 0.95) - 1],
        };
      }, fusion);
      console.log(surface, "tooltip readiness", JSON.stringify(timing));
      if (!process.env.KOSMORE_TEST_BUNDLE) {
        expect(timing.scroll.frames).toBe(0);
        expect(timing.jump.frames).toBeLessThanOrEqual(2);
        expect(timing.reverse.frames).toBe(0);
      }
      await fx.page
        .getByRole("button", { name: "Open card tooltip for Card 288", exact: true })
        .click();
      await expect(fx.page.locator("#kosmore-root")).toHaveAttribute(
        "aria-label",
        "KosMore · Card 288",
      );
      await expect(fx.page.locator("[data-native-click]")).toHaveCount(0);
    } finally {
      await fx.page.unroute(url);
    }
  });
}

test("overlay button: follows replaced cards and scroll clipping without changing native layout", async () => {
  await fx.enableTooltipButtons();
  await fx.page.goto("https://kosmora.io/collection");
  await expect(fx.tooltipButton()).toBeVisible();
  await fx.page.locator("a").evaluate((e) => {
    const clip = document.createElement("div");
    clip.id = "clip";
    clip.style.cssText = "height:160px;overflow:auto;width:350px";
    e.before(clip);
    clip.append(e);
  });
  await expect(fx.tooltipButton()).not.toBeInViewport();
  await fx.page.locator("#clip").evaluate((e) => (e.scrollTop = e.scrollHeight));
  await expect(fx.tooltipButton()).toBeVisible();
  await fx.page
    .locator("a")
    .evaluate(
      (e, html) =>
        (e.outerHTML = `<a href="/card/46" style="display:block;width:270px;margin:30px">${html}</a>`),
      face("46", "Andromeda"),
    );
  await expect(fx.tooltipButton()).toHaveCount(0);
  await expect(fx.tooltipButton("Andromeda")).toBeVisible();
  await fx.tooltipButton("Andromeda").click();
  await expect(fx.page.locator("#kosmore-root")).toContainText("Andromeda");
  await fx.page.locator("#clip > a").evaluate((e) => e.remove());
  await expect(fx.tooltipButton("Andromeda")).toHaveCount(0);
  await expect(fx.page.locator("#kosmore-root")).toHaveCount(0);
});

test("overlay button: pinned details change only on a press and reveal buttons never advance the pack", async () => {
  await fx.enableTooltipButtons();
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await fx.tooltipButton().first().click();
  const popup = fx.page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await fx.page.locator(".ko-grid-open").nth(3).hover();
  await fx.page.waitForTimeout(200);
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await fx.tooltipButton("Andromeda").click();
  await expect(popup.locator("h2")).toHaveText("Andromeda");
  await expect(popup).toHaveAttribute("data-pinned", "");
  await fx.page.keyboard.press("Escape");
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}`);
  await fx.tooltipButton().click();
  await expect(popup).toContainText("Northern Lights");
  await expect(fx.page.locator("body")).toHaveAttribute("data-advances", "0");
  await fx.page.keyboard.press("Escape");
  await fx.page.locator(".ko-card").click();
  await expect(fx.page.locator("body")).toHaveAttribute("data-advances", "1");
});

test("overlay button: stays attached through synchronous nested scrolling without waiting for a frame", async () => {
  await fx.enableTooltipButtons();
  await fx.page.goto("https://kosmora.io/collection");
  await expect(fx.tooltipButton()).toBeVisible();
  await fx.page.locator("a").evaluate((link) => {
    const scroller = document.createElement("div"),
      content = document.createElement("div");
    scroller.id = "glued-scroll";
    scroller.style.cssText = "width:450px;height:450px;overflow:auto";
    content.style.cssText =
      "box-sizing:border-box;width:900px;height:1600px;padding:120px;position:relative";
    link.before(scroller);
    scroller.append(content);
    content.append(link);
    link.style.margin = "0";
  });
  await expect(fx.tooltipButton()).toBeVisible();
  await expect(fx.page.locator("#glued-scroll [data-kosmore-tooltip-buttons]")).toHaveCount(1);
  const offsets = await fx.page.evaluate(() => {
    const scroller = document.querySelector<HTMLElement>("#glued-scroll")!;
    const card = document.querySelector(".kc-article")!;
    const host = document.querySelector("[data-kosmore-tooltip-buttons]")!;
    const button = host.shadowRoot!.querySelector("button")!;
    const values = [];
    for (const amount of [0, 37, 80, 15, 55, 0]) {
      // All samples happen in one JS task, before any scroll/animation callback.
      scroller.scrollTop = amount;
      scroller.scrollLeft = amount / 2;
      const face = card.getBoundingClientRect(),
        rect = button.getBoundingClientRect();
      values.push({
        x: rect.left + rect.width / 2 - face.left,
        y: rect.top + rect.height / 2 - face.bottom,
      });
    }
    return values;
  });
  for (const offset of offsets) {
    expect(Math.abs(offset.x - 8)).toBeLessThan(1);
    expect(Math.abs(offset.y + 8)).toBeLessThan(1);
  }
});

test("overlay button: many-sale cards use the thumbnail corner and leave price and copy controls unchanged", async () => {
  await fx.enableTooltipButtons();
  await fx.page.goto("https://kosmora.io/market/sell/batch");
  const rows = fx.page.locator(".bsell-row"),
    first = fx.tooltipButton(),
    second = fx.tooltipButton("Andromeda");
  await expect(fx.tooltipButtonLayer()).toHaveCount(2);
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  await expect(rows.locator(".kc-article [data-kosmore-tooltip-buttons]")).toHaveCount(0);
  const box = (await rows.first().locator(".bsell-thumb").boundingBox())!,
    rect = (await first.boundingBox())!;
  expect(Math.abs(rect.x + rect.width / 2 - (box.x + 8))).toBeLessThan(1);
  expect(Math.abs(rect.y + rect.height / 2 - (box.y + box.height - 8))).toBeLessThan(1);
  await rows.first().locator(".bsell-name").hover();
  await fx.page.waitForTimeout(200);
  await expect(fx.page.locator("#kosmore-root")).toHaveCount(0);
  await first.click();
  await expect(fx.page.locator("#kosmore-root")).toContainText("Northern Lights");
  await expect(fx.page.locator("body")).toHaveAttribute("data-copy-clicks", "0");
  await expect(
    fx.page.getByLabel("Starting price for Northern Lights", { exact: true }),
  ).toHaveValue("12.00");
  await fx.page.keyboard.press("Escape");
  await second.click();
  await expect(fx.page.locator("#kosmore-root")).toContainText("Andromeda");
  await fx.page.keyboard.press("Escape");
  await mkdir("test-results/screenshots", { recursive: true });
  await fx.page.screenshot({
    path: "test-results/screenshots/tooltip-buttons-many-sale.png",
  });
  await fx.page
    .getByRole("button", {
      name: "Choose copy of Northern Lights",
      exact: true,
    })
    .click();
  await expect(fx.page.locator("body")).toHaveAttribute("data-copy-clicks", "1");
  await fx.page.getByRole("button", { name: "Remove Northern Lights", exact: true }).click();
  await expect(first).toHaveCount(0);
  await expect(second).toBeVisible();
});

test("outside dismissal: preference defaults off, cancels, saves and applies to an open game tab", async () => {
  await fx.enableTooltipButtons();
  await fx.page.goto("https://kosmora.io/collection");
  await fx.tooltipButton().click();
  // The default preserves the existing click-through behavior.
  await fx.page.locator('a[href="/card/42"]').click();
  await expect(fx.page).toHaveURL("https://kosmora.io/card/42");
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#hover-tooltip`);
    const group = options.locator("#hover-tooltip"),
      toggle = group.getByLabel("Outside Click Closes Tooltip Only", {
        exact: true,
      });
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await group
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await group.getByRole("button", { name: "Save", exact: true }).click();
    await expect(group.getByRole("status")).toContainText("Saved.");
    await options.reload();
    await expect(toggle).toBeChecked();
    await mkdir("test-results/screenshots", { recursive: true });
    await group.screenshot({
      path: "test-results/screenshots/outside-click-settings.png",
    });
    await fx.page.goto("https://kosmora.io/collection");
    await fx.tooltipButton().click();
    await expect(fx.page.locator("#kosmore-root")).toBeVisible();
    await fx.page.locator('a[href="/card/42"]').click();
    await expect(fx.page.locator("#kosmore-root")).toHaveCount(0);
    await expect(fx.page).toHaveURL("https://kosmora.io/collection");
    await fx.page.locator('a[href="/card/42"]').click();
    await expect(fx.page).toHaveURL("https://kosmora.io/card/42");
  } finally {
    await options.close();
  }
});

test("outside dismissal: hover tooltips consume a dismissal click while pinned tooltips retain native navigation", async () => {
  await fx.worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": { ...settings, outsideClickClosesTooltipOnly: true },
    });
  });
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-article").hover();
  await expect(fx.page.locator("#kosmore-root")).toBeVisible();
  await fx.page.locator('a[href="/card/42"]').click();
  await expect(fx.page.locator("#kosmore-root")).toHaveCount(0);
  await expect(fx.page).toHaveURL("https://kosmora.io/collection");
  await fx.page.mouse.move(10, 10);
  await fx.page.locator(".kc-article").hover();
  const popup = fx.page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await fx.page.locator('a[href="/card/42"]').click();
  await expect(fx.page).toHaveURL("https://kosmora.io/card/42");
  await expect(popup).toHaveAttribute("data-pinned", "");
});

test("outside dismissal: moving to another card does not allow a quick dismissal click to activate it", async () => {
  await fx.worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...settings,
        outsideClickClosesTooltipOnly: true,
        hoverDelayMs: 500,
      },
    });
  });
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await fx.page.locator(".ko-grid-open").first().hover();
  await expect(fx.page.locator("#kosmore-root")).toBeVisible();
  const other = fx.page.locator(".ko-grid-open").nth(3);
  await other.hover();
  await fx.page.locator("#kosmore-root").hover();
  await fx.page.waitForTimeout(550);
  await expect(fx.page.locator("#kosmore-root h2")).toHaveText("Northern Lights");
  await other.click();
  await expect(fx.page.locator("#kosmore-root")).toHaveCount(0);
  await expect(fx.page.locator("body")).toHaveAttribute("data-opens", "0");
  await other.click();
  await expect(fx.page.locator("body")).toHaveAttribute("data-opens", "1");
});

test("outside dismissal: unpinned tooltips consume native multi-select presses and pinned ones permit them", async () => {
  await fx.enableTooltipButtons();
  await fx.worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": { ...settings, outsideClickClosesTooltipOnly: true },
    });
  });
  await fx.page.route("https://kosmora.io/collection", (route) =>
    route.fulfill({ contentType: "text/html", body: multiSelectFixture() }),
  );
  try {
    await fx.page.goto("https://kosmora.io/collection");
    await fx.page.locator(".kc-link").first().dispatchEvent("pointerdown");
    await expect(fx.page.locator(".pick-hit")).toHaveCount(2);
    await fx.tooltipButton().click();
    await expect(fx.page.locator("#kosmore-root")).toBeVisible();
    await fx.page.evaluate(() => {
      document.body.dataset.outsideDowns = "0";
      document.addEventListener(
        "pointerdown",
        () => {
          document.body.dataset.outsideDowns = String(
            Number(document.body.dataset.outsideDowns) + 1,
          );
        },
        true,
      );
    });
    const pick = fx.page.locator(".pick-hit").first();
    await pick.click();
    await expect(fx.page.locator("#kosmore-root")).toHaveCount(0);
    await expect(pick).toHaveAttribute("aria-pressed", "true");
    await expect(fx.page.locator("body")).toHaveAttribute("data-outside-downs", "0");
    await pick.click();
    await expect(pick).toHaveAttribute("aria-pressed", "false");
    await fx.tooltipButton().click();
    const popup = fx.page.locator("#kosmore-root");
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await pick.click();
    await expect(pick).toHaveAttribute("aria-pressed", "true");
    await expect(popup).toHaveAttribute("data-pinned", "");
  } finally {
    await fx.page.unroute("https://kosmora.io/collection");
  }
});

test("outside dismissal: touch dismisses without following the underlying card link and the next tap works", async () => {
  await fx.enableTooltipButtons();
  await fx.worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...settings,
        outsideClickClosesTooltipOnly: true,
        popupHeight: 480,
      },
    });
  });
  const phone = await fx.context.newPage();
  try {
    await phone.setViewportSize({ width: 390, height: 844 });
    const touch = await fx.context.newCDPSession(phone);
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    const tap = async (x: number, y: number) => {
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    };
    await phone.goto("https://kosmora.io/collection");
    await phone.locator(".kc-img").evaluate((e) => (e.style.height = "550px"));
    const button = phone.locator("[data-kosmore-tooltip-buttons] button");
    await expect(button).toBeVisible();
    const trigger = (await button.boundingBox())!;
    await tap(trigger.x + trigger.width / 2, trigger.y + trigger.height / 2);
    const popup = phone.locator("#kosmore-root");
    await expect(popup).toBeVisible();
    const card = (await phone.locator(".kc-article").boundingBox())!,
      bounds = (await popup.boundingBox())!;
    const x = card.x + card.width / 2,
      y = card.y + card.height - 40;
    expect(y).toBeGreaterThan(bounds.y + bounds.height);
    await tap(x, y);
    await expect(popup).toHaveCount(0);
    await expect(phone).toHaveURL("https://kosmora.io/collection");
    await tap(x, y);
    await expect(phone).toHaveURL("https://kosmora.io/card/42");
  } finally {
    await phone.close();
  }
});

test("mobile friendly: subgroup contains all three opt-in settings and supports save, cancel, and the master switch", async () => {
  await fx.page.goto("https://kosmora.io/collection");
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#hover-tooltip`);
    const group = options.locator("#hover-tooltip"),
      mobile = group.getByRole("group", {
        name: "Mobile Friendly",
        exact: true,
      });
    await expect(mobile).toBeVisible();
    for (const label of [
      "Use Overlay Button Instead of Hover",
      "Outside Click Closes Tooltip Only",
      "Full Screen & Centered on Open",
    ])
      await expect(mobile.getByLabel(label, { exact: true })).not.toBeChecked();
    const full = mobile.getByLabel("Full Screen & Centered on Open", {
      exact: true,
    });
    await full.check();
    await expect(group.getByLabel("Tooltip width", { exact: true })).toBeDisabled();
    await expect(group.getByLabel("Tooltip height", { exact: true })).toBeDisabled();
    await group
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(full).not.toBeChecked();
    await expect(group.getByLabel("Tooltip width", { exact: true })).toBeEnabled();
    await mobile.getByLabel("Use Overlay Button Instead of Hover", { exact: true }).check();
    await mobile.getByLabel("Outside Click Closes Tooltip Only", { exact: true }).check();
    await full.check();
    await group.getByRole("button", { name: "Save", exact: true }).click();
    await expect(fx.tooltipButton()).toBeVisible();
    await fx.tooltipButton().click();
    await expect(fx.page.locator("#kosmore-root")).toHaveAttribute("data-full-screen", "");
    const rect = (await fx.page.locator("#kosmore-root").boundingBox())!;
    expect(rect.x).toBe(24);
    expect(rect.y).toBe(24);
    await options.reload();
    await expect(full).toBeChecked();
    await group.getByRole("switch", { name: "Enable card hover tooltips", exact: true }).uncheck();
    await expect(full).toBeDisabled();
    await expect(fx.page.locator("#kosmore-root")).toHaveCount(0);
    await group.getByRole("switch", { name: "Enable card hover tooltips", exact: true }).check();
    await options.setViewportSize({ width: 390, height: 900 });
    await group.scrollIntoViewIfNeeded();
    await mkdir("test-results/screenshots", { recursive: true });
    await group.screenshot({
      path: "test-results/screenshots/mobile-friendly-settings-390.png",
    });
    expect(await options.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  } finally {
    await options.close();
  }
});

test("hover tooltip UI scale compensates for browser zoom and scales resize limits", async () => {
  await fx.enableTooltipButtons();
  await fx.pulsarSettings({ popupHeight: 600 });
  await fx.page.goto("https://kosmora.io/collection");
  await fx.tooltipButton().click();
  const popup = fx.page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const control = popup.getByRole("button", { name: "Unpin popup" });
  const controlHeight = () => control.evaluate((el) => el.getBoundingClientRect().height);
  const originalHeight = await controlHeight();
  const options = await fx.context.newPage();
  const zoomGame = (zoom: number) =>
    fx.worker.evaluate(async (factor) => {
      const [tab] = await chrome.tabs.query({ url: "https://kosmora.io/collection" });
      await chrome.tabs.setZoom(tab.id!, factor);
    }, zoom);
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#hover-tooltip`);
    const group = options.locator("#hover-tooltip");
    const scale = group.getByRole("spinbutton", { name: "UI Scale" });
    const lock = group.getByRole("switch", { name: "Lock to browser zoom" });
    const save = group.getByRole("button", { name: "Save", exact: true });
    await expect(scale).toHaveValue("100");
    const adjust = popup.getByRole("button", { name: "Adjust tooltip scale" });
    const gear = popup.getByRole("button", { name: "Settings", exact: true });
    const left = (await adjust.boundingBox())!,
      right = (await gear.boundingBox())!;
    expect(left.x).toBeLessThan(right.x);
    expect(left.y).toBeCloseTo(right.y, 0);
    expect(left.width).toBeCloseTo(right.width, 0);
    await adjust.click();
    const picker = popup.getByRole("dialog", { name: "Tooltip scale", exact: true });
    const slider = picker.getByRole("slider"),
      percent = picker.getByRole("spinbutton");
    await expect(slider).toBeFocused();
    await expect(percent).toHaveValue("100");
    await expect(picker.getByText("Tooltip scale", { exact: true })).toHaveCSS("font-size", "11px");
    await expect(percent).toHaveCSS("width", "32.5px");
    const fitsMaximum = await percent.evaluate((input: HTMLInputElement) => {
      const style = getComputedStyle(input);
      const canvas = document.createElement("canvas").getContext("2d")!;
      canvas.font = style.fontSize + " " + style.fontFamily;
      return (
        canvas.measureText(input.max).width <=
        input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      );
    });
    expect(fitsMaximum).toBe(true);
    await slider.press("ArrowRight");
    await expect(scale).toHaveValue("101");
    await expect(percent).toHaveValue("101");
    await percent.fill("20");
    await percent.press("Enter");
    await expect(scale).toHaveValue("20");
    await expect(popup).toHaveCSS("--popup-scale", "0.2");
    expect((await picker.boundingBox())!.width).toBeGreaterThan(180);
    await percent.fill("201");
    await percent.press("Tab");
    await expect(scale).toHaveValue("20");
    if (!(await picker.isVisible())) await adjust.click();
    await expect(percent).toHaveValue("20");
    await slider.press("Escape");
    await expect(picker).toBeHidden();
    await expect(popup).toBeVisible();
    await scale.fill("33");
    await save.click();
    const width = () => popup.evaluate((el) => el.getBoundingClientRect().width);
    await expect.poll(width).toBeCloseTo(440 * 0.33, 0);
    await adjust.click();
    await expect(slider).toHaveValue("33");
    await adjust.click();
    await expect(picker).toBeHidden();
    await lock.check();
    await expect(scale).toBeEditable();
    await expect(scale).toHaveValue("33");
    await save.click();
    await zoomGame(3);
    await expect.poll(width).toBeCloseTo(440 * 0.11, 0);
    await scale.fill("75");
    await expect(group.getByText(/effective scale is 25%/)).toBeVisible();
    await save.click();
    await expect.poll(width).toBeCloseTo(440 * 0.25, 0);
    await expect
      .poll(async () => (await controlHeight()) * 3)
      .toBeCloseTo(originalHeight * 0.75, 0);
    for (const [edge, key] of [
      ["e", "ArrowLeft"],
      ["s", "ArrowUp"],
    ]) {
      const handle = popup.getByLabel(`Resize popup ${edge} edge`, { exact: true });
      for (let step = 0; step < 3; step++) await handle.press(`Shift+${key}`);
    }
    await expect.poll(width).toBeCloseTo(160 * 0.25, 0);
    await expect
      .poll(() => popup.evaluate((el) => el.getBoundingClientRect().height))
      .toBeCloseTo(120 * 0.25, 0);
    await zoomGame(1);
    await expect(scale).toHaveValue("75");
    await expect.poll(width).toBeCloseTo(160 * 0.75, 0);
    await options.reload();
    await expect(lock).toBeChecked();
    await lock.uncheck();
    await expect(scale).toBeEnabled();
    await expect(scale).toHaveValue("75");
  } finally {
    await zoomGame(1);
    await options.close();
  }
});

test("mobile friendly: full-screen fills and centers in the viewport on every open and resize without overwriting saved size", async () => {
  await fx.enableTooltipButtons();
  await fx.worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...settings,
        fullScreenCenteredOnOpen: true,
        outsideClickClosesTooltipOnly: true,
        popupWidth: 510,
        popupHeight: 700,
        popupPosition: { left: 180, top: 95 },
      },
    });
  });
  const popup = fx.page.locator("#kosmore-root");
  for (const size of [
    { width: 390, height: 844 },
    { width: 844, height: 390 },
    { width: 1200, height: 900 },
  ]) {
    await fx.page.setViewportSize(size);
    await fx.page.goto("https://kosmora.io/collection");
    await fx.tooltipButton().click();
    await expect(popup).toBeVisible();
    await expect
      .poll(async () => await popup.boundingBox())
      .toEqual({
        x: 24,
        y: 24,
        width: size.width - 48,
        height: size.height - 48,
      });
    await expect(
      popup.getByRole("button", { name: "Close KosMore popup", exact: true }),
    ).toBeVisible();
    await expect(popup.locator(".resize-handle:visible")).toHaveCount(0);
    await popup.getByRole("tab", { name: "Notes", exact: true }).click();
    await expect(popup.getByLabel("Card notes", { exact: true })).toBeVisible();
    await fx.page.mouse.click(12, 12);
    await expect(popup).toHaveCount(0);
  }
  await fx.page.setViewportSize({ width: 390, height: 844 });
  await fx.page.goto("https://kosmora.io/collection");
  await fx.tooltipButton().click();
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await fx.page.setViewportSize({ width: 390, height: 500 });
  await expect
    .poll(async () => await popup.boundingBox())
    .toEqual({ x: 24, y: 24, width: 342, height: 452 });
  await fx.page.mouse.click(12, 12);
  await expect(popup).toBeVisible();
  const stored = await fx.worker.evaluate(
    async () => (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"],
  );
  expect(stored).toMatchObject({
    popupWidth: 510,
    popupHeight: 700,
    popupPosition: { left: 180, top: 95 },
  });
  await popup.getByRole("button", { name: "Unpin popup", exact: true }).click();
  await fx.page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(async () => await popup.boundingBox())
    .toEqual({ x: 24, y: 24, width: 342, height: 796 });
  const viewportSession = await fx.context.newCDPSession(fx.page);
  await viewportSession.send("Emulation.setPageScaleFactor", {
    pageScaleFactor: 1.25,
  });
  await expect.poll(() => fx.page.evaluate(() => visualViewport!.width)).toBeLessThan(390);
  await expect
    .poll(async () => {
      const viewport = await fx.page.evaluate(() => ({
        width: visualViewport!.width,
        height: visualViewport!.height,
        left: visualViewport!.offsetLeft,
        top: visualViewport!.offsetTop,
      }));
      const bounds = (await popup.boundingBox())!;
      return Math.max(
        Math.abs(bounds.x - viewport.left - 24),
        Math.abs(bounds.y - viewport.top - 24),
        Math.abs(bounds.width - viewport.width + 48),
        Math.abs(bounds.height - viewport.height + 48),
      );
    })
    .toBeLessThan(1);
  await viewportSession.send("Emulation.setPageScaleFactor", {
    pageScaleFactor: 1,
  });
  await viewportSession.detach();
  await expect
    .poll(async () => await popup.boundingBox())
    .toEqual({ x: 24, y: 24, width: 342, height: 796 });
  await mkdir("test-results/screenshots", { recursive: true });
  await fx.page.screenshot({
    path: "test-results/screenshots/full-screen-tooltip-phone.png",
  });
  await fx.worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": { ...settings, fullScreenCenteredOnOpen: false },
    });
  });
  await expect(popup).not.toHaveAttribute("data-full-screen", "");
  expect((await popup.boundingBox())!.height).toBeCloseTo(700, 1);
  await fx.page.setViewportSize({ width: 1440, height: 1000 });
  await fx.page.keyboard.press("Escape");
});

test("mobile friendly: full-screen hover tooltips close from the buffer even without the click-only preference", async () => {
  await fx.worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": { ...settings, fullScreenCenteredOnOpen: true },
    });
  });
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-article").hover();
  const popup = fx.page.locator("#kosmore-root");
  await expect(popup).toHaveAttribute("data-full-screen", "");
  await fx.page.mouse.click(12, 12);
  await expect(popup).toHaveCount(0);
});
