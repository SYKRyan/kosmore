import { afterEach, it, expect, vi } from "vitest";
import { GameClient } from "../../src/kosmora/client";
import type { Candidate } from "../../src/kosmora/overlay-listings";
import { pricingValues } from "../../src/shared/pricing-card";
import { defaults } from "../../src/shared/settings";
import { ALBUM_FRESH_MS, ALBUM_RETAIN_MS, membershipAge } from "../../src/shared/album-cache";
import {
  ALBUM_A,
  ALBUM_B,
  COPY_A,
  COPY_B,
  OPENING,
  albums,
  card,
  me,
  opening,
} from "../fixtures/data";
import { serviceDetails } from "../fixtures/services";
import { parseServicesCard } from "../../src/shared/services";
import type { CardContext } from "../../src/shared/types";
afterEach(() => vi.unstubAllGlobals());
const canceledListing: Candidate = {
  id: ALBUM_A,
  subjectId: "42",
  copyId: COPY_A,
  group: "selling",
  finish: "plain",
  state: "open",
  startPrice: "17000000",
  endsAt: "2026-11-06T16:15:30.000Z",
};
const offer = { startPrice: "21250000", durationHours: 6, expectedFee: "2500000" };
it.each([{ id: COPY_B }, { veil: true }, { state: "listed" }, { inAlbum: { id: ALBUM_A } }])(
  "refuses to relist a changed or unavailable copy %o",
  async (change) => {
    const data = card();
    const fetcher = vi.fn(async (path: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.method).toBe("GET");
      return Response.json(
        path === "/api/me" ? me : { ...data, copies: [{ ...data.copies[0], ...change }] },
      );
    });
    const client = new GameClient(fetcher);
    await expect(
      client.relist(canceledListing, "fixtureplayer", offer, new AbortController().signal),
    ).rejects.toThrow("original copy");
    expect(fetcher.mock.calls.map(([path]) => path)).toEqual(["/api/me", "/api/collection/42"]);
  },
);
it.each([true, false])(
  "checks a lost relist receipt without replaying the POST (listed = %s)",
  async (listed) => {
    let attempts = 0;
    const client = new GameClient(async (path, init) => {
      if (path === "/api/me") return Response.json(me);
      if (path === "/api/collection/42") {
        const data = card();
        if (!attempts || !listed) return Response.json(data);
        return Response.json({
          ...data,
          copies: [{ ...data.copies[0], state: "listed", auction_id: ALBUM_B }],
        });
      }
      if (path === "/api/auctions/" + ALBUM_B)
        return Response.json({
          auction: { id: ALBUM_B, yours: true, startPrice: offer.startPrice },
        });
      expect(path).toBe("/api/auctions");
      expect(init?.method).toBe("POST");
      attempts++;
      throw new Error("Response lost");
    });
    const capture = vi.spyOn(client, "captureListings").mockResolvedValue();
    const result = client.relist(
      canceledListing,
      "fixtureplayer",
      offer,
      new AbortController().signal,
    );
    if (listed) {
      await result;
      expect(capture).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            auctionId: ALBUM_B,
            copyId: COPY_A,
            startPrice: offer.startPrice,
          }),
        ],
        expect.anything(),
      );
    } else {
      await expect(result).rejects.toThrow("Listing unconfirmed");
      expect(capture).not.toHaveBeenCalled();
    }
    expect(attempts).toBe(1);
  },
);
function serviceMessages(wait?: Promise<void>) {
  const send = vi.fn(async (message: { requestId: string; ids: string[] }) => {
    await wait;
    return {
      requestId: message.requestId,
      ok: true,
      data: Object.fromEntries(
        message.ids.map((id) => [
          id,
          {
            card: parseServicesCard(serviceDetails(id), id),
            stale: false,
            until: Date.now() + 300_000,
          },
        ]),
      ),
    };
  });
  vi.stubGlobal("chrome", { runtime: { sendMessage: send } });
  return send;
}

it("honors server throttling without retrying or sending further requests during the cooldown", async () => {
  const fetcher = vi.fn(async () =>
    Response.json({ code: "rate_limited" }, { status: 429, headers: { "Retry-After": "10" } }),
  );
  const client = new GameClient(fetcher as typeof fetch);
  await expect(client.account()).rejects.toThrow("rate limiting");
  await expect(client.account()).rejects.toThrow("rate limiting");
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("briefly caches display account checks while actions still verify the server", async () => {
  let handle = me.handle;
  const fetcher = vi.fn(async () => Response.json({ ...me, handle }));
  const client = new GameClient(fetcher as typeof fetch);
  await Promise.all([client.account(undefined, false), client.account(undefined, false)]);
  await client.account(undefined, false);
  expect(fetcher).toHaveBeenCalledTimes(1);
  handle = "OtherAccount";
  expect((await client.account()).key).toBe("otheraccount");
  expect(fetcher).toHaveBeenCalledTimes(2);
});
it("discards private responses that started without a verified owner without asking Kosmora to verify", async () => {
  const fetcher = vi.fn(async () => Response.json(me));
  const sendMessage = vi.fn(async () => true);
  vi.stubGlobal("chrome", { runtime: { sendMessage } });
  const client = new GameClient(fetcher as typeof fetch);
  const started = Date.now() - 1000;
  const receipt = {
    auctionId: COPY_A,
    subjectId: "42",
    startPrice: "1000000",
    submittedAt: started,
  };
  client.observeIdentity(me);
  await client.cachePricingCollection(card(), true, started);
  await client.receivePackData({ kind: "opening", data: opening, startedAt: started }, true);
  await client.captureListings([receipt], { confirmedAt: Date.now() });
  expect(fetcher).not.toHaveBeenCalled();
  expect(sendMessage).not.toHaveBeenCalled();
  await client.account();
  // A response that crosses the verification boundary still has an uncertain owner.
  await client.cachePricingCollection(card(), true, started);
  await client.receivePackData({ kind: "opening", data: opening, startedAt: started }, true);
  await client.captureListings([receipt], { confirmedAt: Date.now() });
  expect(sendMessage).not.toHaveBeenCalled();
  expect(fetcher).toHaveBeenCalledTimes(1);
  await client.cachePricingCollection(card(), true, Date.now());
  expect(sendMessage).toHaveBeenCalledWith(
    expect.objectContaining({ op: "pricingCollectionObserved", account: "fixtureplayer" }),
  );
});
it("loads a saved starting price for HasMyLastListing only from the active account", async () => {
  let handle = "First";
  const sendMessage = vi.fn(async (msg: { account: string }) => [
    msg.account === "first" ? { myLast: "12500000" } : {},
  ]);
  vi.stubGlobal("chrome", { runtime: { sendMessage } });
  const client = new GameClient(
    vi.fn(async () => Response.json({ ...me, handle })) as typeof fetch,
  );
  const target = {
    subjectId: "42",
    name: "A",
    rarity: "Rare",
    numberOne: false,
    variant: { veil: false, fullArt: false },
  };
  for (handle of ["First", "Second"]) {
    await client.account();
    const data = await client.pricingData(
      target,
      new Set(["Card.HasMyLastListing"]),
      5,
      new AbortController().signal,
    );
    const values = pricingValues(target, data, defaults());
    expect(values["Card.HasMyLastListing"]).toBe(handle === "First");
    expect(values["Card.MyLastListing"]).toBe(handle === "First" ? 12500000n : null);
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        op: "policySnapshots",
        account: handle.toLowerCase(),
        targets: [target],
      }),
    );
  }
});
it("discards late private reads from an account that changed during loading", async () => {
  let handle = me.handle;
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    if (String(input) === "/api/me") return Response.json({ ...me, handle });
    await held;
    return Response.json(card());
  });
  serviceMessages(held);
  const client = new GameClient(fetcher as typeof fetch);
  await client.account();
  const pending = client.insights("42");
  const rejected = expect(pending).rejects.toThrow("account changed");
  handle = "OtherAccount";
  await client.account();
  release();
  await rejected;
  await client.insights("42");
  expect(
    fetcher.mock.calls.filter(([path]) => String(path).startsWith("/api/collection/")),
  ).toHaveLength(0);
});
it("bounds concurrent network reads and stops queued fetches after a server cooldown", async () => {
  const releases: (() => void)[] = [];
  let active = 0,
    peak = 0;
  const fetcher = vi.fn(async () => {
    peak = Math.max(peak, ++active);
    await new Promise<void>((resolve) => releases.push(resolve));
    active--;
    return Response.json({}, { status: 429, headers: { "Retry-After": "30" } });
  });
  const client = new GameClient(fetcher as typeof fetch);
  const tasks = Promise.allSettled(
    Array.from({ length: 10 }, (_, i) => client["read"]("/collection/" + (i + 1))),
  );
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
  for (const release of releases) release();
  const results = await tasks;
  expect(results.every((result) => result.status === "rejected")).toBe(true);
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(peak).toBe(3);
});
it("an added count of one confirms membership with one POST and no membership GET", async () => {
  const h = harness();
  serviceMessages();
  const client = h.client;
  await client.observeCardDetails(card());
  const history = await client.history("42", "plain");
  await client.albums("42");
  await client.add(ALBUM_A, albumCard(), "fixtureplayer", COPY_A);
  expect(await client.history("42", "plain")).toEqual(history);
  expect((await client.albums("42"))[0].contains).toBe(true);
  expect(h.posts()).toBe(1);
  expect(h.membershipReads()).toBe(0);
});
function albumCard(): CardContext {
  return {
    subjectId: "42",
    name: "Northern Lights",
    variant: { veil: false, fullArt: false },
    surface: "page",
    openingIds: [],
    anchor: document.body,
  };
}
function harness({
  inventory = card().copies,
  contains = false,
  timeout = false,
  full = false,
  denied = false,
  other = false,
  missingAlbum = false,
  unknownMembership = false,
  removeFailure = false,
  removeNoChange = false,
} = {}) {
  let added = contains,
    posts = 0,
    deletes = 0;
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    if (init?.method === "DELETE") {
      deletes++;
      // Kosmora's JSON transport sends {} even when the caller supplies no payload.
      if (init.body !== "{}") return Response.json({ code: "invalid_json" }, { status: 400 });
      if (removeFailure) return Response.json({ error: "unavailable" }, { status: 503 });
      if (!removeNoChange) added = false;
      if (timeout) throw new TypeError("network failed after commit");
      return Response.json({ position: 1, copyId: COPY_B });
    }
    if (init?.method === "POST") {
      posts++;
      if (denied) return Response.json({}, { status: 403 });
      if (full) return Response.json({}, { status: 409 });
      const count = added ? 0 : 1;
      added = true;
      if (timeout) throw new TypeError("network failed after commit");
      return Response.json({ added: count });
    }
    if (path === "/api/me")
      return Response.json({
        ...me,
        handle: other ? "OtherAccount" : me.handle,
      });
    if (path.startsWith("/api/collection/")) return Response.json({ ...card(), copies: inventory });
    if (path.startsWith("/api/albums")) {
      const d = albums(added, full ? 2000 : undefined);
      if (unknownMembership) delete (d.albums[0] as { contains?: boolean }).contains;
      if (missingAlbum) d.albums = [];
      return Response.json(d);
    }
    if (path.startsWith("/api/openings/")) return Response.json(opening);
    throw Error(path);
  });
  return {
    client: new GameClient(fetcher as typeof fetch),
    fetcher,
    posts: () => posts,
    deletes: () => deletes,
    membershipReads: () =>
      fetcher.mock.calls.filter(([path]) => String(path).startsWith("/api/albums?contains="))
        .length,
  };
}
it("removes the exact album subject without requiring a selected or currently owned copy", async () => {
  const h = harness({ contains: true });
  await h.client.remove(ALBUM_A, "00042", "fixtureplayer");
  expect(h.deletes()).toBe(1);
  expect(h.posts()).toBe(0);
  const deletion = h.fetcher.mock.calls.find(([, init]) => init?.method === "DELETE")!;
  expect(deletion[0]).toBe(`/api/albums/${ALBUM_A}/items/42`);
  expect(deletion[1]?.body).toBe("{}");
  expect(deletion[1]?.headers).toMatchObject({
    "x-kosmora": "1",
    "Content-Type": "application/json",
  });
  expect(h.fetcher.mock.calls.some(([path]) => String(path).startsWith("/api/collection/"))).toBe(
    false,
  );
});
it("confirms a committed removal after a lost response without retrying DELETE", async () => {
  const h = harness({ contains: true, timeout: true });
  await h.client.remove(ALBUM_A, "42", "fixtureplayer");
  expect(h.deletes()).toBe(1);
  expect(h.posts()).toBe(0);
});
it("does not remove an absent subject or write after unverified membership or an account change", async () => {
  const absent = harness();
  await absent.client.remove(ALBUM_A, "42", "fixtureplayer");
  expect(absent.deletes()).toBe(0);
  for (const options of [{ other: true }, { missingAlbum: true }, { unknownMembership: true }]) {
    const h = harness({ contains: true, ...options });
    await expect(h.client.remove(ALBUM_A, "42", "fixtureplayer")).rejects.toThrow();
    expect(h.deletes()).toBe(0);
    expect(h.posts()).toBe(0);
  }
});
it("rejects invalid removal identifiers and never reports an unconfirmed removal as success", async () => {
  const h = harness({ contains: true });
  await expect(h.client.remove("bad", "42", "fixtureplayer")).rejects.toThrow();
  await expect(h.client.remove(ALBUM_A, "42/anything", "fixtureplayer")).rejects.toThrow();
  expect(h.fetcher).not.toHaveBeenCalled();
  for (const options of [{ removeFailure: true }, { removeNoChange: true }]) {
    const failed = harness({ contains: true, ...options });
    await expect(failed.client.remove(ALBUM_A, "42", "fixtureplayer")).rejects.toThrow();
    expect(failed.deletes()).toBe(1);
    expect(failed.posts()).toBe(0);
  }
});
it("serializes removals and additions for the same album subject", async () => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let contains = true;
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === "DELETE") {
      await held;
      contains = false;
      return Response.json({});
    }
    return Response.json(String(input) === "/api/me" ? me : albums(contains));
  });
  const client = new GameClient(fetcher as typeof fetch);
  const pending = client.remove(ALBUM_A, "42", "fixtureplayer");
  await expect(client.remove(ALBUM_A, "42", "fixtureplayer")).rejects.toThrow(
    "already in progress",
  );
  await expect(client.add(ALBUM_A, albumCard(), "fixtureplayer", COPY_A)).rejects.toThrow(
    "already in progress",
  );
  release();
  await pending;
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === "DELETE")).toHaveLength(1);
});
it("a duplicate add confirms membership with one POST and no membership GET", async () => {
  const h = harness({ contains: true });
  await h.client.observeCardDetails(card());
  const result = await h.client.add(ALBUM_A, albumCard(), "fixtureplayer", COPY_A);
  expect(result.outcome).toBe("present");
  expect(h.posts()).toBe(1);
  expect((await h.client.albums("42"))[0].contains).toBe(true);
  expect(h.membershipReads()).toBe(0);
});
it("ages membership at both exact boundaries without extending either window on reads", async () => {
  vi.useFakeTimers();
  try {
    const at = Date.now();
    const h = harness();
    await h.client.account();
    await h.client.observeAlbums(albums(true), at, "42");
    for (const [elapsed, age] of [
      [0, "fresh"],
      [ALBUM_FRESH_MS - 1, "fresh"],
      [ALBUM_FRESH_MS, "stale"],
      [ALBUM_RETAIN_MS - 1, "stale"],
      [ALBUM_RETAIN_MS, "unknown"],
    ] as const) {
      vi.setSystemTime(at + elapsed);
      const tile = (await h.client.albums("42"))[0];
      expect(tile.confirmedAt).toBe(at);
      expect(membershipAge(tile.confirmedAt)).toBe(age);
    }
    expect(h.membershipReads()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
it("a stale positive removal checks once and skips DELETE when already absent", async () => {
  vi.useFakeTimers();
  try {
    const h = harness();
    await h.client.account();
    const at = Date.now();
    await h.client.observeAlbums(albums(true), at, "42");
    vi.setSystemTime(at + ALBUM_FRESH_MS);
    await h.client.remove(ALBUM_A, "42", "fixtureplayer");
    expect(h.membershipReads()).toBe(1);
    expect(h.deletes()).toBe(0);
    expect((await h.client.albums("42"))[0].contains).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});
it("reuses the Settings catalog until five minutes after the list request", async () => {
  vi.useFakeTimers();
  try {
    const at = Date.now();
    const h = harness();
    const listReads = () => h.fetcher.mock.calls.filter(([path]) => path === "/api/albums").length;
    await h.client.albums();
    vi.setSystemTime(at + ALBUM_FRESH_MS - 1);
    expect((await h.client.albums("42"))[0].contains).toBeUndefined();
    expect(listReads()).toBe(1);
    vi.setSystemTime(at + ALBUM_FRESH_MS);
    await h.client.albums("43");
    expect(listReads()).toBe(2);
    expect(h.membershipReads()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
it("isolates catalog and evidence on account switch and ignores late observations from the previous session", async () => {
  vi.useFakeTimers();
  try {
    let handle = "A";
    const fetcher = vi.fn(async (url: RequestInfo | URL) =>
      Response.json(
        String(url) === "/api/me"
          ? { ...me, handle }
          : { albums: [{ id: ALBUM_A, name: handle, items: 3 }] },
      ),
    );
    const client = new GameClient(fetcher as typeof fetch);
    await client.account();
    const at = Date.now();
    await client.observeAlbums(albums(true), at, "42");
    expect((await client.albums("42"))[0]).toMatchObject({
      contains: true,
      name: "Space & discovery",
    });
    vi.setSystemTime(at + 100);
    handle = "B";
    await client.account();
    await client.observeAlbums(albums(true), at, "42");
    const b = (await client.albums("42"))[0];
    expect(b.name).toBe("B");
    expect(b.contains).toBeUndefined();
    vi.setSystemTime(at + 200);
    handle = "A";
    await client.account();
    expect((await client.albums("42"))[0].confirmedAt).toBe(at);
    expect(fetcher.mock.calls.filter(([url]) => String(url).startsWith("/api/albums"))).toEqual([
      ["/api/albums", expect.anything()],
    ]);
  } finally {
    vi.useRealTimers();
  }
});
it("uses only the explicit add endpoint and confirms a timeout without repeating the write", async () => {
  const h = harness({ timeout: true });
  await h.client.observeCardDetails(card());
  await h.client.add(ALBUM_A, albumCard(), "fixtureplayer", COPY_A);
  expect(h.posts()).toBe(1);
  const write = h.fetcher.mock.calls.find(([, i]) => i?.method === "POST")!;
  expect(write[0]).toBe(`/api/albums/${ALBUM_A}/items`);
  expect(h.membershipReads()).toBe(1);
  expect(JSON.parse(write[1]!.body as string)).toEqual({
    subjectIds: ["42"],
    copyId: COPY_A,
  });
});
it("reports a server rejection for a full album without repeating the write", async () => {
  const h = harness({ full: true });
  await h.client.observeCardDetails(card());
  await expect(h.client.add(ALBUM_A, albumCard(), "fixtureplayer", COPY_A)).rejects.toMatchObject({
    status: 409,
  });
  expect(h.posts()).toBe(1);
  expect((await h.client.albums("42"))[0].contains).toBe(false);
});
it("a definitive rejection uses one POST and no reconciliation read", async () => {
  const h = harness({ denied: true });
  await expect(h.client.add(ALBUM_A, albumCard(), "fixtureplayer", COPY_A)).rejects.toMatchObject({
    status: 403,
  });
  expect(h.posts()).toBe(1);
  expect(h.membershipReads()).toBe(0);
});
it("rejects unowned copies and account switches before writing", async () => {
  for (const opts of [{ other: true }, {}]) {
    const h = harness(opts);
    await h.client.observeCardDetails(card());
    await expect(
      h.client.add(ALBUM_A, albumCard(), "fixtureplayer", opts.other ? COPY_A : COPY_B),
    ).rejects.toThrow();
    expect(h.posts()).toBe(0);
  }
});
it.each([
  { slot: 0, manual: undefined, expected: COPY_A },
  { slot: 0, manual: COPY_B, expected: COPY_B },
  { slot: 1, manual: undefined, expected: COPY_B },
])(
  "uses the cached slot or explicit override with one ownership check and one POST ($slot, $manual)",
  async ({ slot, manual, expected }) => {
    const first = card().copies[0];
    const h = harness({ inventory: [first, { ...first, id: COPY_B, acquired_at: "2026-12-01" }] });
    await h.client.account();
    await h.client.receivePackData({ kind: "opening", data: opening });
    h.fetcher.mockClear();
    const context: CardContext = {
      ...albumCard(),
      surface: "summary",
      openingIds: [opening.id],
      entryIndex: slot,
    };
    await h.client.add(ALBUM_A, context, "fixtureplayer", manual);
    expect(h.fetcher.mock.calls.map(([path]) => path)).toEqual([
      "/api/me",
      "/api/collection/42",
      `/api/albums/${ALBUM_A}/items`,
    ]);
    expect(JSON.parse(String(h.fetcher.mock.calls[2][1]?.body))).toEqual({
      subjectIds: ["42"],
      copyId: expected,
    });
  },
);
it("does not post when the inspected copy is gone and every remaining copy is unavailable", async () => {
  const h = harness({ inventory: [{ ...card().copies[0], state: "escrow" }] });
  const result = await h.client.add(ALBUM_A, { ...albumCard(), copyId: COPY_B }, "fixtureplayer");
  expect(result.outcome).toBe("unavailable");
  expect(h.posts()).toBe(0);
});
it("resolves repeated subjects by verified opening slot plus identity", async () => {
  const h = harness();
  await h.client.account();
  await h.client.receivePackData({ kind: "opening", data: opening });
  await h.client.observeCardDetails({
    ...card(),
    copies: [...card().copies, { ...card().copies[0], id: COPY_B }],
  });
  const ctx = {
    subjectId: "42",
    name: "Northern Lights",
    anchor: document.body,
    surface: "summary",
    openingIds: [opening.id],
    entryIndex: 1,
    variant: { veil: false, fullArt: false },
  } as CardContext;
  expect((await h.client.tooltipCopies(ctx, "fixtureplayer", true)).chosen?.id).toBe(COPY_B);
  expect(
    (await h.client.tooltipCopies({ ...ctx, entryIndex: undefined }, "fixtureplayer", true)).chosen,
  ).toBeUndefined();
  expect(h.fetcher.mock.calls.map(([path]) => path)).toEqual(["/api/me"]);
});

it("requires the selected pack slot to match even when only one other owned copy is cached", async () => {
  const h = harness();
  await h.client.account();
  const ctx: CardContext = {
    subjectId: "42",
    name: "Northern Lights",
    anchor: document.body,
    surface: "summary",
    openingIds: [opening.id],
    entryIndex: 0,
    variant: { veil: false, fullArt: false },
  };
  expect((await h.client.tooltipCopies(ctx, "fixtureplayer", false)).copies).toBeUndefined();
  expect(h.fetcher).toHaveBeenCalledTimes(1);
  expect((await h.client.tooltipCopies(ctx, "fixtureplayer", true)).chosen?.id).toBe(COPY_A);
  const other = await h.client.tooltipCopies({ ...ctx, entryIndex: 1 }, "fixtureplayer", false);
  expect(other.chosen).toBeUndefined();
  expect(other.problem).toContain("Choose an owned copy");
  expect(other.copies?.map((copy) => copy.id)).toEqual([COPY_A]);
  expect(h.fetcher.mock.calls.map(([path]) => path)).toEqual([
    "/api/me",
    "/api/openings/" + opening.id,
    "/api/collection/42",
  ]);
});

it("uses the only confirmed copy for a recap album shortcut without fetching the opening", async () => {
  const h = harness();
  await h.client.account();
  await h.client.observeCardDetails(card());
  const context: CardContext = {
    subjectId: "42",
    name: "Northern Lights",
    anchor: document.body,
    surface: "summary",
    openingIds: [opening.id],
    variant: { veil: false, fullArt: false },
  };
  const result = await h.client.tooltipCopies(context, "fixtureplayer", true);
  expect(result.chosen?.id).toBe(COPY_A);
  expect(h.fetcher.mock.calls.map(([path]) => path)).toEqual(["/api/me"]);
});

it("a newly opened tooltip tab resolves the observed slot and owned copies using only extension storage", async () => {
  const h = harness();
  await h.client.account();
  const copies = [COPY_A, COPY_B].map((id) => ({
    id,
    subjectId: "42",
    state: "available",
    variant: { veil: false, fullArt: false },
  }));
  const sendMessage = vi.fn(async () => ({
    id: COPY_B,
    copies,
    complete: true,
    openingKnown: true,
  }));
  vi.stubGlobal("chrome", { runtime: { sendMessage } });
  try {
    const context: CardContext = {
      subjectId: "42",
      name: "Northern Lights",
      anchor: document.body,
      surface: "summary",
      openingIds: [opening.id],
      entryIndex: 1,
      variant: copies[0].variant,
    };
    expect((await h.client.tooltipCopies(context, "fixtureplayer", true)).chosen?.id).toBe(COPY_B);
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ op: "tooltipObservation", account: "fixtureplayer" }),
    );
    expect(h.fetcher.mock.calls.map(([path]) => path)).toEqual(["/api/me"]);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("pages through family counts past Kosmora's 1000-family limit", async () => {
  const family = (i: number) => ({ id: `f${i}`, collected: i });
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "https://kosmora.io");
    if (url.pathname === "/api/me") return Response.json(me);
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const size = offset === 0 ? 1000 : 200;
    return Response.json({
      total: 1200,
      families: Array.from({ length: size }, (_, i) => family(offset + i)),
    });
  });
  const client = new GameClient(fetcher as typeof fetch);
  const counts = await client.familyCounts();
  expect(counts.size).toBe(1200);
  expect(counts.get("f1199")).toBe(1199);
  expect(
    fetcher.mock.calls.map(([input]) => String(input)).filter((u) => u.includes("/me/families")),
  ).toEqual([
    "/api/me/families?sort=closest&limit=1000",
    "/api/me/families?sort=closest&limit=1000&offset=1000",
  ]);
});

it("shares one card read between callers once the account is known", async () => {
  const fetcher = vi.fn(async (input: RequestInfo | URL) =>
    String(input) === "/api/me" ? Response.json(me) : Response.json(card("42")),
  );
  const client = new GameClient(fetcher as typeof fetch);
  await client.account(undefined, false);
  const messages = serviceMessages();
  // Fusion badges and card overlays reading the same card.
  await Promise.all([client.insights("42"), client.insights("42")]);
  expect(messages).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls.filter(([u]) => String(u) === "/api/collection/42")).toHaveLength(0);
});

it("queries only the requested family IDs and falls back if one is missing", async () => {
  const paths: URL[] = [];
  let omit = false;
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "https://kosmora.io");
    paths.push(url);
    if (url.pathname === "/api/me") return Response.json(me);
    const rows = [
      { id: "first", collected: 2 },
      { id: "second", collected: 3 },
    ];
    const ids = url.searchParams.get("ids");
    return Response.json({
      families: ids ? rows.filter((row) => !omit && ids.split(",").includes(row.id)) : rows,
      total: rows.length,
    });
  });
  const client = new GameClient(fetcher);
  await client.account();
  expect(await client.familyCountsFor(["second", "second"])).toEqual(new Map([["second", 3]]));
  expect(paths[1].searchParams.get("ids")).toBe("second");
  expect(paths[1].searchParams.get("limit")).toBe("1");
  omit = true;
  expect((await client.familyCountsFor(["first"])).get("first")).toBe(2);
  expect(paths[2].searchParams.get("ids")).toBe("first");
  expect(paths[3].searchParams.has("ids")).toBe(false);
});

it("coalesces concurrent pack inventory checks without another account request", async () => {
  const fetcher = vi.fn(async (_input: RequestInfo | URL) =>
    Response.json({ packs: [{ status: "ready", openingId: OPENING }] }),
  );
  const client = new GameClient(fetcher);
  expect(await Promise.all([client.readyPackIds(), client.readyPackIds()])).toEqual([
    [OPENING],
    [OPENING],
  ]);
  expect(fetcher.mock.calls.map(([input]) => input)).toEqual(["/api/packs/inventory"]);
});

it("uses Services for market counts, summaries and price chips without game requests", async () => {
  const requests = serviceMessages();
  const game = vi.fn(async () => {
    throw new Error("Unexpected Kosmora request");
  });
  const client = new GameClient(game as typeof fetch);
  const results = await Promise.all([
    client.hasSaleHistory("42", "plain"),
    client.hasSaleHistory("42", "veil"),
    client.activeAuctions("42", "plain"),
    client.lowestListing("42", "plain"),
    client.history("42", "plain"),
  ]);
  expect(results).toEqual([
    true,
    false,
    1,
    { price: "7500000", bids: 3 },
    expect.objectContaining({
      count: 1,
      median: "6500000",
      lastSale: expect.objectContaining({ price: "6500000" }),
    }),
  ]);
  expect(game).not.toHaveBeenCalled();
  expect(requests).toHaveBeenCalledTimes(1);
});

it("does not use the absence of a listing to infer an unsold outcome", async () => {
  const client = new GameClient();
  const signal = new AbortController().signal;
  const one = { id: "1", startPrice: "19", group: "unsold" } as const;
  const two = { id: "2", startPrice: "29", group: "unsold" } as const;
  const unknown = { id: "3", startPrice: "39" };
  expect(await client.discountListingPrice("42", "", 2, [one, two], signal)).toBe("19");
  expect(
    await client.discountListingPrice("42", "", 2, [one, unknown, two], signal),
  ).toBeUndefined();
  expect(
    await client.discountListingPrice("42", "", 1, [{ ...unknown, group: "selling" }, one], signal),
  ).toBeUndefined();
});
