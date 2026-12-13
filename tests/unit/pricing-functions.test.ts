import { expect, it } from "vitest";
import { functionLibrary, type PricingFunction } from "../../src/shared/pricing-functions";
import {
  exportPricingPolicy,
  importPricingBundle,
  exportPricingFunction,
  importPricingFunction,
} from "../../src/shared/pricing-policy-file";
import { preparePolicy, pricingCatalog, runPolicy } from "../../src/shared/pricing-evaluator";
import { availabilityFields, pricingValues } from "../../src/shared/pricing-card";
import {
  createBackup,
  prepareImport,
  applyImport,
  type StoredValues,
} from "../../src/shared/backup";
import { defaults, parseSavedSettings, SETTINGS_KEY } from "../../src/shared/settings";
import { decimal, type Values } from "../../src/shared/expression-values";
import { compile, evaluate, printScript, scriptRun } from "../../src/shared/expressions";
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

it("evaluates all rarity helpers directly and through a shared function using Card.Rarity", () => {
  for (const rarity of ["Mythic", "Legendary", "Epic", "Rare", "Uncommon", "Common"]) {
    const field = "Card.Is" + rarity;
    const library = functionLibrary(pricingCatalog, [
      fn("Matches", "boolean", "return " + field + ";"),
    ]);
    const catalog = { ...library.catalog, returns: "boolean" as const };
    const script = compile("return Matches();", catalog);
    expect(library.catalog.functions.Matches.script!.fields).toEqual(
      new Set([field, "Card.Rarity"]),
    );
    expect(catalog.fields[field].type).toBe("boolean");
    expect(catalog.functions[field]).toBeUndefined();
    const legacy = compile("return " + field + "();", catalog);
    expect(printScript(legacy.body)).toContain("return " + field + ";");
    for (const actual of [rarity, undefined, "Other"]) {
      const values = pricingValues(
        { subjectId: "42", name: "Example", rarity: actual },
        {},
        defaults(),
      );
      expect(evaluate(script.body, catalog, values)).toBe(actual === rarity);
      expect(evaluate(legacy.body, catalog, values)).toBe(actual === rarity);
    }
    expect(() => compile("return Card.Is" + rarity + "(1);", catalog)).toThrow();
  }
});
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

function runScripts(
  sources: string[],
  functions: PricingFunction[] = [],
  stop = -1,
  fields: Values = {},
) {
  const prepared = preparePolicy(
    {
      ...policy,
      rules: sources.map((source, i) => ({
        id: String(i),
        name: "Rule " + i,
        enabled: true,
        stopProcessing: i === stop,
        expression: { version: 1, source },
      })),
    },
    functions,
  );
  const run = runPolicy(
    prepared,
    {
      "Card.Rarity": "Common",
      "Card.IsFullArt": false,
      "Card.IsNumberOne": false,
      "Card.IsShiny": false,
      ...fields,
    },
    defaults(),
    true,
  );
  const events = [];
  let next = run.next();
  while (!next.done) {
    events.push(next.value);
    next = run.next();
  }
  return { ...next.value, events, steps: events.flatMap((e) => e.steps ?? []) };
}

it("records each caller, state change and nullable return in evaluation order", () => {
  const reason = "No median",
    success = "Recovered";
  const scripts = [
    "return 400;",
    "return Offer();",
    'FailureMessage.Clear(); SuccessMessage = "Recovered"; return Percentage(15, 60);',
  ];
  const library = [
    fn("Offer", "decimal", "return Missing();"),
    fn("Missing", "decimal", 'FailureMessage = "No median"; return Card.Median;'),
  ];
  const first = runScripts(scripts, library);
  expect(first.raw).toBe("25");
  expect(
    first.steps.map((s) => [
      s.label,
      s.depth,
      s.variables.CurrentPrice,
      s.variables.FailureMessage,
      s.variables.SuccessMessage,
    ]),
  ).toEqual([
    ["return 400 → 400", 0, decimal("400"), null, null],
    ["Offer()", 0, decimal("400"), null, null],
    ["Missing()", 1, decimal("400"), null, null],
    ['FailureMessage = "No median"', 2, decimal("400"), reason, null],
    ["return Card.Median → null", 2, decimal("400"), reason, null],
    ["Missing() → null", 1, decimal("400"), reason, null],
    ["return Missing() → null", 1, decimal("400"), reason, null],
    ["Offer() → null", 0, decimal("400"), reason, null],
    ["return Offer() → null", 0, null, reason, null],
    ["FailureMessage.Clear()", 0, null, null, null],
    ['SuccessMessage = "Recovered"', 0, null, null, success],
    ["Percentage(15, 60) → 25", 0, null, null, success],
    ["return Percentage(15, 60) → 25", 0, decimal("25"), null, success],
  ]);
  const second = runScripts(scripts, library, 1, { "Card.Median": decimal("55") });
  expect(second.variables).toEqual({
    CurrentPrice: decimal("55"),
    FailureMessage: reason,
    SuccessMessage: null,
  });
  expect(first.variables.SuccessMessage).toBe(success);
});

it("distinguishes assignments, explicit failures, skips and subsequent clears", () => {
  for (const source of [
    'return "No price";',
    'FailureMessage = "No price"; return null;',
    'FailureMessage = "No price"; return Card.Median;',
  ]) {
    const stopped = runScripts(["return 500;", source, "return 99;"], [], 1);
    expect(stopped).toMatchObject({
      message: "No price",
      exit: "Stopped at Rule 1",
      variables: { CurrentPrice: null },
    });
    expect(stopped.events.at(-1)?.state).toBe("unreached");
    expect(runScripts([source, "FailureMessage.Clear();"]).message).toBe(
      "No rule returned a price.",
    );
    expect(runScripts([source, "return 75;"]).raw).toBe("75");
  }
  expect(runScripts(['FailureMessage = "Draft";']).message).toBe("No rule returned a price.");
  expect(runScripts(["return 500;", "return null;"], [], 1).raw).toBe("500");
  expect(
    runScripts(['FailureMessage = "No sale"; return 1;'], [], -1, { "Card.IsShiny": null }).message,
  ).toContain("IsShiny");
  const cleared = runScripts([
    'SuccessMessage = "Set"; return 500;',
    "CurrentPrice.Clear();",
    'FailureMessage = "Failed"; return null;',
    "SuccessMessage.Clear();",
    "ClearAll();",
  ]);
  expect(cleared.steps.find((s) => s.label === "CurrentPrice.Clear()")?.variables).toEqual({
    CurrentPrice: null,
    FailureMessage: null,
    SuccessMessage: "Set",
  });
  expect(
    cleared.steps.find((s) => s.label === "SuccessMessage.Clear()")?.variables.FailureMessage,
  ).toBe("Failed");
  expect(cleared.variables).toEqual({
    CurrentPrice: null,
    FailureMessage: null,
    SuccessMessage: null,
  });
  expect(cleared.message).toBe("No rule returned a price.");
});

it("repeats stateful calls and keeps function returns strictly typed", () => {
  const functions = [
    fn("Mark", "decimal", "SuccessMessage = FailureMessage; return 4;"),
    fn("Outer", "decimal", "return Mark();"),
  ];
  const result = runScripts(
    ['FailureMessage = "First"; if (Outer() == 4) { FailureMessage = "Next"; return Outer(); }'],
    functions,
  );
  expect(result.variables.SuccessMessage).toBe("Next");
  expect(() => functionLibrary(pricingCatalog, [fn("Bad", "decimal", 'return "wrong";')])).toThrow(
    /Expected decimal/,
  );
  expect(() => functionLibrary(pricingCatalog, [fn("Bad", "boolean", 'return "wrong";')])).toThrow(
    /Expected boolean/,
  );
  const text = fn("Reason", "text", 'return "No sale";');
  expect(runScripts(["SuccessMessage = Reason(); return 100;"], [text]).raw).toBe("100");
  expect(runScripts(["return Reason();"], [text]).message).toBe("No sale");
  const booleanRules = { ...pricingCatalog, returns: "boolean" as const };
  const run = scriptRun();
  expect(
    evaluate(compile('return "Check failed";', booleanRules).body, booleanRules, {}, run),
  ).toBeNull();
  expect(run.failureReason).toBe("Check failed");
  expect(evaluate(compile("return false;", booleanRules).body, booleanRules, {}, run)).toBe(false);
  expect(run.failureReason).toBeNull();
});

it("calculates signed percentages with one rounding step and the normal decimal failure modes", () => {
  for (const [args, expected] of [
    ["15, 60", "25"],
    ["75, 60", "125"],
    ["0, 8", "0"],
    ["1, 6", "16.666667"],
    ["-1, 6", "-16.666667"],
    ["1, -200000000", "-0.000001"],
  ])
    expect(runScripts(["return Percentage(" + args + ");"]).raw).toBe(expected);
  expect(runScripts(["return Percentage(1, 0);"]).events.at(-1)?.message).toBe("Division by zero.");
  expect(
    runScripts(['FailureMessage = "Missing"; return Percentage(Card.Median, 2);']).message,
  ).toBe("Missing");
  for (const source of [
    'return Percentage("10", 5);',
    "return Percentage(5);",
    "return ClearAll();",
    "FailureMessage.Clear(1);",
    "CurrentPrice = 100;",
    "SuccessMessage = 42;",
  ])
    expect(() => compile(source, pricingCatalog)).toThrow();
  const source = "if (true) { ClearAll(); FailureMessage = Card.Name; return FailureMessage; }";
  const body = compile(source, pricingCatalog).body;
  expect(compile(printScript(body), pricingCatalog).body).toEqual(body);
});

it("upgrades colliding legacy functions and callers in settings, backups and shared files", () => {
  const old = [
    fn("Percentage", "decimal", "return 25;"),
    fn("Percentage_2", "decimal", "return 3;"),
    fn("ClearAll", "decimal", "return Percentage();"),
  ];
  const prior = {
    ...policy,
    rules: [
      {
        ...policy.rules[0],
        expression: { version: 1 as const, source: "return ClearAll(); // Percentage()" },
      },
    ],
  };
  const raw = { ...defaults(), salesPricingPolicies: [prior], salesPricingFunctions: old };
  const settings = parseSavedSettings(raw);
  expect(settings.salesPricingFunctions.map((f) => f.name)).toEqual([
    "Percentage_3",
    "Percentage_2",
    "ClearAll_2",
  ]);
  expect(settings.salesPricingFunctions.at(-1)?.source).toBe("return Percentage_3();");
  expect(settings.salesPricingPolicies[0].rules[0].expression?.source).toBe(
    "return ClearAll_2(); // Percentage()",
  );
  const bundle = JSON.parse(exportPricingPolicy(policy, definitions));
  const imported = importPricingBundle(
    JSON.stringify({ ...bundle, policy: prior, functions: old }),
    [],
  );
  expect(imported.policy.rules[0].expression).toEqual(
    settings.salesPricingPolicies[0].rules[0].expression,
  );
  const shared = {
    format: "kosmore.pricing-function",
    version: 1,
    name: "ClearAll",
    functions: [old[0], old[2]],
  };
  expect(importPricingFunction(JSON.stringify(shared), []).map((f) => f.name)).toEqual([
    "Percentage_2",
    "ClearAll_2",
  ]);
  const backup = createBackup({}, "2.2.0");
  Object.assign(backup.settings, raw);
  expect(prepareImport(backup, "replace", {}).preview.pricingFunctions).toBe(3);
});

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
  expect(() => functionLibrary(pricingCatalog, [fn("Bad", "decimal", "return false;")])).toThrow(
    /Bad.*decimal/,
  );
});

it("shares only referenced functions including disabled rules, resolving conflicts once across nested calls", () => {
  const local = [fn("Label", "text", 'return "local";')];
  const disabled = {
    ...policy,
    rules: policy.rules.map((r) => ({ ...r, enabled: false })),
  };
  const json = exportPricingPolicy(disabled, definitions);
  expect(JSON.parse(json).functions.map((f: PricingFunction) => f.name)).toEqual([
    "Label",
    "Match",
    "Offer",
  ]);
  const imported = importPricingBundle(json, local);
  expect(imported.definitions.find((f) => f.name === "Match")?.source).toBe(
    'return Label_2() == "Label()";',
  );
  expect(imported.definitions[0]).toEqual(local[0]);
  const standalone = exportPricingFunction("Offer", definitions);
  expect(importPricingFunction(standalone, imported.definitions)).toEqual(imported.definitions);
  expect(importPricingBundle(json, imported.definitions).definitions).toEqual(imported.definitions);
  const broken = JSON.parse(json);
  broken.functions.shift();
  expect(() => importPricingBundle(JSON.stringify(broken), local)).toThrow(/Label/);
  const legacy = exportPricingPolicy({ ...policy, rules: policy.rules.slice(0, 1) }, definitions);
  expect(JSON.parse(legacy)).toMatchObject({ version: 1 });
  expect(JSON.parse(legacy)).not.toHaveProperty("functions");
  expect(importPricingBundle(legacy, local).definitions).toEqual(local);
});

it("preserves comments in shared functions and renames only executable calls during import", () => {
  const source = "return Offer // Offer() and Unused()\n  (); // final quote";
  const file = exportPricingFunction("Wrapper", [...definitions, fn("Wrapper", "decimal", source)]);
  expect(JSON.parse(file).functions.map((f: PricingFunction) => f.name)).not.toContain("Unused");
  const merged = importPricingFunction(file, [fn("Offer", "decimal", "return 100;")]);
  expect(merged.find((f) => f.name === "Wrapper")?.source).toBe(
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
        expect(settings.salesPricingFunctions).toEqual(mode === "merge" ? local : []);
      else {
        expect(settings.salesPricingFunctions).toHaveLength(mode === "merge" ? 5 : 4);
        expect(settings.salesPricingFunctions).toContainEqual(definitions[1]);
        expect(
          settings.salesPricingPolicies.find((p) => p.id === "p")!.rules[1].expression!.source,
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
  const flags = (values: ReturnType<typeof pricingValues>) => availabilityFields(values);
  expect(flags(pricingValues(target, data, defaults()))).toEqual({
    "Card.HasActiveListings": false,
    "Card.HasFamilies": true,
    "Card.HasInterest": true,
    "Card.HasMyLastListing": true,
  });
  expect(
    pricingValues({ ...target, variant: { veil: true, fullArt: false } }, data, defaults())[
      "Card.HasActiveListings"
    ],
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
