import { mockServiceCard } from "./service-card";
import { serviceDetails } from "../fixtures/services";
import { parseServicesCard } from "../../src/shared/services";
import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

import { multiSelectFixture } from "../fixtures/multi-select";

import { activityRow, journalRow } from "../fixtures/market-activity";
import { face } from "../fixtures/data";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();

test("tooltip price badges keep their positions as history and listings change", async () => {
  await fx.pulsarSettings({ hoverTooltipHotkeys: fx.shortcutBindings({ refresh: "KeyR" }) });
  let hasHistory = false,
    hasListings = false;
  const update = () =>
    fx.marketData(true, { history: () => hasHistory, listed: () => hasListings });
  await update();
  try {
    await fx.page.goto("https://kosmora.io/collection");
    await fx.page.locator(".kc-article").hover();
    const popup = fx.page.locator("#kosmore-root"),
      last = popup.locator(".last-sold"),
      listed = popup.locator(".listed-for"),
      row = popup.locator(".header-prices");
    await expect(last).toHaveText("Last Sale: -");
    await expect(listed).toHaveText("Listed For: -");
    await expect(row).toBeVisible();
    await mkdir("test-results/screenshots", { recursive: true });
    await popup.screenshot({
      path: "test-results/screenshots/tooltip-empty-prices.png",
    });
    hasListings = true;
    await update();
    await expect(listed).toBeVisible();
    await expect(listed).toHaveText("Listed For: $8");
    await expect(last).toHaveText("Last Sale: -");
    await expect(row).toBeVisible();
    hasHistory = true;
    hasListings = false;
    await update();
    await expect(last).toBeVisible();
    await expect(last).toHaveText("Last Sale: $12.00");
    await expect(listed).toHaveText("Listed For: -");
    await expect(row).toBeVisible();
    hasListings = true;
    await update();
    await expect(last).toBeVisible();
    await expect(listed).toBeVisible();
    hasHistory = false;
    hasListings = false;
    await update();
    await expect(last).toHaveText("Last Sale: -");
    await expect(listed).toHaveText("Listed For: -");
    await expect(row).toBeVisible();
    expect(fx.writeRequests).toBe(0);
  } finally {
    await fx.page.unroute("**/api/cards/*/prices?**");
    await fx.page.unroute("**/api/auctions?**");
  }
});
test("activity buttons replace hover and focus across boxes and journal rows without activating native controls", async () => {
  await fx.page.goto("https://kosmora.io/market?tab=overview&view=mine");
  const controls = fx.page.locator(".mk-act,.md-lot,.md-ledger > li");
  const before = await controls.evaluateAll((elements) =>
    elements.map((el) => ({
      width: el.getBoundingClientRect().width,
      height: el.getBoundingClientRect().height,
    })),
  );
  await fx.enableTooltipButtons();
  await expect(fx.tooltipButtonLayer()).toHaveCount(5);
  expect(
    await controls.evaluateAll((elements) =>
      elements.map((el) => ({
        width: el.getBoundingClientRect().width,
        height: el.getBoundingClientRect().height,
      })),
    ),
  ).toEqual(before);
  const popup = fx.page.locator("#kosmore-root");
  for (const [index, name, id] of [
    [0, "Northern Lights", "42"],
    [1, "Andromeda", "46"],
    [2, "Orion Nebula", "47"],
    [3, "Cassini", "48"],
    [4, "Voyager 1", "49"],
  ] as const) {
    const row = controls.nth(index),
      layer = row.locator("[data-kosmore-tooltip-buttons]"),
      button = layer.getByRole("button", {
        name: `Open card tooltip for ${name}`,
        exact: true,
      });
    await row.scrollIntoViewIfNeeded();
    await expect(button).toBeVisible();
    await row.locator(".kc-img").hover();
    await fx.page.waitForTimeout(140);
    await expect(popup).toHaveCount(0);
    await row.locator("a").focus();
    await fx.page.waitForTimeout(140);
    await expect(popup).toHaveCount(0);
    expect(await layer.evaluate((host) => host.closest("a,button"))).toBeNull();
    const root = (await row.boundingBox())!,
      icon = (await layer.boundingBox())!;
    expect(Math.abs(icon.x + icon.width / 2 - root.x - 8)).toBeLessThan(1);
    expect(Math.abs(icon.y + icon.height / 2 - root.y - root.height + 8)).toBeLessThan(1);
    await button.focus();
    await button.press("Enter");
    await expect(popup.locator("h2")).toHaveText(name);
    await expect(popup.locator(".subtitle")).toContainText(`No. ${id}`);
    await expect(fx.page).toHaveURL("https://kosmora.io/market?tab=overview&view=mine");
    await popup.getByRole("button", { name: "Close KosMore popup", exact: true }).click();
  }
  await fx.page.getByTestId("rebid").first().click();
  await expect(fx.page.locator("body")).toHaveAttribute("data-bids", "1");
  await fx.page.getByTestId("dash-results").scrollIntoViewIfNeeded();
  await mkdir("test-results/screenshots", { recursive: true });
  await fx.page.screenshot({
    path: "test-results/screenshots/activity-buttons-journal.png",
  });
  await fx.worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": { ...saved, useOverlayButtonInsteadOfHover: false },
    });
  });
  await expect(fx.tooltipButtonLayer()).toHaveCount(0);
  await fx.page.locator(".md-ledger-name").first().hover();
  await expect(popup.locator("h2")).toHaveText("Cassini");
  await fx.page.keyboard.press("Escape");
  const link = fx.page.locator(".md-ledger > li > a").first(),
    href = await link.getAttribute("href");
  await link.click();
  await expect(fx.page).toHaveURL(`https://kosmora.io${href}`);
  expect(fx.writeRequests).toBe(0);
});

test("activity buttons follow journal replacements, collapsed view and hidden controls on a phone width", async () => {
  await fx.enableTooltipButtons();
  await fx.page.setViewportSize({ width: 390, height: 900 });
  try {
    await fx.page.goto("https://kosmora.io/market?tab=overview&view=mine");
    const journal = fx.page.getByTestId("dash-results");
    await journal.scrollIntoViewIfNeeded();
    await expect(
      journal.getByRole("button", {
        name: "Open card tooltip for Cassini",
        exact: true,
      }),
    ).toBeVisible();
    await fx.page.evaluate(
      (html) => {
        document.querySelector(".md-journal")!.outerHTML = `<ul class="md-ledger">${html}</ul>`;
      },
      journalRow("50", "Replacement journal card", "kc-fa"),
    );
    await expect(fx.tooltipButton("Cassini")).toHaveCount(0);
    const row = journal.locator(".md-ledger > li"),
      button = journal.getByRole("button", {
        name: "Open card tooltip for Replacement journal card",
        exact: true,
      });
    await row.scrollIntoViewIfNeeded();
    await expect(button).toBeVisible();
    await expect(journal.locator("[data-kosmore-tooltip-buttons]")).toHaveCount(1);
    await row.evaluate((el) => {
      (el as HTMLElement).hidden = true;
    });
    await expect(journal.locator("[data-kosmore-tooltip-buttons]")).toHaveCount(0);
    await row.evaluate((el) => {
      (el as HTMLElement).hidden = false;
    });
    await expect(button).toBeVisible();
    await button.click();
    const popup = fx.page.locator("#kosmore-root");
    await expect(popup.locator("h2")).toHaveText("Replacement journal card");
    await expect(popup.locator(".subtitle")).toContainText("No. 50 · Full art");
    await popup.getByRole("button", { name: "Close KosMore popup", exact: true }).click();
    await fx.page.screenshot({
      path: "test-results/screenshots/activity-buttons-phone.png",
    });
    expect(fx.writeRequests).toBe(0);
  } finally {
    await fx.page.setViewportSize({ width: 1440, height: 1000 });
  }
});

test("market activity thumbnails and names open card details in all three sections without bidding", async () => {
  await fx.marketData(true, { fullArt: true });
  await mkdir("test-results/screenshots", { recursive: true });
  await fx.page.goto("https://kosmora.io/market?tab=overview&view=mine");
  const popup = fx.page.locator("#kosmore-root");
  for (const [section, name, id, variant] of [
    ["dash-turn", "Northern Lights", "42", "Shiny"],
    ["dash-bids", "Andromeda", "46", "Full art"],
    ["dash-sale", "Orion Nebula", "47", "Standard"],
  ] as const) {
    const row = fx.page.getByTestId(section);
    for (const target of [row.locator(".kc-img"), row.locator(".ui-line")]) {
      await target.hover();
      await expect(popup.locator("h2")).toHaveText(name);
      await expect(popup.locator(".subtitle")).toContainText(`No. ${id} · ${variant}`);
      await expect(popup.locator(".last-sold")).toContainText("Last Sale: $");
      await fx.page.keyboard.press("Escape");
    }
    await row.locator("a").focus();
    await expect(popup.locator("h2")).toHaveText(name);
    await fx.page.keyboard.press("Escape");
  }
  await fx.page.getByTestId("dash-turn").locator(".mk-act-summary").hover();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const before = await popup.boundingBox();
  await fx.page.getByTestId("dash-sale").locator(".ui-line").hover();
  await expect(popup.locator("h2")).toHaveText("Orion Nebula");
  expect(await popup.boundingBox()).toEqual(before);
  await fx.page.screenshot({
    path: "test-results/screenshots/market-activity-hover.png",
  });
  await expect(fx.page.locator("body")).toHaveAttribute("data-bids", "0");
  expect(fx.writeRequests).toBe(0);
});
test("compact market activity thumbnails omit overlays while ordinary cards and popup headers retain them", async () => {
  await fx.marketData(true, { fullArt: true });
  await mkdir("test-results/screenshots", { recursive: true });
  await fx.worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...settings,
        showSaleHistoryOverlay: true,
        showFriendInterestOverlay: true,
        showQuestOverlay: true,
      },
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "",
        families: ["Astronomy"],
      },
    });
  });
  await fx.page.goto("https://kosmora.io/market?tab=overview&view=mine");
  await fx.page.evaluate(
    (html) =>
      document.body.insertAdjacentHTML(
        "afterbegin",
        `<a id="ordinary-card" href="/card/42" style="position:fixed;right:24px;top:24px;width:140px">${html}</a>`,
      ),
    face(),
  );
  await expect(fx.page.locator("#ordinary-card [data-kosmore-card-overlays] .sale")).toBeVisible();
  await expect(
    fx.page.locator("#ordinary-card [data-kosmore-card-overlays] .friend"),
  ).toBeVisible();
  await expect(fx.page.locator("#ordinary-card [data-kosmore-card-overlays] .quest")).toBeVisible();
  for (const section of ["dash-turn", "dash-bids", "dash-sale"]) {
    await expect(fx.page.getByTestId(section).locator("[data-kosmore-card-overlays]")).toHaveCount(
      0,
    );
  }
  await fx.page.getByTestId("dash-turn").locator(".kc-img").hover();
  const popup = fx.page.locator("#kosmore-root");
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await expect(popup.locator(".header-prices .sale")).toBeVisible();
  await expect(popup.locator(".header-signals .friend")).toBeVisible();
  await fx.page.screenshot({
    path: "test-results/screenshots/market-activity-no-overlays.png",
  });
  expect(fx.writeRequests).toBe(0);
});
test("market activity detection follows replaced rows and leaves action controls clickable", async () => {
  await fx.page.goto("https://kosmora.io/market?tab=overview&view=mine");
  const row = fx.page.getByTestId("dash-turn"),
    popup = fx.page.locator("#kosmore-root");
  await row.locator(".kc-img").hover();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await fx.page.keyboard.press("Escape");
  await row.getByTestId("rebid").hover();
  await fx.page.waitForTimeout(200);
  await expect(popup).toHaveCount(0);
  await row.getByTestId("rebid").click();
  await expect(fx.page.locator("body")).toHaveAttribute("data-bids", "1");
  await fx.page.evaluate(
    (html) => {
      document.querySelector('[data-testid="dash-turn"] .mk-acts')!.innerHTML = html;
    },
    activityRow("48", "Cassini", "kc-veil"),
  );
  await row.locator(".mk-act-name").hover();
  await expect(popup.locator("h2")).toHaveText("Cassini");
  await expect(popup.locator(".subtitle")).toContainText("No. 48 · Shiny");
  expect(fx.writeRequests).toBe(0);
});
test("long-press multi-select supports popup hover, focus and pinning while preserving selection", async () => {
  await fx.marketData(true, { fullArt: true });
  await fx.pulsarSettings({ hoverTooltipHotkeys: fx.shortcutBindings({ refresh: "KeyR" }) });
  await mkdir("test-results/screenshots", { recursive: true });
  await fx.page.route("https://kosmora.io/collection?multi-select", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: multiSelectFixture(),
    }),
  );
  await fx.page.goto("https://kosmora.io/collection?multi-select");
  const popup = fx.page.locator("#kosmore-root"),
    picks = fx.page.locator(".pick-hit");
  await fx.page.locator("a.kc-link").first().hover();
  await fx.page.mouse.down();
  await expect(picks).toHaveCount(2);
  await fx.page.mouse.up();
  for (const [index, name, finish] of [
    [0, "Northern Lights", "Shiny"],
    [1, "Andromeda", "Full art"],
  ] as const) {
    await fx.page.mouse.move(10, 10);
    await picks.nth(index).hover();
    await expect(popup.locator("h2")).toHaveText(name);
    await expect(popup.locator(".subtitle")).toContainText(finish);
    await fx.refreshTooltip(popup);
    await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
    await fx.page.keyboard.press("Escape");
    await picks.nth(index).focus();
    await expect(popup.locator("h2")).toHaveText(name);
    await fx.page.keyboard.press("Escape");
  }
  await picks.nth(0).hover();
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const header = (await popup.locator(".top").boundingBox())!;
  await fx.page.mouse.move(header.x + 8, header.y + 8);
  await fx.page.mouse.down();
  await fx.page.mouse.move(1040, 45, { steps: 5 });
  await fx.page.mouse.up();
  const before = await popup.boundingBox();
  await picks.nth(1).hover();
  await expect(popup.locator("h2")).toHaveText("Andromeda");
  expect(await popup.boundingBox()).toEqual(before);
  await expect(picks.nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(picks.nth(1)).toHaveAttribute("aria-pressed", "false");
  await fx.page.screenshot({
    path: "test-results/screenshots/multi-select-popup.png",
  });
  await fx.page.keyboard.press("Escape");
  await picks.nth(1).click();
  await expect(picks.nth(1)).toHaveAttribute("aria-pressed", "true");
  await picks.nth(0).click();
  await expect(picks.nth(0)).toHaveAttribute("aria-pressed", "false");
  expect(fx.writeRequests).toBe(0);
});
test("Sell Many picker supports hover and focus without selecting cards or closing its dialog", async () => {
  await fx.marketData(true, { fullArt: true });
  await fx.pulsarSettings({ hoverTooltipHotkeys: fx.shortcutBindings({ refresh: "KeyR" }) });
  await mkdir("test-results/screenshots", { recursive: true });
  fx.sellMany = true;
  await fx.page.goto("https://kosmora.io/market");
  const dialog = fx.page.locator("dialog.mk-sell-sheet"),
    popup = fx.page.locator("#kosmore-root");
  for (const [name, id, variant] of [
    ["Northern Lights", "42", "Shiny"],
    ["Andromeda", "46", "Full art"],
  ] as const) {
    const pick = dialog.getByRole("button", {
      name: `Pick ${name}`,
      exact: true,
    });
    await pick.hover();
    await expect(popup.locator("h2")).toHaveText(name);
    await expect(popup.locator(".subtitle")).toContainText(`No. ${id} · ${variant}`);
    await expect(pick).toHaveAttribute("aria-pressed", "false");
    await expect(popup.locator(".last-sold")).toContainText("Last Sale: $");
    await fx.refreshTooltip(popup);
    await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
    await fx.page.keyboard.press("Escape");
    await expect(popup).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await pick.focus();
    await expect(popup.locator("h2")).toHaveText(name);
    await fx.page.keyboard.press("Escape");
  }
  const first = dialog.getByRole("button", {
    name: "Pick Northern Lights",
    exact: true,
  });
  await first.hover();
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const header = (await popup.locator(".top").boundingBox())!;
  await fx.page.mouse.move(header.x + 8, header.y + 8);
  await fx.page.mouse.down();
  await fx.page.mouse.move(1040, 45, { steps: 5 });
  await fx.page.mouse.up();
  const before = await popup.boundingBox();
  await dialog.getByRole("button", { name: "Pick Andromeda", exact: true }).hover();
  await expect(popup.locator("h2")).toHaveText("Andromeda");
  expect(await popup.boundingBox()).toEqual(before);
  await expect(first).toHaveAttribute("aria-pressed", "false");
  await expect(dialog.getByRole("button", { name: "Pick Andromeda", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await fx.page.screenshot({
    path: "test-results/screenshots/sell-many-picker.png",
  });
  await fx.page.keyboard.press("Escape");
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(fx.page.locator("body")).not.toHaveAttribute("data-continued", "true");
  expect(fx.writeRequests).toBe(0);
});
test("Sell Many boxes update the floating and pinned popup without changing sale inputs", async () => {
  await mkdir("test-results/screenshots", { recursive: true });
  await fx.page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f&from=market");
  const rows = fx.page.locator(".bsell-row"),
    popup = fx.page.locator("#kosmore-root");
  await rows.nth(0).hover({ position: { x: 4, y: 4 } });
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await expect(popup.locator(".subtitle")).toContainText("No. 42 · Shiny");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const before = await popup.boundingBox();
  for (const selector of ["input", ".bsell-name", ".kc-img"]) {
    await rows.nth(1).locator(selector).hover();
    await expect(popup.locator("h2")).toHaveText("Andromeda");
    await expect(popup.locator(".subtitle")).toContainText("No. 46 · Full art");
    expect(await popup.boundingBox()).toEqual(before);
  }
  await expect(
    fx.page.getByLabel("Starting price for Northern Lights", { exact: true }),
  ).toHaveValue("12.00");
  await expect(fx.page.getByLabel("Starting price for Andromeda", { exact: true })).toHaveValue(
    "12.00",
  );
  await expect(fx.page.locator("body")).toHaveAttribute("data-copy-clicks", "0");
  await fx.page.screenshot({
    path: "test-results/screenshots/sell-many-batch.png",
  });
  await fx.page.getByLabel("Starting price for Northern Lights", { exact: true }).fill("17.50");
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await fx.page
    .getByRole("button", {
      name: "Choose copy of Northern Lights",
      exact: true,
    })
    .click();
  await expect(fx.page.locator("body")).toHaveAttribute("data-copy-clicks", "1");
  await expect(
    fx.page.getByLabel("Starting price for Northern Lights", { exact: true }),
  ).toHaveValue("17.50");
  await expect(fx.page.locator("body")).not.toHaveAttribute("data-submitted", "true");
  expect(fx.writeRequests).toBe(0);
});
test("Sell Single loads the pinned card on entry and keeps it while editing in button mode", async () => {
  await fx.enableTooltipButtons();
  await fx.worker.evaluate(() =>
    chrome.storage.local.set({ "kosmore.popupPin": { pinned: true } }),
  );
  await fx.page.goto("https://kosmora.io/market/sell?subject=42");
  const popup = fx.page.locator("#kosmore-root[data-pinned]");
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  const input = fx.page.getByRole("textbox", { name: "Starting price" });
  await input.fill("18.50");
  await expect(input).toBeFocused();
  await fx.tooltipButton().click();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await expect(input).toHaveValue("18.50");
  await fx.page.evaluate(() => {
    history.pushState({}, "", "/market");
    document.querySelector(".deal")!.remove();
  });
  await expect(popup).toBeVisible();
  await expect(popup).not.toContainText("Northern Lights");
});

test("an idle tooltip removes an expired auction without new game requests", async () => {
  await fx.pulsarSettings({});
  const details = serviceDetails("42");
  details.auctions[0].endsAt = new Date(Date.now() + 2500).toISOString();
  const mock = await mockServiceCard(fx.worker, parseServicesCard(details, "42"));
  try {
    const requests: string[] = [];
    fx.page.on("request", (request) => {
      if (request.url().includes("/api/")) requests.push(request.url());
    });
    await fx.page.goto("https://kosmora.io/collection");
    await fx.page.locator(".kc-article").hover();
    const price = fx.page.locator("#kosmore-root .listed-for");
    await expect(price).toContainText("$7.5");
    const before = [...requests];
    await expect(price).toHaveText("Listed For: -");
    expect(requests).toEqual(before);
  } finally {
    await mock.evaluate((remove) => remove());
  }
});
