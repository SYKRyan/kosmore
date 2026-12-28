import {
  badges,
  corners,
  positions,
  values,
  effectiveLayout,
  layout,
  placement,
  placementKeys,
  type Badge,
  type Corner,
  type Placement,
} from "../shared/card-layout";
import type { ViewOverlaySettings } from "../shared/collection-overlay-settings";
import { button, el, settingInput } from "./ui";
import { auctionIcon, cardIcon, headerIcon } from "./icons";

import style from "./layout-editor.css?inline";
import illustration from "./northern-lights.svg?inline";

const presets = {
  Classic: layout(["forSale"], ["lastSale", "lowestListed"], [], ["quest", "friends"]),
  Seller: layout(["forSale"], ["lowestListed", "bidCount"], ["lastSale"], ["median"]),
  Collector: layout(["quest"], ["friends"], ["forSale"], ["lastSale"]),
  Minimal: layout([], ["auctionIcon"], [], ["historyIcon"]),
};

function badgeIcon(kind: Badge) {
  if (kind === "lowestListed" || kind === "auctionIcon") return auctionIcon();
  if (kind === "bidCount") return auctionIcon(2);
  return cardIcon(
    (
      {
        forSale: "card",
        lastSale: "sale",
        median: "median",
        historyIcon: "sale",
        quest: "quest",
        friends: "friend",
      } as const
    )[kind],
  );
}
function sampleBadge(kind: Badge, attachedBids: boolean) {
  const example: Record<Badge, string> = {
    forSale: "For Sale",
    lowestListed: "$14",
    lastSale: "$18",
    median: "$16",
    bidCount: "2 bids",
    quest: "Quest",
    friends: "",
    historyIcon: "",
    auctionIcon: "",
  };
  const chip = el("span", "km-chip", example[kind]);
  chip.dataset.kind = kind;
  chip.title = values[kind];
  if (kind === "lowestListed" || kind === "auctionIcon")
    chip.prepend(auctionIcon(attachedBids ? 2 : undefined));
  else if (kind !== "forSale" && kind !== "bidCount") chip.prepend(badgeIcon(kind));
  return chip;
}

function iconButton(label: string, icon: "up" | "down", act: () => void) {
  const control = button("", act);
  control.title = label;
  control.setAttribute("aria-label", label);
  const svg = cardIcon("check", 16);
  svg.querySelector("path")!.setAttribute("d", icon === "up" ? "M5 15l7-7 7 7" : "M5 9l7 7 7-7");
  control.append(svg);
  return control;
}

export function layoutEditor(
  get: () => ViewOverlaySettings,
  saved: () => ViewOverlaySettings,
  notify: () => void,
  autoSave = false,
) {
  const host = el("div", "km-layout");
  host.setAttribute("aria-label", "Card layout overlays corners presets");
  const previewName = el("strong", "", "Shux");
  function setPreviewName(handle?: string) {
    previewName.textContent = handle?.trim() || "Shux";
  }
  let selected: Corner = "topLeft",
    compare = false;
  const history: Placement[] = [];
  const restore = (p: Placement) => {
    const s = get();
    for (const k of placementKeys) delete s[k];
    Object.assign(s, placement(p));
  };
  function change(action: (s: ViewOverlaySettings) => void) {
    history.push(placement(get()));
    action(get());
    compare = false;
    render();
    notify();
  }
  function move(b: Badge, c?: Corner, index?: number) {
    if (c && index !== undefined && effectiveLayout(get()).corners[c][index] === b) return;
    change((s) => {
      const l = structuredClone(effectiveLayout(s));
      for (const k of positions) l.corners[k] = l.corners[k].filter((v) => v !== b);
      if (c) {
        selected = c;
        const items = l.corners[c];
        items.splice(index ?? items.length, 0, b);
      }
      s.overlayLayout = l;
    });
  }
  function render(reset = false) {
    if (reset) {
      history.length = 0;
      compare = false;
    }
    const active = (host.getRootNode() as Document | ShadowRoot).activeElement;
    const focused = host.contains(active)
      ? (active?.getAttribute("aria-label") ?? active?.textContent)
      : null;
    const focusedToggle =
      active instanceof HTMLInputElement && host.contains(active)
        ? active.closest("label")?.textContent
        : null;
    const s = get(),
      view = compare ? saved() : s,
      l = effectiveLayout(view);
    const tools = el("div", "km-tools"),
      paper = el("div", "km-paper"),
      choices = el("div"),
      cols = el("div", "km-columns");
    tools.append(
      el("strong", "", "Card layout"),
      ...(autoSave
        ? []
        : [
            button(compare ? "Show draft" : "Compare saved", () => {
              compare = !compare;
              render();
            }),
          ]),
    );
    const undo = button("Undo", () => {
      restore(history.pop()!);
      render();
      notify();
    });
    undo.disabled = !history.length || compare;
    tools.append(undo);
    if (!autoSave)
      tools.append(
        button("Discard draft", () => {
          restore(saved());
          render(true);
          notify();
        }),
      );
    const stage = el("div", "km-stage");
    const art = el("div", "km-art");
    art.style.backgroundImage = "url(" + JSON.stringify(illustration) + ")";
    const face = el("div", "km-face");
    face.append(previewName, el("small", "", "Rare  ·  No. 42069"));
    if (Math.max(l.corners.bottomLeft.length, l.corners.bottomRight.length) > 2)
      face.classList.add("km-raised");
    art.append(face);
    art.setAttribute("aria-hidden", "true");
    paper.append(art);
    paper.setAttribute("role", "group");
    paper.setAttribute("aria-label", "Sample card. Select a corner");
    const hint = el(
      "div",
      "km-hint",
      compare
        ? "Showing your saved layout."
        : "Drag badges to any corner or reorder them. Tap a corner, then a badge to add or remove it.",
    );
    const drop = el("div", "km-drop-remove", "Drop to remove");
    drop.prepend(headerIcon("trash"));
    hint.append(drop);
    stage.append(paper, hint);
    let dragging: Badge | undefined;
    let marker: HTMLElement | undefined;
    function clearMarker() {
      if (marker) delete marker.dataset.insert;
      marker = undefined;
    }
    function drag(node: HTMLElement, b: Badge) {
      node.draggable = true;
      node.ondragstart = (e) => {
        if (node.closest(":disabled") || !e.dataTransfer) {
          e.preventDefault();
          return;
        }
        e.dataTransfer.setData("application/x-kosmore-badge", b);
        e.dataTransfer.effectAllowed = "move";
        dragging = b;
        paper.dataset.dragging = "";
        if (positions.some((c) => l.corners[c].includes(b))) hint.dataset.dragging = "";
      };
      node.ondragend = () => {
        dragging = undefined;
        clearMarker();
        delete paper.dataset.dragging;
        delete hint.dataset.dragging;
        delete drop.dataset.over;
        for (const zone of host.querySelectorAll("[data-over]")) zone.removeAttribute("data-over");
      };
    }
    function acceptBadges(zone: HTMLElement, corner: Corner) {
      // Preview chips wrap left-to-right. The list always runs top-to-bottom.
      function insertion(e: DragEvent, badge: Badge) {
        clearMarker();
        const items = [...zone.querySelectorAll<HTMLElement>("[data-kind]")];
        const from = l.corners[corner].indexOf(badge);
        const boxes = items.map((item) => item.getBoundingClientRect());
        const target = boxes.findIndex(
          (r) => e.clientY < r.top || (e.clientY <= r.bottom && e.clientX <= r.right),
        );
        const i = target === -1 ? items.length - 1 : target;
        if (i < 0) return 0;
        const rect = boxes[i];
        const horizontal = boxes.some((other) => other !== rect && other.top === rect.top);
        const offset = horizontal
          ? e.clientX - rect.left - rect.width / 2
          : e.clientY - rect.top - rect.height / 2;
        // Dropping on the middle of a badge takes its current position in either direction.
        const after =
          target === -1 ||
          (e.clientY >= rect.top && (Math.abs(offset) <= 3 && from >= 0 ? from < i : offset > 0));
        const slot = i + Number(after);
        const index = slot - Number(from >= 0 && from < slot);
        if (index !== from) {
          marker = items[i];
          marker.dataset.insert = horizontal
            ? after
              ? "right"
              : "left"
            : after
              ? "bottom"
              : "top";
        }
        return index;
      }
      zone.ondragover = (e) => {
        if (!dragging || zone.matches(":disabled")) return;
        e.preventDefault();
        zone.dataset.over = "";
        insertion(e, dragging);
      };
      zone.ondragleave = (e) => {
        if (e.relatedTarget instanceof Node && zone.contains(e.relatedTarget)) return;
        delete zone.dataset.over;
        if (marker && zone.contains(marker)) clearMarker();
      };
      zone.ondrop = (e) => {
        if (!dragging || zone.matches(":disabled")) return;
        e.preventDefault();
        delete zone.dataset.over;
        const index = insertion(e, dragging);
        clearMarker();
        move(dragging, corner, index);
      };
    }
    drop.ondragover = (e) => {
      if (!dragging) return;
      e.preventDefault();
      drop.dataset.over = "";
    };
    drop.ondragleave = () => delete drop.dataset.over;
    drop.ondrop = (e) => {
      e.preventDefault();
      if (dragging) move(dragging);
    };
    const palette = el("div", "km-palette");
    const attachedBids =
      view.showAuctionBidCounts && !Object.values(l.corners).flat().includes("bidCount");
    for (const c of positions) {
      const cell = button("", () => {
        selected = c;
        render();
      });
      cell.className = "km-corner";
      cell.dataset.corner = c;
      cell.title = corners[c];
      cell.setAttribute("aria-pressed", String(c === selected));
      cell.setAttribute(
        "aria-label",
        corners[c] + ": " + (l.corners[c].map((b) => values[b]).join(", ") || "Empty"),
      );
      if (!compare) acceptBadges(cell, c);
      for (const b of l.corners[c]) {
        const chip = sampleBadge(b, attachedBids);
        if (!compare) drag(chip, b);
        cell.append(chip);
      }
      paper.append(cell);
    }
    for (const b of badges) {
      const here = l.corners[selected].includes(b);
      const toggle = button(values[b], () => move(b, here ? undefined : selected));
      toggle.setAttribute("aria-pressed", String(here));
      toggle.disabled = compare;
      toggle.prepend(badgeIcon(b));
      if (!compare) {
        if (here) {
          toggle.title = "Remove " + values[b] + " from the card";
          toggle.setAttribute("aria-description", toggle.title);
          toggle.append(headerIcon("close"));
        }
        drag(toggle, b);
      }
      palette.append(toggle);
    }
    const actions = el("div", "km-presets");
    const original = button("Original", () =>
      change((s) => {
        delete s.overlayLayout;
      }),
    );
    original.title = "Restore original layout";
    original.setAttribute("aria-pressed", String(!s.overlayLayout));
    actions.append(original);
    for (const [name, preset] of Object.entries(presets)) {
      const pick = button(name, () =>
        change((s) => {
          s.overlayLayout = structuredClone(preset);
        }),
      );
      pick.setAttribute(
        "aria-pressed",
        String(JSON.stringify(s.overlayLayout) === JSON.stringify(preset)),
      );
      actions.append(pick);
    }
    if (!compare) choices.append(el("strong", "", "Preset"), actions);
    const heading = el("div", "km-heading");
    heading.append(
      el("strong", "", compare ? "Saved layout" : "Badges for " + corners[selected].toLowerCase()),
    );
    choices.append(heading, palette);
    const ordered = l.corners[selected];
    const order = el("div", "km-heading");
    order.append(
      el(
        "strong",
        "",
        corners[selected] + " · " + ordered.length + (ordered.length === 1 ? " badge" : " badges"),
      ),
    );
    choices.append(order);
    if (!ordered.length) choices.append(el("span", "km-hint", "This corner is empty."));
    if (!compare && ordered.length)
      order.append(
        button("Clear corner", () =>
          change((s) => {
            s.overlayLayout = structuredClone(l);
            s.overlayLayout.corners[selected] = [];
          }),
        ),
      );
    const list = el("div", "km-order");
    if (!compare) acceptBadges(list, selected);
    ordered.forEach((b, i) => {
      const row = el("div", "km-item");
      row.append(el("span", "", values[b]));
      if (!compare) {
        row.dataset.kind = b;
        drag(row, b);
        const grip = el("i", "km-grip");
        grip.setAttribute("aria-hidden", "true");
        row.prepend(grip);
        const shift = (step: number) => move(b, selected, i + step);
        const up = iconButton("Move " + values[b] + " earlier", "up", () => shift(-1));
        const down = iconButton("Move " + values[b] + " later", "down", () => shift(1));
        up.disabled = i === 0;
        down.disabled = i === ordered.length - 1;
        if (ordered.length > 1) row.append(up, down);
        const remove = button("Remove", () => move(b), "km-remove");
        remove.setAttribute("aria-label", "Remove " + values[b]);
        remove.prepend(headerIcon("trash", 14));
        row.append(remove);
      }
      list.append(row);
    });
    choices.append(list);
    cols.append(stage, choices);
    const options = el("div", "km-options"),
      seller = el("div", "km-seller");
    const toggle = (
      parent: HTMLElement,
      name: string,
      checked: boolean,
      update: (s: ViewOverlaySettings, on: boolean) => void,
      disabled = false,
    ) => {
      const row = el("label"),
        input = settingInput(parent === options ? "switch" : "checkbox");
      input.checked = checked;
      input.disabled = disabled || compare;
      input.onchange = () => change((s) => update(s, input.checked));
      row.append(input, el("span", "", name));
      parent.append(row);
    };
    const menu = view.overlayClickMode === "contextual",
      canSell = menu && Object.values(l.corners).flat().includes("forSale");
    toggle(options, "Menu + card back", menu, (s, on) => {
      s.overlayClickMode = on ? "contextual" : "direct";
      if (!on) {
        s.allowOverlayCancel = false;
        s.allowOverlayCancelAndRelist = false;
      }
    });
    toggle(
      seller,
      "Cancel auction",
      !!view.allowOverlayCancel,
      (s, on) => (s.allowOverlayCancel = on),
      !canSell,
    );
    toggle(
      seller,
      "Cancel & relist",
      !!view.allowOverlayCancelAndRelist,
      (s, on) => (s.allowOverlayCancelAndRelist = on),
      !canSell,
    );
    options.append(
      el(
        "small",
        "km-hint",
        canSell
          ? "Confirm each cancellation. Relist here with your enabled Sales Overlay tools."
          : menu
            ? "Place For Sale on the card to enable seller actions."
            : "Select a badge to flip the card over and see its menu and details.",
      ),
    );
    options.append(seller);
    host.replaceChildren(el("style", "", style), tools, cols, options);
    if (focusedToggle)
      [...options.querySelectorAll("label")]
        .find((n) => n.textContent === focusedToggle)
        ?.querySelector("input")
        ?.focus({ preventScroll: true });
    if (focused)
      [...host.querySelectorAll("button")]
        .find((n) => (n.getAttribute("aria-label") ?? n.textContent) === focused)
        ?.focus({ preventScroll: true });
  }
  return { host, render, setPreviewName, reset: () => render(true) };
}
