import { metrics, type Counts } from "./shared/diagnostics";
let counts: Counts = {};
export function increment(key: string, count = 1, total = count) {
  if (!Number.isSafeInteger(count) || count <= 0 || !Number.isSafeInteger(total) || total < 0)
    return;
  const row = (counts[key] ??= { count: 0, total: 0 });
  row.count = Math.min(Number.MAX_SAFE_INTEGER, row.count + count);
  row.total = Math.min(Number.MAX_SAFE_INTEGER, row.total + total);
}
export function installDiagnostics() {
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return false;
    if (
      message?.op === "performanceSamples" &&
      sender.frameId === 0 &&
      sender.tab &&
      sender.url?.startsWith("https://kosmora.io/")
    ) {
      for (const key of metrics) {
        const row = message.samples?.[key];
        if (row) increment(key, row.count, row.total);
      }
      respond(true);
    } else if (
      message?.op === "performanceReport" &&
      sender.url?.split(/[?#]/)[0] === chrome.runtime.getURL("options.html")
    ) {
      if (message.reset) counts = {};
      const report = { ...counts };
      for (const key of ["Still stale after validation", "Unchanged price validations"])
        report[key] ??= { count: 0, total: 0 };
      const keys = ["fresh", "pending", "failed", "deferred"] as const;
      for (const key of keys) report["Visible prices · " + key] = { count: 0, total: 0 };
      void chrome.tabs
        .query({ url: "https://kosmora.io/*" })
        .then(async (tabs) => {
          await Promise.allSettled(
            tabs.map(async (tab) => {
              if (tab.id === undefined) return;
              const visible = await chrome.tabs.sendMessage(
                tab.id,
                { op: "visiblePrices" },
                { frameId: 0 },
              );
              for (const key of keys)
                if (Number.isSafeInteger(visible?.[key]) && visible[key] >= 0)
                  report["Visible prices · " + key].count += visible[key];
            }),
          );
        })
        .finally(() => respond(report));
      return true;
    }
    return false;
  });
}
