import type { CardContext } from "../shared/types";
import { isCollectionPage, isFusionPage } from "./dom";
import { profilePlayer, profileAccountHint } from "./profile";

// A tile can contain a sibling price plate and seller badge outside the link.
// Never infer a listing's owner from another listing of the same subject.
export function listingIsMine(tile: Element) {
  const ignored = '[hidden],[aria-hidden="true"],.kc-name,[data-kosmore-card-overlays]';
  const labels = tile.ownerDocument.createTreeWalker(tile, NodeFilter.SHOW_TEXT);
  for (let node = labels.nextNode(); node; node = labels.nextNode()) {
    if (node.textContent?.trim().toLowerCase() === "yours" && !node.parentElement?.closest(ignored))
      return true;
  }
  for (const label of tile.querySelectorAll('[aria-label="Yours" i],[title="Yours" i]'))
    if (!label.closest(ignored)) return true;
  return false;
}

/** Undefined leaves exact copy membership to the account's local observations. */
export function displayedOwnership(
  context: CardContext,
  account?: string,
  albumOwner?: string,
): boolean | undefined {
  if (context.fromPackHistory) return;
  const root = context.anchor;
  const doc = root.ownerDocument;
  const path = doc.location.pathname;
  if (isCollectionPage(path) || isFusionPage(path)) return true;
  if (path === "/packs/open" && context.surface !== "page") return true;
  if (/^\/market\/?$/.test(path)) {
    const tile = root.closest(".mk-pr-tile");
    return !!tile && listingIsMine(tile);
  }
  if (path.startsWith("/u/")) {
    const profile = profilePlayer(doc);
    return !!profile && profile.key === (profile.accountHint ?? account);
  }
  if (path.startsWith("/friends/")) return false;
  if (/^\/(albums|tomes)(\/|$)/.test(path)) {
    if (root.closest(".card-grid.pick-grid")) return true;
    const albums = path.startsWith("/albums");
    const header = doc.querySelector(albums ? ".alb-hero" : ".tome-hero");
    const owner =
      (albums && albumOwner) ||
      header?.querySelector('a[href^="/u/"]')?.getAttribute("href")?.split("/")[2];
    if (owner) {
      const player = profileAccountHint(doc) ?? account;
      if (player) return owner.toLowerCase() === player;
    }
    if (
      header?.querySelector(
        albums ? '[data-testid="album-profile"]' : '[data-testid="tome-profile"]',
      )
    )
      return true;
    if (/^\/(albums|tomes)\/?$/.test(path)) return true;
    if (
      /^\/(albums|tomes)\/[a-f0-9-]{36}\/?$/i.test(path) &&
      doc.querySelector('a[href="' + path.replace(/\/$/, "") + '/edit"]')
    )
      return true;
    return false;
  }
}
