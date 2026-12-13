import { test, expect, type Page, type Worker } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { launchTestBrowser } from "./browser";
import { me, card, opening, COPY_A, COPY_B, OPENING, ALBUM_A } from "../fixtures/data";
async function fixture() {
  const profile = await mkdtemp(resolve(tmpdir(), "kosmore-budget-"));
  const bundle = resolve("dist");
  const context = await launchTestBrowser(profile, {
    headless: true,
    channel: "chromium",
    args: ["--load-extension=" + bundle, "--disable-extensions-except=" + bundle],
  });
  const worker = context.serviceWorkers()[0];
  await worker.evaluate(() =>
    chrome.storage.local.set({
      "kosmore.settings": {
        schemaVersion: 1,
        enabled: false,
        collectionViewsEnabled: false,
        cardOverlaysEnabled: false,
      },
    }),
  );
  await context.route("https://kosmora.io/**", (route) =>
    route.request().isNavigationRequest()
      ? route.fulfill({ contentType: "text/html", body: "<main>Fixture</main>" })
      : route.fulfill({ status: 404 }),
  );
  const open = async () => {
    const page = await context.newPage();
    await page.goto("https://kosmora.io/home");
    return page;
  };
  return {
    worker,
    context,
    open,
    close: async () => {
      await context.close();
      await rm(profile, { recursive: true, force: true });
    },
  };
}
// Exercise the shipped isolated-world transport without adding a test hook to the extension.
async function isolated(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const contexts: number[] = [];
  cdp.on("Runtime.executionContextCreated", ({ context }) => {
    if (context.origin.startsWith("chrome-extension://")) contexts.push(context.id);
  });
  await cdp.send("Runtime.enable");
  for (const contextId of contexts) {
    const evaluate = async (expression: string) => {
      const { result, exceptionDetails } = await cdp.send("Runtime.evaluate", {
        contextId,
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (exceptionDetails)
        throw Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    };
    if (await evaluate("!!globalThis.kosmoreTransport"))
      return (path: string, account = "fixtureplayer", independent = false) =>
        evaluate(
          "globalThis.kosmoreTransport.read(" +
            JSON.stringify(path) +
            ",undefined," +
            independent +
            "," +
            JSON.stringify(account) +
            ").catch(e=>e.status)",
        );
  }
  throw Error("No KosMore content world");
}
test("five documents share three native slots, coalesce matching reads and retain cooldowns on reload", async () => {
  const fx = await fixture();
  try {
    const requests: string[] = [];
    let running = 0,
      peak = 0;
    await fx.context.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      requests.push(path);
      peak = Math.max(peak, ++running);
      await new Promise((resolve) => setTimeout(resolve, 150));
      running--;
      if (path.endsWith("/limited"))
        return route.fulfill({
          status: 429,
          headers: { "Retry-After": "120" },
          json: { error: "limited" },
        });
      return route.fulfill({ json: { ok: true } });
    });
    const pages = await Promise.all(Array.from({ length: 5 }, fx.open));
    const reads = await Promise.all(pages.map(isolated));
    await Promise.all(reads.map((read, i) => read("/collection/" + (100 + i))));
    expect(peak).toBe(3);
    requests.length = 0;
    expect(await Promise.all(reads.map((read) => read("/collection/42")))).toEqual(
      Array(5).fill({ ok: true }),
    );
    expect(requests).toHaveLength(1);
    await Promise.all([
      reads[0]("/me", "a", true),
      reads[1]("/me", "a", true),
      reads[2]("/collection/42", "a"),
      reads[3]("/collection/42", "b"),
    ]);
    expect(requests).toHaveLength(5);
    expect(await reads[0]("/collection/limited")).toBe(429);
    await pages[1].reload();
    expect(await (await isolated(pages[1]))("/friends")).toBe(429);
    expect(requests).toHaveLength(6);
    const settings = await fx.context.newPage();
    await settings.goto(new URL("options.html", fx.worker.url()).href);
    const panel = settings.locator(".performance-diagnostics");
    await panel.locator("summary").click();
    await expect(panel).toContainText("Merged reads");
    await expect(panel).toContainText("Native 429");
    await expect(panel).not.toContainText("fixtureplayer");
    await expect(panel).not.toContainText("/collection/42");
    await panel.getByText("Reset counters").click();
    await expect(panel).not.toContainText("Merged reads");
  } finally {
    await fx.close();
  }
});
test("game 429 leaves fetch and XHR intact, suppresses optional reads and permits fresh checks", async () => {
  const fx = await fixture();
  try {
    const requests: string[] = [];
    await fx.context.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      requests.push(path);
      return path === "/api/me"
        ? route.fulfill({ json: me })
        : route.fulfill({ status: 429, headers: { "Retry-After": "75" }, json: { ok: false } });
    });
    const game = await fx.open(),
      other = await fx.open();
    const before = Date.now();
    expect(
      await game.evaluate(async () => {
        const r = await fetch("/api/game");
        return [r.status, await r.json()];
      }),
    ).toEqual([429, { ok: false }]);
    await expect
      .poll(() =>
        fx.worker.evaluate(
          async () =>
            (
              (await chrome.storage.session.get("kosmore.nativeCooldown"))[
                "kosmore.nativeCooldown"
              ] as { optional: number }
            )?.optional ?? 0,
        ),
      )
      .toBeGreaterThanOrEqual(before + 75000);
    const read = await isolated(other);
    expect(await read("/friends")).toBe(429);
    expect(await read("/me", "fixtureplayer", true)).toEqual(me);
    expect(
      await game.evaluate(
        () =>
          new Promise((resolve) => {
            const r = new XMLHttpRequest();
            r.open("GET", "/api/game");
            r.onload = () => resolve(r.status);
            r.send();
          }),
      ),
    ).toBe(429);
    expect(requests).toEqual(["/api/game", "/api/me", "/api/game"]);
  } finally {
    await fx.close();
  }
});
async function stacks(worker: Worker) {
  return worker.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const r = indexedDB.open("kosmore.pricing-collection");
      r.onsuccess = () => resolve(r.result);
    });
    try {
      return await new Promise((resolve) => {
        const r = db
          .transaction("observed")
          .objectStore("observed")
          .get(["fixtureplayer", "42", "ownership"]);
        r.onsuccess = () => resolve(r.result?.stacks?.plain?.quantity);
      });
    } finally {
      db.close();
    }
  });
}
test("completed opening, transfer and sold receipts update only identified copies once", async () => {
  const fx = await fixture();
  try {
    const requests: string[] = [];
    const sent = { subjectId: "42", instanceId: COPY_B, veil: false, fullArt: false };
    const fixtures: Record<string, unknown> = {
      "/api/me": me,
      "/api/collection/42": { ...card(), copies: [] },
      "/api/packs/inventory": { packs: [{ status: "ready", openingId: OPENING }] },
      ["/api/openings/" + OPENING]: opening,
      "/api/gifts": {
        id: ALBUM_A,
        state: "completed",
        handle: me.handle,
        sent: [sent],
        received: [],
      },
      "/api/me/auctions": {
        groups: { sold: 1, selling: 0, unsold: 0 },
        items: [
          {
            id: ALBUM_A,
            group: "sold",
            state: "sold",
            seller: me.handle,
            yours: true,
            card: { subjectId: "42" },
            instanceId: COPY_A,
            startPrice: "1000000",
            veil: false,
            fullArt: false,
          },
        ],
      },
    };
    await fx.context.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      requests.push(path);
      const json = fixtures[path];

      return route.fulfill({ json });
    });
    const game = await fx.open();
    await fx.worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: "https://kosmora.io/*" });
      const reply = await chrome.tabs.sendMessage(tab.id!, {
        op: "session",
        requestId: crypto.randomUUID(),
      });
      if (!reply.ok) throw Error("Session unavailable");
    });
    const observe = async (path: string, method = "GET") =>
      game.evaluate(async ({ path, method }) => (await fetch(path, { method })).json(), {
        path,
        method,
      });
    await observe("/api/collection/42");
    await expect.poll(() => stacks(fx.worker)).toBe(0);
    await observe("/api/packs/inventory");
    await observe("/api/openings/" + OPENING);
    await expect.poll(() => stacks(fx.worker)).toBe(2);
    await observe("/api/openings/" + OPENING);
    await observe("/api/gifts", "POST");
    await expect.poll(() => stacks(fx.worker)).toBe(1);
    await observe("/api/gifts", "POST");
    (fixtures["/api/me/auctions"] as { items: { endsAt: string }[] }).items[0].endsAt =
      new Date().toISOString();
    await observe("/api/me/auctions");
    await expect.poll(() => stacks(fx.worker)).toBe(0);
    expect(requests).toHaveLength(8);
  } finally {
    await fx.close();
  }
});
