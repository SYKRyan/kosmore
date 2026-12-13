import type { GameClient } from "../kosmora/client";
import { observePage } from "./page-changes";
import { nextPackButton } from "./pack-opening-hotkeys";
import actionCss from "./pack-summary-actions.css?inline";
import { el } from "./ui";

interface Recap {
  href: string;
  excluded: Set<string>;
  count?: number;
  checkingCount?: boolean;
  countFailed?: boolean;
}

function readyPackLabel(count: number) {
  if (count >= 200) return "200+ packs ready";
  return `${count} ${count === 1 ? "pack" : "packs"} ready`;
}

export class RemainingPacks {
  private recap?: Recap;
  private label = el("p", "ko-mega-progress");
  private countText = el("span");
  private refreshButton = el("button");

  constructor(
    private client: GameClient,
    private enabled: () => boolean,
  ) {
    this.label.setAttribute("data-kosmore-remaining-packs", "");
    this.countText.ariaLive = "polite";
    this.refreshButton.type = "button";
    this.refreshButton.title = "Refresh available pack count";
    this.refreshButton.ariaLabel = this.refreshButton.title;
    this.refreshButton.addEventListener("click", (event) => {
      const recap = this.recap;
      if (
        !event.isTrusted ||
        !recap ||
        recap.href !== location.href ||
        recap.checkingCount ||
        !this.nextButton()
      )
        return;
      void this.checkCount(recap, true);
      this.refresh();
    });
    this.label.append(this.countText, this.refreshButton);
  }

  start() {
    document.head.append(el("style", "", actionCss));
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) {
        this.recap = undefined;
        this.refresh();
      }
    });
    this.client.onAccountChange(() => {
      this.recap = undefined;
      this.refresh();
    });
    observePage(() => this.refresh());
    this.refresh();
  }

  private nextButton() {
    if (!this.enabled() || location.pathname !== "/packs/open") return;
    const summary = document.querySelector(".ko-summary");
    const next = summary && nextPackButton(summary);
    if (next && !next.closest('[hidden], [inert], [aria-hidden="true"]')) return next;
  }

  refresh() {
    const next = this.nextButton();
    const params = new URLSearchParams(location.search);
    const shown = params.get("id") || params.get("resume") || params.get("batch");
    if (!next || !shown || params.get("replay") === "1") {
      this.label.remove();
      if (this.recap?.href !== location.href) this.recap = undefined;
      return;
    }
    if (this.recap?.href !== location.href) {
      const excluded = new Set(
        [shown, params.get("held") ?? ""].join(",").toLowerCase().split(","),
      );
      const recap: Recap = (this.recap = { href: location.href, excluded });
      void this.checkCount(recap);
    }
    const recap = this.recap;
    if (recap.count !== undefined || recap.countFailed) {
      const text =
        recap.countFailed || recap.count === undefined
          ? "Pack count unavailable"
          : readyPackLabel(recap.count);
      if (this.countText.textContent !== text) this.countText.textContent = text;
      this.refreshButton.disabled = !!recap.checkingCount;
      const stack = next.parentElement!;
      if (stack.lastElementChild !== this.label) stack.append(this.label);
    } else this.label.remove();
  }

  private async checkCount(recap: Recap, fresh = false) {
    recap.checkingCount = true;
    try {
      const ids = await this.client.readyPackIds(undefined, fresh);
      if (fresh || recap.count === undefined)
        recap.count = ids.filter((id) => !recap.excluded.has(id)).length;
      recap.countFailed = false;
    } catch {
      if (fresh || recap.count === undefined) {
        recap.count = undefined;
        recap.countFailed = true;
      }
    } finally {
      recap.checkingCount = false;
      if (this.recap === recap) this.refresh();
    }
  }

  inventory(ids: string[]) {
    const recap = this.recap;
    if (!recap || recap.href !== location.href) return;
    recap.count = ids.filter((id) => !recap.excluded.has(id)).length;
    recap.countFailed = false;
    this.refresh();
  }
}
