import { el, button } from "../content/ui";
import { materialIcon } from "../content/material-icon";
import {
  compile,
  tokens,
  printScript,
  SCRIPT_INDENT,
  ExpressionError,
  type Statement,
} from "../shared/expressions";
import { clearableOperations, clearOperations, type Catalog } from "../shared/expression-values";
import { expressionCodeSurface } from "./expression-code-surface";
import { visualBuilder } from "./expression-builder";
import { rewriteCalls } from "../shared/pricing-functions";

export interface FunctionActions {
  edit(name?: string): void;
  importFile(file: File): Promise<void>;
}
let editorSequence = 0;
export function expressionEditor(
  initial: string,
  initialCatalog: Catalog,
  actions?: FunctionActions,
  label = "Rule script",
) {
  const catalog = { ...initialCatalog };
  const id = "expression-" + ++editorSequence;
  const builder = el("div"),
    script = el("div", "expression-editor"),
    workspace = el("div", "expr-workspace");
  const input = el("textarea"),
    diagnostic = el("p", "error");
  const surface = expressionCodeSurface(input, catalog);
  const { stage, paint } = surface;
  input.setAttribute("aria-label", label);
  input.spellcheck = false;
  input.wrap = "off";
  const keys = el(
    "small",
    "expr-key-hint",
    "Ctrl+Space for suggestions · Tab or Enter to accept · Tab to indent · Esc then Tab to leave",
  );
  keys.id = id + "-key-hint";
  input.setAttribute("aria-describedby", keys.id);
  diagnostic.setAttribute("role", "status");
  const discovery = el("aside", "expr-discovery"),
    search = el("input"),
    items = el("div", "expr-items");
  const paneTitle = "Fields and functions";
  discovery.setAttribute("aria-label", paneTitle);
  discovery.id = id + "-discovery";
  const toggle = button(
    paneTitle,
    () => {
      if (completion || workspace.classList.contains("pane-open")) {
        close();
        showDiscovery(false);
      } else showDiscovery(true);
    },
    "expr-pane-toggle",
  );
  toggle.setAttribute("aria-controls", discovery.id);
  toggle.setAttribute("aria-expanded", "false");
  function showDiscovery(open: boolean) {
    workspace.classList.toggle("pane-open", open);
    toggle.setAttribute("aria-expanded", String(open || !!completion));
    if (open) search.focus();
    else toggle.focus();
  }
  const heading = el("div", "expr-pane-heading");
  heading.append(el("strong", "", paneTitle));
  discovery.append(heading, search, items);
  discovery.onkeydown = (event) => {
    if (event.key === "Escape" && workspace.classList.contains("pane-open")) {
      event.preventDefault();
      event.stopPropagation();
      close();
      showDiscovery(false);
    } else if (event.target === search && ["ArrowDown", "ArrowUp", "Enter"].includes(event.key)) {
      event.preventDefault();
      if (!offered.length) return;
      if (event.key === "Enter") accept(selection < 0 ? 0 : selection);
      else move(event.key === "ArrowDown" ? 1 : -1);
    }
  };
  search.placeholder = "Search fields and functions";
  search.setAttribute("aria-label", search.placeholder);
  const getItems = () => [
    ...Object.entries(catalog.fields).map(([key, f]) => ({
      key,
      signature: key + " · " + f.type,
      detail: f.description,
      insert: key,
      group: "Fields",
    })),
    ...Object.entries(catalog.functions).map(([key, f]) => ({
      key,
      signature:
        key +
        "(" +
        f.args.join(", ") +
        (f.variadic ? ", …" : "") +
        ")" +
        (f.script ? " · " + f.result : ""),
      detail: f.description,
      insert: key + (!f.args.length ? "()" : "("),
      group: f.script ? "My Functions" : "Functions",
    })),
    ...clearableOperations(catalog).map((key) => ({
      key,
      signature: key + "()",
      detail:
        "Set " +
        clearOperations[key].filter((name) => Object.hasOwn(catalog.fields, name)).join(", ") +
        " to null.",
      insert: key + "()",
      group: "Functions",
    })),
  ];
  let catalogItems = getItems();
  const functionTools = el("div", "expr-function-tools");
  const file = el("input");
  file.type = "file";
  file.accept = ".json,application/json";
  file.hidden = true;
  const fileError = el("p", "error");
  fileError.setAttribute("role", "alert");
  if (actions) {
    functionTools.append(
      button("Import Function", () => file.click()),
      button("New Function", () => actions.edit()),
    );
    discovery.append(file, fileError);
    file.onchange = async () => {
      const selected = file.files?.[0];
      file.value = "";
      fileError.textContent = "";
      if (!selected) return;
      try {
        await actions.importFile(selected);
      } catch (error) {
        fileError.textContent = (error as Error).message;
      }
    };
  }
  let tree: Statement[] = [],
    lastValid = "",
    problem = "",
    selection = -1,
    offered: typeof catalogItems = [];
  let manualQuery = "";
  let completion: { start: number; end: number; caret: number; anchorEnd: number } | undefined;
  items.id = id + "-options";
  items.setAttribute("role", "listbox");
  items.setAttribute("aria-label", paneTitle);
  for (const control of [input, search]) {
    control.setAttribute("aria-controls", items.id);
    control.setAttribute("aria-autocomplete", "list");
  }
  function selectItem(index: number) {
    selection = index;
    const rows = items.querySelectorAll<HTMLElement>('[role="option"]');
    rows.forEach((row, i) => row.setAttribute("aria-selected", String(i === index)));
    const current = rows[index];
    for (const control of [input, search]) {
      if (current) control.setAttribute("aria-activedescendant", current.id);
      else control.removeAttribute("aria-activedescendant");
    }
    if (!current) return;
    const row = current.getBoundingClientRect(),
      list = items.getBoundingClientRect();
    if (row.bottom > list.bottom) items.scrollTop += row.bottom - list.bottom;
    else if (row.top < list.top) items.scrollTop += row.top - list.top;
  }
  function move(direction: number) {
    const count = offered.length;
    if (count)
      selectItem(
        selection < 0 ? (direction > 0 ? 0 : count - 1) : (selection + direction + count) % count,
      );
  }
  function showItems(query: string, fromCode: boolean) {
    const needle = query.toLowerCase();
    offered = catalogItems.filter((i) =>
      fromCode
        ? i.key.toLowerCase().startsWith(needle) ||
          i.key.split(".").at(-1)!.toLowerCase().startsWith(needle)
        : (i.signature + " " + i.detail).toLowerCase().includes(needle),
    );
    items.replaceChildren();
    const library = actions && !fromCode ? el("div") : undefined;
    if (library) {
      // Keep keyboard option order aligned with the library at the top of the sidebar.
      offered.sort(
        (a, b) => Number(b.group === "My Functions") - Number(a.group === "My Functions"),
      );
      library.append(el("strong", "expr-group", "My Functions"));
      items.append(library);
    }
    let previousGroup = "";
    offered.forEach((item, index) => {
      const group = item.group;
      if (group !== previousGroup && !(library && group === "My Functions")) {
        items.append(el("strong", "expr-group", group));
        previousGroup = group;
      }
      const row = button("", () => accept(index), "expr-catalog-item");
      row.id = items.id + "-" + index;
      row.setAttribute("role", "option");
      row.setAttribute("aria-label", item.signature);
      row.setAttribute("aria-description", item.detail);
      row.onmousedown = (e) => e.preventDefault();
      row.append(el("span", "expr-signature", item.signature), el("small", "", item.detail));
      if (library && actions && group === "My Functions") {
        const entry = el("div", "expr-function-entry");
        const edit = button("", () => actions.edit(item.key), "icon-edit");
        edit.append(materialIcon("edit"));
        edit.title = "Edit function " + item.key;
        edit.setAttribute("aria-label", edit.title);
        entry.append(row, edit);
        library.append(entry);
      } else items.append(row);
    });
    library?.append(functionTools);
    if (!offered.length) items.append(el("p", "hint", "No matching fields or functions."));
    items.scrollTop = 0;
    selectItem(offered.length && (fromCode || query) ? 0 : -1);
  }
  function close() {
    completion = undefined;
    workspace.classList.remove("completing");
    toggle.setAttribute("aria-expanded", String(workspace.classList.contains("pane-open")));
    search.value = manualQuery;
    showItems(manualQuery, false);
  }
  function accept(index: number) {
    const item = offered[index];
    if (!item) return;
    const validRange =
      completion &&
      completion.caret === input.selectionStart &&
      completion.anchorEnd === input.selectionEnd;
    const start = validRange ? completion!.start : input.selectionStart;
    let end = validRange ? completion!.end : input.selectionEnd;
    if (input.value[end] === "(") {
      if (item.insert.endsWith("()")) end += input.value[end + 1] === ")" ? 2 : 1;
      else if (item.insert.endsWith("(")) end++;
    }
    input.setRangeText(item.insert, start, end, "end");
    close();
    if (workspace.classList.contains("pane-open")) showDiscovery(false);
    input.focus();
    update();
  }
  function suggest(all = false) {
    const caret = input.selectionStart,
      anchorEnd = input.selectionEnd;
    if (surface.inCommentOrString(caret)) {
      if (completion) close();
      return;
    }
    const prefix =
      caret === anchorEnd ? (input.value.slice(0, caret).match(/[A-Za-z_][\w.]*$/)?.[0] ?? "") : "";
    if (!prefix && !all) {
      if (completion) close();
      return;
    }
    const suffix =
      caret === anchorEnd ? (input.value.slice(caret).match(/^[\w.]*/)?.[0] ?? "") : "";
    completion = {
      start: caret - prefix.length,
      end: anchorEnd + suffix.length,
      caret,
      anchorEnd,
    };
    workspace.classList.add("completing");
    toggle.setAttribute("aria-expanded", "true");
    search.value = prefix;
    showItems(prefix, true);
  }
  function trackCaret() {
    if (
      completion &&
      (completion.caret !== input.selectionStart || completion.anchorEnd !== input.selectionEnd)
    )
      close();
  }
  for (const event of ["selectionchange", "select", "pointerup", "keyup"])
    input.addEventListener(event, trackCaret);
  function renderBuilder() {
    builder.replaceChildren();
    const view = visualBuilder(tree, catalog, () => {
      input.value = lastValid = printScript(tree);
      paint();
    });
    if (problem) {
      view.inert = true;
      builder.append(
        el("p", "error", problem),
        button("Discard invalid script changes", () => {
          input.value = lastValid;
          update();
        }),
      );
    }
    builder.append(view);
  }
  function update() {
    let offset: number | undefined;
    try {
      tree = compile(input.value, catalog).body;
      lastValid = input.value;
      problem = "";
    } catch (error) {
      offset = error instanceof ExpressionError ? error.offset : 0;
      const before = input.value.slice(0, offset).split("\n");
      problem =
        "Line " +
        before.length +
        ", column " +
        (before.at(-1)!.length + 1) +
        ". " +
        (error as Error).message;
    }
    diagnostic.textContent = problem;
    input.setAttribute("aria-invalid", String(!!problem));
    paint(offset);
    renderBuilder();
  }
  input.oninput = () => {
    update();
    suggest();
  };
  input.addEventListener("beforeinput", (event) => {
    if (
      !event.cancelable ||
      event.isComposing ||
      input.selectionStart !== input.selectionEnd ||
      !["insertLineBreak", "insertParagraph"].includes(event.inputType)
    )
      return;
    const edit = surface.branchNewline(input.selectionStart);
    if (!edit) return;
    event.preventDefault();
    input.setSelectionRange(edit.from, edit.to);
    // Chromium records this as one native undo step.
    if (!document.execCommand?.("insertText", false, edit.insert)) {
      input.setRangeText(edit.insert, edit.from, edit.to, "end");
      update();
    }
    input.setSelectionRange(edit.caret, edit.caret);
    close();
  });
  let releaseTab = false;
  input.onkeydown = (e) => {
    if (e.key === "Escape") {
      releaseTab = true;
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === "Tab") {
      if (releaseTab) {
        releaseTab = false;
        return;
      }
      e.preventDefault();
      if (
        completion &&
        offered.length &&
        !e.shiftKey &&
        input.selectionStart === input.selectionEnd
      ) {
        accept(selection);
        return;
      }
      const start = input.selectionStart,
        end = input.selectionEnd,
        text = input.value,
        direction = input.selectionDirection;
      if (!e.shiftKey && start === end) input.setRangeText(SCRIPT_INDENT, start, end, "end");
      else {
        const from = text.slice(0, start).lastIndexOf("\n") + 1;
        const last = end > start && text[end - 1] === "\n" ? end - 1 : end;
        const newline = text.indexOf("\n", last),
          to = newline === -1 ? text.length : newline;
        const lines = text.slice(from, to).split("\n"),
          delta = (line: string) =>
            e.shiftKey
              ? -(line.slice(0, SCRIPT_INDENT.length).match(/^(?: +|\t)/)?.[0].length ?? 0)
              : SCRIPT_INDENT.length;
        const adjusted = lines
          .map((line) => (e.shiftKey ? line.slice(-delta(line)) : SCRIPT_INDENT + line))
          .join("\n");
        input.setRangeText(adjusted, from, to);
        const left = Math.max(from, start + delta(lines[0]));
        input.setSelectionRange(
          left,
          start === end ? left : Math.max(left, end + adjusted.length - (to - from)),
          direction,
        );
      }
      close();
      update();
      return;
    }
    releaseTab = false;
    if (e.ctrlKey && e.code === "Space") {
      e.preventDefault();
      suggest(true);
      return;
    }
    if (!completion || !offered.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      move(e.key === "ArrowDown" ? 1 : -1);
    }
    if (e.key === "Enter") {
      e.preventDefault();
      accept(selection);
    }
  };
  input.onblur = () => {
    setTimeout(() => {
      if (
        completion &&
        document.activeElement !== input &&
        !discovery.contains(document.activeElement)
      )
        close();
    }, 0);
  };
  search.oninput = () => {
    manualQuery = search.value;
    showItems(manualQuery, false);
  };
  workspace.append(stage, discovery);
  script.append(toggle, workspace, keys, diagnostic);
  input.value = initial;
  update();
  close();
  return {
    builder,
    script,
    raw: () => input.value,
    refresh(next: Catalog, names: ReadonlyMap<string, string> = new Map()) {
      Object.assign(catalog, next);
      const start = input.selectionStart,
        end = input.selectionEnd;
      const source = rewriteCalls(input.value, names);
      if (source !== input.value) {
        // Apply individual token edits backwards so the selection follows renamed calls.
        const before = tokens(input.value),
          after = tokens(source);
        let left = start,
          right = end;
        for (let i = before.length - 1; i >= 0; i--) {
          const { at, text } = before[i];
          if (text === after[i].text) continue;
          const delta = after[i].text.length - text.length;
          const shift = (pos: number) =>
            pos <= at
              ? pos
              : pos >= at + text.length
                ? pos + delta
                : at + Math.min(pos - at, after[i].text.length);
          left = shift(left);
          right = shift(right);
        }
        input.value = source;
        input.setSelectionRange(left, right);
      }
      lastValid = rewriteCalls(lastValid, names);
      try {
        tree = compile(lastValid, catalog).body;
      } catch {
        lastValid = "";
        tree = [];
      }
      catalogItems = getItems();
      update();
      close();
    },
    source: () => {
      if (problem) throw new Error(problem);
      compile(input.value, catalog);
      return input.value;
    },
  };
}
