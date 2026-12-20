import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { launchTestBrowser } from "./browser";
import { defaults } from "../../src/shared/settings";
import type { CollectionView } from "../../src/shared/collection-views";

import { familyCatalog } from "../fixtures/families";
import { face, card } from "../fixtures/data";
const base = "https://kosmora.io";
const shortcut = {
  code: "KeyJ",
  ctrl: false,
  alt: true,
  shift: false,
  meta: false,
};
const first: CollectionView = {
  id: "first",
  name: "Available",
  enabled: true,
  includeSearch: false,
  filters: { status: "available", sort: "interest" },
  shortcut,
};
const second: CollectionView = {
  id: "second",
  name: "Shiny",
  enabled: true,
  includeSearch: false,
  filters: { veil: "1" },
};
let context: BrowserContext,
  profile: string,
  page: Page,
  optionsURL: string,
  account: string,
  talent: boolean;
let reads: string[];
// This fixture models the native account preference, URL precedence, controls and
// first-page fetch. Issue that fetch in the first inline script to exercise startup timing.
const html = `<!doctype html><style>body{background:#0a071b;color:#f4f0ff;font:16px system-ui}</style><a href="/collection">My cards</a><main></main><script>
  const main=document.querySelector("main");
  function grid(){
    if(location.pathname!=="/collection"){main.textContent="Home";return}
    const params=new URLSearchParams(location.search);
    const pref="kosmora.ui.u."+window.testAccount+".collection.filters";
    if(!params.size)for(const [k,v] of Object.entries(JSON.parse(localStorage.getItem(pref)||"{}")))params.set(k,v);
    main.innerHTML='<div data-testid="collection-filters"><div class="cf-bar"><input type="search"><button id="drawer">Filters</button></div><div class="cf-chips" style="display:flex;align-items:center;gap:8px"><label class="ui-chip mk-sort-chip"><span></span><select aria-label="Sort by" data-testid="cf-sort"></select></label></div></div><output></output>';
    const box=main.querySelector(".cf-chips");
    const sort=main.querySelector("[data-testid=cf-sort]"), order=params.get("sort")||"newest";
    sort.add(new Option(order,order));sort.previousElementSibling.textContent=order;
    main.querySelector("input").value=params.get("q")||"";
    for(const [k,v] of params)if(k!=="sort"&&k!=="q"){const chip=document.createElement("span");chip.textContent=k+"="+v;box.append(chip)}
    if(box.children.length>1){const clear=document.createElement("button");clear.dataset.testid="cf-clear";clear.textContent="Clear all";box.append(clear)}
    document.querySelector("#drawer").onclick=()=>{const field=document.createElement("select");field.setAttribute("aria-label","Status filter");for(const v of ["","available","escrow"])field.add(new Option(v,v));field.value=params.get("status")||"";main.append(field);const apply=document.createElement("button");apply.textContent="See the cards";apply.onclick=()=>{if(field.value)params.set("status",field.value);else params.delete("status");history.replaceState(null,"","/collection?"+params);grid()};main.append(apply)};
    params.set("split","1");params.set("limit","48");
    fetch("/api/collection?"+params).then(r=>r.json()).then(data=>main.querySelector("output").textContent=data.card).catch(()=>{});
  }grid();window.addEventListener("popstate",grid);
</script>`;
async function settings(update: Record<string, unknown>) {
  await context.serviceWorkers()[0].evaluate(async (u) => {
    const k = "kosmore.settings";
    await chrome.storage.local.set({
      [k]: {
        ...((await chrome.storage.local.get(k))[k] as Record<string, unknown>),
        ...u,
      },
    });
  }, update);
}
test.beforeEach(async () => {
  account = "alice";
  talent = false;
  reads = [];
  profile = await mkdtemp(resolve(tmpdir(), "kosmore-views-"));
  const bundle = resolve("dist");
  context = await launchTestBrowser(profile, {
    channel: "chromium",
    headless: true,
    args: [`--disable-extensions-except=${bundle}`, `--load-extension=${bundle}`],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  optionsURL =
    "chrome-extension://" + new URL(worker.url()).host + "/options.html#collection-views";
  await context.addInitScript(() => {
    if (location.protocol !== "chrome-extension:") return;
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = new Proxy(send, {
      apply(target, receiver, args) {
        if (args[0]?.op !== "servicesStatus") return Reflect.apply(target, receiver, args);
        const data = JSON.parse(
          localStorage.getItem("fixture.connection") ??
            '{"handle":"Alice","playerId":"fixture-alice"}',
        );
        return Promise.resolve({
          ok: true,
          requestId: args[0].requestId,
          data: { base: "https://services.example.test", ...data },
        });
      },
    });
  });
  await settings({
    ...defaults(),
    collectionViewsRestore: true,
    collectionViews: { alice: { views: [first, second], last: null } },
  });
  await context.route(base + "/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/me")
      return route.fulfill({
        json: { handle: account, features: { talents3: true } },
      });
    if (url.pathname === "/api/talents3")
      return route.fulfill({
        json: {
          paths: [
            {
              ranks: [
                {
                  owned: talent ? "trader.4a" : "other",
                  options: [{ id: "trader.4a" }],
                },
              ],
            },
          ],
        },
      });
    if (url.pathname === "/api/collection") {
      reads.push(url.search);
      return route.fulfill({
        json: {
          card: url.searchParams.get("status") || url.searchParams.get("veil") || "all",
          items: [],
        },
      });
    }
    if (route.request().isNavigationRequest())
      return route.fulfill({
        contentType: "text/html",
        body: html.replace(
          "const main=",
          `window.testAccount=${JSON.stringify(account)};const main=`,
        ),
      });
    return route.fulfill({ json: {} });
  });
  page = await context.newPage();
});
test.afterEach(async () => {
  await context?.close();
  if (profile) await rm(profile, { recursive: true, force: true });
});
const tab = (name: string) => page.getByRole("tab", { name, exact: true });
async function expectPopupActions(labels: string[]) {
  const actions = page.locator(".kmv-popup .kmv-actions");
  await expect(actions.locator(".kmv-label")).toHaveText(labels);
  const gap = await actions.evaluate(
    (row) =>
      row.getBoundingClientRect().right - row.lastElementChild!.getBoundingClientRect().right,
  );
  expect(Math.abs(gap)).toBeLessThan(1);
}
async function expectPinHighlight(name: string, color: string) {
  const button = page.getByRole("button", { name, exact: true });
  const glyph = button.locator("svg");
  await button.hover();
  await expect(glyph).toHaveCSS("stroke", color);
  await expect(button).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await page.mouse.move(0, 0);
  await button.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(button).toBeFocused();
  await expect(glyph).toHaveCSS("stroke", color);
}
async function settled() {
  await expect(page.locator("output")).toHaveText(/.+/);
  await expect(page.locator(".kmv-bar,.kmv-trigger")).toBeVisible();
}
test("a missing restore preference keeps native filters on a bare visit", async () => {
  await context.serviceWorkers()[0].evaluate(async () => {
    const key = "kosmore.settings";
    const stored = (await chrome.storage.local.get(key))[key] as Record<string, unknown>;
    delete stored.collectionViewsRestore;
    await chrome.storage.local.set({ [key]: stored });
  });
  await page.goto(base + "/home");
  await page.evaluate(() =>
    localStorage.setItem(
      "kosmora.ui.u.alice.collection.filters",
      JSON.stringify({ status: "escrow", sort: "name" }),
    ),
  );
  await page.goto(base + "/collection");
  await settled();
  await expect(page).toHaveURL(base + "/collection");
  await expect(page.locator("output")).toHaveText("escrow");
  expect(reads.map((query) => Object.fromEntries(new URLSearchParams(query)))).toEqual([
    { status: "escrow", sort: "name", split: "1", limit: "48" },
  ]);
});
test("unpinned KosMore sits outside the sort chip when there are no filters", async () => {
  await settings({ collectionViewsPinned: false, collectionViewsRestore: false });
  await page.goto(base + "/collection");
  await settled();
  await expect(page.getByTestId("cf-clear")).toHaveCount(0);
  const chip = page.locator(".mk-sort-chip");
  const trigger = page.getByRole("button", { name: "Collection Views", exact: true });
  await expect(page.locator(".mk-sort-chip + .kmv-trigger")).toBeVisible();
  expect((await trigger.boundingBox())!.x).toBeGreaterThanOrEqual(
    await chip.evaluate((el) => el.getBoundingClientRect().right),
  );
  await trigger.click();
  await expectPinHighlight("Pin Collection Views", "rgb(241, 198, 107)");
  await expect(page.getByRole("combobox", { name: "Sort by" })).not.toBeFocused();
  await expect(page.locator(".kmv-popup .kmv-head strong")).toHaveText("✦ Collection Views");
  await expectPopupActions(["Save As"]);
  const popup = page.locator(".kmv-popup");
  const saveAsRight = await popup
    .locator(".kmv-create")
    .evaluate((el) => el.getBoundingClientRect().right);
  for (const row of await popup.locator(".kmv-pair").all()) {
    const view = (await row.locator(".kmv-tab").boundingBox())!;
    const edit = (await row.locator(".kmv-edit").boundingBox())!;
    expect(Math.abs(view.x + view.width - saveAsRight)).toBeLessThan(1);
    expect(edit.x).toBeGreaterThan(view.x);
    expect(edit.x + edit.width).toBeLessThan(saveAsRight);
    expect(edit.y).toBeGreaterThanOrEqual(view.y);
    expect(edit.y + edit.height).toBeLessThanOrEqual(view.y + view.height);
  }
  const editShiny = popup.getByRole("button", { name: "Edit Shiny" });
  await editShiny.hover();
  await expect(editShiny).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(editShiny).toHaveCSS("box-shadow", "none");
  await expect(editShiny.locator(".kmv-icon")).toHaveCSS("color", "rgb(255, 232, 175)");
  await expect(popup.getByRole("button", { name: "Shiny", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await editShiny.click();
  await expect(
    page.getByRole("dialog", { name: "Edit Collection View" }).getByLabel("View name"),
  ).toHaveValue("Shiny");
  await expect(page).toHaveURL(base + "/collection");
});
test("tab rail and live Material preview use packaged symbols and legacy icons", async () => {
  await page.goto(base + "/collection", { waitUntil: "commit" });
  await settled();
  const rail = page.locator(".kmv-bar");
  const unpin = rail.getByRole("button", { name: "Unpin Collection Views" });
  const expectUnpinOnRight = async () => {
    await expect(unpin).toBeVisible();
    const tabs = await rail.locator(".kmv-tabs").boundingBox();
    const control = await unpin.boundingBox();
    expect(control!.x).toBeGreaterThanOrEqual(tabs!.x + tabs!.width);
    const divider = await unpin.evaluate((button) => {
      const style = getComputedStyle(button, "::before");
      return [style.top, style.bottom, parseFloat(style.height)];
    });
    expect(divider).toEqual(["8px", "8px", tabs!.height - 16]);
  };
  await expectUnpinOnRight();
  await expectPinHighlight("Unpin Collection Views", "rgb(255, 118, 126)");
  const active = tab("Available");
  const editActive = rail.getByRole("button", { name: "Edit Available" });
  await active.hover();
  await expect(editActive).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await editActive.hover();
  await expect(editActive).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(editActive).toHaveCSS("box-shadow", "none");
  await expect(editActive.locator(".kmv-icon")).toHaveCSS("color", "rgb(104, 65, 9)");
  await active.hover();
  await active.press("Tab");
  await expect(editActive).toBeFocused();
  await expect(editActive.locator(".kmv-icon")).toHaveCSS("color", "rgb(104, 65, 9)");
  await expect(active.locator(".kmv-icon")).toHaveAttribute("data-icon", "style");
  await expect(active.locator(".kmv-icon")).toBeVisible();
  await expect(active).toHaveCSS("height", "44px");
  await expect(active).toHaveCSS("background-image", /linear-gradient/);
  await expect(
    rail.getByRole("button", { name: "Save", exact: true }).locator(".kmv-icon"),
  ).toHaveAttribute("data-icon", "save");
  await expect(
    rail.getByRole("button", { name: "Save As", exact: true }).locator(".kmv-icon"),
  ).toHaveAttribute("data-icon", "save_as");
  await active.focus();
  await page.keyboard.press("ArrowRight");
  await expect(tab("Shiny")).toBeFocused();
  await tab("Shiny").blur();
  await rail.screenshot({
    path: "test-results/screenshots/collection-view-tabs.png",
  });
  await rail.getByRole("button", { name: "Save As", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const icon = dialog.getByLabel("Material icon name");
  await expect(icon).toHaveValue("style");
  await dialog.getByLabel("View name").fill("Bookmarked");
  await icon.fill("unknown_icon_for_test");
  await expect(icon).toHaveAttribute("aria-invalid", "true");
  await icon.fill("collections_bookmark");
  await expect(dialog.locator(".kmv-preview .kmv-icon")).toHaveAttribute(
    "data-icon",
    "collections_bookmark",
  );
  await expect(dialog.locator(".kmv-preview")).toContainText("Bookmarked");
  await icon.fill("signal_wifi_1_bar_lock");
  await expect(dialog.locator(".kmv-preview .kmv-icon")).toBeVisible();
  await expect(dialog.locator(".kmv-preview .kmv-icon")).toHaveCSS(
    "font-family",
    '"KosMore Material Two Tone"',
  );
  await icon.fill("adobe"); // A classic Material Icons name absent from Material Symbols.
  await expect(dialog.locator(".kmv-preview .kmv-icon")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.fonts]
          .filter((f) => f.status === "loaded")
          .map((f) => f.family)
          .join(" "),
      ),
    )
    .toContain("KosMore Material Icons");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(tab("Bookmarked").locator(".kmv-icon")).toHaveAttribute("data-icon", "adobe");
  await page.reload();
  await settled();
  await expect(tab("Bookmarked").locator(".kmv-icon")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(rail).toBeInViewport();
  await expectUnpinOnRight();
  expect(await rail.evaluate((n) => n.scrollWidth)).toBeLessThanOrEqual(390);
  await rail.screenshot({
    path: "test-results/screenshots/collection-view-tabs-mobile.png",
  });
});
test("Collection tabs fit their labels and wrap at the available width", async () => {
  const names = ["A", "Shiny copies", "Rail", "Fish", "Pets", "Art", "Sky", "Moon"];
  const views = names.map((name, i) => ({ ...first, id: String(i), name }));
  await settings({ collectionViews: { alice: { views, last: "0" } } });
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto(base + "/collection");
  await settled();
  // Reproduce the native screen grid, including its responsive outer gap
  // and the smaller gap between children of the filter grid.
  await page.addStyleTag({
    content: `
    main { display: grid; gap: 44px }
    [data-testid="collection-filters"] { display: grid; gap: 10px }
    @media (max-width: 700px) { main { gap: 34px } }
  `,
  });
  await page.locator("main").evaluate((main) => {
    const header = document.createElement("header");
    header.textContent = "Cards discovered";
    main.prepend(header);
  });
  const rail = page.locator(".kmv-bar");
  const verticalGaps = () =>
    rail.evaluate((bar) => {
      const { top, bottom } = bar.getBoundingClientRect();
      const previous = bar.parentElement!.previousElementSibling!;
      return [
        top - previous.getBoundingClientRect().bottom,
        bar.nextElementSibling!.getBoundingClientRect().top - bottom,
      ];
    });
  await expect.poll(verticalGaps).toEqual([22, 22]);
  const buttons = rail.locator(".ui-seg-btn");
  await expect(buttons.locator(".kmv-label")).toHaveText([...names, "Save", "Save As"]);
  const measure = () =>
    buttons.evaluateAll((items) =>
      items.map((item) => {
        const { y, width, right } = item.getBoundingClientRect();
        return { y, width, right };
      }),
    );
  const expectRowsFilled = async (items: Awaited<ReturnType<typeof measure>>) => {
    const area = await rail.locator(".kmv-tabs").boundingBox();
    const rowEnds = items.filter((item, i) => item.y !== items[i + 1]?.y);
    for (const end of rowEnds)
      expect(Math.abs(end.right - (area!.x + area!.width))).toBeLessThan(1);
  };
  const dividerVisible = () =>
    rail.locator(".kmv-tabs").evaluate((tabs) => {
      const lastView = tabs.querySelector(".kmv-pair:last-child");
      if (!lastView) return false;
      const line = getComputedStyle(lastView, "::after");
      return (
        line.content !== "none" &&
        parseFloat(line.borderInlineStartWidth) > 0 &&
        lastView.getBoundingClientRect().left + parseFloat(line.insetInlineStart) <
          tabs.getBoundingClientRect().right + parseFloat(getComputedStyle(tabs).overflowClipMargin)
      );
    });
  const expectCompactActions = async () => {
    const extraWidths = await rail.locator(".kmv-save, .kmv-create").evaluateAll((actions) =>
      actions.map((action) => {
        const css = getComputedStyle(action);
        const content = [...action.children].reduce(
          (total, child) => total + child.getBoundingClientRect().width,
          0,
        );
        return (
          action.getBoundingClientRect().width -
          content -
          parseFloat(css.columnGap) -
          parseFloat(css.paddingInlineStart) -
          parseFloat(css.paddingInlineEnd)
        );
      }),
    );
    for (const extra of extraWidths) expect(Math.abs(extra)).toBeLessThan(1);
  };
  const wide = await measure();
  await expectRowsFilled(wide);
  await expectCompactActions();
  expect(wide[0].width).toBeLessThan(wide[1].width);
  expect(wide.every((b) => b.y === wide[0].y)).toBe(true);
  expect(await dividerVisible()).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  const narrow = await measure();
  await expect.poll(verticalGaps).toEqual([22, 22]);
  await expectRowsFilled(narrow);
  await expectCompactActions();
  expect(narrow.filter((b) => b.y === narrow[0].y).length).toBeGreaterThan(2);
  expect(narrow.at(-1)!.y).toBeGreaterThan(narrow[0].y);
  expect(narrow.at(-2)!.y).toBe(narrow.at(-1)!.y);
  expect(await rail.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 235, height: 844 });
  const wrapped = await measure();
  expect(wrapped.at(-2)!.y).toBe(wrapped.at(-1)!.y);
  expect(wrapped.at(-2)!.y).toBeGreaterThan(wrapped.at(-3)!.y);
  await expectRowsFilled(wrapped);
  expect(await dividerVisible()).toBe(false);
  const pin = rail.getByRole("button", { name: "Unpin Collection Views" });
  const railBox = (await rail.locator(".kmv-tabs").boundingBox())!;
  const pinBox = (await pin.boundingBox())!;
  const iconBox = (await pin.locator("svg").boundingBox())!;
  expect(pinBox.height).toBe(railBox.height);
  expect(Math.abs(iconBox.y + iconBox.height / 2 - railBox.y - railBox.height / 2)).toBeLessThan(1);
  await page.setViewportSize({ width: 1100, height: 800 });
  await settings({ collectionViewsUpdate: false });
  await expect(rail.locator(".kmv-save")).toHaveCount(0);
  expect(await dividerVisible()).toBe(true);
  await settings({ collectionViews: {} });
  await expect(rail.getByRole("tab")).toHaveCount(0);
  await expect(rail.getByRole("button", { name: "Save As" })).toBeVisible();
  await expectCompactActions();
  expect(await dividerVisible()).toBe(false);
  await expectRowsFilled(await measure());
  await page.setViewportSize({ width: 390, height: 844 });
  await rail.getByRole("button", { name: "Unpin Collection Views" }).click();
  await expect(rail).toHaveCount(0);
  const filters = page.getByTestId("collection-filters");
  expect(
    await filters.evaluate(
      (el) =>
        el.getBoundingClientRect().top - el.previousElementSibling!.getBoundingClientRect().bottom,
    ),
  ).toBe(34);
});
test("direct entry, in-app entry and manual filters use native routes and the selected grid", async () => {
  await page.goto(base + "/collection", { waitUntil: "commit" });
  await settled();
  expect(reads).toHaveLength(1);
  expect(new URLSearchParams(reads[0]).get("status")).toBe("available");
  await expect(page.locator("output")).toHaveText("available");
  await expect(page.getByTestId("cf-sort")).toHaveText("interest");
  await expect(tab("Available")).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await expect(page.getByLabel("Status filter")).toHaveValue("available");
  await page.getByLabel("Status filter").selectOption("escrow");
  await page.getByRole("button", { name: "See the cards" }).click();
  await expect(tab("Available")).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect
    .poll(async () =>
      context
        .serviceWorkers()[0]
        .evaluate(
          async () =>
            (
              (await chrome.storage.local.get("kosmore.settings"))[
                "kosmore.settings"
              ] as ReturnType<typeof defaults>
            ).collectionViews.alice.views[0].filters.status,
        ),
    )
    .toBe("escrow");
  await page.goto(base + "/home");
  reads = [];
  await page.getByText("My cards", { exact: true }).click();
  await settled();
  expect(reads).toHaveLength(1);
  expect(new URLSearchParams(reads[0]).get("status")).toBe("escrow");
  await page.goto(base + "/home");
  reads = [];
  // Native router navigation without an anchor skips the early link handler.
  await page.evaluate(() => {
    history.pushState(null, "", "/collection");
    Reflect.get(window, "grid")();
  });
  await settled();
  expect(reads).toHaveLength(1);
  expect(new URLSearchParams(reads[0]).get("status")).toBe("escrow");
  await tab("Shiny").click();
  await expect(tab("Shiny")).toHaveAttribute("aria-selected", "true");
  const other = await context.newPage();
  await other.goto(base + "/collection?status=available");
  await expect(other.locator(".kmv-pair [aria-selected=true]")).toHaveCount(0);
  await other.getByRole("tab", { name: "Available", exact: true }).click();
  await expect(other.locator("output")).toHaveText("escrow");
  await expect(tab("Shiny")).toHaveAttribute("aria-selected", "true");
  await page.goBack();
  await expect(page.locator("output")).toHaveText("escrow");
  await page.goForward();
  await expect(tab("Shiny")).toHaveAttribute("aria-selected", "true");
});
test("captures remembered filters, opt-in search, popup pinning and settings management", async () => {
  await settings({ collectionViews: {} });
  await page.goto(base + "/home");
  await page.evaluate(() =>
    localStorage.setItem(
      "kosmora.ui.u.alice.collection.filters",
      JSON.stringify({ status: "available", sort: "name" }),
    ),
  );
  await page.goto(base + "/collection");
  await settled();
  await page.getByRole("button", { name: "Save As", exact: true }).click();
  await page.getByLabel("View name").fill("Remembered");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(tab("Remembered")).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Unpin Collection Views" }).click();
  const trigger = page.getByRole("button", {
    name: "Collection Views",
    exact: true,
  });
  await expect(trigger).toBeVisible();
  await expect(page.locator('[data-testid="cf-clear"] + .kmv-trigger')).toBeVisible();
  await trigger.click();
  await page.getByRole("button", { name: "Pin Collection Views", exact: true }).click();
  await expect(tab("Remembered")).toBeVisible();
  await page.goto(base + "/collection?q=Mars&sort=rarity");
  await page.getByRole("button", { name: "Save As", exact: true }).click();
  await page.getByLabel("View name").fill("Find Mars");
  const searchMode = page.getByRole("group", { name: "Search text preference" });
  await expect(searchMode.getByRole("radio", { name: "Ignore Search Text" })).toBeChecked();
  await searchMode.getByRole("radio", { name: "Include Search Text" }).check();
  await expect(page.getByLabel("Search text", { exact: true })).toHaveValue("Mars");
  await searchMode.getByRole("radio", { name: "Ignore Search Text" }).check();
  await expect(page.getByLabel("Search text", { exact: true })).toBeHidden();
  await searchMode.getByRole("radio", { name: "Include Search Text" }).check();
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(tab("Find Mars")).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Save As", exact: true }).click();
  await page.getByLabel("View name").fill("Filters only");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("searchbox")).toHaveValue("");
  await expect(tab("Filters only")).toHaveAttribute("aria-selected", "true");
  const options = await context.newPage();
  await options.goto(optionsURL);
  const group = options.locator("#collection-views");
  const row = group.getByRole("listitem").filter({ hasText: "Find Mars" });
  await row.getByRole("button", { name: "Edit Find Mars", exact: true }).click();
  const dialog = options.getByRole("dialog");
  await expect(dialog.getByLabel("Search text", { exact: true })).toHaveValue("Mars");
  await dialog.getByLabel("View name").fill("Rare Mars");
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  const discard = options.getByRole("alertdialog", { name: "Delete view “Find Mars”?" });
  await expect(discard.getByRole("button", { name: "Cancel" })).toBeFocused();
  await discard.press("Escape");
  await expect(dialog.getByLabel("View name")).toHaveValue("Rare Mars");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await group.getByRole("button", { name: "Move up Rare Mars" }).click();
  await expect(page.locator(".kmv-pair").first()).toContainText("Rare Mars");
  await page.getByRole("button", { name: "Edit Rare Mars" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page
    .getByRole("alertdialog", { name: "Delete view “Rare Mars”?" })
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(tab("Rare Mars")).toHaveCount(0);
  await settings({
    collectionViewsCreate: false,
    collectionViewsUpdate: false,
    collectionViewsEdit: false,
  });
  await expect(page.locator(".kmv-create,.kmv-edit")).toHaveCount(0);
  await settings({ collectionViewsControls: false });
  await expect(page.locator(".kmv-bar")).toHaveCount(0);
});
test("reorders pinned and unpinned views without selecting or fetching cards", async () => {
  await page.goto(base + "/collection", { waitUntil: "commit" });
  await settled();
  await tab("Available").dragTo(tab("Shiny"));
  await expect(page.locator(".kmv-tab .kmv-label")).toHaveText(["Shiny", "Available"]);
  await expect(tab("Available")).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Unpin Collection Views" }).click();
  const trigger = page.getByRole("button", {
    name: "Collection Views",
    exact: true,
  });
  await trigger.hover();
  await expect(trigger).toHaveCSS("color", "rgb(255, 232, 175)");
  await expect(trigger.locator(".kosmore-star")).toHaveCSS("color", "rgb(255, 232, 175)");
  await trigger.click();
  const menu = page.getByRole("dialog", {
    name: "Collection Views",
    exact: true,
  });
  await expectPopupActions(["Save", "Save As"]);
  await menu
    .getByRole("button", { name: "Shiny", exact: true })
    .dragTo(menu.getByRole("button", { name: "Available", exact: true }));
  await expect(menu.locator(".kmv-tab .kmv-label")).toHaveText(["Available", "Shiny"]);
  expect(reads).toHaveLength(1);
  await menu.getByRole("button", { name: "Pin Collection Views" }).click();
  await expect(page.locator(".kmv-tab .kmv-label")).toHaveText(["Available", "Shiny"]);
});

test("editor uses named cached domains and families, native filter choices and opt-in overlays", async () => {
  async function checkEditorSpacing(host: Page) {
    const dialog = host.getByRole("dialog");
    const gaps = await dialog
      .locator(".kmv-field-caption")
      .evaluateAll((labels) =>
        labels.map(
          (label) =>
            label.nextElementSibling!.getBoundingClientRect().top -
            label.getBoundingClientRect().bottom,
        ),
      );
    expect(gaps).toEqual([6, 6, 6, 6]);
    const panel = dialog.getByRole("tabpanel");
    const tabs = await dialog.getByRole("tablist").boundingBox();
    const start = await panel.locator(":scope > :first-child").boundingBox();
    expect(start!.y - (tabs!.y + tabs!.height)).toBeLessThanOrEqual(9);
  }
  let familyReads = 0;
  await settings({ showQuestOverlay: false });
  await context.route(base + "/api/atlas/families", (route) => {
    familyReads++;
    return route.fulfill({ json: familyCatalog });
  });
  await page.goto(base + "/collection", { waitUntil: "commit" });
  await settled();
  await page.getByRole("button", { name: "Edit Available" }).click();
  const dialog = page.getByRole("dialog"),
    btn = (name: string) => dialog.getByRole("button", { name, exact: true });
  const icon = await dialog.getByLabel("Material icon name").boundingBox(),
    sample = await dialog.locator(".kmv-preview").boundingBox();
  expect(sample!.x).toBeGreaterThanOrEqual(icon!.x + icon!.width);
  await expect(dialog.getByText("Preview", { exact: true })).toBeVisible();
  await checkEditorSpacing(page);
  await expect(dialog).toHaveCSS("background-color", "rgb(23, 20, 38)");
  await expect(dialog.getByRole("tab", { name: "Filter" })).toHaveCSS(
    "color",
    "rgb(255, 226, 160)",
  );
  await page.setViewportSize({ width: 584, height: 1300 });
  await dialog.screenshot({ path: "test-results/screenshots/collection-view-editor.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  const scrollBody = dialog.locator(".kmv-editor-body");
  const footer = dialog.locator(".kmv-editor-footer");
  const footerTop = (await footer.boundingBox())!.y;
  expect(await scrollBody.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await scrollBody.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  expect((await footer.boundingBox())!.y).toBe(footerTop);
  await scrollBody.evaluate((node) => {
    node.scrollTop = 0;
  });
  await dialog.screenshot({ path: "test-results/screenshots/collection-view-editor-mobile.png" });
  await page.setViewportSize({ width: 584, height: 1300 });
  const domain = dialog.getByLabel("Domain", { exact: true }),
    family = dialog.getByLabel("Family", { exact: true });
  await domain.selectOption({ label: "Animals" });
  await family.selectOption({ label: "Fish" });
  await expect(family.locator("option")).toHaveText([
    "Any family",
    "Ducks, Geese and Swans",
    "Fish",
  ]);
  await dialog
    .getByRole("group", { name: "Full art", exact: true })
    .getByRole("button", { name: "Hide" })
    .click();
  await dialog.getByRole("tab", { name: "Card Overlays" }).click();
  const enable = dialog.getByLabel("Override card overlays for this view"),
    quest = dialog.getByLabel("Show quest icon on cards");
  await checkEditorSpacing(page);
  await expect(enable).not.toBeChecked();
  await expect(quest).toBeDisabled();
  const sampleCard = dialog.getByRole("group", { name: "Sample card. Select a corner" });
  await expect(dialog.locator(".kmv-overlay-controls > .km-layout:first-child")).toBeVisible();
  await expect(sampleCard.getByRole("button", { name: /^Top left/ })).toBeDisabled();
  await enable.check();
  await expect(dialog.locator(".km-layout")).toHaveCSS("background-color", "rgb(23, 19, 41)");
  await expect(enable).toHaveCSS("border-top-color", "rgb(241, 198, 107)");
  await expect(sampleCard.getByRole("button", { name: /^Top left/ })).toBeEnabled();
  await expect(dialog.getByRole("checkbox", { name: "Show bid counts" })).toBeVisible();
  await btn("Quest").click();
  await expect(dialog.getByRole("switch", { name: "Show bid counts" })).toBeVisible();
  await expect(sampleCard.locator('[data-kind="quest"]')).toBeVisible();
  await btn("Quest").click();
  await expect(sampleCard.locator('[data-kind="quest"]')).toHaveCount(0);
  await btn("Discard draft").click();
  await expect(dialog.getByRole("checkbox", { name: "Show bid counts" })).toBeVisible();
  const warning = dialog.getByRole("switch", { name: "Show price warning", exact: true });
  const threshold = dialog.getByRole("spinbutton", {
    name: "Collection price warning threshold (Kosmo)",
  });
  const highlights = dialog.getByLabel("Show Custom Highlights", { exact: true });
  expect((await highlights.boundingBox())!.y).toBeLessThan((await warning.boundingBox())!.y);
  const warningLeft = (await warning.boundingBox())!.x;
  expect((await threshold.boundingBox())!.x).toBeGreaterThan(warningLeft + 10);
  await warning.uncheck();
  await expect(threshold).toBeDisabled();
  await expect(quest).not.toBeChecked();
  await settings({ showQuestOverlay: true });
  await btn("Restore current KosMore settings").click();
  await expect(quest).toBeChecked();
  await quest.uncheck();
  await btn("Save").click();
  await expect(page).toHaveURL(/family=animals.fish/);
  await expect(page).toHaveURL(/fullArt=hide/);
  const saved = await context
    .serviceWorkers()[0]
    .evaluate(
      async () =>
        (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"] as ReturnType<
          typeof defaults
        >,
    );
  expect(saved.showQuestOverlay).toBe(true);
  expect(saved.collectionViews.alice.views[0].overlays?.settings.showQuestOverlay).toBe(false);
  await page.getByRole("button", { name: "Edit Available" }).click();
  await expect(family.locator("option:checked")).toHaveText("Fish");
  await btn("Cancel").click();
  const options = await context.newPage();
  await options.goto(optionsURL);
  await options
    .locator("#collection-views")
    .getByRole("listitem")
    .first()
    .getByRole("button", { name: "Edit Available", exact: true })
    .click();
  await expect(options.getByLabel("Family", { exact: true }).locator("option:checked")).toHaveText(
    "Fish",
  );
  await checkEditorSpacing(options);
  const settingsDialog = options.getByRole("dialog");
  await expect(settingsDialog).toHaveCSS("background-color", "rgb(6, 16, 25)");
  await expect(settingsDialog.getByRole("tab", { name: "Filter" })).toHaveCSS(
    "color",
    "rgb(66, 239, 220)",
  );
  await settingsDialog.screenshot({
    path: "test-results/screenshots/collection-view-settings-editor.png",
  });
  await settingsDialog.getByRole("tab", { name: "Card Overlays" }).click();
  await expect(settingsDialog.locator(".km-layout")).toHaveCSS(
    "background-color",
    "rgba(7, 19, 35, 0.6)",
  );
  await settingsDialog.getByRole("tab", { name: "Filter" }).click();
  const status = options.getByRole("group", { name: "View status" });
  await expect(status.getByRole("radio", { name: "Enabled" })).toBeChecked();
  await status.getByRole("radio", { name: "Enabled" }).press("ArrowRight");
  await expect(status.getByRole("radio", { name: "Disabled" })).toBeChecked();
  await options.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(tab("Available")).toHaveCount(0);
  expect(familyReads).toBe(1);
});

test("settings follow the linked account and standard parent and child controls", async () => {
  account = "bob";
  await settings({
    collectionViews: {
      alice: { views: [first], last: null },
      bob: { views: [second], last: null },
    },
  });
  await page.goto(base + "/collection");
  await settled();
  const options = await context.newPage();
  await options.goto(optionsURL);
  const group = options.locator("#collection-views");
  const manager = group.getByRole("group", { name: "Saved views", exact: true });
  await expect(manager.getByRole("listitem")).toHaveText(/Available/);
  await expect(group.getByRole("combobox")).toHaveCount(0);
  const pageControls = group.getByLabel("Show controls on Collection");
  const pin = group.getByRole("checkbox", { name: "Pin the tab bar above search" });
  await pageControls.uncheck();
  await expect(pin).toBeDisabled();
  await pageControls.check();
  await expect(pin).toBeEnabled();
  await group.getByLabel("Enable view hotkeys").uncheck();
  await expect(group.getByRole("radio", { name: "Collection only" })).toBeDisabled();
  await group.getByLabel("Enable view hotkeys").check();
  await group.screenshot({ path: "test-results/screenshots/collection-views-settings.png" });
  const refresh = async (link: object) => {
    await options.evaluate(async (data) => {
      localStorage.setItem("fixture.connection", JSON.stringify(data));
      await chrome.storage.local.set({ "kosmore.servicesConnectionChanged": crypto.randomUUID() });
    }, link);
  };
  const row = manager.getByRole("listitem");
  const enabled = row.getByRole("switch", { name: "Enable Available" });
  await expect(enabled).toHaveCSS("width", "40px");
  await expect(enabled).toBeChecked();
  await enabled.uncheck();
  await expect(enabled).not.toBeChecked();
  await enabled.check();
  await expect(enabled).toBeChecked();
  const hotkey = row.locator(".album-name em");
  await expect(hotkey).toHaveText("Alt + J");
  await expect(hotkey).toHaveCSS("font-style", "italic");
  const inline = await hotkey.evaluate((key) => {
    const name = key.previousElementSibling!.getBoundingClientRect(),
      shortcut = key.getBoundingClientRect();
    return shortcut.left > name.right && shortcut.top < name.bottom;
  });
  expect(inline).toBe(true);
  const buttons = row.getByRole("button");
  await expect(buttons.nth(0)).toHaveAccessibleName("Edit Available");
  await expect(buttons.nth(0).locator('[data-icon="edit"]')).toBeVisible();
  await expect(buttons.nth(1)).toHaveAccessibleName("Move up Available");
  await expect(buttons.nth(2)).toHaveAccessibleName("Move down Available");
  await buttons.first().click();
  await expect(options.getByRole("dialog")).toBeVisible();
  await refresh({ handle: "Bob", playerId: "fixture-bob" });
  await expect(options.getByRole("dialog")).toHaveCount(0);
  await expect(manager.getByRole("listitem")).toHaveText(/Shiny/);
  await refresh({ handle: "Bob", playerId: "fixture-bob", blocked: true });
  await expect(manager.getByRole("listitem")).toHaveCount(0);
  await expect(group.getByRole("button", { name: "Create view" })).toBeDisabled();
  await refresh({});
  await expect(group.getByRole("switch", { name: "Enable Collection Views" })).toBeDisabled();
});

test("view tooltip overrides control real cards, remember resizing and restore global behavior", async () => {
  await settings({
    enabled: true,
    useOverlayButtonInsteadOfHover: false,
    popupWidth: 420,
    tooltipUiScale: 100,
    collectionViews: {
      alice: { last: first.id, views: [first, { ...second, filters: first.filters }] },
    },
  });
  await page.goto(base + "/collection", { waitUntil: "commit" });
  await settled();
  await page
    .locator("main")
    .evaluate(
      (m, html) => m.insertAdjacentHTML("beforeend", html),
      '<a href="/card/42" style="display:block;width:240px;margin:20px">' + face() + "</a>",
    );
  await page.getByRole("button", { name: "Edit Available" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit Collection View" });
  const clear = dialog.getByRole("button", { name: "Clear shortcut for Available" });
  await expect(clear).toHaveCSS("border-top-color", "rgb(224, 128, 139)");
  await clear.click();
  await expect(clear).toBeDisabled();
  await dialog.getByRole("tab", { name: "Card Overlays" }).press("ArrowRight");
  const hoverTab = dialog.getByRole("tab", { name: "Hover Tooltip" });
  await expect(hoverTab).toBeFocused();
  const override = dialog.getByLabel("Override hover tooltip settings for this view");
  const openButton = dialog.getByLabel("Use Overlay Button Instead of Hover");
  const width = dialog.getByLabel("Tooltip width (px)");
  await expect(override).not.toBeChecked();
  await expect(openButton).toBeDisabled();
  await override.check();
  await width.fill("470");
  await settings({ popupWidth: 430 });
  await dialog.getByRole("button", { name: "Restore current KosMore settings" }).click();
  await expect(width).toHaveValue("430");
  await openButton.check();
  await width.fill("500");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  const trigger = page.getByRole("button", { name: "Open card tooltip for Northern Lights" });
  await trigger.click();
  const popup = page.locator("#kosmore-root");
  await expect(popup).toBeVisible();
  await expect(popup).toHaveCSS("--popup-width", "500px");
  const edge = (await popup.locator('[data-edge="e"]').boundingBox())!;
  const x = edge.x + edge.width / 2,
    y = edge.y + edge.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 40, y, { steps: 4 });
  await page.mouse.up();
  const saved = () =>
    context.serviceWorkers()[0].evaluate(async () => {
      const s = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as ReturnType<typeof defaults>;
      return {
        global: s.popupWidth,
        view: s.collectionViews.alice.views[0].tooltip?.settings.popupWidth,
      };
    });
  await expect.poll(saved).toEqual({ global: 430, view: 460 });
  await popup.getByRole("button", { name: "Adjust tooltip scale" }).click();
  const percent = popup.getByRole("spinbutton", { name: "Tooltip scale percentage" });
  await percent.fill("80");
  await percent.press("Enter");
  await expect(popup).toHaveCSS("--popup-scale", "0.8");
  const scales = () =>
    context.serviceWorkers()[0].evaluate(async () => {
      const s = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as ReturnType<typeof defaults>;
      return [s.tooltipUiScale, s.collectionViews.alice.views[0].tooltip?.settings.tooltipUiScale];
    });
  await expect.poll(scales).toEqual([100, 80]);
  await popup.getByRole("slider").press("Escape");
  await popup.getByRole("button", { name: "Close KosMore popup", exact: true }).click();
  await tab("Shiny").click();
  await expect(trigger).toHaveCount(0);
  await tab("Available").click();
  await expect(trigger).toBeVisible();
  await page.getByRole("button", { name: "Edit Available" }).click();
  await hoverTab.click();
  await expect(width).toHaveValue("460");
  await override.uncheck();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(trigger).toHaveCount(0);
});

test("changing the selected view redraws card overlays without changing globals", async () => {
  await context.route(base + "/api/collection/42", (route) =>
    route.fulfill({
      json: {
        ...card(),
        copies: [
          {
            ...card().copies[0],
            auction_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          },
        ],
      },
    }),
  );
  await settings({
    showOnSaleOverlay: true,
    collectionViews: {
      alice: {
        last: first.id,
        views: [first, { ...second, filters: { ...first.filters } }],
      },
    },
  });
  await page.goto(base + "/collection", { waitUntil: "commit" });
  await settled();
  await page
    .locator("main")
    .evaluate(
      (m, html) => m.insertAdjacentHTML("beforeend", html),
      '<a href="/card/42">' + face() + "</a>",
    );
  await page.evaluate(async () => {
    await (await fetch("/api/me")).json();
    await (await fetch("/api/collection/42")).json();
  });
  const badge = page.locator("[data-kosmore-card-overlays] .on-sale");
  await expect(badge).toBeVisible();
  await page.getByRole("button", { name: "Edit Available" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Card Overlays" }).click();
  await dialog.getByLabel("Override card overlays for this view").check();
  await dialog.getByLabel("Show For Sale label on cards").uncheck();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(badge).toHaveCount(0);
  await tab("Shiny").click();
  await expect(tab("Shiny")).toHaveAttribute("aria-selected", "true");
  await expect(badge).toBeVisible();
  await tab("Available").click();
  await expect(tab("Available")).toHaveAttribute("aria-selected", "true");
  await expect(badge).toHaveCount(0);
  expect(reads).toHaveLength(1);
  await page.getByRole("button", { name: "Edit Available" }).click();
  await dialog.getByRole("tab", { name: "Card Overlays" }).click();
  await dialog.getByLabel("Override card overlays for this view").uncheck();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(badge).toBeVisible();
});

test("a Collection View can pin a highlight policy while other views follow the default", async () => {
  const makePolicy = (id: string, name: string, defaultColor: string, isDefault: boolean) => ({
    id,
    name,
    defaultColor,
    isDefault,
    rules: [
      {
        id: "match",
        name: "Match",
        enabled: true,
        expression: { version: 1, source: "return true;" },
      },
    ],
  });
  const red = makePolicy("red", "Red cards", "#CC0000", true);
  const blue = makePolicy("blue", "Blue cards", "#0066FF", false);
  await settings({
    showCustomHighlights: true,
    collectionShowHighlights: true,
    highlightPolicies: [red, blue],
    collectionViews: {
      alice: { last: first.id, views: [first, { ...second, filters: { ...first.filters } }] },
    },
  });
  await page.goto(base + "/collection");
  await settled();
  await tab("Available").click();
  await expect(tab("Available")).toHaveAttribute("aria-selected", "true");
  await page
    .locator("main")
    .evaluate(
      (main, html) => main.insertAdjacentHTML("beforeend", html),
      '<a href="/card/42">' + face() + "</a>",
    );
  const card = page.locator("main .kc-article").first();
  await expect(card).toHaveCSS("outline-color", "rgb(204, 0, 0)");
  await page.getByRole("button", { name: "Edit Available" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Card Overlays" }).click();
  await dialog.getByLabel("Override card overlays for this view").check();
  await dialog.getByLabel("Collection highlight policy").selectOption("blue");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(card).toHaveCSS("outline-color", "rgb(0, 102, 255)");
  await tab("Shiny").click();
  await expect(card).toHaveCSS("outline-color", "rgb(204, 0, 0)");
  await settings({
    highlightPolicies: [
      { ...red, isDefault: false },
      { ...blue, isDefault: true },
    ],
  });
  await expect(card).toHaveCSS("outline-color", "rgb(0, 102, 255)");
  await tab("Available").click();
  // Activation saves the last view before selecting it. Wait for that write
  // before the fixture replaces the policy list in the same storage record.
  await expect(tab("Available")).toHaveAttribute("aria-selected", "true");
  await settings({ highlightPolicies: [red] });
  await expect(card).toHaveCSS("outline-color", "rgb(204, 0, 0)");
});

test("slow cold identity releases the native request and restores once verified", async () => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await context.route(base + "/api/me", async (route) => {
    await waiting;
    await route.fulfill({
      json: { handle: account, features: { talents3: false } },
    });
  });
  try {
    await page.goto(base + "/collection", { waitUntil: "commit" });
    await expect(page.locator("output")).toHaveText("all");
    expect(reads).toHaveLength(1);
  } finally {
    release();
  }
  await expect(tab("Available")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("output")).toHaveText("available");
  expect(reads).toHaveLength(2);
});
test("shortcut scope, account isolation and Expert Eye changes", async () => {
  const median = { ...first, filters: { sort: "median", status: "available" } };
  await settings({
    collectionViews: { alice: { views: [median, second], last: first.id } },
    collectionViewsAnywhere: false,
  });
  await page.goto(base + "/home");
  await page.keyboard.press("Alt+j");
  await expect(page).toHaveURL(base + "/home");
  await settings({ collectionViewsAnywhere: true });
  await expect(async () => {
    await page.keyboard.press("Alt+j");
    await expect(page).toHaveURL(/collection/, { timeout: 500 });
  }).toPass();
  await settled();
  expect(reads.every((s) => !s.includes("median"))).toBe(true);
  await tab("Shiny").click();
  await expect(page).toHaveURL(/veil=1/);
  await expect(tab("Shiny")).toHaveAttribute("aria-selected", "true");
  talent = true;
  await tab("Available").click();
  await expect(page.getByTestId("cf-sort")).toHaveText("median");
  await tab("Shiny").click();
  await expect(page).toHaveURL(/veil=1/);
  await expect(tab("Shiny")).toHaveAttribute("aria-selected", "true");
  talent = false;
  await tab("Available").click();
  await expect(page).toHaveURL(/status=available/);
  await settled();
  await expect(page.getByTestId("cf-sort")).toHaveText("newest");
  account = "bob";
  await page.goto(base + "/collection");
  await settled();
  await expect(tab("Available")).toHaveCount(0);
  await expect(page.locator("output")).toHaveText("all");
});
