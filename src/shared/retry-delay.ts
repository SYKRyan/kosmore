/** Return a delay in milliseconds. Retry-After takes priority over a JSON hint. */
export function retryDelay(header: string | null, hint?: unknown, fallbackMs = 15_000) {
  const value = header?.trim();
  const delay =
    value && /^\d+(?:\.\d+)?$/.test(value)
      ? Number(value) * 1000
      : value
        ? Date.parse(value) - Date.now()
        : NaN;
  if (Number.isFinite(delay) && delay > 0) return Math.max(1000, delay);
  return typeof hint === "number" && Number.isFinite(hint) && hint > 0
    ? Math.max(1000, hint * 1000)
    : fallbackMs;
}
