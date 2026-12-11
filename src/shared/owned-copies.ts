import type { OwnedCopy } from "./types";

export function newestCopies(copies: OwnedCopy[]) {
  const acquired = (copy: OwnedCopy) => {
    const time = Date.parse(copy.acquiredAt ?? "");
    return Number.isFinite(time) ? time : Number.MIN_SAFE_INTEGER;
  };
  return [...copies].sort((a, b) => acquired(b) - acquired(a));
}

export function availableCopy(copy: OwnedCopy) {
  return copy.state === "available" && !copy.auctionId && !copy.inTrade && !copy.lockedInAlbum;
}
