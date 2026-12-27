import { el, button } from "../content/ui";
import { request } from "../shared/messages";
import {
  finishNames,
  panelKeys,
  panelNames,
  type ReportOptions,
  type ReportState,
} from "../shared/market-reports";
import { appendCheckboxSetting } from "./checkbox-setting";

export function reportSettings(host: HTMLElement, options: () => ReportOptions) {
  const refresh: (() => void)[] = [];
  function subgroup(text: string) {
    const group = el("fieldset", "settings-subgroup report-settings");
    group.append(el("legend", "", text));
    host.append(group);
    return group;
  }
  function toggle(key: keyof ReportOptions, label: string, hint = "") {
    const input = appendCheckboxSetting(
      group,
      "km-report-" + key,
      label,
      hint,
      (value) => Object.assign(options(), { [key]: value }),
      "switch",
      group.childElementCount > 1,
    );
    refresh.push(() => {
      input.checked = !!options()[key];
    });
    return input;
  }
  function choice(
    name: string,
    values: (number | string)[],
    read: () => string | number,
    write: (value: string) => void,
    label = name,
  ) {
    const field = el("label", "label setting-name report-choice", label);
    const select = el("select");
    if (label !== name) select.setAttribute("aria-label", name);
    for (const v of values)
      select.add(new Option(finishNames[v as keyof typeof finishNames] ?? String(v), String(v)));
    select.onchange = () => write(select.value);
    refresh.push(() => {
      select.value = String(read());
    });
    field.append(select);
    return field;
  }
  function standalone(field: HTMLLabelElement) {
    if (group.childElementCount > 1) group.append(el("div", "rule"));
    const row = el("div", "row");
    row.append(field);
    group.append(row);
  }
  let group = subgroup("Downloads and storage");
  toggle("automatic", "Check yesterday for updates");
  toggle("fill", "Download missing and corrected history");
  toggle(
    "firstUse",
    "Wait for first use",
    "Start automatic downloads only after you open KosMore in Market.",
  );
  standalone(
    choice(
      "Keep reports for (days)",
      [30, 15, 7, 3],
      () => options().days,
      (v) => (options().days = Number(v)),
    ),
  );
  const storage = toggle("storage", "Show report storage usage");
  storage.addEventListener("change", () => void readUsage());
  const row = storage.closest(".row")!,
    usage = el("span", "hint"),
    confirm = el("div", "report-confirm");
  row.classList.add("report-storage");
  const clear = button(
    "Clear report cache",
    () => {
      status.textContent = "";
      confirm.hidden = false;
      clear.hidden = true;
      cancel.focus();
    },
    "ghost",
  );
  const cancel = button(
    "Cancel",
    () => {
      confirm.hidden = true;
      clear.hidden = false;
      clear.focus();
    },
    "ghost",
  );
  const status = el("span", "hint");
  status.setAttribute("role", "status");
  row.append(usage, clear, confirm, status);
  confirm.append(
    el("span", "setting-name", "Clear saved market reports on this device?"),
    button("Clear reports", () => {
      void request<ReportState>({ op: "reportClear" }).then(
        () => {
          status.textContent = "Reports cleared.";
          void readUsage();
        },
        () => (status.textContent = "Could not clear reports."),
      );
      confirm.hidden = true;
      clear.hidden = false;
      clear.focus();
    }),
    cancel,
  );
  confirm.hidden = true;
  async function readUsage() {
    usage.hidden = !options().storage;
    if (usage.hidden) return;
    try {
      const s = await request<ReportState>({ op: "reportState" });
      usage.textContent =
        Object.keys(s.versions).length + " reports · " + (s.size / 1048576).toFixed(2) + " MB";
    } catch {
      usage.textContent = "Connect KosMore Services to view storage.";
    }
  }
  group = subgroup("Opening view");
  standalone(
    choice(
      "Default finish",
      Object.keys(finishNames),
      () => options().finish,
      (v) => (options().finish = v as ReportOptions["finish"]),
    ),
  );
  toggle("latest", "Always open the latest available date", "Otherwise open yesterday.");
  toggle("fallback", "Show the latest available report while yesterday is pending");
  toggle("rememberFilters", "Remember filters");
  toggle("rememberSort", "Remember card sorting");
  toggle(
    "detailedProgress",
    "Show transfer details",
    "Include bytes received alongside saved report counts.",
  );
  group = subgroup("Overview");
  toggle("summary", "Market summary");
  toggle("comparisons", "Daily comparisons");
  toggle("trends", "Market trends");
  for (const k of panelKeys) {
    if (k === "sales") group = subgroup("Card rankings");
    if (k === "copies") group = subgroup("Family rankings");
    const input = appendCheckboxSetting(
      group,
      "km-report-" + k,
      panelNames[k],
      "",
      (v) => {
        options().panels[k].visible = v;
        sync();
      },
      "switch",
      group.childElementCount > 1,
    );
    const row = input.closest(".row")!;
    row.classList.add("report-ranking");
    const limit = choice(
      panelNames[k] + " rows",
      [3, 5, 10, 20],
      () => options().panels[k].limit,
      (v) => (options().panels[k].limit = Number(v)),
      "Rows",
    );
    if (k === "price")
      row.append(
        choice(
          "Minimum sales on each day",
          [1, 2, 3, 5, 10, 20],
          () => options().minSales,
          (v) => (options().minSales = Number(v)),
          "Min. sales per day",
        ),
      );
    if (k === "rising" || k === "falling") {
      const key = k === "rising" ? "risingDistinct" : "fallingDistinct";
      row.append(
        choice(
          panelNames[k] + " by",
          ["Copies sold", "Distinct cards"],
          () => (options()[key] ? "Distinct cards" : "Copies sold"),
          (v) => (options()[key] = v === "Distinct cards"),
          "Rank by",
        ),
      );
    }
    limit.classList.add("report-limit");
    row.append(limit);
    function sync() {
      input.checked = options().panels[k].visible;
      for (const select of row.querySelectorAll("select")) select.disabled = !input.checked;
    }
    refresh.push(sync);
  }
  group = subgroup("Breakdowns and search");
  toggle("quests", "Quest breakdown");
  toggle("rarity", "Rarity breakdown");
  toggle("explorer", "Card explorer");
  return () => {
    for (const fn of refresh) fn();
    void readUsage();
  };
}
