import { test, expect, type Locator } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { multiSelectFixture } from "../fixtures/multi-select";
import { COPY_B, OPENING, face } from "../fixtures/data";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();

test("Vortex exclusions: settings follow Pulsar controls and independently save, cancel and update open tabs", async () => {
  const fixture = await fx.mockQuestCard();
  await fx.pulsarSettings({ showQuestOverlay: true });
  await fx.page.goto("https://kosmora.io/collection");
  await fx.navigatePulsar("/vortex");
  const popup = fx.page.locator("#kosmore-root"),
    overlay = fx.page.locator("[data-kosmore-card-overlays] .quest");
  await fx.page.locator(".kc-article").hover();
  await expect(popup).toBeVisible();
  await expect(overlay).toBeVisible();
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
    const hoverGroup = options.locator("#hover-tooltip"),
      overlayGroup = options.locator("#card-overlays");
    const hoverToggle = hoverGroup.getByLabel("Disable in Vortex", {
      exact: true,
    });
    const overlayToggle = overlayGroup.getByLabel("Disable in Vortex", {
      exact: true,
    });
    for (const toggle of [hoverToggle, overlayToggle]) {
      await expect(toggle).not.toBeChecked();
      expect(
        await toggle.evaluate(
          (input) =>
            input
              .closest(".row")
              ?.previousElementSibling?.previousElementSibling?.querySelector("label")?.textContent,
        ),
      ).toBe("Disable in Pulsar");
    }
    await overlayToggle.check();
    await overlayGroup
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(overlayToggle).not.toBeChecked();
    await overlayToggle.check();
    await overlayGroup.getByRole("button", { name: "Save", exact: true }).click();
    await expect(overlay).toHaveCount(0);
    await expect(popup).toBeVisible();
    await expect(popup.locator(".quest")).toHaveCount(0);
    await hoverToggle.check();
    await hoverGroup
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(hoverToggle).not.toBeChecked();
    await hoverToggle.check();
    await hoverGroup.getByRole("button", { name: "Save", exact: true }).click();
    await expect(popup).toHaveCount(0);
    await options.reload();
    await expect(hoverToggle).toBeChecked();
    await expect(overlayToggle).toBeChecked();
    await expect(
      hoverGroup.getByRole("switch", {
        name: "Enable card hover tooltips",
        exact: true,
      }),
    ).toBeChecked();
    await expect(
      overlayGroup.getByRole("switch", {
        name: "Enable card overlays",
        exact: true,
      }),
    ).toBeChecked();
    await fx.navigatePulsar("/vortex/inventory");
    await expect(overlay).toHaveCount(0);
    await fx.navigatePulsar("/collection");
    await expect(overlay).toBeVisible();
    await fx.page.mouse.move(0, 0);
    await fx.page.locator(".kc-article").hover();
    await expect(popup).toBeVisible();
    await expect(popup.locator(".quest")).toBeVisible();
  } finally {
    await options.close();
    await fixture.evaluate((remove) => remove());
  }
});

test("Vortex exclusions: pinned tooltips stay hidden on entry and reload, and tooltip buttons follow only the hover control", async () => {
  const fixture = await fx.mockQuestCard();
  try {
    await fx.pulsarSettings({
      disableHoverTooltipInVortex: true,
      disableCardOverlaysInVortex: true,
      showQuestOverlay: true,
    });
    await fx.page.goto("https://kosmora.io/collection");
    await fx.page.locator(".kc-article").hover();
    const popup = fx.page.locator("#kosmore-root"),
      overlay = fx.page.locator("[data-kosmore-card-overlays] .quest");
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await fx.navigatePulsar("/vortex");
    await expect(popup).toHaveCount(0);
    await expect(overlay).toHaveCount(0);
    await fx.page.reload();
    await expect(popup).toHaveCount(0);
    await expect(overlay).toHaveCount(0);
    await fx.navigatePulsar("/collection");
    await expect(popup).toHaveAttribute("data-pinned", "");
    await expect(overlay).toBeVisible();
    await popup.getByRole("button", { name: "Close KosMore popup", exact: true }).click();
    await fx.pulsarSettings({ useOverlayButtonInsteadOfHover: true });
    await expect(fx.tooltipButton()).toBeVisible();
    await fx.navigatePulsar("/vortex");
    await expect(fx.tooltipButtonLayer()).toHaveCount(0);
    await expect(overlay).toHaveCount(0);
    await fx.pulsarSettings({ disableHoverTooltipInVortex: false });
    await expect(fx.tooltipButton()).toBeVisible();
    await expect(overlay).toHaveCount(0);
    await fx.tooltipButton().click();
    await expect(popup).toBeVisible();
    await expect(popup.locator(".quest")).toHaveCount(0);
    await fx.navigatePulsar("/aion");
    await expect(fx.tooltipButton()).toBeVisible();
    await expect(overlay).toBeVisible();
  } finally {
    await fixture.evaluate((remove) => remove());
  }
});

test("Pulsar: independent options save, cancel and hide their feature in open tabs", async () => {
  await fx.marketData();
  await fx.pulsarSettings({ showQuestOverlay: true });
  await fx.page.goto("https://kosmora.io/collection");
  const popup = fx.page.locator("#kosmore-root");
  const overlay = fx.page.locator("[data-kosmore-card-overlays] .quest");
  await fx.navigatePulsar("/constellation");
  await expect(overlay).toBeVisible();
  await fx.page.locator(".kc-article").hover();
  await expect(popup).toBeVisible();
  await expect(popup.locator(".quest")).toBeVisible();
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
    const hoverGroup = options.locator("#hover-tooltip");
    const overlayGroup = options.locator("#card-overlays");
    const hoverToggle = hoverGroup.getByLabel("Disable in Pulsar", {
      exact: true,
    });
    const overlayToggle = overlayGroup.getByLabel("Disable in Pulsar", {
      exact: true,
    });
    await expect(hoverToggle).not.toBeChecked();
    await expect(overlayToggle).not.toBeChecked();
    await overlayToggle.check();
    await overlayGroup
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(overlayToggle).not.toBeChecked();
    await overlayToggle.check();
    await overlayGroup.getByRole("button", { name: "Save", exact: true }).click();
    await expect(overlay).toHaveCount(0);
    await expect(popup).toBeVisible();
    await expect(popup.locator(".quest")).toHaveCount(0);
    await hoverToggle.check();
    await hoverGroup.getByRole("button", { name: "Save", exact: true }).click();
    await expect(popup).toHaveCount(0);
    await fx.page.mouse.move(0, 0);
    await fx.page.locator(".kc-article").hover();
    await fx.page.waitForTimeout(250);
    await expect(popup).toHaveCount(0);
    await options.reload();
    await expect(hoverToggle).toBeChecked();
    await expect(overlayToggle).toBeChecked();
    await mkdir("test-results/screenshots", { recursive: true });
    for (const width of [1440, 390]) {
      await options.setViewportSize({ width, height: 1000 });
      for (const [group, name] of [
        [hoverGroup, "hover"],
        [overlayGroup, "overlays"],
      ] as const) {
        await group.screenshot({
          path: `test-results/screenshots/pulsar-${name}-${width}.png`,
        });
      }
      expect(await options.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    }
    await fx.navigatePulsar("/collection");
    await expect(overlay).toBeVisible();
    await fx.page.mouse.move(0, 0);
    await fx.page.locator(".kc-article").hover();
    await expect(popup).toBeVisible();
    await expect(popup.locator(".quest")).toBeVisible();
  } finally {
    await options.close();
  }
});

test("Pulsar: pinned tooltips stay hidden on entry and reload and return on exit", async () => {
  await fx.marketData();
  await fx.pulsarSettings({
    disableHoverTooltipInPulsar: true,
    disableCardOverlaysInPulsar: true,
    showQuestOverlay: true,
  });
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-article").hover();
  const popup = fx.page.locator("#kosmore-root");
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await fx.navigatePulsar("/aion");
  await expect(popup).toHaveCount(0);
  await expect(fx.page.locator("[data-kosmore-card-overlays]")).toHaveCount(0);
  await fx.page.reload();
  await fx.page.waitForTimeout(250);
  await expect(popup).toHaveCount(0);
  await fx.navigatePulsar("/collection");
  await expect(popup).toHaveAttribute("data-pinned", "");
  await expect(fx.page.locator("[data-kosmore-card-overlays] .quest")).toBeVisible();
});

test("Pulsar: tooltip buttons follow only the hover exclusion and return on exit", async () => {
  const fixture = await fx.mockQuestCard();
  try {
    await fx.enableTooltipButtons();
    await fx.pulsarSettings({
      cardOverlaysEnabled: true,
      disableHoverTooltipInPulsar: true,
      showQuestOverlay: true,
    });
    await fx.page.goto("https://kosmora.io/collection");
    await expect(fx.tooltipButton()).toBeVisible();
    await fx.navigatePulsar("/umbra");
    await expect(fx.tooltipButtonLayer()).toHaveCount(0);
    await expect(fx.page.locator("[data-kosmore-card-overlays] .quest")).toBeVisible();
    await fx.pulsarSettings({
      disableHoverTooltipInPulsar: false,
      disableCardOverlaysInPulsar: true,
    });
    await expect(fx.tooltipButton()).toBeVisible();
    await expect(fx.page.locator("[data-kosmore-card-overlays]")).toHaveCount(0);
    await fx.tooltipButton().click();
    const popup = fx.page.locator("#kosmore-root");
    await expect(popup).toBeVisible();
    await expect(popup.locator(".quest")).toHaveCount(0);
    await fx.navigatePulsar("/collection");
    await expect(fx.tooltipButton()).toBeVisible();
    await expect(fx.page.locator("[data-kosmore-card-overlays] .quest")).toBeVisible();
  } finally {
    await fixture.evaluate((remove) => remove());
  }
});

test("Pulsar: exclusions leave Vortex and the hub enabled while disabling the other game routes", async () => {
  const fixture = await fx.mockQuestCard();
  try {
    await fx.pulsarSettings({
      disableHoverTooltipInPulsar: true,
      disableCardOverlaysInPulsar: true,
      showQuestOverlay: true,
    });
    await fx.page.goto("https://kosmora.io/collection");
    const popup = fx.page.locator("#kosmore-root");
    const overlay = fx.page.locator("[data-kosmore-card-overlays] .quest");
    for (const path of ["/games", "/vortex"]) {
      await fx.navigatePulsar(path);
      await expect(overlay).toBeVisible();
      await fx.page.mouse.move(0, 0);
      await fx.page.locator(".kc-article").hover();
      await expect(popup).toBeVisible();
      await expect(popup.locator(".quest")).toBeVisible();
    }
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await fx.navigatePulsar("/aion");
    await expect(popup).toHaveCount(0);
    await expect(overlay).toHaveCount(0);
    await fx.navigatePulsar("/vortex");
    await expect(popup).toHaveAttribute("data-pinned", "");
    await popup.getByRole("button", { name: "Close KosMore popup", exact: true }).click();
    await fx.pulsarSettings({ useOverlayButtonInsteadOfHover: true });
    await expect(fx.tooltipButton()).toBeVisible();
    await fx.tooltipButton().click();
    await expect(popup).toBeVisible();
    for (const path of [
      "/constellation",
      "/aion/challenge/test",
      "/photon",
      "/horizon",
      "/umbra",
      "/parallax",
      "/nadir/challenge/test",
      "/kepler",
    ]) {
      await fx.navigatePulsar(path);
      await expect(popup).toHaveCount(0);
      await expect(fx.tooltipButtonLayer()).toHaveCount(0);
      await expect(overlay).toHaveCount(0);
    }
    await fx.navigatePulsar("/vortex");
    await expect(fx.tooltipButton()).toBeVisible();
    await expect(overlay).toBeVisible();
    await fx.tooltipButton().click();
    await expect(popup).toBeVisible();
  } finally {
    await fixture.evaluate((remove) => remove());
  }
});

test("tooltip icon tabs remember the last selection across cards, dismissal, refresh and navigation", async () => {
  await fx.enableTooltipButtons();
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await fx.tooltipButton().first().click();
  const popup = fx.page.locator("#kosmore-root");
  for (const name of ["Market", "My listing history", "Trade", "Notes"]) {
    const tab = popup.getByRole("tab", { name, exact: true });
    await expect(tab.locator("svg")).toHaveCount(1);
    await expect(tab).toHaveText("");
  }
  await expect(
    popup.getByRole("button", { name: "Settings", exact: true }).locator("svg"),
  ).toHaveCount(1);
  await popup.getByRole("tab", { name: "Notes", exact: true }).click();
  await popup.getByRole("button", { name: "Close KosMore popup", exact: true }).click();
  await fx.tooltipButton("Voyager 1").click();
  await expect(popup.getByRole("tab", { name: "Notes", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await popup.getByRole("button", { name: "Close KosMore popup", exact: true }).click();
  await fx.tooltipButton().first().click();
  await expect(popup.getByRole("tab", { name: "Notes", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await popup.getByRole("tab", { name: "Trade", exact: true }).click();
  await expect
    .poll(() =>
      fx.worker.evaluate(async () =>
        Object.values(await chrome.storage.session.get(null)).some(
          (value) => (value as { tab?: string }).tab === "trade",
        ),
      ),
    )
    .toBe(true);
  await fx.page.reload();
  await fx.tooltipButton().first().click();
  await expect(popup.getByRole("tab", { name: "Trade", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await fx.page.goto("https://kosmora.io/collection");
  await expect(popup).toHaveAttribute("data-empty", "");
  await fx.tooltipButton().click();
  await expect(popup.getByRole("tab", { name: "Trade", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await popup.getByRole("tab", { name: "Trade", exact: true }).press("Home");
  await expect(popup.getByRole("tab", { name: "Market", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await popup.getByRole("button", { name: "Unpin popup", exact: true }).click();
  await popup.getByRole("button", { name: "Close KosMore popup", exact: true }).click();
  await fx.tooltipButton().click();
  await expect(popup.getByRole("tab", { name: "Market", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(fx.writeRequests).toBe(0);
});

test("profile bio cards open on hover while showcase and card detail overlays stay available", async () => {
  const questCard = await fx.mockQuestCard();
  try {
    await fx.pulsarSettings({ showQuestOverlay: true, useOverlayButtonInsteadOfHover: true });
    await fx.page.route("https://kosmora.io/u/batu", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<main><header class="pf-banner"><div class="pb" data-testid="bio" role="group">
        <p class="pb-text">My favourite card is <a class="pt-v pt-card" href="/card/42" data-rarity="Rare">
          <span class="pt-face r-rare" data-finish="veil" aria-hidden="true"><span class="pt-face-pic"><img class="kc-img" src="/media/cards/42/fixture/card.webp" width="32" height="32"></span></span>
          <span class="pt-name">Northern Lights</span></a></p></div><ul class="pf-stats"><li>42 cards</li></ul></header>
        <div class="pf-showcase"><a href="/card/42">${face()}</a></div></main>`,
      }),
    );
    await fx.page.route("https://kosmora.io/card/42", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<main><div class="cd-card cd-spin">${face()}</div></main>`,
      }),
    );
    await fx.page.goto("https://kosmora.io/u/batu");
    const bio = fx.page.getByTestId("bio");
    const showcase = fx.page.locator(".pf-showcase");
    await expect(showcase.locator("[data-kosmore-card-overlays] .quest")).toBeVisible();
    await expect(showcase.locator("[data-kosmore-tooltip-buttons]")).toBeVisible();
    await bio.locator(".kc-img").hover();
    await expect(fx.page.locator("#kosmore-root h2")).toHaveText("Northern Lights");
    await expect(
      bio.locator("[data-kosmore-card-overlays], [data-kosmore-tooltip-buttons]"),
    ).toHaveCount(0);
    await bio.locator(".pt-name").click();
    await expect(fx.page.locator(".cd-card [data-kosmore-card-overlays] .quest")).toBeVisible();
    await expect(fx.page.locator(".cd-card [data-kosmore-tooltip-buttons]")).toBeVisible();
  } finally {
    await questCard.evaluate((remove) => remove());
  }
});

test("Tome exclusions save independently and apply only on individual tome routes", async () => {
  const fixture = await fx.mockQuestCard();
  const options = await fx.context.newPage();
  try {
    await fx.pulsarSettings({ showQuestOverlay: true, useOverlayButtonInsteadOfHover: true });
    await fx.page.goto("https://kosmora.io/collection");
    const tome = "/tomes/abcdef01-2345-6789-abcd-ef0123456789";
    await fx.navigatePulsar(tome);
    const badge = fx.page.locator("[data-kosmore-card-overlays] .quest");
    await expect(badge).toBeVisible();
    await fx.tooltipButton().click();
    const popup = fx.page.locator("#kosmore-root");
    await expect(popup.locator(".quest")).toBeVisible();
    await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
    const overlays = options.locator("#card-overlays"),
      hover = options.locator("#hover-tooltip");
    for (const group of [overlays, hover])
      await expect(group.getByLabel("Disable in Tomes", { exact: true })).not.toBeChecked();
    await overlays.getByLabel("Disable in Tomes").check();
    await overlays.getByRole("button", { name: "Save", exact: true }).click();
    await expect(badge).toHaveCount(0);
    await expect(popup.locator(".quest")).toHaveCount(0);
    await expect(popup).toBeVisible();
    await hover.getByLabel("Disable in Tomes").check();
    await hover.getByRole("button", { name: "Save", exact: true }).click();
    await expect(popup).toHaveCount(0);
    await expect(fx.tooltipButtonLayer()).toHaveCount(0);
    for (const path of ["/tomes", "/tomes/library", tome + "/edit"]) {
      await fx.navigatePulsar(path);
      await expect(badge).toBeVisible();
      await expect(fx.tooltipButton()).toBeVisible();
    }
    await fx.navigatePulsar(tome + "/?page=2");
    await expect(badge).toHaveCount(0);
    await expect(fx.tooltipButtonLayer()).toHaveCount(0);
    await options.reload();
    for (const group of [overlays, hover])
      await expect(group.getByLabel("Disable in Tomes")).toBeChecked();
    await overlays.getByLabel("Disable in Tomes").uncheck();
    await overlays.getByRole("button", { name: "Save", exact: true }).click();
    await expect(badge).toBeVisible();
    await expect(fx.tooltipButtonLayer()).toHaveCount(0);
  } finally {
    await options.close();
    await fixture.evaluate((remove) => remove());
  }
});

test("full art and user profile exclusions independently control card badges, hover and tooltip buttons", async () => {
  const questCard = await fx.mockQuestCard();
  const options = await fx.context.newPage();
  try {
    await fx.pulsarSettings({ showQuestOverlay: true });
    await fx.page.route("https://kosmora.io/u/batu", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<main><h1>Profile</h1><div class="pf-showcase">${face()}</div>
        <div class="album-preview">${face("42", "Northern Lights", "kc-rare kc-fa")}</div></main>`,
      }),
    );
    await fx.page.goto("https://kosmora.io/u/batu");
    const plain = fx.page.locator(".pf-showcase"),
      art = fx.page.locator(".album-preview");
    const badge = "[data-kosmore-card-overlays] .quest",
      button = "[data-kosmore-tooltip-buttons]";
    const popup = fx.page.locator("#kosmore-root");
    await expect(plain.locator(badge)).toBeVisible();
    await expect(art.locator(badge)).toBeVisible();
    await art.locator(".kc-name").hover();
    await expect(popup.locator(".quest")).toBeVisible();
    await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
    const overlays = options.locator("#card-overlays"),
      hover = options.locator("#hover-tooltip");
    for (const group of [overlays, hover]) {
      for (const name of ["Disable on Full Arts", "Disable on User Profiles"])
        await expect(group.getByLabel(name, { exact: true })).not.toBeChecked();
    }
    await overlays.getByLabel("Disable on Full Arts").check();
    await overlays.getByRole("button", { name: "Save", exact: true }).click();
    await expect(art.locator(badge)).toHaveCount(0);
    await expect(popup).toBeVisible();
    await expect(popup.locator(".quest")).toHaveCount(0);
    await expect(plain.locator(badge)).toBeVisible();
    await hover.getByLabel("Disable on Full Arts").check();
    await hover.getByRole("button", { name: "Save", exact: true }).click();
    await expect(popup).toHaveCount(0);
    await plain.locator(".kc-name").hover();
    await expect(popup.locator(".quest")).toBeVisible();
    await art.locator(".kc-name").hover();
    await expect(popup).toHaveCount(0);
    await hover.getByLabel("Use Overlay Button Instead of Hover").check();
    await hover.getByRole("button", { name: "Save", exact: true }).click();
    await expect(popup).toHaveCount(0);
    await expect(plain.locator(button)).toBeVisible();
    await expect(art.locator(button)).toHaveCount(0);
    await overlays.getByLabel("Disable on User Profiles").check();
    await overlays.getByRole("button", { name: "Save", exact: true }).click();
    await expect(plain.locator(badge)).toHaveCount(0);
    await expect(plain.locator(button)).toBeVisible();
    await hover.getByLabel("Disable on User Profiles").check();
    await hover.getByRole("button", { name: "Save", exact: true }).click();
    await expect(plain.locator(button)).toHaveCount(0);
    await fx.navigatePulsar("/collection");
    await expect(plain.locator(badge)).toBeVisible();
    await expect(plain.locator(button)).toBeVisible();
    await expect(art.locator(badge)).toHaveCount(0);
    await expect(art.locator(button)).toHaveCount(0);
  } finally {
    await options.close();
    await questCard.evaluate((remove) => remove());
  }
});

test("overlay button: setting defaults off, cancels drafts, saves independently, and follows the tooltip master", async () => {
  await fx.page.goto("https://kosmora.io/collection");
  await expect(fx.tooltipButtonLayer()).toHaveCount(0);
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#hover-tooltip`);
    const group = options.locator("#hover-tooltip"),
      toggle = group.getByLabel("Use Overlay Button Instead of Hover", {
        exact: true,
      });
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await group
      .getByRole("button", {
        name: "Cancel",
        exact: true,
      })
      .click();
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await group.getByRole("button", { name: "Save", exact: true }).click();
    await expect(fx.tooltipButton()).toBeVisible();
    await options.reload();
    await expect(toggle).toBeChecked();
    await group.getByRole("switch", { name: "Enable card hover tooltips", exact: true }).uncheck();
    await expect(fx.tooltipButtonLayer()).toHaveCount(0);
    await expect(toggle).toBeDisabled();
    await group.getByRole("switch", { name: "Enable card hover tooltips", exact: true }).check();
    await expect(fx.tooltipButton()).toBeVisible();
    await toggle.uncheck();
    await group.getByRole("button", { name: "Save", exact: true }).click();
    await expect(fx.tooltipButtonLayer()).toHaveCount(0);
    await fx.page.locator(".kc-article").hover();
    await expect(fx.page.locator("#kosmore-root")).toBeVisible();
  } finally {
    await options.close();
  }
});

test("overlay button: hover and focus wait for a press, recap copies stay exact, and native controls remain independent", async () => {
  await fx.enableTooltipButtons();
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await fx.loadGameCopies(true);
  await expect(fx.tooltipButton()).toHaveCount(2);
  await expect(fx.tooltipButton().first()).toBeVisible();
  await fx.page.locator(".ko-grid-open").nth(1).hover();
  await fx.tooltipButton().nth(1).focus();
  await fx.page.waitForTimeout(200);
  await expect(fx.page.locator("#kosmore-root")).toHaveCount(0);
  await fx.tooltipButton().nth(1).press("Enter");
  const popup = fx.page.locator("#kosmore-root");
  await expect(popup).toContainText("Northern Lights");
  await expect(popup.getByRole("combobox", { name: "Owned copy" })).toHaveAttribute(
    "data-copy-id",
    COPY_B,
  );
  await fx.page.mouse.move(1400, 950);
  await fx.page.waitForTimeout(300);
  await expect(popup).toBeVisible();
  expect(await fx.page.locator("body").getAttribute("data-opens")).toBe("0");
  await popup.getByRole("button", { name: "Close KosMore popup", exact: true }).click();
  await expect(fx.tooltipButton().nth(1)).toBeFocused();
  await fx.page.locator(".ko-grid-open").first().click();
  expect(await fx.page.locator("body").getAttribute("data-opens")).toBe("1");
});

test("overlay button: pack summary labels stay below the card-corner button", async () => {
  await fx.enableTooltipButtons();
  const phone = await fx.context.newPage();
  try {
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await phone.addStyleTag({ content: ".ko-grid-open { z-index: 10 }" });
    const tile = phone.locator(".ko-grid > li").first();
    const button = tile.getByRole("button", {
      name: "Open card tooltip for Northern Lights",
    });
    const face = tile.locator(".kc-article");
    const expectCardCorner = async () => {
      await expect
        .poll(async () => {
          const card = (await face.boundingBox())!;
          const icon = (await button.boundingBox())!;
          return Math.max(
            Math.abs(icon.x + icon.width / 2 - (card.x + 8)),
            Math.abs(icon.y + icon.height / 2 - (card.y + card.height - 8)),
          );
        })
        .toBeLessThan(1);
    };
    await expect(button).toBeVisible();
    await expectCardCorner();
    await tile.locator(".new").evaluate((label) => {
      label.append(document.createElement("br"), "✦ NEW FOR EVERYONE ✦");
    });
    await face.evaluate((card) => (card.style.marginLeft = "9px"));
    await expectCardCorner();
    await button.click();
    await expect(phone.locator("#kosmore-root")).toContainText("Northern Lights");
    await expect(phone.locator("body")).toHaveAttribute("data-opens", "0");
  } finally {
    await phone.close();
  }
});

test("overlay button: touch opens a linked card without navigation, overlaps its corner, and dismisses on outside tap", async () => {
  await fx.enableTooltipButtons();
  const phone = await fx.context.newPage();
  await phone.setViewportSize({ width: 390, height: 844 });
  const touch = await fx.context.newCDPSession(phone);
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const tap = async (target: Locator) => {
    const box = (await target.boundingBox())!;
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  };
  try {
    await phone.goto("https://kosmora.io/collection");
    // Keep the existing native card fully visible on this narrow fixture.
    await phone.locator("a").evaluate((e) => (e.style.margin = "16px"));
    const button = phone.locator("[data-kosmore-tooltip-buttons] button"),
      card = phone.locator(".kc-article");
    await expect(button).toBeVisible();
    const bounds = (await button.boundingBox())!,
      faceBounds = (await card.boundingBox())!;
    expect(Math.abs(bounds.x + bounds.width / 2 - (faceBounds.x + 8))).toBeLessThan(1);
    expect(
      Math.abs(bounds.y + bounds.height / 2 - (faceBounds.y + faceBounds.height - 8)),
    ).toBeLessThan(1);
    expect(bounds.x).toBeLessThan(faceBounds.x);
    expect(bounds.y + bounds.height).toBeGreaterThan(faceBounds.y + faceBounds.height);
    const img = button.locator("img");
    await expect(img).toHaveJSProperty("complete", true);
    expect(await img.evaluate((e) => (e as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await mkdir("test-results/screenshots", { recursive: true });
    await phone.screenshot({
      path: "test-results/screenshots/tooltip-button-phone.png",
    });
    const covered = await button.evaluate((element) => {
      const r = element.getBoundingClientRect();
      const cover = document.createElement("div");
      cover.style.cssText = "position:fixed;inset:0;z-index:2";
      document.body.append(cover);
      const above = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === cover;
      cover.remove();
      return above;
    });
    expect(covered).toBe(true);
    await tap(button);
    await expect(phone.locator("#kosmore-root")).toContainText("Northern Lights");
    expect(new URL(phone.url()).pathname).toBe("/collection");
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: 2, y: 2 }],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(phone.locator("#kosmore-root")).toHaveCount(0);
  } finally {
    await phone.close();
  }
});

test("overlay button: native multi-select and dialog pickers are not selected by tooltip presses", async () => {
  await fx.enableTooltipButtons();
  await fx.page.route("https://kosmora.io/collection", (route) =>
    route.fulfill({ contentType: "text/html", body: multiSelectFixture() }),
  );
  await fx.page.goto("https://kosmora.io/collection");
  await expect(fx.tooltipButton()).toBeVisible();
  await fx.page.locator(".kc-link").first().dispatchEvent("pointerdown");
  await expect(fx.page.locator(".pick-hit")).toHaveCount(2);
  await expect(fx.tooltipButton()).toBeVisible();
  await fx.tooltipButton().click();
  await expect(fx.page.locator("#kosmore-root")).toContainText("Northern Lights");
  await expect(fx.page.locator(".pick-hit").first()).toHaveAttribute("aria-pressed", "true");
  await expect(fx.page.locator(".pick-hit").nth(1)).toHaveAttribute("aria-pressed", "false");
  await fx.page.keyboard.press("Escape");
  fx.sellMany = true;
  await fx.page.goto("https://kosmora.io/market");
  await expect(fx.tooltipButton()).toBeVisible();
  await fx.tooltipButton().click();
  await expect(fx.page.locator("#kosmore-root")).toContainText("Northern Lights");
  await expect(fx.page.locator("dialog")).toBeVisible();
  await expect(fx.page.locator(".pick-hit[aria-pressed=true]")).toHaveCount(0);
  await fx.page.keyboard.press("Escape");
  await expect(fx.page.locator("dialog")).toBeVisible();
  await expect(fx.tooltipButton()).toBeFocused();
  await fx.page.unroute("https://kosmora.io/collection");
});
