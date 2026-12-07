import { el, button } from "../content/ui";
import {
  compile,
  printScript,
  ExpressionError,
  type Statement,
} from "../shared/expressions";
import type { Catalog } from "../shared/expression-values";
import { expressionCodeSurface } from "./expression-code-surface";
import { visualBuilder } from "./expression-builder";

export function expressionEditor(initial: string, catalog: Catalog) {
  const builder = el("div"),
    script = el("div", "expression-editor"),
    workspace = el("div", "expr-workspace");
  const input = el("textarea"),
    diagnostic = el("p", "error");
  const { stage, paint } = expressionCodeSurface(input, catalog);
  input.setAttribute("aria-label", "Rule script");
  input.spellcheck = false;
  input.wrap = "off";
  const keys = el(
    "small",
    "expr-key-hint",
    "Ctrl+Space for suggestions · Tab or Enter to accept · Tab to indent · Esc then Tab to leave",
  );
  keys.id = "expression-key-hint";
  input.setAttribute("aria-describedby", keys.id);
  diagnostic.setAttribute("role", "status");
  const discovery = el("aside", "expr-discovery"),
    search = el("input"),
    items = el("div", "expr-items");
  const paneTitle = "Fields and functions";
  discovery.setAttribute("aria-label", paneTitle);
  discovery.id = "expression-discovery";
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
    } else if (
      event.target === search &&
      ["ArrowDown", "ArrowUp", "Enter"].includes(event.key)
    ) {
      event.preventDefault();
      if (!offered.length) return;
      if (event.key === "Enter") accept(selection < 0 ? 0 : selection);
      else move(event.key === "ArrowDown" ? 1 : -1);
    }
  };
  search.placeholder = "Search fields and functions";
  search.setAttribute("aria-label", search.placeholder);
  const catalogItems = [
    ...Object.entries(catalog.fields).map(([key, f]) => ({
      key,
      signature: key + " · " + f.type,
      detail: f.description,
      insert: key,
    })),
    ...Object.entries(catalog.functions).map(([key, f]) => ({
      key,
      signature:
        key + "(" + f.args.join(", ") + (f.variadic ? ", …" : "") + ")",
      detail: f.description,
      insert: key + "(",
    })),
  ];
  let tree: Statement[] = [],
    lastValid = "",
    problem = "",
    selection = -1,
    offered: typeof catalogItems = [];
  let manualQuery = "";
  let completion:
    | { start: number; end: number; caret: number; anchorEnd: number }
    | undefined;
  items.id = "expression-catalog-options";
  items.setAttribute("role", "listbox");
  items.setAttribute("aria-label", paneTitle);
  for (const control of [input, search]) {
    control.setAttribute("aria-controls", items.id);
    control.setAttribute("aria-autocomplete", "list");
  }
  function selectItem(index: number) {
    selection = index;
    const rows = items.querySelectorAll<HTMLElement>('[role="option"]');
    rows.forEach((row, i) =>
      row.setAttribute("aria-selected", String(i === index)),
    );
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
        selection < 0
          ? direction > 0
            ? 0
            : count - 1
          : (selection + direction + count) % count,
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
    let previousGroup = "";
    offered.forEach((item, index) => {
      const group = Object.hasOwn(catalog.fields, item.key)
        ? "Fields"
        : "Functions";
      if (group !== previousGroup) {
        items.append(el("strong", "expr-group", group));
        previousGroup = group;
      }
      const row = button("", () => accept(index), "expr-catalog-item");
      row.id = items.id + "-" + index;
      row.setAttribute("role", "option");
      row.setAttribute("aria-label", item.signature);
      row.setAttribute("aria-description", item.detail);
      row.onmousedown = (e) => e.preventDefault();
      row.append(
        el("span", "expr-signature", item.signature),
        el("small", "", item.detail),
      );
      items.append(row);
    });
    if (!offered.length)
      items.append(el("p", "hint", "No matching fields or functions."));
    items.scrollTop = 0;
    selectItem(offered.length && (fromCode || query) ? 0 : -1);
  }
  function close() {
    completion = undefined;
    workspace.classList.remove("completing");
    toggle.setAttribute(
      "aria-expanded",
      String(workspace.classList.contains("pane-open")),
    );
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
    if (item.insert.endsWith("(") && input.value[end] === "(") end++;
    input.setRangeText(item.insert, start, end, "end");
    close();
    if (workspace.classList.contains("pane-open")) showDiscovery(false);
    input.focus();
    update();
  }
  function suggest(all = false) {
    const caret = input.selectionStart,
      anchorEnd = input.selectionEnd;
    const prefix =
      caret === anchorEnd
        ? (input.value.slice(0, caret).match(/[A-Za-z_][\w.]*$/)?.[0] ?? "")
        : "";
    if (!prefix && !all) {
      if (completion) close();
      return;
    }
    const suffix =
      caret === anchorEnd
        ? (input.value.slice(caret).match(/^[\w.]*/)?.[0] ?? "")
        : "";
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
      (completion.caret !== input.selectionStart ||
        completion.anchorEnd !== input.selectionEnd)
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
      if (!e.shiftKey && start === end)
        input.setRangeText("  ", start, end, "end");
      else {
        const from = text.slice(0, start).lastIndexOf("\n") + 1;
        const last = end > start && text[end - 1] === "\n" ? end - 1 : end;
        const newline = text.indexOf("\n", last),
          to = newline === -1 ? text.length : newline;
        const lines = text.slice(from, to).split("\n"),
          delta = (line: string) =>
            e.shiftKey ? -(line.match(/^(?: {1,2}|\t)/)?.[0].length ?? 0) : 2;
        const adjusted = lines
          .map((line) => (e.shiftKey ? line.slice(-delta(line)) : "  " + line))
          .join("\n");
        input.setRangeText(adjusted, from, to);
        const left = Math.max(from, start + delta(lines[0]));
        input.setSelectionRange(
          left,
          start === end
            ? left
            : Math.max(left, end + adjusted.length - (to - from)),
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
    source: () => {
      if (problem) throw new Error(problem);
      compile(input.value, catalog);
      return input.value;
    },
  };
}
