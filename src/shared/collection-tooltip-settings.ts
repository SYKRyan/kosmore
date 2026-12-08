import type { Settings } from "./types";
import { CARD_TOOLTIP_MIN, parsePopupPosition } from "./popup-layout";

export const tooltipSwitches = {
  enabled: "Enable card hover tooltips",
  tooltipTakesFocus: "Tooltip takes focus",
  closeTooltipWhenAddedToAlbum: "Close Unpinned Tooltips When Added to Album",
  applyCloseBehaviorToPinnedTooltips: "Also Close Pinned Tooltips",
  lockTooltipToBrowserZoom: "Lock to browser zoom",
  useOverlayButtonInsteadOfHover: "Use Overlay Button Instead of Hover",
  outsideClickClosesTooltipOnly: "Outside Click Closes Tooltip Only",
  fullScreenCenteredOnOpen: "Full Screen & Centered on Open",
} as const;
export const tooltipNumbers = {
  tooltipUiScale: ["UI scale (%)", 20, 200],
  hoverDelayMs: ["Hover delay (ms)", 100, 2000],
  dismissDelayMs: ["Dismiss delay (ms)", 0, 30000],
  popupWidth: ["Tooltip width (px)", CARD_TOOLTIP_MIN.minWidth, 1200],
  popupHeight: ["Tooltip height (px)", CARD_TOOLTIP_MIN.minHeight, 1600],
} as const;
export type TooltipSwitch = keyof typeof tooltipSwitches;
export type TooltipNumber = keyof typeof tooltipNumbers;
export const tooltipSwitchKeys = Object.keys(
  tooltipSwitches,
) as TooltipSwitch[];
export const tooltipNumberKeys = Object.keys(tooltipNumbers) as TooltipNumber[];
export type ViewTooltipSettings = Pick<
  Settings,
  TooltipSwitch | TooltipNumber | "popupPosition"
>;
export interface ViewTooltipOverride {
  enabled: boolean;
  settings: ViewTooltipSettings;
}

export function snapshotTooltip(s: ViewTooltipSettings): ViewTooltipSettings {
  return {
    ...Object.fromEntries(
      [...tooltipSwitchKeys, ...tooltipNumberKeys].map((key) => [key, s[key]]),
    ),
    popupPosition: parsePopupPosition(s.popupPosition),
  } as ViewTooltipSettings;
}
export function readTooltipOverride(
  raw: unknown,
): ViewTooltipOverride | undefined {
  if (
    !raw ||
    typeof raw !== "object" ||
    !("enabled" in raw) ||
    typeof raw.enabled !== "boolean" ||
    !("settings" in raw)
  )
    return;
  const s = raw.settings as ViewTooltipSettings | null;
  if (!s || !tooltipSwitchKeys.every((key) => typeof s[key] === "boolean"))
    return;
  if (s.popupPosition !== null && !parsePopupPosition(s.popupPosition)) return;
  if (
    !tooltipNumberKeys.every((key) => {
      const [, min, max] = tooltipNumbers[key];
      return Number.isInteger(s[key]) && s[key] >= min && s[key] <= max;
    })
  )
    return;
  return { enabled: raw.enabled, settings: snapshotTooltip(s) };
}
