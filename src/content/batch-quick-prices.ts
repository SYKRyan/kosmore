import type { Settings } from "../shared/types";
import type { PricingPolicy } from "../shared/pricing-policies";
import { cardIcon } from "./icons";
import { loadingStar, loadingStarCss } from "./loading-star";
import { MARKET_BADGE_CSS } from "./signal-badges";
import { el } from "./ui";

export const SALE_BADGES = [
  ["sale", "Last Sale", "showSalesLastSale", "salesLastSaleSetsPrice", "salesLastSaleAdjustment"],
  ["sale", "Median", "showSalesMedian", "salesMedianSetsPrice", "salesMedianAdjustment"],
  [
    "auction",
    "Lowest Listed",
    "showSalesLowestListing",
    "salesLowestListingSetsPrice",
    "salesLowestListingAdjustment",
  ],
  [
    "history",
    "My Last Listing",
    "showSalesMyLastListing",
    "salesMyLastListingSetsPrice",
    "salesMyLastListingAdjustment",
  ],
] as const;
export type PriceSource = (typeof SALE_BADGES)[number][1] | "Discount" | "Custom Pricing";
export const ROW_PRICE_WARNINGS = '[data-kosmore-sales-warning="quick-prices"]';

export const SPLIT_STYLE = `
  .custom-split{display:inline-flex;align-items:stretch;min-width:0}
  .custom-split .custom{border-radius:6px 0 0 6px}
  .custom-split .choose{border-radius:0 6px 6px 0;border-left:0;padding-inline:6px}
  .policy-menu{position:fixed;inset:auto;margin:0;padding:4px;background:#241e2c;color:#ece7f3;border:1px solid #796143;border-radius:6px;max-height:50vh;overflow:auto}
  .policy-menu button{display:block;width:100%;padding:6px 12px;text-align:left;background:transparent;color:inherit;border:0;font:inherit}
  .policy-menu small{display:block;max-width:min(28rem,75vw);white-space:pre-line;overflow-wrap:anywhere;margin-top:2px;color:#ccc4d4}
  .policy-menu button:is(:hover,:focus){background:#51435e}`;
export function customPricingButton(
  policies: PricingPolicy[],
  apply: (policy: PricingPolicy) => void | Promise<void>,
  disabled = false,
) {
  const wrap = el("span", "custom-split"),
    choose = el("button", "price-badge custom choose", "▾"),
    menu = el("div", "policy-menu");
  const enabled = policies.filter((p) => p.enabled !== false),
    primary = enabled.find((p) => p.isDefault);
  const button = el("button", "price-badge custom");
  button.type = "button";
  button.setAttribute("aria-busy", "false");
  button.append(loadingStar(), "Custom Pricing");
  button.disabled = choose.disabled = disabled;
  button.title = primary ? "Apply " + primary.name : "No enabled pricing policy";
  const run = async (policy: PricingPolicy) => {
    button.setAttribute("aria-busy", "true");
    try {
      await apply(policy);
    } finally {
      button.setAttribute("aria-busy", "false");
    }
  };
  button.onclick = () => {
    if (primary) void run(primary);
    else choose.click();
  };
  choose.type = "button";
  choose.setAttribute("aria-label", "Choose pricing policy");
  choose.setAttribute("aria-haspopup", "menu");
  choose.setAttribute("aria-expanded", "false");
  menu.popover = "auto";
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", "Pricing policies");
  const items = enabled.map((policy) => {
    const item = el("button", "", policy.name);
    item.type = "button";
    item.setAttribute("role", "menuitem");
    if (policy.description) {
      item.append(el("small", "", policy.description));
      item.setAttribute("aria-label", policy.name);
      item.setAttribute("aria-description", policy.description);
    }
    item.onclick = () => {
      menu.hidePopover();
      choose.focus();
      void run(policy);
    };
    menu.append(item);
    return item;
  });
  if (!items.length) menu.append(el("span", "", "No enabled pricing policy"));
  choose.onclick = () => {
    if (menu.matches(":popover-open")) {
      menu.hidePopover();
      return;
    }
    menu.showPopover();
    const anchor = choose.getBoundingClientRect();
    menu.style.left =
      Math.max(4, Math.min(innerWidth - menu.offsetWidth - 4, anchor.right - menu.offsetWidth)) +
      "px";
    menu.style.top =
      (anchor.bottom + menu.offsetHeight > innerHeight
        ? Math.max(4, anchor.top - menu.offsetHeight)
        : anchor.bottom) + "px";
    items[0]?.focus();
  };
  menu.ontoggle = () => choose.setAttribute("aria-expanded", String(menu.matches(":popover-open")));
  menu.onkeydown = (e) => {
    if (e.key === "Escape") {
      menu.hidePopover();
      choose.focus();
      e.preventDefault();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key) || !items.length) return;
    e.preventDefault();
    const i = items.indexOf(e.target as HTMLButtonElement);
    items[
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? items.length - 1
          : (i + (e.key === "ArrowUp" ? -1 : 1) + items.length) % items.length
    ].focus();
  };
  wrap.onclick = (e) => e.stopPropagation();
  wrap.append(button, choose, menu);
  return wrap;
}

function rowPriceWarningList() {
  const list = el("ul");
  list.dataset.kosmoreSalesWarning = "quick-prices";
  list.setAttribute("aria-label", "Unavailable quick prices");
  return list;
}

export function updateRowPriceWarning(
  row: HTMLElement,
  source: PriceSource,
  missing: boolean,
  message = `No ${source} available`,
) {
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
  :host([hidden]){display:none}
  .buttons{display:flex;flex-wrap:wrap;gap:8px}
  button{display:inline-flex;align-items:center;justify-content:center;gap:5px;box-sizing:border-box;max-width:100%;min-height:32px;padding:5px 8px;border:1px solid;border-radius:6px;font:inherit;cursor:pointer}
  .buttons>button,.buttons>.custom-split{flex:1 1 6rem;max-width:50%;white-space:nowrap}
  .custom-split button.custom:first-child{flex:1;max-width:none}
  ${SPLIT_STYLE}
  button:enabled:hover{filter:brightness(1.2)}button:focus-visible{outline:2px solid #e7cb84;outline-offset:2px}
  .discount,.custom{color:#ffe3af;background:#2c2039;border-color:#796143}
  .warning{color:#ff828b;font-weight:600;margin-top:8px}.warning:empty{display:none}
  ${MARKET_BADGE_CSS}${loadingStarCss}`;

export class BatchQuickPrices {
  private host = el("div");
  private buttons = el("div", "buttons");
  private label = el("strong", "", "Quick Prices");
  private warning = el("div", "warning");
  private run?: AbortController;
  private pending = Promise.resolve();

  constructor(
    private prepare: (
      source: PriceSource,
      policy?: PricingPolicy,
    ) => (signal: AbortSignal) => Promise<void>,
  ) {
    this.host.setAttribute("data-kosmore-batch-prices", "");
    const shadow = this.host.attachShadow({ mode: "open" });
    this.warning.setAttribute("role", "status");
    shadow.append(el("style", "", STYLE), this.label, this.buttons, this.warning);
  }

  update(settings?: Settings) {
    const anchor =
      settings?.salesOverlaysEnabled && location.pathname === "/market/sell/batch"
        ? document.querySelector(".bsell-globals .bsell-all")
        : null;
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
    const showCustom = settings!.salesCustomPricingEnabled;
    const key = JSON.stringify([
      showCustom && settings!.salesPricingPolicies,
      ...sources.map(([name]) => name),
    ]);
    if (this.buttons.dataset.sources === key) return;
    this.buttons.dataset.sources = key;
    this.buttons.replaceChildren();
    this.host.hidden = !sources.length && !showCustom;
    const enqueue = (name: PriceSource, policy?: PricingPolicy) => {
      const run = (this.run ??= new AbortController()),
        applyPrice = this.prepare(name, policy);
      const apply = async () => {
        if (!run.signal.aborted) await applyPrice(run.signal);
      };
      return (this.pending = this.pending.then(apply, apply));
    };
    for (const [name, kind] of sources) {
      const button = el("button", kind);
      button.type = "button";
      if (kind === "sale" || kind === "auction" || kind === "history")
        button.append(cardIcon(kind));
      button.append(name);
      button.onclick = () => void enqueue(name);
      this.buttons.append(button);
    }
    if (showCustom)
      this.buttons.append(
        customPricingButton(settings!.salesPricingPolicies, (policy) =>
          enqueue("Custom Pricing", policy),
        ),
      );
  }

  cancel() {
    this.run?.abort();
    this.run = undefined;
    this.pending = Promise.resolve();
  }

  showWarning(missing: boolean) {
    const message = missing
      ? "Some cards did not have an available value. See the warnings on each listing."
      : "";
    if (this.warning.textContent !== message) this.warning.textContent = message;
  }
}
