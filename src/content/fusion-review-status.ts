import { FUSION_REVIEW_GRID, isFusionPage } from "../kosmora/dom";
import { loadingStar, loadingStarCss } from "./loading-star";
import { el } from "./ui";

export const REVIEW_STATUS = "data-kosmore-review-status";

export class FusionReviewStatus {
  private timer?: ReturnType<typeof setTimeout>;
  private host?: HTMLElement;
  private ready = false;

  update(busy: boolean) {
    if (!busy || !isFusionPage()) {
      clearTimeout(this.timer);
      this.timer = undefined;
      this.ready = false;
      this.host?.remove();
      return;
    }
    if (!this.ready) {
      this.timer ??= setTimeout(() => {
        this.timer = undefined;
        this.ready = true;
        this.update(true);
      }, 120);
      return;
    }
    const grid = [...document.querySelectorAll<HTMLElement>(FUSION_REVIEW_GRID)].find(
      (node) => node.checkVisibility() && node.getClientRects().length,
    );
    const dialog = grid?.closest('dialog,[role="dialog"],[aria-modal="true"]');
    const heading =
      grid &&
      dialog &&
      [...dialog.querySelectorAll("h1,h2,h3,[role=heading]")].find((node) => !grid.contains(node));
    const anchor =
      heading ??
      grid ??
      [...document.querySelectorAll('button,[role="button"]')].find((button) => {
        const controlled = document.getElementById(button.getAttribute("aria-controls") ?? "");
        return (
          controlled?.querySelector(FUSION_REVIEW_GRID) ||
          /what goes|see them all and keep some/i.test(
            (button.getAttribute("aria-label") ?? "") + " " + button.textContent,
          )
        );
      });
    if (!anchor) {
      this.host?.remove();
      return;
    }
    if (!this.host) {
      const host = (this.host = el("span"));
      host.setAttribute(REVIEW_STATUS, "");
      host.setAttribute("data-loading", "");
      host.setAttribute("role", "status");
      host.setAttribute("aria-label", "Preparing What Goes cards.");
      host.title = "Preparing What Goes cards.";
      host
        .attachShadow({ mode: "open" })
        .append(
          el(
            "style",
            "",
            loadingStarCss +
              ":host{display:inline-block;pointer-events:none;color:#dec17f;margin-inline:5px}" +
              ".announcement{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}",
          ),
          loadingStar(),
          el("span", "announcement", host.title),
        );
    }
    if (anchor === heading) {
      if (this.host.parentElement !== heading) heading.append(this.host);
    } else if (anchor === grid) {
      if (grid.previousElementSibling !== this.host) grid.before(this.host);
    } else if (anchor.nextElementSibling !== this.host) anchor.after(this.host);
  }
}
