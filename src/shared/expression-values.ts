import { namedColors } from "./highlight-colors";
import { SALE_MINIMUMS } from "./sales-prices";

/** Decimal values use signed millionths. No price passes through a binary float. */
export const SCALE = 1_000_000n;
export function decimal(text: string): bigint {
  if (!/^-?\d{1,30}(?:\.\d{1,6})?$/.test(text))
    throw new Error("Use a decimal with up to six fractional digits.");
  const [whole, fraction = ""] = text.replace("-", "").split(".");
  const value = BigInt(whole) * SCALE + BigInt(fraction.padEnd(6, "0"));
  return text.startsWith("-") ? -value : value;
}
export function decimalText(value: bigint) {
  const absolute = value < 0n ? -value : value;
  const fraction = String(absolute % SCALE)
    .padStart(6, "0")
    .replace(/0+$/, "");
  return (value < 0n ? "-" : "") + String(absolute / SCALE) + (fraction ? "." + fraction : "");
}
export function divide(a: bigint, b: bigint) {
  if (!b) throw new Error("Division by zero.");
  const positive = a < 0n === b < 0n;
  const abs = (x: bigint) => (x < 0n ? -x : x);
  const result = (abs(a) + abs(b) / 2n) / abs(b);
  return positive ? result : -result;
}
export type Kind = "decimal" | "boolean" | "text" | "list" | "null";
export type Value = bigint | boolean | string | string[] | null;
export type Values = Record<string, Value | undefined>;
export const rarityFields = new Map(
  Object.keys(SALE_MINIMUMS).map((rarity) => ["Card.Is" + rarity, rarity]),
);

export function rarityFlags(value: Value | undefined) {
  return Object.fromEntries(
    Array.from(rarityFields, ([field, rarity]) => [field, value === rarity]),
  );
}
export const textVariables = ["FailureMessage", "SuccessMessage", "HighlightColor"] as const;
export type TextVariable = (typeof textVariables)[number];
export interface ScriptVariables {
  HighlightColor?: string | null;
  CurrentPrice: bigint | null;
  FailureMessage: string | null;
  SuccessMessage: string | null;
}
export const clearOperations = {
  "FailureMessage.Clear": ["FailureMessage"],
  "SuccessMessage.Clear": ["SuccessMessage"],
  "CurrentPrice.Clear": ["CurrentPrice"],
  "HighlightColor.Clear": ["HighlightColor"],
  ClearAll: ["CurrentPrice", ...textVariables],
} as const;
export type ClearOperation = keyof typeof clearOperations;
export function valueText(value: Value) {
  return typeof value === "bigint" ? decimalText(value) : JSON.stringify(value);
}
export interface Field {
  type: Kind;
  description: string;
}
export const pricingVariables = {
  CurrentPrice: {
    type: "decimal",
    description: "Running price before minimums. Starts unavailable and can be cleared.",
  },
  FailureMessage: {
    type: "text",
    description: "Validation message used when a rule returns an unavailable price.",
  },
  SuccessMessage: {
    type: "text",
    description: "Optional listing message when the policy applies a price.",
  },
} satisfies Record<string, Field>;

export const highlightVariables = {
  HighlightColor: {
    type: "text",
    description: "Hex color for a matching highlight. Clear to use the policy default.",
  },
} satisfies Record<string, Field>;

export interface ExpressionFunction {
  args: (Kind | "any")[];
  variadic?: boolean;
  nulls?: "accept" | "first available";
  result: Kind | "same";
  description: string;
  run?: (args: Value[]) => Value;
  script?: {
    body: import("./expressions").Statement[];
    fields: Set<string>;
    writesVariables: boolean;
  };
}
function numeric(
  description: string,
  run: (args: bigint[]) => bigint,
  variadic = false,
): ExpressionFunction {
  return {
    args: ["decimal"],
    result: "decimal",
    description,
    variadic,
    run: (args) => run(args as bigint[]),
  };
}
const sum = (args: bigint[]) => args.reduce((a, b) => a + b, 0n);
export const functions: Record<string, ExpressionFunction> = {
  ...Object.fromEntries(
    Object.entries(namedColors).map(([name, color]) => [
      name,
      {
        args: [],
        result: "text" as const,
        description: "Return " + color + ".",
        run: () => color,
      },
    ]),
  ),
  Percentage: {
    args: ["decimal", "decimal"],
    result: "decimal",
    description:
      "Percentage(partialValue, totalValue) returns the partial value as a percent of the total.",
    run: ([partial, total]) => divide((partial as bigint) * 100n * SCALE, total as bigint),
  },
  Sum: numeric("Add the supplied numbers.", sum, true),
  Avg: numeric(
    "Arithmetic mean of the supplied numbers.",
    (a) => divide(sum(a), BigInt(a.length)),
    true,
  ),
  Min: numeric("Smallest supplied number.", (a) => a.reduce((x, y) => (x < y ? x : y)), true),
  Max: numeric("Largest supplied number.", (a) => a.reduce((x, y) => (x > y ? x : y)), true),
  Round: numeric(
    "Round to the nearest whole number, ties away from zero.",
    ([x]) => divide(x, SCALE) * SCALE,
  ),
  Floor: numeric(
    "Round down to a whole number.",
    ([x]) => (x / SCALE - (x % SCALE < 0n ? 1n : 0n)) * SCALE,
  ),
  Ceil: numeric(
    "Round up to a whole number.",
    ([x]) => (x / SCALE + (x % SCALE > 0n ? 1n : 0n)) * SCALE,
  ),
  Abs: numeric("Absolute value.", ([x]) => (x < 0n ? -x : x)),
  Contains: {
    args: ["list", "text"],
    result: "boolean",
    description: "Check for an exact text value in a list.",
    run: ([list, value]) => (list as string[]).includes(value as string),
  },
  Count: {
    args: ["list"],
    result: "decimal",
    description: "Number of items in a list.",
    run: ([list]) => BigInt((list as string[]).length) * SCALE,
  },
  IsNull: {
    args: ["any"],
    nulls: "accept",
    result: "boolean",
    description: "Check whether a value is unavailable.",
    run: ([v]) => v === null,
  },
  Coalesce: {
    args: ["any"],
    nulls: "first available",
    variadic: true,
    result: "same",
    description: "First available value, evaluated left to right.",
    run: (args) => args.find((x) => x !== null) ?? null,
  },
};
export function writableVariables(catalog: Catalog) {
  return textVariables.filter((name) => Object.hasOwn(catalog.fields, name));
}
export function clearableOperations(catalog: Catalog) {
  return (Object.keys(clearOperations) as ClearOperation[]).filter(
    (name) => name === "ClearAll" || Object.hasOwn(catalog.fields, clearOperations[name][0]),
  );
}

export interface Catalog {
  fields: Record<string, Field>;
  functions: Record<string, ExpressionFunction>;
  returns: Kind;
  scriptKind: "rule" | "function";
}
