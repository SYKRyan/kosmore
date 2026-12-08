import { installViewStyles } from "../content/collection-editor";
import { editorTabs } from "../content/editor-tabs";
import { deleteButton } from "../content/delete-confirmation";
import { materialIcon } from "../content/material-icon";
import { button, el } from "../content/ui";
import { reorderButtons } from "./reorder-buttons";
import { messageOf } from "../shared/types";
import type { Settings } from "../shared/types";
import { SALE_MINIMUMS, validSalePrice } from "../shared/sales-prices";
import { minimumFor, pricingCatalog } from "../shared/pricing-evaluator";
import { expressionEditor } from "./expression-editor";
import { compile } from "../shared/expressions";
import { functionLibrary, rewriteCalls, rewritePolicy, validatePolicyFunctions, type PricingFunction } from "../shared/pricing-functions";
import { pricingTest } from "./pricing-test";
import { exportPricingPolicy, importPricingBundle, exportPricingFunction, importPricingFunction } from "../shared/pricing-policy-file";
import { downloadJson } from "./download-json";
import {
  selectDefault,
  variantMinimums, type MinimumCategory, type PolicyMinimums,
  type PricingPolicy,
  type PricingRule,
} from "../shared/pricing-policies";

type NamedItem = { id: string; name: string; description?: string };

/** Policy rows and rule rows use the same Saved Views layout and focus behavior. */
function orderedList<T extends NamedItem>(
  title: string,
  createLabel: string,
  hint: string,
  emptyText: string,
  edit: (item?: T) => void,
  reorder: (items: T[]) => void | Promise<void>,
) {
  const host = el("fieldset", "settings-subgroup pricing-list");
  const toolbar = el("div", "section-top");
  const create = button(createLabel, () => edit(), "small ghost");
  const list = el("ol", "stat-choices");
  list.setAttribute("aria-label", title);
  const empty = el("p", "empty", emptyText);
  const error = el("div", "error");
  error.setAttribute("role", "alert");
  const toolbarActions = el("div", "pricing-toolbar-actions");
  toolbarActions.append(create);
  toolbar.append(el("span", "hint", hint), toolbarActions);
  host.append(el("legend", "", title), toolbar, list, empty, error);
  const controls = new Map<string, HTMLButtonElement>();
  function focus(id?: string, action = "edit") {
    const target = controls.get(action + id);
    (target && !target.disabled
      ? target
      : (controls.get("edit" + id) ?? create)
    ).focus();
  }
  function render(items: T[], label: (item: T) => HTMLElement) {
    controls.clear();
    list.replaceChildren();
    empty.hidden = !!items.length;
    for (const [index, item] of items.entries()) {
      const row = el("li", "stat-choice");
      const actions = el("div", "album-actions");
      const pencil = button("", () => edit(item), "icon-edit");
      pencil.append(materialIcon("edit"));
      pencil.title = "Edit " + item.name;
      pencil.setAttribute("aria-label", pencil.title);
      controls.set("edit" + item.id, pencil);
      actions.append(pencil);
      const moves = reorderButtons(items, index, async (next, direction) => {
        host.inert = true;
        error.textContent = "";
        try {
          await reorder(next);
        } catch (cause) {
          error.textContent = messageOf(cause);
        } finally {
          host.inert = false;
          focus(item.id, direction);
        }
      }, item.name);
      for (const move of moves) {
        controls.set(move.dataset.move + item.id, move);
        actions.append(move);
      }
      const text = el("div","pricing-item-text");
      text.append(label(item));
      if(item.description) {
        const help=el("p","pricing-description",item.description);
        help.id = list.getAttribute("aria-label")!.replaceAll(" ","-")+"-help-"+index;
        pencil.setAttribute("aria-describedby",help.id);
        text.append(help);
      }
      row.append(text, actions);
      list.append(row);
    }
  }
  return { host, render, focus, toolbarActions, error };
}

function toggle(label: string, checked: boolean) {
  const field = el("label", "settings-toggle pricing-switch");
  const input = el("input", "section-switch");
  input.type = "checkbox";
  input.setAttribute("role", "switch");
  input.checked = checked;
  field.append(input, el("span", "album-name", label));
  return { field, input };
}

function editorForm(
  kind: "Policy" | "Rule" | "Function",
  initial: Pick<NamedItem, "name" | "description"> | undefined,
  nameControl: HTMLLabelElement,
  cancel: () => void,
  save: (name: string, description: string) => void | Promise<void>,
  remove?: () => void | Promise<void>,
) {
  const heading = el("h2", "", `${remove ? "Edit" : "New"} ${kind}`);
  const form = el("form");
  const body = el("div", "kmv-editor-body");
  const details = el("div", "kmv-details");
  const name = el("input");
  name.required = true;
  name.value = initial?.name ?? "";
  const nameRow = el("div", "pricing-name-row");
  const caption = el("label", "kmv-field-caption", kind + " name");
  name.id = "pricing-" + kind.toLowerCase() + "-name";
  caption.htmlFor = name.id;
  nameRow.append(caption, name, nameControl);
  const description=el("textarea","pricing-description-input");
  description.rows=3;
  description.value=initial?.description ?? "";
  const descriptionField=el("label","kmv-detail-field");
  descriptionField.append(el("span","kmv-field-caption",kind+" description (optional)"),description);
  details.append(nameRow,descriptionField);
  body.append(details);
  const footer = el("div", "kmv-editor-footer");
  const error = el("p");
  error.setAttribute("role", "alert");
  async function commit(action: () => void | Promise<void>) {
    if (form.inert) return;
    form.inert = true;
    error.textContent = "";
    try {
      await action();
    } catch (cause) {
      error.textContent = messageOf(cause);
    } finally {
      form.inert = false;
    }
  }
  const actions = el("div", "kmv-actions");
  if (remove) actions.append(deleteButton(kind, initial?.name ?? "", () => void commit(remove)));
  const submit = el("button", "kmv-primary", "Save");
  submit.type = "submit";
  actions.append(button("Cancel", cancel), submit);
  footer.append(error, actions);
  form.append(body, footer);
  name.oninput = () => name.setCustomValidity("");
  form.onsubmit = (event) => {
    event.preventDefault();
    if (!name.value.trim()) {
      name.setCustomValidity("Enter a name.");
      name.reportValidity();
      return;
    }
    void commit(() => save(name.value.trim(),description.value.trim()));
  };
  return { heading, form, body, details, name, description, commit };
}

function functionWorkspace(
  page: HTMLElement,
  initial: PricingFunction[],
  commit: (
    next: PricingFunction[],
    names: ReadonlyMap<string, string>,
    catalog: typeof pricingCatalog,
  ) => Promise<void>,
) {
  let definitions = initial;
  let library = functionLibrary(pricingCatalog, definitions);
  const editors = new Set<{
    editor: ReturnType<typeof expressionEditor>;
    type: PricingFunction["returns"];
    scriptKind: "rule" | "function";
    caller: string;
    editing?: string;
  }>();
  async function change(
    next: PricingFunction[],
    names = new Map<string, string>(),
    oldName?: string,
  ) {
    const updated = functionLibrary(pricingCatalog, next);
    for (const open of editors) {
      if (!oldName || open.editing === oldName) continue;
      const source = open.editor.raw();
      if (rewriteCalls(source, new Map([[oldName, ""]])) === source) continue;
      const replacement = next.find(
        (fn) => fn.name === (names.get(oldName) ?? oldName),
      );
      if (!replacement) throw new Error(open.caller + " uses " + oldName + ".");
      if (
        replacement.returns !==
        definitions.find((fn) => fn.name === oldName)?.returns
      ) {
        try {
          compile(rewriteCalls(source, names), {
            ...updated.catalog,
            returns: open.type,
            scriptKind: open.scriptKind,
          });
        } catch (error) {
          throw new Error(open.caller + " — " + messageOf(error));
        }
      }
    }
    await commit(next, names, updated.catalog);
    definitions = next;
    library = updated;
    for (const open of editors)
      open.editor.refresh({ ...library.catalog, returns: open.type, scriptKind: open.scriptKind }, names);
  }
  function create(
    source: string,
    type: PricingFunction["returns"],
    caller: string,
    editing?: string,
    isFunction = false,
  ) {
    const scriptKind: "rule" | "function" = isFunction ? "function" : "rule";
    const editor = expressionEditor(
      source,
      { ...library.catalog, returns: type, scriptKind },
      {
        edit,
        importFile: async (file) => {
          await change(importPricingFunction(await file.text(), definitions));
        },
      },
      isFunction ? "Function script" : "Rule script",
    );
    const open = { editor, type, caller, editing, scriptKind };
    editors.add(open);
    return {
      ...editor,
      release: () => editors.delete(open),
      setType(next: PricingFunction["returns"]) {
        open.type = next;
        editor.refresh({ ...library.catalog, returns: next, scriptKind });
      },
    };
  }
  function edit(name?: string) {
    const already = name && [...editors].find((open) => open.editing === name);
    if (already) return;
    const fn = definitions.find((item) => item.name === name);
    const dialog = el("dialog", "kmv-dialog pricing-rule-dialog");
    dialog.setAttribute("aria-label", fn ? "Edit Function" : "New Function");
    const type = el("select");
    for (const kind of ["boolean", "decimal", "text"])
      type.add(new Option(kind, kind));
    type.value = fn?.returns ?? "decimal";
    const label = el("label", "kmv-detail-field pricing-return-type");
    label.append(el("span", "kmv-field-caption", "Return type"), type);
    const expr = create(
      fn?.source ?? "",
      type.value as PricingFunction["returns"],
      fn?.name ?? "New function",
      name,
      true,
    );
    type.onchange = () =>
      expr.setType(type.value as PricingFunction["returns"]);
    function functionDraft(nextName: string, description: string) {
      const names = new Map<string, string>();
      if (fn && fn.name !== nextName) names.set(fn.name, nextName);
      const nextFn = {
        name: nextName,
        description,
        returns: type.value as PricingFunction["returns"],
        source: expr.raw(),
      };
      const next = fn
        ? definitions.map((entry) => (entry.name === name ? nextFn : entry))
        : [...definitions, nextFn];
      return {
        next: next.map((entry) => ({
          ...entry,
          source: rewriteCalls(entry.source, names),
        })),
        names,
      };
    }
    const form = editorForm(
      "Function",
      fn,
      label,
      () => dialog.close(),
      async (nextName, description) => {
        const draft = functionDraft(nextName, description);
        await change(draft.next, draft.names, name);
        dialog.close();
      },
      fn &&
        (async () => {
          await change(
            definitions.filter((entry) => entry.name !== name),
            new Map(),
            name,
          );
          dialog.close();
        }),
    );
    form.name.id += "-" + editors.size;
    form.details.querySelector("label")!.htmlFor = form.name.id;
    const tabs = editorTabs(
      "pricing-function-" + editors.size,
      "Function expression",
      ["Expression Builder", "Expression Editor"],
      [expr.builder, expr.script],
    );
    form.body.append(tabs.tabSection);
    const heading = el("div", "pricing-page-heading");
    heading.append(
      form.heading,
      button(
        "Export Function",
        () => {
          if (!form.form.reportValidity()) return;
          void form.commit(() => {
            const name = form.name.value.trim();
            const draft = functionDraft(name, form.description.value.trim());
            downloadJson(
              exportPricingFunction(name, draft.next),
              "kosmore-" + name + ".json",
            );
          });
        },
        "small ghost",
      ),
    );
    dialog.append(heading, form.form);
    page.append(dialog);
    dialog.addEventListener(
      "close",
      () => {
        expr.release();
        dialog.remove();
      },
      { once: true },
    );
    dialog.showModal();
    form.name.focus();
  }
  return {
    create,
    get definitions() {
      return definitions;
    },
  };
}

function editRule(
  page: HTMLElement,
  rule: PricingRule | undefined,
  save: (rule: PricingRule) => void,
  remove: () => void,
  focus: () => void,
  workspace: ReturnType<typeof functionWorkspace>,
) {
  const title = rule ? "Edit Rule" : "New Rule";
  const dialog = el("dialog", "kmv-dialog pricing-rule-dialog");
  dialog.setAttribute("aria-label", title);
  const enabled = toggle("Enabled", rule?.enabled ?? true);
  const stop = toggle("Stop Processing", rule ? rule.stopProcessing === true : true);
  const expression = workspace.create(rule?.expression?.source ?? "", "decimal", rule?.name ?? "New rule");
  const editor = editorForm(
    "Rule",
    rule,
    enabled.field,
    () => dialog.close(),
    (name, description) => {
      const source = expression.source();
      save({
        id: rule?.id ?? crypto.randomUUID(),
        name,
        ...(description && {description}),
        enabled: enabled.input.checked,
        ...(source && {expression: {version: 1 as const, source}}),
        ...(stop.input.checked && {stopProcessing: true}),
      });
      dialog.close();
    },
    rule &&
      (() => {
        remove();
        dialog.close();
      }),
  );
  editor.details.append(stop.field);
  const tabs = editorTabs(
    "pricing-rule",
    "Rule expression",
    ["Expression Builder", "Expression Editor"],
    [expression.builder, expression.script],
  );
  editor.body.append(tabs.tabSection);
  dialog.append(editor.heading, editor.form);
  page.append(dialog);
  dialog.addEventListener(
    "close",
    () => {
      expression.release();
      dialog.remove();
      focus();
    },
    { once: true },
  );
  dialog.showModal();
  editor.name.focus();
  editor.name.select();
}

export class PricingPolicySettings {
  private policies: PricingPolicy[] = [];
  private list = orderedList<PricingPolicy>(
    "Pricing Policies",
    "New Policy",
    "Choose a default pricing policy.",
    "No pricing policies yet.",
    (policy) => this.edit(policy),
    (policies) => this.save(this.policies, policies),
  );
  readonly host = this.list.host;

  constructor(private save: (base: PricingPolicy[], policies: PricingPolicy[], functions?: { base: PricingFunction[]; next: PricingFunction[] }) => Promise<void>, private settings: () => Settings) {
    const file = el("input");
    file.type = "file";
    file.accept = ".json,application/json";
    file.hidden = true;
    const open = button("Import Policy", () => file.click(), "small ghost");
    file.onchange = async () => {
      const selected = file.files?.[0];
      file.value = "";
      if (!selected) return;
      this.list.error.textContent = "";
      try {
        const contents = await selected.text();
        const bundle = importPricingBundle(contents, this.settings().salesPricingFunctions);
        this.edit(bundle.policy, open, bundle.definitions);
      } catch (error) {
        this.list.error.textContent = messageOf(error);
        open.focus();
      }
    };
    this.list.toolbarActions.prepend(open, file);
  }

  render(policies: PricingPolicy[]) {
    this.policies = policies;
    if (policies.length) installViewStyles();
    this.list.render(policies, (policy) => {
      const name = el("span", "album-name", policy.name);
      if (policy.enabled === false)
        name.append(" ", el("em", "album-count policy-disabled", "Disabled"));
      if (policy.isDefault)
        name.append(" ", el("em", "album-count", "Default"));
      return name;
    });
  }

  private edit(policy?: PricingPolicy, importButton?: HTMLButtonElement, importedFunctions?: PricingFunction[]) {
    let base = this.policies;
    let baseFunctions = this.settings().salesPricingFunctions;
    let workingPolicies = base;
    const existing = importButton ? undefined : policy;
    installViewStyles();
    const page = el("section", "kmv-dialog pricing-policy-page");
    const app = this.host.closest("main")!;
    const navigation = new AbortController();
    const scroll = window.scrollY;
    const close = () => {
      if (!page.isConnected) return;
      navigation.abort();
      page.remove();
      delete app.dataset.editingGroup;
      window.scrollTo(0, scroll);
      if (importButton && !this.policies.some(p => p.id === policy?.id)) importButton.focus();
      else this.list.focus(policy?.id);
    };
    const isDefault = toggle(
      "Default",
      !this.policies.some(p => p.enabled !== false) || !!policy?.isDefault,
    );
    isDefault.input.disabled = isDefault.input.checked;
    let rules = structuredClone(policy?.rules ?? []);
    const enabled = toggle("Enabled", policy?.enabled !== false);
    const minimums: PolicyMinimums = {...policy?.minimums};
    const id = policy?.id ?? crypto.randomUUID();
    const current = (name = policy?.name ?? "", description = policy?.description): PricingPolicy => ({
      id, name, rules, ...(description && {description}), isDefault: enabled.input.checked && isDefault.input.checked,
      ...(!enabled.input.checked && {enabled:false}), ...(Object.keys(minimums).length && {minimums}),
    });
    const workspace = functionWorkspace(page, importedFunctions ?? baseFunctions, async (next, names, catalog) => {
      const policies = workingPolicies.map(p => rewritePolicy(p, names));
      const updated = rewritePolicy(current(), names);
      for (const p of [...policies, updated]) validatePolicyFunctions(p, catalog);
      if (!importButton) {
        await this.save(base, policies, { base: baseFunctions, next });
        base = this.policies;
        baseFunctions = this.settings().salesPricingFunctions;
      }
      workingPolicies = policies;
      setRules(updated.rules);
    });
    const syncDefault = () => {
      if (!enabled.input.checked) isDefault.input.checked = false;
      else if (!base.some(p => p.id !== id && p.enabled !== false)) isDefault.input.checked = true;
      isDefault.input.disabled = !enabled.input.checked || isDefault.input.checked && (!!policy?.isDefault || !base.some(p => p.id !== id && p.enabled !== false));
    };
    enabled.input.onchange = syncDefault;
    syncDefault();
    const editor = editorForm(
      "Policy",
      policy,
      enabled.field,
      close,
      async (name, description) => {
        const next = current(name, description);
        const policies = existing
          ? workingPolicies.map((p) => (p.id === next.id ? next : p))
          : [...workingPolicies, next];
        await this.save(base,
          selectDefault(policies, next.isDefault ? next.id : undefined),
          { base: baseFunctions, next: workspace.definitions },
        );
        close();
      },
      existing &&
        (async () => {
          await this.save(base,
            selectDefault(base.filter((p) => p.id !== existing.id)),
          );
          close();
        }),
    );
    const ruleList = orderedList<PricingRule>(
      "Rules",
      "New Rule",
      "Rules are applied from top to bottom.",
      "No rules yet.",
      (rule) =>
        editRule(
          page,
          rule,
          (next) => {
            setRules(
              rule
                ? rules.map((r) => (r.id === next.id ? next : r))
                : [...rules, next],
            );
          },
          () => setRules(rules.filter((r) => r.id !== rule?.id)),
          () => ruleList.focus(rule?.id),
          workspace,
        ),
      setRules,
    );
    function setRules(next: PricingRule[]) {
      rules = next;
      ruleList.render(rules, (rule) => {
        const enabled = toggle(rule.name, rule.enabled);
        enabled.input.setAttribute("aria-label", "Enable " + rule.name);
        enabled.input.onchange = () => {
          rule.enabled = enabled.input.checked;
        };
        return enabled.field;
      });
    }
    setRules(rules);
    const floors = el("div", "policy-minimums");
    function minimumGroup(title:string) {
      const group=el("section","minimum-group"),header=el("div","minimum-row minimum-head");
      header.append(el("span","","Category"),el("span","","Default"),el("span","","Override"),el("span"));
      group.append(el("h3","",title),header);floors.append(group);return group;
    }
    const rarityFloors=minimumGroup("Rarity minimums"), specialFloors=minimumGroup("Special copies");
    for (const category of Object.keys({...SALE_MINIMUMS,...variantMinimums}) as MinimumCategory[]) {
      const row = el("div","minimum-row"), label = category === "NumberOne" ? "#1" : category === "FullArt" ? "Full art" : category;
      const input = el("input");
      input.type = "number"; input.step = "0.000001";
      const min = Object.hasOwn(SALE_MINIMUMS, category) ? SALE_MINIMUMS[category as keyof typeof SALE_MINIMUMS] : 0.000001;
      input.min = String(min);
      const inherited = minimumFor(category, {...current(), minimums:{}}, this.settings());
      input.placeholder = "Use default";
      input.value = minimums[category]?.toString() ?? "";
      input.setAttribute("aria-label", label + " minimum");
      const reset=button("↺",()=>{input.value="";input.dispatchEvent(new Event("input"));input.focus();},"minimum-reset");
      reset.title="Reset "+label+" minimum";reset.setAttribute("aria-label",reset.title);reset.disabled=!input.value;
      input.oninput = () => {
        reset.disabled=!input.value && !input.validity.badInput;
        const valid = !input.validity.badInput && (!input.value || validSalePrice(input.valueAsNumber, min));
        input.setCustomValidity(valid ? "" : "Enter a valid minimum of at least " + min + ".");
        if (valid && input.value) minimums[category] = input.valueAsNumber;
        else delete minimums[category];
      };
      const defaultValue = el("span", "minimum-default");
      defaultValue.append(
        el("span", "minimum-default-caption", "Default "),
        inherited.toLocaleString(undefined, { maximumFractionDigits: 6 }),
      );
      row.append(el("strong", "", label), defaultValue, input, reset);
      (Object.hasOwn(SALE_MINIMUMS,category)?rarityFloors:specialFloors).append(row);
    }
    const test = pricingTest(() => current(editor.name.value.trim() || "Custom Pricing"), () => ({ ...this.settings(), salesPricingFunctions: workspace.definitions }), navigation.signal);
    editor.details.append(isDefault.field);
    editor.body.append(editorTabs("pricing-policy","Policy settings",["Rules","Minimums","Test"],[ruleList.host,floors,test.host],
      index => { if(index===2)void test.enter(); else test.leave(); }).tabSection);
    const heading = el("div", "pricing-page-heading");
    if (importButton) editor.heading.textContent = "Import Policy";
    const share = button("Export Policy", () => {
      if (!editor.form.reportValidity()) return;
      void editor.commit(() => {
        const draft = current(editor.name.value.trim(), editor.description.value.trim());
        const filename = draft.name.replace(/[^\p{L}\p{N}_-]+/gu, "-").slice(0, 80) || "policy";
        downloadJson(exportPricingPolicy(draft, workspace.definitions), `kosmore-${filename}.json`);
      });
    }, "small ghost");
    heading.append(editor.heading, share);
    page.append(heading, editor.form);
    app.append(page);
    app.dataset.editingGroup = this.host.closest("section[id]")!.id;
    // Reveal the target group before Settings follows its link.
    document.addEventListener("click", event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest(".settings-nav-link, .header .account-badge")) close();
    }, { capture: true, signal: navigation.signal });
    window.addEventListener("hashchange", () => {
      close();
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }, { signal: navigation.signal });
    window.scrollTo(0, 0);
    editor.name.focus();
    editor.name.select();
  }
}
