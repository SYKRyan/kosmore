import {
  nextReleaseCheck,
  RELEASE_KEY,
  validReleaseTag,
  type ReleaseState,
} from "./shared/release";

const endpoint = "https://api.github.com/repos/SYKRyan/kosmore/releases/latest";

function rateLimitUntil(response: Response) {
  if (response.status !== 403 && response.status !== 429) return undefined;
  const retry = response.headers.get("retry-after");
  const reset = Number(response.headers.get("x-ratelimit-reset")) * 1000;
  const retryAt =
    retry && /^\d+$/.test(retry)
      ? Date.now() + Number(retry) * 1000
      : Date.parse(retry ?? "");
  const limit = Math.max(
    Number.isFinite(retryAt) ? retryAt : 0,
    Number.isFinite(reset) ? reset : 0,
  );
  return limit > Date.now() ? limit : undefined;
}

export class ReleaseChecker {
  private pending?: Promise<ReleaseState>;

  async check(manual: boolean): Promise<ReleaseState> {
    if (this.pending) return this.pending;
    const state: ReleaseState =
      (await chrome.storage.local.get(RELEASE_KEY))[RELEASE_KEY] ?? {};
    if (this.pending) return this.pending;
    const now = Date.now();
    if (
      now < (state.retryAt ?? 0) ||
      (!manual && now < nextReleaseCheck(state))
    )
      return state;
    this.pending = this.fetchRelease(state, now).finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }

  private async fetchRelease(previous: ReleaseState, attemptedAt: number) {
    const state = { ...previous, attemptedAt };
    delete state.retryAt;
    await chrome.storage.local.set({ [RELEASE_KEY]: state });
    try {
      const response = await fetch(endpoint, {
        headers: { Accept: "application/vnd.github+json" },
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        const retryAt = rateLimitUntil(response);
        if (retryAt) state.retryAt = retryAt;
        throw new Error("Release request failed");
      }
      const release = await response.json();
      if (
        release?.draft !== false ||
        release.prerelease !== false ||
        !validReleaseTag(release.tag_name)
      )
        throw new Error("Invalid release");
      state.tag = release.tag_name;
      state.checkedAt = Date.now();
      delete state.failed;
    } catch {
      state.failed = true;
    }
    await chrome.storage.local.set({ [RELEASE_KEY]: state });
    return state;
  }
}
