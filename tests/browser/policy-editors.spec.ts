import { mockServiceCard } from "./service-card";
import { serviceDetails } from "../fixtures/services";
import { parseServicesCard } from "../../src/shared/services";
import { test, expect, type Page } from "@playwright/test";
import { singleSellFixture } from "../fixtures/sell-many";
import { COPY_A, card, face, prices } from "../fixtures/data";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();

for (const kind of ["Pricing", "Highlight"] as const) {
  test(
    kind + " policy duplication preserves the source and supports rarity and sale overrides",
    async () => {
      const highlights = kind === "Highlight";
      const key = highlights ? "highlightPolicies" : "salesPricingPolicies";
      const script =
        "if (Matches()) { return " +
        (highlights ? "true" : "10") +
        "; }" +
        (highlights ? " return false;" : "");
      const source = {
        id: "original",
        name: "Original",
        description: "Original description",
        isDefault: true,
        ...(highlights ? { defaultColor: "#AABBCC" } : { minimums: { Epic: 42 } }),
        rules: [
          {
            id: "first",
            name: "Match",
            enabled: true,
            stopProcessing: true,
            expression: { version: 1, source: script },
          },
          { id: "second", name: "Disabled", enabled: false },
        ],
      };
      await fx.pulsarSettings({
        [key]: [source],
        showCustomHighlights: true,
        salesPricingFunctions: [
          {
            name: "Matches",
            description: "",
            returns: "boolean",
            source: "return Card.IsLegendary;",
          },
        ],
      });
      const options = await fx.context.newPage();
      try {
        await options.goto(
          `chrome-extension://${fx.extensionId}/options.html#${highlights ? "card-overlays" : "sales-overlay"}`,
        );
        const group = options.getByRole("group", { name: kind + " Policies", exact: true });
        const duplicate = group.getByRole("button", { name: "Duplicate Original" });
        expect(
          await duplicate.evaluate((b) => b.nextElementSibling?.getAttribute("aria-label")),
        ).toBe("Edit Original");
        const editor = options.locator(".pricing-policy-page");
        const name = editor.getByLabel("Policy name", { exact: true });
        await duplicate.click();
        await expect(editor.getByRole("heading", { name: "New Policy" })).toBeVisible();
        await expect(name).toHaveValue("Copy of Original");
        expect(
          await name.evaluate((input: HTMLInputElement) =>
            input.value.slice(input.selectionStart!, input.selectionEnd!),
          ),
        ).toBe("Copy of Original");
        await name.fill("Discard");
        await editor.getByRole("button", { name: "Cancel", exact: true }).click();
        await options
          .getByRole("dialog", { name: "Unsaved changes" })
          .getByRole("button", { name: "Discard" })
          .click();
        await expect(duplicate).toBeFocused();
        await expect(group.getByRole("button", { name: "Edit Discard" })).toHaveCount(0);
        await duplicate.click();
        await expect(
          editor.getByRole("switch", { name: "Default", exact: true }),
        ).not.toBeChecked();
        await name.fill("Second");
        await editor.getByRole("button", { name: "Edit Match", exact: true }).click();
        const rule = options.getByRole("dialog", { name: "Edit Rule" });
        await rule.getByRole("button", { name: "Edit condition" }).first().click();
        await rule
          .getByRole("combobox", { name: "Value or operation" })
          .first()
          .selectOption("field:Card.IsEpic");
        await rule.getByRole("tab", { name: "Expression Editor" }).click();
        await expect(rule.getByLabel("Rule script")).toHaveValue(/if \(Card\.IsEpic\)/);
        await rule.getByLabel("Rule script").fill(script);
        await rule.getByRole("button", { name: "Save", exact: true }).click();
        await editor.getByRole("tab", { name: "Test", exact: true }).click();
        await fx.seedPolicyTestCard(options);
        await editor.getByRole("combobox", { name: "Test card" }).fill("archived neb");
        await editor.getByRole("option", { name: /Archived Nebula/ }).click();
        await editor.getByText("Card values and overrides", { exact: true }).click();
        const field = (key: string) => editor.getByLabel(key, { exact: true });
        await expect(field("Card.IsMine")).toHaveValue("false");
        await expect(field("Card.IsMine").locator("option")).toHaveText(["true", "false"]);
        await field("Override Card.IsMine").check();
        await field("Card.IsMine").selectOption("true");
        await field("Override Card.IsMine").uncheck();
        await expect(field("Card.IsMine")).toHaveValue("false");
        await expect(field("Card.LastSale")).toHaveValue("6.5");
        await field("Override Card.IsNumberOne").check();
        await field("Card.IsNumberOne").selectOption("true");
        await expect(field("Card.LastSale")).toHaveValue("");
        await expect(field("Card.LastSaleDate")).toHaveValue("");
        await field("Override Card.LastSale").check();
        await field("Card.LastSale").fill("22");
        await editor.getByLabel("Test finish").selectOption("veil");
        await expect(field("Card.LastSale")).toHaveValue("22");
        await expect(field("Card.IsNumberOne")).toHaveValue("true");
        await editor.getByLabel("Test finish").selectOption("plain");
        await field("Card.IsNumberOne").selectOption("false");
        await expect(field("Card.LastSaleDate")).toHaveValue("2026-11-20T00:00:00Z");
        await field("Override Card.LastSale").uncheck();
        await expect(field("Card.LastSale")).toHaveValue("6.5");
        await editor.getByRole("button", { name: "Run", exact: true }).click();
        await expect(editor.locator(".decision-result").first()).toHaveText("True");
        await field("Override Card.Rarity").check();
        await field("Card.Rarity").fill("Rare");
        await editor.getByRole("button", { name: "Run", exact: true }).click();
        await expect(editor.locator(".decision-result").first()).toHaveText("False");
        if (highlights) {
          const result = editor.getByRole("status").locator(".test-highlight-result");
          await expect(result.getByText("Don't Apply Highlight", { exact: true })).toBeVisible();
          await expect(result.locator(".test-color-preview")).toHaveText("#AABBCC");
        }
        await editor.getByRole("button", { name: "Save", exact: true }).click();
        await expect(group.getByRole("button", { name: "Edit Second" })).toBeVisible();
        const policies = await fx.worker.evaluate(async (highlights) => {
          const saved = (await chrome.storage.local.get("kosmore.settings"))[
            "kosmore.settings"
          ] as import("../../src/shared/types").Settings;
          return highlights ? saved.highlightPolicies : saved.salesPricingPolicies;
        }, highlights);
        const original = policies.find((p: { id: string }) => p.id === source.id);
        const copy = policies.at(-1)!;
        expect(original).toMatchObject(source);
        expect(copy).toMatchObject({
          ...source,
          id: expect.any(String),
          name: "Second",
          isDefault: false,
          rules: source.rules.map((rule) => ({ ...rule, id: expect.any(String) })),
        });
        expect(copy.id).not.toBe(source.id);
        expect(copy.rules.map((r: { id: string }) => r.id)).not.toContain("first");
        expect(copy.rules.map((r: { id: string }) => r.id)).not.toContain("second");
      } finally {
        await options.close();
      }
    },
  );
}

test("an observed #1 sale supplies the same confirmed price for a live copy and its policy test", async () => {
  const id = "1478";
  const native = card(id);
  native.name = "Number One Fixture";
  const policy = {
    id: "last",
    name: "Last matching sale",
    isDefault: true,
    rules: [
      {
        id: "r",
        name: "Price",
        enabled: true,
        expression: { version: 1, source: "return Card.LastSale;" },
      },
    ],
  };
  const service = await mockServiceCard(fx.worker, parseServicesCard(serviceDetails(id), id));
  const detailPath = "**/api/collection/" + id;
  const historyPath = "**/api/cards/" + id + "/prices?finish=plain";
  const sellUrl = "https://kosmora.io/market/sell?subject=" + id + "&instance=" + COPY_A;
  const data = prices(2);
  const soldAt = "2026-10-08T20:15:00Z";
  Object.assign(data.prices.sales[0], { numberOne: true, price: "7300000000", soldAt });
  Object.assign(data.prices.sales[1], {
    numberOne: false,
    price: "8000000",
    soldAt: "2026-11-11T12:00:00Z",
  });
  let requests = 0;
  await fx.page.route(detailPath, (route) =>
    route.fulfill({
      json: {
        ...native,
        copies: native.copies.map((copy) => ({ ...copy, serial: 1, numberOne: true })),
      },
    }),
  );
  await fx.page.route(historyPath, (route) => {
    requests++;
    return route.fulfill({ json: data });
  });
  const options = await fx.context.newPage();
  try {
    await fx.pulsarSettings({
      salesOverlaysEnabled: true,
      salesCustomPricingEnabled: true,
      salesPricingPolicies: [policy],
    });
    await fx.page.goto("https://kosmora.io/collection");
    await fx.verifyGameAccount(fx.page);
    await fx.page.evaluate(async (id) => {
      await (await fetch("/api/collection/" + id)).json();
      await (await fetch("/api/cards/" + id + "/prices?finish=plain")).json();
    }, id);
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#sales-overlay`);
    await options.getByRole("button", { name: "Edit Last matching sale" }).click();
    await options.getByRole("tab", { name: "Test", exact: true }).click();
    const picker = options.getByRole("combobox", { name: "Test card" });
    await picker.fill("number one fixture");
    await options.getByRole("option").filter({ hasText: COPY_A }).click();
    await options.getByText("Card values and overrides", { exact: true }).click();
    await expect(options.getByLabel("Card.IsNumberOne", { exact: true })).toHaveValue("true");
    await expect(
      options.getByLabel("Override Card.IsNumberOne", { exact: true }),
    ).not.toBeChecked();
    await expect(options.getByLabel("Card.LastSale", { exact: true })).toHaveValue("7300");
    await expect(options.getByLabel("Card.LastSaleDate", { exact: true })).toHaveValue(soldAt);
    await fx.page.route(sellUrl, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: singleSellFixture(id).replace("<h3", '<span class="kc-no1">#1</span><h3'),
      }),
    );
    await fx.page.goto(sellUrl);
    await fx.page.getByRole("button", { name: "Custom Pricing", exact: true }).click();
    await expect(fx.page.getByTestId("sell-start")).toHaveValue("7300");
    expect(requests).toBe(1);
  } finally {
    await options.close();
    await fx.page.unroute(detailPath);
    await fx.page.unroute(historyPath);
    await fx.page.unroute(sellUrl);
    await service.evaluate((remove) => remove());
  }
});

test("renaming a compatible function from Highlights updates both policy libraries", async () => {
  const expression = (source: string) => ({ version: 1, source });
  const helper = (name: string, source: string) => ({
    name,
    source,
    returns: "boolean",
    description: "",
  });
  const policy = (name: string, source: string) => ({
    name,
    id: name,
    isDefault: true,
    rules: [{ id: "rule", name: "Check", enabled: true, expression: expression(source) }],
  });
  await fx.pulsarSettings({
    salesPricingFunctions: [
      helper("Matches", "return Card.IsShiny;"),
      helper("PriceOnly", "return !IsNull(CurrentPrice);"),
    ],
    salesPricingPolicies: [policy("Sale", "if (Matches()) { return 10; }")],
    highlightPolicies: [{ ...policy("Glow", "return Matches();"), defaultColor: "#ABC" }],
  });
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#card-overlays`);
    await options.locator("#card-overlays").getByRole("button", { name: "Edit Glow" }).click();
    await options.getByRole("button", { name: "Edit Check" }).click();
    const rule = options.getByRole("dialog", { name: "Edit Rule", exact: true });
    await rule.getByRole("tab", { name: "Expression Editor" }).click();
    await expect(rule.getByRole("button", { name: "Edit function PriceOnly" })).toHaveCount(0);
    await rule.getByRole("button", { name: "Edit function Matches" }).click();
    const edit = options.getByRole("dialog", { name: "Edit Function", exact: true });
    await edit.getByLabel("Function name", { exact: true }).fill("ShinyCopy");
    await edit.getByRole("button", { name: "Save", exact: true }).click();
    await expect(rule.getByLabel("Rule script")).toHaveValue("return ShinyCopy();");
    const saved = await fx.worker.evaluate(async () => {
      const s = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as import("../../src/shared/types").Settings;
      return [s.salesPricingPolicies, s.highlightPolicies].map(
        (policies) => policies[0].rules[0].expression?.source,
      );
    });
    expect(saved).toEqual(["if (ShinyCopy()) { return 10; }", "return ShinyCopy();"]);
  } finally {
    await options.close();
  }
});

test("Collection and Albums price warnings have separate entries and finish thresholds", async () => {
  const details = serviceDetails("42");
  details.sales.plain.lastSale.price = "10500000";
  const service = await mockServiceCard(fx.worker, parseServicesCard(details, "42"));
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#card-overlays`);
    const group = options.locator("#card-overlays");
    const master = group.getByLabel("Show Price Warning", { exact: true });
    const fusion = group.getByRole("group", { name: "Fusion price warning", exact: true });
    await expect(fusion.getByLabel("Fusion threshold")).toBeVisible();
    await expect(fusion.getByRole("checkbox")).toHaveCount(0);
    const list = group.getByRole("group", { name: "Warn In" });
    const collection = list.getByRole("button", { name: "Remove Collection" });
    const albums = list.getByRole("button", { name: "Remove Albums" });
    await expect(collection).toHaveCount(0);
    await expect(albums).toHaveCount(0);
    await expect(group.getByLabel("Collection threshold")).toHaveCount(0);
    await list.getByLabel("Add location").selectOption({ label: "Collection" });
    await group.getByLabel("Collection threshold").fill("10");
    await list.getByLabel("Add location").selectOption({ label: "Albums" });
    await group.getByLabel("Albums threshold").fill("10.5");
    await group.getByLabel("Albums threshold").blur();
    await expect(group.getByRole("status")).toContainText("Saved.");
    await fx.page.goto("https://kosmora.io/collection");
    await expect(fx.page.locator("[data-kosmore-collection-price-warning]").first()).toHaveCSS(
      "outline-color",
      "rgb(255, 69, 79)",
    );
    for (const suffix of ["", "/fixture"]) {
      const url = "https://kosmora.io/albums" + suffix;
      const card = suffix ? face() : `<div class="album-fan" aria-hidden="true">${face()}</div>`;
      await fx.page.route(url, (route) =>
        route.fulfill({ contentType: "text/html", body: `<main>${card}</main>` }),
      );
      await fx.page.goto(url);
      const target = fx.page.locator("main .kc-article");
      await group.getByLabel("Albums threshold").fill("10.499999");
      await group.getByLabel("Albums threshold").blur();
      await expect(target).toHaveAttribute("data-kosmore-albums-price-warning", "");
      await group.getByLabel("Albums threshold").fill("10.5");
      await group.getByLabel("Albums threshold").blur();
      await expect(target).not.toHaveAttribute("data-kosmore-albums-price-warning");
      await fx.page.unroute(url);
    }
    await master.uncheck();
    await expect(albums).toBeDisabled();
    await fx.page.goto("https://kosmora.io/collection");
    await expect(fx.page.locator("[data-kosmore-collection-price-warning]")).toHaveCount(0);
    await options.reload();
    await expect(master).not.toBeChecked();
    await expect(collection).toBeVisible();
    await expect(group.getByLabel("Collection threshold")).toHaveValue("10");
  } finally {
    await service.evaluate((remove) => remove());
    await options.close();
  }
});

for (const surface of ["pack summary", "Fusion results"]) {
  test(`${surface} recolors only New For You frames with a price warning`, async () => {
    const pack = surface === "pack summary";
    const url = pack
      ? "https://kosmora.io/packs/open?newFrame=1"
      : "https://kosmora.io/fusion?newFrame=1";
    const framed = (card: string, discovery = false) => `<li>
      <div class="ko-new-box ko-new-on${discovery ? " ko-new-star" : ""}">${card}</div>
      <span class="ko-new-caption${discovery ? " ko-new-disc" : ""}"><span class="ko-new-word">${discovery ? "New For Everyone" : "New For You"}</span></span>
    </li>`;
    const body = `<style>
      .ko-new-on::after { content:""; border:1.5px solid #ffe7a0; --ring:0 0 8px gold; box-shadow:var(--ring) }
      .ko-new-caption { color:#ffe29a }
    </style><main class="${pack ? "ko-summary" : "fu-screen"}"><ul class="${pack ? "ko-grid" : "fh-grid"}">
      ${framed(face())}${framed(face("42", "Northern Lights", "kc-rare kc-fa"))}${framed(face(), true)}
    </ul></main>`;
    const cached = await mockServiceCard(fx.worker, parseServicesCard(serviceDetails("42"), "42"));
    await fx.page.route(url, (route) => route.fulfill({ contentType: "text/html", body }));
    try {
      await fx.pulsarSettings({
        packShowPriceWarning: true,
        packWarningThreshold: 1,
        fusionWarningThreshold: 1,
      });
      await fx.page.goto(url);
      const cards = fx.page.locator("main li");
      const warning = pack
        ? "data-kosmore-pack-price-warning"
        : "data-kosmore-fusion-price-warning";
      await expect(fx.page.locator(`[${warning}]`)).toHaveCount(2);
      const frameColor = (index: number) =>
        cards
          .nth(index)
          .locator(".ko-new-box")
          .evaluate((frame) => getComputedStyle(frame, "::after").borderTopColor);
      const words = cards.locator(".ko-new-word");
      await expect(words.nth(0)).toHaveCSS("color", "rgb(255, 69, 79)");
      expect(await frameColor(0)).toBe("rgb(255, 69, 79)");
      for (const index of [1, 2]) {
        await expect(words.nth(index)).toHaveCSS("color", "rgb(255, 226, 154)");
        expect(await frameColor(index)).toBe("rgb(255, 231, 160)");
      }
      await fx.pulsarSettings({ showPriceWarning: false });
      await expect(words.first()).toHaveCSS("color", "rgb(255, 226, 154)");
      expect(await frameColor(0)).toBe("rgb(255, 231, 160)");
    } finally {
      await fx.page.unroute(url);
      await cached.evaluate((remove) => remove());
    }
  });
}

test("Pack Openings price warning uses its own saved threshold only on summary cards", async () => {
  const details = serviceDetails("42");
  details.sales.plain.lastSale.price = "200000001";
  const cached = await mockServiceCard(fx.worker, parseServicesCard(details, "42"));
  const options = await fx.context.newPage();
  const route = "**/packs/open?packPriceWarning=1";
  const html = fx.fixture("summary").replace("</main>", face() + "</main>");
  await fx.page.route(route, (r) => r.fulfill({ contentType: "text/html", body: html }));
  try {
    await fx.pulsarSettings({ fusionWarningThreshold: 900 });
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#card-overlays`);
    const pack = options.locator("#pack-openings");
    const overlays = options.locator("#card-overlays");
    const picker = overlays.getByRole("group", { name: "Warn In" }).getByLabel("Add location");
    const threshold = overlays.getByLabel("Pack Openings threshold");
    await expect(threshold).toHaveCount(0);
    await fx.page.goto("https://kosmora.io/packs/open?packPriceWarning=1");
    const warned = fx.page.locator("[data-kosmore-pack-price-warning]");
    await expect(warned).toHaveCount(0);
    await picker.selectOption({ label: "Pack Openings" });
    await expect(threshold).toHaveValue("200");
    const first = fx.page.locator(".ko-grid > li").first();
    await expect(first.locator("[data-kosmore-pack-price-warning]")).toHaveCSS(
      "outline-color",
      "rgb(255, 69, 79)",
    );
    await expect(fx.page.locator("main > [data-kosmore-pack-price-warning]")).toHaveCount(0);
    await fx.page
      .locator(".ko-grid > li")
      .nth(1)
      .locator(".kc")
      .evaluate((node) => node.classList.add("kc-fa"));
    await expect(warned).toHaveCount(1);
    await threshold.fill("200.000001");
    await threshold.press("Enter");
    await expect(warned).toHaveCount(0);
    await threshold.fill("7");
    await threshold.press("Enter");
    await expect(warned).toHaveCount(1);
    await fx.pulsarSettings({ useMedianOverlayPrice: true });
    await expect(warned).toHaveCount(0);
    await options.reload();
    await expect(threshold).toHaveValue("7");
    await expect(options.locator("#fusion-warning-threshold")).toHaveValue("900");
    await threshold.fill("6");
    await threshold.press("Enter");
    await expect(warned).toHaveCount(1);
    const master = pack.getByRole("switch", { name: "Enable pack openings" });
    await master.uncheck();
    await expect(warned).toHaveCount(0);
    await master.check();
    await expect(warned).toHaveCount(1);
    await fx.page.evaluate(() => history.pushState({}, "", "/collection"));
    await expect(warned).toHaveCount(0);
  } finally {
    await options.close();
    await cached.evaluate((remove) => remove());
    await fx.page.unroute(route);
  }
});

test("Fusion What Goes suppresses hover before a review card's tooltip button mounts", async () => {
  const url = "https://kosmora.io/fusion?reviewLoading=1";
  await fx.page.route(url, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<dialog open aria-label="What Goes"><ul data-testid="mf-list">
      <li>${face()}</li><li><a href="/card/43">Loading card</a></li>
      </ul></dialog>`,
    }),
  );
  try {
    await fx.page.goto(url);
    const tiles = fx.page.locator("dialog li");
    await expect(tiles.first().getByRole("button")).toBeVisible();
    const loadingCard = tiles.last().getByRole("link");
    await expect(tiles.last().getByRole("button")).toHaveCount(0);
    await loadingCard.hover();
    await loadingCard.focus();
    await fx.page.waitForTimeout(250);
    const popup = fx.page.locator("#kosmore-root");
    await expect(popup).toHaveCount(0);
    await loadingCard.evaluate(
      (link, html) => {
        link.innerHTML = html;
      },
      face("43", "Voyager"),
    );
    await loadingCard.getByRole("button", { name: "Open card tooltip for Voyager" }).click();
    await expect(popup).toContainText("Voyager");
  } finally {
    await fx.page.unroute(url);
  }
});

test("card tooltip stacks quest and friend badges beside the card name", async () => {
  const details = serviceDetails("42");
  const fixture = await mockServiceCard(
    fx.worker,
    parseServicesCard(
      {
        ...details,
        card: { ...details.card, families: card().families, quests: [{ id: "aurora" }] },
      },
      "42",
    ),
  );
  try {
    await fx.worker.evaluate(() =>
      chrome.storage.local.set({
        "kosmore.friend.fixtureplayer.batu": {
          schemaVersion: 1,
          notes: "",
          families: ["Astronomy"],
        },
      }),
    );
    await fx.page.goto("https://kosmora.io/collection");
    await fx.page.locator(".kc-article").hover();
    const popup = fx.page.locator("#kosmore-root");
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    const bar = popup.locator(".title-bar");
    const title = popup.getByRole("heading", { name: "Northern Lights" });
    const families = popup.getByRole("list", { name: "Card families" });
    await expect(families).toContainText("Astronomy");
    for (const width of [440, 160]) {
      await fx.pulsarSettings({
        popupWidth: width,
        popupHeight: width === 160 ? 120 : 600,
        showFriendInterestOverlay: false,
        showQuestOverlay: false,
      });
      await expect.poll(async () => (await popup.boundingBox())!.width).toBe(width);
      const stack = popup.locator(".header-signals");
      await expect(stack).toBeHidden();
      const identityBox = (await popup.locator(".header-identity").boundingBox())!;
      expect((await title.boundingBox())!.width).toBeCloseTo(identityBox.width, 0);
      await fx.pulsarSettings({ showFriendInterestOverlay: true, showQuestOverlay: true });
      const quest = stack.locator(".quest"),
        friend = stack.locator(".friend");
      await expect(quest).toBeVisible();
      await expect(friend).toBeVisible();
      const [questBox, friendBox, popOut, pin, close] = await Promise.all(
        [
          quest,
          friend,
          bar.getByLabel("Pop out card tooltip"),
          bar.getByLabel("Unpin popup"),
          bar.getByLabel("Close KosMore popup"),
        ].map(async (control) => (await control.boundingBox())!),
      );
      const row = (await bar.boundingBox())!;
      expect(popOut.x).toBeCloseTo(row.x, 0);
      expect(pin.x + pin.width).toBeLessThanOrEqual(close.x);
      expect(close.x + close.width).toBeCloseTo(row.x + row.width, 0);
      const titleBox = (await title.boundingBox())!;
      expect(titleBox.x + titleBox.width).toBeLessThan(questBox.x);
      expect(questBox.y).toBeCloseTo(titleBox.y, 0);
      expect(friendBox.y).toBeGreaterThanOrEqual(questBox.y + questBox.height);
      expect(friendBox.x + friendBox.width / 2).toBeCloseTo(questBox.x + questBox.width / 2, 0);
      expect((await stack.boundingBox())!.width).toBeCloseTo(questBox.width, 0);
      expect((await families.boundingBox())!.width).toBeCloseTo(identityBox.width, 0);
      await popup.screenshot({ path: test.info().outputPath(`title-bar-${width}.png`) });
      await fx.pulsarSettings({ showFriendInterestOverlay: false });
      await expect(friend).toHaveCount(0);
      expect((await title.boundingBox())!.width).toBeCloseTo(titleBox.width, 0);
      await fx.pulsarSettings({ showQuestOverlay: false, showFriendInterestOverlay: true });
      await expect(quest).toHaveCount(0);
      await expect(friend).toBeVisible();
      expect((await stack.boundingBox())!.width).toBeCloseTo(friendBox.width, 0);
      expect((await friend.boundingBox())!.y).toBeCloseTo(titleBox.y, 0);
    }
    await fx.pulsarSettings({ popOutMode: "window", showQuestOverlay: true });
    const opened = fx.context.waitForEvent("page");
    await bar.getByLabel("Pop out card tooltip").click();
    const detached = await opened;
    try {
      const identity = detached.locator("#kosmore-root .header-identity");
      await expect(identity.getByRole("heading", { name: "Northern Lights" })).toBeVisible();
      await expect(identity.locator(".quest")).toBeVisible();
      await expect(identity.locator(".friend")).toBeVisible();
      const detachedTitle = (await identity.getByRole("heading").boundingBox())!;
      const detachedQuest = (await identity.locator(".quest").boundingBox())!;
      expect(detachedTitle.x + detachedTitle.width).toBeLessThan(detachedQuest.x);
      expect((await identity.locator(".friend").boundingBox())!.y).toBeGreaterThanOrEqual(
        detachedQuest.y + detachedQuest.height,
      );
    } finally {
      await detached.close();
    }
  } finally {
    await fixture.evaluate((remove) => remove());
  }
});

test("Fusion pop-out switches independently control hover and outside clicks", async () => {
  const url = "https://kosmora.io/fusion?popout=1";
  await fx.page.route(url, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<style>.kc-article{width:120px;height:120px}.kc-img{width:70px}</style>
      <dialog open aria-label="What Goes"><ul data-testid="mf-list">
      <li>${face()}</li><li>${face("43", "Voyager")}</li></ul>
      <button aria-pressed="false" onclick="this.setAttribute('aria-pressed','true')">Keep</button></dialog>`,
    }),
  );
  let detached: Page | undefined;
  try {
    await fx.pulsarSettings({
      popOutMode: "window",
      useOverlayButtonInsteadOfHover: true,
      outsideClickClosesTooltipOnly: true,
    });
    await fx.page.goto(url);
    const cards = fx.page.locator("dialog article");
    await fx.tooltipButton().click();
    const opened = fx.context.waitForEvent("page");
    await fx.page.getByRole("button", { name: "Pop out card tooltip" }).click();
    detached = await opened;
    await expect(detached.getByRole("heading", { name: "Northern Lights" })).toBeVisible();
    await expect(fx.tooltipButtonLayer()).toHaveCount(0);
    await cards.last().hover();
    await expect(detached.getByRole("heading", { name: "Voyager" })).toBeVisible();
    const keep = fx.page.getByRole("button", { name: "Keep", exact: true });
    await keep.click();
    await expect(keep).toHaveAttribute("aria-pressed", "true");
    await expect(detached.getByRole("heading", { name: "Voyager" })).toBeVisible();
    await fx.pulsarSettings({ fusionReviewOverlayButtonDisableWhenPoppedOut: false });
    await fx.tooltipButton().click();
    await expect(detached.getByRole("heading", { name: "Northern Lights" })).toBeVisible();
    await fx.pulsarSettings({ fusionReviewOutsideClickOnlyDisableWhenPoppedOut: false });
    await keep.evaluate((el) => el.setAttribute("aria-pressed", "false"));
    await keep.click();
    await expect(keep).toHaveAttribute("aria-pressed", "false");
    await expect(detached.getByText("Inspect a card in Kosmora to show it here.")).toBeVisible();
    await keep.click();
    await expect(keep).toHaveAttribute("aria-pressed", "true");
    await fx.pulsarSettings({ fusionReviewOverlayButtonDisableWhenPoppedOut: true });
    await expect(fx.tooltipButtonLayer()).toHaveCount(0);
    await detached.close();
    await expect(fx.tooltipButton()).toBeVisible();
  } finally {
    if (detached && !detached.isClosed()) await detached.close();
    await fx.page.unroute(url);
  }
});

test("Fusion price warnings cover both modes and results, with review-only tooltip controls", async () => {
  const details = serviceDetails("42");
  details.sales.plain.lastSale.price = "200000001";
  const fixture = await mockServiceCard(fx.worker, parseServicesCard(details, "42"));
  const path = "https://kosmora.io/fusion*";
  await fx.page.route(path, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `
    <style>.kc-article,.pick{width:120px;height:170px;position:relative}.kc-img{width:80px}.pick-hit{position:absolute;inset:0}.mf-sheet{width:500px}</style>
    <main class="fu-screen">${face()}</main>
    <button onclick="document.querySelector('dialog').showModal()">See them all and keep some</button>
    <dialog class="mf-sheet"><ul data-testid="mf-list"><li><div class="pick">${face()}
    <button class="pick-hit" aria-pressed="false" onclick="this.setAttribute('aria-pressed','true')">Keep card</button></div></li></ul>
    <button onclick="this.closest('dialog').close()">Done</button></dialog>`,
    }),
  );
  try {
    const warn = "[data-kosmore-fusion-price-warning]";
    for (const mode of ["one", "many"]) {
      await fx.page.goto(`https://kosmora.io/fusion?mode=${mode}`);
      await expect(fx.page.locator("main .kc-article")).toHaveCSS(
        "outline-color",
        "rgb(255, 69, 79)",
      );
      await expect(fx.page.locator("main [data-kosmore-tooltip-buttons]")).toHaveCount(0);
    }
    await fx.page.getByText("See them all and keep some").click();
    const dialog = fx.page.locator("dialog");
    await expect(dialog.locator(warn)).toBeVisible();
    await fx.pulsarSettings({ useMedianOverlayPrice: true });
    await expect(fx.page.locator(warn)).toHaveCount(0);
    await fx.pulsarSettings({ fusionWarningThreshold: 6 });
    await expect(dialog.locator(warn)).toBeVisible();
    await fx.pulsarSettings({ useMedianOverlayPrice: false, fusionWarningThreshold: 200 });
    const keep = dialog.getByRole("button", { name: "Keep card" });
    await keep.hover();
    await fx.page.waitForTimeout(200);
    const popup = fx.page.locator("#kosmore-root");
    await expect(popup).toHaveCount(0);
    await dialog.getByRole("button", { name: "Open card tooltip for Northern Lights" }).click();
    await expect(popup).toBeVisible();
    await keep.click();
    await expect(popup).toHaveCount(0);
    await expect(keep).toHaveAttribute("aria-pressed", "false");
    await keep.click();
    await expect(keep).toHaveAttribute("aria-pressed", "true");
    await fx.pulsarSettings({
      fusionReviewOverlayButton: false,
      fullScreenCenteredOnOpen: true,
    });
    await expect(dialog.locator("[data-kosmore-tooltip-buttons]")).toHaveCount(0);
    await fx.page.mouse.move(0, 0);
    await keep.hover();
    await expect(popup).toHaveAttribute("data-full-screen", "");
    await fx.page.mouse.click(12, 12);
    await expect(popup).toHaveCount(0);
    await dialog.getByText("Done").click();
    for (const surface of ["fu-result", "fh-grid"]) {
      await fx.page.locator("main").evaluate(
        (main, { surface, html }) => {
          main.innerHTML = `<div class="${surface}">${html}</div>`;
        },
        { surface, html: face() },
      );
      await expect(fx.page.locator(`.${surface} ${warn}`)).toBeVisible();
      await expect(fx.page.locator(`.${surface} [data-kosmore-tooltip-buttons]`)).toHaveCount(0);
    }
    const resultFace = fx.page.locator("main .kc");
    await resultFace.evaluate((card) => card.classList.add("kc-fa"));
    await expect(fx.page.locator("main").locator(warn)).toHaveCount(0);
    await resultFace.evaluate((card) => card.classList.remove("kc-fa"));
    await expect(fx.page.locator("main").locator(warn)).toBeVisible();
    await fx.pulsarSettings({ fusionSettingsEnabled: false, useOverlayButtonInsteadOfHover: true });
    await expect(fx.page.locator(warn)).toHaveCount(0);
    await expect(fx.page.locator("main [data-kosmore-tooltip-buttons]")).toBeVisible();
    await fx.pulsarSettings({ fusionSettingsEnabled: true, fusionWarningThreshold: 200.000001 });
    await expect(fx.page.locator(warn)).toHaveCount(0);
    await fx.pulsarSettings({ fusionWarningThreshold: 200 });
    await expect(fx.page.locator("main").locator(warn)).toBeVisible();
    await fx.pulsarSettings({ cardOverlaysEnabled: false });
    await expect(fx.page.locator(warn)).toHaveCount(0);
    await fx.pulsarSettings({ cardOverlaysEnabled: true });
    await expect(fx.page.locator("main").locator(warn)).toBeVisible();
    await fx.page.evaluate(() => history.pushState({}, "", "/collection"));
    await expect(fx.page.locator(warn)).toHaveCount(0);
  } finally {
    await fixture.evaluate((remove) => remove());
    await fx.page.unroute(path);
  }
});
