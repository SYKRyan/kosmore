import { test, expect, type Route } from "@playwright/test";

import { COPY_B, OPENING } from "../fixtures/data";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();

test("closing the popup after pressing the gavel still opens sale details", async () => {
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await fx.page.locator(".ko-grid-open").nth(1).hover();
  const popup = fx.page.locator("#kosmore-root");
  const sell = popup.getByRole("button", { name: "Sell card", exact: true });
  await expect(sell).toBeEnabled();
  fx.holdSlow = true;
  const verification = fx.page.waitForRequest("**/api/collection/42");
  await sell.click();
  await verification;
  await fx.page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(fx.page).toHaveURL(`https://kosmora.io/market/sell?subject=42&instance=${COPY_B}`);
  expect(fx.writeRequests).toBe(0);
});
test("pending sell navigation does not override another page the user opens", async () => {
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  // Resolve the displayed copy first so the in-flight request below is the
  // independent sell check, not an optional lookup cancelled on route changes.
  await fx.loadGameCopies(true);
  await fx.page.locator(".ko-grid-open").nth(1).hover();
  await expect(fx.page.locator("#kosmore-root").getByLabel("Owned copy")).toHaveAttribute(
    "data-copy-id",
    COPY_B,
  );
  const sell = fx.page
    .locator("#kosmore-root")
    .getByRole("button", { name: "Sell card", exact: true });
  await expect(sell).toBeEnabled();
  fx.holdSlow = true;
  const verification = fx.page.waitForResponse("**/api/collection/42");
  await Promise.all([fx.page.waitForRequest("**/api/collection/42"), sell.click()]);
  // Exercise same-document navigation: the content script remains alive.
  await fx.page.evaluate(() => {
    history.pushState({}, "", "/collection");
  });
  await verification;
  await fx.page.waitForTimeout(100);
  await expect(fx.page).toHaveURL("https://kosmora.io/collection");
  expect(fx.writeRequests).toBe(0);
});
test("friend notes and family tokens save below Collection/Profile and above Between You and survive reload", async () => {
  await fx.page.goto("https://kosmora.io/social?f=batu");
  const editor = fx.page.locator("#kosmore-friend-reminders");
  await expect(editor.getByLabel("Notes", { exact: true })).toBeEnabled();
  await expect(editor.locator(".content")).toHaveAttribute(
    "aria-label",
    "Private reminders for batu",
  );
  expect(
    await editor
      .locator(".section")
      .evaluateAll((sections) => sections.map((s) => s.querySelector("h3")?.textContent)),
  ).toEqual(["Families they like", "Notes"]);
  expect(
    await editor.evaluate((e) => ({
      parent: e.parentElement?.getAttribute("data-testid"),
      links: e.previousElementSibling?.previousElementSibling?.classList.contains("sb-links"),
      next: e.nextElementSibling?.textContent,
    })),
  ).toEqual({ parent: "sb-friend-card", links: true, next: "Between you" });
  await editor
    .getByLabel("Notes", { exact: true })
    .fill("Prefers ships. Ask before sending duplicates.");
  const families = editor.getByLabel("Families they like", { exact: true });
  await families.fill("Ships and Boats");
  await families.press("Enter");
  await families.fill("Fish");
  await families.press("Enter");
  await families.fill("fish");
  await editor.getByRole("button", { name: "Add", exact: true }).click();
  await expect(editor.getByRole("list", { name: "Preferred families" }).locator("li")).toHaveCount(
    2,
  );
  await editor.getByRole("button", { name: "Save reminders", exact: true }).click();
  await expect(editor.getByRole("status")).toHaveText("Saved locally");
  expect(
    await fx.worker.evaluate(
      async () =>
        (await chrome.storage.local.get("kosmore.friend.fixtureplayer.batu"))[
          "kosmore.friend.fixtureplayer.batu"
        ],
    ),
  ).toEqual({
    schemaVersion: 1,
    notes: "Prefers ships. Ask before sending duplicates.",
    families: ["Ships and Boats", "Fish"],
  });
  await editor.getByLabel("Notes", { exact: true }).fill("Discard this edit");
  await editor.getByRole("button", { name: "Remove family Fish", exact: true }).click();
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(editor.getByLabel("Notes", { exact: true })).toHaveValue(
    "Prefers ships. Ask before sending duplicates.",
  );
  await expect(
    editor.getByRole("button", { name: "Remove family Fish", exact: true }),
  ).toBeVisible();
  await fx.page.reload();
  await expect(editor.getByLabel("Notes", { exact: true })).toHaveValue(
    "Prefers ships. Ask before sending duplicates.",
  );
  await expect(
    editor.getByRole("button", {
      name: "Remove family Ships and Boats",
      exact: true,
    }),
  ).toBeVisible();
  await editor.scrollIntoViewIfNeeded();
  await fx.page.screenshot({
    path: "test-results/screenshots/friend-reminders.png",
    fullPage: true,
  });
  await expect(fx.page.locator("body")).toHaveAttribute("data-native-action", "");
  expect(fx.writeRequests).toBe(0);
});
test("reminders follow friend selection and remain separate between signed-in accounts", async () => {
  await fx.page.goto("https://kosmora.io/social");
  const editor = fx.page.locator("#kosmore-friend-reminders");
  const notes = editor.getByLabel("Notes", { exact: true });
  await expect(notes).toBeEnabled();
  await notes.fill("Batu reminder");
  await editor.getByRole("button", { name: "Save reminders", exact: true }).click();
  await expect(editor.getByRole("status")).toHaveText("Saved locally");
  await fx.page.locator('[data-friend="FriendB"]').click();
  await expect(editor.locator(".content")).toHaveAttribute(
    "aria-label",
    "Private reminders for FriendB",
  );
  await expect(notes).toBeEnabled();
  await expect(notes).toHaveValue("");
  await notes.fill("Other friend reminder");
  await editor.getByRole("button", { name: "Save reminders", exact: true }).click();
  await expect(editor.getByRole("status")).toHaveText("Saved locally");
  await fx.page.locator('[data-friend="batu"]').click();
  await expect(notes).toHaveValue("Batu reminder");
  fx.account = "OtherPlayer";
  await fx.page.evaluate(() => {
    document.querySelector(".rail a")!.setAttribute("href", "/u/OtherPlayer");
  });
  await expect(notes).toHaveValue("");
  await expect(notes).toBeEnabled();
  await notes.fill("Different account reminder");
  await editor.getByRole("button", { name: "Save reminders", exact: true }).click();
  await expect(editor.getByRole("status")).toHaveText("Saved locally");
  fx.account = "FixturePlayer";
  await fx.page.evaluate(() => {
    document.querySelector(".rail a")!.setAttribute("href", "/u/FixturePlayer");
  });
  await expect(notes).toHaveValue("Batu reminder");
  expect(
    await fx.worker.evaluate(
      async () =>
        (await chrome.storage.local.get("kosmore.friend.otherplayer.batu"))[
          "kosmore.friend.otherplayer.batu"
        ],
    ),
  ).toMatchObject({ notes: "Different account reminder" });
  expect(fx.writeRequests).toBe(0);
});
test("a save after an account change cannot put a draft into either account's reminders", async () => {
  await fx.page.goto("https://kosmora.io/social?f=batu");
  const editor = fx.page.locator("#kosmore-friend-reminders");
  const notes = editor.getByLabel("Notes", { exact: true });
  await expect(notes).toBeEnabled();
  await notes.fill("Do not save across accounts");
  fx.account = "OtherPlayer";
  await editor.getByRole("button", { name: "Save reminders", exact: true }).click();
  await expect(editor.getByRole("status")).toContainText("Your account is changing");
  await expect(notes).toBeDisabled();
  expect(
    await fx.worker.evaluate(async () =>
      Object.keys(await chrome.storage.local.get(null)).filter((k) =>
        k.startsWith("kosmore.friend."),
      ),
    ),
  ).toEqual([]);
  expect(fx.writeRequests).toBe(0);
});
test("reminders receive other-tab saves while preserving an unsaved local draft", async () => {
  await fx.page.goto("https://kosmora.io/social?f=batu");
  const editor = fx.page.locator("#kosmore-friend-reminders");
  const notes = editor.getByLabel("Notes", { exact: true });
  await expect(notes).toBeEnabled();
  await fx.worker.evaluate(async () => {
    await chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "From another tab",
        families: ["Fish"],
      },
    });
  });
  await expect(notes).toHaveValue("From another tab");
  await notes.fill("My unsaved draft");
  await fx.worker.evaluate(async () => {
    await chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "Newer remote edit",
        families: ["Ships and Boats"],
      },
    });
  });
  await expect(editor.getByRole("status")).toContainText("Updated in another tab");
  await expect(notes).toHaveValue("My unsaved draft");
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(notes).toHaveValue("Newer remote edit");
  await expect(
    editor.getByRole("button", {
      name: "Remove family Ships and Boats",
      exact: true,
    }),
  ).toBeVisible();
  expect(fx.writeRequests).toBe(0);
});
test("a delayed account read never populates a different friend's editor", async () => {
  await fx.worker.evaluate(async () => {
    await chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "Batu only",
        families: [],
      },
      "kosmore.friend.fixtureplayer.friendb": {
        schemaVersion: 1,
        notes: "FriendB only",
        families: [],
      },
    });
  });
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  let held = false;
  const pause = async (route: Route) => {
    if (!held) {
      held = true;
      await ready;
    }
    await route.fallback();
  };
  await fx.page.route("**/api/me", pause);
  try {
    await fx.page.goto("https://kosmora.io/social?f=batu");
    const editor = fx.page.locator("#kosmore-friend-reminders");
    await expect(editor.getByLabel("Notes", { exact: true })).toBeDisabled();
    await fx.page.locator('[data-friend="FriendB"]').click();
    await expect(editor.getByLabel("Notes", { exact: true })).toHaveValue("FriendB only");
    release();
    await expect(editor.locator(".content")).toHaveAttribute(
      "aria-label",
      "Private reminders for FriendB",
    );
    await expect(editor.getByLabel("Notes", { exact: true })).toHaveValue("FriendB only");
  } finally {
    release();
    await fx.page.unroute("**/api/me", pause);
  }
  expect(fx.writeRequests).toBe(0);
});
test("reminders stay within a narrow screen and disappear on other social subpages", async () => {
  await fx.page.setViewportSize({ width: 650, height: 900 });
  try {
    await fx.page.goto("https://kosmora.io/social?f=batu");
    const editor = fx.page.locator("#kosmore-friend-reminders");
    await expect(editor.getByLabel("Notes", { exact: true })).toBeEnabled();
    const box = await editor.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(650);
    await fx.page.evaluate(() => {
      history.pushState({}, "", "/social?v=give&f=batu");
      document.querySelector(".sb-side")!.setAttribute("class", "sb-side giving");
    });
    await expect(editor).toHaveCount(0);
    await fx.page.evaluate(() => {
      history.pushState({}, "", "/social?f=batu");
      document.querySelector(".sb-side")!.setAttribute("class", "sb-side");
    });
    await expect(editor).toHaveCount(1);
    expect(fx.writeRequests).toBe(0);
  } finally {
    await fx.page.setViewportSize({ width: 1440, height: 1000 });
  }
});
test("family search accepts only catalog choices and preserves commas in names", async () => {
  await fx.page.goto("https://kosmora.io/social?f=batu");
  const editor = fx.page.locator("#kosmore-friend-reminders");
  const family = editor.getByRole("combobox", {
    name: "Families they like",
    exact: true,
  });
  await family.fill("Invented invalid family");
  await editor.getByRole("button", { name: "Add", exact: true }).click();
  await expect(editor.getByRole("status")).toContainText("Choose a valid family");
  await expect(editor.locator(".tokens li")).toHaveCount(0);
  await family.fill("ducks");
  await expect(
    editor.getByRole("option", {
      name: "Ducks, Geese and Swans · Animals",
      exact: true,
    }),
  ).toBeVisible();
  await family.press("ArrowDown");
  await family.press("Enter");
  await editor.getByRole("button", { name: "Save reminders", exact: true }).click();
  await expect(editor.getByRole("status")).toHaveText("Saved locally");
  await fx.page.reload();
  await expect(
    editor.getByRole("button", {
      name: "Remove family Ducks, Geese and Swans",
      exact: true,
    }),
  ).toBeVisible();
  await family.fill("cinema");
  await editor.getByRole("option", { name: "Cinéma · Arts", exact: true }).click();
  await expect(
    editor.getByRole("button", { name: "Remove family Cinéma", exact: true }),
  ).toBeVisible();
  expect(fx.writeRequests).toBe(0);
});
test("a catalog failure preserves old tokens and notes remain editable while retry restores choices", async () => {
  await fx.marketData();
  fx.familyCatalogFailure = true;
  await fx.worker.evaluate(async () => {
    await chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "Keep this",
        families: ["Previously entered family"],
      },
    });
  });
  await fx.page.goto("https://kosmora.io/social?f=batu");
  const editor = fx.page.locator("#kosmore-friend-reminders");
  await expect(editor.getByText(/Family list unavailable/)).toBeVisible();
  await expect(
    editor.getByRole("combobox", { name: "Families they like", exact: true }),
  ).toBeDisabled();
  await expect(
    editor.getByRole("button", {
      name: "Remove family Previously entered family",
      exact: true,
    }),
  ).toBeVisible();
  await editor.getByLabel("Notes", { exact: true }).fill("Notes can still save");
  await editor.getByRole("button", { name: "Save reminders", exact: true }).click();
  await expect(editor.getByRole("status")).toHaveText("Saved locally");
  fx.familyCatalogFailure = false;
  await editor.getByRole("button", { name: "Retry families", exact: true }).click();
  await expect(
    editor.getByRole("combobox", { name: "Families they like", exact: true }),
  ).toBeEnabled();
  await expect(
    editor.getByRole("button", {
      name: "Remove family Previously entered family",
      exact: true,
    }),
  ).toBeVisible();
  expect(fx.writeRequests).toBe(0);
});
test("Market is selected by default and Trade matches only current friends' saved families", async () => {
  await fx.marketData();
  await fx.worker.evaluate(async () => {
    const r = (families: string[]) => ({
      schemaVersion: 1,
      notes: "private",
      families,
    });
    await chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": r(["Astronomy"]),
      "kosmore.friend.fixtureplayer.friendb": r(["Astronomy", "Space Exploration"]),
      "kosmore.friend.otherplayer.nomatch": r(["Astronomy"]),
      "kosmore.friend.fixtureplayer.formerfriend": r(["Astronomy"]),
    });
  });
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-article").hover();
  const popup = fx.page.locator("#kosmore-root");
  await expect(popup.getByRole("tab", { name: "Market", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const before = await popup.evaluate((e) => ({
    width: (e as HTMLElement).offsetWidth,
    height: (e as HTMLElement).offsetHeight,
  }));
  await popup.getByRole("tab", { name: "Market", exact: true }).press("ArrowRight");
  await expect(popup.getByRole("tab", { name: "My listing history", exact: true })).toBeFocused();
  await popup.getByRole("tab", { name: "My listing history", exact: true }).press("ArrowRight");
  await expect(popup.getByRole("tab", { name: "Trade", exact: true })).toBeFocused();
  await expect(
    popup.getByRole("list", { name: "Matching friends", exact: true }).locator(".friend-name"),
  ).toHaveText(["FriendB", "batu"]);
  await expect(popup.getByRole("tabpanel", { name: "Market", exact: true })).toBeHidden();
  expect(
    await popup.evaluate((e) => ({
      width: (e as HTMLElement).offsetWidth,
      height: (e as HTMLElement).offsetHeight,
    })),
  ).toEqual(before);
  await fx.worker.evaluate(async () => {
    await chrome.storage.local.set({
      "kosmore.friend.fixtureplayer.batu": {
        schemaVersion: 1,
        notes: "private",
        families: [],
      },
    });
  });
  await expect(
    popup.getByRole("list", { name: "Matching friends", exact: true }).locator(".friend-name"),
  ).toHaveText(["FriendB"]);
  await popup.getByRole("tab", { name: "Trade", exact: true }).press("Home");
  await expect(popup.getByRole("tabpanel", { name: "Market", exact: true })).toBeVisible();
  await expect(popup.locator(".daily-prices tbody tr")).toHaveCount(6);
  expect(fx.writeRequests).toBe(0);
});
