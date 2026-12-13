import { afterEach, expect, it, vi } from "vitest";
import {
  countActiveAuctions,
  activeAuctionSummary,
  parseAuctionPage,
} from "../../src/kosmora/auctions";
import { GameClient } from "../../src/kosmora/client";
import { auction } from "../fixtures/auctions";
import { card, COPY_A, COPY_B, me } from "../fixtures/data";
import { myListing, myListingPage } from "../fixtures/my-listings";

const withoutListings = <T extends { listings: unknown }>({ listings: _listings, ...summary }: T) =>
  summary;

afterEach(() => vi.restoreAllMocks());

it("opens the displayed most-bid owned auction for the finish using its native ID", async () => {
  const rows = [
    myListing(1, "42", {
      state: "open",
      group: "selling",
      startPrice: "1",
      bids: 2,
      endsAt: "2099-01-01",
    }),
    myListing(2, "42", {
      state: "open",
      group: "selling",
      startPrice: "1",
      bids: 11,
      endsAt: "2099-01-01",
    }),
    myListing(3, "42", {
      state: "open",
      group: "selling",
      startPrice: "2",
      bids: 15,
      endsAt: "2099-01-01",
      veil: true,
    }),
  ];
  const detail = card();
  const copies = [COPY_A, COPY_B].map((id, i) => ({
    ...detail.copies[0],
    id,
    auction_id: rows[i].id,
    veil: false,
    fullArt: null,
  }));
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    if (input === "/api/me") return Response.json(me);
    if (input === "/api/collection/42") return Response.json({ ...detail, copies });
    expect(String(input)).toContain("/api/me/auctions?");
    return Response.json(myListingPage(rows));
  });
  const client = new GameClient(fetcher);
  const signal = new AbortController().signal;
  const displayed = {
    id: "a".repeat(24),
    finish: "plain" as const,
    startPrice: "1",
    endsAt: "2099-01-01",
    bids: 11,
  };
  expect(await client.ownAuctionFor("42", "plain", "fixtureplayer", signal, displayed)).toBe(
    rows[1].id,
  );
  expect(await client.ownAuctionFor("42", "plain", "fixtureplayer", signal)).toBe(rows[1].id);
  await expect(
    client.ownAuctionFor("42", "plain", "fixtureplayer", signal, {
      ...displayed,
      startPrice: "42",
    }),
  ).rejects.toThrow("no longer available");
  await expect(client.ownAuctionFor("42", "plain", "anotherplayer", signal)).rejects.toThrow(
    "account changed",
  );
});

it("finds the lowest current listing price using bids before starting prices and exact active subjects", async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce({
      items: [
        auction(1, "42", { startPrice: "1000000", bestBid: "25000000" }),
        auction(2, "43", { startPrice: "1" }),
        auction(3, "42", { startPrice: "1", state: "sold" }),
        auction(4, "42", {
          startPrice: "1",
          endsAt: new Date(Date.now() - 1000).toISOString(),
        }),
      ],
      nextOffset: 4,
    })
    .mockResolvedValueOnce({
      items: [
        auction(5, "42", { startPrice: "12000000", bestBid: null }),
        auction(6, "42", { startPrice: "9007199254740993123456" }),
      ],
      nextOffset: null,
    });
  const summary = await activeAuctionSummary("42", "Card", read);
  expect(summary).toMatchObject({ count: 3, lowestPrice: "12000000" });
  // Only exact-subject, open, unexpired listings are exposed for observation.
  expect(summary.listings.map((l) => l.id)).toEqual([1, 5, 6].map((n) => auction(n).id));
  expect(summary.listings[0]).toMatchObject({
    subjectId: "42",
    finish: "plain",
  });
});
it("keeps counts but omits a lowest price when any matching active listing has unavailable pricing", async () => {
  for (const price of [undefined, null, "hidden", -1]) {
    expect(
      withoutListings(
        await activeAuctionSummary("42", "Card", async () => ({
          items: [auction(1), auction(2, "42", { startPrice: price })],
          nextOffset: null,
        })),
      ),
    ).toEqual({ count: 2 });
  }
  expect(
    withoutListings(
      await activeAuctionSummary("42", "Card", async () => ({
        items: [],
        nextOffset: null,
      })),
    ),
  ).toEqual({ count: 0 });
  expect(
    withoutListings(
      await activeAuctionSummary("42", "Card", async () => ({
        items: [auction(1, "42", { startPrice: "0" })],
        nextOffset: null,
      })),
    ),
  ).toEqual({ count: 1, lowestPrice: "0" });
});

it("counts exact-card open listings across all pages and finishes without counting unrelated search matches or duplicate auctions", async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce({
      items: [auction(1), auction(2, "43"), auction(3, "42", { state: "sold" })],
      nextOffset: 3,
      total: 99,
    })
    .mockResolvedValueOnce({
      items: [
        auction(1),
        auction(4, "42", { veil: true }),
        auction(5, "42", { card: { subjectId: "42", fullArt: {} } }),
        auction(6, "42", { endsAt: new Date(Date.now() - 1000).toISOString() }),
      ],
      nextOffset: null,
      total: 99,
    });
  expect(await countActiveAuctions("00042", "A & B, C", read)).toBe(3);
  expect(read).toHaveBeenCalledTimes(2);
  const second = new URL(read.mock.calls[1][0], "https://kosmora.io");
  expect(second.searchParams.get("q")).toBe("A & B, C");
  expect(second.searchParams.get("sort")).toBe("ending");
  expect(second.searchParams.get("offset")).toBe("3");
});
it("returns zero only after a successful complete search", async () => {
  expect(
    await countActiveAuctions("42", "Card", async () => ({
      items: [],
      nextOffset: null,
      total: 0,
    })),
  ).toBe(0);
  const read = vi
    .fn()
    .mockResolvedValueOnce({ items: [auction(1)], nextOffset: 1 })
    .mockRejectedValueOnce(new Error("unavailable"));
  await expect(countActiveAuctions("42", "Card", read)).rejects.toThrow("unavailable");
});
it("rejects malformed results and pagination without returning a partial count", async () => {
  for (const page of [
    {},
    { items: [], nextOffset: -1 },
    { items: [], nextOffset: "1" },
    { items: [{ ...auction(1), card: null }], nextOffset: null },
    { items: [auction(1, "42", { endsAt: "invalid" })], nextOffset: null },
  ])
    expect(() => parseAuctionPage(page)).toThrow();
  await expect(
    countActiveAuctions("42", "Card", async () => ({
      items: [],
      nextOffset: 0,
    })),
  ).rejects.toThrow("result page");
});
it("filters elapsed auctions from the Services snapshot and refreshes the tab view on account changes", async () => {
  let handle = "FirstPlayer";
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    expect(input).toBe("/api/me");
    return Response.json({ handle });
  });
  const send = vi.fn(async ({ requestId }: { requestId: string; account: string }) => ({
    requestId,
    ok: true,
    data: {
      "42": {
        stale: false,
        listings: [],
        listingsUntil: Date.now() + 300_000,
        until: Date.now() + 300_000,
        card: {
          auctions: [
            { finish: "plain", price: "10", endsAt: "2000-01-01T00:00:00Z" },
            { finish: "veil", price: "2", endsAt: "2099-01-01T00:00:00Z" },
            { finish: "plain", price: "30", bids: 8, endsAt: "2099-01-01T00:00:00Z" },
            { finish: "plain", price: "20", bids: 1, endsAt: "2099-01-01T00:00:00Z" },
          ],
        },
      },
    },
  }));
  vi.stubGlobal("chrome", { runtime: { sendMessage: send } });
  try {
    const client = new GameClient(fetcher as typeof fetch);
    await client.account();
    expect(await client.activeAuctions("42", "plain")).toBe(2);
    expect(client.peekAuction("42", "plain")?.value.lowestListing).toEqual({
      price: "20",
      bids: 1,
    });
    expect(await client.lowestListing("42", "veil")).toEqual({ price: "2", bids: undefined });
    expect(await client.activeAuctions("42", "fullart")).toBe(0);
    handle = "SecondPlayer";
    await client.account();
    expect(client.peekAuction("42", "plain")).toBeUndefined();
    expect(await client.lowestListing("42", "plain")).toEqual({ price: "20", bids: 1 });
    expect(send.mock.calls.map(([call]) => call.account)).toEqual(["firstplayer", "secondplayer"]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});
