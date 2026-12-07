import {
  decimal,
  divide,
  SCALE,
  type Catalog,
  type Kind,
  type Values,
  type Value,
} from "./expression-values";

export type Expr =
  | { kind: "literal"; text: string }
  | { kind: "field"; text: string }
  | { kind: "call"; name: string; args: Expr[] }
  | { kind: "unary"; op: string; value: Expr }
  | { kind: "binary"; op: string; left: Expr; right: Expr };
export type Statement =
  | { kind: "return"; value: Expr }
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
export function tokens(source: string) {
  return [
    ...source.matchAll(
      /\s+|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\d+(?:\.\d+)?|[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*|&&|\|\||==|!=|>=|<=|./gs,
    ),
  ].map((m) => ({ text: m[0], at: m.index! }));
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
    if (raw.length < 2 || raw.at(-1) !== raw[0])
      throw new Error("Unclosed text literal.");
    return raw
      .slice(1, -1)
      .replace(
        /\\(['"\\nrt])/g,
        (_, c: string) => ({ n: "\n", r: "\r", t: "\t" })[c] ?? c,
      );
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
      if (!Object.hasOwn(catalog.fields, e.text))
        throw new Error("Unknown field " + e.text + ".");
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
      if (
        e.args.length < f.args.length ||
        (!f.variadic && e.args.length !== f.args.length)
      )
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
  const list = tokens(source).filter((t) => t.text.trim());
  if (list.length > 1024)
    throw new ExpressionError("Rule has too many expressions.", list[1024].at);
  const fields = new Set<string>();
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
    let expr: Expr;
    if (take("!") || take("-"))
      expr = { kind: "unary", op: word, value: expression(7) };
    else if (take("(")) {
      expr = expression();
      expect(")");
    } else if (
      /^['"\d]/.test(word) ||
      ["true", "false", "null"].includes(word)
    ) {
      pos++;
      expr = { kind: "literal", text: word };
    } else if (/^[a-zA-Z_]/.test(word)) {
      pos++;
      if (take("(")) {
        const args: Expr[] = [];
        if (!take(")")) {
          do {
            args.push(expression());
          } while (take(","));
          expect(")");
        }
        expr = { kind: "call", name: word, args };
      } else {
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
  function typed(type: Kind) {
    const start = at(),
      expr = expression(),
      actual = infer(expr, catalog);
    if (actual !== type && actual !== "null")
      throw new ExpressionError(
        "Expected " + type + ", found " + actual + ".",
        start,
      );
    return expr;
  }
  function block() {
    expect("{");
    const result = statements();
    expect("}");
    return result;
  }
  function statements(): Statement[] {
    const result: Statement[] = [];
    while (peek() && peek() !== "}") {
      if (take("return")) {
        result.push({ kind: "return", value: typed(catalog.returns) });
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
      } else fail("Expected if or return.");
    }
    return result;
  }
  const body = statements();
  if (peek()) fail("Unexpected " + peek() + ".");
  return { body, fields };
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
      return (
        "(" + printExpr(e.left) + " " + e.op + " " + printExpr(e.right) + ")"
      );
  }
}
export function printScript(body: Statement[], indent = ""): string {
  const block = (b: Statement[]) =>
    "{\n" +
    printScript(b, indent + "  ") +
    (b.length ? "\n" : "") +
    indent +
    "}";
  return body
    .map(
      (s) =>
        indent +
        (s.kind === "return"
          ? "return " + printExpr(s.value) + ";"
          : s.branches
              .map(
                (b) => "if (" + printExpr(b.condition) + ") " + block(b.body),
              )
              .join(" else ") +
            (s.otherwise ? " else " + block(s.otherwise) : "")),
    )
    .join("\n");
}
export interface BranchDecision {
  branch: "If" | "Else if" | "Else" | "No matching branch";
  condition?: Expr;
  result?: "True" | "False" | "Unavailable";
}
export function evaluate(
  body: Statement[],
  catalog: Catalog,
  values: Values,
  path: BranchDecision[] = [],
): Value | undefined {
  function read(e: Expr): Value {
    const value = readNode(e);
    if (
      typeof value === "bigint" &&
      (value <= -DECIMAL_LIMIT || value >= DECIMAL_LIMIT)
    )
      throw new Error("Decimal result exceeds 30 whole-number digits.");
    return value;
  }
  function readNode(e: Expr): Value {
    if (e.kind === "literal") return literalValue(e.text);
    if (e.kind === "field") return values[e.text] ?? null;
    if (e.kind === "call") {
      const fn = catalog.functions[e.name];
      if (fn.nulls === "first available") {
        for (const arg of e.args) {
          const v = read(arg);
          if (v !== null) return v;
        }
        return null;
      }
      const args = e.args.map(read);
      if (fn.nulls !== "accept" && args.includes(null)) return null;
      return fn.run(args);
    }
    if (e.kind === "unary") {
      const v = read(e.value);
      return v === null ? null : e.op === "!" ? !v : -(v as bigint);
    }
    const a = read(e.left);
    if (e.op === "&&" && a === false) return false;
    if (e.op === "||" && a === true) return true;
    const b = read(e.right);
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
  for (const s of body) {
    if (s.kind === "return") return read(s.value);
    let chosen = s.otherwise;
    for (const [i, branch] of s.branches.entries()) {
      const match = read(branch.condition);
      path.push({
        branch: i ? "Else if" : "If",
        condition: branch.condition,
        result: match === null ? "Unavailable" : match ? "True" : "False",
      });
      if (match === null)
        throw new Error(
          "Condition unavailable: " + printExpr(branch.condition),
        );
      if (match === true) {
        chosen = branch.body;
        break;
      }
    }
    if (chosen === s.otherwise)
      path.push({ branch: chosen ? "Else" : "No matching branch" });
    if (chosen) {
      const v = evaluate(chosen, catalog, values, path);
      if (v !== undefined) return v;
    }
  }
}
const DECIMAL_LIMIT = 10n ** 36n;
