import { contextKey, resolveCard } from "../kosmora/dom";
import { isTyping, PACK_OPENING, shortcutFromEvent, shortcutKey } from "../shared/hotkeys";
import type { CardContext, Settings } from "../shared/types";
import { BEFORE_PACK_CARD_FOCUS } from "../shared/page-relay";
import { observePage } from "./page-changes";

export const PACK_FOCUS = "data-kosmore-pack-focus";
const FOCUS_COLOR = "#f9e6b6";
const FOCUS_STAR = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12"><path fill="${FOCUS_COLOR}" d="M6 0Q7 5 12 6Q7 7 6 12Q5 7 0 6Q5 5 6 0Z"/></svg>`,
)}`;
const MODAL = 'dialog[open], [aria-modal="true"]:not(dialog)';
const SUMMARY = ".ko-summary";
const FOUND_PACK_CONTINUE = "button.ko-drop-btn";
const FOUND_PACK_TYPES = ["ko-drop-rogue", "ko-drop-mega"] as const;
const GRID_CARD = ".ko-grid > li > button.ko-grid-open";
const GRID_MORE = ".ko-grid-more";
const SEALED_PACK = ".ko-pack-intro, .ko-pack-ready";
const READY_PACK = ".ko-pack-ready:not(.ko-pack-hold)";
const REVEAL_TABLE = ".ko-table:not(.ko-table-ahead)";
const REVEALED_CARD = ".ko-card.ko-beat-shown";
const REVEAL = ".ko-scene:not(.ko-summary-scene)";
const SKIP = "button.ko-skip:not(.ko-later):not(.ko-talents)";
const SKIP_WARNING = ".ko-skip-note, [data-testid='skip-note']";
const PACKS_PATH = "/packs";
const OPENING_PATH = "/packs/open";
const PACK_SPREE = '.inv-head button[data-testid="t3-spree"]';
const READY_INVENTORY_PACK = '.inv-grid a:is(.inv-pack.inv-ready, .inv-open)[href^="/packs/open?"]';
export function nextPackButton(summary: Element) {
  return [
    ...summary.querySelectorAll<HTMLButtonElement>(".op-actions-stack > button.btn-gold.btn-lg"),
  ].find((button) =>
    /\bnext\s+(?:pack|\d+\s+packs?)\b/i.test(
      button.getAttribute("aria-label") || button.textContent || "",
    ),
  );
}
const BACK_TO_PACKS = '.op-actions-stack > a.btn-gold.btn-lg[href="/packs"]';
const AUTO_SKIP_PREFIX = "kosmore.autoSkipOpening.";
const MODIFIER_KEYS = new Set([
  "Alt",
  "AltGraph",
  "CapsLock",
  "Control",
  "Fn",
  "FnLock",
  "Meta",
  "NumLock",
  "ScrollLock",
  "Shift",
  "Symbol",
  "SymbolLock",
]);

function visible(element: HTMLElement): boolean {
  return (
    !element.closest('[hidden], [inert], [aria-hidden="true"]') &&
    element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility === "visible"
  );
}
function available(element: HTMLElement): boolean {
  return visible(element) && !element.matches(':disabled, [aria-disabled="true"]');
}
function control(root: ParentNode, selector: string) {
  return [...root.querySelectorAll<HTMLElement>(selector)].find(available);
}
function nextInventoryPack() {
  const spree = document.querySelector<HTMLButtonElement>(PACK_SPREE);
  if (spree && available(spree)) return spree;
  // A second press while Kosmora is opening a batch must not start a single pack.
  if (spree?.disabled && spree.querySelector(".spinner")) return;
  return control(document, READY_INVENTORY_PACK);
}
function modal() {
  const dialogs = [...document.querySelectorAll<HTMLElement>(MODAL)].filter(visible);
  return dialogs.filter((dialog) => dialog.matches(":modal")).at(-1) ?? dialogs.at(-1);
}
function gridCards(summary: HTMLElement): HTMLElement[] {
  return [...summary.querySelectorAll<HTMLElement>(GRID_CARD)].filter(available);
}

function foundPackKind(dialog: Element | null | undefined) {
  if (!dialog?.matches(`${SUMMARY} .ko-drop`)) return;
  return FOUND_PACK_TYPES.find((kind) => dialog.classList.contains(kind));
}

export class PackOpeningHotkeys {
  private focusStyle = document.createElement("style");
  private url = location.href;
  private focused?: HTMLElement;
  private reveal?: {
    scene: HTMLElement;
    previous?: string;
    advance?: "tear" | "firstCard";
  };
  private batch?: {
    summary: HTMLElement;
    index: number | "last";
    count: number;
    timer: ReturnType<typeof setTimeout>;
  };
  private handledKey?: string;
  private revealedOpening?: string;
  private summaryFocus?: {
    opening: string | HTMLElement;
    summary: HTMLElement;
    pending: boolean;
    requiresPinnedTooltip: boolean;
    manualSelection: boolean;
    card?: HTMLElement;
  };
  private nativeFocusInput?: Event;
  private skipAttempts = new Set<string>();
  private autoDismissedDrops = new WeakMap<HTMLElement, Set<string>>();
  private nextPackSkip?: {
    sourceId: string;
    targetId?: string;
    expires: number;
  };

  constructor(
    private settings: () => Settings,
    private showTooltip: (context: CardContext) => void,
    private closeTooltip: () => void,
    private beforeActivate: () => void,
    private insideTooltip: (element: Element) => boolean,
    private pinnedTooltipVisible: () => boolean,
  ) {}

  start() {
    const style = this.focusStyle;
    style.id = "kosmore-pack-hotkeys-style";
    const focusedSummaryButton = `button.ko-grid-open:is([${PACK_FOCUS}], :focus-visible)`;
    const summaryGrid = `${SUMMARY} .ko-grid`;
    const visibleCard = 'li:not([hidden], [aria-hidden="true"], [inert])';
    const multiCardGrid = `${summaryGrid}:has(> ${visibleCard} ~ ${visibleCard})`;
    const focusedSummaryFace = `${multiCardGrid} > li:has(> ${focusedSummaryButton}) .kc-article`;
    const summaryButtonWithoutFace = `${multiCardGrid} > li:not(:has(.kc-article)) > ${focusedSummaryButton}`;
    const outlinedCard = `${focusedSummaryFace}, ${summaryButtonWithoutFace}`;
    style.textContent = `
      ${summaryGrid} > li > ${focusedSummaryButton},
      ${REVEAL} ${REVEALED_CARD}[${PACK_FOCUS}] {
        outline: none !important;
      }
      ${outlinedCard} {
        outline: 3px solid ${FOCUS_COLOR} !important;
        outline-offset: 3px;
      }
      /* Let Kosmora's card positioning take precedence. */
      :where(${outlinedCard}) {
        position: relative;
      }
      :is(${outlinedCard})::after {
        content: "";
        position: absolute;
        z-index: 1;
        left: 50%;
        top: -4.5px;
        transform: translate(-50%, -50%);
        box-sizing: border-box;
        width: 18px;
        height: 18px;
        border: 2px solid ${FOCUS_COLOR};
        border-radius: 50%;
        background: #211831 url("${FOCUS_STAR}") center / 12px 12px no-repeat;
        pointer-events: none;
      }
    `;
    this.setEnabled(this.settings().packOpeningsEnabled);
    document.head.append(style);
    // A found-pack prompt gets first refusal before navigation shortcuts.
    window.addEventListener("keydown", this.onKeyDown, true);
    window.addEventListener("click", this.onPackClick, true);
    window.addEventListener(
      "pointerdown",
      (event) => {
        if (
          this.summaryFocus?.manualSelection &&
          event.target instanceof Element &&
          event.target.closest(".ko-grid > li:first-child")
        )
          this.allowNativeFocus(event);
      },
      true,
    );
    window.addEventListener(BEFORE_PACK_CARD_FOCUS, this.beforePageCardFocus, true);
    document.addEventListener("focusin", this.onFocusIn, true);
    document.addEventListener(
      "focusout",
      (event) => {
        const card = this.focused;
        if (!card || this.keepsFocus(event.relatedTarget)) return;
        // During a native focus transfer, activeElement can still be the body
        // when the focusout event and its microtasks run.
        requestAnimationFrame(() => {
          if (this.focused === card && !this.hasFocus()) this.clearFocus();
        });
      },
      true,
    );
    window.addEventListener("pagehide", () => {
      this.nextPackSkip = undefined;
      this.revealedOpening = undefined;
      this.summaryFocus = undefined;
      this.reset();
    });
    observePage(() => this.pageChanged());
    this.pageChanged();
  }

  setEnabled(enabled: boolean) {
    this.focusStyle.media = enabled ? "all" : "not all";
    if (enabled) return;
    this.nextPackSkip = undefined;
    this.summaryFocus = undefined;
    this.revealedOpening = undefined;
    this.handledKey = undefined;
    this.reset();
  }

  reset() {
    this.url = location.href;
    this.cancelHotkeyActions();
    this.clearFocus();
  }

  cancelHotkeyActions() {
    this.reveal = undefined;
    this.cancelBatch();
  }

  restoreCardFocus() {
    if (this.focused && available(this.focused)) this.focused.focus({ preventScroll: true });
  }

  keepFocusOnRecap(previous: URL, current: CardContext | null) {
    const recap = new URL(location.href);
    const openingId = this.openingId(previous.searchParams);
    if (
      (!(this.focused?.isConnected && this.focused.closest(SUMMARY)) &&
        !(current?.surface === "summary" && current.anchor.isConnected)) ||
      previous.pathname !== OPENING_PATH ||
      recap.pathname !== OPENING_PATH ||
      previous.searchParams.get("recap") === "1" ||
      recap.searchParams.get("recap") !== "1" ||
      (openingId && openingId !== this.openingId(recap.searchParams))
    )
      return false;
    this.url = recap.href;
    return true;
  }

  inspectSummaryCard(target: Element) {
    if (location.pathname !== OPENING_PATH || !this.settings().packOpeningsEnabled) return;
    // A grid slot is interactive before its card data or tooltip is ready.
    const tile = target.closest(".ko-grid > li");
    const summary = tile?.closest<HTMLElement>(SUMMARY);
    if (summary && tile?.previousElementSibling)
      this.cancelSummaryFocus(summary).manualSelection = true;
  }

  // Tab and a pointer press can intentionally focus the first button. Allow
  // their native default action without rearming autofocus for this opening.
  private allowNativeFocus(event: Event) {
    this.nativeFocusInput = event;
    setTimeout(() => {
      if (this.nativeFocusInput === event) this.nativeFocusInput = undefined;
    }, 0);
  }

  private beforePageCardFocus = (event: Event) => {
    const target = event.target;
    if (!(target instanceof HTMLButtonElement)) return;
    if (target.matches(FOUND_PACK_CONTINUE)) {
      if (this.autoDismissEnabled() && foundPackKind(target.closest(MODAL))) event.preventDefault();
      return;
    }
    if (this.nativeFocusInput || !this.summaryFocus?.manualSelection) return;
    const summary = target.closest<HTMLElement>(SUMMARY);
    if (
      summary?.querySelector(GRID_CARD) === target &&
      this.summaryFocusFor(summary).manualSelection
    )
      event.preventDefault();
  };

  private onFocusIn = (event: FocusEvent) => {
    if (!this.settings().packOpeningsEnabled) return;
    if (event.target instanceof Element && !this.keepsFocus(event.target)) {
      if (location.pathname === OPENING_PATH) {
        const drop = event.target.closest(".ko-drop");
        const summary = document.querySelector<HTMLElement>(SUMMARY);
        if (drop) this.deferFocusForDrop(drop);
        else if (summary) {
          const focus = this.cancelSummaryFocus(summary);
          if (event.target.closest(".ko-grid > li:not(:first-child)")) focus.manualSelection = true;
        }
      }
      this.cancelBatch();
      this.reveal = undefined;
      this.clearFocus();
    }
  };

  private onKeyDown = (event: KeyboardEvent) => {
    const inventory = location.pathname === PACKS_PATH;
    if (!inventory && location.pathname !== OPENING_PATH) return;
    if (document.querySelector("[data-kosmore-history]")) return;
    if (
      event.target instanceof Element &&
      event.target.closest(
        "[data-kosmore-history],[data-kosmore-pack-summary-status],[data-kosmore-history-nav],[data-kosmore-relist]",
      )
    )
      return;
    if (this.summaryFocus?.manualSelection && event.key === "Tab") this.allowNativeFocus(event);
    const settings = this.settings();
    if (
      !settings.hotkeysEnabled ||
      !settings.packOpeningsEnabled ||
      !settings.packOpeningHotkeysEnabled ||
      event.target === window ||
      event.defaultPrevented ||
      event.isComposing ||
      isTyping(event)
    )
      return;
    if (event.repeat) {
      if (this.handledKey === event.code) this.consume(event);
      return;
    }
    this.handledKey = undefined;
    const shortcut = shortcutFromEvent(event, true);
    const key = shortcut && shortcutKey(shortcut);
    const action =
      key &&
      PACK_OPENING.find(({ id }) => {
        const binding = settings.packOpeningHotkeys[id];
        return binding && shortcutKey(binding) === key;
      })?.id;
    if (inventory) {
      if (action === "nextPack" && !modal()) this.activate(event, nextInventoryPack());
      return;
    }
    if (!action && !settings.anyKeyDismissesFoundPack) return;

    const dialog = modal();
    if (dialog && !this.dismissFoundPackAutomatically(dialog)) {
      if (
        dialog.matches(`${SUMMARY} .ko-drop`) &&
        (settings.anyKeyDismissesFoundPack
          ? !MODIFIER_KEYS.has(event.key)
          : action === "dismissFoundPack")
      )
        this.activate(event, control(dialog, FOUND_PACK_CONTINUE));
      return;
    }
    if (!action) return;
    if (this.url !== location.href && !this.keepFocusOnRecap(new URL(this.url), null)) this.reset();
    this.cancelBatch();

    const summary = control(document, SUMMARY);
    if (action === "seeCard") {
      const card = this.focused && this.hasFocus() ? this.focused : document.activeElement;
      if (
        !(card instanceof HTMLElement) ||
        !available(card) ||
        !card.matches(`${SUMMARY} ${GRID_CARD}, ${REVEAL} ${REVEALED_CARD}`)
      )
        return;
      const context = resolveCard(card);
      if (!context) return;
      const href = `/card/${context.subjectId}`;
      const link = [...context.anchor.querySelectorAll<HTMLAnchorElement>("a[href]")].find(
        (anchor) =>
          anchor.origin === location.origin && anchor.pathname === href && available(anchor),
      );
      if (link) {
        this.activate(event, link);
      } else {
        this.consume(event);
        this.beforeActivate();
        location.assign(href);
      }
      return;
    }
    if (summary) {
      if (action === "nextPack") {
        const next = nextPackButton(summary);
        this.activate(event, next && available(next) ? next : control(summary, BACK_TO_PACKS));
      } else if (action === "share")
        this.activate(event, control(summary, ".op-actions button.op-share"));
      else if (action === "home")
        this.activate(event, control(summary, '.op-actions a[href="/home"]'));
      else if (
        action === "focusFirstCard" ||
        action === "focusLastCard" ||
        action === "nextCard" ||
        action === "previousCard"
      ) {
        const cards = gridCards(summary);
        const current = cards.indexOf(this.focused ?? (document.activeElement as HTMLElement));
        const index =
          action === "focusFirstCard"
            ? 0
            : action === "focusLastCard"
              ? "last"
              : action === "nextCard"
                ? current + 1
                : current < 0
                  ? "last"
                  : Math.max(0, current - 1);
        if (cards.length) {
          this.consume(event);
          this.cancelSummaryFocus(summary).manualSelection = true;
          this.focusGridCard(summary, cards, index);
        }
      }
      return;
    }
    const scene = control(document, REVEAL);
    if (!scene) return;
    if (action === "skipOpening") this.activate(event, control(scene, SKIP));
    else if (action === "later") this.activate(event, control(scene, "button.ko-skip.ko-later"));
    else if (action === "nextCard" && control(scene, `${SEALED_PACK}, ${REVEAL_TABLE}`)) {
      this.consume(event);
      const shown = control(scene, REVEALED_CARD);
      const context = shown && resolveCard(shown);
      this.clearFocus();
      this.beforeActivate();
      this.reveal = {
        scene,
        previous: context ? contextKey(context) : undefined,
        advance: control(scene, SEALED_PACK) ? "tear" : undefined,
      };
      if (this.reveal.advance) this.updateReveal();
      else this.advanceReveal();
    }
  };

  private advanceReveal() {
    // Kosmora handles pointer gestures and the equivalent key on the window.
    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        code: "ArrowRight",
        cancelable: true,
      }),
    );
  }

  private updateReveal() {
    const reveal = this.reveal;
    if (!reveal) return;
    const { scene } = reveal;
    if (!scene.isConnected || !scene.matches(REVEAL)) {
      this.reveal = undefined;
      return;
    }
    if (reveal.advance === "tear") {
      if (control(scene, READY_PACK)) {
        reveal.advance = "firstCard";
        this.advanceReveal();
      }
      return;
    }
    const table = control(scene, REVEAL_TABLE);
    if (!table) return;
    const shown = control(table, REVEALED_CARD);
    const context = shown && resolveCard(shown);
    if (shown && context && contextKey(context) !== reveal.previous) {
      this.reveal = undefined;
      this.focusCard(shown, context, "pinned");
    } else if (reveal.advance === "firstCard" && control(table, ".ko-card.ko-beat-idle")) {
      reveal.advance = undefined;
      this.advanceReveal();
    }
  }

  private onPackClick = (event: MouseEvent) => {
    if (
      !this.settings().packOpeningsEnabled ||
      location.pathname !== OPENING_PATH ||
      !(event.target instanceof Element)
    )
      return;
    const openingId = this.openingId(new URLSearchParams(location.search));
    const skip = event.target.closest(SKIP);
    if ((skip ?? event.target.closest("button.ko-skip.ko-later"))?.closest(REVEAL)) {
      this.reveal = undefined;
      if (skip && openingId) this.recordSkip(openingId);
    }
    if (event.target.closest(`${SUMMARY} ${BACK_TO_PACKS}`)) this.nextPackSkip = undefined;
    const summary = event.target.closest(SUMMARY);
    const next = summary && nextPackButton(summary);
    // Both mouse and the Next Pack hotkey activate the same native button.
    if (
      next &&
      next.contains(event.target) &&
      available(next) &&
      !event.defaultPrevented &&
      this.settings().autoSkipOpening &&
      !modal()
    ) {
      this.nextPackSkip = { sourceId: openingId, expires: Date.now() + 15_000 };
    }
  };

  private openingId(params: URLSearchParams) {
    return (params.get("id") ?? params.get("resume") ?? "").toLowerCase();
  }

  private recordSkip(openingId: string) {
    if (this.skipAttempts.has(openingId)) return;
    this.skipAttempts.add(openingId);
    // Keep the attempt one-shot across reloads in this tab.
    try {
      sessionStorage.setItem(AUTO_SKIP_PREFIX + openingId, "1");
    } catch {
      // The in-memory guard still covers this document.
    }
  }

  private autoSkip() {
    const pending = this.nextPackSkip;
    if (!pending) return;
    if (location.pathname !== OPENING_PATH || !this.settings().autoSkipOpening) {
      this.nextPackSkip = undefined;
      return;
    }
    const params = new URLSearchParams(location.search);
    const openingId = this.openingId(params);
    if (!pending.targetId) {
      if (Date.now() >= pending.expires) {
        this.nextPackSkip = undefined;
        return;
      }
      if (!params.has("id") || !openingId || openingId === pending.sourceId) return;
      pending.targetId = openingId;
    }
    if (
      openingId !== pending.targetId ||
      params.get("replay") === "1" ||
      params.get("recap") === "1" ||
      this.skipAttempts.has(openingId)
    ) {
      this.nextPackSkip = undefined;
      return;
    }
    try {
      if (sessionStorage.getItem(AUTO_SKIP_PREFIX + openingId)) {
        this.nextPackSkip = undefined;
        return;
      }
    } catch {
      // Storage may be unavailable. Fall back to the in-memory guard.
    }
    const scene = control(document, REVEAL);
    if (!scene) return;
    if (
      scene.querySelector(SKIP_WARNING) ||
      modal() ||
      control(scene, ".ko-pack-burst, .ko-table:not(.ko-table-ahead)")
    ) {
      this.nextPackSkip = undefined;
      return;
    }
    if (!control(scene, ".ko-pack-intro, .ko-pack-ready")) return;
    const skip = control(scene, SKIP);
    if (!skip) return;
    // Record before clicking. Kosmora may show a warning and keep this scene open.
    this.nextPackSkip = undefined;
    // Kosmora's native Skip handler only protects rare openings with reveal hints on.
    if (scene.dataset.hints !== "on") return;
    this.recordSkip(openingId);
    this.beforeActivate();
    skip.click();
  }

  private consume(event: KeyboardEvent) {
    this.handledKey = event.code;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  private autoDismissEnabled() {
    const { packOpeningsEnabled, autoDismissFoundPack } = this.settings();
    return location.pathname === OPENING_PATH && packOpeningsEnabled && autoDismissFoundPack;
  }

  dismissFoundPackAutomatically(dialog?: HTMLElement) {
    if (!this.autoDismissEnabled()) return false;
    dialog ??= modal();
    const kind = foundPackKind(dialog);
    if (!dialog || !kind) return false;
    const summary = dialog.closest<HTMLElement>(SUMMARY)!;
    const dismissed = this.autoDismissedDrops.get(summary) ?? new Set<string>();
    if (dismissed.has(kind)) return true;
    const button = control(dialog, FOUND_PACK_CONTINUE);
    if (!button) return false;
    // Kosmora can reuse the same dialog element for the next reward.
    dismissed.add(kind);
    this.autoDismissedDrops.set(summary, dismissed);
    // Continue only acknowledges the reward. The same summary stays open.
    button.click();
    return true;
  }

  private activate(event: KeyboardEvent, target?: HTMLElement) {
    if (!target) return;
    this.consume(event);
    this.reset();
    this.beforeActivate();
    target.click();
  }

  private hasFocus() {
    return this.keepsFocus(document.activeElement);
  }

  private keepsFocus(target: EventTarget | null) {
    return target instanceof Element && (target === this.focused || this.insideTooltip(target));
  }

  private clearFocus() {
    if (!this.focused) return;
    this.focused.removeAttribute(PACK_FOCUS);
    this.focused = undefined;
    this.closeTooltip();
  }

  private focusCard(
    card: HTMLElement,
    context = resolveCard(card),
    tooltip: "always" | "pinned" = "always",
  ) {
    if (this.focused !== card) this.focused?.removeAttribute(PACK_FOCUS);
    this.focused = card;
    card.setAttribute(PACK_FOCUS, "");
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (context && (tooltip === "always" || this.pinnedTooltipVisible())) this.showTooltip(context);
    else this.closeTooltip();
  }

  private deferFocusForDrop(target: Element) {
    const summary = target.closest<HTMLElement>(SUMMARY);
    const focus = this.summaryFocus;
    if (
      focus?.card &&
      focus.card === this.focused &&
      summary?.contains(focus.card) &&
      target.closest(".ko-drop")
    ) {
      focus.pending = true;
    }
  }

  private summaryFocusFor(summary: HTMLElement) {
    // A recap URL update or replacement summary can still be the same opening.
    const openingId = this.summaryOpeningId();
    const previous = this.summaryFocus;
    if (
      previous &&
      (previous.opening === openingId ||
        (previous.summary === summary && (!openingId || previous.opening === summary)) ||
        (typeof previous.opening === "string" && openingId.split(",").includes(previous.opening)))
    ) {
      previous.summary = summary;
      if (openingId) previous.opening = openingId;
      return previous;
    }
    const fromReveal = this.revealedOpening === openingId;
    this.revealedOpening = undefined;
    this.summaryFocus = {
      opening: openingId || summary,
      summary,
      pending: fromReveal || this.pinnedTooltipVisible(),
      requiresPinnedTooltip: !fromReveal,
      manualSelection: false,
    };
    return this.summaryFocus;
  }

  private summaryOpeningId() {
    const params = new URLSearchParams(location.search);
    return params.get("batch")?.toLowerCase() || this.openingId(params);
  }

  private cancelSummaryFocus(summary: HTMLElement) {
    const focus = this.summaryFocusFor(summary);
    focus.pending = false;
    focus.card = undefined;
    return focus;
  }

  private focusSummary() {
    if (location.pathname !== OPENING_PATH) {
      this.revealedOpening = undefined;
      this.summaryFocus = undefined;
      return;
    }
    const summary = document.querySelector<HTMLElement>(SUMMARY);
    if (!summary) {
      const scene = control(document, REVEAL);
      if (!scene) return;
      const opening = this.summaryOpeningId();
      if (opening !== this.revealedOpening)
        this.revealedOpening = control(scene, REVEALED_CARD) ? opening : undefined;
      return;
    }
    const focus = this.summaryFocusFor(summary);
    if (focus.requiresPinnedTooltip && !this.pinnedTooltipVisible()) {
      focus.pending = false;
      focus.card = undefined;
      return;
    }
    if (!focus.pending && focus.card !== this.focused) return;
    const dialog = modal();
    if (dialog) {
      this.deferFocusForDrop(dialog);
      return;
    }
    if (!focus.pending) return;
    const card = summary.querySelector<HTMLElement>(GRID_CARD);
    const activeTile = document.activeElement?.closest(".ko-grid > li");
    if (activeTile && summary.contains(activeTile) && !activeTile.contains(card)) {
      this.cancelSummaryFocus(summary);
      return;
    }
    const context = card && available(card) && resolveCard(card);
    if (!context) return;
    focus.card = card;
    focus.pending = false;
    this.focusCard(card, context, "pinned");
  }

  private cancelBatch() {
    if (this.batch) clearTimeout(this.batch.timer);
    this.batch = undefined;
  }

  private focusGridCard(summary: HTMLElement, cards: HTMLElement[], index: number | "last") {
    // Kosmora's intersection marker is intentionally hidden from assistive technology.
    const sentinel = summary.querySelector<HTMLElement>(GRID_MORE);
    if ((index === "last" || index >= cards.length) && sentinel) {
      this.batch = {
        summary,
        index,
        count: cards.length,
        timer: setTimeout(() => {
          this.cancelBatch();
          this.focused?.scrollIntoView({ block: "nearest" });
        }, 2000),
      };
      sentinel.scrollIntoView({ block: "nearest" });
      return;
    }
    const card = cards[index === "last" ? cards.length - 1 : Math.min(index, cards.length - 1)];
    if (card) {
      const focus = this.summaryFocusFor(summary);
      focus.manualSelection = card !== summary.querySelector(GRID_CARD);
      this.focusCard(card);
    }
  }

  private pageChanged() {
    if (!this.settings().packOpeningsEnabled) return;
    this.autoSkip();
    // The page may leave the acknowledged dialog mounted until its next render.
    if (this.dismissFoundPackAutomatically()) return;
    this.focusSummary();
    if (location.pathname !== OPENING_PATH && this.url === location.href) return;
    if (!this.focused && !this.reveal && !this.batch) return;
    if (
      (this.url !== location.href && !this.keepFocusOnRecap(new URL(this.url), null)) ||
      modal()
    ) {
      this.reset();
      return;
    }
    if (this.focused && (!available(this.focused) || !this.hasFocus())) this.clearFocus();
    this.updateReveal();
    if (this.batch) {
      const { summary, index, count } = this.batch;
      const cards = gridCards(summary);
      if (!available(summary)) this.cancelBatch();
      else if (cards.length !== count || !summary.querySelector(GRID_MORE)) {
        this.cancelBatch();
        this.focusGridCard(summary, cards, index);
      }
    }
  }
}
