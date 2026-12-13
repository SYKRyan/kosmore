import { increment } from "./diagnostics";
import { endpoint, nativeFeatures } from "./shared/diagnostics";
import {
  RequestScheduler,
  setRequestPriority,
  type RequestPriority,
} from "./shared/request-scheduler";
type Port = chrome.runtime.Port;
type Result = { data?: unknown; status?: number; retryAt?: number; startedAt?: number };
type Task = {
  peers: Set<Port>;
  leader?: Port;
  controller: AbortController;
  complete?: (value: Result) => void;
};
const storageKey = "kosmore.nativeCooldown";
export function installNativeBudget() {
  const scheduler = new RequestScheduler(3),
    jobs = new Map<string, Task>();
  let blocked = 0,
    optional = 0,
    sequence = 0,
    running = 0;
  const ready = chrome.storage.session.get(storageKey).then((values) => {
    const old = values[storageKey] as { blocked: number; optional: number } | undefined;
    blocked = Math.max(blocked, old?.blocked ?? 0);
    optional = Math.max(optional, old?.optional ?? 0);
  });
  function limit(until: number, game: boolean) {
    if (!Number.isSafeInteger(until) || until <= Date.now()) return;
    if (game) optional = Math.max(optional, until);
    else blocked = Math.max(blocked, until);
    increment(game ? "Game 429" : "Native 429");
    increment("Cooldown ms", 1, until - Date.now());
    void ready.then(() => chrome.storage.session.set({ [storageKey]: { blocked, optional } }));
  }
  const allowed = (sender?: chrome.runtime.MessageSender) =>
    sender?.id === chrome.runtime.id &&
    sender.tab &&
    sender.frameId === 0 &&
    sender.url?.startsWith("https://kosmora.io/");
  chrome.runtime.onMessage.addListener((m, sender, respond) => {
    if (!allowed(sender)) return false;
    if (m?.op === "nativeLimit") {
      limit(m.until, m.game === true);
      respond(true);
    }
    if (m?.op === "nativeWrite") {
      increment("Write · " + endpoint(m.path));
      void ready.then(() => respond(blocked));
      return true;
    }
    return false;
  });
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== "native-read" || !allowed(port.sender)) return;
    let task: Task | undefined,
      key = "";
    port.onDisconnect.addListener(() => {
      if (!task) return;
      task.peers.delete(port);
      if (!task.peers.size || task.leader === port) {
        if (jobs.get(key) === task) jobs.delete(key);
        task.controller.abort();
        task.complete?.({ status: 0 });
      }
    });
    port.onMessage.addListener((message) => {
      if (task) {
        if (task.leader === port && message.result) task.complete?.(message.result);
        else if (message.promote === "interactive" || message.promote === "foreground")
          scheduler.promote(key, message.promote);
        return;
      }
      const { path, account, action } = message;
      if (typeof path !== "string" || path.length > 4096) return port.disconnect();
      const priority: RequestPriority = action
        ? "action"
        : message.priority === "interactive"
          ? "interactive"
          : message.priority === "background"
            ? "background"
            : "foreground";
      const partition = !!port.sender?.tab?.incognito;
      key = !action && account ? JSON.stringify([partition, account, path]) : String(++sequence);
      task = jobs.get(key);
      if (task) {
        task.peers.add(port);
        scheduler.promote(key, priority);
        increment("Merged reads");
        return;
      }
      const job: Task = (task = { peers: new Set([port]), controller: new AbortController() });
      jobs.set(key, job);
      const signal = setRequestPriority(job.controller.signal, priority);
      void scheduler
        .run(key, signal, async () => {
          await ready;
          signal.throwIfAborted();
          const until = action ? blocked : Math.max(blocked, optional);
          if (until > Date.now()) {
            increment("Suppressed reads");
            return { status: 429, retryAt: until, startedAt: Date.now() };
          }
          const leader = (job.leader = job.peers.values().next().value!);
          running++;
          increment("Concurrent reads", 1, running);
          const feature =
            nativeFeatures.find((name) => name === message.feature) ??
            (priority === "interactive"
              ? "tooltip"
              : priority === "background"
                ? "background"
                : "display");
          increment(endpoint(path) + " · " + feature + (action ? " (action)" : ""));
          try {
            const result = await new Promise<Result>((resolve, reject) => {
              const timer = setTimeout(() => reject(new Error("Native read timed out")), 18000);
              job.complete = (value) => {
                clearTimeout(timer);
                resolve(value);
              };
              leader.postMessage({ start: true });
            });
            if (result.status === 429 && result.retryAt) limit(result.retryAt, false);
            return result;
          } finally {
            running--;
          }
        })
        .catch(() => ({ status: 0 }))
        .then((result) => {
          if (jobs.get(key) === job) jobs.delete(key);
          for (const peer of job.peers)
            try {
              peer.postMessage({ result });
            } catch {}
        });
    });
  });
}
