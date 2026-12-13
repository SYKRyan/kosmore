import { describe, expect, it } from "vitest";
import {
  exportExpressionPolicy,
  importExpressionPolicy,
} from "../../src/shared/expression-policy-file";
import { exportPricingPolicy, importPricingPolicy } from "../../src/shared/pricing-policy-file";
import { includeExamplePolicy } from "../../src/shared/pricing-policies";
import { pricingCatalog } from "../../src/shared/pricing-evaluator";

const example = includeExamplePolicy([], false)[0];

describe("expression policy sharing", () => {
  it("preserves rule order, source, descriptions, switches and explicit minimums with fresh local IDs", () => {
    const policy = {
      ...example,
      enabled: false,
      minimums: { Rare: 10.123456 },
      rules: [
        example.rules[1],
        { ...example.rules[0], enabled: false, stopProcessing: false },
        { id: "empty", name: "Fall through", enabled: true },
      ],
    };
    const contents = exportPricingPolicy(policy);
    const imported = importPricingPolicy(contents);
    expect(imported.isDefault).toBe(false);
    expect(imported.id).not.toBe(policy.id);
    expect(imported.minimums).toEqual(policy.minimums);
    expect(imported.enabled).toBe(false);
    expect(imported.rules.map((rule) => rule.id)).not.toEqual(policy.rules.map((rule) => rule.id));
    expect(
      new Set([...imported.rules, ...importPricingPolicy(contents).rules].map((rule) => rule.id))
        .size,
    ).toBe(6);
    expect(exportPricingPolicy(imported)).toEqual(contents);
    expect(contents).not.toContain('"isDefault"');
    expect(contents).not.toContain('"id"');
  });

  it("reports invalid sources, minimums and versions without dropping rules", () => {
    const file = JSON.parse(exportPricingPolicy(example));
    const read = (changes: object) => importPricingPolicy(JSON.stringify({ ...file, ...changes }));
    expect(() => read({ version: 2 })).toThrow(/version/);
    expect(() => read({ settings: { Shiny: -1 } })).toThrow(/Shiny/);
    expect(() => read({ settings: { Unknown: 10 } })).toThrow(/category/);
    file.policy.rules[0].expression.source = "return true;";
    expect(() => read({})).toThrow(/Undercut Active Listing/);
    file.policy.rules[0].expression.version = 2;
    expect(() => read({})).toThrow(/unsupported expression/);
  });

  it("can share Boolean rules for another feature using its own catalog", () => {
    const feature = {
      key: "price-warning",
      catalog: { ...pricingCatalog, returns: "boolean" as const },
      readSettings: () => null,
    };
    const rule = {
      name: "Shiny",
      enabled: true,
      expression: { version: 1 as const, source: "return Card.IsShiny;" },
    };
    const file = exportExpressionPolicy(feature, { name: "Warnings", rules: [rule] }, null);
    expect(importExpressionPolicy(feature, file).policy.rules).toEqual([rule]);
    expect(() => importPricingPolicy(file)).toThrow(/different feature/);
    expect(() => importExpressionPolicy(feature, file.replace("Card.IsShiny", "1"))).toThrow(
      /boolean/,
    );
  });
});
