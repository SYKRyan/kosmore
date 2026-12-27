import { el, button } from "./ui";
import { disclosureIcon, headerIcon } from "./icons";
import css from "./market-reports.css?inline";
import { request } from "../shared/messages";
import {
  dateOffset,
  finishNames,
  yesterdayUtc,
  type Report,
  type ReportState,
  type ViewFinish,
  type ReportOptions,
} from "../shared/market-reports";
import { historyFor } from "../shared/seller-market";
import { blankFilters, overview } from "./report-overview";
import { picker } from "./report-controls";
import type { Settings } from "../shared/types";

class ReportView {
  readonly panel = el("div");
  private title = el("div", "tools");
  private notice = el("div", "notice");
  private status = el("div", "status");
  private body = el("div");
  private data = new Map<string, Report>();
  private filters = blankFilters();
  private selected = "";
  private metric = "sales";
  private finish: ViewFinish;
  private state?: ReportState;
  private timer?: number;
  private sequence = 0;
  private closed = false;
  private options: ReportOptions;
  private activeScope = "";
  private manual = false;
  constructor(options: ReportOptions) {
    this.options = options;
    this.finish = options.finish;
    this.panel.id = "kosmore-report";
    this.panel.setAttribute("role", "tabpanel");
    this.panel.setAttribute("aria-labelledby", "kosmore-report-tab");
    const shadow = this.panel.attachShadow({ mode: "open" }),
      main = el("div", "market");
    this.status.setAttribute("role", "status");
    main.append(this.title, this.notice, this.status, this.body);
    shadow.append(el("style", "", css), main);
    this.status.textContent = "Checking saved reports…";
    this.drawTools();
    chrome.storage.onChanged.addListener(this.changed);
    void this.load("reportOpen");
  }
  private changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === "local" && changes["kosmore.marketReportsChanged"]) void this.load("reportState");
  };
  close() {
    chrome.storage.onChanged.removeListener(this.changed);
    this.closed = true;
    clearTimeout(this.timer);
    this.panel.remove();
  }
  settings(o: ReportOptions) {
    if (JSON.stringify(this.options) === JSON.stringify(o)) return;
    if (o.finish !== this.options.finish) this.finish = o.finish;
    if (!this.manual && (o.latest !== this.options.latest || o.fallback !== this.options.fallback))
      this.selected = "";
    this.options = o;
    this.save();
    this.draw();
    void this.load("reportState", true);
  }
  private get key() {
    return "kosmore.reportView." + this.activeScope;
  }
  private save() {
    if (!this.activeScope) return;
    const o = this.options;
    void chrome.storage.local
      .set({
        [this.key]: {
          ...(o.rememberFilters ? this.filters : blankFilters()),
          sort: o.rememberSort ? this.filters.sort : "sales",
        },
      })
      .catch(() => {});
  }
  private async load(op: "reportOpen" | "reportState" | "reportRefresh", force = false) {
    const seq = ++this.sequence;
    clearTimeout(this.timer);
    const stale = () => this.closed || seq !== this.sequence;
    let delay = 12000;
    try {
      const state = await request<ReportState>({ op });
      if (stale()) return;
      if (this.activeScope !== state.scope) {
        this.activeScope = state.scope;
        this.data.clear();
        this.selected = "";
        this.manual = false;
        const raw = (await chrome.storage.local.get(this.key))[this.key] as
          Partial<ReturnType<typeof blankFilters>> | undefined;
        if (stale()) return;
        this.filters = blankFilters();
        for (const k of Object.keys(this.filters) as (keyof typeof this.filters)[])
          if (
            typeof raw?.[k] === "string" &&
            (k === "sort" ? this.options.rememberSort : this.options.rememberFilters)
          )
            this.filters[k] = raw[k]!;
        force = true;
      }
      const today = yesterdayUtc(),
        start = dateOffset(today, -this.options.days);
      const dates = Object.keys(state.versions)
        .filter((d) => d > start && d <= today)
        .sort()
        .reverse();
      const p = state.progress;
      if (p.active) delay = 500;
      else if (p.retry && p.retry > Date.now()) delay = Math.min(delay, p.retry - Date.now() + 50);
      if (
        this.state?.progress.pending !== p.pending ||
        this.state?.yesterday !== state.yesterday ||
        this.state?.progress.active !== p.active ||
        (!!this.state?.progress.retry &&
          this.state.progress.retry <= Date.now() &&
          !!this.title.querySelector(":scope > button:last-child:disabled"))
      )
        force = true;
      this.state = state;
      for (const d of this.data.keys())
        if (!dates.includes(d)) {
          this.data.delete(d);
          force = true;
        }
      this.progress(state);
      if (
        !this.selected ||
        this.selected <= start ||
        (!this.manual && !dates.includes(this.selected))
      ) {
        this.selected =
          this.options.latest || (this.options.fallback && !dates.includes(today))
            ? (dates[0] ?? today)
            : today;
      }
      for (const d of dates) {
        if (this.data.get(d)?.published === state.versions[d]) continue;
        const report = await request<Report | undefined>({ op: "reportDay", day: d });
        if (stale()) return;
        if (report?.published === state.versions[d]) {
          const first = !this.data.size;
          this.data.set(d, report);
          if (first && d === this.selected && dates.length > 1) this.draw();
          force = true;
        }
      }
      if (force || op !== "reportState" || this.deferred) this.draw(op === "reportState");
    } catch (e) {
      if (stale()) return;
      this.data.clear();
      this.activeScope = "";
      this.state = undefined;
      this.body.replaceChildren();
      this.drawTools();
      this.status.textContent = e instanceof Error ? e.message : "Could not read saved reports.";
      this.status.append(button("Retry", () => void this.load("reportRefresh")));
    } finally {
      if (!stale()) this.timer = window.setTimeout(() => void this.load("reportState"), delay);
    }
  }
  private progress(state: ReportState) {
    const p = state.progress;
    this.status.replaceChildren();
    if (p.active) {
      const row = el("div", "progress");
      row.append(el("span", "", p.message));
      if (p.count > 0) {
        row.append(
          el(
            "b",
            "",
            p.saved + " of " + p.count + " saved · " + Math.floor((100 * p.saved) / p.count) + "%",
          ),
        );
        const bar = el("progress");
        bar.setAttribute("aria-label", "Reports saved");
        bar.max = p.count;
        bar.value = p.saved;
        row.append(bar);
      }
      if (this.options.detailedProgress && p.bytes)
        row.append(
          el(
            "small",
            "",
            (p.bytes >= 1048576
              ? (p.bytes / 1048576).toFixed(2) + " MB"
              : Math.ceil(p.bytes / 1024) + " KB") + " received",
          ),
        );
      this.status.append(row);
    } else if (p.message || p.pending) {
      const wait =
        p.retry && p.retry > Date.now()
          ? " · Retry after " + new Date(p.retry).toLocaleTimeString()
          : "";
      this.status.append(el("span", "", (p.message || "Yesterday’s report is pending.") + wait));
      if (p.failed && !wait)
        this.status.append(button("Retry", () => void this.load("reportRefresh")));
    }
  }
  private choose(day: string) {
    this.selected = day;
    this.manual = true;
    this.draw();
  }
  private drawTools() {
    const today = yesterdayUtc(),
      date = this.selected || today;
    const dates = Array.from({ length: this.options.days }, (_, i) => dateOffset(today, -i));
    const pos = dates.indexOf(date);
    const prev = button("", () => this.choose(dates[pos + 1]), "previous"),
      next = button("", () => this.choose(dates[pos - 1]), "next");
    prev.append(disclosureIcon(20));
    next.append(disclosureIcon(20));
    prev.setAttribute("aria-label", "Previous day");
    next.setAttribute("aria-label", "Next day");
    prev.disabled = pos >= dates.length - 1;
    next.disabled = pos <= 0;
    const choices = Object.fromEntries(
      dates.map((d) => [
        d,
        d +
          (d === today && this.data.has(d) ? " · Yesterday" : "") +
          (this.data.has(d)
            ? this.data.get(d)?.seller || d === today
              ? ""
              : " · Archive"
            : this.state?.missing.includes(d)
              ? " · Unavailable"
              : " · Not saved"),
      ]),
    );
    const group = el("div", "date");
    group.append(
      prev,
      picker("Report date", choices, date, (d) => this.choose(d)),
      next,
    );
    const refresh = button("", () => void this.load("reportRefresh"), "refresh");
    refresh.append(headerIcon("refresh", 19));
    refresh.setAttribute("aria-label", "Refresh");
    refresh.title = "Refresh reports";
    refresh.disabled =
      !!this.state?.progress.active || (this.state?.progress.retry ?? 0) > Date.now();
    const report = this.data.get(date);
    const archived = report && !report.seller;
    const finish = picker("Finish", finishNames, this.finish, (v) => {
      this.finish = v as ViewFinish;
      this.draw();
    });
    this.title.replaceChildren(group, ...(archived ? [] : [finish]), refresh);
    this.notice.replaceChildren();
    if (archived) {
      const latest = dates.find((d) => this.data.get(d)?.seller);
      if (latest)
        this.notice.append(button("View full report · " + latest, () => this.choose(latest)));
    }
    if (this.selected && this.selected !== today) {
      if (this.data.has(today))
        this.notice.append(button("View yesterday", () => this.choose(today)));
      else if (
        this.state?.progress.pending &&
        this.data.has(date) &&
        date === [...this.data.keys()].sort().at(-1)
      )
        this.notice.append(el("small", "", "Showing " + date + " · Latest available report"));
    }
  }
  private deferred = false;
  private draw(background = false) {
    this.drawTools();
    const report = this.data.get(this.selected);
    if (!report) {
      this.deferred = false;
      this.body.replaceChildren(
        el(
          "p",
          "empty",
          this.state?.progress.active
            ? "Waiting for this date…"
            : this.state?.missing.includes(this.selected)
              ? "No report published for this date."
              : "No saved report for this date.",
        ),
      );
      return;
    }
    // Keep an open card or an in-progress filter edit stable while history fills in.
    if (
      background &&
      this.body.childElementCount &&
      this.body.dataset.day === this.selected + this.finish &&
      (this.body.querySelector("details[open]") || this.body.matches(":focus-within"))
    ) {
      this.deferred = true;
      return;
    }
    this.deferred = false;
    // Keep newer days reachable in the chart, but end all comparisons at the chosen date.
    const latest = [...this.data.keys()].sort().at(-1)!;
    const days = historyFor(this.data, latest, this.finish, this.options.days);
    const history = days.slice(0, days.findIndex((d) => d.day === this.selected) + 1);
    if (!history.length) return;
    const rendered = overview(history, this.options, this.filters, () => this.save(), {
      history: days,
      selected: this.selected,
      metric: this.metric,
      setMetric: (key) => {
        this.metric = key;
      },
      choose: (day) => {
        if (day === this.selected) return;
        this.choose(day);
        const target =
          this.body.querySelector<HTMLElement>('.column[aria-current="date"]') ??
          this.title.querySelector(".date select");
        target?.focus({ preventScroll: true });
      },
    });
    this.body.dataset.day = this.selected + this.finish;
    this.body.replaceChildren(rendered);
  }
}

export class MarketReports {
  private tab?: HTMLButtonElement;
  private native?: HTMLElement;
  private active?: ReportView;
  private cleanup?: AbortController;
  private previous?: HTMLElement;
  private previousIndex: string | null = null;
  private path = "";
  private options?: ReportOptions;
  private hide() {
    this.active?.close();
    this.active = undefined;
    this.native?.classList.remove("km-report-hidden");
    if (this.previous?.isConnected) {
      this.previous.setAttribute("aria-selected", "true");
      if (this.previousIndex === null) this.previous.removeAttribute("tabindex");
      else this.previous.setAttribute("tabindex", this.previousIndex);
    }
    this.previous = undefined;
    this.tab?.setAttribute("aria-selected", "false");
  }
  reset() {
    this.hide();
    this.cleanup?.abort();
    this.tab?.remove();
    this.tab = undefined;
  }
  scan(settings: Settings) {
    const dashboard =
      settings.reportsEnabled && location.pathname.replace(/\/$/, "") === "/market"
        ? document.querySelector<HTMLElement>('[data-testid="market-dashboard"]')
        : null;
    const native = dashboard?.querySelector<HTMLElement>("#md-view");
    const last = dashboard?.querySelector<HTMLButtonElement>(
      '.md-views [data-testid="dash-view-market"]',
    );
    const tabs = last?.parentElement;
    if (!native || !last || !tabs) {
      if (this.tab) this.reset();
      return;
    }
    this.options = settings.reports;
    if (this.tab?.parentElement === tabs && native === this.native && this.path === location.href) {
      this.active?.settings(settings.reports);
      return;
    }
    this.reset();
    this.native = native;
    this.path = location.href;
    const ctrl = (this.cleanup = new AbortController()),
      signal = ctrl.signal;
    const tab = (this.tab = button(
      "KosMore",
      () => {
        if (this.active) return;
        this.previous = tabs.querySelector<HTMLElement>('[aria-selected="true"]') ?? undefined;
        if (this.previous) {
          this.previous.setAttribute("aria-selected", "false");
          this.previousIndex = this.previous.getAttribute("tabindex");
          this.previous.tabIndex = -1;
        }
        tab.setAttribute("aria-selected", "true");
        native.classList.add("km-report-hidden");
        this.active = new ReportView(this.options!);
        native.after(this.active.panel);
      },
      last.className,
    ));
    tab.id = "kosmore-report-tab";
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", "false");
    tab.setAttribute("aria-controls", "kosmore-report");
    last.after(tab);
    const style = el(
      "style",
      "",
      "#md-view.km-report-hidden{display:none!important}.md-views :is([role=tablist],.ui-seg):has(>#kosmore-report-tab),.md-views:has(>#kosmore-report-tab){display:flex;flex-wrap:wrap}.md-views :has(>#kosmore-report-tab)>[role=tab],.md-views:has(>#kosmore-report-tab)>[role=tab]{flex:1 1 auto;min-width:0;padding-inline:7px;min-height:40px}#kosmore-report-tab[aria-selected=true]{background:linear-gradient(var(--gold-1,#fff0bd),var(--gold-2,#f1c66b));color:var(--accent-ink,#261b0d);border-radius:10px}",
    );
    document.head.append(style);
    signal.onabort = () => style.remove();
    tabs.addEventListener(
      "click",
      (e) => {
        if (this.active && !tab.contains(e.target as Node)) this.hide();
      },
      { capture: true, signal },
    );
    tabs.addEventListener(
      "keydown",
      (e) => {
        const key = e.key;
        if (
          (key === "ArrowRight" && e.target === last) ||
          (key === "ArrowLeft" && e.target === tabs.querySelector('[role="tab"]')) ||
          key === "End" ||
          (e.target === tab && ["ArrowLeft", "ArrowRight", "Home"].includes(key))
        ) {
          e.preventDefault();
          e.stopPropagation();
          const to =
            e.target !== tab || key === "End"
              ? tab
              : key === "ArrowLeft"
                ? last
                : tabs.querySelector<HTMLButtonElement>('[role="tab"]');
          to?.focus();
          to?.click();
        }
      },
      { capture: true, signal },
    );
  }
}
