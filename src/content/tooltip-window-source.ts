import type { GameClient } from "../kosmora/client";
import { contextKey } from "../kosmora/dom";
import { CardNotFoundError } from "../shared/services";
import { setRequestPriority } from "../shared/request-scheduler";
import { MARKET_KEYS } from "../shared/market-selection";
import { messageOf, type CardContext, type MarketVariant, type Settings } from "../shared/types";
import {
  PORT_PREFIX,
  WINDOW_PAGE,
  type CardRequest,
  type TooltipChange,
  type TooltipSelection,
} from "../shared/tooltip-window";
import type { PopupTab } from "../shared/popup-layout";
import type { CardSignals } from "./card-signals";
import { giftPath } from "./gift-handoff";
import { TooltipPictureInPicture } from "./tooltip-picture-in-picture";

interface Selection {
  token: string;
  context: CardContext | null;
  url: string;
  tab: PopupTab;
  manualCopy?: TooltipSelection["manualCopy"];
}

export class TooltipWindowSource {
  private pip = new TooltipPictureInPicture();
  active = false;
  private selection?: Selection;
  private port?: chrome.runtime.Port;
  private shortcutKeys = new Set<string>();
  private refreshSignals?: () => void;
  private revision = 0;
  constructor(
    private client: GameClient,
    private settings: (card: CardContext | null) => Settings,
    private finishes: () => MarketVariant[],
    private modeChanged: (active: boolean) => void,
    private signals: (
      card: CardContext,
      receive: (signals: CardSignals) => void,
      signal: AbortSignal,
    ) => Promise<CardSignals>,
  ) {
    chrome.runtime.onConnect.addListener((port) => {
      const selection = this.selection;
      if (
        !selection ||
        port.name !== PORT_PREFIX + selection.token ||
        port.sender?.id !== chrome.runtime.id ||
        port.sender.url !== chrome.runtime.getURL(WINDOW_PAGE)
      )
        return;
      this.connect(port, selection);
    });
  }
  async status() {
    const revision = this.revision;
    const reply = await chrome.runtime.sendMessage({ op: "tooltipWindowStatus" });
    if (revision === this.revision) this.setActive(reply?.value === true);
  }
  setActive(active: boolean) {
    this.revision++;
    if (this.active === active) return;
    this.active = active;
    if (!active) this.invalidate();
    this.modeChanged(active);
  }
  invalidate() {
    this.port?.disconnect();
    this.cleanup?.();
    this.selection = undefined;
  }
  displays(context: CardContext) {
    const previous = this.displayedContext;
    return previous?.anchor === context.anchor && contextKey(previous) === contextKey(context);
  }
  get displayedContext() {
    return this.port ? this.selection?.context : null;
  }
  get connected() {
    return !!this.port;
  }
  sendShortcut(key: string) {
    if (!this.port || (key !== "Escape" && !this.shortcutKeys.has(key))) return false;
    this.port.postMessage({ event: "shortcut", key });
    return true;
  }
  async select(
    context: CardContext | null,
    tab: PopupTab,
    manualCopy?: Selection["manualCopy"],
    opening?: { width: number; height: number; scale: number },
  ) {
    if (!opening && context && this.displays(context)) return;
    this.invalidate();
    const token = crypto.randomUUID();
    const instance =
      opening && this.settings(context).popOutMode === "pictureInPicture"
        ? crypto.randomUUID()
        : undefined;
    const pip = instance && opening ? await this.pip.open(opening, instance) : undefined;
    const revision = this.revision;
    this.selection = { context, tab, manualCopy, token, url: location.href };
    try {
      const reply = await chrome.runtime.sendMessage({
        op: opening ? "tooltipWindowOpen" : "tooltipWindowSelect",
        token,
        instance,
        ...opening,
      });
      if (reply?.error || !reply) throw new Error(reply?.error ?? "The extension is unavailable.");
      if (this.revision === revision && this.selection?.token === token)
        this.setActive(reply.value === true);
      if (pip && !reply.value) pip.close();
    } catch (error) {
      pip?.close();
      throw error;
    }
  }
  settingsChanged() {
    if (!this.selection) return;
    const value = this.settings(this.selection.context);
    if (!value.enabled) this.invalidate();
    else {
      this.port?.postMessage({ event: "settings", value });
      this.refreshSignals?.();
    }
  }
  changed(event: TooltipChange, ids?: ReadonlySet<string>) {
    const card = this.selection?.context;
    if (!card || (ids && !ids.has(card.subjectId))) return;
    this.port?.postMessage({ event });
    if (event === "refreshCard" || event === "friends") this.refreshSignals?.();
  }
  private pushValidation?: () => void;
  validation(ids: ReadonlySet<string>) {
    const card = this.selection?.context;
    if (card && ids.has(card.subjectId)) this.pushValidation?.();
  }
  private cleanup?: () => void;
  private connect(port: chrome.runtime.Port, selection: Selection) {
    this.port?.disconnect();
    this.cleanup?.();
    this.port = port;
    const { context } = selection,
      id = context?.subjectId;
    const lifetime = new AbortController();
    const requests = new Map<number, AbortController>();
    const cleanup = () => {
      lifetime.abort();
      if (this.port === port) {
        this.shortcutKeys.clear();
        this.port = undefined;
        this.pushValidation = undefined;
        this.refreshSignals = undefined;
        this.cleanup = undefined;
      }
    };
    this.cleanup = cleanup;
    port.onDisconnect.addListener(cleanup);
    const send = (message: object) => {
      if (!lifetime.signal.aborted) port.postMessage(message);
    };
    function cardDetails(card: CardContext) {
      const { anchor, ...details } = card;
      return details;
    }
    const client = this.client;
    function cachedMarket() {
      const auctions: TooltipSelection["auctions"] = {},
        histories: TooltipSelection["histories"] = {};
      if (id)
        for (const finish of MARKET_KEYS) {
          auctions[finish] = client.peekAuction(id, finish);
          histories[finish] = client.peekHistory(id, finish);
        }
      return { auctions, histories };
    }
    this.pushValidation = () => send({ event: "validation", value: cachedMarket() });
    const snapshot: TooltipSelection = {
      card: context ? cardDetails(context) : null,
      settings: this.settings(context),
      tab: selection.tab,
      manualCopy: selection.manualCopy,
      finishes: this.finishes(),
      ...cachedMarket(),
    };
    send({ event: "selection", value: snapshot });
    if (context) {
      let signalRead: AbortController | undefined;
      this.refreshSignals = () => {
        signalRead?.abort();
        signalRead = new AbortController();
        const signal = AbortSignal.any([lifetime.signal, signalRead.signal]);
        const receive = (value: CardSignals) => {
          if (!signal.aborted) send({ event: "signals", value });
        };
        void this.signals(context, receive, signal)
          .then(receive)
          .catch(() => {});
      };
      this.refreshSignals();
    }
    async function handle(req: CardRequest, signal: AbortSignal) {
      if (!context || !id || location.href !== selection.url)
        throw new Error("Inspect the card again in Kosmora.");
      switch (req.op) {
        case "insights":
          if (client.hasObservedCopies(id) && !client.displayAccount)
            await client.account(signal, false);
          return client.insights(id, signal);
        case "refresh":
          await client.refreshCachedCard(id, signal);
          return cachedMarket();
        case "history":
          return client.history(id, req.finish, signal);
        case "account":
          return client.account(signal, req.fresh);
        case "friends":
          return client.friends(signal, req.fresh);
        case "activeAuctions":
          return client.activeAuctions(id, req.finish, signal);
        case "lowestListing":
          return client.lowestListing(id, req.finish, signal);
        case "cachedListings":
          return client.cachedListings(id, signal, req.cacheOnly);
        case "albums":
          return client.albums(id, signal);
        case "tooltipCopies":
          return client.tooltipCopies(context, req.account, req.forAction, signal);
        case "verifiedCopy":
          return client.verifiedCopy(id, req.id, req.account, signal);
        case "add":
          return client.add(req.album, context, req.account, req.manualCopyId, signal);
        case "remove":
          return client.remove(req.album, id, req.account);
        case "navigate": {
          const path = req.gift ? giftPath(req.gift.copy, req.gift.account) : req.path;
          const url = new URL(path, location.origin);
          if (url.origin !== location.origin) throw new Error("Invalid Kosmora link.");
          location.assign(url.href);
          return;
        }
      }
    }
    port.onMessage.addListener(async (message) => {
      if (lifetime.signal.aborted) return;
      if (message.event === "shortcutKeys") {
        this.shortcutKeys = new Set(message.keys);
        return;
      }
      if (message.cancel) {
        requests.get(message.cancel)?.abort();
        return;
      }
      const controller = new AbortController();
      requests.set(message.id, controller);
      const signal = AbortSignal.any([lifetime.signal, controller.signal]);
      setRequestPriority(signal, "interactive");
      try {
        const value = await handle(message.request, signal);
        if (!signal.aborted) {
          const req: CardRequest = message.request;
          send({
            id: message.id,
            value,
            ...(id &&
              req.op === "history" && {
                history: client.peekHistory(id, req.finish),
                stale: client.peekHistory(id, req.finish)?.stale,
              }),
            ...(id &&
              (req.op === "activeAuctions" || req.op === "lowestListing") && {
                auction: client.peekAuction(id, req.finish),
              }),
          });
        }
      } catch (error) {
        send({
          id: message.id,
          error: messageOf(error),
          missing: error instanceof CardNotFoundError,
        });
      } finally {
        requests.delete(message.id);
      }
    });
  }
}
