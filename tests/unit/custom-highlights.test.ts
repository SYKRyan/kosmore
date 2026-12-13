import { describe, expect, it, vi } from "vitest";
import { GameClient } from "../../src/kosmora/client";
import { defaults, parseSettings, SETTINGS_KEY } from "../../src/shared/settings";
import {
  preparePolicy,
  runPolicy,
  pricingCatalog,
  highlightCatalog,
} from "../../src/shared/pricing-evaluator";
import { functionLibrary, type PricingFunction } from "../../src/shared/pricing-functions";
import { selectedHighlightPolicy, type PricingPolicy } from "../../src/shared/pricing-policies";
import { exportPricingPolicy, importPricingBundle } from "../../src/shared/pricing-policy-file";
import { compile } from "../../src/shared/expressions";
import { validHexColor } from "../../src/shared/highlight-colors";
import {
  applyImport,
  createBackup,
  prepareImport,
  type StoredValues,
} from "../../src/shared/backup";
import {
  readOverlayOverride,
  snapshotOverlays,
} from "../../src/shared/collection-overlay-settings";

const settings = defaults();
function policy(...sources: string[]): PricingPolicy {
  return {
    id: "test",
    name: "Test",
    defaultColor: "#06AF",
    isDefault: true,
    rules: sources.map((source, i) => ({
      id: "rule" + i,
      name: "Rule " + i,
      enabled: true,
      expression: { version: 1, source },
    })),
  };
}
function execute(p: PricingPolicy, definitions: PricingFunction[] = []) {
  const prepared = preparePolicy(p, definitions, highlightCatalog);
  const iterator = runPolicy(prepared, { "Card.Name": "invalid" }, settings, true);
  const trace = [];
  let event = iterator.next();
  while (!event.done) {
    trace.push(event.value);
    event = iterator.next();
  }
  return { ...event.value, trace };
}
const helper = (name: string, source: string): PricingFunction => ({
  name,
  source,
  returns: "boolean",
  description: "",
});

describe("highlight rules", () => {
  it("evaluates a displayed finish without fetching missing rarity, copies, or prices", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const client = new GameClient(fetcher);
    const card = {
      subjectId: "42",
      name: "Fixture",
      variant: { veil: true, fullArt: false },
      anchor: document.createElement("div"),
      surface: "summary" as const,
      openingIds: [],
      entryIndex: 0,
    };
    const fields = preparePolicy(policy("return Card.IsShiny;"), [], highlightCatalog).fields;
    const values = await client.highlightValues(
      card,
      fields,
      settings,
      new AbortController().signal,
    );
    expect(values["Card.IsShiny"]).toBe(true);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("uses boolean decisions, ordered colors, clear, and stop processing", () => {
    expect(execute(policy("return true;")).color).toBe("#06AF");
    expect(execute(policy("HighlightColor = Red();", "return true;")).color).toBe("#FF0000");
    expect(
      execute(policy("HighlightColor = Red();", "HighlightColor.Clear(); return true;")).color,
    ).toBe("#06AF");
    expect(execute(policy("return true;", "return false;")).color).toBeUndefined();
    expect(execute(policy("return true;", "return null;")).color).toBe("#06AF");
    expect(execute(policy("return false;")).color).toBeUndefined();
    expect(execute(policy("")).color).toBeUndefined();
    const p = policy("return false;", "return true;");
    p.rules[0].stopProcessing = true;
    expect(execute(p).trace.at(-1)?.state).toBe("unreached");
    p.rules[0].enabled = false;
    expect(execute(p).color).toBe("#06AF");
  });

  it("validates literal colors and skips a bad computed color without leaking its writes", () => {
    for (const value of ["#ABC", "#abc9", "#0123ab", "#0123abcd"])
      expect(validHexColor(value)).toBe(true);
    for (const source of [
      'HighlightColor = "red";',
      'return "#ABC";',
      "return 1;",
      "SuccessMessage.Clear();",
    ])
      expect(() => compile(source, highlightCatalog)).toThrow();
    const p = policy(
      "HighlightColor = Red(); return true;",
      "HighlightColor = Blue(); HighlightColor = Card.Name; return true;",
      "return true;",
    );
    const result = execute(p);
    expect(
      result.trace.some(
        (event) => event.state === "skipped" && /valid hex color/.test(event.message),
      ),
    ).toBe(true);
    expect(result.color).toBe("#FF0000");
  });

  it("filters direct and nested dependencies and shares portable card helpers", () => {
    const library = [
      helper("Shiny", "return Card.IsShiny;"),
      helper("Tint", "HighlightColor = Pink(); return Shiny();"),
      helper("TintNested", "return Tint();"),
      helper("PriceCheck", "return !IsNull(CurrentPrice);"),
    ];
    const pricing = functionLibrary(pricingCatalog, library).catalog.functions;
    const highlight = functionLibrary(highlightCatalog, library).catalog.functions;
    expect(pricing.Shiny).toBeDefined();
    expect(pricing.TintNested).toBeUndefined();
    expect(highlight.PriceCheck).toBeUndefined();
    expect(highlight.TintNested).toBeDefined();
    const p = policy("return TintNested();");
    const portable = exportPricingPolicy(p, library, true);
    expect(JSON.parse(portable).functions.map((fn: PricingFunction) => fn.name)).toEqual([
      "Shiny",
      "Tint",
      "TintNested",
    ]);
    const imported = importPricingBundle(portable, [], true);
    expect(imported.policy.defaultColor).toBe(p.defaultColor);
    expect(imported.policy.id).not.toBe(p.id);
    expect(() => importPricingBundle(portable, [])).toThrow(/different feature/);
  });

  it("migrates functions named like new colors and rewrites their callers exactly once", () => {
    const original = {
      ...settings,
      salesPricingFunctions: [helper("Red", "return true;")],
      salesPricingPolicies: [policy("if (Red()) { return 5; }")],
    };
    const next = parseSettings(original);
    expect(next.salesPricingFunctions[0].name).toBe("Red_2");
    expect(next.salesPricingPolicies[0].rules[0].expression?.source).toContain("Red_2()");
    expect(parseSettings(next)).toEqual(next);
  });

  it("follows the default, repairs unavailable selections and honors deleting the example", () => {
    const first = { ...policy(), id: "first", isDefault: false };
    const second = { ...policy(), id: "second" };
    for (const [id, expected] of [
      ["", "second"],
      ["first", "first"],
      ["missing", "second"],
    ])
      expect(selectedHighlightPolicy([first, second], id)?.id).toBe(expected);
    const saved = parseSettings({
      ...settings,
      highlightPolicies: [{ ...first, enabled: false }, second],
      albumsHighlightPolicy: "first",
      fusionPreviewHighlightPolicy: "first",
      fusionResultsHighlightPolicy: "second",
    });
    expect(saved.albumsHighlightPolicy).toBe("");
    expect(saved.fusionPreviewHighlightPolicy).toBe("");
    expect(saved.fusionResultsHighlightPolicy).toBe("second");
    expect(parseSettings({ ...settings, highlightPolicies: [] }).highlightPolicies).toEqual([]);
    const legacy = snapshotOverlays(settings);
    const { collectionShowHighlights, showCustomHighlights, collectionHighlightPolicy, ...old } =
      legacy;
    expect(readOverlayOverride({ enabled: true, settings: old })?.settings).toEqual(legacy);
  });

  it("merges policies and their conflicting functions together and replaces both on restore", async () => {
    const p = policy("return Shared();");
    const imported = createBackup(
      {
        [SETTINGS_KEY]: {
          ...settings,
          highlightPolicies: [p],
          collectionHighlightPolicy: p.id,
          fusionResultsShowHighlights: true,
          fusionResultsHighlightPolicy: p.id,
          salesPricingFunctions: [helper("Shared", "return true;")],
        },
      },
      "2.2.2",
    );
    // Older backups can omit either Fusion location.
    Reflect.deleteProperty(imported.settings, "fusionPreviewHighlightPolicy");
    Reflect.deleteProperty(imported.settings, "fusionPreviewShowHighlights");
    const local = {
      ...settings,
      highlightPolicies: [{ ...p, id: "local" }],
      fusionPreviewShowHighlights: true,
      fusionPreviewHighlightPolicy: "local",
      salesPricingFunctions: [helper("Shared", "return false;")],
    };
    for (const mode of ["merge", "replace"] as const) {
      const stored: StoredValues = { [SETTINGS_KEY]: local };
      await applyImport(prepareImport(imported, mode, stored), {
        QUOTA_BYTES: 10_000_000,
        get: async () => stored,
        set: async (next) => {
          Object.assign(stored, next);
        },
        remove: async (keys) => {
          for (const key of keys) delete stored[key];
        },
      });
      const result = parseSettings(stored[SETTINGS_KEY]);
      expect(result.highlightPolicies.map((policy) => policy.id)).toEqual(
        mode === "merge" ? ["test", "local"] : ["test"],
      );
      expect(result.collectionHighlightPolicy).toBe("test");
      expect(result.fusionResultsHighlightPolicy).toBe("test");
      expect(result.fusionResultsShowHighlights).toBe(true);
      expect(result.fusionPreviewHighlightPolicy).toBe(mode === "merge" ? "local" : "");
      expect(result.fusionPreviewShowHighlights).toBe(mode === "merge");
      expect(execute(result.highlightPolicies[0], result.salesPricingFunctions).color).toBe(
        "#06AF",
      );
    }
  });
});
