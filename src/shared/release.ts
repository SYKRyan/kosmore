export const RELEASE_KEY = "kosmore.githubRelease";
export const CHECK_INTERVAL = 30 * 60_000;
export const RELEASES_URL = "https://github.com/SYKRyan/kosmore/releases";

export interface ReleaseState {
  attemptedAt?: number;
  checkedAt?: number;
  tag?: string;
  failed?: boolean;
  retryAt?: number;
}

export function validReleaseTag(tag: unknown): tag is string {
  return (
    typeof tag === "string" &&
    /^v?(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){0,3}$/.test(tag) &&
    tag
      .replace(/^v/, "")
      .split(".")
      .every((part) => Number(part) <= 65535)
  );
}

export function compareRelease(tag: string, installed: string) {
  const latest = tag.replace(/^v/, "").split(".").map(Number);
  const current = installed.split(".").map(Number);
  for (let i = 0; i < Math.max(latest.length, current.length); i++) {
    const difference = (latest[i] ?? 0) - (current[i] ?? 0);
    if (difference) return Math.sign(difference);
  }
  return 0;
}

export function releaseUrl(tag: string) {
  return RELEASES_URL + "/tag/" + encodeURIComponent(tag);
}

export function nextReleaseCheck(state: ReleaseState) {
  return Math.max(
    state.attemptedAt === undefined ? 0 : state.attemptedAt + CHECK_INTERVAL,
    state.retryAt ?? 0,
  );
}

// Subscribe before reading so a delayed initial read cannot replace a newer result.
export function watchRelease(render: (state: ReleaseState) => void) {
  let changed = false;
  function listener(
    changes: Record<string, chrome.storage.StorageChange>,
    area: string,
  ) {
    if (area !== "local" || !(RELEASE_KEY in changes)) return;
    changed = true;
    render(changes[RELEASE_KEY].newValue ?? {});
  }
  chrome.storage.onChanged.addListener(listener);
  void chrome.storage.local
    .get(RELEASE_KEY)
    .then((data) => {
      if (!changed) render(data[RELEASE_KEY] ?? {});
    })
    .catch(() => {});
  return () => {
    changed = true;
    chrome.storage.onChanged.removeListener(listener);
  };
}
