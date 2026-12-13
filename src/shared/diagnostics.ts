export const nativeFeatures = [
  "collection views",
  "focus",
  "tooltip",
  "overlays",
  "copy verification",
  "albums",
  "pack inventory",
  "sales",
  "friends",
  "trade",
  "navigation",
] as const;
export type NativeFeature = (typeof nativeFeatures)[number];

export const metrics = [
  "Display cache hits",
  "Merged reads",
  "Native 429",
  "Game 429",
  "Cooldown ms",
  "Suppressed reads",
  "Invalid JSON",
  "Failed responses",
  "Game response failures",
  "Game parsing failures",
  "Invalid observations",
  "Market missing",
  "Market age ms",
  "Private listings missing",
  "Private listings age ms",
  "Price recovery ms",
  "Still stale after validation",
  "Overlay ms",
  "Tooltip ms",
] as const;
export type Metric = (typeof metrics)[number];
export type Counts = Record<string, { count: number; total: number }>;
const pending: Counts = {};
let timer: ReturnType<typeof setTimeout> | undefined;
export function measure(key: Metric, value = 1, count = 1) {
  if (!globalThis.chrome?.runtime?.id) return;
  const row = (pending[key] ??= { count: 0, total: 0 });
  row.count += count;
  row.total += Math.max(0, Math.round(value));
  timer ??= setTimeout(() => {
    timer = undefined;
    const samples = { ...pending };
    for (const key of Object.keys(pending)) delete pending[key];
    try {
      void chrome.runtime.sendMessage({ op: "performanceSamples", samples }).catch(() => {});
    } catch {}
  }, 250);
}
export function endpoint(path: string) {
  const prefix = [
    "/me/auctions",
    "/me/families",
    "/me",
    "/atlas/families",
    "/families",
    "/friends",
    "/albums",
    "/collection",
    "/talents3",
    "/openings",
    "/packs/inventory",
    "/packs",
    "/market",
    "/trade",
    "/gifts",
  ].find((p) => path === p || path.startsWith(p + "/") || path.startsWith(p + "?"));
  return prefix ?? "other";
}
