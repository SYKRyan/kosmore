import { el, button } from "./ui";
import { materialGlyph, materialIcon } from "./material-icon";
import { shortcutControls } from "../options/hotkey-settings";
import { segmentedControl } from "../options/segmented-control";
import {
  DEFAULT_VIEW_ICON,
  filterValues,
  type CollectionView,
} from "../shared/collection-views";
import type { Settings } from "../shared/types";
import type { FamilyChoice } from "../kosmora/families";
import { collectionFilterEditor } from "./collection-filter-editor";
import { collectionOverlayEditor } from "./collection-overlay-editor";
import { collectionTooltipEditor } from "./collection-tooltip-editor";
import css from "./collection-views.css?inline";

export function installViewStyles() {
  if (document.getElementById("kosmore-view-styles")) return;
  const style = el("style");
  style.id = "kosmore-view-styles";
  style.textContent = css;
  (document.head ?? document.documentElement).append(style);
}
interface Editor {
  view: CollectionView;
  create: boolean;
  globalSettings: () => Settings;
  expert: boolean;
  save: (value: CollectionView) => Promise<void>;
  remove?: () => Promise<void>;
  returnFocus?: () => void;
  families: () => Promise<FamilyChoice[]>;
}
export function openViewEditor(options: Editor) {
  installViewStyles();
  const { view } = options;
  const prior = document.activeElement;
  const dialog = el("dialog", "kmv-dialog");
  dialog.setAttribute(
    "aria-label",
    options.create ? "Save as View" : "Edit Collection View",
  );
  const title = el("h2", "", dialog.getAttribute("aria-label")!);
  const form = el("form");
  const value = structuredClone(view);
  const name = el("input");
  const alert = el("p");
  alert.setAttribute("role", "alert");
  function field(text: string, input: HTMLElement) {
    const l = el("label", "kmv-detail-field");
    l.append(el("span", "kmv-field-caption", text), input);
    return l;
  }
  name.required = true;
  name.value = view.name;
  const iconInput = el("input");
  iconInput.value = view.icon ?? DEFAULT_VIEW_ICON;
  iconInput.placeholder = DEFAULT_VIEW_ICON;
  iconInput.autocomplete = "off";
  iconInput.spellcheck = false;
  const preview = el("div", "kmv-preview");
  preview.setAttribute("aria-label", "Tab preview");
  const iconMessage = el("small", "kmv-icon-message");
  iconMessage.setAttribute("aria-live", "polite");
  const iconName = () =>
    iconInput.value
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_") || DEFAULT_VIEW_ICON;
  const updatePreview = () => {
    const icon = iconName();
    const valid = !!materialGlyph(icon);
    iconInput.setCustomValidity(
      valid ? "" : "Choose a Google Material icon name.",
    );
    iconInput.setAttribute("aria-invalid", String(!valid));
    iconMessage.textContent = valid
      ? ""
      : "Unknown Material icon. Try bookmarks or favorite.";
    preview.replaceChildren(
      materialIcon(valid ? icon : "help_outline"),
      el("span", "kmv-label", name.value.trim() || "New view"),
    );
  };
  name.addEventListener("input", updatePreview);
  iconInput.addEventListener("input", updatePreview);
  updatePreview();
  const iconRow = el("div", "kmv-icon-row");
  const sample = el("div", "kmv-detail-field");
  sample.append(el("span", "kmv-field-caption", "Preview"), preview);
  iconRow.append(field("Material icon name", iconInput), sample);
  const hint = el("p");
  hint.setAttribute("role", "status");
  const hotkey = el("div", "kmv-detail-field");
  hotkey.append(
    el("span", "kmv-field-caption", "Hotkey"),
    shortcutControls(
      view.id,
      view.name || "new view",
      view.shortcut,
      (s) => {
        if (s) value.shortcut = s;
        else delete value.shortcut;
      },
      hint,
    ),
    hint,
  );
  const details = el("div", "kmv-details");
  const filters = collectionFilterEditor(
    value.filters,
    options.expert,
    value.includeSearch,
    options.families,
  );
  const searchMode = segmentedControl(
    "kmv-search-mode",
    "Search text preference",
    [
      ["ignore", "Ignore Search Text"],
      ["include", "Include Search Text"],
    ],
    (mode) => {
      value.includeSearch = mode === "include";
      filters.setIncludeSearch(value.includeSearch);
    },
  );
  searchMode.select(value.includeSearch ? "include" : "ignore");
  const status = segmentedControl(
    "kmv-view-status",
    "View status",
    [
      ["enabled", "Enabled"],
      ["disabled", "Disabled"],
    ],
    (mode) => {
      value.enabled = mode === "enabled";
    },
  );
  status.select(value.enabled ? "enabled" : "disabled");
  const preferences = el("div", "kmv-preferences");
  for (const [caption, control] of [
    ["Search text", searchMode],
    ["View status", status],
  ] as const) {
    const row = el("div", "kmv-preference");
    control.group.classList.add("kmv-segments");
    row.append(el("span", "", caption), control.group);
    preferences.append(row);
  }
  details.append(
    field("View name", name),
    iconRow,
    iconMessage,
    hotkey,
    preferences,
  );
  const tabs = el("div", "kmv-editor-tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "View settings");
  const panels = [
    filters.panel,
    collectionOverlayEditor(value, options.globalSettings),
    collectionTooltipEditor(value, options.globalSettings),
  ];
  const selectPanel = (index: number) => {
    panels.forEach((panel, i) => {
      panel.hidden = i !== index;
      const tab = tabs.children[i] as HTMLButtonElement;
      tab.tabIndex = i === index ? 0 : -1;
      tab.setAttribute("aria-selected", String(i === index));
    });
  };
  ["Filter", "Card Overlays", "Hover Tooltip"].forEach((label, i) => {
    const tab = button(label, () => selectPanel(i)),
      panel = panels[i];
    tab.id = "kmv-editor-tab-" + i;
    panel.id = "kmv-editor-panel-" + i;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panel.id);
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    tab.addEventListener("keydown", (event) => {
      if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key))
        return;
      event.preventDefault();
      const next =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? panels.length - 1
            : (i + (event.key === "ArrowRight" ? 1 : -1) + panels.length) %
              panels.length;
      selectPanel(next);
      (tabs.children[next] as HTMLElement).focus();
    });
    tabs.append(tab);
  });
  const tabSection = el("div", "kmv-tab-section");
  tabSection.append(tabs, ...panels);
  const body = el("div", "kmv-editor-body");
  body.append(details, tabSection);
  form.append(body);
  selectPanel(0);
  form.addEventListener(
    "invalid",
    (event) => {
      const index = panels.findIndex((p) => p.contains(event.target as Node));
      if (index >= 0) selectPanel(index);
    },
    true,
  );
  const actions = el("div", "kmv-actions"),
    cancel = button("Cancel", () => dialog.close());
  const save = el("button", "kmv-primary", "Save");
  save.type = "submit";
  let busy = false;
  async function submit(fn: () => Promise<void>) {
    if (busy) return;
    busy = true;
    form.inert = true;
    try {
      await fn();
      dialog.close();
    } catch (error) {
      alert.textContent =
        error instanceof Error ? error.message : String(error);
    } finally {
      busy = false;
      form.inert = false;
    }
  }
  if (options.remove)
    actions.append(
      button(
        "Delete",
        () => {
          if (window.confirm("Delete “" + view.name + "”?"))
            void submit(options.remove!);
        },
        "kmv-delete",
      ),
    );
  actions.append(cancel, save);
  const footer = el("div", "kmv-editor-footer");
  footer.append(alert, actions);
  form.append(footer);
  dialog.append(title, form);
  document.body.append(dialog);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    value.name = name.value.trim();
    value.icon = iconName();
    if (!value.name) {
      name.focus();
      return;
    }
    value.filters = filterValues(value.filters);
    if (!value.includeSearch) delete value.filters.q;
    void submit(() => options.save(value));
  });
  dialog.addEventListener("cancel", (event) => {
    if (busy) event.preventDefault();
  });
  dialog.addEventListener(
    "close",
    () => {
      dialog.remove();
      if (prior instanceof HTMLElement && prior.isConnected) prior.focus();
      else options.returnFocus?.();
    },
    { once: true },
  );
  dialog.showModal();
  name.focus();
  name.select();
  return dialog;
}
