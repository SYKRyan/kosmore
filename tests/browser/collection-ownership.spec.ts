import { test, expect, type Page, type Worker } from "@playwright/test";
import { resolve } from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { launchTestBrowser } from "./browser";
import { card, COPY_A, COPY_B, face, me } from "../fixtures/data";

async function verify(worker: Worker) {
  await worker.evaluate(async () => {
    for (const tab of await chrome.tabs.query({ url: "https://kosmora.io/*" })) {
      const reply = await chrome.tabs.sendMessage(tab.id!, {
        op: "session",
        requestId: crypto.randomUUID(),
      });
      if (!reply.ok) throw Error("Verification failed");
    }
  });
}
const row = (quantity: number, veil = false) => ({
  card: { subjectId: "42", name: "Northern Lights", rarity: "Rare", fullArt: false },
  veil,
  quantity,
});
const glow = (page: Page) => page.locator("[data-kosmore-custom-highlight]");
const path = "/api/collection?split=1&sort=recent";
const request = (page: Page, url: string) =>
  page.evaluate(async (url) => {
    await (await fetch(url)).json();
  }, url);

test("fresh Collection ownership repaints duplicate highlights across tabs without opening Owned Copies", async () => {
  const profile = await mkdtemp(resolve(tmpdir(), "kosmore-test-"));
  const bundle = resolve("dist");
  const context = await launchTestBrowser(profile, {
    channel: "chromium",
    headless: true,
    args: ["--disable-extensions-except=" + bundle, "--load-extension=" + bundle],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const settings = async (source: string) =>
      worker.evaluate(async (source) => {
        await chrome.storage.local.set({
          "kosmore.settings": {
            schemaVersion: 1,
            enabled: false,
            cardOverlaysEnabled: true,
            collectionViewsEnabled: false,
            showCustomHighlights: true,
            collectionShowHighlights: true,
            showFriendInterestOverlay: false,
            showQuestOverlay: false,
            showPriceWarning: false,
            showOnSaleOverlay: false,
            showActiveAuctionsOverlay: false,
            showSaleHistoryOverlay: false,
            salesOverlaysEnabled: false,
            highlightPolicies: [
              {
                id: "duplicates",
                name: "Duplicates",
                isDefault: true,
                defaultColor: "#FF0000",
                rules: [
                  {
                    id: "test",
                    name: "Test",
                    enabled: true,
                    stopProcessing: true,
                    expression: { version: 1, source },
                  },
                ],
              },
            ],
          },
        });
      }, source);
    const duplicate = "return Card.OwnedCopyCount > 1;";
    await settings(duplicate);
    const details = card();
    details.copies.push({ ...details.copies[0], id: COPY_B });
    const calls: string[] = [];
    let items = [row(1)],
      nextCursor: string | null = null;
    let fixture = '<main><ul class="card-grid col-grid-select"><li>' + face() + "</li></ul></main>";
    await context.route("https://kosmora.io/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith("/api/")) calls.push(url.pathname);
      if (url.pathname === "/api/me") return route.fulfill({ json: me });
      if (url.pathname === "/api/collection/42") return route.fulfill({ json: details });
      if (url.pathname === "/api/collection") return route.fulfill({ json: { items, nextCursor } });
      if (route.request().isNavigationRequest())
        return route.fulfill({ contentType: "text/html", body: fixture });
      return route.fulfill({ status: 204 });
    });
    const writer = await context.newPage(),
      viewer = await context.newPage();
    for (const page of [writer, viewer]) {
      await page.goto("https://kosmora.io/collection");
      await page.waitForFunction(() => window.__kosmoreRelay);
    }
    await verify(worker);
    await request(writer, "/api/collection/42");
    await expect(glow(viewer)).toHaveCount(1);
    await expect(glow(writer)).toHaveCount(1);
    const check = async (age = false) =>
      worker.evaluate(async (age) => {
        const db = await new Promise<IDBDatabase>((done, fail) => {
          const r = indexedDB.open("kosmore.pricing-collection");
          r.onsuccess = () => done(r.result);
          r.onerror = () => fail(r.error);
        });
        const tx = db.transaction("observed", age ? "readwrite" : "readonly"),
          store = tx.objectStore("observed");
        const ownership = store.get(["fixtureplayer", "42", "ownership"]),
          detail = store.get(["fixtureplayer", "42", "details"]),
          group = store.get(["fixtureplayer", "42", "group:plain"]);
        if (age)
          for (const request of [ownership, detail])
            request.onsuccess = () => {
              const record = request.result;
              record.at -= 3 * 60 * 60 * 1000;
              for (const stack of Object.values(record.stacks ?? {}) as { at: number }[])
                stack.at = record.at;
              if (record.ownership?.base) record.ownership.base.at = record.at;
              store.put(record);
            };
        await new Promise<void>((resolve) => (tx.oncomplete = () => resolve()));
        db.close();
        return {
          stacks: ownership.result?.stacks,
          count: ownership.result?.ownership?.minimum,
          exact: ownership.result?.ownership?.exact,
          ids: ownership.result?.ownership?.ids,
          detail: detail.result?.native?.copies?.map((c: { id: string }) => c.id),
          finishes: ownership.result?.ownership?.finishes,
          groupAt: group.result?.at ?? 0,
        };
      }, age);
    expect((await check(true)).ids).toEqual([COPY_A, COPY_B]);
    calls.length = 0;
    await writer.evaluate(() => {
      const clone = Response.prototype.clone;
      document.body.dataset.clones = "0";
      Response.prototype.clone = function () {
        if (this.url.includes("/api/collection?"))
          document.body.dataset.clones = String(Number(document.body.dataset.clones) + 1);
        return clone.call(this);
      };
    });
    // A filtered shiny row updates only shiny. An observed standard row
    // proving one must clear a duplicate immediately, even when filtered.
    items = [row(1, true)];
    await request(writer, path + "&veil=1");
    await expect.poll(async () => (await check()).stacks.veil.quantity).toBe(1);
    await expect(glow(viewer)).toHaveCount(1);
    items = [row(1)];
    await request(writer, path + "&veil=hide");
    await expect(glow(viewer)).toHaveCount(0);
    await expect.poll(async () => (await check()).stacks.plain.quantity).toBe(1);
    await request(writer, path);
    await expect(glow(viewer)).toHaveCount(0);
    await expect(glow(writer)).toHaveCount(0);
    await expect.poll(check).toMatchObject({ count: 1, exact: true, detail: [COPY_A, COPY_B] });
    await settings("return Card.OwnedCopyCount == 1;");
    await expect(glow(viewer)).toHaveCount(1);
    await settings(duplicate);
    await expect(glow(viewer)).toHaveCount(0);
    items = [row(2)];
    await request(writer, path);
    await expect(glow(viewer)).toHaveCount(1);
    items = [row(1)];
    nextCursor = "more";
    const previous = (await check()).groupAt;
    await request(writer, path);
    await expect.poll(async () => (await check()).groupAt).toBeGreaterThan(previous);
    await expect(glow(viewer)).toHaveCount(0);
    items = [row(1, true)];
    nextCursor = null;
    await request(writer, path + "&cursor=more");
    await expect.poll(async () => (await check()).finishes).toEqual({ plain: 1, veil: 1 });
    const shiny = face("42", "Northern Lights", "kc-rare kc-veil");
    const art = face("42", "Northern Lights", "kc-rare kc-fa");
    const fullArt = (quantity: number) => ({
      ...row(quantity),
      card: { ...row(quantity).card, fullArt: true },
    });
    await viewer
      .locator("ul")
      .evaluate(
        (grid, html) => grid.insertAdjacentHTML("beforeend", html),
        "<li>" + shiny + "</li><li>" + art + "</li>",
      );
    const tiles = viewer.locator("li");
    await expect(tiles).toHaveCount(3);
    items = [row(1), row(1, true), fullArt(1)];
    await request(writer, path);
    await settings("return Card.OwnedCopyCount == 1;");
    await expect(glow(viewer)).toHaveCount(3);
    await settings(duplicate);
    await expect(glow(viewer)).toHaveCount(0);
    for (let i = 0; i < 3; i++) {
      items = [row(i === 0 ? 2 : 1), row(i === 1 ? 2 : 1, true), fullArt(i === 2 ? 2 : 1)];
      await request(writer, path);
      await expect(tiles.nth(i).locator("[data-kosmore-custom-highlight]")).toHaveCount(1);
      await expect(glow(viewer)).toHaveCount(1);
    }
    await viewer.locator("li").evaluateAll((rows) => rows.slice(1).forEach((row) => row.remove()));
    items = [row(1)];
    await request(writer, path);
    await expect.poll(async () => (await check()).stacks.fullart.quantity).toBe(0);
    await expect(glow(viewer)).toHaveCount(0);
    await writer
      .locator(".kc")
      .evaluate((el) => el.insertAdjacentHTML("beforeend", '<span class="chip-count">×2</span>'));
    await expect(glow(viewer)).toHaveCount(1);
    await writer.locator(".kc-article").evaluate((tile) => {
      const replacement = tile.cloneNode(true) as HTMLElement;
      replacement.querySelector(".chip-count")!.textContent = "×3";
      tile.replaceWith(replacement);
    });
    await expect.poll(async () => (await check()).stacks.plain.quantity).toBe(3);
    await writer.locator(".chip-count").evaluate((el) => el.remove());
    await expect(glow(viewer)).toHaveCount(0);
    await expect(writer.locator("body")).toHaveAttribute("data-clones", "0");
    expect(calls).toEqual(Array(11).fill("/api/collection"));
    // An opening grid can be used in the current document before verification,
    // and only its currently corroborated quantities may reach the account cache.
    items = [row(2)];
    await request(writer, path);
    await expect(glow(viewer)).toHaveCount(1);
    await settings("return Card.OwnedCopyCount == 1;");
    await expect(glow(viewer)).toHaveCount(0);
    items = [row(1)];
    fixture +=
      '<script>fetch("' +
      path +
      '").then(r=>r.json()).then(()=>document.body.dataset.loaded="yes")</script>';
    await writer.reload();
    await expect(writer.locator("body")).toHaveAttribute("data-loaded", "yes");
    await expect(glow(writer)).toHaveCount(1);
    expect((await check()).count).toBe(2);
    await expect(glow(viewer)).toHaveCount(0);
    expect(calls).toEqual(Array(13).fill("/api/collection"));
    await verify(worker);
    await expect(glow(viewer)).toHaveCount(1);
    await expect.poll(async () => (await check()).count).toBe(1);
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});
