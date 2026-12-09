import { el } from "../content/ui";
import { isScriptTrivia, SCRIPT_INDENT, tokens } from "../shared/expressions";
import { clearOperations, type Catalog } from "../shared/expression-values";

type Syntax = ReturnType<typeof tokens>;

function bracePairs(syntax: Syntax) {
  const openings: number[] = [];
  const pairs = new Map<number, number>();
  for (const token of syntax) {
    if (token.text === "{") openings.push(token.at);
    if (token.text === "}" && openings.length) {
      const open = openings.pop()!;
      pairs.set(open, token.at);
      pairs.set(token.at, open);
    }
  }
  return pairs;
}

// A newline directly after a branch opener starts its body. Reuse a closer
// already belonging to this block, leaving a less-indented outer closer alone.
function branchNewline(text: string, caret: number, syntax: Syntax, pairs: Map<number, number>) {
  const lineStart = text.lastIndexOf("\n", caret - 1) + 1;
  const prefix = text.slice(lineStart, caret).trimEnd();
  if (!prefix.endsWith("{")) return;
  const open = lineStart + prefix.length - 1;
  const code = syntax.filter(token => !isScriptTrivia(token.text));
  const index = code.findIndex(token => token.at === open && token.text === "{");
  if (index < 1) return;
  let header = index - 1;
  if (code[header].text === ")") {
    let depth = 1;
    while (header > 0 && depth > 0) {
      header--;
      if (code[header].text === ")") depth++;
      if (code[header].text === "(") depth--;
    }
    header--;
    if (depth || code[header]?.text !== "if") return;
  } else if (code[header].text !== "else") return;

  const indentationAt = (offset: number) =>
    text.slice(text.lastIndexOf("\n", offset - 1) + 1, offset).match(/^[ \t]*/)![0];
  const indent = indentationAt(code[header].at);
  const inside = "\n" + indent + (indent.endsWith("\t") ? "\t" : SCRIPT_INDENT);
  const end = caret + (text.slice(caret).match(/^[ \t]*/)![0].length);
  const close = pairs.get(open);
  if (end < text.length && text[end] !== "\n" && end !== close) return;
  let insert = inside;
  if (end === close) insert += "\n" + indent;
  else if (close === undefined || indentationAt(close).length < indent.length)
    insert += "\n" + indent + "}";
  return { from: open + 1, to: end, insert, caret: open + 1 + inside.length };
}

export function expressionCodeSurface(
  input: HTMLTextAreaElement,
  catalog: Catalog,
) {
  const stage = el("div", "expr-stage");
  const gutter = el("div", "expr-gutter");
  const numbers = el("pre", "expr-line-numbers");
  const code = el("div", "expr-code");
  const highlight = el("pre", "expr-syntax");
  gutter.setAttribute("aria-hidden", "true");
  highlight.setAttribute("aria-hidden", "true");
  gutter.append(numbers);
  code.append(highlight, input);
  stage.append(gutter, code);

  let source: string | undefined, errorOffset: number | undefined;
  let syntax: Syntax = [];
  let pairs = bracePairs(syntax);
  let lastBrace: number | undefined;
  function activeBrace(start: number, end: number) {
    if (end === start + 1 && pairs.has(start)) return start;
    if (start !== end) return;
    if (pairs.has(start - 1)) return start - 1;
    if (pairs.has(start)) return start;
  }
  let lastStart = -1,
    lastEnd = -1;

  function syncScroll() {
    highlight.scrollTop = input.scrollTop;
    highlight.scrollLeft = input.scrollLeft;
    numbers.style.transform = `translateY(${-input.scrollTop}px)`;
  }

  function draw() {
    const text = input.value;
    const start = input.selectionStart,
      end = input.selectionEnd;
    const selected = text.slice(start, end);
    const matches: number[] = [];
    const brace = activeBrace(start, end);
    const partner = brace === undefined ? undefined : pairs.get(brace);
    if (selected.trim() && selected !== "{" && selected !== "}") {
      for (let at = text.indexOf(selected); at >= 0;) {
        if (at + selected.length <= start || at >= end) matches.push(at);
        at = text.indexOf(
          selected,
          at < end && at + selected.length > start ? end : at + selected.length,
        );
      }
    }
    const fragment = document.createDocumentFragment();
    let matchIndex = 0;
    for (const t of syntax) {
      const css = Object.hasOwn(catalog.fields, t.text)
        ? "field"
        : Object.hasOwn(catalog.functions, t.text) || Object.hasOwn(clearOperations, t.text)
          ? "function"
          : /^(if|else|return|true|false|null)$/.test(t.text)
            ? "keyword"
            : /^["'\d]/.test(t.text)
              ? "literal"
              : "";
      const token = el("span", t.text.startsWith("//") ? "comment" : css);
      if (t.at === brace || t.at === partner) token.classList.add("brace-match");
      const limit = t.at + t.text.length;
      if (
        errorOffset !== undefined &&
        t.at <= errorOffset &&
        errorOffset < limit
      )
        token.classList.add("invalid");
      let cursor = t.at;
      while (matchIndex < matches.length && matches[matchIndex] < limit) {
        const matchStart = matches[matchIndex],
          matchEnd = matchStart + selected.length;
        if (cursor < matchStart) token.append(text.slice(cursor, matchStart));
        cursor = Math.min(matchEnd, limit);
        token.append(
          el(
            "mark",
            "expr-occurrence",
            text.slice(Math.max(t.at, matchStart), cursor),
          ),
        );
        if (matchEnd > limit) break;
        matchIndex++;
      }
      if (cursor < limit) token.append(text.slice(cursor, limit));
      fragment.append(token);
    }
    fragment.append("\n");
    highlight.replaceChildren(fragment);
    lastBrace = brace;
    lastStart = start;
    lastEnd = end;
    syncScroll();
  }
  function paint(offset?: number) {
    if (source !== input.value) {
      source = input.value;
      syntax = tokens(source);
      pairs = bracePairs(syntax);
      const lines = source.split("\n").length;
      numbers.textContent = Array.from({ length: lines }, (_, i) => i + 1).join(
        "\n",
      );
    }
    errorOffset = offset;
    draw();
  }
  function selectionChanged() {
    if (source !== input.value) return;
    const start = input.selectionStart,
      end = input.selectionEnd;
    if (start === lastStart && end === lastEnd) return;
    if (start !== end || lastStart !== lastEnd || activeBrace(start, end) !== lastBrace) draw();
  }
  input.addEventListener("scroll", syncScroll);
  for (const event of ["selectionchange", "select", "keyup", "pointerup"])
    input.addEventListener(event, selectionChanged);
  return {
    stage, paint,
    branchNewline: (caret: number) => branchNewline(input.value, caret, syntax, pairs),
    inCommentOrString: (caret: number) => syntax.some(t =>
      t.at < caret && (t.text.startsWith("//") || t.unfinished
        ? caret <= t.at + t.text.length
        : /^["']/.test(t.text) && caret < t.at + t.text.length)),
  };
}
