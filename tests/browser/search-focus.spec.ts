import { test, expect, type Locator } from "@playwright/test";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();
async function checkCardWidth(panel: Locator) {
  const issues = await panel.getByRole("dialog").evaluate((dialog) => {
    const issues: string[] = [];
    for (const el of [
      dialog,
      ...dialog.querySelectorAll<HTMLElement>(
        "main, header, footer, .fact, .match, .links, .summary, .quest-group, li, button, a",
      ),
    ]) {
      const name = el.className || el.tagName;
      if (el.scrollWidth > el.clientWidth)
        issues.push(name + " overflows by " + (el.scrollWidth - el.clientWidth));
      if (el.scrollHeight > el.clientHeight && getComputedStyle(el).overflowY === "auto") {
        const right = el.getBoundingClientRect().left + el.clientLeft + el.clientWidth;
        for (const child of el.children) {
          if (child.getBoundingClientRect().right > right - 7)
            issues.push(name + " scrollbar crowds " + (child.className || child.tagName));
        }
      }
    }
    return issues;
  });
  expect(issues).toEqual([]);
}
test("Settings search focuses, filters across tabs and preserves edits at every width", async () => {
  await fx.page.goto("https://kosmora.io/collection");
  const page = await fx.context.newPage();
  await fx.mockLinkedAccount(page);
  try {
    await page.goto("chrome-extension://" + fx.extensionId + "/options.html");
    const search = page.getByRole("searchbox", { name: "Search settings" });
    await expect(search).toBeFocused();
    await expect(search).toHaveCSS("height", "32px");
    const heading = page.locator(".settings-nav .nav-heading");
    await expect(heading).toHaveText("KosMore");
    await expect(heading).toHaveCSS("text-transform", "none");
    await expect(page.locator(".settings-nav .nav-heading + .settings-search")).toBeVisible();
    const delay = page.getByLabel("Hover delay", { exact: true });
    await delay.fill("450");
    await search.fill("focus recommendations");
    await expect(page.locator("#fusion")).toBeVisible();
    await expect(page.locator("#card-overlays")).toBeHidden();
    await expect(page.locator(".settings-nav-link:visible")).toHaveCount(1);
    await expect(
      page.getByLabel("Show Focus recommendations during Fusion", { exact: true }),
    ).not.toBeChecked();
    const family = page.getByRole("switch", {
      name: "Show Focus recommendations during Fusion",
      exact: true,
    });
    const chase = page.getByRole("switch", { name: "Chase tools", exact: true });
    const requests = page.getByRole("checkbox", {
      name: "Show requested Full Art cards",
      exact: true,
    });
    await expect(family).toBeVisible();
    await expect(chase).toBeHidden();
    await expect(requests).toBeHidden();
    await search.fill("requested full art");
    await expect(family).toBeHidden();
    await expect(page.locator("#pack-openings")).toBeVisible();
    await expect(chase).toBeEnabled();
    await expect(requests).toBeDisabled();
    await expect(requests).toBeVisible();
    await expect(page.getByLabel("Automatically restore focuses after fusion")).toHaveCount(0);
    expect((await requests.boundingBox())!.x).toBeGreaterThan((await chase.boundingBox())!.x);
    await search.fill("friend hover delay");
    await expect(page.getByLabel("Friend hover delay", { exact: true })).toBeVisible();
    await search.fill("Disable Pulse Animation");
    await expect(page.getByLabel("Highlight my lowest listings")).toBeVisible();
    await expect(page.getByLabel("Warn when my listing is undercut")).toBeVisible();
    await search.fill("noresult_7xk");
    await expect(page.locator(".settings-empty")).toBeVisible();
    await expect(page.locator(".settings-nav-link:visible")).toHaveCount(0);
    await search.press("Escape");
    await expect(delay).toHaveValue("450");
    for (const width of [640, 390, 320]) {
      await page.setViewportSize({ width, height: 820 });
      await expect(search).toHaveCSS("height", width <= 600 ? "36px" : "32px");
      await search.fill("undercut");
      await expect(page.getByLabel("Warn when my listing is undercut")).toBeVisible();
      await expect(page.getByLabel("Show quest icon on cards", { exact: true })).toBeHidden();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      ).toBeTruthy();
    }
    await page.setViewportSize({ width: 1280, height: 820 });
    await expect(page.locator(".settings-nav .nav-heading + .settings-search")).toBeVisible();
    await expect(search).toHaveValue("undercut");
    expect(fx.writeRequests).toBe(0);
  } finally {
    await page.close();
  }
});
test("Layout edits apply immediately, both sale values open separate details and closing restores the card", async () => {
  await fx.marketData(true, { last: () => "99000000" });
  await fx.page.goto("https://kosmora.io/collection");
  const page = await fx.context.newPage();
  await fx.mockLinkedAccount(page);
  try {
    await page.goto("chrome-extension://" + fx.extensionId + "/options.html#card-overlays");
    const editor = page.locator("#card-overlays .km-layout");
    await expect(page.locator("#card-overlays .km-layout + .rule + .location-list")).toBeVisible();
    const highlights = page.locator("#show-custom-highlights");
    const warnings = page.locator("#show-price-warning");
    expect((await highlights.boundingBox())!.y).toBeLessThan((await warnings.boundingBox())!.y);
    const sample = editor.getByRole("group", { name: "Sample card. Select a corner" });
    await expect(sample.getByText("FixturePlayer", { exact: true })).toBeVisible();
    await expect(editor.getByRole("switch", { name: "Menu + card back" })).toBeVisible();
    await expect(editor.getByRole("checkbox", { name: "Cancel auction" })).toBeDisabled();
    const listings = [
      "Show bid counts",
      "Highlight my lowest listings",
      "Warn when my listing is undercut",
    ];
    for (const name of listings)
      await expect(page.getByRole("checkbox", { name, exact: true })).toBeVisible();
    await editor.getByRole("button", { name: "Seller", exact: true }).click();
    for (const name of listings)
      await expect(page.getByRole("switch", { name, exact: true })).toHaveCSS("width", "40px");
    const pulses = page.getByRole("checkbox", { name: "Disable Pulse Animation", exact: true });
    await expect(pulses).toHaveCount(2);
    for (const [index, name] of listings.slice(1).entries()) {
      const parent = page.getByRole("switch", { name, exact: true });
      await expect(pulses.nth(index)).not.toBeChecked();
      await expect(pulses.nth(index)).toBeDisabled();
      await parent.check();
      await pulses.nth(index).check();
      await parent.uncheck();
      await expect(pulses.nth(index)).toBeDisabled();
      await expect(pulses.nth(index)).toBeChecked();
    }
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 840 });
      await page
        .locator("#highlight-lowest-listings")
        .evaluate((node) => node.scrollIntoView({ block: "center" }));
      await expect(pulses.first()).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      await page.screenshot({ path: "test-results/screenshots/listing-pulses-" + width + ".png" });
    }
    await editor.getByRole("button", { name: "Undo", exact: true }).click();
    for (const name of listings)
      await expect(page.getByRole("checkbox", { name, exact: true })).toBeVisible();
    await editor.getByRole("button", { name: "Seller", exact: true }).click();
    await expect(sample.locator('[data-corner="bottomRight"] [data-kind="median"]')).toBeVisible();
    await sample.getByRole("button", { name: /^Bottom left/ }).press("Enter");
    await editor.getByRole("button", { name: "Median", exact: true }).click();
    await expect(sample.locator('[data-corner="bottomLeft"] [data-kind="median"]')).toHaveCount(1);
    await editor.getByRole("button", { name: "Undo" }).click();
    await expect(sample.locator('[data-corner="bottomRight"] [data-kind="median"]')).toBeVisible();
    const placement = sample.locator('[data-kind="median"]');
    await placement.dragTo(editor.locator(".km-stage .km-hint"));
    await expect(placement).toHaveCount(0);
    await expect(sample.locator('[data-kind="lastSale"]')).toBeVisible();
    await editor.getByRole("button", { name: "Undo" }).click();
    await placement.dragTo(sample.locator('[data-corner="topLeft"]'));
    await expect(sample.locator('[data-corner="topLeft"] [data-kind="median"]')).toHaveCount(1);
    await editor.getByRole("button", { name: "Undo" }).click();
    await sample.getByRole("button", { name: /^Top right/ }).click();
    const quest = editor.getByRole("button", { name: "Quest", exact: true });
    const questChip = sample.locator('[data-kind="quest"]');
    await quest.click();
    await expect(quest).toHaveAccessibleDescription("Remove Quest from the card");
    await expect(questChip).toBeVisible();
    await quest.press("Space");
    await expect(questChip).toHaveCount(0);
    await expect(quest).toBeFocused();
    await expect(quest).toHaveAttribute("aria-pressed", "false");
    await editor.getByRole("button", { name: "Undo" }).click();
    await expect(questChip).toBeVisible();
    await editor.getByRole("button", { name: "Remove Quest" }).click();
    await expect(questChip).toHaveCount(0);
    await expect(sample.locator('[data-kind="lowestListed"]')).toBeVisible();
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(sample).toBeVisible();
      await quest.click();
      await expect(questChip).toBeVisible();
      expect(await editor.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
      await quest.click();
      await expect(questChip).toHaveCount(0);
    }
    await page.setViewportSize({ width: 1360, height: 890 });
    await editor.getByLabel("Menu + card back").check();
    await expect(editor.getByLabel("Cancel & relist")).not.toBeChecked();
    await expect(fx.page.locator('[data-badge="lastSale"]')).toBeVisible();
    await expect(editor.getByText("Discard draft")).toHaveCount(0);
    await fx.page.bringToFront();
    const median = fx.page.locator('[data-badge="median"]');
    const last = fx.page.locator('[data-badge="lastSale"]');
    await expect(median).toHaveText(/^\$[\d,.]+$/);
    await expect(median).toHaveAccessibleName(/Median/);
    const medianIcon = await median.locator("path").first().getAttribute("d");
    expect(medianIcon).not.toBe(await last.locator("path").first().getAttribute("d"));
    await expect(sample.locator('[data-kind="median"] path').first()).toHaveAttribute(
      "d",
      medianIcon!,
    );
    await expect(sample.locator('[data-kind="median"]')).not.toContainText("Med");
    for (const kind of ["lastSale", "median"]) {
      const badge = fx.page.locator('[data-badge="' + kind + '"]');
      await expect(badge).toBeVisible();
      await badge.press("Enter");
      const menu = fx.page.locator("[data-kosmore-card-actions]");
      await expect(menu.getByRole("link")).toHaveCount(2);
      await expect(menu).toHaveAttribute("data-view", "menu");
      await expect(menu.locator("button:not(:has(svg)),a:not(:has(svg))")).toHaveCount(0);
      await expect(menu).not.toContainText(/Last checked|Price validated|Completed sales/);
      await expect(menu.locator(".amount")).toContainText("Kosmo");
      await expect(menu).toHaveCSS("position", "absolute");
      expect(
        await menu.evaluate(
          (el) =>
            el.parentElement?.matches(".kc-article") &&
            el.clientWidth <= el.parentElement.clientWidth &&
            el.clientHeight <= el.parentElement.clientHeight,
        ),
      ).toBe(true);
      await menu.getByRole("button", { name: "Sales history" }).click();
      await expect(menu).toHaveAttribute("data-back", "");
      await expect(menu.locator("h3")).toHaveText(kind === "median" ? "Median" : "Last Sale");
      if (kind === "lastSale") await fx.page.keyboard.press("Escape");
      else {
        await menu.getByRole("button", { name: "Back to menu" }).click();
        await expect(menu).toHaveAttribute("data-view", "menu");
        await menu.getByRole("button", { name: "Flip back to card" }).click();
      }
      await expect(menu).toHaveCount(0);
    }
    expect(fx.writeRequests).toBe(0);
  } finally {
    await page.close();
  }
});
test("Drag a palette badge directly to unselected card corners", async () => {
  const page = await fx.context.newPage();
  await fx.mockLinkedAccount(page);
  try {
    await page.setViewportSize({ width: 1360, height: 890 });
    await page.goto("chrome-extension://" + fx.extensionId + "/options.html#card-overlays");
    const editor = page.locator("#card-overlays .km-layout");
    const palette = editor.locator(".km-palette");
    const friends = palette.getByRole("button", { name: "Friends", exact: true });
    const bottomLeft = editor.locator('[data-corner="bottomLeft"]');
    const topRight = editor.locator('[data-corner="topRight"]');
    await editor.getByRole("button", { name: "Minimal", exact: true }).click();
    await expect(bottomLeft).toHaveAttribute("aria-pressed", "false");
    await expect(friends).toHaveCSS("cursor", "grab");
    await friends.dragTo(bottomLeft, { sourcePosition: { x: 16, y: 19 } });
    await expect(bottomLeft.locator('[data-kind="friends"]')).toBeVisible();
    await expect(bottomLeft).toHaveAttribute("aria-pressed", "true");
    await expect(friends).toHaveAttribute("aria-pressed", "true");
    // Drop on the card frame, outside the artwork.
    await friends.dragTo(editor.locator(".km-paper"), { targetPosition: { x: 180, y: 3 } });
    await expect(topRight.locator('[data-kind="friends"]')).toBeVisible();
    await expect(topRight.locator('[data-kind="auctionIcon"]')).toBeVisible();
    await expect(editor.locator('.km-paper [data-kind="friends"]')).toHaveCount(1);
    await editor.getByRole("button", { name: "Undo" }).click();
    await expect(bottomLeft.locator('[data-kind="friends"]')).toBeVisible();
    await page.reload();
    await expect(bottomLeft.locator('[data-kind="friends"]')).toBeVisible();
  } finally {
    await page.close();
  }
});
test("Drag badges in the preview and list to reorder, move, undo and autosave", async () => {
  const page = await fx.context.newPage();
  await fx.mockLinkedAccount(page);
  try {
    await page.setViewportSize({ width: 1360, height: 890 });
    await page.goto("chrome-extension://" + fx.extensionId + "/options.html#card-overlays");
    const editor = page.locator("#card-overlays .km-layout");
    const sample = editor.locator(".km-paper");
    const corner = sample.locator('[data-corner="topRight"]');
    const order = async (kinds: string[]) => {
      for (const items of [corner.locator(".km-chip"), editor.locator(".km-item")]) {
        await expect
          .poll(() => items.evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-kind"))))
          .toEqual(kinds);
      }
    };
    const chip = (kind: string) => sample.locator('[data-kind="' + kind + '"]');
    const row = (kind: string) => editor.locator('.km-item[data-kind="' + kind + '"]');
    await editor.getByRole("button", { name: "Seller", exact: true }).click();
    await corner.click();
    await order(["lowestListed", "bidCount"]);
    await chip("bidCount").dragTo(chip("lowestListed"));
    await order(["bidCount", "lowestListed"]);
    await chip("median").dragTo(chip("lowestListed"), { targetPosition: { x: 2, y: 2 } });
    await order(["bidCount", "median", "lowestListed"]);
    await chip("lowestListed").dragTo(chip("bidCount"));
    await order(["lowestListed", "bidCount", "median"]);
    await chip("lowestListed").dragTo(chip("median"));
    await order(["bidCount", "median", "lowestListed"]);
    await row("bidCount").locator(".km-grip").dragTo(row("lowestListed"));
    await order(["median", "lowestListed", "bidCount"]);
    await editor.getByRole("button", { name: "Undo" }).click();
    await order(["bidCount", "median", "lowestListed"]);
    await row("lowestListed").dragTo(row("bidCount"));
    await order(["lowestListed", "bidCount", "median"]);
    await page.reload();
    await corner.click();
    await expect(corner).toHaveAttribute("aria-pressed", "true");
    await order(["lowestListed", "bidCount", "median"]);
    await editor.getByRole("button", { name: "Move Median earlier" }).click();
    await order(["lowestListed", "median", "bidCount"]);
    await editor.getByRole("button", { name: "Remove Median" }).click();
    await order(["lowestListed", "bidCount"]);
  } finally {
    await page.close();
  }
});
test("Small desktop card backs fit the price and all actions without scrolling", async () => {
  const page = fx.page;
  await fx.marketData(true, { last: () => "20000000", name: "Isao Takahata" });
  await fx.pulsarSettings({
    overlayClickMode: "contextual",
    overlayLayout: {
      version: 1,
      corners: {
        topLeft: [],
        topRight: ["lastSale", "median", "lowestListed"],
        bottomLeft: [],
        bottomRight: [],
      },
    },
  });
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("https://kosmora.io/collection");
  const card = page.locator(".kc-article").first();
  const panel = card.locator("[data-kosmore-card-actions]");
  for (const [w, h, kind] of [
    [110, 152, "lastSale"],
    [100, 136, "median"],
    [132, 180, "lowestListed"],
  ] as const) {
    await card.evaluate(
      (e: HTMLElement, [w, h]) => {
        e.style.cssText += ";width:" + w + "px;height:" + h + "px;box-sizing:border-box";
      },
      [w, h],
    );
    await card.locator('[data-badge="' + kind + '"]').click();
    await expect(panel).toBeVisible();
    await panel.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    await expect(panel.locator(".amount")).toBeVisible();
    await expect(panel.getByText("Your listing", { exact: true })).toHaveCount(0);
    await expect(panel.locator(".amount")).toHaveText(
      { lastSale: "20", median: "18", lowestListed: "8" }[kind] + " Kosmo",
    );
    const fits = () =>
      panel
        .locator("main")
        .evaluate((e) => e.scrollWidth === e.clientWidth && e.scrollHeight === e.clientHeight);
    expect(await fits()).toBe(true);
    const more = panel.getByRole("button", {
      name: kind === "lowestListed" ? "Compare listings" : "Sales history",
    });
    const market = panel.getByRole("link", { name: "Open Market", exact: true });
    const newTab = panel.getByRole("link", { name: "Open Market in New Tab" });
    const controls = await Promise.all([more, market, newTab].map((l) => l.boundingBox()));
    for (const box of controls) {
      expect(box!.width).toBeGreaterThanOrEqual(24);
      expect(box!.height).toBeGreaterThanOrEqual(24);
      expect(box!.y).toBeCloseTo(controls[0]!.y, 0);
    }
    await more.click();
    await expect(panel).toHaveAttribute("data-view", "details");
    await expect(panel.getByRole("link", { name: "Open card details" })).toBeVisible();
    expect(await fits()).toBe(true);
    await panel.getByRole("button", { name: "Flip back to card" }).click();
    await expect(panel).toHaveCount(0);
  }
});
test("Narrow card backs keep touch controls reachable without opening the card", async () => {
  await fx.marketData(true, { last: () => "99000000" });
  await fx.pulsarSettings({
    overlayClickMode: "contextual",
    overlayLayout: {
      version: 1,
      corners: { topLeft: [], topRight: ["median"], bottomLeft: [], bottomRight: [] },
    },
  });
  const page = fx.page;
  await page.setViewportSize({ width: 375, height: 830 });
  await page.goto("https://kosmora.io/collection");
  const card = page.locator(".kc-article").first();
  await card.evaluate((e: HTMLElement) => {
    e.style.cssText += ";width:156px;height:218px;box-sizing:border-box";
  });
  await page.locator('[data-badge="median"]').first().click();
  const panel = card.locator("[data-kosmore-card-actions]");
  await expect(panel).toBeVisible();
  const toCard = panel.getByRole("button", { name: "Flip back to card" });
  const checkArrow = async () => {
    await expect(toCard.locator("svg")).toBeVisible();
    await panel.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    expect(
      await toCard.evaluate((arrow: HTMLElement) => {
        const header = arrow.closest("header")!.getBoundingClientRect();
        const box = arrow.getBoundingClientRect();
        return (
          box.left <= header.left + 1 &&
          box.top === header.top &&
          box.width >= 44 &&
          box.height >= 44
        );
      }),
    ).toBe(true);
  };
  await checkArrow();
  await expect(panel.locator("main")).toBeVisible();
  const modal = panel.getByRole("dialog");
  await expect(modal).toHaveCSS("position", "fixed");
  expect(await modal.boundingBox()).toEqual({ x: 0, y: 0, width: 375, height: 830 });
  await expect(modal.getByText("Daily median")).toBeVisible();
  await expect(modal.getByRole("link", { name: "Open Market", exact: true })).toHaveAttribute(
    "href",
    "/market?q=Northern+Lights",
  );
  await expect(modal.getByRole("link", { name: "Open card details" })).toHaveAttribute(
    "href",
    "/card/42",
  );
  for (const control of await panel.locator("button:visible,a").all()) {
    expect(await control.evaluate((el: HTMLElement) => el.offsetHeight)).toBeGreaterThanOrEqual(44);
  }
  await page.setViewportSize({ width: 320, height: 380 });
  const body = panel.locator("main");
  await body.evaluate((e) => (e.scrollTop = e.scrollHeight));
  expect(await body.evaluate((e) => e.clientWidth >= e.scrollWidth)).toBe(true);
  await checkArrow();
  await expect(modal.getByRole("link", { name: "Open Market", exact: true })).toBeInViewport();
  await toCard.click();
  await expect(panel).toHaveCount(0);
  await expect(page.locator('[data-badge="median"]').first()).toBeFocused();
  await expect(page).toHaveURL("https://kosmora.io/collection");
});

test("Quest opens every matching roster, highlights the current card and uses a single catalog read", async () => {
  const page = fx.page;
  await fx.marketData(true);
  await fx.pulsarSettings({
    overlayClickMode: "contextual",
    overlayLayout: {
      version: 1,
      corners: { topLeft: [], topRight: ["quest"], bottomLeft: [], bottomRight: [] },
    },
  });
  let reads = 0;
  await page.route("**/api/quests", (route) => {
    reads++;
    return route.fulfill({
      json: {
        quests: [
          {
            id: "wanderers",
            name: "The Wanderers",
            stars: [
              { subjectId: "43", lit: true },
              { subjectId: "44", name: "Andromeda", rarity: "Mythic" },
              { subjectId: "00042", lit: false },
              { subjectId: "45", name: "Halley’s Comet", card: { rarity: "Legendary" } },
            ],
          },
          {
            id: "night-sky",
            title: "Night Sky",
            stars: [
              { subjectId: "42", lit: true },
              { subjectId: "46", name: "Lunar Eclipse", rarity: "Epic" },
            ],
          },
          { id: "other", name: "Unrelated", stars: [{ subjectId: "47", name: "Other" }] },
        ],
      },
    });
  });
  await page.goto("https://kosmora.io/collection");
  const badge = page.locator('[data-badge="quest"]').first();
  await expect(badge).toBeVisible();
  expect(reads).toBe(0);
  const panel = page.locator("[data-kosmore-card-actions]");
  for (const width of [1360, 375]) {
    await page.setViewportSize({ width, height: 780 });
    await badge.click();
    await expect(panel.getByRole("list")).toHaveCount(2);
    const rows = panel.getByRole("list", { name: "The Wanderers" }).getByRole("listitem");
    await expect(rows).toHaveText([
      "Andromeda",
      "Halley’s Comet",
      "Voyager 1",
      "Northern LightsThis card",
    ]);
    await expect(panel.locator(".quest-rarity svg.rarity-symbol")).toHaveCount(6);
    expect(
      await panel
        .locator(".quest-rarity")
        .evaluateAll((gems) => gems.map((gem) => gem.getAttribute("aria-label"))),
    ).toEqual(["Mythic", "Legendary", "Rare", "Rare", "Epic", "Rare"]);
    await expect(panel.locator(".index")).toHaveCount(0);
    await expect(panel.locator("[aria-current]")).toHaveCount(2);
    await checkCardWidth(panel);
    await expect(panel.locator("[aria-current]").first()).toContainText("Northern Lights");
    await expect(panel.locator("[aria-current]").first()).toBeInViewport();
    if (width === 1360) {
      await page
        .locator(".kc-article")
        .first()
        .evaluate((tile: HTMLElement) => {
          tile.style.cssText += ";width:110px;height:152px;box-sizing:border-box";
        });
      await checkCardWidth(panel);
    }
    await expect(panel.getByRole("link", { name: "Open Voyager 1" })).toHaveAttribute(
      "href",
      "/card/43",
    );
    await expect(panel.getByRole("link", { name: "Open Quests", exact: true })).toHaveAttribute(
      "href",
      "/quests",
    );
    await expect(panel).not.toContainText("Unrelated");
    if (width === 375) {
      await panel.getByRole("link", { name: "Open Voyager 1" }).click();
      await expect(page).toHaveURL("https://kosmora.io/card/43");
      break;
    }
    await panel.getByRole("button", { name: "Flip back to card" }).click();
    await expect(panel).toHaveCount(0);
  }
  expect(reads).toBe(1);
  expect(fx.writeRequests).toBe(0);
});
test("Friends and bid count open the relevant actions for this card", async () => {
  const page = fx.page;
  await fx.marketData(true);
  await fx.worker.evaluate(() =>
    chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "Private",
        families: ["Astronomy"],
      },
    }),
  );
  await fx.pulsarSettings({
    overlayClickMode: "contextual",
    overlayLayout: {
      version: 1,
      corners: { topLeft: [], topRight: ["bidCount"], bottomLeft: [], bottomRight: ["friends"] },
    },
  });
  await page.setViewportSize({ width: 375, height: 770 });
  await page.goto("https://kosmora.io/collection");
  const panel = page.locator("[data-kosmore-card-actions]");
  await page.locator('[data-badge="friends"]').click();
  await expect(panel).toContainText("Astronomy");
  await expect(panel).not.toContainText("Private");
  await expect(panel.getByRole("link", { name: "Open batu on Social" })).toHaveAttribute(
    "href",
    "/social?f=batu",
  );
  await expect(panel.getByRole("link", { name: "View batu profile" })).toHaveAttribute(
    "href",
    "/u/batu",
  );
  await panel.getByRole("button", { name: "Flip back to card" }).click();
  await page.locator('[data-badge="bidCount"]').click();
  await expect(panel.locator(".amount")).toHaveText("0 bids");
  await expect(panel).toContainText("Ends");
  await expect(panel).toContainText("30-day median");
  const market = panel.getByRole("link", { name: "Open Market", exact: true });
  await market.click();
  await expect(page).toHaveURL("https://kosmora.io/market?q=Northern+Lights");
  expect(fx.writeRequests).toBe(0);
});
test("Many at once reads the checked recipe while counting, and blocks conflicting output", async () => {
  const page = fx.page;
  await fx.pulsarSettings({ focusAccounts: { fixtureplayer: { enabled: true } } });
  let reads = 0;
  await page.route("**/api/preferences", (r) => {
    reads++;
    return r.fulfill({
      json: { focusFamilies: ["arts.animated-films", "animals.waterfowl", "objects.ships"] },
    });
  });
  await page.route("https://kosmora.io/fusion", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<main>
    <button role="radio" class="fu-recipe" aria-checked="true"><span class="fu-recipe-name">Common</span>24,510 cards</button>
    <button role="radio" class="fu-recipe fu-r-legendary" aria-checked="false">Legendary</button>
    <div class="mf-goes">Counting your cards</div>
    <div class="action-bar"><button disabled data-testid="mf-check">Check</button></div></main>`,
    }),
  );
  await page.goto("https://kosmora.io/fusion");
  await fx.verifyGameAccount(page);
  const trigger = page.locator('[data-kosmore-focus="button"]');
  const dialog = page.getByRole("dialog", { name: "Family Recommendations" });
  await trigger.click();
  await expect(dialog.getByText("Focus · Uncommon")).toBeVisible();
  await expect(dialog.getByText("3 / 3")).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Unfocus/ })).toHaveCount(3);
  await page.setViewportSize({ width: 320, height: 650 });
  expect(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBeTruthy();
  await page.locator(".mf-goes").evaluate((el) => el.classList.add("fu-to-rare"));
  await expect(dialog).toHaveCount(0);
  await trigger.click();
  await expect(dialog.getByText(/disagree/)).toBeVisible();
  await expect(dialog.getByRole("button")).toHaveCount(1);
  await page.evaluate(() => {
    document.querySelector(".mf-goes")!.className = "mf-goes";
    for (const radio of document.querySelectorAll(".fu-recipe"))
      radio.setAttribute("aria-checked", String(radio.classList.contains("fu-r-legendary")));
  });
  await expect(dialog).toHaveCount(0);
  await trigger.click();
  await expect(dialog.getByText("Focus · Mythic")).toBeVisible();
  await expect(dialog.getByText("3 / 3")).toBeVisible();
  expect(reads).toBe(1);
  expect(fx.writeRequests).toBe(0);
  await page.setViewportSize({ width: 1440, height: 1000 });
});
test("Fusion stays native until enabled and offers a verified return after an individual edit", async () => {
  let active = ["animals.fish"];
  const writes: string[][] = [];
  await fx.page.route("**/api/preferences", (r) => r.fulfill({ json: { focusFamilies: active } }));
  await fx.page.route("**/api/preferences/focus", (r) => {
    expect(r.request().method()).toBe("PUT");
    active = r.request().postDataJSON().focusFamilies;
    writes.push(active);
    return r.fulfill({ json: { focusFamilies: active } });
  });
  await fx.page.route("https://kosmora.io/fusion", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<main><div class="fu-tray fu-to-rare"></div><div class="action-bar"><button data-testid="fusion-go">Fuse</button></div></main>',
    }),
  );
  await fx.page.goto("https://kosmora.io/fusion");
  await fx.page.evaluate(async () => {
    await (await fetch("/api/me")).json();
  });
  const trigger = fx.page.locator('[data-kosmore-focus="button"]');
  await expect(trigger).toHaveCount(0);
  const page = await fx.context.newPage();
  await fx.mockLinkedAccount(page);
  try {
    await page.goto("chrome-extension://" + fx.extensionId + "/options.html#fusion");
    await page.getByLabel("Show Focus recommendations during Fusion", { exact: true }).check();
    await fx.page.bringToFront();
    await trigger.click();
    await expect(fx.page.getByText("Focus · Rare")).toBeVisible();
    const popup = fx.page.getByRole("dialog", { name: "Family Recommendations" });
    await expect(popup.getByText("Fish", { exact: true })).toBeVisible();
    await expect(popup.getByText("1 / 3")).toBeVisible();
    await expect(popup.getByRole("button", { name: "Retry" })).toBeVisible();
    expect(writes).toHaveLength(0);
    await fx.page.getByRole("button", { name: "Unfocus Fish" }).click();
    await fx.page.getByRole("button", { name: "Restore previous focuses" }).click();
    await expect.poll(() => writes).toEqual([[], ["animals.fish"]]);
    await expect(fx.page.getByTestId("fusion-go")).toBeEnabled();
  } finally {
    await page.close();
  }
});

import { COPY_A, COPY_B, card } from "../fixtures/data";
import { auction } from "../fixtures/auctions";
import { myListing, myListingPage } from "../fixtures/my-listings";
import { mockServiceCard, mockServiceCards } from "./service-card";
import { serviceDetails } from "../fixtures/services";
import { parseServicesCard } from "../../src/shared/services";

test("Lowest Listed identifies your own price on first click and For Sale shows your asking price with bids", async () => {
  const page = fx.page;
  const details = serviceDetails("42");
  const end = details.auctions[0].endsAt;
  const own = myListing(1, "42", {
    group: "selling",
    state: "open",
    bids: 1,
    startPrice: "2050000000",
    endsAt: end,
    instanceId: COPY_A,
  });
  details.card.name = "PlayStation 4";
  details.auctions[0] = { ...details.auctions[0], price: "2200000000", bids: 1 };
  const mock = await mockServiceCard(fx.worker, parseServicesCard(details, "42"), [
    {
      id: "42".padStart(24, "0"),
      finish: "plain",
      startPrice: own.startPrice,
      price: "2200000000",
      bids: 1,
      endsAt: end,
    },
  ]);
  try {
    await fx.pulsarSettings({
      overlayClickMode: "contextual",
      allowOverlayCancel: true,
      overlayLayout: {
        version: 1,
        corners: {
          topLeft: ["forSale"],
          topRight: ["lowestListed"],
          bottomLeft: [],
          bottomRight: [],
        },
      },
    });
    await page.route("**/api/collection/42", (r) =>
      r.fulfill({
        json: {
          ...card(),
          copies: [{ ...card().copies[0], serial: undefined, state: "listed", auction_id: own.id }],
        },
      }),
    );
    await page.route("**/api/me/auctions?**", (r) => r.fulfill({ json: myListingPage([own]) }));
    await page.route("**/api/auctions?**", (r) =>
      r.fulfill({
        json: {
          items: [
            auction(2, "42", {
              yours: false,
              seller: "SomeoneElse",
              startPrice: "2500000000",
              bids: 0,
            }),
          ],
          nextOffset: null,
        },
      }),
    );
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto("https://kosmora.io/collection");
    const tile = page.locator(".kc-article").first();
    await tile.evaluate((e: HTMLElement) => {
      e.style.cssText += ";width:210px;height:292px;box-sizing:border-box";
    });
    const panel = tile.locator("[data-kosmore-card-actions]");
    const back = panel.getByRole("button", { name: "Flip back to card" });
    const lowest = tile.locator('[data-badge="lowestListed"]');
    await expect(lowest).toHaveAttribute("data-sole-own-listing", "");
    await lowest.click();
    await expect(panel.locator(".amount")).toHaveText("2,200 Kosmo");
    await expect(panel.getByText("Your listing", { exact: true })).toBeInViewport();
    await back.click();
    await tile.locator('[data-badge="forSale"]').click();
    await expect(panel.getByText(/Bids received/)).toBeVisible();
    await expect(panel.locator(".fact").filter({ hasText: "Your listing" })).toContainText(
      "2,050 Kosmo",
    );
    await expect(panel).not.toContainText(/Unknown|[a-f0-9]{8}-[a-f0-9]{4}-/i);
    await expect(panel.getByRole("link", { name: "Open auction", exact: true })).toHaveAttribute(
      "href",
      "/market/" + own.id,
    );
    await expect(panel.getByRole("link", { name: "Open auction", exact: true })).toHaveText(
      "Auction",
    );
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(panel.getByRole("link", { name: "Open auction", exact: true })).toBeInViewport();
    await back.click();
    await lowest.click();
    await expect(panel.getByText("Your listing", { exact: true })).toBeInViewport();
  } finally {
    await mock.evaluate((remove) => remove());
  }
});
test("Median keeps the period, volume and stale warning visible on standard cards", async () => {
  const page = fx.page;
  const details = serviceDetails("42");
  details.card.name = "Steve Jobs";
  details.sales.plain.last30Days = { count: 107, median: "734000000" };
  const mock = await mockServiceCards(
    fx.worker,
    [{ card: parseServicesCard(details, "42") }],
    true,
  );
  try {
    await fx.pulsarSettings({
      overlayClickMode: "contextual",
      overlayLayout: {
        version: 1,
        corners: {
          topLeft: [],
          topRight: ["lowestListed", "median"],
          bottomLeft: [],
          bottomRight: [],
        },
      },
    });
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto("https://kosmora.io/collection");
    const tile = page.locator(".kc-article").first();
    await tile.evaluate((e: HTMLElement) => {
      e.style.cssText += ";width:210px;height:292px;box-sizing:border-box";
    });
    await tile.locator('[data-badge="median"]').click();
    const panel = tile.locator("[data-kosmore-card-actions]");
    await expect(panel.locator(".amount")).toHaveText("734 Kosmo");
    await expect(panel.getByText("Price may be outdated")).toBeInViewport();
    await expect(panel.locator(".caption")).toContainText("107 sales · 30 days");
    expect(await panel.locator("main").evaluate((e) => e.scrollHeight <= e.clientHeight)).toBe(
      true,
    );
  } finally {
    await mock.evaluate((remove) => remove());
  }
});
test("Cancel & relist verifies the copy and posts a reviewed sale without leaving the collection", async () => {
  const end = new Date(Date.now() + 3600000).toISOString();
  const own = myListing(1, "42", {
    group: "selling",
    state: "open",
    bids: 0,
    endsAt: end,
    instanceId: COPY_A,
  });
  const rival = auction(2, "42", { yours: false, seller: "SomeoneElse", bids: 0 });
  const second = myListing(3, "42", {
    group: "selling",
    state: "open",
    bids: 2,
    endsAt: end,
    instanceId: COPY_B,
  });
  let multiple = true,
    returned = false,
    feeChanged = false;
  let deleted = 0,
    bids = 0;
  const mock = await mockServiceCard(fx.worker, parseServicesCard(serviceDetails("42"), "42"), [
    { id: "42".padStart(24, "0"), finish: "plain", startPrice: own.startPrice, endsAt: end },
  ]);
  try {
    await fx.worker.evaluate(async () => {
      const key = "kosmore.settings",
        s = (await chrome.storage.local.get(key))[key] as object;
      await chrome.storage.local.set({
        [key]: {
          ...s,
          showOnSaleOverlay: true,
          overlayClickMode: "contextual",
          allowOverlayCancelAndRelist: true,
          showSalesMedian: true,
          showSalesMyLastListing: true,
          showSalesLowestListing: true,
          salesCustomPricingEnabled: true,
          salesQuickPricesEnabled: true,
          salesCustomMinimumsEnabled: true,
          salesCustomMinimums: { Rare: 23 },
          salesQuickPrices: [22],
          salesPricingPolicies: [
            {
              id: "base",
              name: "Relist price",
              isDefault: true,
              rules: [
                {
                  id: "flat",
                  name: "Fixed",
                  enabled: true,
                  expression: { version: 1, source: "return 19.25;" },
                },
              ],
            },
          ],
        },
      });
    });
    await fx.page.route("**/api/collection/42", (r) =>
      r.fulfill({
        json: {
          ...card(),
          copies: [
            ...(multiple
              ? [
                  {
                    ...card().copies[0],
                    id: COPY_B,
                    serial: 202,
                    state: "listed",
                    auction_id: second.id,
                  },
                ]
              : []),
            {
              ...card().copies[0],
              serial: 201,
              state: returned ? "available" : "listed",
              auction_id: returned ? null : own.id,
            },
          ],
        },
      }),
    );
    await fx.page.route("**/api/me/auctions?**", (r) =>
      r.fulfill({
        json: myListingPage(
          deleted ? [] : [...(multiple ? [second] : []), Object.assign({}, own, { bids })],
        ),
      }),
    );
    await fx.page.route("**/api/auctions?**", (r) =>
      r.fulfill({
        json: {
          items: deleted ? [rival] : [own, rival, ...(multiple ? [second] : [])],
          nextOffset: null,
        },
      }),
    );
    const sales: unknown[] = [];
    await fx.page.route("**/api/auctions/quote", (r) => {
      const body = r.request().postDataJSON();
      expect(body.instanceId).toBe(COPY_A);
      return r.fulfill({
        json: {
          listingFees: {
            6: "1000000",
            24: feeChanged ? "2750000" : body.startPrice === "22000000" ? "2500000" : "3000000",
          },
        },
      });
    });
    await fx.page.route("**/api/auctions", (r) => {
      expect(r.request().method()).toBe("POST");
      expect(r.request().headers()["idempotency-key"]).toMatch(/^list-/);
      if (!feeChanged) {
        feeChanged = true;
        return r.fulfill({ status: 409, json: { error: { code: "quote_changed" } } });
      }
      sales.push(r.request().postDataJSON());
      return r.fulfill({ json: { auctionId: auction(45).id } });
    });
    await fx.page.route("**/api/auctions/" + own.id, (r) => {
      if (r.request().method() === "DELETE") deleted++;
      return r.fulfill({ json: { auction: { ...own, bids } } });
    });
    await fx.page.goto("https://kosmora.io/collection");
    const badge = fx.page.locator(".on-sale"),
      panel = fx.page.locator("[data-kosmore-card-actions]");
    const open = async () => {
      await badge.click();
      await expect(panel.getByText("Cancel auction", { exact: true })).toHaveCount(0);
      await panel.getByText("Cancel & relist", { exact: true }).click();
    };
    await badge.click();
    await expect(panel.getByText("Choose a listing")).toBeVisible();
    await checkCardWidth(panel);
    await fx.page
      .locator(".kc-article")
      .first()
      .evaluate((e: HTMLElement) => {
        e.style.cssText += ";width:210px;height:292px;box-sizing:border-box";
      });
    await expect(panel).not.toContainText(/[a-f0-9]{8}-[a-f0-9]{4}-/i);
    await expect(panel.getByText("Cancel & relist", { exact: true })).toHaveCount(0);
    await panel.getByRole("button", { name: /^#202/ }).click();
    await expect(panel.getByText(/Bids received/)).toBeVisible();
    await panel.getByRole("button", { name: "Back to menu" }).click();
    await panel.getByRole("button", { name: /^#201/ }).click();
    await expect(panel.getByText("Cancel & relist", { exact: true })).toBeInViewport();
    await checkCardWidth(panel);
    await fx.page.setViewportSize({ width: 1280, height: 820 });
    const tile = fx.page.locator(".kc-article").first();
    await tile.evaluate((el: HTMLElement) => {
      el.style.cssText += ";width:110px;height:152px";
    });
    await expect(panel.locator("dialog")).toHaveCSS("overflow-y", "auto");
    await checkCardWidth(panel);
    await panel.locator("dialog").evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect(panel.getByRole("link", { name: "Open auction in New Tab" })).toBeInViewport();
    await tile.evaluate((el: HTMLElement) => {
      el.style.cssText += ";width:210px;height:292px";
    });
    await panel.getByText("Cancel & relist", { exact: true }).click();
    await expect(panel.locator("dialog:modal")).toBeVisible();
    await expect(panel.locator("dialog:modal")).toHaveCSS("background-color", "rgb(23, 19, 41)");
    await checkCardWidth(panel);
    await expect(panel).toContainText("#201");
    await expect(panel.getByText("Confirm relist")).toBeInViewport();
    await fx.page.setViewportSize({ width: 375, height: 812 });
    await expect(panel.getByText("Confirm relist")).toBeInViewport();
    await fx.page.setViewportSize({ width: 1280, height: 820 });
    await panel.getByText("Keep auction").click();
    multiple = false;
    await open();
    await fx.pulsarSettings({ allowOverlayCancelAndRelist: false });
    await expect(panel).toHaveCount(0);
    expect(deleted).toBe(0);
    await fx.pulsarSettings({ allowOverlayCancelAndRelist: true });
    await open();
    await panel.getByText("Keep auction").click();
    expect(deleted).toBe(0);
    await open();
    bids = 1;
    await panel.getByText("Confirm relist").click();
    await expect(panel).toContainText("auction changed");
    expect(deleted).toBe(0);
    bids = 0;
    await fx.page.keyboard.press("Escape");
    await open();
    await panel.getByText("Confirm relist").click();
    const widget = panel.locator("[data-kosmore-sales-overlay]");
    await expect(panel.getByText("Recheck copy")).toBeVisible();
    returned = true;
    await panel.getByText("Recheck copy").click();
    await expect(panel.getByTestId("sell-start")).toHaveValue("17");
    await expect(fx.page).toHaveURL("https://kosmora.io/collection");
    expect(deleted).toBe(1);
    for (const name of [/^Last Sale/, /^Lowest Listed/, /^Median/])
      await expect(widget.getByRole("button", { name })).toBeVisible();
    await expect(widget.getByText(/^My Last Listing/)).toBeVisible();
    await expect(widget.getByRole("button", { name: /Custom Pricing/i })).toBeVisible();
    await panel.getByRole("button", { name: /24h.*3 Kosmo/ }).click();
    await fx.page.setViewportSize({ width: 375, height: 700 });
    await checkCardWidth(panel);
    await widget.getByRole("button", { name: /Custom Pricing/i }).click();
    // The policy returns 19.25, below the player's configured Rare minimum.
    await expect(panel.getByTestId("sell-start")).toHaveValue("23");
    await fx.pulsarSettings({ showSalesMedian: false });
    await expect(widget.getByText(/^Median/)).toHaveCount(0);
    await widget.locator("button.quick-price").click();
    await expect(fx.page.getByTestId("sell-start")).toHaveValue("22");
    await expect(panel.getByText(/Below Rare minimum/)).toBeVisible();
    await expect(panel.getByRole("button", { name: /24h.*2.5 Kosmo/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(panel.getByText("Review listing")).toBeInViewport();
    await panel.getByText("Review listing").click();
    await expect(panel.getByText("Listing fee · 2.5 Kosmo")).toBeVisible();
    expect(sales).toEqual([]);
    await panel.getByText("Put card on sale").click();
    await expect(panel.getByRole("alert")).toContainText("listing fee changed");
    await panel.getByText("Review listing").click();
    await expect(panel.getByText("Listing fee · 2.75 Kosmo")).toBeVisible();
    expect(sales).toEqual([]);
    await panel.getByText("Put card on sale").click();
    await expect(panel).toContainText("Card relisted");
    expect(sales).toEqual([
      { instanceId: COPY_A, startPrice: "22000000", durationHours: 24, expectedFee: "2750000" },
    ]);
    await fx.page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(fx.page).toHaveURL("https://kosmora.io/collection");
    await expect(fx.page.locator(".kc-article").first()).toHaveCSS("width", "210px");
  } finally {
    await mock.evaluate((remove) => remove());
  }
});

test("Card backs keep the back arrow and footer reachable across compact, standard and mobile layouts", async () => {
  const page = fx.page;
  await fx.marketData(true, { price: "12345678912345", last: () => "12345678912345" });
  await fx.worker.evaluate(() =>
    chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "Private",
        families: ["Astronomy"],
      },
    }),
  );
  await fx.pulsarSettings({
    overlayClickMode: "contextual",
    overlayLayout: {
      version: 1,
      corners: {
        topLeft: ["historyIcon", "auctionIcon"],
        topRight: ["median", "lastSale", "lowestListed"],
        bottomLeft: ["bidCount"],
        bottomRight: ["friends"],
      },
    },
  });
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("https://kosmora.io/collection");
  const tile = page.locator(".kc-article").first();
  const panel = tile.locator("[data-kosmore-card-actions]");
  for (const width of [206, 375, 106, 146, 186, 245]) {
    await page.setViewportSize({ width: width === 375 ? 375 : 1280, height: 815 });
    await tile.evaluate(
      (e: HTMLElement, w) => {
        e.style.cssText +=
          ";width:" +
          (w + 4) +
          "px;height:" +
          (Math.round(1.4 * w) + 4) +
          "px;box-sizing:border-box";
      },
      width === 375 ? 206 : width,
    );
    for (const kind of [
      "friends",
      "historyIcon",
      "auctionIcon",
      "lastSale",
      "lowestListed",
      "median",
      "bidCount",
    ]) {
      const item = tile.locator('[data-badge="' + kind + '"]');
      await item.press("Enter");
      await expect(panel).toBeVisible();
      const back = panel.getByRole("button", { name: "Flip back to card" });
      await expect(back).toBeInViewport();
      const mark = panel.locator(".brand-space svg");
      await panel.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
      if (width === 106 && kind === "lowestListed") await expect(mark).toBeHidden();
      if (width === 375 || (width === 206 && kind === "median")) await expect(mark).toBeVisible();
      if (await mark.isVisible()) {
        await expect(mark).toBeVisible();
        await expect(mark).toHaveAttribute("aria-hidden", "true");
        expect(
          await panel.locator(".brand-space").evaluate((slot) => {
            const label = slot.previousElementSibling!.getBoundingClientRect();
            const icon = slot.firstElementChild!.getBoundingClientRect();
            return (
              icon.left >= label.right + 7 &&
              icon.right <= slot.closest("header")!.getBoundingClientRect().right + 1
            );
          }),
        ).toBe(true);
      }
      await expect(panel.locator("footer a").first()).toBeInViewport();
      await expect(panel).toHaveCSS("background-color", "rgb(23, 19, 41)");
      await checkCardWidth(panel);
      if (kind === "historyIcon" && width !== 375) {
        await panel.getByText("Daily median").click();
        await expect(panel.locator(".daily .fact").first()).toBeVisible();
        await checkCardWidth(panel);
        if (width === 206) {
          const main = panel.locator("main");
          expect(await main.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
          await main.evaluate((el) => {
            el.scrollTop = el.scrollHeight;
          });
          await expect(panel.locator(".daily .fact").last()).toBeInViewport();
        }
      }
      if (await panel.locator("footer .primary").count()) {
        await panel.locator("footer .primary").click();
        await expect(panel.getByRole("link", { name: "Open card details" })).toBeInViewport();
        await checkCardWidth(panel);
      }
      await back.click();
    }
  }
});
async function drawnPreview(initial: string[] = [], preferences = {}) {
  const page = fx.page;
  await fx.pulsarSettings({ focusAccounts: { fixtureplayer: { enabled: true, ...preferences } } });
  const mock = await fx.worker.evaluateHandle(() => {
    const listener: Parameters<typeof chrome.runtime.onMessage.addListener>[0] = (m, _, reply) => {
      if (m.op === "fusionPrices") {
        const sourceDate = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
        reply({
          requestId: m.requestId,
          ok: true,
          data: {
            schemaVersion: 1,
            reportDate: sourceDate,
            revision: "fixture",
            plainSalesOnly: true,
            familyPools: [
              { familyId: "objects.ships", rarity: "Rare", total: 1, questIds: ["999"] },
              { familyId: "animals.fish", rarity: "Epic", total: 100, questIds: ["42"] },
              { familyId: "arts.cinema", rarity: "Epic", total: 4, questIds: ["43"] },
            ],
            prices: {
              "999": { volume: 90, sales: 1, estimated: false, sourceDate },
              "42": { volume: 100, sales: 1, estimated: false, sourceDate },
              "43": { volume: 80, sales: 2, estimated: false, sourceDate },
            },
          },
        });
        return;
      }
      if (m.op !== "fusionCatalog") return;
      reply({
        requestId: m.requestId,
        ok: true,
        data: {
          schemaVersion: 1,
          scope: "drawn-quests",
          complete: false,
          revision: "fixture",
          coverage: { Epic: 2, Rare: 1 },
          generatedAt: new Date().toISOString(),
          families: [
            { id: "animals.fish", name: "Fish", focusable: true },
            { id: "arts.animated-films", name: "Animated Films", focusable: true },
            { id: "arts.cinema", name: "Cinema", focusable: true },
            { id: "animals.waterfowl", name: "Waterfowl", focusable: true },
            { id: "objects.ships", name: "Ships", focusable: true },
            { id: "arts.pop-singers", name: "Singers", focusable: true },
          ],
          subjects: [
            {
              id: "999",
              name: "Ship",
              families: ["objects.ships", "animals.fish"],
              quests: ["sky"],
              rarity: "Rare",
            },
            {
              id: "42",
              name: "Light",
              families: ["animals.fish"],
              quests: ["sky"],
              rarity: "Epic",
            },
            {
              id: "43",
              name: "Other",
              families: ["arts.animated-films", "arts.cinema"],
              quests: ["sky"],
              rarity: "Epic",
            },
          ],
        },
      });
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  });
  const writes: string[][] = [];
  await page.route("**/api/preferences", (r) =>
    r.fulfill({ json: { focusFamilies: writes.at(-1) ?? initial } }),
  );
  await page.route("**/api/preferences/focus", (r) => {
    writes.push(r.request().postDataJSON().focusFamilies);
    return r.fulfill({ json: { focusFamilies: writes.at(-1) } });
  });
  await page.route("**/api/quests", (r) =>
    r.fulfill({
      json: {
        quests: [
          {
            state: "following",
            stars: [
              { subjectId: "42", lit: false },
              { subjectId: "999", lit: false },
            ],
          },
        ],
      },
    }),
  );
  await page.route("https://kosmora.io/fusion", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<main><div class="mf-goes fu-to-epic"></div><div class="action-bar"><button data-testid="mf-check">Review</button></div></main>',
    }),
  );
  await page.goto("https://kosmora.io/fusion");
  await fx.verifyGameAccount(page);
  const trigger = page.locator('[data-kosmore-focus="button"]');
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Family Recommendations" });
  return { page, dialog, trigger, writes, mock };
}
async function openFamilies() {
  const page = fx.page;
  await page.route("https://kosmora.io/families", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<!doctype html><style>
      body{margin:16px auto;padding:0 10px;background:#070719;color:#ffefbc;font:14px system-ui;max-width:1116px}
      h2{font:700 20px Georgia;text-transform:uppercase}
      .screen{display:grid;gap:34px}
      @media(min-width:1024px){.screen{gap:44px}}
      .sec{display:grid;gap:14px;min-width:0}
      .ft-list{display:grid;gap:8px;margin:0;padding:0;list-style:none}
      @media(min-width:900px){.ft-list{grid-template-columns:1fr 1fr}}
      #focus button{background:#12112e;color:inherit;border:1px solid #322d60;padding:20px;border-radius:14px;text-align:left}
      </style><main class="screen">
        <section id="focus" class="sec"><div class="sec-head"><h2>Focus</h2></div>
          <ul class="ft-list"><li><button>Films</button></li><li><button>Fish</button></li></ul>
        </section>
        <section id="yours" class="sec"><div class="sec-head"><h2>Your families</h2></div></section>
      </main>`,
    }),
  );
  await page.goto("https://kosmora.io/families");
  await fx.verifyGameAccount(page);
  await expect(page.locator("#focus + [data-kosmore-focus-row] + #yours")).toBeVisible();
}
const pendingFocus = () =>
  fx.worker.evaluate(async () => {
    const key = "kosmore.focusSession.fixtureplayer";
    return (await chrome.storage.local.get(key))[key];
  });
for (const [action, subjectId, expected, label] of [
  ["Pack", "42", "objects.ships", "Ships and Boats"],
  ["Chase", "43", "arts.animated-films", "Animated Films"],
  ["Chase", "42", "animals.fish", "Fish"],
] as const) {
  test("Families resolves temporary Fusion focuses with " + action + " · " + label, async () => {
    const before = expected === "animals.fish" ? [] : ["animals.waterfowl", "arts.pop-singers"];
    const { page, dialog, writes, mock } = await drawnPreview(before, {
      defaults: ["objects.ships"],
      chase: true,
      chases: [{ subjectId, finish: "any", requireNumberOne: false, collected: false }],
    });
    try {
      await dialog.getByRole("button", { name: "Focus Fish", exact: true }).click();
      await expect(page.getByRole("button", { name: "Restore default focuses" })).toBeEnabled();
      expect(await pendingFocus()).toMatchObject({ phase: "active" });
      await page.setViewportSize({ width: 375, height: 800 });
      await openFamilies();
      await page.getByRole("button", { name: "Apply " + action + " Focuses" }).click();
      await expect(page.getByText(action + " focuses set · " + label)).toBeVisible();
      const temporary = [...before, "animals.fish"];
      expect(writes).toEqual(before.length ? [temporary, [expected]] : [temporary]);
      expect(await pendingFocus()).toBeUndefined();
      await page.getByRole("button", { name: "Focus recommendations" }).click();
      await expect(dialog.getByRole("button", { name: /^Unfocus / })).toHaveCount(1);
      await expect(
        dialog.getByRole("button", { name: "Unfocus " + (action === "Pack" ? "Ships" : label) }),
      ).toBeVisible();
    } finally {
      await mock.evaluate((remove) => remove());
    }
  });
}
test("Families recommendations can replace temporary focuses without a second restore", async () => {
  const { page, dialog, writes, mock } = await drawnPreview();
  try {
    await dialog.getByRole("button", { name: "Focus Fish", exact: true }).click();
    await expect(page.getByRole("button", { name: "Restore previous focuses" })).toBeEnabled();
    await openFamilies();
    await page.getByRole("button", { name: "Focus recommendations" }).click();
    await dialog.getByRole("button", { name: "Replace focuses · My Quests" }).click();
    await expect(page.getByText("Verified · Fish, Ships")).toBeVisible();
    expect(writes).toEqual([["animals.fish"], ["animals.fish", "objects.ships"]]);
    expect(await pendingFocus()).toBeUndefined();
  } finally {
    await mock.evaluate((remove) => remove());
  }
});
test("An unverified Families change keeps Fusion recovery without retrying", async () => {
  const { page, dialog, writes, mock } = await drawnPreview(["arts.cinema"], {
    defaults: ["objects.ships"],
  });
  try {
    await dialog.getByRole("button", { name: "Focus Fish", exact: true }).click();
    await expect(page.getByRole("button", { name: "Restore default focuses" })).toBeEnabled();
    await openFamilies();
    await page.route("**/api/preferences", (r) =>
      r.fulfill({ json: { focusFamilies: ["arts.cinema", "animals.fish"] } }),
    );
    await page.getByRole("button", { name: "Apply Pack Focuses" }).click();
    await expect(page.getByText(/Change unconfirmed/)).toBeVisible();
    expect(writes).toEqual([["arts.cinema", "animals.fish"], ["objects.ships"]]);
    expect(await pendingFocus()).toMatchObject({
      phase: "uncertain",
      previous: ["arts.cinema"],
      target: ["objects.ships"],
    });
  } finally {
    await mock.evaluate((remove) => remove());
  }
});
test("Families recommendations sit between Focus and Your families and combine rarities", async () => {
  const { page, dialog, trigger, writes, mock } = await drawnPreview([], {
    defaults: ["objects.ships"],
    chase: true,
    chases: [{ subjectId: "42", finish: "any", requireNumberOne: false, collected: false }],
  });
  try {
    await expect(dialog.locator(".pick strong")).toHaveText(["Fish"]);
    await openFamilies();
    const buttons = page.locator(".km-focus-set > button");
    await expect(buttons).toHaveText(["Apply Pack Focuses", "Apply Chase Focuses"]);
    await expect(page.locator(".km-focus-set li")).toHaveText(["Ships and Boats", "Fish"]);
    const sideBySide = (items: Locator) =>
      items.evaluateAll(
        ([a, b]) => a.getBoundingClientRect().top === b.getBoundingClientRect().top,
      );
    for (const width of [1280, 899, 320, 390, 900]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await sideBySide(buttons)).toBe(await sideBySide(page.locator("#focus li")));
      const focus = (await page.locator("#focus").boundingBox())!;
      const row = (await page.locator('[data-kosmore-focus-row="families"]').boundingBox())!;
      expect(row.y - (focus.y + focus.height)).toBe(width >= 1024 ? 44 : 34);
      expect(
        await page.locator(".km-focus-head").evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      if (width < 660) {
        await expect(trigger.locator("span").first()).toBeHidden();
        await expect(trigger).toHaveCSS("border-radius", "50%");
        await expect(trigger).toHaveCSS("width", "44px");
        const box = (await trigger.boundingBox())!;
        expect(box.x + box.width).toBe(width - 10);
        expect(box.y).toBe((await page.locator(".km-focus-settings").boundingBox())!.y);
      }
    }
    await trigger.click();
    await expect(dialog).toContainText("All rarities");
    await expect(dialog.locator(".pick strong")).toHaveText(["Fish", "Ships"]);
    await expect(dialog).toContainText("2 missing cards");
    await dialog.getByRole("button", { name: "Profitable Quests" }).click();
    await expect(dialog.locator(".pick strong")).toHaveText([
      "Ships · EV 90.00",
      "Cinema · EV 20.00",
      "Fish · EV 10.00",
    ]);
    expect(writes).toEqual([]);
    await dialog.getByRole("button", { name: "Apply Profitable Quests" }).click();
    await expect(dialog).toHaveCount(0);
    expect(writes).toEqual([["objects.ships", "arts.cinema", "animals.fish"]]);
    await buttons.nth(0).click();
    await expect(page.getByText("Pack focuses set · Ships and Boats")).toBeVisible();
    await expect(page.locator(".km-applied h3")).toContainText("Pack Focuses");
    await buttons.nth(1).click();
    await expect(page.getByText("Chase focuses set · Fish")).toBeVisible();
    await expect(page.locator(".km-applied h3")).toContainText("Chase Focuses");
    expect(writes.slice(1)).toEqual([["objects.ships"], ["animals.fish"]]);
    expect(await pendingFocus()).toBeUndefined();
  } finally {
    await mock.evaluate((remove) => remove());
  }
});
test("Families stays available with Fusion off and its gear opens the focus editor", async () => {
  const { page, dialog, mock } = await drawnPreview([], { defaults: ["objects.ships"] });
  try {
    await fx.pulsarSettings({
      focusAccounts: { fixtureplayer: { enabled: false, defaults: ["objects.ships"] } },
    });
    await expect(page.locator('[data-kosmore-focus="button"]')).toHaveCount(0);
    await openFamilies();
    await page.getByRole("button", { name: "Focus recommendations" }).click();
    await dialog.getByRole("button", { name: "Apply My Quests" }).click();
    await expect(page.getByText("Verified · Fish, Ships")).toBeVisible();
    const newTab = fx.context.waitForEvent("page");
    await page.getByRole("button", { name: "Manage pack focuses and chase cards" }).click();
    const options = await newTab;
    try {
      await expect(options).toHaveURL(
        "chrome-extension://" + fx.extensionId + "/options.html#focus-tools",
      );
      await fx.mockLinkedAccount(options);
      await options.reload();
      await expect(options.locator("#focus-tools")).toBeVisible();
      await expect(options.getByLabel("Add pack family")).toBeInViewport();
    } finally {
      await options.close();
    }
  } finally {
    await mock.evaluate((remove) => remove());
  }
});

test("Buy Packs holds a rarity-specific purchase until Continue and skips permanent focuses", async () => {
  const { page, dialog, mock, writes } = await drawnPreview(["animals.waterfowl"], {
    warn: true,
    defaults: ["objects.ships"],
  });
  const posts: string[] = [];
  try {
    await dialog.getByRole("button", { name: "Focus Fish", exact: true }).click();
    await expect(page.getByRole("button", { name: "Restore default focuses" })).toBeVisible();
    await page.route("**/api/packs", (route) => {
      posts.push(route.request().postData()!);
      return route.fulfill({ json: { ok: true } });
    });
    await page.route("https://kosmora.io/packs", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><meta charset="utf-8"><main><h1>Packs</h1><form onsubmit="event.preventDefault();fetch('/api/packs',{method:'POST',body:this.elements.quantity.value})"><h2>Buy Packs</h2><input name="quantity" value="10"><button type="button">Max</button><button class="btn-gold"><span>Buy · 900</span></button></form></main>`,
      }),
    );
    await page.goto("https://kosmora.io/packs");
    await fx.verifyGameAccount(page);
    const box = page.locator("form"),
      buy = box.getByText("Buy · 900");
    const warning = page.getByRole("dialog", { name: "Buy packs with Fusion focuses?" });
    await expect(box.getByText("Fish", { exact: true })).toBeVisible();
    await box.getByText("Max").click();
    await expect(warning).toHaveCount(0);
    await buy.click();
    await expect(warning.locator("li")).toHaveText(["Ducks, Geese and Swans", "Fish"]);
    await expect(warning).toContainText("Epic Fusion");
    await warning.getByText("Back to Packs").click();
    await expect(warning).toHaveCount(0);
    await expect(page).toHaveURL("https://kosmora.io/packs");
    await page.setViewportSize({ width: 320, height: 640 });
    await box.locator("input").press("Enter");
    await expect(warning).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(warning).toHaveCount(0);
    expect(posts).toEqual([]);
    await buy.click();
    await expect(warning).toBeVisible();
    await box.locator("input").evaluate((input: HTMLInputElement) => {
      input.value = "20";
    });
    await warning.getByText("Continue").click();
    await expect(warning).toHaveCount(0);
    await box.locator("input").fill("10");
    expect(posts).toEqual([]);
    await buy.click();
    await warning.getByText("Continue").click();
    await expect.poll(() => posts).toEqual(["10"]);
    await box.getByRole("button", { name: "KosMore · Change focuses" }).click();
    await dialog.getByRole("button", { name: "Set Pack Focuses" }).click();
    await expect(box.getByText("Ships and Boats")).toBeVisible();
    await buy.click();
    await expect.poll(() => posts).toEqual(["10", "10"]);
    await expect(warning).toHaveCount(0);
    expect(writes).toEqual([["animals.waterfowl", "animals.fish"], ["objects.ships"]]);
  } finally {
    await mock.evaluate((remove) => remove());
  }
});
test("Buy Packs ignores stale recovery and a disabled purchase warning", async () => {
  const { page, dialog, mock } = await drawnPreview([], { warn: true });
  let purchases = 0;
  try {
    await dialog.getByRole("button", { name: "Focus Fish", exact: true }).click();
    await expect(page.getByRole("button", { name: "Restore previous focuses" })).toBeVisible();
    await page.route("https://kosmora.io/packs", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<main><aside><h2>Buy Packs</h2><button onclick=\"fetch('/api/packs',{method:'POST'})\">Buy</button></aside></main>",
      }),
    );
    await page.route("**/api/packs", (route) => {
      purchases++;
      return route.fulfill({ json: {} });
    });
    let active = ["objects.ships"];
    await page.route("**/api/preferences", (route) =>
      route.fulfill({ json: { focusFamilies: active } }),
    );
    await page.goto("https://kosmora.io/packs");
    await fx.verifyGameAccount(page);
    await expect(page.getByText("Ships and Boats")).toBeVisible();
    const buy = page.getByRole("button", { name: "Buy", exact: true });
    await buy.click();
    await expect.poll(() => purchases).toBe(1);
    active = ["animals.fish"];
    await fx.pulsarSettings({ focusAccounts: { fixtureplayer: { enabled: true, warn: false } } });
    await expect(page.getByText("Fish", { exact: true })).toBeVisible();
    await buy.click();
    await expect.poll(() => purchases).toBe(2);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  } finally {
    await mock.evaluate((remove) => remove());
  }
});
test("Buy Packs shows active families and applies pack, chase and quest focuses without buying", async () => {
  const { page, dialog, writes, mock } = await drawnPreview([
    "animals.waterfowl",
    "arts.animated-films",
    "objects.ships",
  ]);
  try {
    await fx.pulsarSettings({
      fusionSettingsEnabled: false,
      focusAccounts: {
        fixtureplayer: {
          defaults: ["objects.ships"],
          chase: true,
          chases: [{ subjectId: "42", finish: "any", requireNumberOne: false, collected: false }],
        },
      },
    });
    await page.route("https://kosmora.io/packs", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: `<!doctype html><meta charset="utf-8"><style>
        body{background:#09071b;color:#fff0bd;font:14px system-ui;margin:16px}
        form{box-sizing:border-box;max-width:360px;padding:20px;border:1px solid #483958;border-radius:24px;background:linear-gradient(#221c3e,#0e0c27)}
        h2{font:700 18px Georgia;text-transform:uppercase;margin:0 0 20px}
        .btn-gold{width:100%;border:0;border-radius:12px;background:linear-gradient(#fff0bd,#d69c39);height:56px;font-weight:bold}
        p{text-align:center;color:#aba2be;margin-bottom:0}
      </style><main><h1>Packs</h1><form onsubmit="event.preventDefault();this.dataset.bought='yes'">
        <header><h2>Buy Packs</h2></header><button class="btn-gold">Buy · 90</button><p>You have 500 Kosmo.</p>
      </form></main>`,
      }),
    );
    await page.goto("https://kosmora.io/packs");
    await fx.verifyGameAccount(page);
    const row = page.locator("form > [data-kosmore-focus-row]:last-child");
    const badges = row.locator('[role="status"] > span');
    const trigger = row.getByRole("button", { name: "KosMore · Change focuses" });
    await expect(badges).toHaveText([
      "Ducks, Geese and Swans",
      "Animated Films",
      "Ships and Boats",
    ]);
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 720 });
      await expect(trigger).toBeVisible();
      expect(await row.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    }
    await trigger.click();
    await expect(dialog.locator(".pick strong")).toHaveText(["Fish", "Ships"]);
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    expect(writes).toEqual([]);
    await trigger.click();
    await dialog.getByRole("button", { name: "Set Pack Focuses" }).click();
    await expect(badges).toHaveText(["Ships and Boats"]);
    await trigger.click();
    await dialog.getByRole("button", { name: "Set Chase Focuses" }).click();
    await expect(badges).toHaveText(["Fish"]);
    await trigger.click();
    await dialog.getByRole("button", { name: "Quest Volume" }).click();
    await expect(dialog.locator(".pick strong")).toHaveCount(3);
    await dialog.getByRole("button", { name: "Profitable Quests" }).click();
    await dialog.getByRole("button", { name: "Replace focuses · Profitable Quests" }).click();
    await expect(badges).toHaveText(["Ships and Boats", "Cinéma", "Fish"]);
    expect(writes).toEqual([
      ["objects.ships"],
      ["animals.fish"],
      ["objects.ships", "arts.cinema", "animals.fish"],
    ]);
    expect(await pendingFocus()).toBeUndefined();
    await expect(page.locator("form")).not.toHaveAttribute("data-bought", "yes");
    await fx.pulsarSettings({
      packOpeningsEnabled: false,
      focusAccounts: { fixtureplayer: { enabled: true } },
    });
    await expect(row).toHaveCount(0);
  } finally {
    await mock.evaluate((remove) => remove());
  }
});
test("Buy Packs distinguishes empty from unavailable focuses", async () => {
  const { page, dialog, writes, mock } = await drawnPreview([]);
  try {
    await page.route("https://kosmora.io/packs", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<main><h1>Packs</h1><aside><div>Buy packs</div><button disabled class="btn-gold">Buy</button></aside></main>',
      }),
    );
    await page.goto("https://kosmora.io/packs");
    await fx.verifyGameAccount(page);
    const badges = page.locator("aside [role=status]");
    await expect(badges).toHaveText("None selected");
    await page.getByRole("button", { name: "KosMore · Change focuses" }).click();
    await dialog.getByRole("button", { name: "Set Pack Focuses" }).click();
    await expect(dialog).toContainText("Save pack focuses");
    await dialog.getByRole("button", { name: "Set Chase Focuses" }).click();
    await expect(dialog).toContainText("Save an active chase");
    await page.route("**/api/preferences", (r) => r.fulfill({ json: {} }));
    await page.locator("aside").evaluate((box) => {
      box.innerHTML = "<h3>Buy packs</h3><button>Buy</button>";
    });
    await expect(dialog).toHaveCount(0);
    await expect(badges).toHaveText("Focuses unavailable");
    expect(writes).toEqual([]);
  } finally {
    await mock.evaluate((remove) => remove());
  }
});
test("Pack goals preview all rarities with Fusion off and wait for Apply", async () => {
  const { writes, mock } = await drawnPreview();
  const page = await fx.context.newPage();
  try {
    await fx.pulsarSettings({ fusionSettingsEnabled: false, focusAccounts: {} });
    await fx.mockLinkedAccount(page);
    await page.goto("chrome-extension://" + fx.extensionId + "/options.html#pack-openings");
    const group = page.locator("#pack-openings");
    await group.getByRole("button", { name: "Manage pack focuses and chase cards" }).click();
    const panel = group.locator(".focus-defaults");
    const picks = panel.locator(".focus-family");
    await panel.getByRole("radio", { name: "My Quests" }).click();
    await expect(picks).toHaveText(["Fish", "Ships"]);
    await panel.getByRole("radio", { name: "Quest Volume" }).click();
    await expect(picks).toHaveText(["Fish", "Ships", "Animated Films"]);
    await panel.getByRole("radio", { name: "Profitable Quests" }).click();
    await expect(picks).toHaveText(["Ships", "Cinema", "Fish"]);
    await expect(panel.getByRole("radio", { name: "Profitable Quests" })).toBeChecked();
    await expect(panel.locator(".focus-save button.small:not(.ghost,.primary)")).toHaveCount(3);
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 820 });
      expect(
        await panel
          .locator(".segmented-control span")
          .evaluateAll(
            (nodes) => nodes.length === 3 && nodes.every((n) => n.scrollWidth <= n.clientWidth),
          ),
      ).toBe(true);
    }
    expect(writes).toEqual([]);
    await panel.getByRole("button", { name: "Apply now" }).click();
    await expect.poll(() => writes).toEqual([["objects.ships", "arts.cinema", "animals.fish"]]);
  } finally {
    await page.close();
    await mock.evaluate((remove) => remove());
  }
});
test("Profitable Quests ranks and applies yesterday's weighted EV instead of raw sale values", async () => {
  const { dialog, writes, mock } = await drawnPreview();
  try {
    await dialog.getByRole("button", { name: "Profitable Quests" }).click();
    await expect(dialog.locator(".pick strong")).toHaveText([
      "Cinema · EV 20.00",
      "Fish · EV 10.00",
    ]);
    await expect(dialog).toContainText("1 quest / 4 cached · 1 priced · Avg 40.00");
    await expect(dialog).toContainText("Estimated weighted EV");
    expect(writes).toEqual([]);
    await dialog.getByRole("button", { name: "Apply Profitable Quests" }).click();
    await expect.poll(() => writes).toEqual([["arts.cinema", "animals.fish"]]);
  } finally {
    await mock.evaluate((remove) => remove());
  }
});
test("Drawn quest matches allow a manual focus without implying complete coverage", async () => {
  const { page, dialog, writes, mock } = await drawnPreview();
  try {
    await expect(dialog).toContainText("1 missing card");
    await expect(dialog).toContainText("Drawn cards only");
    await expect(dialog).not.toContainText("Score");
    await expect(dialog.getByRole("button", { name: "Apply My Quests" })).toBeEnabled();
    expect(writes).toEqual([]);
    await dialog.getByRole("button", { name: "Focus Fish", exact: true }).click();
    await expect.poll(() => writes).toEqual([["animals.fish"]]);
    await expect(dialog).toHaveCount(0);
    const restore = page.getByRole("button", { name: "Restore previous focuses" });
    await restore.click();
    await expect(restore).toHaveCount(0);
    expect(writes).toEqual([["animals.fish"], []]);
  } finally {
    await mock.evaluate((remove) => remove());
  }
});
test("Replace focuses submits only the displayed goal in one write and restores all three originals", async () => {
  const original = ["animals.waterfowl", "objects.ships", "arts.pop-singers"];
  const { page, dialog, trigger, writes, mock } = await drawnPreview(original);
  try {
    await expect(dialog.getByText("3 / 3")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Replace focuses · My Quests" })).toBeEnabled();
    await dialog.getByRole("button", { name: "Quest Volume" }).click();
    const volume = ["animals.fish", "arts.animated-films", "arts.cinema"];
    await expect(dialog.locator(".pick strong")).toHaveText(["Fish", "Animated Films", "Cinema"]);
    expect(writes).toEqual([]);
    await dialog.getByRole("button", { name: "Replace focuses · Quest Volume" }).click();
    await expect(dialog).toHaveCount(0);
    expect(writes).toEqual([volume]);
    await trigger.click();
    await expect(dialog.getByRole("button", { name: "Already focused" })).toBeDisabled();
    await dialog.getByRole("button", { name: "My Quests" }).click();
    await dialog.getByRole("button", { name: "Replace focuses · My Quests" }).click();
    await expect(dialog).toHaveCount(0);
    expect(writes).toEqual([volume, ["animals.fish"]]);
    const restore = page.getByRole("button", { name: "Restore previous focuses" });
    await restore.click();
    await expect(restore).toHaveCount(0);
    expect(writes).toEqual([volume, ["animals.fish"], original]);
  } finally {
    await mock.evaluate((remove) => remove());
  }
});
for (const action of ["Pack Focuses", "Chase Focuses", "Dismiss"]) {
  test("Single Fusion results wait for " + action, async () => {
    const { page, dialog, writes, mock } = await drawnPreview([], {
      restore: true,
      defaults: ["objects.ships", "arts.cinema"],
      chase: true,
      chases: [
        { subjectId: "42", finish: "any", collected: true, requireNumberOne: false },
        { subjectId: "43", finish: "any", collected: false, requireNumberOne: false },
      ],
    });
    try {
      await dialog.getByRole("button", { name: "Focus Fish", exact: true }).click();
      await expect(page.getByRole("button", { name: "Restore default focuses" })).toBeEnabled();
      await page.evaluate(() =>
        document
          .querySelector("main")!
          .insertAdjacentHTML(
            "beforeend",
            '<div class="fu-result-info"><div class="fu-result-name">Result</div></div>',
          ),
      );
      const banner = page.locator(".fu-result-info");
      await expect(banner.getByText("Restore focuses")).toBeVisible();
      await page.setViewportSize({ width: 320, height: 760 });
      await expect(banner.getByRole("button", { name: action })).toBeEnabled();
      expect(await banner.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();
      expect(writes).toEqual([["animals.fish"]]);
      await banner.getByRole("button", { name: action }).click();
      await expect(banner.getByText("Restore focuses")).toHaveCount(0);
      const expected = [["animals.fish"]];
      if (action === "Pack Focuses") {
        expected.push(["objects.ships", "arts.cinema"]);
        await expect(
          banner.getByText("Restored · Ships and Boats, Cinéma", { exact: true }),
        ).toBeVisible();
      }
      if (action === "Chase Focuses") {
        expected.push(["arts.animated-films"]);
        await expect(banner.getByText("Restored · Animated Films", { exact: true })).toBeVisible();
      }
      expect(writes).toEqual(expected);
      await expect
        .poll(() =>
          fx.worker.evaluate(async () =>
            Object.keys(await chrome.storage.local.get("kosmore.focusSession.fixtureplayer")),
          ),
        )
        .toEqual([]);
    } finally {
      await mock.evaluate((remove) => remove());
    }
  });
}

test("Unavailable chase families keep recovery open without changing focuses", async () => {
  const { page, dialog, writes, mock } = await drawnPreview([], {
    chase: true,
    chases: [{ subjectId: "998", finish: "any", requireNumberOne: false, collected: false }],
  });
  try {
    await dialog.getByRole("button", { name: "Focus Fish", exact: true }).click();
    await expect(page.getByRole("button", { name: "Restore previous focuses" })).toBeEnabled();
    await page.evaluate(() =>
      document
        .querySelector("main")!
        .insertAdjacentHTML("beforeend", '<div class="fu-result-name">Result</div>'),
    );
    await page.getByRole("button", { name: "Chase Focuses" }).click();
    await expect(page.getByText(/Chase families unavailable/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Pack Focuses" })).toBeEnabled();
    await page.getByRole("button", { name: "Dismiss" }).click();
    await expect(page.getByText("Restore focuses")).toHaveCount(0);
    expect(writes).toEqual([["animals.fish"]]);
  } finally {
    await mock.evaluate((remove) => remove());
  }
});
test("Mass Focus waits for Pack Focuses after the haul and detects a chase past 500", async () => {
  let localFamilies = 0;
  await fx.page.route("**/api/atlas/families", (r) => {
    localFamilies++;
    return r.fallback();
  });
  const mock = await fx.worker.evaluateHandle(() => {
    const listener: Parameters<typeof chrome.runtime.onMessage.addListener>[0] = (
      m,
      _sender,
      reply,
    ) => {
      if (m.op !== "fusionCatalog") return;
      reply({
        requestId: m.requestId,
        ok: true,
        data: {
          schemaVersion: 1,
          complete: true,
          revision: "fixture",
          coverage: { Epic: 1 },
          generatedAt: new Date().toISOString(),
          families: [{ id: "animals.fish", name: "Fish", focusable: true }],
          subjects: [
            {
              id: "42",
              name: "Light",
              families: ["animals.fish"],
              quests: ["sky"],
              rarity: "Epic",
            },
          ],
        },
      });
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  });
  const writes: string[][] = [];
  let active: string[] = [],
    previews = 0;
  await fx.pulsarSettings({
    focusAccounts: {
      fixtureplayer: {
        enabled: true,
        restore: true,
        chase: true,
        alerts: true,
        chases: [{ subjectId: "42", finish: "fullart", requireNumberOne: true, collected: false }],
      },
    },
  });
  await fx.page.route("**/api/preferences", (r) => {
    previews++;
    return r.fulfill({ json: { focusFamilies: active } });
  });
  await fx.page.route("**/api/preferences/focus", (r) => {
    active = r.request().postDataJSON().focusFamilies;
    writes.push(active);
    return r.fulfill({ json: { focusFamilies: active } });
  });
  await fx.page.route("**/api/quests", (r) =>
    r.fulfill({
      json: { quests: [{ state: "following", stars: [{ subjectId: "42", lit: false }] }] },
    }),
  );
  const cards = Array.from({ length: 501 }, (_, i) => ({
    subjectId: "42",
    instanceId: crypto.randomUUID(),
    serial: i === 500 ? 1 : i + 2,
    fullArt: true,
    veil: false,
  }));
  await fx.page.route("**/api/fusion/mass", (r) => r.fulfill({ json: { cards } }));
  await fx.page.route("https://kosmora.io/fusion", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<main><div class="mf-goes fu-to-epic"></div><div class="action-bar"><button data-testid="mf-check">Review</button></div></main>',
    }),
  );
  try {
    await fx.page.goto("https://kosmora.io/fusion");
    await fx.page.evaluate(async () => {
      await (await fetch("/api/me")).json();
    });
    await fx.page.locator('[data-kosmore-focus="button"]').click();
    await expect(fx.page.getByText("Suggested · Fish")).toBeVisible();
    await fx.page.getByRole("button", { name: "Quest Volume" }).click();
    await expect(fx.page.getByText("Suggested · Fish")).toBeVisible();
    expect(previews).toBe(1);
    expect(localFamilies).toBe(0);
    expect(writes).toHaveLength(0);
    await fx.page.getByRole("button", { name: "Apply Quest Volume", exact: true }).click();
    await expect(fx.page.getByText("Verified · Fish")).toBeVisible();
    await expect(fx.page.getByRole("button", { name: "Restore previous focuses" })).toBeEnabled();
    await fx.page.evaluate(async () => {
      await (await fetch("/api/fusion/mass", { method: "POST" })).json();
    });
    await expect(fx.page.getByRole("button", { name: "Restore previous focuses" })).toBeEnabled();
    expect(writes).toEqual([["animals.fish"]]);
    await fx.page.evaluate(() => {
      document
        .querySelector("main")!
        .insertAdjacentHTML(
          "beforeend",
          '<div data-testid="fusion-haul"><div class="fh-head">Results</div></div>',
        );
    });
    const banner = fx.page.getByTestId("fusion-haul");
    await expect(banner.getByRole("button", { name: "Chase Focuses" })).toBeEnabled();
    await expect(banner.getByRole("button", { name: "Dismiss" })).toBeEnabled();
    expect(writes).toEqual([["animals.fish"]]);
    await banner.getByRole("button", { name: "Pack Focuses" }).click();
    await expect(fx.page.getByText("Restored · none")).toBeVisible();
    await expect(fx.page.getByText("Card 42 · Full Art #1 × 1")).toBeVisible();
    await fx.page.getByRole("button", { name: "Keep chasing" }).click();
    expect(writes).toEqual([["animals.fish"], []]);
  } finally {
    await mock.evaluate((cleanup) => cleanup());
  }
});

test("Requested Full Art is independently gated, and confirming a chase never applies pack focuses", async () => {
  let requests = 0,
    searches = 0;
  await fx.page.route("**/api/atlas?**", (r) => {
    searches++;
    return r.fulfill({ json: { items: [{ subjectId: "53", name: "Red maple" }] } });
  });
  await fx.page.route("**/api/full-art-requests", (r) => {
    requests++;
    return r.fulfill({
      json: {
        requests: [
          { subjectId: "42", status: "done", card: { name: "Aurora" } },
          { subjectId: "43", status: "drawn", card: { name: "The Three-Body Problem" } },
          { subjectId: "44", status: "Done", card: { name: "Kill Bill: Volume 1" } },
        ],
      },
    });
  });
  await fx.page.goto("https://kosmora.io/collection");
  await fx.verifyGameAccount(fx.page);
  const page = await fx.context.newPage();
  await fx.mockLinkedAccount(page);
  try {
    await page.goto("chrome-extension://" + fx.extensionId + "/options.html#pack-openings");
    const group = page.locator("#pack-openings");
    await group.getByRole("switch", { name: "Chase tools", exact: true }).check();
    const manage = group.getByRole("button", { name: "Manage pack focuses and chase cards" });
    await manage.click();
    await expect(page.locator("#fusion .review-tooltip-help")).toHaveCSS("padding-bottom", "12px");
    await expect(group.getByLabel("Add pack family")).toBeVisible();
    expect(requests).toBe(0);
    await group.getByLabel("Find a card by name or ID").fill("maple");
    await expect(group.getByText("Red maple")).toBeVisible();
    await group.getByLabel("Requested finish").selectOption("veil");
    await expect(group.getByText("Red maple")).toBeVisible();
    expect(searches).toBe(1);
    await group.getByLabel("Show requested Full Art cards", { exact: true }).check();
    await manage.click();
    const editor = group.locator(".focus-tools");
    const priority = editor.locator(".focus-priority");
    const aurora = editor.locator(".focus-requests .focus-line").filter({ hasText: "Aurora" });
    await expect(aurora.getByText("In Game")).toBeVisible();
    await expect(editor.getByText("In Game", { exact: true })).toHaveCount(2);
    await expect(editor.getByText("Drawn", { exact: true })).toBeVisible();
    await expect(priority.getByRole("button")).toHaveCount(0);
    const packSearch = group.getByRole("combobox", { name: "Add pack family" });
    await packSearch.fill("xyz_no_match");
    await expect(group.getByText("No matching families.")).toBeVisible();
    await packSearch.fill("fIs");
    await expect(group.getByRole("option", { name: /Fish.*animals.fish/ })).toBeVisible();
    await packSearch.press("ArrowDown");
    await packSearch.press("Enter");
    await expect(packSearch).toBeFocused();
    await expect(packSearch).toHaveAttribute("aria-expanded", "false");
    await expect(group.getByRole("button", { name: "Remove Fish" })).toBeVisible();
    await packSearch.fill("objects.ships");
    await group.getByRole("option", { name: /Ships.*objects.ships/ }).click();
    await expect(packSearch).toHaveAttribute("aria-expanded", "false");
    await group.getByRole("button", { name: "Remove Ships" }).click();
    await packSearch.fill("animals.fish");
    await expect(group.getByText("No matching families.")).toBeVisible();
    await packSearch.press("Escape");
    await expect(packSearch).toHaveAttribute("aria-expanded", "false");
    await aurora.getByRole("button", { name: "Add", exact: true }).click();
    await editor.getByRole("button", { name: "Refresh requests" }).click();
    await expect.poll(() => requests).toBe(2);
    await expect(editor.getByRole("button", { name: "Refresh requests" })).toBeEnabled();
    await expect(editor.getByRole("button", { name: "Remove Fish" })).toBeVisible();
    await expect(priority.getByText("Aurora")).toBeVisible();
    for (const width of [900, 390, 320]) {
      await page.setViewportSize({ width, height: 850 });
      expect(await editor.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBeTruthy();
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await expect(group.getByRole("button", { name: "Apply now" })).toBeDisabled();
    await group.getByRole("button", { name: "Confirm order" }).click();
    await expect(group.getByText("Priority saved.")).toBeVisible();
    await page.reload();
    await manage.click();
    await expect(priority.getByText("Aurora")).toBeVisible();
    await expect(priority.getByText(/Full Art/)).toBeVisible();
    await priority.getByRole("button", { name: "Remove Aurora" }).click();
    await priority.getByRole("button", { name: "Confirm order" }).click();
    await expect(group.getByText("Priority saved.")).toBeVisible();
    expect(fx.writeRequests).toBe(0);
  } finally {
    await page.close();
  }
});

test("Lost Focus response never retries and recovery survives reload with the original default", async () => {
  const writes: string[][] = [];
  let active = ["animals.fish"];
  await fx.pulsarSettings({
    focusAccounts: { fixtureplayer: { enabled: true, restore: true, defaults: ["objects.ships"] } },
  });
  await fx.page.route("**/api/preferences", (r) => r.fulfill({ json: { focusFamilies: active } }));
  await fx.page.route("**/api/preferences/focus", (r) => {
    active = r.request().postDataJSON().focusFamilies;
    writes.push(active);
    if (writes.length === 1) return r.abort("failed");
    return r.fulfill({ json: { focusFamilies: active } });
  });
  await fx.page.route("https://kosmora.io/fusion", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<main><div class="fu-tray fu-to-rare"></div><div class="action-bar"><button data-testid="fusion-go">Fuse</button></div></main>',
    }),
  );
  const identify = () =>
    fx.page.evaluate(async () => {
      await (await fetch("/api/me")).json();
    });
  await fx.page.goto("https://kosmora.io/fusion");
  await identify();
  await fx.page.locator('[data-kosmore-focus="button"]').click();
  await fx.page.getByRole("button", { name: "Unfocus Fish" }).click();
  await expect(fx.page.getByText(/Change unconfirmed/).first()).toBeVisible();
  await fx.pulsarSettings({
    focusAccounts: { fixtureplayer: { enabled: true, restore: true, defaults: ["animals.fish"] } },
  });
  await fx.page.reload();
  await identify();
  await expect(fx.page.getByText("Return to default · objects.ships")).toBeVisible();
  expect(writes).toEqual([[]]);
  await fx.page.getByRole("button", { name: "Restore default focuses" }).click();
  await expect.poll(() => writes).toEqual([[], ["objects.ships"]]);
  await expect(fx.page.getByRole("button", { name: "Restore default focuses" })).toHaveCount(0);
});

test("Chase suggestions use Services card details without treating a partial response as complete", async () => {
  const chases = ["42", "43"].map((subjectId) => ({
    subjectId,
    finish: "fullart",
    requireNumberOne: false,
    collected: false,
  }));
  await fx.pulsarSettings({
    focusAccounts: { fixtureplayer: { enabled: true, chase: true, chases } },
  });
  await fx.page.goto("https://kosmora.io/collection");
  await fx.verifyGameAccount(fx.page);
  const page = await fx.context.newPage();
  await fx.mockLinkedAccount(page);
  await page.addInitScript(() => {
    chrome.runtime.sendMessage = new Proxy(chrome.runtime.sendMessage, {
      apply(target, receiver, args) {
        const [message] = args;
        if (message?.op !== "fusionChases") return Reflect.apply(target, receiver, args);
        document.body.dataset.chaseReads = JSON.stringify(message.ids);
        return Promise.resolve({
          requestId: message.requestId,
          ok: true,
          data: [
            {
              id: "42",
              name: "Aurora",
              rarity: "Rare",
              families: ["animals.fish", "objects.ships", "books.scifi"],
              familyNames: { "books.scifi": "Science Fiction Novels" },
              quests: [],
            },
          ],
        });
      },
    });
  });
  try {
    await page.goto("chrome-extension://" + fx.extensionId + "/options.html#pack-openings");
    const group = page.locator("#pack-openings");
    await group.getByRole("button", { name: "Manage pack focuses and chase cards" }).click();
    const priority = group.locator(".focus-priority");
    await expect(priority.getByText("Aurora")).toBeVisible();
    await expect(page.locator("body")).toHaveAttribute(
      "data-chase-reads",
      JSON.stringify(["42", "43"]),
    );
    const use = priority.getByRole("button", { name: "Use suggested families" });
    await expect(use).toHaveCount(0);
    const badges = priority.getByRole("list", { name: "Card families" });
    await expect(badges).toHaveCount(1);
    await expect(badges.getByRole("listitem")).toHaveText([
      "Fish",
      "Ships and Boats",
      "Science Fiction Novels",
    ]);
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 850 });
      expect(await priority.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBeTruthy();
    }
    await priority.getByRole("button", { name: "Move Aurora down" }).click();
    const moved = priority.locator(".focus-target").last();
    await expect(moved).toContainText("Aurora");
    await moved.getByRole("button", { name: "Mark collected" }).click();
    await expect(moved.getByRole("listitem")).toHaveCount(3);
    await moved.getByRole("button", { name: "Reactivate" }).click();
    await priority.getByRole("button", { name: "Remove 43" }).click();
    await expect(use).toHaveCount(0);
    await priority.getByRole("button", { name: "Confirm order" }).click();
    await expect(priority.getByRole("button", { name: "Confirm order" })).toHaveCount(0);
    await expect(use).toHaveCount(0);
    await expect(group.locator(".focus-family")).toHaveCount(0);
    expect(fx.writeRequests).toBe(0);
  } finally {
    await page.close();
  }
});
