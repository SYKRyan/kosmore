import { el } from "../content/ui";
import { tokens } from "../shared/expressions";
import type { Catalog } from "../shared/expression-values";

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
  let syntax: ReturnType<typeof tokens> = [];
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
    if (selected.trim()) {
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
        : Object.hasOwn(catalog.functions, t.text)
          ? "function"
          : /^(if|else|return|true|false|null)$/.test(t.text)
            ? "keyword"
            : /^["'\d]/.test(t.text)
              ? "literal"
              : "";
      const token = el("span", css);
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
    lastStart = start;
    lastEnd = end;
    syncScroll();
  }
  function paint(offset?: number) {
    if (source !== input.value) {
      source = input.value;
      syntax = tokens(source);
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
    if (start !== end || lastStart !== lastEnd) draw();
  }
  input.addEventListener("scroll", syncScroll);
  for (const event of ["selectionchange", "select", "keyup", "pointerup"])
    input.addEventListener(event, selectionChanged);
  return { stage, paint };
}
