import { mockServiceCard } from "./service-card";
import { serviceDetails } from "../fixtures/services";
import { parseServicesCard } from "../../src/shared/services";
import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

import { auction } from "../fixtures/auctions";
import { COPY_A, OPENING, face } from "../fixtures/data";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();

test("Sell Single inherits the new-tab pin and follows a card rendered after navigation", async () => {
  await fx.worker.evaluate(() =>
    chrome.storage.local.set({ "kosmore.popupPin": { pinned: true } }),
  );
  await fx.page.goto("https://kosmora.io/market/sell?subject=42");
  const popup = fx.page.locator("#kosmore-root[data-pinned]");
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await fx.page.evaluate(() => history.pushState({}, "", "/market/sell?subject=46"));
  await expect(popup).not.toContainText("Northern Lights");
  await fx.page.locator(".deal-visual").evaluate(
    (visual, nextCard) => {
      visual.innerHTML = nextCard;
    },
    face("46", "Andromeda"),
  );
  await expect(popup.locator("h2")).toHaveText("Andromeda");
  await fx.page.locator(".sell-form").hover();
  await expect(popup.locator("h2")).toHaveText("Andromeda");
});
test("sales badges fill only their own controlled batch price fields with independent adjustments", async () => {
  await fx.marketData(true, { fullArt: true });
  await fx.page.route("**/api/auctions?**", async (route) => {
    const first = new URL(route.request().url()).searchParams.get("q") === "Northern Lights";
    await route.fulfill({
      json: {
        items: [
          auction(1, first ? "42" : "46", {
            startPrice: first ? "8000000" : "20000000",
          }),
        ],
        nextOffset: null,
      },
    });
  });
  const options = await fx.context.newPage();
  try {
    await fx.page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
    const rows = fx.page.locator(".bsell-row"),
      first = rows.nth(0),
      second = rows.nth(1);
    const lastSale = first.getByRole("button", { name: /^Last Sale: \$12/ });
    const lowest = first.getByRole("button", { name: /^Lowest Listed: \$8/ });
    await expect(lastSale).toBeEnabled();
    await expect(lowest).toBeEnabled();
    await expect(first.locator("input")).toHaveValue("12.00");
    const group = (await first.locator(".bsell-prices").boundingBox())!,
      badges = (await first.locator("[data-kosmore-sales-overlay]").boundingBox())!;
    expect(badges.y).toBeGreaterThanOrEqual(group.y + group.height);
    await lastSale.click();
    await expect(first.locator("input")).toHaveValue("12");
    await expect(second.locator("input")).toHaveValue("12.00");
    expect(
      await fx.page.evaluate(
        () =>
          (window as unknown as { priceModel: Record<string, string> }).priceModel[
            "Starting price for Northern Lights"
          ],
      ),
    ).toBe("12");
    await lowest.click();
    await expect(first.locator("input")).toHaveValue("8");
    await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
    const settings = options.locator("#sales-overlay");
    await expect(settings.getByLabel("Last Sale price adjustment", { exact: true })).toHaveValue(
      "0",
    );
    await expect(
      settings.getByLabel("Lowest Listed price adjustment", { exact: true }),
    ).toHaveValue("0");
    await settings.getByLabel("Last Sale price adjustment", { exact: true }).fill("-1");
    await settings.getByLabel("Lowest Listed price adjustment", { exact: true }).fill("2");
    await options.keyboard.press("Enter");
    await expect(settings.getByRole("status")).toContainText("Saved.");
    await first.getByRole("button", { name: /^Last Sale: \$12/ }).click();
    await expect(first.locator("input")).toHaveValue("11");
    await second.getByRole("button", { name: /^Lowest Listed: \$20/ }).click();
    await expect(second.locator("input")).toHaveValue("22");
    expect(
      await fx.page.evaluate(
        () =>
          (window as unknown as { priceModel: Record<string, string> }).priceModel[
            "Starting price for Andromeda"
          ],
      ),
    ).toBe("22");
    await expect(first.locator(".price-badge.sale")).toContainText("$12");
    await expect(second.locator(".price-badge.auction")).toContainText("$20");
    await mkdir("test-results/screenshots", { recursive: true });
    await fx.page.screenshot({
      path: "test-results/screenshots/sales-badges-batch.png",
    });
    await options.getByRole("link", { name: "Sales Overlay", exact: true }).click();
    await options.screenshot({
      path: "test-results/screenshots/sales-overlay-settings.png",
    });
    await options.setViewportSize({ width: 390, height: 900 });
    await options.getByRole("link", { name: "Sales Overlay", exact: true }).click();
    await options.screenshot({
      path: "test-results/screenshots/sales-overlay-settings-390.png",
    });
    expect(await options.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await expect(fx.page.locator("body")).not.toHaveAttribute("data-submitted", "true");
    await expect(fx.page.locator("body")).toHaveAttribute("data-copy-clicks", "0");
    expect(fx.writeRequests).toBe(0);
  } finally {
    await options.close();
    await fx.page.unroute("**/api/auctions?**");
  }
});
test("Custom Pricing can be the only system price on all sale controls", async () => {
  await fx.pulsarSettings({
    showSalesMyLastListing: false,
    showSalesLastSale: false,
    showSalesLowestListing: false,
  });
  for (const batch of [false, true]) {
    await fx.page.goto(
      "https://kosmora.io/market/sell" + (batch ? "/batch?s=42.v,46.f" : "?subject=42"),
    );
    const buttons = fx.page.getByRole("button", { name: "Custom Pricing", exact: true });
    await expect(buttons).toHaveCount(batch ? 3 : 1);
    for (const btn of await buttons.all()) {
      await expect(btn).toBeEnabled();
      await expect(
        btn.locator("..").getByRole("button", { name: "Choose pricing policy" }),
      ).toBeVisible();
      await btn.click();
    }
    const start = batch
      ? fx.page.locator(".bsell-row input").first()
      : fx.page.getByTestId("sell-start");
    await expect(start).toHaveValue("12.00");
    const btn = buttons.first();
    const star = btn.locator(".kosmore-star");
    await expect(star).toHaveCSS("animation-name", "none");
    await btn.evaluate((el) => el.setAttribute("aria-busy", "true"));
    await expect(star).toHaveCSS("animation-name", "spin");
    await fx.page.emulateMedia({ reducedMotion: "reduce" });
    await expect(star).toHaveCSS("animation-name", "none");
    await fx.page.emulateMedia({ reducedMotion: null });
    await fx.pulsarSettings({ salesCustomPricingEnabled: false });
    await expect(buttons).toHaveCount(0);
    await fx.pulsarSettings({ salesCustomPricingEnabled: true });
    await expect(buttons).toHaveCount(batch ? 3 : 1);
  }
});

test("pricing expressions agree across Test, single sell, row and Every Card", async () => {
  const base = {
    id: "base",
    name: "Base",
    enabled: true,
    expression: {
      version: 1,
      source: "if (IsNorthernLights()) { return 6000.125; } else { return 123; }",
    },
  };
  const standard = { id: "normal", name: "Standard policy", isDefault: true, rules: [base] };
  await fx.pulsarSettings({
    salesCustomPricingEnabled: true,
    salesPricingFunctions: [
      {
        name: "IsNorthernLights",
        description: "Match the test subject",
        returns: "boolean",
        source: 'return CardLabel() == "Northern Lights";',
      },
      {
        name: "CardLabel",
        description: "Current subject name",
        returns: "text",
        source: 'ClearAll(); SuccessMessage = "Priced by card name"; return Card.Name;',
      },
    ],
    salesPricingPolicies: [
      standard,
      {
        id: "alt",
        name: "Override policy",
        rules: [{ ...base, expression: { version: 1, source: "return 250000;" } }],
      },
      { id: "off", name: "Disabled policy", enabled: false, rules: [] },
    ],
  });
  await fx.page.goto("https://kosmora.io/market/sell?subject=42&instance=" + COPY_A);
  await fx.page.getByRole("button", { name: "Custom Pricing", exact: true }).click();
  await expect(fx.page.getByTestId("sell-start")).toHaveValue("6000.125");
  await expect(fx.page.locator("[data-kosmore-price-source]")).toHaveText("Priced by card name");
  await fx.verifyGameAccount(fx.page);
  await fx.page.evaluate(async () => {
    await (await fetch("/api/collection/42")).json();
  });
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#sales-overlay`);
    const badges = options.locator("#sales-overlay .pricing-list .album-count");
    const disabledBadge = badges.filter({ hasText: "Disabled" });
    await expect(disabledBadge).toHaveCSS("color", "rgb(255, 156, 156)");
    await expect(badges.filter({ hasText: "Default" })).not.toHaveCSS(
      "color",
      "rgb(255, 156, 156)",
    );
    await options.getByRole("button", { name: "Edit Standard policy" }).click();
    const editor = options.locator(".pricing-policy-page");
    await editor.getByRole("button", { name: "Edit Base" }).click();
    const rule = options.getByRole("dialog", { name: "Edit Rule" });
    await rule.getByRole("tab", { name: "Expression Editor" }).click();
    const script = rule.getByLabel("Rule script");
    expect((await script.boundingBox())!.height).toBeGreaterThan(330);
    const original = await script.inputValue();
    await script.focus();
    await script.press("Control+a");
    await script.press("Tab");
    await expect(script).toHaveValue("    " + original);
    await script.press("Shift+Tab");
    await expect(script).toHaveValue(original);
    await script.press("Home");
    await script.press("Tab");
    await expect(script).toHaveValue("    " + original);
    await script.press("Escape");
    await script.press("Tab");
    await expect(script).not.toBeFocused();
    const multiline = "if (Card.IsShiny) {\n  return 10;\n}";
    await script.fill(multiline);
    await script.press("Control+a");
    await script.press("Tab");
    await expect(script).toHaveValue("    if (Card.IsShiny) {\n      return 10;\n    }");
    await script.press("Shift+Tab");
    await expect(script).toHaveValue(multiline);
    await script.fill(original);
    await rule.getByLabel("Rule script").fill("if (Card.");
    await expect(rule.getByRole("listbox")).toContainText("Card.IsShiny");
    await script.press("Tab");
    await expect(script).toHaveValue("if (Card.Id");
    await script.fill("if (Card.");
    await rule.getByRole("tab", { name: "Expression Builder" }).click();
    await rule.getByRole("button", { name: "Discard invalid script changes" }).click();
    await expect(rule.getByRole("combobox")).toHaveCount(0);
    await rule.getByRole("button", { name: "Edit return value" }).first().click();
    await expect(rule.getByRole("textbox", { name: "Number value" }).first()).toHaveValue(
      "6000.125",
    );
    await rule.getByRole("button", { name: "Edit condition" }).first().click();
    await expect(rule.locator(".expr-edit-panel")).toHaveCount(1);
    await expect(rule.getByRole("textbox", { name: "Number value" })).toHaveCount(0);
    await rule.getByRole("button", { name: "Save", exact: true }).click();
    let requests = 0;
    const count = (request: import("@playwright/test").Request) => {
      if (/^https?:/.test(request.url())) requests++;
    };
    options.on("request", count);
    await editor.getByRole("tab", { name: "Test", exact: true }).click();
    const picker = editor.getByRole("combobox", { name: "Test card" });
    await fx.seedPolicyTestCard(options);
    await picker.fill("archived neb");
    await expect(editor.getByRole("option", { name: /Archived Nebula/ })).toBeVisible();
    await picker.press("ArrowDown");
    await picker.press("Enter");
    const inspector = editor.getByText("Card values and overrides", { exact: true });
    const overrideNumberOne = editor.getByRole("checkbox", {
      name: "Override Card.IsNumberOne",
      exact: true,
    });
    const numberOne = editor.getByRole("combobox", { name: "Card.IsNumberOne", exact: true });
    const run = editor.getByRole("button", { name: "Run", exact: true });
    await inspector.click();
    const interest = editor.getByRole("textbox", { name: "Card.Interest", exact: true });
    await editor.getByRole("checkbox", { name: "Override Card.Interest", exact: true }).check();
    await interest.fill("4");
    await expect(
      editor.getByRole("combobox", { name: "Card.HasInterest", exact: true }),
    ).toHaveValue("true");
    await interest.fill("0");
    await expect(
      editor.getByRole("combobox", { name: "Card.HasInterest", exact: true }),
    ).toHaveValue("false");
    await expect(overrideNumberOne).not.toBeChecked();
    await expect(numberOne).toHaveValue("");
    await overrideNumberOne.check();
    await numberOne.selectOption("false");
    await run.click();
    await expect(editor.locator(".result-price")).toHaveText("Final price123 Kosmo");
    await numberOne.selectOption("true");
    await run.click();
    await expect(editor.locator(".result-price")).toHaveText("Final price5,000 Kosmo");
    await overrideNumberOne.uncheck();
    await expect(numberOne).toBeDisabled();
    await expect(numberOne).toHaveValue("");
    await overrideNumberOne.check();
    await numberOne.selectOption("true");
    await editor.getByRole("button", { name: "Reset overrides" }).click();
    await expect(overrideNumberOne).not.toBeChecked();
    await expect(numberOne).toHaveValue("");
    await inspector.click();
    await editor.getByLabel("Test finish").selectOption("fullart");
    await editor.getByRole("button", { name: "Run", exact: true }).click();
    await expect(editor.locator(".result-price")).toHaveText("Final price100,000 Kosmo");
    await expect(editor.locator(".decision-result")).toHaveText("False");
    await expect(editor.locator(".decision-branch")).toHaveText(["If", "Else"]);
    await picker.fill("northern");
    await editor.getByRole("option").filter({ hasText: COPY_A }).click();
    await editor.getByRole("button", { name: "Run", exact: true }).click();
    await expect(editor.locator(".result-price")).toHaveText("Final price6,000.125 Kosmo");
    await expect(editor.locator(".policy-result")).toContainText(
      "Listing successPriced by card name",
    );
    const assigned = editor
      .locator(".decision-list li")
      .filter({ has: editor.page().locator("code", { hasText: /^SuccessMessage =/ }) });
    await expect(assigned.locator(".changed")).toHaveText('SuccessMessage"Priced by card name"');
    await expect(editor.locator(".rule-outcome .trace-variables dd")).toHaveText([
      "6000.125",
      "null",
      '"Priced by card name"',
    ]);
    await editor.getByText("Card values and overrides", { exact: true }).click();
    await expect(overrideNumberOne).not.toBeChecked();
    await expect(numberOne).toHaveValue("");
    await editor.getByRole("checkbox", { name: "Override Card.IsFullArt", exact: true }).check();
    await editor
      .getByRole("combobox", { name: "Card.IsFullArt", exact: true })
      .selectOption("true");
    await editor.getByRole("button", { name: "Run", exact: true }).click();
    await expect(editor.getByRole("status")).toContainText("Full art · 100,000 Kosmo");
    await editor.getByText("Card values and overrides", { exact: true }).click();
    expect(requests).toBe(0);
  } finally {
    await options.close();
  }
  await fx.page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
  const rows = fx.page.locator(".bsell-row"),
    first = rows.first(),
    panel = fx.page.locator("[data-kosmore-batch-prices]");
  await first.getByRole("button", { name: "Custom Pricing", exact: true }).click();
  await expect(first.locator("input")).toHaveValue("6000.125");
  await panel.getByRole("button", { name: "Choose pricing policy" }).click();
  const appendExample = process.env.KOSMORE_EXAMPLE_POLICY_MODE === "always";
  await expect(panel.getByRole("menuitem")).toHaveCount(appendExample ? 3 : 2);
  await expect(panel.getByRole("menuitem", { name: "Example Policy" })).toHaveCount(
    appendExample ? 1 : 0,
  );
  await panel.getByRole("menuitem", { name: "Override policy" }).press("Enter");
  await expect(rows.last().locator("input")).toHaveValue("250000");
  await panel.getByRole("button", { name: "Custom Pricing", exact: true }).click();
  await expect(first.locator("input")).toHaveValue("6000.125");
  await expect(rows.last().locator("input")).toHaveValue("100000");
  await expect(rows.locator("[data-kosmore-price-source]")).toHaveText([
    "Priced by card name",
    "Priced by card name",
  ]);
  await fx.pulsarSettings({
    cardOverlaysEnabled: true,
    showCustomHighlights: true,
    packShowHighlights: true,
    highlightPolicies: [
      {
        id: "name-check",
        name: "Name check",
        isDefault: true,
        defaultColor: "#123ABC",
        rules: [
          {
            id: "match",
            name: "Match",
            enabled: true,
            expression: { version: 1, source: 'return Card.Name == "Northern Lights";' },
          },
        ],
      },
    ],
  });
  await fx.page.goto("https://kosmora.io/packs/open?recap=1&id=" + OPENING);
  await expect(fx.page.locator("[data-kosmore-custom-highlight]")).toHaveCount(2);
});

test("rule failure reasons preserve listing prices and stay local to their batch row", async () => {
  const reason = "No price for this copy";
  const source =
    'if (Card.Name == "Northern Lights") { SuccessMessage = "Price found"; return Percentage(120, 2); } FailureMessage = "No price for this copy"; return null;';
  await fx.pulsarSettings({
    salesCustomPricingEnabled: true,
    salesPricingPolicies: [
      {
        id: "p",
        name: "Per copy",
        isDefault: true,
        rules: [{ id: "r", name: "Check", enabled: true, expression: { version: 1, source } }],
      },
      {
        id: "f",
        name: "Always unavailable",
        rules: [
          {
            id: "f1",
            name: "Explain",
            enabled: true,
            stopProcessing: true,
            expression: { version: 1, source: 'return "No price for this copy";' },
          },
        ],
      },
    ],
  });
  await fx.page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
  const rows = fx.page.locator(".bsell-row"),
    failed = rows.last();
  const amount = await failed.locator("input").inputValue();
  await fx.page
    .locator("[data-kosmore-batch-prices]")
    .getByRole("button", { name: "Custom Pricing", exact: true })
    .click();
  await expect(rows.first().locator("[data-kosmore-price-source]")).toHaveText("Price found");
  await expect(failed.getByText(reason, { exact: true })).toBeVisible();
  await expect(failed.locator("input")).toHaveValue(amount);
  await expect(failed.locator("[data-kosmore-price-source]")).toHaveCount(0);

  await fx.page.goto("https://kosmora.io/market/sell?subject=42&instance=" + COPY_A);
  await fx.page.getByRole("button", { name: "Custom Pricing", exact: true }).click();
  await expect(fx.page.locator("[data-kosmore-price-source]")).toHaveText("Price found");
  const before = await fx.page.getByTestId("sell-start").inputValue();
  await fx.page.getByRole("button", { name: "Choose pricing policy" }).click();
  await fx.page.getByRole("menuitem", { name: "Always unavailable" }).click();
  await expect(fx.page.getByText(reason, { exact: true })).toBeVisible();
  await expect(fx.page.getByTestId("sell-start")).toHaveValue(before);
  await expect(fx.page.locator("[data-kosmore-price-source]")).toHaveCount(0);
  await fx.verifyGameAccount(fx.page);
  await fx.page.evaluate(async () => {
    await (await fetch("/api/collection/42")).json();
  });
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#sales-overlay`);
    await options.getByRole("button", { name: "Edit Always unavailable" }).click();
    const editor = options.locator(".pricing-policy-page");
    await editor.getByRole("tab", { name: "Test", exact: true }).click();
    await editor.getByRole("combobox", { name: "Test card" }).fill("northern");
    await editor.getByRole("option").filter({ hasText: COPY_A }).click();
    await editor.getByRole("button", { name: "Run", exact: true }).click();
    await expect(editor.locator(".rule-state")).toHaveText("Failure");
    await expect(editor.locator(".policy-result")).toContainText("Listing warning" + reason);
    await expect(editor.locator(".policy-result .trace-variables dd")).toHaveText([
      "null",
      JSON.stringify(reason),
      "null",
    ]);
  } finally {
    await options.close();
  }
});

test("observed duplicate quantities agree in Test, single sale and Every Card", async () => {
  await fx.pulsarSettings({
    salesCustomPricingEnabled: true,
    salesPricingPolicies: [
      {
        id: "duplicates",
        name: "Duplicate copies",
        isDefault: true,
        rules: [
          {
            id: "r",
            name: "Price",
            enabled: true,
            expression: { version: 1, source: "if (Card.OwnedCopyCount > 1) { return 123456; }" },
          },
        ],
      },
    ],
  });
  await fx.page.goto("https://kosmora.io/market/sell?subject=42&instance=" + COPY_A);
  await fx.verifyGameAccount(fx.page);
  const input = fx.page.getByTestId("sell-start");
  await fx.page.route("**/api/collection?split=1", (route) =>
    route.fulfill({
      json: {
        items: [
          {
            card: { subjectId: "42", name: "Northern Lights", rarity: "Rare" },
            copy: COPY_A,
            veil: false,
            quantity: 2,
          },
        ],
      },
    }),
  );
  await input.fill("71.25");
  await fx.page.evaluate(async () => {
    await (await fetch("/api/collection?split=1")).json();
  });
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#sales-overlay`);
    await options.getByRole("button", { name: "Edit Duplicate copies" }).click();
    const editor = options.locator(".pricing-policy-page");
    await editor.getByRole("tab", { name: "Test", exact: true }).click();
    const picker = editor.getByRole("combobox", { name: "Test card" });
    await picker.fill("Northern Lights");
    await editor.getByRole("option").filter({ hasText: COPY_A }).first().click();
    await editor.getByRole("button", { name: "Run", exact: true }).click();
    await expect(editor.locator(".result-price")).toContainText("123,456 Kosmo");

    // An already-open tester follows another tab without rerunning the rule.
    const grid = await fx.context.newPage();
    try {
      await grid.route("https://kosmora.io/collection", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: "<main></main>",
        }),
      );
      await grid.goto("https://kosmora.io/collection");
      await fx.verifyGameAccount(grid);
      let quantity = 1;
      await grid.route("**/api/collection?split=1", (route) =>
        route.fulfill({
          json: {
            items: [
              {
                card: { subjectId: "42", name: "Northern Lights", rarity: "Rare" },
                copy: COPY_A,
                veil: false,
                quantity,
              },
              // Sell Many lists 42 shiny and 46 full art. Only the shiny
              // finish has a duplicate. Standard duplicates on 46 must not
              // change the manually entered full-art price.
              {
                card: { subjectId: "42", name: "Northern Lights", rarity: "Rare" },
                veil: true,
                quantity: 2,
              },
              {
                card: { subjectId: "46", name: "Andromeda", rarity: "Rare" },
                veil: false,
                quantity: 2,
              },
            ],
            nextCursor: null,
          },
        }),
      );
      const update = () =>
        grid.evaluate(async () => {
          await (await fetch("/api/collection?split=1")).json();
        });
      const count = editor.getByLabel("Card.OwnedCopyCount", { exact: true });
      await expect(count).toHaveAttribute("placeholder", "At least 2");
      await update();
      await expect(count).toHaveValue("1");
      await editor.getByText("Card values and overrides", { exact: true }).click();
      const override = editor.getByLabel("Override Card.OwnedCopyCount", { exact: true });
      await override.check();
      await count.fill("7");
      await options.evaluate(() => {
        const received = (message: { op: string; ids?: string[] }) => {
          if (message.op !== "policyObservationsChanged" || !message.ids?.includes("42")) return;
          chrome.runtime.onMessage.removeListener(received);
          document.body.dataset.observation = "ready";
        };
        chrome.runtime.onMessage.addListener(received);
      });
      quantity = 2;
      await update();
      await expect(options.locator("body")).toHaveAttribute("data-observation", "ready");
      await expect(count).toHaveValue("7");
      await override.uncheck();
      await expect(count).toHaveValue("2");
    } finally {
      await grid.close();
    }
  } finally {
    await options.close();
  }
  await expect(input).toHaveValue("71.25");
  await fx.page.getByRole("button", { name: "Custom Pricing", exact: true }).click();
  await expect(input).toHaveValue("123456");
  await fx.page.goto("https://kosmora.io/market/sell/batch?s=42.v,46.f");
  await fx.verifyGameAccount(fx.page);
  const rows = fx.page.locator(".bsell-row");
  await rows.last().locator("input").fill("72.25");
  await fx.page
    .locator("[data-kosmore-batch-prices]")
    .getByRole("button", { name: "Custom Pricing", exact: true })
    .click();
  await expect(rows.first().locator("input")).toHaveValue("123456");
  await expect(rows.last().locator("input")).toHaveValue("72.25");
});

test("pending pricing respects a manual edit and an account switch", async () => {
  await fx.pulsarSettings({
    salesCustomPricingEnabled: true,
    salesPricingPolicies: [
      {
        id: "p",
        name: "Policy",
        isDefault: true,
        rules: [
          {
            id: "r",
            name: "Price",
            enabled: true,
            expression: { version: 1, source: "return Coalesce(Card.Serial, 55);" },
          },
        ],
      },
    ],
  });
  for (const change of ["edit", "account"]) {
    await fx.page.goto("https://kosmora.io/market/sell?subject=42&instance=" + COPY_A);
    const input = fx.page.getByTestId("sell-start");
    await fx.verifyGameAccount(fx.page);
    // Hold the actual local snapshot read across the edit, without delaying any network call.
    const gate = await fx.worker.evaluateHandle(() => {
      const open = indexedDB.open.bind(indexedDB);
      let db: IDBDatabase,
        released = false,
        received = false;
      const hold = open("kosmore.services");
      const ready = new Promise<void>((resolve) => {
        hold.onsuccess = () => {
          db = hold.result;
          const store = db.transaction("connection", "readwrite").objectStore("connection");
          function keepAlive() {
            if (released) return;
            store.get("current").onsuccess = keepAlive;
          }
          keepAlive();
          resolve();
        };
      });
      const watch = (message: { op: string }) => {
        if (message.op === "policySnapshots") received = true;
      };
      chrome.runtime.onMessage.addListener(watch);
      return {
        ready,
        received: () => received,
        release: () => {
          released = true;
          db.close();
          chrome.runtime.onMessage.removeListener(watch);
        },
      };
    });
    await gate.evaluate((g) => g.ready);
    try {
      await fx.page.getByRole("button", { name: "Custom Pricing", exact: true }).click();
      await expect.poll(() => gate.evaluate((g) => g.received())).toBe(true);
      if (change === "edit") await input.fill("71.25");
      else {
        fx.account = "OtherPlayer";
        await fx.page.evaluate(() => fetch("/api/me").then((r) => r.json()));
        await expect
          .poll(() =>
            fx.worker.evaluate(
              async () =>
                (await chrome.storage.local.get("kosmore.gameAccountHint"))[
                  "kosmore.gameAccountHint"
                ],
            ),
          )
          .toBe("otherplayer");
      }
    } finally {
      await gate.evaluate((g) => g.release());
      await gate.dispose();
    }
    await expect(
      fx.page.getByRole("button", { name: "Custom Pricing", exact: true }),
    ).toHaveAttribute("aria-busy", "false");
    await expect(input).toHaveValue(change === "edit" ? "71.25" : "12.00");
  }
});

test("pricing code editor numbers lines and highlights selections beside the searchable catalog", async () => {
  const options = await fx.context.newPage();
  try {
    await options.setViewportSize({ width: 1440, height: 900 });
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#sales-overlay`);
    await options.locator("#sales-overlay").getByRole("button", { name: "New Policy" }).click();
    await options.getByRole("button", { name: "New Rule" }).click();
    const rule = options.getByRole("dialog", { name: "New Rule" });
    await rule.getByRole("tab", { name: "Expression Editor" }).click();
    const script = rule.getByLabel("Rule script"),
      pane = rule.getByRole("complementary", { name: "Fields and functions" });
    const bounds = (await script.boundingBox())!,
      side = (await pane.boundingBox())!;
    expect(side.x).toBeGreaterThan(bounds.x + bounds.width);
    const sample =
      'if (Card.Median > 0) {\n  return Avg(Card.Median, Card.LastSale);\n}\nif (Card.Name == "Median") { return Card.Median; }\n';
    await script.fill(sample);
    await script.press("Control+Home");
    await script.press("ArrowRight", {});
    await script.evaluate((input: HTMLTextAreaElement) => {
      const start = input.value.indexOf("Median");
      input.setSelectionRange(start, start + 6);
    });
    const hits = rule.locator(".expr-occurrence");
    await expect(hits).toHaveText(["Median", "Median", "Median"]);
    await expect(rule.locator(".expr-line-numbers")).toHaveText("1\n2\n3\n4\n5");
    expect(
      await script.evaluate((input) => getComputedStyle(input, "::selection").backgroundColor),
    ).not.toBe(await hits.first().evaluate((mark) => getComputedStyle(mark).backgroundColor));
    await rule
      .locator(".expr-workspace")
      .screenshot({ path: test.info().outputPath("code-editor.png") });
    await script.press("ArrowRight");
    await expect(hits).toHaveCount(0);
    await script.fill(sample.repeat(12) + "return Card.");
    await script.evaluate((input: HTMLTextAreaElement) => {
      input.scrollTop = input.scrollHeight;
    });
    await expect
      .poll(() =>
        script.evaluate((input: HTMLTextAreaElement) => {
          const gutter = input.closest(".expr-stage")!.querySelector(".expr-line-numbers")!;
          return (
            input.scrollTop > 0 &&
            Math.abs(new DOMMatrix(getComputedStyle(gutter).transform).m42 + input.scrollTop) < 1
          );
        }),
      )
      .toBe(true);
    await expect(script).toHaveAttribute("aria-invalid", "true");
    await script.evaluate((input: HTMLTextAreaElement) => input.setSelectionRange(0, 3));
    await expect(hits.first()).toHaveText("if");
    await expect(script).toHaveAttribute("aria-invalid", "true");
    await options.setViewportSize({ width: 390, height: 900 });
    await expect(pane).toBeHidden();
    const toggle = rule.getByRole("button", { name: "Fields and functions", exact: true });
    await toggle.click();
    const search = pane.getByRole("textbox", { name: "Search fields and functions" });
    await expect(search).toBeFocused();
    await search.fill("Round");
    const fn = pane.getByRole("option", { name: /^Round\(/ });
    await fn.click();
    await expect(script).toBeFocused();
    await expect(pane).toBeHidden();
    expect(await script.inputValue()).toMatch(/^Round\(/);
    await script.fill("return Card.Is");
    await expect(pane).toBeVisible();
    await expect(rule.locator(".expr-suggestions")).toHaveCount(0);
    await expect(script).toBeFocused();
    const choices = pane.getByRole("option");
    expect(await choices.count()).toBeGreaterThan(1);
    await expect(choices.first()).toHaveAttribute("aria-selected", "true");
    await script.press("ArrowDown");
    await expect(choices.nth(1)).toHaveAttribute("aria-selected", "true");
    const field = (await choices.nth(1).getAttribute("aria-label"))!.split(" · ")[0];
    await script.press("Enter");
    await expect(script).toHaveValue("return " + field);
    await expect(pane).toBeHidden();
    await options.setViewportSize({ width: 1440, height: 900 });
    await script.fill("return Card.Me");
    await expect(choices).toHaveCount(1);
    await expect(pane.getByRole("textbox")).toHaveValue("Card.Me");
    await choices.first().click();
    await expect(script).toHaveValue("return Card.Median");
    await script.fill("return ");
    await script.press("Control+Space");
    expect(await choices.count()).toBeGreaterThan(20);
    await expect(choices.first()).toHaveAttribute("aria-selected", "true");
    await script.press("Escape");
    await expect(pane.locator('[aria-selected="true"]')).toHaveCount(1);
    await expect(pane.getByRole("textbox")).toHaveValue("Round");
  } finally {
    await options.close();
  }
});

test("pricing scripts indent branch bodies, match structural braces and fit the function toolbar", async () => {
  const options = await fx.context.newPage();
  try {
    await options.setViewportSize({ width: 1440, height: 900 });
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#sales-overlay`);
    await options.locator("#sales-overlay").getByRole("button", { name: "New Policy" }).click();
    await options.getByRole("button", { name: "New Rule" }).click();
    const rule = options.getByRole("dialog", { name: "New Rule" });
    await rule.getByRole("tab", { name: "Expression Editor" }).click();
    const script = rule.getByLabel("Rule script");
    const toolbar = rule.locator(".expr-function-tools");
    const checkButtons = async () => {
      const first = (await toolbar.getByRole("button", { name: "Import Function" }).boundingBox())!;
      const second = (await toolbar.getByRole("button", { name: "New Function" }).boundingBox())!;
      expect(first.y).toBeCloseTo(second.y, 0);
      expect(first.height).toBeLessThan(30);
      expect(first.x + first.width).toBeLessThanOrEqual(second.x);
      const bounds = (await toolbar.boundingBox())!;
      expect(second.x + second.width).toBeCloseTo(bounds.x + bounds.width, 0);
    };
    await checkButtons();
    const editorMetrics = await rule
      .locator(".expr-stage pre, .expr-stage textarea")
      .evaluateAll((nodes) =>
        nodes.map((node) => {
          const { fontFamily, fontSize, lineHeight, tabSize } = getComputedStyle(node);
          return { fontFamily, fontSize, lineHeight, tabSize };
        }),
      );
    expect(editorMetrics).toHaveLength(3);
    for (const metrics of editorMetrics) {
      expect(metrics).toEqual(editorMetrics[0]);
      expect(metrics.fontFamily).toContain("monospace");
      expect(metrics.tabSize).toBe("4");
    }
    expect((await rule.boundingBox())!.width).toBeGreaterThan(1100);
    expect((await script.boundingBox())!.width).toBeGreaterThan(800);
    const setCaret = (at: number, end = at) =>
      script.evaluate(
        (input: HTMLTextAreaElement, [start, end]) => input.setSelectionRange(start, end),
        [at, end],
      );
    const selection = () => script.evaluate((input: HTMLTextAreaElement) => input.selectionStart);
    for (const header of ["if (IsNull(Card.Median))", "} else if (Card.HasInterest)", "} else"]) {
      await script.fill("  " + header + " ");
      await script.press("{");
      const prefix = await script.inputValue();
      await script.press("Enter");
      await expect(script).toHaveValue(prefix + "\n      \n  }");
      expect(await selection()).toBe(prefix.length + 7);
      await script.press("Control+z");
      await expect(script).toHaveValue(prefix);
    }
    const nested = "if (true) {\n  if (true) {\n}";
    await script.fill(nested);
    await setCaret(nested.lastIndexOf("{") + 1);
    await script.press("Enter");
    await expect(script).toHaveValue("if (true) {\n  if (true) {\n      \n  }\n}");
    for (const block of ["if (true) { }", "if (true) {\n}"]) {
      await script.fill(block);
      await setCaret(block.indexOf("{") + 1);
      await script.press("Enter");
      await expect(script).toHaveValue("if (true) {\n    \n}");
    }
    const sample = 'if (true) { // }\n  if (Card.Name == "{") { return 3; }\n}';
    await script.fill(sample);
    await expect(script).toHaveAttribute("aria-invalid", "false");
    const pair = rule.locator(".brace-match");
    const offsets = () =>
      pair.evaluateAll((nodes) =>
        nodes.map((node) => {
          const range = document.createRange();
          range.setStart(node.parentNode!, 0);
          range.setEndBefore(node);
          return range.toString().length;
        }),
      );
    const inner = sample.indexOf("{ return"),
      end = sample.indexOf("}", inner);
    for (const [start, stop] of [
      [inner, inner],
      [inner + 1, inner + 1],
      [end, end + 1],
    ]) {
      await setCaret(start, stop);
      await expect.poll(offsets).toEqual([inner, end]);
    }
    await setCaret(sample.indexOf("// }") + 4);
    await expect(pair).toHaveCount(0);
    await setCaret(sample.indexOf('"{') + 2);
    await expect(pair).toHaveCount(0);
    await script.fill("// if (true) {");
    await script.press("Enter");
    await expect(script).toHaveValue("// if (true) {\n");
    await options.setViewportSize({ width: 390, height: 800 });
    await rule.getByRole("button", { name: "Fields and functions", exact: true }).click();
    await checkButtons();
    const mobile = (await rule.boundingBox())!;
    expect(mobile.x).toBeGreaterThanOrEqual(0);
    expect(mobile.x + mobile.width).toBeLessThanOrEqual(390);
  } finally {
    await options.close();
  }
});

test("My Functions preserves rule drafts and stages policy dependencies until Save", async () => {
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#sales-overlay`);
    await options
      .locator("#sales-overlay")
      .getByRole("button", { name: "Edit Example Policy" })
      .click();
    const policy = options.locator(".pricing-policy-page");
    const rulePencil = policy.getByRole("button", { name: "Edit Undercut Active Listing" });
    await expect(rulePencil).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(rulePencil).toHaveCSS("border-top-style", "none");
    const idlePencilColor = await rulePencil.evaluate((node) => getComputedStyle(node).color);
    await rulePencil.hover();
    await expect(rulePencil).not.toHaveCSS("color", idlePencilColor);
    await expect(rulePencil).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await options.mouse.move(0, 0);
    await rulePencil.focus();
    await rulePencil.press("Tab");
    await options.keyboard.press("Shift+Tab");
    await expect(rulePencil).toBeFocused();
    await expect(rulePencil).not.toHaveCSS("color", idlePencilColor);
    await rulePencil.press("Enter");
    const rule = options.getByRole("dialog", { name: "Edit Rule", exact: true });
    await rule.getByRole("tab", { name: "Expression Editor" }).click();
    const script = rule.getByLabel("Rule script");
    await script.fill("return 42;");
    await rule.getByRole("button", { name: "New Function" }).click();
    const create = options.getByRole("dialog", { name: "New Function", exact: true });
    await create.getByLabel("Function name", { exact: true }).fill("TargetPrice");
    await create.getByLabel("Function description (optional)").fill("Reusable price");
    await create.getByRole("tab", { name: "Expression Editor" }).click();
    await create.getByLabel("Function script").fill("return 123;");
    await create.getByRole("button", { name: "Save", exact: true }).click();
    await expect(create).toHaveCount(0);
    await expect(script).toHaveValue("return 42;");
    await script.fill("return Targ");
    await script.press("Tab");
    await expect(script).toHaveValue("return TargetPrice()");
    const entry = rule.locator(".expr-function-entry").filter({ hasText: "TargetPrice" });
    const pencil = entry.getByRole("button", { name: "Edit function TargetPrice" });
    await expect(pencil.locator('[data-icon="edit"]')).toBeVisible();
    const entryBounds = (await entry.boundingBox())!;
    expect((await rule.locator(".expr-function-tools").boundingBox())!.y).toBeGreaterThanOrEqual(
      entryBounds.y + entryBounds.height - 1,
    );
    const pencilColor = () => pencil.evaluate((node) => getComputedStyle(node).color);
    const idleColor = await pencilColor();
    const checkBareIcon = async () => {
      await expect(pencil).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(pencil).toHaveCSS("border-top-style", "none");
      await expect(pencil).toHaveCSS("box-shadow", "none");
    };
    await checkBareIcon();
    await pencil.hover();
    await checkBareIcon();
    await expect.poll(pencilColor).not.toBe(idleColor);
    await pencil.click();
    const edit = options.getByRole("dialog", { name: "Edit Function" });
    for (const width of [390, 1440]) {
      await options.setViewportSize({ width, height: 900 });
      const title = (await edit.getByRole("heading", { name: "Edit Function" }).boundingBox())!;
      const share = (await edit.getByRole("button", { name: "Export Function" }).boundingBox())!;
      const name = (await edit.getByLabel("Function name", { exact: true }).boundingBox())!;
      const type = (await edit.getByLabel("Return type").boundingBox())!;
      const description = (await edit.getByLabel("Function description (optional)").boundingBox())!;
      expect(share.y + share.height / 2).toBeCloseTo(title.y + title.height / 2, 0);
      expect(share.y + share.height).toBeLessThan(name.y);
      expect(name.y + name.height / 2).toBeCloseTo(type.y + type.height / 2, 0);
      expect(name.x + name.width).toBeLessThan(type.x);
      expect(type.x + type.width).toBeCloseTo(description.x + description.width, 0);
      await edit.screenshot({ path: test.info().outputPath(`function-editor-${width}.png`) });
    }
    await edit.getByLabel("Function name", { exact: true }).fill("Offer");
    await edit.getByRole("button", { name: "Save", exact: true }).click();
    await expect(script).toHaveValue("return Offer()");
    await rule.getByRole("button", { name: "Edit function Offer" }).click();
    const functionDownload = options.waitForEvent("download");
    await edit.getByRole("button", { name: "Export Function" }).click();
    const functionPath = (await (await functionDownload).path())!;
    await edit.getByRole("button", { name: "Delete", exact: true }).click();
    await options
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await expect(edit.getByRole("alert")).toContainText("uses Offer");
    await edit.getByLabel("Return type").selectOption("boolean");
    await edit.getByRole("tab", { name: "Expression Editor" }).click();
    await edit.getByLabel("Function script").fill("return false;");
    await edit.getByRole("button", { name: "Save", exact: true }).click();
    await expect(edit.locator(".kmv-editor-footer [role=alert]")).toContainText(
      "expected decimal",
      { ignoreCase: true },
    );
    await edit.getByRole("button", { name: "Cancel", exact: true }).click();
    await options
      .getByRole("dialog", { name: "Unsaved changes" })
      .getByRole("button", { name: "Discard" })
      .click();
    const importFunction = options.waitForEvent("filechooser");
    await rule.getByRole("button", { name: "Import Function", exact: true }).click();
    await (await importFunction).setFiles(functionPath);
    await expect(rule.getByRole("button", { name: "Edit function Offer" })).toHaveCount(1);
    await rule.getByRole("button", { name: "Save", exact: true }).click();
    const download = options.waitForEvent("download");
    await policy.getByRole("button", { name: "Export Policy" }).click();
    const path = (await (await download).path())!;
    await policy.getByRole("button", { name: "Cancel", exact: true }).click();
    await options
      .getByRole("dialog", { name: "Unsaved changes" })
      .getByRole("button", { name: "Discard" })
      .click();
    await fx.pulsarSettings({ salesPricingFunctions: [] });
    await options.reload();
    const savedFunctions = () =>
      options.evaluate(async () => {
        const settings = (await chrome.storage.local.get("kosmore.settings"))[
          "kosmore.settings"
        ] as { salesPricingFunctions: unknown[] };
        return settings.salesPricingFunctions;
      });
    for (const action of ["Cancel", "Save"]) {
      const chooser = options.waitForEvent("filechooser");
      await options
        .locator("#sales-overlay")
        .getByRole("button", { name: "Import Policy", exact: true })
        .click();
      await (await chooser).setFiles(path);
      await expect(policy.getByRole("heading", { name: "Import Policy" })).toBeVisible();
      expect(await savedFunctions()).toEqual([]);
      await policy.getByRole("button", { name: action, exact: true }).click();
      if (action === "Cancel")
        await options
          .getByRole("dialog", { name: "Unsaved changes" })
          .getByRole("button", { name: "Discard" })
          .click();
      await expect(policy).toHaveCount(0);
    }
    expect(await savedFunctions()).toMatchObject([{ name: "Offer", source: "return 123;" }]);
  } finally {
    await options.close();
  }
});

test("pricing policies can be shared as files and reviewed before saving", async () => {
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#sales-overlay`);
    const editor = options.locator(".pricing-policy-page");
    await options
      .locator("#sales-overlay")
      .getByRole("button", { name: "Edit Example Policy" })
      .click();
    await editor.getByLabel("Policy name", { exact: true }).fill("Market fallback");
    await editor.getByRole("tab", { name: "Minimums" }).click();
    await editor.getByLabel("Shiny minimum", { exact: true }).fill("5700");
    const pendingDownload = options.waitForEvent("download");
    await editor.getByRole("button", { name: "Export Policy" }).click();
    const download = await pendingDownload;
    expect(download.suggestedFilename()).toBe("kosmore-Market-fallback.json");
    const path = (await download.path())!;
    await editor.getByRole("button", { name: "Cancel" }).click();
    await options
      .getByRole("dialog", { name: "Unsaved changes" })
      .getByRole("button", { name: "Discard" })
      .click();
    const importButton = options
      .locator("#sales-overlay")
      .getByRole("button", { name: "Import Policy", exact: true });
    const chooseFile = async () => {
      const chooser = options.waitForEvent("filechooser");
      await importButton.click();
      return chooser;
    };
    await (
      await chooseFile()
    ).setFiles({ name: "invalid.json", mimeType: "application/json", buffer: Buffer.from("{}") });
    await expect(options.locator("#sales-overlay .pricing-list [role=alert]")).toHaveText(
      "Choose a KosMore expression policy file.",
    );
    await (await chooseFile()).setFiles(path);
    await expect(editor.getByLabel("Policy name", { exact: true })).toHaveValue("Market fallback");
    await expect(editor.getByRole("switch", { name: "Default", exact: true })).not.toBeChecked();
    await expect(
      editor.getByRole("button", { name: "Edit Undercut Active Listing" }),
    ).toBeVisible();
    await editor.getByRole("button", { name: "Cancel" }).click();
    await options
      .getByRole("dialog", { name: "Unsaved changes" })
      .getByRole("button", { name: "Discard" })
      .click();
    await expect(options.getByRole("button", { name: "Edit Market fallback" })).toHaveCount(0);
    await (await chooseFile()).setFiles(path);
    await editor.getByRole("tab", { name: "Minimums" }).click();
    await expect(editor.getByLabel("Shiny minimum", { exact: true })).toHaveValue("5700");
    await editor.getByRole("button", { name: "Save", exact: true }).click();
    await options.reload();
    await expect(options.getByRole("button", { name: "Edit Market fallback" })).toBeVisible();
    await expect(
      options
        .locator("#sales-overlay")
        .getByRole("listitem")
        .filter({ hasText: "Example Policy" })
        .getByText("Default", { exact: true }),
    ).toBeVisible();
  } finally {
    await options.close();
  }
});

test("pricing editors share the Settings content area and align their detail switches", async () => {
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#sales-overlay`);
    const sales = options.locator("#sales-overlay");
    const policy = options.locator(".pricing-policy-page");
    const rule = options.getByRole("dialog", { name: "New Rule" });
    const checkSwitch = async (scope: typeof policy, label: string) => {
      const control = scope.getByRole("switch", { name: label, exact: true });
      const input = (await control.boundingBox())!;
      const text = (await scope
        .locator(".pricing-switch")
        .getByText(label, { exact: true })
        .boundingBox())!;
      const name = (await scope
        .getByRole("textbox", { name: /^(Policy|Rule) name$/ })
        .boundingBox())!;
      const memo = scope.getByRole("textbox", { name: /description \(optional\)/ });
      const description = (await memo.boundingBox())!;
      expect(await memo.evaluate((el) => el instanceof HTMLTextAreaElement && el.rows >= 2)).toBe(
        true,
      );
      const enabled = (await scope
        .getByRole("switch", { name: "Enabled", exact: true })
        .boundingBox())!;
      const last = (await scope
        .getByRole("switch", { name: scope === rule ? "Stop Processing" : "Default", exact: true })
        .boundingBox())!;
      expect(enabled.y + enabled.height / 2).toBeCloseTo(name.y + name.height / 2, 0);
      expect(enabled.x + enabled.width).toBeCloseTo(description.x + description.width, 0);
      const enabledLabel = (await scope
        .locator(".pricing-name-row .pricing-switch")
        .boundingBox())!;
      expect(name.x + name.width).toBeLessThan(enabledLabel.x);
      expect(enabledLabel.width).toBeLessThan(115);
      expect(name.y + name.height).toBeLessThan(description.y);
      expect(description.y + description.height).toBeLessThan(last.y);
      expect(input.x - (text.x + text.width)).toBeCloseTo(10, 0);
      expect(input.x + input.width).toBeCloseTo(description.x + description.width, 0);
    };
    for (const width of [1440, 390]) {
      await options.setViewportSize({ width, height: 900 });
      const toolbar = sales.locator(".pricing-toolbar-actions").first();
      const help = (await sales
        .getByText("Show Custom Pricing alongside the system quick prices on sale screens.", {
          exact: true,
        })
        .boundingBox())!;
      const heading = (await sales.getByText("Pricing Policies", { exact: true }).boundingBox())!;
      expect(heading.y - (help.y + help.height)).toBeGreaterThanOrEqual(8);
      await expect(toolbar.getByRole("button")).toHaveText(["Import Policy", "New Policy"]);
      const importBox = (await toolbar
        .getByRole("button", { name: "Import Policy" })
        .boundingBox())!;
      const newBox = (await toolbar.getByRole("button", { name: "New Policy" }).boundingBox())!;
      expect(importBox.y).toBeCloseTo(newBox.y, 0);
      expect(importBox.x + importBox.width).toBeLessThan(newBox.x);
      const content = (await sales.boundingBox())!;
      await sales
        .getByRole("button", { name: width === 1440 ? "New Policy" : "Edit Standard" })
        .click();
      const editor = (await policy.boundingBox())!;
      const share = (await policy.getByRole("button", { name: "Export Policy" }).boundingBox())!;
      const details = (await policy.locator(".kmv-details").boundingBox())!;
      expect(share.x + share.width).toBeCloseTo(details.x + details.width, 0);
      expect(editor.x).toBeCloseTo(content.x, 0);
      expect(editor.width).toBeCloseTo(content.width, 0);
      await checkSwitch(policy, "Default");
      await policy.getByRole("button", { name: "New Rule" }).click();
      await checkSwitch(rule, "Enabled");
      const modal = (await rule.boundingBox())!;
      if (width === 1440) {
        // Allow the native scrollbar and viewport gutters on desktop.
        expect(modal.width).toBeGreaterThan(width * 0.9);
      }
      expect(modal.x).toBeGreaterThanOrEqual(12);
      expect(modal.x + modal.width).toBeLessThanOrEqual(width - 12);
      await rule.getByRole("tab", { name: "Expression Editor" }).click();
      await rule
        .getByLabel("Rule script")
        .fill(
          "if (Card.ActiveListingCount > 0) { if (Card.LastSale != null && Card.Median != null) { if (Card.LowestListed > Avg(Card.LastSale, Card.Median)) { return Floor(Avg(Card.LastSale, Card.Median)); } else { return Floor(Card.LastSale - 25); } } else { return Floor(Card.LastSale - 25); } }",
        );
      await rule.getByRole("tab", { name: "Expression Builder" }).click();
      const builder = rule.locator(".expression-builder");
      const nested = builder.locator(".conditional-step").nth(1);
      const branches = nested.locator(":scope > .expr-branch > .expr-line");
      const outerIf = (await branches.first().boundingBox())!,
        outerElse = (await branches.last().boundingBox())!;
      expect(outerElse.x).toEqual(outerIf.x);
      expect(outerElse.y).toBeGreaterThan(outerIf.y + outerIf.height);
      expect(await builder.evaluate((b) => b.scrollWidth - b.clientWidth)).toBeLessThanOrEqual(1);
      await expect(builder.getByRole("combobox")).toHaveCount(0);
      await expect(builder.locator(".return-step")).toHaveCount(3);
      await builder.screenshot({ path: test.info().outputPath("rule-blocks-" + width + ".png") });
      await branches.first().getByRole("button", { name: "Collapse If block" }).click();
      await expect(nested.locator(".return-step:visible")).toHaveCount(1);
      await branches.first().getByRole("button", { name: "Expand If block" }).click();
      await expect(nested.locator(".return-step:visible")).toHaveCount(3);
      if (width === 1440) {
        await branches.first().getByRole("button", { name: "Edit condition" }).click();
        const group = builder.locator('.expr-edit-panel [data-mode="all"]');
        await group.getByRole("button", { name: "Add condition" }).click();
        await expect(group.locator(":scope > .expr-condition")).toHaveCount(3);
        await group.getByRole("button", { name: "Remove condition 3" }).click();
        await expect(group.locator(":scope > .expr-condition")).toHaveCount(2);
      }
      await rule.getByRole("button", { name: "Cancel" }).click();
      if (await options.locator(".policy-leave[open]").count())
        await options
          .getByRole("dialog", { name: "Unsaved changes" })
          .getByRole("button", { name: "Discard" })
          .click();
      await policy.getByRole("tab", { name: "Minimums" }).click();
      const sections = policy.locator(".minimum-group");
      const rarity = (await sections.first().boundingBox())!,
        special = (await sections.last().boundingBox())!;
      if (width === 1440) expect(special.y).toEqual(rarity.y);
      else expect(special.y).toBeGreaterThanOrEqual(rarity.y + rarity.height);
      if (width === 1440) {
        await policy.getByLabel("Policy name").fill("Standard");
        await policy.getByRole("button", { name: "Save", exact: true }).click();
      } else {
        await options.getByRole("link", { name: "Sales Overlay", exact: true }).click();
        await expect(policy).toHaveCount(0);
        await expect(sales.getByRole("button", { name: "Edit Standard" })).toBeVisible();
      }
    }
  } finally {
    await options.close();
  }
});

test("example pricing policy follows the packaged seeding mode after deletion", async () => {
  const always = process.env.KOSMORE_EXAMPLE_POLICY_MODE === "always";
  await fx.pulsarSettings({
    salesPricingPolicies: [],
    hasHadPricingPolicy: false,
    salesDiscountEnabled: false,
    showSalesMyLastListing: false,
    showSalesLowestListing: false,
    showSalesLastSale: false,
    showSalesMedian: false,
  });
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#sales-overlay`);
    const group = options.getByRole("group", { name: "Pricing Policies", exact: true });
    const example = group.getByRole("button", { name: "Edit Example Policy" });
    const id = "71492";
    const details = serviceDetails(id);
    details.auctions[0].price = "123750000";
    await fx.seedPolicyTestCard(options, parseServicesCard(details, id), Date.now());
    const market = await mockServiceCard(fx.worker, parseServicesCard(details, id));
    try {
      await fx.page.goto(`https://kosmora.io/market/sell?subject=${id}&instance=${COPY_A}`);
      await fx.verifyGameAccount(fx.page);
      await fx.page.getByRole("button", { name: "Custom Pricing", exact: true }).click();
      await expect(fx.page.getByTestId("sell-start")).toHaveValue("122");
    } finally {
      await market.evaluate((remove) => remove());
      await market.dispose();
    }
    await example.click();
    const policy = options.locator(".pricing-policy-page");
    await expect(policy.getByRole("switch", { name: "Default", exact: true })).toBeChecked();
    await expect(policy.getByRole("listitem").first()).toContainText("Undercut Active Listing");
    await expect(policy.getByRole("listitem").nth(1)).toContainText("Undercut Last Sale/Median");
    await expect(policy.locator(".pricing-description")).toHaveCount(2);
    await policy.getByRole("button", { name: "Edit Undercut Active Listing" }).click();
    const rule = options.getByRole("dialog", { name: "Edit Rule" });
    await expect(rule.getByLabel("Rule description (optional)")).toHaveValue(/lowest price/);
    await rule
      .locator(".kmv-details")
      .screenshot({ path: test.info().outputPath("rule-details.png") });
    await rule.getByRole("button", { name: "Cancel" }).click();
    await policy.getByRole("button", { name: "Delete", exact: true }).click();
    await options
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await expect(policy).toHaveCount(0);
    for (const reload of [false, true]) {
      if (reload) await options.reload();
      await expect(group).toBeVisible();
      await expect(example).toHaveCount(always ? 1 : 0);
    }
    expect(
      await fx.worker.evaluate(
        async () =>
          (
            (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"] as {
              hasHadPricingPolicy: boolean;
            }
          ).hasHadPricingPolicy,
      ),
    ).toBe(true);
  } finally {
    await options.close();
  }
});

test("Custom Pricing policy drafts, defaults and rule priority survive save and cancel at each level", async () => {
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#sales-overlay`);
    const sales = options.locator("#sales-overlay");
    const group = sales.getByRole("group", { name: "Pricing Policies", exact: true });
    const create = group.getByRole("button", { name: "New Policy" });
    const policy = options.locator(".pricing-policy-page");
    const rule = options.getByRole("dialog");
    const save = (scope: typeof sales) =>
      scope.getByRole("button", { name: "Save", exact: true }).click();
    const cancel = (scope: typeof sales) =>
      scope.getByRole("button", { name: "Cancel", exact: true }).click();
    const show = sales.getByRole("switch", { name: "Show Custom Pricing button", exact: true });
    const defaultRow = group
      .getByRole("listitem")
      .filter({ has: options.getByText("Default", { exact: true }) });
    await expect(show).toBeChecked();
    await expect(defaultRow).toContainText("Example Policy");
    await expect(defaultRow.locator(".pricing-description")).toContainText(
      "Undercut the lowest active listing",
    );
    await create.click();
    await policy.getByRole("switch", { name: "Default" }).check();
    await policy.getByLabel("Policy name").fill("Standard");
    await policy.getByLabel("Policy description (optional)").fill("Prices for my collection.");
    for (const name of ["Recent sale", "Floor"]) {
      await policy.getByRole("button", { name: "New Rule" }).click();
      await rule.getByLabel("Rule name").fill(name);
      if (name === "Floor")
        await rule
          .getByLabel("Rule description (optional)")
          .fill("Apply my minimum.\nUse the cached sale price.");
      await expect(rule.getByRole("switch", { name: "Stop Processing" })).toBeChecked();
      if (name === "Floor") await rule.getByRole("switch", { name: "Stop Processing" }).uncheck();
      await expect(rule.getByRole("tab", { name: "Expression Builder" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await rule.getByRole("tab", { name: "Expression Builder" }).press("ArrowRight");
      await expect(rule.getByRole("tab", { name: "Expression Editor" })).toBeFocused();
      await expect(rule.getByRole("tabpanel", { name: "Expression Editor" })).toBeVisible();
      if (name === "Floor") await rule.getByRole("switch", { name: "Enabled" }).uncheck();
      await save(rule);
      await expect(policy.getByRole("button", { name: "Move up Recent sale" })).toBeDisabled();
      await expect(policy.getByRole("button", { name: "Move down " + name })).toBeDisabled();
    }
    await policy.getByRole("button", { name: "Move up Floor" }).click();
    await expect(policy.getByRole("button", { name: "Move up Floor" })).toBeDisabled();
    await expect(policy.getByRole("button", { name: "Move down Recent sale" })).toBeDisabled();
    const floorRow = policy.getByRole("listitem").first();
    await expect(floorRow.getByRole("img", { name: "Stop Processing" })).toHaveCount(0);
    await expect(
      policy.getByRole("listitem").last().getByRole("img", { name: "Stop Processing" }),
    ).toBeVisible();
    const description = floorRow.locator(".pricing-description");
    await expect(description).toHaveText("Apply my minimum.\nUse the cached sale price.");
    const originalSize = options.viewportSize()!;
    for (const width of [1440, 390]) {
      await options.setViewportSize({ width, height: originalSize.height });
      const name = await floorRow.getByText("Floor", { exact: true }).boundingBox();
      expect((await description.boundingBox())!.x).toBeCloseTo(name!.x, 0);
    }
    await options.setViewportSize(originalSize);
    await policy.getByRole("button", { name: "Edit Floor" }).click();
    await expect(rule.getByRole("switch", { name: "Stop Processing" })).not.toBeChecked();
    await rule.getByLabel("Rule name").fill("Discarded");
    await cancel(rule);
    await options
      .getByRole("dialog", { name: "Unsaved changes" })
      .getByRole("button", { name: "Discard" })
      .click();
    await expect(policy.getByRole("button", { name: "Edit Floor" })).toBeFocused();
    await save(policy);
    await expect(defaultRow).toContainText("Standard");
    await expect(defaultRow.locator(".pricing-description")).toHaveText(
      "Prices for my collection.",
    );
    await group.getByRole("button", { name: "Move up Standard" }).click();
    await create.click();
    await policy.getByLabel("Policy name").fill("Special");
    await policy.getByRole("switch", { name: "Default" }).check();
    await save(policy);
    await expect(defaultRow).toContainText("Special");
    await group.getByRole("button", { name: "Move up Special" }).click();
    await expect(group.getByRole("listitem").nth(1)).toContainText("Special");
    await group.getByRole("button", { name: "Move up Special" }).click();
    await expect(group.getByRole("listitem").first()).toContainText("Special");
    await expect(defaultRow).toContainText("Special");
    await show.uncheck();
    await expect(create).toBeDisabled();
    await expect(sales.getByRole("status")).toContainText("Saved.");
    await options.reload();
    await expect(create).toBeDisabled();
    await show.check();
    await expect(group.getByRole("listitem").first()).toContainText("Special");
    const edit = group.getByRole("button", { name: "Edit Standard" });
    await edit.click();
    await expect(policy.getByRole("listitem").first()).toContainText("Floor");
    await expect(policy.getByRole("switch", { name: "Enable Floor" })).not.toBeChecked();
    await policy.getByRole("switch", { name: "Enable Floor" }).check();
    await policy.getByRole("switch", { name: "Default" }).check();
    await cancel(policy);
    await options
      .getByRole("dialog", { name: "Unsaved changes" })
      .getByRole("button", { name: "Discard" })
      .click();
    await expect(edit).toBeFocused();
    await expect(defaultRow).toContainText("Special");
    await edit.click();
    await expect(policy.getByRole("switch", { name: "Enable Floor" })).not.toBeChecked();
    await policy.getByRole("button", { name: "Edit Floor" }).click();
    const removeRule = rule.getByRole("button", { name: "Delete", exact: true });
    await removeRule.click();
    const rulePrompt = options.getByRole("alertdialog", { name: "Delete rule “Floor”?" });
    await rulePrompt.getByRole("button", { name: "Cancel" }).click();
    await expect(removeRule).toBeFocused();
    await removeRule.click();
    await rulePrompt.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(policy.getByRole("button", { name: "Edit Floor" })).toHaveCount(0);
    await cancel(policy);
    await options
      .getByRole("dialog", { name: "Unsaved changes" })
      .getByRole("button", { name: "Discard" })
      .click();
    await group.getByRole("button", { name: "Edit Special" }).click();
    await policy.getByRole("button", { name: "Delete" }).click();
    const policyPrompt = options.getByRole("alertdialog", { name: "Delete policy “Special”?" });
    await policyPrompt.press("Escape");
    await expect(policy.getByLabel("Policy name")).toHaveValue("Special");
    await policy.getByRole("button", { name: "Delete" }).click();
    await policyPrompt.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(defaultRow).toContainText("Standard");
    await show.uncheck();
    await expect(defaultRow).toContainText("Standard");
    await expect(group.getByRole("button", { name: "Edit Special" })).toHaveCount(0);
    await expect(show).not.toBeChecked();
  } finally {
    await options.close();
  }
});
