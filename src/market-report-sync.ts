import {
  dateOffset,
  reportDefaults,
  dayValid,
  readReportStream,
  yesterdayUtc,
  type Progress,
  type Report,
  type ReportState,
  type ReportOptions,
} from "./shared/market-reports";
import { readSettings, SETTINGS_KEY } from "./shared/settings";
import { retryDelay } from "./shared/retry-delay";

interface Link {
  scope: string;
  signal: AbortSignal;
  read: (route: string, known: string, signal: AbortSignal) => Promise<Response>;
}
interface Meta {
  activated: boolean;
  due: number;
  retryAfter?: number;
  yesterday: string;
  missing: string[];
  pending: boolean;
  entries: Record<string, { stamp: string; size: number }>;
}
const empty = (): Meta => ({
  activated: false,
  due: 0,
  yesterday: yesterdayUtc(),
  missing: [],
  pending: false,
  entries: {},
});
const idle = (): Progress => ({
  active: false,
  message: "",
  count: 0,
  saved: 0,
  bytes: 0,
  pending: false,
});
const alarm = "kosmore.market-reports";
let database: Promise<IDBDatabase> | undefined;
function open() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("kosmore-market-reports", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("reports");
      req.result.createObjectStore("index");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      database = undefined;
      reject(req.error);
    };
  }));
}
async function get<T>(name: string, key: IDBValidKey) {
  const db = await open();
  return new Promise<T | undefined>((resolve, reject) => {
    const request = db.transaction(name).objectStore(name).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
// The date index and payload commit together. Never claim a partial record on resume.
async function change(scope: string, update: (meta: Meta, store: IDBObjectStore) => void) {
  const db = await open();
  return new Promise<Meta>((resolve, reject) => {
    const tx = db.transaction(["index", "reports"], "readwrite"),
      index = tx.objectStore("index"),
      req = index.get(scope);
    let meta: Meta;
    req.onsuccess = () => {
      meta = req.result ?? empty();
      try {
        update(meta, tx.objectStore("reports"));
        index.put(meta, scope);
      } catch (e) {
        tx.abort();
        reject(e);
      }
    };
    tx.oncomplete = () => resolve(meta);
    tx.onabort = () => reject(tx.error ?? new Error("Could not save report."));
  });
}
function prune(m: Meta, store: IDBObjectStore, scope: string, days: number) {
  const cutoff = dateOffset(yesterdayUtc(), -days);
  for (const day of Object.keys(m.entries))
    if (day <= cutoff || day > yesterdayUtc()) {
      delete m.entries[day];
      store.delete([scope, day]);
    }
}
export class ReportSync {
  private run?: { scope: string; abort: AbortController; progress: Progress };
  private last?: { scope: string; progress: Progress };
  private queue = Promise.resolve();
  constructor(private link: () => Promise<Link | undefined>) {}
  install() {
    const tick = () =>
      void chrome.tabs
        .query({ url: "https://kosmora.io/*" })
        .then((t) => {
          if (t.length) return this.schedule("alarm");
        })
        .catch(() => {});
    if (chrome.alarms) {
      void chrome.alarms
        .get(alarm)
        .then((v) => {
          if (!v) return chrome.alarms.create(alarm, { periodInMinutes: 5 });
        })
        .catch(() => {});
      chrome.alarms.onAlarm.addListener((a) => {
        if (a.name === alarm) tick();
      });
    }
    chrome.storage.onChanged?.addListener((changes, area) => {
      const setting = changes[SETTINGS_KEY];
      if (area !== "local" || !setting) return;
      const a = setting.oldValue as Awaited<ReturnType<typeof readSettings>> | undefined,
        b = setting.newValue as typeof a;
      if (
        (a?.reportsEnabled ?? true) === (b?.reportsEnabled ?? true) &&
        (["days", "automatic", "fill", "firstUse"] as const).every(
          (k) => (a?.reports?.[k] ?? reportDefaults[k]) === (b?.reports?.[k] ?? reportDefaults[k]),
        )
      )
        return;
      this.stop();
      const shorter = (b?.reports?.days ?? 30) < (a?.reports?.days ?? 30);
      void this.schedule(shorter ? "prune" : "settings").catch(() => {});
    });
  }
  stop() {
    this.run?.abort.abort();
    this.run = undefined;
    this.last = undefined;
    this.notify();
  }
  private schedule(reason: "alarm" | "settings" | "open" | "manual" | "prune") {
    const work = this.queue.then(async () => {
      const cfg = await readSettings(),
        link = await this.link();
      if (!link) return;
      const { scope } = link,
        o = cfg.reports;
      if (this.run && !this.run.abort.signal.aborted) return;
      if (reason === "alarm" && !cfg.reportsEnabled) return;
      if (reason === "alarm" && o.firstUse && !(await get<Meta>("index", scope))?.activated) return;
      const meta = await change(scope, (m, store) => {
        prune(m, store, scope, o.days);
        if (reason === "settings") m.due = 0;
        if ((reason === "open" || reason === "manual") && cfg.reportsEnabled) m.activated = true;
      });
      if (reason === "prune") this.notify();
      if (
        link.signal.aborted ||
        !cfg.reportsEnabled ||
        reason === "prune" ||
        (meta.retryAfter ?? 0) > Date.now() ||
        (o.firstUse && !meta.activated) ||
        (reason !== "manual" &&
          ((!o.automatic && !o.fill) ||
            (meta.due > Date.now() && meta.yesterday === yesterdayUtc())))
      )
        return;
      const run = {
        scope,
        abort: new AbortController(),
        progress: { ...idle(), active: true, message: "Checking published reports…" },
      };
      this.run = run;
      if (reason === "alarm" || reason === "settings") this.notify();
      void this.sync(link, meta, o, run.abort, run.progress, reason === "manual").finally(() => {
        if (this.run === run) {
          this.last = run;
          this.notify();
          this.run = undefined;
        }
      });
    });
    this.queue = work.catch(() => {});
    return work;
  }
  private notify() {
    void chrome.storage.local.set({ "kosmore.marketReportsChanged": Date.now() }).catch(() => {});
  }
  async handle(op: string, day?: string) {
    if (op === "reportOpen" || op === "reportRefresh")
      await this.schedule(op === "reportOpen" ? "open" : "manual");
    const link = await this.link();
    if (!link)
      throw Error("Connect your account to KosMore Services in Settings to use market reports.");
    const { scope } = link;
    if (op === "reportClear") {
      this.stop();
      await change(scope, (m, store) => {
        for (const d of Object.keys(m.entries)) store.delete([scope, d]);
        Object.assign(m, empty(), { due: Date.now() + 300000 });
      });
      this.notify();
    }
    if (op === "reportDay") {
      if (!dayValid(day)) throw Error("Unknown report date.");
      const r = await get<Report>("reports", [scope, day]);
      link.signal.throwIfAborted();
      return r;
    }
    const m = (await get<Meta>("index", scope)) ?? empty();
    link.signal.throwIfAborted();
    const latest = this.run ?? this.last;
    const progress =
      latest?.scope === scope
        ? latest.progress
        : {
            ...idle(),
            pending: m.pending,
            retry: m.retryAfter,
            message: (m.retryAfter ?? 0) > Date.now() && !m.pending ? "Waiting to retry." : "",
          };
    return {
      scope,
      progress,
      versions: Object.fromEntries(Object.entries(m.entries).map(([d, e]) => [d, e.stamp])),
      size: Object.values(m.entries).reduce((n, e) => n + e.size, 0),
      missing: m.missing,
      yesterday: m.yesterday,
    } satisfies ReportState;
  }
  private async sync(
    link: Link,
    meta: Meta,
    o: ReportOptions,
    abort: AbortController,
    p: Progress,
    manual: boolean,
  ) {
    const { scope } = link,
      signal = AbortSignal.any([link.signal, abort.signal]);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const heartbeat = () => {
      clearTimeout(timer);
      timer = setTimeout(() => abort.abort(new Error("Download stalled.")), 25000);
    };
    const days = o.fill || manual ? o.days : 1;
    let dates: string[] = [];
    const yesterday = yesterdayUtc();
    const known = Object.entries(meta.entries)
      .filter(([d]) => d > dateOffset(yesterday, -days))
      .map(([d, e]) => d + "=" + e.stamp)
      .join(",");
    let next = Date.now() + 3600000;
    try {
      heartbeat();
      const response = await link.read(
        "/v1/market-reports" +
          (days > 1 ? "?days=" + days + (!o.automatic && !manual ? "&historyOnly=true" : "") : ""),
        known,
        signal,
      );
      signal.throwIfAborted();
      const when = response.headers.get("Retry-After");
      let day = response.headers.get("X-KosMore-Yesterday") || yesterday;
      let missing = (response.headers.get("X-KosMore-Missing") ?? "").split(",").filter(dayValid);
      if (response.status === 503 && dayValid(day) && missing.includes(day)) p.pending = true;
      else if (response.status === 200 && response.body) {
        await readReportStream(
          response.body,
          days,
          (header) => {
            day = header.yesterday;
            missing = header.missing;
            p.pending = header.pending;
            p.count = header.count;
            dates = header.dates;
            p.message = "Downloading " + dates[0];
          },
          async (r) => {
            signal.throwIfAborted();
            p.message = "Saving " + r.day;
            const size = new Blob([JSON.stringify(r)]).size;
            const latest = await readSettings();
            if (!latest.reportsEnabled || r.day <= dateOffset(yesterdayUtc(), -latest.reports.days))
              throw new Error("Report settings changed.");
            await change(scope, (m, store) => {
              signal.throwIfAborted();
              m.entries[r.day] = { stamp: r.published, size };
              store.put(r, [scope, r.day]);
            });
            p.saved++;
            p.message = p.saved === p.count ? "Finishing…" : "Downloading " + dates[p.saved];
          },
          (n) => {
            heartbeat();
            p.bytes += n;
          },
        );
      } else if (response.status !== 204) {
        if (when || response.status === 429)
          p.retry = Date.now() + retryDelay(when, undefined, 60000);
        throw Error(
          response.status === 429
            ? "Service limit reached."
            : "Reports unavailable (" + response.status + ").",
        );
      }
      if (!dayValid(day)) throw Error("Invalid report date.");
      if (p.pending) next = Date.now() + retryDelay(when, undefined, 300000);
      await change(scope, (m, store) => {
        signal.throwIfAborted();
        m.yesterday = day;
        m.pending = p.pending;
        m.missing = missing;
        m.due = next;
        m.retryAfter = p.pending ? next : undefined;
        for (const d of missing)
          if (d !== day && m.entries[d]) {
            delete m.entries[d];
            store.delete([scope, d]);
          }
        prune(m, store, scope, o.days);
      });
      p.message = p.pending
        ? "Yesterday’s report is pending."
        : manual
          ? "Reports up to date."
          : "";
      if (p.pending) p.retry = next;
    } catch (error) {
      if (
        link.signal.aborted ||
        (abort.signal.aborted && abort.signal.reason?.name === "AbortError")
      )
        return;
      p.failed = true;
      p.message =
        error instanceof DOMException && error.name === "QuotaExceededError"
          ? "Storage full. Reduce report retention in Settings."
          : abort.signal.aborted
            ? "Download stalled."
            : error instanceof Error
              ? error.message
              : "Report download interrupted.";
      if (dates[p.saved]) p.message = dates[p.saved] + " · " + p.message;
      await change(scope, (m) => {
        if (link.signal.aborted) return;
        m.retryAfter = p.retry;
        m.due = p.retry ?? Date.now() + 60000;
      }).catch(() => {});
    } finally {
      clearTimeout(timer);
      p.active = false;
    }
  }
}
