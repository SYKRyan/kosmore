import { test, expect, type Locator } from "@playwright/test";
import { mkdir } from "node:fs/promises";

import { COPY_A, COPY_B, OPENING } from "../fixtures/data";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();

test("tooltip content scrolls over fusion results when the page locks the wheel", async () => {
  await fx.pulsarSettings({ popupWidth: 320, popupHeight: 480, tooltipUiScale: 80 });
  await fx.page.route("https://kosmora.io/fusion?result=fixture", (route) =>
    route.fulfill({ contentType: "text/html", body: fx.fixture("page") }),
  );
  await fx.page.goto("https://kosmora.io/fusion?result=fixture");
  await fx.page.evaluate(() => {
    const result = document.createElement("dialog");
    result.dataset.testid = "fusion-summary";
    result.setAttribute("aria-label", "Fusion results");
    result.innerHTML = "<h2>Fusion complete</h2>" + document.querySelector("main a")!.outerHTML;
    document.body.append(result);
    result.showModal();
    document.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
      },
      { capture: true, passive: false },
    );
  });
  const popup = fx.page.locator("#kosmore-root");
  const service = await fx.mockScrollableFusionHistory();
  try {
    await fx.page.getByTestId("fusion-summary").locator(".kc-article").hover();
    await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
  } finally {
    await service.evaluate((remove) => remove());
  }
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  const content = popup.locator(".tab-content");
  await expect
    .poll(() => content.evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBeGreaterThan(0);
  await content.hover({ position: { x: 24, y: 15 } });
  await fx.page.mouse.wheel(0, 200);
  await expect.poll(() => content.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await fx.page.mouse.wheel(0, -200);
  await expect.poll(() => content.evaluate((el) => el.scrollTop)).toBe(0);
  await expect(fx.page.getByTestId("fusion-summary")).toBeVisible();
});

test("mobile tooltip scrolls over Fusion results when the page cancels touch scrolling", async () => {
  await fx.enableTooltipButtons();
  await fx.pulsarSettings({
    fullScreenCenteredOnOpen: true,
    outsideClickClosesTooltipOnly: true,
  });
  const phone = await fx.context.newPage();
  const service = await fx.mockScrollableFusionHistory();
  try {
    await phone.setViewportSize({ width: 390, height: 600 });
    const touch = await fx.context.newCDPSession(phone);
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    await phone.route("https://kosmora.io/fusion?result=fixture", (route) =>
      route.fulfill({ contentType: "text/html", body: fx.fixture("page") }),
    );
    await phone.goto("https://kosmora.io/fusion?result=fixture");
    await phone.evaluate(() => {
      const result = document.createElement("dialog");
      result.setAttribute("aria-label", "Fusion results");
      result.style.height = "360px";
      result.innerHTML =
        "<h2>Fusion complete</h2>" +
        document.querySelector("main a")!.outerHTML +
        '<div style="height:600px"></div>';
      document.body.append(result);
      result.showModal();
      document.addEventListener(
        "touchmove",
        (event) => {
          event.preventDefault();
          event.stopImmediatePropagation();
        },
        { capture: true, passive: false },
      );
    });
    const sendTouch = (
      type: "touchStart" | "touchMove" | "touchEnd",
      point?: { x: number; y: number },
    ) =>
      touch.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: point ? [point] : [],
      });
    const tap = async (x: number, y: number) => {
      await sendTouch("touchStart", { x, y });
      await sendTouch("touchEnd");
    };
    const button = phone.getByRole("button", {
      name: "Open card tooltip for Northern Lights",
    });
    await expect(button).toBeVisible();
    const trigger = (await button.boundingBox())!;
    await tap(trigger.x + trigger.width / 2, trigger.y + trigger.height / 2);

    const popup = phone.locator("#kosmore-root");
    await expect(popup).toHaveAttribute("data-full-screen", "");
    await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
    const content = popup.locator(".body");
    await expect
      .poll(() => content.evaluate((el) => el.scrollHeight - el.clientHeight))
      .toBeGreaterThan(0);
    const bounds = (await content.boundingBox())!;
    const x = bounds.x + 24;
    const y = bounds.y + bounds.height / 2;
    const swipe = async (offset: number) => {
      await sendTouch("touchStart", { x, y });
      await sendTouch("touchMove", { x, y: y + offset / 2 });
      await sendTouch("touchMove", { x, y: y + offset });
      await sendTouch("touchEnd");
    };
    await swipe(-120);
    const scrollTop = () => content.evaluate((el) => el.scrollTop);
    await expect.poll(scrollTop).toBeGreaterThan(0);
    const afterSwipe = await scrollTop();
    await swipe(120);
    await expect.poll(scrollTop).toBeLessThan(afterSwipe);
    const result = phone.getByRole("dialog", { name: "Fusion results" });
    expect(await result.evaluate((el) => el.scrollTop)).toBe(0);
    await tap(12, 12);
    await expect(popup).toHaveCount(0);
    await expect(result).toBeVisible();
  } finally {
    await service.evaluate((remove) => remove());
    await phone.close();
  }
});

test("auto-skip on next pack works by mouse and hotkey and leaves rare-pack warnings in place", async () => {
  await fx.worker.evaluate(async () => {
    const key = "kosmore.settings";
    const saved = (await chrome.storage.local.get(key))[key] as object;
    await chrome.storage.local.set({
      [key]: {
        ...saved,
        packOpeningHotkeysEnabled: true,
        autoSkipOpening: true,
        packOpeningHotkeys: {
          nextPack: {
            code: "KeyN",
            ctrl: false,
            alt: false,
            shift: false,
            meta: false,
          },
        },
      },
    });
  });
  const body = fx.page.locator("body");
  const ready = fx.page.locator("#kosmore-pack-hotkeys-style");
  const nextPack = fx.page.getByRole("button", {
    name: "Open the next pack",
    exact: true,
  });
  const protectedId = "92f1841b-cd1e-439b-a309-6b9db2aa9c46";
  const showSummary = async (id: string, nextSkipCase = "normal", nextRevealHints = "on") => {
    await fx.page.goto(
      `https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1&autoSkipCase=normal&nextOpening=${id}&nextSkipCase=${nextSkipCase}&nextRevealHints=${nextRevealHints}`,
    );
    await expect(ready).toHaveCount(1);
    await expect(fx.page.locator(".ko-pack-ready")).toBeVisible();
    await expect(body).not.toHaveAttribute("data-skip", "1");
    await fx.page.keyboard.press("ArrowRight");
    await fx.page.keyboard.press("ArrowRight");
    await expect(fx.page.locator(".ko-beat-shown")).toBeVisible();
    await fx.page.keyboard.press("ArrowRight");
    await expect(fx.page.locator(".ko-drop")).toBeVisible();
    await fx.page.keyboard.press("d");
    await fx.page.keyboard.press("d");
    await expect(fx.page.locator(".ko-drop")).toHaveCount(0);
  };
  await showSummary(protectedId, "protected");
  await nextPack.click();
  await expect(fx.page.getByTestId("skip-note")).toBeVisible();
  await expect(body).toHaveAttribute("data-skip", "1");

  // The game can remove the warning and rerender the reveal. That must
  // never cause a second automatic click for the same opening.
  await fx.page.evaluate(async () => {
    document.querySelector("[data-testid='skip-note']")!.remove();
    const scene = document.querySelector("main")!;
    scene.replaceWith(scene.cloneNode(true));
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
  });
  await expect(body).toHaveAttribute("data-skip", "1");
  await expect(fx.page.locator(".ko-summary")).toHaveCount(0);

  await fx.page.reload();
  await expect(ready).toHaveCount(1);
  await expect(body).not.toHaveAttribute("data-skip", "1");
  await expect(fx.page.getByTestId("skip-note")).toHaveCount(0);

  await showSummary("a2f1841b-cd1e-439b-a309-6b9db2aa9c46");
  await fx.page.keyboard.press("n");
  await expect(body).toHaveAttribute("data-skip", "1");
  await expect(fx.page.locator(".ko-summary")).toBeVisible();

  await showSummary("32f1841b-cd1e-439b-a309-6b9db2aa9c46", "normal", "off");
  await fx.page.keyboard.press("n");
  await expect(fx.page.locator(".ko-pack-ready")).toBeVisible();
  await expect(body).not.toHaveAttribute("data-skip", "1");
});

for (const [name, switches] of [
  ["pack hotkeys off", { hotkeysEnabled: true, packOpeningHotkeysEnabled: false }],
  ["all hotkeys off", { hotkeysEnabled: false, packOpeningHotkeysEnabled: true }],
] as const) {
  test(`pack automation saves and runs with ${name}`, async () => {
    await fx.pulsarSettings(switches);
    const tab = await fx.context.newPage();
    try {
      await tab.goto(`chrome-extension://${fx.extensionId}/options.html#pack-openings`);
      const behavior = tab.locator("#pack-openings");
      const autoSkip = behavior.getByRole("switch", { name: "Auto-skip on next pack" });
      const autoDismiss = behavior.getByRole("switch", { name: "Auto-dismiss found pack" });
      await expect(
        behavior.getByRole("switch", { name: "Any key dismisses found pack" }),
      ).toBeDisabled();
      await autoSkip.check();
      await autoDismiss.check();
      await expect(behavior.locator("[data-feature-status]")).toContainText("Saved");
      await tab.reload();
      await expect(autoSkip).toBeChecked();
      await expect(autoDismiss).toBeChecked();

      const nextId = "75fd28ca-5bdb-4108-b4ca-0c36632b80b0";
      await tab.goto(
        `https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1&autoSkipCase=normal&nextOpening=${nextId}`,
      );
      await expect(tab.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
      await tab.getByRole("button", { name: "Skip", exact: true }).click();
      const body = tab.locator("body");
      await expect(body).toHaveAttribute("data-dismiss", "2");
      const notices = tab.getByRole("list", { name: "Found packs" });
      await expect(notices.getByText("Rogue Pack")).toBeVisible();
      await expect(notices.getByText("Mega Pack")).toBeVisible();
      await tab.getByRole("button", { name: "Open the next pack" }).click();
      await expect(body).toHaveAttribute("data-skip", "2");
      await expect(tab.locator(".ko-summary")).toBeVisible();
    } finally {
      await tab.close();
    }
  });
}

test("auto-dismiss closes both found-pack alerts while keeping both summary notices", async () => {
  await fx.pulsarSettings({
    packOpeningsEnabled: false,
    packOpeningHotkeysEnabled: true,
    autoDismissFoundPack: true,
  });
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1`);
  await expect(fx.page.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
  await fx.page.keyboard.press("ArrowRight");
  await fx.page.keyboard.press("ArrowRight");
  await expect(fx.page.locator(".ko-beat-shown")).toBeVisible();
  await fx.page.keyboard.press("ArrowRight");
  await expect(fx.page.locator(".ko-drop-rogue")).toBeVisible();
  await fx.page.keyboard.press("d");
  await expect(fx.page.locator(".ko-drop-rogue")).toBeVisible();
  await expect(fx.page.locator("body")).not.toHaveAttribute("data-dismiss", /.+/);

  await fx.pulsarSettings({ packOpeningsEnabled: true });
  await expect(fx.page.locator(".ko-drop")).toHaveCount(0);
  await expect(fx.page.locator("body")).toHaveAttribute("data-dismiss", "2");
  const notices = fx.page.getByRole("list", { name: "Found packs" });
  await expect(notices.getByText("Rogue Pack", { exact: true })).toBeVisible();
  await expect(notices.getByText("Mega Pack", { exact: true })).toBeVisible();
  await fx.page.locator(".ko-grid-open").first().click();
  await expect(fx.page.locator("dialog")).toBeVisible();
});

test("Pack Openings off pauses auto-skip and auto-dismiss", async () => {
  await fx.pulsarSettings({
    packOpeningsEnabled: false,
    autoSkipOpening: true,
    autoDismissFoundPack: true,
  });
  const nextId = "9de6c599-23f6-4497-bbfd-4e2e98dfe574";
  await fx.page.goto(
    `https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1&autoSkipCase=normal&nextOpening=${nextId}`,
  );
  await expect(fx.page.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
  await fx.page.getByRole("button", { name: "Skip", exact: true }).click();
  await fx.page.locator(".ko-drop-rogue").getByRole("button", { name: "Continue" }).click();
  await fx.page.locator(".ko-drop-mega").getByRole("button", { name: "Continue" }).click();
  await fx.page.getByRole("button", { name: "Open the next pack" }).click();
  await expect(fx.page.locator(".ko-pack-ready")).toBeVisible();
  await expect(fx.page.locator("body")).toHaveAttribute("data-skip", "1");
});

test("a late Rogue Pack prompt leaves the fifth hotkey-selected card and its pinned tooltip in place", async () => {
  await fx.pulsarSettings({
    packOpeningHotkeysEnabled: true,
    autoDismissFoundPack: true,
    packOpeningHotkeys: fx.shortcutBindings({ nextCard: "ArrowRight", previousCard: "ArrowLeft" }),
  });
  await fx.worker.evaluate(() =>
    chrome.storage.local.set({ "kosmore.popupPin": { pinned: true } }),
  );
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  const cards = fx.page.locator(".ko-grid-open");
  const popup = fx.page.locator("#kosmore-root");
  await expect(cards.first()).toBeFocused();
  for (let i = 0; i < 4; i++) await fx.page.keyboard.press("ArrowRight");
  await expect(cards.nth(4)).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Orion Nebula");

  const result = await cards.nth(4).evaluate(async (card) => {
    const tooltip = document.querySelector("#kosmore-root");
    let blurs = 0;
    card.addEventListener("blur", () => blurs++, { once: true });
    // Kosmora mounts the reward after the grid entrance and autofocuses Continue.
    const drop = document.createElement("div");
    drop.className = "ko-drop ko-drop-rogue";
    drop.setAttribute("role", "dialog");
    drop.setAttribute("aria-modal", "true");
    const button = document.createElement("button");
    button.className = "ko-drop-btn";
    button.textContent = "Continue";
    drop.append(button);
    const dismissed = new Promise<void>((done) => {
      button.addEventListener(
        "click",
        () =>
          requestAnimationFrame(() => {
            drop.remove();
            requestAnimationFrame(() => done());
          }),
        { once: true },
      );
    });
    card.closest(".ko-summary")!.prepend(drop);
    button.focus();
    await dismissed;
    return {
      blurs,
      sameTooltip: tooltip === document.querySelector("#kosmore-root"),
      selected: card === document.activeElement && card.hasAttribute("data-kosmore-pack-focus"),
    };
  });
  expect(result).toEqual({ blurs: 0, sameTooltip: true, selected: true });
  await expect(popup.locator("h2")).toHaveText("Orion Nebula");
  await fx.page.keyboard.press("ArrowLeft");
  await expect(cards.nth(3)).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Andromeda");
});

test("pack hotkeys dismiss found packs with an unassigned key by default", async () => {
  await fx.worker.evaluate(async () => {
    const key = "kosmore.settings";
    const saved = (await chrome.storage.local.get(key))[key] as object;
    await chrome.storage.local.set({
      [key]: {
        ...saved,
        packOpeningHotkeysEnabled: true,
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
  const url = `https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1`;
  await fx.page.goto(url);
  await expect(fx.page.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
  for (let press = 0; press < 3; press++) {
    await fx.page.keyboard.press("ArrowRight");
    if (press === 1) await expect(fx.page.locator(".ko-beat-shown")).toBeVisible();
  }
  await expect(fx.page.locator(".ko-drop")).toBeVisible();
  await fx.page.keyboard.press("Shift");
  await expect(fx.page.locator("body")).not.toHaveAttribute("data-dismiss", "1");
  await fx.page.keyboard.down("Escape");
  await fx.page.keyboard.down("Escape");
  await fx.page.keyboard.up("Escape");
  await expect(fx.page.locator("body")).toHaveAttribute("data-dismiss", "1");
  await fx.page.keyboard.press("h");
  await expect(fx.page.locator(".ko-drop")).toHaveCount(0);
  await expect(fx.page.locator("body")).toHaveAttribute("data-dismiss", "2");
  await expect(fx.page).toHaveURL(url);
});

test("Next Pack prefers the Packs header Spree and otherwise opens the first ready pack", async () => {
  await fx.pulsarSettings({
    packOpeningHotkeysEnabled: true,
    packOpeningHotkeys: fx.shortcutBindings({ nextPack: "KeyN", nextCard: "KeyC" }),
  });
  const page = fx.page;
  await page.route("https://kosmora.io/packs", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<main>
        <input><dialog>Confirm</dialog>
        <div class="inv-head"><button id="spree" data-testid="t3-spree">Open 10</button></div>
        <button id="other" data-testid="t3-spree">Pack Spree</button>
        <ul class="inv-grid">
          <li><div class="inv-pack inv-crafting">On its way</div></li>
          <li hidden><a class="inv-pack inv-ready" href="/packs/open?id=hidden">Open</a></li>
          <li class="inv-x2-slot">
            <a class="inv-pack inv-ready" aria-hidden="true" href="/packs/open?id=first">Art</a>
            <div class="inv-acts">
              <a id="first" class="inv-open" href="/packs/open?id=first">Open</a>
              <a id="double" class="inv-x2" href="/packs/open?id=first&power=double_draw">x2</a>
            </div>
          </li>
          <li><a id="second" class="inv-pack inv-ready" href="/packs/open?pack=second">Open</a></li>
        </ul>
        <output></output>
        <script>
          document.addEventListener("click", event => {
            event.preventDefault();
            document.querySelector("output").textContent += (event.target.id || "unexpected") + " ";
          });
        </script>
      </main>`,
    }),
  );
  await page.goto("https://kosmora.io/packs");
  await page.unroute("https://kosmora.io/packs");
  await expect(page.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
  const clicks = page.locator("output");
  const spree = page.locator("#spree");
  await page.keyboard.press("c");
  await page.keyboard.down("n");
  await page.keyboard.down("n");
  await page.keyboard.up("n");
  await expect(clicks).toHaveText("spree");

  await spree.evaluate((button) => {
    button.setAttribute("disabled", "");
    button.innerHTML = '<span class="spinner"></span>';
  });
  await page.keyboard.press("n");
  await spree.evaluate((button) => (button.textContent = "Open 10"));
  await page.keyboard.press("n");
  await expect(clicks).toHaveText("spree first");

  await spree.evaluate((button) => button.remove());
  await page.locator("input").focus();
  await page.keyboard.press("n");
  await page.locator("input").blur();
  await page.evaluate(() => document.querySelector("dialog")!.showModal());
  await page.keyboard.press("n");
  await page.evaluate(() => document.querySelector("dialog")!.close());
  await page.locator(".inv-x2-slot").evaluate((row) => row.remove());
  await page.keyboard.press("n");
  await page.locator("#second").evaluate((link) => link.remove());
  await page.keyboard.press("n");
  await expect(clicks).toHaveText("spree first second");
});

test("pack hotkeys use native controls and keep card inspection on keyboard focus", async () => {
  await fx.worker.evaluate(async () => {
    const key = "kosmore.settings";
    const saved = (await chrome.storage.local.get(key))[key] as object;
    const codes = {
      nextCard: "ArrowRight",
      previousCard: "ArrowLeft",
      focusFirstCard: "Home",
      focusLastCard: "End",
      dismissFoundPack: "KeyD",
      skipOpening: "KeyS",
      later: "KeyL",
      nextPack: "KeyN",
      share: "KeyH",
      home: "KeyG",
      seeCard: "KeyC",
    };
    await chrome.storage.local.set({
      [key]: {
        ...saved,
        useOverlayButtonInsteadOfHover: true,
        outsideClickClosesTooltipOnly: true,
        packOpeningHotkeysEnabled: true,
        anyKeyDismissesFoundPack: false,
        packOpeningHotkeys: Object.fromEntries(
          Object.entries(codes).map(([action, code]) => [
            action,
            { code, ctrl: false, alt: false, shift: false, meta: false },
          ]),
        ),
      },
    });
  });
  await fx.page.goto(
    `https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1&slowTear=1&secondCard=1`,
  );
  await expect(fx.page.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
  const body = fx.page.locator("body");
  const popup = fx.page.locator("#kosmore-root");
  const press = (key: string) => fx.page.keyboard.press(key);
  const focusMarker = (card: Locator) =>
    card.evaluate((element) => {
      const marker = getComputedStyle(element, "::after");
      return {
        hasStar: marker.backgroundImage.includes("data:image/svg+xml"),
        centered: marker.backgroundPosition === "50% 50%",
        matchesOutline:
          marker.borderTopStyle === "solid" &&
          marker.borderTopColor === getComputedStyle(element).outlineColor,
      };
    });
  await press("s");
  await press("l");
  await expect(body).toHaveAttribute("data-skip", "1");
  await expect(body).toHaveAttribute("data-later", "1");
  const pack = fx.page.locator(".ko-pack-ready");
  await pack.evaluate((element) => element.classList.add("ko-pack-hold"));
  await fx.page.keyboard.down("ArrowRight");
  await fx.page.keyboard.down("ArrowRight");
  await fx.page.keyboard.up("ArrowRight");
  await expect(body).not.toHaveAttribute("data-advances");
  await pack.evaluate((element) => element.classList.remove("ko-pack-hold"));
  const revealedCard = fx.page.locator(".ko-card");
  await expect(revealedCard).toBeFocused();
  await expect(body).toHaveAttribute("data-advances", "2");
  await expect(revealedCard).toHaveCSS("outline-style", "none");
  await expect.poll(() => focusMarker(revealedCard)).toMatchObject({ hasStar: false });
  await expect(popup).toHaveCount(0);
  await fx.tooltipButton().click();
  await expect(popup).toContainText("Northern Lights");
  await press("ArrowRight");
  await expect(revealedCard).toBeFocused();
  await expect(revealedCard).toHaveCSS("outline-style", "none");
  await expect.poll(() => focusMarker(revealedCard)).toMatchObject({ hasStar: false });
  await expect(revealedCard).toContainText("Voyager 1");
  await expect(popup).toHaveCount(0);
  await press("ArrowRight");
  await expect(fx.page.locator(".ko-drop")).toBeVisible();
  await expect(popup).toHaveCount(0);
  await press("n");
  await expect(body).not.toHaveAttribute("data-next", "1");
  await press("d");
  await expect(fx.page.locator(".ko-drop")).toBeVisible();
  await press("d");
  await expect(fx.page.locator(".ko-drop")).toHaveCount(0);
  await expect(body).toHaveAttribute("data-dismiss", "2");
  const cards = fx.page.locator(".ko-grid-open");
  const tiles = fx.page.locator(".ko-summary .ko-grid > li");
  const faces = tiles.locator(".kc-article");
  await expect(tiles.nth(0).getByText("New For Everyone")).toBeVisible();
  await expect(tiles.nth(0).getByText("New For You")).toBeVisible();
  await expect(tiles.nth(1).getByText(/New For/)).toHaveCount(0);
  await expect(cards.nth(0)).toBeFocused();
  await expect(popup).toHaveCount(0);
  await expect(cards.nth(0)).toHaveCSS("outline-style", "none");
  await expect(faces.nth(0)).toHaveCSS("outline-width", "3px");
  await expect
    .poll(() => focusMarker(faces.nth(0)))
    .toEqual({ hasStar: true, centered: true, matchesOutline: true });
  await expect.poll(() => focusMarker(cards.nth(0))).toMatchObject({ hasStar: false });
  await press("ArrowRight");
  await expect(cards.nth(1)).toBeFocused();
  await expect(cards.nth(1)).toHaveCSS("outline-style", "none");
  await expect(faces.nth(1)).toHaveCSS("outline-width", "3px");
  await expect(faces.nth(0)).toHaveCSS("outline-style", "none");
  await expect.poll(() => focusMarker(faces.nth(1))).toMatchObject({ hasStar: true });
  await expect.poll(() => focusMarker(faces.nth(0))).toMatchObject({ hasStar: false });
  await expect(popup).toContainText("Northern Lights");
  await press("Enter");
  await expect(body).toHaveAttribute("data-opens", "1");
  await expect(fx.page.locator("dialog")).toBeVisible();
  await press("End");
  await expect(fx.page.locator("[data-kosmore-pack-focus]")).toHaveCount(0);
  await press("Escape");
  await press("End");
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(2)).toBeFocused();
  await press("ArrowRight");
  await expect(cards.nth(2)).toBeFocused();
  await press("ArrowLeft");
  await expect(cards.nth(1)).toBeFocused();
  await press("Home");
  await press("ArrowLeft");
  await expect(cards.nth(0)).toBeFocused();
  await press("c");
  await expect(body).toHaveAttribute("data-card", "1");
  await press("h");
  await press("g");
  await expect(body).toHaveAttribute("data-share", "1");
  await expect(body).toHaveAttribute("data-home", "1");
  await fx.page.locator("input").focus();
  await press("n");
  await expect(body).not.toHaveAttribute("data-next", "1");
  await expect(popup).toHaveCount(0);
  await fx.page.locator("input").blur();
  await press("n");
  await expect(body).toHaveAttribute("data-next", "1");
  await press("n");
  await expect(body).toHaveAttribute("data-back", "1");
  await expect(body).toHaveAttribute("data-next", "1");
  await press("s");
  await press("l");
  await expect(body).toHaveAttribute("data-skip", "1");
  await expect(body).toHaveAttribute("data-later", "1");
  await fx.worker.evaluate(async () => {
    const key = "kosmore.settings";
    const saved = (await chrome.storage.local.get(key))[key] as object;
    await chrome.storage.local.set({ [key]: { ...saved, enabled: false } });
  });
  // Wait for the overlay mode to react to the live tooltip switch.
  await expect(fx.page.locator("[data-kosmore-tooltip-buttons]")).toHaveCount(0);
  await press("End");
  await expect(cards.nth(2)).toBeFocused();
  await expect(popup).toHaveCount(0);
  await press("c");
  await expect(fx.page).toHaveURL("https://kosmora.io/card/43");
});

test("a pinned tooltip follows card reveals and focuses the first summary card after the found-pack prompt", async () => {
  await fx.marketData();
  await fx.pulsarSettings({
    packOpeningHotkeysEnabled: true,
    packOpeningHotkeys: {
      nextCard: {
        code: "ArrowRight",
        ctrl: false,
        alt: false,
        shift: false,
        meta: false,
      },
    },
  });
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-article").hover();
  const popup = fx.page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await expect(popup).toHaveAttribute("data-pinned", "");
  await expect
    .poll(() =>
      fx.worker.evaluate(
        async () => (await chrome.storage.local.get("kosmore.popupPin"))["kosmore.popupPin"],
      ),
    )
    .toMatchObject({ pinned: true });

  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1&secondCard=1`);
  await expect(popup.getByText("No Card Selected", { exact: true })).toBeVisible();
  await fx.page.keyboard.press("ArrowRight");
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await fx.page.keyboard.press("ArrowRight");
  await expect(popup.locator("h2")).toHaveText("Voyager 1");
  await expect(popup).toHaveAttribute("data-pinned", "");
  await fx.page.keyboard.press("ArrowRight");
  const prompt = fx.page.getByRole("button", { name: "Continue", exact: true });
  const cards = fx.page.locator(".ko-grid-open");
  await expect(prompt).toBeVisible();
  await expect(cards.first()).not.toBeFocused();
  await cards.first().evaluate((button: HTMLButtonElement) => {
    button.disabled = true;
  });
  await prompt.click();
  await prompt.click();
  await expect(prompt).toHaveCount(0);
  await cards.first().evaluate(async (button: HTMLButtonElement) => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    if (document.activeElement?.matches(".ko-grid-open"))
      throw new Error("Focused a later card while the first card was unavailable");
    button.disabled = false;
  });
  await expect(cards.first()).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await expect(popup).toHaveAttribute("data-pinned", "");

  await fx.verifyGameAccount(fx.page);
  await fx.loadGameCopies(true);
  // Kosmora can update the recap URL after rendering the summary.
  await fx.page.evaluate(() => {
    const url = new URL(location.href);
    url.searchParams.set("recap", "1");
    history.replaceState(history.state, "", url);
  });
  await expect(cards.first()).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  // Kosmora can announce a found pack after the summary has already appeared.
  const showLateDrop = () =>
    fx.page.locator(".ko-summary").evaluate((summary) => {
      const drop = document.createElement("div");
      drop.className = "ko-drop";
      drop.setAttribute("aria-modal", "true");
      const button = document.createElement("button");
      button.textContent = "Continue";
      button.addEventListener("click", () => drop.remove());
      drop.append(button);
      summary.prepend(drop);
      button.focus();
    });
  await showLateDrop();
  await expect(prompt).toBeFocused();
  await prompt.click();
  await expect(cards.first()).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");

  await cards.nth(1).hover({ position: { x: 220, y: 40 } });
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
  await showLateDrop();
  await expect(prompt).toBeFocused();
  await prompt.click();
  await expect(prompt).toHaveCount(0);
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
  await expect(cards.first()).not.toBeFocused();

  await cards.nth(1).focus();
  await fx.page.locator(".ko-summary").evaluate(async (summary) => {
    summary.append(document.createElement("span"));
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
  await expect(cards.nth(1)).toBeFocused();
});

test("a quick hover or last-card shortcut wins over pending pack summary autofocus", async () => {
  await fx.pulsarSettings({
    packOpeningHotkeysEnabled: true,
    packOpeningHotkeys: {
      focusLastCard: { code: "End", ctrl: false, alt: false, shift: false, meta: false },
    },
  });
  await fx.worker.evaluate(() =>
    chrome.storage.local.set({ "kosmore.popupPin": { pinned: true } }),
  );
  for (const action of ["hover", "hotkey"]) {
    await fx.page.goto(
      `https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1&autoSkipCase=normal`,
    );
    await expect(fx.page.locator("#kosmore-root")).toHaveAttribute("data-pinned", "");
    await fx.page.evaluate(async (action) => {
      document
        .querySelector<HTMLButtonElement>(".ko-skip:not(.ko-later,.ko-talents,[hidden])")!
        .click();
      document.querySelector(".ko-drop")!.remove();
      const [first, second] = document.querySelectorAll<HTMLButtonElement>(".ko-grid-open");
      first.addEventListener("focus", () => (document.body.dataset.focusStolen = "yes"));
      if (action === "hover") {
        const face = second.parentElement!.querySelector(".kc-article")!;
        face.remove();
        second.dispatchEvent(
          new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }),
        );
        second.before(face);
      } else {
        document.body.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "End",
            code: "End",
            bubbles: true,
            cancelable: true,
          }),
        );
      }
      await new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      );
    }, action);
    if (action === "hotkey") await expect(fx.page.locator(".ko-grid-open").last()).toBeFocused();
    await expect(fx.page.locator("body")).not.toHaveAttribute("data-focus-stolen");
  }
});

for (const action of ["hotkey", "hover", "overlay"] as const) {
  test(`pack summary animation preserves a card selected by ${action}`, async () => {
    await fx.pulsarSettings({
      packOpeningHotkeysEnabled: true,
      packOpeningHotkeys: fx.shortcutBindings({ nextCard: "ArrowRight", focusFirstCard: "Home" }),
      useOverlayButtonInsteadOfHover: action === "overlay",
    });
    await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    const cards = fx.page.locator(".ko-grid-open");
    const selected = cards.nth(2);
    await expect(fx.page.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
    const summary = fx.page.locator(".ko-summary");
    await summary.evaluate((element) => {
      const animation = element.animate([{ opacity: 0.95 }, { opacity: 1 }], 1000);
      animation.id = "summary-entrance";
      animation.pause();
      animation.onfinish = () => element.querySelector<HTMLButtonElement>(".ko-grid-open")!.focus();
    });
    if (action === "hotkey") {
      await fx.page.keyboard.press("Home");
      await fx.page.keyboard.press("ArrowRight");
      await fx.page.keyboard.press("ArrowRight");
      await expect(selected).toBeFocused();
    } else if (action === "hover") {
      await selected.hover();
    } else {
      await fx.tooltipButton("Voyager 1").click();
    }
    const title = fx.page.locator("#kosmore-root h2");
    await expect(title).toHaveText("Voyager 1");
    const focusEvents = await summary.evaluate(async (element) => {
      const events: string[] = [];
      const listeners = new AbortController();
      for (const type of ["focusin", "focusout"])
        document.addEventListener(type, () => events.push(type), {
          capture: true,
          signal: listeners.signal,
        });
      const animation = element.getAnimations().find((entry) => entry.id === "summary-entrance")!;
      const finished = new Promise((done) =>
        animation.addEventListener("finish", done, { once: true }),
      );
      animation.finish();
      await finished;
      await new Promise<void>((done) => requestAnimationFrame(() => done()));
      listeners.abort();
      return events;
    });
    expect(focusEvents).toEqual([]);
    await expect(cards.first()).not.toBeFocused();
    await expect(title).toHaveText("Voyager 1");
    if (action === "hotkey") await expect(selected).toBeFocused();
    if (action === "overlay") await expect(fx.tooltipButton("Voyager 1")).toBeFocused();
    await fx.page.keyboard.press("Home");
    await expect(cards.first()).toBeFocused();
    if (action === "hotkey") {
      await fx.page.keyboard.press("ArrowRight");
      await expect(cards.nth(1)).toBeFocused();
      await fx.page.keyboard.press("Shift+Tab");
      await expect(cards.first()).toBeFocused();
    }
  });
}

test("a summary card moving under a stationary mouse preserves hotkey inspection", async () => {
  await fx.pulsarSettings({
    packOpeningHotkeysEnabled: true,
    packOpeningHotkeys: fx.shortcutBindings({ focusFirstCard: "Home", nextCard: "ArrowRight" }),
    hoverDelayMs: 20,
  });
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  const cards = fx.page.locator(".ko-grid-open");
  const point = await cards.first().evaluate((button) => {
    const { x, y } = button.getBoundingClientRect();
    button.parentElement!.style.transform = "translateX(-900px)";
    return { x: x + 40, y: y + 40 };
  });
  await fx.page.mouse.move(point.x, point.y);
  await fx.page.keyboard.press("Home");
  await fx.page.keyboard.press("ArrowRight");
  await fx.page.keyboard.press("ArrowRight");
  const title = fx.page.locator("#kosmore-root h2");
  await expect(title).toHaveText("Voyager 1");
  await cards.first().evaluate(async (button) => {
    const tile = button.parentElement!;
    tile.style.transform = "";
    await new Promise<void>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done())),
    );
  });
  await expect.poll(() => cards.first().evaluate((card) => card.matches(":hover"))).toBe(true);
  await expect(cards.nth(2)).toBeFocused();
  // Wait through the hover delay so the assertion sees any scheduled tooltip change.
  await fx.page.waitForTimeout(300);
  await expect(title).toHaveText("Voyager 1");
  await fx.page.mouse.move(point.x + 5, point.y);
  await expect(title).toHaveText("Northern Lights");
});

test("an unpinned pack tooltip follows the mouse without changing keyboard focus", async () => {
  await fx.pulsarSettings({
    tooltipTakesFocus: true,
    packOpeningHotkeysEnabled: true,
    packOpeningHotkeys: {
      nextCard: {
        code: "ArrowRight",
        ctrl: false,
        alt: false,
        shift: false,
        meta: false,
      },
    },
  });
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await expect(fx.page.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
  const cards = fx.page.locator(".ko-grid-open");
  const popup = fx.page.locator("#kosmore-root");
  await fx.page.keyboard.press("ArrowRight");
  await expect(cards.first()).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");

  await cards.nth(2).hover({ position: { x: 220, y: 40 } });
  await expect(popup.locator("h2")).toHaveText("Voyager 1");
  await expect(cards.first()).toBeFocused();

  await fx.page.keyboard.press("ArrowRight");
  await expect(cards.nth(1)).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");

  const tiles = fx.page.locator(".ko-grid > li");
  await tiles.evaluateAll((items) => {
    items.forEach((item, index) => {
      (item as HTMLElement).hidden = index !== 1;
    });
  });
  const face = tiles.nth(1).locator(".kc-article");
  await expect(cards.nth(1)).toBeFocused();
  await expect(face).toHaveCSS("outline-style", "none");
  expect(
    await face.evaluate((element) => getComputedStyle(element, "::after").backgroundImage),
  ).toBe("none");
});

test("pinning a keyboard-opened tooltip preserves card focus and uses the saved position", async () => {
  await fx.worker.evaluate(async () => {
    const key = "kosmore.settings";
    const saved = (await chrome.storage.local.get(key))[key] as object;
    await chrome.storage.local.set({
      [key]: {
        ...saved,
        popupPosition: { left: 900, top: 40 },
        outsideClickClosesTooltipOnly: true,
        packOpeningHotkeysEnabled: true,
        packOpeningHotkeys: {
          nextCard: {
            code: "ArrowRight",
            ctrl: false,
            alt: false,
            shift: false,
            meta: false,
          },
        },
      },
    });
  });
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await fx.loadGameCopies(true);
  await expect(fx.page.locator("#kosmore-pack-hotkeys-style")).toHaveCount(1);
  const cards = fx.page.locator(".ko-grid-open");
  const popup = fx.page.locator("#kosmore-root");
  const pin = popup.getByRole("button", { name: "Pin popup", exact: true });
  const unpin = popup.getByRole("button", { name: "Unpin popup", exact: true });

  await fx.page.keyboard.press("ArrowRight");
  await expect(cards.first()).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await expect(popup).not.toHaveCSS("left", "900px");
  await pin.click();
  await expect(unpin).toHaveAttribute("aria-pressed", "true");
  await expect(popup).toHaveCSS("left", "900px");
  await expect(popup).toHaveCSS("top", "40px");
  await expect(cards.first()).toBeFocused();

  const copyPicker = popup.getByLabel("Owned copy", { exact: true });
  await expect(copyPicker).toHaveAttribute("data-copy-id", COPY_A);
  await fx.chooseCopy(popup, COPY_B);
  await expect(copyPicker).toHaveAttribute("data-copy-id", COPY_B);
  await expect(cards.first()).toBeFocused();

  await popup.getByRole("button", { name: "Space & discovery", exact: true }).click();
  await expect(
    popup.getByRole("button", { name: /Space & discovery.*Already added/ }),
  ).toBeDisabled();
  await expect(cards.first()).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  expect(fx.writeRequests).toBe(1);
  await popup.getByRole("button", { name: "Remove from Space & discovery", exact: true }).click();
  await expect(popup.getByRole("button", { name: "Space & discovery", exact: true })).toBeEnabled();
  await expect(cards.first()).toBeFocused();
  const shiny = popup.getByRole("checkbox", { name: "Shiny", exact: true });
  await expect(shiny).toBeChecked();
  await popup.locator(".legend label").filter({ hasText: "Shiny" }).click();
  await expect(shiny).not.toBeChecked();
  await expect(cards.first()).toBeFocused();

  await unpin.click();
  await pin.focus();
  await fx.page.keyboard.press("Space");
  await expect(unpin).toHaveAttribute("aria-pressed", "true");
  await expect(cards.first()).toBeFocused();

  // The pinned tooltip covers the right side of the third card.
  await cards.nth(2).hover({ position: { x: 10, y: 40 } });
  await expect(popup.locator("h2")).toHaveText("Voyager 1");
  await expect(unpin).toHaveAttribute("aria-pressed", "true");
  await expect(cards.first()).toBeFocused();

  await fx.page.keyboard.press("ArrowRight");
  await expect(cards.nth(1)).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Northern Lights");
  await fx.page.keyboard.press("ArrowRight");
  await expect(cards.nth(2)).toBeFocused();
  await expect(popup.locator("h2")).toHaveText("Voyager 1");
  await expect(popup).toHaveCSS("left", "900px");
  await popup.getByRole("tab", { name: "Notes", exact: true }).click();
  await expect(cards.nth(2)).toBeFocused();
  const notes = popup.getByRole("textbox", { name: "Card notes", exact: true });
  await notes.click();
  await expect(notes).toBeFocused();
});

test("settings list labels have room above their actions on phones", async () => {
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#sales-overlay`);
    const policies = options.getByRole("group", { name: "Pricing Policies", exact: true });
    const policy = policies.locator(".stat-choice").first();
    await expect(policy).toBeVisible();
    await expect(
      options.getByRole("switch", { name: "Show Min Price", exact: true }),
    ).toBeVisible();
    for (const width of [320, 390, 600, 1440]) {
      await options.setViewportSize({ width, height: 844 });
      for (const row of [policy, options.locator(".stat-settings .stat-choice").first()]) {
        const label = (await row.locator(":scope > :first-child").boundingBox())!;
        const actions = (await row.locator(".album-actions").boundingBox())!;
        if (width === 1440) {
          expect(actions.x).toBeGreaterThanOrEqual(label.x + label.width);
        } else {
          expect(actions.y).toBeGreaterThanOrEqual(label.y + label.height);
          expect(label.width).toBeGreaterThan(150);
          const target = (await row.getByRole("button").last().boundingBox())!;
          expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44);
        }
      }
    }
  } finally {
    await options.close();
  }
});

test("Social and Hotkeys tab bars meet their selected panels on desktop and phone", async () => {
  const options = await fx.context.newPage();
  try {
    for (const width of [1440, 390]) {
      await options.setViewportSize({ width, height: 900 });
      for (const id of ["social", "hotkeys"]) {
        await options.goto(`chrome-extension://${fx.extensionId}/options.html#${id}`);
        const group = options.locator("#" + id);
        const tabs = group.getByRole("radiogroup").first();
        const panel = group.locator(".tab-panels > .settings-subgroup:visible");
        for (const radio of await tabs.getByRole("radio").all()) {
          await radio.check();
          await expect(panel).toHaveAttribute("id", (await radio.getAttribute("aria-controls"))!);
          const bar = (await tabs.boundingBox())!;
          const body = (await panel.boundingBox())!;
          expect(body.y).toBeCloseTo(bar.y + bar.height, 0);
          expect(body.x).toBeCloseTo(bar.x, 0);
          expect(body.width).toBeCloseTo(bar.width, 0);
        }
      }
    }
  } finally {
    await options.close();
  }
});

test("settings groups are ordered with separate account controls and a fixed anchor navigation", async () => {
  await mkdir("test-results/screenshots", { recursive: true });
  await fx.page.goto("https://kosmora.io/collection");
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#pinned-albums`);
    const groups = [
      ["Hover Tooltip", "hover-tooltip"],
      ["Pinned Albums", "pinned-albums"],
      ["Tooltip Stat Boxes", "stat-boxes"],
      ["Card Overlays", "card-overlays"],
      ["Pack Openings", "pack-openings"],
      ["Sales Overlay", "sales-overlay"],
      ["Collection Views", "collection-views"],
      ["Market Reports", "market-reports"],
      ["Fusion", "fusion"],
      ["Social", "social"],
      ["Hotkeys", "hotkeys"],
      ["Connected Account", "connected-account"],
      ["Backup & Restore", "backup-restore"],
    ];
    const labels = groups.map(([label]) => label);
    expect(
      await options
        .locator("#app > section")
        .evaluateAll((sections) =>
          sections.map((section) => section.querySelector("h2")?.textContent),
        ),
    ).toEqual(labels);
    const connection = options.locator("#connected-account"),
      albums = options.locator("#pinned-albums"),
      nav = options.getByRole("navigation", { name: "Settings groups" });
    await expect(nav.getByRole("link")).toHaveText(labels);
    const settingNameSize = await options
      .locator("#hover-tooltip .settings-toggle")
      .first()
      .evaluate((label) => getComputedStyle(label).fontSize);
    for (const section of ["hover-tooltip", "friend-tooltip", "trade-reminders"]) {
      const labelSizes = await options
        .locator(`#${section} input[type=number]`)
        .evaluateAll((inputs) =>
          inputs.map((input) => getComputedStyle((input as HTMLInputElement).labels![0]).fontSize),
        );
      expect(labelSizes).toEqual(
        Array(section === "trade-reminders" ? 4 : 5).fill(settingNameSize),
      );
    }
    const socialSelector = options.getByRole("radiogroup", { name: "Social settings" });
    await expect(socialSelector.locator("label")).toHaveText(["Reminders", "Trade", "Tooltip"]);
    const reminders = socialSelector.getByRole("radio", { name: "Reminders" });
    await expect(reminders).toBeChecked();
    await reminders.press("ArrowRight");
    await expect(socialSelector.getByRole("radio", { name: "Trade" })).toBeChecked();
    await expect(options.locator("#trade-reminders")).toBeVisible();
    await expect(options.getByRole("radio", { name: "Navigation" })).toBeChecked();
    await socialSelector.getByRole("radio", { name: "Trade" }).press("Home");
    await expect(reminders).toBeChecked();
    await expect(connection.getByRole("combobox")).toHaveCount(0);
    await expect(connection.getByRole("button", { name: "Refresh accounts" })).toHaveCount(0);
    await expect(connection.getByLabel("KosMore Services API base URL")).toHaveAttribute(
      "type",
      "password",
    );
    await expect(connection.locator(".album-list,.pin-list,.savebar")).toHaveCount(0);
    await expect(albums.getByLabel("Search albums")).toBeVisible();
    await expect(albums.locator(".album-account")).toHaveCount(0);
    for (const selector of [
      "#hotkeys > .settings-tabs + .tab-panels",
      "#backup-restore .sub + .rule + .notice",
      "#trade-reminders .rule + .row:has(#tradeNotesHoverDelayMs)",
      "#trade-reminders .rule + .row:has(#tradeNotesDismissDelayMs)",
      "#trade-reminders .rule + .row:has(#tradeNotesWidth)",
      "#trade-reminders .rule + .row:has(#tradeNotesHeight)",
      "#pack-opening-hotkeys .hotkey-row:has([data-shortcut='nextPack']) + .hotkey-row [data-shortcut='dismissFoundPack']",
    ])
      await expect(options.locator(selector)).toHaveCount(1);
    for (const label of [
      "Enable navigation hotkey",
      "Enable card overlays",
      "Enable pack openings",
      "Enable Fusion",
      "Enable social reminders",
      "Enable sales overlay",
      "Enable stat boxes",
      "Enable pinned albums",
      "Enable Market Reports",
    ])
      await expect(options.getByLabel(label, { exact: true })).toBeChecked();
    await expect(
      options.getByLabel("Enable pack opening hotkeys", { exact: true }),
    ).not.toBeChecked();
    await expect(
      options.locator(".settings-group-heading").getByRole("switch", { includeHidden: true }),
    ).toHaveCount(18);
    for (const name of ["Keep reminders pinned on Social", "Keep reminders pinned on profiles"])
      await expect(options.getByRole("checkbox", { name, exact: true })).toBeVisible();
    for (const name of [
      "Show Last Sale price",
      "Show Lowest Listed price",
      "Close Unpinned Tooltips When Added to Album",
    ])
      await expect(options.getByRole("switch", { name, exact: true })).toBeVisible();
    for (const name of [
      "Set price when Last Sale is clicked",
      "Set price when Lowest Listed is clicked",
      "Also Close Pinned Tooltips",
    ])
      await expect(options.getByRole("checkbox", { name, exact: true })).toBeVisible();
    const checkSwitchLayout = async () => {
      for (const input of await options
        .locator(".settings-group-heading")
        .getByRole("switch")
        .all()) {
        const alignment = await input.evaluate((input) => {
          const row = input.parentElement!.getBoundingClientRect(),
            control = input.getBoundingClientRect(),
            heading = input.parentElement!.querySelector("h2, h3")!.getBoundingClientRect();
          return {
            right: Math.abs(row.right - control.right),
            vertical: Math.abs(heading.y + heading.height / 2 - (control.y + control.height / 2)),
            overlap: heading.right > control.left,
          };
        });
        expect(alignment.right).toBeLessThanOrEqual(1);
        expect(alignment.vertical).toBeLessThanOrEqual(1);
        expect(alignment.overlap).toBe(false);
      }
    };
    const checkContentAlignment = async () => {
      const alignment = await options.locator("#app > section").evaluateAll((sections) =>
        sections.map((section) => {
          const heading = section.querySelector("h2")!;
          const content = section.querySelector(".settings-group-content")!;
          const controls = content.querySelectorAll(
            ":scope > :is(.sub, .notice, .row, .hotkey-list, .backup-actions, label, input, .account-row):not([hidden])",
          );
          const text = document.createRange();
          text.selectNodeContents(heading.lastChild!);
          const headingLeft = text.getBoundingClientRect().left;
          const panel = section.getBoundingClientRect();
          const body = content.getBoundingClientRect();
          const selector = section
            .querySelector(":scope > .settings-tabs")
            ?.getBoundingClientRect();
          const masterSwitch = section
            .querySelector(":scope > .settings-group-heading > input")
            ?.getBoundingClientRect();
          const icon = heading.querySelector("svg")!.getBoundingClientRect();
          return {
            label: heading.textContent,
            icon: { width: icon.width, height: icon.height },
            offsets: [
              body.left - headingLeft,
              ...(selector ? [selector.left - body.left, selector.right - body.right] : []),
              body.left - panel.left - (panel.right - body.right),
              ...(masterSwitch ? [masterSwitch.right - body.right] : []),
              ...[...controls].map((control) => control.getBoundingClientRect().left - body.left),
            ],
          };
        }),
      );
      const iconSize = options.viewportSize()!.width <= 480 ? 22 : 24;
      const overlayContent = await options
        .locator("#card-overlays > .settings-group-content")
        .boundingBox();
      const threshold = await options.locator("#fusion-warning-threshold").boundingBox();
      expect(threshold!.x + threshold!.width).toBeLessThanOrEqual(
        overlayContent!.x + overlayContent!.width,
      );
      for (const { label, icon, offsets } of alignment) {
        expect(icon, label ?? undefined).toEqual({
          width: iconSize,
          height: iconSize,
        });
        for (const offset of offsets)
          expect(Math.abs(offset), label ?? undefined).toBeLessThanOrEqual(1);
      }
      const packHintOffset = await options
        .locator("#anyKeyDismissesFoundPack")
        .evaluate((input) => {
          const label = input.parentElement!;
          const text = document.createRange();
          text.selectNodeContents(label.lastChild!);
          return Math.abs(
            text.getBoundingClientRect().left -
              label.nextElementSibling!.getBoundingClientRect().left -
              parseFloat(getComputedStyle(label.nextElementSibling!).paddingInlineStart),
          );
        });
      expect(packHintOffset).toBeLessThanOrEqual(1);
      const salesOffsets = await options
        .locator("#sales-overlay > .settings-group-content > .settings-subsetting-text")
        .evaluateAll((rows) =>
          rows.map((row) => {
            const label = row.previousElementSibling!.querySelector("label")!;
            const text = document.createRange();
            text.selectNodeContents(label.lastChild!);
            return Math.abs(
              text.getBoundingClientRect().left -
                row.querySelector("label")!.getBoundingClientRect().left,
            );
          }),
        );
      expect(salesOffsets).toHaveLength(4);
      for (const offset of salesOffsets) expect(offset).toBeLessThanOrEqual(1);
    };
    const checkAutoSave = async () => {
      await expect(options.locator("#app .savebar")).toHaveCount(0);
    };
    await checkSwitchLayout();
    await checkContentAlignment();
    await checkAutoSave();
    const packIcon = options.locator("#pack-openings h2 svg path");
    const navigationIcon = options.locator("#hotkeys h2 svg path");
    await expect(packIcon).not.toHaveAttribute("d", (await navigationIcon.getAttribute("d"))!);
    const initial = (await nav.boundingBox())!;
    for (const [label, id] of groups) {
      const link = nav.getByRole("link", { name: label, exact: true });
      const heading = options.locator(`#${id} h2`).first();
      const icon = heading.locator("svg");
      await expect(icon).toHaveAttribute("aria-hidden", "true");
      await expect(icon.locator("path")).toHaveAttribute(
        "d",
        (await link.locator("svg path").getAttribute("d"))!,
      );
      await link.click();
      await expect(options).toHaveURL(new RegExp(`#${id}$`));
      await expect(heading).toBeInViewport();
      const now = (await nav.boundingBox())!;
      expect({ x: now.x, y: now.y }).toEqual({ x: initial.x, y: initial.y });
    }
    const socialIcon = options.locator("#social h2 svg");
    const socialLink = nav.getByRole("link", {
      name: "Social",
      exact: true,
    });
    await expect(socialIcon).toHaveCSS("color", "rgb(164, 191, 210)");
    await socialLink.click();
    await expect(socialLink).toHaveAttribute("aria-current", "location");
    await expect(socialIcon).toHaveCSS("color", "rgb(66, 239, 220)");
    await options.getByRole("checkbox", { name: "Keep reminders pinned on Social" }).focus();
    await options.evaluate(() => window.scrollTo(0, 0));
    await expect(socialLink).not.toHaveAttribute("aria-current", "location");
    await expect(socialIcon).toHaveCSS("color", "rgb(66, 239, 220)");
    const accountBadge = options.locator("header").getByRole("button", { name: "Connect Account" });
    await expect(accountBadge).toHaveCSS("border-top-color", "rgb(240, 128, 128)");
    const accountLink = nav.getByRole("link", { name: "Connected Account", exact: true });
    await expect(nav.getByRole("link", { name: "Backup & Restore", exact: true })).toHaveCSS(
      "animation-name",
      "none",
    );
    for (const control of [accountBadge, accountLink])
      await expect(control).toHaveCSS("animation-name", "connection-pulse");
    await expect(connection).toHaveCSS("animation-name", "connection-border-pulse");
    await options.emulateMedia({ reducedMotion: "reduce" });
    await expect(connection).toHaveCSS("animation-name", "none");
    await expect(connection).toHaveCSS("border-top-color", "rgb(240, 128, 128)");
    for (const control of [accountBadge, accountLink]) {
      await expect(control).toHaveCSS("background-color", "rgb(70, 37, 44)");
      await expect(control).toHaveCSS("animation-name", "none");
    }
    await options.emulateMedia({ reducedMotion: "no-preference" });
    await accountBadge.click({ position: { x: 5, y: 10 } });
    await expect(options).toHaveURL(/#connected-account$/);
    await expect(connection.getByRole("heading", { name: "Connected Account" })).toBeInViewport();
    await options.screenshot({
      path: "test-results/screenshots/settings-connected-account.png",
    });
    await nav.getByRole("link", { name: "Hover Tooltip", exact: true }).click();
    await options.screenshot({
      path: "test-results/screenshots/settings-navigation-desktop.png",
    });
    for (const width of [640, 390, 320]) {
      await options.setViewportSize({ width, height: 900 });
      await expect(accountBadge).toBeVisible();
      await nav.getByRole("link", { name: "Hotkeys", exact: true }).click();
      await expect(options.locator("#hotkeys h2")).toBeInViewport();
      await nav.getByRole("link", { name: "Pack Openings", exact: true }).click();
      await expect(options.locator("#pack-openings h2")).toBeInViewport();
      if (width === 390)
        await options.screenshot({
          path: "test-results/screenshots/settings-pack-opening-390.png",
        });
      await checkSwitchLayout();
      await checkContentAlignment();
      await checkAutoSave();
      const overflowing = await options.evaluate(() =>
        [...document.querySelectorAll("#app *")]
          .filter((element) => element.getBoundingClientRect().right > innerWidth + 1)
          .map((element) => element.id || element.className || element.tagName),
      );
      expect(overflowing, `Controls outside the ${width}px viewport`).toEqual([]);
      const before = (await nav.boundingBox())!;
      await nav.getByRole("link", { name: "Connected Account", exact: true }).click();
      await expect(options.locator("#connected-account > h2")).toBeInViewport();
      const after = (await nav.boundingBox())!;
      expect({ x: after.x, y: after.y }).toEqual({ x: before.x, y: before.y });
      const search = options.getByRole("searchbox", { name: "Search settings" });
      const box = (await search.boundingBox())!;
      if (width <= 600) {
        await expect(search).toBeInViewport({ ratio: 1 });
        const item = (await accountLink.boundingBox())!;
        expect(box.y).toBeGreaterThan(after.y);
        expect(box.y + box.height).toBeLessThanOrEqual(item.y);
        expect(after.y + after.height).toBe(900);
      }
      await nav.getByRole("link", { name: "Hover Tooltip", exact: true }).click();
      if (width <= 600) {
        await expect(search).toBeInViewport({ ratio: 1 });
        expect(await search.boundingBox()).toEqual(box);
      }
      await options.screenshot({
        path: `test-results/screenshots/settings-navigation-${width}.png`,
      });
    }
    expect(fx.writeRequests).toBe(0);
  } finally {
    await options.close();
  }
});
