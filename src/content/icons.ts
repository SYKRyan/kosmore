/** Compact icons for the card tooltip's tabs and settings control. */
export function tooltipIcon(
  kind: "market" | "history" | "trade" | "notes" | "settings" | "zoom-in",
  size = 20,
): SVGSVGElement {
  if (kind === "trade") return cardIcon("friend", size);
  if (kind === "history") return cardIcon("history", size);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [key, value] of Object.entries({
    viewBox: "0 0 24 24",
    width: String(size),
    height: String(size),
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.7",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  }))
    svg.setAttribute(key, value);
  if (kind === "market") {
    const bars = document.createElementNS(svg.namespaceURI, "path");
    bars.setAttribute("d", "M3 10h3v9H3Z M8 6h3v8H8Z M13 2h3v13h-3Z");
    bars.setAttribute("fill", "currentColor");
    bars.setAttribute("fill-opacity", "0.55");
    bars.setAttribute("stroke", "none");
    svg.append(bars);
  }
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute(
    "d",
    {
      market: "m3 22 7-7 4 4 8-8 M17 11h5v5",
      "zoom-in": "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z M15 15l6 6 M7 10h6 M10 7v6",
      notes: "M14 3H5v18h14v-9 M8 8h3 M8 13h3 M8 17h7 m-2-8 7-7 2 2-7 7-3 1Z",
      settings:
        "M10.54 4.64 L10.05 2.19 L13.95 2.19 L13.46 4.64 L16.17 5.76 L17.56 3.69 L20.31 6.44 L18.24 7.83 L19.36 10.54 L21.81 10.05 L21.81 13.95 L19.36 13.46 L18.24 16.17 L20.31 17.56 L17.56 20.31 L16.17 18.24 L13.46 19.36 L13.95 21.81 L10.05 21.81 L10.54 19.36 L7.83 18.24 L6.44 20.31 L3.69 17.56 L5.76 16.17 L4.64 13.46 L2.19 13.95 L2.19 10.05 L4.64 10.54 L5.76 7.83 L3.69 6.44 L6.44 3.69 L7.83 5.76Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
    }[kind],
  );
  svg.append(path);
  return svg;
}

/** Compact outline icons for action buttons. */
export function headerIcon(
  kind: "refresh" | "close" | "trash" | "unpin" | "pop-out",
  size = 16,
): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [key, value] of Object.entries({
    viewBox: "0 0 24 24",
    width: String(size),
    height: String(size),
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.7",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  }))
    svg.setAttribute(key, value);
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute(
    "d",
    {
      refresh:
        "M3 12a9 9 0 0 1 15.36-6.36L21 8 M21 3v5h-5 M21 12a9 9 0 0 1-15.36 6.36L3 16 M3 21v-5h5",
      close: "M6 6l12 12 M18 6 6 18",
      "pop-out":
        "M14 3h7v7 M21 3l-10 10 M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5",
      unpin: "M12 10l3-3 1-4 5 5-4 1-2 2 M14 16l-2 2-6-6 2-2 M9 15l-6 6 M3 3l18 18",
      trash:
        "M3 6h18 M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2 M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14 M10 10v7 M14 10v7",
    }[kind],
  );
  svg.append(path);
  return svg;
}

export function cardIcon(
  kind:
    | "auction"
    | "verified"
    | "pack"
    | "chase"
    | "sale"
    | "median"
    | "history"
    | "friend"
    | "quest"
    | "trade"
    | "gift"
    | "lock"
    | "unknown"
    | "warning"
    | "card"
    | "details"
    | "forward"
    | "back"
    | "menu"
    | "market"
    | "cancel"
    | "art"
    | "check",
  size = 14,
): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [key, value] of Object.entries({
    viewBox: "0 0 24 24",
    width: String(size),
    height: String(size),
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.7",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  }))
    svg.setAttribute(key, value);
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute(
    "d",
    {
      auction: "M20 13 13 20a2 2 0 0 1-3 0l-8-8V3h9l9 8a2 2 0 0 1 0 2Z M7 7h.01",
      pack: "M5 2h14v20H5zM5 5h14M5 19h14M12 8q0 4-4 4 4 0 4 4 0-4 4-4-4 0-4-4Z",
      chase: "M21 12a9 9 0 1 1-9-9M16 12a4 4 0 1 1-4-4M12 12l6-6h4l-1-3-3-1v4",
      verified:
        "M23 12l-2.5 2.8.3 3.7-3.6.8-1.9 3.2-3.3-1.4-3.3 1.4-1.9-3.2-3.6-.8.3-3.7L1 12l2.5-2.8-.3-3.7 3.6-.8 1.9-3.2L12 2.9l3.3-1.4 1.9 3.2 3.6.8-.3 3.7Z",
      median:
        "M12 2v19 M7 21h10 M3 6h18 M1.5 15 5 6l3.5 9 M15.5 15 19 6l3.5 9 M1.5 15h7a4 4 0 0 1-7 0Z M15.5 15h7a4 4 0 0 1-7 0Z",
      sale: "m14 13-8.5 8.5a2.12 2.12 0 0 1-3-3L11 10 M16 16l6-6 M8 8l6-6 M9 7l8 8 M21 11l-8-8",
      history: "M3 11a9 9 0 1 1 2.7 7 M3 4v7h7 M12 7v5l3 2",
      quest: "m12 2 2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6Z",
      friend:
        "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M22 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
      trade: "M3 8h17m-4-4 4 4-4 4M21 16H4m4-4-4 4 4 4",
      gift: "M4 10h16v11H4zM3 7h18v3H3zM12 7v14M12 7H8.5A2.5 2.5 0 1 1 11 4.5zM12 7h3.5A2.5 2.5 0 1 0 13 4.5z",
      lock: "M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3",
      unknown: "M9 8a3 3 0 1 1 5 2c-1 1-2 1-2 4 M12 18h.01",
      warning: "M12 3 22 21H2L12 3Z M12 9v5 M12 17h.01",
      card: "M5 2h14v20H5z M8 16h8",
      details: "M4 3h16v18H4z M8 8h8 M8 12h8 M8 16h4",
      forward: "m9 6 6 6-6 6",
      back: "M20 12H4m7-7-7 7 7 7",
      menu: "M3 6h18M3 12h18M3 18h18",
      market:
        "M3 10l2-7h14l2 7a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0 M5 13v8h14v-8 M10 21v-5h4v5",
      cancel: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z M6 6l12 12",
      art: "M3 4h18v16H3z M3 16l5-5 4 4 3-4 6 7 M16 8h.01",
      check: "M3 12l6 6L21 6",
    }[kind],
  );
  svg.append(path);
  return svg;
}

export function auctionIcon(bids?: number) {
  if (!bids || bids < 1) return cardIcon("auction");
  const svg = cardIcon("verified", 16);
  svg.setAttribute("fill", "currentColor");
  svg.setAttribute("stroke-width", "0.8");
  const count = document.createElementNS("http://www.w3.org/2000/svg", "text");
  for (const [name, value] of Object.entries({
    x: "12",
    y: "12",
    "text-anchor": "middle",
    "dominant-baseline": "central",
    fill: "#64162a",
    stroke: "none",
    "font-family": "system-ui,sans-serif",
    "font-size": bids > 9 ? "11" : "14",
    "font-weight": "700",
  }))
    count.setAttribute(name, value);
  count.textContent = bids > 9 ? "9+" : String(bids);
  svg.append(count);
  return svg;
}

/** Small chevron indicating expandable content. */
export function disclosureIcon(size = 12): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [key, value] of Object.entries({
    viewBox: "0 0 24 24",
    width: String(size),
    height: String(size),
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.7",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  }))
    svg.setAttribute(key, value);
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", "m6 9 6 6 6-6");
  svg.append(path);
  return svg;
}

/** Shared pushpin used by tooltip controls. */
export function pinIcon(size = 16): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [key, value] of Object.entries({
    viewBox: "0 0 24 24",
    width: String(size),
    height: String(size),
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.7",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  }))
    svg.setAttribute(key, value);
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", "M16 3 21 8 17 9 14 12 14 16 12 18 6 12 8 10 12 10 15 7Z M9 15 3 21");
  svg.append(path);
  return svg;
}
