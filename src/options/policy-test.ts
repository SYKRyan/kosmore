import { button, el } from "../content/ui";
import { appendStopProcessingIcon } from "./rule-indicators";
import { readPolicySnapshots } from "../policy-snapshots";
import { type TestCopy } from "../pricing-collection";
import { ServicesCardStore } from "../services-card-store";
import {
  pricingValues,
  marketValues,
  personalValues,
  availabilityFields,
  type PricingData,
} from "../shared/pricing-card";
import {
  decimal,
  decimalText,
  rarityFlags,
  type Values,
  type Value,
  valueText,
  type ScriptVariables,
} from "../shared/expression-values";
import {
  preparePolicy,
  pricingCatalog,
  highlightCatalog,
  runPolicy,
  listingSuccessText,
} from "../shared/pricing-evaluator";
import type { PricingPolicy } from "../shared/pricing-policies";
import { FINISHES, FINISH_LABEL, type Settings } from "../shared/types";
import { pricingCardSearch, matchDetails, type CardMatch } from "./pricing-card-search";
import serviceConfig from "../../public/services-config.json";
import { visualBuilder, readOnlyOperand } from "./expression-builder";
import { defaultHighlightColor, validHexColor } from "../shared/highlight-colors";
import { scriptRun } from "../shared/expressions";

function colorPreview(hex: string) {
  const preview = el("span", "test-color-preview");
  const swatch = el("span", "highlight-color-swatch");
  swatch.style.backgroundColor = hex;
  swatch.setAttribute("aria-hidden", "true");
  preview.append(swatch, hex);
  return preview;
}

function variableSnapshot(current: ScriptVariables, previous?: ScriptVariables) {
  const list = el("dl", "trace-variables");
  for (const name of Object.keys(current) as (keyof ScriptVariables)[]) {
    if (current.HighlightColor !== undefined && name !== "HighlightColor") continue;
    const pair = el("div");
    if (previous && current[name] !== previous[name]) pair.className = "changed";
    const value = current[name];
    const display = el("dd");
    display.append(
      name === "HighlightColor" && validHexColor(value)
        ? colorPreview(value)
        : valueText(value ?? null),
    );
    pair.append(el("dt", "", name), display);
    list.append(pair);
  }
  return list;
}

const marketStore = new ServicesCardStore();
async function active() {
  const [connection, state] = await Promise.all([
    marketStore.connection(),
    chrome.storage.local.get(["kosmore.gameAccountHint", "kosmore.pricingAccount"]),
  ]);
  const verified = state["kosmore.pricingAccount"],
    hint = state["kosmore.gameAccountHint"];
  const account = hint === undefined || hint === verified ? verified : undefined;
  return {
    account: typeof account === "string" && account ? account : undefined,
    connection,
  };
}
async function loadValues(copy: TestCopy, account: string | undefined, settings: Settings) {
  const current = await active();
  if (current.account !== account) throw new Error("The active account changed. Reopen Test.");
  const [snapshot] = await readPolicySnapshots(
    [copy.target],
    new Set(Object.keys(pricingCatalog.fields)),
    account,
    settings.salesDiscountThreshold,
    true,
  );
  if ((await active()).account !== account)
    throw new Error("The active account changed. Reopen Test.");
  return snapshot;
}
function kosmo(price: string) {
  const [integer, fraction] = price.split(".");
  return (
    integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (fraction ? "." + fraction : "") + " Kosmo"
  );
}
export function policyTest(
  policy: () => PricingPolicy,
  settings: () => Settings,
  signal: AbortSignal,
  highlights = false,
) {
  const catalog = highlights ? highlightCatalog : pricingCatalog;
  const host = el("div", "pricing-test"),
    info = el("p", "test-card-meta"),
    inspector = el("details", "test-inspector"),
    fields = el("div", "test-fields"),
    trace = el("div", "policy-trace"),
    summary = el("section", "policy-result"),
    finish = el("select"),
    finishField = el("label", "test-finish", "Test finish");
  for (const [key, label] of Object.entries(FINISH_LABEL)) finish.add(new Option(label, key));
  finishField.append(finish);
  summary.setAttribute("role", "status");
  let selected: CardMatch | undefined,
    baseline: Values = {},
    cardData: PricingData = {},
    overrides: Values = {},
    values: Values = {},
    account: string | undefined,
    base = serviceConfig.defaultBaseUrl,
    revision = 0,
    selection = 0,
    activePanel = false;
  const boxes: {
    box: HTMLElement;
    status: HTMLElement;
    icon: HTMLElement;
    decisions: HTMLElement;
  }[] = [];
  const search = pricingCardSearch(
    marketStore,
    () => ({ account, base }),
    (match) => {
      if (!match && !selected) return;
      selected = match;
      overrides = {};
      finish.value = "plain";
      void choose();
    },
  );
  const run = button("Run", () => void execute(), "test-run"),
    reset = button("Reset overrides", () => {
      overrides = {};
      initializeFields();
      resetTrace();
    });
  run.disabled = reset.disabled = true;
  inspector.hidden = finishField.hidden = true;
  finish.onchange = () => void choose();
  inspector.append(el("summary", "", "Card values and overrides"), fields, reset);
  function resetTrace() {
    revision++;
    summary.hidden = true;
    summary.replaceChildren();
    boxes.length = 0;
    trace.replaceChildren();
    const prepared = preparePolicy(policy(), settings().salesPricingFunctions, catalog);
    for (const { rule, compiled, error } of prepared.rules) {
      const box = el("section", "test-rule"),
        header = el("header"),
        icon = el("span", "test-icon", "○"),
        status = el("span", "rule-state", rule.enabled ? "Ready" : "Disabled"),
        decisions = el("ol", "decision-list"),
        definition = el("details", "rule-definition");
      icon.setAttribute("aria-hidden", "true");
      header.append(icon, el("strong", "", rule.name));
      appendStopProcessingIcon(header, rule);
      header.append(status);
      definition.append(el("summary", "", "Rule expression"));
      try {
        if (!compiled) throw new Error(error);
        definition.append(visualBuilder(compiled.body, prepared.catalog));
      } catch (error) {
        definition.append(el("p", "error", (error as Error).message));
      }
      box.append(header);
      if (rule.description) box.append(el("p", "pricing-description", rule.description));
      box.append(decisions, definition);
      trace.append(box);
      boxes.push({ box, status, icon, decisions });
    }
  }
  function initializeFields() {
    values = { ...baseline, ...overrides };
    const guards = new Map<string, HTMLSelectElement | HTMLInputElement>();
    const format = (v: Value) =>
      v === null
        ? ""
        : typeof v === "bigint"
          ? decimalText(v)
          : Array.isArray(v)
            ? JSON.stringify(v)
            : String(v);
    function refreshDerivedFields() {
      values.ownedMinimum = Object.hasOwn(overrides, "Card.OwnedCopyCount")
        ? undefined
        : baseline.ownedMinimum;
      const finish = FINISHES.find((key) => FINISH_LABEL[key] === values["Card.Finish"]);
      const numberOne = values["Card.IsNumberOne"];
      function update(name: string, value: Value) {
        const control = guards.get(name);
        if (control?.disabled) {
          values[name] = value;
          control.value = format(value);
        }
      }
      const market = marketValues(
        finish,
        typeof numberOne === "boolean" ? numberOne : undefined,
        cardData,
      );
      for (const [key, value] of Object.entries({
        ...market,
        ...personalValues(
          finish,
          typeof numberOne === "boolean" ? numberOne : undefined,
          cardData,
          settings(),
          typeof values["Card.Rarity"] === "string" ? values["Card.Rarity"] : undefined,
        ),
      }))
        update("Card." + key, value);
      for (const [key, value] of Object.entries({
        ...availabilityFields(values),
        ...rarityFlags(values["Card.Rarity"]),
      }))
        update(key, value);
    }
    fields.replaceChildren();
    for (const [name, field] of Object.entries(pricingCatalog.fields)) {
      if (!name.startsWith("Card.")) continue;
      const row = el("div", "test-field"),
        enable = el("input"),
        caption = el("label"),
        value = values[name] ?? null;
      enable.type = "checkbox";
      enable.checked = Object.hasOwn(overrides, name);
      enable.setAttribute("aria-label", "Override " + name);
      const input = field.type === "boolean" ? el("select") : el("input");
      if (input instanceof HTMLSelectElement)
        for (const s of name === "Card.IsMine" ? ["true", "false"] : ["", "true", "false"])
          input.add(new Option(s || "Unavailable", s));
      else
        input.placeholder =
          name === "Card.OwnedCopyCount" && typeof baseline.ownedMinimum === "bigint"
            ? "At least " + decimalText(baseline.ownedMinimum)
            : "Unavailable";
      input.value = format(value);
      input.disabled = !enable.checked;
      input.setAttribute("aria-label", name);
      input.setAttribute("form", "pricing-test-overrides");
      caption.title = field.description;
      caption.append(
        enable,
        document.createTextNode(name.slice(5).replace(/([a-z])([A-Z])/g, "$1 $2")),
      );
      guards.set(name, input);
      enable.onchange = () => {
        input.disabled = !enable.checked;
        if (enable.checked) {
          overrides[name] = values[name];
          input.focus();
        } else {
          delete overrides[name];
          values[name] = baseline[name];
          input.value = format(values[name] ?? null);
          input.setCustomValidity("");
        }
        refreshDerivedFields();
        resetTrace();
      };
      input.oninput = () => {
        try {
          const s = input.value;
          let v: Value = s;
          if (!s) v = name === "Card.IsMine" ? false : null;
          else if (field.type === "decimal") v = decimal(s);
          else if (field.type === "boolean") v = s === "true";
          else if (field.type === "list") {
            const parsed: unknown = JSON.parse(s);
            if (!Array.isArray(parsed) || !parsed.every((x) => typeof x === "string"))
              throw new Error("Use a JSON list of text values.");
            v = parsed;
          }
          overrides[name] = values[name] = v;
          refreshDerivedFields();
          input.setCustomValidity("");
        } catch (error) {
          input.setCustomValidity((error as Error).message);
        }
        resetTrace();
      };
      row.append(caption, input);
      fields.append(row);
    }
    refreshDerivedFields();
  }
  function selectedCopy(match: CardMatch) {
    const copy =
      match.source === "Collection"
        ? match
        : {
            ...match,
            target: {
              ...match.target,
              variant: {
                veil: finish.value === "veil",
                fullArt: finish.value === "fullart",
              },
            },
          };
    return copy;
  }
  async function reloadFields(match: CardMatch, current: () => boolean) {
    const copy = selectedCopy(match);
    const snapshot = await loadValues(copy, account, settings());
    if (!current() || signal.aborted) return false;
    cardData = snapshot;
    baseline = pricingValues(copy.target, snapshot, settings());
    initializeFields();
    return true;
  }
  async function choose() {
    const version = ++selection;
    resetTrace();
    fields.replaceChildren();
    run.disabled = reset.disabled = true;
    inspector.hidden = true;
    info.textContent = selected ? matchDetails(selected) : "";
    finishField.hidden = selected?.source !== "Card cache";
    if (!selected) return;
    try {
      if (!(await reloadFields(selected, () => version === selection))) return;
      run.disabled = reset.disabled = false;
      inspector.hidden = false;
    } catch (error) {
      if (version === selection) info.textContent = (error as Error).message;
    }
  }
  async function execute() {
    if (highlights && !validHexColor(policy().defaultColor)) {
      resetTrace();
      summary.textContent = "Enter a valid default highlight color.";
      summary.hidden = false;
      return;
    }
    for (const field of fields.querySelectorAll<HTMLInputElement>("input,select"))
      if (!field.checkValidity()) {
        inspector.open = true;
        field.reportValidity();
        return;
      }
    resetTrace();
    const version = revision;
    try {
      if (!selected || !(await reloadFields(selected, () => version === revision))) return;
    } catch (error) {
      if (version === revision) {
        summary.textContent = (error as Error).message;
        summary.hidden = false;
      }
      return;
    }
    const prepared = preparePolicy(policy(), settings().salesPricingFunctions, catalog);
    const iterator = runPolicy(prepared, { ...values }, settings(), true);
    let previous = scriptRun({}, highlights).variables;
    const start = el("div", "trace-start");
    start.append(el("strong", "", "Start of policy"), variableSnapshot(previous));
    trace.prepend(start);
    for (let step = iterator.next(); ; step = iterator.next()) {
      if (version !== revision || signal.aborted) return;
      if (step.done) {
        const { price, raw, minimum, exit, message, variables } = step.value;
        const heading = el("div", "result-price"),
          details = el("dl");
        if (highlights) {
          const { color } = step.value;
          const result = el("div", "test-highlight-result");
          const hex =
            color ??
            variables.HighlightColor ??
            prepared.policy.defaultColor ??
            defaultHighlightColor;
          result.append(
            el("strong", "", color ? "Apply Highlight" : "Don't Apply Highlight"),
            colorPreview(hex),
          );
          heading.append(el("span", "", "Custom highlight"), result);
          details.append(el("dt", "", "Exit"), el("dd", "", exit));
          summary.append(heading, details, variableSnapshot(variables));
          summary.hidden = false;
          return;
        }
        heading.append(
          el("span", "", "Final price"),
          el("strong", "", price ? kosmo(price) : "No price"),
        );
        const row = (key: string, value: string) =>
          details.append(el("dt", "", key), el("dd", "", value));
        if (raw) row("Rule return", kosmo(raw));
        if (minimum && price) row("Minimum applied", minimum + " · " + kosmo(price));
        if (!price) row("Listing warning", message);
        else if (variables.SuccessMessage?.trim()) row("Listing success", variables.SuccessMessage);
        else {
          row("Sell Single", listingSuccessText(prepared.policy.name, price, false));
          row("Sell Several", listingSuccessText(prepared.policy.name, price, true));
        }
        row("Exit", exit);
        summary.append(heading, details, variableSnapshot(variables));
        summary.hidden = false;
        return;
      }
      const event = step.value,
        box = boxes[event.index];
      box.icon.textContent = {
        running: "▶",
        disabled: "–",
        unreached: "○",
        skipped: "↷",
        returned: "✓",
        failed: "!",
      }[event.state];
      box.box.dataset.state = event.state;
      box.status.textContent = {
        running: "Running",
        disabled: "Disabled",
        unreached: "Not reached",
        skipped: "Skipped",
        returned: "Returned",
        failed: "Failure",
      }[event.state];
      const steps = (event.steps ?? []).map(({ label, variables, decision, depth }) => {
        const step = el("li", ""),
          line = el("div", "trace-decision");
        step.style.marginInlineStart = Math.min(depth, 5) + "rem";
        if (label) line.append(el("code", "", label));
        if (decision) line.append(el("span", "decision-branch", decision.branch));
        if (decision?.condition) line.append(readOnlyOperand(decision.condition, prepared.catalog));
        if (decision?.result) {
          const result = el("strong", "decision-result", decision.result);
          result.dataset.result = decision.result;
          line.append(result);
        }
        if (decision?.condition?.kind === "binary") {
          for (const operand of [decision.condition.left, decision.condition.right]) {
            if (operand.kind !== "field" || !operand.text.startsWith("Card.")) continue;
            const value = values[operand.text];
            const minimum = operand.text === "Card.OwnedCopyCount" && values.ownedMinimum;
            const shown =
              value != null
                ? valueText(value)
                : typeof minimum === "bigint"
                  ? "at least " + decimalText(minimum)
                  : "Unavailable";
            line.append(el("small", "decision-value", operand.text.slice(5) + " = " + shown));
          }
        }
        step.append(line, variableSnapshot(variables, previous));
        previous = variables;
        return step;
      });
      if (event.state === "skipped" || event.state === "returned" || event.state === "failed") {
        const outcome = el(
          "li",
          "rule-outcome",
          event.state === "returned"
            ? event.message.replace(
                /^Returned ([\d.-]+) Kosmo$/,
                (_, n: string) => "Returned " + kosmo(n),
              )
            : event.message,
        );
        const final = event.variables ?? previous;
        outcome.append(variableSnapshot(final, previous));
        previous = final;
        steps.push(outcome);
      }
      box.decisions.replaceChildren(...steps);
      if (event.state === "running")
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
    }
  }
  async function enter(force = false) {
    activePanel = true;
    const version = ++selection;
    resetTrace();
    const reuse = !force && selected && !run.disabled;
    search.resetPending();
    run.disabled = reset.disabled = true;
    try {
      const next = await active();
      if (version !== selection || signal.aborted) return;
      search.ready();
      const nextBase = next.connection?.base ?? serviceConfig.defaultBaseUrl;
      if (reuse && next.account === account && base === nextBase) {
        run.disabled = reset.disabled = false;
        return;
      }
      account = next.account;
      base = nextBase;
      selected = undefined;
      search.reset();
      void choose();
    } catch (error) {
      if (version === selection) {
        search.ready();
        info.textContent = (error as Error).message;
      }
    }
  }
  function leave() {
    activePanel = false;
    search.close();
    selection++;
    revision++;
  }
  const accountChanged = (changes: Record<string, unknown>) => {
    if (
      activePanel &&
      [
        "kosmore.gameAccountHint",
        "kosmore.pricingAccount",
        "kosmore.servicesConnectionChanged",
      ].some((k) => Object.hasOwn(changes, k))
    )
      void enter(true);
  };
  // Refresh only the affected tester. Keep in-progress overrides intact.
  let ownershipRevision = 0;
  const ownershipChanged = (
    message: { op?: string; account?: string; ids?: string[] },
    sender: chrome.runtime.MessageSender,
  ) => {
    if (
      sender.id !== chrome.runtime.id ||
      sender.tab ||
      message?.op !== "policyObservationsChanged" ||
      !activePanel ||
      !account ||
      (message.account && message.account !== account) ||
      !selected ||
      !message.ids?.includes(selected.target.subjectId)
    )
      return;
    const version = selection,
      revision = ++ownershipRevision,
      match = selected;
    const copy = selectedCopy(match);
    void loadValues(copy, account, settings())
      .then((snapshot) => {
        if (
          signal.aborted ||
          revision !== ownershipRevision ||
          version !== selection ||
          selected !== match ||
          !activePanel
        )
          return;
        const next = pricingValues(copy.target, snapshot, settings());
        const field = "Card.OwnedCopyCount";
        if (next[field] === baseline[field] && next.ownedMinimum === baseline.ownedMinimum) return;
        baseline[field] = next[field];
        baseline.ownedMinimum = next.ownedMinimum;
        if (Object.hasOwn(overrides, field)) return;
        values[field] = next[field];
        values.ownedMinimum = next.ownedMinimum;
        const input = fields.querySelector<HTMLInputElement>('[aria-label="Card.OwnedCopyCount"]');
        if (input) {
          input.value = typeof next[field] === "bigint" ? decimalText(next[field]) : "";
          input.placeholder =
            typeof next.ownedMinimum === "bigint"
              ? "At least " + decimalText(next.ownedMinimum)
              : "Unavailable";
        }
        resetTrace();
      })
      .catch(() => {
        /* A later selection or Run retries the local read. */
      });
  };
  chrome.runtime.onMessage.addListener(ownershipChanged);
  chrome.storage.onChanged.addListener(accountChanged);
  signal.addEventListener(
    "abort",
    () => {
      search.close();
      chrome.storage.onChanged.removeListener(accountChanged);
      chrome.runtime.onMessage.removeListener(ownershipChanged);
    },
    { once: true },
  );
  const tools = el("div", "test-controls");
  tools.append(search.host, run);
  host.append(tools, info, finishField, summary, inspector, el("h3", "", "Rule trace"), trace);
  return { host, enter, leave };
}
