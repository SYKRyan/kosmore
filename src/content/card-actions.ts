import { values, type Badge } from "../shared/card-layout";
import { finishOf } from "../shared/sale-observations";
import { availableCopy } from "../shared/owned-copies";
import { formatKosmo } from "../kosmora/contracts";
import { request } from "../shared/messages";
import { sellPath } from "../kosmora/selling";
import { eligibleListing, type Candidate } from "../kosmora/overlay-listings";
import { messageOf, type CardContext, type KosmoraClient, type Settings } from "../shared/types";
import { button, el } from "./ui";
import { isolateMarketControl, marketSearchPath } from "./market-links";
import type { CardSignals } from "./card-signals";

const price = (p?: string | null) => (p == null ? "Unknown" : formatKosmo(p) + " Kosmo");
const css = `:host{all:initial;position:fixed;z-index:2147483647;color:#f8f3ff;font:500 13px/1.4 system-ui;box-sizing:border-box;background:#16132a;border:1px solid #b6955a;border-radius:12px;box-shadow:0 10px 32px #030217aa;overflow:auto;overscroll-behavior:contain;padding:10px;width:min(260px,calc(100vw - 16px));max-height:calc(100dvh - 16px);overflow-wrap:anywhere}
:host([data-back]){font-size:12px;padding:7px;background:linear-gradient(145deg,#29234a,#100f22)}
@media(prefers-reduced-motion:no-preference){:host([data-back]){animation:turn .17s ease-out}@keyframes turn{from{transform:perspective(400px) rotateY(70deg)}}}
h3{margin:0;color:#f4d68c;font-size:14px}p{margin:6px 0}button,a{box-sizing:border-box;width:100%;text-align:left;display:block;color:inherit;background:#302849;border:1px solid #675784;border-radius:7px;font:inherit;min-height:35px;padding:7px;margin:4px 0;text-decoration:none;cursor:pointer}button:hover,a:hover,:focus-visible{outline:2px solid #f4d68c}button.danger{background:#882944}button:disabled{opacity:.6}`;

export class CardActions {
  private dismiss?: () => void;
  close() {
    this.dismiss?.();
  }
  constructor(private client: KosmoraClient) {}
  bind(
    badge: HTMLElement,
    kind: Badge,
    root: HTMLElement,
    context: CardContext,
    signals: CardSignals,
    settings: Settings,
    current: () => boolean,
  ) {
    badge.dataset.badge = kind;
    if (settings.overlayClickMode !== "contextual") return;
    badge.style.pointerEvents = "auto";
    badge.style.cursor = "pointer";
    badge.tabIndex = 0;
    badge.setAttribute("role", "button");
    badge.setAttribute("aria-haspopup", "dialog");
    badge.setAttribute("aria-label", values[kind] + ". " + badge.title + " Open menu.");
    isolateMarketControl(badge);
    badge.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        badge.click();
      }
    });
    badge.addEventListener(
      "click",
      (e) => {
        if (
          (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) &&
          badge instanceof HTMLAnchorElement
        )
          return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (current()) this.open(badge, kind, root, context, signals, settings, current);
      },
      true,
    );
  }
  private open(
    badge: HTMLElement,
    kind: Badge,
    root: HTMLElement,
    context: CardContext,
    s: CardSignals,
    settings: Settings,
    current: () => boolean,
  ) {
    this.close();
    const client = this.client,
      account = client.displayAccount?.key,
      url = location.href,
      scope = new AbortController(),
      signal = scope.signal;
    const id = context.subjectId,
      name = (s.marketName || context.name).trim(),
      finish = finishOf(context.variant);
    const host = el("div"),
      shadow = host.attachShadow({ mode: "open" }),
      body = el("section");
    host.setAttribute("data-kosmore-card-actions", "");
    body.setAttribute("role", "dialog");
    body.setAttribute("aria-label", values[kind]);
    shadow.append(el("style", "", css), body);
    document.body.append(host);
    isolateMarketControl(host);
    host.onclick = (e) => e.stopPropagation();
    const valid = () =>
      !signal.aborted &&
      current() &&
      url === location.href &&
      account === client.displayAccount?.key;
    let rows: Candidate[] | undefined,
      problem = "",
      back = false,
      pending = false,
      selected: Candidate | undefined;
    const close = () => {
      scope.abort();
      observer.disconnect();
      host.remove();
      this.dismiss = undefined;
      if (badge.isConnected) badge.focus({ preventScroll: true });
    };
    this.dismiss = close;
    const position = () => {
      if (!valid() || (!badge.isConnected && !pending && !back)) {
        close();
        return;
      }
      const r = (back || !badge.isConnected ? root : badge).getBoundingClientRect();
      host.toggleAttribute("data-back", back);
      host.style.width = back ? r.width + "px" : "";
      host.style.height = back ? r.height + "px" : "";
      host.style.left =
        (back ? r.x : Math.max(8, Math.min(innerWidth - host.offsetWidth - 8, r.right + 8))) + "px";
      host.style.top =
        (back ? r.y : Math.max(8, Math.min(innerHeight - host.offsetHeight - 8, r.top))) + "px";
    };
    const observer = new MutationObserver(() => {
      if (!valid() || (!badge.isConnected && !pending && !back)) close();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("scroll", position, { signal, capture: true, passive: true });
    window.addEventListener("resize", position, { signal });
    document.addEventListener(
      "pointerdown",
      (e) => {
        if (!e.composedPath().includes(host) && !e.composedPath().includes(badge)) close();
      },
      { capture: true, signal },
    );
    document.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopImmediatePropagation();
          close();
        }
      },
      { signal, capture: true },
    );
    function start(title: string, reverse = true) {
      back = reverse;
      body.replaceChildren(el("h3", "", title), el("p", "", name + " · " + finish));
    }
    function end() {
      if (back && !pending) body.append(button("Back to menu", menu));
      body.append(button("Close", close));
      position();
      body.querySelector<HTMLElement>("button,a")?.focus({ preventScroll: true });
    }
    function links(path: string, title: string) {
      for (const tab of [false, true]) {
        const a = el("a", "", "Open " + title + (tab ? " in New Tab" : ""));
        a.href = path;
        if (tab) {
          a.target = "_blank";
          a.rel = "noopener noreferrer";
        }
        a.onclick = (e) => {
          if (!valid()) e.preventDefault();
          else queueMicrotask(close);
        };
        body.append(a);
      }
    }
    function facts(row: Candidate) {
      const amount = row.currentPrice ?? (row.bids === 0 ? row.startPrice : undefined);
      const gap = amount && row.competitor ? BigInt(amount) - BigInt(row.competitor) : 0n;
      return (
        (row.serial ? "#" + row.serial : (row.copyId ?? "Auction " + row.id)) +
        " · " +
        price(amount) +
        " · " +
        (row.bids ?? "Unknown") +
        " bids · Ends " +
        new Date(row.endsAt).toLocaleString() +
        (row.competitor
          ? " · Rival " + price(row.competitor) + (gap > 0n ? " · Gap " + price(String(gap)) : "")
          : "")
      );
    }
    const permission = (relist: boolean) =>
      valid() &&
      settings.overlayClickMode === "contextual" &&
      (relist ? settings.allowOverlayCancelAndRelist : settings.allowOverlayCancel) === true;
    async function recheck(row: Candidate) {
      if (!account || !row.copyId || !permission(true)) return;
      try {
        const copy = await client.verifiedCopy(id, row.copyId, account, signal);
        if (!permission(true)) return;
        if (
          copy.subjectId !== id ||
          copy.id !== row.copyId ||
          !availableCopy(copy) ||
          copy.finishKnown === false ||
          finishOf(copy.variant) !== finish
        )
          throw Error();
        const path = sellPath(copy);
        await request({ op: "relistTools", path, accountKey: account });
        if (permission(true)) location.assign(path);
      } catch {
        if (valid()) {
          start("Auction canceled");
          body.append(
            el("p", "", "Waiting for the same copy to become available."),
            button("Recheck copy", () => void recheck(row)),
          );
          end();
        }
      }
    }
    function confirm(row: Candidate, relist: boolean) {
      if (!permission(relist) || pending || !eligibleListing(row) || !account || !client.endListing)
        return;
      const title = relist ? "Cancel & relist" : "Cancel auction";
      start(title);
      body.append(
        el("p", "", facts(row)),
        el(
          "p",
          "",
          relist
            ? "Cancel this auction and open Sell Single for this copy with all available Sales Overlay buttons. You choose the price and submit."
            : "End this listing and return the copy to your collection.",
        ),
        button("Keep auction", close),
        button(
          "Confirm " + title,
          async () => {
            if (pending || !permission(relist) || !eligibleListing(row)) return;
            pending = true;
            start("Checking auction…");
            position();
            try {
              await client.endListing!(row, name, account, signal, () => permission(relist));
              if (!permission(relist)) return;
              if (relist) await recheck(row);
              else close();
            } catch (error) {
              if (valid()) {
                pending = false;
                rows = [];
                start("Check auction");
                body.append(el("p", "", messageOf(error)));
                links("/market/" + row.id, "auction");
                end();
              }
            }
          },
          "danger",
        ),
      );
      end();
    }
    function listing(row: Candidate) {
      body.append(el("p", "", facts(row)));
      links("/market/" + row.id, "auction");
      if (!eligibleListing(row)) {
        if (row.bids !== 0)
          body.append(
            el(
              "p",
              "",
              row.bids ? "Bids received. Cancellation unavailable." : "Bid count unverified.",
            ),
          );
        return;
      }
      for (const relist of [false, true])
        if (permission(relist))
          body.append(
            button(relist ? "Cancel & relist" : "Cancel auction", () => confirm(row, relist)),
          );
    }
    function details() {
      start(values[kind]);
      if (kind === "forSale") {
        if (rows && rows.length > 1)
          for (const row of rows)
            body.append(
              button((selected === row ? "Selected · " : "") + facts(row), () => {
                selected = row;
                details();
              }),
            );
        if (selected) listing(selected);
        else if (rows?.length === 1) listing(rows[0]);
        else if (!rows?.length) body.append(el("p", "", problem || "No active listing found."));
      } else {
        body.append(el("p", "", badge.title));
        const h = client.peekHistory?.(id, finish)?.value;
        const card = client.peekReviewCard?.(id);
        if (kind === "friends")
          for (const match of s.friendMatches ?? []) body.append(el("p", "", match));
        if (kind === "quest")
          body.append(
            el(
              "p",
              "",
              card?.quests.length
                ? "Quests · " + card.quests.join(", ")
                : "Quest membership details unavailable.",
            ),
          );
        if (["auctionIcon", "lowestListed", "bidCount"].includes(kind)) {
          const rows =
            card?.auctions.filter(
              (a) => a.finish === finish && Date.parse(a.endsAt) > Date.now(),
            ) ?? [];
          for (const a of rows.slice(0, 5))
            body.append(
              el(
                "small",
                "",
                price(a.price) +
                  " · " +
                  (a.bids ?? "Unknown") +
                  " bids · Ends " +
                  new Date(a.endsAt).toLocaleString(),
              ),
              el("br"),
            );
          if (s.auctionFetchedAt)
            body.append(
              el(
                "p",
                "",
                "Checked " +
                  new Date(s.auctionFetchedAt).toLocaleTimeString() +
                  ". Provider prices are delayed five minutes.",
              ),
            );
        }
        if (kind === "median" || kind === "historyIcon")
          body.append(
            el(
              "p",
              "",
              h
                ? h.days +
                    " days · " +
                    h.count +
                    " sales · Median " +
                    price(h.median) +
                    " · Range " +
                    price(h.low) +
                    " – " +
                    price(h.high)
                : "History range unavailable.",
            ),
          );
        if (["lastSale", "historyIcon", "median"].includes(kind) && s.lastSale)
          body.append(
            el(
              "p",
              "",
              "Last Sale " +
                price(s.lastSale.price) +
                " · " +
                new Date(s.lastSale.soldAt).toLocaleString() +
                (s.lastSale.numberOne ? " · #1" : ""),
            ),
          );
        if (kind === "historyIcon" || kind === "lastSale")
          for (const sale of h?.sales.slice(0, 5) ?? [])
            body.append(
              el("p", "", price(sale.price) + " · " + new Date(sale.soldAt).toLocaleDateString()),
            );
        if (["auctionIcon", "lowestListed", "bidCount"].includes(kind) && s.lowestListing)
          body.append(
            el(
              "p",
              "",
              "Current offer " +
                price(s.lowestListing.price) +
                " · " +
                (s.lowestListing.bids ?? "Unknown") +
                " bids" +
                (s.lowestListing.soleOwnListing ? " · Yours" : ""),
            ),
          );
        if (s.priceStatus && kind !== "quest" && kind !== "friends")
          body.append(el("small", "", "Price data: " + s.priceStatus));
      }
      end();
    }
    function menu() {
      start(values[kind], false);
      if (kind === "forSale") {
        if (!rows) body.append(el("p", "", "Checking listings…"));
        else if (rows.length === 1) {
          listing(rows[0]);
          body.append(button("Manage auction", details));
        } else if (rows.length > 1)
          body.append(button("Choose listing (" + rows.length + ")", details));
        else body.append(el("p", "", problem || "No active listings."));
      } else {
        body.append(el("p", "", badge.title));
        if (name && kind !== "quest" && kind !== "friends") links(marketSearchPath(name), "Market");
        body.append(button("View Details", details));
      }
      end();
    }
    menu();
    if (kind === "forSale" && account && client.listingChoices) {
      void client
        .listingChoices(
          id,
          name,
          finish,
          account,
          signal,
          !!(settings.allowOverlayCancel || settings.allowOverlayCancelAndRelist),
        )
        .then((result) => {
          if (valid()) {
            rows = result;
            menu();
          }
        })
        .catch(async (error) => {
          if (!valid()) return;
          rows = [];
          problem = messageOf(error);
          menu();
          try {
            const auction = await client.ownAuctionFor?.(id, finish, account, signal, s.ownListing);
            if (valid() && auction) links("/market/" + auction, "auction");
          } catch {}
        });
    } else if (kind === "forSale") {
      rows = [];
      problem = "Sign in to check this auction.";
      menu();
    }
  }
}
