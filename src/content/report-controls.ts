import { el, button } from "./ui";
import type { MarketDay } from "../shared/seller-market";
export const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 6 });
export function delta(n: number, unit = "") {
  return el(
    "span",
    n > 0 ? "gain" : n < 0 ? "loss" : "flat",
    (n > 0 ? "+" : n < 0 ? "−" : "") + fmt(Math.abs(n)) + unit,
  );
}
export const price = (n: number | null) => (n === null ? "—" : fmt(n));
export const rounded = (n: number) => fmt(Math.round(n * 100) / 100);
export const strip = (...items: (HTMLElement | string)[]) => {
  const row = el("div", "line");
  row.append(...items.map((v) => (typeof v === "string" ? el("span", "", v) : v)));
  return row;
};
export function box(label: string, caption = "") {
  const section = el("section", "box");
  section.append(el("h3", "", label));
  if (caption) section.append(el("small", "", caption));
  return section;
}
export function chart(
  history: MarketDay[],
  values: (number | undefined)[],
  label: string,
  selection?: { selected: string; choose: (day: string) => void },
) {
  const graph = el("div", "chart");
  const max = Math.max(1, ...values.map((n) => n ?? 0));
  const readout = el("small", "readout");
  function description(i: number) {
    const v = values[i];
    return history[i].day + " · " + (v === undefined ? "No data" : fmt(v) + " " + label);
  }
  function show(i: number) {
    readout.textContent = description(i);
  }
  const current = selection
    ? history.findIndex((d) => d.day === selection.selected)
    : history.length - 1;
  if (selection) {
    graph.onmouseleave = () => show(current);
    graph.addEventListener("focusout", () => show(current));
  }
  values.forEach((n, i) => {
    const column = button(
      "",
      () => {
        show(i);
        if (n !== undefined) selection?.choose(history[i].day);
      },
      "column",
    );
    if (i === current) column.classList.add("current");
    if (selection) {
      if (i === current) column.setAttribute("aria-current", "date");
      if (n === undefined) {
        column.setAttribute("aria-disabled", "true");
        column.tabIndex = -1;
      } else column.title = "View report for " + history[i].day;
    }
    column.setAttribute("aria-label", description(i));
    column.onfocus = column.onmouseenter = () => show(i);
    const bar = el("span", n === undefined ? "gap" : "bar");
    bar.style.height = n === undefined ? "100%" : Math.max(1, (n / max) * 100) + "%";
    column.append(bar);
    graph.append(column);
  });
  const wrap = el("div", "trend");
  show(current);
  wrap.append(
    graph,
    strip(
      el("small", "", history[0].day.slice(5)),
      readout,
      el("small", "", history.at(-1)!.day.slice(5)),
    ),
  );
  return wrap;
}
export function item(
  label: string,
  value: string | HTMLElement,
  left: string,
  right: string | HTMLElement,
  expand: () => HTMLElement,
) {
  const details = el("details"),
    title = el("summary");
  const amount = el("strong"),
    note = el("small");
  amount.append(value);
  note.append(right);
  title.append(strip(el("b", "", label), amount), strip(el("small", "", left), note));
  details.append(title);
  details.ontoggle = () => {
    if (details.open && details.childElementCount === 1) details.append(expand());
  };
  return details;
}
export function picker(
  label: string,
  choices: Record<string, string>,
  value: string,
  onchange: (v: string) => void,
) {
  const select = el("select");
  select.setAttribute("aria-label", label);
  for (const [v, name] of Object.entries(choices)) select.add(new Option(name, v));
  select.value = value;
  select.onchange = () => onchange(select.value);
  return select;
}
