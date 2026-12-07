import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReleaseChecker } from "../../src/release-check";
import {
  CHECK_INTERVAL,
  compareRelease,
  RELEASE_KEY,
  releaseUrl,
  validReleaseTag,
  type ReleaseState,
} from "../../src/shared/release";

describe("GitHub release checks", () => {
  let stored: ReleaseState;
  const fetchRelease = vi.fn<typeof fetch>();
  const now = Date.UTC(2026, 11, 7);
  const release = (tag_name = "v2.1.100") =>
    Response.json({ tag_name, draft: false, prerelease: false });
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    stored = {};
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: async () => ({ [RELEASE_KEY]: { ...stored } }),
          set: async (data: Record<string, ReleaseState>) => {
            stored = { ...data[RELEASE_KEY] };
          },
        },
      },
    });
    vi.stubGlobal(
      "fetch",
      fetchRelease.mockReset().mockImplementation(async () => release()),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("compares numeric components and validates the release link", () => {
    expect(compareRelease("v2.1.100", "2.1.99")).toBe(1);
    expect(compareRelease("2.1.99", "2.1.100")).toBe(-1);
    expect(compareRelease("v2.1.99", "2.1.99.0")).toBe(0);
    expect(releaseUrl("v2.1.100")).toBe(
      "https://github.com/SYKRyan/kosmore/releases/tag/v2.1.100",
    );
    for (const tag of ["v2.1.100", "2.1.100"])
      expect(validReleaseTag(tag)).toBe(true);
    for (const tag of ["v2.1-beta", "2.X", "../main", "2.0.65536", undefined])
      expect(validReleaseTag(tag)).toBe(false);
  });

  it("records the attempt before fetching and shares concurrent automatic and manual checks", async () => {
    const checker = new ReleaseChecker();
    fetchRelease.mockImplementationOnce(async (_url, options) => {
      expect(stored.attemptedAt).toBe(now);
      expect(options?.credentials).toBe("omit");
      expect(options?.signal).toBeDefined();
      return release();
    });
    const results = await Promise.all([
      checker.check(false),
      checker.check(true),
      checker.check(false),
    ]);
    expect(fetchRelease).toHaveBeenCalledTimes(1);
    expect(
      results.every(
        (result) => result.tag === "v2.1.100" && result.checkedAt === now,
      ),
    ).toBe(true);
  });

  it("persists the cooldown across worker restarts and resets it after a manual refresh", async () => {
    await new ReleaseChecker().check(false);
    vi.setSystemTime(now + 1000);
    const checker = new ReleaseChecker();
    await checker.check(false);
    expect(fetchRelease).toHaveBeenCalledTimes(1);
    await checker.check(true);
    vi.setSystemTime(now + 1000 + CHECK_INTERVAL - 1);
    await checker.check(false);
    expect(fetchRelease).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(1);
    await checker.check(false);
    expect(fetchRelease).toHaveBeenCalledTimes(3);
  });

  it("preserves the last known release through offline, invalid, draft and prerelease responses", async () => {
    const checker = new ReleaseChecker();
    await checker.check(true);
    vi.setSystemTime(now + CHECK_INTERVAL);
    fetchRelease
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(release("vbroken"))
      .mockResolvedValueOnce(
        Response.json({ tag_name: "v3", draft: true, prerelease: false }),
      )
      .mockResolvedValueOnce(
        Response.json({ tag_name: "v3", draft: false, prerelease: true }),
      );
    for (let i = 0; i < 4; i++) {
      expect(await checker.check(true)).toMatchObject({
        tag: "v2.1.100",
        checkedAt: now,
        failed: true,
      });
      await checker.check(false);
    }
    expect(fetchRelease).toHaveBeenCalledTimes(5);
    expect((await checker.check(true)).failed).toBeUndefined();
  });

  it.each([
    [429, { "Retry-After": "3600" }],
    [403, { "X-RateLimit-Reset": String(now / 1000 + 3600) }],
    [429, { "Retry-After": new Date(now + 3600_000).toUTCString() }],
  ] as const)(
    "honors an explicit %i retry time for both paths",
    async (status, headers) => {
      fetchRelease.mockResolvedValueOnce(
        new Response(null, {
          status,
          headers: new Headers(Object.entries(headers)),
        }),
      );
      await new ReleaseChecker().check(true);
      expect(stored.retryAt).toBe(now + 3600_000);
      const checker = new ReleaseChecker();
      vi.setSystemTime(now + 3600_000 - 1);
      await checker.check(true);
      await checker.check(false);
      expect(fetchRelease).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1);
      expect((await checker.check(false)).retryAt).toBeUndefined();
      expect(fetchRelease).toHaveBeenCalledTimes(2);
    },
  );
});
