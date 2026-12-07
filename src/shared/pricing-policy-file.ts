import { exportExpressionPolicy, importExpressionPolicy, type PolicyFileFeature } from "./expression-policy-file";
import { pricingCatalog } from "./pricing-evaluator";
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

export function exportPricingPolicy(policy: PricingPolicy) {
  return exportExpressionPolicy(pricingFeature, policy, policy.minimums ?? {});
}

export function importPricingPolicy(contents: string): PricingPolicy {
  const { policy, settings } = importExpressionPolicy(pricingFeature, contents);
  return {
    ...policy, id: crypto.randomUUID(), isDefault: false, minimums: settings,
    rules: policy.rules.map(rule => ({ ...rule, id: crypto.randomUUID() })),
  };
}
