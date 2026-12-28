import {
  accountViews,
  appliedFilters,
  filterValues,
  hasExpertEye,
  matchesView,
  preferredView,
  viewPath,
  type CollectionView,
  type ViewList,
} from "../shared/collection-views";
import {
  CHECK_ENTRY,
  GRID_FILTERS,
  COLLECTION_PAGE_CHANGED,
  USE_ENTRY,
  REPLACE_ENTRY,
} from "../shared/collection-entry-gate";
import { publishCollectionSelection, shareCollectionIdentity } from "./collection-overlay-context";
import { saveViewChange, sameView } from "../shared/collection-write";
import { readSettings, parseSettings, SETTINGS_KEY } from "../shared/settings";
import { isTyping, shortcutFromEvent, shortcutKey } from "../shared/hotkeys";
import type { Settings } from "../shared/types";
import { cachedFamilies, parseFamilyChoices } from "../kosmora/families";
import { NativeReadCache } from "../shared/native-read-cache";
import { documentTransport } from "../kosmora/native-transport";
import { parseAccount, object } from "../kosmora/contracts";
import { button, el } from "./ui";
import { openViewEditor, installViewStyles } from "./collection-editor";
import { materialIcon } from "./material-icon";
import { pinIcon, headerIcon } from "./icons";
import { RELAY_PACK } from "../shared/page-relay";
import { request } from "../shared/messages";
import { moveItem } from "../shared/list-order";

let previousPath = location.pathname;
(window as Window & { navigation?: EventTarget }).navigation?.addEventListener(
  "currententrychange",
  () => {
    if (location.pathname !== previousPath) documentTransport().routeChanged();
    previousPath = location.pathname;
  },
);
const onCollection = () => /^\/collection\/?$/.test(location.pathname);
const here = () => location.pathname + location.search;
function json(path: string) {
  return documentTransport().read("/" + path, undefined, false, undefined, "collection views");
}
function families() {
  return cachedFamilies(new NativeReadCache(chrome.storage.local), async () =>
    parseFamilyChoices(await json("atlas/families")),
  );
}
const pendingKey = "kosmore.collection.selected";
export function installCollectionViews() {
  let settings: Settings | undefined,
    account = "",
    expert = false,
    talents = false;
  let identity: Promise<string> | undefined,
    identityEpoch = 0;
  let selected: string | null = null,
    entry = true,
    navigating = false,
    inCollection = onCollection();
  let historyEntry =
    (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)
      ?.type === "back_forward";
  let host: HTMLElement | undefined,
    popup: HTMLElement | undefined,
    modal: HTMLDialogElement | undefined;
  let spacingObserver: ResizeObserver | undefined;
  let signature = "",
    renderQueued = false,
    entryVersion = 0,
    starting: Promise<void> | undefined;
  const list = () =>
    account && settings
      ? accountViews(settings.collectionViews, account)
      : ({ views: [], last: null } as ViewList);
  const initialSettings = readSettings()
    .then((s) => {
      settings ??= s;
      prepareGlobalShortcuts();
    })
    .catch(() => {});
  let gridFilters: { href: string; values: Record<string, string> } | undefined;
  document.addEventListener(GRID_FILTERS, (event) => {
    const query = (event as CustomEvent).detail;
    if (onCollection() && typeof query === "string")
      gridFilters = {
        href: here(),
        values: filterValues(Object.fromEntries(new URLSearchParams(query))),
      };
  });
  function currentFilters(key: string) {
    return gridFilters?.href === here()
      ? { ...gridFilters.values }
      : appliedFilters(location.search, key);
  }
  function selectView(id: string | null) {
    selected = id;
    publishCollectionSelection(account, id);
  }
  function resetIdentity() {
    documentTransport().invalidate();
    shareCollectionIdentity();
    gridFilters = undefined;
    identityEpoch++;
    identity = undefined;
    account = "";
    expert = false;
    talents = false;
    selectView(null);
    modal?.close();
    clearUI();
  }
  function verify(fresh = false) {
    if (!fresh && identity) return identity;
    if (!fresh && account && documentTransport().hasDisplayIdentity(account))
      return Promise.resolve(account);
    const version = identityEpoch;
    const operation = (
      fresh
        ? documentTransport().read("/me", undefined, true, undefined, "collection views")
        : documentTransport().displayIdentity()
    )
      .then((data) => {
        if (version !== identityEpoch) throw new Error("The account changed.");
        const verified = parseAccount(data);
        const key = verified.key;
        if (account && key !== account) {
          selectView(null);
          expert = false;
          modal?.close();
          clearUI();
        }
        account = key;
        talents = (object(data).features as { talents3?: boolean } | undefined)?.talents3 === true;
        return verified;
      })
      .catch((error) => {
        if (version === identityEpoch) resetIdentity();
        throw error;
      });
    shareCollectionIdentity(operation);
    identity = operation.then((verified) => verified.key);
    const current = identity;
    void current
      .finally(() => {
        if (identity === current) identity = undefined;
      })
      .catch(() => {});
    return current;
  }
  function prepareGlobalShortcuts() {
    if (
      !onCollection() &&
      !account &&
      settings?.collectionViewsEnabled &&
      settings.hotkeysEnabled &&
      settings.collectionViewsHotkeys &&
      settings.collectionViewsAnywhere &&
      Object.values(settings.collectionViews).some((a) =>
        a.views.some((v) => v.enabled && v.shortcut),
      )
    ) {
      void verify().catch(() => {});
    }
  }
  async function eligibility(key: string, fresh = false) {
    const cache = new NativeReadCache(chrome.storage.local);
    const name = "talents." + key;
    const load = async () => {
      const at = Date.now();
      const data = await documentTransport().read(
        "/talents3",
        undefined,
        fresh,
        key,
        "collection views",
      );
      const allowed = hasExpertEye(data as Parameters<typeof hasExpertEye>[0]);
      if (fresh && account === key) await cache.observe(name, 30000, allowed, at);
      return allowed;
    };
    const result =
      talents &&
      (await (fresh ? load() : cache.get(name, 30000, load, undefined, false)).catch(() => false));
    if (key !== account) throw new Error("The account changed.");
    expert = result;
    return result;
  }
  function rememberNavigation(view: CollectionView, path: string) {
    try {
      sessionStorage.setItem(pendingKey, JSON.stringify({ account, id: view.id, path }));
    } catch {}
  }
  function matchEntry() {
    const filters = currentFilters(account);
    let id: string | undefined;
    try {
      const p = JSON.parse(sessionStorage.getItem(pendingKey) ?? "null");
      sessionStorage.removeItem(pendingKey);
      if (p?.account === account && p.path === here()) id = p.id;
    } catch {}
    const enabled = list().views.filter((v) => v.enabled);
    selectView(
      (enabled.find((v) => v.id === id) ?? enabled.find((v) => matchesView(v, filters, expert)))
        ?.id ?? null,
    );
  }
  async function resolveEntry() {
    const version = entryVersion,
      href = location.href;
    await initialSettings;
    if (!settings?.collectionViewsEnabled || !onCollection() || !entry || version !== entryVersion)
      return;
    const hasViews = Object.values(settings.collectionViews).some((a) =>
      a.views.some((v) => v.enabled),
    );
    // Without a restore target, let the native read proceed before verifying identity for the UI.
    if (!hasViews || !settings.collectionViewsRestore || location.search || historyEntry)
      document.dispatchEvent(new Event(USE_ENTRY));
    if (!Object.keys(settings.collectionViews).length) return;
    const key = await verify();
    if (version !== entryVersion || href !== location.href || !settings.collectionViewsEnabled)
      return;
    const view = preferredView(list());
    if (view && settings.collectionViewsRestore && !location.search && !historyEntry) {
      const allowed = view.filters.sort === "median" ? await eligibility(key) : false;
      if (
        version !== entryVersion ||
        href !== location.href ||
        !settings.collectionViewsEnabled ||
        !settings.collectionViewsRestore
      )
        return;
      const path = viewPath(view, allowed);
      rememberNavigation(view, path);
      navigating = true;
      document.dispatchEvent(new Event(REPLACE_ENTRY));
      location.replace(path);
      return;
    }
    if (location.search.includes("sort=median")) await eligibility(key);
    if (version === entryVersion && href === location.href) matchEntry();
  }
  function startEntry() {
    if (!entry || !onCollection() || navigating || starting) return;
    const version = entryVersion;
    const work = resolveEntry()
      .catch(() => {})
      .finally(() => {
        if (starting === work) starting = undefined;
        if (version !== entryVersion) return;
        entry = false;
        if (!navigating) document.dispatchEvent(new Event(USE_ENTRY));
        schedule();
      });
    starting = work;
  }
  document.addEventListener(CHECK_ENTRY, (event) => {
    if (
      onCollection() &&
      (entry || navigating) &&
      !historyEntry &&
      (!settings ||
        (settings.collectionViewsEnabled &&
          settings.collectionViewsRestore &&
          Object.values(settings.collectionViews).some((a) => a.views.some((v) => v.enabled))))
    ) {
      event.preventDefault();
      if (navigating) queueMicrotask(() => document.dispatchEvent(new Event(REPLACE_ENTRY)));
      else startEntry();
    }
  });
  function resetEntry(traverse: boolean) {
    gridFilters = undefined;
    entryVersion++;
    starting = undefined;
    entry = true;
    historyEntry = traverse;
    navigating = false;
    if (host) host.inert = false;
    selectView(null);
    document.dispatchEvent(new Event(USE_ENTRY));
    startEntry();
    schedule();
  }
  function route(traverse = false, pushed = false) {
    const active = onCollection();
    if (active !== inCollection || traverse || (pushed && active)) {
      inCollection = active;
      resetEntry(traverse);
    }
    if (!active) {
      modal?.close();
      clearUI();
    } else schedule();
  }
  // Navigation API observes Next router replaceState as well as bare SPA entries.
  (window as Window & { navigation?: EventTarget }).navigation?.addEventListener(
    "currententrychange",
    (e) => {
      const type = (e as Event & { navigationType?: string }).navigationType;
      route(type === "traverse", type === "push");
    },
  );
  window.addEventListener("popstate", () => route(true));
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) route(true);
  });
  window.addEventListener("message", (e) => {
    if (
      e.source !== window ||
      e.origin !== location.origin ||
      e.data?.type !== RELAY_PACK ||
      e.data.kind !== "identity"
    )
      return;
    const hint = typeof e.data.data?.handle === "string" ? e.data.data.handle.toLowerCase() : "";
    if (account && hint !== account) {
      resetIdentity();
      resetEntry(false);
    } else if (!account && hint && !entry && onCollection()) resetEntry(false);
    if (hint) prepareGlobalShortcuts();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    const hint = changes["kosmore.gameAccountHint"]?.newValue;
    if (account && typeof hint === "string" && account !== hint) resetIdentity();
    if (!changes[SETTINGS_KEY]) return;
    const next = parseSettings(changes[SETTINGS_KEY].newValue),
      old = settings;
    settings = next;
    prepareGlobalShortcuts();
    if (!next.collectionViewsEnabled) {
      selectView(null);
      modal?.close();
      clearUI();
      document.dispatchEvent(new Event(USE_ENTRY));
      return;
    }
    if (old && !old.collectionViewsEnabled && onCollection()) resetEntry(false);
    if (!next.collectionViewsControls || (!next.collectionViewsEdit && !next.collectionViewsCreate))
      modal?.close();
    if (selected && !list().views.some((v) => v.enabled && v.id === selected)) selectView(null);
    if (!account && onCollection() && !entry) resetEntry(false);
    schedule();
  });
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (
      sender.id !== chrome.runtime.id ||
      sender.url?.split(/[?#]/)[0] !== chrome.runtime.getURL("options.html") ||
      !["collectionViewSession", "collectionViewFamilies"].includes(message?.op)
    )
      return false;
    const response =
      message.op === "collectionViewFamilies"
        ? families()
        : verify().then(async (key) => ({
            account: key,
            expert: await eligibility(key),
          }));
    void response.then(respond, () => respond(null));
    return true;
  });
  const changesAllowed = () => settings?.collectionViewsEnabled && settings.collectionViewsControls;
  async function write(base: ViewList, edited: ViewList, key: string) {
    if ((await verify(true)) !== key)
      throw new Error("The account changed. Reopen Collection Views.");
    await saveViewChange({ account: key, base, edited });
    settings = await readSettings();
    schedule();
  }
  function error(error: unknown) {
    const n = el("div", "kmv-error", error instanceof Error ? error.message : String(error));
    n.setAttribute("role", "alert");
    (host ?? document.body).append(n);
    setTimeout(() => n.remove(), 6000);
  }
  let activation = 0;
  async function activate(view: CollectionView) {
    const attempt = ++activation;
    const key = account,
      base = list(),
      href = location.href;
    if ((await verify()) !== key || !settings?.collectionViewsEnabled) return;
    const live = list().views.find((v) => v.id === view.id && v.enabled);
    if (!live) return;
    const path = viewPath(live, live.filters.sort === "median" && (await eligibility(key, true)));
    if (location.href !== href || account !== key || attempt !== activation) return;
    if (base.last !== live.id) await write(base, { ...base, last: live.id }, key);
    if (location.href !== href || account !== key || attempt !== activation) return;
    selectView(live.id);
    closePopup();
    schedule();
    if (path !== here()) {
      rememberNavigation(live, path);
      navigating = true;
      if (host) host.inert = true;
      location.assign(path);
    }
  }
  document.addEventListener(
    "keydown",
    (e) => {
      if (
        !settings?.collectionViewsEnabled ||
        !settings.collectionViewsHotkeys ||
        !settings.hotkeysEnabled ||
        (!onCollection() && !settings.collectionViewsAnywhere) ||
        e.defaultPrevented ||
        isTyping(e) ||
        document.querySelector("dialog[open]")
      )
        return;
      const s = shortcutFromEvent(e);
      if (!s) return;
      const bound = (v: CollectionView) =>
        v.enabled && !!v.shortcut && shortcutKey(v.shortcut) === shortcutKey(s);
      const view = list().views.find(bound);
      if (!view) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      void activate(view).catch(error);
    },
    true,
  );
  // For normal in-game links, open the final URL before the router mounts a bare grid.
  document.addEventListener(
    "click",
    (e) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.altKey ||
        !settings?.collectionViewsEnabled ||
        !settings.collectionViewsRestore ||
        !Object.values(settings.collectionViews).some((a) => preferredView(a))
      )
        return;
      const a = e.composedPath().find((n) => n instanceof HTMLAnchorElement) as
        HTMLAnchorElement | undefined;
      if (
        !a ||
        a.origin !== location.origin ||
        !/^\/collection\/?$/.test(a.pathname) ||
        a.search ||
        a.hash ||
        a.download ||
        (a.target && a.target !== "_self")
      )
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const href = location.href;
      void verify()
        .then(async (key) => {
          const v = preferredView(list());
          if (!v || !settings?.collectionViewsRestore || !settings.collectionViewsEnabled)
            return a.href;
          const path = viewPath(v, v.filters.sort === "median" && (await eligibility(key)));
          rememberNavigation(v, path);
          return path;
        })
        .catch(() => a.href)
        .then((path) => {
          if (href === location.href) location.assign(path);
        });
    },
    true,
  );
  async function edit(view?: CollectionView) {
    const key = await verify(),
      base = structuredClone(list()),
      create = !view;
    if (
      !changesAllowed() ||
      !(create ? settings?.collectionViewsCreate : settings?.collectionViewsEdit)
    )
      return;
    const current = view ? base.views.find((v) => v.id === view.id) : undefined;
    if (view && !current) return;
    const filters = currentFilters(key);
    const [allowed, previewName] = await Promise.all([
      eligibility(key),
      request<string | null>({ op: "servicesPreviewName", account: key }).catch(() => null),
    ]);
    if (key !== account || !onCollection()) return;
    if (filters.sort === "median" && !allowed) delete filters.sort;
    const initial = current ?? {
      id: crypto.randomUUID(),
      name: "",
      enabled: true,
      includeSearch: false,
      filters,
    };
    modal = openViewEditor({
      view: initial,
      globalSettings: () => settings!,
      previewName: previewName ?? undefined,
      create,
      expert: allowed,
      families,
      returnFocus: () => {
        if (host instanceof HTMLButtonElement) host.focus();
        else
          (
            host?.querySelector<HTMLElement>(".kmv-create") ??
            host?.querySelector<HTMLElement>("button")
          )?.focus();
      },
      save: async (next) => {
        if (
          !changesAllowed() ||
          !(create ? settings?.collectionViewsCreate : settings?.collectionViewsEdit)
        )
          throw new Error("Editing is disabled.");
        const edited = {
          views: create
            ? [...base.views, next]
            : base.views.map((v) => (v.id === next.id ? next : v)),
          last: create && next.enabled ? next.id : base.last,
        };
        await write(base, edited, key);
        if (
          create ||
          (selected === next.id &&
            next.enabled &&
            (!sameView(current?.filters, next.filters) ||
              current?.includeSearch !== next.includeSearch))
        ) {
          await activate(next);
        }
        schedule();
      },
      remove: current
        ? async () => {
            if (!changesAllowed() || !settings?.collectionViewsEdit)
              throw new Error("Editing is disabled.");
            await write(
              base,
              {
                views: base.views.filter((v) => v.id !== current.id),
                last: base.last === current.id ? null : base.last,
              },
              key,
            );
          }
        : undefined,
    });
  }
  async function update(view: CollectionView) {
    const key = account,
      base = list();
    if (!settings?.collectionViewsUpdate || !changesAllowed()) return;
    const filters = currentFilters(key);
    if (!view.includeSearch) delete filters.q;
    if (
      view.filters.sort === "median" &&
      (!filters.sort || filters.sort === "newest") &&
      !(await eligibility(key))
    )
      filters.sort = "median";
    if (filters.sort === "median" && view.filters.sort !== "median" && !(await eligibility(key)))
      delete filters.sort;
    await write(
      base,
      {
        ...base,
        views: base.views.map((v) => (v.id === view.id ? { ...v, filters } : v)),
      },
      key,
    );
    const wasOpen = !!popup;
    closePopup();
    if (wasOpen) host?.focus();
    const status = el("span", "kmv-status", "Changes saved");
    status.setAttribute("role", "status");
    (host instanceof HTMLButtonElement ? host.parentElement : host)?.append(status);
    setTimeout(() => status.remove(), 1800);
  }
  function closePopup() {
    popup?.remove();
    popup = undefined;
    if (host instanceof HTMLButtonElement) host.setAttribute("aria-expanded", "false");
  }
  function clearUI() {
    closePopup();
    spacingObserver?.disconnect();
    spacingObserver = undefined;
    host?.remove();
    host = undefined;
    signature = "";
  }
  function balancePinnedSpacing(bar: HTMLElement, filters: Element, search: Element) {
    const screen = filters.parentElement;
    if (!screen || filters === search) return;
    const adjust = () => {
      if (!bar.isConnected) return;
      let previous = filters.previousElementSibling;
      while (previous && !previous.getClientRects().length)
        previous = previous.previousElementSibling;
      if (!previous) {
        bar.style.removeProperty("margin-block-start");
        return;
      }
      const bounds = bar.getBoundingClientRect();
      const below = search.getBoundingClientRect().top - bounds.bottom;
      const above = bounds.top - previous.getBoundingClientRect().bottom;
      const current = parseFloat(bar.style.marginBlockStart) || 0;
      const margin = Math.min(0, current + below - above);
      if (Math.abs(current - margin) >= 0.5) bar.style.marginBlockStart = margin + "px";
    };
    adjust();
    spacingObserver = new ResizeObserver(() => requestAnimationFrame(adjust));
    spacingObserver.observe(screen);
    spacingObserver.observe(filters);
  }
  function controls(root: HTMLElement, pinned: boolean) {
    const head = el("div", "kmv-head");
    const pin = button(
      "",
      () => {
        void saveViewChange({ pin: !pinned }).catch(error);
      },
      "kmv-pin",
    );
    pin.setAttribute("aria-label", pinned ? "Unpin Collection Views" : "Pin Collection Views");
    pin.append(pinned ? headerIcon("unpin") : pinIcon());
    pin.title = pin.getAttribute("aria-label")!;
    if (!pinned) head.append(el("strong", "", "✦ Collection Views"), pin);
    const tabs = el("div", "kmv-tabs"),
      actions = el("div", pinned ? "kmv-save-actions" : "kmv-actions");
    const views = list().views.filter((v) => v.enabled);
    const choices = el("div", "kmv-view-choices");
    if (pinned && views.length) {
      choices.setAttribute("role", "tablist");
      choices.setAttribute("aria-label", "Collection Views");
      tabs.append(choices);
    }
    let dragging: string | null = null;
    for (const v of views) {
      const pair = el("span", "kmv-pair"),
        tab = button(
          "",
          () => void activate(v).catch(error),
          pinned ? "ui-seg-btn kmv-tab" : "kmv-tab",
        );
      tab.title = v.name;
      tab.append(materialIcon(v.icon), el("span", "kmv-label", v.name));
      if (pinned) {
        tab.setAttribute("role", "tab");
        tab.setAttribute("aria-selected", String(v.id === selected));
        tab.tabIndex = (selected ?? views[0].id) === v.id ? 0 : -1;
      } else tab.setAttribute("aria-pressed", String(v.id === selected));
      pair.append(tab);
      if (settings!.collectionViewsEdit) {
        tab.draggable = true;
        tab.addEventListener("dragstart", (event) => {
          if (!event.dataTransfer) return;
          dragging = v.id;
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", v.name);
          pair.classList.add("kmv-dragging");
        });
        tab.addEventListener("dragend", () => {
          dragging = null;
          root
            .querySelectorAll(".kmv-dragging,.kmv-drop-target")
            .forEach((n) => n.classList.remove("kmv-dragging", "kmv-drop-target"));
        });
        pair.addEventListener("dragover", (event) => {
          if (!dragging || dragging === v.id) return;
          event.preventDefault();
          if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
          pair.classList.add("kmv-drop-target");
        });
        pair.addEventListener("dragleave", (event) => {
          if (!(event.relatedTarget instanceof Node && pair.contains(event.relatedTarget)))
            pair.classList.remove("kmv-drop-target");
        });
        pair.addEventListener("drop", (event) => {
          if (!dragging || !settings?.collectionViewsEdit || !changesAllowed()) return;
          event.preventDefault();
          const base = list();
          const enabled = base.views.filter((item) => item.enabled);
          const from = enabled.findIndex((item) => item.id === dragging),
            to = enabled.findIndex((item) => item.id === v.id);
          const reordered = moveItem(enabled, from, to);
          if (!reordered) return;
          let index = 0;
          const views = base.views.map((item) => (item.enabled ? reordered[index++] : item));
          void write(base, { ...base, views }, account).catch(error);
        });
        const editButton = button("", () => void edit(v).catch(error), "kmv-edit");
        editButton.setAttribute("aria-label", "Edit " + v.name);
        editButton.title = "Edit " + v.name;
        editButton.append(materialIcon("edit"));
        pair.append(editButton);
      }
      (pinned ? choices : tabs).append(pair);
    }
    const action = (label: string, icon: string, run: () => void, kind: string) => {
      const b = button("", run, (pinned ? "ui-seg-btn " : "") + kind);
      b.append(materialIcon(icon), el("span", "kmv-label", label));
      actions.append(b);
    };
    const active = list().views.find((v) => v.id === selected && v.enabled);
    if (active && settings!.collectionViewsUpdate)
      action("Save", "save", () => void update(active).catch(error), "kmv-save");
    if (settings!.collectionViewsCreate)
      action("Save As", "save_as", () => void edit().catch(error), "kmv-create");
    if (pinned) {
      if (actions.childElementCount) tabs.append(actions);
      root.append(tabs, pin);
    } else root.append(head, tabs, actions);
    root.addEventListener("keydown", (e) => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key))
        return;
      const buttons = [
          ...root.querySelectorAll<HTMLButtonElement>(pinned ? '[role="tab"]' : "button"),
        ],
        index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (index < 0) return;
      e.preventDefault();
      const next =
        buttons[
          e.key === "Home"
            ? 0
            : e.key === "End"
              ? buttons.length - 1
              : (index + (["ArrowLeft", "ArrowUp"].includes(e.key) ? -1 : 1) + buttons.length) %
                buttons.length
        ];
      if (pinned) {
        buttons[index].tabIndex = -1;
        next.tabIndex = 0;
      }
      next.focus();
    });
  }
  function showPopup() {
    if (popup) {
      closePopup();
      return;
    }
    const box = el("div", "kmv-popup");
    popup = box;
    box.popover = "auto";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Collection Views");
    box.dataset.kosmoreViews = "";
    controls(box, false);
    document.body.append(box);
    box.showPopover();
    const r = host!.getBoundingClientRect();
    box.style.left = Math.max(8, Math.min(r.left, innerWidth - box.offsetWidth - 8)) + "px";
    box.style.top = Math.max(8, Math.min(r.bottom + 4, innerHeight - box.offsetHeight - 8)) + "px";
    host!.setAttribute("aria-expanded", "true");
    box.querySelector("button")?.focus();
    box.addEventListener("toggle", () => {
      if (!box.matches(":popover-open") && popup === box) closePopup();
    });
    box.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closePopup();
        host?.focus();
      }
    });
  }
  function render() {
    if (navigating) return;
    if (
      !onCollection() ||
      !changesAllowed() ||
      (!account && Object.values(settings!.collectionViews).some((a) => a.views.length))
    ) {
      clearUI();
      return;
    }
    const native = document.querySelector('[data-testid="collection-filters"]');
    if (!native) {
      clearUI();
      return;
    }
    const pinned = settings!.collectionViewsPinned;
    const anchor = pinned
      ? (native.querySelector(".cf-bar") ?? native)
      : (native.querySelector('[data-testid="cf-clear"],.cf-clear') ??
        native.querySelector('.cf-chips > .mk-sort-chip, [data-testid="cf-sort"]') ??
        native.querySelector(".cf-bar"));
    if (!anchor) return;
    const sig = JSON.stringify([
      list().views,
      selected,
      pinned,
      settings!.collectionViewsEdit,
      settings!.collectionViewsCreate,
      settings!.collectionViewsUpdate,
    ]);
    if (
      host?.isConnected &&
      signature === sig &&
      (pinned ? host.nextElementSibling === anchor : host.previousElementSibling === anchor)
    )
      return;
    const reopen = !!popup && !pinned;
    clearUI();
    signature = sig;
    installViewStyles();
    if (pinned) {
      host = el("section", "kmv-bar");
      host.setAttribute("aria-label", "Collection Views");
      controls(host, true);
      anchor.before(host);
      balancePinnedSpacing(host, native, anchor);
    } else {
      host = button("", showPopup, "kmv-trigger kosmore-label");
      host.append(el("span", "kosmore-star", "✦"), "KosMore");
      host.setAttribute("aria-label", "Collection Views");
      host.setAttribute("aria-haspopup", "dialog");
      host.setAttribute("aria-expanded", "false");
      anchor.after(host);
      if (reopen) showPopup();
    }
    host.dataset.kosmoreViews = "";
  }
  function schedule() {
    if (renderQueued || !document.body) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      render();
    });
  }
  startEntry();
  const mount = () => {
    document.addEventListener(COLLECTION_PAGE_CHANGED, schedule);
    schedule();
  };
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount, { once: true });
}
