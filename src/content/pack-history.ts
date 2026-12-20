import type { GameClient } from "../kosmora/client";
import { RARITIES } from "../kosmora/trade-interest";
import { copyFinish } from "./copy-finish";
import { cardIcon } from "./icons";
import { raritySymbol } from "./rarity-symbol";
import { NUMBER_ONE_CSS, numberOneIcon } from "./signal-badges";
import {
  historyContexts,
  resolveCard,
  HOST_ID,
  FRIEND_TOOLTIP_ID,
  topDialog,
} from "../kosmora/dom";
import {
  isTyping,
  PACK_HISTORY,
  shortcutFromEvent,
  shortcutKey,
  type PackHistoryId,
} from "../shared/hotkeys";
import {
  HISTORY_RELAY,
  historyImage,
  parseAction,
  recapIds,
  type HistoryCard,
  type HistoryPage,
  type HistoryRequest,
  type RecapFace,
} from "../shared/pack-history";
import type { CardContext, Settings } from "../shared/types";
import { PackHistorySize } from "./pack-history-size";
import { observePage } from "./page-changes";
import { button, el } from "./ui";
import css from "./pack-history.css?inline";

import { kosmoreIcon, mobileWidth } from "./extension-menu";
const personalGroup = '.nr-run[aria-labelledby="nr-you"]';
const inviteSelector =
  ':is(.rail, .nv-more, .more-grid, nav, [role="navigation"]) a:is([data-testid="invite-rail"], .nr-inv, [href="/refer"], [href^="/refer?"], [href="/invite"], [href^="/invite?"], [href="/invite/"])';
const navigationSelector = `${personalGroup}, ${inviteSelector}`;

function navigationAnchors() {
  const anchors = new Set(document.querySelectorAll(inviteSelector));
  // Kosmora omits the referral link for accounts without invites.
  for (const group of document.querySelectorAll(personalGroup)) {
    if (group.querySelector(inviteSelector)) continue;
    const first = group.querySelector(":scope > a.nr-link:not([data-kosmore-history-nav])");
    if (first) anchors.add(first);
  }
  return anchors;
}

function faces(grid: HTMLElement): RecapFace[] {
  return [...grid.querySelectorAll<HTMLElement>(":scope > li")].map((tile) => {
    const context = resolveCard(tile.querySelector(".kc-article") ?? tile);
    const subjectId = context?.subjectId ?? "";
    const image = historyImage(subjectId, tile.querySelector("img.kc-img")?.getAttribute("src"));
    const serial = tile.querySelector(".kc-serial, .kc-no1")?.textContent?.match(/#\s*(\d+)/)?.[1];
    return {
      subjectId,
      image,
      name: context?.name.slice(0, 160),
      veil: !!context?.variant.veil,
      fullArt: !!context?.variant.fullArt,
      serial: serial ? Number(serial) : undefined,
    };
  });
}
async function send<T>(owner: string, request: HistoryRequest): Promise<T> {
  const response = await chrome.runtime.sendMessage({ op: "packHistory", owner, request });
  if (!response?.ok) throw Error(response?.error ?? "History unavailable.");
  return response.data;
}

function cardRow(card: HistoryCard) {
  const row = el("div", "kmh-row");
  row.dataset.kosmoreHistoryRow = "";
  const name = card.name || "Card " + card.subjectId;
  const thumbnail = el("div", "kmh-thumb");
  if (card.image) {
    const img = el("img");
    img.loading = "lazy";
    img.alt = "";
    img.src = card.image;
    img.addEventListener("error", () => img.remove(), { once: true });
    thumbnail.append(img);
  }
  const identity = el("div", "kmh-identity");
  const heading = el("div", "kmh-name");
  const title = el("strong", "", name);
  title.title = name;
  heading.append(title);
  if (card.serial === 1) heading.append(numberOneIcon());
  const icons = el("div", "kmh-icons");
  const rarity = RARITIES.find((r) => r === card.rarity);
  const gem = el("span");
  gem.append(rarity ? raritySymbol(rarity) : cardIcon("unknown"), rarity ?? "Unknown rarity");
  icons.append(gem, copyFinish(card));
  identity.append(heading, icons);
  row.append(thumbnail, identity);
  if (card.finishKnown !== false)
    historyContexts.set(row, {
      anchor: row,
      fromPackHistory: true,
      surface: "page",
      openingIds: [],
      copyId: card.instanceId,
      name,
      subjectId: card.subjectId,
      variant: card.variant,
      numberOne: card.serial === 1,
      rarity,
    });
  return row;
}

export class PackHistory {
  private panel = el("section");
  private size = new PackHistorySize(this.panel);
  private count = 0;
  private launch = button("", () => this.toggle());
  private nav = new Map<Element, HTMLAnchorElement>();
  private body = el("div", "kmh-body");
  private title = el("span", "kmh-count");
  private newer = button("‹", () => void this.show(this.index - 1));
  private older = button("›", () => void this.show(this.index + 1));
  private index = 0;
  private version = 0;
  private accountRevision = 0;
  private recap = "";
  private lastGrid?: HTMLElement;
  private route = location.pathname;
  private origin?: HTMLElement;
  private settings?: Settings;
  private writes = Promise.resolve();

  constructor(
    private client: GameClient,
    private inspect: (context: CardContext) => void,
    private clearInspection: () => void,
  ) {}

  enabled() {
    return !!(this.settings?.packOpeningsEnabled && this.settings.packHistoryEnabled);
  }

  start(settings: Settings) {
    document.head.append(el("style", "", css + "[data-kosmore-history] " + NUMBER_ONE_CSS));
    this.launch.dataset.kosmoreHistoryLaunch = "";
    this.launch.append(kosmoreIcon(), el("span", "", "Pack History"));
    this.launch.ariaLabel = "Pack History";
    this.launch.setAttribute("aria-expanded", "false");
    this.panel.dataset.kosmoreHistory = "";
    this.panel.setAttribute("role", "dialog");
    this.panel.ariaLabel = "Pack History";
    const header = el("div", "kmh-head");
    const close = button("×", () => this.close(true));
    close.ariaLabel = "Close Pack History";
    this.older.ariaLabel = "Older opening";
    this.newer.ariaLabel = "Newer opening";
    this.title.ariaLive = "polite";
    header.append(
      kosmoreIcon(),
      el("strong", "", "Pack History"),
      this.newer,
      this.title,
      this.older,
      close,
    );
    this.panel.tabIndex = -1;
    this.panel.append(this.size.handle, header, this.body);
    window.addEventListener("keydown", (event) => this.shortcut(event), true);
    this.panel.addEventListener("click", (event) => event.stopPropagation());
    this.panel.addEventListener("wheel", (event) => event.stopPropagation());
    document.addEventListener(
      "pointerdown",
      (event) => {
        if (!this.panel.isConnected || !(event.target instanceof Element)) return;
        if (
          !event.target.closest(
            `[data-kosmore-history],[data-kosmore-history-nav],[data-kosmore-history-launch],[data-kosmore-pack-summary-status],[data-kosmore-card-actions],#${HOST_ID},#${FRIEND_TOOLTIP_ID}`,
          )
        )
          this.close();
      },
      true,
    );
    document.addEventListener(
      "keydown",
      (event) => {
        if (
          event.key === "Escape" &&
          this.panel.isConnected &&
          !event.defaultPrevented &&
          !document.querySelector("[data-kosmore-card-actions]")
        ) {
          event.preventDefault();
          event.stopPropagation();
          this.close(true);
        }
      },
      true,
    );
    window.addEventListener("message", (event) => {
      if (
        event.source !== window ||
        event.origin !== location.origin ||
        event.data?.type !== HISTORY_RELAY ||
        !this.enabled()
      )
        return;
      try {
        const action = parseAction(event.data);
        this.enqueue({ kind: "record", action });
        // Summary and response delivery can arrive in either order.
        this.recap = "";
        this.checkRecap();
      } catch {
        /* Ignore unrelated or malformed page messages. */
      }
    });
    this.client.onAccountChange(() => {
      this.accountRevision++;
      this.close();
      this.recap = "";
    });
    observePage((changes) => {
      if (
        changes.full ||
        changes.roots.some(
          (root) =>
            root.matches(navigationSelector) ||
            root.parentElement?.matches(personalGroup) ||
            root.querySelector(navigationSelector),
        ) ||
        [...this.nav].some(
          ([anchor, row]) => !anchor.isConnected || anchor.previousElementSibling !== row,
        )
      )
        this.mountNavigation();
      this.refresh();
    });
    matchMedia(mobileWidth).addEventListener("change", () => this.mountNavigation());
    window.addEventListener("pageshow", () => this.refresh());
    this.configure(settings);
  }

  configure(settings: Settings) {
    const enabled = this.enabled();
    if (this.settings?.packHistoryHeight !== settings.packHistoryHeight)
      this.size.apply(settings.packHistoryHeight);
    this.settings = settings;
    if (enabled && !this.enabled()) {
      this.close();
      this.recap = "";
    }
    this.mountNavigation();
    this.refresh();
  }

  private mountNavigation() {
    const anchors =
      this.enabled() && !matchMedia(mobileWidth).matches ? navigationAnchors() : new Set<Element>();
    for (const [anchor, row] of this.nav) {
      if (!anchors.has(anchor)) {
        row.remove();
        this.nav.delete(anchor);
      }
    }
    for (const anchor of anchors) {
      let row = this.nav.get(anchor);
      if (!row) {
        const rail = anchor.matches('.nr-link, .nr-inv, [data-testid="invite-rail"]');
        row = el("a", rail ? "nr-link" : anchor.className);
        row.href = "#pack-history";
        row.dataset.kosmoreHistoryNav = "";
        const icon = el("span", rail ? "nr-icon" : "");
        icon.append(kosmoreIcon());
        row.append(icon, el("span", rail ? "nr-label ui-line" : "", "Pack History"));
        row.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (event.isTrusted) this.open();
        });
        this.nav.set(anchor, row);
      }
      if (anchor.previousElementSibling !== row) anchor.before(row);
    }
  }

  refresh() {
    if (this.route !== location.pathname) {
      this.route = location.pathname;
      this.close();
    }
    if (
      location.pathname === "/packs/open" &&
      this.enabled() &&
      this.settings?.showPackHistoryButton &&
      !this.panel.isConnected
    ) {
      if (!this.launch.isConnected) document.body.append(this.launch);
    } else this.launch.remove();
    this.checkRecap();
  }

  private checkRecap() {
    const grid =
      this.enabled() && location.pathname === "/packs/open"
        ? document.querySelector<HTMLElement>(".ko-summary > .ko-grid")
        : null;
    if (!grid || grid.closest('[hidden],[inert],[aria-hidden="true"]')) {
      this.recap = "";
      this.lastGrid = undefined;
      return;
    }
    const key = location.search + "|" + grid.childElementCount;
    if (this.lastGrid === grid && key === this.recap) return;
    if (!grid.getClientRects().length) return;
    const ids = recapIds(location.search);
    if (!ids.length) return;
    this.lastGrid = grid;
    this.recap = key;
    this.enqueue({ kind: "complete", ids, faces: faces(grid) });
  }

  private enqueue(request: HistoryRequest) {
    const revision = this.accountRevision;
    const run = async () => {
      if (revision !== this.accountRevision || !this.enabled()) return;
      // An old recap alone must never trigger a native account lookup.
      if (
        request.kind === "complete" &&
        !this.client.displayAccount &&
        !(await chrome.runtime.sendMessage({ op: "packHistoryMatch", id: request.ids[0] }))
      )
        return;
      const account = await this.client.account(undefined, false);
      if (
        revision !== this.accountRevision ||
        !this.enabled() ||
        this.client.displayAccount?.key !== account.key
      )
        return;
      const updated = await send<boolean>(account.key, request);
      if (
        updated &&
        request.kind === "complete" &&
        revision === this.accountRevision &&
        this.panel.isConnected
      )
        void this.show(0);
    };
    this.writes = this.writes.then(run).catch(() => {
      this.recap = "";
      if (this.panel.isConnected) this.message("Could not update Pack History.");
    });
  }

  private shortcut(event: KeyboardEvent) {
    const settings = this.settings;
    if (
      !settings?.hotkeysEnabled ||
      !settings.packHistoryHotkeysEnabled ||
      event.defaultPrevented ||
      isTyping(event) ||
      (!this.panel.isConnected && !this.enabled()) ||
      (event.target === this.size.handle && ["ArrowUp", "ArrowDown"].includes(event.key))
    )
      return;
    const shortcut = shortcutFromEvent(event, true);
    if (!shortcut) return;
    const key = shortcutKey(shortcut);
    const action = PACK_HISTORY.find(({ id }) => {
      const binding = settings.packHistoryHotkeys[id];
      return binding && shortcutKey(binding) === key;
    })?.id;
    if (
      !action ||
      (action !== "toggle" && !this.panel.isConnected) ||
      topDialog() ||
      document.querySelector(
        '[data-kosmore-card-actions],[data-kosmore-focus="pop"],.ko-summary .ko-drop,[aria-modal="true"]:not([hidden])',
      )
    )
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (action === "toggle" && !this.panel.isConnected) {
      this.open();
      this.panel.focus({ preventScroll: true });
      return;
    }
    this.activate(action);
  }

  private activate(action: PackHistoryId) {
    switch (action) {
      case "toggle":
      case "closeHistory":
        return this.close(true);
      case "newer":
        return this.newer.click();
      case "older":
        return this.older.click();
      case "newest":
      case "oldest": {
        const target = action === "newest" ? 0 : this.count - 1;
        if (this.count && target !== this.index) void this.show(target);
        return;
      }
      case "taller":
      case "shorter":
      case "resetHeight":
        return this.size.adjust(action === "taller" ? 50 : action === "shorter" ? -50 : 0);
    }
    const rows = [...this.body.querySelectorAll<HTMLElement>("[data-kosmore-history-row]")];
    if (!rows.length) return;
    let index = rows.findIndex((row) => row.contains(document.activeElement));
    if (index < 0) index = rows.findIndex((row) => row.matches(":hover"));
    if (action === "firstCard") index = 0;
    if (action === "lastCard") index = rows.length - 1;
    if (action === "previousCard") index = index < 0 ? rows.length - 1 : index - 1;
    if (action === "nextCard") index++;
    const row = rows[Math.max(0, Math.min(rows.length - 1, index))];
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: "nearest", inline: "nearest" });
    const context = historyContexts.get(row);
    if (context) this.inspect(context);
    else this.clearInspection();
  }

  private toggle() {
    if (this.panel.isConnected) this.close();
    else this.open();
  }
  open() {
    if (!this.settings) return;
    this.origin =
      document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    this.launch.remove();
    if (!this.panel.isConnected) document.body.append(this.panel);
    void this.show(0);
  }
  private close(focus = false) {
    if (!this.panel.isConnected) return;
    this.clearInspection();
    this.version++;

    this.panel.remove();
    this.body.replaceChildren();
    this.refresh();
    if (focus && this.origin?.isConnected) this.origin.focus({ preventScroll: true });
    this.origin = undefined;
  }
  private message(text: string) {
    this.clearInspection();
    this.count = 0;
    if (this.body.contains(document.activeElement)) this.panel.focus({ preventScroll: true });
    this.title.textContent = "";
    this.older.disabled = this.newer.disabled = true;
    this.body.replaceChildren(el("p", "kmh-empty", text));
  }
  private async show(index: number) {
    const version = ++this.version;
    this.index = index;
    this.message("Loading history…");
    try {
      await this.writes;
      if (version !== this.version) return;
      const owner = (await this.client.account(undefined, false)).key;
      const page = await send<HistoryPage>(owner, { kind: "read", index });
      if (version !== this.version || owner !== this.client.displayAccount?.key) return;
      if (!page.action) {
        this.message(
          this.enabled()
            ? "No completed openings yet."
            : "No saved openings. Enable Pack History to record new ones.",
        );
        return;
      }
      const { action } = page;
      this.count = page.count;
      this.index = page.index;
      this.newer.disabled = page.index === 0;
      this.older.disabled = page.index + 1 >= page.count;
      this.title.textContent = page.index + 1 + " / " + page.count;
      const meta = el("div", "kmh-meta");
      const when = new Date(action.at);
      const count = action.ids.length;
      meta.append(
        el(
          "strong",
          "",
          action.batch
            ? "Pack Spree · " + count + (count === 1 ? " pack" : " packs")
            : "Single pack",
        ),
        el("time", "", when.toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })),
      );
      const list = el("div", "kmh-list");
      list.setAttribute("role", "list");
      list.ariaLabel = action.cards.length + " cards";
      for (const card of action.cards) {
        const row = cardRow(card);
        row.tabIndex = -1;
        row.setAttribute("role", "listitem");
        list.append(row);
      }
      this.body.replaceChildren(meta, list);
    } catch {
      if (version === this.version)
        this.message("Unable to load history. Check your sign-in and try again.");
    }
  }
}
