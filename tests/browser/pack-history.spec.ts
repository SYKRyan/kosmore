import { test, expect } from "@playwright/test";
import { OPENING, opening, COPY_A, COPY_B, card } from "../fixtures/data";
import { layout } from "../../src/shared/card-layout";
import { useExtensionFixture } from "./extension-fixture";

const fx = useExtensionFixture();
const base = "https://kosmora.io/packs/open?";
const summary = "[data-kosmore-pack-summary-status]";
const panel = "[data-kosmore-history]";
const launch = "[data-kosmore-history-launch]";
const rows = "[data-kosmore-history-row]";
const batchPath = "/api/talents3/powers/batch-open";
const singlePath = "/api/openings/" + OPENING + "/open";

test.beforeEach(async () => {
  await fx.page.setViewportSize({ width: 1280, height: 800 });
});

function pack(n: number) {
  const id = String(n).padStart(8, "0") + OPENING.slice(8);
  return {
    ok: true,
    opening: {
      id,
      cards: opening.cards.map((c, i) => ({
        ...c,
        serial: n * 10 + i,
        instanceId: id.slice(0, 8) + c.instanceId.slice(8),
        card: { ...c.card, name: "Lights " + n },
      })),
    },
  };
}
async function post(path: string, body: unknown) {
  await fx.page.route("https://kosmora.io" + path, (route) => route.fulfill({ json: body }), {
    times: 1,
  });
  await fx.page.evaluate(async (url) => {
    await fetch(url, { method: "POST" });
  }, path);
}
async function navigate(query: string) {
  await fx.page.goto(base + query);
  await expect(fx.page.locator(launch)).toBeVisible();
}

test("history and market use independent cached highlights without badge or discovery requests", async () => {
  const page = fx.page;
  const policy = (id: string, defaultColor: string, source: string) => ({
    id,
    name: id,
    isDefault: id === "history",
    defaultColor,
    rules: [{ id, name: id, enabled: true, expression: { version: 1, source } }],
  });
  await fx.pulsarSettings({
    cardOverlaysEnabled: true,
    showCustomHighlights: true,
    overlayLayout: layout(),
    showRemainingPackCount: false,
    enabled: false,
    salesOverlaysEnabled: false,
    marketHighlightPolicy: "market",
    highlightPolicies: [
      policy("history", "#33CC88", "return Card.IsMine;"),
      policy("market", "#AA66FF", "return Card.IsMine && IsNull(Card.LowestListed);"),
    ],
  });
  await navigate("id=" + OPENING + "&recap=1");
  await post(singlePath, opening);
  await page.locator(launch).click();
  await expect(page.locator(rows)).toHaveCount(2);
  await page.keyboard.press("Escape");
  const tile = (id: string, yours: string) => `<li class="mk-pr-tile"><div class="kc-wrap">
    <a class="kc-link" href="/market/${id}"><div class="kc kc-rare">
      <span class="kc-name">Northern Lights</span><span data-testid="card-corner">No. 42</span>
    </div></a><div class="kc-under"><span class="label">${yours}</span></div></div></li>`;
  await page.route("https://kosmora.io/market", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<style>.kc-link{display:block;margin:20px;width:140px}</style><ul>${tile(COPY_A, "Yours")}${tile(COPY_B, "")}</ul>`,
    }),
  );
  await page.goto("https://kosmora.io/market");
  await page.evaluate(() =>
    document.body.insertAdjacentHTML("afterbegin", '<nav><a href="/invite">Invite</a></nav>'),
  );
  await page.locator("[data-kosmore-history-nav]").click();
  const thumbs = page.locator(rows + " .kmh-thumb");
  await expect(thumbs).toHaveCount(2);
  await page.route("**/api/collection/42", (route) => route.fulfill({ json: card() }), {
    times: 1,
  });
  await fx.loadGameCopies();
  const glow = "data-kosmore-custom-highlight";
  const links = page.locator(".mk-pr-tile .kc-link");
  await expect(page.locator("[" + glow + "]")).toHaveCount(0);
  const requests: string[] = [];
  const log = (request: import("@playwright/test").Request) => {
    if (["fetch", "xhr"].includes(request.resourceType())) requests.push(request.url());
  };
  fx.context.on("request", log);
  try {
    await fx.pulsarSettings({ marketShowHighlights: true, packHistoryShowHighlights: true });
    await expect(links.first()).toHaveAttribute(glow, "#AA66FF");
    await expect(links.last()).not.toHaveAttribute(glow);
    await expect(thumbs.first()).toHaveAttribute(glow, "#33CC88");
    await expect(thumbs.last()).not.toHaveAttribute(glow);
    for (const width of [1280, 360]) {
      await page.setViewportSize({ width, height: 720 });
      await expect(thumbs.first()).toHaveCSS("outline-color", "rgb(51, 204, 136)");
      await expect(thumbs.first()).toBeInViewport();
      await page
        .locator(panel)
        .screenshot({ path: `test-results/screenshots/history-highlights-${width}.png` });
    }
    await page.locator(".mk-pr-tile .label").evaluateAll((labels) => {
      labels[0].textContent = "";
      labels[1].textContent = "Yours";
    });
    await expect(links.last()).toHaveAttribute(glow, "#AA66FF");
    await expect(links.first()).not.toHaveAttribute(glow);
    await expect(links.last()).toHaveCSS("outline-color", "rgb(170, 102, 255)");
    await fx.pulsarSettings({ marketShowHighlights: false });
    await expect(links.last()).not.toHaveAttribute(glow);
    await expect(thumbs.first()).toHaveAttribute(glow, "#33CC88");
    await fx.pulsarSettings({ packHistoryShowHighlights: false, marketShowHighlights: true });
    await expect(thumbs.first()).not.toHaveAttribute(glow);
    await expect(links.last()).toHaveAttribute(glow, "#AA66FF");
    // A native observation of changed inventory must repaint the open panel.
    fx.context.off("request", log);
    await fx.pulsarSettings({ packHistoryShowHighlights: true });
    await expect(thumbs.first()).toHaveAttribute(glow, "#33CC88");
    await page.route(
      "**/api/collection/42",
      (route) =>
        route.fulfill({
          json: { ...card(), copies: [{ ...card().copies[0], id: COPY_B }] },
        }),
      { times: 1 },
    );
    await page.evaluate(async () => {
      await (await fetch("/api/collection/42")).json();
    });
    await expect(thumbs.last()).toHaveAttribute(glow, "#33CC88");
    await expect(thumbs.first()).not.toHaveAttribute(glow);
    await fx.pulsarSettings({ showCustomHighlights: false });
    await expect(page.locator("[" + glow + "]")).toHaveCount(0);
    expect(requests).toEqual([]);
  } finally {
    fx.context.off("request", log);
    await page.unroute("https://kosmora.io/market");
  }
});

test("toggling History over Collection leaves stale badge reads and grid prefetch alone", async () => {
  const page = fx.page;
  await navigate("id=" + OPENING + "&recap=1");
  await post(singlePath, opening);
  await page.locator(launch).click();
  await expect(page.locator(rows)).toHaveCount(2);
  await fx.marketData(true, { stale: true });
  await fx.pulsarSettings({
    enabled: false,
    cardOverlaysEnabled: true,
    showCustomHighlights: true,
    overlayLayout: layout([], [], [], ["quest"]),
    highlightPolicies: [
      {
        id: "rare",
        name: "Rare",
        isDefault: true,
        defaultColor: "#2277FF",
        rules: [
          {
            id: "rare",
            name: "Rare",
            enabled: true,
            expression: { version: 1, source: "return Card.IsRare;" },
          },
        ],
      },
    ],
  });
  await page.goto("https://kosmora.io/collection");
  await page.evaluate(() =>
    document.body.insertAdjacentHTML("afterbegin", '<nav><a href="/invite">Invite</a></nav>'),
  );
  await page.locator("[data-kosmore-history-nav]").click();
  const badges = page.locator(rows + " [data-kosmore-card-overlays] .quest");
  await expect(badges).toHaveCount(2);
  const reads = await fx.worker.evaluateHandle(() => {
    const operations: string[] = [];
    const listen = (message: { op: string }) => {
      if (/^services(Read|Prefetch|Collection|Observe)/.test(message.op))
        operations.push(message.op);
    };
    chrome.runtime.onMessage.addListener(listen);
    return () => {
      chrome.runtime.onMessage.removeListener(listen);
      return operations;
    };
  });
  try {
    const glow = page.locator("[data-kosmore-custom-highlight]");
    await fx.pulsarSettings({ packHistoryShowHighlights: true });
    await expect(glow).toHaveCount(2);
    await expect(page.locator(".kmh-thumb[data-kosmore-custom-highlight]")).toHaveCount(2);
    await fx.pulsarSettings({ packHistoryShowHighlights: false });
    await expect(glow).toHaveCount(0);
    await expect(badges).toHaveCount(2);
  } finally {
    expect(await reads.evaluate((stop) => stop())).toEqual([]);
  }
});

test("one action per POST, hidden until recap, duplicate copies remain inspectable and the summary bypasses both switches", async () => {
  const page = fx.page;
  await navigate("id=" + OPENING);
  await post(singlePath, opening);
  await page.locator(launch).click();
  await expect(page.locator(panel)).toContainText("No completed openings");
  await page.keyboard.press("Escape");
  await expect(page.locator(panel)).toHaveCount(0);
  await navigate("resume=" + OPENING + "&recap=1");
  await page.locator(summary + " .kosmore-star").click();
  await expect(page.locator(rows)).toHaveCount(2);
  await expect(page.locator(rows).first()).toContainText("Northern Lights");
  await expect(page.locator(rows + " img").first()).toHaveAttribute(
    "src",
    "/media/cards/42/fixture/card.webp",
  );
  await page.locator(rows).first().hover();
  await expect(page.locator("#kosmore-root")).toBeVisible();
  await page.mouse.move(2, 2);
  await page.reload();
  await expect(page.locator(summary)).toBeVisible();
  await post(singlePath, opening);
  await page.locator(summary + " .kosmore-label").click();
  await expect(page.locator(".kmh-count")).toHaveText("1 / 1");
  await fx.pulsarSettings({
    packHistoryEnabled: false,
    showPackHistoryButton: false,
    useOverlayButtonInsteadOfHover: true,
  });
  await expect(page.locator(panel)).toHaveCount(0);
  await expect(page.locator(launch)).toHaveCount(0);
  await page.locator(summary).getByText("KosMore", { exact: true }).click();
  await expect(page.locator(rows)).toHaveCount(2);
  const touch = page
    .locator(rows)
    .last()
    .getByRole("button", { name: /Open card tooltip/ });
  await expect(touch).toBeVisible();
  await page.locator(rows).last().hover();
  await expect(page.locator("#kosmore-root")).toBeHidden();
  await touch.click();
  await expect(page.locator("#kosmore-root")).toBeVisible();
  await expect(page.locator(panel)).toBeVisible();
});

test("Pack History anchors tooltip buttons to the thumbnail as rows grow and scroll", async () => {
  const page = fx.page;
  await navigate("id=" + OPENING + "&recap=1");
  await fx.pulsarSettings({ useOverlayButtonInsteadOfHover: true });
  await post(singlePath, opening);
  await page.locator(launch).click();
  const row = page.locator(rows).last();
  const button = row.getByRole("button", { name: /Open card tooltip/ });
  await expect(button).toBeVisible();
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 720 });
    if (width === 360) {
      await page.addStyleTag({ content: ".kmh-row {min-height: 270px}" });
      await row.locator(".kmh-thumb > img").evaluate((img) => img.remove());
      await row.scrollIntoViewIfNeeded();
    }
    const thumb = (await row.locator(".kmh-thumb").boundingBox())!;
    const target = (await button.boundingBox())!;
    expect(target.x).toBeCloseTo(thumb.x - 14, 0);
    expect(target.y + target.height).toBeCloseTo(thumb.y + thumb.height + 14, 0);
    await expect(button).toBeInViewport({ ratio: 1 });
    await expect(button.locator("img")).toBeVisible();
    await page
      .locator(panel)
      .screenshot({ path: `test-results/screenshots/history-button-${width}.png` });
  }
  await button.click();
  await expect(page.locator("#kosmore-root")).toBeVisible();
});

test("Pack History shows rarity and finish icons and only badges the first copy", async () => {
  const page = fx.page;
  const name = "Sea of Tranquility and the very long title of a rare lunar landscape";
  await navigate("id=" + OPENING + "&recap=1");
  await post(singlePath, {
    ...opening,
    cards: [
      { ...opening.cards[0], serial: 1, card: { name } },
      {
        ...opening.cards[1],
        serial: 12,
        rarity: "Common",
        veil: true,
        card: { name: "Nine Inches" },
      },
      {
        ...opening.cards[0],
        slot: 2,
        instanceId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        rarity: "Mythic",
        veil: true,
        card: { name: "Oppenheimer", fullArt: true },
      },
    ],
  });
  await page.locator(launch).click();
  const items = page.locator(rows);
  await expect(items).toHaveCount(3);
  await expect(items.locator(".kmh-name")).toHaveText([name + "#1", "Nine Inches", "Oppenheimer"]);
  for (const [index, rarity, finish, color] of [
    [0, "Rare", "Standard", "rgb(214, 204, 232)"],
    [1, "Common", "Shiny", "rgb(66, 239, 220)"],
    [2, "Mythic", "Full Art", "rgb(241, 198, 107)"],
  ] as const) {
    const item = items.nth(index);
    const labels = item.locator(".kmh-icons > span");
    await expect(labels).toHaveText([rarity, finish]);
    await expect(labels.first().locator(".rarity-symbol")).toBeVisible();
    await expect(labels.last().locator("svg")).toHaveCSS("color", color);
  }
  const badge = items.locator(".number-one");
  await expect(badge).toHaveCSS("background-color", "rgb(245, 205, 104)");
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 720 });
    await expect(badge).toBeInViewport();
    const title = (await items.first().locator(".kmh-name strong").boundingBox())!;
    const rect = (await badge.boundingBox())!;
    expect(rect.x - title.x - title.width).toBeCloseTo(6, 0);
    expect(rect.y + rect.height / 2).toBeCloseTo(title.y + title.height / 2, 0);
    for (const pair of await items.locator(".kmh-icons").all()) {
      const labels = pair.locator(":scope > span");
      const rarity = (await labels.first().boundingBox())!;
      const finish = (await labels.last().boundingBox())!;
      expect(finish.y).toBeCloseTo(rarity.y, 0);
      expect(finish.x).toBeGreaterThan(rarity.x + rarity.width);
    }
  }
});

test("batches, navigation, replay, mobile and menu-only mode", async () => {
  const page = fx.page;
  const one = pack(1),
    two = pack(2);
  const ids = one.opening.id + "," + two.opening.id;
  await navigate("id=" + OPENING + "&recap=1");
  await post(singlePath, opening);
  await page.locator(launch).click();
  await expect(page.locator(rows)).toHaveCount(2);
  await post(batchPath, { packs: [one, { ok: false }, two] });
  await expect(page.locator(".kmh-count")).toHaveText("1 / 1");
  await page.evaluate((batch) => {
    history.pushState({}, "", "/packs/open?batch=" + batch);
    document.querySelector(".ko-summary")!.setAttribute("aria-label", "batch");
  }, ids);
  await expect(page.locator(".kmh-count")).toHaveText("1 / 2");
  await expect(page.locator(rows)).toHaveCount(4);
  await expect(page.locator(rows).first().locator(".kmh-name")).toHaveText("Lights 1");
  await page.getByRole("button", { name: "Older opening" }).click();
  await expect(page.locator(".kmh-count")).toHaveText("2 / 2");
  await expect(page.locator(rows)).toHaveCount(2);
  await page.getByRole("button", { name: "Newer opening" }).click();
  await expect(page.locator(rows)).toHaveCount(4);
  await page.mouse.click(1, 1);
  await expect(page.locator(panel)).toHaveCount(0);
  await fx.pulsarSettings({ showPackHistoryButton: false });
  await expect(page.locator(launch)).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(base + "batch=" + ids + "&replay=1&recap=1");
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "afterbegin",
      '<nav class="nv-more"><a href="/invite">Invite friends</a></nav>',
    );
  });
  const trigger = page.getByRole("button", { name: "KosMore menu" });
  await expect(page.locator("[data-kosmore-history-nav]")).toHaveCount(0);
  await trigger.click();
  const mobile = page.getByRole("dialog", { name: "KosMore menu" });
  await expect(mobile.locator("footer:last-child button")).toHaveText(/KosMore Settings/);
  await mobile.getByRole("button", { name: "Pack History" }).click();
  await expect(mobile).toBeHidden();
  await expect(page.locator(".kmh-count")).toHaveText("1 / 2");
  await expect(page.locator(rows)).toHaveCount(4);
  const box = await page.locator(panel).boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  await page.keyboard.press("Escape");
  await expect(page.locator(launch)).toHaveCount(0);
  await fx.pulsarSettings({ packHistoryEnabled: false });
  await trigger.click();
  await expect(mobile.getByRole("button", { name: "Pack History" })).toHaveCount(0);
  await expect(mobile.locator("footer:last-child button")).toBeVisible();
  await page.keyboard.press("Escape");
  await fx.pulsarSettings({ packHistoryEnabled: true });
  await page.setViewportSize({ width: 1100, height: 700 });
  await expect(page.locator("[data-kosmore-history-nav] + a[href='/invite']")).toHaveCount(1);
  await expect(trigger).toHaveCount(0);
  await page.locator("[data-kosmore-history-nav]").click();
  await expect(page.locator(".kmh-count")).toHaveText("1 / 2");
});

test("mobile Pack History dismisses the native More dialog and returns to Families", async () => {
  const page = fx.page;
  await page.setViewportSize({ width: 390, height: 780 });
  await navigate("id=" + OPENING + "&recap=1");
  await post(singlePath, opening);
  await page.locator(launch).click();
  await expect(page.locator(".kmh-count")).toHaveText("1 / 1");
  const next = pack(2);
  await navigate("batch=" + next.opening.id + "&recap=1");
  await post(batchPath, { packs: [next] });
  await page.locator(launch).click();
  await expect(page.locator(".kmh-count")).toHaveText("1 / 2");
  await page.goto("https://kosmora.io/families");
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "afterbegin",
      `<button id="more">More</button>
       <dialog class="dialog nv-more-sheet" aria-label="More">
         <nav class="nv-more" style="display:grid;width:280px">
           <a data-testid="nav-account" href="/u/fixture" style="height:64px">Your profile</a>
           <a href="/invite">Invite friends</a>
         </nav>
       </dialog>`,
    );
    const sheet = document.querySelector<HTMLDialogElement>(".nv-more-sheet")!;
    document.getElementById("more")!.onclick = () => {
      document.body.style.overflow = "hidden";
      sheet.showModal();
    };
    // Kosmora handles cancellation and closes the sheet when its state updates.
    sheet.oncancel = (event) => {
      event.preventDefault();
      requestAnimationFrame(() => {
        document.body.style.overflow = "";
        sheet.close();
      });
    };
  });
  const more = page.getByRole("button", { name: "More", exact: true });
  const sheet = page.locator(".nv-more-sheet");
  await more.click();
  await sheet.getByRole("button", { name: "KosMore menu" }).click();
  await sheet.getByRole("button", { name: "Pack History" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator(panel)).toBeVisible();
  await page.getByRole("button", { name: "Older opening" }).click();
  await expect(page.locator(".kmh-count")).toHaveText("2 / 2");
  await page.getByRole("button", { name: "Close Pack History" }).click();
  await expect(page.locator(panel)).toHaveCount(0);
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL("https://kosmora.io/families");
  await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
  await more.click();
  await expect(sheet.getByRole("link", { name: "Your profile" })).toBeVisible();
});

test("scrolling Pack History keeps the tooltip beside the list and follows the hovered row", async () => {
  const page = fx.page;
  await page.setViewportSize({ width: 1350, height: 1300 });
  await fx.pulsarSettings({
    popupWidth: 340,
    popupHeight: 640,
    packHistoryHotkeys: fx.shortcutBindings({ lastCard: "End" }),
  });
  const packs = Array.from({ length: 10 }, (_, i) => pack(i + 1));
  await navigate("recap=1&batch=" + packs.map((p) => p.opening.id).join(","));
  await post(batchPath, { packs });
  await page.locator(launch).click();
  const list = page.locator(".kmh-list");
  const popup = page.locator("#kosmore-root");
  await page.locator(rows).first().hover();
  await expect(popup).toHaveAttribute("aria-label", "KosMore · Lights 1");
  const position = () => popup.evaluate((el: HTMLElement) => [el.offsetLeft, el.offsetTop]);
  const before = await position();
  expect(before[1]).toBeGreaterThan(500);
  await page.mouse.wheel(0, 1200);
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(900);
  const hovered = page.locator(rows + ":hover strong");
  await expect(hovered).toHaveCount(1);
  await expect(popup).toHaveAttribute("aria-label", "KosMore · " + (await hovered.innerText()));
  expect(await position()).toEqual(before);
  await page.mouse.wheel(0, -1200);
  await expect(popup).toHaveAttribute("aria-label", "KosMore · Lights 1");
  expect(await position()).toEqual(before);
  await page.keyboard.press("End");
  await expect(page.locator(rows).last()).toBeFocused();
  await expect(page.locator(rows).last()).toBeInViewport();
  await expect(popup).toHaveAttribute("aria-label", "KosMore · Lights 10");
  expect(await position()).toEqual(before);
});

test("the newest completed action is selected on reopen and after another opening", async () => {
  const page = fx.page;
  await navigate("id=" + OPENING + "&recap=1");
  await post(singlePath, opening);
  await page.locator(launch).click();
  await expect(page.locator(".kmh-count")).toHaveText("1 / 1");
  for (const n of [2, 3]) {
    const next = pack(n);
    await post(batchPath, { packs: [next] });
    await page.evaluate((id) => {
      history.pushState({}, "", "/packs/open?recap=1&batch=" + id);
      document.querySelector(".ko-summary")!.setAttribute("aria-label", id);
    }, next.opening.id);
    await expect(page.locator(".kmh-count")).toHaveText("1 / " + n);
    await expect(page.locator(rows).first()).toContainText("Lights " + n);
    await page.getByRole("button", { name: "Older opening" }).click();
    await expect(page.locator(".kmh-count")).toHaveText("2 / " + n);
  }
  await page.getByRole("button", { name: "Close Pack History" }).click();
  await page.locator(launch).click();
  await expect(page.locator(".kmh-count")).toHaveText("1 / 3");
  await expect(page.locator(rows).first()).toContainText("Lights 3");
});

test("a held pack keeps the whole Spree hidden until its real summary, even after replay", async () => {
  const page = fx.page;
  const packs = Array.from({ length: 10 }, (_, i) => pack(i + 1));
  const ids = packs.map((p) => p.opening.id).join(",");
  const held = packs[9].opening.id;
  await page.setViewportSize({ width: 390, height: 780 });
  await navigate("batch=" + ids);
  await expect(page.locator(launch + " span")).toBeHidden();
  await post(batchPath, { packs });
  for (const query of [
    "batch=" + ids,
    "batch=" + ids + "&held=" + held + "&recap=1",
    "id=" + held + "&replay=1&recap=1",
  ]) {
    if (query.includes("recap")) await navigate(query);
    await page.locator(launch).click();
    await expect(page.locator(panel)).toContainText("No completed openings");
    await page.keyboard.press("Escape");
  }
  await navigate("resume=" + held + "&recap=1");
  await page.locator(launch).click();
  await expect(page.locator(".kmh-count")).toHaveText("1 / 1");
  await expect(page.locator(".kmh-meta")).toContainText("Pack Spree · 10 packs");
  await expect(page.locator(rows)).toHaveCount(20);
  await page.locator(rows).last().scrollIntoViewIfNeeded();
  await expect(page.locator(rows).last()).toBeInViewport();
  await expect(page.locator(rows).first()).not.toBeInViewport();
});

test("history rows share all configured prices, menus and live layout changes", async () => {
  await fx.page.setViewportSize({ width: 390, height: 780 });
  await fx.marketData(true, { last: () => "99000000" });
  const layout = {
    version: 1,
    corners: {
      topLeft: ["forSale"],
      topRight: ["lowestListed", "bidCount"],
      bottomLeft: ["lastSale"],
      bottomRight: ["median"],
    },
  };
  await fx.pulsarSettings({
    overlayLayout: layout,
    overlayClickMode: "contextual",
    packHistoryHotkeys: fx.shortcutBindings({ firstCard: "Home" }),
  });
  const page = fx.page;
  await navigate("id=" + OPENING + "&recap=1");
  await post(singlePath, opening);
  await page.locator(launch).click();
  const row = page.locator(rows).first();
  for (const kind of ["lastSale", "median", "lowestListed"]) {
    const badge = row.locator('[data-badge="' + kind + '"]');
    await expect(badge).toBeVisible();
    const bounds = await row.boundingBox(),
      hit = await badge.boundingBox();
    expect(hit!.y).toBeGreaterThanOrEqual(bounds!.y);
    expect(hit!.y + hit!.height).toBeLessThanOrEqual(bounds!.y + bounds!.height + 1);
  }
  await expect(page.locator("#kosmore-root")).toBeHidden();
  await row.locator('[data-badge="median"]').click();
  const menu = page.locator("[data-kosmore-card-actions]");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("dialog")).toHaveCSS("position", "fixed");
  await expect(menu.getByText("Daily median")).toBeVisible();
  await expect(menu.locator("h3")).toHaveText("Median");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(page.locator(panel)).toBeVisible();
  await page.keyboard.press("Home");
  await expect(row).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(row.locator("[data-badge]:focus")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await fx.pulsarSettings({ cardOverlaysEnabled: false });
  await expect(row.locator("[data-badge]")).toHaveCount(0);
  expect(fx.writeRequests).toBe(0);
});

test("the native sidebar keeps Pack History above the referral row across rerenders", async () => {
  const page = fx.page;
  await page.goto("https://kosmora.io/collection");
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "afterbegin",
      `<aside class="rail"><nav class="nr" data-testid="rail-v2">
        <div class="nr-run" role="group" aria-labelledby="nr-you">
          <p id="nr-you" class="nr-title">You</p>
          <a class="nr-link nr-inv is-waiting" data-testid="invite-rail" href="/refer">
            <span class="nr-icon"></span><span class="nr-label ui-line">Invite friends</span>
            <span class="nr-inv-frac">0/1</span>
          </a>
          <a class="nr-link" href="/style"><span class="nr-label ui-line">Style</span></a>
        </div>
      </nav></aside>`,
    );
  });
  const group = page.getByTestId("rail-v2").locator(".nr-run");
  const history = group.getByRole("link", { name: "Pack History", exact: true });
  const invite = page.getByTestId("invite-rail");
  await expect(history).toBeVisible();
  await expect(history).toHaveClass("nr-link");
  await expect(history.locator(".nr-icon > svg")).toBeVisible();
  await expect(history.locator(".nr-label.ui-line")).toHaveText("Pack History");
  await expect(group.locator("#nr-you + [data-kosmore-history-nav] + .nr-inv")).toHaveCount(1);
  await history.click();
  await expect(page.locator(panel)).toBeVisible();
  await expect(page).toHaveURL("https://kosmora.io/collection");
  await page.keyboard.press("Escape");
  const markup = await invite.evaluate((link) => {
    link.remove();
    return link.outerHTML;
  });
  await expect(group.locator('#nr-you + [data-kosmore-history-nav] + [href="/style"]')).toHaveCount(
    1,
  );
  await group
    .locator("#nr-you")
    .evaluate((title, html) => title.insertAdjacentHTML("afterend", html), markup);
  await expect(group.locator("#nr-you + [data-kosmore-history-nav] + .nr-inv")).toHaveCount(1);
  await expect(history).toHaveCount(1);
  await expect(invite).toContainText("0/1");
});

test("Pack History checkboxes persist and the summary stays accessible when recording is off", async () => {
  const page = fx.page;
  await navigate("id=" + OPENING + "&recap=1");
  await page.evaluate(() =>
    document.body.insertAdjacentHTML(
      "afterbegin",
      '<aside class="rail"><a class="nr-link" href="/refer">Invite friends</a></aside>',
    ),
  );
  const link = page.locator("[data-kosmore-history-nav]");
  await expect(link).toBeVisible();
  const options = await fx.context.newPage();
  try {
    await options.goto("chrome-extension://" + fx.extensionId + "/options.html#pack-openings");
    const master = options.getByRole("switch", { name: "Enable Pack History", exact: true }),
      display = options.getByRole("checkbox", { name: "Show during pack openings", exact: true });
    await expect(master).toBeChecked();
    await expect(display).toBeChecked();
    await display.uncheck();
    await expect(page.locator(launch)).toHaveCount(0);
    await expect(link).toBeVisible();
    await master.uncheck();
    await expect(link).toHaveCount(0);
    await options.reload();
    await expect(master).not.toBeChecked();
    await expect(display).toBeDisabled();
    await page.bringToFront();
    await post(singlePath, opening);
    await page.locator(summary + " .kosmore-star").click();
    await expect(page.locator(panel)).toContainText("No saved openings");
    await page.keyboard.press("Escape");
    await options.bringToFront();
    await master.check();
    await expect(display).not.toBeChecked();
    await expect(link).toBeVisible();
    await display.check();
    await expect(page.locator(launch)).toBeVisible();
  } finally {
    await options.close();
  }
});

test("Pack History shortcuts record, reject conflicts, pause while typing and work outside packs", async () => {
  const page = fx.page;
  await fx.pulsarSettings({ hotkeys: fx.shortcutBindings({ home: "KeyH" }) });
  await page.goto("https://kosmora.io/collection");
  const options = await fx.context.newPage();
  try {
    await options.goto(
      "chrome-extension://" + fx.extensionId + "/options.html#pack-history-hotkeys",
    );
    const group = options.locator("#pack-history-hotkeys");
    const record = group.getByRole("button", { name: "Set shortcut for Show/Hide Pack History" });
    const status = options.locator("#hotkeys").getByRole("status");
    await expect(record).toHaveText("Not set");
    await record.click();
    await record.press("h");
    await expect(status).toContainText("both use H");
    await record.click();
    await record.press("j");
    await expect(status).toContainText("Saved");
    await options.reload();
    await expect(record).toHaveText("J");
    await page.bringToFront();
    await page.evaluate(() =>
      document.body.appendChild(document.createElement("textarea")).focus(),
    );
    await page.keyboard.press("j");
    await expect(page.locator(panel)).toHaveCount(0);
    await page.locator("textarea:focus").blur();
    await page.keyboard.press("j");
    await expect(page.locator(panel)).toBeVisible();
    await page.keyboard.press("j");
    await expect(page.locator(panel)).toHaveCount(0);
    await options.bringToFront();
    await group.getByRole("switch", { name: "Enable pack history hotkeys" }).uncheck();
    await expect(status).toContainText("Saved");
    await expect(record).toBeDisabled();
    await page.bringToFront();
    await page.keyboard.press("j");
    await expect(page.locator(panel)).toHaveCount(0);
  } finally {
    await options.close();
  }
});

test("Pack History keys navigate openings, focus each copy and inspect cards in button mode", async () => {
  const page = fx.page;
  await fx.pulsarSettings({
    useOverlayButtonInsteadOfHover: true,
    packHistoryHotkeys: fx.shortcutBindings({
      toggle: "KeyJ",
      closeHistory: "KeyX",
      older: "ArrowRight",
      newer: "ArrowLeft",
      newest: "KeyN",
      oldest: "KeyO",
      firstCard: "Home",
      lastCard: "End",
      previousCard: "ArrowUp",
      nextCard: "ArrowDown",
      inspect: "KeyI",
    }),
  });
  await navigate("id=" + OPENING + "&recap=1");
  await post(singlePath, opening);
  await page.keyboard.press("j");
  await expect(page.locator(".kmh-count")).toHaveText("1 / 1");
  const packs = Array.from({ length: 10 }, (_, i) => pack(i + 1));
  await post(batchPath, { packs });
  await page.evaluate(
    (ids) => {
      history.pushState({}, "", "/packs/open?recap=1&batch=" + ids);
      document.querySelector(".ko-summary")!.setAttribute("aria-label", ids);
    },
    packs.map((p) => p.opening.id).join(","),
  );
  const count = page.locator(".kmh-count");
  await expect(count).toHaveText("1 / 2");
  for (const [key, value] of [
    ["ArrowRight", "2 / 2"],
    ["ArrowLeft", "1 / 2"],
    ["o", "2 / 2"],
    ["n", "1 / 2"],
  ]) {
    await page.keyboard.press(key);
    await expect(count).toHaveText(value);
  }
  const popup = page.locator("#kosmore-root");
  for (const [key, index] of [
    ["Home", 0],
    ["ArrowDown", 1],
    ["End", 19],
    ["ArrowUp", 18],
  ] as const) {
    await page.keyboard.press(key);
    await expect(page.locator(rows).nth(index)).toBeFocused();
    await expect(page.locator(rows).nth(index)).toBeInViewport();
    await expect(popup).toHaveAttribute(
      "aria-label",
      "KosMore · Lights " + (Math.floor(index / 2) + 1),
    );
  }
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(page.locator(panel)).toBeVisible();
  await page.keyboard.press("i");
  await expect(popup).toHaveAttribute("aria-label", "KosMore · Lights 10");
  await page.keyboard.press("ArrowRight");
  await expect(count).toHaveText("2 / 2");
  await expect(popup).toHaveCount(0);
  await page.keyboard.press("x");
  await expect(page.locator(panel)).toHaveCount(0);
  await fx.pulsarSettings({ hotkeysEnabled: false });
  await page.keyboard.press("j");
  await expect(page.locator(panel)).toHaveCount(0);
});

test("dragging the top edge saves height, stays on screen and supports keyboard resizing", async () => {
  const page = fx.page;
  await fx.pulsarSettings({
    packHistoryHotkeys: fx.shortcutBindings({
      taller: "KeyT",
      shorter: "KeyS",
      resetHeight: "KeyR",
    }),
  });
  await navigate("id=" + OPENING + "&recap=1");
  await post(singlePath, opening);
  await page.locator(launch).click();
  await expect(page.locator(rows)).toHaveCount(2);
  const dialog = page.locator(panel);
  const handle = dialog.getByRole("separator", { name: "Resize Pack History" });
  const before = (await dialog.boundingBox())!;
  const box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + 3;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 150, { steps: 5 });
  await page.mouse.up();
  const resized = (await dialog.boundingBox())!;
  expect(resized.height).toBeCloseTo(before.height + 150, 0);
  expect(resized.y + resized.height).toBeCloseTo(before.y + before.height, 0);
  const saved = () =>
    fx.worker.evaluate(async () => {
      const settings = (await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"];
      return (settings as { packHistoryHeight: number }).packHistoryHeight;
    });
  await expect.poll(saved).toBe(Math.round(resized.height));
  await page.reload();
  await page.locator(launch).click();
  await expect(page.locator(rows)).toHaveCount(2);
  await expect(dialog).toHaveCSS("height", resized.height + "px");
  await page.setViewportSize({ width: 390, height: 320 });
  await expect.poll(async () => (await dialog.boundingBox())!.height).toBeLessThanOrEqual(296);
  await page.setViewportSize({ width: 1280, height: 800 });
  await handle.press("ArrowUp");
  await expect.poll(saved).toBe(resized.height + 10);
  await page.keyboard.press("t");
  await expect.poll(saved).toBe(resized.height + 60);
  await page.keyboard.press("s");
  await expect.poll(saved).toBe(resized.height + 10);
  await page.keyboard.press("r");
  await expect.poll(saved).toBe(0);
  expect((await dialog.boundingBox())!.height).toBeCloseTo(before.height, 0);
});

test("500 completed actions per account, regardless of batch size", async () => {
  const page = fx.page;
  const last = pack(501);
  await navigate("id=" + last.opening.id);
  await page.locator(launch).click();
  await expect(page.locator(panel)).toContainText("No completed openings");
  await page.keyboard.press("Escape");
  await fx.worker.evaluate(
    async ({ a, b }) => {
      const open = indexedDB.open("kosmore.pack-history");
      await new Promise<void>((resolve, reject) => {
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("actions", "readwrite");
          for (let i = 1; i <= 500; i++) {
            const ids = Array.from({ length: 10 }, (_, j) => i + "-" + j);
            const owner = "fixtureplayer";
            tx.objectStore("actions").add({
              owner,
              ids,
              keys: ids.map((id) => owner + ":" + id),
              pending: [],
              state: "complete",
              batch: true,
              at: i,
              cards: ids.map((openingId, k) => ({
                openingId,
                slot: 0,
                instanceId: k % 2 ? a : b,
                subjectId: "42",
                rarity: "Rare",
                variant: { veil: false, fullArt: false },
              })),
            });
          }
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onabort = () => reject(tx.error);
        };
      });
    },
    { a: COPY_A, b: COPY_B },
  );
  await post(batchPath, { packs: [last] });
  await page.locator(launch).click();
  await expect(page.locator(".kmh-count")).toHaveText("1 / 500");
  await expect(page.locator(rows)).toHaveCount(10);
  await navigate("batch=" + last.opening.id + "&recap=1");
  await page.locator(launch).click();
  await expect(page.locator(".kmh-count")).toHaveText("1 / 500");
  await expect(page.locator(rows)).toHaveCount(2);
  await expect(page.locator(rows).first()).toContainText("Lights 501");
  fx.account = "AnotherPlayer";
  await page.reload();
  await page.locator(launch).click();
  await expect(page.locator(panel)).toContainText("No completed openings");
});
