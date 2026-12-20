import { type GameClient } from "../kosmora/client";
import {
  allowed,
  chaseKey,
  coverage,
  eligible,
  goals,
  familyId,
  hits,
  rank,
  type Catalog,
  type FocusOptions,
  type Goal,
  type Gain,
} from "../shared/focus";
import { loadCatalog, loadChaseCards, loadPrices } from "../shared/focus-data";
import { rarities } from "../shared/collection-views";
import { request } from "../shared/messages";
import { messageOf, type Settings } from "../shared/types";
import { readSettings } from "../shared/settings";
import {
  FocusSession,
  acquired,
  pendingSession,
  pendingKey,
  questProgress,
  requestedCards,
  sameSet,
  type Pending,
} from "./focus-session";
import { button, el } from "./ui";
import { observePage } from "./page-changes";
import { familyFocus } from "./family-focus";
import { guardPackPurchase } from "./focus-purchase";
import { kosmoreIcon } from "./extension-menu";
import { headerIcon } from "./icons";
import triggerCss from "./focus-trigger.css?inline";
import style from "./focus-planner.css?inline";

function surface(cls = "") {
  const host = el("div");
  host.dataset.kosmoreFocus = cls;
  const body = el("section", cls),
    shadow = host.attachShadow({ mode: "open" });
  shadow.append(el("style", "", style), body);
  return { host, body };
}
function recipe() {
  const submit = document.querySelector<HTMLElement>(
    '[data-testid="mf-check"],[data-testid="fusion-go"]',
  );
  if (!submit) return;
  const mass = submit.dataset.testid === "mf-check";
  // Mass Fusion renders the selected recipe before it finishes counting cards.
  const checked = document.querySelectorAll('.fu-recipe[aria-checked="true"]');
  const selected = checked[0];
  const name = (selected?.querySelector(".fu-recipe-name") ?? selected)?.textContent
    ?.trim()
    .toLowerCase();
  const inputs = rarities.filter(
    (r) => name === r.toLowerCase() || selected?.classList.contains("fu-r-" + r.toLowerCase()),
  );
  const source = document.querySelector(mass ? ".mf-goes" : ".fu-tray");
  const outputs = rarities.filter((r) => {
    const token = "fu-to-" + r.toLowerCase();
    return (
      source?.classList.contains(token) ||
      selected?.classList.contains(token) ||
      selected?.querySelector("." + token)
    );
  });
  const input = inputs[0];
  const next = input && rarities[rarities.indexOf(input) + 1];
  const conflict =
    checked.length > 1 ||
    inputs.length > 1 ||
    outputs.length > 1 ||
    (input && !next) ||
    (next && outputs.length && outputs[0] !== next);
  const rarity = conflict ? undefined : next || outputs[0];
  return { submit, rarity, conflict, key: [mass, input, rarity, conflict].join("|") };
}
const onFusion = () => /^\/fusion\/?$/.test(location.pathname);
function buyPacksBox() {
  const root = document.querySelector("main") ?? document.body;
  const labels = root.querySelectorAll<HTMLElement>(
    'h1,h2,h3,h4,[role="heading"],header,legend,strong,b,div,span,p',
  );
  for (const label of labels) {
    if (
      label.firstChild?.nodeType !== Node.TEXT_NODE ||
      !/^buy\s+packs$/i.test(label.firstChild.textContent?.trim() ?? "")
    )
      continue;
    for (let box = label.parentElement; box && box !== root; box = box.parentElement) {
      if (box.matches("button,a")) break;
      if (
        box.querySelector("button.btn-gold") ||
        [...box.querySelectorAll("button")].some((b) => /^buy\b/i.test(b.textContent?.trim() ?? ""))
      )
        return box;
    }
  }
}
function recommendationContext() {
  if (onFusion()) return recipe();
  if (location.pathname === "/packs") {
    const submit = buyPacksBox();
    if (submit) return { submit, rarity: null, conflict: false, key: "packs" };
    return;
  }
  if (!/^\/families\/?$/.test(location.pathname)) return;
  // Native headings can be plain labels or nested inside section headers.
  const root = document.querySelector("main") ?? document.body;
  const labels = root.querySelectorAll<HTMLElement>(
    'h1,h2,h3,h4,[role="heading"],span,div,p,strong,small,legend,header',
  );
  let focus: HTMLElement | undefined;
  let heading: HTMLElement | undefined;
  for (const label of labels) {
    const text =
      label.firstChild?.nodeType === Node.TEXT_NODE ? label.firstChild.textContent?.trim() : "";
    if (/^focus$/i.test(text ?? "") && !label.closest("[data-kosmore-focus-row]")) focus = label;
    if (/^your families$/i.test(text ?? "")) {
      heading = label;
      break;
    }
  }
  if (!heading) return;
  let submit = heading;
  if (focus) {
    while (
      submit.parentElement &&
      submit.parentElement !== root &&
      !submit.parentElement.contains(focus)
    )
      submit = submit.parentElement;
  } else {
    submit = heading.closest<HTMLElement>("section,header,h2,h3,[role=heading]") ?? heading;
  }
  return { submit, rarity: null, conflict: false, key: "families" };
}
const resultHeader = () =>
  document.querySelector(
    '[data-testid="fusion-haul"] .fh-head,.fu-result-info .fu-result-name,.fu-result-name',
  );
export class FocusPlanner {
  private key = "";
  private packs = false;
  private scope = new AbortController();
  private f: FocusOptions = {};
  private session?: FocusSession;
  private pending?: Pending;
  private pendingLoaded = false;
  private active = new Set<string>();
  private releases = new Map<string, () => void>();
  private lastGoal: Goal = "mine";
  private readonly alternatives = new Map<string, Goal>();
  private trigger?: HTMLButtonElement;
  private get mount() {
    return this.trigger?.closest<HTMLElement>("[data-kosmore-focus-row]") ?? this.trigger;
  }
  private mountedAt(ctx: NonNullable<ReturnType<typeof recommendationContext>>) {
    return ctx.key === "packs"
      ? this.mount?.parentElement === ctx.submit
      : this.mount?.nextElementSibling === ctx.submit;
  }
  private returnPanel?: HTMLElement;
  private popup?: HTMLElement;
  private alerts?: HTMLElement;
  private queued: Gain[] = [];
  private status = "";
  private context = "";
  private serial = 0;
  private writing = false;
  private stale = true;
  private previewRead?: { until: number; value: Promise<string[]> };
  private activeFocuses(session: FocusSession, signal: AbortSignal) {
    if (this.previewRead && Date.now() < this.previewRead.until) return this.previewRead.value;
    const value = session.current(signal);
    this.previewRead = { until: Date.now() + 15000, value };
    void value.catch(() => {
      if (this.previewRead?.value === value) this.previewRead = undefined;
    });
    return value;
  }
  private verifiedAt = 0;
  private progress?: ReturnType<typeof questProgress>;
  constructor(private client: GameClient) {
    chrome.runtime.onMessage.addListener((m, sender, respond) => {
      if (
        sender.id !== chrome.runtime.id ||
        sender.url?.split(/[?#]/)[0] !== chrome.runtime.getURL("options.html") ||
        m?.op !== "focusOptions"
      )
        return false;
      void this.command(m).then(
        (data) => respond({ ok: true, data }),
        (e) => respond({ ok: false, error: messageOf(e) }),
      );
      return true;
    });
  }
  private async command(m: {
    account: string;
    action: string;
    ids?: string[];
    token?: string;
    query?: string;
  }) {
    const { account, action } = m;
    if ((await this.client.account(undefined, true)).key !== account)
      throw Error("Player changed.");
    const session = new FocusSession(
      this.client,
      account,
      () => this.active.size > 0 || this.writing,
    );
    const signal = AbortSignal.timeout(30000);
    if (action === "keep" && m.token) return session.keep(m.token);
    if (action === "restore") {
      const p = await pendingSession(account);
      if (!p || p.token !== m.token) throw Error("Recovery changed.");
      return session.change("manual", await session.current(signal), p.target, signal, p.token);
    }
    const s = await readSettings(),
      f = s.focusAccounts?.[account] ?? {};
    if (!s.packOpeningsEnabled) throw Error("Enable Pack Openings first.");
    if (action === "quests") {
      const progress = questProgress(await this.client.focusData("/quests", signal));
      return { followed: progress.followed, missing: [...progress.missing] };
    }
    if (action === "search" && allowed(f, "chase") && typeof m.query === "string")
      return this.client.searchAtlas(m.query, this.scope.signal);
    if (action === "requests" && allowed(f, "requests"))
      return requestedCards(await this.client.focusData("/full-art-requests", this.scope.signal));
    if (action === "families") return this.client.families(signal);
    if (action === "apply" && m.ids) {
      const actual = await session.change(
        "settings",
        await session.current(signal),
        m.ids,
        this.scope.signal,
      );
      if (account === this.key) this.updateBadges(actual);
      return actual;
    }
    throw Error("Unsupported focus action.");
  }
  sync(s: Settings, observed?: string) {
    const account = this.client.displayAccount?.key ?? observed ?? "",
      saved = s.focusAccounts?.[account];
    const f: FocusOptions = {
      ...saved,
      enabled: s.fusionSettingsEnabled && !!saved?.enabled,
      chase: s.packOpeningsEnabled && !!saved?.chase,
      warn: s.packOpeningsEnabled && !!saved?.warn,
    };
    const packs = s.packOpeningsEnabled && /^\/(packs|families)\/?$/.test(location.pathname);
    const key = packs || f.enabled || f.warn || allowed(f, "alerts") ? account : "";
    const changed =
      key !== this.key ||
      this.f.enabled !== f.enabled ||
      this.f.chase !== f?.chase ||
      this.f.alerts !== f?.alerts ||
      this.f.requests !== f?.requests ||
      this.f.warn !== f?.warn;
    this.packs = packs;
    if (!key && !this.key) return;
    if (!changed) {
      if (
        JSON.stringify(this.f.chases) !== JSON.stringify(f?.chases) ||
        JSON.stringify(this.f.defaults) !== JSON.stringify(f.defaults)
      ) {
        this.familyPanel?.row.remove();
        this.returnPanel?.remove();
        this.returnPanel = undefined;
      }
      this.f = f ?? {};
      this.scan();
      return;
    }
    this.previewRead = undefined;
    this.scope.abort();
    this.scope = new AbortController();
    this.mount?.remove();
    this.familyPanel = undefined;
    this.returnPanel?.remove();
    this.alerts?.remove();
    this.close();
    this.key = key;
    this.f = f ?? {};
    this.pending = undefined;
    this.pendingLoaded = false;
    this.session = undefined;
    this.status = "";
    this.queued = [];
    this.active.clear();
    for (const release of this.releases.values()) release();
    this.releases.clear();
    this.progress = undefined;
    this.lastGoal = f?.goal ?? "mine";
    this.alternatives.clear();
    if (!key) return;
    const signal = this.scope.signal;
    const styles = el("style", "", triggerCss);
    document.head.append(styles);
    this.session = new FocusSession(this.client, key, () => !!this.active.size);
    if (f.warn)
      guardPackPurchase(
        this.session,
        this.client,
        signal,
        buyPacksBox,
        () => !this.pendingLoaded || !!this.pending?.expected.length,
      );
    const off = observePage(() => this.scan());
    const onStorage = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes[pendingKey(key)]) {
        this.pendingLoaded = false;
        this.previewRead = undefined;
        if (!this.writing) {
          this.close();
          this.updateBadges();
        }
        void this.refresh();
      }
    };
    chrome.storage.onChanged.addListener(onStorage);
    signal.addEventListener("abort", () => {
      styles.remove();
      off();
      chrome.storage.onChanged.removeListener(onStorage);
    });
    window.addEventListener("message", this.operationEvent, { signal });
    document.addEventListener(
      "visibilitychange",
      () => {
        if (!document.hidden && !this.writing) this.updateBadges();
      },
      { signal },
    );
    window.addEventListener("resize", () => this.position(), { signal });
    window.addEventListener("scroll", () => this.position(), {
      signal,
      capture: true,
      passive: true,
    });
    document.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape" && this.popup) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.close();
          this.trigger?.focus();
        }
      },
      { signal, capture: true },
    );
    document.addEventListener(
      "pointerdown",
      (e) => {
        if (!this.popup) return;
        const path = e.composedPath();
        if (!path.includes(this.popup) && !(this.trigger && path.includes(this.trigger)))
          this.close();
      },
      { signal, capture: true },
    );
    void this.refresh();
  }
  get gates() {
    return this.f.enabled || this.f.warn || allowed(this.f, "alerts")
      ? { focusOperations: true, chaseGains: allowed(this.f, "alerts") }
      : {};
  }
  private async refresh() {
    const key = this.key;
    const p = await pendingSession(key);
    if (key !== this.key) return;
    this.pending = p;
    this.pendingLoaded = true;
    this.familyPanel?.update();
    this.returnPanel?.remove();
    this.returnPanel = undefined;
    this.scan();
    this.showHits();
  }
  private packSelection(
    target: string[] | "pack" | "chase",
    valid: () => boolean,
    catalog?: Catalog,
  ) {
    const selection = () =>
      target === "chase" ? this.f.chases : target === "pack" ? this.f.defaults : undefined;
    const original = JSON.stringify(selection());
    const current = () => valid() && original === JSON.stringify(selection());
    const resolve = async () => {
      if (Array.isArray(target)) return target;
      if (target === "chase") return this.chaseFamilies(current, catalog);
      if (!this.f.defaults?.length)
        throw Error("Save pack focuses in Pack Openings settings first.");
      return this.f.defaults;
    };
    return { current, resolve };
  }
  private familyPanel?: ReturnType<typeof familyFocus>;
  private familyRow(trigger: HTMLButtonElement) {
    const session = this.session!,
      signal = this.scope.signal;
    const hasChases = allowed(this.f, "chase") && this.f.chases?.some((c) => !c.collected);
    const names = this.client.families(signal).then(
      (families) => new Map(families.map((f) => [f.id, f.name])),
      () => new Map<string, string>(),
    );
    const valid = () =>
      !signal.aborted &&
      panel.row.isConnected &&
      recommendationContext()?.submit === panel.row.nextElementSibling;
    const panel: ReturnType<typeof familyFocus> = familyFocus(
      trigger,
      this.f.defaults ?? [],
      hasChases ? () => this.chaseFamilies(valid) : undefined,
      names,
      () => !!this.pending,
      async (useChases, ids) => {
        if (!valid() || this.writing || this.active.size)
          throw Error("Wait for the current operation to finish.");
        this.close();
        this.writing = true;
        try {
          const pending = await pendingSession(session.account);
          this.previewRead = undefined;
          const actual = await session.change(
            useChases ? "packChase" : "pack",
            await session.current(signal),
            ids,
            signal,
            pending?.token,
            valid,
          );
          if (!signal.aborted) this.status = "";
          return actual;
        } finally {
          this.writing = false;
        }
      },
    );
    return panel;
  }
  private packRow(trigger: HTMLButtonElement) {
    const row = el("div");
    row.dataset.kosmoreFocusRow = "packs";
    row.dataset.kosmoreFocus = "packs";
    const badges = el("div", "", "Loading…");
    badges.setAttribute("role", "status");
    badges.setAttribute("aria-label", "Active focuses");
    trigger.ariaLabel = "KosMore · Change focuses";
    trigger.append(kosmoreIcon());
    row.append(el("strong", "", "Active focuses"), badges, trigger);
    return row;
  }
  private badgeRead = 0;
  private updateBadges(verified?: string[]) {
    const panel = this.familyPanel;
    if (panel?.row.isConnected && this.session) {
      const read = ++this.badgeRead;
      if (verified) panel.setActive(verified);
      else
        void this.session.current(this.scope.signal).then(
          (ids) => {
            if (read === this.badgeRead) panel.setActive(ids);
          },
          () => {
            if (read === this.badgeRead) panel.setActive();
          },
        );
      return;
    }
    const badges = this.mount?.querySelector<HTMLElement>(
      '[data-kosmore-focus="packs"] > [role="status"]',
    );
    const session = this.session,
      signal = this.scope.signal;
    if (!badges || !session) return;
    const read = ++this.badgeRead;
    const current = () => read === this.badgeRead && badges.isConnected && !signal.aborted;
    const render = async () => {
      const ids = verified ?? (await session.current(signal));
      if (!current()) return;
      if (!ids.length) {
        badges.textContent = "None selected";
        return;
      }
      const families = await this.client.families(signal).catch(() => []);
      if (!current()) return;
      badges.replaceChildren(
        ...ids.map((id) => el("span", "", families.find((f) => f.id === id)?.name ?? id)),
      );
    };
    void render().catch(() => {
      if (current()) badges.textContent = "Focuses unavailable";
    });
  }
  private scan() {
    if (!this.key) return;
    const enabled = onFusion() ? this.f.enabled : this.packs;
    const context = enabled ? recommendationContext() : undefined;
    if (!context || !this.mountedAt(context)) {
      this.mount?.remove();
      this.familyPanel = undefined;
      this.trigger = undefined;
      this.close();
      if (context) {
        this.trigger = button("", () => {
          if (this.popup) this.close();
          else {
            if (context.rarity === null) this.previewRead = undefined;
            void this.preview(
              this.alternatives.get(recommendationContext()?.rarity ?? "") ?? this.lastGoal,
            );
          }
        });
        this.trigger.dataset.kosmoreFocus = "button";
        this.trigger.setAttribute("aria-haspopup", "dialog");
        this.trigger.ariaExpanded = "false";
        if (context.key === "packs") {
          context.submit.append(this.packRow(this.trigger));
          this.updateBadges();
        } else {
          const label = el("span", "", "Focus");
          if (context.rarity === null) {
            label.append(el("span", "", " recommendations"));
            this.trigger.setAttribute("aria-label", "Focus recommendations");
          }
          this.trigger.append(kosmoreIcon(), label);
          if (context.key === "families") {
            this.familyPanel = this.familyRow(this.trigger);
            context.submit.before(this.familyPanel.row);
            this.updateBadges();
          } else context.submit.before(this.trigger);
        }
      }
    }
    if (context && this.context !== context.key) {
      this.context = context.key;
      if (this.popup) this.close();
    }
    if (this.trigger)
      this.trigger.title =
        this.status ||
        (context?.key === "packs"
          ? "KosMore · Change focuses"
          : context?.rarity === null
            ? "KosMore · Review all rarities"
            : "KosMore · Review family recommendations before fusing");
    const results = this.f.enabled && onFusion() ? resultHeader() : null;
    const anchor =
      results ??
      (this.pending && onFusion()
        ? (context?.submit.closest(".action-bar") ?? context?.submit.parentElement)
        : null);
    if (!anchor || (!this.pending && !this.status)) {
      this.returnPanel?.remove();
      this.returnPanel = undefined;
      return;
    }
    if (this.returnPanel?.previousElementSibling === anchor) return;
    this.returnPanel?.remove();
    const { host, body } = surface("restore");
    this.returnPanel = host;
    body.setAttribute("role", "status");
    if (this.status) body.append(el("p", "", this.status));
    const p = this.pending;
    if (p) {
      const disabled = this.writing || !!this.active.size;
      const restore = button(
        results ? "Pack Focuses" : "Restore " + (p.defaults ? "default" : "previous") + " focuses",
        () => void this.restore(p, "manual", results),
        "primary",
      );
      const keep = button(results ? "Dismiss" : "Keep current", () => void this.dismiss(p));
      restore.disabled = keep.disabled = disabled;
      if (results) {
        const chase = button("Chase Focuses", () => void this.restore(p, "chase", results));
        const hasChases = allowed(this.f, "chase") && this.f.chases?.some((c) => !c.collected);
        chase.disabled = disabled || !hasChases;
        body.prepend(el("h3", "", "Restore focuses"));
        if (!p.defaults)
          body.append(
            el(
              "small",
              "",
              "No pack defaults saved. Pack Focuses restores your previous selection.",
            ),
          );
        if (!hasChases)
          body.append(
            el(
              "small",
              "",
              "Enable Chase tools and save an active chase in Settings to use Chase Focuses.",
            ),
          );
        const actions = el("div", "restore-actions");
        actions.append(restore, chase, keep);
        body.append(actions);
      } else {
        body.append(
          el(
            "p",
            "",
            "Return to " +
              (p.defaults ? "default" : "previous") +
              " · " +
              (p.target.join(", ") || "none"),
          ),
          restore,
          keep,
        );
      }
    } else body.append(button("Dismiss", () => this.notify("")));
    anchor.after(host);
  }
  private notify(msg: string) {
    this.status = msg;
    this.returnPanel?.remove();
    this.returnPanel = undefined;
    this.scan();
  }
  private close() {
    this.serial++;
    this.popup?.remove();
    this.popup = undefined;
    if (this.trigger) this.trigger.ariaExpanded = "false";
  }
  private position() {
    const r = this.trigger?.getBoundingClientRect(),
      box = this.popup?.shadowRoot?.querySelector("section");
    if (!r || !box) return;
    box.style.left = Math.max(8, Math.min(innerWidth - box.offsetWidth - 8, r.left)) + "px";
    box.style.top =
      Math.max(
        8,
        Math.min(
          innerHeight - box.offsetHeight - 8,
          r.top > box.offsetHeight + 12 ? r.top - box.offsetHeight - 6 : r.bottom + 6,
        ),
      ) + "px";
  }
  private async preview(goal: Goal) {
    const ctx = recommendationContext(),
      session = this.session,
      key = this.key,
      signal = this.scope.signal;
    if (!session || !ctx) return;
    const packs = ctx.key === "packs";
    const version = ++this.serial;
    this.popup?.remove();
    const { host, body } = surface("pop");
    this.popup = host;
    if (this.trigger) this.trigger.ariaExpanded = "true";
    body.setAttribute("role", "dialog");
    body.setAttribute("aria-label", "Family Recommendations");
    const header = el("header"),
      tabs = el("div", "goals"),
      manual = el("div", "manual"),
      summary = el("div", "summary"),
      status = el("p", "status", "Loading active focuses…");
    status.setAttribute("role", "status");
    tabs.setAttribute("role", "group");
    tabs.setAttribute("aria-label", "Recommendation goal");
    for (const g of Object.keys(goals) as Goal[]) {
      const tab = button(goals[g], () => {
        this.alternatives.delete(ctx.rarity ?? "");
        this.lastGoal = g;
        if (this.f.enabled)
          void request({ op: "focusChoice", accountKey: key, goal: g }).catch(() => {});
        void this.preview(g);
      });
      tab.setAttribute("aria-pressed", String(goal === g));
      tabs.append(tab);
    }
    const close = button(
      "",
      () => {
        this.close();
        this.trigger?.focus();
      },
      "close",
    );
    close.setAttribute("aria-label", "Close");
    close.append(headerIcon("close", 18));
    header.append(
      kosmoreIcon(),
      el(
        "h3",
        "",
        "Focus · " + (ctx.rarity === null ? "All rarities" : (ctx.rarity ?? "Choose a recipe")),
      ),
      close,
    );
    body.append(header, status, manual, tabs, summary);
    document.body.append(host);
    this.position();
    if (ctx.rarity === undefined) {
      tabs.hidden = true;
      close.focus({ preventScroll: true });
      status.textContent = ctx.conflict
        ? "The selected recipe and output disagree. Reopen Focus when the game finishes updating."
        : "Choose a fusion recipe to see family recommendations.";
      return;
    }
    tabs.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
    const valid = () =>
      version === this.serial &&
      !signal.aborted &&
      ctx.key === recommendationContext()?.key &&
      this.mountedAt(ctx);
    try {
      const [active, snapshot] = await Promise.all([
        this.activeFocuses(session, signal),
        loadCatalog(key).then(
          (catalog) => ({ catalog }),
          (error) => ({ error }),
        ),
      ]);
      if (!valid()) return;
      if (ctx.rarity === null) this.updateBadges(active);
      const familyList =
        "catalog" in snapshot
          ? eligible(snapshot.catalog)
          : await this.client.families(signal).catch(() => []);
      if (!valid()) return;
      const names = new Map(familyList.map((x) => [x.id, x.name]));
      const label = (ids: string[]) => ids.map((id) => names.get(id) ?? id).join(", ") || "none";
      const mode = packs ? "pack" : ctx.rarity === null ? "families" : "temporary";
      const apply = async (target: string[] | "pack" | "chase") => {
        if (!valid() || this.writing) return;
        this.writing = true;
        const { current, resolve } = this.packSelection(
          target,
          valid,
          "catalog" in snapshot ? snapshot.catalog : undefined,
        );
        const token = this.pending?.token;
        try {
          if (target === "chase") status.textContent = "Checking chase families…";
          const ids = await resolve();
          if (!current()) throw Error("Focus settings changed. Try again.");
          this.previewRead = undefined;
          status.textContent = "Verifying focuses…";
          const actual = await session.change(
            target === "chase" ? "packChase" : mode,
            active,
            ids,
            signal,
            ctx.rarity === null ? token : undefined,
            current,
            ctx.rarity ?? undefined,
          );
          if (signal.aborted) return;
          this.close();
          if (ctx.key === "families") this.updateBadges(actual);
          if (packs) {
            this.status = "";
            this.updateBadges(actual);
            this.trigger?.focus({ preventScroll: true });
            return;
          }
          const verified = "Verified · " + label(actual);
          const rowStatus = this.mount?.querySelector('[role="status"]');
          if (ctx.rarity === null && rowStatus) rowStatus.textContent = verified;
          else this.notify(verified);
        } catch (e) {
          if (signal.aborted) return;
          if (!packs) this.notify(messageOf(e));
          else if (!this.previewRead) this.updateBadges();
          if (valid() && messageOf(e).startsWith("Focuses changed")) void this.preview(goal);
          else if (valid()) status.textContent = messageOf(e);
        } finally {
          this.writing = false;
          void this.refresh();
        }
      };
      status.textContent = "";
      if (packs) {
        const shortcuts = el("div", "restore-actions");
        shortcuts.append(
          button("Set Pack Focuses", () => void apply("pack")),
          button("Set Chase Focuses", () => void apply("chase")),
        );
        status.after(shortcuts);
      }
      summary.textContent = "Loading recommendations…";
      const activeTitle = el("div", "line");
      activeTitle.append(
        el("strong", "", "Active focuses"),
        el("small", "count", active.length + " / 3"),
      );
      manual.append(activeTitle);
      for (const id of active) {
        const line = el("div", "line family");
        const remove = button(
          "Unfocus",
          () => void apply(active.filter((v) => v !== id)),
          "unfocus",
        );
        remove.setAttribute("aria-label", "Unfocus " + label([id]));
        line.append(el("span", "", label([id])), remove);
        manual.append(line);
      }
      if (active.length < 3 && familyList.length) {
        const select = el("select");
        select.setAttribute("aria-label", "Choose a family manually");
        select.add(new Option("Choose a family", ""));
        for (const [id, name] of names)
          if (familyId(id) && name.trim().toLowerCase() !== "piracy" && !active.includes(id))
            select.add(new Option(name, id));
        const add = button("Focus selected", () => {
          if (select.value) void apply([...active, select.value]);
        });
        add.disabled = true;
        select.onchange = () => {
          add.disabled = !select.value;
        };
        const controls = el("div", "line controls");
        controls.append(select, add);
        manual.append(controls);
      }
      this.position();
      if ("error" in snapshot) throw snapshot.error;
      const catalog = snapshot.catalog;
      const drawn = catalog.scope === "drawn-quests";
      summary.replaceChildren();
      if (
        goal === "mine" &&
        (!this.progress || this.stale || Date.now() - this.verifiedAt > 30000)
      ) {
        const progress = questProgress(await this.client.focusData("/quests", signal));
        if (!valid()) return;
        this.progress = progress;
        this.stale = false;
        this.verifiedAt = Date.now();
      }
      const prices = goal === "profit" ? await loadPrices(key) : undefined;
      if (!valid()) return;
      const plan = rank(catalog, ctx.rarity, goal, active, this.progress?.missing, prices);
      if (goal === "mine" && !this.progress?.followed) {
        summary.textContent = "No followed quests. Try Quest Volume.";
        return;
      }
      if (ctx.rarity && this.alternatives.has(ctx.rarity))
        summary.append(
          el("small", "", "For " + ctx.rarity + " only · Default is " + goals[this.lastGoal]),
        );
      if (!plan.picks.length) {
        if (prices) {
          summary.textContent =
            drawn && !prices.familyPools
              ? "Weighted EV is unavailable. Yesterday’s report has no family counts."
              : ctx.rarity === null
                ? "No eligible families with priced quest cards yesterday."
                : "No eligible " + ctx.rarity + " families with priced quest cards yesterday.";
          return;
        }
        if (ctx.rarity === null) {
          summary.textContent =
            goal === "mine"
              ? "No matching missing cards across all rarities. Try Quest Volume or Profitable Quests."
              : "No matching quest families across all rarities.";
          return;
        }
        const outstanding = catalog.subjects.some(
          (s) => s.rarity === ctx.rarity && this.progress?.missing.has(s.id),
        );
        summary.textContent =
          goal === "mine" && !outstanding && plan.complete
            ? "All followed stars earned at this rarity. Try Quest Volume or Profitable Quests."
            : drawn
              ? "No known quest matches for this rarity among drawn cards."
              : "No eligible families for this output.";
        if (goal === "mine" && !outstanding && plan.complete)
          for (const g of ["volume", "profit"] as const) {
            const rarity = ctx.rarity;
            summary.append(
              button(goals[g] + " for " + rarity, () => {
                this.alternatives.set(rarity, g);
                void this.preview(g);
              }),
            );
          }
        return;
      }
      if (drawn && prices) {
        summary.append(
          el("strong", "", "Estimated weighted EV"),
          el(
            "small",
            "",
            "Based on the shared cache. Only priced cards contribute to the average.",
          ),
        );
      } else if (drawn) {
        summary.append(
          el("strong", "", "Known quest matches"),
          el("small", "", "Drawn cards only."),
        );
      } else {
        summary.append(el("strong", "", "Suggested · " + label(plan.proposed)));
        for (const [verb, ids] of [
          ["Add", plan.proposed.filter((id) => !active.includes(id))],
          ["Remove", active.filter((id) => !plan.proposed.includes(id))],
          ["Keep", active.filter((id) => plan.proposed.includes(id))],
        ] as const)
          if (active.length && ids.length) summary.append(el("small", "", verb + " " + label(ids)));
      }
      if (prices)
        summary.append(
          el("p", "", "Plain sales · " + prices.reportDate + " UTC"),
          el("small", "", "Weighted EV = average quest price × quest cards ÷ √family size"),
        );
      for (const g of plan.picks) {
        const row = el("div", "line pick");
        const details = el("div");
        let detail = g.subjects.size + (goal === "mine" ? " missing" : " quest");
        if (prices) {
          detail += " / " + g.total + (drawn ? " cached" : " eligible");
          detail += " · " + g.priced + " priced";
          if (g.estimates)
            detail += " · " + g.estimates + (g.estimates === 1 ? " estimate" : " estimates");
          detail += " · Avg " + (g.sum / g.priced).toFixed(2);
        } else if (drawn) {
          detail += g.subjects.size === 1 ? " card" : " cards";
        } else {
          detail += " / " + g.total + " eligible · Score " + g.score.toFixed(2);
        }
        const title = prices ? g.name + " · EV " + g.score.toFixed(2) : g.name;
        details.append(el("strong", "", title), el("small", "", detail));
        row.append(details);
        if (!active.includes(g.id) && active.length < 3 && (plan.complete || drawn)) {
          const focus = button("Focus", () => void apply([...active, g.id]));
          focus.setAttribute("aria-label", "Focus " + g.name);
          row.append(focus);
        }
        summary.append(row);
      }
      if (plan.overlap) summary.append(el("small", "", "Some cards appear in multiple families."));
      const ready = drawn || plan.complete;
      if (!ready) summary.append(el("p", "", "Incomplete coverage. Apply is paused."));
      const unchanged = sameSet(active, plan.proposed) && !(ctx.rarity === null && this.pending);
      const action = button(
        unchanged
          ? "Already focused"
          : (active.length ? "Replace focuses · " : "Apply ") + goals[goal],
        () => void apply(plan.proposed),
        "primary",
      );
      action.disabled = !ready || unchanged || !!this.active.size;
      summary.append(action);
    } catch (error) {
      if (valid()) {
        status.textContent = "";
        summary.replaceChildren(
          el("span", "", messageOf(error)),
          button("Retry", () => void this.preview(goal)),
        );
      }
    } finally {
      if (valid()) this.position();
    }
  }
  private async dismiss(p: Pending) {
    const session = this.session;
    if (!session || this.writing || this.active.size) return;
    this.writing = true;
    try {
      await session.keep(p.token);
      if (this.session === session) this.status = "";
    } catch (error) {
      if (this.session === session) this.status = messageOf(error);
    } finally {
      this.writing = false;
      if (this.session === session) await this.refresh();
    }
  }
  private async chaseFamilies(valid: () => boolean, snapshot?: Catalog) {
    const account = this.key;
    const targets = this.f.chases?.filter((c) => !c.collected) ?? [];
    if (!allowed(this.f, "chase") || !targets.length)
      throw Error("Save an active chase in Settings first.");
    const catalog = snapshot ?? (await loadCatalog(account));
    const ids = new Set(targets.map((t) => t.subjectId));
    const subjects = catalog.subjects.filter((card) => ids.has(card.id));
    for (const card of subjects) ids.delete(card.id);
    if (!catalog.complete && ids.size)
      subjects.push(...(await loadChaseCards(account, [...ids], valid)));
    const plan = coverage({ ...catalog, subjects }, targets);
    if (!plan.best.length || plan.targets.some((t) => t.reason === "Unknown membership"))
      throw Error("Chase families unavailable. Review your chase priority in Settings.");
    return plan.best;
  }
  private async focusNames(ids: string[], signal: AbortSignal) {
    if (!ids.length) return "none";
    const families = await this.client.families(signal).catch(() => []);
    return ids.map((id) => families.find((f) => f.id === id)?.name ?? "Unknown family").join(", ");
  }
  private async restore(p: Pending, mode: "manual" | "chase", header: Element | null) {
    const session = this.session,
      signal = this.scope.signal;
    if (!session || this.writing || this.active.size) return;
    const priorities = JSON.stringify(this.f.chases);
    const valid = () =>
      !signal.aborted &&
      (!header || (onFusion() && resultHeader() === header)) &&
      (mode !== "chase" || priorities === JSON.stringify(this.f.chases));
    this.writing = true;
    this.previewRead = undefined;
    this.notify(mode === "chase" ? "Checking chase families…" : "Restoring focuses…");
    try {
      const target = mode === "chase" ? await this.chaseFamilies(valid) : p.target;
      if (!valid()) throw Error("Results or chase priorities changed. Review again.");
      const final = await session.change(
        mode,
        await session.current(signal),
        target,
        signal,
        p.token,
        valid,
      );
      if (!signal.aborted) this.updateBadges(final);
      const names = await this.focusNames(final, signal);
      if (!signal.aborted) this.status = "Restored · " + names;
    } catch (e) {
      if (!signal.aborted) this.status = messageOf(e);
    } finally {
      this.writing = false;
      if (!signal.aborted) await this.refresh();
    }
  }
  private operationEvent = (event: MessageEvent) => {
    if (
      event.origin === location.origin &&
      event.source === window &&
      event.data?.type === "kosmore.focusChanged" &&
      this.packs &&
      !this.writing
    ) {
      this.previewRead = undefined;
      this.close();
      this.updateBadges();
      return;
    }
    if (
      event.origin !== location.origin ||
      event.source !== window ||
      event.data?.type !== "kosmore.focusOperation"
    )
      return;
    const { operation, kind, phase, cards, submittedAt } = event.data;
    if (
      typeof operation !== "string" ||
      !Number.isSafeInteger(submittedAt) ||
      submittedAt > Date.now() ||
      submittedAt < Date.now() - 180000
    )
      return;
    if (kind === "fusion" && (onFusion() || this.active.has(operation))) {
      if (phase === "start") {
        if (this.active.has(operation)) return;
        this.active.add(operation);
        // A shared lock blocks writes from Settings and other tabs until all native fusions settle.
        let finish!: () => void;
        const done = new Promise<void>((resolve) => {
          finish = resolve;
        });
        const timeout = window.setTimeout(() => {
          if (!this.active.delete(operation)) return;
          this.releases.get(operation)?.();
          this.notify("Fusion timed out. Review focuses manually.");
        }, 180000);
        this.releases.set(operation, () => {
          clearTimeout(timeout);
          this.releases.delete(operation);
          finish();
        });
        void navigator.locks.request(pendingKey(this.key), { mode: "shared" }, () => done);

        this.close();
        this.notify(
          this.writing
            ? "Fuse started before focus verification. The boost is uncertain."
            : this.pending
              ? "Fusion in progress…"
              : "",
        );
        return;
      }
      if (!this.active.delete(operation)) return;
      this.releases.get(operation)?.();
      this.stale = true;
      this.previewRead = undefined;
      if (this.pending && !this.active.size)
        this.notify(phase === "done" ? "" : "Review your temporary focuses.");
    } else if (kind !== "pack") return;
    if (phase === "done" && kind === "pack") this.stale = true;
    if (phase === "done" && allowed(this.f, "alerts"))
      void this.record(acquired(cards)).catch(() => {});
  };
  private async record(gains: Gain[]) {
    const key = this.key,
      storage = "kosmore.chaseSeen." + key;
    if (!gains.length || !this.f.chases?.length) return;
    const signal = this.scope.signal;
    if ((await this.client.account(signal, true)).key !== key) return;
    await navigator.locks.request(storage, async () => {
      const previous = (await chrome.storage.local.get(storage))[storage] as string[] | undefined;
      const seen = new Set(previous);
      for (const g of gains)
        if (!seen.has(g.copyId)) {
          seen.add(g.copyId);
          if (this.f.chases?.some((c) => hits(c, g))) this.queued.push(g);
        }
      signal.throwIfAborted();
      await chrome.storage.local.set({ [storage]: [...seen].slice(-10000) });
      if (!signal.aborted) this.showHits();
    });
  }
  private showHits() {
    if (
      this.alerts?.isConnected ||
      !this.queued.length ||
      this.pending ||
      this.writing ||
      !allowed(this.f, "alerts")
    )
      return;
    const { host, body } = surface("hits");
    body.setAttribute("role", "dialog");
    body.append(el("h3", "", "Chase cards acquired"));
    const key = this.key;
    for (const c of this.f.chases ?? []) {
      const count = this.queued.filter((g) => hits(c, g)).length;
      if (!count) continue;
      const row = el("div"),
        name = el(
          "p",
          "",
          "Card " +
            c.subjectId +
            " · " +
            (c.finish === "fullart" ? "Full Art" : c.finish) +
            (c.requireNumberOne ? " #1" : "") +
            " × " +
            count,
        );
      const done = () => {
        row.remove();
        if (!body.querySelector("button")) {
          host.remove();
          this.showHits();
        }
      };
      row.append(
        name,
        button("Mark collected", async () => {
          try {
            await request({ op: "focusChoice", accountKey: key, collected: chaseKey(c) });
            done();
          } catch (e) {
            name.textContent = messageOf(e);
          }
        }),
        button("Keep chasing", done),
      );
      body.append(row);
    }
    this.queued = [];
    if (body.querySelector("button")) {
      this.alerts?.remove();
      this.alerts = host;
      document.body.append(host);
    }
  }
}
