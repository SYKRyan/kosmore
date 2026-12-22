import type { CardContext } from "../shared/types";
import { SALE_MINIMUMS, type SaleRarity } from "../shared/sales-prices";
const RARITIES = Object.keys(SALE_MINIMUMS) as SaleRarity[];
export const HOST_ID = "kosmore-root";
export const FRIEND_TOOLTIP_ID = "kosmore-friend-tooltip";
export const OVERLAY_ATTR = "data-kosmore-card-overlays";
export const FUSION_REVIEW_GRID = 'ul[data-testid="mf-list"]';
// During mass fusion the game clones the preview cards into a flight layer.
const FUSION_ANIMATION = ".mf-scene,.mf-ghost,.mf.is-running .mf-peek,.fu-fly";
export function isFusionPage(pathname = location.pathname) {
  return pathname === "/fusion" || pathname === "/fusion/";
}
export function isCardGridPage(pathname = location.pathname) {
  return isFusionPage(pathname) || isCollectionPage(pathname);
}
export function isCollectionPage(pathname = location.pathname) {
  return pathname === "/collection" || pathname === "/collection/";
}
export function ownedQuantityGrid(pathname = location.pathname) {
  if (isCollectionPage(pathname)) return ".col-grid-select";
  if (/^\/albums(?:\/[a-f0-9-]+)?\/?$/i.test(pathname)) return ".card-grid.pick-grid";
}
export function inFusionReview(anchor?: Element | null) {
  return isFusionPage() && !!anchor?.closest(FUSION_REVIEW_GRID);
}
export function fusionReviewVisible() {
  if (!isFusionPage()) return false;
  const candidates = document.querySelectorAll<HTMLElement>(
    `${FUSION_REVIEW_GRID}, dialog[open], [role="dialog"], [aria-modal="true"]`,
  );
  return [...candidates].some((node) => {
    if (
      node.closest('[hidden], [aria-hidden="true"]') ||
      !node.getClientRects().length ||
      getComputedStyle(node).visibility !== "visible"
    )
      return false;
    if (node.matches(FUSION_REVIEW_GRID)) return true;
    const titles = [
      node.getAttribute("aria-label"),
      document.getElementById(node.getAttribute("aria-labelledby") ?? "")?.textContent,
      node.querySelector("h1,h2,h3,[role=heading]")?.textContent,
    ];
    return titles.some((title) => /^what goes\b/i.test(title?.trim() ?? ""));
  });
}
export const MARKET_ACTIVITY_LINK = "a.mk-act-main, a.md-lot-link, .md-ledger > li > a";
export const MARKET_ACTIVITY_ROW = ".mk-act, .md-lot, .md-ledger > li";
// Bind extension-created history rows to their original copy, independent of the current page URL.
export const historyContexts = new WeakMap<Element, CardContext>();
const PROFILE_BIO = '.pf-banner [data-testid="bio"]';
export function cardOverlaysAllowed(root: Element): boolean {
  return !root.closest(
    `${PROFILE_BIO}, .md-turn, .md-bids, .md-sale, .mk-act, .md-lot, .md-ledger, .bsell-row`,
  );
}
export function* cardOverlayCandidates(
  doc: Document = document,
  scope: Document | Element = doc,
): Generator<HTMLElement> {
  const seen = new Set<HTMLElement>();
  const selector = '.kc-article,a.kc-link,a[href*="/card/"],[data-kosmore-history-row]';
  const enclosing = scope instanceof Element ? scope.closest<HTMLElement>(selector) : null;
  for (const root of [
    ...(enclosing ? [enclosing] : []),
    ...scope.querySelectorAll<HTMLElement>(selector),
  ]) {
    if (!scope.isConnected) return;
    const container = root.matches(".kc-article")
      ? root
      : (root.querySelector<HTMLElement>(".kc-article") ?? root);
    if (seen.has(container)) continue;
    seen.add(container);
    yield container;
  }
}
export function overlayContext(root: HTMLElement, doc = document, albumPreview = false) {
  return root.isConnected &&
    cardOverlaysAllowed(root) &&
    (historyContexts.has(root) || root.querySelector('.kc-img,[data-testid="card-corner"]'))
    ? resolveCard(root, doc, albumPreview)
    : null;
}
export function cardOverlayTargets(doc = document, scope: Document | Element = doc) {
  const targets = new Map<HTMLElement, CardContext>();
  for (const root of cardOverlayCandidates(doc, scope)) {
    const context = overlayContext(root, doc);
    if (context) targets.set(root, context);
  }
  return targets;
}
function normalize(s: string | null | undefined): string | undefined {
  return s && /^\d{1,18}$/.test(s) ? BigInt(s).toString() : undefined;
}
function cardRarity(face: Element, batchRow: Element | null): SaleRarity | undefined {
  const fromClass = RARITIES.find((name) => face.classList.contains(`kc-${name.toLowerCase()}`));
  if (fromClass) return fromClass;
  const metadata = batchRow
    ?.querySelector(".bsell-meta")
    ?.textContent?.split("·")[0]
    ?.trim()
    .toLowerCase();
  const label = face
    .closest(".kc-article")
    ?.getAttribute("aria-label")
    ?.toLowerCase()
    .split(",")
    .slice(1)
    .map((part) => part.trim());
  return RARITIES.find(
    (name) => metadata === name.toLowerCase() || label?.includes(name.toLowerCase()),
  );
}
export function resolveCard(
  target: Element,
  doc: Document = document,
  albumPreview = false,
): CardContext | null {
  if (target.closest(`#${HOST_ID},#${FRIEND_TOOLTIP_ID},.kc-back,[hidden],${FUSION_ANIMATION}`))
    return null;
  const historyRow = target.closest("[data-kosmore-history-row]");
  if (historyRow) {
    const context = historyContexts.get(historyRow);
    // Rules can still use the copy ID and rarity before a finish is known.
    // Keep finish-specific badges and inspection disabled for those rows.
    return context?.finishKnown === false ? null : (context ?? null);
  }
  const picker = target.closest<HTMLElement>(".pick");
  // The shared Pickable overlays its card with a sibling selection button,
  // including collection multi-select entered by long press.
  const pickable =
    picker?.querySelector("button.pick-hit") && picker.querySelector(".kc-article") ? picker : null;
  const batchRow =
    doc.location.pathname === "/market/sell/batch"
      ? target.closest<HTMLElement>(".bsell-row")
      : null;
  // Activity thumbnails are decorative to screen readers, but their outer
  // auction links are visible interactive cards with an independently readable ID.
  const activityLink =
    doc.location.pathname === "/market"
      ? target.closest<HTMLAnchorElement>(MARKET_ACTIVITY_LINK)
      : null;
  if (activityLink) {
    const href = new URL(activityLink.getAttribute("href") ?? "", doc.location.href);
    if (
      href.origin !== doc.location.origin ||
      !/^\/market\/[^/]+$/.test(href.pathname) ||
      !activityLink.closest(MARKET_ACTIVITY_ROW) ||
      !activityLink.querySelector(".kc-article")
    )
      return null;
  }
  const viewer = target.closest(".ko-viewer-sheet");
  const summary = target.closest(".ko-summary .ko-grid > li");
  const reveal = target.closest(".ko-card");
  if (reveal && !reveal.classList.contains("ko-beat-shown")) return null;
  const linked = target.closest<HTMLElement>('a[href*="/card/"],a.kc-link');
  const article =
    target.closest<HTMLElement>(".kc-article") ??
    summary?.querySelector<HTMLElement>(".kc-article") ??
    reveal?.querySelector<HTMLElement>(".ko-face-front .kc-article");
  const root = batchRow ?? pickable ?? activityLink ?? article ?? linked;
  if (!root) return null;
  const hidden = root.closest('[aria-hidden="true"],[hidden],[inert]');
  if (
    hidden &&
    !(
      albumPreview &&
      hidden.matches('.album-fan[aria-hidden="true"]:not([hidden],[inert])') &&
      !hidden.parentElement?.closest('[aria-hidden="true"],[hidden],[inert]')
    )
  )
    return null;
  if (root.closest(".ko-face-back")) return null;
  const link = batchRow ? null : (linked ?? root.closest<HTMLAnchorElement>('a[href*="/card/"]'));
  const linkUrl = link?.getAttribute("href")
    ? new URL(link.getAttribute("href")!, doc.location.href)
    : null;
  const cardLink =
    linkUrl?.origin === doc.location.origin ? linkUrl.pathname.match(/^\/card\/(\d+)$/) : null;
  const image = root
    .querySelector("img.kc-img")
    ?.getAttribute("src")
    ?.match(/\/media\/cards\/(\d+)\//);
  const corner = root
    .querySelector('[data-testid="card-corner"]')
    ?.textContent?.match(/No\.\s*(\d+)/i);
  let id = normalize(cardLink?.[1]) ?? normalize(image?.[1]) ?? normalize(corner?.[1]);
  if (!id && viewer) {
    id = normalize(
      viewer.querySelector('[data-testid="card-corner"]')?.textContent?.match(/No\.\s*(\d+)/i)?.[1],
    );
  }
  if (!id) return null;
  const face = root.querySelector(".kc") ?? root;
  const bioLink = linked?.matches(`${PROFILE_BIO} a.pt-card`) ? linked : null;
  const bioFace = bioLink?.querySelector<HTMLElement>(".pt-face");
  const url = new URL(doc.location.href);
  const pageCopy = url.pathname === `/card/${id}` ? url.searchParams.get("copy") : null;
  const copyId =
    activityLink || batchRow || pickable ? null : (linkUrl?.searchParams.get("copy") ?? pageCopy);
  const openingIds =
    url.pathname === "/packs/open"
      ? (url.searchParams.get("batch") ?? url.searchParams.get("id") ?? "")
          .split(",")
          .filter((s) => /^[a-f0-9-]{36}$/i.test(s))
      : [];
  let surface: CardContext["surface"] = "page",
    entryIndex: number | undefined;
  if (viewer) {
    surface = "viewer";
    const text = viewer.querySelector(".ko-viewer-count")?.textContent;
    const match = text?.match(/^(\d+)\s/);
    if (match) entryIndex = Number(match[1]) - 1;
  } else if (summary) {
    surface = "summary";
    entryIndex = [...summary.parentElement!.children].indexOf(summary);
  } else if (reveal) {
    surface = "reveal";
    entryIndex = doc.querySelectorAll(".ko-tray > li.on").length - 1;
    if (entryIndex < 0) entryIndex = undefined;
  }
  const anchor = (summary ?? reveal ?? root) as HTMLElement;
  const ownGrid = ownedQuantityGrid(url.pathname);
  const quantity =
    ownGrid && article?.closest(ownGrid)
      ? article
          .querySelector(".chip-count")
          ?.textContent?.trim()
          .match(/^×\s*(\d+)$/u)
      : undefined;
  const minimum = quantity ? Number(quantity[1]) : 0;
  return {
    subjectId: id,
    ...(Number.isSafeInteger(minimum) && minimum >= 1 && { displayedOwnedMinimum: minimum }),
    rarity: bioLink
      ? RARITIES.find((rarity) => rarity === bioLink.dataset.rarity)
      : cardRarity(face, batchRow),
    numberOne: bioFace?.dataset.one === "true" || !!face.querySelector(".kc-no1"),
    name:
      (batchRow?.querySelector(".bsell-name")?.textContent?.trim() || undefined) ??
      (activityLink
        ?.querySelector(".mk-act-name > b, .md-lot-name > b, .md-ledger-name > b")
        ?.textContent?.trim() ||
        undefined) ??
      root.querySelector(".kc-name")?.textContent?.trim() ??
      bioLink?.querySelector(".pt-name")?.textContent?.trim() ??
      link?.getAttribute("aria-label") ??
      `Card ${id}`,
    copyId: copyId && /^[a-f0-9-]{36}$/i.test(copyId) ? copyId : undefined,
    variant: {
      veil:
        bioFace?.dataset.finish === "veil" ||
        face.classList.contains("kc-veil") ||
        !!reveal?.classList.contains("ko-card-veil"),
      fullArt: bioFace?.dataset.finish === "fullart" || face.classList.contains("kc-fa"),
    },
    surface,
    anchor,
    openingIds,
    entryIndex,
  };
}
export function contextKey(c: CardContext): string {
  return [
    c.subjectId,
    c.copyId,
    c.surface,
    c.variant.veil,
    c.variant.fullArt,
    !!c.numberOne,
    c.openingIds.join(","),
    c.entryIndex,
  ].join(":");
}
export function topDialog(doc: Document = document): HTMLDialogElement | undefined {
  return [...doc.querySelectorAll<HTMLDialogElement>("dialog[open]")].at(-1);
}
