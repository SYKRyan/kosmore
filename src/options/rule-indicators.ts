import { materialIcon } from "../content/material-icon";
import type { PricingRule } from "../shared/pricing-policies";

export function appendStopProcessingIcon(row: HTMLElement, rule: PricingRule) {
  if (!rule.stopProcessing) return;
  const icon = materialIcon("stop_circle");
  icon.title = "Stop Processing";
  icon.removeAttribute("aria-hidden");
  icon.setAttribute("role", "img");
  icon.setAttribute("aria-label", icon.title);
  row.append(icon);
}
