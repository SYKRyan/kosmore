import { expect, it, vi } from "vitest";
import { retryDelay } from "../../src/shared/retry-delay";
import { selectBatch, type Job } from "../../src/shared/service-batching";
import { ApiError, NativeTransport } from "../../src/kosmora/native-transport";

it("keeps the full Retry-After interval and honors both HTTP forms", () => {
  const now = vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 11, 12));
  try {
    expect(retryDelay("600")).toBe(600000);
    expect(retryDelay("Sat, 12 Dec 2026 00:01:00 GMT", 12)).toBe(60000);
    expect(retryDelay("unreadable", 42)).toBe(42000);
    expect(retryDelay(null)).toBe(15000);
    expect(retryDelay(null, undefined, 30000)).toBe(30000);
  } finally {
    now.mockRestore();
  }
});
it("does not retry a failed mutation or shorten a native cooldown", async () => {
  const fetch = vi.fn(async () =>
    Response.json({}, { status: 429, headers: { "Retry-After": "600" } }),
  );
  const transport = new NativeTransport(fetch);
  const before = Date.now();
  await expect(transport.send("/albums", "POST", {})).rejects.toMatchObject({ status: 429 });
  const result = await transport.read("/me").catch((error) => error);
  if (!(result instanceof ApiError)) throw new Error("Expected rate limit");
  expect(result.retryAt).toBeGreaterThanOrEqual(before + 600000);
  expect(fetch).toHaveBeenCalledTimes(1);
});
function job(overrides: Partial<Job> = {}): Job {
  return {
    interactive: false,
    privateDemand: false,
    background: false,
    scoped: false,
    promise: Promise.resolve(),
    resolve() {},
    ...overrides,
  };
}
it("selects interactive demand first, then visible and eligible background jobs up to capacity", () => {
  const jobs = new Map<string, Job>();
  for (let i = 1; i <= 120; i++) jobs.set(String(i), job({ background: true }));
  jobs.set("private", job({ privateDemand: true }));
  jobs.set("visible", job());
  jobs.set("inspected", job({ interactive: true }));
  const chosen = selectBatch(jobs);
  expect(chosen.includeMyListings).toBe(false);
  const ids = chosen.selected.map(([id]) => id);
  expect(ids).toHaveLength(100);
  expect(ids.slice(0, 3)).toEqual(["inspected", "visible", "1"]);
  expect(ids).not.toContain("private");
});
it("keeps public and private demand separate and limits scoped background work", () => {
  const jobs = new Map([
    ["1", job({ interactive: true, scoped: true, privateDemand: true })],
    ["2", job({ background: true, privateDemand: true })],
    ["3", job({ background: true, privateDemand: true, scoped: true })],
    ["4", job()],
  ]);
  expect(selectBatch(jobs).selected.map(([id]) => id)).toEqual(["1", "3"]);
});
