import type { MarketKey } from "./shared/market-selection";
import { Popup, type TooltipClient } from "./content/popup";
import { FriendTooltip } from "./content/friend-tooltip";
import { saleObservations } from "./content/sale-observation-store";
import { finishOf } from "./shared/sale-observations";
import {
  MARKET_FINISHES_KEY,
  parseMarketFinishes,
  saveMarketFinishes,
} from "./shared/market-preferences";
import { CardNotFoundError } from "./shared/services";
import {
  PORT_PREFIX,
  WINDOW_SCALE,
  WINDOW_SESSION,
  type CardRequest,
  type TooltipSelection,
  type TooltipWindowSession,
} from "./shared/tooltip-window";
import {
  FINISHES,
  type CardInsights,
  type Finish,
  type KosmoraClient,
  type MarketHistory,
  type Settings,
} from "./shared/types";
import type { PopupTab } from "./shared/popup-layout";
import { isTyping, shortcutFromEvent, shortcutKey } from "./shared/hotkeys";

const status = document.querySelector<HTMLElement>("#status")!;
const embedded = window.parent !== window;
const windowId = embedded ? undefined : (await chrome.windows.getCurrent()).id;
// A PiP can be hosted by the game or by the extension's Settings tab.
const hostOrigin =
  location.ancestorOrigins[0] === location.origin ? location.origin : "https://kosmora.io";
const instance = embedded
  ? await new Promise<string>((resolve) => {
      const receive = (event: MessageEvent) => {
        // The PiP owner's content script sends from the opening game tab.
        if (event.origin !== hostOrigin || typeof event.data?.tooltipInstance !== "string") return;
        window.removeEventListener("message", receive);
        resolve(event.data.tooltipInstance);
      };
      window.addEventListener("message", receive);
      parent.postMessage("kosmore.tooltip.ready", hostOrigin);
    })
  : undefined;
let token: string | undefined, dispose: (() => void) | undefined;
let selectedTab: PopupTab | undefined;
let scale: number | undefined;
let updateFinishes: ((values: Finish[]) => void) | undefined;
let updateScale: (() => void) | undefined;
let frameRequested = false;
async function rememberSize() {
  const reply = await chrome.runtime.sendMessage({ op: "tooltipWindowRemember" });
  if (reply?.error) throw new Error(reply.error);
}
let resizeTimer: ReturnType<typeof setTimeout>;
window.addEventListener("resize", () => {
  if (embedded) return;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => void rememberSize().catch(() => {}), 120);
});
async function closeWindow() {
  if (embedded) {
    parent.postMessage("kosmore.tooltip.close", hostOrigin);
    return;
  }
  await rememberSize().catch(() => {});
  window.close();
}
async function resizeWindow(width: number, height: number) {
  if (windowId === undefined) throw new Error("Window unavailable.");
  const win = await chrome.windows.get(windowId);
  if (win.state !== "normal") await chrome.windows.update(windowId, { state: "normal" });
  await chrome.windows.update(windowId, { width, height });
  await rememberSize();
}
let friendSource: Pick<KosmoraClient, "account" | "friends" | "insights"> | undefined;
function connectedSource() {
  if (!friendSource) throw new Error("Inspect a card in Kosmora first.");
  return friendSource;
}
const friendTooltip = new FriendTooltip(
  {
    account: (...args) => connectedSource().account(...args),
    friends: (...args) => connectedSource().friends(...args),
    insights: (...args) => connectedSource().insights(...args),
  },
  () => {},
);
void friendTooltip.restore();
document.addEventListener("keydown", (event) => {
  // Controls inside the tooltip handle Escape themselves, including any open picker.
  if (event.key === "Escape" && !event.defaultPrevented) {
    event.preventDefault();
    void closeWindow();
  }
});

function follow(state?: TooltipWindowSession) {
  if (
    !state ||
    (state.mode === "pictureInPicture"
      ? !embedded || state.owner.instance !== instance
      : embedded || state.windowId !== windowId)
  )
    return;
  if (state.mode !== "pictureInPicture" && state.firstContentSize && !frameRequested) {
    frameRequested = true;
    requestAnimationFrame(() => void chrome.runtime.sendMessage({ op: "tooltipWindowFrame" }));
  }
  if (!state.source) {
    status.textContent = "Hover over a card in Kosmora to show it here.";
    return;
  }
  if (state.source.token === token) return;
  dispose?.();
  token = state.source.token;
  scale ??= state.scale;
  const port = chrome.tabs.connect(state.source.tabId, {
    name: PORT_PREFIX + token,
    documentId: state.source.documentId,
  });
  let view: Popup | undefined, selection: TooltipSelection | undefined;
  let lastShortcutKeys = "";
  function publishShortcutKeys() {
    if (!view || lifetime.signal.aborted) return;
    const keys = view.availableShortcutKeys();
    const serialized = JSON.stringify(keys);
    if (serialized === lastShortcutKeys) return;
    lastShortcutKeys = serialized;
    port.postMessage({ event: "shortcutKeys", keys });
  }
  const shortcutObserver = new MutationObserver(publishShortcutKeys);
  let settings: Settings;
  const histories = new Map<Finish, AbortController>();
  const historyStale = new Map<MarketKey, boolean>();
  const lifetime = new AbortController();
  let nextId = 0;
  const pending = new Map<
    number,
    { finish?: MarketKey; resolve: (value: unknown) => void; reject: (error: Error) => void }
  >();
  function request<T>(request: CardRequest, signal?: AbortSignal): Promise<T> {
    if (lifetime.signal.aborted || signal?.aborted)
      return Promise.reject(new DOMException("Card selection changed.", "AbortError"));
    const id = ++nextId;
    return new Promise<T>((resolve, reject) => {
      const cancel = () => {
        pending.delete(id);
        if (!lifetime.signal.aborted) port.postMessage({ cancel: id });
        reject(new DOMException("Request canceled.", "AbortError"));
      };
      signal?.addEventListener("abort", cancel, { once: true });
      pending.set(id, {
        finish: "finish" in request ? request.finish : undefined,
        resolve: (value) => {
          signal?.removeEventListener("abort", cancel);
          resolve(value as T);
        },
        reject: (error) => {
          signal?.removeEventListener("abort", cancel);
          reject(error);
        },
      });
      port.postMessage({ id, request });
    });
  }
  const client: TooltipClient = {
    peekAuction: (_, finish) => selection?.auctions[finish],
    peekHistory: (_, finish) => selection?.histories[finish],
    account: (signal, fresh) => request({ op: "account", fresh }, signal),
    friends: (signal, fresh) => request({ op: "friends", fresh }, signal),
    activeAuctions: (_, finish, signal) => request({ op: "activeAuctions", finish }, signal),
    lowestListing: (_, finish, signal) => request({ op: "lowestListing", finish }, signal),
    albums: (_, signal) => request({ op: "albums" }, signal),
    cachedListings: (_, signal, cacheOnly) => request({ op: "cachedListings", cacheOnly }, signal),
    tooltipCopies: (_, account, forAction, signal) =>
      request({ op: "tooltipCopies", account, forAction }, signal),
    verifiedCopy: (_, id, account, signal) => request({ op: "verifiedCopy", id, account }, signal),
    add: (album, _, account, manualCopyId, signal) =>
      request({ op: "add", album, account, manualCopyId }, signal),
    remove: (album, _, account) => request({ op: "remove", album, account }),
  };
  function loadHistory(values: Finish[]) {
    view?.setFinishes(values);
    if (!view || !selection?.card) return;
    const needed = new Set([...values, finishOf(selection.card.variant)]);
    for (const [finish, controller] of histories)
      if (!needed.has(finish)) {
        controller.abort();
        histories.delete(finish);
      }
    for (const finish of needed) {
      if (histories.has(finish)) continue;
      const key = view.marketFor(finish);
      const cached = selection.histories[key];
      if (cached && Date.now() - cached.until < 86_400_000)
        view.setHistory(finish, cached.value, cached.stale);
      const job = new AbortController();
      histories.set(finish, job);
      void request<MarketHistory>({ op: "history", finish: key }, job.signal).then(
        (value) => {
          if (!job.signal.aborted) view?.setHistory(finish, value, historyStale.get(key));
        },
        (error) => {
          if (!job.signal.aborted) view?.setHistory(finish, error);
        },
      );
    }
  }
  async function refresh() {
    try {
      const cached = await request<Pick<TooltipSelection, "auctions" | "histories">>({
        op: "refresh",
      });
      if (!selection || !view) return;
      Object.assign(selection, cached);
      for (const finish of FINISHES) {
        const hit = cached.histories[view.marketFor(finish)];
        if (hit) view.setHistory(finish, hit.value, hit.stale);
      }
      view?.showCachedAuction();
    } catch (error) {
      view?.insightsFailed(error);
    }
  }
  let readVersion = 0;
  function loadInsights() {
    const version = ++readVersion;
    void request<CardInsights>({ op: "insights" }).then(
      (details) => {
        if (version !== readVersion) return;
        view?.setInsights(details);
        if (details.copies.length) void view?.loadPrivateAccount();
      },
      (error) => {
        if (version === readVersion) view?.insightsFailed(error);
      },
    );
  }
  function scaledSettings() {
    return {
      ...settings,
      tooltipUiScale: scale!,
      lockTooltipToBrowserZoom: false,
      fullScreenCenteredOnOpen: false,
    };
  }
  updateScale = () => view?.setSettings(scaledSettings());
  function render(value: TooltipSelection) {
    selection = value;
    settings = value.settings;
    const card = value.card && { ...value.card, anchor: document.body };
    friendSource = { ...client, insights: (_, signal) => request({ op: "insights" }, signal) };
    friendTooltip.setSettings(settings);
    document.title = card ? card.name + " · KosMore" : "KosMore · Card tooltip";
    status.hidden = true;
    view = new Popup(
      card,
      client,
      () => void refresh(),
      (reason) => {
        if (reason === "user") void closeWindow();
      },
      (section) => {
        if (section)
          void chrome.tabs.create({ url: chrome.runtime.getURL("options.html#" + section) });
        else void chrome.runtime.openOptionsPage();
      },
      async (percent) => {
        await chrome.storage.local.set({ [WINDOW_SCALE]: percent });
      },
      value.finishes,
      saveMarketFinishes,
      scaledSettings(),
      undefined,
      undefined,
      (change) => {
        if (change.tab) selectedTab = change.tab;
      },
      friendTooltip,
      selectedTab ?? value.tab,
      1,
      {
        navigate: (path, gift) => request({ op: "navigate", path, gift }),
        resizeWindow: embedded ? undefined : resizeWindow,
      },
    );
    selectedTab = view.tab;
    shortcutObserver.observe(view.shadow, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["disabled", "aria-disabled", "hidden", "href"],
    });
    publishShortcutKeys();
    view.manualCopy = value.manualCopy;
    const openLink = (event: MouseEvent) => {
      const link = event.composedPath().find((node) => node instanceof HTMLAnchorElement);
      const path = link?.getAttribute("href");
      if (!path?.startsWith("/") || path.startsWith("//")) return;
      if (event.button > 1) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.button === 1 || event.ctrlKey || event.metaKey || event.shiftKey)
        void chrome.tabs.create({
          url: new URL(path, "https://kosmora.io").href,
          active: event.shiftKey,
        });
      else void request({ op: "navigate", path }).catch((error) => view?.layoutFailed(error));
    };
    for (const type of ["click", "auxclick"] as const)
      document.addEventListener(type, openLink, { capture: true, signal: lifetime.signal });
    if (!card) return;
    view.showCachedAuction();
    if (
      settings.pinnedAlbumsEnabled &&
      Object.values(settings.pinnedAlbums).some((ids) => ids.length)
    )
      void view.loadPrivateAccount();
    loadInsights();
    loadHistory(value.finishes);
  }
  port.onMessage.addListener((msg) => {
    if (lifetime.signal.aborted) return;
    if (msg.event === "selection") return render(msg.value);
    if (msg.event === "settings") {
      settings = msg.value;
      friendTooltip.setSettings(settings);
      view?.setSettings(scaledSettings());
      publishShortcutKeys();
      return;
    }
    if (msg.event === "shortcut") {
      if (msg.key === "Escape") {
        if (view && !view.closePicker()) void closeWindow();
      } else view?.shortcutFor(msg.key)?.();
      return;
    }
    if (msg.event === "signals") {
      view?.setSignals(msg.value);
      return;
    }
    if (msg.event === "validation" && selection) {
      Object.assign(selection, msg.value);
      for (const finish of FINISHES) historyStale.set(finish, !!selection.histories[finish]?.stale);
      view?.validation();
      return;
    }
    if (msg.event === "refreshCard") {
      loadInsights();
      return;
    }
    if (msg.event === "albums") {
      view?.refreshAlbumMembership();
      return;
    }
    if (msg.event === "friends") {
      view?.refreshTrade();
      return;
    }
    if (msg.event === "listings") {
      view?.invalidateListingHistory();
      return;
    }
    if (msg.event === "accountPrice") {
      view?.refreshAccountPrice();
      return;
    }
    const job = pending.get(msg.id);
    if (!job) return;
    pending.delete(msg.id);
    if (msg.error)
      job.reject(msg.missing ? new CardNotFoundError(msg.error) : new Error(msg.error));
    else {
      if (selection && job.finish) {
        if (typeof msg.stale === "boolean") historyStale.set(job.finish, msg.stale);
        if (msg.history) selection.histories[job.finish] = msg.history;
        if (msg.auction) selection.auctions[job.finish] = msg.auction;
      }
      job.resolve(msg.value);
    }
  });
  const heldKeys = new Set<string>();
  window.addEventListener("keyup", (event) => heldKeys.delete(event.code), {
    capture: true,
    signal: lifetime.signal,
  });
  window.addEventListener("blur", () => heldKeys.clear(), { signal: lifetime.signal });
  window.addEventListener(
    "keydown",
    (event) => {
      if (!view || event.defaultPrevented || !settings.hotkeysEnabled || isTyping(event)) return;
      if (event.repeat) {
        if (heldKeys.has(event.code)) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
        return;
      }
      const shortcut = shortcutFromEvent(event, true);
      if (!shortcut) return;
      if (view.shortcutFor(shortcutKey(shortcut))?.()) {
        heldKeys.add(event.code);
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    { capture: true, signal: lifetime.signal },
  );
  updateFinishes = loadHistory;
  function cleanup() {
    if (lifetime.signal.aborted) return;
    lifetime.abort();
    shortcutObserver.disconnect();
    friendSource = undefined;
    friendTooltip.reset();
    view?.dispose();
    view = undefined;
    for (const job of pending.values()) job.reject(new Error("Source tab disconnected."));
    pending.clear();
    histories.clear();
    updateFinishes = undefined;
    updateScale = undefined;
    status.hidden = false;
    status.textContent = "Inspect a card in Kosmora to show it here.";
    document.title = "KosMore · Card tooltip";
  }
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    cleanup();
  });
  dispose = () => {
    cleanup();
    port.disconnect();
  };
}

let revision = 0;
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session" && changes[WINDOW_SESSION]) {
    revision++;
    follow(changes[WINDOW_SESSION].newValue as TooltipWindowSession | undefined);
  }
  if (area !== "local") return;
  const nextScale = changes[WINDOW_SCALE]?.newValue;
  if (typeof nextScale === "number" && nextScale !== scale) {
    scale = nextScale;
    updateScale?.();
  }
  if (changes[MARKET_FINISHES_KEY])
    updateFinishes?.(parseMarketFinishes(changes[MARKET_FINISHES_KEY].newValue));
  saleObservations.external(changes);
});
const initialRevision = revision;
const [initial, saved] = await Promise.all([
  chrome.storage.session.get(WINDOW_SESSION),
  chrome.storage.local.get(WINDOW_SCALE),
]);
const savedScale = saved[WINDOW_SCALE];
if (scale === undefined && typeof savedScale === "number" && savedScale >= 20 && savedScale <= 200)
  scale = savedScale;
if (revision === initialRevision)
  follow(initial[WINDOW_SESSION] as TooltipWindowSession | undefined);
void saleObservations.load();
