import { validHexColor } from "../shared/highlight-colors";
import { selectedHighlightPolicy } from "../shared/pricing-policies";
import { highlightCatalog, preparePolicy } from "../shared/pricing-evaluator";
import type { Settings } from "../shared/types";

type Location = {
  [K in keyof Settings]: K extends `${infer Name}ShowHighlights` ? Name : never;
}[keyof Settings] &
  string;
export type Highlight = ReturnType<typeof preparePolicy>;

export class HighlightPolicies extends Map<Location, Highlight> {
  private revision = "";
  configure(settings: Settings | undefined, locations: Location[]) {
    const selected = locations.flatMap((key) => {
      if (
        !settings?.cardOverlaysEnabled ||
        !settings.showCustomHighlights ||
        !settings[`${key}ShowHighlights`]
      )
        return [];
      const policy = selectedHighlightPolicy(
        settings.highlightPolicies,
        settings[`${key}HighlightPolicy`],
      );
      return policy ? [[key, policy] as const] : [];
    });
    const revision =
      selected.length && settings
        ? JSON.stringify([
            selected,
            settings.salesPricingFunctions,
            settings.salesDiscountThreshold,
            settings.salesDiscountMode,
            settings.salesDiscountAmount,
            settings.disableCardOverlaysOnFullArts,
          ])
        : "";
    if (revision === this.revision) return false;
    this.revision = revision;
    this.clear();
    for (const [key, policy] of selected) {
      try {
        this.set(key, preparePolicy(policy, settings!.salesPricingFunctions, highlightCatalog));
      } catch {
        // Invalid stored functions leave the regular price warning available.
      }
    }
    return true;
  }
}

// Select the frame and caption from the card so DOM replacements inherit the
// current color. One stylesheet is shared by all visible cards of each color.
export const customGlow = "data-kosmore-custom-highlight";
const colors = new Map<string, { style: HTMLStyleElement; users: number }>();

export function setCustomGlow(root: HTMLElement, next?: string) {
  if (next && !validHexColor(next)) next = undefined;
  const previous = root.getAttribute(customGlow);
  if ((previous ?? undefined) === next) return;
  const old = previous && colors.get(previous);
  if (old && --old.users === 0) {
    old.style.remove();
    colors.delete(previous!);
  }
  if (!next) {
    root.removeAttribute(customGlow);
    return;
  }
  let color = colors.get(next);
  if (!color) {
    const style = document.createElement("style");
    const card = "[" + customGlow + '="' + next + '"]';
    const frame = ".ko-new-box.ko-new-on:not(.ko-new-star):has(" + card + ")";
    style.textContent =
      card +
      ", " +
      frame +
      "::after, " +
      frame +
      " + .ko-new-caption { " +
      "--kosmore-glow: " +
      next +
      "; --kosmore-near: color-mix(in srgb," +
      next +
      " 70%,transparent);" +
      "--kosmore-far: color-mix(in srgb," +
      next +
      " 40%,transparent);" +
      "--kosmore-inner: color-mix(in srgb," +
      next +
      " 30%,transparent); }";
    document.head.append(style);
    color = { style, users: 0 };
    colors.set(next, color);
  }
  color.users++;
  root.setAttribute(customGlow, next);
}
