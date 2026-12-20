import { test, expect, type Route, type Request as PlaywrightRequest } from "@playwright/test";
import { mkdir } from "node:fs/promises";

import { ALBUM_A, ALBUM_B, COPY_A, COPY_B, OPENING, albums, card, face } from "../fixtures/data";
import { useExtensionFixture } from "./extension-fixture";
const fx = useExtensionFixture();

test("open pinned albums age locally and share duplicate, added and removed membership across tabs", async () => {
  const other = await fx.context.newPage();
  const membershipReads: string[] = [];
  const count = (req: import("@playwright/test").Request) => {
    const url = new URL(req.url());
    if (url.pathname === "/api/albums" && url.searchParams.has("contains"))
      membershipReads.push(url.href);
  };
  fx.context.on("request", count);
  try {
    await fx.cacheMembership(false, 310_000);
    await fx.pulsarSettings({ closeTooltipWhenAddedToAlbum: true });
    for (const tab of [fx.page, other]) {
      await tab.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
      await tab.locator(".ko-grid-open").first().hover();
      const tile = tab.locator(".album-add").first();
      await expect(tile).toContainText("Last known: not added");
      await expect(tile).toBeEnabled();
      await expect(tile).toHaveAccessibleDescription(
        "Unverified. Based on last-known album membership.",
      );
      await expect(tile.locator("time")).toHaveCount(0);
      await expect(tile).toHaveAttribute(
        "title",
        "Space & discovery. Unverified. Based on last-known album membership.",
      );
    }
    const tile = other.locator(".album-add").first();
    fx.membership = true;
    await tile.click();
    await expect(other.locator(".album-status")).toHaveText("Already added.");
    await expect(fx.page.locator(".album-add").first()).toBeDisabled();
    expect(fx.writeRequests).toBe(1);
    expect(membershipReads).toHaveLength(0);

    // Replicate evidence near each boundary while both popups remain open.
    await fx.cacheMembership(true, 298_500);
    await expect(tile).toBeDisabled();
    await expect(tile).toContainText("Last known: already added");
    await expect(tile).toBeEnabled();
    await expect(other.locator(".album-remove")).toBeEnabled();
    await expect(other.locator(".album-remove")).toHaveAccessibleDescription(/Unverified/);
    expect(await tile.locator("small").evaluate((el) => getComputedStyle(el).opacity)).toBe("0.72");
    expect(await tile.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
    expect(
      await other.locator(".album-remove").evaluate((el) => getComputedStyle(el).opacity),
    ).toBe("1");
    await fx.cacheMembership(false, 86_700_000 - 1500);
    await expect(tile).toContainText("Last known: not added");
    await expect(tile.locator("small")).toHaveCount(0);
    await expect(tile).toBeEnabled();
    await expect(tile).not.toHaveAttribute("aria-description");
    await expect(tile.locator("time")).toHaveCount(0);
    expect(membershipReads).toHaveLength(0);

    await fx.cacheMembership(true, 310_000);
    fx.membership = false;
    await other.locator(".album-remove").click();
    await expect(other.locator(".album-remove")).toHaveCount(0);
    await expect(fx.page.locator(".album-remove")).toHaveCount(0);
    expect(membershipReads).toHaveLength(1);
    expect(fx.writeRequests).toBe(1);
    await fx.cacheMembership(true, 310_000);
    await expect(tile).toContainText("Last known: already added");
    await tile.click();
    await expect(other.locator("#kosmore-root")).toHaveCount(0);
    await expect(fx.page.locator(".album-add").first()).toBeDisabled();
    expect(membershipReads).toHaveLength(1);
    expect(fx.writeRequests).toBe(2);
  } finally {
    fx.context.off("request", count);
    await other.close();
  }
});

test("two tabs share a pending album list and serialize competing adds for the same subject", async () => {
  const other = await fx.context.newPage();
  let releaseList!: () => void, releasePost!: () => void;
  const list = new Promise<void>((done) => {
    releaseList = done;
  });
  const post = new Promise<void>((done) => {
    releasePost = done;
  });
  let lists = 0,
    posts = 0;
  const catalog = async (route: Route) => {
    lists++;
    await list;
    await route.fulfill({ json: albums() });
  };
  const add = async (route: Route) => {
    posts++;
    await post;
    await route.fulfill({ json: { added: 1 } });
  };
  await fx.context.route("**/api/albums", catalog);
  await fx.context.route(`**/api/albums/${ALBUM_A}/items`, add);
  try {
    for (const tab of [fx.page, other]) {
      await tab.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
      await tab.locator(".ko-grid-open").first().hover();
      await expect(tab.locator(".pinned-albums")).toContainText("Loading your albums");
    }
    releaseList();
    const first = fx.page.locator(".album-add").first(),
      second = other.locator(".album-add").first();
    await expect(first).toBeEnabled();
    await expect(second).toBeEnabled();
    expect(lists).toBe(1);
    await first.evaluate((el) => (el as HTMLButtonElement).click());
    await expect.poll(() => posts).toBe(1);
    await second.click();
    await expect(other.locator(".album-status.error")).toContainText("already in progress");
    releasePost();
    await expect(first).toBeDisabled();
    await expect(second).toBeDisabled();
    expect(posts).toBe(1);
  } finally {
    releaseList();
    releasePost();
    await fx.context.unroute("**/api/albums", catalog);
    await fx.context.unroute(`**/api/albums/${ALBUM_A}/items`, add);
    await other.close();
  }
});

test("the Full Art face corrects only the matching owned copy in the selector", async () => {
  const page = fx.page;
  const source = card();
  const copies = [
    { ...source.copies[0], inAlbum: true },
    { ...source.copies[0], id: COPY_B },
  ];
  await page.route("**/api/collection/42", (route) =>
    route.fulfill({ json: { ...source, copies } }),
  );
  await page.goto("https://kosmora.io/collection");
  await page.locator("main a").evaluate((link, id) => {
    link.setAttribute("href", "/card/42?copy=" + id);
    link.querySelector(".kc")!.classList.add("kc-fa");
  }, COPY_A);
  await page.locator(".kc-article").hover();
  const popup = page.locator("#kosmore-root");
  const picker = popup.getByRole("combobox", { name: "Owned copy" });
  await picker.click();
  await expect(picker).toHaveAttribute("data-copy-id", COPY_A);
  await expect(picker).toContainText("Full Art");
  const full = popup.locator('[role="option"][data-copy-id="' + COPY_A + '"]');
  const standard = popup.locator('[role="option"][data-copy-id="' + COPY_B + '"]');
  await expect(full).toContainText("Full Art");
  await expect(standard).toContainText("Standard");
  await standard.click();
  await expect(picker).toContainText("Standard");
  await picker.click();
  await full.click();
  await expect(picker).toContainText("Full Art");
});

test("album picker orders copies by acquisition and uses the newest available copy on first Add", async () => {
  await fx.pulsarSettings({ hoverTooltipHotkeys: fx.shortcutBindings({ refresh: "KeyR" }) });
  const escrow = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const undated = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const inventory = [
    { id: undated, state: "available", acquired_at: "unknown", inAlbum: true },
    { id: COPY_A, state: "available", acquired_at: "2026-10-01", fullArt: "art" },
    { id: escrow, state: "escrow", acquired_at: "2026-12-01" },
    { id: COPY_B, state: "available", acquired_at: "2026-11-01", veil: true, numberOne: true },
  ];
  await fx.page.route("**/api/collection/42", (route) =>
    route.fulfill({
      json: { ...card(), copies: inventory.map((copy) => ({ ...card().copies[0], ...copy })) },
    }),
  );
  await fx.pulsarSettings({ popupWidth: 320 });
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-article").hover();
  const popup = fx.page.locator("#kosmore-root");
  const picker = popup.getByRole("combobox", { name: "Owned copy" });
  const added = fx.page.waitForRequest(
    (req) => req.method() === "POST" && req.url().endsWith("/items"),
  );
  await popup.locator(".album-add").first().click();
  expect((await added).postDataJSON().copyId).toBe(COPY_B);
  await expect(picker).toHaveAttribute("data-copy-id", COPY_B);
  const requests: string[] = [];
  const count = (r: import("@playwright/test").Request) => {
    if (/\/api\/(albums|collection)/.test(r.url())) requests.push(r.url());
  };
  fx.page.on("request", count);
  try {
    const firstAlbum = popup.locator(".album-add").first();
    const beforeOpen = await firstAlbum.boundingBox();
    await picker.press("ArrowDown");
    const rows = popup.getByRole("option");
    await expect(rows.first()).toBeVisible();
    expect(await firstAlbum.boundingBox()).toEqual(beforeOpen);
    const selected = popup.getByRole("option", { selected: true });
    for (const selector of [
      ".copy-symbol:first-child svg",
      ".copy-id",
      ".copy-symbol:last-child svg",
    ]) {
      const current = (await picker.locator(selector).boundingBox())!;
      const option = (await selected.locator(selector).boundingBox())!;
      expect(Math.abs(current.x - option.x)).toBeLessThan(1);
    }
    await popup
      .locator(".pinned-albums")
      .screenshot({ path: "test-results/screenshots/owned-copy-open.png" });
    expect(
      await rows.evaluateAll((items) => items.map((el) => el.getAttribute("data-copy-id"))),
    ).toEqual([escrow, COPY_B, COPY_A, undated]);
    await expect(rows.nth(0).getByText("Escrow", { exact: true })).toBeVisible();
    await expect(rows.nth(0).getByText("Standard", { exact: true })).toBeVisible();
    await expect(rows.nth(1).getByText("Shiny", { exact: true })).toBeVisible();
    await expect(rows.nth(1)).toContainText("#1");
    await expect(rows.nth(2).getByText("Full Art", { exact: true })).toBeVisible();
    await expect(rows.nth(1).getByTitle("Shiny").locator("svg")).toHaveCSS(
      "color",
      "rgb(66, 239, 220)",
    );
    await expect(rows.nth(2).getByTitle("Full Art").locator("svg")).toHaveCSS(
      "color",
      "rgb(241, 198, 107)",
    );
    await expect(rows.nth(3).getByTitle("Locked in an album or tome")).toHaveText("Locked");
    for (const control of [picker, ...(await rows.all())]) {
      const layout = await control.evaluate((element) => {
        const id = element.querySelector(".copy-id")!;
        const text = document.createRange();
        text.selectNodeContents(id);
        const suffix = id.getBoundingClientRect();
        const bounds = element.getBoundingClientRect();
        return {
          offset: Math.abs((suffix.left + suffix.right - bounds.left - bounds.right) / 2),
          extraWidth: Math.abs(suffix.width - text.getBoundingClientRect().width),
          clippedLabels: [...element.querySelectorAll(".copy-symbol > span")]
            .filter((label) => label.scrollWidth > label.clientWidth)
            .map((label) => label.textContent),
        };
      });
      expect(layout.offset).toBeLessThan(1);
      expect(layout.extraWidth).toBeLessThan(1);
      expect(layout.clippedLabels).toEqual([]);
    }
    for (const copyRow of [rows.nth(1), picker]) {
      await expect(copyRow.locator(".copy-id")).toHaveText("bbbbbbbbbbbb");
      await expect(copyRow.locator(".copy-id")).toHaveCSS("font-weight", "700");
      await expect(copyRow.locator(".copy-id")).toHaveCSS("color", "rgb(255, 220, 102)");
      await expect(copyRow).not.toContainText(COPY_B);
      await expect(copyRow).not.toContainText("Northern Lights");
      await expect(copyRow.locator(".copy-row > :first-child")).toHaveText("Shiny#1");
      await expect(copyRow.locator(".copy-row > :last-child")).toHaveText("Available");
      expect(
        await copyRow.locator(".copy-row").evaluate((row) => {
          const status = row.lastElementChild!;
          const label = status.querySelector("span")!.getBoundingClientRect();
          const icon = status.querySelector("svg")!.getBoundingClientRect();
          const bounds = [
            ...row.querySelectorAll("strong, small, .copy-symbol > span, .copy-first"),
          ].map((el) => el.getBoundingClientRect());
          return (
            label.right <= icon.left &&
            row.scrollWidth <= row.clientWidth + 1 &&
            Math.max(...bounds.map((rect) => rect.top)) <
              Math.min(...bounds.map((rect) => rect.bottom))
          );
        }),
      ).toBe(true);
    }
    await picker.press("Escape");
    await expect(picker).toBeFocused();
    await expect(picker).toHaveAttribute("aria-expanded", "false");
    await picker.press("ArrowDown");
    await picker.press("ArrowDown");
    await picker.press("Enter");
    await expect(picker).toHaveAttribute("data-copy-id", COPY_A);
    await expect(picker.getByTitle("Full Art")).toHaveText("Full Art");
    await popup
      .locator(".pinned-albums")
      .screenshot({ path: "test-results/screenshots/owned-copy-selected.png" });
    expect(requests).toEqual([]);
    await fx.refreshTooltip(popup);
    await expect(picker).toHaveAttribute("data-copy-id", COPY_A);
    // A native detail response rebuilds the open tooltip for the same card.
    const original = await popup.elementHandle();
    await fx.page.evaluate(() => fetch("/api/collection/42").then((response) => response.json()));
    await expect.poll(() => original!.evaluate((el) => el.isConnected)).toBe(false);
    await expect(picker).toHaveAttribute("data-copy-id", COPY_A);
  } finally {
    fx.page.off("request", count);
    await fx.page.unroute("**/api/collection/42");
  }
});

test("the copy menu scrolls over albums without moving the tooltip on narrow screens", async () => {
  const viewport = fx.page.viewportSize()!;
  await fx.page.setViewportSize({ width: 360, height: 620 });
  await fx.pulsarSettings({ popupWidth: 320, popupHeight: 340 });
  const copies = Array.from({ length: 18 }, (_, i) => ({
    ...card().copies[0],
    id: COPY_A.slice(0, -2) + String(i).padStart(2, "0"),
  }));
  await fx.page.route("**/api/collection/42", (route) =>
    route.fulfill({ json: { ...card(), copies } }),
  );
  try {
    await fx.page.goto("https://kosmora.io/collection");
    await fx.page.locator(".kc-article").hover();
    const popup = fx.page.locator("#kosmore-root");
    const picker = popup.getByRole("combobox", { name: "Owned copy" });
    await picker.click();
    const options = popup.getByRole("option");
    await expect(options).toHaveCount(18);
    await options.first().click();
    await expect(picker.locator(".copy-id")).toBeVisible();
    const album = popup.locator(".album-add").first();
    const before = await album.boundingBox();
    await picker.click();
    await expect(options).toHaveCount(18);
    await picker.press("End");
    await expect(options.last()).toBeInViewport({ ratio: 0.95 });
    expect(await album.boundingBox()).toEqual(before);
    for (const selector of [".copy-id", ".copy-symbol:last-child svg"]) {
      const current = (await picker.locator(selector).boundingBox())!;
      const option = (await options.last().locator(selector).boundingBox())!;
      expect(Math.abs(current.x - option.x)).toBeLessThan(1);
    }
    await popup.screenshot({ path: "test-results/screenshots/owned-copy-menu-narrow.png" });
    await picker.press("Home");
    await expect(options.first()).toBeInViewport({ ratio: 0.95 });
    await picker.press("Escape");
    await expect(popup.getByRole("listbox")).toBeHidden();
    expect(await album.boundingBox()).toEqual(before);
  } finally {
    await fx.page.setViewportSize(viewport);
    await fx.page.unroute("**/api/collection/42");
  }
});

test("album binder confirms only its displayed members across tabs without membership lookups", async () => {
  const url = "https://kosmora.io/albums/" + ALBUM_A;
  const item = (id: string) => `<li><a href="/card/${id}">${face(id)}</a></li>`;
  const other = await fx.context.newPage();
  const lookups: string[] = [];
  const count = (r: import("@playwright/test").Request) => {
    if (r.url().includes("/api/albums?contains=")) lookups.push(r.url());
  };
  fx.context.on("request", count);
  const facts = () =>
    fx.worker.evaluate(
      async () =>
        (await chrome.storage.local.get("kosmore.albumMembership.fixtureplayer"))[
          "kosmore.albumMembership.fixtureplayer"
        ] as Record<string, Record<string, { contains: boolean; confirmedAt: number }>>,
    );
  await fx.page.route(url, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<main><header class="alb-hero"><button data-testid="album-profile">Show on profile</button></header>
    <ul class="binder-grid col-grid-select">${item("42")}</ul>
    <dialog><ul class="pick-grid">${item("91")}</ul></dialog><aside>${item("92")}</aside></main>`,
    }),
  );
  try {
    await fx.page.goto(url);
    await expect.poll(async () => (await facts())?.["42"]?.[ALBUM_A]?.contains).toBe(true);
    const first = await facts();
    expect(first["91"]).toBeUndefined();
    expect(first["92"]).toBeUndefined();
    expect(first["42"][ALBUM_B]).toBeUndefined();
    await fx.page.locator(".binder-grid .kc-article").hover();
    await expect(
      fx.page.getByRole("button", { name: "Remove from Space & discovery" }),
    ).toBeVisible();
    await other.goto("https://kosmora.io/collection");
    await other.locator(".kc-article").hover();
    await expect(
      other.getByRole("button", { name: "Remove from Space & discovery" }),
    ).toBeVisible();
    await fx.page
      .locator(".binder-grid")
      .evaluate((grid, html) => grid.insertAdjacentHTML("beforeend", html), item("43"));
    await expect.poll(async () => (await facts())?.["43"]?.[ALBUM_A]?.contains).toBe(true);
    expect((await facts())["42"]).toEqual(first["42"]);
    expect(lookups).toEqual([]);
    fx.membership = true;
    await other.getByRole("button", { name: "Remove from Space & discovery" }).click();
    await expect.poll(async () => (await facts())?.["42"]?.[ALBUM_A]?.contains).toBe(false);
    await fx.page.locator(".binder-grid").evaluate(
      (grid, html) => {
        grid.innerHTML = html;
      },
      item("42") + item("44"),
    );
    await expect.poll(async () => (await facts())?.["44"]?.[ALBUM_A]?.contains).toBe(true);
    expect((await facts())["42"][ALBUM_A].contains).toBe(false);
    expect((await facts())["43"][ALBUM_A].contains).toBe(true);
    const priorB = (await facts())["42"][ALBUM_B];
    // During client-side navigation the old binder can remain on screen briefly.
    await fx.page.evaluate((id) => history.pushState({}, "", "/albums/" + id), ALBUM_B);
    await fx.page.locator(".binder-grid").evaluate((grid, html) => {
      const replacement = grid.cloneNode(false) as Element;
      replacement.innerHTML = html;
      grid.replaceWith(replacement);
    }, item("45"));
    await expect.poll(async () => (await facts())?.["45"]?.[ALBUM_B]?.contains).toBe(true);
    expect((await facts())["42"][ALBUM_B]).toEqual(priorB);
    await fx.page.route("**/api/albums/" + ALBUM_B, (route) =>
      route.fulfill({
        json: {
          id: ALBUM_B,
          items: [{ card: { subjectId: "46" } }],
        },
      }),
    );
    await fx.page.evaluate((id) => fetch("/api/albums/" + id).then((r) => r.json()), ALBUM_B);
    await expect.poll(async () => (await facts())?.["46"]?.[ALBUM_B]?.contains).toBe(true);

    fx.account = "OtherPlayer";
    await fx.page.evaluate(() => fetch("/api/me").then((r) => r.json()));
    const owners = () =>
      fx.worker.evaluate(
        async () =>
          (await chrome.storage.local.get("kosmore.gameAccountHint"))["kosmore.gameAccountHint"],
      );
    await expect.poll(owners).toBe("otherplayer");
    await fx.page.locator(".binder-grid").evaluate((grid, html) => {
      const replacement = grid.cloneNode(false) as Element;
      replacement.innerHTML = html;
      grid.replaceWith(replacement);
    }, item("47"));
    const otherFacts = () =>
      fx.worker.evaluate(
        async () =>
          (await chrome.storage.local.get("kosmore.albumMembership.otherplayer"))[
            "kosmore.albumMembership.otherplayer"
          ] as Record<string, Record<string, { contains: boolean }>>,
      );
    await expect.poll(async () => (await otherFacts())?.["47"]?.[ALBUM_B]?.contains).toBe(true);
    expect((await otherFacts())["45"]).toBeUndefined();
    expect((await facts())["47"]).toBeUndefined();
  } finally {
    fx.context.off("request", count);
    await fx.page.unroute("**/api/albums/" + ALBUM_B);
    await other.close();
    await fx.page.unroute(url);
  }
});

test("recap overlay resolves repeated subjects to their exact copies and adds to an album above 2,000 cards on an explicit click", async () => {
  fx.albumItems = 2100;
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await fx.loadGameCopies(true);
  await fx.page.locator(".ko-grid-open").nth(1).hover();
  const popup = fx.page.locator("#kosmore-root");
  await expect(popup).toBeVisible();
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
  expect(fx.writeRequests).toBe(0);
  const added = fx.page.waitForRequest(
    (req) =>
      req.method() === "POST" && new URL(req.url()).pathname === `/api/albums/${ALBUM_A}/items`,
  );
  await popup.getByRole("button", { name: "Space & discovery", exact: true }).click();
  expect((await added).postDataJSON()).toEqual({
    subjectIds: ["42"],
    copyId: COPY_B,
  });
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
  await popup.getByRole("combobox", { name: "Owned copy" }).click();
  await expect(popup.locator('[role="option"]').first()).toHaveAttribute("data-copy-id", COPY_A);
  await popup.getByRole("combobox", { name: "Owned copy" }).press("Escape");
  await expect(
    popup.getByRole("button", { name: /Space & discovery.*Already added/ }),
  ).toBeDisabled();
  expect(fx.writeRequests).toBe(1);
  await expect(fx.page.locator("body")).toHaveAttribute("data-opens", "0");
  await expect(fx.page.locator("body")).toHaveAttribute("data-advances", "0");
  await mkdir("test-results/screenshots", { recursive: true });
  await fx.page.screenshot({ path: "test-results/screenshots/recap.png" });
});
test("a second recap tab displays the observed opening slot without rereading the opening or ownership", async () => {
  await fx.page.goto("https://kosmora.io/collection");
  await fx.verifyGameAccount(fx.page);
  await fx.page.route("**/api/collection/42", (route) =>
    route.fulfill({
      json: {
        ...card(),
        copies: [COPY_A, COPY_B].map((id) => ({ ...card().copies[0], id })),
      },
    }),
  );
  await fx.page.evaluate(async (id) => {
    await (await fetch("/api/collection/42")).json();
    await (await fetch("/api/openings/" + id)).json();
  }, OPENING);
  const other = await fx.context.newPage();
  try {
    const reads: string[] = [];
    other.on("request", (r) => {
      const path = new URL(r.url()).pathname;
      if (path.startsWith("/api/openings/") || path.startsWith("/api/collection/"))
        reads.push(path);
    });
    await other.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await fx.verifyGameAccount(other);
    await other.locator(".ko-grid-open").nth(1).hover();
    await expect(other.locator("#kosmore-root").getByLabel("Owned copy")).toHaveAttribute(
      "data-copy-id",
      COPY_B,
    );
    expect(reads).toEqual([]);
  } finally {
    await other.close();
  }
});
test("a recap without a cached opening adds the first available copy with the existing ownership check", async () => {
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await fx.page.locator(".ko-grid-open").nth(1).hover();
  const popup = fx.page.locator("#kosmore-root");
  const add = popup.locator(".album-add").first();
  await expect(add).toBeEnabled();
  const copyReads: string[] = [];
  const count = (req: PlaywrightRequest) => {
    const path = new URL(req.url()).pathname;
    if (path.startsWith("/api/openings/") || path.startsWith("/api/collection/"))
      copyReads.push(path);
  };
  fx.page.on("request", count);
  try {
    const posted = fx.page.waitForRequest(
      (req) => req.method() === "POST" && req.url().endsWith(`/api/albums/${ALBUM_A}/items`),
    );
    await add.click();
    expect((await posted).postDataJSON()).toEqual({ subjectIds: ["42"], copyId: COPY_A });
    await expect(popup.locator(".album-status")).toHaveText("Added to album.");
    await expect(popup.getByLabel("Owned copy")).toHaveAttribute("aria-expanded", "false");
    expect(copyReads).toEqual(["/api/collection/42"]);
    expect(fx.writeRequests).toBe(1);
    await fx.chooseCopy(popup, COPY_B);
    await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
    await popup.getByRole("button", { name: "Remove from Space & discovery" }).click();
    await expect(add).toBeEnabled();
    const override = fx.page.waitForRequest(
      (req) => req.method() === "POST" && req.url().endsWith(`/api/albums/${ALBUM_A}/items`),
    );
    await add.click();
    expect((await override).postDataJSON()).toEqual({ subjectIds: ["42"], copyId: COPY_B });
  } finally {
    fx.page.off("request", count);
  }
});
test("already-added albums show a small red removal action on the right and refresh without closing", async () => {
  fx.membership = true;
  await fx.cacheMembership(true);
  await fx.worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": {
        ...saved,
        closeTooltipWhenAddedToAlbum: true,
        applyCloseBehaviorToPinnedTooltips: true,
      },
    });
  });
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await fx.page.locator(".ko-grid-open").first().hover();
  const popup = fx.page.locator("#kosmore-root"),
    remove = popup.getByRole("button", {
      name: "Remove from Space & discovery",
      exact: true,
    });
  await expect(remove).toBeEnabled();
  await expect(
    popup.getByRole("button", { name: /Space & discovery.*Already added/ }),
  ).toBeDisabled();
  await expect(
    popup.getByRole("button", { name: "Remove from Favourites", exact: true }),
  ).toHaveCount(0);
  await expect(popup.locator("button button")).toHaveCount(0);
  await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
  await fx.page.mouse.move(10, 10);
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
    await expect.poll(async () => (await popup.boundingBox())?.width).toBe(width);
    await expect(popup.locator(".subtitle")).toContainText("No. 42");
    await expect(popup.locator(".footer")).toHaveCSS("padding-bottom", "3px");
    await expect(popup.locator(".footer")).toHaveCSS("row-gap", "3px");
    const icon = (await remove.boundingBox())!,
      tile = (await remove.locator("..").boundingBox())!;
    expect(tile.x + tile.width - (icon.x + icon.width)).toBeLessThanOrEqual(8);
    expect(icon.width).toBeLessThanOrEqual(26);
    expect(await remove.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(241, 118, 131)");
    const layout = await popup.evaluate((host) => {
      const root = host.shadowRoot!;
      const rect = (selector: string) => root.querySelector(selector)!.getBoundingClientRect();
      const album = rect(".album-add"),
        metric = rect(".metric"),
        footer = rect(".footer"),
        sell = rect(".sell-button"),
        gift = rect('[aria-label="Gift card"]'),
        settings = rect(".settings-button"),
        brand = rect(".footer .brand"),
        status = rect(".album-add small"),
        trash = rect(".album-remove");
      const buttons = [...root.querySelectorAll(".copy-actions button")];
      const style = getComputedStyle(root.querySelector(".footer")!);
      const gearStyle = getComputedStyle(root.querySelector(".settings-button")!);
      return {
        gridOffset: Math.abs(album.left - metric.left),
        columnDifference: Math.abs(album.width - metric.width),
        actionCenterOffset: Math.abs(
          (sell.left + gift.right) / 2 - (footer.left + footer.right) / 2,
        ),
        settingsOffset: Math.abs(footer.right - settings.right - parseFloat(style.paddingRight)),
        settingsRowOffset: Math.abs(
          (settings.top + settings.bottom) / 2 - (brand.top + brand.bottom) / 2,
        ),
        gearBackground: gearStyle.backgroundColor,
        gearBorder: gearStyle.borderTopWidth,
        brandOffset: Math.abs(brand.left + brand.width / 2 - footer.left - footer.width / 2),
        buttonOrder: buttons.map((button) => button.textContent),
        iconWidths: buttons.map(
          (button) => button.querySelector("svg")?.getBoundingClientRect().width,
        ),
        brandBelowButtons: buttons.every(
          (button) => button.getBoundingClientRect().bottom < brand.top,
        ),
        singleButtonRow: buttons.every(
          (button) => Math.abs(button.getBoundingClientRect().top - sell.top) < 1,
        ),
        statusOffset: Math.abs(status.top + status.height / 2 - trash.top - trash.height / 2),
        footerBelowBody: footer.top >= rect(".body").bottom - 1,
        divider: getComputedStyle(root.querySelector(".pinned-albums")!).borderBottom,
        footerDivider: getComputedStyle(root.querySelector(".footer")!).borderTop,
        titleAlign: getComputedStyle(root.querySelector(".album-name")!).textAlign,
        statusAlign: getComputedStyle(root.querySelector(".album-add small")!).textAlign,
      };
    });
    expect(layout.gridOffset).toBeLessThan(1);
    expect(layout.columnDifference).toBeLessThan(1);
    expect(layout.actionCenterOffset).toBeLessThan(1);
    expect(layout.settingsOffset).toBeLessThan(1);
    expect(layout.settingsRowOffset).toBeLessThan(1);
    expect(layout.gearBackground).toBe("rgba(0, 0, 0, 0)");
    expect(layout.gearBorder).toBe("0px");
    expect(layout.brandOffset).toBeLessThan(1);
    expect(layout.buttonOrder).toEqual(["Sell", "Trade", "Gift"]);
    expect(layout.iconWidths).toEqual([20, 20, 20]);
    expect(layout.brandBelowButtons).toBe(true);
    expect(layout.singleButtonRow).toBe(true);
    expect(layout.statusOffset).toBeLessThan(1);
    expect(layout.footerBelowBody).toBe(true);
    expect(layout.divider).toBe(layout.footerDivider);
    expect(layout.titleAlign).toBe("center");
    expect(layout.statusAlign).toBe("left");
    await popup.screenshot({
      path: `test-results/screenshots/album-removal-${width}.png`,
    });
  }
  await remove.click();
  await expect(remove).toHaveCount(0);
  await expect(popup.locator(".album-status")).toHaveText("Removed from album.");
  await expect(popup).toHaveAttribute("data-pinned", "");
  await expect(popup.getByRole("button", { name: "Space & discovery", exact: true })).toBeEnabled();
  expect(fx.writeRequests).toBe(1);
  await expect(fx.page.locator("body")).toHaveAttribute("data-opens", "0");
  await popup.getByRole("button", { name: "Space & discovery", exact: true }).click();
  await expect(popup).toHaveCount(0);
  expect(fx.writeRequests).toBe(2);
});
test("album removal keeps the default owned copy selected", async () => {
  fx.membership = true;
  await fx.cacheMembership(true);
  await fx.page.goto("https://kosmora.io/collection");
  await fx.page.locator(".kc-article").hover();
  const popup = fx.page.locator("#kosmore-root");
  await expect(popup.locator(".album-remove")).toBeEnabled();
  await fx.page.evaluate(() => fetch("/api/collection/42"));
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_A);
  await popup.getByRole("button", { name: "Remove from Space & discovery", exact: true }).click();
  await expect(popup.locator(".album-status")).toHaveText("Removed from album.");
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_A);
  await expect(popup.getByRole("button", { name: "Space & discovery", exact: true })).toBeEnabled();
  expect(fx.writeRequests).toBe(1);
});
test("a recap album hotkey skips an unavailable copy without opening the picker", async () => {
  await fx.pulsarSettings({
    pinnedAlbumHotkeys: {
      fixtureplayer: {
        [ALBUM_A]: { code: "KeyJ", ctrl: false, alt: false, shift: false, meta: false },
      },
    },
  });
  const first = card().copies[0];
  await fx.page.route("**/api/collection/42", (route) =>
    route.fulfill({
      json: {
        ...card(),
        copies: [
          { ...first, state: "escrow" },
          { ...first, id: COPY_B },
        ],
      },
    }),
  );
  try {
    await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await fx.page.locator(".ko-grid-open").nth(1).hover();
    const popup = fx.page.locator("#kosmore-root");
    await expect(popup.locator(".album-add").first()).toBeEnabled();
    const posted = fx.page.waitForRequest(
      (req) =>
        req.method() === "POST" && new URL(req.url()).pathname === `/api/albums/${ALBUM_A}/items`,
    );
    await fx.page.keyboard.press("j");
    expect((await posted).postDataJSON()).toEqual({ subjectIds: ["42"], copyId: COPY_B });
    await expect(popup.getByLabel("Owned copy")).toHaveAttribute("aria-expanded", "false");
    expect(fx.writeRequests).toBe(1);
  } finally {
    await fx.page.unroute("**/api/collection/42");
  }
});
test("opening the copy selector selects the only owned copy", async () => {
  await fx.page.route("**/api/collection/42", (route) =>
    route.fulfill({
      json: { ...card(), copies: [{ ...card().copies[0], id: COPY_A }] },
    }),
  );
  try {
    await fx.page.goto("https://kosmora.io/collection");
    await fx.page.locator(".kc-article").hover();
    const popup = fx.page.locator("#kosmore-root");
    const picker = popup.getByRole("combobox", { name: "Owned copy" });
    await picker.click();
    await expect(picker).toHaveAttribute("data-copy-id", COPY_A);
    await expect(popup.getByRole("option")).toHaveCount(1);
    await expect(popup.getByRole("option")).toHaveAttribute("aria-selected", "true");
    expect(fx.writeRequests).toBe(0);
  } finally {
    await fx.page.unroute("**/api/collection/42");
  }
});
test("pending removal disables album actions, failure stays visible, and keyboard retry removes membership", async () => {
  fx.membership = true;
  await fx.cacheMembership(true);
  let release!: () => void,
    started!: () => void,
    failed = true;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  await fx.page.route(`**/api/albums/${ALBUM_A}/items/42`, async (route) => {
    expect(route.request().method()).toBe("DELETE");
    expect(route.request().postData()).toBe("{}");
    fx.writeRequests++;
    started();
    await held;
    if (failed) await route.fulfill({ status: 503, json: { error: "unavailable" } });
    else {
      fx.membership = false;
      await route.fulfill({ json: { position: 1 } });
    }
  });
  try {
    await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await fx.page.locator(".ko-grid-open").first().hover();
    const popup = fx.page.locator("#kosmore-root"),
      remove = popup.getByRole("button", {
        name: "Remove from Space & discovery",
        exact: true,
      });
    await expect(remove).toBeEnabled();
    const status = popup.locator(".album-status");
    const statusLayout = () =>
      status.evaluate((el) => ({
        height: el.getBoundingClientRect().height,
        sectionHeight: el.parentElement!.getBoundingClientRect().height,
      }));
    await expect(status).toBeHidden();
    const reserved = await statusLayout();
    expect(reserved.height).toBeGreaterThan(0);
    const expectReservedLayout = async () => {
      const layout = await statusLayout();
      // Chromium can round transformed bounds differently as the popup moves.
      expect(layout.height).toBeCloseTo(reserved.height, 3);
      expect(layout.sectionHeight).toBeCloseTo(reserved.sectionHeight, 3);
    };
    await remove.click();
    await ready;
    await expect(remove).toBeDisabled();
    await expect(popup.getByRole("button", { name: "Favourites", exact: true })).toBeDisabled();
    await expect(popup.locator(".album-status")).toHaveText("Removing from album…");
    await expect(status).toHaveCSS("text-align", "center");
    await expectReservedLayout();
    release();
    await expect(popup.locator(".album-status.error")).toContainText("503");
    await expectReservedLayout();
    await expect(remove).toBeEnabled();
    expect(fx.writeRequests).toBe(1);
    failed = false;
    await remove.focus();
    await remove.press("Enter");
    await expect(remove).toHaveCount(0);
    await expect(popup.locator(".album-status")).toHaveText("Removed from album.");
    expect(fx.writeRequests).toBe(2);
  } finally {
    release();
    await fx.page.unroute(`**/api/albums/${ALBUM_A}/items/42`);
  }
});
test("the opt-in album setting saves, cancels and closes a pinned tooltip only after the addition succeeds", async () => {
  const options = await fx.context.newPage();
  let release!: () => void, posted!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    posted = resolve;
  });
  await fx.page.route(`**/api/albums/${ALBUM_A}/items`, async (route) => {
    fx.writeRequests++;
    expect(route.request().postDataJSON()).toEqual({
      subjectIds: ["42"],
      copyId: COPY_A,
    });
    posted();
    await held;
    fx.membership = true;
    await route.fulfill({ json: { added: 1 } });
  });
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html`);
    const toggle = options.getByLabel("Close Unpinned Tooltips When Added to Album", {
      exact: true,
    });
    const pinnedToggle = options.getByLabel("Also Close Pinned Tooltips", {
      exact: true,
    });
    await expect(toggle).not.toBeChecked();
    await expect(pinnedToggle).not.toBeChecked();
    await expect(pinnedToggle).toBeDisabled();
    await toggle.check();
    await expect(pinnedToggle).toBeEnabled();
    await pinnedToggle.check();
    await pinnedToggle.uncheck();
    await toggle.uncheck();
    await expect(toggle).not.toBeChecked();
    await expect(pinnedToggle).not.toBeChecked();
    await expect(pinnedToggle).toBeDisabled();
    await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await fx.page.locator(".ko-grid-open").first().hover();
    const popup = fx.page.locator("#kosmore-root");
    await expect(popup.locator(".album-add").first()).toBeEnabled();
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await toggle.check();
    await pinnedToggle.check();
    await toggle.uncheck();
    await expect(pinnedToggle).toBeDisabled();
    await expect(pinnedToggle).toBeChecked();
    await toggle.check();
    await expect(pinnedToggle).toBeEnabled();
    await expect(
      options.getByRole("region", { name: "tooltip settings", exact: true }).getByRole("status"),
    ).toContainText("Saved.");
    await options.reload();
    await expect(toggle).toBeChecked();
    await expect(pinnedToggle).toBeChecked();
    await expect(pinnedToggle).toBeEnabled();
    await popup.getByRole("button", { name: "Space & discovery", exact: true }).click();
    await ready;
    await expect(popup).toBeVisible();
    await expect(popup.locator(".album-status")).toHaveText("Adding to album…");
    release();
    await expect(popup).toHaveCount(0);
    await expect
      .poll(() =>
        fx.worker.evaluate(
          async () => (await chrome.storage.local.get("kosmore.popupPin"))["kosmore.popupPin"],
        ),
      )
      .toMatchObject({ pinned: true });
    expect(fx.writeRequests).toBe(1);
    await expect(fx.page.locator("body")).toHaveAttribute("data-opens", "0");
    await expect(fx.page.locator("body")).toHaveAttribute("data-advances", "0");
    await mkdir("test-results/screenshots", { recursive: true });
    await options.getByRole("region", { name: "tooltip settings", exact: true }).screenshot({
      path: "test-results/screenshots/close-tooltip-after-album-setting.png",
    });
  } finally {
    release();
    await fx.page.unroute(`**/api/albums/${ALBUM_A}/items`);
    await options.close();
  }
});
test("pinned tooltips stay open unless both album close settings are enabled", async () => {
  let additions = 0;
  for (const settings of [
    {
      closeTooltipWhenAddedToAlbum: true,
      applyCloseBehaviorToPinnedTooltips: false,
    },
    {
      closeTooltipWhenAddedToAlbum: false,
      applyCloseBehaviorToPinnedTooltips: true,
    },
  ]) {
    fx.membership = false;
    await fx.cacheMembership(false);
    await fx.worker.evaluate(async (changes) => {
      const saved = (await chrome.storage.local.get("kosmore.settings"))[
        "kosmore.settings"
      ] as object;
      await chrome.storage.local.set({
        "kosmore.settings": { ...saved, ...changes },
      });
    }, settings);
    await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await fx.page.locator(".ko-grid-open").first().hover();
    const popup = fx.page.locator("#kosmore-root");
    await popup.getByRole("button", { name: "Pin popup", exact: true }).click();
    await popup.getByRole("button", { name: "Space & discovery", exact: true }).click();
    await expect(
      popup.getByRole("button", { name: /Space & discovery.*Already added/ }),
    ).toBeDisabled();
    await expect(popup).toHaveAttribute("data-pinned", "");
    await expect(popup.locator(".album-status")).toHaveText("Added to album.");
    expect(fx.writeRequests).toBe(++additions);
    await popup.getByRole("button", { name: "Unpin popup", exact: true }).click();
    await fx.page.keyboard.press("Escape");
  }
});
test("disabling pinned albums clears a pending shortcut without replaying a submitted add", async () => {
  await fx.pulsarSettings({
    pinnedAlbumHotkeys: { fixtureplayer: fx.shortcutBindings({ [ALBUM_A]: "KeyJ" }) },
  });
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const path = "**/api/albums/" + ALBUM_A + "/items";
  await fx.page.route(path, async (route) => {
    await held;
    await route.fallback();
  });
  await fx.page.goto("https://kosmora.io/packs/open?id=" + OPENING + "&recap=1");
  await fx.page.locator(".ko-grid-open").first().hover();
  const popup = fx.page.locator("#kosmore-root"),
    status = popup.locator(".album-status");
  await expect(popup.locator(".album-add").first()).toBeEnabled();
  try {
    const sent = fx.page.waitForRequest(path);
    await fx.page.keyboard.press("j");
    await sent;
    await expect(status).toHaveText("Adding to album…");
    await fx.pulsarSettings({ pinnedAlbumsEnabled: false });
    await expect(status).toBeEmpty();
    await fx.pulsarSettings({ pinnedAlbumsEnabled: true });
    await expect(popup.locator(".album-add").first()).toBeVisible();
  } finally {
    release();
  }
  await expect(popup.locator(".album-remove").first()).toBeEnabled();
  await expect(status).toBeEmpty();
  expect(fx.writeRequests).toBe(1);
});

test("a failed album addition keeps the tooltip open and a successful retry closes it", async () => {
  await fx.worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": { ...saved, closeTooltipWhenAddedToAlbum: true },
    });
  });
  let failureStatus = 409;
  await fx.page.route(`**/api/albums/${ALBUM_A}/items`, async (route) => {
    fx.writeRequests++;
    if (failureStatus) await route.fulfill({ status: failureStatus, json: {} });
    else {
      fx.membership = true;
      await route.fulfill({ json: { added: 1 } });
    }
  });
  try {
    await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
    await fx.page.locator(".ko-grid-open").first().hover();
    const popup = fx.page.locator("#kosmore-root"),
      album = popup.getByRole("button", {
        name: "Space & discovery",
        exact: true,
      });
    await expect(album).toBeEnabled();
    await album.click();
    const error = popup.locator(".album-status.error");
    await expect(error).toHaveText("This album may be full (409).");
    await expect(error).toHaveCSS("color", "rgb(241, 170, 181)");
    expect(fx.writeRequests).toBe(1);
    failureStatus = 503;
    await album.click();
    await expect(error).toHaveText("Kosmora could not complete the request (503).");
    await expect(popup).toBeVisible();
    expect(fx.writeRequests).toBe(2);
    failureStatus = 0;
    await expect(album).toBeEnabled();
    await album.click();
    await expect(popup).toHaveCount(0);
    expect(fx.writeRequests).toBe(3);
  } finally {
    await fx.page.unroute(`**/api/albums/${ALBUM_A}/items`);
  }
});
test("an earlier album addition cannot close a newer card tooltip", async () => {
  await fx.worker.evaluate(async () => {
    const saved = (await chrome.storage.local.get("kosmore.settings"))[
      "kosmore.settings"
    ] as object;
    await chrome.storage.local.set({
      "kosmore.settings": { ...saved, closeTooltipWhenAddedToAlbum: true },
    });
  });
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await fx.loadGameCopies(true);
  await fx.page.locator(".ko-grid-open").first().hover();
  const popup = fx.page.locator("#kosmore-root");
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_A);
  let release!: () => void, verifying!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    verifying = resolve;
  });
  await fx.page.route("**/api/collection/42", async (route) => {
    verifying();
    await held;
    await route.fulfill({ json: card() });
  });
  try {
    await popup.getByRole("button", { name: "Space & discovery", exact: true }).click();
    await ready;
    await fx.page.keyboard.press("Escape");
    await fx.page.locator(".ko-grid-open").nth(2).hover();
    await expect(popup.locator("h2")).toHaveText("Voyager 1");
    const confirmed = fx.page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === `/api/albums/${ALBUM_A}/items`,
    );
    release();
    await confirmed;
    await fx.page.waitForTimeout(250);
    await expect(popup.locator("h2")).toHaveText("Voyager 1");
    expect(fx.writeRequests).toBe(1);
  } finally {
    release();
    await fx.page.unroute("**/api/collection/42");
  }
});
test("reveal popup controls do not advance a card; a repeated subject changes copy after the tray advances", async () => {
  await fx.pulsarSettings({ hoverTooltipHotkeys: fx.shortcutBindings({ refresh: "KeyR" }) });
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}`);
  await fx.loadGameCopies(true);
  await fx.page.locator(".kc-article").hover();
  let popup = fx.page.locator("#kosmore-root");
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_A);
  await fx.refreshTooltip(popup);
  await expect(fx.page.locator("body")).toHaveAttribute("data-advances", "0");
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_A);
  await fx.page.locator(".kc-article").hover();
  await fx.page.evaluate(() => {
    document.querySelectorAll(".ko-tray li")[1].classList.add("on");
  });
  popup = fx.page.locator("#kosmore-root");
  await expect(popup.getByLabel("Owned copy")).toHaveAttribute("data-copy-id", COPY_B);
  expect(fx.writeRequests).toBe(0);
});
test("late responses never replace the currently hovered card", async () => {
  fx.holdSlow = true;
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await fx.page.locator(".ko-grid-open").first().hover();
  await expect(fx.page.locator("#kosmore-root")).toBeVisible();
  await fx.page.locator(".ko-grid-open").nth(3).hover();
  await expect(fx.page.locator("#kosmore-root h2")).toHaveText("Andromeda");
  await expect(fx.page.locator("#kosmore-root .subtitle")).toContainText("No. 46");
  await fx.page.waitForTimeout(700);
  await expect(fx.page.locator("#kosmore-root h2")).toHaveText("Andromeda");
});
test("a failed variant stays separate from empty history and does not disable album controls", async () => {
  fx.variantFailure = true;
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await fx.page.locator(".ko-grid-open").first().hover();
  const popup = fx.page.locator("#kosmore-root");
  await expect(popup.locator(".error").filter({ hasText: "Shiny:" })).toBeVisible();
  await expect(popup.getByRole("button", { name: "Space & discovery", exact: true })).toBeEnabled();
  await expect(popup.locator(".stats")).toContainText("Full art");
  expect(fx.writeRequests).toBe(0);
});
test("popup stays inside a narrow viewport and works above an open native dialog", async () => {
  await fx.page.setViewportSize({ width: 650, height: 900 });
  await fx.page.goto(`https://kosmora.io/packs/open?id=${OPENING}&recap=1`);
  await fx.page.evaluate(() => {
    const d = document.createElement("dialog");
    d.className = "ko-viewer-sheet";
    d.innerHTML =
      '<p class="ko-viewer-count">1 OF 6</p>' + document.querySelector(".kc-article")!.outerHTML;
    document.body.append(d);
    d.showModal();
  });
  await fx.page.locator("dialog .kc-article").hover();
  const popup = fx.page.locator("#kosmore-root");
  await expect(popup).toBeVisible();
  await expect(popup.getByRole("button", { name: "Refresh", exact: true })).toHaveCount(0);
  // Async sections resize the popup; allow its ResizeObserver to reposition it.
  await expect
    .poll(async () => {
      const box = await popup.boundingBox();
      return box!.y + box!.height;
    })
    .toBeLessThanOrEqual(900);
  const box = await popup.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(650);
  expect(box!.y + box!.height).toBeLessThanOrEqual(900);
  await fx.page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(fx.page.locator("dialog")).toBeVisible();
  await fx.page.setViewportSize({ width: 1440, height: 1000 });
});
test("pack hotkeys record, cancel, clear and validate like navigation hotkeys", async () => {
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#pack-opening-hotkeys`);
    const pack = options.locator("#pack-opening-hotkeys");
    const behavior = options.locator("#pack-openings");
    const nav = options.locator("#navigation-hotkeys");
    const record = pack.getByRole("button", {
      name: "Set shortcut for Next Card",
      exact: true,
    });
    const hotkeys = options.locator("#hotkeys");
    const toggle = pack.getByRole("switch", {
      name: "Enable pack opening hotkeys",
    });
    await expect(hotkeys.locator(".tab-panels .savebar")).toHaveCount(0);
    await expect(hotkeys.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
    const anyKey = behavior.getByRole("switch", {
      name: "Any key dismisses found pack",
    });
    const autoSkip = behavior.getByRole("switch", {
      name: "Auto-skip on next pack",
    });
    const autoDismiss = behavior.getByRole("switch", {
      name: "Auto-dismiss found pack",
    });
    await expect(toggle).not.toBeChecked();
    await expect(anyKey).toBeChecked();
    await expect(autoSkip).not.toBeChecked();
    await expect(autoDismiss).not.toBeChecked();
    await expect(anyKey).toBeDisabled();
    await toggle.check();
    await record.click();
    await record.press("ArrowRight");
    await options.getByRole("radio", { name: "Navigation" }).click();
    const navSwitch = nav.getByRole("switch", { name: "Enable navigation hotkey" });
    await navSwitch.uncheck();
    await navSwitch.check();
    await expect(navSwitch).toBeChecked();
    await options.getByRole("radio", { name: "Pack Opening" }).click();
    await expect(toggle).toBeChecked();
    await expect(record).toHaveText("Arrow Right");
    await pack.getByRole("button", { name: "Clear shortcut for Next Card" }).click();
    await expect(anyKey).toBeEnabled();
    await anyKey.uncheck();
    await autoSkip.check();
    await autoDismiss.check();
    await expect(anyKey).not.toBeChecked();
    await expect(autoSkip).toBeChecked();
    await expect(autoDismiss).toBeChecked();
    await expect(hotkeys.locator(".settings-status")).toContainText("Saved");
    await expect(behavior.locator(".settings-status")).toContainText("Saved");
    await options.reload();
    await expect(toggle).toBeChecked();
    await expect(anyKey).not.toBeChecked();
    await expect(autoSkip).toBeChecked();
    await expect(autoDismiss).toBeChecked();
    await expect(
      pack.getByRole("button", { name: "Set shortcut for Open 10 at once" }),
    ).toHaveCount(0);
    await expect(
      pack.getByRole("button", {
        name: "Set shortcut for Next Pack/Back to Packs",
        exact: true,
      }),
    ).toHaveText("Not set");
    await expect(record).toHaveText("Not set");
    await record.click();
    await record.press("ArrowRight");
    await expect(record).toHaveText("Arrow Right");
    await pack.getByRole("button", { name: "Clear shortcut for Next Card" }).click();
    await expect(record).toHaveText("Not set");
    await options.getByRole("radio", { name: "Navigation" }).click();
    const home = nav.getByRole("button", {
      name: "Set shortcut for Home",
      exact: true,
    });
    await home.click();
    await home.press("h");
    await options.getByRole("radio", { name: "Pack Opening" }).click();
    await record.click();
    await record.press("h");
    await expect(hotkeys.locator(".settings-status")).toContainText("both use H");
    await record.click();
    await record.press("ArrowRight");
    await expect(hotkeys.locator(".settings-status")).toContainText("Saved");
    await toggle.uncheck();
    await expect(record).toBeDisabled();
    await expect(hotkeys.locator(".settings-status")).toContainText("Saved");
    await options.reload();
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await expect(record).toBeEnabled();
    await expect(record).toHaveText("Arrow Right");
    await pack.getByRole("button", { name: "Clear shortcut for Next Card" }).click();
    await expect(hotkeys.locator(".settings-status")).toContainText("Saved");
    await options.reload();
    await expect(record).toHaveText("Not set");
  } finally {
    await options.close();
  }
});

test("tooltip hotkeys record independently and Escape cancels the recorder", async () => {
  await fx.pulsarSettings({ hotkeys: fx.shortcutBindings({ home: "KeyH" }) });
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#hover-tooltip-hotkeys`);
    const group = options.locator("#hover-tooltip-hotkeys");
    const record = group.getByRole("button", {
      name: "Set shortcut for Close Tooltip",
    });
    const hotkeys = options.locator("#hotkeys");
    await expect(
      group.getByText("Escape always closes the tooltip, even when this shortcut is unset."),
    ).toBeVisible();
    await expect(group.locator(".shortcut-record")).toHaveCount(15);
    await record.click();
    await record.press("Escape");
    await expect(record).toHaveText("Not set");
    await record.click();
    await record.press("h");
    await expect(hotkeys.getByRole("status")).toContainText("both use H");
    await record.click();
    await record.press("x");
    await expect(hotkeys.getByRole("status")).toContainText("Saved");
    await options.reload();
    await expect(record).toHaveText("X");
    await group.getByRole("button", { name: "Clear shortcut for Close Tooltip" }).click();
    await expect(hotkeys.getByRole("status")).toContainText("Saved");
    await options.reload();
    await expect(record).toHaveText("Not set");
    await expect(options.locator('#navigation-hotkeys [data-shortcut="home"]')).toHaveText("H");
  } finally {
    await options.close();
  }
});

test("Hotkeys switches pause live shortcuts and preserve individual settings", async () => {
  await fx.enableTooltipButtons();
  await fx.pulsarSettings({
    packOpeningHotkeysEnabled: true,
    hotkeys: fx.shortcutBindings({ home: "KeyH" }),
    hoverTooltipHotkeys: fx.shortcutBindings({ pin: "KeyP" }),
    pinnedAlbumHotkeys: {
      fixtureplayer: fx.shortcutBindings({ [ALBUM_A]: "KeyA" }),
    },
  });
  const options = await fx.context.newPage();
  try {
    await options.goto(`chrome-extension://${fx.extensionId}/options.html#hotkeys`);
    const hotkeys = options.locator("#hotkeys");
    const hover = options.locator("#hover-tooltip-hotkeys");
    const master = hotkeys.getByRole("switch", { name: "Enable all hotkeys" });
    const tooltipSwitch = hover.getByRole("switch", {
      name: "Enable hover tooltip hotkeys",
    });
    const navigation = options.locator("#navigation-hotkeys");
    const anyKey = options
      .locator("#pack-openings")
      .getByRole("switch", { name: "Any key dismisses found pack" });
    await expect(
      navigation.getByRole("heading", { name: "Navigation", exact: true }),
    ).toBeVisible();
    const subtitle = hotkeys.locator(".hotkeys-subtitle");
    await expect(subtitle).toHaveCount(1);
    await expect(
      hotkeys.locator(".settings-subgroup .sub:not(:empty):not(.hotkey-help)"),
    ).toHaveCount(0);
    const subtitleBox = (await subtitle.boundingBox())!;
    const navigationBox = (await navigation.boundingBox())!;
    expect(navigationBox.y - (subtitleBox.y + subtitleBox.height)).toBeGreaterThanOrEqual(12);
    const navigationTab = hotkeys.getByRole("radio", { name: "Navigation" });
    await navigationTab.press("End");
    await expect(hover).toBeVisible();
    await expect(navigation).toBeHidden();
    await tooltipSwitch.uncheck();
    await expect(hotkeys.getByRole("status")).toContainText("Saved.");
    await expect(hover.getByRole("button", { name: "Set shortcut for Pin/Unpin" })).toBeDisabled();
    await master.uncheck();
    await expect(hotkeys.getByRole("status")).toContainText("Saved.");
    await expect(tooltipSwitch).toBeDisabled();
    await navigationTab.click();
    await expect(navigation.getByRole("switch")).toBeDisabled();
    await expect(anyKey).toBeDisabled();
    await expect(options.getByRole("switch", { name: "Auto-skip on next pack" })).toBeEnabled();

    const collection = "https://kosmora.io/collection";
    const popup = fx.page.locator("#kosmore-root");
    const openCard = async () => {
      await fx.page.bringToFront();
      await fx.page.goto(collection);
      await fx.tooltipButton().click();
      const copy = popup.getByLabel("Owned copy");
      await fx.chooseCopy(popup, COPY_A);
      await copy.blur();
    };
    await openCard();
    await fx.page.keyboard.press("p");
    await fx.page.keyboard.press("a");
    await fx.page.keyboard.press("h");
    await expect(popup).not.toHaveAttribute("data-pinned", "");
    await expect(fx.page).toHaveURL(collection);
    expect(fx.writeRequests).toBe(0);
    await fx.page.keyboard.press("Escape");
    await expect(popup).toHaveCount(0);

    const openingUrl = `https://kosmora.io/packs/open?id=${OPENING}&packHotkeys=1`;
    await fx.page.goto(openingUrl);
    await fx.page.keyboard.press("ArrowRight");
    await fx.page.keyboard.press("ArrowRight");
    await expect(fx.page.locator(".ko-beat-shown")).toBeVisible();
    await fx.page.keyboard.press("ArrowRight");
    const prompt = fx.page.locator(".ko-drop");
    await expect(prompt).toBeVisible();
    await fx.page.keyboard.press("d");
    await expect(fx.page.locator("body")).not.toHaveAttribute("data-dismiss", "1");

    await options.bringToFront();
    await master.check();
    await expect(hotkeys.getByRole("status")).toContainText("Saved.");
    await expect(navigation.getByRole("switch")).toBeChecked();
    await hotkeys.getByRole("radio", { name: "Hover Tooltip" }).click();
    await expect(tooltipSwitch).not.toBeChecked();
    await expect(anyKey).toBeEnabled();
    await fx.page.bringToFront();
    await fx.page.keyboard.press("d");
    await expect(fx.page.locator("body")).toHaveAttribute("data-dismiss", "1");

    await openCard();
    await fx.page.keyboard.press("p");
    await expect(popup).not.toHaveAttribute("data-pinned", "");
    await fx.page.keyboard.press("a");
    await expect(
      popup.getByRole("button", { name: /Space & discovery.*Already added/ }),
    ).toBeDisabled();
    expect(fx.writeRequests).toBe(1);
    await fx.page.keyboard.press("h");
    await expect(fx.page).toHaveURL("https://kosmora.io/home");

    await options.bringToFront();
    await tooltipSwitch.check();
    await expect(hotkeys.getByRole("status")).toContainText("Saved.");
    await openCard();
    await fx.page.keyboard.press("p");
    await expect(popup).toHaveAttribute("data-pinned", "");
  } finally {
    await options.close();
  }
});
