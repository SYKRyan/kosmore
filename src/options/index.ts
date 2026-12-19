import { focusSettings } from "./focus-settings";
import { layoutEditor } from "../content/layout-editor";
import { placementKeys, layoutReads } from "../shared/card-layout";
import { diagnostics } from "./diagnostics";
import {
  changedAlbumAccounts,
  setAlbumShortcut,
  validateAlbumShortcuts,
  ALBUM_ACCOUNT_SETTINGS,
} from "./album-settings";
import "./options.css";
import { CARD_TOOLTIP_MIN } from "../shared/popup-layout";
import { settingsReleaseControls } from "./release-footer";
import { servicesConnection } from "./services-connection";
import "../content/stat-box.css";
import { StatSettings } from "./stat-settings";
import { HotkeySettings, shortcutControls } from "./hotkey-settings";
import { settingsNavigation } from "./settings-navigation";
import { CollectionViewSettings } from "./collection-view-settings";
import { accountViews, collectionSwitches } from "../shared/collection-views";
import { mergeViews, sameView } from "../shared/collection-write";
import { settingsTabs } from "./settings-tabs";
import { tooltipScaleControls } from "./tooltip-scale";
import { TooltipPictureInPicture } from "../content/tooltip-picture-in-picture";
import { segmentedControl } from "./segmented-control";
import { appendCheckboxSetting } from "./checkbox-setting";
import { SalesSettings, SALES_SETTINGS_KEYS } from "./sales-settings";
import { ExpressionPolicySettings } from "./expression-policy-settings";
import { renderHighlightChoices } from "../content/highlight-policy-select";
import { pricingCatalog, highlightCatalog } from "../shared/pricing-evaluator";
import {
  functionLibrary,
  rewritePolicy,
  validatePolicyFunctions,
} from "../shared/pricing-functions";
import { readPricingPolicies } from "../shared/pricing-policies";
import { BackupSettings } from "./backup-settings";
import { TradeSettings, TRADE_SETTINGS_KEYS } from "./trade-settings";
import { FamilyBlacklistSettings } from "./family-blacklist-settings";
import type { FamilyChoice } from "../kosmora/families";
import { FriendTooltipSettings, FRIEND_TOOLTIP_KEYS } from "./friend-tooltip-settings";
import { NAVIGATION, PACK_OPENING, HOVER_TOOLTIP } from "../shared/hotkeys";
import { button, el, note } from "../content/ui";
import { reorderButtons } from "./reorder-buttons";
import { headerIcon, pinIcon } from "../content/icons";
import {
  readSettings,
  saveSettings,
  withSettingsLock,
  defaults,
  parseSettings,
  SETTINGS_KEY,
} from "../shared/settings";
import { request, type Session } from "../shared/messages";
import { SERVICES_STATE_KEY, type ConnectionStatus } from "../shared/services";
import { FAMILY_IMPACT_AVAILABLE } from "../shared/feature-availability";
import { validWarningThreshold } from "../shared/sales-prices";
import { messageOf, type Album, type Settings } from "../shared/types";
const app = document.getElementById("app")!;
type FeatureKey =
  | "enabled"
  | "socialEnabled"
  | "socialRemindersMasterEnabled"
  | "profileRemindersEnabled"
  | "socialRemindersEnabled"
  | "tradeRemindersEnabled"
  | "friendTooltipEnabled"
  | "hotkeysEnabled"
  | "navigationHotkeysEnabled"
  | "hoverTooltipHotkeysEnabled"
  | "packOpeningsEnabled"
  | "packOpeningHotkeysEnabled"
  | "showAuctionBidCounts"
  | "showRemainingPackCount"
  | "cardOverlaysEnabled"
  | "familyImpactOverlaysEnabled"
  | "fusionSettingsEnabled"
  | "collectionViewsEnabled"
  | "salesOverlaysEnabled"
  | "statBoxesEnabled"
  | "pinnedAlbumsEnabled";
const featureGroups = new Map<HTMLElement, { key: FeatureKey; input: HTMLInputElement }>();
const savingGroups = new Set<HTMLElement>();
let saved: Settings = defaults(),
  draft: Settings = defaults(),
  selected: Session | undefined,
  albums: Album[] = [],
  albumMessage = "",
  filter = "",
  sequence = 0,
  busy = false,
  settingsReady = false;
const header = el("header", "header"),
  head = el("div");
const title = el("h1", "settings-title", "More Kosmora");
const logo = el("img", "settings-logo");
logo.src = "icons/128.png";
logo.alt = "";
title.prepend(logo);
const brand = el("p", "brand");
brand.append(el("span", "brand-prefix", "Kos"), "More");
head.append(brand, title);
const accountBadge = button(
  "Connect Account",
  () => location.assign("#connected-account"),
  "account-badge",
);
accountBadge.setAttribute("aria-controls", "connected-account");
const releaseControls = settingsReleaseControls();
header.append(head, accountBadge, releaseControls.header);
app.append(header);
const general = el("section", "panel");
general.append(el("h2", "", "Hover Tooltip"));
general.append(
  el(
    "p",
    "sub",
    "Pin to keep the tooltip open across pages in this tab. Drag the header to move it, or any edge or corner to resize. Position and size save automatically. New pages show No Card Selected until you hover a card or press its overlay button. Unpin to open beside cards again.",
  ),
);
const enabled = sectionToggle(general, "enabled", "Enable card hover tooltips");
const disableHoverInPulsar = pageExclusionToggle(
  general,
  "disableHoverTooltipInPulsar",
  "Hide card tooltips and their open buttons in Pulsar games, except Vortex.",
);
const disableHoverInVortex = pageExclusionToggle(
  general,
  "disableHoverTooltipInVortex",
  "Hide card tooltips and their open buttons in Vortex.",
  "Disable in Vortex",
);
const disableHoverOnFullArts = pageExclusionToggle(
  general,
  "disableHoverTooltipOnFullArts",
  "Hide card tooltips and their open buttons on full art cards.",
  "Disable on Full Arts",
);
const disableHoverOnUserProfiles = pageExclusionToggle(
  general,
  "disableHoverTooltipOnUserProfiles",
  "Hide card tooltips and their open buttons on user profile pages.",
  "Disable on User Profiles",
);
const disableHoverInTomes = pageExclusionToggle(
  general,
  "disableHoverTooltipInTomes",
  "Hide card tooltips and their open buttons when viewing an individual tome.",
  "Disable in Tomes",
);

function pageExclusionToggle(
  host: HTMLElement,
  key: Extract<keyof Settings, `disable${"HoverTooltip" | "CardOverlays"}${string}`>,
  hint: string,
  text = "Disable in Pulsar",
) {
  const row = el("div", "row"),
    input = el("input"),
    label = el("label", "label settings-toggle", text);
  input.type = "checkbox";
  input.id = key;
  label.prepend(input);
  row.append(label, el("span", "hint", hint));
  host.append(el("div", "rule"), row);
  input.addEventListener("change", () => {
    draft[key] = input.checked;
  });
  return input;
}
const tooltipTakesFocus = checkboxSetting(
  "tooltip-takes-focus",
  "Tooltip takes focus",
  "Clear focus from the active control when hovering a card opens or updates its tooltip, so album shortcuts work after typing.",
  (checked) => {
    draft.tooltipTakesFocus = checked;
  },
  general,
);
general.append(el("div", "rule"));
const mobileFriendly = el("fieldset", "settings-subgroup");
mobileFriendly.append(el("legend", "", "Mobile Friendly"));
function reviewTooltipControls(host: HTMLElement, fusion: boolean) {
  const prefix = fusion ? "fusion-review-" : "";
  const button = checkboxSetting(
    prefix + "use-overlay-button-instead-of-hover",
    "Use Overlay Button Instead of Hover",
    "Press the round Kosmora button at the bottom-left corner of a card to open its tooltip. Hover is disabled on cards showing the button. Tapped tooltips stay open until dismissed. Useful on touch screens.",
    (value) => {
      draft[fusion ? "fusionReviewOverlayButton" : "useOverlayButtonInsteadOfHover"] = value;
    },
    host,
    "checkbox",
    false,
  );
  const outside = checkboxSetting(
    prefix + "outside-click-closes-tooltip-only",
    "Outside Click Closes Tooltip Only",
    "When the tooltip is unpinned, an outside click or tap closes it without opening a card, changing selection, or activating the control underneath. The next click works normally. Pinned tooltips keep their normal behavior.",
    (value) => {
      draft[fusion ? "fusionReviewOutsideClickOnly" : "outsideClickClosesTooltipOnly"] = value;
    },
    host,
  );
  return { button, outside };
}
const { button: useOverlayButton, outside: outsideClickOnly } = reviewTooltipControls(
  mobileFriendly,
  false,
);
mobileFriendly.append(el("div", "rule"));
const fullScreenCentered = el("input");
fullScreenCentered.type = "checkbox";
fullScreenCentered.id = "full-screen-centered-on-open";
const fullScreenLabel = el("label", "label settings-toggle", "Full Screen & Centered on Open");
fullScreenLabel.prepend(fullScreenCentered);
const fullScreenRow = el("div", "row");
fullScreenRow.append(
  fullScreenLabel,
  el(
    "span",
    "hint",
    "Open centered and fill the visible viewport, leaving a 24-pixel margin on every side for outside-click closing. Saved size and position apply again when turned off. Drag and resize are unavailable in this mode; pinned tooltips stay open.",
  ),
);
mobileFriendly.append(fullScreenRow);
fullScreenCentered.addEventListener("change", () => {
  draft.fullScreenCenteredOnOpen = fullScreenCentered.checked;
  syncTooltipSizing();
});
const closeAfterAlbumAdd = el("input");
closeAfterAlbumAdd.type = "checkbox";
closeAfterAlbumAdd.id = "close-tooltip-when-added-to-album";
const closeAfterAlbumLabel = el(
  "label",
  "label settings-toggle",
  "Close Unpinned Tooltips When Added to Album",
);
closeAfterAlbumLabel.prepend(closeAfterAlbumAdd);
const closeAfterAlbumRow = el("div", "row");
closeAfterAlbumRow.append(
  closeAfterAlbumLabel,
  el("span", "hint", "Close unpinned tooltips after a successful album addition."),
);
const applyCloseToPinned = el("input");
applyCloseToPinned.type = "checkbox";
applyCloseToPinned.classList.add("section-switch");
applyCloseToPinned.setAttribute("role", "switch");
applyCloseToPinned.id = "apply-close-behavior-to-pinned-tooltips";
const applyCloseToPinnedLabel = el("label", "label settings-toggle", "Also Close Pinned Tooltips");
applyCloseToPinnedLabel.prepend(applyCloseToPinned);
const applyCloseToPinnedRow = el("div", "row settings-subsetting");
applyCloseToPinnedRow.append(
  applyCloseToPinnedLabel,
  el("span", "hint", "Extend the same behavior to pinned tooltips."),
);
general.append(closeAfterAlbumRow, applyCloseToPinnedRow, el("div", "rule"));
closeAfterAlbumAdd.addEventListener("change", () => {
  draft.closeTooltipWhenAddedToAlbum = closeAfterAlbumAdd.checked;
  applyCloseToPinned.disabled = !closeAfterAlbumAdd.checked;
});
applyCloseToPinned.addEventListener("change", () => {
  draft.applyCloseBehaviorToPinnedTooltips = applyCloseToPinned.checked;
});
const enablePopOuts = el("input");
enablePopOuts.type = "checkbox";
const popOutLabel = el("label", "label settings-toggle", "Enable Pop Outs");
popOutLabel.prepend(enablePopOuts);
const popOutRow = el("div", "row");
popOutRow.append(popOutLabel);
const popOutModeRow = el("div", "row settings-subsetting");
const popOutModes = segmentedControl<Settings["popOutMode"]>(
  "tooltip-pop-out-mode",
  "Mode",
  [
    ["window", "Window"],
    ["pictureInPicture", "Picture-in-Picture"],
  ],
  (mode) => {
    draft.popOutMode = mode;
  },
);
const popOutModeHelp = el("div", "hint");
popOutModeHelp.append(
  el(
    "div",
    "",
    "Window can be maximized and stays open when you navigate or close the tab that opened it.",
  ),
  el(
    "div",
    "",
    "Picture-in-Picture can be smaller and stays on top. It closes if its opening tab loads a new page, reloads, or closes. To browse freely in Kosmora, select Picture-in-Picture, click Open Tooltip here, and leave this Settings tab open.",
  ),
);
popOutModeHelp.id = "tooltip-pop-out-mode-help";
popOutModes.group.setAttribute("aria-describedby", popOutModeHelp.id);
const settingsPip = new TooltipPictureInPicture();
const openStatus = el("span", "hint");
openStatus.setAttribute("role", "status");
openStatus.hidden = true;
const openTooltip = button(
  "Open Tooltip",
  async () => {
    openStatus.hidden = true;
    const usePip = draft.popOutMode === "pictureInPicture";
    if (usePip && settingsPip.focusExisting()) return;
    openTooltip.disabled = true;
    let pip: Window | undefined;
    try {
      const scale = saved.tooltipUiScale;
      const size = {
        width: Math.round((saved.popupWidth * scale) / 100),
        height: Math.round((saved.popupHeight * scale) / 100),
      };
      const instance = usePip ? crypto.randomUUID() : undefined;
      if (instance) pip = await settingsPip.open(size, instance);
      const reply = await chrome.runtime.sendMessage({
        op: "tooltipWindowOpen",
        ...size,
        scale,
        instance,
      });
      if (!reply?.value) throw new Error(reply?.error ?? "The tooltip could not be opened.");
    } catch (error) {
      pip?.close();
      openStatus.textContent = messageOf(error);
      openStatus.hidden = false;
    } finally {
      openTooltip.disabled = false;
    }
  },
  "ghost",
);
const popOutActions = el("div", "pop-out-actions");
popOutActions.append(popOutModes.group, openTooltip);
popOutModeRow.append(el("span", "setting-name", "Mode"), popOutActions, popOutModeHelp, openStatus);
function syncPopOuts() {
  enablePopOuts.checked = draft.enablePopOuts;
  popOutModes.select(draft.popOutMode);
  popOutModeRow.hidden = !draft.enablePopOuts;
  popOutModes.group.disabled = !draft.enablePopOuts;
}
enablePopOuts.addEventListener("change", () => {
  draft.enablePopOuts = enablePopOuts.checked;
  syncPopOuts();
});
general.append(popOutRow, popOutModeRow, el("div", "rule"));
const uiScale = tooltipScaleControls(general, () => draft, "lockTooltipToBrowserZoom");
const delayRow = el("div", "row"),
  delayInfo = el("div");
const delayLabel = el("label", "setting-name", "Hover delay");
delayLabel.htmlFor = "hover-delay";
delayInfo.append(
  delayLabel,
  el("p", "sub", "Milliseconds before a card tooltip appears (100–2,000)."),
);
const delay = el("input");
delay.type = "number";
delay.id = "hover-delay";
delay.min = "100";
delay.max = "2000";
delay.step = "50";
delayRow.append(delayInfo, delay);
general.append(delayRow);
const popupInputs = (
  [
    [
      "dismissDelayMs",
      "Dismiss delay",
      "Milliseconds after leaving the card and tooltip (0–30,000). Pinned tooltips stay open.",
      0,
      30000,
      50,
    ],
    [
      "popupWidth",
      "Tooltip width",
      `Width in pixels (${CARD_TOOLTIP_MIN.minWidth}–1,200), limited to fit your screen.`,
      CARD_TOOLTIP_MIN.minWidth,
      1200,
      10,
    ],
    [
      "popupHeight",
      "Tooltip height",
      `Height in pixels (${CARD_TOOLTIP_MIN.minHeight}–1,600), limited to fit your screen.`,
      CARD_TOOLTIP_MIN.minHeight,
      1600,
      10,
    ],
  ] as const
).map(([field, title, hint, min, max, step]) => {
  const row = el("div", "row"),
    info = el("div"),
    label = el("label", "setting-name", title),
    input = el("input");
  input.type = "number";
  input.id = field;
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  label.htmlFor = input.id;
  info.append(label, el("p", "sub", hint));
  row.append(info, input);
  general.append(el("div", "rule"), row);
  input.addEventListener("input", () => {
    draft[field] = input.value === "" ? NaN : Number(input.value);
  });
  return { field, input, title, min, max };
});
general.append(el("div", "rule"), mobileFriendly);
const hotkeySettings = new HotkeySettings("Navigation", NAVIGATION, (hotkeys) => {
  draft.hotkeys = hotkeys;
});
const packHotkeySettings = new HotkeySettings(
  "Pack Opening",
  PACK_OPENING,
  (hotkeys) => {
    draft.packOpeningHotkeys = hotkeys;
  },
  true,
);
const tooltipHotkeySettings = new HotkeySettings(
  "Hover Tooltip",
  HOVER_TOOLTIP,
  (hotkeys) => {
    draft.hoverTooltipHotkeys = hotkeys;
  },
  true,
);
const hotkeysPanel = el("section", "panel");
hotkeysPanel.setAttribute("aria-label", "Hotkeys");
hotkeySettings.host.id = "navigation-hotkeys";
packHotkeySettings.host.id = "pack-opening-hotkeys";
tooltipHotkeySettings.host.id = "hover-tooltip-hotkeys";
const hotkeyPanels = [hotkeySettings.host, packHotkeySettings.host, tooltipHotkeySettings.host];
hotkeysPanel.append(
  el("h2", "", "Hotkeys"),
  el(
    "p",
    "sub hotkeys-subtitle",
    "Choose a letter, number, or F-key with optional Ctrl, Alt, Shift, or Meta. Pack Opening and Hover Tooltip also accept arrows, Home, and End. Escape cancels recording. Shortcuts pause while typing, and browser-reserved keys may not reach KosMore. The master switch also controls pinned album shortcuts.",
  ),
  ...settingsTabs("Hotkey subgroups", hotkeyPanels),
);
const packBehavior = el("section", "panel");
packBehavior.append(el("h2", "", "Pack Openings"));
const packOpeningsEnabled = sectionToggle(
  packBehavior,
  "packOpeningsEnabled",
  "Enable pack openings",
);
function syncTooltipSizing() {
  for (const { field, input } of popupInputs)
    if (field === "popupWidth" || field === "popupHeight")
      input.disabled = draft.fullScreenCenteredOnOpen;
}
function sectionToggle(
  host: HTMLElement,
  key: FeatureKey,
  label: string,
  confirmEnable?: (enable: () => void) => void,
) {
  const heading = host.querySelector("h2, h3")!;
  const row = el("div", "settings-group-heading"),
    input = el("input", "section-switch");
  input.type = "checkbox";
  input.id = key;
  input.setAttribute("role", "switch");
  input.setAttribute("aria-label", label);
  input.title = label;
  input.checked = draft[key];
  input.disabled = true;
  featureGroups.set(host, { key, input });
  const commit = () => {
    draft[key] = input.checked;
    if (hotkeyPanels.includes(host)) renderGroupState(host);
    else void persistFeature(host, key, input);
  };
  input.addEventListener("change", () => {
    if (input.checked && !draft[key] && confirmEnable) {
      input.checked = false;
      confirmEnable(() => {
        if (input.disabled || draft[key]) return;
        input.checked = true;
        commit();
      });
      return;
    }
    commit();
  });
  heading.replaceWith(row);
  const state = el("span", "settings-group-state", "Disabled");
  state.hidden = input.checked;
  row.append(heading, state, input);
  return input;
}
function renderGroupState(host: HTMLElement) {
  const input = featureGroups.get(host)?.input;
  const disabled = groupDisabled(host);
  const saving = savingGroups.has(host);
  if (input)
    input.disabled =
      !settingsReady ||
      saving ||
      (featureGroups.get(host)?.key === "collectionViewsEnabled" && !collectionPanel.account) ||
      (host === familyImpact && !FAMILY_IMPACT_AVAILABLE);
  host.classList.toggle("settings-group-disabled", disabled);
  const content = host.querySelector<HTMLFieldSetElement>(":scope > .settings-group-content");
  if (content) content.disabled = disabled || saving || !settingsReady;
  if (host === packBehavior) {
    anyKeyDismissesFoundPack.disabled = !saved.packOpeningHotkeysEnabled || !draft.hotkeysEnabled;
  }
  for (const input of host.querySelectorAll<HTMLInputElement>(".settings-group-independent input"))
    input.disabled = saving || !settingsReady;
  for (const button of host.querySelectorAll<HTMLButtonElement>(":scope > .savebar button"))
    button.disabled = disabled || saving || !settingsReady;
  const state = host.querySelector<HTMLElement>(".settings-group-state");
  if (state) state.hidden = !disabled;
}
function groupDisabled(host: HTMLElement) {
  if (featureGroups.get(host)?.key === "collectionViewsEnabled" && !collectionPanel.account)
    return true;
  if (host === familyImpact && !FAMILY_IMPACT_AVAILABLE) return true;
  return featureGroups.get(host)?.input.checked === false;
}
const allHotkeysEnabled = sectionToggle(hotkeysPanel, "hotkeysEnabled", "Enable all hotkeys");
const navigationHotkeysEnabled = sectionToggle(
  hotkeySettings.host,
  "navigationHotkeysEnabled",
  "Enable navigation hotkey",
);
const packHotkeysEnabled = sectionToggle(
  packHotkeySettings.host,
  "packOpeningHotkeysEnabled",
  "Enable pack opening hotkeys",
);
const hoverHotkeysEnabled = sectionToggle(
  tooltipHotkeySettings.host,
  "hoverTooltipHotkeysEnabled",
  "Enable hover tooltip hotkeys",
);
const friendTooltipSettings = new FriendTooltipSettings((update) => Object.assign(draft, update));
const friendTooltipEnabled = sectionToggle(
  friendTooltipSettings.host,
  "friendTooltipEnabled",
  "Enable friend tooltip",
);
const friendUiScale = tooltipScaleControls(
  friendTooltipSettings.host,
  () => draft,
  "lockFriendTooltipToBrowserZoom",
  () => saved.tooltipUiScale,
);
const socialSettings = el("section", "settings-subgroup");
socialSettings.append(
  el("h3", "", "Reminders"),
  el(
    "p",
    "sub",
    "Social and player profiles share the same private families and notes. Choose where the reminder editor appears and whether it stays pinned on each page.",
  ),
);
const socialRemindersMaster = sectionToggle(
  socialSettings,
  "socialRemindersMasterEnabled",
  "Enable social reminders",
);
const reminderControls = (
  [
    {
      enabledKey: "socialRemindersEnabled",
      pinnedKey: "socialRemindersPinned",
      pinnedId: "social-reminders-pinned",
      label: "Show on social page",
      pinLabel: "Keep reminders pinned on Social",
      hint: "Find KosMore below Collection and Profile and above Between You on a friend's Social card.",
    },
    {
      enabledKey: "profileRemindersEnabled",
      pinnedKey: "profileRemindersPinned",
      pinnedId: "profile-reminders-pinned",
      label: "Show on profile page",
      pinLabel: "Keep reminders pinned on profiles",
      hint: "Find KosMore below a player's profile header and above Albums.",
    },
  ] as const
).map(({ enabledKey, pinnedKey, pinnedId, label, pinLabel, hint }) => {
  const enabled = checkboxSetting(
    enabledKey,
    label,
    hint,
    async (checked) => {
      draft[enabledKey] = checked;
      await persistFeature(socialSettings, enabledKey, enabled);
      renderReminderSettings();
    },
    socialSettings,
  );
  const row = el("div", "row settings-subsetting"),
    pinned = el("input", "section-switch"),
    text = el("label", "label settings-toggle", pinLabel);
  pinned.type = "checkbox";
  pinned.id = pinnedId;
  pinned.setAttribute("role", "switch");
  pinned.addEventListener("change", () => {
    draft[pinnedKey] = pinned.checked;
  });
  text.prepend(pinned);
  row.append(text);
  socialSettings.append(row);
  return { enabledKey, pinnedKey, enabled, pinned };
});
function renderReminderSettings() {
  for (const { enabledKey, pinnedKey, enabled, pinned } of reminderControls) {
    enabled.checked = draft[enabledKey];
    pinned.checked = draft[pinnedKey];
    pinned.disabled = !enabled.checked;
  }
}
const tradeSettings = new TradeSettings((update) => Object.assign(draft, update));
const tradeEnabled = sectionToggle(
  tradeSettings.host,
  "tradeRemindersEnabled",
  "Enable trade reminders",
);
socialSettings.id = "social-reminders";
tradeSettings.host.id = "trade-reminders";
friendTooltipSettings.host.id = "friend-tooltip";
const socialPanel = el("section", "panel");
const socialStatus = el("p", "status");
socialStatus.setAttribute("role", "status");
socialStatus.setAttribute("data-feature-status", "");
socialPanel.append(
  el("h2", "", "Social"),
  ...settingsTabs("Social settings", [
    socialSettings,
    tradeSettings.host,
    friendTooltipSettings.host,
  ]),
  socialStatus,
);
const socialEnabled = sectionToggle(socialPanel, "socialEnabled", "Enable Social");
const overlays = el("section", "panel");
overlays.append(
  el("h2", "", "Card Overlays"),
  el(
    "p",
    "sub",
    "Indicators on visible cards and in tooltip headers. These work independently of hover tooltips.",
  ),
);
const overlaysEnabled = sectionToggle(overlays, "cardOverlaysEnabled", "Enable card overlays");
const disableOverlaysInPulsar = pageExclusionToggle(
  overlays,
  "disableCardOverlaysInPulsar",
  "Hide card indicators and tooltip header indicators in Pulsar games, except Vortex.",
);
const disableOverlaysInVortex = pageExclusionToggle(
  overlays,
  "disableCardOverlaysInVortex",
  "Hide card indicators and tooltip header indicators in Vortex.",
  "Disable in Vortex",
);
const disableOverlaysOnFullArts = pageExclusionToggle(
  overlays,
  "disableCardOverlaysOnFullArts",
  "Hide card indicators and tooltip header indicators on full art cards.",
  "Disable on Full Arts",
);
const disableOverlaysOnUserProfiles = pageExclusionToggle(
  overlays,
  "disableCardOverlaysOnUserProfiles",
  "Hide card indicators and tooltip header indicators on user profile pages.",
  "Disable on User Profiles",
);
const disableOverlaysInTomes = pageExclusionToggle(
  overlays,
  "disableCardOverlaysInTomes",
  "Hide card indicators and tooltip header indicators when viewing an individual tome.",
  "Disable in Tomes",
);
function checkboxSetting(
  id: string,
  label: string,
  hint: string,
  update: (checked: boolean) => void,
  host: HTMLElement = overlays,
  role: "checkbox" | "switch" = "checkbox",
  divider = true,
) {
  return appendCheckboxSetting(host, id, label, hint, update, role, divider);
}
function priceWarningControls(
  host: HTMLElement,
  section: "pack" | "fusion" | "collection" | "albums",
  name: string,
) {
  const enabledKey = `${section}ShowPriceWarning` as const;
  const thresholdKey = `${section}WarningThreshold` as const;
  const details = el("fieldset", "settings-group-content");
  details.setAttribute("aria-label", `${name} price warning`);
  const threshold = el("input");
  threshold.type = "number";
  threshold.min = "0";
  threshold.step = "0.000001";
  threshold.id = `${section}-warning-threshold`;
  threshold.addEventListener("input", () => {
    draft[thresholdKey] = threshold.valueAsNumber;
  });
  const warning = checkboxSetting(
    `${section}-price-warning`,
    `Show in ${name}`,
    "",
    (checked) => {
      draft[enabledKey] = checked;
      details.disabled = !checked;
      if (!checked && !validWarningThreshold(draft[thresholdKey])) {
        draft[thresholdKey] = saved[thresholdKey];
        threshold.value = String(draft[thresholdKey]);
      }
    },
    host,
    "switch",
    false,
  );
  warning.closest(".row")!.classList.add("settings-subsetting");
  const row = el("div", "row settings-subsetting settings-subsetting-text");
  const info = el("div");
  const label = el("label", "label", `${name} threshold`);
  label.htmlFor = threshold.id;
  const units = el("p", "sub", "Price in Kosmo.");
  units.id = threshold.id + "-hint";
  threshold.setAttribute("aria-describedby", units.id);
  info.append(label, units);
  row.append(info, threshold);
  details.append(row);
  host.append(details);
  return {
    section,
    warning,
    threshold,
    details,
    enabledKey,
    thresholdKey,
    validate: () =>
      validWarningThreshold(draft[thresholdKey])
        ? undefined
        : "Enter a threshold of zero or more Kosmo with up to six decimal places.",
  };
}
const showRemainingPackCount = checkboxSetting(
  "showRemainingPackCount",
  "Show remaining pack count",
  "Show how many ready packs remain below the summary buttons.",
  (checked) => {
    draft.showRemainingPackCount = checked;
    void persistFeature(packBehavior, "showRemainingPackCount", showRemainingPackCount);
  },
  packBehavior,
);
const anyKeyDismissesFoundPack = checkboxSetting(
  "anyKeyDismissesFoundPack",
  "Any key dismisses found pack",
  "With pack opening hotkeys enabled, press any key to continue past a found pack. Turn this off to use the Dismiss Found Pack keybind instead.",
  (checked) => {
    draft.anyKeyDismissesFoundPack = checked;
  },
  packBehavior,
);
const autoSkipOpening = checkboxSetting(
  "autoSkipOpening",
  "Auto-skip on next pack",
  "After using Next Pack with the mouse or a hotkey, press Skip once when the next pack appears. Requires Kosmora’s reveal hints. If a warning appears, choose how to continue.",
  (checked) => {
    draft.autoSkipOpening = checked;
  },
  packBehavior,
);
const autoDismissFoundPack = checkboxSetting(
  "autoDismissFoundPack",
  "Auto-dismiss found pack",
  "Automatically continue past the full-screen Rogue and Mega pack alerts. The found packs still appear on the summary above the cards.",
  (checked) => {
    draft.autoDismissFoundPack = checked;
  },
  packBehavior,
);
function overlayPriceToggle(
  parent: HTMLInputElement,
  id: string,
  label: string,
  hint: string,
  update: (checked: boolean) => void,
) {
  const row = el("div", "row settings-subsetting"),
    input = el("input", "section-switch price-switch"),
    text = el("label", "label settings-toggle", label);
  input.type = "checkbox";
  input.id = id;
  input.setAttribute("role", "switch");
  text.prepend(input);
  row.append(text, el("span", "hint", hint));
  parent.addEventListener("change", () => {
    input.disabled = !parent.checked;
  });
  input.addEventListener("change", () => update(input.checked));
  overlays.append(row);
  return input;
}
const auctionOverlay = checkboxSetting(
  "active-auctions-overlay",
  "Show active auctions icon on cards",
  "Red sale tag · current listings at the top right",
  (checked) => {
    draft.showActiveAuctionsOverlay = checked;
  },
);
const listingPriceOverlay = overlayPriceToggle(
  auctionOverlay,
  "lowest-listing-price-overlay",
  "Show lowest listed price",
  "Lowest current listing price for this finish: highest bid, or starting price when there are no bids.",
  (checked) => {
    draft.showLowestListingPriceOverlay = checked;
  },
);
const showAuctionBidCounts = overlayPriceToggle(
  auctionOverlay,
  "show-auction-bid-counts",
  "Show bid counts",
  "Show the bid count inside a scalloped badge on cards, in tooltips, and on sell buttons.",
  (checked) => {
    draft.showAuctionBidCounts = checked;
    void persistFeature(overlays, "showAuctionBidCounts", showAuctionBidCounts);
  },
);
const onSaleOverlay = checkboxSetting(
  "on-sale-overlay",
  "Show For Sale label on cards",
  "You have a copy of this finish listed on the market.",
  (checked) => {
    draft.showOnSaleOverlay = checked;
  },
);
const highlightLowest = overlayPriceToggle(
  onSaleOverlay,
  "highlight-lowest-listings",
  "Highlight my lowest listings",
  "Pulse green when lowest or tied. Show a steady green For Sale label when one of your listings for this finish has a bid.",
  (checked) => {
    draft.highlightLowestListings = checked;
  },
);
const warnUndercut = overlayPriceToggle(
  onSaleOverlay,
  "warn-undercut-listings",
  "Warn when my listing is undercut",
  "Pulse red when another auction is cheaper and none of your listings of this finish has a confirmed bid.",
  (checked) => {
    draft.warnUndercutListings = checked;
  },
);
const saleOverlay = checkboxSetting(
  "sale-history-overlay",
  "Show sale history icon on cards",
  "Gavel · final sale prices in the last 30 days, at the top right",
  (checked) => {
    draft.showSaleHistoryOverlay = checked;
  },
);
const lastSalePriceOverlay = overlayPriceToggle(
  saleOverlay,
  "last-sale-price-overlay",
  "Show price",
  "Show the selected sale price beside the gavel.",
  (checked) => {
    draft.showLastSalePriceOverlay = checked;
  },
);
const priceModeRow = el("div", "row settings-subsetting settings-subsetting-text");
const priceModes = segmentedControl(
  "card-overlay-price-mode",
  "Card overlay price",
  [
    ["lastSale", "Last Sale"],
    ["median", "Median"],
  ],
  (value) => {
    draft.useMedianOverlayPrice = value === "median";
  },
);
priceModeRow.append(
  priceModes.group,
  el(
    "span",
    "hint",
    "Price for this finish in the last 30 days. Also used by the hover tooltip and price warnings.",
  ),
);
overlays.append(priceModeRow);
function syncPriceMode() {
  priceModes.select(draft.useMedianOverlayPrice ? "median" : "lastSale");
  priceModes.group.disabled = !draft.showSaleHistoryOverlay || !draft.showLastSalePriceOverlay;
}
saleOverlay.addEventListener("change", syncPriceMode);
lastSalePriceOverlay.addEventListener("change", syncPriceMode);
const friendOverlay = checkboxSetting(
  "friend-interest-overlay",
  "Show interested friends icon on cards",
  "Friends · matching saved family preferences",
  (checked) => {
    draft.showFriendInterestOverlay = checked;
  },
);
const questOverlay = checkboxSetting(
  "quest-overlay",
  "Show quest icon on cards",
  "Quest · belongs to any quest, followed or not",
  (checked) => {
    draft.showQuestOverlay = checked;
  },
);
const placementEditor = layoutEditor(
  () => draft,
  () => saved,
  syncPlacement,
);
overlays.append(placementEditor.host);
function syncPlacement() {
  const custom = !!draft.overlayLayout;
  for (const input of [
    auctionOverlay,
    listingPriceOverlay,
    onSaleOverlay,
    saleOverlay,
    lastSalePriceOverlay,
    friendOverlay,
    questOverlay,
  ]) {
    const row = input.closest<HTMLElement>(".row")!;
    row.hidden = custom;
    if (row.previousElementSibling?.matches(".rule"))
      (row.previousElementSibling as HTMLElement).hidden = custom;
  }
  showAuctionBidCounts.disabled = !custom && !draft.showActiveAuctionsOverlay;
  highlightLowest.disabled = warnUndercut.disabled = !layoutReads(draft).showOnSaleOverlay;
  if (custom) priceModes.group.disabled = false;
  else syncPriceMode();
}
for (const input of [
  auctionOverlay,
  listingPriceOverlay,
  onSaleOverlay,
  saleOverlay,
  lastSalePriceOverlay,
  friendOverlay,
  questOverlay,
  priceModeRow,
])
  input.addEventListener("change", () => placementEditor.render());
const fusion = el("section", "panel");
fusion.append(el("h2", "", "Fusion"));
const fusionEnabled = sectionToggle(fusion, "fusionSettingsEnabled", "Enable Fusion");
const planner = focusSettings((key, f) => {
  for (const s of [saved, draft]) {
    s.focusAccounts ??= {};
    s.focusAccounts[key] = structuredClone(f);
  }
});
fusion.append(planner.host, planner.recovery);
const warningLocations = el("fieldset", "settings-group-content price-warning-locations");
warningLocations.setAttribute("aria-label", "Price warning locations");
const showPriceWarning = checkboxSetting(
  "show-price-warning",
  "Show Price Warning",
  "Outline a card in red when its finish’s Last Sale or Median price exceeds the threshold for that location.",
  (checked) => {
    draft.showPriceWarning = checked;
    warningLocations.disabled = !checked;
    if (!checked) {
      for (const { thresholdKey, threshold } of warningControls)
        if (!validWarningThreshold(draft[thresholdKey])) {
          draft[thresholdKey] = saved[thresholdKey];
          threshold.value = String(draft[thresholdKey]);
        }
    }
  },
);
overlays.append(warningLocations);
const warningControls = [
  priceWarningControls(warningLocations, "collection", "Collection"),
  priceWarningControls(warningLocations, "albums", "Albums"),
  priceWarningControls(warningLocations, "pack", "Pack Openings"),
  priceWarningControls(warningLocations, "fusion", "Fusion"),
];
const omitMythicControls = warningControls.flatMap(({ section, details }) => {
  if (section === "fusion") return [];
  const key = `${section}WarningOmitMythic` as const;
  const input = checkboxSetting(
    `${section}-warning-omit-mythic`,
    "Exclude Mythics",
    "",
    (checked) => {
      draft[key] = checked;
    },
    details,
    "checkbox",
    false,
  );
  input.closest(".row")!.classList.add("settings-subsetting", "settings-subsetting-text");
  return [[key, input] as const];
});
const highlightLocations = el("fieldset", "settings-group-content highlight-locations");
highlightLocations.setAttribute("aria-label", "Custom highlight locations");
const showCustomHighlights = checkboxSetting(
  "show-custom-highlights",
  "Show Custom Highlights",
  "Apply a policy to choose a card’s border glow.",
  (checked) => {
    draft.showCustomHighlights = checked;
    highlightLocations.disabled = !checked;
  },
);
overlays.append(highlightLocations);
const highlightControls = (
  [
    ["pack", "Pack Openings"],
    ["collection", "Collection"],
    ["albums", "Albums"],
    ["fusionPreview", "Fusion Preview"],
    ["fusionResults", "Fusion Results"],
  ] as const
).map(([location, label]) => {
  const enabledKey = `${location}ShowHighlights` as const;
  const policyKey = `${location}HighlightPolicy` as const;
  const select = el("select");
  select.id = location + "-highlight-policy";
  const enabled = checkboxSetting(
    location + "-show-highlights",
    "Highlight cards in " + label,
    "",
    (checked) => {
      draft[enabledKey] = checked;
      select.disabled = !checked;
    },
    highlightLocations,
    "switch",
    false,
  );
  enabled.closest(".row")!.classList.add("settings-subsetting");
  select.onchange = () => {
    draft[policyKey] = select.value;
  };
  const row = el("div", "row settings-subsetting settings-subsetting-text");
  const caption = el("label", "label", label + " policy");
  caption.htmlFor = select.id;
  row.append(caption, select);
  highlightLocations.append(row);
  return { enabled, select, enabledKey, policyKey };
});
function renderHighlightControls() {
  showCustomHighlights.checked = draft.showCustomHighlights;
  highlightLocations.disabled = !draft.showCustomHighlights;
  for (const { enabled, select, enabledKey, policyKey } of highlightControls) {
    enabled.checked = draft[enabledKey];
    select.disabled = !enabled.checked;
    renderHighlightChoices(select, draft.highlightPolicies, draft[policyKey]);
  }
}
const reviewSettings = el("fieldset", "settings-subgroup");
reviewSettings.append(
  el("legend", "", "Show Them All and Keep Some"),
  el(
    "p",
    "sub",
    "Apply these tooltip controls in the Many at once card review. Hover Tooltip preferences also apply here.",
  ),
);
const reviewControls = reviewTooltipControls(reviewSettings, true);
function reviewPopoutSwitch(
  parent: HTMLInputElement,
  key:
    | "fusionReviewOverlayButtonDisableWhenPoppedOut"
    | "fusionReviewOutsideClickOnlyDisableWhenPoppedOut",
  hint: string,
) {
  const input = checkboxSetting(
    parent.id + "-disable-when-popped-out",
    "Disable when popped out",
    hint,
    (checked) => {
      draft[key] = checked;
    },
    reviewSettings,
    "switch",
    false,
  );
  const row = input.closest(".row")!;
  row.classList.add("settings-subsetting");
  parent.closest(".row")!.after(row);
  parent.addEventListener("change", () => {
    input.disabled = !parent.checked;
  });
  return input;
}
const reviewButtonPopout = reviewPopoutSwitch(
  reviewControls.button,
  "fusionReviewOverlayButtonDisableWhenPoppedOut",
  "Hover over a review card to show it in the pop-out.",
);
const reviewOutsidePopout = reviewPopoutSwitch(
  reviewControls.outside,
  "fusionReviewOutsideClickOnlyDisableWhenPoppedOut",
  "Let clicks select cards and use review controls while the tooltip is popped out.",
);
fusion.append(el("div", "rule"), reviewSettings);
const familyImpact = el("section", "panel");
familyImpact.append(
  el("h2", "", "Family Impact Overlay"),
  el(
    "p",
    "sub",
    "Check whether losing the chosen cards would lower a family tier. These checks work independently of card and sales overlays.",
  ),
);
const familyImpactEnabled = sectionToggle(
  familyImpact,
  "familyImpactOverlaysEnabled",
  "Enable family impact overlays",
);
if (!FAMILY_IMPACT_AVAILABLE)
  familyImpact.append(
    el("p", "notice settings-group-independent", "Family Impact is currently unavailable."),
  );
const familyImpactBadgeHint =
  "✓ Safe means no family loses a tier. ⚠ Loses shows the family and tier that would drop.";
const fusionFamilyOverlay = checkboxSetting(
  "fusion-family-overlay",
  "Show on Fusion page",
  `Badges appear at the bottom left of each card. Checks count the cards already selected for fusion. ${familyImpactBadgeHint}`,
  (checked) => {
    draft.showFusionFamilyOverlay = checked;
  },
  familyImpact,
);
const tradeFamilyOverlay = checkboxSetting(
  "trade-family-overlay",
  "Show on Trade page",
  `Badges appear at the bottom left of your card choices. Checks assume you trade one copy. ${familyImpactBadgeHint}`,
  (checked) => {
    draft.showTradeFamilyOverlay = checked;
  },
  familyImpact,
);
const vortexFamilyOverlay = checkboxSetting(
  "vortex-family-overlay",
  "Show on Vortex page",
  `Badges appear at the bottom left of stake cards and card picker choices. Checks assume you lose one copy. ${familyImpactBadgeHint}`,
  (checked) => {
    draft.showVortexFamilyOverlay = checked;
  },
  familyImpact,
);
const salesFamilyOverlay = checkboxSetting(
  "sales-family-overlay",
  "Show on Sell pages",
  `Badges appear on Sell Many card choices and beneath each sale listing. Checks update as you select cards or remove listings. ${familyImpactBadgeHint}`,
  (checked) => {
    draft.showSalesFamilyOverlay = checked;
  },
  familyImpact,
);
const familyBlacklistSettings = new FamilyBlacklistSettings(
  (update) => Object.assign(draft, update),
  async () => {
    const session = selected ?? (await request<Session[]>({ op: "sessions" }))[0];
    if (!session) throw new Error("Open a signed-in Kosmora tab, then retry families.");
    return request<FamilyChoice[]>({
      op: "families",
      tabId: session.tabId,
      accountKey: session.account.key,
    });
  },
);
familyImpact.append(el("div", "rule"), familyBlacklistSettings.host);
function syncPricingPolicies(settings: Settings) {
  for (const key of [
    "salesPricingFunctions",
    "salesPricingPolicies",
    "highlightPolicies",
    "hasHadHighlightPolicy",
  ] as const) {
    Object.assign(saved, { [key]: settings[key] });
    Object.assign(draft, { [key]: structuredClone(settings[key]) });
  }
  pricingPolicies.render(draft.salesPricingPolicies);
  highlightPolicies.render(draft.highlightPolicies);
  renderHighlightControls();
}
function policyManager(highlights: boolean) {
  const key = highlights ? "highlightPolicies" : "salesPricingPolicies";
  const other = highlights ? "salesPricingPolicies" : "highlightPolicies";
  return new ExpressionPolicySettings(
    (base, policies, functions) =>
      withSettingsLock(async () => {
        const current = await readSettings();
        if (
          JSON.stringify(current[key]) !== JSON.stringify(base) ||
          (functions &&
            JSON.stringify(current.salesPricingFunctions) !== JSON.stringify(functions.base))
        ) {
          syncPricingPolicies(current);
          throw new Error(
            "Policies changed in another Settings page. Reopen the policy or retry the move.",
          );
        }
        if (functions && JSON.stringify(functions.next) !== JSON.stringify(functions.base)) {
          const catalog = functionLibrary(
            highlights ? pricingCatalog : highlightCatalog,
            functions.next,
          ).catalog;
          current[other] = current[other].map((policy) =>
            rewritePolicy(policy, functions.names ?? new Map()),
          );
          for (const policy of current[other]) validatePolicyFunctions(policy, catalog);
          current.salesPricingFunctions = functions.next;
        }
        current[key] = readPricingPolicies(policies, highlights);
        syncPricingPolicies(await saveSettings(current));
      }),
    () => draft,
    highlights,
  );
}
const pricingPolicies = policyManager(false);
const highlightPolicies = policyManager(true);
overlays.append(highlightPolicies.host);
const salesSettings = new SalesSettings((update) => Object.assign(draft, update), pricingPolicies);
const salesEnabled = sectionToggle(
  salesSettings.host,
  "salesOverlaysEnabled",
  "Enable sales overlay",
);
const statSettings = new StatSettings((preferences) => {
  draft.stats = preferences;
  statSettings.render(draft.stats);
});
const statsEnabled = sectionToggle(statSettings.host, "statBoxesEnabled", "Enable stat boxes");
delay.addEventListener("input", () => {
  draft.hoverDelayMs = Number(delay.value);
});
let latestStoredSettings: Settings | undefined;
const collectionPanel = new CollectionViewSettings(
  () => draft,
  () => latestStoredSettings ?? saved,
);
const connection = el("section", "panel"),
  connectionContent = el("div", "settings-group-content");
connection.append(el("h2", "", "Connected Account"), connectionContent);
connectionContent.append(
  servicesConnection(({ handle, playerId, blocked }) => {
    const connected = !!handle && !blocked;
    accountBadge.textContent = connected ? `Connected to ${handle}` : "Connect Account";
    document.body.classList.toggle("connection-required", !connected);
    collectionPanel.setLinkedAccount(connected && playerId ? handle!.toLowerCase() : "");
    planner.setAccount(collectionPanel.account, draft.focusAccounts?.[collectionPanel.account]);
    if (featureGroups.has(collectionPanel.host)) renderGroupState(collectionPanel.host);
  }),
);
connectionContent.append(diagnostics());
connection.setAttribute("aria-label", "connected account");
const albumSettings = el("section", "panel");
albumSettings.append(
  el("h2", "", "Pinned Albums"),
  el(
    "p",
    "sub",
    "Choose the albums that appear as shortcuts in the card tooltip. Set a shortcut in an album’s row to add the selected card while its tooltip is open. Use a letter, number, or F-key with optional Ctrl, Alt, Shift, or Meta. Escape cancels recording, and Clear removes the shortcut. Shortcuts pause while typing.",
  ),
);
const albumsEnabled = sectionToggle(albumSettings, "pinnedAlbumsEnabled", "Enable pinned albums");
const grid = el("div", "grid"),
  catalogPanel = el("section", "panel"),
  pinnedPanel = el("section", "panel");
const catalogHeader = el("div", "section-top");
catalogHeader.append(el("h2", "", "Your Albums"));
catalogPanel.append(catalogHeader);
const search = el("input");
search.type = "search";
search.placeholder = "Find an album…";
search.setAttribute("aria-label", "Search albums");
search.addEventListener("input", () => {
  filter = search.value;
  renderAlbums();
});
catalogPanel.append(search);
const catalog = el("div", "album-list"),
  pins = el("div", "pin-list");
catalogPanel.append(catalog);
const albumShortcutHint = el("p", "sub");
albumShortcutHint.setAttribute("aria-live", "polite");
pinnedPanel.append(
  el("h2", "", "Pinned Shortcuts"),
  el("p", "sub", "Buttons appear in this order in the card tooltip."),
  albumShortcutHint,
  pins,
);
grid.append(catalogPanel, pinnedPanel);
grid.style.marginTop = "18px";
albumSettings.append(grid);
type SettingsGroup = {
  host: HTMLElement;
  name: string;
  keys: (keyof Settings)[];
  validateSave?: (settings: Settings) => string | undefined;
  validate?: () => string | undefined;
  render: () => void;
};
function wrapOptions(host: HTMLElement, name: string) {
  host.setAttribute("aria-label", name);
  const content = el("fieldset", "settings-group-content");
  content.setAttribute("aria-label", `${name} options`);
  for (const child of [...host.children])
    if (!child.matches("h3, .settings-group-heading, .settings-group-independent"))
      content.append(child);
  host.append(content);
}
function groupControls(group: SettingsGroup) {
  wrapOptions(group.host, group.name);
  groupActions(group);
}
function groupActions(group: SettingsGroup) {
  const status = el("p", "status");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const save = button("Save", () => void persist(group, status, save), "primary settings-action");
  const cancel = button(
    "Cancel",
    () => {
      for (const key of group.keys) Object.assign(draft, { [key]: structuredClone(saved[key]) });
      group.render();
      renderGroupState(group.host);
      status.textContent = "Unsaved changes discarded.";
    },
    "ghost settings-action",
  );
  const bar = el("div", "savebar"),
    actions = el("div", "save-actions");
  actions.append(cancel, save);
  bar.append(status, actions);
  group.host.append(bar);
  renderGroupState(group.host);
}
groupControls({
  host: general,
  name: "tooltip settings",
  keys: [
    "disableHoverTooltipInPulsar",
    "disableHoverTooltipInVortex",
    "disableHoverTooltipOnFullArts",
    "disableHoverTooltipOnUserProfiles",
    "disableHoverTooltipInTomes",
    "enabled",
    "useOverlayButtonInsteadOfHover",
    "tooltipTakesFocus",
    "outsideClickClosesTooltipOnly",
    "fullScreenCenteredOnOpen",
    "closeTooltipWhenAddedToAlbum",
    "applyCloseBehaviorToPinnedTooltips",
    "tooltipUiScale",
    "lockTooltipToBrowserZoom",
    "enablePopOuts",
    "popOutMode",
    "hoverDelayMs",
    "dismissDelayMs",
    "popupWidth",
    "popupHeight",
  ],
  render: renderSettings,
  validate: () => {
    const scaleError = uiScale.validate();
    if (scaleError) return scaleError;
    for (const { field, input, title, min, max } of popupInputs) {
      if (draft.fullScreenCenteredOnOpen && (field === "popupWidth" || field === "popupHeight"))
        continue;
      if (!Number.isInteger(draft[field]) || draft[field] < min || draft[field] > max) {
        input.focus();
        return `Choose a ${title.toLowerCase()} from ${min.toLocaleString()} to ${max.toLocaleString()}.`;
      }
    }
    if (
      !Number.isInteger(draft.hoverDelayMs) ||
      draft.hoverDelayMs < 100 ||
      draft.hoverDelayMs > 2000
    ) {
      delay.focus();
      return "Choose a hover delay from 100 to 2,000 milliseconds.";
    }
  },
});
for (const panel of hotkeyPanels) wrapOptions(panel, panel.querySelector("h3")!.textContent!);
groupActions({
  host: hotkeysPanel,
  name: "Hotkeys",
  keys: [
    "navigationHotkeysEnabled",
    "hotkeys",
    "packOpeningHotkeysEnabled",
    "packOpeningHotkeys",
    "hoverTooltipHotkeysEnabled",
    "hoverTooltipHotkeys",
  ],
  render: renderHotkeys,
  validateSave: validateShortcuts,
});
groupControls({
  host: packBehavior,
  name: "pack openings",
  keys: ["anyKeyDismissesFoundPack", "autoSkipOpening", "autoDismissFoundPack"],
  render: renderSettings,
});
groupControls({
  host: friendTooltipSettings.host,
  name: "friend tooltip settings",
  keys: [...FRIEND_TOOLTIP_KEYS, "lockFriendTooltipToBrowserZoom"],
  render: renderSettings,
  validate: () => friendTooltipSettings.validate(draft),
});
groupControls({
  host: socialSettings,
  name: "social reminder settings",
  keys: reminderControls.map(({ pinnedKey }) => pinnedKey),
  render: renderReminderSettings,
});
groupControls({
  host: tradeSettings.host,
  name: "trade reminder settings",
  keys: [...TRADE_SETTINGS_KEYS],
  render: renderSettings,
  validate: () => tradeSettings.validate(draft),
});
groupControls({
  host: overlays,
  name: "overlay settings",
  keys: [
    "disableCardOverlaysInPulsar",
    "disableCardOverlaysInVortex",
    "disableCardOverlaysOnFullArts",
    "disableCardOverlaysOnUserProfiles",
    "disableCardOverlaysInTomes",
    "cardOverlaysEnabled",
    ...placementKeys,
    "showSaleHistoryOverlay",
    "showLastSalePriceOverlay",
    "useMedianOverlayPrice",
    "showActiveAuctionsOverlay",
    "showLowestListingPriceOverlay",
    "showOnSaleOverlay",
    "highlightLowestListings",
    "warnUndercutListings",
    "showFriendInterestOverlay",
    "showQuestOverlay",
    "showCustomHighlights",
    ...highlightControls.flatMap((control) => [control.enabledKey, control.policyKey]),
    "showPriceWarning",
    ...warningControls.flatMap((control) => [control.enabledKey, control.thresholdKey]),
    ...omitMythicControls.map(([key]) => key),
  ],
  validate: () => warningControls.map((control) => control.validate()).find(Boolean),
  render: renderSettings,
});
groupControls({
  host: fusion,
  name: "fusion settings",
  keys: [
    "fusionSettingsEnabled",
    "fusionReviewOverlayButton",
    "fusionReviewOverlayButtonDisableWhenPoppedOut",
    "fusionReviewOutsideClickOnly",
    "fusionReviewOutsideClickOnlyDisableWhenPoppedOut",
  ],
  render: renderSettings,
});
groupControls({
  host: familyImpact,
  name: "family impact settings",
  keys: [
    "familyImpactOverlaysEnabled",
    "useFamilyBlacklist",
    "familyBlacklist",
    "showSalesFamilyOverlay",
    "showFusionFamilyOverlay",
    "showTradeFamilyOverlay",
    "showVortexFamilyOverlay",
  ],
  render: () => {
    familyBlacklistSettings.resetInput();
    renderSettings();
  },
  validate: () => familyBlacklistSettings.validate(draft),
});
groupControls({
  host: statSettings.host,
  name: "stat layout",
  keys: ["statBoxesEnabled", "stats"],
  render: renderSettings,
});
groupControls({
  host: salesSettings.host,
  name: "sales overlay settings",
  keys: [...SALES_SETTINGS_KEYS],
  render: renderSettings,
  validate: () => salesSettings.validate(draft),
});
groupControls({
  host: albumSettings,
  name: "album shortcuts",
  keys: ["pinnedAlbumsEnabled", "pinnedAlbums", "pinnedAlbumHotkeys"],
  validateSave: validateShortcuts,
  render: () => {
    albumsEnabled.checked = draft.pinnedAlbumsEnabled;
    renderAlbums();
  },
});
// The options draft can contain unsaved edits. View resets use the latest persisted settings.
const collectionMaster = sectionToggle(
  collectionPanel.host,
  "collectionViewsEnabled",
  "Enable Collection Views",
);
const viewKeys = Object.keys(collectionSwitches) as (keyof typeof collectionSwitches)[];
groupControls({
  host: collectionPanel.host,
  name: "collection view settings",
  keys: [...viewKeys, "collectionViews"],
  render: () => collectionPanel.render(),
  validateSave: validateShortcuts,
});
const backupSettings = new BackupSettings({
  isDirty: () =>
    familyBlacklistSettings.pendingInput || JSON.stringify(draft) !== JSON.stringify(saved),
  isBusy: () => busy || savingGroups.size > 0 || !settingsReady,
  setApplying: (applying) => {
    busy = applying;
    for (const group of settingsGroups)
      if (group.host !== backupSettings.host) group.host.inert = applying;
  },
  imported: async () => {
    saved = await readSettings();
    draft = structuredClone(saved);
    planner.setAccount(collectionPanel.account, draft.focusAccounts?.[collectionPanel.account]);
    renderSettings();
    renderAlbums();
    for (const status of app.querySelectorAll(".savebar .status")) status.textContent = "";
  },
});
const settingsGroups = [
  {
    id: "hover-tooltip",
    label: "Hover Tooltip",
    host: general,
    path: "M4 3h16v13H9l-5 5V3Z M8 7h8 M8 11h5",
  },
  {
    id: "pinned-albums",
    label: "Pinned Albums",
    host: albumSettings,
    path: "M5 3h14v18H5Z M8 3v18 M12 8h4 M12 12h4",
  },
  {
    id: "stat-boxes",
    label: "Tooltip Stat Boxes",
    host: statSettings.host,
    path: "M3 3h7v7H3Z M14 3h7v7h-7Z M3 14h7v7H3Z M14 14h7v7h-7Z",
  },
  {
    id: "card-overlays",
    label: "Card Overlays",
    host: overlays,
    path: "M7 3h14v14H7Z M3 7v14h14 M12 7h4 M12 11h4",
  },
  {
    id: "pack-openings",
    label: "Pack Openings",
    host: packBehavior,
    path: "M6.9 5.3 15.9 2a1.5 1.5 0 0 1 1.9.9l5.1 14a1.5 1.5 0 0 1-.9 1.9l-9 3.3a1.5 1.5 0 0 1-1.9-.9L6 7.2a1.5 1.5 0 0 1 .9-1.9Z M4.5 11.5 2 16.5a1.5 1.5 0 0 0 .7 2L7 20.6 M13.2 8.4l3.6 2.8-1.1 4.5-3.7-2.9Z",
  },
  {
    id: "sales-overlay",
    label: "Sales Overlay",
    host: salesSettings.host,
    path: "M4 4h7l9 9-7 7-9-9V4Z M8 8h.01 M12 12l4 4",
  },
  {
    id: "collection-views",
    label: "Collection Views",
    host: collectionPanel.host,
    path: "M3 5h18v14H3Z M3 10h18 M9 5v5 M15 5v5",
  },
  {
    id: "fusion",
    label: "Fusion",
    host: fusion,
    path: "M3 5h4l5 7h8 M3 19h4l5-7 M16 8l4 4-4 4",
  },
  {
    id: "family-impact-overlay",
    label: "Family Impact Overlay",
    host: familyImpact,
    path: "M10.3 4.9a2 2 0 0 1 3.4 0l8.1 13.5a1.7 1.7 0 0 1-1.5 2.6H3.7a1.7 1.7 0 0 1-1.5-2.6Z M12 9v4 M12 17h.01",
  },
  {
    id: "social",
    label: "Social",
    host: socialPanel,
    path: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M16 3a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-4 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  },
  {
    id: "hotkeys",
    label: "Hotkeys",
    host: hotkeysPanel,
    path: "M3 5h18v14H3Z M7 9h.01 M11 9h.01 M15 9h.01 M7 12h.01 M11 12h.01 M15 12h.01 M7 15h10",
  },
  {
    id: "connected-account",
    label: "Connected Account",
    host: connection,
    path: "M20 21v-2a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v2 M16 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  },
  {
    id: "backup-restore",
    label: "Backup & Restore",
    host: backupSettings.host,
    path: "M12 3v12 M7 10l5 5 5-5 M4 15v6h16v-6",
  },
  // Keep the Family Impact settings available for a future release.
].filter((group) => group.host !== familyImpact);
app.append(...settingsGroups.map((group) => group.host));
document.body.prepend(settingsNavigation(settingsGroups));
for (const event of ["input", "change", "click"])
  app.addEventListener(event, () => queueMicrotask(() => backupSettings.refreshControls()));
app.append(releaseControls.footer);
function renderSettings() {
  syncPopOuts();
  collectionMaster.checked = draft.collectionViewsEnabled;
  collectionPanel.render();
  renderGroupState(collectionPanel.host);
  socialEnabled.checked = draft.socialEnabled;
  socialRemindersMaster.checked = draft.socialRemindersMasterEnabled;
  renderReminderSettings();
  tradeEnabled.checked = draft.tradeRemindersEnabled;
  tradeSettings.render(draft);
  friendTooltipEnabled.checked = draft.friendTooltipEnabled;
  friendTooltipSettings.render(draft);
  friendUiScale.render();
  allHotkeysEnabled.checked = draft.hotkeysEnabled;
  packOpeningsEnabled.checked = draft.packOpeningsEnabled;
  renderHotkeys();
  anyKeyDismissesFoundPack.checked = draft.anyKeyDismissesFoundPack;
  autoSkipOpening.checked = draft.autoSkipOpening;
  autoDismissFoundPack.checked = draft.autoDismissFoundPack;
  showRemainingPackCount.checked = draft.showRemainingPackCount;
  showPriceWarning.checked = draft.showPriceWarning;
  warningLocations.disabled = !draft.showPriceWarning;
  overlaysEnabled.checked = draft.cardOverlaysEnabled;
  fusionEnabled.checked = draft.fusionSettingsEnabled;
  for (const [key, input] of omitMythicControls) input.checked = draft[key];
  for (const { warning, threshold, details, enabledKey, thresholdKey } of warningControls) {
    warning.checked = draft[enabledKey];
    threshold.value = String(draft[thresholdKey]);
    details.disabled = !draft[enabledKey];
  }
  reviewControls.button.checked = draft.fusionReviewOverlayButton;
  reviewControls.outside.checked = draft.fusionReviewOutsideClickOnly;
  reviewButtonPopout.checked = draft.fusionReviewOverlayButtonDisableWhenPoppedOut;
  reviewOutsidePopout.checked = draft.fusionReviewOutsideClickOnlyDisableWhenPoppedOut;
  reviewButtonPopout.disabled = !reviewControls.button.checked;
  reviewOutsidePopout.disabled = !reviewControls.outside.checked;
  familyImpactEnabled.checked = FAMILY_IMPACT_AVAILABLE && draft.familyImpactOverlaysEnabled;
  salesEnabled.checked = draft.salesOverlaysEnabled;
  statsEnabled.checked = draft.statBoxesEnabled;
  albumsEnabled.checked = draft.pinnedAlbumsEnabled;
  enabled.checked = draft.enabled;
  disableHoverInPulsar.checked = draft.disableHoverTooltipInPulsar;
  disableHoverInVortex.checked = draft.disableHoverTooltipInVortex;
  disableHoverOnFullArts.checked = draft.disableHoverTooltipOnFullArts;
  disableHoverOnUserProfiles.checked = draft.disableHoverTooltipOnUserProfiles;
  disableHoverInTomes.checked = draft.disableHoverTooltipInTomes;
  disableOverlaysInPulsar.checked = draft.disableCardOverlaysInPulsar;
  disableOverlaysInVortex.checked = draft.disableCardOverlaysInVortex;
  disableOverlaysOnFullArts.checked = draft.disableCardOverlaysOnFullArts;
  disableOverlaysOnUserProfiles.checked = draft.disableCardOverlaysOnUserProfiles;
  disableOverlaysInTomes.checked = draft.disableCardOverlaysInTomes;
  useOverlayButton.checked = draft.useOverlayButtonInsteadOfHover;
  tooltipTakesFocus.checked = draft.tooltipTakesFocus;
  outsideClickOnly.checked = draft.outsideClickClosesTooltipOnly;
  fullScreenCentered.checked = draft.fullScreenCenteredOnOpen;
  syncTooltipSizing();
  closeAfterAlbumAdd.checked = draft.closeTooltipWhenAddedToAlbum;
  applyCloseToPinned.checked = draft.applyCloseBehaviorToPinnedTooltips;
  applyCloseToPinned.disabled = !draft.closeTooltipWhenAddedToAlbum;
  delay.value = String(draft.hoverDelayMs);
  uiScale.render();
  for (const { field, input } of popupInputs) input.value = String(draft[field]);
  saleOverlay.checked = draft.showSaleHistoryOverlay;
  lastSalePriceOverlay.checked = draft.showLastSalePriceOverlay;
  lastSalePriceOverlay.disabled = !draft.showSaleHistoryOverlay;
  syncPriceMode();
  auctionOverlay.checked = draft.showActiveAuctionsOverlay;
  listingPriceOverlay.checked = draft.showLowestListingPriceOverlay;
  listingPriceOverlay.disabled = !draft.showActiveAuctionsOverlay;
  showAuctionBidCounts.checked = draft.showAuctionBidCounts;
  showAuctionBidCounts.disabled = !draft.showActiveAuctionsOverlay;
  onSaleOverlay.checked = draft.showOnSaleOverlay;
  highlightLowest.checked = draft.highlightLowestListings;
  warnUndercut.checked = draft.warnUndercutListings;
  highlightLowest.disabled = warnUndercut.disabled = !draft.showOnSaleOverlay;
  friendOverlay.checked = draft.showFriendInterestOverlay;
  questOverlay.checked = draft.showQuestOverlay;
  placementEditor.reset();
  syncPlacement();
  fusionFamilyOverlay.checked = draft.showFusionFamilyOverlay;
  tradeFamilyOverlay.checked = draft.showTradeFamilyOverlay;
  vortexFamilyOverlay.checked = draft.showVortexFamilyOverlay;
  salesFamilyOverlay.checked = draft.showSalesFamilyOverlay;
  familyBlacklistSettings.render(
    FAMILY_IMPACT_AVAILABLE ? draft : { ...draft, familyImpactOverlaysEnabled: false },
  );
  statSettings.render(draft.stats);
  salesSettings.render(draft);
  highlightPolicies.render(draft.highlightPolicies);
  renderHighlightControls();
  for (const host of [
    general,
    socialPanel,
    friendTooltipSettings.host,
    socialSettings,
    tradeSettings.host,
    albumSettings,
    statSettings.host,
    overlays,
    fusion,
    familyImpact,
    salesSettings.host,
    hotkeysPanel,
    packBehavior,
  ])
    renderGroupState(host);
}
function renderHotkeys() {
  navigationHotkeysEnabled.checked = draft.navigationHotkeysEnabled;
  packHotkeysEnabled.checked = draft.packOpeningHotkeysEnabled;
  hoverHotkeysEnabled.checked = draft.hoverTooltipHotkeysEnabled;
  hotkeySettings.render(draft.hotkeys);
  packHotkeySettings.render(draft.packOpeningHotkeys);
  tooltipHotkeySettings.render(draft.hoverTooltipHotkeys);
  for (const panel of hotkeyPanels) renderGroupState(panel);
}
function pinned() {
  return selected ? (draft.pinnedAlbums[selected.account.key] ?? []) : [];
}
function setPins(ids: string[]) {
  if (selected) {
    const key = selected.account.key;
    draft.pinnedAlbums = { ...draft.pinnedAlbums, [key]: ids };
    for (const id of Object.keys(draft.pinnedAlbumHotkeys[key] ?? {}))
      if (!ids.includes(id)) setAlbumShortcut(draft, key, id, undefined);
  }
  renderAlbums();
}
function validateShortcuts(next: Settings) {
  return validateAlbumShortcuts(next, albums);
}
function renderAlbums() {
  const ids = pinned();
  catalog.replaceChildren();
  pins.replaceChildren();
  albumShortcutHint.textContent = "";
  if (!selected) {
    catalog.append(el("p", "empty", albumMessage || "Loading your albums…"));
    pins.append(el("p", "empty", "Your pinned albums will appear here."));
    return;
  }
  for (const album of albums.filter((a) =>
    a.name.toLocaleLowerCase().includes(filter.toLocaleLowerCase()),
  )) {
    const row = el("div", "album-row"),
      meta = el("div");
    meta.append(
      el("div", "album-name", album.name),
      el("div", "album-count", `${album.items.toLocaleString()} cards`),
    );
    const isPinned = ids.includes(album.id);
    const pin = button(
      "",
      () => setPins(isPinned ? ids.filter((id) => id !== album.id) : [...ids, album.id]),
      isPinned ? "icon-remove" : "small ghost icon-pin",
    );
    pin.append(isPinned ? headerIcon("unpin") : pinIcon());
    pin.title = `${isPinned ? "Unpin" : "Pin"} ${album.name}`;
    pin.setAttribute("aria-label", `${isPinned ? "Unpin" : "Pin"} ${album.name}`);
    row.append(meta, pin);
    catalog.append(row);
  }
  if (!catalog.children.length)
    catalog.append(
      el(
        "p",
        "empty",
        albums.length
          ? "No albums match your search."
          : "No albums are available for this account.",
      ),
    );
  const account = selected.account.key;
  ids.forEach((id, index) => {
    const album = albums.find((a) => a.id === id),
      row = el("div", "album-row pinned-album-row"),
      name = el("div", "album-name");
    name.append(
      el("span", "rank", String(index + 1).padStart(2, "0")),
      document.createTextNode(album?.name ?? "Unavailable album"),
    );
    const actions = el("div", "album-actions");
    actions.append(
      ...reorderButtons(ids, index, (next) => setPins(next), album?.name ?? "unavailable album"),
    );
    const remove = button("", () => setPins(ids.filter((x) => x !== id)), "icon-remove");
    remove.append(headerIcon("trash"));
    remove.setAttribute("aria-label", `Unpin ${album?.name ?? "unavailable album"}`);
    remove.title = remove.getAttribute("aria-label")!;
    actions.prepend(remove);
    row.append(
      name,
      actions,
      shortcutControls(
        id,
        album?.name ?? "unavailable album",
        draft.pinnedAlbumHotkeys[account]?.[id],
        (shortcut) => setAlbumShortcut(draft, account, id, shortcut),
        albumShortcutHint,
      ),
    );
    pins.append(row);
  });
  if (!ids.length) pins.append(el("p", "empty", "Pin an album on the left to add a shortcut."));
}
async function discoverAlbums() {
  const n = ++sequence;
  selected = undefined;
  albums = [];
  albumMessage = "Loading your albums…";
  renderAlbums();
  try {
    const linked = await request<ConnectionStatus>({ op: "servicesStatus" });
    if (n !== sequence) return;
    const account = linked.handle?.toLowerCase();
    if (!account || !linked.playerId || linked.blocked) {
      albumMessage = linked.blocked
        ? "Restore access under Connected Account to see your albums."
        : "Link your Kosmora account under Connected Account to see your albums.";
    } else {
      const sessions = await request<Session[]>({ op: "sessions", accountKey: account });
      if (n !== sequence) return;
      const session = sessions.find((s) => s.account.key === account);
      if (session) {
        const list = await request<Album[]>({
          op: "albums",
          tabId: session.tabId,
          accountKey: account,
        });
        if (n !== sequence) return;
        selected = session;
        albums = list;
      } else {
        albumMessage = `Open Kosmora and sign in as ${linked.handle} to see your albums.`;
      }
    }
  } catch (error) {
    if (n !== sequence) return;
    albumMessage = messageOf(error);
  }
  renderAlbums();
}
async function persist(group: SettingsGroup, status: HTMLElement, save: HTMLButtonElement) {
  if (busy || !settingsReady || savingGroups.has(group.host) || groupDisabled(group.host)) return;
  const error = group.validate?.();
  if (error) {
    status.className = "status error";
    status.textContent = error;
    return;
  }
  busy = true;
  savingGroups.add(group.host);
  renderGroupState(group.host);
  backupSettings.refreshControls();
  save.disabled = true;
  const changedKeys =
    group.host === overlays ||
    group.host === fusion ||
    group.host === hotkeysPanel ||
    group.host === collectionPanel.host ||
    group.host === salesSettings.host
      ? group.keys.filter((key) => JSON.stringify(draft[key]) !== JSON.stringify(saved[key]))
      : group.keys;
  const values = Object.fromEntries(changedKeys.map((key) => [key, structuredClone(draft[key])]));
  const albumAccounts =
    group.host === albumSettings ? changedAlbumAccounts(saved, draft) : undefined;
  const viewAccount = group.host === collectionPanel.host ? collectionPanel.account : undefined;
  try {
    const next = await withSettingsLock(async () => {
      const next = await readSettings();
      if (viewAccount !== undefined) {
        const linked = await request<ConnectionStatus>({ op: "servicesStatus" });
        if (
          !viewAccount ||
          linked.blocked ||
          !linked.playerId ||
          linked.handle?.toLowerCase() !== viewAccount ||
          collectionPanel.account !== viewAccount
        )
          throw new Error(
            "The linked account changed. Review the current account’s settings and try again.",
          );
      }
      if (albumAccounts) {
        // Save the changed accounts' pins and bindings together while retaining other accounts.
        for (const key of ALBUM_ACCOUNT_SETTINGS) {
          const edited = values[key] as Record<string, unknown>;
          const merged: Record<string, unknown> = { ...next[key] };
          for (const account of albumAccounts) delete merged[account];
          values[key] = {
            ...merged,
            ...Object.fromEntries(
              albumAccounts
                .filter((account) => Object.hasOwn(edited, account))
                .map((account) => [account, edited[account]]),
            ),
          };
        }
      }
      if (viewAccount && values.collectionViews) {
        const base = accountViews(saved.collectionViews, viewAccount);
        const edited = accountViews(
          values.collectionViews as Settings["collectionViews"],
          viewAccount,
        );
        values.collectionViews = {
          ...next.collectionViews,
          [viewAccount]: mergeViews(base, edited, accountViews(next.collectionViews, viewAccount)),
        };
      }
      Object.assign(next, values);
      const conflict = group.validateSave?.(next);
      if (conflict) throw new Error(conflict);
      await saveSettings(next);
      return next;
    });
    for (const key of changedKeys) Object.assign(saved, { [key]: structuredClone(next[key]) });
    if (group.host === collectionPanel.host) {
      draft.collectionViews = structuredClone(next.collectionViews);
      collectionPanel.render();
    }
    if (group.host === overlays) placementEditor.reset();
    if (group.host === general) friendUiScale.render();
    if (group.host === hotkeysPanel) renderGroupState(packBehavior);
    if (albumAccounts) {
      for (const key of ALBUM_ACCOUNT_SETTINGS)
        Object.assign(draft, { [key]: structuredClone(next[key]) });
      renderAlbums();
    }
    status.className = "status success";
    status.textContent = "Saved. Changes apply to open Kosmora tabs.";
  } catch (error) {
    status.className = "status error";
    status.textContent = messageOf(error);
  } finally {
    busy = false;
    savingGroups.delete(group.host);
    renderGroupState(group.host);
    backupSettings.refreshControls();
  }
}
async function persistFeature(host: HTMLElement, key: FeatureKey, input: HTMLInputElement) {
  if (!settingsReady || savingGroups.has(host)) return;
  const value = input.checked;
  if (key === "packOpeningHotkeysEnabled" || key === "hotkeysEnabled")
    renderGroupState(packBehavior);
  const status = host.querySelector<HTMLElement>(
    ":scope > .savebar .status, :scope > [data-feature-status]",
  )!;
  savingGroups.add(host);
  renderGroupState(host);
  status.className = "status";
  status.textContent = "Saving…";
  backupSettings.refreshControls();
  try {
    await withSettingsLock(async () => {
      const next = await readSettings();
      next[key] = value;
      await saveSettings(next);
    });
    saved[key] = value;
    status.className = "status success";
    status.textContent = "Saved. Changes apply to open Kosmora tabs.";
  } catch (error) {
    draft[key] = saved[key];
    input.checked = saved[key];
    status.className = "status error";
    status.textContent = `Could not save the feature switch: ${messageOf(error)}`;
  } finally {
    savingGroups.delete(host);
    renderGroupState(host);
    if (key === "packOpeningHotkeysEnabled" || key === "hotkeysEnabled")
      renderGroupState(packBehavior);
    backupSettings.refreshControls();
  }
}
void readSettings()
  .then((s) => {
    saved = s;
    draft = structuredClone(s);
    planner.setAccount(collectionPanel.account, draft.focusAccounts?.[collectionPanel.account]);
    settingsReady = true;
    renderSettings();
    renderAlbums();
    settingsReady = true;
    backupSettings.refreshControls();
    const visible = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        visible.disconnect();
        void discoverAlbums();
      }
    });
    visible.observe(albumSettings);
    document.addEventListener("visibilitychange", () => {
      if (sequence && !document.hidden) void discoverAlbums();
    });
  })
  .catch((error) => {
    settingsReady = true;
    backupSettings.refreshControls();
    app.append(note(`Could not load settings: ${messageOf(error)}`, true));
  });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[SERVICES_STATE_KEY] && sequence) void discoverAlbums();
  if (area !== "local" || !changes[SETTINGS_KEY]) return;
  const next = parseSettings(changes[SETTINGS_KEY].newValue);
  latestStoredSettings = next;
  for (const key of [
    "showCustomHighlights",
    ...highlightControls.flatMap((control) => [control.enabledKey, control.policyKey]),
  ] as const) {
    if (draft[key] === saved[key]) Object.assign(draft, { [key]: next[key] });
    Object.assign(saved, { [key]: next[key] });
  }
  renderHighlightControls();
  if (
    JSON.stringify(next.highlightPolicies) !== JSON.stringify(saved.highlightPolicies) ||
    JSON.stringify(next.salesPricingPolicies) !== JSON.stringify(saved.salesPricingPolicies) ||
    JSON.stringify(next.salesPricingFunctions) !== JSON.stringify(saved.salesPricingFunctions)
  )
    syncPricingPolicies(next);
  for (const key of viewKeys) {
    if (draft[key] === saved[key]) draft[key] = next[key];
    saved[key] = next[key];
  }
  for (const key of new Set([
    ...Object.keys(saved.collectionViews),
    ...Object.keys(next.collectionViews),
  ])) {
    if (
      !sameView(accountViews(saved.collectionViews, key), accountViews(draft.collectionViews, key))
    )
      continue;
    if (Object.hasOwn(next.collectionViews, key)) {
      saved.collectionViews = {
        ...saved.collectionViews,
        [key]: structuredClone(next.collectionViews[key]),
      };
      draft.collectionViews = {
        ...draft.collectionViews,
        [key]: structuredClone(next.collectionViews[key]),
      };
    } else {
      delete saved.collectionViews[key];
      delete draft.collectionViews[key];
    }
  }
  collectionPanel.render();
  for (const [host, { key, input }] of featureGroups) {
    if (draft[key] === saved[key]) draft[key] = next[key];
    saved[key] = next[key];
    input.checked = draft[key];
    renderGroupState(host);
  }
  renderGroupState(packBehavior);
  for (const [key, render] of [
    ["hotkeys", () => hotkeySettings.render(draft.hotkeys)],
    ["packOpeningHotkeys", () => packHotkeySettings.render(draft.packOpeningHotkeys)],
    ["hoverTooltipHotkeys", () => tooltipHotkeySettings.render(draft.hoverTooltipHotkeys)],
  ] as const) {
    const unchanged = JSON.stringify(draft[key]) === JSON.stringify(saved[key]);
    if (unchanged && JSON.stringify(saved[key]) !== JSON.stringify(next[key])) {
      Object.assign(draft, { [key]: structuredClone(next[key]) });
      render();
    }
    Object.assign(saved, { [key]: structuredClone(next[key]) });
  }
  for (const [key, input] of [
    ["anyKeyDismissesFoundPack", anyKeyDismissesFoundPack],
    ["autoSkipOpening", autoSkipOpening],
    ["autoDismissFoundPack", autoDismissFoundPack],
    ["showRemainingPackCount", showRemainingPackCount],
    ["showPriceWarning", showPriceWarning],
    ["showAuctionBidCounts", showAuctionBidCounts],
    ...warningControls.map((control) => [control.enabledKey, control.warning] as const),
    ...omitMythicControls,
    ["fusionReviewOverlayButton", reviewControls.button],
    ["fusionReviewOverlayButtonDisableWhenPoppedOut", reviewButtonPopout],
    ["fusionReviewOutsideClickOnly", reviewControls.outside],
    ["fusionReviewOutsideClickOnlyDisableWhenPoppedOut", reviewOutsidePopout],
  ] as const) {
    if (draft[key] === saved[key]) {
      draft[key] = next[key];
      input.checked = next[key];
    }
    saved[key] = next[key];
  }
  reviewButtonPopout.disabled = !reviewControls.button.checked;
  reviewOutsidePopout.disabled = !reviewControls.outside.checked;
  warningLocations.disabled = !draft.showPriceWarning;
  for (const { threshold, thresholdKey, enabledKey, details } of warningControls) {
    if (draft[thresholdKey] === saved[thresholdKey]) {
      draft[thresholdKey] = next[thresholdKey];
      threshold.value = String(next[thresholdKey]);
    }
    saved[thresholdKey] = next[thresholdKey];
    details.disabled = !draft[enabledKey];
  }
  const scaleKeys = [
    "tooltipUiScale",
    "lockTooltipToBrowserZoom",
    "lockFriendTooltipToBrowserZoom",
  ] as const;
  if (scaleKeys.some((key) => saved[key] !== next[key])) {
    for (const key of scaleKeys) {
      if (draft[key] === saved[key]) Object.assign(draft, { [key]: next[key] });
      Object.assign(saved, { [key]: next[key] });
    }
    uiScale.render();
    friendUiScale.render();
  }
  statSettings.render(draft.stats);
  for (const { field, input } of popupInputs) {
    if (field !== "popupWidth" && field !== "popupHeight") continue;
    if (draft[field] === saved[field]) {
      draft[field] = next[field];
      input.value = String(next[field]);
    }
    saved[field] = next[field];
  }
  for (const { field, input } of friendTooltipSettings.inputs) {
    if (field !== "friendTooltipWidth" && field !== "friendTooltipHeight") continue;
    if (draft[field] === saved[field]) {
      draft[field] = next[field];
      input.value = String(next[field]);
    }
    saved[field] = next[field];
  }
  for (const { enabledKey, pinnedKey } of reminderControls) {
    for (const key of [enabledKey, pinnedKey]) {
      if (draft[key] === saved[key]) draft[key] = next[key];
      saved[key] = next[key];
    }
  }
  for (const { field, input } of tradeSettings.inputs) {
    if (draft[field] === saved[field]) {
      draft[field] = next[field];
      input.checked = next[field];
    }
    saved[field] = next[field];
  }
  for (const { field, input } of tradeSettings.numberInputs) {
    if (draft[field] === saved[field]) {
      draft[field] = next[field];
      input.value = String(next[field]);
    }
    saved[field] = next[field];
  }
  renderReminderSettings();
  tradeSettings.render(draft);
  renderGroupState(tradeSettings.host);
  saved.friendTooltipPosition = next.friendTooltipPosition;
  draft.friendTooltipPosition = next.friendTooltipPosition;
  saved.popupPosition = next.popupPosition;
  draft.popupPosition = next.popupPosition;
  for (const key of ["useFamilyBlacklist", "familyBlacklist"] as const) {
    if (JSON.stringify(draft[key]) === JSON.stringify(saved[key]))
      Object.assign(draft, { [key]: structuredClone(next[key]) });
    Object.assign(saved, { [key]: structuredClone(next[key]) });
  }
  familyBlacklistSettings.render(
    FAMILY_IMPACT_AVAILABLE ? draft : { ...draft, familyImpactOverlaysEnabled: false },
  );
  backupSettings.refreshControls();
});
