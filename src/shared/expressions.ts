import {
  decimal,
  divide,
  SCALE,
  rarityFields,
  clearOperations,
  writableVariables,
  clearableOperations,
  valueText,
  type ClearOperation,
  type TextVariable,
  type ScriptVariables,
  type Catalog,
  type Kind,
  type Values,
  type Value,
} from "./expression-values";

import { validHexColor } from "./highlight-colors";

export type Expr =
  | { kind: "literal"; text: string }
  | { kind: "field"; text: string }
  | { kind: "call"; name: string; args: Expr[] }
  | { kind: "unary"; op: string; value: Expr }
  | { kind: "binary"; op: string; left: Expr; right: Expr };
export type Statement =
  | { kind: "return"; value: Expr }
  | { kind: "assign"; name: TextVariable; value: Expr }
  | { kind: "clear"; name: ClearOperation }
  | {
      kind: "if";
      branches: { condition: Expr; body: Statement[] }[];
      otherwise?: Statement[];
    };
export const precedence: Record<string, number> = {
  "||": 1,
  "&&": 2,
  "==": 3,
  "!=": 3,
  "<": 4,
  "<=": 4,
  ">": 4,
  ">=": 4,
  "+": 5,
  "-": 5,
  "*": 6,
  "/": 6,
};
export function isScriptTrivia(text: string) {
  return !text.trim() || text.startsWith("//");
}

// The visual builder edits the parsed statements. Keep notes with their statement
// or enclosing block when it regenerates the script.
const scriptNotes = new WeakMap<Statement | Statement[], { lines: string[]; inline?: string }>();

export function tokens(source: string) {
  return [
    ...source.matchAll(
      /\s+|\/\/[^\r\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|(?<unfinished>"(?:\\.|[^"\\\n])*\\?|'(?:\\.|[^'\\\n])*\\?)|\d+(?:\.\d+)?|[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*|&&|\|\||==|!=|>=|<=|./gs,
    ),
  ].map((m) => ({ text: m[0], at: m.index!, unfinished: !!m.groups?.unfinished }));
}
export class ExpressionError extends Error {
  constructor(
    message: string,
    readonly offset: number,
  ) {
    super(message);
  }
}
export function literalValue(raw: string): Value {
  if (raw === "true" || raw === "false") return raw === "true";
  if (raw === "null") return null;
  if (/^['"]/.test(raw)) {
    if (raw.length < 2 || raw.at(-1) !== raw[0]) throw new Error("Unclosed text literal.");
    return raw
      .slice(1, -1)
      .replace(/\\(['"\\nrt])/g, (_, c: string) => ({ n: "\n", r: "\r", t: "\t" })[c] ?? c);
  }
  return decimal(raw);
}
export const kindOf = (v: Value): Kind =>
  v === null
    ? "null"
    : typeof v === "bigint"
      ? "decimal"
      : typeof v === "boolean"
        ? "boolean"
        : Array.isArray(v)
          ? "list"
          : "text";
export function infer(e: Expr, catalog: Catalog): Kind {
  const requireType = (type: Kind, expected: Kind | "any") => {
    if (type !== expected && expected !== "any" && type !== "null")
      throw new Error("Expected " + expected + ", found " + type + ".");
  };
  switch (e.kind) {
    case "literal":
      return kindOf(literalValue(e.text));
    case "field":
      if (!Object.hasOwn(catalog.fields, e.text)) throw new Error("Unknown field " + e.text + ".");
      return catalog.fields[e.text].type;
    case "unary": {
      const type = e.op === "!" ? "boolean" : "decimal";
      requireType(infer(e.value, catalog), type);
      return type;
    }
    case "binary": {
      const left = infer(e.left, catalog),
        right = infer(e.right, catalog);
      if (["==", "!="].includes(e.op)) {
        if (left !== "null") requireType(right, left);
        return "boolean";
      }
      const type = ["&&", "||"].includes(e.op) ? "boolean" : "decimal";
      requireType(left, type);
      requireType(right, type);
      return precedence[e.op] <= 4 ? "boolean" : "decimal";
    }
    case "call": {
      if (!Object.hasOwn(catalog.functions, e.name))
        throw new Error("Unknown function " + e.name + ".");
      const f = catalog.functions[e.name];
      if (e.args.length < f.args.length || (!f.variadic && e.args.length !== f.args.length))
        throw new Error("Check the number of arguments to " + e.name + ".");
      let common: Kind = "null";
      e.args.forEach((arg, i) => {
        const type = infer(arg, catalog);
        requireType(type, f.args[Math.min(i, f.args.length - 1)]);
        if (f.result === "same" && type !== "null") {
          if (common !== "null") requireType(type, common);
          common = type;
        }
      });
      return f.result === "same" ? common : f.result;
    }
  }
}
export function compile(source: string, catalog: Catalog) {
  if (source.length > 32768) throw new ExpressionError("Rule is too long.", 0);
  const syntax = tokens(source);
  const list = syntax.filter((t) => !isScriptTrivia(t.text));
  const comments = syntax.filter((t) => t.text.startsWith("//"));
  let commentIndex = 0;
  function notesBefore(offset: number) {
    const lines: string[] = [];
    while (comments[commentIndex]?.at < offset) lines.push(comments[commentIndex++].text);
    return lines;
  }
  if (list.length > 1024)
    throw new ExpressionError("Rule has too many expressions.", list[1024].at);
  const fields = new Set<string>();
  const calls = new Set<string>();
  let writesVariables = false;
  let pos = 0;
  const at = () => list[pos]?.at ?? source.length;
  const peek = () => list[pos]?.text ?? "";
  const fail = (msg: string): never => {
    throw new ExpressionError(msg, at());
  };
  const take = (token: string) => {
    if (peek() !== token) return false;
    pos++;
    return true;
  };
  const expect = (token: string) => {
    if (!take(token)) fail("Expected " + token + ".");
  };
  function expression(min = 1): Expr {
    const start = at(),
      word = peek();
    if (list[pos]?.unfinished) fail("Unclosed text literal.");
    let expr: Expr;
    if (take("!") || take("-")) expr = { kind: "unary", op: word, value: expression(7) };
    else if (take("(")) {
      expr = expression();
      expect(")");
    } else if (/^['"\d]/.test(word) || ["true", "false", "null"].includes(word)) {
      pos++;
      expr = { kind: "literal", text: word };
    } else if (/^[a-zA-Z_]/.test(word)) {
      pos++;
      const rarity = rarityFields.has(word);
      if (!rarity && take("(")) {
        const args: Expr[] = [];
        if (!take(")")) {
          do {
            args.push(expression());
          } while (take(","));
          expect(")");
        }
        calls.add(word);
        expr = { kind: "call", name: word, args };
      } else {
        if (rarity) {
          // Version 2.2.4 saved these fields as zero-argument calls.
          if (take("(")) expect(")");
          fields.add("Card.Rarity");
        }
        fields.add(word);
        expr = { kind: "field", text: word };
      }
    } else return fail("Expected a field, function, or value.");
    while (Object.hasOwn(precedence, peek()) && precedence[peek()] >= min) {
      const op = peek();
      pos++;
      expr = {
        kind: "binary",
        op,
        left: expr,
        right: expression(precedence[op] + 1),
      };
    }
    try {
      infer(expr, catalog);
    } catch (error) {
      throw new ExpressionError((error as Error).message, start);
    }
    return expr;
  }
  function typed(type: Kind, allowText = false) {
    const start = at(),
      expr = expression(),
      actual = infer(expr, catalog);
    if (actual !== type && actual !== "null" && !(allowText && actual === "text"))
      throw new ExpressionError(
        "Expected " + type + (allowText ? " or text" : "") + ", found " + actual + ".",
        start,
      );
    return expr;
  }
  function block() {
    expect("{");
    const result = statements(notesBefore(list[pos - 1].at));
    expect("}");
    return result;
  }
  function statements(headerNotes: string[] = []): Statement[] {
    const result: Statement[] = [];
    while (peek() && peek() !== "}") {
      const lines = headerNotes.concat(notesBefore(at()));
      headerNotes = [];
      if (take("return")) {
        result.push({
          kind: "return",
          value: typed(
            catalog.returns,
            catalog.scriptKind === "rule" && !!catalog.fields.FailureMessage,
          ),
        });
        take(";");
      } else if (writableVariables(catalog).some((name) => name === peek())) {
        const name = list[pos++].text as TextVariable;
        writesVariables = true;
        expect("=");
        const start = at(),
          value = typed("text");
        if (
          name === "HighlightColor" &&
          value.kind === "literal" &&
          value.text !== "null" &&
          !validHexColor(literalValue(value.text))
        )
          throw new ExpressionError("Enter a valid hex color.", start);
        fields.add(name);
        result.push({ kind: "assign", name, value });
        take(";");
      } else if (clearableOperations(catalog).includes(peek() as ClearOperation)) {
        const name = list[pos++].text as ClearOperation;
        writesVariables = true;
        expect("(");
        expect(")");
        if (name !== "ClearAll") fields.add(clearOperations[name][0]);
        result.push({ kind: "clear", name });
        take(";");
      } else if (take("if")) {
        const branches = [];
        for (;;) {
          expect("(");
          const condition = typed("boolean");
          expect(")");
          branches.push({ condition, body: block() });
          if (peek() !== "else" || list[pos + 1]?.text !== "if") break;
          pos += 2;
        }
        const otherwise = take("else") ? block() : undefined;
        result.push({ kind: "if", branches, otherwise });
      } else fail("Expected a statement.");
      const last = list[pos - 1];
      const end = last.at + last.text.length;
      lines.push(...notesBefore(end));
      const next = comments[commentIndex];
      const inline =
        next && /^[\t ]*$/.test(source.slice(end, next.at))
          ? comments[commentIndex++].text
          : undefined;
      if (lines.length || inline) scriptNotes.set(result[result.length - 1], { lines, inline });
    }
    const tail = headerNotes.concat(notesBefore(at()));
    if (tail.length) scriptNotes.set(result, { lines: tail });
    return result;
  }
  const body = statements();
  if (peek()) fail("Unexpected " + peek() + ".");
  return { body, fields, calls, writesVariables };
}
export function printExpr(e: Expr): string {
  switch (e.kind) {
    case "literal":
    case "field":
      return e.text;
    case "call":
      return e.name + "(" + e.args.map(printExpr).join(", ") + ")";
    case "unary":
      return e.op + printExpr(e.value);
    case "binary":
      return "(" + printExpr(e.left) + " " + e.op + " " + printExpr(e.right) + ")";
  }
}
export const SCRIPT_INDENT = "    ";

export function printScript(body: Statement[], indent = ""): string {
  const block = (b: Statement[]) => {
    const content = printScript(b, indent + SCRIPT_INDENT);
    return "{\n" + (content ? content + "\n" : "") + indent + "}";
  };
  const lines: string[] = [];
  for (const s of body) {
    const notes = scriptNotes.get(s);
    for (const note of notes?.lines ?? []) lines.push(indent + note);
    let line: string;
    switch (s.kind) {
      case "return":
        line = "return " + printExpr(s.value) + ";";
        break;
      case "assign":
        line = s.name + " = " + printExpr(s.value) + ";";
        break;
      case "clear":
        line = s.name + "();";
        break;
      case "if":
        line = s.branches
          .map((b) => "if (" + printExpr(b.condition) + ") " + block(b.body))
          .join(" else ");
        if (s.otherwise) line += " else " + block(s.otherwise);
    }
    lines.push(indent + line + (notes?.inline ? " " + notes.inline : ""));
  }
  for (const note of scriptNotes.get(body)?.lines ?? []) lines.push(indent + note);
  return lines.join("\n");
}
export interface BranchDecision {
  branch: "If" | "Else if" | "Else" | "No matching branch";
  condition?: Expr;
  result?: "True" | "False" | "Unavailable";
}
export interface ScriptStep {
  label: string;
  depth: number;
  variables: ScriptVariables;
  decision?: BranchDecision;
}
export function scriptRun(values: Values = {}, highlight = false) {
  const variables: ScriptVariables = {
    CurrentPrice: typeof values.CurrentPrice === "bigint" ? values.CurrentPrice : null,
    ...(highlight && { HighlightColor: null }),
    FailureMessage: null,
    SuccessMessage: null,
  };
  return { variables, failureReason: null as string | null };
}
export function evaluate(
  body: Statement[],
  catalog: Catalog,
  values: Values,
  run = scriptRun(values, !!catalog.fields.HighlightColor),
  trace?: (step: ScriptStep) => void,
): Value | undefined {
  const memo = new Map<string, Value>();
  const { variables } = run;
  let depth = 0,
    statefulCalls = 0;
  function step(label: string, decision?: BranchDecision) {
    trace?.({ label, depth, variables: { ...variables }, decision });
  }
  function setVariable(name: TextVariable, message: string | null) {
    if (name === "HighlightColor" && message !== null && !validHexColor(message))
      throw new Error("HighlightColor must be a valid hex color.");
    variables[name] = message;
    if (name === "FailureMessage" && !message?.trim()) run.failureReason = null;
    memo.clear();
  }
  function read(e: Expr): Value {
    const value = readNode(e);
    if (typeof value === "bigint" && (value <= -DECIMAL_LIMIT || value >= DECIMAL_LIMIT))
      throw new Error("Decimal result exceeds 30 whole-number digits.");
    return value;
  }
  function readNode(e: Expr): Value {
    if (e.kind === "literal") return literalValue(e.text);
    if (e.kind === "field")
      return Object.hasOwn(variables, e.text)
        ? (variables[e.text as keyof ScriptVariables] ?? null)
        : (values[e.text] ?? null);
    if (e.kind === "call") {
      const fn = catalog.functions[e.name];
      if (fn.script) {
        if (memo.has(e.name)) {
          const cached = memo.get(e.name)!;
          if (trace) step(e.name + "() → " + valueText(cached) + " (cached)");
          return cached;
        }
        // Stateful functions can call each other repeatedly even in an acyclic library.
        if (fn.script.writesVariables && ++statefulCalls > 4096)
          throw new Error("Limit of 4096 state-changing function calls per rule exceeded.");
        if (trace) step(e.name + "()");
        depth++;
        let value: Value;
        try {
          value = statements(fn.script.body) ?? null;
        } catch (error) {
          if (trace) step(e.name + "() — " + (error as Error).message);
          throw error;
        } finally {
          depth--;
        }
        if (!fn.script.writesVariables) memo.set(e.name, value);
        if (trace) step(e.name + "() → " + valueText(value));
        return value;
      }
      const args: Value[] = [];
      if (fn.nulls === "first available") {
        for (const arg of e.args) {
          const v = read(arg);
          args.push(v);
          if (v !== null) break;
        }
      } else for (const arg of e.args) args.push(read(arg));
      const call = trace ? e.name + "(" + args.map(valueText).join(", ") + ")" : "";
      try {
        const value = !fn.nulls && args.includes(null) ? null : fn.run!(args);
        if (trace) step(call + " → " + valueText(value));
        return value;
      } catch (error) {
        if (trace) step(call + " — " + (error as Error).message);
        throw error;
      }
    }
    if (e.kind === "unary") {
      const v = read(e.value);
      return v === null ? null : e.op === "!" ? !v : -(v as bigint);
    }
    const a = read(e.left);
    if (e.op === "&&" && a === false) return false;
    if (e.op === "||" && a === true) return true;
    const b = read(e.right);
    const minimum = values.ownedMinimum;
    if (typeof minimum === "bigint") {
      const isCount = (operand: Expr) =>
        operand.kind === "field" && operand.text === "Card.OwnedCopyCount";
      const reversed = isCount(e.right) && b === null;
      const threshold = reversed ? a : b;
      if (typeof threshold === "bigint" && (reversed || (isCount(e.left) && a === null))) {
        const order = reversed
          ? ({ ">": "<", "<": ">", ">=": "<=", "<=": ">=" }[e.op] ?? e.op)
          : e.op;
        switch (order) {
          case ">":
            return minimum > threshold ? true : null;
          case ">=":
            return minimum >= threshold ? true : null;
          case "<":
            return minimum >= threshold ? false : null;
          case "<=":
            return minimum > threshold ? false : null;
          case "==":
            return minimum > threshold ? false : null;
          case "!=":
            return minimum > threshold ? true : null;
        }
      }
    }
    if (e.op === "==" || e.op === "!=") {
      const equal =
        Array.isArray(a) && Array.isArray(b)
          ? a.length === b.length && a.every((v, i) => v === b[i])
          : a === b;
      return e.op === "==" ? equal : !equal;
    }
    if (e.op === "&&" && b === false) return false;
    if (e.op === "||" && b === true) return true;
    if (a === null || b === null) return null;
    const x = a as bigint,
      y = b as bigint;
    switch (e.op) {
      case "&&":
      case "||":
        return b;
      case ">":
        return x > y;
      case "<":
        return x < y;
      case ">=":
        return x >= y;
      case "<=":
        return x <= y;
      case "+":
        return x + y;
      case "-":
        return x - y;
      case "*":
        return divide(x * y, SCALE);
      case "/":
        return divide(x * SCALE, y);
      default:
        throw new Error("Unsupported operator.");
    }
  }
  function statements(list: Statement[]): Value | undefined {
    for (const s of list) {
      if (s.kind === "assign") {
        setVariable(s.name, read(s.value) as string | null);
        if (trace) step(s.name + " = " + printExpr(s.value));
        continue;
      }
      if (s.kind === "clear") {
        for (const name of clearOperations[s.name]) {
          if (!Object.hasOwn(catalog.fields, name)) continue;
          variables[name] = null;
          if (name === "FailureMessage") run.failureReason = null;
        }
        memo.clear();
        if (trace) step(s.name + "()");
        continue;
      }
      if (s.kind === "return") {
        let value = read(s.value);
        if (!depth && catalog.scriptKind === "rule" && catalog.fields.CurrentPrice) {
          if (typeof value === "string") {
            setVariable("FailureMessage", value);
            value = null;
          }
          if (value === null && variables.FailureMessage?.trim()) {
            run.failureReason = variables.FailureMessage;
            variables.CurrentPrice = null;
          } else if (value !== null) {
            if (typeof value === "bigint") variables.CurrentPrice = value;
            run.failureReason = null;
          }
        }
        if (trace) step("return " + printExpr(s.value) + " → " + valueText(value));
        return value;
      }
      let chosen = s.otherwise;
      for (const [i, branch] of s.branches.entries()) {
        const match = read(branch.condition);
        if (trace)
          step("", {
            branch: i ? "Else if" : "If",
            condition: branch.condition,
            result: match === null ? "Unavailable" : match ? "True" : "False",
          });
        if (match === null)
          throw new Error("Condition unavailable: " + printExpr(branch.condition));
        if (match === true) {
          chosen = branch.body;
          break;
        }
      }
      if (trace && chosen === s.otherwise)
        step("", { branch: chosen ? "Else" : "No matching branch" });
      if (chosen) {
        const v = statements(chosen);
        if (v !== undefined) return v;
      }
    }
  }
  return statements(body);
}
const DECIMAL_LIMIT = 10n ** 36n;
