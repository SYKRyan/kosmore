import { test, expect } from "@playwright/test";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();
test("Settings search focuses, filters across tabs and preserves unsaved edits at every width", async () => {
  await fx.page.goto("https://kosmora.io/collection");
  const page = await fx.context.newPage();
  await fx.mockLinkedAccount(page);
  try {
    await page.goto("chrome-extension://" + fx.extensionId + "/options.html");
    const search = page.getByRole("searchbox", { name: "Search settings" });
    await expect(search).toBeFocused();
    await expect(page.locator(".settings-nav .settings-search")).toHaveCount(1);
    const delay = page.getByLabel("Hover delay", { exact: true });
    await delay.fill("450");
    await search.fill("family recommendations");
    await expect(page.locator("#fusion")).toBeVisible();
    await expect(page.locator("#card-overlays")).toBeHidden();
    await expect(page.locator(".settings-nav-link:visible")).toHaveCount(1);
    await expect(page.getByLabel("Family Recommendations", { exact: true })).not.toBeChecked();
    const family = page.getByRole("checkbox", { name: "Family Recommendations", exact: true });
    const chase = page.getByRole("switch", { name: "Chase tools", exact: true });
    const requests = page.getByRole("switch", {
      name: "Show requested Full Art cards",
      exact: true,
    });
    await expect(family).toBeVisible();
    await expect(chase).toBeDisabled();
    await expect(requests).toBeDisabled();
    await search.fill("requested full art");
    await expect(family).toBeVisible();
    await expect(chase).toBeVisible();
    await expect(requests).toBeVisible();
    await expect(page.getByLabel("Automatically restore focuses after fusion")).toBeHidden();
    expect((await chase.boundingBox())!.x).toBeGreaterThan((await family.boundingBox())!.x);
    expect((await requests.boundingBox())!.x).toBeGreaterThan((await chase.boundingBox())!.x);
    await search.fill("friend hover delay");
    await expect(page.getByLabel("Friend hover delay", { exact: true })).toBeVisible();
    await search.fill("noresult_7xk");
    await expect(page.locator(".settings-empty")).toBeVisible();
    await expect(page.locator(".settings-nav-link:visible")).toHaveCount(0);
    await search.press("Escape");
    await expect(delay).toHaveValue("450");
    for (const width of [640, 390, 320]) {
      await page.setViewportSize({ width, height: 820 });
      await search.fill("undercut");
      await expect(page.getByLabel("Warn when my listing is undercut")).toBeVisible();
      await expect(page.getByLabel("Show quest icon on cards", { exact: true })).toBeHidden();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      ).toBeTruthy();
    }
    expect(fx.writeRequests).toBe(0);
  } finally {
    await page.close();
  }
});
test("Layout draft is isolated, both sale values open separate details and closing restores the card", async () => {
  await fx.marketData(true, { last: () => "99000000" });
  await fx.page.goto("https://kosmora.io/collection");
  const page = await fx.context.newPage();
  await fx.mockLinkedAccount(page);
  try {
    await page.goto("chrome-extension://" + fx.extensionId + "/options.html#card-overlays");
    const editor = page.locator("#card-overlays .km-layout");
    const sample = editor.getByRole("group", { name: "Sample card. Select a corner" });
    await expect(sample.getByText("Shux", { exact: true })).toBeVisible();
    await expect(editor.getByRole("checkbox", { name: "Menu + card back" })).toBeVisible();
    await expect(editor.getByRole("switch", { name: "Cancel auction" })).toBeDisabled();
    await editor.getByRole("button", { name: "Seller", exact: true }).click();
    await expect(sample.locator('[data-corner="bottomRight"] [data-kind="median"]')).toBeVisible();
    await sample.getByRole("button", { name: /^Bottom left/ }).press("Enter");
    await editor.getByRole("button", { name: "Median", exact: true }).click();
    await expect(sample.locator('[data-corner="bottomLeft"] [data-kind="median"]')).toHaveCount(1);
    await editor.getByRole("button", { name: "Undo" }).click();
    await expect(sample.locator('[data-corner="bottomRight"] [data-kind="median"]')).toBeVisible();
    const placement = sample.locator('[data-kind="median"]');
    await placement.dragTo(sample.locator('[data-corner="topLeft"]'));
    await expect(sample.locator('[data-corner="topLeft"] [data-kind="median"]')).toHaveCount(1);
    await editor.getByRole("button", { name: "Undo" }).click();
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(sample).toBeVisible();
      expect(await editor.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    }
    await page.setViewportSize({ width: 1360, height: 890 });
    await editor.getByLabel("Menu + card back").check();
    await expect(editor.getByLabel("Cancel & relist")).not.toBeChecked();
    await expect(fx.page.locator('[data-badge="lastSale"]')).toHaveCount(0);
    await page.locator("#card-overlays").getByRole("button", { name: "Save", exact: true }).click();
    await fx.page.bringToFront();
    for (const kind of ["lastSale", "median"]) {
      const badge = fx.page.locator('[data-badge="' + kind + '"]');
      await expect(badge).toBeVisible();
      await badge.press("Enter");
      const menu = fx.page.locator("[data-kosmore-card-actions]");
      await expect(menu.getByRole("link")).toHaveCount(2);
      await menu.getByRole("button", { name: "View Details" }).click();
      await expect(menu).toHaveAttribute("data-back", "");
      await expect(menu.locator("h3")).toHaveText(kind === "median" ? "Median" : "Last Sale");
      await fx.page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
    }
    expect(fx.writeRequests).toBe(0);
  } finally {
    await page.close();
  }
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
    await page.getByLabel("Family Recommendations", { exact: true }).check();
    await fx.page.bringToFront();
    await trigger.click();
    await expect(fx.page.getByText("Focus · Rare")).toBeVisible();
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
import { mockServiceCard } from "./service-card";
import { serviceDetails } from "../fixtures/services";
import { parseServicesCard } from "../../src/shared/services";

test("Cancel & relist verifies one auction and opens that instance with Sell Single pricing controls", async () => {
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
  let multiple = true;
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
          showSalesMedian: false,
          showSalesMyLastListing: false,
          showSalesLowestListing: false,
          salesCustomPricingEnabled: false,
          salesQuickPricesEnabled: false,
          salesQuickPrices: [22],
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
              state: deleted ? "available" : "listed",
              auction_id: deleted ? null : own.id,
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
    await panel.getByRole("button", { name: "Choose listing (2)" }).click();
    await expect(panel.getByText("Cancel & relist", { exact: true })).toHaveCount(0);
    await panel.getByRole("button", { name: /^#202/ }).click();
    await expect(panel.getByText(/Bids received/)).toBeVisible();
    await panel.getByRole("button", { name: /^#201/ }).click();
    await panel.getByText("Cancel & relist", { exact: true }).click();
    await expect(panel).toContainText("#201");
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
    await panel.getByText("Confirm Cancel & relist").click();
    await expect(panel).toContainText("auction changed");
    expect(deleted).toBe(0);
    bids = 0;
    await fx.page.keyboard.press("Escape");
    await open();
    await panel.getByText("Confirm Cancel & relist").click();
    await expect(fx.page).toHaveURL("https://kosmora.io/market/sell?subject=42&instance=" + COPY_A);
    expect(deleted).toBe(1);
    const widget = fx.page.locator("[data-kosmore-sales-overlay]");
    for (const name of [/^Last Sale/, /^Lowest Listed/, /^Median/])
      await expect(widget.getByRole("button", { name })).toBeVisible();
    await expect(widget.getByText(/^My Last Listing/)).toBeVisible();
    await expect(widget.getByRole("button", { name: /Custom Pricing/i })).toBeVisible();
    await widget.locator("button.quick-price").click();
    await expect(fx.page.getByTestId("sell-start")).toHaveValue("22");
    await expect(fx.page.locator("body")).not.toHaveAttribute("data-submitted", "true");
    await fx.page.reload();
    await expect(widget.getByRole("button", { name: /^Last Sale/ })).toBeVisible();
    await expect(widget.locator("button.quick-price")).toHaveCount(0);
    await expect(widget.getByText(/^Median/)).toHaveCount(0);
  } finally {
    await mock.evaluate((remove) => remove());
  }
});

test("Mass Focus previews without writing, restores once after the haul and detects a chase past 500", async () => {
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
    expect(writes).toHaveLength(0);
    await fx.page.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(fx.page.getByRole("button", { name: "Restore previous focuses" })).toBeEnabled();
    await fx.page.evaluate(async () => {
      await (await fetch("/api/fusion/mass", { method: "POST" })).json();
    });
    await expect(fx.page.getByText("Checking fusion results…")).toBeVisible();
    expect(writes).toEqual([["animals.fish"]]);
    await fx.page.evaluate(() => {
      document
        .querySelector("main")!
        .insertAdjacentHTML(
          "beforeend",
          '<div data-testid="fusion-haul"><div class="fh-head">Results</div></div>',
        );
    });
    await expect(fx.page.getByText("Restored · none")).toBeVisible();
    await expect(fx.page.getByText("Card 42 · Full Art #1 × 1")).toBeVisible();
    await fx.page.getByRole("button", { name: "Keep chasing" }).click();
    expect(writes).toEqual([["animals.fish"], []]);
  } finally {
    await mock.evaluate((cleanup) => cleanup());
  }
});

test("Requested Full Art is independently gated, and confirming a chase never applies pack focuses", async () => {
  let requests = 0;
  await fx.page.route("**/api/atlas?**", (r) =>
    r.fulfill({ json: { items: [{ subjectId: "53", name: "Red maple" }] } }),
  );
  await fx.page.route("**/api/full-art-requests", (r) => {
    requests++;
    return r.fulfill({
      json: { requests: [{ subjectId: "42", status: "drawn", card: { name: "Aurora" } }] },
    });
  });
  await fx.page.goto("https://kosmora.io/collection");
  await fx.verifyGameAccount(fx.page);
  const page = await fx.context.newPage();
  await fx.mockLinkedAccount(page);
  try {
    await page.goto("chrome-extension://" + fx.extensionId + "/options.html#fusion");
    const group = page.locator("#fusion");
    for (const label of ["Family Recommendations", "Chase tools"])
      await group.getByLabel(label, { exact: true }).check();
    const manage = group.getByRole("button", { name: "Manage pack focuses and chase cards" });
    await manage.click();
    await expect(group.getByLabel("Add pack family")).toBeVisible();
    expect(requests).toBe(0);
    await group.getByLabel("Find a card by name or ID").fill("maple");
    await expect(group.getByText("Red maple")).toBeVisible();
    await group.getByLabel("Show requested Full Art cards", { exact: true }).check();
    await manage.click();
    await expect(group.getByText("Aurora · Full Art requested · drawn")).toBeVisible();
    await group.getByRole("button", { name: "Add", exact: true }).click();
    await expect(group.getByRole("button", { name: "Apply now" })).toBeDisabled();
    await group.getByRole("button", { name: "Confirm order" }).click();
    await expect(group.getByText("Priority saved.")).toBeVisible();
    await page.reload();
    await manage.click();
    await expect(group.getByText(/1\. Aurora · Full Art/)).toBeVisible();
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
