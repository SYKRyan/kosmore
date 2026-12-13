import { validHexColor } from "../shared/highlight-colors";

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
