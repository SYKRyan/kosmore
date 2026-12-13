import { test, expect, type Page } from "@playwright/test";
import { ALBUM_A, COPY_A, COPY_B, OPENING } from "../fixtures/data";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();

test("tooltip hotkeys reuse popup actions, respect typing and native dialogs, and navigate tabs", async () => {
  await fx.marketData();
  await fx.enableTooltipButtons();
  await fx.pulsarSettings({
    hoverTooltipHotkeys: fx.shortcutBindings({
      close: "KeyX",
      pin: "KeyP",
      refresh: "KeyR",
      settings: "KeyO",
      listedFor: "KeyL",
      marketTab: "KeyM",
      historyTab: "KeyH",
      tradeTab: "KeyT",
      notesTab: "KeyN",
      cycleTabs: "KeyC",
      previousTab: "ArrowLeft",
      nextTab: "ArrowRight",
    }),
  });
  await fx.page.goto("https://kosmora.io/collection");
  const popup = fx.page.locator("#kosmore-root");
  await fx.page.keyboard.press("p");
  await expect(popup).toHaveCount(0);
  await fx.tooltipButton().click();
  await fx.page.keyboard.press("p");
  await expect(popup).toHaveAttribute("data-pinned", "");
  await fx.page.keyboard.press("p");
  await expect(popup).not.toHaveAttribute("data-pinned", "");
  await fx.page.keyboard.press("p");
  await expect(popup).toHaveAttribute("data-pinned", "");
  const selected = (name: string) =>
    expect(popup.getByRole("tab", { name, exact: true })).toHaveAttribute("aria-selected", "true");
  await popup.getByRole("tab", { name: "Market", exact: true }).focus();
  await fx.page.keyboard.press("ArrowLeft");
  await selected("Market");
  await fx.page.keyboard.down("ArrowRight");
  await fx.page.keyboard.down("ArrowRight");
  await fx.page.keyboard.up("ArrowRight");
  await selected("My listing history");
  await fx.page.keyboard.press("ArrowLeft");
  await selected("Market");
  await fx.page.keyboard.press("t");
  await selected("Trade");
  await fx.page.keyboard.press("n");
  await selected("Notes");
  await fx.page.keyboard.press("ArrowRight");
  await selected("Notes");
  await fx.page.keyboard.press("c");
  await selected("Market");
  await fx.page.keyboard.press("h");
  await selected("My listing history");
  await fx.page.keyboard.press("m");
  await selected("Market");
  await expect(popup.getByLabel("Owned copy")).toBeVisible();
  const native: string[] = [];
  fx.page.on("request", (req) => {
    if (req.url().endsWith("/api/collection/42")) native.push(req.url());
  });
  await fx.page.keyboard.press("r");
  await expect(popup.getByLabel("Owned copy")).toBeVisible();
  expect(native).toEqual([]);
  await fx.page.keyboard.press("n");
  const notes = popup.getByRole("textbox", { name: "Card notes" });
  await notes.press("x");
  await expect(notes).toHaveValue("x");
  await selected("Notes");

  await fx.page.evaluate(() => {
    const modal = document.createElement("dialog");
    modal.innerHTML = "<button>Native action</button>";
    document.body.append(modal);
    modal.showModal();
    modal.querySelector("button")!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "x",
        code: "KeyX",
        bubbles: true,
        cancelable: true,
      }),
    );
    modal.close();
    modal.remove();
  });
  await expect(popup).toBeVisible();
  await notes.blur();
  await fx.page.keyboard.press("x");
  await expect(popup).toHaveCount(0);
  await fx.tooltipButton().click();
  await fx.page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await fx.tooltipButton().click();
  const optionsOpened = fx.context.waitForEvent("page");
  await fx.page.keyboard.press("o");
  const options = await optionsOpened;
  try {
    await expect(options).toHaveURL(`chrome-extension://${fx.extensionId}/options.html`);
  } finally {
    await options.close();
  }
  await fx.page.bringToFront();
  const listed = popup.locator(".listed-for");
  await expect(listed).toContainText("Listed For: $");
  const marketPath = await listed.getAttribute("href");
  await listed.evaluate((link: HTMLElement) => {
    link.hidden = true;
  });
  await fx.page.keyboard.press("l");
  await expect(fx.page).toHaveURL("https://kosmora.io/collection");
  await listed.evaluate((link: HTMLElement) => {
    link.hidden = false;
  });
  await fx.page.keyboard.press("l");
  await expect(fx.page).toHaveURL(`https://kosmora.io${marketPath}`);
});

test("native Pack Spree works alongside the count after upgrading old pack shortcuts", async () => {
  await fx.pulsarSettings({
    packOpeningHotkeysEnabled: true,
    showRemainingPackCount: true,
    packOpeningHotkeys: fx.shortcutBindings({ openTen: "KeyB", nextPack: "KeyN" }),
  });
  const tab = await fx.context.newPage();
  const another = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  let ready = [OPENING],
    reads = 0;
  const talentCalls: string[] = [];
  try {
    await tab.route("**/api/talents3**", (route) => {
      talentCalls.push(route.request().url());
      return route.fulfill({ json: {} });
    });
    await tab.route("**/api/packs/inventory", (route) => {
      reads++;
      return route.fulfill({
        json: { packs: ready.map((openingId) => ({ status: "ready", openingId })) },
      });
    });
    await tab.route("**/packs/open?*", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: '<main class="ko-summary"><div class="op-actions-stack"><button class="btn-gold btn-lg" onclick="this.dataset.used=1">Open 10 at once</button><button class="btn-gold btn-lg" onclick="this.dataset.used=1">Open the next pack</button></div></main>',
      }),
    );
    await tab.goto(`https://kosmora.io/packs/open?id=${OPENING}`);
    const spree = tab.getByRole("button", { name: "Open 10 at once", exact: true });
    const count = tab.locator("[data-kosmore-remaining-packs]");
    await expect(count).toHaveText("0 packs ready");
    ready = [OPENING, another];
    await count.getByRole("button", { name: "Refresh available pack count" }).click();
    await expect(count).toHaveText("1 pack ready");
    await tab.keyboard.press("b");
    await tab.keyboard.press("n");
    await expect(tab.getByRole("button", { name: "Open the next pack" })).toHaveAttribute(
      "data-used",
      "1",
    );
    await expect(spree).not.toHaveAttribute("data-used", "1");
    await spree.click();
    await expect(spree).toHaveAttribute("data-used", "1");
    // With Pack Spree, the native continuation button opens the next batch.
    const next = tab.getByRole("button", { name: "Open the next pack", exact: true });
    await next.evaluate((button) => {
      button.textContent = "Open the next 10 packs";
      button.removeAttribute("data-used");
    });
    await tab.keyboard.press("n");
    await expect(tab.getByRole("button", { name: "Open the next 10 packs" })).toHaveAttribute(
      "data-used",
      "1",
    );
    await expect(count).toHaveText("1 pack ready");
    expect(talentCalls).toEqual([]);
    expect(reads).toBe(2);
  } finally {
    await tab.close();
  }
});

test("Pack Openings shows the ready-pack count below the native summary buttons", async () => {
  const path = "**/api/packs/inventory";
  const nextId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  let checks = 0;
  await fx.page.route(path, (route) => {
    checks++;
    return route.fulfill({
      json: {
        packs: [
          { status: "ready", openingId: OPENING },
          { status: "ready", openingId: nextId },
          { status: "ready", openingId: nextId },
          {
            status: "ready",
            openingId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
          },
          {
            status: "crafting",
            openingId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          },
        ],
      },
    });
  });
  const options = await fx.context.newPage();
  try {
    await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1`);
    await fx.page.keyboard.press("ArrowRight");
    await fx.page.keyboard.press("ArrowRight");
    await expect(fx.page.locator(".ko-beat-shown")).toBeVisible();
    await fx.page.keyboard.press("ArrowRight");
    const count = fx.page.locator(".op-actions-stack > [data-kosmore-remaining-packs]:last-child");
    await expect(count).toHaveText("2 packs ready");
    await expect(count).toHaveCSS("margin-block-start", "0px");
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#pack-opening-hotkeys`);
    const pack = options.getByRole("region", {
      name: "pack openings",
      exact: true,
    });
    await expect(
      options
        .locator("#pack-opening-hotkeys")
        .getByRole("switch", { name: "Enable pack opening hotkeys" }),
    ).not.toBeChecked();
    await expect(pack.getByLabel("Show Pack Spree button")).toHaveCount(0);
    await expect(
      pack.getByRole("checkbox", { name: "Any key dismisses found pack" }),
    ).toBeDisabled();
    const setting = pack.getByRole("checkbox", {
      name: "Show remaining pack count",
    });
    const master = pack.getByRole("switch", { name: "Enable pack openings" });
    await expect(master).toBeChecked();
    await master.uncheck();
    await expect(count).toHaveCount(0);
    await options.reload();
    await expect(master).not.toBeChecked();
    await expect(pack.getByText("Disabled", { exact: true })).toBeVisible();
    for (const control of await pack.getByRole("checkbox").all())
      await expect(control).toBeDisabled();
    await expect(pack.getByRole("button", { name: "Save" })).toBeDisabled();
    await expect(setting).toBeChecked();
    await master.check();
    await expect(count).toHaveText("2 packs ready");
    await expect(setting).toBeChecked();
    await setting.uncheck();
    await expect(count).toHaveCount(0);
    await setting.check();
    await expect(count).toHaveText("2 packs ready");
    expect(checks).toBe(1);
    await fx.page.bringToFront();
    const prompt = fx.page.getByRole("button", { name: "Continue", exact: true });
    await prompt.click();
    await prompt.click();
    await fx.page.getByRole("button", { name: "Open the next pack", exact: true }).click();
    await expect(fx.page.getByRole("link", { name: "Back to Packs", exact: true })).toBeVisible();
    await expect(fx.page.locator("[data-kosmore-remaining-packs]")).toHaveCount(0);
  } finally {
    await options.close();
    await fx.page.unroute(path);
  }
});

test("pinned album hotkeys record in the album row and use the available tooltip button", async () => {
  await fx.page.goto("https://kosmora.io/collection");
  const options = await fx.context.newPage();
  await fx.mockLinkedAccount(options);
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#pinned-albums`);
    const pins = options.getByRole("region", {
      name: "album shortcuts",
      exact: true,
    });
    const album = pins.getByRole("button", {
      name: "Set shortcut for Space & discovery",
      exact: true,
    });
    const other = pins.getByRole("button", {
      name: "Set shortcut for Favourites",
      exact: true,
    });
    const save = pins.getByRole("button", { name: "Save", exact: true });
    await expect(album).toHaveText("Not set");
    await album.click();
    await album.press("j");
    await other.click();
    await other.press("j");
    await save.click();
    await expect(pins.locator(".savebar .status")).toContainText("both use J");
    await pins
      .getByRole("button", {
        name: "Clear shortcut for Favourites",
        exact: true,
      })
      .click();
    await save.click();
    await expect(pins.locator(".savebar .status")).toContainText("Saved");
    await options.reload();
    await expect(album).toHaveText("J");
    const nav = options.locator("#hotkeys");
    const home = nav.getByRole("button", {
      name: "Set shortcut for Home",
      exact: true,
    });
    await home.click();
    await home.press("j");
    await nav.getByRole("button", { name: "Save", exact: true }).click();
    await expect(nav.locator(".savebar .status")).toContainText("Space & discovery both use J");

    await fx.page.bringToFront();
    await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await fx.page.keyboard.press("j");
    expect(fx.writeRequests).toBe(0);
    await fx.page.locator(".ko-grid-open").nth(1).hover();
    const popup = fx.page.locator("#kosmore-root");
    await expect(popup.locator(".album-add").first()).toBeEnabled();
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await popup.getByRole("tab", { name: "Notes", exact: true }).click();
    const notes = popup.getByRole("textbox", {
      name: "Card notes",
      exact: true,
    });
    await notes.click();
    await fx.page.keyboard.press("j");
    await expect(notes).toHaveValue("j");
    expect(fx.writeRequests).toBe(0);
    await notes.fill("");
    await popup.getByRole("tab", { name: "Market", exact: true }).click();
    await fx.page.keyboard.press("j");
    await expect(
      popup.getByRole("button", { name: /Space & discovery.*Already added/ }),
    ).toBeDisabled();
    await fx.page.keyboard.press("j");
    expect(fx.writeRequests).toBe(1);
    await pins
      .getByRole("button", {
        name: "Clear shortcut for Space & discovery",
        exact: true,
      })
      .click();
    await save.click();
    await expect(pins.locator(".savebar .status")).toContainText("Saved");
    await options.reload();
    await expect(album).toHaveText("Not set");
  } finally {
    await options.close();
  }
});

for (const poppedOut of [false, true])
  for (const alreadyPresent of [false, true])
    test(`album hotkeys work on ${poppedOut ? "popped-out" : "collection"} tooltips before the page handles the key (${alreadyPresent ? "already present" : "new addition"})`, async () => {
      await fx.pulsarSettings({
        popOutMode: "window",
        closeTooltipWhenAddedToAlbum: poppedOut || alreadyPresent,
        pinnedAlbumHotkeys: {
          fixtureplayer: {
            [ALBUM_A]: {
              code: "KeyJ",
              ctrl: false,
              alt: false,
              shift: false,
              meta: false,
            },
          },
        },
      });
      await fx.page.route("https://kosmora.io/collection?albumHotkeys=1", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: fx.fixture("page").replace(
            "</head>",
            `<script>document.addEventListener("keydown", (event) => {
          if (event.code === "KeyJ") event.stopImmediatePropagation();
        }, true);</script></head>`,
          ),
        }),
      );
      await fx.page.goto("https://kosmora.io/collection?albumHotkeys=1");
      await fx.page.locator(".kc-article").hover();
      let detached: Page | undefined;
      try {
        if (poppedOut) {
          const opened = fx.context.waitForEvent("page");
          await fx.page.getByRole("button", { name: "Pop out card tooltip" }).click();
          detached = await opened;
          await fx.page.bringToFront();
        }
        const popup = (detached ?? fx.page).locator("#kosmore-root");
        await expect(popup.locator(".album-add").first()).toBeEnabled();
        // Simulate membership the tooltip has not seen yet (POST returns added: 0).
        fx.membership = alreadyPresent;
        const added = fx.page.waitForRequest(
          (req) => req.method() === "POST" && req.url().endsWith("/items"),
        );
        await fx.page.keyboard.press("j");
        expect((await added).postDataJSON().copyId).toBe(COPY_A);
        await expect(
          popup.getByRole("button", { name: /Space & discovery.*Already added/ }),
        ).toBeDisabled();
        await expect(popup.locator(".album-status")).toHaveText(
          alreadyPresent ? "Already added." : "Added to album.",
        );
        await expect(popup.locator(".album-remove").first()).toBeEnabled();
        expect(fx.writeRequests).toBe(1);
      } finally {
        await detached?.close();
      }
    });

test("Tooltip takes focus clears the active control on hover, including pinned updates", async () => {
  await fx.marketData();
  await fx.pulsarSettings({
    popupPosition: { left: 900, top: 40 },
    pinnedAlbumHotkeys: {
      fixtureplayer: {
        [ALBUM_A]: {
          code: "KeyJ",
          ctrl: false,
          alt: false,
          shift: false,
          meta: false,
        },
      },
    },
  });
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.evaluate(
    ({ firstCopy, secondCopy }) => {
      const first = document.querySelector<HTMLAnchorElement>("main a")!;
      first.href = `/card/42?copy=${firstCopy}`;
      const second = first.cloneNode(true) as HTMLAnchorElement;
      second.href = `/card/42?copy=${secondCopy}`;
      first.after(second);
      const input = document.createElement("input");
      input.setAttribute("aria-label", "Search collection");
      first.before(input);
    },
    { firstCopy: COPY_A, secondCopy: COPY_B },
  );

  await fx.verifyGameAccount(fx.page);
  await fx.loadGameCopies();
  const editor = fx.page.getByRole("textbox", { name: "Search collection" });
  const cards = fx.page.locator("main .kc-article");
  const popup = fx.page.locator("#kosmore-root");
  await editor.fill("keep this text");
  await cards.first().hover();
  await expect(popup).toBeVisible();
  await expect(editor).toBeFocused();
  await fx.page.keyboard.press("j");
  await expect(editor).toHaveValue("keep this textj");
  expect(fx.writeRequests).toBe(0);
  await fx.page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);

  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#hover-tooltip`);
    const group = options.locator("#hover-tooltip");
    const toggle = group.getByRole("checkbox", { name: "Tooltip takes focus" });
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await group.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await group.getByRole("button", { name: "Save", exact: true }).click();
    await expect(group.getByRole("status")).toContainText("Saved.");
    await options.reload();
    await expect(toggle).toBeChecked();
  } finally {
    await options.close();
  }

  await editor.hover();
  await editor.fill("keep this text");
  await cards.first().hover();
  await expect(fx.page.locator("body")).toBeFocused();
  await expect(popup.getByRole("button", { name: "Space & discovery", exact: true })).toBeEnabled();
  await fx.page.keyboard.press("j");
  await expect(
    popup.getByRole("button", { name: /Space & discovery.*Already added/ }),
  ).toBeDisabled();
  await expect(editor).toHaveValue("keep this text");
  expect(fx.writeRequests).toBe(1);

  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await editor.focus();
  await cards.nth(1).hover();
  await expect(fx.page.locator("body")).toBeFocused();
  await expect(popup).toHaveAttribute("data-pinned", "");
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
});
