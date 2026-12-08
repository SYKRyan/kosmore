import { exportExpressionPolicy, importExpressionPolicy, type PolicyFileFeature } from "./expression-policy-file";
import { pricingCatalog } from "./pricing-evaluator";
import { compile } from "./expressions";
import { functionLibrary, mergeFunctions, readPortableFunctions, rewriteCalls, rewritePolicy, type PricingFunction } from "./pricing-functions";
import { variantMinimums, type PolicyMinimums, type PricingPolicy } from "./pricing-policies";
import { SALE_MINIMUMS, validSalePrice } from "./sales-prices";

const floors = { ...SALE_MINIMUMS, ...variantMinimums };
const pricingFeature: PolicyFileFeature<PolicyMinimums> = {
  key: "custom-pricing",
  catalog: pricingCatalog,
  readSettings(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error("Invalid pricing minimums.");
    const minimums: PolicyMinimums = {};
    for (const [key, amount] of Object.entries(value)) {
      if (!Object.hasOwn(floors, key)) throw new Error(`Unknown minimum category “${key}”.`);
      const minimum = Object.hasOwn(SALE_MINIMUMS, key) ? SALE_MINIMUMS[key as keyof typeof SALE_MINIMUMS] : 0;
      if (!validSalePrice(amount, minimum)) throw new Error(`Invalid minimum for ${key}.`);
      minimums[key as keyof PolicyMinimums] = amount;
    }
    return minimums;
  },
};

export function exportPricingPolicy(policy: PricingPolicy, definitions: PricingFunction[] = []) {
  const { catalog, bundle } = functionLibrary(pricingCatalog, definitions);
  const calls = policy.rules.flatMap(rule => [...compile(rule.expression?.source ?? "", catalog).calls]);
  return exportExpressionPolicy({ ...pricingFeature, catalog }, policy, policy.minimums ?? {}, bundle(calls));
}

export function importPricingPolicy(contents: string): PricingPolicy {
  return importPricingBundle(contents, []).policy;
}

export function importPricingBundle(contents: string, local: PricingFunction[]) {
  let incoming: PricingFunction[] = [];
  let legacyNames = new Map<string, string>();
  const { policy, settings } = importExpressionPolicy({ ...pricingFeature, readFunctionCatalog(value) {
    ({definitions: incoming, names: legacyNames} = readPortableFunctions(value));
    return functionLibrary(pricingCatalog, incoming).catalog;
  }, importSource: source => rewriteCalls(source, legacyNames, true) }, contents);
  const merged = mergeFunctions(pricingCatalog, local, incoming);
  const imported: PricingPolicy = {
    ...policy, id: crypto.randomUUID(), isDefault: false, minimums: settings,
    rules: policy.rules.map(rule => ({ ...rule, id: crypto.randomUUID() })),
  };
  return { policy: rewritePolicy(imported, merged.names), definitions: merged.definitions };
}

export function exportPricingFunction(name: string, definitions: PricingFunction[]) {
  const functions = functionLibrary(pricingCatalog, definitions).bundle([name]);
  if (!functions.length) throw new Error("Unknown function " + name + ".");
  return JSON.stringify({ format: "kosmore.pricing-function", version: 1, name, functions }, null, 2);
}

export function importPricingFunction(contents: string, local: PricingFunction[]) {
  const file = JSON.parse(contents);
  if (file?.format !== "kosmore.pricing-function" || file.version !== 1)
    throw new Error("Choose a supported KosMore pricing function file.");
  const {definitions, names} = readPortableFunctions(file.functions);
  const needed = functionLibrary(pricingCatalog, definitions).bundle([names.get(file.name) ?? file.name]);
  if (!needed.length || needed.length !== definitions.length) throw new Error("Invalid function bundle.");
  return mergeFunctions(pricingCatalog, local, needed).definitions;
}
