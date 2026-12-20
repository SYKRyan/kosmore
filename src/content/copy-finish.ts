import { finishOf } from "../shared/sale-observations";
import type { Variant } from "../shared/types";
import { cardIcon } from "./icons";
import { el } from "./ui";

const finishes = {
  plain: { icon: "card", label: "Standard", color: "" },
  veil: { icon: "quest", label: "Shiny", color: "#42efdc" },
  fullart: { icon: "art", label: "Full Art", color: "var(--gold-2, #f1c66b)" },
  unknown: { icon: "unknown", label: "Unknown", color: "" },
} as const;

export function copyFinish(copy: { variant: Variant; finishKnown?: false }) {
  const finish = copy.finishKnown === false ? "unknown" : finishOf(copy.variant);
  const { icon, label, color } = finishes[finish];
  const mark = el("span", "copy-symbol");
  mark.title = finish === "unknown" ? "Unknown finish" : label;
  if (color) mark.style.color = color;
  mark.append(cardIcon(icon), el("span", "", label));
  return mark;
}
