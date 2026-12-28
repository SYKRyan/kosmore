import { describe, it, expect } from "vitest";
import { serviceRow } from "../fixtures/services";
import { parseServicesCard, parseServicesListings } from "../../src/shared/services";
import {
  copyMarket,
  marketHistory,
  originalCopy,
  personalRows,
  personalPrices,
} from "../../src/shared/market-selection";
import { marketValues, discountBase } from "../../src/shared/pricing-card";
import { summarizeAuctions } from "../../src/shared/auction-summary";

const shiny = { veil: true, fullArt: false };
const fullArt = { veil: false, fullArt: true };
const now = Date.parse("2026-11-21T00:00:00Z");
function mixed() {
  const { details, myListings } = serviceRow("42", now);
  const first = {
    ...details.sales.plain,
    last30Days: { count: 1, median: "51000000" },
    low: "51000000",
    high: "51000000",
    lastSale: { ...details.sales.plain.lastSale, price: "51000000", numberOne: true },
  };
  const auction = { ...details.auctions[0], finish: "shiny" };
  const card = parseServicesCard(
    {
      ...details,
      auctions: [
        { ...auction, numberOne: true, price: "99000000" },
        { ...auction, numberOne: false },
        { ...auction, finish: "fullart", price: "150000000" },
      ],
      sales: { ...details.sales, shiny: details.sales.plain, numberOne: first },
      history: {
        ...details.history,
        numberOne: [{ ...details.history.plain[0], median: "51000000" }],
      },
    },
    "42",
  );
  const listings = parseServicesListings([{ ...myListings[0], numberOne: true }], "42");
  return { card, listings, until: now + 60000, listingsUntil: now + 60000, stale: false };
}
describe("original copy markets", () => {
  it("keeps the one original identity across finishes and ignores Full Art serial one", () => {
    const original = { variant: shiny, serial: 1, id: "AB" };
    const fa = { variant: fullArt, serial: 1, id: "CD" };
    expect(originalCopy([fa, original])).toBe("ab");
    expect(originalCopy([fa])).toBeUndefined();
    expect(originalCopy([original, { ...original, id: "EF" }])).toBeUndefined();
    expect(copyMarket(original)).toBe("veil#1");
    expect(copyMarket(fa)).toBe("fullart");
    expect(copyMarket({ ...original, serial: 2, numberOne: true })).toBe("veil");
  });
  it("projects shared #1 history onto the original Shiny and keeps ordinary auctions separate", () => {
    const view = mixed(),
      data = { view, asOf: now };
    expect(marketValues("veil", true, data)).toMatchObject({
      Median: 51000000n,
      LowSale: 51000000n,
      HighSale: 51000000n,
      LastSale: 51000000n,
      LowestListed: 99000000n,
    });
    expect(marketHistory("veil#1", view.card)?.daily?.[0].median).toBe("51000000");
    expect(marketValues("veil", undefined, data)).toMatchObject({
      Median: 6500000n,
      LowestListed: 7500000n,
      LastSale: 6500000n,
    });
    expect(marketValues("fullart", true, data)).toMatchObject({
      LowestListed: 150000000n,
      Median: null,
    });
    expect(summarizeAuctions(view, view, "veil", now)).toMatchObject({
      count: 1,
      lowestIsYours: false,
      highlight: undefined,
    });
    expect(summarizeAuctions(view, view, "veil#1", now)).toMatchObject({
      count: 1,
      lowestIsYours: true,
      lowestListing: { soleOwnListing: true },
    });
  });
  it("preserves legacy rows without borrowing ordinary prices for the original", () => {
    const { details } = serviceRow("42");
    const card = parseServicesCard(details, "42");
    const data = { view: { card, until: now + 100, stale: false }, asOf: now };
    expect(marketValues("plain", true, data)).toMatchObject({
      Median: null,
      LowestListed: null,
      LastSale: null,
    });
    expect(marketValues("plain", undefined, data)).toMatchObject({
      Median: 6500000n,
      LowestListed: 7500000n,
    });
    details.sales.plain.lastSale.numberOne = true;
    const flagged = parseServicesCard(details, "42");
    expect(marketHistory("plain#1", flagged)?.lastSale?.price).toBe("6500000");
    expect(marketHistory("plain", flagged)?.lastSale).toBeUndefined();
  });
  it("ignores a malformed optional bucket without hiding ordinary data", () => {
    const { details } = serviceRow("42");
    const card = parseServicesCard(
      {
        ...details,
        sales: { ...details.sales, numberOne: details.sales.plain },
        history: { ...details.history, numberOne: [] },
      },
      "42",
    );
    expect(card.numberOneMarket).toBeUndefined();
    expect(card.markets.plain.median).toBe("6500000");
  });
  it("never reuses an older local duplicate after a linked browser classified that auction", () => {
    const local = { id: "a", submittedAt: 40, startPrice: "940" };
    const synced = { ...local, finish: "veil" as const, numberOne: true };
    const exact = {
      id: "b",
      submittedAt: 10,
      startPrice: "15",
      finish: "plain" as const,
      numberOne: false,
    };
    const legacy = { id: "c", submittedAt: 25, startPrice: "30" };
    const { best } = personalPrices([local, exact, legacy, synced]);
    expect(best["veil#1"]?.startPrice).toBe("940");
    expect(best.plain?.startPrice).toBe("15");
    expect(best.veil?.startPrice).toBe("30");
    expect(personalPrices([local, synced]).best.fullart).toBeUndefined();
  });
  it("uses compatible legacy failures only in the absence of verified history and respects intervening sales", () => {
    const legacy = { id: "1", group: "unsold", startPrice: "42" } as const;
    const first = { ...legacy, finish: "veil", numberOne: true } as const;
    const unrelated = { ...first, numberOne: false, group: "sold" } as const;
    expect(discountBase(personalRows("veil#1", [first, unrelated, first]), 2)).toBe("42");
    expect(
      discountBase(
        personalRows("veil#1", [first, { ...legacy, group: "sold" as const }, first]),
        2,
      ),
    ).toBeUndefined();
    expect(discountBase(personalRows("veil#1", [first, legacy]), 2)).toBeUndefined();
    expect(discountBase(personalRows("veil#1", [legacy, legacy]), 2)).toBe("42");
  });
});
