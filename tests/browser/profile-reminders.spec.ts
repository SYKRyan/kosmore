import {
  test,
  expect,
  type BrowserContext,
  type Page,
  type Worker,
  type Locator,
} from "@playwright/test";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, dirname, basename } from "node:path";
import { launchTestBrowser } from "./browser";
import { defaults } from "../../src/shared/settings";
import { me } from "../fixtures/data";
import { profileFixture } from "../fixtures/profile";
import { socialFixture } from "../fixtures/social";
import { familyCatalog } from "../fixtures/families";

let context: BrowserContext, worker: Worker, page: Page, profile: string, extensionId: string;
let account = "FixturePlayer",
  writes = 0,
  familiesFail = false;
const key = "kosmore.friend.fixtureplayer.batu";
const stored = () => ({
  "kosmore.settings": defaults(),
  [key]: {
    schemaVersion: 1,
    notes: "Bring a gift 🌌\nPrivate profile note",
    families: ["Ships and Boats", "Cinéma"],
  },
  "kosmore.friend.fixtureplayer.friendb": {
    schemaVersion: 1,
    notes: "Only Friend B",
    families: ["Fish"],
  },
  "kosmore.friend.otherplayer.batu": {
    schemaVersion: 1,
    notes: "Other account only",
    families: ["Pop Singers"],
  },
});
const editor = () => page.locator("#kosmore-profile-reminders");
const trigger = () => page.locator("#kosmore-profile-trigger").getByRole("button");
async function checkAddPlacement(host: Locator) {
  const box = await host.locator(".token-editor").boundingBox();
  const add = await host.getByRole("button", { name: "Add", exact: true }).boundingBox();
  expect(add!.y).toBeGreaterThan(box!.y + box!.height);
  expect(Math.abs(add!.x + add!.width - box!.x - box!.width)).toBeLessThan(2);
  const footer = await host.locator(".footer").boundingBox();
  const status = await host.getByRole("status").boundingBox();
  const actions = await host.locator(".footer-actions").boundingBox();
  expect(Math.abs(status!.x - footer!.x)).toBeLessThan(2);
  expect(Math.abs(actions!.x + actions!.width - footer!.x - footer!.width)).toBeLessThan(2);
}
async function open() {
  await trigger().click();
  await expect(editor().getByLabel("Notes", { exact: true })).toHaveValue(
    "Bring a gift 🌌\nPrivate profile note",
  );
}
test.beforeAll(async () => {
  profile = await mkdtemp(resolve(tmpdir(), "kosmore-profile-reminders-"));
  context = await launchTestBrowser(profile, {
    channel: "chromium",
    headless: true,
    viewport: { width: 1440, height: 1000 },
    args: [`--disable-extensions-except=${resolve("dist")}`, `--load-extension=${resolve("dist")}`],
  });
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  extensionId = new URL(worker.url()).host;
  await context.route("https://kosmora.io/**", async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname;
    if (path.startsWith("/api/")) {
      if (route.request().method() !== "GET") writes++;
      if (path === "/api/atlas/families" && familiesFail) {
        await route.fulfill({ status: 503, json: {} });
        return;
      }
      await route.fulfill({
        json:
          path === "/api/me"
            ? { ...me, handle: account }
            : path === "/api/atlas/families"
              ? familyCatalog
              : {},
      });
    } else
      await route.fulfill({
        contentType: "text/html",
        body:
          path === "/social"
            ? socialFixture(account)
            : profileFixture(path.split("/").at(-1), account),
      });
  });
});
test.beforeEach(async () => {
  account = "FixturePlayer";
  writes = 0;
  familiesFail = false;
  await worker.evaluate(async (data) => {
    await chrome.storage.local.clear();
    await chrome.storage.session.clear();
    await chrome.storage.local.set(data);
  }, stored());
  page = await context.newPage();
  await page.goto("https://kosmora.io/u/batu");
});
test.afterEach(async () => {
  expect(writes).toBe(0);
  await page.close();
});
test.afterAll(async () => {
  await context?.close();
  if (profile) {
    if (
      dirname(profile) !== resolve(tmpdir()) ||
      !basename(profile).startsWith("kosmore-profile-reminders-")
    )
      throw new Error("Unexpected test profile");
    await rm(profile, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 100,
    });
  }
});

test("profile button overlaps the banner corner without adding a row and opens shared reminders", async () => {
  await expect(trigger()).toBeVisible();
  await expect(page.locator(".pf-name")).toHaveText("batu");
  await expect(trigger().locator('svg[viewBox="0 0 26 26"]')).toBeVisible();
  const icon = (await trigger().locator("svg").boundingBox())!;
  const disc = (await trigger().locator("span").boundingBox())!;
  expect(Math.hypot(icon.width, icon.height)).toBeLessThan(disc.width - 4);
  expect(icon.x + icon.width / 2).toBeCloseTo(disc.x + disc.width / 2, 0);
  expect(icon.y + icon.height / 2).toBeCloseTo(disc.y + disc.height / 2, 0);
  await page.addStyleTag({ content: ".pf-banner { overflow: hidden; }" });
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const banner = (await page.locator(".pf-banner").boundingBox())!;
    const albums = (await page.locator(".pf-albums").boundingBox())!;
    const bottom = banner.y + banner.height;
    expect(albums.y - bottom).toBeCloseTo(width === 390 ? 36 : 44, 0);
    await expect
      .poll(async () => {
        const box = (await trigger().boundingBox())!;
        return Math.max(
          Math.abs(box.x - banner.x + 14),
          Math.abs(box.y + box.height - bottom - 14),
        );
      })
      .toBeLessThan(1);
    await page.screenshot({ path: `test-results/screenshots/profile-button-${width}.png` });
  }
  await expect(editor()).toHaveCount(0);
  await trigger().screenshot({
    path: "test-results/screenshots/profile-button-detail.png",
    style: "#kosmore-profile-trigger { transform: scale(6) }",
  });
  await open();
  await expect(editor()).toHaveAttribute("role", "dialog");
  await checkAddPlacement(editor());
  await expect(editor().getByRole("list", { name: "Preferred families" })).toContainText("Cinéma");
  await editor().getByLabel("Families they like", { exact: true }).fill("Fish");
  await editor().getByRole("option", { name: /Fish/ }).click();
  await editor().getByLabel("Notes", { exact: true }).fill("Updated from profile 🐟");
  await editor().getByRole("button", { name: "Save reminders", exact: true }).click();
  await expect(editor().getByRole("status")).toHaveText("Saved locally");
  const value = await worker.evaluate(
    async (key) => (await chrome.storage.local.get(key))[key],
    key,
  );
  expect(value).toMatchObject({
    notes: "Updated from profile 🐟",
    families: ["Ships and Boats", "Cinéma", "Fish"],
  });
  await page.goto("https://kosmora.io/social?f=batu");
  await page.locator("#kosmore-social-trigger").getByRole("button").click();
  const social = page.locator("#kosmore-friend-reminders");
  await expect(social.getByLabel("Notes", { exact: true })).toHaveValue("Updated from profile 🐟");
  await expect(social.getByRole("list", { name: "Preferred families" })).toContainText("Fish");
  await checkAddPlacement(social);
  await social.screenshot({
    path: "test-results/screenshots/social-reminders-add-button.png",
  });
});

test("pin moves the same unsaved editor above Albums, uses two columns, and persists across profiles", async () => {
  await open();
  await editor().getByLabel("Notes", { exact: true }).fill("Unsaved pin draft");
  await editor().getByRole("button", { name: "Pin reminders to profile", exact: true }).click();
  await expect(editor()).toHaveAttribute("data-mode", "widget");
  await expect(page.locator("#kosmore-profile-trigger")).toBeHidden();
  await expect(editor().getByLabel("Notes", { exact: true })).toHaveValue("Unsaved pin draft");
  expect(
    await editor().evaluate((node) => node.nextElementSibling?.classList.contains("pf-albums")),
  ).toBe(true);
  const widget = await editor().boundingBox(),
    brand = await editor().locator(".brand").boundingBox(),
    pin = await editor().locator(".profile-pin").boundingBox();
  expect(Math.abs(brand!.x - widget!.x - 24)).toBeLessThan(2);
  expect(Math.abs(pin!.x + pin!.width - widget!.x - widget!.width + 19)).toBeLessThan(2);
  await expect(editor().locator("h2")).toHaveCount(0);
  expect(brand!.y).toBeLessThan(widget!.y + 50);
  expect(brand!.x + brand!.width).toBeLessThan(pin!.x);
  const families = await editor().locator(".families-section").boundingBox(),
    notes = await editor().locator(".notes-section").boundingBox();
  expect(notes!.x).toBeGreaterThan(families!.x + families!.width);
  expect(Math.abs(notes!.y - families!.y)).toBeLessThan(2);
  await mkdir("test-results/screenshots", { recursive: true });
  await page.screenshot({
    path: "test-results/screenshots/profile-reminders-pinned.png",
  });
  await page.reload();
  await expect(editor()).toHaveAttribute("data-mode", "widget");
  await expect(editor().getByLabel("Notes", { exact: true })).toHaveValue(
    "Bring a gift 🌌\nPrivate profile note",
  );
  await page.goto("https://kosmora.io/u/FriendB");
  await expect(editor().getByLabel("Notes", { exact: true })).toHaveValue("Only Friend B");
  await expect(editor()).not.toContainText("batu");
  await editor().getByRole("button", { name: "Unpin profile reminders", exact: true }).click();
  await expect(editor()).toHaveAttribute("data-mode", "popup");
  await expect(trigger()).toBeVisible();
  await expect(editor()).toBeVisible();
  await editor().getByRole("button", { name: "Close profile reminders" }).click();
  await expect(editor()).toBeHidden();
});

test("Social launches below Collection/Profile and pins above Between You independently of Profile", async () => {
  await page.goto("https://kosmora.io/social?f=batu");
  const socialTrigger = page.locator("#kosmore-social-trigger");
  const socialEditor = page.locator("#kosmore-friend-reminders");
  await expect(socialTrigger).toBeVisible();
  const links = page.locator(".sb-links");
  await expect(links.locator("li")).toHaveText([/Collection/, /Profile/, /KosMore/]);
  await expect(links.getByRole("link")).toHaveCount(2);
  await expect(socialTrigger.locator("button.sb-link > svg:first-child")).toBeVisible();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const native = (await links.getByRole("link").last().boundingBox())!;
    const row = (await socialTrigger.getByRole("button").boundingBox())!;
    expect(row.x).toBe(native.x);
    expect(row.width).toBe(native.width);
    expect(row.height).toBe(native.height);
    await page
      .locator('[data-testid="sb-friend-card"]')
      .screenshot({ path: `test-results/screenshots/social-row-${width}.png` });
  }
  await expect(socialEditor).toHaveCount(0);
  await socialTrigger.getByRole("button").click();
  await expect(socialEditor).toHaveAttribute("role", "dialog");
  await socialEditor.getByLabel("Notes", { exact: true }).fill("Unsaved Social pin draft");
  await socialEditor.getByRole("button", { name: "Pin reminders to Social", exact: true }).click();
  await expect(socialEditor).toHaveAttribute("data-mode", "widget");
  await expect(socialTrigger).toBeHidden();
  await expect(links.locator("li")).toHaveCount(2);
  await expect(socialEditor.getByLabel("Notes", { exact: true })).toHaveValue(
    "Unsaved Social pin draft",
  );
  expect(await socialEditor.evaluate((node) => node.nextElementSibling?.textContent)).toBe(
    "Between you",
  );
  expect(
    await worker.evaluate(
      async () => (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"],
    ),
  ).toMatchObject({
    socialRemindersPinned: true,
    profileRemindersPinned: false,
  });
  await page.goto("https://kosmora.io/u/batu");
  await expect(trigger()).toBeVisible();
  await open();
  await editor().getByRole("button", { name: "Pin reminders to profile", exact: true }).click();
  await page.goto("https://kosmora.io/social?f=batu");
  await expect(socialEditor).toHaveAttribute("data-mode", "widget");
  await socialEditor.getByRole("button", { name: "Unpin social reminders", exact: true }).click();
  await expect(socialEditor).toHaveAttribute("data-mode", "popup");
  await expect(socialTrigger).toBeVisible();
  expect(
    await worker.evaluate(
      async () => (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"],
    ),
  ).toMatchObject({
    socialRemindersPinned: false,
    profileRemindersPinned: true,
  });
  await socialEditor.getByRole("button", { name: "Pin reminders to Social", exact: true }).click();
  await page.goto("https://kosmora.io/u/batu");
  await expect(editor()).toHaveAttribute("data-mode", "widget");
  await editor().getByRole("button", { name: "Unpin profile reminders", exact: true }).click();
  expect(
    await worker.evaluate(
      async () => (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"],
    ),
  ).toMatchObject({
    socialRemindersPinned: true,
    profileRemindersPinned: false,
  });
});

test("Social popup, mobile widget, and its own settings preserve shared reminders", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("https://kosmora.io/social?f=batu");
  const socialTrigger = page.locator("#kosmore-social-trigger").getByRole("button");
  const socialEditor = page.locator("#kosmore-friend-reminders");
  await socialTrigger.focus();
  await socialTrigger.press("Enter");
  await expect(socialEditor.getByLabel("Notes", { exact: true })).toBeEnabled();
  await socialEditor.getByRole("button", { name: "Close social reminders", exact: true }).focus();
  await page.keyboard.press("Escape");
  await expect(socialEditor).toBeHidden();
  await expect(socialTrigger).toBeFocused();
  await socialTrigger.click();
  await page.locator(".sb-card-name").click();
  await expect(socialEditor).toBeHidden();
  await socialTrigger.click();
  await socialEditor.getByLabel("Notes", { exact: true }).fill("Mobile Social draft");
  await socialEditor.getByRole("button", { name: "Pin reminders to Social", exact: true }).click();
  await expect(socialEditor).toHaveAttribute("data-mode", "widget");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await mkdir("test-results/screenshots", { recursive: true });
  await page.screenshot({
    path: "test-results/screenshots/social-reminders-pinned-390.png",
    fullPage: true,
  });
  const options = await context.newPage();
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html#social-reminders`);
    const section = options.locator("#social-reminders");
    const pin = section.getByRole("checkbox", {
      name: "Keep reminders pinned on Social",
    });
    const profilePin = section.getByRole("checkbox", {
      name: "Keep reminders pinned on profiles",
    });
    const showSocial = section.getByRole("button", {
      name: "Remove Social",
    });
    await expect(pin).toBeChecked();
    await expect(profilePin).not.toBeChecked();
    await pin.uncheck();
    await pin.check();
    await expect(pin).toBeChecked();
    await pin.uncheck();
    await expect(socialTrigger).toBeVisible();
    await socialTrigger.click();
    await expect(socialEditor.getByLabel("Notes", { exact: true })).toHaveValue(
      "Mobile Social draft",
    );
    await showSocial.click();
    await expect(page.locator("#kosmore-social-trigger")).toHaveCount(0);
    await expect(socialEditor).toHaveCount(0);
    await expect(pin).toHaveCount(0);
    await expect(profilePin).toBeEnabled();
    await section.getByLabel("Add location").selectOption({ label: "Social" });
    await expect(socialTrigger).toBeVisible();
    expect(
      await worker.evaluate(async (key) => (await chrome.storage.local.get(key))[key], key),
    ).toMatchObject({ notes: "Bring a gift 🌌\nPrivate profile note" });
  } finally {
    await options.close();
  }
});

test("keyboard, popup dismissal and narrow profile layout stay usable", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await trigger().focus();
  await trigger().press("Enter");
  await expect(editor().getByLabel("Notes", { exact: true })).toBeEnabled();
  await expect(editor().getByRole("button", { name: "Pin reminders to profile" })).toBeFocused();
  await page.screenshot({
    path: "test-results/screenshots/profile-reminders-popup-390.png",
  });
  await editor().getByLabel("Families they like", { exact: true }).focus();
  await page.keyboard.press("Escape");
  await expect(editor()).toBeVisible();
  await editor().getByRole("button", { name: "Pin reminders to profile" }).focus();
  const box = await editor().boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(12);
  expect(box!.x + box!.width).toBeLessThanOrEqual(378);
  await page.keyboard.press("Escape");
  await expect(editor()).toBeHidden();
  await expect(trigger()).toBeFocused();
  await trigger().press("Enter");
  await editor().getByRole("button", { name: "Pin reminders to profile" }).click();
  await expect(editor()).toHaveAttribute("data-mode", "widget");
  const families = await editor().locator(".families-section").boundingBox(),
    notes = await editor().locator(".notes-section").boundingBox();
  expect(notes!.y).toBeGreaterThan(families!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({
    path: "test-results/screenshots/profile-reminders-widget-390.png",
    fullPage: true,
  });
});

test("pinned notes follow the token box height as saved families grow and tokens are removed", async () => {
  await open();
  await editor().getByRole("button", { name: "Pin reminders to profile", exact: true }).click();
  const families = [
    "Video Games",
    "Puzzle Video Games",
    "Racing Video Games",
    "Role-Playing Video Games",
    "Strategy Video Games",
    "Arcade Video Games",
    "Sports Video Games",
    "Fighting Games",
    "Massively Multiplayer Online Games",
    "Survival Horror Games",
  ];
  await worker.evaluate(
    async ({ key, families }) => {
      await chrome.storage.local.set({
        [key]: {
          schemaVersion: 1,
          notes: "A long note stays aligned with the family box.",
          families,
        },
      });
    },
    { key, families },
  );
  const tokenBox = editor().locator(".token-editor"),
    notes = editor().getByLabel("Notes", { exact: true });
  await expect(editor().locator(".token")).toHaveCount(families.length);
  const aligned = async () => {
    const box = (await tokenBox.boundingBox())!,
      area = (await notes.boundingBox())!;
    return Math.max(Math.abs(box.y - area.y), Math.abs(box.height - area.height));
  };
  await expect.poll(aligned).toBeLessThan(2);
  const expanded = (await notes.boundingBox())!.height;
  await page.screenshot({
    path: "test-results/screenshots/profile-reminders-aligned-notes.png",
  });
  for (const family of families.slice(2))
    await editor()
      .getByRole("button", { name: `Remove family ${family}`, exact: true })
      .click();
  await expect.poll(aligned).toBeLessThan(2);
  expect((await notes.boundingBox())!.height).toBeLessThan(expanded);
  await checkAddPlacement(editor());
});

test("master and page visibility apply live and retain pin preferences and notes", async () => {
  await open();
  const options = await context.newPage();
  const social = await context.newPage();
  try {
    await social.goto("https://kosmora.io/social?f=batu");
    const socialTrigger = social.locator("#kosmore-social-trigger");
    await expect(socialTrigger).toBeVisible();
    await options.goto(`chrome-extension://${extensionId}/options.html#social-reminders`);
    const section = options.locator("#social-reminders");
    const master = section.getByRole("switch", {
      name: "Enable social reminders",
    });
    const showSocial = section.getByRole("button", {
      name: "Remove Social",
    });
    const showProfile = section.getByRole("button", {
      name: "Remove User Profiles",
    });
    const pin = section.getByRole("checkbox", {
      name: "Keep reminders pinned on profiles",
    });
    await pin.check();
    await expect(section.getByRole("status")).toContainText("Saved.");
    const socialMaster = options.getByRole("switch", { name: "Enable Social", exact: true });
    await socialMaster.uncheck();
    await expect(editor()).toHaveCount(0);
    await expect(socialTrigger).toHaveCount(0);
    await expect(master).toBeDisabled();
    await options.reload();
    await expect(socialMaster).not.toBeChecked();
    await socialMaster.check();
    await expect(editor()).toBeVisible();
    await expect(socialTrigger).toBeVisible();
    await master.uncheck();
    await expect(editor()).toHaveCount(0);
    await expect(socialTrigger).toHaveCount(0);
    await expect(showSocial).toBeDisabled();
    await expect(showProfile).toBeDisabled();
    await expect(pin).toBeDisabled();
    await options.reload();
    await expect(master).toBeEnabled();
    await expect(master).not.toBeChecked();
    await master.check();
    await expect(editor()).toBeVisible();
    await expect(socialTrigger).toBeVisible();
    await showProfile.click();
    await expect(page.locator("#kosmore-profile-trigger")).toHaveCount(0);
    await expect(editor()).toHaveCount(0);
    await options.reload();
    await expect(showProfile).toHaveCount(0);
    await expect(pin).toHaveCount(0);
    await expect(showSocial).toBeVisible();
    await master.uncheck();
    await expect(socialTrigger).toHaveCount(0);
    await master.check();
    await expect(socialTrigger).toBeVisible();
    await expect(showProfile).toHaveCount(0);
    await expect(editor()).toHaveCount(0);
    expect(
      await worker.evaluate(async (key) => (await chrome.storage.local.get(key))[key], key),
    ).toMatchObject({ notes: "Bring a gift 🌌\nPrivate profile note" });
    await section.getByLabel("Add location").selectOption({ label: "User Profiles" });
    await expect(section.getByRole("status")).toContainText("Saved.");
    await expect(editor()).toBeVisible();
    await expect(pin).toBeEnabled();
    await expect(pin).toBeChecked();
  } finally {
    await options.close();
    await social.close();
  }
});

test("profile reminders stay in sync with Social and protect account boundaries", async () => {
  await open();
  const social = await context.newPage();
  try {
    await social.goto("https://kosmora.io/social?f=batu");
    await social.locator("#kosmore-social-trigger").getByRole("button").click();
    const controls = social.locator("#kosmore-friend-reminders");
    await controls.getByLabel("Notes", { exact: true }).fill("Shared from Social");
    await controls.getByRole("button", { name: "Save reminders", exact: true }).click();
    await expect(editor().getByLabel("Notes", { exact: true })).toHaveValue("Shared from Social");
    account = "OtherPlayer";
    await page.evaluate(() => {
      document.querySelector(".rail a")!.setAttribute("href", "/u/OtherPlayer");
    });
    await trigger().click();
    await expect(editor().getByLabel("Notes", { exact: true })).toHaveValue("Other account only");
    await expect(editor().locator(".tokens")).toContainText("Pop Singers");
  } finally {
    await social.close();
  }
});

test("family failures keep saved notes usable and stale profile markup does not bind to a different player", async () => {
  familiesFail = true;
  await open();
  await expect(editor().getByText(/Family list unavailable/)).toBeVisible();
  await editor().getByLabel("Notes", { exact: true }).fill("");
  await editor().getByRole("button", { name: "Save reminders", exact: true }).click();
  await expect(editor().getByRole("status")).toHaveText("Saved locally");
  familiesFail = false;
  await editor().getByRole("button", { name: "Retry families", exact: true }).click();
  await expect(editor().getByLabel("Families they like", { exact: true })).toBeEnabled();
  await page.evaluate(() => {
    history.pushState({}, "", "/u/FriendB");
    document.body.append(document.createElement("hr"));
  });
  await expect(editor()).toHaveCount(0);
  await expect(page.locator("#kosmore-profile-trigger")).toHaveCount(0);
  await page.evaluate(() => {
    document.querySelector(".pf-name")!.textContent = "FriendB";
  });
  await trigger().click();
  await expect(editor().getByLabel("Notes", { exact: true })).toHaveValue("Only Friend B");
});
