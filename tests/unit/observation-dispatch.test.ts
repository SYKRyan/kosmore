import { expect, it, vi } from "vitest";
import { GameClient } from "../../src/kosmora/client";
import { NativeTransport } from "../../src/kosmora/native-transport";
import { installPageRelay } from "../../src/page-relay-install";
import { NativeReadCache } from "../../src/shared/native-read-cache";
import { RELAY_READY } from "../../src/shared/page-relay";
import { RELAY_FACTS } from "../../src/shared/game-observations";
import { BatchUsage, NearbyCandidates } from "../../src/shared/service-batching";
import { friends, me, prices } from "../fixtures/data";

function observer(result: Response) {
  let ready!: (event: unknown) => void;
  const messages: unknown[] = [];
  const fetch = vi.fn(async () => result);
  const page = {
    location: new URL("https://kosmora.io/collection"),
    fetch,
    postMessage: (value: unknown) => messages.push(value),
    setTimeout,
    addEventListener: (_: string, listener: typeof ready) => {
      ready = listener;
    },
  } as unknown as Window;
  installPageRelay(page);
  ready({
    source: page,
    origin: page.location.origin,
    data: {
      type: RELAY_READY,
      preferences: { servicesCards: true, pricingCollection: true, fusion: true },
    },
  });
  return { page, messages, fetch };
}
it.each(["auctions", "fusion/cards", "market/listings/batch"])(
  "decodes %s once for concurrent subscribers",
  async (path) => {
    const data = { items: [{ card: { subjectId: "42" } }] };
    const response = Response.json(data),
      clone = vi.spyOn(response, "clone");
    const { page, fetch, messages } = observer(response);
    const original = await page.fetch("/api/" + path);
    expect(original).toBe(response);
    expect(await original.json()).toEqual(data);
    await vi.waitFor(() => expect(messages.length).toBeGreaterThan(0));
    expect(clone).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
  },
);
it("observes Collection through the existing decode and keeps private fields out of friend messages", async () => {
  const grid = Response.json({
    items: [
      {
        quantity: 1,
        veil: false,
        card: { subjectId: "42", notes: "private" },
        unrelated: "secret",
      },
    ],
    nextCursor: null,
  });
  const clone = vi.spyOn(grid, "clone"),
    first = observer(grid);
  await (await first.page.fetch("/api/collection?split=1")).json();
  await vi.waitFor(() => expect(first.messages).toHaveLength(1));
  expect(clone).not.toHaveBeenCalled();
  expect(first.messages[0]).toMatchObject({
    path: "/api/collection?split=1",
    data: { items: [{ quantity: 1, veil: false, card: { subjectId: "42" } }], nextCursor: null },
  });
  expect(JSON.stringify(first.messages)).not.toMatch(/secret|private/);
  const second = observer(
    Response.json({ friends: [{ handle: "batu", notes: "private" }], token: "secret" }),
  );
  await second.page.fetch("/api/friends");
  await vi.waitFor(() => expect(second.messages).toHaveLength(1));
  expect(second.messages[0]).toMatchObject({
    type: RELAY_FACTS,
    data: { friends: [{ handle: "batu" }] },
  });
  expect(JSON.stringify(second.messages)).not.toMatch(/private|secret/);
});
it("ignores older history for the same finish without suppressing other finishes", () => {
  const client = new GameClient(vi.fn()),
    loaded = vi.fn(),
    now = Date.now();
  client.onHistoryLoaded(loaded);
  client.observeMarketHistory("42", "plain", prices(3), now);
  client.observeMarketHistory("42", "plain", prices(1), now - 200);
  client.observeMarketHistory("42", "veil", prices(2), now - 300);
  expect(loaded.mock.calls.map(([, history, at]) => [history.count, at])).toEqual([
    [3, now],
    [2, now - 300],
  ]);
});
it("only reuses private facts from the verified session and never requests data to observe it", async () => {
  const store: Record<string, unknown> = {};
  const cache = new NativeReadCache({
    get: async () => store,
    set: async (entries) => {
      Object.assign(store, entries);
    },
  });
  const fetch = vi.fn(async () => Response.json(me));
  const client = new GameClient(fetch, cache);
  const message = {
    type: RELAY_FACTS,
    path: "/api/friends",
    data: friends,
    startedAt: Date.now(),
  } as const;
  client.observeIdentity(me);
  await client.observeFacts(message);
  expect(store).toEqual({});
  expect(fetch).not.toHaveBeenCalled();
  await client.account();
  await client.observeFacts({ ...message, startedAt: Date.now() });
  await client.observeFacts({ ...message, startedAt: Date.now() - 1000, data: { friends: [] } });
  expect(await client.friends()).toHaveLength(3);
  expect(fetch).toHaveBeenCalledTimes(1);
  client.observeIdentity({ handle: "OtherPlayer" });
  expect(client.displayAccount).toBeUndefined();
});
it("shares only concurrent display reads and applies a single rate limit", async () => {
  const fetch = vi.fn(async () => Response.json(me));
  const transport = new NativeTransport(fetch);
  await Promise.all([transport.read("/me"), transport.read("/me")]);
  expect(fetch).toHaveBeenCalledTimes(1);
  fetch.mockResolvedValueOnce(Response.json({}, { status: 429, headers: { "Retry-After": "10" } }));
  await expect(transport.read("/friends")).rejects.toMatchObject({ status: 429 });
  await expect(transport.read("/talents3")).rejects.toMatchObject({ status: 429 });
  expect(fetch).toHaveBeenCalledTimes(2);
});
it("limits speculative IDs to matching live documents and removes duplicates", () => {
  const candidates = new NearbyCandidates();
  candidates.update("other", ["12", "14"]);
  candidates.update("current", ["42", "43", "44", "43"]);
  expect(candidates.forDemand(["42"])).toEqual(["43", "44"]);
  candidates.update("current", []);
  expect(candidates.forDemand(["42"])).toEqual([]);
});

import { observeXHR, decoded } from "../../src/page-response";
it("dispatches JSON and text XHR once, ignoring redirects, reused requests and external calls", async () => {
  class FakeXHR extends EventTarget {
    responseType = "text";
    response: unknown = '{"id":42}';
    status = 200;
    responseURL = "";
    open(_method: string, _path: string) {}
    send() {
      this.dispatchEvent(new Event("loadend"));
    }
  }
  const page = {
    XMLHttpRequest: FakeXHR,
    location: new URL("https://kosmora.io/"),
  } as unknown as Window;
  const seen: Promise<unknown>[] = [];
  observeXHR(page, (url, method, body, res) => {
    seen.push(Promise.all([method, url.pathname, body, decoded(res), decoded(res)]));
  });
  const xhr = new FakeXHR();
  xhr.open("GET", "/api/friends");
  xhr.send();
  xhr.responseType = "json";
  xhr.response = { id: 1 };
  xhr.open("POST", "/api/fusion");
  xhr.send();
  xhr.responseURL = "https://other.example/";
  xhr.open("GET", "/api/me");
  xhr.send();
  xhr.open("GET", "https://other.example/api/me");
  xhr.send();
  expect(await Promise.all(seen)).toEqual([
    ["GET", "/api/friends", undefined, { id: 42 }, { id: 42 }],
    ["POST", "/api/fusion", undefined, { id: 1 }, { id: 1 }],
  ]);
});
it("rejects stale identities and incomplete friend lists without resolving the session again", async () => {
  const client = new GameClient(vi.fn(async () => Response.json(me)));
  await client.account();
  client.observeIdentity(null, Date.now() - 1000);
  expect(client.displayAccount?.handle).toBe(me.handle);
  const { page, messages } = observer(Response.json({ ...friends, total: 8 }));
  await (await page.fetch("/api/friends")).json();
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(messages).toEqual([]);
});
it("counts unique speculative demand once even across repeated views", () => {
  const usage = new BatchUsage();
  usage.record(["1", "2", "3"], ["2", "3"]);
  usage.demand(["1", "2", "2"]);
  usage.demand(["2"]);
  expect(usage.snapshot()).toEqual({
    requests: 1,
    cards: 3,
    distinct: 3,
    truncated: false,
    filled: 2,
    used: 1,
  });
});

it.each(["GET", "POST"])("keeps only card references from a %s trade response", async (method) => {
  const reply = Response.json({
    note: "private",
    sender: "secret",
    offers: [
      { card: { subjectId: "42" } },
      { card: { subjectId: "42" } },
      { card: { subjectId: "54" } },
    ],
  });
  const clone = vi.spyOn(reply, "clone");
  const { page, messages, fetch } = observer(reply);
  await page.fetch("/api/trades?code=hidden", { method });
  await vi.waitFor(() => expect(messages).toHaveLength(1));
  expect(messages[0]).toMatchObject({ path: "/api/trades", ids: ["42", "54"] });
  expect(JSON.stringify(messages)).not.toMatch(/private|secret|hidden/);
  expect(clone).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledTimes(1);
});
