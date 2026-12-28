import { layoutEditor } from "./layout-editor";
import { layoutReads } from "../shared/card-layout";
import type { CollectionView } from "../shared/collection-views";
import {
  overlayKeys,
  overlaySwitches,
  snapshotOverlays,
  type OverlaySwitch,
} from "../shared/collection-overlay-settings";
import { renderHighlightChoices } from "./highlight-policy-select";
import { validWarningThreshold } from "../shared/sales-prices";
import type { Settings } from "../shared/types";
import { button, el, settingInput, setSettingRole } from "./ui";

const parentSwitch: Partial<Record<OverlaySwitch, OverlaySwitch>> = {
  showLowestListingPriceOverlay: "showActiveAuctionsOverlay",
  showAuctionBidCounts: "showActiveAuctionsOverlay",
  highlightLowestListings: "showOnSaleOverlay",
  disableLowestListingPulse: "highlightLowestListings",
  warnUndercutListings: "showOnSaleOverlay",
  disableUndercutPulse: "warnUndercutListings",
  showLastSalePriceOverlay: "showSaleHistoryOverlay",
  useMedianOverlayPrice: "showLastSalePriceOverlay",
  collectionShowHighlights: "showCustomHighlights",
  collectionShowPriceWarning: "showPriceWarning",
  collectionWarningOmitMythic: "collectionShowPriceWarning",
};
const layoutControls = new Set<OverlaySwitch>([
  "showActiveAuctionsOverlay",
  "showLowestListingPriceOverlay",
  "showOnSaleOverlay",
  "showSaleHistoryOverlay",
  "showLastSalePriceOverlay",
  "showFriendInterestOverlay",
  "showQuestOverlay",
]);
export function collectionOverlayEditor(
  view: CollectionView,
  globals: () => Settings,
  previewName?: string,
) {
  const panel = el("div", "kmv-overlay-panel");
  let custom = view.overlays?.settings;
  const original = snapshotOverlays(custom ?? globals());
  const layout = layoutEditor(
    () => (enabled.checked && custom ? custom : globals()),
    () => original,
    () => sync(false),
  );
  layout.setPreviewName(previewName);
  const enabled = settingInput();
  enabled.checked = view.overlays?.enabled ?? false;
  const toggle = el("label", "", "Override card overlays for this view");
  toggle.prepend(enabled);
  const controls = el("fieldset", "kmv-overlay-controls");
  controls.setAttribute("aria-label", "Card overlay settings");
  controls.append(layout.host);
  const inputs = new Map<OverlaySwitch, HTMLInputElement>();
  const threshold = el("input");
  threshold.type = "number";
  threshold.min = "0";
  threshold.step = "0.000001";
  threshold.required = true;
  const amount = el("label", "kmv-overlay-child", "Collection price warning threshold (Kosmo)");
  amount.append(threshold);
  const policy = el("select");
  const policyLabel = el("label", "kmv-overlay-child", "Collection highlight policy");
  policyLabel.append(policy);
  policy.onchange = () => {
    if (custom) custom.collectionHighlightPolicy = policy.value;
  };
  const reset = button("Restore current KosMore settings", () => {
    custom = snapshotOverlays(globals());
    sync();
  });
  function sync(reset = true) {
    const s = enabled.checked && custom ? custom : globals();
    controls.disabled = !enabled.checked;
    if (reset) layout.reset();
    const effective = layoutReads(s);
    const available = (key: OverlaySwitch): boolean => {
      const parent = parentSwitch[key];
      if (s.overlayLayout && parent === "showOnSaleOverlay")
        return s.cardOverlaysEnabled && effective.showOnSaleOverlay;
      return (
        key === "cardOverlaysEnabled" ||
        (s.cardOverlaysEnabled && (!parent || (s[parent] && available(parent))))
      );
    };
    for (const [key, input] of inputs) {
      input.checked = s[key];
      input.disabled = !available(key);
      const label = input.parentElement!;
      label.hidden = !!s.overlayLayout && layoutControls.has(key);
      const parent = parentSwitch[key];
      const child = !!parent && !(s.overlayLayout && layoutControls.has(parent));
      setSettingRole(input, child ? "checkbox" : "switch");
      label.classList.toggle("kmv-overlay-child", child);
      label.classList.toggle(
        "kmv-overlay-nested",
        !s.overlayLayout && !!parent && parentSwitch[parent] === "showOnSaleOverlay",
      );
      if (s.overlayLayout && ["showAuctionBidCounts", "useMedianOverlayPrice"].includes(key))
        input.disabled = !s.cardOverlaysEnabled;
    }
    renderHighlightChoices(policy, globals().highlightPolicies, s.collectionHighlightPolicy);
    policy.disabled = !s.collectionShowHighlights || !available("collectionShowHighlights");
    threshold.value = String(s.collectionWarningThreshold);
    threshold.disabled = !s.collectionShowPriceWarning || !available("collectionShowPriceWarning");
    threshold.setCustomValidity("");
    if (custom) view.overlays = { enabled: enabled.checked, settings: custom };
  }
  for (const key of overlayKeys) {
    const input = settingInput();
    const label = el("label", "", overlaySwitches[key]);
    label.prepend(input);
    input.addEventListener("change", () => {
      if (custom) {
        custom[key] = input.checked;
        sync();
      }
    });
    inputs.set(key, input);
    controls.append(label);
    if (key === "collectionShowHighlights") controls.append(policyLabel);
    if (key === "collectionShowPriceWarning") controls.append(amount);
  }
  threshold.addEventListener("input", () => {
    const value = threshold.valueAsNumber;
    if (custom && validWarningThreshold(value)) {
      custom.collectionWarningThreshold = value;
      threshold.setCustomValidity("");
    } else threshold.setCustomValidity("Enter a nonnegative price with up to six decimal places.");
  });
  enabled.addEventListener("change", () => {
    if (enabled.checked) custom ??= snapshotOverlays(globals());
    sync();
  });
  controls.append(reset);
  panel.append(toggle, controls);
  sync();
  return panel;
}
