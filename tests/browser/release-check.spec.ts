import { expect, test, type Locator, type Page } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { launchTestBrowser } from "./browser";

function rightEdge(control: Locator) {
  return control.evaluate((node) => node.getBoundingClientRect().right);
}

test("release controls share GitHub checks, survive navigation and preserve unsaved settings", async () => {
  test.setTimeout(60_000);
  const profile = await mkdtemp(join(tmpdir(), "kosmore-release-"));
  const bundle = resolve("dist");
  const context = await launchTestBrowser(profile, {
    channel: "chromium",
    headless: true,
    args: [`--disable-extensions-except=${bundle}`, `--load-extension=${bundle}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const version = await worker.evaluate(() => chrome.runtime.getManifest().version);
    const settingsUrl = new URL("options.html", worker.url()).href;
    // Mock in the extension worker, which owns the network request.
    await worker.evaluate(() => {
      const fetchOriginal = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        if (String(input) !== "https://api.github.com/repos/SYKRyan/kosmore/releases/latest")
          return fetchOriginal(input, init);
        const data = await chrome.storage.session.get(["testTag", "testCalls"]);
        await chrome.storage.session.set({
          testCalls: Number(data.testCalls ?? 0) + 1,
        });
        if (data.testTag === "offline") throw new TypeError("Fixture offline");
        return Response.json({
          tag_name: data.testTag ?? chrome.runtime.getManifest().version,
          prerelease: false,
          draft: false,
        });
      };
    });
    const setTag = (tag: string) =>
      worker.evaluate((testTag) => chrome.storage.session.set({ testTag }), tag);
    const calls = () =>
      worker.evaluate(async () => (await chrome.storage.session.get("testCalls")).testCalls);
    const account = '<a data-testid="nav-account" href="/u/player">Your Profile</a>';
    await context.route("https://kosmora.io/**", (route) =>
      route.fulfill(
        route.request().resourceType() === "document"
          ? {
              contentType: "text/html",
              body:
                "<style>.rail{width:220px;padding:18px 12px 12px}.nr-foot{border-top:1px solid}.nr-util{display:flex;align-items:center;height:30px;gap:12px;padding:0 12px}.nr-util>svg{width:16px;height:16px}</style>" +
                '<div class="nv2"><aside class="rail"><div class="nr-foot"><a class="nr-util" href="/help"><svg></svg><span>Help</span></a></div><div class="nr-me" style="display:flex">' +
                account +
                '<a class="nr-gear" href="/settings">Settings</a></div></aside></div><main></main>',
            }
          : { json: {} },
      ),
    );
    await context.route("https://github.com/SYKRyan/kosmore/releases/**", (route) =>
      route.fulfill({ body: "Fixture release" }),
    );
    const game = await context.newPage();
    await game.goto("https://kosmora.io/home");
    const host = game.locator("[data-kosmore-release]");
    const label = host.getByRole("button", { name: "Open KosMore Settings" });
    await expect(label).toHaveText("✦KosMore");
    await expect(label).toHaveCSS("text-transform", "uppercase");
    const beforeHelp = game.locator(".rail > [data-kosmore-release] + .nr-foot");
    await expect(beforeHelp).toHaveCount(1);
    await game.locator(".nr-foot").evaluate((node) => node.replaceWith(node.cloneNode(true)));
    await expect(beforeHelp).toHaveCount(1);
    await expect(host).toHaveCount(1);
    await expect(game.locator('[data-testid="nav-account"] + .nr-gear')).toHaveCount(1);
    await expect(label).toHaveCSS("color", "rgb(222, 193, 127)");
    const help = game.getByRole("link", { name: "Help", exact: true });
    const star = label.locator(".kosmore-star");
    expect(await rightEdge(star)).toBeCloseTo(await rightEdge(help.locator("svg")), 1);
    const labelLeft = await label.evaluate((node) => {
      const range = document.createRange();
      range.selectNodeContents(node.lastChild!);
      return range.getBoundingClientRect().left;
    });
    expect(labelLeft).toBeCloseTo((await help.locator("span").boundingBox())!.x, 1);
    await expect.poll(calls).toBe(1);
    await label.hover();
    await expect(label.locator(".kosmore-star")).toHaveCSS("color", "rgb(255, 232, 175)");
    await label.focus();
    const opened = context.waitForEvent("page");
    await label.press("Enter");
    const settings = await opened;
    await expect(settings).toHaveURL(settingsUrl);
    const status = settings.locator("header [role=status]");
    const footerStatus = settings.locator("footer [role=status]");
    await expect(status).toBeEmpty();
    await expect(footerStatus).toBeEmpty();
    const draft = settings.locator("#hover-tooltip").getByRole("button", { name: "Remove Vortex" });
    await settings
      .locator("#hover-tooltip")
      .getByLabel("Add location")
      .selectOption({ label: "Vortex" });
    const header = settings.locator("header.header");
    const footer = settings.locator("footer.bottom");
    const action = { name: "Check for updates" };
    const check = header.getByRole("button", action);
    const footerCheck = footer.getByRole("button", action);
    await expect(check).toHaveText("");
    await expect(check).toHaveAttribute("title", action.name);
    await expect(footerCheck).toHaveText(action.name);
    for (const control of [check, footerCheck]) {
      await expect(control.locator("svg")).toBeVisible();
      await expect(control).toHaveCSS("color", "rgb(66, 239, 220)");
      await expect(control).toHaveCSS("background-image", "none");
      await expect(control).toHaveCSS("border-top-width", "0px");
    }
    const headerCheck = await check.boundingBox();
    const initialHeaderHeight = (await header.boundingBox())!.height;
    async function checkCompactRow(surface: Locator) {
      const info = (await surface.locator(".release-info").boundingBox())!;
      const button = (await surface.getByRole("button", action).boundingBox())!;
      expect(button.x - info.x - info.width).toBeCloseTo(4, 1);
      expect(button.y + button.height / 2).toBeCloseTo(info.y + info.height / 2, 0);
    }
    async function checkHeaderPlacement() {
      const box = (await header.boundingBox())!;
      const badge = (await header.locator(".account-badge").boundingBox())!;
      const control = (await check.boundingBox())!;
      expect(badge.y + badge.height / 2).toBeCloseTo(box.y + box.height / 2, 0);
      expect(control.x + control.width).toBeCloseTo(badge.x + badge.width, 0);
      expect(control.y).toBeGreaterThan(badge.y + badge.height);
      await checkCompactRow(header);
    }
    await checkHeaderPlacement();
    expect(headerCheck!.x).toBeGreaterThan(await rightEdge(header.locator("h1")));
    await checkCompactRow(footer);
    for (const result of [status, footerStatus])
      expect(await result.evaluate((node) => getComputedStyle(node, "::before").content)).toBe(
        "none",
      );
    await footerCheck.click();
    await expect(footerStatus).toHaveText("Up to date");
    expect(
      await footerStatus.evaluate((node) => getComputedStyle(node, "::before").content),
    ).toContain("·");
    await checkCompactRow(footer);
    await expect(status).toBeEmpty();
    await setTag("v60000.0.0");
    await check.click();
    const url = "https://github.com/SYKRyan/kosmore/releases/tag/v60000.0.0";
    const settingsLink = status.getByRole("link", {
      name: "New version available",
    });
    await expect(settingsLink).toHaveAttribute("href", url);
    expect(await status.evaluate((node) => getComputedStyle(node, "::before").content)).toContain(
      "·",
    );
    expect((await header.boundingBox())!.height).toBe(initialHeaderHeight);
    expect((await check.boundingBox())!.x).toBe(headerCheck!.x);
    await expect(footerStatus).toBeEmpty();
    await checkHeaderPlacement();
    await expect(settings.locator("footer")).toContainText("v" + version);
    const icon = host.getByRole("link", {
      name: "View KosMore 60000.0.0 release",
    });
    await expect(icon).toHaveAttribute("href", url);
    await game.mouse.move(500, 500);
    await label.evaluate((node) => node.blur());
    await expect(label).toHaveCSS("color", "rgb(255, 119, 119)");
    await expect(icon).toHaveCSS("color", "rgb(255, 119, 119)");
    expect((await icon.boundingBox())!.x).toBeGreaterThanOrEqual(await rightEdge(label));
    async function openRelease(action: () => Promise<void>, origin: Page) {
      const popup = origin.waitForEvent("popup");
      await action();
      const tab = await popup;
      await expect(tab).toHaveURL(url);
      await tab.close();
    }
    await openRelease(() => settingsLink.click(), settings);
    await openRelease(() => icon.press("Enter"), game);
    await expect(draft).toBeVisible();
    await game.setViewportSize({ width: 380, height: 760 });
    await game.evaluate((markup) => {
      history.pushState({}, "", "/collection");
      document.querySelector(".rail")!.outerHTML =
        '<nav class="nv-more" style="display:grid;gap:18px">' +
        markup.replace("<a ", '<a style="display:flex;align-items:center;min-height:64px" ') +
        '<a href="/invite">Invite friends</a></nav>';
    }, account);
    await expect(game.locator(".nv-more [data-kosmore-release]")).toHaveCount(1);
    const trigger = host.getByRole("button", { name: "KosMore menu" });
    await trigger.click();
    await expect(icon).toHaveAttribute("href", url);
    const phoneProfile = game.locator('.nv-more [data-testid="nav-account"]');
    await expect(host.locator("footer:last-child .km-settings")).toHaveText(/KosMore Settings/);
    const profileBox = (await phoneProfile.boundingBox())!;
    const rowBox = (await trigger.boundingBox())!;
    expect(rowBox).toMatchObject({ width: 44, height: 44 });
    expect(profileBox.x + profileBox.width - rowBox.x - rowBox.width).toBeCloseTo(10, 1);
    expect(rowBox.y + rowBox.height / 2).toBeCloseTo(profileBox.y + profileBox.height / 2, 1);
    await expect(host.getByRole("button", { name: "Pack History" })).toBeVisible();
    expect((await game.getByRole("link", { name: "Invite friends" }).boundingBox())!.y).toBeCloseTo(
      profileBox.y + profileBox.height + 18,
      1,
    );
    await openRelease(() => icon.click(), game);
    await trigger.click();
    await label.click();
    await expect(game).toHaveURL("https://kosmora.io/collection");
    expect(await calls()).toBe(3);
    await setTag("offline");
    await footerCheck.click();
    await expect(footerCheck).toHaveAttribute("title", /Try again/);
    await expect(footerStatus).toBeEmpty();
    await expect(status).toBeEmpty();
    await trigger.click();
    await expect(icon).toHaveAttribute("href", url);
    await setTag("v1.0.0");
    await check.click();
    await expect(status).toHaveText("Up to date");
    await expect(icon).toHaveCount(0);
    await game.keyboard.press("Escape");
    expect(await rightEdge(trigger)).toBeCloseTo((await rightEdge(phoneProfile)) - 10, 1);
    await phoneProfile.click({ position: { x: 16, y: 20 } });
    await expect(game).toHaveURL("https://kosmora.io/u/player");
    await settings.setViewportSize({ width: 380, height: 760 });
    await checkHeaderPlacement();
    await game.locator(".rail").evaluate((node) => node.remove());
    await expect(host).toHaveCount(0);
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});
