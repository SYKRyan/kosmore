export const COLLECTION_PAGE_CHANGED = "kosmore:collection-page-changed";
export const GRID_FILTERS = "kosmore:collection-grid-filters";
export const CHECK_ENTRY = "kosmore:collection-entry";
export const USE_ENTRY = "kosmore:collection-native";
export const REPLACE_ENTRY = "kosmore:collection-redirect";

// Only the initial native grid read on a bare entry can wait for view selection.
// A missing or slow extension always releases the fetch.
export function installCollectionGate(win: Window & typeof globalThis) {
  const native = win.fetch;
  win.fetch = function (...args: Parameters<typeof fetch>) {
    if (/^\/collection\/?$/.test(win.location.pathname)) {
      const [input, init] = args;
      const url = new URL(
        input instanceof Request ? input.url : String(input),
        win.location.href,
      );
      if (
        (
          init?.method ?? (input instanceof Request ? input.method : "GET")
        ).toUpperCase() === "GET" &&
        url.origin === win.location.origin &&
        url.pathname === "/api/collection" &&
        url.searchParams.get("split") === "1" &&
        !url.searchParams.has("cursor")
      ) {
        win.document.dispatchEvent(
          new CustomEvent(GRID_FILTERS, { detail: url.search }),
        );
        if (win.location.search) return native.apply(this, args);
        const probe = new Event(CHECK_ENTRY, { cancelable: true });
        if (!win.document.dispatchEvent(probe))
          return new Promise<Response>((resolve, reject) => {
            const release = (event?: Event) => {
              clearTimeout(timer);
              win.document.removeEventListener(USE_ENTRY, release);
              win.document.removeEventListener(REPLACE_ENTRY, release);
              if (event?.type === REPLACE_ENTRY)
                reject(
                  new DOMException("Restoring Collection View", "AbortError"),
                );
              else resolve(native.apply(this, args));
            };
            const timer = setTimeout(release, 1500);
            win.document.addEventListener(USE_ENTRY, release);
            win.document.addEventListener(REPLACE_ENTRY, release);
          });
      }
    }
    return native.apply(this, args);
  };
}
