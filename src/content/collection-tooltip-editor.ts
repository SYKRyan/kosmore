import type { CollectionView } from "../shared/collection-views";
import {
  snapshotTooltip,
  tooltipNumbers,
  tooltipNumberKeys,
  tooltipSwitches,
  tooltipSwitchKeys,
  type TooltipNumber,
  type TooltipSwitch,
} from "../shared/collection-tooltip-settings";
import type { Settings } from "../shared/types";
import { button, el } from "./ui";

export function collectionTooltipEditor(
  view: CollectionView,
  globals: () => Settings,
) {
  const panel = el("div", "kmv-overlay-panel");
  const enabled = el("input");
  enabled.type = "checkbox";
  enabled.checked = view.tooltip?.enabled ?? false;
  const toggle = el(
    "label",
    "",
    "Override hover tooltip settings for this view",
  );
  toggle.prepend(enabled);
  const controls = el("fieldset", "kmv-overlay-controls");
  controls.setAttribute("aria-label", "Hover tooltip settings");
  const switches = new Map<TooltipSwitch, HTMLInputElement>();
  const numbers = new Map<TooltipNumber, HTMLInputElement>();
  let custom = view.tooltip?.settings;
  function render() {
    const s = enabled.checked && custom ? custom : globals();
    controls.disabled = !enabled.checked;
    for (const [key, input] of switches) {
      input.checked = s[key];
      input.disabled =
        (key !== "enabled" && !s.enabled) ||
        (key === "applyCloseBehaviorToPinnedTooltips" &&
          !s.closeTooltipWhenAddedToAlbum);
    }
    for (const [key, input] of numbers) {
      input.value = String(s[key]);
      input.disabled =
        !s.enabled ||
        (s.fullScreenCenteredOnOpen &&
          (key === "popupWidth" || key === "popupHeight"));
    }
    if (custom) view.tooltip = { enabled: enabled.checked, settings: custom };
  }
  for (const key of tooltipSwitchKeys) {
    const input = el("input");
    input.type = "checkbox";
    const label = el(
      "label",
      key === "applyCloseBehaviorToPinnedTooltips" ? "kmv-overlay-child" : "",
      tooltipSwitches[key],
    );
    label.prepend(input);
    switches.set(key, input);
    input.addEventListener("change", () => {
      if (custom) custom[key] = input.checked;
      render();
    });
    controls.append(label);
  }
  const fields = el("div", "kmv-tooltip-numbers");
  for (const key of tooltipNumberKeys) {
    const [caption, min, max] = tooltipNumbers[key];
    const input = el("input");
    input.type = "number";
    input.required = true;
    input.min = String(min);
    input.max = String(max);
    const label = el("label", "", caption);
    label.append(input);
    numbers.set(key, input);
    input.addEventListener("input", () => {
      if (custom && input.validity.valid) custom[key] = input.valueAsNumber;
    });
    fields.append(label);
  }
  controls.append(
    fields,
    button("Restore current KosMore settings", () => {
      custom = snapshotTooltip(globals());
      render();
    }),
  );
  enabled.addEventListener("change", () => {
    if (enabled.checked) custom ??= snapshotTooltip(globals());
    render();
  });
  panel.append(toggle, controls);
  render();
  return panel;
}
