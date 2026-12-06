import {
  accountViews,
  collectionSwitches,
  type CollectionView,
  type ViewList,
} from "../shared/collection-views";
import { sameView, viewConflict } from "../shared/collection-write";
import type { Settings } from "../shared/types";
import { button, el } from "../content/ui";
import {
  installViewStyles,
  openViewEditor,
} from "../content/collection-editor";
import { materialIcon } from "../content/material-icon";
import { cachedFamilies } from "../kosmora/families";
import { NativeReadCache } from "../shared/native-read-cache";
import { shortcutLabel } from "../shared/hotkeys";
import { appendCheckboxSetting } from "./checkbox-setting";
import { segmentedControl } from "./segmented-control";
import { request, type Session } from "../shared/messages";

type ViewSwitch = keyof typeof collectionSwitches;

export class CollectionViewSettings {
  readonly host = el("section", "panel");
  private linkedAccount = "";
  private editor?: HTMLDialogElement;
  private list = el("ol", "stat-choices");
  private empty = el("p", "empty");
  private create = button("Create view", () => void this.edit(), "small ghost");
  private checks = new Map<ViewSwitch, HTMLInputElement>();
  private scope = segmentedControl(
    "collection-view-shortcut-scope",
    "View hotkey scope",
    [
      ["anywhere", "Anywhere in Kosmora"],
      ["collection", "Collection only"],
    ],
    (value) => {
      this.draft().collectionViewsAnywhere = value === "anywhere";
    },
  );
  constructor(
    private draft: () => Settings,
    private saved: () => Settings,
  ) {
    this.host.append(
      el("h2", "", "Collection Views"),
      el(
        "p",
        "sub",
        "Save filters and sorting for My cards → Collection. Each view can also have its own card overlays, hover tooltip settings, and hotkey.",
      ),
    );
    const setting = (key: ViewSwitch, hint: string, child = false) => {
      const input = appendCheckboxSetting(
        this.host,
        key,
        collectionSwitches[key],
        hint,
        (checked) => {
          this.draft()[key] = checked;
          this.syncPreferences();
        },
        child ? "switch" : "checkbox",
        !child,
      );
      if (child) input.closest(".row")!.classList.add("settings-subsetting");
      this.checks.set(key, input);
    };
    setting(
      "collectionViewsRestore",
      "On a visit without filters in the URL, open the last selected view or the first enabled view.",
    );
    setting(
      "collectionViewsControls",
      "Switch between saved views above the cards or from the KosMore menu beside the filters.",
    );
    setting("collectionViewsPinned", "Unpin to use the KosMore menu.", true);
    setting(
      "collectionViewsCreate",
      "Create a view from the current filters and sort order.",
      true,
    );
    setting(
      "collectionViewsUpdate",
      "Update the selected view with the current filters and sort order.",
      true,
    );
    setting(
      "collectionViewsEdit",
      "Edit a view or drag it into a different position on the Collection page.",
      true,
    );
    setting(
      "collectionViewsHotkeys",
      "Open a saved view with the shortcut assigned in its editor.",
    );
    const scopeRow = el(
      "div",
      "row settings-subsetting settings-subsetting-text",
    );
    scopeRow.append(
      el("span", "setting-name", "Hotkey scope"),
      this.scope.group,
    );
    const panel = el("fieldset", "settings-subgroup");
    const toolbar = el("div", "section-top");
    toolbar.append(
      el("span", "hint", "Enabled views appear in this order on Collection."),
      this.create,
    );
    this.list.setAttribute("aria-label", "Saved views in display order");
    panel.append(
      el("legend", "", "Saved views"),
      toolbar,
      this.list,
      this.empty,
    );
    this.host.append(scopeRow, el("div", "rule"), panel);
  }
  get account() {
    return this.linkedAccount;
  }
  setLinkedAccount(key: string) {
    if (key === this.linkedAccount) return;
    this.editor?.close();
    this.draft().collectionViews = structuredClone(
      this.saved().collectionViews,
    );
    this.linkedAccount = key;
    this.render();
  }
  private async sessionFor(key: string) {
    const sessions = await request<Session[]>({ op: "sessions" }).catch(
      () => [],
    );
    const match = sessions.find((session) => session.account.key === key);
    if (!match) return;
    const live = await chrome.tabs
      .sendMessage(match.tabId, { op: "collectionViewSession" })
      .catch(() => null);
    if (live?.account === key)
      return { tab: match.tabId, expert: live.expert === true };
  }
  private syncPreferences() {
    const draft = this.draft();
    for (const [key, input] of this.checks) {
      input.checked = draft[key];
      input.disabled =
        [
          "collectionViewsPinned",
          "collectionViewsCreate",
          "collectionViewsUpdate",
          "collectionViewsEdit",
        ].includes(key) && !draft.collectionViewsControls;
    }
    this.scope.select(
      draft.collectionViewsAnywhere ? "anywhere" : "collection",
    );
    this.scope.group.disabled = !draft.collectionViewsHotkeys;
  }
  render() {
    this.syncPreferences();
    const key = this.linkedAccount;
    this.create.disabled = !key;
    const focused = this.list.contains(document.activeElement)
      ? (document.activeElement as HTMLElement)
      : undefined;
    this.list.replaceChildren();
    const current = accountViews(this.draft().collectionViews, key);
    this.empty.hidden = current.views.length > 0;
    this.empty.textContent = key
      ? "No saved views yet."
      : "Link your Kosmora account under Connected Account to manage views.";
    if (current.views.length) installViewStyles();
    current.views.forEach((v, index) => {
      const row = el("li", "stat-choice"),
        label = el("label", "label"),
        name = el("span", "album-name"),
        actions = el("div", "album-actions");
      name.append(materialIcon(v.icon), el("span", "", v.name));
      if (v.shortcut)
        name.append(" ", el("em", "album-count", shortcutLabel(v.shortcut)));
      const enabled = el("input", "section-switch");
      enabled.type = "checkbox";
      enabled.setAttribute("role", "switch");
      enabled.dataset.control = "enable-" + v.id;
      enabled.checked = v.enabled;
      enabled.setAttribute("aria-label", "Enable " + v.name);
      enabled.addEventListener("change", () =>
        this.set(key, {
          ...current,
          views: current.views.map((item) =>
            item.id === v.id ? { ...item, enabled: enabled.checked } : item,
          ),
        }),
      );
      const edit = button("", () => void this.edit(v), "icon-edit");
      edit.append(materialIcon("edit"));
      edit.title = "Edit " + v.name;
      edit.setAttribute("aria-label", edit.title);
      edit.dataset.control = "edit-" + v.id;
      actions.append(edit);
      for (const delta of [-1, 1]) {
        const move = button(
          delta < 0 ? "↑" : "↓",
          () => {
            const views = [...current.views];
            [views[index], views[index + delta]] = [
              views[index + delta],
              views[index],
            ];
            this.set(key, { ...current, views });
          },
          "small ghost",
        );
        move.disabled =
          index + delta < 0 || index + delta >= current.views.length;
        move.dataset.control = (delta < 0 ? "up-" : "down-") + v.id;
        move.setAttribute(
          "aria-label",
          (delta < 0 ? "Move up " : "Move down ") + v.name,
        );
        actions.append(move);
      }
      row.dataset.viewId = v.id;
      label.append(enabled, name);
      row.append(label, actions);
      this.list.append(row);
    });
    if (focused?.dataset.control) {
      const row = this.list.querySelector(
        `[data-view-id="${focused.closest("li")?.dataset.viewId}"]`,
      );
      const next =
        row?.querySelector<HTMLElement>(
          `[data-control="${focused.dataset.control}"]:enabled`,
        ) ?? row?.querySelector("input");
      next?.focus({ preventScroll: true });
    }
  }
  private set(key: string, list: ViewList) {
    const settings = this.draft();
    settings.collectionViews = { ...settings.collectionViews, [key]: list };
    this.render();
    this.host.dispatchEvent(new Event("change", { bubbles: true }));
  }
  private async edit(view?: CollectionView) {
    const key = this.linkedAccount;
    if (!key) return;
    const session = await this.sessionFor(key);
    if (key !== this.linkedAccount || this.editor?.open) return;
    const base = accountViews(this.draft().collectionViews, key);
    const initial = view ?? {
      id: crypto.randomUUID(),
      name: "",
      enabled: true,
      includeSearch: false,
      filters: {},
    };
    const latest = () => {
      if (key !== this.linkedAccount)
        throw new Error("The linked account changed. Reopen the editor.");
      const current = accountViews(this.draft().collectionViews, key);
      if (
        !sameView(
          current.views.find((v) => v.id === initial.id),
          base.views.find((v) => v.id === initial.id),
        )
      )
        throw new Error("This view changed. Reopen the editor.");
      return current;
    };
    this.editor = openViewEditor({
      view: initial,
      globalSettings: this.saved,
      create: !view,
      expert: session?.expert ?? false,
      families: session
        ? () =>
            chrome.tabs.sendMessage(session.tab, {
              op: "collectionViewFamilies",
              account: key,
            })
        : () =>
            cachedFamilies(
              new NativeReadCache(chrome.storage.local),
              async () => {
                throw new Error(
                  "Open Kosmora to load the domain and family list.",
                );
              },
            ),
      returnFocus: () => this.create.focus(),
      save: async (next) => {
        const current = latest(),
          list = {
            ...current,
            views: view
              ? current.views.map((v) => (v.id === next.id ? next : v))
              : [...current.views, next],
          };
        const settings = this.draft(),
          conflict = viewConflict({
            ...settings,
            collectionViews: { ...settings.collectionViews, [key]: list },
          });
        if (conflict) throw new Error(conflict);
        this.set(key, list);
      },
      remove: view
        ? async () => {
            const current = latest();
            this.set(key, {
              views: current.views.filter((v) => v.id !== view.id),
              last: current.last === view.id ? null : current.last,
            });
          }
        : undefined,
    });
  }
}
