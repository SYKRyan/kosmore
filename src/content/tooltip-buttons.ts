import {
  cardOverlayCandidates,
  overlayContext,
  cardOverlaysAllowed,
  contextKey,
  FUSION_REVIEW_GRID,
  inFusionReview,
  isFusionPage,
  resolveCard,
  topDialog,
  MARKET_ACTIVITY_LINK,
  MARKET_ACTIVITY_ROW,
} from "../kosmora/dom";
import type { CardContext, Settings } from "../shared/types";
import { settingsForPage } from "../shared/page-settings";
import { affected, observePage, type PageChanges } from "./page-changes";
import { el } from "./ui";
import logo from "./kosmora-logo.svg?raw";

interface Entry {
  root: HTMLElement;
  context: CardContext;
  key: string;
  host: HTMLElement;
  mount: HTMLElement;
  button: HTMLButtonElement;
  resize?: ResizeObserver;
}
interface Mount {
  count: number;
  position?: { value: string; priority: string };
}
const ISOLATE = "data-kosmore-tooltip-isolate";
const PAINT_BUDGET_MS = 4;
const LOGO = `data:image/svg+xml,${encodeURIComponent(logo)}`;
const STYLE = `
:host{all:initial;position:absolute;display:block;width:44px;height:44px;left:-14px;bottom:-14px;z-index:20;pointer-events:none}
:host([data-inset]){left:0;bottom:0}
button{all:initial;box-sizing:border-box;display:grid;place-items:center;width:44px;height:44px;padding:4px;border-radius:50%;pointer-events:auto;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
button[hidden]{display:none}
img{display:block;box-sizing:border-box;width:36px;height:36px;background:#171027;border-radius:50%;box-shadow:0 2px 6px #0009;pointer-events:none}
button:hover img{filter:brightness(1.15)}
button:focus-visible{outline:2px solid #f3dda8;outline-offset:1px}
`;

/** Local absolute anchors scroll with their cards, without scroll-event positioning. */
export class TooltipButtons {
  private entries = new Map<HTMLElement, Entry>();
  private mounts = new Map<HTMLElement, Mount>();
  private settings?: Settings;
  private poppedOut = false;
  private pending = new Map<HTMLElement, IntersectionObserver>();
  private visible = new Set<HTMLElement>();
  private nearby = new Set<HTMLElement>();
  private nearObservers = new WeakMap<
    Element | Document,
    { height: number; observer: IntersectionObserver }
  >();
  private visibility = this.priorityObserver(this.visible);
  private frame = 0;
  private dialog?: HTMLDialogElement;
  private sheet = new CSSStyleSheet();
  constructor(private open: (context: CardContext) => void) {
    this.sheet.replaceSync(STYLE);
  }
  start() {
    // An owned attribute keeps creating buttons from triggering page-wide style mutation scans.
    document.head.append(el("style", "", `[${ISOLATE}]{isolation:isolate!important}`));
    observePage((changes) => this.scan(changes));
    window.addEventListener("resize", () => this.scan());
    window.addEventListener("popstate", () => this.scan());
  }
  setSettings(settings: Settings) {
    this.settings = settings;
    this.scan();
  }
  setPoppedOut(active: boolean) {
    this.poppedOut = active;
    this.scan();
  }
  contains(target: Element) {
    return !!target.closest("[data-kosmore-tooltip-buttons]");
  }
  focus(context: CardContext) {
    const entry = this.entryFor(context);
    if (entry && !entry.button.hidden) entry.button.focus({ preventScroll: true });
  }
  blocksHover(context: CardContext) {
    // Review cards can receive pointer or focus events before the grid scan reaches them.
    if (context.fromPackHistory || inFusionReview(context.anchor))
      return this.usesButton(context.anchor);
    const entry = this.entryFor(context);
    return !!entry?.host.isConnected && !entry.button.hidden;
  }
  private entryFor(context: CardContext) {
    return [...this.entries.values()].find(
      (entry) => entry.context.anchor === context.anchor && entry.key === contextKey(context),
    );
  }
  usesButton(anchor: Element, settings = this.settings) {
    if (
      settings?.fusionSettingsEnabled &&
      settings.fusionReviewOverlayButton &&
      inFusionReview(anchor)
    )
      return !(this.poppedOut && settings.fusionReviewOverlayButtonDisableWhenPoppedOut);
    return !!settings?.useOverlayButtonInsteadOfHover;
  }
  private enabled() {
    return (
      this.settings &&
      settingsForPage(this.settings, location.pathname).enabled &&
      (this.settings.useOverlayButtonInsteadOfHover ||
        (this.settings.fusionSettingsEnabled &&
          this.settings.fusionReviewOverlayButton &&
          !(this.poppedOut && this.settings.fusionReviewOverlayButtonDisableWhenPoppedOut) &&
          isFusionPage()))
    );
  }
  private contextOf(root: HTMLElement) {
    if (location.pathname === "/market" && root.matches(MARKET_ACTIVITY_ROW)) {
      const link = root.querySelector<HTMLAnchorElement>(MARKET_ACTIVITY_LINK);
      return link ? resolveCard(link) : null;
    }
    if (root.matches(".bsell-thumb"))
      return location.pathname === "/market/sell/batch" ? resolveCard(root) : null;
    return cardOverlaysAllowed(root) ? resolveCard(root) : null;
  }
  private *targets(scope: Document | Element): Generator<HTMLElement> {
    yield* cardOverlayCandidates(document, scope);
    if (location.pathname === "/market") {
      const enclosing =
        scope instanceof Element ? scope.closest<HTMLElement>(MARKET_ACTIVITY_ROW) : null;
      for (const row of [
        ...(enclosing ? [enclosing] : []),
        ...scope.querySelectorAll<HTMLElement>(MARKET_ACTIVITY_ROW),
      ]) {
        yield row;
      }
    }
    if (location.pathname === "/market/sell/batch") {
      const enclosing = scope instanceof Element ? scope.closest<HTMLElement>(".bsell-row") : null;
      for (const row of [
        ...(enclosing ? [enclosing] : []),
        ...scope.querySelectorAll<HTMLElement>(".bsell-row"),
      ]) {
        const thumb = row.querySelector<HTMLElement>(".bsell-thumb");
        if (thumb) yield thumb;
      }
    }
  }
  private priorityObserver(queue: Set<HTMLElement>, options?: IntersectionObserverInit) {
    return new IntersectionObserver(
      (records, observer) => {
        for (const record of records) {
          const root = record.target as HTMLElement;
          if (queue === this.nearby && this.pending.get(root) !== observer) continue;
          if (
            this.pending.has(root) &&
            record.isIntersecting &&
            record.intersectionRect.width > 0 &&
            record.intersectionRect.height > 0
          )
            queue.add(root);
          else queue.delete(root);
        }
        // Intersection notifications arrive after layout. Use newly visible targets
        // immediately, even if the scheduled frame already spent its slice elsewhere.
        if (queue === this.visible)
          this.paintSlice(queue.keys(), performance.now() + PAINT_BUDGET_MS);
      },
      { threshold: [0, 0.00001], ...options },
    );
  }

  private nearObserver(port: Element | null) {
    const key = port ?? document;
    const height = port?.clientHeight || innerHeight;
    let group = this.nearObservers.get(key);
    if (group?.height !== height) {
      const observer = this.priorityObserver(this.nearby, {
        root: port,
        rootMargin: `${height}px 0px`,
      });
      group = { height, observer };
      this.nearObservers.set(key, group);
    }
    return group.observer;
  }

  private scan(changes?: PageChanges) {
    if (!this.enabled()) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.dialog = undefined;
      for (const root of this.pending.keys()) this.dequeue(root);
      for (const entry of this.entries.values()) this.remove(entry);
      this.entries.clear();
      return;
    }
    const dialog = topDialog();
    const candidates = new Set<HTMLElement>();
    for (const root of this.pending.keys()) if (!root.isConnected) this.dequeue(root);
    for (const [root, entry] of this.entries) {
      if (dialog !== this.dialog) entry.button.hidden = !!dialog && !dialog.contains(root);
      if (!root.isConnected || (!changes && !this.usesButton(root))) {
        this.remove(entry);
        this.entries.delete(root);
      } else if (!changes || affected(entry.resize ? entry.mount : root, changes))
        candidates.add(root);
    }
    this.dialog = dialog;
    for (const scope of !changes || changes.full ? [document] : changes.roots) {
      const target =
        this.settings!.useOverlayButtonInsteadOfHover ||
        (scope instanceof Element && scope.closest(FUSION_REVIEW_GRID))
          ? scope
          : scope.querySelector(FUSION_REVIEW_GRID);
      if (target) for (const root of this.targets(target)) candidates.add(root);
    }

    // Sibling cards share their scrollport. Cache the ancestor walk for this discovery pass.
    const ports = new Map<Element, Element | null>();
    const scrollport = (node: Element | null): Element | null => {
      if (!node || node === document.scrollingElement) return null;
      if (ports.has(node)) return ports.get(node)!;
      const port = /auto|scroll|overlay/.test(getComputedStyle(node).overflowY)
        ? node
        : scrollport(node.parentElement);
      ports.set(node, port);
      return port;
    };
    for (const root of candidates) {
      const port = scrollport(root.parentElement);
      const observer = this.nearObserver(port);
      const previous = this.pending.get(root);
      if (previous === observer) continue;
      if (previous) {
        previous.unobserve(root);
        this.nearby.delete(root);
      }
      this.pending.set(root, observer);
      observer.observe(root);
      this.visibility.observe(root);
    }
    if (this.pending.size && !this.frame) this.frame = requestAnimationFrame(this.paint);
  }

  private dequeue(root: HTMLElement) {
    this.pending.get(root)?.unobserve(root);
    this.visibility.unobserve(root);
    this.visible.delete(root);
    this.nearby.delete(root);
    this.pending.delete(root);
  }

  private paint = () => {
    this.frame = 0;
    const end = performance.now() + PAINT_BUDGET_MS;
    for (const roots of [this.visible.keys(), this.nearby.keys(), this.pending.keys()])
      if (!this.paintSlice(roots, end)) break;
    if (this.pending.size) this.frame = requestAnimationFrame(this.paint);
  };

  private paintSlice(roots: Iterable<HTMLElement>, end: number) {
    // Read several anchors' styles together before changing their stacking or positioning.
    // Interleaving those reads and writes forces layout for every button in a new row.
    const mounts: (() => void)[] = [];
    for (const root of roots) {
      this.dequeue(root);
      const mount = this.prepareButton(root);
      if (mount) mounts.push(mount);
      if (mounts.length === 24) {
        for (const attach of mounts) attach();
        mounts.length = 0;
      }
      if (performance.now() >= end) break;
    }
    for (const attach of mounts) attach();
    return performance.now() < end;
  }

  private prepareButton(root: HTMLElement) {
    const context =
      root.isConnected && this.usesButton(root)
        ? root.matches(`.bsell-thumb,${MARKET_ACTIVITY_ROW}`)
          ? this.contextOf(root)
          : overlayContext(root)
        : null;
    const entry = this.entries.get(root);
    const mount =
      context && !(context.variant.fullArt && this.settings?.disableHoverTooltipOnFullArts)
        ? this.mountFor(root)
        : null;
    if (entry) {
      if (context && contextKey(context) === entry.key && mount === entry.mount) {
        entry.context = context;
        const hidden = !!this.dialog && !this.dialog.contains(root);
        if (entry.button.hidden !== hidden) entry.button.hidden = hidden;
        if (!entry.host.isConnected) mount.append(entry.host);
        if (entry.resize) this.positionCardButton(entry);
        return;
      }
      this.remove(entry);
      this.entries.delete(root);
    }
    if (mount && context) return this.prepareMount(root, mount, context);
  }

  private prepareMount(root: HTMLElement, mount: HTMLElement, context: CardContext) {
    const host = el("span"),
      button = el("button"),
      img = el("img");
    host.setAttribute("data-kosmore-tooltip-buttons", "");

    button.type = "button";
    button.hidden = !!this.dialog && !this.dialog.contains(root);
    button.setAttribute("aria-label", `Open card tooltip for ${context.name}`);
    button.setAttribute("aria-haspopup", "dialog");
    img.src = LOGO;
    img.alt = "";
    button.append(img);
    const shadow = host.attachShadow({ mode: "open" });
    shadow.adoptedStyleSheets = [this.sheet];
    shadow.append(button);
    const mountStyle = getComputedStyle(mount);
    if (context.fromPackHistory) host.setAttribute("data-inset", "");
    else if (/(hidden|clip|scroll|auto)/.test(mountStyle.overflow))
      host.setAttribute("data-inset", "");
    else {
      host.style.left = -14 - parseFloat(mountStyle.borderLeftWidth) + "px";
      host.style.bottom = -14 - parseFloat(mountStyle.borderBottomWidth) + "px";
    }
    const position = mountStyle.position === "static",
      isolate = mountStyle.isolation !== "isolate";
    const entry: Entry = {
      root,
      context,
      key: contextKey(context),
      host,
      mount,
      button,
    };
    for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "dblclick", "auxclick"])
      button.addEventListener(type, (event) => event.stopPropagation());
    for (const type of ["keydown", "keyup"])
      button.addEventListener(type, (event) => {
        if (["Enter", " "].includes((event as KeyboardEvent).key)) event.stopPropagation();
      });
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const next = this.contextOf(root);
      if (
        this.enabled() &&
        this.usesButton(root) &&
        next &&
        contextKey(next) === entry.key &&
        !button.hidden
      )
        this.open(next);
    });
    return () => {
      this.retainMount(mount, position, isolate);
      this.entries.set(root, entry);
      mount.append(host);
      if ((context.surface === "summary" || root.matches(".bsell-thumb")) && mount !== root) {
        this.positionCardButton(entry);
        entry.resize = new ResizeObserver(() => this.positionCardButton(entry));
        entry.resize.observe(root, { box: "border-box" });
        entry.resize.observe(mount, { box: "border-box" });
      }
    };
  }
  private mountFor(root: HTMLElement): HTMLElement | null {
    // Keep the button accessible outside the decorative aria-hidden thumbnail.
    if (root.matches(".bsell-thumb")) return root.closest(".bsell-head");
    // Card-wide picker hit targets are siblings of the face. Anchor to their
    // shared tile so both controls participate in the same local stacking context.
    return root.closest<HTMLElement>(".pick, .ko-summary .ko-grid > li") ?? root;
  }
  private positionCardButton({ root, mount, host }: Entry) {
    // Keep the button above the native tile hit target, but measure from the
    // card face. Captions and grid row stretching can extend the tile below it.
    let left = root.offsetLeft;
    let top = root.offsetTop;
    for (let parent = root.offsetParent; parent !== mount; parent = parent.offsetParent) {
      if (!(parent instanceof HTMLElement)) return;
      left += parent.offsetLeft + parent.clientLeft;
      top += parent.offsetTop + parent.clientTop;
    }
    const bottom = mount.clientHeight - top - root.offsetHeight;
    const inset = host.hasAttribute("data-inset");
    host.style.left = (inset ? Math.max(0, left - 14) : left - 14) + "px";
    host.style.bottom = (inset ? Math.max(0, bottom - 14) : bottom - 14) + "px";
  }
  private retainMount(mount: HTMLElement, position: boolean, isolate: boolean) {
    let state = this.mounts.get(mount);
    if (state) {
      state.count++;
      return;
    }
    state = { count: 1 };
    if (position) {
      state.position = {
        value: mount.style.getPropertyValue("position"),
        priority: mount.style.getPropertyPriority("position"),
      };
      mount.style.setProperty("position", "relative");
    }
    this.mounts.set(mount, state);
    if (isolate) mount.setAttribute(ISOLATE, "");
  }
  private remove(entry: Entry) {
    entry.resize?.disconnect();
    entry.host.remove();
    const state = this.mounts.get(entry.mount)!;
    if (--state.count) return;
    this.mounts.delete(entry.mount);
    entry.mount.removeAttribute(ISOLATE);
    // Existing card overlays may have adopted this same positioning anchor.
    if (
      state.position &&
      entry.mount.style.getPropertyValue("position") === "relative" &&
      !entry.mount.style.getPropertyPriority("position") &&
      !entry.mount.querySelector(
        ":scope > [data-kosmore-card-overlays],:scope > [data-kosmore-fusion-family]",
      )
    ) {
      if (state.position.value)
        entry.mount.style.setProperty("position", state.position.value, state.position.priority);
      else entry.mount.style.removeProperty("position");
    }
  }
}
