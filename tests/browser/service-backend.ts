import type { Worker, BrowserContext } from "@playwright/test";
import { serviceRow } from "../fixtures/services";
export const service = "https://services.example.com/test";
interface Fixture {
  batches: string[][];
  delay: number;
  pending: number;
  fail: boolean;
}
declare global {
  var collectionFixture: Fixture;
  interface Window {
    nativePaint: Promise<void>;
    marks: { paint: number; click: number; clicks: number; badge: number; clones: number };
  }
}

export async function mockServices(worker: Worker, row = serviceRow("42")) {
  await worker.evaluate(
    async ({ service, row }) => {
      await chrome.storage.local.set({
        "kosmore.settings": {
          schemaVersion: 1,
          enabled: false,
          pinnedAlbumsEnabled: false,
          showCustomHighlights: false,
          showPriceWarning: false,
          showFriendInterestOverlay: false,
          showOnSaleOverlay: false,
          showQuestOverlay: false,
          showSaleHistoryOverlay: false,
          showActiveAuctionsOverlay: true,
          showLowestListingPriceOverlay: true,
        },
      });
      let state = "";
      const fixture = (globalThis.collectionFixture = {
        batches: [] as string[][],
        pending: 0,
        delay: 0,
        fail: false,
      });
      chrome.permissions.contains = async () => true;
      chrome.identity.launchWebAuthFlow = async () =>
        chrome.identity.getRedirectURL("kosmore-services") + "?code=test&state=" + state;
      const original = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        if (!String(input).startsWith(service)) return original(input, init);
        const path = String(input).slice(service.length);
        const body = init?.body && JSON.parse(String(init.body));
        if (path === "/v1/connect/start") {
          state = body.state;
          return Response.json({ authorizationUrl: "https://kosmora.io/oauth/authorize" });
        }
        if (path === "/v1/connect/exchange")
          return Response.json({ accessToken: "fixture", expiresAtUtc: "2099-11-25T00:00:00Z" });
        if (path === "/v1/me")
          return Response.json({ id: "000000000000000000000001", handle: "FixturePlayer" });
        if (path === "/v1/cards/details") {
          fixture.batches.push(body.ids);
          fixture.pending++;
          if (fixture.delay) await new Promise((r) => setTimeout(r, fixture.delay));
          fixture.pending--;
          if (fixture.fail) return Response.json({}, { status: 503 });
          return Response.json({
            cards: body.ids.map((id: string) => ({
              ...row,
              id,
              details: { ...row.details, card: { ...row.details.card, id } },
            })),
          });
        }
        return Response.json({
          records: [],
          auctions: [],
          hasMore: false,
          generation: 0,
          cursor: 0,
        });
      };
    },
    { service, row },
  );
}

export async function connectFixture(worker: Worker, context: BrowserContext, empty = false) {
  const row = serviceRow("42");
  row.details.auctions[0].price = "9000000";
  row.details.sales.plain.lastSale.price = "18000000";
  if (empty) {
    Object.assign(row.details.sales, { plain: row.details.sales.shiny });
    row.details.history.plain = [];
  }
  await mockServices(worker, row);
  const options = await context.newPage();
  try {
    await options.goto(new URL("options.html", worker.url()).href);
    const link = await options.evaluate(
      (base) =>
        chrome.runtime.sendMessage({
          op: "servicesConnect",
          base,
          inviteCode: "fixture",
          requestId: "latency",
        }),
      service,
    );
    if (!link.ok) throw Error(link.error);
  } finally {
    await options.close();
  }
}
