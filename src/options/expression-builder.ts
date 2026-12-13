import { button, el } from "../content/ui";
import { reorderButtons } from "./reorder-buttons";
import { infer, literalValue, printExpr, type Expr, type Statement } from "../shared/expressions";
import { defaultHighlightColor, validHexColor } from "../shared/highlight-colors";
import {
  clearableOperations,
  writableVariables,
  type Catalog,
  type Kind,
} from "../shared/expression-values";

const fieldLabel = (name: string) =>
  name.replace(/^Card\./, "").replace(/([a-z0-9])([A-Z])/g, "$1 $2");
function select(
  label: string,
  items: [string, string][],
  value: string,
  change: (value: string) => void,
) {
  const node = el("select");
  node.setAttribute("aria-label", label);
  const groups = new Map<string, HTMLOptGroupElement>();
  for (const [key, text] of items) {
    const option = new Option(text, key);
    if (label !== "Value or operation") {
      node.add(option);
      continue;
    }
    const group = key.startsWith("field:")
      ? "Properties"
      : key.startsWith("call:")
        ? "Functions"
        : key.startsWith("literal:")
          ? "Values"
          : "Operations";
    let parent = groups.get(group);
    if (!parent) {
      parent = el("optgroup");
      parent.label = group;
      groups.set(group, parent);
      node.append(parent);
    }
    parent.append(option);
  }
  node.value = value;
  node.style.setProperty(
    "--expr-ch",
    String((node.selectedOptions[0]?.textContent?.length ?? 8) + 4) + "ch",
  );
  node.onchange = () => change(node.value);
  return node;
}
const literal = (text: string): Expr => ({ kind: "literal", text });
const defaultValue = (type: Kind, catalog: Catalog): Expr => {
  if (type === "list") {
    const field = Object.keys(catalog.fields).find((k) => catalog.fields[k].type === "list");
    if (field) return { kind: "field", text: field };
  }
  return literal({ decimal: "0", boolean: "true", text: '""', list: "null", null: "null" }[type]);
};
const operators: Record<string, string> = {
  "==": "equals",
  "!=": "does not equal",
  "<": "less than",
  "<=": "at most",
  ">": "greater than",
  ">=": "at least",
  "+": "plus",
  "-": "minus",
  "*": "times",
  "/": "divided by",
  "&&": "All",
  "||": "Any",
};
function groupTerms(expr: Expr, op: string): Expr[] {
  if (expr.kind !== "binary" || expr.op !== op) return [expr];
  return [...groupTerms(expr.left, op), ...groupTerms(expr.right, op)];
}
function removeControl(label: string, action: () => void) {
  const control = button("×", action, "expr-remove");
  control.title = label;
  control.setAttribute("aria-label", label);
  return control;
}
export function readOnlyOperand(expr: Expr, catalog: Catalog): HTMLElement {
  const row = el("span", "expr-description");
  function child(value: Expr) {
    const node = readOnlyOperand(value, catalog);
    if (value.kind === "binary") row.append("(", node, ")");
    else row.append(node);
  }
  if (expr.kind === "literal" || expr.kind === "field") {
    row.classList.add("expr-value", expr.kind);
    row.textContent =
      expr.kind === "field"
        ? fieldLabel(expr.text)
        : expr.text === "null"
          ? "Unavailable"
          : printExpr(expr);
    if (expr.kind === "field") row.title = catalog.fields[expr.text].description;
  } else if (expr.kind === "call") {
    row.append(el("span", "expr-function", expr.name), "(");
    expr.args.forEach((arg, i) => {
      if (i) row.append(", ");
      row.append(readOnlyOperand(arg, catalog));
    });
    row.append(")");
  } else if (expr.kind === "unary") {
    row.append(expr.op === "!" ? "Not " : "−");
    child(expr.value);
  } else if (expr.op === "&&" || expr.op === "||") {
    const terms = el("span", "expr-terms");
    for (const item of groupTerms(expr, expr.op)) terms.append(readOnlyOperand(item, catalog));
    row.append(el("strong", "expr-group-title", expr.op === "&&" ? "All of" : "Any of"), terms);
  } else if (
    (expr.op === "!=" || expr.op === "==") &&
    expr.right.kind === "literal" &&
    expr.right.text === "null"
  ) {
    child(expr.left);
    row.append(expr.op === "!=" ? " is available" : " is unavailable");
  } else {
    child(expr.left);
    row.append(" " + operators[expr.op] + " ");
    child(expr.right);
  }
  return row;
}

export function visualBuilder(body: Statement[], catalog: Catalog, onChange?: () => void) {
  const root = el("div", "expression-builder");
  let editing: object | undefined;
  let refreshPreview: (() => void) | undefined;
  const collapsed = new WeakSet<Statement[]>();
  const editButtons = new WeakMap<object, HTMLButtonElement>();
  const changed = () => {
    onChange?.();
    render();
  };
  function operand(
    expr: Expr,
    type: Kind,
    set: (expr: Expr) => void,
    allowText = false,
    hexColor = false,
  ): HTMLElement {
    const row = el("div", "expr-operand");
    const options: [string, string][] = [];
    const actual = infer(expr, catalog);
    const matches = (t: Kind) => t === type || type === "null" || (allowText && t === "text");
    const kinds: Kind[] =
      type === "null" ? ["decimal", "text", "boolean"] : allowText ? [type, "text"] : [type];
    for (const k of kinds)
      if (k !== "list")
        options.push([
          "literal:" + k,
          k === "decimal" ? "Number" : k === "boolean" ? "True / false" : "Text",
        ]);
    options.push(["literal:null", "Unavailable"]);
    for (const [name, field] of Object.entries(catalog.fields))
      if (matches(field.type)) options.push(["field:" + name, fieldLabel(name)]);
    for (const [name, f] of Object.entries(catalog.functions))
      if (f.result === "same" || matches(f.result))
        options.push(["call:" + name, name + (f.args.length ? "(…)" : "()")]);
    if (matches("decimal")) options.push(["math", "Calculation"], ["negative", "Negate number"]);
    if (matches("boolean"))
      options.push(
        ["compare", "Compare values"],
        ["all", "All of"],
        ["any", "Any of"],
        ["none", "None of"],
        ["not", "Not"],
      );
    let mode: string;
    if (expr.kind === "literal") mode = "literal:" + actual;
    else if (expr.kind === "field") mode = "field:" + expr.text;
    else if (expr.kind === "call") mode = "call:" + expr.name;
    else if (expr.kind === "unary")
      mode =
        expr.op === "-"
          ? "negative"
          : expr.value.kind === "binary" && expr.value.op === "||"
            ? "none"
            : "not";
    else
      mode =
        expr.op === "&&"
          ? "all"
          : expr.op === "||"
            ? "any"
            : actual === "boolean"
              ? "compare"
              : "math";
    row.dataset.mode = mode;
    const replace = (e: Expr) => {
      set(e);
      changed();
    };
    row.append(
      select("Value or operation", options, mode, (key) => {
        const [kind, name] = key.split(":");
        if (kind === "literal") return replace(defaultValue(name as Kind, catalog));
        if (kind === "field") return replace({ kind: "field", text: name });
        if (kind === "call") {
          const f = catalog.functions[name];
          return replace({
            kind: "call",
            name,
            args: f.args.map((t) =>
              defaultValue(t === "any" ? (type === "null" ? "decimal" : type) : t, catalog),
            ),
          });
        }
        if (key === "negative" || key === "not")
          return replace({
            kind: "unary",
            op: key === "not" ? "!" : "-",
            value: defaultValue(key === "not" ? "boolean" : "decimal", catalog),
          });
        const group = ["all", "any", "none"].includes(key);
        const first = defaultValue(group ? "boolean" : "decimal", catalog);
        const node: Expr = {
          kind: "binary",
          op: key === "all" ? "&&" : group ? "||" : key === "compare" ? "==" : "+",
          left: first,
          right: { ...first },
        };
        replace(key === "none" ? { kind: "unary", op: "!", value: node } : node);
      }),
    );
    if (mode === "compare" || mode === "math") {
      const kind = row.firstElementChild as HTMLSelectElement;
      kind.className = "expr-change-kind";
      kind.title = "Change expression type";
      kind.setAttribute("aria-label", "Change expression type");
    }
    if (expr.kind === "literal" && actual !== "null") {
      if (actual === "boolean")
        row.append(
          select(
            "Boolean value",
            [
              ["true", "True"],
              ["false", "False"],
            ],
            expr.text,
            (t) => replace(literal(t)),
          ),
        );
      else {
        const input = el("input");
        input.setAttribute(
          "aria-label",
          hexColor ? "Hex color" : actual === "text" ? "Text value" : "Number value",
        );
        input.value = actual === "text" ? String(literalValue(expr.text)) : expr.text;
        if (hexColor) {
          input.placeholder = defaultHighlightColor;
          input.setCustomValidity(validHexColor(input.value) ? "" : "Enter a valid hex color.");
        }
        input.oninput = () => {
          const next = literal(actual === "text" ? JSON.stringify(input.value) : input.value);
          try {
            infer(next, catalog);
            input.setCustomValidity(
              hexColor && !validHexColor(input.value) ? "Enter a valid hex color." : "",
            );
            set(next);
            refreshPreview?.();
            onChange?.();
          } catch {
            input.setCustomValidity("Enter a number with up to six decimal places.");
          }
        };
        row.append(input);
      }
    } else if (expr.kind === "call") {
      const f = catalog.functions[expr.name];
      row.title = f.description;
      expr.args.forEach((arg, i) => {
        const required = f.args[Math.min(i, f.args.length - 1)];
        const argument = el("div", "expr-argument");
        // Coalesce has one common type. Until a sibling fixes it, a rule return
        // can start the call with either a price or a failure message.
        const siblingType =
          f.result === "same" && allowText
            ? expr.args
                .filter((_, index) => index !== i)
                .map((value) => infer(value, catalog))
                .find((kind) => kind !== "null")
            : undefined;
        const argumentType =
          required !== "any"
            ? required
            : f.result !== "same"
              ? "null"
              : (siblingType ?? (type === "null" ? actual : type));
        argument.append(
          operand(
            arg,
            argumentType,
            (e) => {
              expr.args[i] = e;
            },
            f.result === "same" && allowText && !siblingType,
          ),
        );
        if (f.variadic && expr.args.length > f.args.length)
          argument.append(
            removeControl("Remove argument " + (i + 1), () => {
              expr.args.splice(i, 1);
              changed();
            }),
          );
        row.append(argument);
      });
      if (f.variadic)
        row.append(
          button("Add argument", () => {
            expr.args.push(
              defaultValue(f.args[0] === "any" ? (allowText ? actual : type) : f.args[0], catalog),
            );
            changed();
          }),
        );
    } else if (expr.kind === "unary" && mode !== "none") {
      row.append(
        operand(expr.value, expr.op === "!" ? "boolean" : "decimal", (e) => {
          expr.value = e;
        }),
      );
    } else {
      const bin = expr.kind === "unary" ? expr.value : expr;
      if (bin.kind === "binary") {
        if (["all", "any", "none"].includes(mode)) {
          const terms = groupTerms(bin, bin.op);
          const save = () => {
            const grouped = terms.reduce((left, right): Expr => ({
              kind: "binary",
              op: bin.op,
              left,
              right,
            }));
            set(mode === "none" ? { kind: "unary", op: "!", value: grouped } : grouped);
          };
          terms.forEach((term, i) => {
            const condition = el("div", "expr-condition");
            condition.append(
              operand(term, "boolean", (value) => {
                terms[i] = value;
                save();
              }),
              removeControl("Remove condition " + (i + 1), () => {
                terms.splice(i, 1);
                save();
                changed();
              }),
            );
            row.append(condition);
          });
          row.append(
            button("Add condition", () => {
              terms.push(literal("true"));
              save();
              changed();
            }),
          );
          return row;
        }
        const compare = mode === "compare",
          leftType = infer(bin.left, catalog),
          childType = compare ? leftType : "decimal";
        row.append(
          operand(bin.left, compare ? "null" : childType, (e) => {
            bin.left = e;
            if (compare) {
              const next = infer(e, catalog),
                right = infer(bin.right, catalog);
              if (next !== "null" && right !== "null" && right !== next)
                bin.right = defaultValue(next, catalog);
              if (next !== "decimal" && bin.op !== "!=") bin.op = "==";
            }
          }),
        );
        const allowed = compare
          ? leftType === "decimal"
            ? ["==", "!=", "<", "<=", ">", ">="]
            : ["==", "!="]
          : ["+", "-", "*", "/"];
        row.append(
          select(
            "Operator",
            allowed.map((op) => [op, operators[op]]),
            bin.op,
            (op) => {
              bin.op = op;
              changed();
            },
          ),
        );
        row.append(
          operand(bin.right, childType, (e) => {
            bin.right = e;
          }),
        );
      }
    }
    return row;
  }
  function canLeaveEditor() {
    const invalid = root.querySelector<HTMLInputElement>(".expr-edit-panel input:invalid");
    invalid?.reportValidity();
    return !invalid;
  }

  function addStep(list: Statement[], kind: "if" | "return") {
    if (!canLeaveEditor()) return;
    if (kind === "if") {
      const branch = { condition: literal("true"), body: [] };
      list.push({ kind, branches: [branch] });
      editing = branch;
    } else {
      const statement = { kind, value: defaultValue(catalog.returns, catalog) };
      list.push(statement);
      editing = statement;
    }
    collapsed.delete(list);
    changed();
    editButtons.get(editing)?.focus();
  }
  function addButtons(list: Statement[]) {
    const controls: HTMLElement[] = [
      button("+ If", () => addStep(list, "if")),
      button("+ Return", () => addStep(list, "return")),
    ];
    const menu = el("details", "expr-actions"),
      items = el("div", "expr-action-list");
    function add(statement: Statement) {
      if (!canLeaveEditor()) return;
      list.push(statement);
      collapsed.delete(list);
      editing = statement;
      changed();
      editButtons.get(statement)?.focus();
    }
    for (const name of writableVariables(catalog))
      items.append(
        button("Set " + name, () =>
          add({
            kind: "assign",
            name,
            value: literal(JSON.stringify(name === "HighlightColor" ? defaultHighlightColor : "")),
          }),
        ),
      );
    for (const name of clearableOperations(catalog))
      items.append(button(name + "()", () => add({ kind: "clear", name })));
    menu.append(el("summary", "", "+ Variable"), items);
    controls.push(menu);
    return controls;
  }

  function statements(list: Statement[], host: HTMLElement) {
    for (const [index, statement] of list.entries()) {
      const card = el(
        "section",
        "expr-statement " + (statement.kind === "return" ? "return-step" : "conditional-step"),
      );
      host.append(card);

      function branch(
        label: string,
        key: object,
        children?: Statement[],
        binding?: { get: () => Expr; set: (v: Expr) => void; type: Kind },
        alternative?: number,
      ) {
        const block = el("div", "expr-branch"),
          header = el("div", "expr-line"),
          preview = el("div", "expr-preview"),
          actions = el("div", "expr-tools");
        block.dataset.branch = label.toLowerCase().replace(" ", "-");
        card.append(block);
        block.append(header);
        const body = el("div", "expr-block");
        if (children) {
          const toggle = button(
            "",
            () => {
              if (!canLeaveEditor()) return;
              if (collapsed.has(children)) collapsed.delete(children);
              else collapsed.add(children);
              updateFold();
            },
            "expr-key expr-fold",
          );
          function updateFold() {
            const closed = collapsed.has(children!);
            body.hidden = closed;
            toggle.setAttribute("aria-expanded", String(!closed));
            toggle.setAttribute(
              "aria-label",
              (closed ? "Expand " : "Collapse ") + label + " block",
            );
            toggle.textContent = (closed ? "▸ " : "▾ ") + label;
          }
          updateFold();
          header.append(toggle);
        } else header.append(el("strong", "expr-key", label));
        const describe = () =>
          preview.replaceChildren(
            binding
              ? readOnlyOperand(binding.get(), catalog)
              : statement.kind === "clear"
                ? ""
                : "When no earlier condition matches",
          );
        describe();
        header.append(preview, actions);
        if (onChange && binding) {
          const active = editing === key;
          const edit = button(
            active ? "Done" : "Edit",
            () => {
              if (!canLeaveEditor()) return;
              editing = active ? undefined : key;
              render();
              editButtons.get(key)?.focus();
            },
            "expr-edit",
          );
          edit.setAttribute(
            "aria-label",
            active
              ? "Done editing"
              : label === "Return"
                ? "Edit return value"
                : statement.kind === "assign"
                  ? "Edit " + statement.name
                  : "Edit condition",
          );
          edit.setAttribute("aria-expanded", String(active));
          editButtons.set(key, edit);
          actions.append(edit);
          if (active) {
            const panel = el("div", "expr-edit-panel");
            panel.append(
              el(
                "strong",
                "expr-panel-label",
                label === "Return"
                  ? "Return value"
                  : statement.kind === "assign"
                    ? statement.name === "HighlightColor"
                      ? "Highlight color"
                      : "Message value"
                    : "Condition",
              ),
              operand(
                binding.get(),
                binding.type,
                binding.set,
                statement.kind === "return" &&
                  catalog.scriptKind === "rule" &&
                  !!catalog.fields.FailureMessage,
                statement.kind === "assign" && statement.name === "HighlightColor",
              ),
            );
            block.append(panel);
            refreshPreview = describe;
          }
        }
        if (onChange) {
          const more = el("details", "expr-actions"),
            summary = el("summary", "", "⋯"),
            menu = el("div", "expr-action-list");
          summary.setAttribute("aria-label", label + " actions");
          summary.title = label + " actions";
          more.append(summary, menu);
          actions.append(more);
          if (children) menu.append(...addButtons(children));
          if (statement.kind === "if" && alternative === 0) {
            menu.append(
              button("Add else if", () => {
                if (!canLeaveEditor()) return;
                const next = { condition: literal("true"), body: [] };
                statement.branches.push(next);
                editing = next;
                changed();
                editButtons.get(next)?.focus();
              }),
            );
            if (!statement.otherwise)
              menu.append(
                button("Add else", () => {
                  statement.otherwise = [];
                  changed();
                }),
              );
          }
          if (alternative === undefined || alternative === 0) {
            menu.append(
              ...reorderButtons(list, index, (next) => {
                if (!canLeaveEditor()) return;
                list.splice(0, list.length, ...next);
                changed();
              }),
              button(
                "Remove " +
                  (statement.kind === "assign"
                    ? "assignment"
                    : statement.kind === "clear"
                      ? "clear operation"
                      : statement.kind),
                () => {
                  list.splice(index, 1);
                  changed();
                },
              ),
            );
          } else if (statement.kind === "if") {
            menu.append(
              button("Remove " + label.toLowerCase(), () => {
                if (alternative === -1) delete statement.otherwise;
                else statement.branches.splice(alternative, 1);
                changed();
              }),
            );
          }
        }
        if (children) {
          block.append(body);
          statements(children, body);
        }
      }
      if (statement.kind === "clear") {
        branch(statement.name + "()", statement);
      } else if (statement.kind === "return" || statement.kind === "assign") {
        branch(
          statement.kind === "return" ? "Return" : "Set " + statement.name,
          statement,
          undefined,
          {
            get: () => statement.value,
            set: (value) => {
              statement.value = value;
            },
            type: statement.kind === "return" ? catalog.returns : "text",
          },
        );
      } else {
        for (const [i, entry] of statement.branches.entries())
          branch(
            i ? "Else if" : "If",
            entry,
            entry.body,
            {
              get: () => entry.condition,
              set: (value) => {
                entry.condition = value;
              },
              type: "boolean",
            },
            i,
          );
        if (statement.otherwise)
          branch("Else", statement.otherwise, statement.otherwise, undefined, -1);
      }
    }
    if (onChange && (host === root || !list.length)) {
      const add = el("div", "expr-add");
      add.append(...addButtons(list));
      host.append(add);
    } else if (!list.length) host.append(el("span", "hint", "Continue"));
  }
  function render() {
    refreshPreview = undefined;
    root.replaceChildren();
    if (onChange && !body.length)
      root.append(
        el(
          "p",
          "builder-empty",
          "Start with If to check a condition, or Return to give this rule a value.",
        ),
      );
    statements(body, root);
  }
  render();
  return root;
}
