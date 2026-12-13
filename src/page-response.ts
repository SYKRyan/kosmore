/** A single lazy decode for all consumers of a game response. */
export interface PageResponse {
  ok: boolean;
  url?: string;
  status: number;
  headers?: Pick<Headers, "get">;
  json(): Promise<any>;
  clone?(): Response;
}
export const relayDiagnostics = { unknown: 0, invalid: 0, failed: 0, dropped: 0 };
const parses = new WeakMap<PageResponse, Promise<unknown>>();
export function decoded(response: PageResponse): Promise<any> {
  const found = parses.get(response);
  if (found) return found;
  const result = (response.clone?.() ?? response).json();
  parses.set(response, result);
  void result.catch(() => {
    relayDiagnostics.invalid++;
  });
  return result;
}

type Receive = (
  url: URL,
  method: string,
  body: string | undefined,
  response: PageResponse,
  startedAt: number,
) => void;
export function observeXHR(win: Window, receive: Receive) {
  const prototype = (win as Window & typeof globalThis).XMLHttpRequest?.prototype;
  if (!prototype) return;
  const requests = new WeakMap<XMLHttpRequest, { url: URL; method: string }>();
  const open = prototype.open,
    send = prototype.send;
  prototype.open = function (this: XMLHttpRequest, ...args: Parameters<typeof open>) {
    Reflect.apply(open, this, args);
    requests.delete(this);
    try {
      const url = new URL(String(args[1]), win.location.href);
      if (url.origin === win.location.origin && url.pathname.startsWith("/api/"))
        requests.set(this, { url, method: args[0].toUpperCase() });
    } catch {}
  } as typeof open;
  prototype.send = function (body) {
    const info = requests.get(this);
    if (!info) return send.call(this, body);
    const started = Date.now();
    const done = () => {
      try {
        if (
          requests.get(this) !== info ||
          !this.status ||
          (this.responseURL && new URL(this.responseURL).origin !== win.location.origin)
        )
          return;
        if (this.status !== 429 && !["", "text", "json"].includes(this.responseType)) return;
        const status = this.status,
          parsed = this.responseType === "json",
          value = this.response;
        receive(
          info.url,
          info.method,
          typeof body === "string" ? body : undefined,
          {
            ok: status >= 200 && status < 300,
            status,
            headers: { get: (name) => this.getResponseHeader(name) },
            json: async () => (parsed ? value : JSON.parse(value)),
          },
          started,
        );
      } catch {
        relayDiagnostics.invalid++;
      }
    };
    this.addEventListener("loadend", done, { once: true });
    try {
      return send.call(this, body);
    } catch (error) {
      this.removeEventListener("loadend", done);
      throw error;
    }
  };
}
