import type { Settings } from "../../src/shared/types";
import { test, expect } from "@playwright/test";
import { useExtensionFixture } from "./extension-fixture";

const fx = useExtensionFixture();

test("location pickers stay searchable and synchronize across settings tabs", async () => {
  const page = await fx.context.newPage();
  const other = await fx.context.newPage();
  try {
    for (const tab of [page, other])
      await tab.goto(`chrome-extension://${fx.extensionId}/options.html#card-overlays`);
    const cards = page.locator("#card-overlays");
    const search = page.getByRole("searchbox", { name: "Search settings" });
    const list = cards.getByRole("group", { name: "Disable In" });
    const picker = list.getByLabel("Add location");
    await search.fill("overlays vortex");
    await expect(picker).toBeVisible();
    await picker.selectOption({ label: "Vortex" });
    const remove = other.locator("#card-overlays").getByRole("button", { name: "Remove Vortex" });
    await expect(remove).toBeVisible();
    await remove.click();
    await expect(picker.locator("option", { hasText: "Vortex" })).toHaveCount(1);
    await search.fill("highlight fusion");
    const master = cards.getByRole("switch", { name: "Show Custom Highlights" });
    const highlight = cards.getByRole("group", { name: "Highlight In" }).getByLabel("Add location");
    await expect(highlight).toBeDisabled();
    await master.check();
    await highlight.selectOption({ label: "Fusion Results" });
    await expect(cards.getByLabel("Fusion Results policy")).toBeVisible();
    await search.press("Escape");
    for (const label of ["Full Arts", "Pulsar", "Tomes", "User Profiles", "Vortex"])
      await picker.selectOption({ label });
    await expect(picker).toBeDisabled();
    await expect(list.getByRole("listitem")).toHaveCount(5);
    await list.getByRole("button", { name: "Remove Vortex" }).click();
    await expect(picker).toBeFocused();
    await expect(picker.locator("option")).toHaveText(["Add location…", "Vortex"]);
    await highlight.selectOption({ label: "Pack Openings" });
    await cards
      .getByRole("group", { name: "Warn In" })
      .getByLabel("Add location")
      .selectOption({ label: "Collection" });
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      for (const group of await cards.locator(".location-list").all()) {
        expect(await group.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      }
      await cards.screenshot({ path: `test-results/screenshots/overlay-lists-${width}.png` });
    }
  } finally {
    await page.close();
    await other.close();
  }
});

test("numbers commit on Enter or blur and invalid edits do not block a switch", async () => {
  const page = await fx.context.newPage();
  await page.goto(`chrome-extension://${fx.extensionId}/options.html`);
  const field = page.getByLabel("Hover delay", { exact: true });
  const progress = page.locator(".settings-progress");
  const delay = () =>
    fx.worker.evaluate(
      async () =>
        (
          (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"] as
            Settings | undefined
        )?.hoverDelayMs ?? 100,
    );
  await expect(field).toHaveValue("100");
  await field.fill("432");
  await expect(progress).toContainText("Unsaved changes");
  expect(await delay()).toBe(100);
  await field.press("Enter");
  await expect.poll(delay).toBe(432);
  await expect(field).toBeFocused();
  await expect(progress).toBeHidden();
  await field.fill("21");
  await field.press("Tab");
  await expect(field).toHaveAttribute("aria-invalid", "true");
  expect(await delay()).toBe(432);
  await page.locator("#hover-tooltip").getByLabel("Add location").selectOption({ label: "Tomes" });
  await expect
    .poll(() =>
      fx.worker.evaluate(
        async () =>
          (
            (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"] as
              Settings | undefined
          )?.disableHoverTooltipInTomes,
      ),
    )
    .toBe(true);
  await progress.getByRole("button", { name: "Revert" }).click();
  await expect(field).toHaveValue("432");
  await expect(progress).toBeHidden();
  await field.fill("510");
  await field.blur();
  await expect.poll(delay).toBe(510);
  await expect(progress).toBeHidden();
  await page.reload();
  await expect(field).toHaveValue("510");
  await expect(
    page.locator("#hover-tooltip").getByRole("button", { name: "Remove Tomes" }),
  ).toBeVisible();
  await page.close();
});

test("a failed automatic write remains visible and retry saves the latest value", async () => {
  const page = await fx.context.newPage();
  await page.goto(`chrome-extension://${fx.extensionId}/options.html`);
  const delay = page.getByLabel("Hover delay", { exact: true });
  await delay.fill("525");
  await page.evaluate(() => {
    const set = chrome.storage.local.set.bind(chrome.storage.local);
    chrome.storage.local.set = (async () => {
      chrome.storage.local.set = set;
      throw Error("Fixture write failure");
    }) as typeof set;
  });
  await delay.press("Enter");
  const progress = page.locator(".settings-progress");
  await expect(progress).toContainText("Fixture write failure");
  await progress.getByRole("button", { name: "Retry" }).click();
  await expect(progress).toBeHidden();
  await page.reload();
  await expect(delay).toHaveValue("525");
  await page.close();
});

test("rapid changes to the same section preserve the last edit during a storage write", async () => {
  const page = await fx.context.newPage();
  await page.goto(`chrome-extension://${fx.extensionId}/options.html`);
  const list = page.locator("#card-overlays").getByRole("group", { name: "Disable In" });
  const field = list.getByLabel("Add location");
  await expect(field).toBeEnabled();
  await page.evaluate(() => {
    const set = chrome.storage.local.set.bind(chrome.storage.local);
    const hold = new Promise<void>((resolve) =>
      window.addEventListener("release", () => resolve(), { once: true }),
    );
    chrome.storage.local.set = (async (values: Record<string, unknown>) => {
      await hold;
      return set(values);
    }) as typeof set;
  });
  await field.selectOption({ label: "Tomes" });
  await list.getByRole("button", { name: "Remove Tomes" }).click();
  await field.selectOption({ label: "Full Arts" });
  await expect(page.locator(".settings-progress")).toContainText("Saving");
  await page.evaluate(() => window.dispatchEvent(new Event("release")));
  await expect(page.locator(".settings-progress")).toBeHidden();
  await page.reload();
  await expect(list.getByRole("button", { name: "Remove Tomes" })).toHaveCount(0);
  await expect(list.getByRole("button", { name: "Remove Full Arts" })).toBeVisible();
  await page.close();
});

test("mobile rule and policy drafts each guard Escape with reachable actions", async () => {
  const page = await fx.context.newPage();
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("chrome-extension://" + fx.extensionId + "/options.html#sales-overlay");
  await page.locator("#sales-overlay").getByRole("button", { name: "New Policy" }).click();
  const editor = page.locator(".pricing-policy-page");
  const name = editor.getByLabel("Policy name", { exact: true });
  await name.fill("Unsaved policy");
  await editor.getByRole("button", { name: "New Rule" }).click();
  const rule = page.getByRole("dialog", { name: "New Rule" });
  await rule.getByLabel("Rule name", { exact: true }).fill("Rule draft");
  await page.keyboard.press("Escape");
  const prompt = page.getByRole("dialog", { name: "Unsaved changes" });
  await expect(prompt).toContainText("Save this rule");
  for (const width of [320, 375, 1360]) {
    await page.setViewportSize({ width, height: 720 });
    const buttons = await prompt
      .locator("button")
      .evaluateAll((controls) => controls.map((e) => e.getBoundingClientRect().toJSON()));
    const [save, stay, discard] = buttons;
    expect(stay.y).toBe(discard.y);
    expect(save.x).toBe(stay.x);
    expect(save.right).toBe(discard.right);
    expect(buttons.every((b) => b.height >= 44 && b.x >= 0 && b.right <= width)).toBe(true);
  }
  await prompt.getByRole("button", { name: "Discard" }).click();
  await expect(rule).toHaveCount(0);
  await expect(name).toHaveValue("Unsaved policy");
  await page.keyboard.press("Escape");
  await expect(prompt).toContainText("Save this policy");
  await prompt.getByRole("button", { name: "Discard" }).click();
  await expect(editor).toHaveCount(0);
  await page.close();
});

for (const id of ["sales-overlay", "card-overlays"]) {
  test(
    id + " policy edits wait for Save and guard navigation, including invalid drafts",
    async () => {
      const page = await fx.context.newPage();
      await page.goto(`chrome-extension://${fx.extensionId}/options.html#${id}`);
      const group = page.locator("#" + id);
      const editor = page.locator(".pricing-policy-page");
      const name = editor.getByLabel("Policy name", { exact: true });
      const leave = page.getByRole("link", { name: "Hover Tooltip", exact: true });
      const dialog = page.getByRole("dialog", { name: "Unsaved changes" });
      const dirty = editor.getByText("Unsaved changes", { exact: true });
      await group.getByRole("button", { name: "New Policy" }).click();
      await expect(dirty).toBeHidden();
      await name.fill("Pending policy");
      await name.blur();
      await expect(dirty).toBeVisible();
      await leave.click();
      await expect(dialog.getByRole("button", { name: "Keep editing" })).toBeFocused();
      await dialog.press("Escape");
      await expect(name).toHaveValue("Pending policy");
      await name.fill("");
      await expect(dirty).toBeHidden();
      await editor.getByLabel("Policy description (optional)").fill("Test");
      await leave.click();
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(name).toBeFocused();
      await expect(page).toHaveURL(new RegExp("#" + id + "$"));
      await name.fill("Pending policy");
      await leave.click();
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(editor).toHaveCount(0);
      await expect(page).toHaveURL(/#hover-tooltip$/);
      const edit = group.getByRole("button", { name: "Edit Pending policy" });
      await edit.click();
      await name.fill("Discard this");
      await editor.getByRole("button", { name: "Cancel" }).click();
      await dialog.getByRole("button", { name: "Discard" }).click();
      await page.reload();
      await expect(edit).toBeVisible();
      await expect(group.getByRole("button", { name: "Edit Discard this" })).toHaveCount(0);
      await page.close();
    },
  );
}
