import { webcrypto } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { installServicesBackground } from "../../src/services-background";
import { GameClient } from "../../src/kosmora/client";
import { parseServicesCard, servicesBase, servicesPermission } from "../../src/shared/services";
import { observedCardIds } from "../../src/page-relay-install";
import { serviceRow } from "../fixtures/services";
import { me } from "../fixtures/data";

const database = vi.hoisted(() => ({
  connection: {
    base: "https://services.example.com/test",
    session: {
      token: "fixture",
      playerId: "000000000000000000000001",
      handle: "FixturePlayer",
      expiresAt: Date.UTC(2099, 0, 1),
    },
  },
  cards: new Map(),
  listings: new Map(),
}));
vi.mock("../../src/services-card-store", () => ({
  ServicesCardStore: class {
    async connection() {
      return structuredClone(database.connection);
    }
    async getCards(keys: string[]) {
      return keys.map((key) => database.cards.get(key));
    }
    async get(store: "cards" | "listings", key: string) {
      return database[store].get(key);
    }
    async save(cards: { key: string }[], listings: { key: string }[], signal: AbortSignal) {
      signal.throwIfAborted();
      for (const row of cards) database.cards.set(row.key, row);
      for (const row of listings) database.listings.set(row.key, row);
    }
    async saveConnection(value: typeof database.connection, clearListings = true) {
      database.connection = value;
      if (clearListings) database.listings.clear();
    }
    async prune(before: number) {
      for (const name of ["cards", "listings"] as const)
        for (const [key, row] of database[name])
          if (row.fetchedAt <= before) database[name].delete(key);
    }
  },
}));

afterEach(() => vi.unstubAllGlobals());

it("shares public batches and loads one independent listing snapshot only on private demand", async () => {
  database.cards.clear();
  database.listings.clear();
  type Listener = (message: unknown, sender: unknown, reply: (data: any) => void) => boolean;
  let listener!: Listener;
  const calls: { ids: string[]; includeMyListings: boolean }[] = [];
  let listingCalls = 0;
  let outage = false;
  let pausedBatch: Promise<void> | undefined;
  let freshness = 300;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("services-config.json"))
        return Response.json({ defaultBaseUrl: "https://default.example.com" });
      if (url.endsWith("card-cache-config.json"))
        return Response.json({
          retentionDays: 30,
          freshnessSeconds: freshness,
        });
      expect(new Headers(init?.headers).get("X-KosMore-Version")).toBe("2.5.17");
      if (url.endsWith("/v1/me/listings")) {
        listingCalls++;
        return Response.json({ auctions: serviceRow("42").myListings });
      }
      expect(url).toBe("https://services.example.com/test/v1/cards/details");
      const batch = JSON.parse(String(init?.body)) as (typeof calls)[number];
      calls.push(batch);
      if (pausedBatch) await pausedBatch;
      if (outage)
        return new Response(null, {
          status: 503,
          headers: { "Retry-After": "30" },
        });
      return Response.json({
        myListingsStatus: "fresh",
        cards: batch.ids.map((id) => serviceRow(id)),
      });
    }),
  );
  const sessionData: Record<string, unknown> = {};
  vi.stubGlobal("chrome", {
    storage: {
      session: {
        get: async (key: string) => ({ [key]: sessionData[key] }),
        set: async (patch: Record<string, unknown>) => {
          Object.assign(sessionData, patch);
        },
        remove: async (key: string) => {
          delete sessionData[key];
        },
      },
    },
    runtime: {
      id: "fixture",
      getManifest: () => ({ version: "2.5.17" }),
      getURL: (path: string) => "chrome-extension://fixture/" + path,
      onMessage: {
        addListener: (cb: Listener) => {
          listener = cb;
        },
      },
    },
    tabs: { query: async () => [] },
  });
  installServicesBackground();
  const send = (
    ids: string[],
    account = "fixtureplayer",
    tab = 1,
    op = "servicesRead",
    includeMyListings = false,
  ) =>
    new Promise<any>((resolve) => {
      const accepted = listener(
        { op, ids, account, includeMyListings, requestId: "test" },
        {
          id: "fixture",
          frameId: 0,
          url: "https://kosmora.io/collection",
          tab: { id: tab },
        },
        resolve,
      );
      expect(accepted).toBe(true);
    });
  const ids = Array.from({ length: 205 }, (_, i) => String(i + 1));
  const [result, other] = await Promise.all([send(ids), send(["42"], "someoneelse", 2)]);
  expect(calls.map((call) => call.ids.length)).toEqual([100, 100, 5]);
  expect(calls.every((call) => !call.includeMyListings)).toBe(true);
  expect(listingCalls).toBe(0);
  expect(result.data["42"].card.markets.plain.median).toBe("6500000");
  expect(
    (await send(["42"], "fixtureplayer", 1, "servicesRead", true)).data["42"].listings[0],
  ).toMatchObject({
    finish: "veil",
    startPrice: "8250000",
  });
  expect(other.data["42"].listings).toBeUndefined();
  await send(["42"], "fixtureplayer", 2, "servicesRead", true);
  expect(listingCalls).toBe(1);

  installServicesBackground();
  expect((await send(["42"])).data["42"].stale).toBe(false);
  expect(calls).toHaveLength(3);

  expect(
    (await send(["499"], "fixtureplayer", 1, "servicesPeek")).data["499"].card,
  ).toBeUndefined();
  await send(["501"], "fixtureplayer", 1, "servicesObserve");
  expect(calls).toHaveLength(3);
  installServicesBackground();
  expect((await send(["502"])).data["502"].card).toBeDefined();
  expect(calls[3].ids.sort()).toEqual(["501", "502"]);
  await send(Array.from({ length: 101 }, (_, index) => String(600 + index)));
  expect(calls.slice(4).map((batch) => batch.ids.length)).toEqual([100, 1]);

  for (const row of database.cards.values())
    if (row.card.id === "42" || row.card.id === "43") row.fetchedAt -= 2_000;
  freshness = 1;
  outage = true;
  installServicesBackground();
  expect((await send(["42", "43"])).data["42"]).toMatchObject({
    stale: true,
    card: { id: "42" },
  });
  await vi.waitFor(() => expect(calls).toHaveLength(7));
  expect((await send(["999"])).data["999"].card).toBeUndefined();
  expect(calls).toHaveLength(7);
  outage = false;
  database.listings.clear();
  installServicesBackground();
  const combined = await send(["7001"], "fixtureplayer", 1, "servicesRead", true);
  expect(combined.data["7001"].listings).toHaveLength(1);
  expect(calls.at(-1)).toMatchObject({
    ids: ["7001"],
    includeMyListings: true,
    preferScopedBatch: true,
  });
  expect(listingCalls).toBe(1);

  // Another fetch fills a passively observed miss before the next dispatch.
  await send(["7002"], "fixtureplayer", 1, "servicesObserve");
  const cardKey = (id: string) => JSON.stringify([database.connection.base, id]);
  const cached = database.cards.get(cardKey("7001"));
  database.cards.set(cardKey("7002"), {
    ...cached,
    key: cardKey("7002"),
    card: { ...cached.card, id: "7002" },
  });
  await send(["7003"]);
  expect(calls.at(-1)?.ids).toEqual(["7003"]);

  // An interactive miss arriving mid-haul gets a slot in the very next batch.
  const before = calls.length;
  let release!: () => void;
  pausedBatch = new Promise((resolve) => {
    release = resolve;
  });
  const haul = Array.from({ length: 205 }, (_, i) => String(20000 + i));
  const background = send([...haul, "7003"], "fixtureplayer", 1, "servicesPrefetch");
  try {
    await vi.waitFor(() => expect(calls.length).toBe(before + 1));
    const hovered = send(["30000", haul[160]]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    release();
    await Promise.all([hovered, background]);
    const sent = calls.slice(before).map((batch) => batch.ids);
    expect(sent.map((batch) => batch.length)).toEqual([100, 100, 6]);
    expect(sent[1]).toEqual(expect.arrayContaining(["30000", haul[160]]));
    expect(new Set(sent.flat()).size).toBe(206);
  } finally {
    release();
  }

  // An obsolete direction in one tab can release its queued lookups, while
  // interaction and a second tab retain their own interest in shared IDs.
  await send(["41000"], "fixtureplayer", 1, "servicesObserve");
  const start = calls.length;
  await Promise.all([
    send(["41001", "41002", "41003"], "", 1, "servicesCollectionAhead"),
    send(["41003"], "", 2, "servicesCollectionAhead"),
    send(["41002"], "", 1, "servicesCollectionVisible"),
    send([], "", 1, "servicesCollectionAhead"),
  ]);
  expect(calls.slice(start).map((batch) => batch.ids)).toEqual([["41002", "41003"]]);
  await send(["41002", "41003"], "", 1, "servicesCollectionVisible");
  expect(calls.length).toBe(start + 1);

  // Use the sell page's actual client, worker and backend queue for a full haul.
  freshness = 300;
  installServicesBackground();
  chrome.runtime.sendMessage = vi.fn(
    (message) =>
      new Promise((resolve) => {
        listener(
          message,
          {
            id: "fixture",
            frameId: 0,
            url: "https://kosmora.io/market/sell/batch",
            tab: { id: 1 },
          },
          resolve,
        );
      }),
  ) as typeof chrome.runtime.sendMessage;
  const saleIds = Array.from({ length: 60 }, (_, i) => String(50000 + i));
  const loadSale = (receive = vi.fn()) =>
    new GameClient().readBatchSalePrices(saleIds, false, new AbortController().signal, receive);
  calls.length = 0;
  await loadSale();
  expect(calls.map((call) => call.ids)).toEqual([saleIds]);
  await loadSale();
  expect(calls).toHaveLength(1);
  const staleIds = saleIds.slice(0, 30);
  for (const id of staleIds) database.cards.get(cardKey(id)).freshUntil = 0;
  const received = vi.fn();
  pausedBatch = new Promise((resolve) => {
    release = resolve;
  });
  const mixed = loadSale(received);
  try {
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1].ids).toEqual(staleIds);
    expect(received.mock.calls.map(([id]) => id)).toEqual(saleIds.slice(30));
  } finally {
    release();
  }
  await mixed;
  expect(received).toHaveBeenCalledTimes(60);
});

it("keeps card-heavy consumers off signed-in game card routes when Services is unavailable", async () => {
  const game = vi.fn(async (path) => {
    expect(path).toBe("/api/me");
    return Response.json(me);
  });
  vi.stubGlobal("chrome", {
    runtime: {
      sendMessage: async (message: { requestId: string }) => ({
        requestId: message.requestId,
        ok: true,
        data: { "42": { stale: true, until: 0 } },
      }),
    },
  });
  const client = new GameClient(game as typeof fetch);
  await client.account();
  const all = await Promise.allSettled([
    client.insights("42"),
    client.history("42", "plain"),
    client.lowestListing("42", "plain"),
    client.activeAuctions("42", "plain"),
  ]);
  expect(all.every((value) => value.status === "rejected")).toBe(true);
  expect(game).toHaveBeenCalledTimes(1);
});

it("keeps a confirmed listing across reads of a cached private snapshot and reconciles after the cache window", async () => {
  const id = "42",
    now = Date.now();
  let listingsAsOf = now - 1;
  const fixture = parseServicesCard(serviceRow(id).details, id);
  vi.stubGlobal("chrome", {
    runtime: {
      sendMessage: async ({ requestId }: { requestId: string }) => ({
        requestId,
        ok: true,
        data: {
          [id]: {
            card: fixture,
            listings: [],
            listingsAsOf,
            until: now + 60_000,
            stale: false,
          },
        },
      }),
    },
  });
  const client = new GameClient(async () => Response.json(me));
  await client.account();
  client.setSaleCache({
    changes: {
      "10000000-0000-4000-8000-000000000001": { subjectId: id, listed: now },
    },
    copies: {},
  });
  expect((await client.insights(id, undefined, false, true)).onSale).toBe(true);
  listingsAsOf = now + 1;
  expect((await client.insights(id, undefined, false, true)).onSale).toBe(true);
  listingsAsOf = now + 300_001;
  expect((await client.insights(id, undefined, false, true)).onSale).toBe(false);
  expect(client.saleStatus(id)).toBe(false);
});

it("reuses a fresh card across sequential overlay reads until expiry or a newer notification", async () => {
  let now = Date.now();
  vi.spyOn(Date, "now").mockImplementation(() => now);
  const send = vi.fn(async ({ requestId, ids: [id], includeMyListings }) => ({
    requestId,
    ok: true,
    data: {
      [id]: {
        card: parseServicesCard(serviceRow(id).details, id),
        stale: false,
        until: now + 300_000,
        fetchedAt: now,
        listings: includeMyListings ? [] : undefined,
      },
    },
  }));
  vi.stubGlobal("chrome", { runtime: { sendMessage: send } });
  const client = new GameClient();
  try {
    await client.insights("42");
    await client.history("42", "plain");
    expect(client.serviceCardChanged("42", now)).toBe(false);
    await client.activeAuctions("42", "plain");
    expect(send).toHaveBeenCalledTimes(1);
    expect((await client.insights("42", undefined, false, true)).onSale).toBe(false);
    expect((await client.insights("42")).onSale).toBeUndefined();
    expect(send).toHaveBeenCalledTimes(2);
    now += 300_001;
    await client.history("42", "plain");
    expect(send).toHaveBeenCalledTimes(3);
    expect(client.serviceCardChanged("42", now + 1)).toBe(true);
    await client.insights("42");
    expect(send).toHaveBeenCalledTimes(4);
  } finally {
    vi.restoreAllMocks();
  }
});

it.each(["localhost", "127.0.0.1"])("accepts local HTTP services on %s", (host) => {
  for (const port of ["", ":5214", ":65535"]) {
    const origin = `http://${host}${port}`;
    const base = servicesBase(origin + "/test/v1/");
    expect(base).toBe(origin + "/test");
    expect(servicesPermission(base)).toBe(`http://${host}/*`);
  }
});

it("normalizes a scoped HTTPS URL and rejects unsafe service URLs", () => {
  expect(servicesPermission("https://services.example.com:8443/test")).toBe(
    "https://services.example.com/*",
  );
  expect(() => servicesBase("http://localhost.example.com")).toThrow();
  expect(() => servicesBase("http://127.0.0.2")).toThrow();
  expect(() => servicesBase("http://user:pass@localhost:5214")).toThrow();
  expect(servicesBase("https://services.example.com/test/v1/")).toBe(
    "https://services.example.com/test",
  );
  expect(() => servicesBase("http://services.example.com")).toThrow();
  expect(() => servicesBase("https://user:pass@services.example.com")).toThrow();
  expect(() => servicesBase("https://kosmora.io")).toThrow();
});

it("extracts only validated subject and card IDs from observed responses", () => {
  expect(
    observedCardIds("/api/auctions", {
      items: [
        { id: "5555", card: { subjectId: 42 } },
        { card: { subjectId: "42" } },
        { card: { id: "77" } },
        { card: { subjectId: "00" } },
        { card: { subjectId: "8/9" } },
      ],
    }),
  ).toEqual(["42", "77"]);
});

it.each(["/api/collection", "/api/fusion/cards"])(
  "retains distinct subjects past row 500 of %s",
  (path) => {
    const ids = Array.from({ length: 1200 }, (_, i) => String(i + 1));
    const items = [...ids.slice(0, 500), ...ids].map((subjectId) => ({
      id: "81000",
      card: { subjectId },
      copies: [{ id: "82000" }],
    }));
    expect(observedCardIds(path, { items })).toEqual(ids);
  },
);

it("checks OAuth state, binds the bearer to the base URL, and clears private data when it changes", async () => {
  type FixtureResult = {
    ok: boolean;
    error?: string;
    data?: { base: string; handle?: string };
  };
  type Listener = (
    message: unknown,
    sender: unknown,
    reply: (data: FixtureResult) => void,
  ) => boolean;
  let listener!: Listener;
  vi.stubGlobal("crypto", webcrypto);
  let state = "",
    challenge = "",
    validState = false;
  const callback = "https://fixture.chromiumapp.org/kosmore-services";
  const base = "https://test.example.com/pilot";
  let defaultBaseUrl = base;
  const exchange = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("services-config.json"))
        return Response.json({ defaultBaseUrl, legacyBaseUrl: base });
      if (url.endsWith("card-cache-config.json"))
        return Response.json({ retentionDays: 30, freshnessSeconds: 300 });
      expect(url.startsWith(base)).toBe(true);
      expect(new Headers(init?.headers).get("X-KosMore-Version")).toBe("2.5.17");
      const data = init?.body ? JSON.parse(String(init.body)) : undefined;
      if (url.endsWith("/connect/start")) {
        expect(data.redirectUri).toBe(callback);
        expect(data.inviteCode).toBe("tester-invite");
        state = data.state;
        challenge = data.handoffChallenge;
        return Response.json({
          authorizationUrl: "https://kosmora.io/oauth/authorize",
        });
      }
      if (url.endsWith("/connect/exchange")) {
        exchange();
        expect(data.code).toBe("handoff");
        const digest = await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(data.handoffVerifier),
        );
        expect(Buffer.from(digest).toString("base64url")).toBe(challenge);
        return Response.json({
          accessToken: "new-token",
          expiresAtUtc: "2099-11-25T00:00:00Z",
        });
      }
      expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer new-token");
      return Response.json({
        id: "000000000000000000000001",
        handle: "LinkedPlayer",
      });
    }),
  );
  const getURL = (name: string) => "chrome-extension://fixture/" + name;
  vi.stubGlobal("chrome", {
    runtime: {
      id: "fixture",
      getManifest: () => ({ version: "2.5.17" }),
      getURL,
      onMessage: {
        addListener: (cb: Listener) => {
          listener = cb;
        },
      },
    },
    storage: { local: { set: async () => {} } },
    permissions: { contains: async () => true },
    identity: {
      getRedirectURL: () => callback,
      launchWebAuthFlow: async () =>
        callback + "?code=handoff&state=" + (validState ? state : "wrong"),
    },
    tabs: { query: async () => [] },
  });
  const previous = database.connection;
  try {
    const send = (op: string, base?: string) =>
      new Promise<FixtureResult>((resolve) =>
        listener(
          { op, base, inviteCode: "tester-invite", requestId: "test" },
          { id: "fixture", url: getURL("options.html") },
          resolve,
        ),
      );
    // Earlier installations only stored the effective URL and session.
    database.connection = { session: previous.session, base };
    installServicesBackground();
    expect((await send("servicesStatus")).data).toMatchObject({
      base,
      handle: previous.session.handle,
    });
    expect(await send("servicesConnect", base)).toMatchObject({
      ok: false,
      error: expect.stringContaining("callback"),
    });
    expect(exchange).not.toHaveBeenCalled();
    validState = true;
    expect(await send("servicesConnect", base)).toMatchObject({
      ok: true,
      data: { base, handle: "LinkedPlayer" },
    });
    database.listings.set("private", { fetchedAt: Date.now() });
    const next = "https://test.example.com/other";
    defaultBaseUrl = next;
    installServicesBackground();
    expect((await send("servicesStatus")).data).toEqual({ base: next });
    expect(database.connection.session).toBeUndefined();
    expect(database.listings.size).toBe(0);
    // A custom URL survives a release with a different default.
    await send("servicesSave", base);
    defaultBaseUrl = "https://new.example.com";
    installServicesBackground();
    expect((await send("servicesStatus")).data).toEqual({ base });
    expect((await send("servicesSave", "")).data).toEqual({
      base: defaultBaseUrl,
    });
    expect(await send("servicesSave", next)).toEqual({
      requestId: "test",
      ok: true,
      data: { base: next },
    });
    expect(database.connection.session).toBeUndefined();
    expect(database.listings.size).toBe(0);
  } finally {
    database.connection = previous;
  }
});

it("scopes Fusion snapshots to opted-in players, shares reads and revalidates the correct UTC day", async () => {
  database.cards.clear();
  let receive!: (
    m: unknown,
    sender: unknown,
    reply: (v: { ok: boolean; data?: unknown }) => void,
  ) => boolean;
  const storage: Record<string, unknown> = {};
  const requests: string[] = [];
  const today = new Date().toISOString();
  const day = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const catalog = {
    schemaVersion: 1,
    complete: true,
    revision: "c1",
    generatedAt: today,
    coverage: { Rare: 1 },
    families: [{ id: "animals.fish", name: "Fish", focusable: true }],
    subjects: [
      { id: "42", name: "Light", rarity: "Rare", families: ["animals.fish"], quests: ["sky"] },
    ],
  };
  const prices = {
    schemaVersion: 1,
    revision: "p1",
    reportDate: day,
    plainSalesOnly: true,
    prices: { "42": { sales: 3, volume: 60, estimated: true, sourceDate: day } },
  };
  const bucket = {
    get: async (key: string) => ({ [key]: structuredClone(storage[key]) }),
    set: async (patch: Record<string, unknown>) => {
      Object.assign(storage, patch);
    },
    remove: async (key: string) => {
      delete storage[key];
    },
  };
  vi.stubGlobal("chrome", {
    storage: { session: bucket, local: bucket },
    runtime: {
      id: "fixture",
      getManifest: () => ({ version: "2.5.17" }),
      getURL: (path: string) => "chrome-extension://fixture/" + path,
      onMessage: {
        addListener: (fn: typeof receive) => {
          receive = fn;
        },
      },
    },
    tabs: { query: async () => [] },
  });
  let offline = false;
  vi.stubGlobal("fetch", async (url: string, options?: RequestInit) => {
    if (url.endsWith("services-config.json"))
      return Response.json({ defaultBaseUrl: "https://default.example.com" });
    if (url.endsWith("card-cache-config.json"))
      return Response.json({ retentionDays: 30, freshnessSeconds: 300 });
    const headers = new Headers(options?.headers);
    expect(headers.get("Authorization")).toBe("Bearer fixture");
    expect(headers.get("X-KosMore-Version")).toBe("2.5.17");
    requests.push(url);
    if (url.endsWith("/v1/cards/details")) {
      const batch = JSON.parse(String(options?.body));
      expect(batch.ids).toEqual(["42"]);
      expect(batch.includeMyListings).toBeFalsy();
      const row = serviceRow("42");
      Object.assign(row.details.card, { families: [{ id: "animals.fish", name: "Fish" }] });
      return Response.json({ cards: [row] });
    }
    if (offline) return new Response(null, { status: 503 });
    if (headers.get("If-None-Match") === '"c1"') return new Response(null, { status: 304 });
    if (url.endsWith("/family-catalog"))
      return Response.json(catalog, { headers: { ETag: '"c1"' } });
    return Response.json(prices);
  });
  installServicesBackground();
  const send = (op = "fusionCatalog", account = "fixtureplayer", path = "/fusion") =>
    new Promise<{ ok: boolean; data?: unknown }>((resolve) => {
      expect(
        receive(
          { op, account, requestId: "focus" },
          { id: "fixture", frameId: 0, url: "https://kosmora.io" + path, tab: { id: 4 } },
          resolve,
        ),
      ).toBe(true);
    });
  expect((await send()).ok).toBe(false);
  storage["kosmore.settings"] = {
    schemaVersion: 1,
    focusAccounts: { fixtureplayer: { enabled: true }, other: { enabled: true } },
  };
  expect((await send("fusionCatalog", "other")).ok).toBe(false);
  expect(requests).toHaveLength(0);
  const result = await Promise.all([send(), send()]);
  expect(result.map((x) => x.data)).toEqual([catalog, catalog]);
  expect((await send()).data).toEqual(catalog);
  expect(requests).toHaveLength(1);
  Object.assign(storage["kosmore.fusionSnapshot.catalog"] as object, { until: 0 });
  expect((await send()).data).toEqual(catalog);
  expect(requests).toHaveLength(2);
  expect((await send("fusionPrices")).data).toEqual(prices);
  const cache = storage["kosmore.fusionSnapshot.prices"] as { value: { reportDate: string } };
  cache.value.reportDate = "2000-01-01";
  offline = true;
  expect((await send("fusionPrices")).ok).toBe(false);
  expect(requests).toHaveLength(4);
  const chases = (account = "fixtureplayer") =>
    new Promise<{ ok: boolean; data?: unknown }>((resolve) => {
      expect(
        receive(
          { op: "fusionChases", account, ids: ["42", "42"], requestId: "chases" },
          { id: "fixture", url: "chrome-extension://fixture/options.html#fusion" },
          resolve,
        ),
      ).toBe(true);
    });
  expect((await chases()).ok).toBe(false);
  storage["kosmore.settings"] = {
    schemaVersion: 1,
    fusionSettingsEnabled: false,
    focusAccounts: {
      fixtureplayer: { chase: true },
      other: { enabled: true, chase: true },
    },
  };
  expect((await chases("other")).ok).toBe(false);
  expect(requests).toHaveLength(4);
  const details = await chases();
  expect(details.data).toEqual([
    {
      id: "42",
      name: "Northern Lights",
      rarity: "Legendary",
      families: ["animals.fish"],
      familyNames: { "animals.fish": "Fish" },
      quests: [],
    },
  ]);
  expect((await chases()).data).toEqual(details.data);
  expect(requests.slice(4)).toEqual(["https://services.example.com/test/v1/cards/details"]);
  expect((await send()).ok).toBe(false);
  expect((await send("fusionCatalog", "fixtureplayer", "/packs")).data).toEqual(catalog);
  storage["kosmore.settings"] = { schemaVersion: 1, packOpeningsEnabled: false };
  expect((await send("fusionCatalog", "fixtureplayer", "/packs")).ok).toBe(false);
});
