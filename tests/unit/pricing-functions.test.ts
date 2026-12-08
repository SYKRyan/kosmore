import { expect, it } from "vitest";
import {
  functionLibrary,
  type PricingFunction,
} from "../../src/shared/pricing-functions";
import {
  exportPricingPolicy,
  importPricingBundle,
  exportPricingFunction,
  importPricingFunction,
} from "../../src/shared/pricing-policy-file";
import {
  preparePolicy,
  pricingCatalog,
  runPolicy,
} from "../../src/shared/pricing-evaluator";
import {
  availabilityFields,
  pricingValues,
} from "../../src/shared/pricing-card";
import {
  createBackup,
  prepareImport,
  applyImport,
  type StoredValues,
} from "../../src/shared/backup";
import { defaults, SETTINGS_KEY } from "../../src/shared/settings";
import type { PricingPolicy } from "../../src/shared/pricing-policies";
import type { Settings } from "../../src/shared/types";
import { parseServicesCard } from "../../src/shared/services";
import { serviceDetails } from "../fixtures/services";

const fn = (
  name: string,
  returns: PricingFunction["returns"],
  source: string,
): PricingFunction => ({
  name,
  description: name + " description",
  returns,
  source,
});
const definitions = [
  fn("Offer", "decimal", "if (Match()) { return CurrentPrice + 3; }"),
  fn("Unused", "decimal", "return 20;"),
  fn("Match", "boolean", 'return Label() == "Label()";'),
  fn("Label", "text", "return Card.Name;"),
];
const policy: PricingPolicy = {
  id: "p",
  name: "Pricing",
  isDefault: true,
  rules: ["return 10;", "return Offer();"].map((source, i) => ({
    id: String(i),
    name: "Rule " + i,
    enabled: true,
    expression: { version: 1, source },
  })),
};

it("evaluates typed nested calls against the current rule and collects transitive card fields", () => {
  const prepared = preparePolicy(policy, definitions);
  expect([...prepared.fields].sort()).toEqual(["Card.Name", "CurrentPrice"]);
  const run = runPolicy(
    prepared,
    {
      "Card.Name": "Label()",
      "Card.Rarity": "Common",
      "Card.IsShiny": false,
      "Card.IsNumberOne": false,
      "Card.IsFullArt": false,
    },
    defaults(),
  );
  let step = run.next();
  while (!step.done) step = run.next();
  expect(step.value.raw).toBe("13");
  expect(() =>
    functionLibrary(pricingCatalog, [
      fn("A", "boolean", "return B();"),
      fn("B", "boolean", "return A();"),
    ]),
  ).toThrow(/circular/i);
  expect(() =>
    functionLibrary(pricingCatalog, [fn("Bad", "decimal", "return false;")]),
  ).toThrow(/Bad.*decimal/);
});

it("shares only referenced functions including disabled rules, resolving conflicts once across nested calls", () => {
  const local = [fn("Label", "text", 'return "local";')];
  const disabled = {
    ...policy,
    rules: policy.rules.map((r) => ({ ...r, enabled: false })),
  };
  const json = exportPricingPolicy(disabled, definitions);
  expect(
    JSON.parse(json).functions.map((f: PricingFunction) => f.name),
  ).toEqual(["Label", "Match", "Offer"]);
  const imported = importPricingBundle(json, local);
  expect(imported.definitions.find((f) => f.name === "Match")?.source).toBe(
    'return Label_2() == "Label()";',
  );
  expect(imported.definitions[0]).toEqual(local[0]);
  const standalone = exportPricingFunction("Offer", definitions);
  expect(importPricingFunction(standalone, imported.definitions)).toEqual(
    imported.definitions,
  );
  expect(importPricingBundle(json, imported.definitions).definitions).toEqual(
    imported.definitions,
  );
  const broken = JSON.parse(json);
  broken.functions.shift();
  expect(() => importPricingBundle(JSON.stringify(broken), local)).toThrow(
    /Label/,
  );
  const legacy = exportPricingPolicy(
    { ...policy, rules: policy.rules.slice(0, 1) },
    definitions,
  );
  expect(JSON.parse(legacy)).toMatchObject({ version: 1 });
  expect(JSON.parse(legacy)).not.toHaveProperty("functions");
  expect(importPricingBundle(legacy, local).definitions).toEqual(local);
});

it("preserves comments in shared functions and renames only executable calls during import", () => {
  const source = "return Offer // Offer() and Unused()\n  (); // final quote";
  const file = exportPricingFunction("Wrapper", [...definitions, fn("Wrapper", "decimal", source)]);
  expect(JSON.parse(file).functions.map((f: PricingFunction) => f.name)).not.toContain("Unused");
  const merged = importPricingFunction(file, [fn("Offer", "decimal", "return 100;")]);
  expect(merged.find(f => f.name === "Wrapper")?.source).toBe(
    "return Offer_2 // Offer() and Unused()\n  (); // final quote",
  );
});

it("merges or replaces the entire backup library and respects legacy omissions", async () => {
  const local = [fn("Offer", "decimal", "return 55;")];
  const backup = createBackup(
    {
      [SETTINGS_KEY]: {
        ...defaults(),
        salesPricingPolicies: [policy],
        salesPricingFunctions: definitions,
      },
    },
    "2.1.81",
  );
  const legacy = createBackup({}, "2.1.80");
  Reflect.deleteProperty(legacy.settings, "salesPricingFunctions");
  for (const file of [backup, legacy])
    for (const mode of ["merge", "replace"] as const) {
      const values: StoredValues = {
        [SETTINGS_KEY]: { ...defaults(), salesPricingFunctions: local },
      };
      const prepared = prepareImport(file, mode, values);
      expect(prepared.preview.pricingFunctions).toBe(file === backup ? 4 : 0);
      await applyImport(prepared, {
        get: async () => structuredClone(values),
        set: async (writes) => {
          Object.assign(values, writes);
        },
        remove: async () => {},
        QUOTA_BYTES: Infinity,
      });
      const settings = values[SETTINGS_KEY] as Settings;
      if (file === legacy)
        expect(settings.salesPricingFunctions).toEqual(
          mode === "merge" ? local : [],
        );
      else {
        expect(settings.salesPricingFunctions).toHaveLength(
          mode === "merge" ? 5 : 4,
        );
        expect(settings.salesPricingFunctions).toContainEqual(definitions[1]);
        expect(
          settings.salesPricingPolicies.find((p) => p.id === "p")!.rules[1]
            .expression!.source,
        ).toBe(mode === "merge" ? "return Offer_2();" : "return Offer();");
      }
    }
});

it("derives availability from the same finish, expiry, families, interest and account price as the rule", () => {
  const card = parseServicesCard(serviceDetails("42"), "42");
  card.families = [{ id: "a", name: "A" }];
  card.auctions = [
    { finish: "veil", endsAt: "2030-01-01", price: "200" },
    { finish: "plain", endsAt: "2000-01-01", price: "100" },
  ];
  const target = {
    subjectId: "42",
    name: "A",
    variant: { veil: false, fullArt: false },
  };
  const view = { card, stale: false, until: Infinity };
  const data = {
    view,
    myLast: "0",
    asOf: Date.parse("2026-12-07"),
    native: {
      ...target,
      rarity: "Common",
      copies: [],
      readership: null,
      interested: 1,
      families: null,
    },
  };
  const flags = (values: ReturnType<typeof pricingValues>) =>
    availabilityFields(values);
  expect(flags(pricingValues(target, data, defaults()))).toEqual({
    "Card.HasActiveListings": false,
    "Card.HasFamilies": true,
    "Card.HasInterest": true,
    "Card.HasMyLastListing": true,
  });
  expect(
    pricingValues(
      { ...target, variant: { veil: true, fullArt: false } },
      data,
      defaults(),
    )["Card.HasActiveListings"],
  ).toBe(true);
  expect(Object.values(flags(pricingValues(target, {}, defaults())))).toEqual([
    false,
    false,
    false,
    false,
  ]);
  expect(
    Object.values(
      availabilityFields({
        "Card.Families": [],
        "Card.Interest": 0n,
        "Card.ActiveListingCount": 0n,
      }),
    ),
  ).toEqual([false, false, false, false]);
});
