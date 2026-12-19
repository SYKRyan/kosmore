import { button, el } from "../content/ui";
import { pendingKey, pendingSession, type requestedCards } from "../content/focus-session";
import {
  allowed,
  parents,
  gates,
  chaseKey,
  coverage,
  eligible,
  familyId,
  type Gate,
  type Chase,
  type Catalog,
  type FocusOptions,
} from "../shared/focus";
import { loadCatalog } from "../shared/focus-data";
import { request, type Session, type Result } from "../shared/messages";
import { messageOf } from "../shared/types";
import { readSettings, saveSettings, withSettingsLock } from "../shared/settings";
import { appendCheckboxSetting } from "./checkbox-setting";

type RequestCard = ReturnType<typeof requestedCards>[number];
const describe = (c: Chase) =>
  [c.finish === "fullart" ? "Full Art" : c.finish, c.requireNumberOne ? "#1" : ""].join(" ");
export function focusSettings(sync: (key: string, f: FocusOptions) => void) {
  const host = el("div", "focus-settings"),
    recovery = el("div", "settings-group-independent focus-settings"),
    status = el("p", "status"),
    tools = el("div", "focus-tools");
  host.dataset.searchGroup = "";
  status.setAttribute("role", "status");
  let account = "",
    f: FocusOptions = {},
    revision = 0,
    confirmed = true,
    busy = false;
  let computation: Worker | undefined;
  const inputs = new Map<Gate, HTMLInputElement>();
  const report = (text: string) => (status.textContent = text);
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    busy = true;
    const rev = revision;
    try {
      await action();
    } catch (e) {
      if (rev === revision) report(messageOf(e));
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
      if (!key || key !== account || !s.fusionSettingsEnabled)
        throw Error("Check the linked player and enable Fusion.");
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
  host.setAttribute("aria-label", "Family Recommendation preferences");
  for (const k of ["enabled", "restore", "warn", "chase", "requests", "alerts"] as const) {
    const parent = parents[k];
    const input = appendCheckboxSetting(
      k === "chase" || parent === "chase" ? chases : host,
      "focus-" + k,
      gates[k],
      parent ? "" : "Use Focus beside Fuse to review families. These preferences save immediately.",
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
          tools.replaceChildren();
          report("Saved for " + account + ".");
        });
      },
      parent ? "switch" : "checkbox",
      false,
    );
    const row = input.closest<HTMLElement>(".row")!;
    if (parent) row.classList.add("settings-subsetting");
    if (k === "enabled" || k === "chase") row.dataset.searchParent = "";
    inputs.set(k, input);
  }
  const launch = button("Manage pack focuses and chase cards", () => void run(open));
  launch.className = "ghost focus-manage";
  host.append(chases, launch, tools, status);
  function renderInputs() {
    for (const [k, input] of inputs) {
      input.checked = f[k] === true;
      const parent = parents[k];
      input.disabled = busy || !account || (!!parent && !allowed(f, parent));
    }
    launch.disabled = busy || !account || !f.enabled;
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
    const [catalog, choices, requests] = await Promise.allSettled([
      loadCatalog(account),
      command<{ id: string; name: string }[]>("families"),
      allowed(f, "requests") ? command<RequestCard[]>("requests") : Promise.resolve([]),
    ]);
    if (rev !== revision || !f.enabled) return;
    const c: Catalog =
      catalog.status === "fulfilled"
        ? catalog.value
        : { schemaVersion: 1, revision: "", complete: false, families: [], subjects: [] };
    const families = c.complete
      ? eligible(c)
      : choices.status === "fulfilled"
        ? choices.value.filter((x) => familyId(x.id) && x.name.toLowerCase() !== "piracy")
        : [];
    const names = new Map(families.map((v) => [v.id, v.name]));
    const cards = new Map(c.subjects.map((v) => [v.id, v]));
    const requested = requests.status === "fulfilled" ? requests.value : [];
    const cardName = (id: string) =>
      cards.get(id)?.name ??
      requested.find((r) => r.id === id)?.name ??
      discovered.get(id)?.name ??
      id;
    const title = (ids: string[]) =>
      ids.map((id) => names.get(id) ?? id + " (review)").join(", ") || "None";
    const defaults = el("div"),
      chases = el("div"),
      picker = el("div"),
      results = el("div");
    const search = el("input");
    search.type = "search";
    search.placeholder = "Find a card by name or ID";
    search.setAttribute("aria-label", search.placeholder);
    const finish = el("select");
    finish.setAttribute("aria-label", "Requested finish");
    for (const [v, label] of [
      ["any", "Any finish"],
      ["plain", "Plain"],
      ["veil", "Veil"],
      ["fullart", "Full Art"],
    ])
      finish.add(new Option(label, v));
    const first = el("input");
    first.type = "checkbox";
    const check = el("label", "", "Require #1");
    check.prepend(first);
    let selected = [...(f.defaults ?? [])],
      list = structuredClone(f.chases ?? []);
    confirmed = true;
    function controls() {
      defaults.replaceChildren(el("strong", "", "Pack focuses · " + title(selected)));
      const select = el("select");
      select.setAttribute("aria-label", "Add pack family");
      select.add(new Option("Choose a family", ""));
      for (const [id, name] of names) if (!selected.includes(id)) select.add(new Option(name, id));
      select.disabled = selected.length >= 3;
      select.onchange = () => {
        if (select.value) {
          selected.push(select.value);
          controls();
        }
      };
      defaults.append(select);
      for (const id of selected)
        defaults.append(
          button("Remove " + (names.get(id) ?? id), () => {
            selected = selected.filter((v) => v !== id);
            controls();
          }),
        );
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
        );
        action.disabled = !confirmed || selected.some((id) => !names.has(id));
        defaults.append(action);
      }
    }
    function changed() {
      confirmed = false;
      renderList();
      controls();
      suggestions();
    }
    const reorder = (a: number, b: number) => {
      if (a === b || b < 0 || b >= list.length) return;
      list.splice(b, 0, ...list.splice(a, 1));
      changed();
    };
    function renderList() {
      computation?.terminate();
      computation = undefined;
      chases.replaceChildren(el("strong", "", "Chase priority"));
      if (list.length < 24 || !c.complete) return paintChases(coverage(c, list));
      chases.append(el("p", "hint", "Checking all chase priorities…"));
      const worker = (computation = new Worker(new URL("./chase-worker.ts", import.meta.url), {
        type: "module",
      }));
      worker.onmessage = ({ data }) => {
        worker.terminate();
        if (worker !== computation || revision !== rev) return;
        computation = undefined;
        chases.replaceChildren(el("strong", "", "Chase priority"));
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
      list.forEach((t, i) => {
        const row = el("div", "focus-line");
        row.draggable = true;
        row.ondragstart = (e) => e.dataTransfer?.setData("application/x-chase", String(i));
        row.ondragover = (e) => e.preventDefault();
        row.ondrop = (e) => {
          e.preventDefault();
          const a = e.dataTransfer?.getData("application/x-chase");
          if (a && list[Number(a)]) reorder(Number(a), i);
        };
        const up = button("Move up", () => reorder(i, i - 1)),
          down = button("Move down", () => reorder(i, i + 1));
        up.disabled = i === 0;
        down.disabled = i === list.length - 1;
        row.append(
          el(
            "span",
            "",
            String(i + 1) +
              ". " +
              cardName(t.subjectId) +
              " · " +
              describe(t) +
              " · " +
              (t.collected ? "Collected" : reasons.get(chaseKey(t))),
          ),
          up,
          down,
          button(t.collected ? "Reactivate" : "Mark collected", () => {
            t.collected = !t.collected;
            changed();
          }),
          button("Remove", () => {
            list.splice(i, 1);
            changed();
          }),
        );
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
      );
      confirm.disabled = confirmed;
      const use = button("Use suggested families", () => {
        selected = plan.best;
        controls();
      });
      use.disabled =
        !confirmed ||
        !c.complete ||
        !plan.best.length ||
        plan.targets.some((x) => x.reason === "Unknown membership");
      chases.append(confirm, el("p", "hint", "Suggested · " + title(plan.best)), use);
    }
    let searchTimer = 0,
      sequence = 0;
    const discovered = new Map<string, { name: string; image?: string }>();
    function suggestions() {
      clearTimeout(searchTimer);
      const batch = ++sequence;
      const q = search.value.trim().toLowerCase();
      picker.replaceChildren();
      results.replaceChildren();
      function row(id: string, name: string, request?: RequestCard) {
        const line = el("div", "focus-line");
        const target: Chase = {
          subjectId: id,
          finish: request ? "fullart" : (finish.value as Chase["finish"]),
          requireNumberOne: first.checked,
          collected: false,
        };
        const exists = list.some((v) => chaseKey(v) === chaseKey(target));
        const add = button(exists ? "Added" : "Add", () => {
          list.push(target);
          changed();
        });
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
        line.append(
          el("span", "", name + (request ? " · Full Art requested · " + request.status : "")),
          add,
        );
        return line;
      }
      if (allowed(f, "requests")) {
        picker.append(
          el("strong", "", "Requested Full Art"),
          button("Refresh requests", () => void run(open)),
        );
        if (requests.status === "rejected")
          picker.append(el("p", "hint", messageOf(requests.reason)));
        else if (!requested.length) picker.append(el("p", "hint", "No Full Art requests."));
        for (const item of requested) picker.append(row(item.id, item.name, item));
      }
      if (!q) return;
      if (!c.complete && !/^\d+$/.test(q) && q.length >= 2) {
        results.append(el("p", "hint", "Searching drawn cards in the Atlas…"));
        searchTimer = window.setTimeout(async () => {
          if (batch !== sequence || !search.isConnected || rev !== revision) return;
          try {
            const hits = await command<{ id: string; name: string; image?: string }[]>(
              "search",
              undefined,
              undefined,
              q,
            );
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
            if (batch === sequence) results.replaceChildren(el("p", "hint", messageOf(e)));
          }
        }, 350);
        return;
      }
      const matches = c.subjects.filter((x) => x.name.toLowerCase().includes(q) || x.id === q);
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
    search.oninput = finish.onchange = first.onchange = suggestions;
    tools.replaceChildren(defaults);
    controls();
    if (allowed(f, "chase")) {
      tools.append(finish, check, search, results, picker, chases);
      renderList();
      suggestions();
    }
    report(c.complete ? "" : "Family catalog unavailable. Chase suggestions are paused.");
  }
  function setAccount(key: string, options?: FocusOptions) {
    revision++;
    computation?.terminate();
    computation = undefined;
    account = key;
    f = options ?? {};
    tools.replaceChildren();
    renderInputs();
    report(key ? "" : "Connect a Kosmora player to manage family recommendations.");
    void refreshRecovery();
  }
  setAccount("");
  return { host, recovery, setAccount };
}
