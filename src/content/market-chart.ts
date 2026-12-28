import { MARKET_VARIANTS, MARKET_LABEL, type MarketVariant } from "../shared/types";
import type { DailySalePrice } from "../shared/market-summary";
export const COLORS: Record<MarketVariant, string> = {
  plain: "#edcb82",
  veil: "#76dfcc",
  fullart: "#c3a0ff",
  numberOne: "#ff869f",
};
export function marketChart(
  days: DailySalePrice[],
  selectedDay: string | undefined,
  selectDay: (key: string, target: "row") => void,
) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 400 130");
  svg.classList.add("chart");
  svg.setAttribute("role", "group");
  svg.setAttribute(
    "aria-label",
    "Daily median sale prices by variant. Select a point to see its history row.",
  );
  // Use seven decimal places to retain half-micro medians.
  const median = (day: DailySalePrice) => {
    const [whole, fraction = ""] = day.median.replaceAll(",", "").split(".");
    return BigInt(whole + fraction.padEnd(7, "0"));
  };
  const values = days.map(median);
  const low = values.reduce((a, b) => (a < b ? a : b));
  const high = values.reduce((a, b) => (a > b ? a : b));
  const range = high - low || 1n;
  const span = 29 * 86_400_000;
  const start = Date.parse(new Date().toISOString().slice(0, 10)) - span;
  for (const y of [20, 55, 90]) {
    const line = document.createElementNS(svg.namespaceURI, "line");
    for (const [k, v] of Object.entries({
      x1: 12,
      x2: 388,
      y1: y,
      y2: y,
      stroke: "#ffffff0c",
    }))
      line.setAttribute(k, String(v));
    svg.append(line);
  }
  for (const finish of MARKET_VARIANTS) {
    const points = days
      .filter((day) => day.finish === finish)
      .sort((a, b) => a.day.localeCompare(b.day))
      .map((day) => ({
        day,
        x: 12 + Math.max(0, Math.min(1, (Date.parse(day.day) - start) / span)) * 376,
        y: 90 - Number(((median(day) - low) * 70000n) / range) / 1000,
      }));
    if (!points.length) continue;
    const path = document.createElementNS(svg.namespaceURI, "polyline");
    path.setAttribute("points", points.map((p) => `${p.x},${p.y}`).join(" "));
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", COLORS[finish]);
    path.setAttribute("stroke-opacity", ".65");
    svg.append(path);
    for (const p of points) {
      const circle = document.createElementNS(svg.namespaceURI, "circle");
      circle.setAttribute("cx", String(p.x));
      circle.setAttribute("cy", String(p.y));
      circle.setAttribute("r", "5.5");
      circle.setAttribute("fill", COLORS[finish]);
      const title = document.createElementNS(svg.namespaceURI, "title");
      const { day, count, min, average, max } = p.day;
      const key = day + "/" + finish;
      const date = day.slice(8) + "/" + day.slice(5, 7);
      const label = [
        date,
        "Sales " + count,
        "Min $" + min,
        "Avg " + (average === undefined ? "—" : "$" + average),
        "Max $" + max,
        MARKET_LABEL[finish],
      ].join(" - ");
      title.textContent = label;
      circle.setAttribute("data-daily-point", key);
      circle.toggleAttribute("data-selected", key === selectedDay);
      circle.setAttribute("role", "button");
      circle.setAttribute("aria-pressed", String(key === selectedDay));
      circle.setAttribute("tabindex", "0");
      circle.setAttribute("aria-label", label);
      circle.addEventListener("click", () => selectDay(key, "row"));
      circle.addEventListener("keydown", (event: Event) => {
        const keyEvent = event as KeyboardEvent;
        if (keyEvent.key === "Enter" || keyEvent.key === " ") {
          keyEvent.preventDefault();
          selectDay(key, "row");
        }
      });
      circle.append(title);
      svg.append(circle);
    }
  }
  for (const [x, text] of [
    [12, "Last 30 days"],
    [340, "Today"],
  ] as const) {
    const t = document.createElementNS(svg.namespaceURI, "text");
    t.setAttribute("x", String(x));
    t.setAttribute("y", "118");
    t.setAttribute("fill", "#aa98bd");
    t.setAttribute("font-size", "10");
    t.textContent = text;
    svg.append(t);
  }
  return svg;
}
