import { MarketReports } from "./market-reports";
import { FocusPlanner } from "./focus-planner";
import { visiblePrices } from "./price-status";
import { measure } from "../shared/diagnostics";
import { tooltipSignals } from "./tooltip-signals";
import { nearbyCards } from "./nearby-cards";
import { setRequestPriority } from "../shared/request-scheduler";
import { NativeReadCache } from "../shared/native-read-cache";
import { AlbumCache, albumCatalogKey, albumMembershipKey } from "../shared/album-cache";
import { GameClient } from "../kosmora/client";
import {
  contextKey,
  fusionReviewVisible,
  isCardGridPage,
  isCollectionPage,
  HOST_ID,
  inFusionReview,
  resolveCard,
  topDialog,
} from "../kosmora/dom";
import { isTabRequest, request } from "../shared/messages";
import {
  parsePopupState,
  POPUP_PIN_KEY,
  tooltipScale,
  type PopupState,
  type PopupLayoutChange,
} from "../shared/popup-layout";
import { defaults, parseSettings, readSettings, SETTINGS_KEY } from "../shared/settings";
import { FINISHES, messageOf, type CardContext, type Settings, type Finish } from "../shared/types";
import {
  MARKET_FINISHES_KEY,
  parseMarketFinishes,
  readMarketFinishes,
  saveMarketFinishes,
} from "../shared/market-preferences";
import { Popup } from "./popup";
import { TooltipWindowSource } from "./tooltip-window-source";
import { auctionFields, listingHistoryFields } from "../shared/pricing-card";
import { CardOverlays, priceWarningForPage } from "./card-overlays";
import { NavigationHotkeys } from "./navigation";
import { PACK_FOCUS, PackOpeningHotkeys } from "./pack-opening-hotkeys";
import { SalesOverlays } from "./sales-overlays";
import { openRelist } from "./relist";
import { singleSaleCard } from "../kosmora/sales";
import {
  settingsWithViewOverrides,
  selectionChanged,
  tooltipLayoutTarget,
  listenForCollectionIdentity,
} from "./collection-overlay-context";
import { COLLECTION_PAGE_CHANGED } from "../shared/collection-entry-gate";
import { observePage } from "./page-changes";
import { collectionCounts } from "./collection-counts";
import { AlbumPageMembership } from "./album-page-membership";
import { FriendTooltip } from "./friend-tooltip";
import { ProfileReminders } from "./profile-reminders";
import { TradeInterest } from "./trade-interest";
import { MarketOutcomes } from "./market-outcomes";
import { HistoryResolver, listenToPageRelay } from "./sale-rate-feed";
import { finishOf } from "../shared/sale-observations";
import { saleObservations } from "./sale-observation-store";
import { FusionFamilyImpact } from "./fusion-family";
import { FAMILY_IMPACT_AVAILABLE } from "../shared/feature-availability";
import { TooltipButtons } from "./tooltip-buttons";
import { RELAY_READY } from "../shared/page-relay";
import { listenForGameObservations } from "./game-observations";
import { SERVICES_STATE_KEY, validCardId } from "../shared/services";
import { saleStatusKey, type SaleStatusCache } from "../shared/sale-status";
import { settingsForPage } from "../shared/page-settings";
import { isTyping, shortcutFromEvent, shortcutKey } from "../shared/hotkeys";
import { PackHistory } from "./pack-history";
import { RemainingPacks } from "./remaining-packs";
import { startGiftHandoff } from "./gift-handoff";
import { startReleaseNavigation } from "./release-navigation";

let pageSnapshot:
  { source: Settings; path: string; standard: Settings; fullArt: Settings } | undefined;
function pageSettings(card?: CardContext | null) {
  const path = location.pathname;
  if (pageSnapshot?.source !== settings || pageSnapshot.path !== path) {
    const standard = settingsForPage(settings, path);
    pageSnapshot = {
      source: settings,
      path,
      standard,
      fullArt:
        standard.disableHoverTooltipOnFullArts || standard.disableCardOverlaysOnFullArts
          ? {
              ...standard,
              enabled: standard.enabled && !standard.disableHoverTooltipOnFullArts,
              cardOverlaysEnabled:
                standard.cardOverlaysEnabled && !standard.disableCardOverlaysOnFullArts,
            }
          : standard,
    };
  }
  return card?.variant.fullArt ? pageSnapshot.fullArt : pageSnapshot.standard;
}

const client = new GameClient(
  undefined,
  new NativeReadCache(chrome.storage.local),
  new AlbumCache(chrome.storage.local),
);
const focusPlanner = new FocusPlanner(client);
client.stageNearby = nearbyCards();
const counts = collectionCounts(client, (ids) => overlays.refreshHighlights(ids, "native"));
startGiftHandoff(client);
const packHistory = new PackHistory(client, openFromKeyboard, () => {
  if (current?.fromPackHistory && !popup?.isPinned) hide();
});
const extensionItems = [
  { label: "Pack History", enabled: () => packHistory.enabled(), open: () => packHistory.open() },
];
let stopReleaseNavigation = startReleaseNavigation(options, extensionItems);
window.addEventListener("pagehide", () => stopReleaseNavigation());
window.addEventListener("pageshow", (event) => {
  if (event.persisted) stopReleaseNavigation = startReleaseNavigation(options, extensionItems);
});
const albumPage = new AlbumPageMembership(client);
const friendTooltip = new FriendTooltip(client, () => {
  if (popup && !popup.isPinned) laterHide();
});
new ProfileReminders(client, "social").start();
new ProfileReminders(client).start();
const tradeInterest = new TradeInterest(client);
tradeInterest.start();
const overlays = new CardOverlays(
  client,
  () => packHistory.open(),
  (options) => openRelist(client, salesOverlays, options),
);
overlays.start();
const salesOverlays = new SalesOverlays(client);
salesOverlays.start();
const fusionFamily = FAMILY_IMPACT_AVAILABLE ? new FusionFamilyImpact(client) : undefined;
fusionFamily?.start();
const tooltipButtons = new TooltipButtons(openFromButton);
tooltipButtons.start();
let identityRevision = 0;
let observedHandle: string | undefined;
const marketOutcomes = new MarketOutcomes(saleObservations);
const historyResolver = new HistoryResolver(saleObservations);
let globalSettings = defaults();
let settings = globalSettings;
let browserZoom: number | undefined;
function observesPolicyData() {
  return (
    (settings.salesOverlaysEnabled && settings.salesCustomPricingEnabled) ||
    settings.showCustomHighlights
  );
}
function tracksListingPrices() {
  return (
    !!client.displayAccount ||
    settings.enabled ||
    (settings.cardOverlaysEnabled &&
      settings.showCustomHighlights &&
      (settings.packShowHighlights ||
        settings.collectionShowHighlights ||
        settings.albumsShowHighlights ||
        settings.fusionPreviewShowHighlights ||
        settings.fusionResultsShowHighlights)) ||
    (settings.salesOverlaysEnabled &&
      (settings.showSalesMyLastListing ||
        settings.salesDiscountEnabled ||
        settings.salesCustomPricingEnabled))
  );
}
function gridNeedsCards() {
  return isCardGridPage() && (pageSettings().enabled || overlays.enabled());
}
function needsServicesCards() {
  const page = pageSettings();
  return (
    page.enabled ||
    observesPolicyData() ||
    page.cardOverlaysEnabled ||
    !!priceWarningForPage(settings) ||
    settings.salesOverlaysEnabled ||
    (FAMILY_IMPACT_AVAILABLE && settings.familyImpactOverlaysEnabled) ||
    (settings.socialEnabled &&
      (settings.friendTooltipEnabled || settings.showTradePossibleInterest))
  );
}
let cardRefresh: ReturnType<typeof setTimeout> | undefined;
const changedCards = new Map<string, number | undefined>();
function refreshServiceControls(ids?: string[], firstFetchedAt?: Record<string, number>) {
  if (!ids) {
    clearTimeout(cardRefresh);
    cardRefresh = undefined;
    changedCards.clear();
    client.clearServiceViews();
    overlays.invalidate();
    salesOverlays.invalidate();
    tooltipWindow.changed("refreshCard");
    if (popup && current) void show(current);
    return;
  }
  for (const id of ids)
    if (!changedCards.has(id) || firstFetchedAt?.[id] === undefined)
      changedCards.set(id, firstFetchedAt?.[id]);
  cardRefresh ??= setTimeout(() => {
    cardRefresh = undefined;
    // A cold read usually installs its own result before the broadcast settles.
    // Replacements must also refresh older badges held by other consumers.
    const affected = new Set<string>();
    for (const [id, first] of changedCards)
      if (client.serviceCardChanged(id, first)) affected.add(id);
    const settled = new Set([...changedCards.keys()].filter((id) => !affected.has(id)));
    changedCards.clear();
    if (settled.size) overlays.refreshHighlights(settled, "market");
    if (!affected.size) return;
    overlays.refreshCards(affected);
    salesOverlays.refreshCards(affected);
    tooltipWindow.changed("refreshCard", affected);
    if (popup && current && affected.has(current.subjectId)) void show(current);
  }, 80);
}
function syncRelayPreferences() {
  focusPlanner.sync(settings, observedHandle);
  const family = FAMILY_IMPACT_AVAILABLE && settings.familyImpactOverlaysEnabled;
  const saleFamily = family && settings.showSalesFamilyOverlay;

  window.postMessage(
    {
      type: RELAY_READY,
      preferences: {
        ...focusPlanner.gates,
        diagnostics: true,
        servicesCards: needsServicesCards(),
        pricingCollection: true,
        packOpenings: true,
        packHistory: settings.packOpeningsEnabled && settings.packHistoryEnabled,
        inventory: true,
        fusion: family && settings.showFusionFamilyOverlay,
        vortex: family && settings.showVortexFamilyOverlay,
        familyMilestones:
          family &&
          (settings.showFusionFamilyOverlay ||
            settings.showVortexFamilyOverlay ||
            settings.showTradeFamilyOverlay ||
            settings.showSalesFamilyOverlay),
        saleFamily,
        saleMarketPrices:
          settings.salesOverlaysEnabled &&
          (settings.showSalesMedian ||
            settings.showSalesLastSale ||
            settings.showSalesLowestListing ||
            settings.salesCustomPricingEnabled),
        listingPrices: true,
        listingChanges: true,
      },
    },
    location.origin,
  );
}
function showRemainingPackCount() {
  return settings.packOpeningsEnabled && settings.showRemainingPackCount;
}
const remainingPacks = new RemainingPacks(client, showRemainingPackCount);
let pinnedState: PopupState = { pinned: false, position: null };
let fusionReview: { pin: PopupState; previousCard: CardContext | null; url: string } | undefined;
const reports = new MarketReports();
let preferencesLoaded = false;
function visiblePin() {
  return fusionReview?.pin ?? pinnedState;
}
function popupSettings(card?: CardContext | null) {
  return {
    ...pageSettings(card),
    popupPosition: tooltipLayoutTarget(globalSettings)
      ? settings.popupPosition
      : (visiblePin().position ?? settings.popupPosition),
  };
}
const navigationHotkeys = new NavigationHotkeys(() => settings, client, navigationAway);
const packOpeningHotkeys = new PackOpeningHotkeys(
  () => settings,
  openFromKeyboard,
  closeKeyboardTooltip,
  navigationAway,
  (element) => element === popup?.host || friendTooltip.contains(element),
  () => !!(popup?.isPinned && popup.host.matches(":popover-open") && pageSettings().enabled),
);
let marketFinishes: Finish[] = [...FINISHES];
let pendingFilterWrites = 0;
let updateTooltipHistory: ((finishes: Finish[]) => void) | undefined;
const tooltipWindow = new TooltipWindowSource(
  client,
  popupSettings,
  () => marketFinishes,
  (active) => {
    tooltipButtons.setPoppedOut(active);
    if (active && !preferencesLoaded && !popup) return;
    hide();
    if (!active && preferencesLoaded && pageSettings().enabled && visiblePin().pinned)
      restorePinnedView();
  },
  (context, receive, signal) => overlays.signals(context, receive, signal),
);
const preferencesReady = Promise.all([
  readMarketFinishes().catch(() => marketFinishes),
  request<PopupState>({ op: "popupState" })
    .then(parsePopupState)
    .catch(() => pinnedState),
  readSettings().catch(() => settings),
  request<number>({ op: "browserZoom" }).catch(() => 1),
  tooltipWindow.status().catch(() => {}),
]).then(([finishes, state, savedSettings, initialZoom]) => {
  browserZoom ??= initialZoom;
  friendTooltip.setBrowserZoom(browserZoom);
  marketFinishes = finishes;
  globalSettings = savedSettings;
  settings = settingsWithViewOverrides(globalSettings);
  pinnedState = state;
  preferencesLoaded = true;
  reports.scan(settings);
  albumPage.scan(settings.pinnedAlbumsEnabled);
  syncFusionReview();
  marketOutcomes.start();
  listenToPageRelay(saleObservations, window, false);
  client.onHistoryLoaded((id, history, loadedAt) => {
    historyResolver.receive(id, history, loadedAt);
  });
  overlays.setSettings(settings, globalSettings);
  syncRelayPreferences();
  friendTooltip.setSettings(pageSettings());
  void friendTooltip.restore();
  navigationHotkeys.start();
  salesOverlays.setSettings(settings);
  fusionFamily?.setSettings(settings);
  tooltipButtons.setSettings(settings);
  if (!pageSettings().enabled) hide();
  else if (visiblePin().pinned) restorePinnedView();
  packHistory.start(globalSettings);
  packOpeningHotkeys.start();
  remainingPacks.start();
  stopReleaseNavigation.refresh();
});
listenForGameObservations({
  client,
  overlays,
  preferencesReady,
  gridNeedsCards,
  collection: counts.receive,
  needsServicesCards,
  tracksListingPrices,
  identity(raw, at) {
    const observed = client.observeIdentity(raw, at) ?? "";
    if (!observed || (observedHandle !== undefined && observedHandle !== observed))
      counts.reset(true);
    observedHandle = observed;
    if (settings.focusAccounts || /^\/(packs|families)\/?$/.test(location.pathname))
      syncRelayPreferences();
    const revision = ++identityRevision;
    void chrome.storage.local.get("kosmore.pricingAccount").then((saved) => {
      if (revision !== identityRevision) return;
      const verified = saved["kosmore.pricingAccount"];
      const forget =
        !observed ||
        (!!verified && verified !== observed && client.displayAccount?.key !== observed);
      return chrome.storage.local.set({
        "kosmore.gameAccountHint": observed,
        ...(forget && { "kosmore.pricingAccount": "" }),
      });
    });
  },
  detailsChanged(id) {
    overlays.refreshSaleStatus(new Set([id]));
    tooltipWindow.changed("refreshCard", new Set([id]));
    if (current?.subjectId === id && popup) void show(current);
  },
  inventory(ids) {
    if (showRemainingPackCount()) remainingPacks.inventory(ids);
  },
});
// Returning to a tab makes its saved layout the starting point for new tabs.
// Another tab can become the source even when the browser doesn't blur this page.
let reportedActive = false;
function reportActive() {
  if (document.hidden) return;
  reportedActive = true;
  void request({ op: "popupActive" }).catch(() => {
    reportedActive = false;
  });
}
window.addEventListener("focus", reportActive);
window.addEventListener("blur", () => {
  reportedActive = false;
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && document.hasFocus()) reportActive();
});
for (const type of ["pointermove", "pointerdown", "keydown"] as const)
  window.addEventListener(
    type,
    (event) => {
      if (!reportedActive && event.isTrusted) reportActive();
    },
    true,
  );
if (document.hasFocus()) reportActive();
let current: CardContext | null = null,
  popup: Popup | undefined;
let activeRequest: AbortController | undefined,
  openTimer: ReturnType<typeof setTimeout> | undefined,
  closeTimer: ReturnType<typeof setTimeout> | undefined;
const loadHeaderSignals = tooltipSignals(
  overlays,
  () => popup,
  () => settings,
);
let lastUrl = location.href,
  hovered = false,
  buttonOpened = false,
  keyboardOpened = false,
  dialog: HTMLDialogElement | undefined;
function cancelClose() {
  clearTimeout(closeTimer);
}
function hide() {
  buttonOpened = false;
  keyboardOpened = false;
  clearTimeout(openTimer);
  cancelClose();
  activeRequest?.abort();
  activeRequest = undefined;
  updateTooltipHistory = undefined;
  popup?.dispose();
  popup = undefined;
  current = null;
}
function dismiss(reason: "user" | "album" = "user") {
  const source = buttonOpened ? current : null;
  if (reason === "user" && popup?.isPinned) saveLayout(popup, { pinned: false });
  hide();
  if (source) tooltipButtons.focus(source);
}
function navigationAway() {
  hovered = false;
  hide();
  if (pageSettings().enabled && visiblePin().pinned) restorePinnedView();
}
function syncPinnedSaleCard() {
  if (location.pathname !== "/market/sell") return false;
  const card = singleSaleCard(document);
  if (!card || !pageSettings(card).enabled) return false;
  if (
    card.anchor !== current?.anchor ||
    contextKey(card) !== contextKey(current) ||
    popup?.context !== current
  ) {
    clearTimeout(openTimer);
    cancelClose();
    current = card;
    void show(card, { restorePinned: true });
  }
  return true;
}
function restorePinnedView() {
  if (tooltipWindow.active) return;
  if (!syncPinnedSaleCard() && !popup && !current) createView(null);
}
function syncFusionReview() {
  if (!preferencesLoaded) return false;
  const active =
    settings.fusionSettingsEnabled &&
    (settings.fusionReviewOverlayButton || settings.fusionReviewOutsideClickOnly) &&
    fusionReviewVisible();
  if (active === !!fusionReview) return false;
  const previous = fusionReview;
  if (active) {
    fusionReview = {
      pin: { pinned: false, position: null, tab: pinnedState.tab },
      previousCard: popup?.isPinned ? popup.context : null,
      url: lastUrl,
    };
  }
  hovered = false;
  hide();
  friendTooltip.setFusionReview(active);
  if (!active) {
    fusionReview = undefined;
    if (pageSettings().enabled && pinnedState.pinned) {
      const card = previous?.previousCard;
      const restored =
        card?.anchor.isConnected && previous?.url === location.href && resolveCard(card.anchor);
      if (
        restored &&
        card &&
        pageSettings(restored).enabled &&
        contextKey(restored) === contextKey(card)
      ) {
        current = restored;
        void show(restored, { restorePinned: true });
      } else restorePinnedView();
    }
  }
  return true;
}
function checkUrl() {
  if (lastUrl === location.href) return;
  const previousUrl = new URL(lastUrl);
  const previous = settingsForPage(settings, previousUrl.pathname);
  lastUrl = location.href;
  if (preferencesLoaded) reports.scan(settings);
  counts.reset();
  tooltipWindow.invalidate();
  albumPage.scan(settings.pinnedAlbumsEnabled);
  packHistory.refresh();
  overlays.reviewRouteChanged();
  overlays.setSettings(settings, globalSettings);
  syncRelayPreferences();
  const reviewChanged = syncFusionReview();
  if (packOpeningHotkeys.keepFocusOnRecap(previousUrl, current)) {
    const recap = current && resolveCard(current.anchor);
    if (recap && current && contextKey(recap) !== contextKey(current)) {
      if (!pageSettings(recap).enabled) navigationAway();
      else if (keyboardOpened) openFromKeyboard(recap);
      else {
        current = recap;
        void show(recap);
      }
    }
    return;
  }
  packOpeningHotkeys.reset();
  friendTooltip.setSettings(pageSettings());
  tooltipButtons.setSettings(settings);
  if (
    previous.cardOverlaysEnabled !== pageSettings().cardOverlaysEnabled ||
    priceWarningForPage(settings, previousUrl.pathname) !== priceWarningForPage(settings)
  )
    overlays.invalidate();
  if (!reviewChanged) navigationAway();
}
function laterHide() {
  cancelClose();
  if (popup?.isPinned || buttonOpened || keyboardOpened) return;
  closeTimer = setTimeout(() => {
    if (
      !popup?.isPinned &&
      !keyboardOpened &&
      !hovered &&
      !popup?.host.matches(":hover") &&
      !popup?.shadow.activeElement &&
      !friendTooltip.keepsOpen(popup?.host)
    )
      hide();
  }, settings.dismissDelayMs);
}
function options(section?: "stat-boxes") {
  void chrome.runtime
    .sendMessage({ requestId: crypto.randomUUID(), op: "openOptions", section })
    .catch(() => {});
}
function clearFocusOnHover(context: CardContext) {
  if (
    settings.tooltipTakesFocus &&
    !(
      context.anchor.matches(".bsell-row") &&
      document.activeElement?.matches(".bsell-row :is(input,select,textarea)")
    ) &&
    !(
      context.surface === "summary" && document.activeElement?.matches(".ko-summary .ko-grid-open")
    ) &&
    context.anchor.matches(":hover")
  ) {
    let active = document.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    if (active instanceof HTMLElement || active instanceof SVGElement) active.blur();
  }
}
async function show(
  context: CardContext,
  { fresh = false, fromHover = false, restorePinned = false } = {},
) {
  await preferencesReady;
  if (!chrome.runtime?.id) {
    hide();
    return;
  }
  if (
    !pageSettings(context).enabled ||
    current !== context ||
    (!restorePinned && !buttonOpened && !keyboardOpened && tooltipButtons.blocksHover(context))
  )
    return;
  client.resolveNumbering(context);
  if (tooltipWindow.active) {
    if (restorePinned) return;
    if (fromHover) clearFocusOnHover(context);
    buttonOpened = false;
    await tooltipWindow.select(context, visiblePin().tab ?? "market").catch(() => {});
    return;
  }
  activeRequest?.abort();
  const placement = popup?.pinnedPlacement();
  const manualCopy =
    popup?.context && contextKey(popup.context) === contextKey(context)
      ? popup.manualCopy
      : undefined;
  popup?.dispose();
  current = context;
  const abort = new AbortController();
  setRequestPriority(abort.signal, "interactive");
  activeRequest = abort;
  updateTooltipHistory = undefined;
  const started = performance.now();
  const view = createView(context, placement);
  view.manualCopy = manualCopy;
  if (fromHover) clearFocusOnHover(context);
  const valid = () => !abort.signal.aborted && popup === view && current === context;
  try {
    if (
      settings.pinnedAlbumsEnabled &&
      Object.values(settings.pinnedAlbums).some((ids) => ids.length)
    )
      void view.loadPrivateAccount();
    view.showCachedAuction(fresh);
    loadHeaderSignals(view, context, abort.signal);
    const detail =
      client.hasObservedCopies(context.subjectId) && !client.displayAccount
        ? client
            .account(abort.signal, false)
            .then(() => client.insights(context.subjectId, abort.signal, fresh))
        : client.insights(context.subjectId, abort.signal, fresh);
    void detail.then(
      (d) => {
        if (!valid()) return;
        view.setInsights(d, fresh);
        measure("Tooltip ms", performance.now() - started);
        if (d.copies.length) void view.loadPrivateAccount();
      },
      (error) => {
        if (valid()) view.insightsFailed(error);
      },
    );
    const historyJobs = new Map<Finish, AbortController>();
    const settled = new Set<Finish>();
    updateTooltipHistory = (finishes) => {
      if (!valid()) return;
      const needed = [...new Set([finishOf(context.variant), ...finishes])];
      for (const [finish, job] of historyJobs) {
        if (needed.includes(finish)) continue;
        job.abort();
        historyJobs.delete(finish);
      }
      for (const finish of needed) {
        if (historyJobs.has(finish) || settled.has(finish)) continue;
        const job = new AbortController();
        historyJobs.set(finish, job);
        const signal = AbortSignal.any([abort.signal, job.signal]);
        setRequestPriority(signal, "interactive");
        const hit = client.peekHistory(context.subjectId, view.marketFor(finish));
        if (hit && Date.now() - hit.until < 86_400_000)
          view.setHistory(finish, hit.value, fresh || hit.stale);
        void client
          .history(context.subjectId, view.marketFor(finish), signal, fresh)
          .then(
            (history) => {
              if (signal.aborted || !valid()) return;
              settled.add(finish);
              view.setHistory(
                finish,
                history,
                client.peekHistory(context.subjectId, view.marketFor(finish))?.stale,
              );
            },
            (error) => {
              if (signal.aborted || !valid()) return;
              view.setHistory(finish, error instanceof Error ? error : new Error(messageOf(error)));
            },
          )
          .finally(() => {
            if (historyJobs.get(finish) === job) historyJobs.delete(finish);
          });
      }
    };
    updateTooltipHistory(marketFinishes);
  } catch (error) {
    if (valid()) {
      view.insightsFailed(error);
      view.albumsFailed(error);
      for (const f of FINISHES) view.setHistory(f, new Error(messageOf(error)));
    }
  }
}
function pinPosition() {
  const scale = tooltipScale(
    settings.tooltipUiScale,
    settings.lockTooltipToBrowserZoom,
    browserZoom ?? 1,
  );
  return (
    popupSettings().popupPosition ?? {
      left: Math.max(12 * scale, innerWidth - (settings.popupWidth + 12) * scale),
      top: 12 * scale,
    }
  );
}
function createView(context: CardContext | null, placement = popup?.pinnedPlacement()) {
  dialog = topDialog();
  const pin = visiblePin();
  if (!placement && pin.pinned)
    placement = {
      ...pinPosition(),
      tab: pin.tab ?? "market",
    };
  const view = new Popup(
    context,
    client,
    () => {
      if (!context) return;
      const signal = activeRequest?.signal;
      void client
        .refreshCachedCard(context.subjectId, signal)
        .then(() => {
          if (popup !== view || signal?.aborted) return;
          for (const finish of FINISHES) {
            const hit = client.peekHistory(context.subjectId, view.marketFor(finish));
            if (hit) view.setHistory(finish, hit.value, hit.stale);
          }
          view.showCachedAuction();
        })
        .catch(() => {});
    },
    dismiss,
    options,
    (percent) =>
      request<void>({ op: "setTooltipScale", percent, view: tooltipLayoutTarget(globalSettings) }),
    marketFinishes,
    async (finishes) => {
      marketFinishes = [...finishes];
      updateTooltipHistory?.(marketFinishes);
      pendingFilterWrites++;
      try {
        await saveMarketFinishes(finishes);
      } finally {
        pendingFilterWrites--;
      }
    },
    popupSettings(context),
    placement,
    () => {
      cancelClose();
      if (view.isPinned && keyboardOpened) packOpeningHotkeys.restoreCardFocus();
      else if (!view.isPinned && !current) hide();
      else if (!view.isPinned && !hovered) laterHide();
    },
    (change) => saveLayout(view, change),
    friendTooltip,
    pin.tab,
    browserZoom,
    {
      open: (view) => {
        return tooltipWindow.select(context, view.tab, view.manualCopy, {
          ...view.popOutContentSize(),
          scale: popupSettings(context).tooltipUiScale,
        });
      },
    },
  );
  popup = view;
  view.host.addEventListener("mousedown", (event) => {
    if (!view.isPinned || !context || event.button !== 0) return;
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || resolveCard(active)?.anchor !== context.anchor) return;
    const targets = event.composedPath().flatMap((node) => {
      const target = node instanceof HTMLLabelElement ? node.control : node;
      return target instanceof HTMLElement ? [target] : [];
    });
    const choice = targets.find((target) =>
      target.matches('select, input[type="checkbox"], input[type="radio"]'),
    );
    if (choice) {
      // Native labels and pickers may focus their control during activation.
      const pointerChoice = new AbortController();
      choice.addEventListener("blur", () => pointerChoice.abort(), {
        once: true,
        signal: pointerChoice.signal,
      });
      choice.addEventListener(
        "change",
        () => {
          pointerChoice.abort();
          if (popup === view && view.isPinned && active.isConnected)
            active.focus({ preventScroll: true });
        },
        { capture: true, once: true, signal: pointerChoice.signal },
      );
    }
    if (
      targets.some(
        (target) =>
          target.isContentEditable ||
          target.matches('textarea, select, input:not([type="checkbox"], [type="radio"])'),
      )
    )
      return;
    // Keep focus on the card while allowing the tooltip's click action to run.
    event.preventDefault();
  });
  view.host.addEventListener("pointerenter", cancelClose);
  view.host.addEventListener("pointerleave", () => {
    if (!hovered) laterHide();
  });
  view.host.addEventListener("focusin", cancelClose);
  view.host.addEventListener("focusout", () => {
    if (!hovered) laterHide();
  });
  return view;
}
function saveLayout(view: Popup, change: PopupLayoutChange) {
  const pin = visiblePin();
  const target = tooltipLayoutTarget(globalSettings);
  Object.assign(pin, {
    ...(change.tab ? { tab: change.tab } : {}),
    pinned: change.pinned ?? pin.pinned,
    position: target ? pin.position : (change.position ?? pin.position),
  });
  if (fusionReview) return;
  settings = {
    ...settings,
    popupPosition: change.position ?? settings.popupPosition,
    popupWidth: change.width ?? settings.popupWidth,
    popupHeight: change.height ?? settings.popupHeight,
  };
  if (!target)
    globalSettings = {
      ...globalSettings,
      popupPosition: settings.popupPosition,
      popupWidth: settings.popupWidth,
      popupHeight: settings.popupHeight,
    };
  void request<PopupState>({ op: "popupLayout", change, view: target }).catch((error) =>
    view.layoutFailed(error),
  );
}
function outsideClickClosesTooltipOnly() {
  return (
    settings.outsideClickClosesTooltipOnly ||
    (settings.fusionSettingsEnabled &&
      settings.fusionReviewOutsideClickOnly &&
      inFusionReview(popup?.context?.anchor))
  );
}
function enter(target: Element, pointer?: PointerEvent) {
  if (
    overlays.showingActions ||
    target.closest("[data-kosmore-card-actions]") ||
    (pointer && target.closest("[data-kosmore-returned]"))
  ) {
    clearTimeout(openTimer);
    if (!popup?.isPinned) hide();
    return;
  }
  if (pointer) packOpeningHotkeys.inspectSummaryCard(target);
  if (!pageSettings().enabled) return;
  if (tooltipButtons.contains(target)) {
    clearTimeout(openTimer);
    cancelClose();
    return;
  }
  if (friendTooltip.contains(target)) {
    cancelClose();
    return;
  }
  if (target.closest(`#${HOST_ID}`)) {
    if (outsideClickClosesTooltipOnly() && popup && current !== popup.context) {
      clearTimeout(openTimer);
      current = popup.context;
    }
    cancelClose();
    return;
  }
  if (!pointer && (keyboardOpened || target.hasAttribute(PACK_FOCUS))) return;
  if (popup?.isPinned && syncPinnedSaleCard()) return;
  const context = resolveCard(target);
  if (!context || !pageSettings(context).enabled) {
    hovered = false;
    if (context) {
      clearTimeout(openTimer);
      current = popup?.context ?? null;
    }
    return;
  }
  if (buttonOpened || tooltipButtons.blocksHover(context)) {
    clearTimeout(openTimer);
    return;
  }
  hovered = true;
  cancelClose();
  if (
    current &&
    contextKey(current) === contextKey(context) &&
    current.anchor === context.anchor &&
    (!tooltipWindow.active || tooltipWindow.displays(context))
  )
    return;
  if (popup?.isPinned || (popup && outsideClickClosesTooltipOnly())) clearTimeout(openTimer);
  else hide();
  keyboardOpened = false;
  current = context;
  const fromHover = !!pointer && pointer.pointerType !== "touch";
  openTimer = setTimeout(() => {
    if (current === context && !overlays.showingActions) void show(context, { fromHover });
  }, settings.hoverDelayMs);
}
function openFromButton(context: CardContext) {
  if (!pageSettings(context).enabled) return;
  if (popup?.isPinned && syncPinnedSaleCard()) return;
  packOpeningHotkeys.inspectSummaryCard(context.anchor);
  clearTimeout(openTimer);
  cancelClose();
  if (
    current &&
    popup &&
    current.anchor === context.anchor &&
    contextKey(current) === contextKey(context)
  ) {
    dismiss();
    return;
  }
  if (!popup?.isPinned) hide();
  hovered = false;
  buttonOpened = true;
  current = context;
  void show(context);
}
function openFromKeyboard(context: CardContext) {
  if (!pageSettings(context).enabled) {
    closeKeyboardTooltip();
    return;
  }
  clearTimeout(openTimer);
  cancelClose();
  if (
    keyboardOpened &&
    popup &&
    current?.anchor === context.anchor &&
    contextKey(current) === contextKey(context)
  )
    return;
  buttonOpened = false;
  keyboardOpened = true;
  hovered = false;
  current = context;
  void show(context);
}
function closeKeyboardTooltip() {
  if (keyboardOpened) navigationAway();
}
function insideTooltip(event: Event) {
  return event
    .composedPath()
    .some(
      (node) => node === popup?.host || (node instanceof Element && friendTooltip.contains(node)),
    );
}
function closeOnlyOutside(event: Event) {
  if (
    event instanceof MouseEvent &&
    event.type === "click" &&
    event.detail === 0 &&
    event.target instanceof Element &&
    event.target.closest(`[${PACK_FOCUS}]`)
  )
    return false;
  if (insideTooltip(event)) return false;
  if (tooltipWindow.active)
    return (
      settings.fusionSettingsEnabled &&
      settings.fusionReviewOutsideClickOnly &&
      !settings.fusionReviewOutsideClickOnlyDisableWhenPoppedOut &&
      inFusionReview(tooltipWindow.displayedContext?.anchor) &&
      fusionReviewVisible()
    );
  return !!popup && !popup.isPinned && outsideClickClosesTooltipOnly();
}
function dismissOutside() {
  if (tooltipWindow.active) tooltipWindow.invalidate();
  dismiss();
}
function consumeDismissal(event: Event) {
  event.preventDefault();
  event.stopImmediatePropagation();
}
// Consume the entire press, including its later click after dismiss() removes the
// tooltip. Otherwise links, native pointer handlers, and selection still fire.
let outsidePress: { pointerId: number; button: number; expires: number } | undefined;
window.addEventListener(
  "pointerdown",
  (event) => {
    outsidePress = undefined;
    if (!closeOnlyOutside(event)) return;
    outsidePress = {
      pointerId: event.pointerId,
      button: event.button,
      expires: Infinity,
    };
    consumeDismissal(event);
    dismissOutside();
  },
  { capture: true, passive: false },
);
for (const type of [
  "pointerup",
  "pointercancel",
  "mousedown",
  "mouseup",
  "click",
  "auxclick",
  "contextmenu",
]) {
  window.addEventListener(
    type,
    (event) => {
      if (outsidePress && Date.now() > outsidePress.expires) outsidePress = undefined;
      if (outsidePress) {
        if (
          event instanceof PointerEvent &&
          type.startsWith("pointer") &&
          event.pointerId !== outsidePress.pointerId
        )
          return;
        if (
          event instanceof MouseEvent &&
          type !== "pointercancel" &&
          event.button !== outsidePress.button
        )
          return;
        consumeDismissal(event);
        if (["click", "auxclick", "contextmenu", "pointercancel"].includes(type))
          outsidePress = undefined;
        else if (type === "pointerup") outsidePress.expires = Date.now() + 1000;
      } else if (["click", "auxclick"].includes(type) && closeOnlyOutside(event)) {
        // Keyboard/synthetic activation can arrive without a pointerdown.
        consumeDismissal(event);
        dismissOutside();
      }
    },
    { capture: true, passive: false },
  );
}
window.addEventListener("blur", () => {
  outsidePress = undefined;
});
document.addEventListener(
  "pointerdown",
  (event) => {
    if ((!buttonOpened && !(settings.fullScreenCenteredOnOpen && popup)) || popup?.isPinned) return;
    if (
      event
        .composedPath()
        .some(
          (node) =>
            (node instanceof Element && tooltipButtons.contains(node)) ||
            node === popup?.host ||
            (node instanceof Element && friendTooltip.contains(node)),
        )
    )
      return;
    dismiss();
  },
  true,
);
// A summary animation or expanding Pack History can put a card under the
// launcher click. Wait for real mouse movement before opening a tooltip.
let pointerX: number | undefined;
let pointerY: number | undefined;
let deferredSummaryHover: Element | undefined;
document.addEventListener(
  "pointermove",
  (event) => {
    if (event.pointerType !== "mouse") return;
    if (event.clientX === pointerX && event.clientY === pointerY) return;
    pointerX = event.clientX;
    pointerY = event.clientY;
    if (deferredSummaryHover && event.target === deferredSummaryHover)
      enter(deferredSummaryHover, event);
    deferredSummaryHover = undefined;
  },
  true,
);
document.addEventListener(
  "pointerover",
  (event) => {
    deferredSummaryHover = undefined;
    if (event.pointerType === "mouse") {
      const stationary =
        pointerX === undefined || (event.clientX === pointerX && event.clientY === pointerY);
      if (
        stationary &&
        event.target instanceof Element &&
        (((!current?.fromPackHistory || keyboardOpened) &&
          event.target.closest("[data-kosmore-history-row]")) ||
          (location.pathname === "/packs/open" &&
            current?.surface === "summary" &&
            event.target.closest(".ko-summary .ko-grid > li") &&
            !current.anchor.contains(event.target)))
      ) {
        deferredSummaryHover = event.target;
        cancelClose();
        return;
      }
    }
    if (
      event
        .composedPath()
        .some((node) => node instanceof Element && node.matches(".friend-trigger"))
    ) {
      clearTimeout(openTimer);
      current = popup?.context ?? null;
      cancelClose();
      return;
    }
    if (event.target instanceof Element) enter(event.target, event);
  },
  true,
);
document.addEventListener(
  "pointerout",
  (event) => {
    const next = event.relatedTarget;
    if (
      next instanceof Element &&
      (popup?.host.contains(next) || current?.anchor.contains(next) || friendTooltip.contains(next))
    )
      return;
    hovered = false;
    laterHide();
  },
  true,
);
document.addEventListener(
  "focusin",
  (event) => {
    if (
      event
        .composedPath()
        .some(
          (el) =>
            el instanceof Element &&
            el.matches(
              '[data-kosmore-card-actions],[data-kosmore-focus="pop"],[data-badge][aria-haspopup=dialog]',
            ),
        )
    ) {
      clearTimeout(openTimer);
      if (!popup?.isPinned) hide();
      return;
    }
    if (
      event
        .composedPath()
        .some((node) => node instanceof Element && node.matches(".friend-trigger"))
    ) {
      clearTimeout(openTimer);
      current = popup?.context ?? null;
      cancelClose();
      return;
    }
    if (event.target instanceof Element) enter(event.target);
  },
  true,
);
document.addEventListener(
  "focusout",
  (event) => {
    if (event.relatedTarget instanceof Element && current?.anchor.contains(event.relatedTarget))
      return;
    laterHide();
  },
  true,
);
const heldTooltipKeys = new Set<string>();
function ownsKeyboard(event: KeyboardEvent) {
  return (
    event
      .composedPath()
      .some(
        (el) =>
          el instanceof Element &&
          el.matches(
            "[data-kosmore-card-actions],[data-kosmore-focus],[data-badge][aria-haspopup=dialog]",
          ),
      ) ||
    (event.key === "Escape" &&
      !!document.querySelector('[data-kosmore-card-actions],[data-kosmore-focus="pop"]'))
  );
}
window.addEventListener("keyup", (event) => heldTooltipKeys.delete(event.code), true);
window.addEventListener("blur", () => heldTooltipKeys.clear());
window.addEventListener(
  "keydown",
  (event) => {
    if (ownsKeyboard(event)) return;
    const view = popup;
    const open = view?.host.matches(":popover-open");
    const remote = tooltipWindow.connected;
    if (
      !settings.hotkeysEnabled ||
      event.defaultPrevented ||
      (!open && !remote && !(event.repeat && heldTooltipKeys.has(event.code))) ||
      isTyping(event) ||
      (location.pathname === "/packs/open" && document.querySelector(".ko-summary .ko-drop"))
    )
      return;
    const dialog = topDialog();
    if (dialog && !dialog.contains(view?.host ?? tooltipWindow.displayedContext?.anchor ?? null))
      return;
    if (event.repeat) {
      if (heldTooltipKeys.has(event.code)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      return;
    }
    heldTooltipKeys.delete(event.code);
    if (!open && !remote) return;
    const shortcut = shortcutFromEvent(event, true);
    if (!shortcut) return;
    const key = shortcutKey(shortcut);
    if (!(view ? view.shortcutFor(key)?.() : tooltipWindow.sendShortcut(key))) return;
    heldTooltipKeys.add(event.code);
    event.preventDefault();
    event.stopImmediatePropagation();
  },
  true,
);
document.addEventListener(
  "keydown",
  (event) => {
    if (
      event
        .composedPath()
        .some((node) => node instanceof Element && node.hasAttribute("data-kosmore-profile"))
    )
      return;
    if (event.key !== "Escape" || ownsKeyboard(event)) return;
    if (popup) {
      event.stopImmediatePropagation();
      event.preventDefault();
      if (!popup.closePicker()) dismiss();
    } else if (tooltipWindow.connected && !event.defaultPrevented && !isTyping(event)) {
      const dialog = topDialog();
      if (dialog && !dialog.contains(tooltipWindow.displayedContext?.anchor ?? null)) return;
      if (!tooltipWindow.sendShortcut("Escape")) return;
      event.stopImmediatePropagation();
      event.preventDefault();
    }
  },
  true,
);
window.addEventListener("wheel", (event) => popup?.restoreCanceledWheel(event), {
  capture: true,
  passive: true,
});
for (const type of ["touchstart", "touchmove", "touchend", "touchcancel"] as const)
  window.addEventListener(type, (event) => popup?.restoreCanceledTouch(event), {
    capture: true,
    passive: true,
  });
window.addEventListener("scroll", () => popup?.position(), {
  passive: true,
  capture: true,
});
window.addEventListener("resize", () => popup?.position());
window.visualViewport?.addEventListener("resize", () => popup?.position());
window.visualViewport?.addEventListener("scroll", () => popup?.position());
window.addEventListener("popstate", checkUrl);
window.addEventListener("hashchange", checkUrl);
const navigation = (window as Window & { navigation?: EventTarget }).navigation;
navigation?.addEventListener("navigatesuccess", checkUrl);
window.addEventListener("pagehide", hide);
window.addEventListener("pagehide", () => tooltipWindow.invalidate());
window.addEventListener("pageshow", async (event) => {
  if (!event.persisted) return;
  await tooltipWindow.status().catch(() => {});
  // Another document in this tab may have changed the pin while this one was frozen.
  pinnedState = await request<PopupState>({ op: "popupState" })
    .then(parsePopupState)
    .catch(() => pinnedState);
  if (!syncFusionReview()) navigationAway();
});
observePage((changes) => {
  counts.scan(changes);
  if (isCollectionPage()) document.dispatchEvent(new Event(COLLECTION_PAGE_CHANGED));
  if (lastUrl !== location.href) {
    checkUrl();
    return;
  }
  if (preferencesLoaded) reports.scan(settings);
  if (preferencesLoaded) albumPage.scan(settings.pinnedAlbumsEnabled, changes);
  if (syncFusionReview()) return;
  if (popup && topDialog() !== dialog) {
    if (popup.isPinned) {
      dialog = topDialog();
      popup.mount();
    } else {
      hide();
      return;
    }
  }
  if (popup?.isPinned && !popup.host.isConnected) popup.mount();
  if (popup?.isPinned && syncPinnedSaleCard()) return;
  if (!current) return;
  if (!current.anchor.isConnected) {
    if (!popup?.isPinned) hide();
    return;
  }
  const next = resolveCard(current.anchor);
  if (!next) {
    if (!popup?.isPinned) hide();
    return;
  }
  if (contextKey(next) !== contextKey(current)) {
    if (!pageSettings(next).enabled || tooltipButtons.usesButton(next.anchor)) {
      navigationAway();
      return;
    }
    if (popup?.isPinned) {
      current = next;
      void show(next);
      return;
    }
    const wasHovered = hovered;
    hide();
    if (wasHovered) enter(next.anchor);
  }
});
let saleRevision = 0;
function applySaleChanges(next?: SaleStatusCache, before?: SaleStatusCache) {
  saleRevision++;
  client.setSaleCache(next);
  const ids = new Set<string>();
  for (const id of new Set([
    ...Object.keys(before?.changes ?? {}),
    ...Object.keys(next?.changes ?? {}),
  ])) {
    const old = before?.changes[id],
      change = next?.changes[id];
    if (
      old?.subjectId === change?.subjectId &&
      old?.finish === change?.finish &&
      old?.listed === change?.listed &&
      old?.canceled === change?.canceled &&
      old?.startPrice === change?.startPrice
    )
      continue;
    if (old?.subjectId) ids.add(old.subjectId);
    if (change?.subjectId) ids.add(change.subjectId);
  }
  for (const id of new Set([
    ...Object.keys(before?.copies ?? {}),
    ...Object.keys(next?.copies ?? {}),
  ]))
    if (before?.copies[id]?.at !== next?.copies[id]?.at) ids.add(id);
  if (!ids.size) return;
  overlays.refreshSaleStatus(ids);
  if (overlays.highlightUses(...listingHistoryFields, ...auctionFields))
    overlays.refreshHighlights(ids);
  salesOverlays.refreshCachedPrices(ids);
  if (current && ids.has(current.subjectId)) popup?.showCachedAuction();
}
client.onUnauthenticated = () => {
  observedHandle = "";
  if (settings.focusAccounts || /^\/(packs|families)\/?$/.test(location.pathname))
    syncRelayPreferences();
  identityRevision++;
  void chrome.storage.local.set({ "kosmore.pricingAccount": "", "kosmore.gameAccountHint": "" });
};
client.onVerifiedAccount = (account) => {
  identityRevision++;
  if (observedHandle !== undefined && observedHandle !== account.key) counts.reset(true);
  observedHandle = account.key;
  counts.verified();
  syncRelayPreferences();
  void chrome.storage.local.set({
    "kosmore.pricingAccount": account.key,
    "kosmore.gameAccountHint": account.key,
  });
  salesOverlays.refreshAccountPrices();
  overlays.refreshAccountPrices();
  popup?.refreshAccountPrice();
  tooltipWindow.changed("accountPrice");
  const key = saleStatusKey(account.key);
  const revision = ++saleRevision;
  void chrome.storage.local
    .get(key)
    .then((data) => {
      if (revision === saleRevision && client.displayAccount?.key === account.key)
        applySaleChanges(data[key] as SaleStatusCache | undefined);
    })
    .catch(() => {});
  if (
    settings.enabled ||
    (settings.salesOverlaysEnabled &&
      (settings.showSalesMyLastListing || settings.salesDiscountEnabled))
  )
    void request({
      op: "listingAccountVerified",
      accountKey: account.key,
      subjectId: "0",
    }).catch(() => {});
};
client.onAccountChange(() => {
  counts.reset(true);
  syncRelayPreferences();
  tooltipWindow.invalidate();
  albumPage.accountChanged();
  tradeInterest.refresh();
  friendTooltip.reset();
  navigationAway();
  overlays.invalidate();
  salesOverlays.invalidate();
});
listenForCollectionIdentity((check) => client.observeCollectionVerification(check));
client.onListingsChanged((ids) => {
  if (overlays.highlightUses(...listingHistoryFields)) overlays.refreshHighlights(ids);
  tooltipWindow.changed("listings");
  popup?.invalidateListingHistory();
  salesOverlays.invalidateListings();
});
const recheckAccount = () => {
  if (
    client.displayAccount &&
    (tradeInterest.showingPrivateData ||
      friendTooltip.showingPrivateNotes ||
      popup?.usesPrivateData ||
      (pageSettings().cardOverlaysEnabled &&
        overlays.enabled() &&
        (settings.showOnSaleOverlay || settings.showFriendInterestOverlay)) ||
      (salesOverlays.enabled() && settings.salesDiscountEnabled) ||
      fusionFamily?.enabled())
  )
    void client
      .account(
        undefined,
        tradeInterest.showingPrivateData || friendTooltip.showingPrivateNotes,
        "focus",
      )
      .catch(() => {});
};
let focusTimer: ReturnType<typeof setTimeout> | undefined;
function resume() {
  clearTimeout(focusTimer);
  focusTimer = setTimeout(() => {
    if (!document.hidden) recheckAccount();
  }, 60);
}
window.addEventListener("focus", resume);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) resume();
});
window.addEventListener(selectionChanged, () => {
  if (preferencesLoaded) applySettings(settingsWithViewOverrides(globalSettings));
});
function applySettings(next: Settings) {
  const previous = settings;
  settings = next;
  reports.scan(settings);
  // Changing just these destinations must not restart a badge read, account
  // check or Collection lookahead on the page behind Pack History.
  if (
    (previous.marketShowHighlights !== next.marketShowHighlights ||
      previous.marketHighlightPolicy !== next.marketHighlightPolicy ||
      previous.packHistoryShowHighlights !== next.packHistoryShowHighlights ||
      previous.packHistoryHighlightPolicy !== next.packHistoryHighlightPolicy) &&
    JSON.stringify({
      ...previous,
      marketShowHighlights: next.marketShowHighlights,
      marketHighlightPolicy: next.marketHighlightPolicy,
      packHistoryShowHighlights: next.packHistoryShowHighlights,
      packHistoryHighlightPolicy: next.packHistoryHighlightPolicy,
    }) === JSON.stringify(next)
  ) {
    overlays.setLocalHighlights(globalSettings);
    return;
  }
  tooltipWindow.settingsChanged();
  if (previous.pinnedAlbumsEnabled !== next.pinnedAlbumsEnabled)
    albumPage.scan(next.pinnedAlbumsEnabled);
  // Stat preferences only change what the tooltip draws from its local snapshot.
  if (
    JSON.stringify({
      ...previous,
      stats: next.stats,
      statBoxesEnabled: next.statBoxesEnabled,
    }) === JSON.stringify(next)
  ) {
    popup?.setStatSettings(pageSettings());
    return;
  }
  overlays.setSettings(settings, globalSettings);
  syncRelayPreferences();
  const reviewChanged = syncFusionReview();
  if (
    !reviewChanged &&
    current &&
    tooltipButtons.usesButton(current.anchor, previous) !==
      tooltipButtons.usesButton(current.anchor, settings)
  )
    navigationAway();
  friendTooltip.setSettings(pageSettings());
  navigationHotkeys.settingsChanged();
  if (previous.packOpeningsEnabled !== settings.packOpeningsEnabled)
    packOpeningHotkeys.setEnabled(settings.packOpeningsEnabled);
  if (previous.packOpeningHotkeysEnabled && !settings.packOpeningHotkeysEnabled)
    packOpeningHotkeys.reset();
  else if (!settings.hotkeysEnabled) packOpeningHotkeys.cancelHotkeyActions();
  if (!settings.hotkeysEnabled || !settings.hoverTooltipHotkeysEnabled) heldTooltipKeys.clear();
  salesOverlays.setSettings(settings);
  fusionFamily?.setSettings(settings);
  tooltipButtons.setSettings(settings);
  if (!pageSettings().enabled) hide();
  else if (!pageSettings(current).enabled || !pageSettings(popup?.context).enabled)
    navigationAway();
  else if (popup) {
    popup.setSettings(popupSettings(popup.context));
    updateTooltipHistory?.(marketFinishes);
    if (current && activeRequest) loadHeaderSignals(popup, current, activeRequest.signal);
  } else if (visiblePin().pinned && !settingsForPage(previous, location.pathname).enabled) {
    restorePinnedView();
  }
  packOpeningHotkeys.dismissFoundPackAutomatically();
  remainingPacks.refresh();
  packHistory.configure(globalSettings);
  stopReleaseNavigation.refresh();
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[POPUP_PIN_KEY]) reportedActive = false;
  if (
    area === "local" &&
    client.displayAccount &&
    (changes[albumMembershipKey(client.displayAccount.key)] ||
      changes[albumCatalogKey(client.displayAccount.key)])
  ) {
    tooltipWindow.changed("albums");
    popup?.refreshAlbumMembership();
  }
  if (area === "local" && client.displayAccount) {
    const sale = changes[saleStatusKey(client.displayAccount.key)];
    if (sale)
      applySaleChanges(
        sale.newValue as SaleStatusCache | undefined,
        sale.oldValue as SaleStatusCache | undefined,
      );
  }
  const observed = changes["kosmore.gameAccountHint"]?.newValue;
  if (
    area === "local" &&
    typeof observed === "string" &&
    client.displayAccount &&
    client.displayAccount.key !== observed
  )
    client.observeIdentity(null);
  if (area === "local" && changes[SERVICES_STATE_KEY]) {
    reports.reset();
    reports.scan(settings);
    refreshServiceControls();
  }
  if (area === "local") saleObservations.external(changes);
  if (area === "local" && Object.keys(changes).some((key) => key.startsWith("kosmore.friend."))) {
    popup?.refreshTrade();
    tooltipWindow.changed("friends");
    overlays.invalidate();
    if (popup && current && activeRequest) loadHeaderSignals(popup, current, activeRequest.signal);
  }
  if (area === "local" && changes[SETTINGS_KEY]) {
    globalSettings = parseSettings(changes[SETTINGS_KEY].newValue);
    applySettings(settingsWithViewOverrides(globalSettings));
  }
  if (area === "local" && changes[MARKET_FINISHES_KEY] && pendingFilterWrites === 0) {
    marketFinishes = parseMarketFinishes(changes[MARKET_FINISHES_KEY].newValue);
    popup?.setFinishes(marketFinishes);
    updateTooltipHistory?.(marketFinishes);
  }
});
const worker = chrome.runtime.getManifest().background;
const workerUrl =
  worker && "service_worker" in worker ? chrome.runtime.getURL(worker.service_worker) : undefined;
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || sender.tab || (sender.url && sender.url !== workerUrl))
    return false;
  if (
    message?.op === "policyObservationsChanged" &&
    Array.isArray(message.ids) &&
    message.ids.every(validCardId) &&
    (!message.account || message.account === client.displayAccount?.key)
  ) {
    const ids = new Set<string>(message.ids);
    if (message.account) {
      overlays.refreshHighlights(ids, "native");
      if (current && ids.has(current.subjectId))
        void popup?.refreshObservedCopies().catch(() => {});
    } else
      void Promise.all([...ids].map((id) => client.syncMarket(id)))
        .then(() => {
          overlays.marketChanged(ids);
          salesOverlays.refreshHistory(ids);
          if (current && popup && ids.has(current.subjectId))
            for (const finish of FINISHES) {
              const hit = client.peekHistory(current.subjectId, popup.marketFor(finish));
              if (hit) popup.setHistory(finish, hit.value, hit.stale);
            }
        })
        .catch(() => {});

    return false;
  }
  if (message?.op === "tooltipWindowMode" && typeof message.active === "boolean") {
    tooltipWindow.setActive(message.active);
    return false;
  }
  if (message?.op === "browserZoomChanged" && Number.isFinite(message.zoom) && message.zoom > 0) {
    browserZoom = message.zoom;
    friendTooltip.setBrowserZoom(message.zoom);
    popup?.setBrowserZoom(message.zoom);
    return false;
  }
  if (message?.op === "visiblePrices") {
    respond(visiblePrices());
    return false;
  }
  if (
    message?.op === "servicesValidation" &&
    Array.isArray(message.ids) &&
    message.ids.length <= 100 &&
    message.ids.every(validCardId) &&
    Number.isSafeInteger(message.receivedAt)
  ) {
    void client
      .syncPriceTiming(message.ids)
      .then((ids) => {
        if (!ids.size) return;
        overlays.validation(ids, message.receivedAt);
        salesOverlays.validation(ids, message.receivedAt);
        if (current && ids.has(current.subjectId)) popup?.validation();
        tooltipWindow.validation(ids);
      })
      .catch(() => {
        measure("Invalid observations");
      });
    return false;
  }
  if (
    message?.op === "servicesCardsChanged" &&
    Array.isArray(message.ids) &&
    message.ids.length <= 100 &&
    message.ids.every(validCardId)
  ) {
    refreshServiceControls(message.ids, message.firstFetchedAt);
    return false;
  }
  if (
    message?.op === "confirmedListingsChanged" &&
    message.account === client.displayAccount?.key
  ) {
    salesOverlays.invalidateListings();
    if (overlays.highlightUses(...listingHistoryFields)) overlays.refreshHighlights();
    return false;
  }
  if (!isTabRequest(message)) return false;
  if (message.op === "listingCacheChanged") {
    client.listingsChanged(message.accountKey, message.ids && new Set(message.ids));
    respond({ requestId: message.requestId, ok: true, data: null });
    return false;
  }
  if (message.op === "readListingBatch" || message.op === "cancelListingBatch") return false;
  void (async () => {
    const account = await client.account(undefined, false);
    if (message.op === "session") return account;
    if (account.key !== message.accountKey)
      throw new Error(
        "Your Kosmora account changed. Return to Settings with the linked player signed in.",
      );
    return message.op === "listFamilies" ? client.families(undefined, true) : client.albums();
  })().then(
    (data) => respond({ requestId: message.requestId, ok: true, data }),
    (error) =>
      respond({
        requestId: message.requestId,
        ok: false,
        error: messageOf(error),
      }),
  );
  return true;
});
