import { foldFamilyName } from "../kosmora/families";
import { button, el } from "../content/ui";
import { disclosureIcon, headerIcon } from "../content/icons";
import { moveItem } from "../shared/list-order";
import { segmentedControl } from "./segmented-control";
import { reorderButtons } from "./reorder-buttons";
import { pendingKey, pendingSession, type requestedCards } from "../content/focus-session";
import {
  allowed,
  parents,
  gates,
  chaseKey,
  coverage,
  goals,
  rank,
  type Goal,
  eligible,
  type Gate,
  type Chase,
  type Catalog,
  type FocusOptions,
} from "../shared/focus";
import { loadCatalog, loadChaseCards, loadPrices } from "../shared/focus-data";
import { request, type Session, type Result } from "../shared/messages";
import { messageOf } from "../shared/types";
import { readSettings, saveSettings, withSettingsLock } from "../shared/settings";
import { appendCheckboxSetting } from "./checkbox-setting";

type RequestCard = ReturnType<typeof requestedCards>[number];
const finishes = { any: "Any finish", plain: "Plain", veil: "Veil", fullart: "Full Art" };
function heading(title: string, count?: string) {
  const head = el("div", "focus-heading");
  head.append(el("h4", "", title));
  if (count) head.append(el("span", "settings-group-state", count));
  return head;
}
function packFamilyPicker(
  names: Map<string, string>,
  selected: string[],
  add: (id: string) => void,
) {
  const bar = el("div", "focus-bar family-picker");
  const input = el("input"),
    options = el("ul", "family-options");
  input.type = "search";
  input.disabled = selected.length >= 3;
  input.placeholder = input.disabled ? "Three families selected" : "Search families by name or ID…";
  input.autocomplete = "off";
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-label", "Add pack family");
  input.setAttribute("aria-autocomplete", "list");
  options.id = "pack-family-options";
  options.setAttribute("role", "listbox");
  options.setAttribute("aria-label", "Pack families");
  input.setAttribute("aria-controls", options.id);
  bar.append(input, options);
  const available = [...names]
    .filter(([id]) => !selected.includes(id))
    .map(([id, name]) => ({ id, name, label: foldFamilyName(name), key: foldFamilyName(id) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  let matches: typeof available = [],
    active = -1;
  function close() {
    options.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    active = -1;
  }
  function highlight(index: number) {
    active = index;
    Array.from(options.children).forEach((option, i) => {
      option.classList.toggle("active", i === active);
      if (option.hasAttribute("role")) option.setAttribute("aria-selected", String(i === active));
    });
    const item = options.children[active];
    if (item) {
      input.setAttribute("aria-activedescendant", item.id);
      item.scrollIntoView({ block: "nearest" });
    } else input.removeAttribute("aria-activedescendant");
  }
  function show() {
    const query = foldFamilyName(input.value);
    matches = available
      .filter((f) => f.label.includes(query) || f.key.includes(query))
      .sort((a, b) => Number(b.label.startsWith(query)) - Number(a.label.startsWith(query)))
      .slice(0, 20);
    options.replaceChildren(
      ...matches.map(({ id, name }, index) => {
        const item = el("li");
        item.id = "pack-family-" + index;
        item.setAttribute("role", "option");
        item.append(el("span", "", name), el("small", "", id));
        item.onmousedown = (e) => e.preventDefault();
        item.onclick = () => add(id);
        return item;
      }),
    );
    if (!matches.length) options.append(el("li", "empty", "No matching families."));
    options.hidden = false;
    options.scrollTop = 0;
    input.setAttribute("aria-expanded", "true");
    highlight(-1);
  }
  close();
  input.oninput = () => (input.value.trim() ? show() : close());
  input.onclick = () => {
    if (options.hidden) show();
  };
  input.onblur = close;
  input.onkeydown = (event) => {
    if (event.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "Enter") {
      event.preventDefault();
      const choice = matches[active] ?? (input.value.trim() && matches[0]);
      if (!options.hidden && choice) add(choice.id);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (options.hidden) show();
      if (matches.length)
        highlight(
          event.key === "ArrowDown"
            ? Math.min(active + 1, matches.length - 1)
            : Math.max(0, active - 1),
        );
    }
  };
  return bar;
}
export function focusSettings(sync: (key: string, f: FocusOptions) => void) {
  const fusion = el("div", "focus-settings"),
    fusionStatus = el("p", "status"),
    host = el("div", "focus-settings"),
    recovery = el("div", "settings-group-independent focus-settings"),
    status = el("p", "status"),
    tools = el("div", "focus-tools");
  fusion.dataset.searchGroup = host.dataset.searchGroup = "";
  fusionStatus.setAttribute("role", "status");
  status.setAttribute("role", "status");
  let account = "",
    f: FocusOptions = {},
    revision = 0,
    confirmed = true,
    busy = false;
  let computation: Worker | undefined;
  const inputs = new Map<Gate, HTMLInputElement>();
  const report = (text: string) => (status.textContent = text);
  const run = async (action: () => Promise<void>, feedback = status) => {
    if (busy) return;
    busy = true;
    const rev = revision;
    try {
      await action();
    } catch (e) {
      if (rev === revision) feedback.textContent = messageOf(e);
    } finally {
      busy = false;
      renderInputs();
    }
  };
  async function command<T>(action: string, ids?: string[], token?: string, query?: string) {
    const key = account;
    const sessions = await request<Session[]>({ op: "sessions", accountKey: key });
    const tab = sessions.find((s) => s.account.key === key);
    if (!tab || key !== account)
      throw Error("Open a Kosmora tab with the linked player signed in.");
    const res = (await chrome.tabs.sendMessage(
      tab.tabId,
      { op: "focusOptions", account: key, action, ids, token, query },
      { frameId: 0 },
    )) as Result<T>;
    if (key !== account || !res?.ok) throw Error(res && !res.ok ? res.error : "Account changed.");
    return res.data;
  }
  async function save(update: Partial<FocusOptions>) {
    const key = account;
    const next = await withSettingsLock(async () => {
      const s = await readSettings();
      if (!key || key !== account) throw Error("Check the linked player.");
      if (update.enabled !== undefined ? !s.fusionSettingsEnabled : !s.packOpeningsEnabled)
        throw Error(
          update.enabled !== undefined ? "Enable Fusion first." : "Enable Pack Openings first.",
        );
      const accounts = (s.focusAccounts ??= {});
      const previous = accounts[key] ?? {};
      if (update.chases && JSON.stringify(previous.chases) !== JSON.stringify(f.chases))
        throw Error("Chases changed in another tab. Reopen Settings.");
      accounts[key] = { ...previous, ...update };
      await saveSettings(s);
      return accounts[key];
    });
    if (key !== account) return;
    f = next;
    sync(key, next);
    renderInputs();
  }
  const chases = el("div", "focus-chase");
  chases.dataset.searchGroup = "";
  chases.setAttribute("role", "group");
  chases.setAttribute("aria-label", "Chase preferences");
  host.setAttribute("role", "group");
  host.setAttribute("aria-label", "Pack focuses and chase cards");
  for (const k of ["enabled", "warn", "chase", "requests", "alerts"] as const) {
    const parent = parents[k];
    const feedback = k === "enabled" ? fusionStatus : status;
    const input = appendCheckboxSetting(
      k === "enabled" ? fusion : k === "warn" ? host : chases,
      "focus-" + k,
      gates[k],
      k === "enabled"
        ? "Add a Focus button beside Fuse or Check. Use the tooltip to review and apply families for your quest goal and output rarity."
        : k === "warn"
          ? "Ask before buying if your focuses are still set for a specific Fusion rarity. Pack, chase and all-rarity quest focuses skip this warning."
          : k === "chase"
            ? "Prioritize cards and find families that cover your chase list."
            : "",
      (on) => {
        input.disabled = true;
        void run(async () => {
          const update: Partial<FocusOptions> = { [k]: on };
          if (!on)
            for (const child of Object.keys(parents) as Gate[]) {
              let ancestor = parents[child];
              while (ancestor) {
                if (ancestor === k && f[child]) update[child] = false;
                ancestor = parents[ancestor];
              }
            }
          await save(update);
          if (k === "chase" || k === "requests") resetTools();
          feedback.textContent = "Saved for " + account + ".";
        }, feedback);
      },
      parent ? "checkbox" : "switch",
      false,
    );
    const row = input.closest<HTMLElement>(".row")!;
    if (parent) row.classList.add("settings-subsetting");
    if (k === "enabled" || k === "chase") row.dataset.searchParent = "";
    inputs.set(k, input);
  }
  const launch = button(
    "Manage pack focuses and chase cards",
    () => {
      if (!tools.childElementCount) void run(open);
      else expand(!!tools.hidden);
    },
    "ghost focus-manage",
  );
  launch.append(disclosureIcon(16));
  tools.id = "focus-tools";
  launch.setAttribute("aria-controls", tools.id);
  function expand(show: boolean) {
    tools.hidden = !show;
    launch.setAttribute("aria-expanded", String(show));
  }
  function resetTools() {
    computation?.terminate();
    computation = undefined;
    tools.replaceChildren();
    expand(false);
  }
  fusion.append(fusionStatus);
  host.append(el("div", "rule"), chases, launch, tools, status);
  function renderInputs() {
    for (const [k, input] of inputs) {
      input.checked = f[k] === true;
      const parent = parents[k];
      input.disabled = busy || !account || (!!parent && !allowed(f, parent));
    }
    launch.disabled = busy || !account;
  }
  async function refreshRecovery() {
    const key = account;
    recovery.replaceChildren();
    if (!key) return;
    const pending = await pendingSession(key);
    if (key !== account || !pending) return;
    const msg = el(
      "p",
      "hint",
      "Pending " +
        (pending.defaults ? "default" : "previous") +
        " focuses · " +
        (pending.target.join(", ") || "none"),
    );
    const finish = (action: string) =>
      void run(async () => {
        try {
          await command(action, undefined, pending.token);
          await refreshRecovery();
        } catch (e) {
          msg.textContent = messageOf(e);
        }
      });
    recovery.append(
      msg,
      button("Restore " + (pending.defaults ? "default" : "previous") + " focuses", () =>
        finish("restore"),
      ),
      button("Keep current", () => finish("keep")),
    );
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[pendingKey(account)]) void refreshRecovery();
  });
  async function open() {
    const rev = revision;
    report("Loading pack preferences…");
    const [catalog, requests] = await Promise.allSettled([
      loadCatalog(account),
      allowed(f, "requests") ? command<RequestCard[]>("requests") : Promise.resolve([]),
    ]);
    if (rev !== revision) return;
    const c: Catalog =
      catalog.status === "fulfilled"
        ? catalog.value
        : { schemaVersion: 1, revision: "", complete: false, families: [], subjects: [] };
    if (!c.families.length) {
      const choices = await command<{ id: string; name: string }[]>("families").catch(() => []);
      if (rev !== revision) return;
      c.families = choices.map((family) => ({ ...family, focusable: true }));
    }
    // Extra chase card details must not alter the quest catalog used by pack goals.
    const goalCatalog = catalog.status === "fulfilled" ? { ...c } : undefined;
    const families = eligible(c);
    const names = new Map(families.map((v) => [v.id, v.name]));
    const familyNames = new Map(c.families.map((v) => [v.id, v.name]));
    const cards = new Map(c.subjects.map((v) => [v.id, v]));
    const checked = new Set(cards.keys());
    async function loadChaseDetails() {
      if (c.complete || !families.length) return;
      const ids = [...new Set(list.map((t) => t.subjectId))].filter((id) => !checked.has(id));
      if (!ids.length) return;
      for (const id of ids) checked.add(id);
      const details = await loadChaseCards(
        account,
        ids,
        () => rev === revision && chases.isConnected,
      );
      for (const { familyNames: labels, ...card } of details) {
        cards.set(card.id, card);
        for (const [id, name] of Object.entries(labels ?? {})) familyNames.set(id, name);
      }
      if (rev !== revision || !chases.isConnected) return;
      c.subjects = [...cards.values()];
      renderList();
    }
    let requested = requests.status === "fulfilled" ? requests.value : [];
    let requestError = requests.status === "rejected" ? messageOf(requests.reason) : "";
    const cardName = (id: string) =>
      cards.get(id)?.name ??
      requested.find((r) => r.id === id)?.name ??
      discovered.get(id)?.name ??
      id;
    const defaults = el("fieldset", "focus-panel focus-defaults"),
      chases = el("section", "focus-panel focus-priority"),
      finder = el("section", "focus-panel focus-finder"),
      picker = el("div", "focus-requests"),
      results = el("div", "focus-results");
    const search = el("input");
    search.type = "search";
    search.placeholder = "Find a card by name or ID";
    search.setAttribute("aria-label", search.placeholder);
    const finish = el("select");
    finish.setAttribute("aria-label", "Requested finish");
    for (const [v, label] of Object.entries(finishes)) finish.add(new Option(label, v));
    const first = el("input");
    first.type = "checkbox";
    const check = el("label", "label settings-toggle", "Require #1");
    check.prepend(first);
    let selected = [...(f.defaults ?? [])],
      list = structuredClone(f.chases ?? []);
    confirmed = true;
    function controls(active?: Goal, summary?: string) {
      const hint = el(
        "p",
        "hint",
        summary ??
          (goalCatalog
            ? "Choose a goal across all rarities, or select families below. Save or apply when ready."
            : "Quest data is unavailable. Select families manually."),
      );
      hint.setAttribute("role", "status");
      const selector = segmentedControl<Goal>(
        "pack-focus-goal",
        "Pack goals across all rarities",
        Object.entries(goals) as [Goal, string][],
        (goal) => {
          if (busy) {
            resetSelection();
            return;
          }
          void run(async () => {
            if (!goalCatalog) return;
            defaults.disabled = true;
            hint.textContent = "Checking all rarities…";
            try {
              const progress =
                goal === "mine"
                  ? await command<{ followed: number; missing: string[] }>("quests")
                  : undefined;
              if (progress && !progress.followed)
                throw Error("Follow a quest in Kosmora to use My Quests.");
              const prices = goal === "profit" ? await loadPrices(account) : undefined;
              if (rev !== revision || !defaults.isConnected) return;
              const plan = rank(
                goalCatalog,
                null,
                goal,
                selected,
                progress && new Set(progress.missing),
                prices,
              );
              if (!plan.proposed.length)
                throw Error(
                  prices
                    ? "No priced quest families found across all rarities."
                    : "No matching quest families found across all rarities.",
                );
              if (goalCatalog.complete && !plan.complete)
                throw Error("Incomplete price coverage. Choose families manually.");
              selected = plan.proposed;
              const source = prices
                ? "Plain sales · " + prices.reportDate + " UTC"
                : goalCatalog.complete
                  ? "Full catalog"
                  : "Known quest cards";
              controls(goal, "All rarities · " + source + ". Review before saving or applying.");
            } finally {
              defaults.disabled = false;
              resetSelection();
            }
            defaults.querySelector<HTMLInputElement>(".focus-goals input:checked")?.focus();
          }, hint);
        },
      );
      const row = selector.group;
      row.classList.add("focus-goals");
      row.disabled = !goalCatalog;
      function resetSelection() {
        if (active) selector.select(active);
        else for (const input of row.querySelectorAll("input")) input.checked = false;
      }
      if (active) selector.select(active);
      const picker = packFamilyPicker(names, selected, (id) => {
        selected.push(id);
        controls();
        defaults
          .querySelector<HTMLElement>("input:enabled, .focus-save button:enabled, .focus-family")
          ?.focus();
      });
      defaults.replaceChildren(
        heading("Pack focuses", selected.length + " / 3"),
        row,
        hint,
        picker,
      );
      if (selected.length) {
        const picks = el("div", "focus-bar");
        for (const id of selected) {
          const name = names.get(id) ?? id + " (review)";
          const remove = button(
            name,
            () => {
              selected = selected.filter((v) => v !== id);
              controls();
            },
            "small ghost focus-family",
          );
          remove.append(headerIcon("close", 14));
          remove.setAttribute("aria-label", "Remove " + name);
          picks.append(remove);
        }
        defaults.append(picks);
      }
      const actions = el("div", "focus-bar focus-save");
      defaults.append(actions);
      for (const [label, store, apply] of [
        ["Save defaults", true, false],
        ["Apply now", false, true],
        ["Save & apply", true, true],
      ] as const) {
        const action = button(
          label,
          () =>
            void run(async () => {
              const ids = [...selected];
              if (apply && (await pendingSession(account)))
                throw Error("Restore or keep your temporary focuses first.");
              if (store) await save({ defaults: ids });
              if (apply)
                try {
                  await command("apply", ids);
                } catch (e) {
                  throw Error((store ? "Defaults saved. " : "") + messageOf(e));
                }
              report((store ? "Defaults saved. " : "") + (apply ? "Active focuses verified." : ""));
            }),
          "small",
        );
        action.disabled = !confirmed || selected.some((id) => !names.has(id));
        actions.append(action);
      }
      if (!confirmed)
        defaults.append(
          el("p", "hint", "Confirm your chase order before saving or applying focuses."),
        );
    }
    function changed() {
      confirmed = false;
      renderList();
      controls();
      suggestions();
    }
    const reorder = (next: Chase[]) => {
      list = next;
      changed();
    };
    function renderList() {
      computation?.terminate();
      computation = undefined;
      chases.replaceChildren(heading("Chase priority", String(list.length)));
      void loadChaseDetails();
      if (list.length < 24) return paintChases(coverage(c, list));
      chases.append(el("p", "hint", "Checking all chase priorities…"));
      const worker = (computation = new Worker(new URL("./chase-worker.ts", import.meta.url), {
        type: "module",
      }));
      worker.onmessage = ({ data }) => {
        worker.terminate();
        if (worker !== computation || revision !== rev) return;
        computation = undefined;
        chases.lastElementChild?.remove();
        paintChases(data);
      };
      worker.onerror = () => {
        worker.terminate();
        if (worker === computation && revision === rev)
          chases.replaceChildren(
            el("p", "hint", "Could not compute priorities. Reopen the picker."),
          );
      };
      const ids = new Set(list.map((x) => x.subjectId));
      worker.postMessage({
        catalog: { ...c, subjects: c.subjects.filter((s) => ids.has(s.id)) },
        list,
      });
    }
    function paintChases(plan: ReturnType<typeof coverage>) {
      const reasons = new Map(plan.targets.map((x) => [chaseKey(x.target), x.reason]));
      if (!list.length)
        chases.append(
          el("p", "hint", "Add a card to start your list. Put the cards you want most at the top."),
        );
      list.forEach((t, i) => {
        const row = el("div", "focus-line focus-target");
        row.draggable = true;
        row.ondragstart = (e) => e.dataTransfer?.setData("application/x-chase", String(i));
        row.ondragover = (e) => e.preventDefault();
        row.ondrop = (e) => {
          e.preventDefault();
          const a = e.dataTransfer?.getData("application/x-chase");
          const next = a && moveItem(list, Number(a), i);
          if (next) reorder(next);
        };
        const name = cardName(t.subjectId);
        const detail = el("div", "focus-name");
        const finish = finishes[t.finish] + (t.requireNumberOne ? " #1" : "");
        const reason = t.collected ? "Collected" : reasons.get(chaseKey(t));
        detail.append(
          el("strong", "", name),
          el(
            "p",
            "hint",
            reason && reason !== "Unknown membership" ? finish + " · " + reason : finish,
          ),
        );
        const memberships = cards.get(t.subjectId)?.families;
        if (memberships?.length) {
          const badges = el("ul", "focus-families");
          badges.setAttribute("aria-label", "Card families");
          for (const id of new Set(memberships))
            badges.append(el("li", "focus-state", familyNames.get(id) ?? id));
          detail.append(badges);
        }
        const actions = el("div", "album-actions");
        const remove = button(
          "",
          () => {
            list.splice(i, 1);
            changed();
          },
          "icon-remove",
        );
        remove.title = "Remove " + name;
        remove.setAttribute("aria-label", remove.title);
        remove.append(headerIcon("trash"));
        actions.append(
          button(
            t.collected ? "Reactivate" : "Mark collected",
            () => {
              t.collected = !t.collected;
              changed();
            },
            "small ghost",
          ),
          ...reorderButtons(list, i, reorder, (direction) => "Move " + name + " " + direction),
          remove,
        );
        row.append(el("span", "rank", String(i + 1)), detail, actions);
        chases.append(row);
      });
      const confirm = button(
        "Confirm order",
        () =>
          void run(async () => {
            await save({ chases: structuredClone(list) });
            confirmed = true;
            renderList();
            controls();
            report("Priority saved.");
          }),
        "small primary",
      );
      if (!confirmed) chases.firstElementChild?.append(confirm);
      if (!list.length) return;
      if (!families.length || plan.targets.some((t) => t.reason === "Unknown membership")) {
        chases.append(
          el(
            "p",
            "hint focus-note",
            "Some family details are unavailable. You can still save your chase order.",
          ),
        );
        return;
      }
    }
    let searchTimer = 0,
      sequence = 0;
    const discovered = new Map<string, { name: string; image?: string }>();
    let atlas:
      { query: string; hits: Promise<{ id: string; name: string; image?: string }[]> } | undefined;
    function row(id: string, name: string, request?: RequestCard) {
      const line = el("div", "focus-line");
      const target: Chase = {
        subjectId: id,
        finish: request ? "fullart" : (finish.value as Chase["finish"]),
        requireNumberOne: first.checked,
        collected: false,
      };
      const exists = list.some((v) => chaseKey(v) === chaseKey(target));
      const add = button(
        exists ? "Added" : "Add",
        () => {
          list.push(target);
          changed();
        },
        "small",
      );
      add.title = exists ? name + " is on your chase list" : "Add " + name + " to chase priority";
      add.disabled = exists;
      const picture = cards.get(id)?.image ?? request?.image ?? discovered.get(id)?.image;
      if (picture) {
        try {
          const url = new URL(picture, "https://kosmora.io");
          if (url.origin === "https://kosmora.io") {
            const img = el("img");
            img.src = url.href;
            img.alt = "";
            img.loading = "lazy";
            img.width = 36;
            img.onerror = () => img.remove();
            line.append(img);
          }
        } catch {}
      }
      line.append(el("span", "focus-name", name));
      if (request) {
        const status = request.status.trim();
        const inGame = status.toLowerCase() === "done";
        const label = inGame ? "In Game" : status.charAt(0).toUpperCase() + status.slice(1);
        line.append(el("span", inGame ? "focus-state in-game" : "focus-state", label));
      }
      line.append(add);
      return line;
    }
    const refresh = button(
      "Refresh",
      () =>
        void run(async () => {
          refresh.disabled = true;
          try {
            const items = await command<RequestCard[]>("requests");
            if (rev !== revision || !picker.isConnected) return;
            requested = items;
            requestError = "";
            renderList();
          } catch (e) {
            requestError = messageOf(e);
          } finally {
            refresh.disabled = false;
            renderRequests();
          }
        }),
      "small ghost",
    );
    refresh.prepend(headerIcon("refresh", 14));
    refresh.setAttribute("aria-label", "Refresh requests");
    function renderRequests() {
      if (!allowed(f, "requests")) return;
      const head = heading("Requested Full Art", String(requested.length));
      head.append(refresh);
      picker.replaceChildren(head);
      if (requestError) picker.append(el("p", "error", requestError));
      else if (!requested.length) picker.append(el("p", "hint", "No Full Art requests."));
      for (const item of requested) {
        discovered.set(item.id, item);
        picker.append(row(item.id, item.name, item));
      }
    }
    function suggestions() {
      renderRequests();
      searchCards();
    }
    function searchCards() {
      clearTimeout(searchTimer);
      const batch = ++sequence;
      const q = search.value.trim().toLowerCase();
      results.replaceChildren();
      if (!q) return;
      if (!c.complete && !/^\d+$/.test(q) && q.length >= 2) {
        results.append(el("p", "hint", "Searching drawn cards in the Atlas…"));
        searchTimer = window.setTimeout(async () => {
          if (batch !== sequence || !search.isConnected || rev !== revision) return;
          try {
            if (atlas?.query !== q)
              atlas = { query: q, hits: command("search", undefined, undefined, q) };
            const hits = await atlas.hits;
            if (batch !== sequence || !search.isConnected || rev !== revision) return;
            results.replaceChildren();
            for (const hit of hits) {
              discovered.set(hit.id, hit);
              results.append(row(hit.id, hit.name));
            }
            if (!hits.length)
              results.append(el("p", "hint", "No drawn cards found. Try a card ID."));
            if (hits.length === 36)
              results.append(el("p", "hint", "Showing 36 drawn cards. Refine your search."));
          } catch (e) {
            if (batch === sequence) {
              atlas = undefined;
              results.replaceChildren(el("p", "hint", messageOf(e)));
            }
          }
        }, 350);
        return;
      }
      const matches = c.subjects.filter(
        (x) => (c.complete && x.name.toLowerCase().includes(q)) || x.id === q,
      );
      for (const s of matches.slice(0, 40)) results.append(row(s.id, s.name));
      if (!matches.length && /^[1-9]\d{0,17}$/.test(q))
        results.append(row(q, q + " · Unverified membership"));
      else if (!matches.length)
        results.append(
          el(
            "p",
            "hint",
            c.complete ? "No cards found." : "Search by card ID while the catalog is unavailable.",
          ),
        );
      if (matches.length > 40)
        results.append(el("p", "hint", "Showing 40 results. Refine your search."));
    }
    search.oninput = finish.onchange = searchCards;
    first.onchange = suggestions;
    tools.replaceChildren(defaults);
    controls();
    if (allowed(f, "chase")) {
      const filters = el("div", "focus-bar focus-filters");
      filters.append(search, finish, check);
      finder.append(heading("Find chase cards"), filters, results, picker);
      tools.append(finder, chases);
      renderList();
      suggestions();
    }
    expand(true);
    report(
      !families.length && !c.complete
        ? "Pack families unavailable. Check your linked game tab."
        : "",
    );
  }
  function setAccount(key: string, options?: FocusOptions) {
    revision++;
    account = key;
    f = options ?? {};
    resetTools();
    renderInputs();
    fusionStatus.textContent = key
      ? ""
      : "Connect a Kosmora player to manage family recommendations.";
    report(key ? "" : "Connect a Kosmora player to manage pack focuses.");
    void refreshRecovery();
    if (key && location.hash === "#focus-tools") {
      requestAnimationFrame(() => {
        if (key !== account || location.hash !== "#focus-tools" || !tools.hidden) return;
        if (launch.matches(":disabled")) return;
        void run(open).then(() => {
          requestAnimationFrame(() => {
            if (key !== account || location.hash !== "#focus-tools" || tools.hidden) return;
            launch.focus({ preventScroll: true });
            launch.scrollIntoView({ block: "start", behavior: "instant" });
          });
        });
      });
    }
  }
  setAccount("");
  return { host, fusion, recovery, setAccount };
}
