import { afterEach, expect, it, vi } from "vitest";
import {
  markPrice,
  nextPriceCheck,
  PriceDeadline,
  priceStatus,
} from "../../src/content/price-status";

afterEach(() => {
  vi.useRealTimers();
});

it("shows a readable price during refresh and restores the same badge after an outage", () => {
  const badge = document.createElement("span");
  badge.textContent = "$10";
  badge.title = "Last sale.";
  const at = Date.now();
  for (const state of ["pending", "failed", "deferred", "fresh"] as const) {
    markPrice(badge, state, at, badge.dataset.priceTitle);
    expect(badge.hasAttribute("data-stale-price")).toBe(state !== "fresh");
    expect(badge.textContent).toBe("$10");
    expect(badge.title.match(/Last checked/g)).toHaveLength(1);
    expect(badge.title.startsWith("Last sale.")).toBe(true);
    expect(badge.getAttribute("aria-description")?.includes("Last known")).toBe(
      state === "failed" || state === "deferred",
    );
  }
});

it("keeps retry eligibility separate from scheduling a new network request", () => {
  vi.useFakeTimers();
  const now = Date.now();
  const cached = { stale: true, until: now - 1000 };
  expect(nextPriceCheck({ ...cached, retryAt: now + 75000 })).toBe(now + 75000);
  expect(priceStatus(cached)).toBe("failed");
  expect(priceStatus({ ...cached, status: "pending" })).toBe("pending");
  expect(priceStatus({ ...cached, status: "deferred" })).toBe("deferred");
  expect(priceStatus({ stale: false, until: now + 1 })).toBe("fresh");
  const check = vi.fn();
  const deadline = new PriceDeadline(check);
  deadline.schedule(cached.until);
  deadline.schedule(now + 90000);
  deadline.schedule(now + 10000);
  deadline.schedule(now + 10000);
  vi.advanceTimersByTime(9999);
  expect(check).not.toHaveBeenCalled();
  vi.advanceTimersByTime(25);
  expect(check).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(120000);
  expect(check).toHaveBeenCalledTimes(1);
});
