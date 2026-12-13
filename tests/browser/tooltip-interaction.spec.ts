import { test, expect, type Route } from "@playwright/test";
import { mkdir } from "node:fs/promises";

import { NAVIGATION } from "../../src/shared/hotkeys";
import { auction } from "../fixtures/auctions";
import { ALBUM_A, ALBUM_B, OPENING, albums, card, face } from "../fixtures/data";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();

test("unpin restores automatic dismissal and Close also dismisses a pinned popup", async () => {
  await fx.page.goto("https://kosmora.io/collection");
  const popup = fx.page.locator("#kosmore-root");
  await fx.page.locator(".kc-article").hover();
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await popup.getByRole("button", { name: "Unpin popup", exact: true }).click();
  await fx.page.locator("h1").click();
  await expect(popup).toHaveCount(0);
  await fx.page.locator(".kc-article").hover();
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await popup.getByRole("button", { name: "Close KosMore popup", exact: true }).click();
  await expect(popup).toHaveCount(0);
  expect(fx.writeRequests).toBe(0);
});
test("the smallest popup keeps its tabs and footer accessible by scrolling", async () => {
  await fx.marketData();
  await mkdir("test-results/screenshots", { recursive: true });
  await fx.worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": { ...settings, popupWidth: 320, popupHeight: 480 },
    });
  });
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-article").hover();
  const popup = fx.page.locator("#kosmore-root");
  await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const bounds = (await popup.boundingBox())!;
  expect({ width: bounds.width, height: bounds.height }).toEqual({
    width: 320,
    height: 480,
  });
  await popup.getByRole("tab", { name: "Notes", exact: true }).click();
  await popup
    .getByRole("textbox", { name: "Card notes", exact: true })
    .fill("Notes at the smallest size");
  await popup.getByRole("button", { name: "Save notes", exact: true }).click();
  await expect(popup.getByRole("status")).toHaveText("Saved locally");
  await popup.getByRole("button", { name: "Settings", exact: true }).scrollIntoViewIfNeeded();
  await expect(popup.getByRole("button", { name: "Settings", exact: true })).toBeInViewport();
  for (const name of ["Sell card", "Gift card", "Trade card"])
    await expect(popup.getByRole("button", { name, exact: true })).toBeInViewport();
  expect(await popup.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await fx.page.screenshot({ path: "test-results/screenshots/small-popup.png" });
  const [options] = await Promise.all([
    fx.context.waitForEvent("page"),
    popup.getByRole("button", { name: "Settings", exact: true }).click(),
  ]);
  try {
    await expect(options).toHaveURL(`chrome-extension://${fx.extensionId}/options.html`);
  } finally {
    await options.close();
  }
  expect(fx.writeRequests).toBe(0);
});
test("all navigation hotkeys open their destination, including both market views and the alerts dialog", async () => {
  await fx.worker.evaluate(
    async (ids) => {
      const settings = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as Record<string, unknown>;
      const hotkeys = Object.fromEntries(
        ids.map((id, i) => [
          id,
          {
            code: `Key${String.fromCharCode(65 + i)}`,
            ctrl: false,
            alt: true,
            shift: true,
            meta: false,
          },
        ]),
      );
      await chrome.storage.local.set({
        "kosmore.settings": { ...settings, enabled: false, hotkeys },
      });
    },
    NAVIGATION.map((item) => item.id),
  );
  for (const [index, item] of NAVIGATION.entries()) {
    await fx.page.goto("https://kosmora.io/collection");
    await expect(async () => {
      await fx.page.keyboard.press(`Alt+Shift+Key${String.fromCharCode(65 + index)}`);
      if (item.id === "marketAlerts")
        await expect(fx.page.getByRole("dialog", { name: "Market Alerts" })).toBeVisible({
          timeout: 1000,
        });
      else
        await expect(fx.page).toHaveURL(`https://kosmora.io${item.path ?? "/u/FixturePlayer"}`, {
          timeout: 1000,
        });
    }).toPass({ timeout: 6000 });
  }
  expect(fx.writeRequests).toBe(0);
});
test("Market Alerts works on the current market page and with the older search-bell layout", async () => {
  await fx.worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...settings,
        hotkeys: {
          marketAlerts: {
            code: "KeyA",
            ctrl: false,
            alt: true,
            shift: true,
            meta: false,
          },
        },
      },
    });
  });
  for (const legacy of [false, true]) {
    fx.legacyMarket = legacy;
    await fx.page.goto("https://kosmora.io/market");
    await expect(async () => {
      await fx.page.keyboard.press("Alt+Shift+KeyA");
      await expect(fx.page.getByRole("dialog", { name: "Market Alerts" })).toBeVisible({
        timeout: 1000,
      });
    }).toPass({ timeout: 6000 });
    await expect(fx.page).toHaveURL("https://kosmora.io/market");
  }
  expect(fx.writeRequests).toBe(0);
});
test("hotkeys ignore typing, shadow editors, composition, repeats, and extra modifiers", async () => {
  await fx.worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...settings,
        hotkeys: {
          home: {
            code: "KeyH",
            ctrl: false,
            alt: false,
            shift: false,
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
  await popup.getByRole("tab", { name: "Notes", exact: true }).click();
  const notes = popup.getByRole("textbox", { name: "Card notes", exact: true });
  await notes.fill("");
  await notes.press("h");
  await expect(notes).toHaveValue("h");
  await fx.page.evaluate(() => {
    const fields = document.createElement("div");
    fields.id = "hotkey-inputs";
    fields.innerHTML =
      '<input aria-label="Search cards"><select aria-label="Filter"><option>One</option></select><div contenteditable="true" role="textbox" aria-label="Rich notes"></div>';
    document.body.prepend(fields);
  });
  await fx.page.getByRole("textbox", { name: "Search cards", exact: true }).press("h");
  await fx.page.getByRole("textbox", { name: "Rich notes", exact: true }).press("h");
  await fx.page.getByRole("combobox", { name: "Filter", exact: true }).press("h");
  await fx.page.locator("h1").click();
  await fx.page.evaluate(() => {
    for (const options of [{ repeat: true }, { isComposing: true }, { ctrlKey: true }])
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "h",
          code: "KeyH",
          bubbles: true,
          composed: true,
          ...options,
        }),
      );
  });
  await fx.page.keyboard.press("Shift+H");
  await expect(fx.page).toHaveURL("https://kosmora.io/collection");
  await fx.page.keyboard.press("h");
  await expect(fx.page).toHaveURL("https://kosmora.io/home");
  expect(fx.writeRequests).toBe(0);
});
test("shortcut recording detects conflicts and group saves preserve other drafts", async () => {
  await mkdir("test-results/screenshots", { recursive: true });
  await fx.page.goto("https://kosmora.io/collection");
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
    const hotkeys = options.locator("#hotkeys");
    const record = (label: string) =>
      hotkeys.getByRole("button", {
        name: `Set shortcut for ${label}`,
        exact: true,
      });
    await expect(hotkeys.locator("#navigation-hotkeys .hotkey-row")).toHaveCount(NAVIGATION.length);
    await options.getByLabel("Tooltip width", { exact: true }).fill("600");
    await record("Home").click();
    await record("Home").press("Alt+Shift+H");
    await record("Collection").click();
    await record("Collection").press("Alt+Shift+H");
    await hotkeys.getByRole("button", { name: "Save", exact: true }).click();
    await expect(hotkeys.getByRole("status")).toContainText("Home and Collection both use");
    await hotkeys
      .getByRole("button", {
        name: "Clear shortcut for Collection",
        exact: true,
      })
      .click();
    await record("Atlas").click();
    await record("Atlas").press("Escape");
    await expect(record("Atlas")).toHaveText("Not set");
    await hotkeys.getByRole("button", { name: "Save", exact: true }).click();
    await expect(hotkeys.getByRole("status")).toContainText("Saved.");
    const stored = await fx.worker.evaluate(
      async () =>
        (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"] as {
          popupWidth: number;
          hotkeys: object;
        },
    );
    expect(stored.popupWidth).toBe(440);
    expect(Object.keys(stored.hotkeys)).toEqual(["home"]);
    await record("Atlas").click();
    await record("Atlas").press("Alt+Shift+X");
    await options
      .locator("#hover-tooltip")
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(options.getByLabel("Tooltip width", { exact: true })).toHaveValue("440");
    await expect(record("Atlas")).toHaveText("Alt + Shift + X");
    await options.getByLabel("Show sale history icon on cards", { exact: true }).check();
    await options
      .locator("#card-overlays")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(
      options.getByRole("region", { name: "overlay settings", exact: true }).getByRole("status"),
    ).toContainText("Saved.");
    await hotkeys.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(record("Atlas")).toHaveText("Not set");
    await options.getByLabel("Show Min Price", { exact: true }).uncheck();
    await options.locator("#stat-boxes").getByRole("button", { name: "Save", exact: true }).click();
    await expect(
      options.getByRole("region", { name: "stat layout", exact: true }).getByRole("status"),
    ).toContainText("Saved.");
    await hotkeys.screenshot({
      path: "test-results/screenshots/navigation-hotkeys.png",
    });
    await options
      .getByRole("region", { name: "tooltip settings", exact: true })
      .screenshot({ path: "test-results/screenshots/popup-group-save.png" });
    await fx.page.locator("h1").click();
    await fx.page.keyboard.press("Alt+Shift+H");
    await expect(fx.page).toHaveURL("https://kosmora.io/home");
    await hotkeys.getByRole("button", { name: "Clear shortcut for Home", exact: true }).click();
    await hotkeys.getByRole("button", { name: "Save", exact: true }).click();
    await expect(hotkeys.getByRole("status")).toContainText("Saved.");
    await options.reload();
    await expect(record("Home")).toHaveText("Not set");
    await expect(
      options.getByLabel("Show sale history icon on cards", { exact: true }),
    ).toBeChecked();
    await expect(options.getByLabel("Show Min Price", { exact: true })).not.toBeChecked();
  } finally {
    await options.close();
  }
  expect(fx.writeRequests).toBe(0);
});
test("pinned albums use three columns at default and minimum popup widths", async () => {
  await mkdir("test-results/screenshots", { recursive: true });
  const extras = ["00000000-0000-4000-8000-000000000003", "00000000-0000-4000-8000-000000000004"];
  await fx.page.route("**/api/albums**", async (route) => {
    await route.fulfill({
      json: {
        albums: [
          ...albums().albums,
          ...extras.map((id, i) => ({
            id,
            name:
              i === 0
                ? "An extra album with a very long name that must stay on one line"
                : `Extra album ${i + 1}`,
            items: 2,
            contains: false,
            containsCount: 0,
          })),
        ],
      },
    });
  });
  try {
    await fx.worker.evaluate(
      async (ids) => {
        const settings = (await chrome.storage.local.get("kosmore.settings"))[
          "kosmore.settings"
        ] as Record<string, unknown>;
        await chrome.storage.local.set({
          "kosmore.settings": {
            ...settings,
            pinnedAlbums: { fixtureplayer: ids },
          },
        });
      },
      [ALBUM_A, ALBUM_B, ...extras],
    );
    await fx.page.goto("https://kosmora.io/collection");
    await fx.page.locator(".kc-article").hover();
    const popup = fx.page.locator("#kosmore-root");
    await expect(popup.locator(".albums button")).toHaveCount(4);
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    for (const width of [440, 320]) {
      await fx.worker.evaluate(async (popupWidth) => {
        const settings = (await chrome.storage.local.get("kosmore.settings"))[
          "kosmore.settings"
        ] as Record<string, unknown>;
        await chrome.storage.local.set({
          "kosmore.settings": { ...settings, popupWidth },
        });
      }, width);
      await expect.poll(async () => (await popup.boundingBox())?.width).toBe(width);
      const buttons = await popup.locator(".albums button").evaluateAll((elements) =>
        elements.map((element) => {
          const r = element.getBoundingClientRect();
          return { x: r.x, y: r.y };
        }),
      );
      expect(buttons[0].y).toBe(buttons[1].y);
      expect(buttons[1].y).toBe(buttons[2].y);
      expect(buttons[3].y).toBeGreaterThan(buttons[0].y);
      expect(buttons[3].x).toBe(buttons[0].x);
      const longName = popup.locator(".album-name").nth(2);
      await expect(longName).toHaveCSS("white-space", "nowrap");
      await expect(longName).toHaveCSS("text-overflow", "ellipsis");
      expect(await longName.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
      await popup.screenshot({
        path: `test-results/screenshots/three-albums-${width}.png`,
      });
    }
  } finally {
    await fx.page.unroute("**/api/albums**");
  }
  expect(fx.writeRequests).toBe(0);
});
test("My Profile uses the current account and a delayed lookup cannot override later navigation", async () => {
  await fx.worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as Record<string, unknown>;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...settings,
        hotkeys: {
          profile: {
            code: "KeyP",
            ctrl: false,
            alt: true,
            shift: true,
            meta: false,
          },
        },
      },
    });
  });
  fx.account = "OtherPlayer";
  await fx.page.goto("https://kosmora.io/collection");
  await expect(async () => {
    await fx.page.keyboard.press("Alt+Shift+P");
    await expect(fx.page).toHaveURL("https://kosmora.io/u/OtherPlayer", {
      timeout: 1000,
    });
  }).toPass({ timeout: 6000 });
  let release!: () => void, started!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  const pause = async (route: Route) => {
    started();
    await held;
    await route.fallback();
  };
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.route("**/api/me", pause);
  try {
    await fx.page.keyboard.press("Alt+Shift+P");
    await ready;
    await fx.page.evaluate(() => history.pushState({}, "", "/atlas"));
    release();
    await fx.page.waitForTimeout(200);
    await expect(fx.page).toHaveURL("https://kosmora.io/atlas");
  } finally {
    release();
    await fx.page.unroute("**/api/me", pause);
  }
  expect(fx.writeRequests).toBe(0);
});
test("new tabs inherit the last interacted tab’s pin and position while open tabs keep their own", async () => {
  await fx.marketData();
  await mkdir("test-results/screenshots", { recursive: true });
  await fx.worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": { ...settings, popupHeight: 640 },
    });
  });
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-article").hover();
  const popup = fx.page.locator("#kosmore-root");
  await expect(popup.locator(".last-sold")).toBeVisible();
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const header = (await popup.locator(".top").boundingBox())!;
  await fx.page.mouse.move(header.x + 170, header.y + 17);
  await fx.page.mouse.down();
  await fx.page.mouse.move(925, 120, { steps: 5 });
  await fx.page.mouse.up();
  const pinned = (await popup.boundingBox())!;
  await expect
    .poll(() =>
      fx.worker.evaluate(
        async () => (await chrome.storage.local.get("kosmore.popupPin"))["kosmore.popupPin"],
      ),
    )
    .toMatchObject({ pinned: true, position: { left: pinned.x, top: pinned.y } });
  await fx.page.mouse.move(10, 10);
  await fx.page.goto("https://kosmora.io/home");
  await expect(popup.getByText("No Card Selected", { exact: true })).toBeVisible();
  expect(await popup.boundingBox()).toEqual(pinned);
  await expect(popup.locator(".body")).toBeHidden();
  await expect(popup.locator(".last-sold")).toBeHidden();
  await expect(popup.getByRole("button", { name: "Refresh", exact: true })).toHaveCount(0);
  const centered = await popup.locator(".empty-state").evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const text = range.getBoundingClientRect(),
      area = element.getBoundingClientRect();
    return {
      x: (text.left + text.right - area.left - area.right) / 2,
      y: (text.top + text.bottom - area.top - area.bottom) / 2,
    };
  });
  expect(Math.abs(centered.x)).toBeLessThan(1);
  expect(Math.abs(centered.y)).toBeLessThan(1);
  await fx.page.screenshot({ path: "test-results/screenshots/pinned-empty.png" });
  const other = await fx.context.newPage();
  try {
    await other.goto("https://kosmora.io/collection");
    const otherPopup = other.locator("#kosmore-root");
    await expect(otherPopup.getByText("No Card Selected", { exact: true })).toBeVisible();
    expect(await otherPopup.boundingBox()).toEqual(pinned);
    await other.locator(".kc-article").hover();
    await expect(otherPopup.locator("h2")).toHaveText("Northern Lights");
    const otherHeader = (await otherPopup.locator(".top").boundingBox())!;
    await other.mouse.move(otherHeader.x + 170, otherHeader.y + 17);
    await other.mouse.down();
    await other.mouse.move(otherHeader.x + 70, otherHeader.y + 17, { steps: 4 });
    await other.mouse.up();
    expect((await otherPopup.boundingBox())!.x).toBe(pinned.x - 100);
    expect(await popup.boundingBox()).toEqual(pinned);
    await otherPopup.getByRole("button", { name: "Close KosMore popup", exact: true }).click();
    await expect(otherPopup).toHaveCount(0);
    await expect(popup).toHaveAttribute("data-pinned", "");
    const latestPin = () =>
      fx.worker.evaluate(
        async () => (await chrome.storage.local.get("kosmore.popupPin"))["kosmore.popupPin"],
      );
    await expect.poll(latestPin).toMatchObject({ pinned: false });
    await other.reload();
    await other.locator(".kc-article").hover();
    await expect(otherPopup.getByRole("button", { name: "Pin popup", exact: true })).toBeVisible();
    const next = await fx.context.newPage();
    try {
      await next.goto("https://kosmora.io/collection");
      await next.locator(".kc-article").hover();
      await expect(next.getByRole("button", { name: "Pin popup", exact: true })).toBeVisible();
      await fx.page.bringToFront();
      await fx.page.keyboard.press("Shift");
      await expect.poll(latestPin).toMatchObject({ pinned: true });
      const fromPinned = await fx.context.newPage();
      try {
        await fromPinned.goto("https://kosmora.io/collection");
        await expect(fromPinned.locator("#kosmore-root")).toHaveAttribute("data-pinned", "");
        expect(await fromPinned.locator("#kosmore-root").boundingBox()).toEqual(pinned);
      } finally {
        await fromPinned.close();
      }
      await next.reload();
      await next.locator(".kc-article").hover();
      await expect(next.getByRole("button", { name: "Pin popup", exact: true })).toBeVisible();
    } finally {
      await next.close();
    }
    await other.locator(".kc-article").hover();
    await otherPopup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await otherPopup.getByRole("button", { name: "Unpin popup", exact: true }).click();
    await expect.poll(latestPin).toMatchObject({ pinned: false });
    await expect(popup).toHaveAttribute("data-pinned", "");
    expect(await popup.boundingBox()).toEqual(pinned);
  } finally {
    await other.close();
  }
  await fx.page.locator(".kc-article").hover();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  expect(await popup.boundingBox()).toEqual(pinned);
  await popup.getByRole("button", { name: "Unpin popup", exact: true }).click();
  expect((await popup.boundingBox())!.x).not.toBe(pinned.x);
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  expect(await popup.boundingBox()).toEqual(pinned);
  await fx.page.mouse.move(10, 10);
  await fx.page.reload();
  await expect(popup.getByText("No Card Selected", { exact: true })).toBeVisible();
  expect(await popup.boundingBox()).toEqual(pinned);
  await popup.getByRole("button", { name: "Unpin popup", exact: true }).click();
  await expect(popup).toHaveCount(0);
  await fx.page.goto("https://kosmora.io/collection");
  await expect(popup).toHaveCount(0);
  expect(fx.writeRequests).toBe(0);
});
test("same-document navigation clears pinned details and discards delayed card responses", async () => {
  fx.holdSlow = true;
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-article").hover();
  const popup = fx.page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await fx.page.mouse.move(10, 10);
  await fx.page.evaluate(() => {
    history.pushState({}, "", "/atlas");
    document.querySelector("main")!.innerHTML = "<h1>Atlas</h1>";
  });
  await expect(popup.getByText("No Card Selected", { exact: true })).toBeVisible();
  await fx.page.waitForTimeout(800);
  await expect(popup.getByText("No Card Selected", { exact: true })).toBeVisible();
  await fx.page.evaluate(
    (html) => {
      document
        .querySelector("main")!
        .insertAdjacentHTML(
          "beforeend",
          `<a href="/card/46" style="display:block;width:270px;margin:30px">${html}</a>`,
        );
    },
    face("46", "Andromeda"),
  );
  await fx.page.locator(".kc-article").hover();
  await expect(popup.locator("h2")).toHaveText("Andromeda");
  await expect(popup.locator(".subtitle")).toContainText("No. 46");
  await fx.page.keyboard.press("Escape");
  await fx.page.reload();
  await expect(popup).toHaveCount(0);
  expect(fx.writeRequests).toBe(0);
});
test("all popup edges resize and autosave dimensions while preserving dirty settings fields", async () => {
  await mkdir("test-results/screenshots", { recursive: true });
  await fx.worker.evaluate(async () => {
    const settings = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": { ...settings, popupWidth: 460, popupHeight: 640 },
    });
  });
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-article").hover();
  const popup = fx.page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
    await expect(options.getByLabel("Tooltip width", { exact: true })).toHaveValue("460");
    for (const edge of ["e", "s", "w", "n", "se", "nw", "ne", "sw"]) {
      const before = (await popup.boundingBox())!,
        handle = (await popup.locator(`[data-edge="${edge}"]`).boundingBox())!;
      const x = handle.x + handle.width / 2,
        y = handle.y + handle.height / 2;
      await fx.page.mouse.move(x, y);
      await fx.page.mouse.down();
      await fx.page.mouse.move(
        x + (edge.includes("e") ? -10 : edge.includes("w") ? 10 : 0),
        y + (edge.includes("s") ? -10 : edge.includes("n") ? 10 : 0),
        { steps: 3 },
      );
      await fx.page.mouse.up();
      const after = (await popup.boundingBox())!;
      expect(after.width).toBe(before.width - (edge.includes("e") || edge.includes("w") ? 10 : 0));
      expect(after.height).toBe(
        before.height - (edge.includes("s") || edge.includes("n") ? 10 : 0),
      );
      await expect(options.getByLabel("Tooltip width", { exact: true })).toHaveValue(
        String(after.width),
      );
      await expect(options.getByLabel("Tooltip height", { exact: true })).toHaveValue(
        String(after.height),
      );
    }
    await options.getByLabel("Tooltip width", { exact: true }).fill("555");
    const edge = popup.locator('[data-edge="e"]');
    await edge.focus();
    await fx.page.keyboard.press("ArrowRight");
    await expect(options.getByLabel("Tooltip width", { exact: true })).toHaveValue("555");
    const size = (await popup.boundingBox())!;
    await options
      .locator("#hover-tooltip")
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(options.getByLabel("Tooltip width", { exact: true })).toHaveValue(
      String(size.width),
    );
    await fx.page.mouse.move(10, 10);
    await popup.screenshot({
      path: "test-results/screenshots/popup-resized.png",
    });
    await fx.page.goto("https://kosmora.io/home");
    await expect(popup.getByText("No Card Selected", { exact: true })).toBeVisible();
    expect(await popup.boundingBox()).toEqual(size);
    await fx.page.setViewportSize({ width: 400, height: 400 });
    await expect.poll(async () => (await popup.boundingBox())!.width).toBeLessThanOrEqual(376);
    expect((await popup.boundingBox())!.height).toBeLessThanOrEqual(376);
    await fx.page.setViewportSize({ width: 1440, height: 1000 });
    await expect.poll(async () => (await popup.boundingBox())!.width).toBe(size.width);
    await expect.poll(() => popup.boundingBox()).toEqual(size);
    await options.reload();
    await expect(options.getByLabel("Tooltip width", { exact: true })).toHaveValue(
      String(size.width),
    );
    await expect(options.getByLabel("Tooltip height", { exact: true })).toHaveValue(
      String(size.height),
    );
    await fx.page.keyboard.press("Escape");
  } finally {
    await options.close();
    await fx.page.setViewportSize({ width: 1440, height: 1000 });
  }
  expect(fx.writeRequests).toBe(0);
});
test("family badge links open your collection's family page by mouse and keyboard", async () => {
  const families = [
    { id: "film-television.actors", name: "Film and Television Actors" },
    { id: "space.astronomy", name: "Astronomy" },
  ];
  await fx.marketData(true, { families });
  await fx.page.route("**/api/collection/*", async (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1)!;
    await route.fulfill({ json: { ...card(id), families } });
  });
  await fx.page.route("**/families/*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<html><body><h1>Family collection</h1></body></html>",
    }),
  );
  try {
    for (const keyboard of [false, true]) {
      await fx.page.goto(`https://kosmora.io/packs/open?recap=1&batch=${OPENING}`);
      await fx.page.locator(".ko-grid > li").first().hover();
      const popup = fx.page.locator("#kosmore-root");
      const list = popup.getByRole("list", {
        name: "Card families",
        exact: true,
      });
      const link = list.getByRole("link", {
        name: "Film and Television Actors",
        exact: true,
      });
      await expect(link).toHaveAttribute("href", "/families/film-television.actors");
      await expect(list.getByRole("link", { name: "Astronomy", exact: true })).toHaveAttribute(
        "href",
        "/families/space.astronomy",
      );
      if (keyboard) {
        await link.focus();
        await link.press("Enter");
      } else await link.click();
      await expect(fx.page).toHaveURL("https://kosmora.io/families/film-television.actors");
      await expect(fx.page.getByRole("heading", { name: "Family collection" })).toBeVisible();
      expect(fx.writeRequests).toBe(0);
    }
  } finally {
    await fx.page.unroute("**/api/collection/*");
    await fx.page.unroute("**/families/*");
  }
});

test("tooltip header shows family badges and matching inline market prices independently of overlay and stat settings", async () => {
  await fx.pulsarSettings({ hoverTooltipHotkeys: fx.shortcutBindings({ refresh: "KeyR" }) });
  await fx.worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...saved,
        statBoxesEnabled: false,
        cardOverlaysEnabled: false,
      },
    });
  });
  const families = [
    { id: "space.astronomy", name: "Astronomy" },
    { id: "space.exploration", name: "Space Exploration" },
    {
      id: "nature.sky",
      name: "Earth’s Atmosphere and Natural Light Phenomena",
    },
  ];
  await fx.marketData(true, { families });
  await fx.page.route("**/api/collection/*", async (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1)!;
    await route.fulfill({
      json: { ...card(id), families: id === "42" ? families : [] },
    });
  });
  let price = "8000000",
    reads = 0,
    mode = "listed";
  await fx.page.route("**/api/auctions?**", async (route) => {
    reads++;
    if (mode === "failed") {
      await route.fulfill({ status: 503, json: { error: "unavailable" } });
      return;
    }
    await route.fulfill({
      json: {
        items:
          mode === "none"
            ? []
            : [auction(1, "42", { startPrice: price }), auction(2, "43", { startPrice: "1" })],
        nextOffset: null,
      },
    });
  });
  try {
    await fx.page.goto("https://kosmora.io/collection");
    await fx.page.locator(".kc-article").hover();
    const popup = fx.page.locator("#kosmore-root"),
      header = popup.locator(".top"),
      last = header.locator(".last-sold"),
      listed = header.locator(".listed-for");
    await expect(
      header.getByRole("list", { name: "Card families", exact: true }).getByRole("listitem"),
    ).toHaveText(families.map((f) => f.name));
    await expect(last).toHaveText("Last Sale: $12.00");
    await expect(listed).toHaveText("Listed For: $8");
    expect(reads).toBe(0);
    await expect(popup.locator(".metric")).toHaveCount(0);
    await expect(last.locator("svg")).toHaveCount(1);
    await expect(listed.locator("svg")).toHaveCount(1);
    expect(await last.evaluate((el) => getComputedStyle(el).borderColor)).toBe("rgb(182, 149, 90)");
    expect(await listed.evaluate((el) => getComputedStyle(el).borderColor)).toBe(
      "rgb(255, 113, 133)",
    );
    await mkdir("test-results/screenshots", { recursive: true });
    for (const width of [440, 320]) {
      await fx.worker.evaluate(async (popupWidth) => {
        const saved = (await chrome.storage.local.get("kosmore.settings"))[
          "kosmore.settings"
        ] as object;
        await chrome.storage.local.set({
          "kosmore.settings": { ...saved, popupWidth },
        });
      }, width);
      await expect.poll(async () => (await popup.boundingBox())!.width).toBe(width);
      const name = (await header.locator("h2").boundingBox())!,
        subtitle = (await header.locator(".subtitle").boundingBox())!,
        family = (await header.locator(".family-badge").first().boundingBox())!,
        lastBox = (await last.boundingBox())!,
        listedBox = (await listed.boundingBox())!,
        headerBox = (await header.boundingBox())!;
      expect(Math.abs(name.x - subtitle.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(subtitle.x - family.x)).toBeLessThanOrEqual(1);
      expect(family.y).toBeGreaterThanOrEqual(subtitle.y + subtitle.height);
      expect(lastBox.y).toBeGreaterThan(family.y);
      expect(Math.abs(lastBox.x - name.x)).toBeLessThanOrEqual(1);
      expect(listedBox.x).toBeGreaterThan(lastBox.x + lastBox.width);
      expect(Math.abs(lastBox.y - listedBox.y)).toBeLessThanOrEqual(1);
      expect(listedBox.x + listedBox.width).toBeLessThan(headerBox.x + headerBox.width);
      expect(headerBox.y + headerBox.height - lastBox.y - lastBox.height).toBeLessThanOrEqual(15);
      await header.screenshot({
        path: `test-results/screenshots/tooltip-header-families-${width}.png`,
      });
    }
    price = "6000000";
    await fx.marketData(true, {
      families,
      price,
      stale: mode === "failed",
      listed: () => mode !== "none",
    });
    await expect(listed).toHaveText("Listed For: $6");
    mode = "failed";
    await fx.marketData(true, {
      families,
      price,
      stale: mode === "failed",
      listed: () => mode !== "none",
    });
    await expect(listed).toHaveText("Listed For: $6");
    await expect(listed).toHaveAttribute("data-stale-price", "");
    await expect(listed).toHaveAttribute("title", /Last known/);
    mode = "none";
    await fx.marketData(true, {
      families,
      price,
      stale: mode === "failed",
      listed: () => mode !== "none",
    });
    await expect(listed).toHaveText("Listed For: -");
    await expect(last).toBeVisible();
    mode = "listed";
    await fx.marketData(true, {
      families,
      price,
      stale: mode === "failed",
      listed: () => mode !== "none",
    });
    await expect(listed).toBeVisible();
    await expect(listed).toHaveText("Listed For: $6");
    await fx.page.evaluate(
      (html) => (document.querySelector("main")!.innerHTML = html),
      face("46", "Andromeda"),
    );
    await fx.page.locator(".kc-article").hover();
    await expect(popup.locator("h2")).toHaveText("Andromeda");
    await expect(popup.locator(".subtitle")).toContainText("No. 46");
    await expect(popup.locator(".family-badge")).toHaveCount(0);
    expect(fx.writeRequests).toBe(0);
  } finally {
    await fx.page.unroute("**/api/collection/*");
    await fx.page.unroute("**/api/auctions?**");
  }
});
