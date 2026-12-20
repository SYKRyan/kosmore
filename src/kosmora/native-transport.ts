import { measure, type NativeFeature } from "../shared/diagnostics";
import { retryDelay } from "../shared/retry-delay";
import { ReadCache } from "../shared/cache";
import { RequestScheduler, requestPriority, setRequestPriority } from "../shared/request-scheduler";
export class ApiError extends Error {
  // Both isolated-world entry bundles construct the same error contract.
  static [Symbol.hasInstance](error: unknown) {
    return error instanceof Error && error.name === "KosmoreApiError" && "status" in error;
  }
  constructor(
    message: string,
    public status = 0,
    public retryAt = 0,
    public rateLimitRequestStartedAt = 0,
    public code?: string,
  ) {
    super(message);
    this.name = "KosmoreApiError";
  }
}
// The document_start and document_idle bundles share this isolated world.
// Share in-flight display reads only. Mutations and action checks stay independent.
export class NativeTransport {
  readonly scheduler = new RequestScheduler(3);
  private pending = new ReadCache(0, 0);
  private blockedUntil = 0;
  private rateLimitRequestStartedAt = 0;

  private generation = new AbortController();
  private route = new AbortController();
  private ports = new Map<string, chrome.runtime.Port>();
  private identity?: { raw: unknown; until: number };
  private identityStarted = -1;
  constructor(
    private fetcher: typeof fetch,
    private coordinated = false,
  ) {}
  routeChanged() {
    this.route.abort();
    this.route = new AbortController();
    this.pending.deleteMatching((key) => !key.startsWith("/me@") && key !== "/me");
  }
  cancelDisplay() {
    this.generation.abort();
    this.generation = new AbortController();
    this.pending.clear();
  }
  hasDisplayIdentity(key: string) {
    return (
      this.identity &&
      this.identity.until > Date.now() &&
      (this.identity.raw as { handle?: string })?.handle?.toLowerCase() === key
    );
  }
  displayIdentity(signal?: AbortSignal) {
    if (this.identity && this.identity.until > Date.now()) {
      measure("Display cache hits");
      return Promise.resolve(this.identity.raw);
    }
    return this.read("/me", signal, false, undefined, "collection views");
  }
  private coordinate(
    path: string,
    signal: AbortSignal,
    action: boolean,
    account?: string,
    feature?: NativeFeature,
  ): Promise<unknown> {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const port = chrome.runtime.connect({ name: "native-read" });
      if (!action) this.ports.set(path, port);
      const controller = new AbortController();
      const close = () => {
        signal.removeEventListener("abort", cancel);
        if (this.ports.get(path) === port) this.ports.delete(path);
        controller.abort();
        port.disconnect();
      };
      const cancel = () => {
        close();
        reject(signal.reason ?? new DOMException("Read cancelled", "AbortError"));
      };
      signal.addEventListener("abort", cancel, { once: true });
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        cancel();
      });
      port.onMessage.addListener(async ({ start, result }) => {
        if (!start) {
          close();
          if (result.status === undefined) resolve(result.data);
          else
            reject(
              new ApiError(
                errorMessage(result.status),
                result.status,
                result.retryAt,
                result.startedAt,
              ),
            );
          return;
        }
        let response;
        try {
          response = { data: await this.send(path, "GET", undefined, controller.signal) };
        } catch (e) {
          response =
            e instanceof ApiError
              ? { status: e.status, retryAt: e.retryAt, startedAt: e.rateLimitRequestStartedAt }
              : { status: 0 };
        }
        if (!controller.signal.aborted)
          try {
            port.postMessage({ result: response });
          } catch {
            cancel();
          }
      });
      port.postMessage({ path, action, account, feature, priority: requestPriority(signal) });
    });
  }

  invalidate() {
    this.identity = undefined;
    this.cancelDisplay();
  }
  read(
    path: string,
    signal?: AbortSignal,
    independent = false,
    account?: string,
    feature?: NativeFeature,
  ) {
    const priority = independent ? "action" : requestPriority(signal);
    const key = account ? path + "@" + account : path;
    const run = (shared: AbortSignal) => {
      const session = this.generation;
      const scoped = setRequestPriority(
        independent
          ? shared
          : AbortSignal.any([
              shared,
              this.generation.signal,
              ...(path === "/me" ? [] : [this.route.signal]),
            ]),
        priority,
      );
      return this.scheduler.run(path, scoped, async () => {
        const started = Date.now();
        const result = await (this.coordinated
          ? this.coordinate(path, scoped, independent, account, feature)
          : this.send(path, "GET", undefined, scoped));
        if (
          path === "/me" &&
          !scoped.aborted &&
          session === this.generation &&
          started >= this.identityStarted
        ) {
          this.identityStarted = started;
          const data = result as {
            handle?: unknown;
            features?: { talents3?: boolean };
            currentOpening?: { id?: string };
          } | null;
          this.identity =
            typeof data?.handle === "string"
              ? {
                  raw: {
                    handle: data.handle,
                    features: { talents3: data.features?.talents3 === true },
                    currentOpening: data.currentOpening?.id
                      ? { id: data.currentOpening.id }
                      : undefined,
                  },
                  until: started + 30000,
                }
              : undefined;
        }
        return result;
      });
    };
    if (independent) return run(signal ?? new AbortController().signal);
    this.scheduler.promote(path, priority);
    if (this.pending.hasPending(key)) {
      measure("Merged reads");
      try {
        this.ports.get(path)?.postMessage({ promote: priority });
      } catch {}
    }
    return this.pending.get(key, run, false, signal);
  }
  async send(
    path: string,
    method: "GET" | "POST" | "DELETE" | "PUT",
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<unknown> {
    if (this.coordinated && method !== "GET")
      this.blockedUntil = Math.max(
        this.blockedUntil,
        (await chrome.runtime.sendMessage({ op: "nativeWrite", path })) ?? 0,
      );
    const startedAt = Date.now();
    if (startedAt < this.blockedUntil)
      throw new ApiError(
        "Kosmora is rate limiting requests. Try again shortly.",
        429,
        this.blockedUntil,
        this.rateLimitRequestStartedAt,
      );
    const timeout = AbortSignal.timeout(15_000),
      combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const r = await this.fetcher(`/api${path}`, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      signal: combined,
      headers:
        method !== "GET"
          ? {
              Accept: "application/json",
              "Content-Type": "application/json",
              "x-kosmora": "1",
              ...(method === "POST" &&
                path === "/auctions" && {
                  "Idempotency-Key": "list-" + crypto.randomUUID(),
                }),
            }
          : { Accept: "application/json" },
      // The native transport sends valid JSON for every write, including DELETE.
      body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
    });
    const data: unknown = await r.json().catch(() => {
      if (r.status !== 204) measure("Invalid JSON");
      return null;
    });
    if (r.status === 429) {
      this.rateLimitRequestStartedAt = startedAt;
      const delay = retryDelay(r.headers.get("Retry-After"), undefined, 30_000);
      this.blockedUntil = Math.max(this.blockedUntil, Date.now() + delay);
    }
    if (this.coordinated && r.status === 429 && method !== "GET")
      await chrome.runtime.sendMessage({ op: "nativeLimit", until: this.blockedUntil });
    if (!r.ok) {
      measure("Failed responses");
      const code = (data as { error?: { code?: unknown } } | null)?.error?.code;
      throw new ApiError(
        code === "quote_changed" ? "The listing fee changed." : errorMessage(r.status),
        r.status,
        r.status === 429 ? this.blockedUntil : 0,
        r.status === 429 ? startedAt : 0,
        typeof code === "string" ? code : undefined,
      );
    }
    return data;
  }
}
function errorMessage(status: number) {
  return status === 401
    ? "Sign in to Kosmora to continue."
    : status === 429
      ? "Kosmora is rate limiting requests. Try again shortly."
      : status === 404
        ? "This card or album is no longer available."
        : "Kosmora could not complete the request (" + status + ").";
}
export function documentTransport() {
  const context = globalThis as typeof globalThis & { kosmoreTransport?: NativeTransport };
  return (context.kosmoreTransport ??= new NativeTransport(
    globalThis.fetch.bind(globalThis),
    true,
  ));
}
