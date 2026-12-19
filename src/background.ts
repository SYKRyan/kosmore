import { allowed, chaseKey } from "./shared/focus";
import { installNativeBudget } from "./native-budget";
import { installDiagnostics } from "./diagnostics";
import { applyViewChange } from "./shared/collection-write";
import { isRequest, type Result, type Session } from "./shared/messages";
import { messageOf } from "./shared/types";
import {
  parsePopupPosition,
  parsePopupState,
  POPUP_PIN_KEY,
  POPUP_SESSION_PREFIX,
  FRIEND_POPUP_SESSION_PREFIX,
} from "./shared/popup-layout";
import {
  parseSettings,
  readSettings,
  saveSettings,
  SETTINGS_KEY,
  withSettingsLock,
} from "./shared/settings";
import { installListingBackground } from "./listing-background";
import { installServicesBackground } from "./services-background";
import { installPolicySnapshots } from "./policy-snapshots";
import { installPricingCollection } from "./pricing-collection";
import { ReleaseChecker } from "./release-check";
import { installTooltipWindow } from "./tooltip-window-background";
import { WINDOW_PAGE } from "./shared/tooltip-window";
installDiagnostics();
installNativeBudget();
installTooltipWindow();
const releaseChecker = new ReleaseChecker();
installPricingCollection();
installPolicySnapshots();
installListingBackground(installServicesBackground());
chrome.runtime.onInstalled.addListener(() => {
  void withSettingsLock(async () => {
    const stored = (await chrome.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY];
    if (
      stored !== undefined &&
      (!stored ||
        typeof stored !== "object" ||
        !("schemaVersion" in stored) ||
        stored.schemaVersion !== 1)
    )
      return;
    const raw = stored as Record<string, unknown> | undefined;
    const {
      salesPricingPolicies,
      hasHadPricingPolicy,
      highlightPolicies,
      hasHadHighlightPolicy,
      salesPricingFunctions,
    } = parseSettings(raw);
    if (
      raw?.hasHadHighlightPolicy === hasHadHighlightPolicy &&
      JSON.stringify(raw.highlightPolicies) === JSON.stringify(highlightPolicies) &&
      JSON.stringify(raw.salesPricingFunctions ?? []) === JSON.stringify(salesPricingFunctions) &&
      raw?.hasHadPricingPolicy === hasHadPricingPolicy &&
      JSON.stringify(raw?.salesPricingPolicies) === JSON.stringify(salesPricingPolicies)
    )
      return;
    await chrome.storage.local.set({
      [SETTINGS_KEY]: {
        schemaVersion: 1,
        ...raw,
        salesPricingPolicies,
        hasHadPricingPolicy,
        highlightPolicies,
        hasHadHighlightPolicy,
        salesPricingFunctions,
      },
    });
  });
});
let layoutWrites = Promise.resolve();

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (
    !["collectionViewChange", "tradeNotesPin"].includes(message?.op) ||
    sender.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    !sender.tab ||
    !sender.url?.startsWith("https://kosmora.io/")
  )
    return false;
  const write = withSettingsLock(async () => {
    const settings = await readSettings();
    if (message.op === "collectionViewChange") applyViewChange(settings, message.change);
    else if (typeof message.pinned === "boolean") settings.tradeNotesPinned = message.pinned;
    else throw new Error("Invalid pin setting.");
    await saveSettings(settings);
  });
  void write.then(
    () => respond({ ok: true }),
    (error) => respond({ ok: false, error: messageOf(error) }),
  );
  return true;
});
chrome.tabs.onZoomChange.addListener(({ tabId, newZoomFactor }) => {
  void chrome.tabs
    .sendMessage(tabId, { op: "browserZoomChanged", zoom: newZoomFactor })
    .catch(() => {}); // Only a loaded game tab has a receiver.
});
chrome.tabs.onRemoved.addListener((tabId) => {
  layoutWrites = layoutWrites
    .then(() =>
      chrome.storage.session.remove([
        "kosmore.relist." + tabId,
        `${POPUP_SESSION_PREFIX}${tabId}`,
        `${FRIEND_POPUP_SESSION_PREFIX}${tabId}`,
      ]),
    )
    .catch(() => {});
});
chrome.action.onClicked.addListener(() => {
  void chrome.runtime.openOptionsPage();
});
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || !isRequest(message)) return false;
  const isOptions = sender.url?.split(/[?#]/, 1)[0] === chrome.runtime.getURL("options.html");
  const isGame = !!sender.tab && sender.url?.startsWith("https://kosmora.io/");
  if (
    message.op === "relistTools" &&
    isGame &&
    sender.frameId === 0 &&
    sender.tab?.id !== undefined
  ) {
    const key = "kosmore.relist." + sender.tab.id;
    const handle = async () => {
      if (message.path) {
        await chrome.storage.session.set({
          [key]: {
            url: "https://kosmora.io" + message.path,
            account: message.accountKey,
            until: Date.now() + 60000,
          },
        });
        return;
      }
      const saved = (await chrome.storage.session.get(key))[key] as
        { url: string; until: number; account: string } | undefined;
      if (!saved) return;
      await chrome.storage.session.remove(key);
      if (saved.url === sender.url && saved.until > Date.now()) return saved.account;
    };
    void handle().then(
      (data) => respond({ requestId: message.requestId, ok: true, data }),
      (e) => respond({ requestId: message.requestId, ok: false, error: messageOf(e) }),
    );
    return true;
  }
  if (message.op === "focusChoice" && isGame && sender.frameId === 0) {
    void withSettingsLock(async () => {
      const settings = await readSettings(),
        f = settings.focusAccounts?.[message.accountKey];
      if (
        !settings.fusionSettingsEnabled ||
        !f ||
        !allowed(f, message.collected ? "alerts" : "enabled")
      )
        throw Error("Focus preference disabled.");
      if (message.collected) {
        const entry = f.chases?.find((c) => chaseKey(c) === message.collected);
        if (!entry) throw Error("Chase no longer exists.");
        entry.collected = true;
      } else if (message.goal) f.goal = message.goal;
      await saveSettings(settings);
    }).then(
      () => respond({ requestId: message.requestId, ok: true }),
      (err) => respond({ requestId: message.requestId, ok: false, error: messageOf(err) }),
    );
    return true;
  }
  if (message.op === "setTooltipScale" && isGame && sender.frameId === 0) {
    const write = withSettingsLock(async () => {
      const settings = await readSettings();
      if (message.view) {
        const { account, id } = message.view;
        const view = settings.collectionViews[account]?.views.find((item) => item.id === id);
        if (!settings.collectionViewsEnabled || !view?.enabled || !view.tooltip?.enabled)
          throw new Error("This collection view no longer uses custom tooltip settings.");
        view.tooltip.settings.tooltipUiScale = message.percent;
      } else {
        settings.tooltipUiScale = message.percent;
      }
      await saveSettings(settings);
    });
    void write.then(
      () => respond({ requestId: message.requestId, ok: true }),
      (error) => respond({ requestId: message.requestId, ok: false, error: messageOf(error) }),
    );
    return true;
  }
  if (message.op === "checkRelease") {
    if (!isOptions && !(isGame && sender.frameId === 0)) return false;
    void releaseChecker.check(isOptions).then(
      (data) => respond({ requestId: message.requestId, ok: true, data }),
      (error) => respond({ requestId: message.requestId, ok: false, error: messageOf(error) }),
    );
    return true;
  }
  if (message.op === "browserZoom" && isGame && sender.tab?.id !== undefined) {
    void chrome.tabs.getZoom(sender.tab.id).then(
      (data) => respond({ requestId: message.requestId, ok: true, data }),
      (error) => respond({ requestId: message.requestId, ok: false, error: messageOf(error) }),
    );
    return true;
  }
  if (
    (message.op === "popupState" ||
      message.op === "popupActive" ||
      message.op === "popupLayout" ||
      message.op === "friendPopupState" ||
      message.op === "friendPopupLayout") &&
    (isGame ||
      (sender.url === chrome.runtime.getURL(WINDOW_PAGE) &&
        (message.op === "friendPopupState" || message.op === "friendPopupLayout"))) &&
    sender.tab?.id !== undefined &&
    sender.frameId === 0
  ) {
    const friendPopup = message.op === "friendPopupState" || message.op === "friendPopupLayout";
    const key = `${friendPopup ? FRIEND_POPUP_SESSION_PREFIX : POPUP_SESSION_PREFIX}${sender.tab.id}`;
    const result = layoutWrites.then(async () => {
      const saved = (await chrome.storage.session.get(key))[key];
      let state = parsePopupState(saved);
      // Older tab records contain only the selected panel. Seed those once too.
      const hasSavedPin =
        saved &&
        typeof saved === "object" &&
        "pinned" in saved &&
        typeof saved.pinned === "boolean";
      if (!friendPopup && !hasSavedPin) {
        const initial = parsePopupState(
          (await chrome.storage.local.get(POPUP_PIN_KEY))[POPUP_PIN_KEY],
        );
        state = { ...state, pinned: initial.pinned, position: initial.position };
        await chrome.storage.session.set({ [key]: state });
      }
      if (message.op === "popupState" || message.op === "friendPopupState") return state;
      if (message.op === "popupActive") {
        await chrome.storage.local.set({
          [POPUP_PIN_KEY]: { pinned: state.pinned, position: state.position },
        });
        return state;
      }
      const change = message.change;
      const target = message.op === "popupLayout" ? message.view : undefined;
      if (change.tab !== undefined) state.tab = change.tab;
      if (change.pinned !== undefined) state.pinned = change.pinned;
      if (change.position && !target) state.position = parsePopupPosition(change.position);
      await chrome.storage.session.set({ [key]: state });
      if (!friendPopup && (change.pinned !== undefined || (change.position && !target)))
        await chrome.storage.local.set({
          [POPUP_PIN_KEY]: { pinned: state.pinned, position: state.position },
        });
      if (change.position || change.width !== undefined || change.height !== undefined) {
        await withSettingsLock(async () => {
          const settings = await readSettings();
          if (target) {
            const view = settings.collectionViews[target.account]?.views.find(
              (v) => v.id === target.id,
            );
            if (settings.collectionViewsEnabled && view?.enabled && view.tooltip?.enabled) {
              const layout = view.tooltip.settings;
              if (change.position) layout.popupPosition = parsePopupPosition(change.position);
              if (change.width !== undefined) layout.popupWidth = Math.round(change.width);
              if (change.height !== undefined) layout.popupHeight = Math.round(change.height);
              await saveSettings(settings);
            }
            return;
          }
          if (change.position)
            settings[friendPopup ? "friendTooltipPosition" : "popupPosition"] = parsePopupPosition(
              change.position,
            );
          if (change.width !== undefined)
            settings[friendPopup ? "friendTooltipWidth" : "popupWidth"] = Math.round(change.width);
          if (change.height !== undefined)
            settings[friendPopup ? "friendTooltipHeight" : "popupHeight"] = Math.round(
              change.height,
            );
          await saveSettings(settings);
        });
      }
      return state;
    });
    layoutWrites = result.then(
      () => {},
      () => {},
    );
    void result.then(
      (data) => respond({ requestId: message.requestId, ok: true, data }),
      (error) =>
        respond({
          requestId: message.requestId,
          ok: false,
          error: messageOf(error),
        }),
    );
    return true;
  }
  if (message.op === "openOptions" && isGame) {
    const opened = message.section
      ? chrome.tabs.create({
          url: chrome.runtime.getURL("options.html#stat-boxes"),
        })
      : chrome.runtime.openOptionsPage();
    void opened.then(
      () => respond({ requestId: message.requestId, ok: true, data: null }),
      (error) =>
        respond({
          requestId: message.requestId,
          ok: false,
          error: messageOf(error),
        }),
    );
    return true;
  }
  if (!isOptions) return false;
  void (async () => {
    if (message.op === "sessions") {
      const tabs = await chrome.tabs.query({ url: "https://kosmora.io/*" });
      // Every Settings consumer needs only the first matching tab.
      for (const tab of tabs.sort((a, b) => Number(b.active) - Number(a.active))) {
        if (tab.id === undefined || tab.discarded) continue;
        const result = (await chrome.tabs
          .sendMessage(tab.id, { requestId: message.requestId, op: "session" }, { frameId: 0 })
          .catch(() => undefined)) as Result<Session["account"]> | undefined;
        if (
          result?.ok &&
          result.requestId === message.requestId &&
          (!message.accountKey || result.data.key === message.accountKey)
        )
          return [{ tabId: tab.id, account: result.data }];
      }
      return [];
    }
    if (message.op === "albums" || message.op === "families") {
      const tab = await chrome.tabs.get(message.tabId);
      if (!tab.url?.startsWith("https://kosmora.io/")) throw new Error("Choose a Kosmora tab.");
      const result = (await chrome.tabs.sendMessage(message.tabId, {
        requestId: message.requestId,
        op: message.op === "families" ? "listFamilies" : "listAlbums",
        accountKey: message.accountKey,
      })) as Result<unknown>;
      if (!result?.ok || result.requestId !== message.requestId)
        throw new Error(result && !result.ok ? result.error : "The game tab is unavailable.");
      return result.data;
    }
    throw new Error("Unsupported request.");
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
