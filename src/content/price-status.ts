import type { PriceStatus, PriceTiming } from "../shared/services";
import { measure } from "../shared/diagnostics";

export function priceStatus(hit: PriceTiming): PriceStatus {
  if (!hit.stale && hit.until > Date.now()) return "fresh";
  return hit.status === "fresh" ? "pending" : (hit.status ?? "failed");
}

// A pending check and a failed one both restrict pricing actions. Only the
// latter needs a visual warning. Keep timestamps out of the price text.
export function markPrice(
  badge: HTMLElement,
  status: PriceStatus,
  fetchedAt?: number,
  base = badge.title,
) {
  const explanation = {
    fresh: "Price validated.",
    pending: "Checking for updates.",
    failed: "Last known price. Refresh unavailable.",
    deferred: "Last known price. Refresh deferred during cooldown.",
  }[status];
  badge.dataset.priceStatus = status;
  badge.toggleAttribute("data-stale-price", status !== "fresh");
  badge.dataset.priceTitle = base;
  const detail =
    explanation + (fetchedAt ? " Last checked " + new Date(fetchedAt).toLocaleString() + "." : "");
  badge.title = base + " " + detail;
  badge.setAttribute("aria-description", detail);
}

export function visiblePrices() {
  const totals = { fresh: 0, pending: 0, failed: 0, deferred: 0 };
  // Sample only when Settings requests a report. Never send subjects, amounts or titles.
  for (const host of document.querySelectorAll(
    "[data-kosmore-card-overlays],[data-kosmore-sales-overlay],#kosmore-root",
  )) {
    if (!host.shadowRoot) continue;
    for (const badge of host.shadowRoot.querySelectorAll<HTMLElement>("[data-price-status]")) {
      const rect = badge.getBoundingClientRect();
      if (
        !rect.width ||
        !rect.height ||
        rect.bottom <= 0 ||
        rect.right <= 0 ||
        rect.top >= innerHeight ||
        rect.left >= innerWidth ||
        !badge.checkVisibility()
      )
        continue;
      totals[badge.dataset.priceStatus as PriceStatus]++;
    }
  }
  return totals;
}

export function measureRecovery(host: HTMLElement | undefined, receivedAt: number) {
  if (document.hidden || !host?.shadowRoot) return;
  const badges = host.shadowRoot.querySelectorAll("[data-price-status]");
  if (!badges.length) return;
  const remaining = host.shadowRoot.querySelectorAll(
    "[data-price-status][data-stale-price]",
  ).length;
  if (remaining) measure("Still stale after validation", remaining, remaining);
  else measure("Price recovery ms", Date.now() - receivedAt);
}

// Coalesce simultaneous expirations. A failure becomes eligible at the end
// of its cooldown on focus/reentry, without introducing a retry loop.
export function nextPriceCheck(hit?: PriceTiming) {
  const now = Date.now();
  if (!hit) return now + 300000;
  if (hit.until > now && !hit.stale) return hit.until;
  return Math.max(now + 15000, hit.retryAt ?? 0);
}

export class PriceDeadline {
  private timer?: ReturnType<typeof setTimeout>;
  private at = Infinity;
  constructor(private run: () => void) {}
  schedule(until: number) {
    if (!Number.isFinite(until) || until <= Date.now() || until >= this.at) return;
    this.clear();
    this.at = until;
    this.timer = setTimeout(
      () => {
        this.clear();
        this.run();
      },
      Math.max(1, until - Date.now() + 10),
    );
  }
  clear() {
    clearTimeout(this.timer);
    this.at = Infinity;
  }
}
