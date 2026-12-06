import { installViewStyles } from "../content/collection-editor";
import { editorTabs } from "../content/editor-tabs";
import { deleteButton } from "../content/delete-confirmation";
import { materialIcon } from "../content/material-icon";
import { button, el } from "../content/ui";
import { messageOf } from "../shared/types";
import {
  selectDefault,
  type PricingPolicy,
  type PricingRule,
} from "../shared/pricing-policies";

type NamedItem = { id: string; name: string };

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
  toolbar.append(el("span", "hint", hint), create);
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
      row.append(label(item), actions);
      list.append(row);
    }
  }
  return { host, render, focus };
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
  initial: string,
  cancel: () => void,
  save: (name: string) => void | Promise<void>,
  remove?: () => void | Promise<void>,
) {
  const heading = el("h2", "", `${remove ? "Edit" : "New"} ${kind}`);
  const form = el("form");
  const body = el("div", "kmv-editor-body");
  const details = el("div", "kmv-details");
  const name = el("input");
  name.required = true;
  name.value = initial;
  const field = el("label", "kmv-detail-field");
  field.append(el("span", "kmv-field-caption", kind + " name"), name);
  details.append(field);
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
  if (remove) actions.append(deleteButton(kind, initial, () => void commit(remove)));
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
    void commit(() => save(name.value.trim()));
  };
  return { heading, form, body, details, name };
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
  const editor = editorForm(
    "Rule",
    rule?.name ?? "",
    () => dialog.close(),
    (name) => {
      save({
        id: rule?.id ?? crypto.randomUUID(),
        name,
        enabled: enabled.input.checked,
      });
      dialog.close();
    },
    rule &&
      (() => {
        remove();
        dialog.close();
      }),
  );
  editor.details.append(enabled.field);
  const tabs = editorTabs(
    "pricing-rule",
    "Rule expression",
    ["Expression Builder", "Expression Editor"],
    [el("div"), el("div")],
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

  constructor(private save: (base: PricingPolicy[], policies: PricingPolicy[]) => Promise<void>) {}

  render(policies: PricingPolicy[]) {
    this.policies = policies;
    if (policies.length) installViewStyles();
    this.list.render(policies, (policy) => {
      const name = el("span", "album-name", policy.name);
      if (policy.isDefault)
        name.append(" ", el("em", "album-count", "Default"));
      return name;
    });
  }

  private edit(policy?: PricingPolicy) {
    const base = this.policies;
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
      this.list.focus(policy?.id);
    };
    const isDefault = toggle(
      "Default",
      !this.policies.length || !!policy?.isDefault,
    );
    isDefault.input.disabled = isDefault.input.checked;
    let rules = structuredClone(policy?.rules ?? []);
    const editor = editorForm(
      "Policy",
      policy?.name ?? "",
      close,
      async (name) => {
        const next = {
          id: policy?.id ?? crypto.randomUUID(),
          name,
          rules,
          isDefault: isDefault.input.checked,
        };
        const policies = policy
          ? base.map((p) => (p.id === next.id ? next : p))
          : [...base, next];
        await this.save(base,
          selectDefault(policies, next.isDefault ? next.id : undefined),
        );
        close();
      },
      policy &&
        (async () => {
          await this.save(base,
            selectDefault(base.filter((p) => p.id !== policy.id)),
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
    editor.details.append(isDefault.field);
    editor.body.append(ruleList.host);
    page.append(editor.heading, editor.form);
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
