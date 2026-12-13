import { compile } from "./expressions";
import type { Catalog } from "./expression-values";
import { messageOf } from "./types";

const format = "kosmore.expression-policy";

export interface SharedExpressionRule {
  name: string;
  description?: string;
  enabled: boolean;
  stopProcessing?: boolean;
  expression?: { version: 1; source: string };
}

interface SharedExpressionPolicy {
  name: string;
  description?: string;
  enabled?: boolean;
  rules: SharedExpressionRule[];
}

export interface PolicyFileFeature<T> {
  key: string;
  catalog: Catalog;
  readSettings: (value: unknown) => T;
  readFunctionCatalog?: (value: unknown) => Catalog;
  importSource?: (source: string) => string;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readDetails(item: Record<string, unknown>, kind: string) {
  if (typeof item.name !== "string" || !item.name.trim())
    throw new Error(`Enter a name for the ${kind}.`);
  if (item.description !== undefined && typeof item.description !== "string")
    throw new Error(`Invalid description for ${item.name}.`);
  if (item.enabled !== undefined && typeof item.enabled !== "boolean")
    throw new Error(`Invalid Enabled setting for ${item.name}.`);
  return {
    name: item.name.trim(),
    ...(item.description?.trim() && { description: item.description.trim() }),
    enabled: item.enabled !== false,
  };
}

function readPolicy(
  value: unknown,
  catalog: Catalog,
  importSource?: (source: string) => string,
): SharedExpressionPolicy {
  if (!record(value) || !Array.isArray(value.rules))
    throw new Error("The policy must include an ordered list of rules.");
  const rules = value.rules.map((entry: unknown, index): SharedExpressionRule => {
    if (!record(entry)) throw new Error(`Invalid rule at position ${index + 1}.`);
    const rule: SharedExpressionRule = readDetails(entry, `rule at position ${index + 1}`);
    if (entry.stopProcessing !== undefined && typeof entry.stopProcessing !== "boolean")
      throw new Error(`Invalid Stop Processing setting for ${rule.name}.`);
    if (entry.stopProcessing) rule.stopProcessing = true;
    if (entry.expression !== undefined) {
      const expr = entry.expression;
      if (!record(expr) || expr.version !== 1 || typeof expr.source !== "string")
        throw new Error(`Invalid or unsupported expression in ${rule.name}.`);
      const source = importSource ? importSource(expr.source) : expr.source;
      try {
        compile(source, catalog);
      } catch (error) {
        throw new Error(`Rule “${rule.name}” — ${messageOf(error)}`);
      }
      rule.expression = { version: 1, source };
    }
    return rule;
  });
  return { ...readDetails(value, "policy"), rules };
}

export function exportExpressionPolicy<T>(
  feature: PolicyFileFeature<T>,
  policy: SharedExpressionPolicy,
  settings: T,
  functions?: unknown[],
) {
  // Project onto the portable fields. IDs and the local default are account-specific.
  return JSON.stringify(
    {
      format,
      version: functions?.length ? 2 : 1,
      feature: feature.key,
      ...(functions?.length && { functions }),
      policy: readPolicy(policy, feature.catalog),
      settings: feature.readSettings(settings),
    },
    null,
    2,
  );
}

export function importExpressionPolicy<T>(feature: PolicyFileFeature<T>, contents: string) {
  let file: unknown;
  try {
    file = JSON.parse(contents);
  } catch {
    throw new Error("Choose a valid JSON policy file.");
  }
  if (!record(file) || file.format !== format)
    throw new Error("Choose a KosMore expression policy file.");
  if (
    file.version !== 1 &&
    !(file.version === 2 && Array.isArray(file.functions) && feature.readFunctionCatalog)
  )
    throw new Error("This policy file version is unsupported.");
  if (file.feature !== feature.key)
    throw new Error("This policy was exported for a different feature.");
  const catalog =
    file.version === 2 ? feature.readFunctionCatalog!(file.functions) : feature.catalog;
  return {
    policy: readPolicy(file.policy, catalog, feature.importSource),
    settings: feature.readSettings(file.settings),
  };
}
