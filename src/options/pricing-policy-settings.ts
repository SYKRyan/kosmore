import { installViewStyles } from "../content/collection-editor";
import { editorTabs } from "../content/editor-tabs";
import { deleteButton } from "../content/delete-confirmation";
import { materialIcon } from "../content/material-icon";
import { button, el } from "../content/ui";
import { messageOf } from "../shared/types";
import type { Settings } from "../shared/types";
import { SALE_MINIMUMS, validSalePrice } from "../shared/sales-prices";
import { minimumFor, pricingCatalog } from "../shared/pricing-evaluator";
import { expressionEditor } from "./expression-editor";
import { pricingTest } from "./pricing-test";
import { exportPricingPolicy, importPricingPolicy } from "../shared/pricing-policy-file";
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
      for (const [delta, direction, arrow] of [
        [-1, "up", "↑"],
        [1, "down", "↓"],
      ] as const) {
        const next = index + delta;
        const move = button(
          arrow,
          async () => {
            const copy = [...items];
            [copy[index], copy[next]] = [copy[next], copy[index]];
            host.inert = true;
            error.textContent = "";
            try {
              await reorder(copy);
            } catch (cause) {
              error.textContent = messageOf(cause);
            } finally {
              host.inert = false;
              focus(item.id, direction);
            }
          },
          "small ghost",
        );
        move.disabled = next < 0 || next >= items.length;
        move.setAttribute("aria-label", `Move ${direction} ${item.name}`);
        controls.set(direction + item.id, move);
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
  kind: "Policy" | "Rule",
  initial: NamedItem | undefined,
  enabled: HTMLLabelElement,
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
  nameRow.append(caption, name, enabled);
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

function editRule(
  page: HTMLElement,
  rule: PricingRule | undefined,
  save: (rule: PricingRule) => void,
  remove: () => void,
  focus: () => void,
) {
  const title = rule ? "Edit Rule" : "New Rule";
  const dialog = el("dialog", "kmv-dialog pricing-rule-dialog");
  dialog.setAttribute("aria-label", title);
  const enabled = toggle("Enabled", rule?.enabled ?? true);
  const stop = toggle("Stop Processing", rule ? rule.stopProcessing === true : true);
  const expression = expressionEditor(rule?.expression?.source ?? "", pricingCatalog);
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

  constructor(private save: (base: PricingPolicy[], policies: PricingPolicy[]) => Promise<void>, private settings: () => Settings) {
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
        this.edit(importPricingPolicy(await selected.text()), open);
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

  private edit(policy?: PricingPolicy, importButton?: HTMLButtonElement) {
    const base = this.policies;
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
          ? base.map((p) => (p.id === next.id ? next : p))
          : [...base, next];
        await this.save(base,
          selectDefault(policies, next.isDefault ? next.id : undefined),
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
    const test = pricingTest(current, this.settings, navigation.signal);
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
        downloadJson(exportPricingPolicy(draft), `kosmore-${filename}.json`);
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
