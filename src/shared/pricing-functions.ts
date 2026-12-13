import { namedColors } from "./highlight-colors";
import { compile, isScriptTrivia, tokens } from "./expressions";
import {
  clearOperations,
  functions,
  pricingVariables,
  highlightVariables,
  type Catalog,
} from "./expression-values";
import type { PricingPolicy } from "./pricing-policies";

export interface PricingFunction {
  name: string;
  description: string;
  returns: "boolean" | "decimal" | "text";
  source: string;
}

export function readFunctions(value: unknown): PricingFunction[] {
  if (!Array.isArray(value)) throw new Error("Expected a list of pricing functions.");
  const names = new Set<string>();
  return value.map((item) => {
    if (
      !item ||
      typeof item.name !== "string" ||
      !/^[A-Za-z_]\w*$/.test(item.name) ||
      item.name in functions ||
      item.name in clearOperations ||
      /^(if|else|return|true|false|null|Card|CurrentPrice)$/.test(item.name)
    )
      throw new Error("Use a callable function name distinct from built-in names and keywords.");
    if (names.has(item.name)) throw new Error("Duplicate function name: " + item.name);
    names.add(item.name);
    if (
      !["boolean", "decimal", "text"].includes(item.returns) ||
      typeof item.description !== "string" ||
      typeof item.source !== "string"
    )
      throw new Error("Invalid function definition for " + item.name + ".");
    return {
      name: item.name,
      description: item.description,
      returns: item.returns,
      source: item.source,
    };
  });
}

// Older libraries could use these names for their own zero-argument functions.
export function readPortableFunctions(value: unknown) {
  const names = new Map<string, string>();
  if (!Array.isArray(value)) return { definitions: readFunctions(value), names };
  const reserved = new Set(value.map((item) => item?.name));
  for (const name of ["Percentage", "ClearAll", ...Object.keys(namedColors)]) {
    if (!reserved.has(name)) continue;
    let suffix = 2;
    while (reserved.has(name + "_" + suffix)) suffix++;
    names.set(name, name + "_" + suffix);
  }
  const definitions = readFunctions(
    names.size
      ? value.map((fn) =>
          typeof fn?.source === "string"
            ? {
                ...fn,
                name: names.get(fn.name) ?? fn.name,
                source: rewriteCalls(fn.source, names, true),
              }
            : fn,
        )
      : value,
  );
  return { definitions, names };
}

// Compile signatures first so that definition order never determines which calls resolve.
export function functionLibrary(base: Catalog, definitions: PricingFunction[]) {
  const catalog: Catalog = { ...base, functions: { ...base.functions } };
  // Validate the complete shared library, then expose only helpers whose transitive
  // variable dependencies exist in the calling feature.
  const allFields = { ...catalog.fields, ...pricingVariables, ...highlightVariables };
  const byName = new Map(readFunctions(definitions).map((fn) => [fn.name, fn]));
  for (const fn of byName.values())
    catalog.functions[fn.name] = {
      args: [],
      result: fn.returns,
      description: fn.description,
    };
  const ordered: PricingFunction[] = [];
  const dependencies = new Map<string, string[]>();
  const visiting = new Set<string>();
  function visit(name: string) {
    if (dependencies.has(name)) return;
    if (visiting.has(name))
      throw new Error("Circular function call: " + [...visiting, name].join(" → "));
    visiting.add(name);
    const fn = byName.get(name)!;
    let compiled;
    try {
      compiled = compile(fn.source, {
        ...catalog,
        fields: allFields,
        returns: fn.returns,
        scriptKind: "function",
      });
      if (!compiled.body.length || !tokens(fn.source).some((token) => token.text === "return"))
        throw new Error("Add a return statement.");
    } catch (error) {
      throw new Error("Function “" + name + "” — " + (error as Error).message);
    }
    const calls = [...compiled.calls].filter((call) => byName.has(call));
    for (const call of calls) {
      visit(call);
      compiled.writesVariables ||= catalog.functions[call].script!.writesVariables;
      for (const field of catalog.functions[call].script!.fields) compiled.fields.add(field);
    }
    if (
      compiled.fields.has("HighlightColor") &&
      Object.keys(pricingVariables).some((key) => compiled.fields.has(key))
    )
      throw new Error("Function “" + name + "” mixes pricing and highlight variables.");
    catalog.functions[name].script = compiled;
    visiting.delete(name);
    dependencies.set(name, calls);
    ordered.push(fn);
  }
  for (const name of byName.keys()) visit(name);

  for (const fn of ordered) {
    const used = catalog.functions[fn.name].script!.fields;
    if ([...used].some((field) => !Object.hasOwn(base.fields, field)))
      delete catalog.functions[fn.name];
  }

  function bundle(roots: Iterable<string>) {
    const needed = new Set<string>();
    function include(name: string) {
      if (!byName.has(name) || needed.has(name)) return;
      needed.add(name);
      for (const call of dependencies.get(name)!) include(call);
    }
    for (const root of roots) include(root);
    return ordered.filter((fn) => needed.has(fn.name));
  }
  return { catalog, ordered, bundle };
}

// Operate on call tokens to preserve formatting, quoted text and incomplete editor drafts.
export function rewriteCalls(
  source: string,
  names: ReadonlyMap<string, string>,
  zeroArgumentsOnly = false,
) {
  if (!names.size) return source;
  const code = tokens(source);
  let next = "",
    following = "";
  for (let i = code.length - 1; i >= 0; i--) {
    const token = code[i];
    if (isScriptTrivia(token.text)) continue;
    const original = token.text;
    if (next === "(" && (!zeroArgumentsOnly || following === ")"))
      token.text = names.get(original) ?? original;
    following = next;
    next = original;
  }
  return code.map((token) => token.text).join("");
}

export function rewritePolicy<T extends Pick<PricingPolicy, "rules">>(
  policy: T,
  names: ReadonlyMap<string, string>,
  zeroArgumentsOnly = false,
): T {
  if (!names.size) return policy;
  return {
    ...policy,
    rules: policy.rules.map((rule) =>
      rule.expression
        ? {
            ...rule,
            expression: {
              ...rule.expression,
              source: rewriteCalls(rule.expression.source, names, zeroArgumentsOnly),
            },
          }
        : rule,
    ),
  };
}

export function mergeFunctions(
  base: Catalog,
  local: PricingFunction[],
  incoming: PricingFunction[],
) {
  const definitions = [...local];
  const taken = new Map(local.map((fn) => [fn.name, fn]));
  const reserved = new Set(incoming.map((fn) => fn.name));
  const names = new Map<string, string>();
  for (const fn of functionLibrary(base, incoming).ordered) {
    const source = rewriteCalls(fn.source, names);
    const matches = (existing?: PricingFunction) =>
      existing?.source === source &&
      existing.returns === fn.returns &&
      existing.description === fn.description;
    let name = fn.name;
    if (!matches(taken.get(name))) {
      // A previously imported copy can survive even if a lower suffix was deleted.
      const suffixPattern = new RegExp("^" + name + "_[0-9]+$");
      const previous = local.find(
        (entry) => suffixPattern.test(entry.name) && !reserved.has(entry.name) && matches(entry),
      );
      if (previous) name = previous.name;
      else {
        for (let suffix = 2; taken.has(name) || (name !== fn.name && reserved.has(name)); suffix++)
          name = fn.name + "_" + suffix;
        const added = { ...fn, name, source };
        definitions.push(added);
        taken.set(name, added);
      }
    }
    if (name !== fn.name) names.set(fn.name, name);
  }
  return { definitions, names };
}

export function validatePolicyFunctions(policy: PricingPolicy, catalog: Catalog) {
  for (const rule of policy.rules) {
    try {
      compile(rule.expression?.source ?? "", catalog);
    } catch (error) {
      throw new Error(policy.name + " / " + rule.name + " — " + (error as Error).message);
    }
  }
}
