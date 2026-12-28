import { copyMarket, marketHistory, matchesMarket, numbered } from "../shared/market-selection";
import css from "./card-actions.css?inline";
import { kosmoreIcon } from "./extension-menu";
import { OVERLAY_ATTR } from "../kosmora/dom";
import { raritySymbol } from "./rarity-symbol";
import { values, type Badge } from "../shared/card-layout";
import { finishOf } from "../shared/sale-observations";
import type { RelistOptions } from "./relist";
import { formatKosmo } from "../kosmora/contracts";
import { eligibleListing, type Candidate } from "../kosmora/overlay-listings";
import { messageOf, type CardContext, type KosmoraClient, type Settings } from "../shared/types";
import { button, el } from "./ui";
import { cardIcon, headerIcon } from "./icons";

import { isolateMarketControl, marketSearchPath } from "./market-links";
import type { CardSignals } from "./card-signals";

function action(icon: Parameters<typeof cardIcon>[0], label: string, run: () => void, style = "") {
  const control = button(label, run, style);
  control.prepend(cardIcon(icon, 16));
  return control;
}

const price = (p: string) => formatKosmo(p) + " Kosmo";

export class CardActions {
  private dismiss?: () => void;
  get active() {
    return !!this.dismiss;
  }
  close() {
    this.dismiss?.();
  }
  constructor(
    private client: KosmoraClient,
    private relist?: (options: RelistOptions) => void,
  ) {}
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
    badge.setAttribute(
      "aria-label",
      kind === "quest" ? "Show quest cards" : values[kind] + ". " + badge.title + " Open menu.",
    );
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
      finish = finishOf(context.variant),
      selection = copyMarket(context);
    const mobile = matchMedia("(max-width:600px), (max-width:1023px) and (pointer:coarse)");
    const host = el("div"),
      shadow = host.attachShadow({ mode: "open" }),
      panel = el("dialog"),
      top = el("header"),
      heading = el("h3"),
      title = el("span"),
      body = el("main"),
      footer = el("footer");
    host.setAttribute("data-kosmore-card-actions", "");
    host.setAttribute("data-back", "");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", values[kind]);
    panel.append(top, body, footer);
    shadow.append(el("style", "", css), panel);
    isolateMarketControl(host);
    host.onclick = (e) => {
      e.stopPropagation();
      if (
        !e
          .composedPath()
          .some(
            (node) =>
              (node instanceof HTMLAnchorElement ||
                (node instanceof HTMLElement && node.tagName === "SUMMARY")) &&
              node.getRootNode() === shadow,
          )
      )
        e.preventDefault();
    };
    const valid = () =>
      !signal.aborted &&
      current() &&
      url === location.href &&
      account === client.displayAccount?.key;
    const front = root.querySelector<HTMLElement>(":scope > [" + OVERLAY_ATTR + "]");
    const wasInert = front?.inert;
    if (front) front.inert = true;
    let rows: Candidate[] | undefined,
      problem = "",
      pending = false;
    const close = () => {
      scope.abort();
      observer.disconnect();
      panel.close();
      host.remove();
      if (front && !wasInert) front.inert = false;
      this.dismiss = undefined;
      if (badge.isConnected) badge.focus({ preventScroll: true });
    };
    this.dismiss = close;
    const returnToCard = () => {
      // Revealing the front moves it under a stationary pointer. Don't reopen
      // the hover tooltip until the pointer leaves this card.
      if (root.matches(":hover")) {
        root.setAttribute("data-kosmore-returned", "");
        root.addEventListener("pointerleave", () => root.removeAttribute("data-kosmore-returned"), {
          once: true,
        });
      }
      close();
    };
    const toCard = action("back", "", returnToCard, "to-card");
    toCard.title = "Flip back to card";
    toCard.setAttribute("aria-label", toCard.title);
    const toMenu = action("menu", "", menu, "to-menu");
    toMenu.title = "Back to menu";
    toMenu.setAttribute("aria-label", toMenu.title);
    const brand = el("span", "brand-space");
    brand.append(kosmoreIcon());
    heading.append(title, brand);
    top.append(toCard, heading, toMenu);
    const observer = new MutationObserver(() => {
      if (!host.isConnected || !valid()) close();
    });
    root.append(host);
    const present = () => {
      if (panel.open) panel.close();
      if (mobile.matches) panel.showModal();
      else panel.show();
    };
    panel.addEventListener("cancel", (e) => {
      e.preventDefault();
      returnToCard();
    });
    mobile.addEventListener(
      "change",
      () => {
        present();
        if (auction || sale) menu();
      },
      { signal },
    );
    present();
    observer.observe(document.body, { childList: true, subtree: true });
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
          returnToCard();
        }
      },
      { signal, capture: true },
    );
    const finishLabel =
      (finish === "fullart" ? "Full Art" : finish === "veil" ? "Shiny" : "Plain") +
      (numbered(selection) ? " #1" : "");
    const sale = kind === "median" || kind === "historyIcon" || kind === "lastSale";
    const auction = kind === "auctionIcon" || kind === "lowestListed" || kind === "bidCount";
    const date = (when: string) =>
      new Date(when).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    function money(amount: string, low?: string) {
      const formatted = (low ? formatKosmo(low) + " – " : "") + formatKosmo(amount);
      const value = el("strong", "money");
      // On narrow cards, break long prices at the decimal before splitting digits.
      for (const part of formatted.split(/(?=\.)/)) {
        if (part.startsWith(".")) value.append(el("wbr"));
        value.append(part);
      }
      value.classList.toggle("wide", formatted.length > 6);
      value.title = formatted + " Kosmo";
      value.append(el("small", "unit", " Kosmo"));
      return value;
    }
    function fact(
      label: string,
      value: string | HTMLElement,
      detail?: string,
      parent: HTMLElement = body,
    ) {
      const row = el("div", "fact");
      const name = el("span", "", label);
      if (detail) {
        name.append(el("span", "fact-detail", " · " + detail));
        name.title = name.textContent!;
      }
      row.append(name);
      row.append(typeof value === "string" ? el("strong", "", value) : value);
      parent.append(row);
      return row;
    }
    // Resolve market facts once per opened card, including icon-only layouts.
    const card = client.peekReviewCard?.(id);
    const history =
      auction || sale
        ? (client.peekHistory?.(id, selection)?.value ?? marketHistory(selection, card))
        : undefined;
    const last = s.lastSale ?? history?.lastSale;
    const median = s.medianPrice ?? history?.median;
    const listings = auction
      ? (card?.auctions ?? [])
          .filter((a) => matchesMarket(selection, a) && Date.parse(a.endsAt) > Date.now())
          .sort((a, b) => Number(BigInt(a.price) - BigInt(b.price)))
      : [];
    const auctions = auction ? client.peekAuction?.(id, selection) : undefined;
    const lowest = auctions?.value.lowestListing ?? s.lowestListing ?? listings[0];
    const yours =
      auction &&
      !s.staleListingPrice &&
      !auctions?.stale &&
      (auctions?.value.lowestIsYours ?? s.lowestListing?.soleOwnListing);
    const matching = listings.find(
      (a) => a.price === lowest?.price && (lowest.bids == null || a.bids === lowest.bids),
    );
    const when = (value: string) =>
      new Date(value).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
    const bidLabel = (bids: number) => bids + (bids === 1 ? " bid" : " bids");
    function summary(expanded = false) {
      const amount = kind === "lastSale" ? last?.price : sale ? median : lowest?.price;
      const bids = lowest?.bids;
      const summary = el("div", "summary");
      summary.append(body.querySelector(".subject")!);
      body.append(summary);
      if (kind === "bidCount" && bids != null) {
        summary.append(el("strong", "amount", bidLabel(bids)));
      } else if (amount != null) {
        const value = money(amount);
        value.classList.add("amount");
        summary.append(value);
      }
      const caption = el("div", "caption");
      if (yours) {
        const owner = el("span", "owner", "Your listing");
        owner.prepend(cardIcon("check", 14));
        caption.append(owner);
      }
      const extra =
        kind === "lastSale" && last
          ? date(last.soldAt) + (last.numberOne ? " · #1" : "")
          : sale
            ? "30 days"
            : kind === "bidCount"
              ? ""
              : bids != null
                ? bidLabel(bids)
                : "";
      const volume =
        (kind === "median" || kind === "historyIcon") && history?.count
          ? history.count.toLocaleString() + (history.count === 1 ? " sale" : " sales")
          : "";
      const meta = el("span");
      meta.append(
        el("span", "compact-finish", finishLabel + (extra || kind === "bidCount" ? " · " : "")),
      );
      if (kind === "historyIcon" && amount) meta.append("Median · ");
      if (volume) meta.append(el("span", "context", volume + " · "));
      if (kind === "bidCount" && amount) meta.append("Lowest ", money(amount));
      else meta.append(extra);
      caption.append(meta);
      summary.append(caption);
      if (!expanded) {
        const comparison = auction
          ? matching
            ? "Ends " + when(matching.endsAt)
            : ""
          : kind === "lastSale" && median
            ? "Median " + price(median)
            : "";
        if (comparison) summary.append(el("p", "context", comparison));
      }
      if ((sale && s.staleLastSale) || (auction && s.staleListingPrice)) {
        const warning = el("small", "stale", "Price may be outdated");
        warning.prepend(cardIcon("warning", 14));
        summary.append(warning);
      }
    }
    function start(label: string, details = true) {
      toMenu.hidden = !details || pending;
      title.textContent =
        label === "Auction icon" ? "Auctions" : label === "History icon" ? "Sale history" : label;
      host.dataset.view = details ? "details" : "menu";
      const identity = el("p", "identity", name);
      identity.title = name;
      const subject = el("div", "subject");
      subject.append(identity, el("span", "finish", finishLabel));
      body.replaceChildren(subject);
      footer.replaceChildren();
      body.scrollTop = 0;
    }
    function end() {
      if (!valid()) return close();
      (toMenu.hidden
        ? (body.querySelector<HTMLElement>("button,a") ?? footer.querySelector("button") ?? toCard)
        : toMenu
      ).focus({
        preventScroll: true,
      });
    }
    function navigate(path: string, label: string) {
      const a = el("a");
      a.href = path;
      a.setAttribute("aria-label", label);
      a.onclick = (e) => {
        if (!valid()) e.preventDefault();
        else queueMicrotask(close);
      };
      return a;
    }
    function links(
      path: string,
      title: "Auction" | "Market" | "Social" | "Quests",
      icon: Parameters<typeof cardIcon>[0] = "sale",
    ) {
      const actionLabel = title === "Auction" ? "Open auction" : "Open " + title;
      const links = el("div", "links");
      for (const tab of [false, true]) {
        const a = navigate(path, actionLabel + (tab ? " in New Tab" : ""));
        if (tab) {
          a.title = a.getAttribute("aria-label")!;
          a.className = "new-tab";
          a.replaceChildren(headerIcon("pop-out", 16));
          a.target = "_blank";
          a.rel = "noopener noreferrer";
        } else {
          a.title = actionLabel;
          a.replaceChildren(cardIcon(icon, 16), el("span", "", title));
        }
        links.append(a);
      }
      footer.append(links);
    }
    function listingLabel(row: Candidate) {
      if (row.serial) return "#" + row.serial;
      return rows && rows.length > 1 ? "Listing " + (rows.indexOf(row) + 1) : "";
    }
    function facts(row: Candidate, confirming = false) {
      const label = listingLabel(row);
      const metadata = [label, !confirming && row.bids != null ? bidLabel(row.bids) : ""].filter(
        Boolean,
      );
      if (metadata.length) body.append(el("p", "listing-info", metadata.join(" · ")));
      fact("Your listing", money(row.startPrice)).classList.add("asking");
      if (row.currentPrice && row.bids && BigInt(row.currentPrice) > BigInt(row.startPrice))
        fact("Current bid", money(row.currentPrice));
      if (row.competitor && !confirming) {
        fact("Next listing", money(row.competitor));
        const amount = row.currentPrice ?? (row.bids === 0 ? row.startPrice : undefined);
        const gap = amount ? BigInt(amount) - BigInt(row.competitor) : 0n;
        if (gap > 0n) fact("Gap", money(String(gap))).classList.add("gap");
      }
      fact("Ends", when(row.endsAt));
    }
    const permission = (relist: boolean) =>
      valid() &&
      settings.overlayClickMode === "contextual" &&
      (relist ? settings.allowOverlayCancelAndRelist : settings.allowOverlayCancel) === true;
    const confirm = (row: Candidate, relist: boolean) => {
      if (!permission(relist) || pending || !eligibleListing(row) || !account || !client.endListing)
        return;
      if (relist) {
        if (!this.relist) return;
        returnToCard();
        const modal = new AbortController();
        this.dismiss = () => {
          modal.abort();
          this.dismiss = undefined;
        };
        this.relist({
          row,
          context: { ...context, name },
          account,
          signal: modal.signal,
          close: this.dismiss,
        });
        return;
      }
      start("Cancel auction");
      facts(row, true);
      body.append(el("p", "prompt", "Return this card to your collection?"));
      footer.append(
        action("check", "Keep auction", close),
        action(
          "cancel",
          "Cancel auction",
          async () => {
            if (pending || !permission(false) || !eligibleListing(row)) return;
            pending = true;
            start("Checking auction…");
            toCard.focus({ preventScroll: true });
            try {
              await client.endListing!(row, name, account, signal, () => permission(false));
              if (permission(false)) close();
            } catch (error) {
              if (valid()) {
                pending = false;
                rows = [];
                start("Check auction");
                body.append(el("p", "", messageOf(error)));
                links("/market/" + row.id, "Auction");
                end();
              }
            }
          },
          "danger",
        ),
      );
      end();
    };
    function listing(row: Candidate) {
      facts(row);
      links("/market/" + row.id, "Auction");
      if (!eligibleListing(row)) {
        if (row.bids !== 0 && (permission(false) || permission(true))) {
          const reason = el(
            "p",
            "notice",
            row.bids ? "Bids received. Can’t cancel." : "Bid count unverified.",
          );
          reason.prepend(cardIcon("lock", 14));
          body.append(reason);
        }
        return;
      }
      for (const relist of [false, true])
        if (permission(relist))
          footer.prepend(
            action(
              relist ? "trade" : "cancel",
              relist ? "Cancel & relist" : "Cancel auction",
              () => confirm(row, relist),
              relist ? "relist" : "cancel",
            ),
          );
    }
    function details() {
      start(values[kind], !mobile.matches && kind !== "historyIcon" && kind !== "auctionIcon");
      summary(true);
      if (sale) {
        if (history) {
          const count = fact(
            kind === "historyIcon" ? "Sales" : "Sales · 30 days",
            String(history.count),
          );
          if (kind !== "lastSale" && history.count) count.classList.add("compact-count");
          if (kind === "lastSale" && median) fact("Median", money(median));
          if (history.low && history.high) fact("Range", money(history.high, history.low));
        }
        if (kind !== "lastSale" && last) fact("Last sale", money(last.price), date(last.soldAt));
        if (!history && !last) body.append(el("p", "", "No recent sales available."));
        if (mobile.matches || kind === "historyIcon") {
          const days = history?.daily
            ?.filter((day) => day.count > 0)
            .sort((a, b) => b.day.localeCompare(a.day))
            .slice(0, 7);
          if (days?.length) {
            const daily = el("details", "daily");
            daily.open = mobile.matches;
            daily.append(el("summary", "", "Daily median"));
            body.append(daily);
            for (const day of days)
              fact(
                date(day.day + "T12:00:00") +
                  " · " +
                  day.count +
                  (day.count === 1 ? " sale" : " sales"),
                money(day.median),
                undefined,
                daily,
              );
          }
        }
      } else if (auction) {
        if (!listings.length) body.append(el("p", "", "No further listings available."));
        else if (listings.length === 1 && matching) fact("Ends", when(matching.endsAt));
        else {
          body.append(
            el("h4", "subheading", listings.length > 10 ? "10 lowest listings" : "Active listings"),
          );
          for (const item of listings.slice(0, 10)) {
            const row = el("div", "fact");
            const label = el("span", "", "Ends " + when(item.endsAt));
            if (item.bids != null) label.append(el("small", "", bidLabel(item.bids)));
            row.append(label, money(item.price));
            body.append(row);
          }
        }
        if (median || last) {
          body.append(el("h4", "subheading", "Completed sales"));
          if (median) fact("30-day median", money(median));
          if (last) fact("Last sale", money(last.price), date(last.soldAt));
        }
      }
      const view = navigate("/card/" + id, "Open card details");
      view.title = "Open card details";
      view.append(cardIcon("card", 16), el("span", "", "Card details"));
      view.className = "card-link";
      footer.append(view);
      if (name) links(marketSearchPath(name), "Market", "market");
      end();
    }
    function showFriends() {
      start("Interested friends", false);
      for (const match of s.friendMatches ?? []) {
        const row = el("div", "match");
        const social = navigate(
          "/social?" + new URLSearchParams({ f: match.handle }),
          "Open " + match.handle + " on Social",
        );
        const info = el("span", "", match.handle);
        info.append(el("small", "", match.families));
        social.append(cardIcon("friend", 16), info);
        const profile = navigate(
          "/u/" + encodeURIComponent(match.handle),
          "View " + match.handle + " profile",
        );
        profile.title = "View profile";
        profile.append(cardIcon("forward", 16));
        row.append(social, profile);
        body.append(row);
      }
      if (!s.friendMatches?.length)
        body.append(el("p", "caption", s.interestedFriends + " interested"));
      links("/social", "Social", "friend");
      end();
    }
    async function showQuests() {
      start("Quest cards", false);
      links("/quests", "Quests", "quest");
      body.replaceChildren(el("p", "caption", "Loading quest cards…"));
      body.setAttribute("aria-busy", "true");
      end();
      try {
        const quests = await client.questRosters?.(id, signal, context.rarity);
        if (!valid()) return;
        if (!quests?.length) {
          body.replaceChildren(el("p", "", "No quest found for this card."));
          return;
        }
        const groups = document.createDocumentFragment();
        for (const quest of quests) {
          const group = el("div", "quest-group");
          const heading = el("h4", "", quest.name);
          heading.prepend(cardIcon("quest"));
          heading.append(
            el("span", "", quest.cards.length + (quest.cards.length === 1 ? " card" : " cards")),
          );
          const list = el("ul");
          list.setAttribute("aria-label", quest.name);
          for (const card of quest.cards) {
            const row = el("li");
            const current = card.id === id;
            const label = el("span", "", current ? name : (card.name ?? "Unknown card"));
            const gem = el("span", "quest-rarity");
            gem.title = card.rarity ?? "Rarity unavailable";
            gem.setAttribute("role", "img");
            gem.setAttribute("aria-label", gem.title);
            if (card.rarity) gem.append(raritySymbol(card.rarity));
            else gem.textContent = "?";
            row.append(gem);
            if (current) {
              row.setAttribute("aria-current", "true");
              label.append(el("small", "", "This card"));
              row.append(label);
            } else {
              const link = navigate("/card/" + card.id, "Open " + label.textContent);
              link.append(label, cardIcon("forward"));
              row.append(link);
            }
            list.append(row);
          }
          group.append(heading, list);
          groups.append(group);
        }
        body.replaceChildren(groups);
        body.tabIndex = 0;
        // Move only the card's scroll area, leaving the grid and page in place.
        const active = body.querySelector<HTMLElement>('[aria-current="true"]')!;
        const heading = body.querySelector("h4")!;
        if (active.offsetTop + active.offsetHeight > body.offsetTop + body.clientHeight)
          body.scrollTop = active.offsetTop - body.offsetTop - heading.offsetHeight - 4;
      } catch {
        if (!valid()) return;
        body.replaceChildren(
          el("p", "", "Couldn’t load quest cards."),
          action("history", "Retry", () => void showQuests()),
        );
      } finally {
        body.removeAttribute("aria-busy");
      }
    }
    function menu() {
      if (kind === "quest") {
        void showQuests();
        return;
      }
      if (kind === "friends") return showFriends();
      if (kind === "historyIcon" || kind === "auctionIcon" || (mobile.matches && (auction || sale)))
        return details();
      start(values[kind], false);
      if (kind === "forSale") {
        if (!rows) body.append(el("p", "", "Checking listings…"));
        else if (rows.length === 1) {
          listing(rows[0]);
        } else if (rows.length > 1) {
          body.append(el("h4", "subheading", "Choose a listing"));
          for (const row of rows) {
            const choice = button(
              "",
              () => {
                start(values[kind]);
                listing(row);
                end();
              },
              "choice",
            );
            const label = el("span", "", listingLabel(row) + " · " + price(row.startPrice));
            label.append(el("small", "", "Ends " + when(row.endsAt)));
            choice.append(label, cardIcon("forward", 16));
            body.append(choice);
          }
        } else body.append(el("p", "", problem || "No active listings."));
      } else {
        summary();
        const label = sale ? "Sales history" : "Compare listings";
        const more = action(sale ? "history" : "auction", "", details, "primary");
        more.append(el("span", "", label));
        more.title = label;
        more.setAttribute("aria-label", label);
        footer.append(more);
        if (name && (sale || auction)) links(marketSearchPath(name), "Market", "market");
      }
      end();
    }
    menu();
    if (kind === "forSale" && account && client.listingChoices) {
      void client
        .listingChoices(
          id,
          name,
          selection,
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
            const auction = await client.ownAuctionFor?.(
              id,
              selection,
              account,
              signal,
              s.ownListing,
            );
            if (valid() && auction) {
              if (s.ownListing && Date.parse(s.ownListing.endsAt) > Date.now())
                fact("Your listing", money(s.ownListing.startPrice)).classList.add("asking");
              links("/market/" + auction, "Auction");
            }
          } catch {}
        });
    } else if (kind === "forSale") {
      rows = [];
      problem = "Sign in to check this auction.";
      menu();
    }
  }
}
