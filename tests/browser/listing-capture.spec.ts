import { mockServiceCard } from "./service-card";
import { serviceDetails } from "../fixtures/services";
import { parseServicesCard } from "../../src/shared/services";
import { test, expect } from "@playwright/test";

import { myListing } from "../fixtures/my-listings";
import { COPY_A, face } from "../fixtures/data";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();

test("native relists use the game’s observed auction to save the accepted starting price", async () => {
  const previous = myListing(999);
  const relisted = myListing(1000, "42", { startPrice: "31000000" });
  let detailReads = 0;
  await fx.pulsarSettings({
    showSalesLowestListing: false,
    showSalesLastSale: false,
  });
  await fx.page.route("**/api/auctions/" + previous.id + "/relist", (route) =>
    route.fulfill({ json: { auctionId: relisted.id } }),
  );
  await fx.page.route("**/api/auctions/" + relisted.id, (route) => {
    detailReads++;
    return route.fulfill({ json: { auction: relisted } });
  });
  try {
    await fx.page.goto("https://kosmora.io/market/sell?subject=42");
    await fx.page.getByRole("button", { name: "Verify account" }).click();
    for (let i = 0; i < 2; i++) {
      await fx.page.evaluate(async (id) => {
        await fetch("/api/auctions/" + id + "/relist", {
          method: "POST",
          body: "{}",
        });
      }, previous.id);
      if (i === 0) {
        expect(detailReads).toBe(0);
        await fx.page.evaluate(
          (id) => fetch("/api/auctions/" + id).then((r) => r.json()),
          relisted.id,
        );
      }
      await expect(fx.page.locator(".price-badge.history")).toContainText("$31");
    }
    expect(detailReads).toBe(1);
  } finally {
    await fx.page.unroute("**/api/auctions/" + previous.id + "/relist");
    await fx.page.unroute("**/api/auctions/" + relisted.id);
  }
});

test("Fusion settings replace Family Impact and support save, cancel and the master switch", async () => {
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#fusion`);
    const group = options.locator("#fusion");
    await expect(options.getByRole("heading", { name: "Family Impact Overlay" })).toHaveCount(0);
    await expect(options.getByRole("link", { name: "Family Impact Overlay" })).toHaveCount(0);
    const review = group.getByRole("group", {
      name: "Show Them All and Keep Some",
      exact: true,
    });
    const overlays = options.locator("#card-overlays");
    const warning = overlays.getByRole("button", { name: "Remove Fusion", exact: true });
    const threshold = overlays.getByLabel("Fusion threshold");
    const master = group.getByRole("switch", {
      name: "Enable Fusion",
      exact: true,
    });
    await expect(master).toBeChecked();
    await expect(group.getByText("Show Price Warning", { exact: true })).toHaveCount(0);
    await expect(warning).toBeVisible();
    await expect(threshold).toHaveValue("200");
    await expect(review.getByRole("switch")).toHaveCount(2);
    for (const input of await review.getByRole("switch").all()) await expect(input).toBeChecked();
    const exceptions = review.getByRole("checkbox", {
      name: "Disable when popped out",
      exact: true,
    });
    await expect(exceptions).toHaveCount(2);
    for (const toggle of await exceptions.all()) await expect(toggle).toBeChecked();
    await exceptions.first().uncheck();
    await review.getByRole("switch").first().uncheck();
    await expect(exceptions.first()).toBeDisabled();
    await expect(exceptions.last()).toBeEnabled();
    await review.getByRole("switch").first().check();
    await exceptions.first().check();
    await expect(exceptions.first()).toBeEnabled();
    await expect(exceptions.first()).toBeChecked();
    await exceptions.last().uncheck();
    await expect(group.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
    await options.reload();
    await expect(exceptions.first()).toBeChecked();
    await expect(exceptions.last()).not.toBeChecked();
    await warning.click();
    await expect(threshold).toHaveCount(0);
    await overlays
      .getByRole("group", { name: "Warn In" })
      .getByLabel("Add location")
      .selectOption({ label: "Fusion" });
    await expect(threshold).toBeEnabled();
    await threshold.fill("12.75");
    await threshold.blur();
    await expect(overlays.getByRole("status")).toContainText("Saved.");
    await options.reload();
    await expect(threshold).toHaveValue("12.75");
    await master.uncheck();
    await expect(review.getByRole("switch").first()).toBeDisabled();
  } finally {
    await options.close();
  }
});

test("Median mode updates card and tooltip prices and the separate Sales badge fills both sell screens", async () => {
  await fx.pulsarSettings({ showSaleHistoryOverlay: true });
  const details = serviceDetails("42");
  details.sales.plain.lastSale.price = "12000000";
  // This target is an ordinary copy. Its last sale must also be ordinary.
  const fixture = await mockServiceCard(
    fx.worker,
    parseServicesCard(
      {
        ...details,
        sales: {
          ...details.sales,
          shiny: { ...details.sales.plain, last30Days: { count: 3, median: "17500000" } },
        },
      },
      "42",
    ),
  );
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
    const overlays = options.locator("#card-overlays");
    const modes = overlays.getByRole("group", { name: "Card overlay price" });
    const lastSaleMode = modes.getByRole("radio", { name: "Last Sale" });
    const medianMode = modes.getByRole("radio", { name: "Median" });
    await expect(lastSaleMode).toBeChecked();
    await expect(medianMode).not.toBeChecked();
    await lastSaleMode.press("ArrowRight");
    await expect(medianMode).toBeChecked();
    await lastSaleMode.click();
    await expect(overlays.locator(":scope > .settings-status")).toHaveText("Saved.");
    await expect(lastSaleMode).toBeChecked();
    await fx.page.goto("https://kosmora.io/collection");
    const badge = fx.page.locator("[data-kosmore-card-overlays] .sale");
    await expect(badge.locator(".badge-price")).toHaveText("$12");
    await expect(badge.locator(".number-one")).toHaveCount(0);
    await fx.page.locator(".kc-article").hover();
    const heading = fx.page.locator("#kosmore-root .last-sold");
    await expect(heading).toContainText("Last Sale: $12.00");
    await medianMode.click();
    await medianMode.click();
    await expect(medianMode).toBeChecked();
    await expect(lastSaleMode).not.toBeChecked();
    await expect(badge.locator(".badge-price")).toHaveText("$6.5");
    await expect(badge.locator(".number-one")).toHaveCount(0);
    await expect(heading).toHaveText("Median: $6.50");
    await options.reload();
    await expect(medianMode).toBeChecked();

    const sales = options.locator("#sales-overlay");
    const showMedian = sales.getByLabel("Show Median price", { exact: true });
    const adjustment = sales.getByLabel("Median price adjustment", { exact: true });
    await expect(showMedian).not.toBeChecked();
    await expect(adjustment).toBeDisabled();
    await fx.page.goto(`https://kosmora.io/market/sell?subject=42&instance=${COPY_A}`);
    const last = fx.page.getByRole("button", { name: /^Last Sale: \$12/ });
    await expect(last).toBeEnabled();
    const median = fx.page.getByRole("button", { name: /^Median:/ });
    await expect(median).toHaveCount(0);
    await showMedian.check();
    await adjustment.fill("-0.5");
    await adjustment.press("Enter");
    await expect(sales.locator(":scope > .settings-status")).toHaveText("Saved.");
    await expect(last).toBeEnabled();
    await median.click();
    await expect(fx.page.getByTestId("sell-start")).toHaveValue("6");
    await sales.getByLabel("Show Last Sale price", { exact: true }).uncheck();
    await sales.getByLabel("Show Lowest Listed price", { exact: true }).uncheck();
    await expect(sales.locator(":scope > .settings-status")).toHaveText("Saved.");
    await fx.page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
    await median.click();
    await expect(fx.page.locator(".bsell-row input").first()).toHaveValue("17");
    await expect(fx.page.locator(".bsell-row input").nth(1)).toHaveValue("12.00");
  } finally {
    await options.close();
    await fixture.evaluate((remove) => remove());
  }
});

test("Fusion What Goes temporarily closes pinned tooltips in only the review tab", async () => {
  await fx.pulsarSettings({
    popupHeight: 480,
    showFriendInterestOverlay: true,
    cardOverlaysEnabled: true,
  });
  const other = await fx.context.newPage();
  const path = "https://kosmora.io/fusion?test=what-goes";
  const pin = { pinned: true, position: { left: 36, top: 78 } };
  const friendPin = { pinned: true, position: { left: 520, top: 50 } };
  await fx.page.route(path, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<main>${face()}</main><dialog aria-label="What Goes"><ul data-testid="mf-list"><li>${face()}</li></ul></dialog>`,
    }),
  );
  try {
    await fx.worker.evaluate(async (pin) => {
      await chrome.storage.local.set({ "kosmore.popupPin": pin });
    }, pin);
    await other.goto("https://kosmora.io/collection");
    await fx.page.goto(path);
    await fx.worker.evaluate(
      async ({ path, friendPin }) => {
        const [tab] = await chrome.tabs.query({ url: path });
        await chrome.storage.session.set({ [`kosmore.friendPopup.${tab.id}`]: friendPin });
      },
      { path, friendPin },
    );
    await fx.page.reload();
    const popup = fx.page.locator("#kosmore-root");
    const friend = fx.page.locator("#kosmore-friend-tooltip");
    const otherPopup = other.locator("#kosmore-root");
    await expect(popup).toHaveAttribute("data-pinned", "");
    await expect(friend).toHaveAttribute("data-pinned", "");
    await expect(otherPopup).toHaveAttribute("data-pinned", "");
    await expect
      .poll(() => friend.boundingBox())
      .toMatchObject({ x: friendPin.position.left, y: friendPin.position.top });
    const bounds = await popup.boundingBox(),
      friendBounds = await friend.boundingBox();
    const otherHost = await otherPopup.elementHandle();
    await fx.page.locator("main .kc-article").hover({ position: { x: 5, y: 5 } });
    await expect(popup).toHaveAccessibleName(/Northern Lights/);
    const open = () =>
      fx.page
        .locator("dialog[aria-label='What Goes']")
        .evaluate((el: HTMLDialogElement) => el.showModal());
    const close = () =>
      fx.page
        .locator("dialog[aria-label='What Goes']")
        .evaluate((el: HTMLDialogElement) => el.close());
    for (const [overlay, outside] of [
      [true, false],
      [false, true],
      [true, true],
    ]) {
      await fx.pulsarSettings({
        fusionReviewOverlayButton: overlay,
        fusionReviewOutsideClickOnly: outside,
      });
      await open();
      await expect(popup).toHaveCount(0);
      await expect(friend).toHaveCount(0);
      await expect(otherPopup).toHaveAttribute("data-pinned", "");
      expect(await otherPopup.evaluate((el, original) => el === original, otherHost)).toBe(true);
      if (overlay) {
        await fx.page
          .getByRole("button", { name: "Open card tooltip for Northern Lights" })
          .click();
        await expect(popup).toBeVisible();
        await expect(popup).not.toHaveAttribute("data-pinned", "");
      }
      await close();
      await expect(popup).toHaveAttribute("data-pinned", "");
      await expect(popup).toHaveAccessibleName(/Northern Lights/);
      await expect(friend).toHaveAttribute("data-pinned", "");
      expect(await popup.boundingBox()).toEqual(bounds);
      await expect.poll(() => friend.boundingBox()).toEqual(friendBounds);
    }
    await fx.pulsarSettings({
      fusionReviewOverlayButton: false,
      fusionReviewOutsideClickOnly: false,
    });
    await open();
    await expect(fx.page.locator("dialog[open] #kosmore-root")).toHaveAttribute("data-pinned", "");
    await fx.pulsarSettings({ fusionReviewOverlayButton: true });
    await expect(popup).toHaveCount(0);
    await fx.page.evaluate(() => history.pushState({}, "", "/collection"));
    await expect(popup).toHaveAttribute("data-pinned", "");
    expect(await popup.boundingBox()).toEqual(bounds);
    expect(
      await fx.worker.evaluate(
        async () => (await chrome.storage.local.get("kosmore.popupPin"))["kosmore.popupPin"],
      ),
    ).toEqual(pin);
    await fx.page.goto(path);
    await popup.getByRole("button", { name: "Unpin popup", exact: true }).click();
    await fx.page.locator("main .kc-article").hover({ position: { x: 5, y: 5 } });
    await expect(popup).toHaveAccessibleName(/Northern Lights/);
    await open();
    await expect(popup).toHaveCount(0);
    await fx.page.mouse.move(1, 1);
    await close();
    await expect(friend).toHaveAttribute("data-pinned", "");
    await expect(popup).toHaveCount(0);
  } finally {
    await other.close();
    await fx.page.unroute(path);
    await fx.worker.evaluate(() => chrome.storage.local.remove("kosmore.popupPin"));
  }
});

for (const [section, name, path] of [
  ["collection", "Collection", "/collection"],
  ["albums", "Albums", "/albums/fixture"],
  ["pack", "Pack Openings", "/packs/open"],
] as const) {
  test(`${name} price warning can exclude Mythic cards`, async () => {
    const details = serviceDetails("42");
    details.sales.plain.lastSale.price = "200000001";
    const service = await mockServiceCard(fx.worker, parseServicesCard(details, "42"));
    const options = await fx.context.newPage();
    const url = `https://kosmora.io${path}?omitMythic=1`;
    const mythic = face("42", "Northern Lights", "kc-mythic").replace(", Rare", ", Mythic");
    const html =
      section === "pack"
        ? `<div class="ko-summary"><ul class="ko-grid"><li>${mythic}</li></ul></div>`
        : mythic;
    await fx.page.route(url, (route) => route.fulfill({ contentType: "text/html", body: html }));
    try {
      await options.goto(`chrome-extension://${fx.extensionId}/options.html#card-overlays`);
      const panel = options.locator("#card-overlays");
      const omit = panel
        .getByRole("group", { name: `${name} price warning`, exact: true })
        .getByLabel("Exclude Mythics");
      await panel
        .getByRole("group", { name: "Warn In" })
        .getByLabel("Add location")
        .selectOption({ label: name });
      await expect(omit).not.toBeChecked();
      await expect(panel.locator(":scope > .settings-status")).toHaveText("Saved.");
      await fx.page.goto(url);
      const card = fx.page.locator(".kc-article");
      const warning = `data-kosmore-${section}-price-warning`;
      await expect(card).toHaveAttribute(warning, "");
      await omit.check();
      await expect(card).not.toHaveAttribute(warning);
      await options.reload();
      await expect(omit).toBeChecked();
      await expect(
        panel.getByLabel("Exclude Mythics", { exact: true }).and(panel.locator(":checked")),
      ).toHaveCount(1);
      await card.locator(".kc").evaluate((face) => face.classList.remove("kc-mythic"));
      await expect(card).not.toHaveAttribute(warning);
      await card.evaluate((node) => node.setAttribute("aria-label", "Northern Lights, Legendary"));
      await expect(card).toHaveAttribute(warning, "");
    } finally {
      await fx.page.unroute(url);
      await service.evaluate((remove) => remove());
      await options.close();
    }
  });
}

test("custom highlights use the selected policy on collection, albums and pack recaps", async () => {
  const options = await fx.context.newPage();
  const album = "https://kosmora.io/albums/highlight-fixture";
  const albumIndex = "https://kosmora.io/albums";
  const pack = "https://kosmora.io/packs/open?highlight-fixture=1";
  await fx.page.route(album, (route) => route.fulfill({ contentType: "text/html", body: face() }));
  await fx.page.route(albumIndex, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<div class="album-fan" aria-hidden="true">' + face() + "</div>",
    }),
  );
  const summary = fx
    .fixture("summary")
    .replace(
      face(),
      '<div class="ko-new-box ko-new-on">' +
        face() +
        '</div><span class="ko-new-caption">New For You</span>',
    )
    .replace("</main>", face() + "</main>");
  await fx.page.route(pack, (route) => route.fulfill({ contentType: "text/html", body: summary }));
  const service = await mockServiceCard(fx.worker, parseServicesCard(serviceDetails("42"), "42"));
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#card-overlays`);
    const group = options.locator("#card-overlays");
    await group.getByLabel("Show Custom Highlights", { exact: true }).check();
    const originalViewport = options.viewportSize()!;
    const locations = group.getByRole("group", { name: "Highlight In", exact: true });
    for (const label of [
      "Collection",
      "Albums",
      "Pack Openings",
      "Pack History",
      "Market",
      "Fusion Preview",
      "Fusion Results",
    ])
      await locations.getByLabel("Add location").selectOption({ label });
    await expect(locations.getByLabel("Add location")).toBeDisabled();
    const policies = group.getByRole("group", { name: "Highlight Policies", exact: true });
    await expect(policies).toHaveCSS(
      "margin-block-start",
      await options
        .locator("#sales-overlay .pricing-list")
        .evaluate((el) => getComputedStyle(el).marginBlockStart),
    );
    for (const width of [1280, 390]) {
      await options.setViewportSize({ width, height: originalViewport.height });
      const boxes = await locations
        .getByRole("combobox", { name: / policy$/ })
        .evaluateAll((selects) =>
          selects.map((select) => {
            const label = select.parentElement!.querySelector("strong")!;
            const text = document.createRange();
            text.selectNodeContents(label);
            const box = select.getBoundingClientRect();
            return {
              x: box.x,
              width: box.width,
              right: box.right,
              lines: text.getClientRects().length,
              labelRight: text.getBoundingClientRect().right,
            };
          }),
        );
      expect(boxes).toHaveLength(7);
      for (const box of boxes) {
        if (width > 600) {
          expect(box.lines).toBe(1);
          expect(box.labelRight).toBeLessThan(box.x);
        }
        expect(box.x).toBeCloseTo(boxes[0].x, 0);
        expect(box.width).toBeCloseTo(boxes[0].width, 0);
        expect(box.width).toBeGreaterThan(60);
        expect(box.right).toBeLessThanOrEqual(width);
      }
    }
    await options.setViewportSize(originalViewport);
    const marketPolicy = locations.getByLabel("Market policy");
    const historyPolicy = locations.getByLabel("Pack History policy");
    await marketPolicy.selectOption({ label: "Example Policy" });
    await expect(historyPolicy).toHaveValue("");
    await locations.getByRole("button", { name: "Remove Market" }).click();
    await expect(group.locator(":scope > .settings-status")).toHaveText("Saved.");
    await options.reload();
    await locations.getByLabel("Add location").selectOption({ label: "Market" });
    await expect(marketPolicy).toHaveValue("kosmore-highlight-example");
    await expect(historyPolicy).toHaveValue("");
    for (const location of ["Fusion Preview", "Fusion Results", "Pack History", "Market"])
      await locations.getByRole("button", { name: "Remove " + location }).click();
    await expect(group.locator(":scope > .settings-status")).toHaveText("Saved.");
    await group.getByRole("button", { name: "Edit Example Policy" }).click();
    const editor = options.locator(".pricing-policy-page");
    const color = editor.getByLabel("Default Highlight Color", { exact: true });
    const swatch = editor.locator(".highlight-color-controls .highlight-color-swatch");
    const viewport = options.viewportSize()!;
    for (const width of [1280, 390]) {
      await options.setViewportSize({ width, height: viewport.height });
      const input = (await color.boundingBox())!;
      const preview = (await swatch.boundingBox())!;
      const toggle = (await editor
        .getByRole("switch", { name: "Default", exact: true })
        .boundingBox())!;
      const enabled = (await editor
        .getByRole("switch", { name: "Enabled", exact: true })
        .boundingBox())!;
      const name = (await editor.getByLabel("Policy name", { exact: true }).boundingBox())!;
      expect(input.x).toBeCloseTo(name.x, 0);
      expect(input.width).toBeLessThan(125);
      expect(preview.x - input.x - input.width).toBeCloseTo(4, 0);
      expect(input.y + input.height / 2).toBeCloseTo(toggle.y + toggle.height / 2, 0);
      expect(input.y + input.height / 2).toBeCloseTo(preview.y + preview.height / 2, 0);
      expect(toggle.x).toBeCloseTo(enabled.x, 0);
    }
    await options.setViewportSize(viewport);
    await color.fill("");
    await expect(color).toHaveValue("#");
    await color.press("Backspace");
    await expect(color).toHaveValue("#");
    await color.pressSequentially("a1zB");
    await expect(color).toHaveValue("#a1B");
    await expect(swatch).toHaveCSS("background-color", "rgb(170, 17, 187)");
    await color.fill("#123456789");
    await expect(color).toHaveValue("#12345678");
    await color.fill("12345");
    await expect(color).toHaveJSProperty("validationMessage", "Enter a valid hex color.");
    await color.fill("123ABC");
    await expect(color).toHaveValue("#123ABC");
    await expect(
      editor.getByRole("list", { name: "Rules" }).getByRole("img", { name: "Stop Processing" }),
    ).toBeVisible();
    await editor.getByRole("button", { name: "Edit Shiny cards" }).click();
    const rule = options.getByRole("dialog", { name: "Edit Rule" });
    await rule.getByText("+ Variable", { exact: true }).click();
    await rule.getByRole("button", { name: "Set HighlightColor", exact: true }).click();
    const hex = rule.getByRole("textbox", { name: "Hex color", exact: true });
    await hex.fill("purple");
    await expect(hex).toHaveJSProperty("validationMessage", "Enter a valid hex color.");
    await hex.fill("#C0F");
    await expect(hex).toHaveJSProperty("validationMessage", "");
    await rule.getByRole("tab", { name: "Expression Editor" }).click();
    await rule
      .getByLabel("Rule script", { exact: true })
      .fill("if (Card.IsShiny) { HighlightColor = Red(); }\nreturn true;");
    await rule.getByRole("button", { name: "Save", exact: true }).click();
    await editor.getByRole("tab", { name: "Test", exact: true }).click();
    await fx.seedPolicyTestCard(options);
    const picker = editor.getByRole("combobox", { name: "Test card" });
    await picker.fill("archived neb");
    await editor.getByRole("option", { name: /Archived Nebula/ }).click();
    await editor.getByRole("button", { name: "Run", exact: true }).click();
    const result = editor.getByRole("status").locator(".test-highlight-result");
    await expect(result.getByText("Apply Highlight", { exact: true })).toBeVisible();
    await expect(result.locator(".test-color-preview")).toHaveText("#123ABC");
    await expect(result.locator(".highlight-color-swatch")).toHaveCSS(
      "background-color",
      "rgb(18, 58, 188)",
    );
    await expect(
      editor.locator(".test-rule").getByRole("img", { name: "Stop Processing" }),
    ).toBeVisible();
    await editor.getByLabel("Test finish").selectOption("veil");
    await editor.getByRole("button", { name: "Run", exact: true }).click();
    await expect(result.locator(".test-color-preview")).toHaveText("#FF0000");
    await expect(result.locator(".highlight-color-swatch")).toHaveCSS(
      "background-color",
      "rgb(255, 0, 0)",
    );
    const previewBeforeHex = await result.locator(".test-color-preview").evaluate((node) => {
      const range = document.createRange();
      range.selectNodeContents(node.lastChild!);
      return (
        node.firstElementChild!.getBoundingClientRect().right <= range.getBoundingClientRect().left
      );
    });
    expect(previewBeforeHex).toBe(true);
    await editor.getByRole("button", { name: "Save", exact: true }).click();
    await expect(group.getByLabel("Collection policy", { exact: true })).toHaveValue("");
    await fx.pulsarSettings({ collectionShowPriceWarning: true, collectionWarningThreshold: 0 });
    await fx.page.goto("https://kosmora.io/collection");
    const card = fx.page.locator(".kc-article").first();
    await expect(card).toHaveAttribute("data-kosmore-collection-price-warning", "");
    await expect(card).toHaveCSS("outline-color", "rgb(18, 58, 188)");
    await card.locator(".kc").evaluate((node) => node.classList.add("kc-veil"));
    await expect(card).toHaveCSS("outline-color", "rgb(255, 0, 0)");
    await fx.pulsarSettings({ collectionShowHighlights: false });
    await card.locator(".kc").evaluate((node) => node.classList.remove("kc-veil"));
    await expect(card).toHaveCSS("outline-color", "rgb(255, 69, 79)");
    await fx.pulsarSettings({ showPriceWarning: false });
    await fx.page.goto(album);
    await expect(fx.page.locator(".kc-article")).toHaveCSS("outline-color", "rgb(18, 58, 188)");
    await fx.page.goto(albumIndex);
    await expect(fx.page.locator(".album-fan .kc-article")).toHaveCSS(
      "outline-color",
      "rgb(18, 58, 188)",
    );
    await fx.page.goto(pack);
    await expect(fx.page.locator(".ko-grid [data-kosmore-custom-highlight]")).toHaveCount(6);
    await expect(fx.page.locator(".ko-new-caption")).toHaveCSS("color", "rgb(18, 58, 188)");
    expect(
      await fx.page
        .locator(".ko-new-box")
        .evaluate((frame) => getComputedStyle(frame, "::after").borderTopColor),
    ).toBe("rgb(18, 58, 188)");
    await expect(fx.page.locator("main > .kc-article")).not.toHaveAttribute(
      "data-kosmore-custom-highlight",
    );
    await fx.pulsarSettings({
      showPriceWarning: true,
      packShowPriceWarning: true,
      packWarningThreshold: 0,
      highlightPolicies: [
        {
          id: "decline",
          name: "Decline",
          isDefault: true,
          defaultColor: "#123ABC",
          rules: [
            {
              id: "false",
              name: "False",
              enabled: true,
              expression: { version: 1, source: "return false;" },
            },
          ],
        },
      ],
    });
    const warned = fx.page.locator(".ko-grid [data-kosmore-pack-price-warning]").first();
    await expect(warned).toHaveCSS("outline-color", "rgb(255, 69, 79)");
    await expect(warned).not.toHaveAttribute("data-kosmore-custom-highlight");
    await fx.pulsarSettings({ showCustomHighlights: false });
    await expect(fx.page.locator("[data-kosmore-custom-highlight]")).toHaveCount(0);
  } finally {
    await service.evaluate((remove) => remove());
    await fx.page.unroute(album);
    await fx.page.unroute(albumIndex);
    await fx.page.unroute(pack);
    await options.close();
  }
});

test("Fusion Preview and Fusion Results save and apply independent highlight policies", async () => {
  const url = "https://kosmora.io/fusion?highlight-fixture=1";
  const card = face();
  const body = `<style>main{display:grid;grid-template-columns:repeat(4,1fr)}.kc-img{width:40px;height:60px}</style>
    <main><div class="fu-slots">${card}</div><div class="mf-peek">${card}</div>
    <ul data-testid="mf-list"><li>${card}</li></ul><div class="fu-result">${card}</div>
    <div class="fh-grid">${card}</div><div class="mf-scene">${card}</div>${card}</main>`;
  await fx.page.route(url, (route) => route.fulfill({ contentType: "text/html", body }));
  const options = await fx.context.newPage();
  try {
    const policy = (id: string, defaultColor: string) => ({
      id,
      name: id,
      defaultColor,
      isDefault: id === "Red",
      rules: [
        {
          id: "match",
          name: "Match",
          enabled: true,
          expression: { version: 1, source: "return true;" },
        },
      ],
    });
    await fx.pulsarSettings({
      showCustomHighlights: true,
      showPriceWarning: false,
      showQuestOverlay: false,
      showSaleHistoryOverlay: false,
      showOnSaleOverlay: false,
      showActiveAuctionsOverlay: false,
      showFriendInterestOverlay: false,
      highlightPolicies: [policy("Red", "#FF0000"), policy("Blue", "#0000FF")],
    });
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#card-overlays`);
    const group = options.locator("#card-overlays");
    const preview = group.getByLabel("Fusion Preview policy", { exact: true });
    const results = group.getByLabel("Fusion Results policy", { exact: true });
    await expect(preview).toHaveCount(0);
    await expect(results).toHaveCount(0);
    await group
      .getByRole("group", { name: "Highlight In" })
      .getByLabel("Add location")
      .selectOption({ label: "Fusion Preview" });
    await group
      .getByRole("group", { name: "Highlight In" })
      .getByLabel("Add location")
      .selectOption({ label: "Fusion Results" });
    await preview.selectOption("Red");
    await results.selectOption("Blue");
    await expect(group.locator(":scope > .settings-status")).toHaveText("Saved.");
    await fx.page.goto(url);
    const glow = "[data-kosmore-custom-highlight]";
    for (const selector of [".fu-slots", ".mf-peek", '[data-testid="mf-list"]'])
      await expect(fx.page.locator(selector).locator(glow)).toHaveCSS(
        "outline-color",
        "rgb(255, 0, 0)",
      );
    for (const selector of [".fu-result", ".fh-grid"])
      await expect(fx.page.locator(selector).locator(glow)).toHaveCSS(
        "outline-color",
        "rgb(0, 0, 255)",
      );
    await expect(fx.page.locator(glow)).toHaveCount(5);
    await fx.page
      .locator(".mf-peek .kc-article")
      .evaluate((root) => document.querySelector(".fh-grid")!.append(root));
    await expect(fx.page.locator(".fh-grid .kc-article").nth(1)).toHaveCSS(
      "outline-color",
      "rgb(0, 0, 255)",
    );
    await fx.pulsarSettings({ fusionPreviewShowHighlights: false });
    await expect(fx.page.locator(glow)).toHaveCount(3);
    await options.reload();
    await expect(preview).toHaveCount(0);
    await group
      .getByRole("group", { name: "Highlight In" })
      .getByLabel("Add location")
      .selectOption({ label: "Fusion Preview" });
    await expect(preview).toHaveValue("Red");
    await expect(results).toHaveValue("Blue");
    await fx.pulsarSettings({ fusionSettingsEnabled: false });
    await expect(fx.page.locator(glow)).toHaveCount(0);
  } finally {
    await options.close();
    await fx.page.unroute(url);
  }
});

test("the highlight tester compares the retained Squirtle sale and listing for the selected finish", async () => {
  await fx.pulsarSettings({
    showCustomHighlights: true,
    highlightPolicies: [
      {
        id: "threshold",
        name: "Threshold",
        isDefault: true,
        defaultColor: "#AABBCC",
        rules: [
          {
            id: "prices",
            name: "Prices",
            enabled: true,
            stopProcessing: true,
            expression: {
              version: 1,
              source: "if (Card.LowestListed >= Card.LastSale) { return true; } return false;",
            },
          },
        ],
      },
    ],
  });
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#card-overlays`);
    await options.getByRole("button", { name: "Edit Threshold", exact: true }).click();
    const editor = options.locator(".pricing-policy-page");
    await editor.getByRole("tab", { name: "Test", exact: true }).click();
    const card = { ...parseServicesCard(serviceDetails("159575"), "159575"), name: "Squirtle" };
    card.markets.plain.lastSale!.price = "696690000";
    card.markets.plain.daily![0].median = "1200000000";
    card.auctions[0].price = "969690000";
    await fx.seedPolicyTestCard(options, card);
    await editor.getByRole("combobox", { name: "Test card" }).fill("Squirtle");
    await editor.getByRole("option", { name: /Squirtle/ }).click();
    await editor.getByRole("button", { name: "Run", exact: true }).click();
    await expect(editor.locator(".decision-result")).toHaveText("True");
    await expect(editor.locator(".decision-value")).toHaveText([
      "LowestListed = 969.69",
      "LastSale = 696.69",
    ]);
    await editor.getByText("Card values and overrides", { exact: true }).click();
    await editor.getByLabel("Override Card.Finish", { exact: true }).check();
    await editor.getByLabel("Card.Finish", { exact: true }).fill("Shiny");
    await expect(editor.getByLabel("Card.LowestListed", { exact: true })).toHaveValue("");
    await expect(editor.getByLabel("Card.HasActiveListings", { exact: true })).toHaveValue("false");
  } finally {
    await options.close();
  }
});

test("ordinary Shiny, original Shiny #1 and Full Art serial 1 share a subject without sharing prices", async () => {
  await fx.pulsarSettings({
    showSaleHistoryOverlay: true,
    showActiveAuctionsOverlay: true,
    showLowestListingPriceOverlay: true,
  });
  const details = serviceDetails("42");
  const date = (daysAgo: number) => new Date(Date.now() - daysAgo * 86400000).toISOString();
  const day = (price: string, daysAgo: number) => ({
    day: date(daysAgo).slice(0, 10),
    count: 1,
    low: price,
    median: price,
    high: price,
  });
  const sale = (amount: string, daysAgo: number, numberOne = false) => ({
    last30Days: { count: 1, median: amount },
    low: amount,
    high: amount,
    lastSale: { at: date(daysAgo), price: amount, numberOne },
  });
  const auction = (finish: string, price: string, numberOne = false) => ({
    ...details.auctions[0],
    finish,
    price,
    numberOne,
  });
  const card = parseServicesCard(
    {
      ...details,
      sales: {
        ...details.sales,
        plain: sale("6000000", 25),
        shiny: sale("12000000", 9),
        numberOne: {
          ...sale("95000000", 0, true),
          last30Days: { count: 2, median: "90000000" },
          low: "85000000",
          high: "95000000",
        },
        fullart: sale("22000000", 6),
      },
      history: {
        plain: [day("6000000", 25)],
        shiny: [day("12000000", 9)],
        fullart: [day("22000000", 6)],
        numberOne: [day("85000000", 19), day("95000000", 0)],
      },
      auctions: [
        auction("shiny", "14000000"),
        auction("shiny", "97000000", true),
        auction("fullart", "24000000"),
      ],
    },
    "42",
  );
  const fixture = await mockServiceCard(fx.worker, card);
  const tile = (style: string, first = false) =>
    '<a style="display:block;width:260px" href="/card/42">' +
    face("42", "Lights", style).replace(
      "<footer>",
      first ? '<footer><span class="kc-no1">#1</span>' : "<footer>",
    ) +
    "</a>";
  await fx.page.route("https://kosmora.io/collection", (route) =>
    route.fulfill({
      contentType: "text/html",
      body:
        "<style>.kc-img{width:180px;height:140px} main{display:flex;gap:10px}</style><main>" +
        tile("kc-veil") +
        tile("kc-veil", true) +
        tile("kc-fa", true) +
        "</main>",
    }),
  );
  try {
    await fx.page.goto("https://kosmora.io/collection");
    const tiles = fx.page.locator("main a");
    for (const [i, amount, listed] of [
      [0, 12, 14],
      [1, 95, 97],
      [2, 22, 24],
    ] as const) {
      const tile = tiles.nth(i);
      await expect(tile.locator(".signal-badge.sale .badge-price")).toHaveText("$" + amount);
      await expect(tile.locator(".signal-badge.auction .badge-price")).toHaveText("$" + listed);
      await expect(tile.locator(".signal-badge.sale .number-one")).toHaveCount(i === 1 ? 1 : 0);
    }
    await tiles.nth(1).hover();
    const popup = fx.page.locator("#kosmore-root");
    await expect(popup.locator("h2 .number-one")).toHaveText("#1");
    await expect(popup.locator(".last-sold")).toContainText("$95.00");
    await expect(popup.locator(".listed-for")).toContainText("$97");
    const variants = ["Standard", "#1", "Shiny", "Full art"];
    await expect(popup.locator(".legend label")).toHaveText(variants);
    await expect(popup.locator(".stats tbody tr td:first-child")).toHaveText(variants);
    await expect(popup.locator('[data-stat-id="salesCount"] strong')).toHaveText("5");
    await expect(popup.locator('[data-stat-id="maxPrice"] strong')).toHaveText("95");
    await expect(popup.locator('[data-stat-id="saleRate"] strong')).toHaveText("63% · 8");
    const points = popup.locator('circle[data-daily-point$="/numberOne"]');
    await expect(points).toHaveCount(2);
    await expect(popup.locator('tr[data-daily-row$="/numberOne"]')).toHaveCount(2);
    await expect(popup.locator(".stats td").first()).toHaveCSS("color", "rgb(238, 234, 247)");
    await popup.screenshot({ path: "test-results/screenshots/tooltip-original.png" });
    await points.first().focus();
    await fx.page.keyboard.press("Enter");
    await expect(popup.locator("tr[data-selected] .daily-variant")).toHaveText("#1");
    const first = popup.getByRole("checkbox", { name: "#1", exact: true });
    await first.uncheck();
    await expect(points).toHaveCount(0);
    await expect(popup.locator('[data-stat-id="salesCount"] strong')).toHaveText("3");
    await expect(popup.locator(".last-sold")).toContainText("$95.00");
    await first.check();
    await fx.page.keyboard.press("Escape");
    await tiles.first().hover();
    await expect(popup.locator(".last-sold")).toContainText("$12.00");
    await expect(popup.locator("h2 .number-one")).toHaveCount(0);
    await expect(points).toHaveCount(2);
    await expect(tiles.first().locator(".signal-badge.sale .badge-price")).toHaveText("$12");
    await fx.page.keyboard.press("Escape");
    await tiles.nth(1).hover();
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    const originalSize = fx.page.viewportSize()!;
    try {
      await fx.page.setViewportSize({ width: 390, height: 840 });
      await expect(points).toHaveCount(2);
      await expect(popup.locator("h2 .number-one")).toBeVisible();
      await popup.screenshot({ path: "test-results/screenshots/tooltip-original-390.png" });
    } finally {
      await fx.page.setViewportSize(originalSize);
      await fx.page.keyboard.press("Escape");
    }
  } finally {
    await fixture.evaluate((remove) => remove());
  }
});
