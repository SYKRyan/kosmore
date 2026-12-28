import {
  marketFinish,
  marketKey,
  matchesMarket,
  numbered,
  numbering,
  type MarketKey,
} from "../shared/market-selection";
import { activeAuctionSummary } from "./auctions";
import {
  listingPath,
  nextListingLimits,
  parseListingBatch,
  type PersonalListing,
} from "./my-listings";
import { finishOf } from "../shared/sale-observations";
import type { OwnedCopy } from "../shared/types";
export interface Candidate extends PersonalListing {
  serial?: number;
  competitor?: string;
  rivalId?: string;
  rivalEnds?: string;
  currentPrice?: string;
}
export function eligibleListing(row: Candidate, now = Date.now()) {
  return (
    !!row.copyId &&
    row.group === "selling" &&
    row.state === "open" &&
    Date.parse(row.endsAt) > now &&
    row.bids === 0 &&
    !!row.competitor &&
    !!row.rivalId &&
    Date.parse(row.rivalEnds ?? "") > now &&
    BigInt(row.competitor) < BigInt(row.startPrice)
  );
}
export async function listingChoices(
  subject: string,
  name: string,
  key: MarketKey,
  account: string,
  copies: OwnedCopy[],
  read: (p: string) => Promise<unknown>,
  verifyRivals: boolean,
) {
  const finish = marketFinish(key);
  let limits = { selling: 50, sold: 1, unsold: 1 };
  for (;;) {
    const page = parseListingBatch(await read(listingPath(limits)), account, limits);
    if (page.counts.selling < page.totals.selling) {
      const next = nextListingLimits(page, ["selling"]);
      if (next.selling <= limits.selling) throw Error("Incomplete listing history.");
      limits = next;
      continue;
    }
    const mine = page.listings
      .map((r) => {
        const copy = copies.find(
          (c) =>
            c.auctionId === r.id && c.subjectId === subject && (!r.copyId || c.id === r.copyId),
        );
        return { ...r, numberOne: copy ? (numbering(copy) ?? r.numberOne) : r.numberOne };
      })
      .filter(
        (r) =>
          r.group === "selling" &&
          r.state === "open" &&
          r.subjectId === subject &&
          marketKey(r.finish, r.numberOne) === key &&
          Date.parse(r.endsAt) > Date.now(),
      );
    const offers =
      !numbered(key) && verifyRivals && mine.length && name.trim()
        ? (await activeAuctionSummary(subject, name, read)).listings.filter((o) =>
            matchesMarket(key, o),
          )
        : [];
    const rival = offers
      .filter(
        (o) =>
          o.otherSeller && o.otherSeller !== account && o.price && !mine.some((m) => m.id === o.id),
      )
      .sort((a, b) => (BigInt(a.price!) < BigInt(b.price!) ? -1 : 1))[0];
    return mine.map((r): Candidate => {
      const matches = copies.filter(
        (c) =>
          c.auctionId === r.id &&
          c.subjectId === subject &&
          c.finishKnown !== false &&
          finishOf(c.variant) === finish &&
          (!r.copyId || r.copyId === c.id),
      );
      const copy = matches.length === 1 ? matches[0] : undefined;
      return {
        ...r,
        copyId: copy?.id,
        serial: copy?.serial,
        currentPrice: offers.find((o) => o.id === r.id)?.price,
        competitor: rival?.price,
        rivalId: rival?.id,
        rivalEnds: rival?.endsAt,
      };
    });
  }
}
