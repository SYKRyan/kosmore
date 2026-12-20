import { button, el } from "./ui";
import css from "./extension-menu.css?inline";

export const mobileWidth = "(width < 1024px)";
export interface ExtensionItem {
  label: string;
  enabled: () => boolean;
  open: () => void;
}

export const kosmoreIcon = () => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 26 26");
  svg.setAttribute("width", "20");
  svg.setAttribute("height", "20");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.65");
  path.setAttribute("stroke-linejoin", "round");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute(
    "d",
    "M3 14.5 1.2 6.7Q.8 4.6 2.9 4L13.4 1.25Q15.5 .7 16 2.6 " +
      "M9.5 5.4H22Q25 5.4 24.7 8.4L23.2 22Q22.9 24.8 20.2 24.8H7.6Q4.6 24.8 4.9 21.8L6.4 8.2Q6.7 5.4 9.5 5.4Z " +
      "M9.8 11V19.3 M14.2 11 9.8 15.15 14.2 19.3 M16.6 15H21 M18.8 12.8V17.2",
  );
  svg.append(path);
  return svg;
};

// Keep settings outside the feature list so new entries always go above it.
export function mobileMenu(
  root: ShadowRoot,
  items: ExtensionItem[],
  settings: HTMLButtonElement,
  release: HTMLAnchorElement,
) {
  const trigger = el("button", "km-trigger");
  trigger.type = "button";
  trigger.append(kosmoreIcon());
  trigger.ariaLabel = "KosMore menu";
  trigger.title = "KosMore menu";
  trigger.setAttribute("aria-haspopup", "dialog");
  const menu = el("div", "km-menu");
  menu.popover = "auto";
  menu.setAttribute("role", "dialog");
  menu.ariaLabel = "KosMore menu";
  trigger.popoverTargetElement = menu;
  const header = el("div", "km-title", "KosMore");
  const footer = el("footer");
  const gear = el("span", "", "⚙");
  gear.ariaHidden = "true";
  settings.className = "km-settings";
  settings.replaceChildren(gear, "KosMore Settings");
  settings.addEventListener("click", () => menu.hidePopover());
  release.append("View update");
  release.addEventListener("click", () => menu.hidePopover());
  footer.append(settings);
  const entries = items.map((item) => {
    const entry = button("", () => {
      menu.hidePopover();
      if (!item.enabled()) return;
      const sheet = root.host
        .closest(".nv-more, .more-grid")
        ?.closest<HTMLDialogElement>("dialog[open]");
      if (!sheet) return item.open();

      // More handles cancel itself. Wait for it to release the page before opening a panel.
      sheet.addEventListener(
        "close",
        () => {
          if (item.enabled()) item.open();
        },
        { once: true },
      );
      if (typeof sheet.requestClose === "function") sheet.requestClose();
      else sheet.close();
    });
    entry.append(kosmoreIcon(), el("span", "", item.label));
    return { item, entry };
  });
  menu.append(header, ...entries.map((e) => e.entry), release, footer);
  const refresh = () => {
    for (const { item, entry } of entries) entry.hidden = !item.enabled();
  };
  const position = () => {
    const rect = trigger.getBoundingClientRect();
    const gap = 8,
      w = menu.offsetWidth,
      h = menu.offsetHeight;
    menu.style.left = Math.max(gap, Math.min(innerWidth - w - gap, rect.right - w)) + "px";
    const y = rect.bottom + h + gap * 2 <= innerHeight ? rect.bottom + gap : rect.top - h - gap;
    menu.style.top = Math.max(gap, Math.min(innerHeight - h - gap, y)) + "px";
  };
  menu.addEventListener("beforetoggle", (event) => {
    if (event.newState === "open") refresh();
  });
  menu.addEventListener("toggle", (event) => {
    if (event.newState === "open") position();
  });
  trigger.addEventListener("click", () => requestAnimationFrame(position));
  root.append(el("style", "", css), trigger, menu);
  return { trigger, refresh };
}
