import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

import { ALBUM_A, ALBUM_B, COPY_A, face } from "../fixtures/data";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();

test("feature switches save immediately and disabled settings groups are read-only", async () => {
  await fx.page.goto("https://kosmora.io/collection");
  const options = await fx.context.newPage();
  await fx.mockLinkedAccount(options);
  const groups = [
    ["hover-tooltip", "Enable card hover tooltips", "Hover delay"],
    ["pinned-albums", "Enable pinned albums", "Search albums"],
    ["stat-boxes", "Enable stat boxes", "Show Min Price"],
    ["friend-tooltip", "Enable friend tooltip", "Friend hover delay"],
    ["social-reminders", "Enable social reminders", "Show on social page"],
    ["trade-reminders", "Enable trade reminders", "Show possible interest counts"],
    ["card-overlays", "Enable card overlays", "Show sale history icon on cards"],
    ["sales-overlay", "Enable sales overlay", "Show Last Sale price"],
  ];
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#pinned-albums`);
    await expect(options.getByRole("button", { name: "Move up Favourites" })).toBeVisible();
    const showGroup = async (id: string) => {
      const tab = options.locator("#" + id + "-tab");
      if (await tab.count()) await tab.click();
    };
    const checkDisabled = async (id: string) => {
      await showGroup(id);
      const group = options.locator(`#${id}`);
      await expect(group).toHaveClass(/settings-group-disabled/);
      await expect(group.locator(".settings-group-state")).toHaveText("Disabled");
      await expect(group.locator(".settings-group-state")).toBeVisible();
      await expect(group.locator(".settings-group-heading").getByRole("switch")).toBeEnabled();
      const controls = await group.locator("fieldset").locator("input,button,select").all();
      expect(controls.length).toBeGreaterThan(0);
      for (const control of controls) await expect(control).toBeDisabled();
      for (const button of await group.locator(".savebar button").all())
        await expect(button).toBeDisabled();
    };
    for (const [id, label, editable] of groups) {
      await showGroup(id);
      const group = options.locator(`#${id}`);
      await group.getByRole("switch", { name: label, exact: true }).uncheck();
      await checkDisabled(id);
      await expect(group.getByRole("status")).toContainText("Saved.");
      await group.getByRole("switch", { name: label, exact: true }).check();
      await expect(group.getByLabel(editable, { exact: true })).toBeEnabled();
      await expect(group.locator(".settings-group-state")).toBeHidden();
      await group.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(group.getByRole("switch", { name: label, exact: true })).toBeChecked();
      await group.getByRole("switch", { name: label, exact: true }).uncheck();
      await expect(group.getByRole("status")).toContainText("Saved.");
      await checkDisabled(id);
    }
    await options.reload();
    await options.locator("#pinned-albums").scrollIntoViewIfNeeded();
    await expect(options.getByRole("button", { name: "Move up Favourites" })).toBeDisabled();
    for (const [id] of groups) await checkDisabled(id);
    await expect(options.getByLabel("KosMore Services API base URL")).toBeEnabled();
    await mkdir("test-results/screenshots", { recursive: true });
    await options.getByRole("link", { name: "Hover Tooltip", exact: true }).click();
    await options.screenshot({
      path: "test-results/screenshots/settings-disabled-desktop.png",
    });
    await options.setViewportSize({ width: 390, height: 900 });
    await options.screenshot({
      path: "test-results/screenshots/settings-disabled-390.png",
    });
    expect(await options.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    expect(fx.writeRequests).toBe(0);
  } finally {
    await options.close();
  }
});
test("feature switches preserve drafts, recover from storage failures, and stay in sync across settings tabs", async () => {
  const options = await fx.context.newPage(),
    other = await fx.context.newPage();
  try {
    for (const tab of [options, other])
      await tab.goto(`chrome-extension://${fx.extensionId}/options.html`);
    await expect(options.getByLabel("Hover delay", { exact: true })).toHaveValue("100");
    const group = options.locator("#hover-tooltip"),
      toggle = group.getByRole("switch", {
        name: "Enable card hover tooltips",
        exact: true,
      });
    await options.getByLabel("Hover delay", { exact: true }).fill("");
    await options.getByLabel("Tooltip width", { exact: true }).fill("720");
    await toggle.uncheck();
    await expect(group.getByRole("status")).toContainText("Saved.");
    await expect(other.getByLabel("Enable card hover tooltips", { exact: true })).not.toBeChecked();
    await expect(
      other.locator("#hover-tooltip").getByRole("button", { name: "Save", exact: true }),
    ).toBeDisabled();
    const stored = await fx.worker.evaluate(
      async () => (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"],
    );
    expect(stored).toMatchObject({
      enabled: false,
      hoverDelayMs: 100,
      popupWidth: 440,
    });
    await toggle.check();
    await expect(options.getByLabel("Hover delay", { exact: true })).toBeEnabled();
    await expect(options.getByLabel("Hover delay", { exact: true })).toHaveValue("");
    await expect(options.getByLabel("Tooltip width", { exact: true })).toHaveValue("720");
    await group
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(toggle).toBeChecked();
    await expect(options.getByLabel("Hover delay", { exact: true })).toHaveValue("100");
    await expect(options.getByLabel("Tooltip width", { exact: true })).toHaveValue("440");
    await options.evaluate(() => {
      const original = chrome.storage.local.set.bind(chrome.storage.local);
      let fail = true;
      chrome.storage.local.set = ((items: Record<string, unknown>) => {
        if (fail) {
          fail = false;
          return Promise.reject(new Error("Fixture storage failure"));
        }
        return original(items);
      }) as typeof chrome.storage.local.set;
    });
    // A failed save restores the checked state before Playwright's uncheck assertion.
    await toggle.click();
    await expect(group.getByRole("status")).toContainText("Could not save the feature switch");
    await expect(toggle).toBeChecked();
    await expect(toggle).toBeEnabled();
    await expect(group.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
    await toggle.uncheck();
    await expect(group.getByRole("status")).toContainText("Saved.");
    await expect(toggle).not.toBeChecked();
  } finally {
    await options.close();
    await other.close();
  }
});

test("queued feature switches and group saves retain every change", async () => {
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
    await expect(options.getByLabel("Hover delay", { exact: true })).toHaveValue("100");
    await options.evaluate(() => {
      const original = chrome.storage.local.set.bind(chrome.storage.local);
      const held = new Promise<void>((resolve) => {
        (window as unknown as { releaseSettingsWrite: () => void }).releaseSettingsWrite = resolve;
      });
      chrome.storage.local.set = (async (items: Record<string, unknown>) => {
        await held;
        await original(items);
      }) as typeof chrome.storage.local.set;
    });
    const tooltip = options.locator("#hover-tooltip"),
      overlays = options.locator("#card-overlays"),
      sales = options.locator("#sales-overlay");
    await tooltip
      .getByRole("switch", { name: "Enable card hover tooltips", exact: true })
      .uncheck();
    await overlays.getByRole("switch", { name: "Enable card overlays", exact: true }).uncheck();
    await sales.getByLabel("Last Sale price adjustment", { exact: true }).fill("5");
    await sales.getByRole("button", { name: "Save", exact: true }).click();
    await expect(
      tooltip.getByRole("switch", {
        name: "Enable card hover tooltips",
        exact: true,
      }),
    ).toBeDisabled();
    await expect(
      overlays.getByRole("switch", {
        name: "Enable card overlays",
        exact: true,
      }),
    ).toBeDisabled();
    await options.evaluate(() =>
      (window as unknown as { releaseSettingsWrite: () => void }).releaseSettingsWrite(),
    );
    for (const group of [tooltip, overlays, sales])
      await expect(group.getByRole("status")).toContainText("Saved.");
    expect(
      await fx.worker.evaluate(
        async () => (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"],
      ),
    ).toMatchObject({
      enabled: false,
      cardOverlaysEnabled: false,
      salesLastSaleAdjustment: 5,
    });
    await expect(
      tooltip.getByRole("button", {
        name: "Save",
        exact: true,
      }),
    ).toBeDisabled();
  } finally {
    await options.close();
  }
});

test("section enable settings apply live and preserve shortcuts, stat choices and pinned albums", async () => {
  await fx.marketData();
  await fx.worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...saved,
        showSaleHistoryOverlay: true,
        hotkeys: {
          home: {
            code: "KeyH",
            alt: true,
            shift: true,
            ctrl: false,
            meta: false,
          },
        },
      },
    });
  });
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-article").hover();
  const popup = fx.page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await expect(popup.locator(".metric")).toHaveCount(6);
  await expect(fx.page.locator("[data-kosmore-card-overlays] .sale")).toBeVisible();
  await expect(popup.locator(".header-prices .sale")).toBeVisible();
  await fx.chooseCopy(popup, COPY_A);
  const original = await fx.worker.evaluate(
    async () =>
      (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"] as {
        hotkeys: unknown;
        pinnedAlbums: unknown;
        stats: unknown;
      },
  );
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
    const set = async (label: string, group: string, on: boolean) => {
      await options.getByLabel(label, { exact: true }).setChecked(on);
      const section = options.getByRole("region", { name: group, exact: true });
      if (group === "Hotkeys")
        await section.getByRole("button", { name: "Save", exact: true }).click();
      await expect(section.getByRole("status")).toContainText("Saved.");
    };
    await set("Enable navigation hotkey", "Hotkeys", false);
    await set("Enable card overlays", "overlay settings", false);
    await expect(fx.page.locator("[data-kosmore-card-overlays]")).toHaveCount(0);
    await expect(popup.locator(".header-signals .signal-badge")).toHaveCount(0);
    await set("Enable stat boxes", "stat layout", false);
    await expect(popup.locator(".metric")).toHaveCount(0);
    await expect(popup.getByRole("tab", { name: "Market", exact: true })).toBeVisible();
    await set("Enable pinned albums", "album shortcuts", false);
    await expect(popup.locator(".albums")).toHaveCount(0);
    await expect(popup.getByRole("heading", { name: "Pinned albums", exact: true })).toHaveCount(0);
    await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_A);
    await expect(popup.getByRole("button", { name: "Sell card", exact: true })).toBeEnabled();
    await fx.page.locator("h1").click();
    await fx.page.keyboard.press("Alt+Shift+H");
    await expect(fx.page).toHaveURL("https://kosmora.io/collection");
    const disabled = await fx.worker.evaluate(
      async () =>
        (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"] as {
          hotkeys: unknown;
          pinnedAlbums: unknown;
          stats: unknown;
        },
    );
    expect(disabled.hotkeys).toEqual(original.hotkeys);
    expect(disabled.stats).toEqual(original.stats);
    expect(disabled.pinnedAlbums).toEqual(original.pinnedAlbums);
    await options.getByLabel("Enable stat boxes", { exact: true }).check();
    await options
      .locator("#stat-boxes")
      .getByRole("button", { name: "Cancel", exact: true })
      .click();
    await expect(options.getByLabel("Enable stat boxes", { exact: true })).toBeChecked();
    await set("Enable stat boxes", "stat layout", false);
    await options.reload();
    for (const label of [
      "Enable navigation hotkey",
      "Enable card overlays",
      "Enable stat boxes",
      "Enable pinned albums",
    ])
      await expect(options.getByLabel(label, { exact: true })).not.toBeChecked();
    await expect(
      options.getByLabel("Show sale history icon on cards", { exact: true }),
    ).toBeChecked();
    await set("Enable stat boxes", "stat layout", true);
    await expect(popup.locator(".metric")).toHaveCount(6);
    await set("Enable card overlays", "overlay settings", true);
    await expect(fx.page.locator("[data-kosmore-card-overlays] .sale")).toBeVisible();
    await expect(popup.locator(".header-signals .sale")).toHaveCount(0);
    await set("Enable pinned albums", "album shortcuts", true);
    await expect(popup.locator(".album-add")).toHaveCount(2);
    await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_A);
    await set("Enable navigation hotkey", "Hotkeys", true);
    await fx.page.locator("h1").click();
    await fx.page.keyboard.press("Alt+Shift+H");
    await expect(fx.page).toHaveURL("https://kosmora.io/home");
    expect(fx.writeRequests).toBe(0);
  } finally {
    await options.close();
  }
});
test("options discovers the real content-script session, saves ordered pins and cancels drafts", async () => {
  fx.account = "AnotherPlayer";
  await fx.page.goto("https://kosmora.io/collection");
  const options = await fx.context.newPage();
  await options.goto(`chrome-extension://${fx.extensionId}/options.html#pinned-albums`);
  const catalog = options.locator("#pinned-albums .album-list");
  await expect(catalog).toContainText("Link your Kosmora account");
  await fx.mockLinkedAccount(options);
  await options.reload();
  await expect(catalog).toContainText("sign in as FixturePlayer");
  fx.account = "FixturePlayer";
  await fx.page.reload();
  await options.reload();
  const catalogUnpin = catalog.getByRole("button", { name: "Unpin Favourites", exact: true });
  const pinsList = options.locator("#pinned-albums .pin-list");
  const pinnedUnpin = pinsList.getByRole("button", { name: "Unpin Favourites", exact: true });
  await expect(pinnedUnpin.locator("+ button")).toHaveAccessibleName("Move up Favourites");
  for (const icon of [pinnedUnpin, catalogUnpin]) {
    await expect(icon).toHaveText("");
    await expect(icon.locator("svg")).toBeVisible();
    await icon.hover();
    await expect(icon).toHaveCSS("color", "rgb(255, 118, 126)");
  }
  const unpinPath = await catalogUnpin.locator("svg path").getAttribute("d");
  await expect(pinnedUnpin.locator("svg path")).not.toHaveAttribute("d", unpinPath!);
  await catalogUnpin.click();
  const pin = catalog.getByRole("button", { name: "Pin Favourites", exact: true });
  await expect(pin.locator("svg")).toBeVisible();
  await pin.click();
  await options.getByRole("button", { name: "Move up Favourites", exact: true }).click();
  await options
    .locator("#pinned-albums")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await expect(
    options.getByRole("region", { name: "album shortcuts", exact: true }).getByRole("status"),
  ).toContainText("Saved.");
  const pins = await fx.worker.evaluate(
    async () =>
      (
        (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"] as {
          pinnedAlbums: Record<string, string[]>;
        }
      ).pinnedAlbums.fixtureplayer,
  );
  expect(pins).toEqual([ALBUM_B, ALBUM_A]);
  await options.getByLabel("Hover delay", { exact: true }).fill("900");
  await options
    .locator("#hover-tooltip")
    .getByRole("button", {
      name: "Cancel",
      exact: true,
    })
    .click();
  await expect(options.getByLabel("Hover delay", { exact: true })).toHaveValue("100");
  await options.screenshot({ path: "test-results/screenshots/options.png" });
  await options.close();
  expect(fx.writeRequests).toBe(0);
});
test("unowned cards show insights but cannot submit an album write", async () => {
  fx.inventoryEmpty = true;
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-article").hover();
  const popup = fx.page.locator("#kosmore-root");
  await popup.locator(".album-add").first().click();
  await expect(popup.locator(".album-status")).toHaveText(
    "Own a copy of this card to add it to an album.",
  );
  await expect(popup.locator(".stats")).toContainText("Standard");
  await expect(popup.getByRole("button", { name: "Sell card", exact: true })).toBeDisabled();
  expect(fx.writeRequests).toBe(0);
});
test("replacing an anchor removes its popup and newly inserted cards work without reinitialization", async () => {
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-article").hover();
  await expect(fx.page.locator("#kosmore-root")).toBeVisible();
  await fx.page.evaluate(() => {
    document.querySelector(".kc-article")!.remove();
  });
  await expect(fx.page.locator("#kosmore-root")).toHaveCount(0);
  await fx.page.evaluate(
    (html) => {
      document.querySelector("main")!.insertAdjacentHTML("beforeend", html);
    },
    face("46", "Andromeda"),
  );
  await fx.page.locator(".kc-article").hover();
  await expect(fx.page.locator("#kosmore-root h2")).toHaveText("Andromeda");
  expect(fx.writeRequests).toBe(0);
});
test("disabling hover tooltips immediately closes an existing popup in an already-open tab", async () => {
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-article").hover();
  await expect(fx.page.locator("#kosmore-root")).toBeVisible();
  const options = await fx.context.newPage();
  await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
  await options.getByLabel("Enable card hover tooltips", { exact: true }).uncheck();
  await expect(
    options.getByRole("region", { name: "tooltip settings", exact: true }).getByRole("status"),
  ).toContainText("Saved.");
  await expect(fx.page.locator("#kosmore-root")).toHaveCount(0);
  await options.close();
  expect(fx.writeRequests).toBe(0);
});

test("Settings finds one verified session across multiple tabs and reuses it", async () => {
  const second = await fx.context.newPage(),
    options = await fx.context.newPage();
  try {
    await Promise.all([fx.page, second].map((page) => page.goto("https://kosmora.io/collection")));
    const checks: string[] = [];
    fx.context.on("request", track);
    function track(req: import("@playwright/test").Request) {
      if (new URL(req.url()).pathname === "/api/me") checks.push(req.url());
    }
    try {
      await options.goto("chrome-extension://" + fx.extensionId + "/options.html");
      for (let i = 0; i < 2; i++) {
        const result = await options.evaluate(() =>
          chrome.runtime.sendMessage({ op: "sessions", requestId: crypto.randomUUID() }),
        );
        expect(result.ok).toBe(true);
        expect(result.data).toHaveLength(1);
        expect(result.data[0].account.key).toBe("fixtureplayer");
      }
      expect(checks).toHaveLength(1);
    } finally {
      fx.context.off("request", track);
    }
  } finally {
    await Promise.all([options.close(), second.close()]);
  }
});
