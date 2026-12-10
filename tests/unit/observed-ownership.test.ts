import { expect, it } from "vitest";
import { compile, evaluate } from "../../src/shared/expressions";
import { functionLibrary } from "../../src/shared/pricing-functions";
import {
  highlightCatalog,
  pricingCatalog,
} from "../../src/shared/pricing-evaluator";
import { pricingValues } from "../../src/shared/pricing-card";
import { defaults } from "../../src/shared/settings";
import { mergeOwnership } from "../../src/shared/ownership-observation";

const target = { subjectId: "42", name: "A", rarity: "Mythic" };
it("reconciles out-of-order Fusion events with an older full observation and a newer authoritative count", () => {
  const added = mergeOwnership(undefined, -1, 20, undefined, ["b", "c"]);
  const lost = mergeOwnership(added, 20, 18, undefined, [], ["a"]);
  expect(lost.minimum).toBe(2);
  const complete = mergeOwnership(lost, 20, 10, {
    ids: ["a", "d"],
    minimum: 2,
  });
  expect(complete.ids?.sort()).toEqual(["b", "c", "d"]);
  const replay = mergeOwnership(complete, 20, 20, undefined, ["b", "c"]);
  expect(replay.ids?.sort()).toEqual(["b", "c", "d"]);
  expect(
    mergeOwnership(replay, 20, 30, { ids: ["d"], minimum: 1 }).ids,
  ).toEqual(["d"]);
});
it("proves duplicate comparisons in nested functions for either runner and keeps numeric uses unavailable", () => {
  for (const base of [highlightCatalog, pricingCatalog]) {
    const { catalog } = functionLibrary(base, [
      {
        name: "Duplicates",
        description: "",
        returns: "boolean",
        source: "return Card.OwnedCopyCount > 1;",
      },
      {
        name: "Marked",
        description: "",
        returns: "boolean",
        source: "return Card.IsMythic && Duplicates();",
      },
    ]);
    const result = (expr: string, minimum?: number, exact?: number) => {
      const script = compile("return " + expr + ";", {
        ...catalog,
        returns: "boolean",
      });
      return evaluate(
        script.body,
        catalog,
        pricingValues(
          target,
          { ownedMinimum: minimum, ownedCount: exact },
          defaults(),
        ),
      );
    };
    expect(result("Marked()", 2)).toBe(true);
    expect(result("Marked()", 1)).toBeNull();
    expect(result("Marked()", undefined, 1)).toBe(false);
    expect(result("Card.OwnedCopyCount == 2", 2)).toBeNull();
    expect(result("Card.OwnedCopyCount == 2", undefined, 2)).toBe(true);
    expect(result("1 >= Card.OwnedCopyCount", 2)).toBe(false);
    expect(result("3 > Card.OwnedCopyCount", 2)).toBeNull();
    expect(result("Card.OwnedCopyCount + 1 > 2", 2)).toBeNull();
    expect(result("Card.OwnedCopyCount == null", 2)).toBe(true);
  }
});
