import { type GameClient } from "../kosmora/client";
import {
  allowed,
  chaseKey,
  eligible,
  goals,
  familyId,
  hits,
  rank,
  type FocusOptions,
  type Goal,
  type Gain,
} from "../shared/focus";
import { loadCatalog, loadPrices } from "../shared/focus-data";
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

const style = `:host{font:500 13px/1.45 system-ui;color:#f4edff;display:block;max-width:100%}
section{border:1px solid #9e8252;border-radius:12px;background:linear-gradient(145deg,#282042,#121125);padding:12px;box-shadow:0 8px 28px #06031388;overflow-wrap:anywhere}
section.pop{position:fixed;z-index:2147483645;width:min(405px,calc(100vw - 16px));box-sizing:border-box;max-height:min(75dvh,570px);overflow:auto}
section.hits{position:fixed;z-index:2147483644;bottom:12px;right:8px;width:min(330px,calc(100vw - 42px));max-height:55dvh;overflow:auto}
h3{font-size:15px;margin:0 0 8px;color:#f4d68c}p{margin:6px 0}
button,select{font:inherit;cursor:pointer;padding:7px 9px;min-height:36px;margin:2px;background:#31274e;border-radius:8px;border:1px solid #8876a2;color:inherit;max-width:100%}
button:disabled{opacity:.55;cursor:default}button[aria-pressed=true],button.primary{background:#e8c47a;color:#251c29;border-color:#ffe4ab}
:focus-visible{outline:2px solid #ffdf9b}small{color:#d5cdea}button:hover{border-color:#ffdf9b}`;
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
  const source = document.querySelector(mass ? ".mf-goes" : ".fu-tray");
  const to = source?.className.match(/\bfu-to-([a-z]+)\b/i)?.[1];
  const rarity = to && to[0].toUpperCase() + to.slice(1).toLowerCase();
  const input = document.querySelector('.fu-recipe[aria-checked="true"]')?.className;
  const summary = document.querySelector(
    mass ? '[data-testid="mf-summary"]' : '[data-testid="fusion-summary"]',
  )?.textContent;
  return { submit, rarity, key: [mass, input, rarity, summary].join("|") };
}
const onFusion = () => /^\/fusion\/?$/.test(location.pathname);
const resultHeader = () =>
  document.querySelector(
    '[data-testid="fusion-haul"] .fh-head,.fu-result-info .fu-result-name,.fu-result-name',
  );
export class FocusPlanner {
  private key = "";
  private scope = new AbortController();
  private f: FocusOptions = {};
  private session?: FocusSession;
  private pending?: Pending;
  private active = new Set<string>();
  private operation?: { id: string; token?: string; auto: boolean; previous: Element | null };
  private completed?: { pending: Pending; previous: Element | null };
  private releases = new Map<string, () => void>();
  private lastGoal: Goal = "mine";
  private readonly alternatives = new Map<string, Goal>();
  private trigger?: HTMLButtonElement;
  private returnPanel?: HTMLElement;
  private popup?: HTMLElement;
  private alerts?: HTMLElement;
  private queued: Gain[] = [];
  private status = "";
  private context = "";
  private serial = 0;
  private writing = false;
  private applied?: string;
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
      f = s.focusAccounts?.[account];
    if (!s.fusionSettingsEnabled || !f?.enabled) throw Error("Family Recommendations disabled.");
    if (action === "search" && allowed(f, "chase") && typeof m.query === "string")
      return this.client.searchAtlas(m.query, this.scope.signal);
    if (action === "requests" && allowed(f, "requests"))
      return requestedCards(await this.client.focusData("/full-art-requests", this.scope.signal));
    if (action === "families") return this.client.families(signal);
    if (action === "apply" && m.ids)
      return session.change("pack", await session.current(signal), m.ids, this.scope.signal);
    throw Error("Unsupported focus action.");
  }
  sync(s: Settings, observed?: string) {
    const account = this.client.displayAccount?.key ?? observed ?? "",
      f = s.focusAccounts?.[account];
    const key = s.fusionSettingsEnabled && f?.enabled ? account : "";
    const changed =
      key !== this.key ||
      this.f.restore !== f?.restore ||
      this.f.chase !== f?.chase ||
      this.f.alerts !== f?.alerts ||
      this.f.requests !== f?.requests ||
      this.f.warn !== f?.warn;
    if (!key && !this.key) return;
    if (!changed) {
      this.f = f ?? {};
      this.scan();
      return;
    }
    this.previewRead = undefined;
    this.scope.abort();
    this.scope = new AbortController();
    this.trigger?.remove();
    this.returnPanel?.remove();
    this.alerts?.remove();
    this.close();
    this.key = key;
    this.f = f ?? {};
    this.pending = undefined;
    this.session = undefined;
    this.applied = undefined;
    this.status = "";
    this.queued = [];
    this.active.clear();
    this.completed = undefined;
    for (const release of this.releases.values()) release();
    this.releases.clear();
    this.operation = undefined;
    this.progress = undefined;
    this.lastGoal = f?.goal ?? "mine";
    this.alternatives.clear();
    if (!key) return;
    const signal = this.scope.signal;
    this.session = new FocusSession(this.client, key, () => !!this.active.size);
    const off = observePage(() => this.scan());
    const onStorage = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes[pendingKey(key)]) {
        this.previewRead = undefined;
        const next = changes[pendingKey(key)].newValue as Pending | undefined;
        if (!this.writing && this.applied !== next?.token) {
          this.applied = undefined;
          this.completed = undefined;
          this.close();
        }
        void this.refresh();
      }
    };
    chrome.storage.onChanged.addListener(onStorage);
    signal.addEventListener("abort", () => {
      off();
      chrome.storage.onChanged.removeListener(onStorage);
    });
    window.addEventListener("message", this.operationEvent, { signal });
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
        if (this.popup && !e.composedPath().includes(this.popup) && e.target !== this.trigger)
          this.close();
      },
      { signal, capture: true },
    );
    void this.refresh();
  }
  get gates() {
    return this.key ? { focusOperations: true, chaseGains: allowed(this.f, "alerts") } : {};
  }
  private async refresh() {
    const key = this.key;
    const p = await pendingSession(key);
    if (key !== this.key) return;
    this.pending = p;
    if (!p || p.token !== this.completed?.pending.token) this.completed = undefined;
    this.returnPanel?.remove();
    this.returnPanel = undefined;
    this.scan();
    this.showHits();
  }
  private scan() {
    if (!this.key) return;
    if (!onFusion() && (this.operation || this.completed)) {
      this.operation = undefined;
      this.completed = undefined;
      this.applied = undefined;
    }
    const complete = this.completed;
    if (complete && resultHeader() && resultHeader() !== complete.previous) {
      this.completed = undefined;
      this.applied = undefined;
      void this.restore(complete.pending, true);
    }
    const context = onFusion() ? recipe() : undefined;
    if (this.trigger?.nextElementSibling !== context?.submit || !context) {
      this.trigger?.remove();
      this.trigger = undefined;
      this.close();
      if (context) {
        this.trigger = button(
          "Focus",
          () => {
            if (this.popup) this.close();
            else void this.preview(this.alternatives.get(recipe()?.rarity ?? "") ?? this.lastGoal);
          },
          "btn-outline",
        );
        this.trigger.dataset.kosmoreFocus = "button";
        this.trigger.setAttribute("aria-haspopup", "dialog");
        context.submit.before(this.trigger);
      }
    }
    if (context && this.context !== context.key) {
      this.context = context.key;
      if (this.popup) this.close();
    }
    if (this.trigger)
      this.trigger.title = this.status || "Review family recommendations before fusing";
    const results = onFusion() ? resultHeader() : null;
    const warning =
      !onFusion() &&
      this.pending &&
      this.f.warn &&
      /^\/(?:packs|shop)(?:\/|$)/.test(location.pathname);
    const anchor =
      results ??
      (this.pending && onFusion()
        ? (context?.submit.closest(".action-bar") ?? context?.submit.parentElement)
        : warning
          ? document.querySelector("main h1,main h2")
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
    if (warning) body.append(el("h3", "", "Temporary focuses are active before pack purchase."));
    if (this.status) body.append(el("p", "", this.status));
    const p = this.pending;
    if (p) {
      const label = p.defaults ? "default" : "previous";
      body.append(el("p", "", "Return to " + label + " · " + (p.target.join(", ") || "none")));
      const restore = button(
        "Restore " + label + " focuses",
        () => void this.restore(p, false),
        "primary",
      );
      const keep = button(
        "Keep current",
        () =>
          void this.session
            ?.keep(p.token)
            .then(() => {
              this.status = "";
              this.showHits();
            })
            .catch((e) => this.notify(messageOf(e))),
      );
      restore.disabled = keep.disabled = this.writing || !!this.active.size;
      body.append(restore, keep);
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
    const ctx = recipe(),
      session = this.session,
      key = this.key,
      signal = this.scope.signal;
    if (!session || !ctx) return;
    const version = ++this.serial;
    this.popup?.remove();
    const { host, body } = surface("pop");
    this.popup = host;
    body.setAttribute("role", "dialog");
    body.setAttribute("aria-label", "Family Recommendations");
    const tabs = el("div"),
      result = el("div"),
      status = el("p", "", "Loading active focuses…");
    status.setAttribute("role", "status");
    for (const g of Object.keys(goals) as Goal[]) {
      const tab = button(goals[g], () => {
        this.alternatives.delete(ctx.rarity ?? "");
        this.lastGoal = g;
        void request({ op: "focusChoice", accountKey: key, goal: g }).catch(() => {});
        void this.preview(g);
      });
      tab.setAttribute("aria-pressed", String(goal === g));
      tabs.append(tab);
    }
    body.append(
      el("h3", "", "Focus · " + (ctx.rarity ?? "Choose a recipe")),
      tabs,
      status,
      result,
      button("Close", () => {
        this.close();
        this.trigger?.focus();
      }),
    );
    document.body.append(host);
    this.position();
    tabs.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
    if (!ctx.rarity) {
      status.textContent = "Cannot verify output rarity.";
      return;
    }
    const valid = () => version === this.serial && !signal.aborted && ctx.key === recipe()?.key;
    try {
      const active = await this.activeFocuses(session, signal);
      if (!valid()) return;
      const familyList = await this.client.families(signal).catch(() => []);
      if (!valid()) return;
      const names = new Map(familyList.map((x) => [x.id, x.name]));
      const label = (ids: string[]) => ids.map((id) => names.get(id) ?? id).join(", ") || "none";
      const apply = async (ids: string[]) => {
        if (!valid() || this.writing) return;
        this.writing = true;
        try {
          this.previewRead = undefined;
          status.textContent = "Verifying focuses…";
          const actual = await session.change("temporary", active, ids, signal, undefined, valid);
          if (signal.aborted) return;
          this.applied = (await pendingSession(key))?.token;
          this.close();
          this.notify("Verified · " + label(actual));
        } catch (e) {
          if (!signal.aborted) this.notify(messageOf(e));
          if (valid() && messageOf(e).startsWith("Focuses changed")) void this.preview(goal);
          else if (valid()) status.textContent = messageOf(e);
        } finally {
          this.writing = false;
          void this.refresh();
        }
      };
      status.textContent = "Active · " + label(active);
      const summary = el("div", "", "Loading recommendations…");
      result.append(summary);
      for (const id of active)
        result.append(
          button("Unfocus " + label([id]), () => void apply(active.filter((v) => v !== id))),
        );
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
        result.append(select, add);
      }
      const catalog = await loadCatalog(key);
      if (!valid()) return;
      for (const family of eligible(catalog)) names.set(family.id, family.name);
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
      const members = new Set(catalog.subjects.filter((s) => s.quests.length).map((s) => s.id));
      if (
        goal === "mine" &&
        this.progress &&
        [...this.progress.missing].some((id) => !members.has(id))
      )
        throw Error("Quest progress and the family catalog disagree. Refresh before applying.");
      if (prices && Object.keys(prices.prices).some((id) => !members.has(id)))
        throw Error("Price report and catalog revisions disagree.");
      const plan = rank(catalog, ctx.rarity, goal, active, this.progress?.missing, prices);
      if (goal === "mine" && !this.progress?.followed) {
        summary.textContent = "No followed quests. Try Quest Volume.";
        return;
      }
      if (this.alternatives.has(ctx.rarity))
        summary.append(
          el("small", "", "For " + ctx.rarity + " only · Default is " + goals[this.lastGoal]),
        );
      if (!plan.picks.length) {
        const outstanding = catalog.subjects.some(
          (s) => s.rarity === ctx.rarity && this.progress?.missing.has(s.id),
        );
        summary.textContent =
          goal === "mine" && !outstanding && plan.complete
            ? "All followed stars earned at this rarity. Try Quest Volume or Profitable Quests."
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
      summary.append(
        el("p", "", "Suggested · " + label(plan.proposed)),
        el(
          "small",
          "",
          "Add " +
            label(plan.proposed.filter((id) => !active.includes(id))) +
            " · Remove " +
            label(active.filter((id) => !plan.proposed.includes(id))) +
            " · Keep " +
            label(active.filter((id) => plan.proposed.includes(id))),
        ),
      );
      if (prices) summary.append(el("p", "", "Plain sales · " + prices.reportDate + " UTC"));
      for (const g of plan.picks) {
        summary.append(
          el(
            "p",
            "",
            g.name +
              " · " +
              g.subjects.size +
              (goal === "mine" ? " missing" : " quest") +
              " / " +
              g.total +
              " eligible · " +
              (prices && g.priced !== g.subjects.size
                ? "Incomplete price data"
                : "Score " + g.score.toFixed(2)) +
              (prices ? " · " + g.priced + " priced, " + g.estimates + " estimates" : ""),
          ),
        );
        if (!active.includes(g.id) && active.length < 3 && plan.complete)
          summary.append(button("Focus " + g.name, () => void apply([...active, g.id])));
      }
      if (plan.overlap) summary.append(el("small", "", "Some cards appear in multiple families."));
      if (!plan.complete) summary.append(el("p", "", "Incomplete coverage. Apply is paused."));
      const action = button("Apply", () => void apply(plan.proposed), "primary");
      action.disabled = !plan.complete || sameSet(active, plan.proposed) || !!this.active.size;
      summary.append(action);
    } catch (error) {
      if (valid()) {
        result.querySelector("div")?.remove();
        status.append(el("p", "", messageOf(error)));
      }
    } finally {
      if (valid()) this.position();
    }
  }
  private async restore(p: Pending, auto: boolean) {
    const session = this.session,
      signal = this.scope.signal;
    if (!session || this.writing || this.active.size) return;
    this.completed = undefined;
    this.writing = true;
    try {
      this.previewRead = undefined;
      const header = resultHeader();
      const before = auto ? p.expected : await session.current(signal);
      const final = await session.change(
        auto ? "auto" : "manual",
        before,
        p.target,
        signal,
        p.token,
        () => !auto || (onFusion() && !!header && resultHeader() === header),
      );
      if (signal.aborted) return;
      this.applied = undefined;
      this.notify("Restored · " + (final.join(", ") || "none"));
    } catch (e) {
      if (!signal.aborted) this.notify(messageOf(e));
    } finally {
      this.writing = false;
      await this.refresh();
      this.showHits();
    }
  }
  private operationEvent = (event: MessageEvent) => {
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
        const auto =
          !this.completed &&
          !this.writing &&
          !this.active.size &&
          !!this.applied &&
          this.applied === this.pending?.token &&
          !!this.f.restore;
        this.completed = undefined;
        this.active.add(operation);
        // A shared lock blocks writes from Settings and other tabs until all native fusions settle.
        let finish!: () => void;
        const done = new Promise<void>((resolve) => {
          finish = resolve;
        });
        const timeout = window.setTimeout(() => {
          if (!this.active.delete(operation)) return;
          this.releases.get(operation)?.();
          this.operation = undefined;
          this.applied = undefined;
          this.notify("Fusion timed out. Review focuses manually.");
        }, 180000);
        this.releases.set(operation, () => {
          clearTimeout(timeout);
          this.releases.delete(operation);
          finish();
        });
        void navigator.locks.request(pendingKey(this.key), { mode: "shared" }, () => done);

        this.close();
        this.operation = { id: operation, token: this.applied, auto, previous: resultHeader() };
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
      const p = this.pending,
        op = this.operation;
      this.operation = undefined;
      this.stale = true;
      this.previewRead = undefined;
      if (
        phase === "done" &&
        p &&
        op?.auto &&
        op.id === operation &&
        op.token === p.token &&
        !this.active.size &&
        p.auto
      ) {
        const completed = (this.completed = { pending: p, previous: op.previous });
        this.notify("Checking fusion results…");
        window.setTimeout(() => {
          if (this.completed !== completed) return;
          this.completed = undefined;
          this.applied = undefined;
          this.notify("Result could not be verified. Restore manually.");
        }, 10000);
      } else if (p) {
        this.applied = undefined;
        this.notify("Review your return focuses.");
      }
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
