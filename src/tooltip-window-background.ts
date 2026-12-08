import {
  WINDOW_PAGE,
  WINDOW_SCALE,
  WINDOW_SESSION,
  WINDOW_SIZE,
  type NativeWindowSession,
  type PictureInPictureSession,
  type TooltipWindowSession,
} from "./shared/tooltip-window";
import { messageOf } from "./shared/types";
import { parseSavedSettings, SETTINGS_KEY } from "./shared/settings";

export function installTooltipWindow() {
  let queue = Promise.resolve();
  function ordered<T>(work: () => Promise<T>) {
    const result = queue.then(work);
    queue = result.then(
      () => {},
      () => {},
    );
    return result;
  }
  async function session(): Promise<TooltipWindowSession | undefined> {
    return (await chrome.storage.session.get(WINDOW_SESSION))[
      WINDOW_SESSION
    ] as TooltipWindowSession | undefined;
  }
  async function notify(active: boolean) {
    const tabs = await chrome.tabs.query({ url: "https://kosmora.io/*" });
    // A discarded or frozen tab must not hold up the next selection. Its
    // content script reads the current mode when it starts or is restored.
    for (const tab of tabs)
      if (tab.id !== undefined)
        void chrome.tabs
          .sendMessage(
            tab.id,
            { op: "tooltipWindowMode", active },
            { frameId: 0 },
          )
          .catch(() => {});
  }
  async function clearSession() {
    await chrome.storage.session.remove(WINDOW_SESSION);
    await notify(false);
  }
  function messageOwner(owner: PictureInPictureSession["owner"], op: string) {
    const message = { op, instance: owner.instance };
    return owner.settingsPage
      ? chrome.runtime.sendMessage(message)
      : chrome.tabs.sendMessage(owner.tabId, message, {
          documentId: owner.documentId,
        });
  }
  async function closePopOut(state: TooltipWindowSession) {
    if (state.mode === "pictureInPicture")
      await messageOwner(state.owner, "tooltipPipClose").catch(() => {});
    else await chrome.windows.remove(state.windowId).catch(() => {});
  }
  async function checkOwner(state?: TooltipWindowSession) {
    if (state?.mode !== "pictureInPicture") return state;
    if (await messageOwner(state.owner, "tooltipPipStatus").catch(() => false))
      return state;
    await clearSession();
  }
  chrome.tabs.onRemoved.addListener((id) => {
    void ordered(async () => {
      const state = await session();
      if (state?.mode === "pictureInPicture" && state.owner.tabId === id)
        await clearSession();
    });
  });
  // A navigating opener may be destroyed before its PiP pagehide message arrives.
  // Probe the original document so same-document navigation keeps its window.
  chrome.tabs.onUpdated.addListener((id, change) => {
    if (change.status !== "complete") return;
    void ordered(async () => {
      const state = await session();
      if (state?.mode === "pictureInPicture" && state.owner.tabId === id)
        await checkOwner(state);
    });
  });
  chrome.storage.local.onChanged.addListener((changes) => {
    if (!changes[SETTINGS_KEY]) return;
    const settings = parseSavedSettings(changes[SETTINGS_KEY].newValue);
    const previous = parseSavedSettings(changes[SETTINGS_KEY].oldValue);
    if (
      settings.enablePopOuts === previous.enablePopOuts &&
      settings.popOutMode === previous.popOutMode
    )
      return;
    void ordered(async () => {
      const state = await session();
      if (
        !state ||
        (settings.enablePopOuts &&
          settings.popOutMode === (state.mode ?? "window"))
      )
        return;
      await closePopOut(state);
      await clearSession();
    });
  });
  async function rememberBounds(
    state: NativeWindowSession,
    win: chrome.windows.Window,
    force = false,
  ) {
    if (win.state !== "normal" && win.state !== "maximized") return;
    const maximized = win.state === "maximized";
    const size = maximized ? state.outerSize : win;
    if (!size?.width || !size.height) return;
    const { width, height } = size;
    if (
      !force &&
      width === state.outerSize?.width &&
      height === state.outerSize.height &&
      maximized === !!state.maximized
    )
      return;
    state.outerSize = { width, height };
    state.maximized = maximized;
    // Keep the marker that distinguishes native window sizes from legacy viewport estimates.
    await chrome.storage.local.set({
      [WINDOW_SIZE]: {
        width,
        height,
        resized: true,
        ...(maximized && { maximized }),
      },
    });
    await chrome.storage.session.set({ [WINDOW_SESSION]: state });
  }
  chrome.windows.onRemoved.addListener((id) => {
    void ordered(async () => {
      const state = await session();
      if (state && state.mode !== "pictureInPicture" && state.windowId === id)
        await clearSession();
    });
  });
  chrome.windows.onBoundsChanged.addListener((win) => {
    if (win.type !== "popup") return;
    void ordered(async () => {
      const state = await session();
      if (
        !state ||
        state.mode === "pictureInPicture" ||
        state.windowId !== win.id ||
        state.firstContentSize
      )
        return;
      // A move or delayed creation event also fires onBoundsChanged.
      const current = await chrome.windows.get(state.windowId).catch(() => win);
      await rememberBounds(state, current);
    });
  });
  chrome.runtime.onMessage.addListener((msg, sender, respond) => {
    if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.tab)
      return;
    const game = sender.url?.startsWith("https://kosmora.io/");
    const settingsPage =
      sender.url?.split("#")[0] === chrome.runtime.getURL("options.html");
    const page = sender.url === chrome.runtime.getURL(WINDOW_PAGE);
    if (
      !(
        game &&
        [
          "tooltipWindowStatus",
          "tooltipWindowOpen",
          "tooltipWindowSelect",
          "tooltipPipClosed",
        ].includes(msg?.op)
      ) &&
      !(
        settingsPage &&
        ["tooltipWindowOpen", "tooltipPipClosed"].includes(msg?.op)
      ) &&
      !(
        page &&
        (msg?.op === "tooltipWindowFrame" ||
          msg?.op === "tooltipWindowRemember")
      )
    )
      return;
    const result = ordered(async () => {
      let state = await session();
      if (msg.op === "tooltipPipClosed") {
        if (
          state?.mode === "pictureInPicture" &&
          state.owner.instance === msg.instance &&
          state.owner.documentId === sender.documentId
        )
          await clearSession();
        return;
      }
      if (msg.op === "tooltipWindowStatus") return !!(await checkOwner(state));
      if (page) {
        if (
          !state ||
          state.mode === "pictureInPicture" ||
          state.windowId !== sender.tab!.windowId
        )
          return;
        if (!state.firstContentSize) {
          await rememberBounds(state, await chrome.windows.get(state.windowId));
          return;
        }
        // Chrome reports both native window bounds and tab content bounds in
        // device-independent pixels. Measure the frame on the pop-out itself.
        const [outer, tab] = await Promise.all([
          chrome.windows.get(state.windowId),
          chrome.tabs.get(sender.tab!.id!),
        ]);
        const frameWidth =
          outer.width && tab.width ? Math.max(0, outer.width - tab.width) : 0;
        const frameHeight =
          outer.height && tab.height
            ? Math.max(0, outer.height - tab.height)
            : 0;
        // A user may already have resized the window before its page was ready.
        const stillOpening =
          outer.state === "normal" &&
          outer.width === state.outerSize?.width &&
          outer.height === state.outerSize?.height;
        const win = stillOpening
          ? await chrome.windows.update(state.windowId, {
              width: state.firstContentSize.width + frameWidth,
              height: state.firstContentSize.height + frameHeight,
            })
          : outer;
        delete state.firstContentSize;
        await rememberBounds(state, win, true);
        return;
      }
      const tabId = sender.tab!.id!;
      const documentId = sender.documentId!;
      const source = settingsPage
        ? undefined
        : {
            tabId,
            documentId,
            token: msg.token,
          };
      if (!documentId || (source && typeof source.token !== "string"))
        throw new Error("Card selection is unavailable.");
      if (state && settingsPage) {
        if (!msg.instance && state.mode !== "pictureInPicture") {
          await chrome.windows.update(state.windowId, { focused: true });
          return true;
        }
        await closePopOut(state);
        await clearSession();
        state = undefined;
      }
      const opening = !state;
      if (!state) {
        if (msg.op !== "tooltipWindowOpen") return false;
        const saved = await chrome.storage.local.get([
          SETTINGS_KEY,
          WINDOW_SIZE,
          WINDOW_SCALE,
        ]);
        const settings = parseSavedSettings(saved[SETTINGS_KEY]);
        if (
          !settingsPage &&
          (!settings.enablePopOuts ||
            (settings.popOutMode === "pictureInPicture") !==
              (typeof msg.instance === "string"))
        )
          throw new Error(
            "Pop-out settings have changed. Open the tooltip again.",
          );
        const size = saved[WINDOW_SIZE] as
          | {
              width: number;
              height: number;
              resized?: boolean;
              maximized?: boolean;
            }
          | undefined;
        const hasSize =
          size?.resized === true &&
          Number.isInteger(size.width) &&
          size.width > 0 &&
          Number.isInteger(size.height) &&
          size.height > 0;
        const dimensions = hasSize
          ? size
          : {
              width: Math.max(1, Math.round(msg.width)),
              height: Math.max(1, Math.round(msg.height)),
            };
        const lastScale = saved[WINDOW_SCALE];
        const scale =
          typeof lastScale === "number" &&
          Number.isInteger(lastScale) &&
          lastScale >= 20 &&
          lastScale <= 200
            ? lastScale
            : msg.scale;
        if (typeof msg.instance === "string") {
          state = {
            mode: "pictureInPicture",
            source,
            scale,
            owner: {
              tabId,
              documentId,
              ...(settingsPage && { settingsPage: true }),
              instance: msg.instance,
            },
          };
          if (!(await checkOwner(state))) return false;
        } else {
          const win = await chrome.windows.create({
            type: "popup",
            state: "normal",
            url: chrome.runtime.getURL(WINDOW_PAGE),
            width: dimensions.width,
            height: dimensions.height,
          });
          if (win?.id === undefined)
            throw new Error("Browser did not create a window.");
          state = {
            windowId: win.id,
            source,
            scale,
            outerSize: { width: win.width!, height: win.height! },
            ...(!hasSize && { firstContentSize: dimensions }),
          };
          if (hasSize && size.maximized) {
            await chrome.windows.update(win.id, { state: "maximized" });
            state.maximized = true;
          }
        }
      } else {
        if (msg.instance) return false;
        state.source = source;
      }
      try {
        if (opening)
          await chrome.storage.local.set({ [WINDOW_SCALE]: state.scale });
        await chrome.storage.session.set({ [WINDOW_SESSION]: state });
      } catch (error) {
        if (opening && state.mode !== "pictureInPicture")
          await chrome.windows.remove(state.windowId).catch(() => {});
        throw error;
      }
      if (opening) await notify(true);
      return true;
    });
    void result.then(
      (value) => respond({ value }),
      (error) => respond({ error: messageOf(error) }),
    );
    return true;
  });
}
