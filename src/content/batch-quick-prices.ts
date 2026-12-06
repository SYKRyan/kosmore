import type { Settings } from "../shared/types";
import { cardIcon } from "./icons";
import { loadingStar, loadingStarCss } from "./loading-star";
import { MARKET_BADGE_CSS } from "./signal-badges";
import { el } from "./ui";

export const SALE_BADGES = [
  ["sale", "Last Sale", "showSalesLastSale", "salesLastSaleSetsPrice", "salesLastSaleAdjustment"],
  ["sale", "Median", "showSalesMedian", "salesMedianSetsPrice", "salesMedianAdjustment"],
  ["auction", "Lowest Listed", "showSalesLowestListing", "salesLowestListingSetsPrice", "salesLowestListingAdjustment"],
  ["history", "My Last Listing", "showSalesMyLastListing", "salesMyLastListingSetsPrice", "salesMyLastListingAdjustment"],
] as const;
export type PriceSource = typeof SALE_BADGES[number][1] | "Discount";
export const ROW_PRICE_WARNINGS = '[data-kosmore-sales-warning="quick-prices"]';

function rowPriceWarningList() {
  const list = el("ul");
  list.dataset.kosmoreSalesWarning = "quick-prices";
  list.setAttribute("aria-label", "Unavailable quick prices");
  return list;
}

export function updateRowPriceWarning(row: HTMLElement, source: PriceSource, missing: boolean, message = `No ${source} available`) {
  const existing = row.querySelector<HTMLUListElement>(ROW_PRICE_WARNINGS);
  const line = existing?.querySelector(`[data-source="${source}"]`);
  if (missing && line) {
    const label = line.querySelector("span")!;
    if (label.textContent !== message) label.textContent = message;
  } else if (missing) {
    const close = row.querySelector(".bsell-head > .bsell-x");
    if (!close) return;
    const list = existing ?? rowPriceWarningList();
    const item = el("li");
    item.dataset.source = source;
    item.append(cardIcon("warning"), el("span", "", message));
    list.append(item);
    if (!existing) close.after(list);
    return list;
  }
  if (!missing && line) {
    line.remove();
    if (!existing!.childElementCount) {
      existing!.remove();
      return;
    }
  }
  return existing ?? undefined;
}

const STYLE = `
  :host{display:block;width:100%;min-width:0;margin-top:8px;font:13px/1.4 system-ui,sans-serif;color:#ece7f3}
  strong:not([hidden]){display:block;margin-bottom:8px;color:#d4c6e4}
  .buttons{display:flex;flex-wrap:wrap;gap:8px}
  button{display:inline-flex;align-items:center;justify-content:center;gap:5px;box-sizing:border-box;max-width:100%;min-height:32px;padding:5px 8px;border:1px solid;border-radius:6px;font:inherit;cursor:pointer}
  .buttons button{flex:1 1 6rem;max-width:50%;white-space:nowrap}
  button:enabled:hover{filter:brightness(1.2)}button:focus-visible{outline:2px solid #e7cb84;outline-offset:2px}
  .discount,.custom{color:#ffe3af;background:#2c2039;border-color:#796143}
  .custom{width:100%;flex-direction:column;gap:1px;padding-block:1px;line-height:15px;color:#c9becf;border-color:#615667;cursor:not-allowed}
  .custom-label{display:inline-flex;align-items:center;gap:5px}.custom small{font-size:11px;line-height:12px}
  .buttons:not(:empty)~.custom{margin-top:8px}
  .warning{color:#ff828b;font-weight:600;margin-top:8px}.warning:empty{display:none}
  ${MARKET_BADGE_CSS}${loadingStarCss}`;

export class BatchQuickPrices {
  private host = el("div");
  private buttons = el("div", "buttons");
  private label = el("strong", "", "Quick Prices");
  private warning = el("div", "warning");
  private run?: AbortController;
  private pending = Promise.resolve();

  constructor(private prepare: (source: PriceSource) => (signal: AbortSignal) => Promise<void>) {
    this.host.setAttribute("data-kosmore-batch-prices", "");
    const shadow = this.host.attachShadow({ mode: "open" });
    this.warning.setAttribute("role", "status");
    const custom = el("button", "custom");
    custom.type = "button";
    custom.disabled = true;
    const label = el("span", "custom-label");
    label.append(loadingStar(), "Use Custom Pricing");
    custom.append(label, el("small", "", "Coming Soon"));
    shadow.append(el("style", "", STYLE), this.label, this.buttons, custom, this.warning);
  }

  update(settings?: Settings) {
    const anchor = settings?.salesOverlaysEnabled && location.pathname === "/market/sell/batch"
      ? document.querySelector(".bsell-globals .bsell-all") : null;
    if (!anchor) {
      this.cancel();
      this.host.remove();
      this.showWarning(false);
      return;
    }
    if (anchor.nextElementSibling !== this.host) anchor.after(this.host);
    const sources: [PriceSource, string][] = [];
    for (const [kind, name, show, click] of SALE_BADGES)
      if (settings![show] && settings![click]) sources.push([name, kind]);
    if (settings!.salesDiscountEnabled) sources.push(["Discount", "discount"]);
    const key = sources.map(([name]) => name).join(",");
    if (this.buttons.dataset.sources === key) return;
    this.buttons.dataset.sources = key;
    this.buttons.replaceChildren();
    this.label.hidden = !sources.length;
    for (const [name, kind] of sources) {
      const button = el("button", kind);
      button.type = "button";
      if (kind === "sale" || kind === "auction" || kind === "history") button.append(cardIcon(kind));
      button.append(name);
      button.onclick = () => {
        const run = this.run ??= new AbortController();
        const applyPrice = this.prepare(name);
        // Finish each source for every row, even if the next button is clicked while prices load.
        const apply = async () => {
          if (!run.signal.aborted) await applyPrice(run.signal);
        };
        this.pending = this.pending.then(apply, apply);
      };
      this.buttons.append(button);
    }
  }

  cancel() {
    this.run?.abort();
    this.run = undefined;
    this.pending = Promise.resolve();
  }

  showWarning(missing: boolean) {
    const message = missing ? "Some cards did not have an available value. See the warnings on each listing." : "";
    if (this.warning.textContent !== message) this.warning.textContent = message;
  }
}
