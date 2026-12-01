import labelCss from "./kosmore-label.css?inline";
import { el } from "./ui";
import { loadingStar, loadingStarCss } from "./loading-star";

export const PACK_SUMMARY_STATUS_ATTR = "data-kosmore-pack-summary-status";

export function packSummaryStatus(grid: HTMLElement) {
  const host = el("div");
  host.setAttribute(PACK_SUMMARY_STATUS_ATTR, "");
  const style = el(
    "style",
    "",
    labelCss + loadingStarCss +
      `
    :host { display: block; margin: 0 0 6px; text-align: start; }
    .kosmore-label { display: inline-block; }
    .kosmore-star {
      margin-inline-end: 5px;
      font-size: inherit;
    }
    .loading { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    :host(:not([data-loading])) .kosmore-label { color: #86efac; }
    :host([data-cooldown="first"]) .kosmore-label { color: #fdba74; }
    :host([data-cooldown="repeated"]) .kosmore-label { color: #fca5a5; }
  `,
  );
  const label = el("span", "kosmore-label");
  label.append(loadingStar(), el("span", "", "KosMore"));
  const status = el("span", "loading");
  status.setAttribute("role", "status");
  host.attachShadow({ mode: "open" }).append(style, label, status);
  let cooldownUntil = 0;

  return {
    grid,
    host,
    rateLimited(retryAt: number, startedAt = 0) {
      if (!host.hasAttribute("data-loading") || retryAt <= cooldownUntil)
        return;
      // Requests already in flight when the queue paused share the first cooldown.
      const repeated =
        (cooldownUntil > 0 && startedAt >= cooldownUntil) ||
        host.dataset.cooldown === "repeated";
      cooldownUntil = retryAt;
      host.dataset.cooldown = repeated ? "repeated" : "first";
      status.textContent = repeated
        ? "Rate limited again. Waiting to retry card overlays…"
        : "Rate limited. Waiting to retry card overlays…";
    },
    setLoading(loading: boolean) {
      if (loading === host.hasAttribute("data-loading")) return;
      host.toggleAttribute("data-loading", loading);
      if (loading) {
        status.textContent = "Loading card overlays…";
      } else {
        host.removeAttribute("data-cooldown");
        cooldownUntil = 0;
        status.textContent = "";
      }
    },
  };
}
