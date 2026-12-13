import { describe, it, expect } from "vitest";
import { compile, evaluate, printScript } from "../../src/shared/expressions";
import { decimal, type Values } from "../../src/shared/expression-values";
import { preparePolicy, pricingCatalog, runPolicy } from "../../src/shared/pricing-evaluator";
import {
  readPricingPolicies,
  includeExamplePolicy,
  type PricingPolicy,
} from "../../src/shared/pricing-policies";
import { defaults } from "../../src/shared/settings";
import { expressionEditor } from "../../src/options/expression-editor";
import { pricingValues } from "../../src/shared/pricing-card";
import { parseServicesCard } from "../../src/shared/services";
import { serviceDetails } from "../fixtures/services";

const card: Values = {
  "Card.Rarity": "Rare",
  "Card.IsShiny": false,
  "Card.IsFullArt": false,
  "Card.IsNumberOne": false,
};
const rule = (source: string, stop = false) => ({
  id: source,
  name: source,
  enabled: true,
  expression: { version: 1 as const, source },
  stopProcessing: stop,
});
const policy = (sources: string[]): PricingPolicy => ({
  id: "test",
  name: "Test",
  isDefault: true,
  rules: sources.map((s) => rule(s)),
});
function simulate(p: PricingPolicy, values = card, settings = defaults()) {
  const run = runPolicy(preparePolicy(p), values, settings),
    events = [];
  let next = run.next();
  while (!next.done) {
    events.push(next.value);
    next = run.next();
  }
  return { ...next.value, events };
}
describe("expression language", () => {
  it("edits message statements, clears and text returns in the visual builder", () => {
    const editor = expressionEditor("", pricingCatalog);
    const click = (label: string) => {
      const control = [...editor.builder.querySelectorAll("button")].find(
        (b) => b.textContent === label,
      );
      expect(control).toBeDefined();
      control!.click();
    };
    click("Set FailureMessage");
    const input = editor.builder.querySelector<HTMLInputElement>('[aria-label="Text value"]')!;
    input.value = "Explain the failure";
    input.dispatchEvent(new Event("input"));
    click("SuccessMessage.Clear()");
    click("+ Return");
    const value = editor.builder.querySelector<HTMLSelectElement>(
      '[aria-label="Value or operation"]',
    )!;
    value.value = "field:FailureMessage";
    value.dispatchEvent(new Event("change"));
    expect(editor.source()).toBe(
      'FailureMessage = "Explain the failure";\nSuccessMessage.Clear();\nreturn FailureMessage;',
    );
    const strict = expressionEditor("return 10;", { ...pricingCatalog, scriptKind: "function" });
    strict.builder.querySelector<HTMLButtonElement>('[aria-label="Edit return value"]')!.click();
    expect(strict.builder.querySelector('option[value="literal:text"]')).toBeNull();
  });
  it("limits builder moves to sibling statements and refreshes both arrows after a move", () => {
    const editor = expressionEditor("if (true) { return 1; return 2; return 3; }", pricingCatalog);
    const moves = (direction: string) => [
      ...editor.builder.querySelectorAll<HTMLButtonElement>(`[data-move="${direction}"]`),
    ];
    // The outer if is alone. Its three returns have their own ordering.
    expect(moves("up").map((control) => control.disabled)).toEqual([true, true, false, false]);
    expect(moves("down").map((control) => control.disabled)).toEqual([true, false, false, true]);
    moves("up")[1].click();
    moves("down")[1].click();
    expect(editor.source()).toContain("return 2;\n    return 1;\n    return 3;");
    moves("up")[2].click();
    expect(editor.source()).toContain("return 1;\n    return 2;\n    return 3;");
  });
  it("lets a builder user select a field and restricts comparisons to its type", () => {
    const editor = expressionEditor("if (Card.Serial > 1) { return 2; }", pricingCatalog);
    expect(editor.builder.querySelector("select")).toBeNull();
    editor.builder.querySelector<HTMLButtonElement>('[aria-label="Edit condition"]')!.click();
    const selects = () => [...editor.builder.querySelectorAll("select")];
    const left = selects().find((s) => s.value === "field:Card.Serial")!;
    left.value = "field:Card.Rarity";
    left.dispatchEvent(new Event("change"));
    const operator = selects().find((s) => s.getAttribute("aria-label") === "Operator")!;
    expect([...operator.options].map((o) => o.value)).toEqual(["==", "!="]);
    const input = editor.builder.querySelector<HTMLInputElement>('input[aria-label="Text value"]')!;
    input.value = "Rare";
    input.dispatchEvent(new Event("input"));
    expect(evaluate(compile(editor.source(), pricingCatalog).body, pricingCatalog, card)).toBe(
      decimal("2"),
    );
  });
  it("keeps line comments through visual edits and ignores their contents during evaluation", () => {
    const script = [
      "// Pricing notes {",
      'if (Card.Name == "https://example") { // selected card',
      "  return 12 / 2; // divide by two",
      "} else {",
      "  // leave the price alone",
      "}",
      "// end",
    ].join("\n");
    const compiled = compile(script, pricingCatalog);
    expect(evaluate(compiled.body, pricingCatalog, { "Card.Name": "https://example" })).toBe(
      decimal("6"),
    );
    expect(compiled.fields).toEqual(new Set(["Card.Name"]));
    const branch = compiled.body[0];
    if (branch.kind !== "if") throw new Error("Expected a conditional");
    branch.branches[0].body.push({ kind: "return", value: { kind: "literal", text: "7" } });
    const updated = printScript(compiled.body);
    expect(
      updated.match(
        /\/\/ (?:Pricing notes \{|selected card|divide by two|leave the price alone|end)/g,
      ),
    ).toHaveLength(5);
    expect(compile(updated, pricingCatalog).body).toEqual(compiled.body);
    expect(() => compile('return "unclosed // comment', pricingCatalog)).toThrow(/Unclosed/);
  });

  it("round trips nested branches, exact decimals, properties, lists and calls", () => {
    const source =
      'if (Contains(Card.Families, "Art")) { if (!Card.IsShiny) { return Avg(0.1, 0.2); } } else if (Card.IsQuest) { return 2; } else { return Card.Median; }';
    const compiled = compile(source, pricingCatalog);
    expect(compile(printScript(compiled.body), pricingCatalog).body).toEqual(compiled.body);
    expect(
      evaluate(compiled.body, pricingCatalog, {
        "Card.Families": ["Art"],
        "Card.IsShiny": false,
      }),
    ).toBe(decimal("0.15"));
    expect([...compiled.fields]).toContain("Card.IsQuest");
  });
  it("checks a second consumer’s return type and short circuits missing or invalid operands", () => {
    const catalog = { ...pricingCatalog, returns: "boolean" as const };
    const expr = compile("return true || 1 / 0 > 3;", catalog);
    expect(evaluate(expr.body, catalog, {})).toBe(true);
    expect(() => compile("return 3;", catalog)).toThrow("Expected boolean");
    expect(() => compile("return true;", pricingCatalog)).toThrow("Expected decimal");
    expect(() => compile("return Card.__proto__;", catalog)).toThrow("Unknown field");
    expect(() => compile("while (true) {}", catalog)).toThrow();
    expect(
      simulate(policy(["return Coalesce(Card.Median, 0.000001 + 1.000002, 9 / 0);"])).raw,
    ).toBe("1.000003");
  });
  it("keeps an incomplete script intact and synchronizes each direction after recovery", () => {
    const editor = expressionEditor("", pricingCatalog);
    (editor.builder.querySelectorAll("button")[1] as HTMLButtonElement).click();
    const input = editor.script.querySelector("textarea")!;
    expect(input.value).toBe("return 0;");
    input.value = "return Card.";
    input.dispatchEvent(new Event("input"));
    expect(() => editor.source()).toThrow("column");
    expect(input.value).toBe("return Card.");
    expect(
      editor.builder.querySelector(".expression-builder")?.hasAttribute("inert") ||
        (editor.builder.querySelector(".expression-builder") as HTMLElement).inert,
    ).toBe(true);
    expect(editor.script.querySelector('[role="listbox"]')?.textContent).toContain("Card.Median");
    input.value = "return Card.Median;";
    input.dispatchEvent(new Event("input"));
    expect(editor.source()).toBe(input.value);
    editor.builder.querySelector<HTMLButtonElement>('[aria-label="Edit return value"]')!.click();
    expect(editor.builder.querySelector("select")?.value).toBe("field:Card.Median");
  });
});
describe("policy evaluation", () => {
  it("seeds the example according to the package mode without displacing or resetting a policy", () => {
    const local = policy(["return 80;"]);
    const [example] = includeExamplePolicy([], false, "first-use");
    expect(example).toMatchObject({ isDefault: true, name: "Example Policy" });
    expect(JSON.stringify(readPricingPolicies([example]))).toBe(JSON.stringify([example]));
    expect(includeExamplePolicy([], true, "first-use")).toEqual([]);
    expect(includeExamplePolicy([local], false, "first-use")).toEqual([local]);
    expect(includeExamplePolicy([local], true, "always")).toEqual([
      local,
      { ...example, isDefault: false },
    ]);
    expect(includeExamplePolicy([], true, "always")).toEqual([example]);
    const renamed = { ...example, name: "My undercut rules", rules: [] };
    expect(includeExamplePolicy([renamed], true, "always")).toEqual([renamed]);
    const existingName = { ...local, name: "Example Policy" };
    expect(includeExamplePolicy([existingName], true, "always")).toEqual([existingName]);
  });
  it("stops on an active listing and otherwise undercuts the highest available sale or median", () => {
    const [example] = includeExamplePolicy([], false, "always");
    const values = {
      ...card,
      "Card.ActiveListingCount": decimal("2"),
      "Card.LowestListed": decimal("75.9"),
      "Card.LastSale": decimal("90"),
      "Card.Median": decimal("100.75"),
    };
    expect(simulate(example, values)).toMatchObject({
      raw: "74",
      exit: "Stopped at Undercut Active Listing",
    });
    const noListings = { ...values, "Card.ActiveListingCount": 0n };
    expect(simulate(example, noListings)).toMatchObject({
      raw: "99",
      exit: "Stopped at Undercut Last Sale/Median",
    });
    expect(simulate(example, { ...values, "Card.LowestListed": null }).raw).toBe("99");
    expect(simulate(example, { ...noListings, "Card.Median": null }).raw).toBe("89");
    expect(simulate(example, { ...noListings, "Card.LastSale": null }).raw).toBe("99");
    expect(
      simulate(example, { ...noListings, "Card.LastSale": null, "Card.Median": null }).price,
    ).toBeUndefined();
  });
  it("projects finish-specific raw market prices, account prices and unknown ownership fields", () => {
    const details = serviceDetails("42");
    const card = parseServicesCard(details, "42");
    const data = pricingValues(
      {
        subjectId: "42",
        name: "Example",
        numberOne: false,
        variant: { veil: false, fullArt: false },
      },
      {
        view: { card, stale: false, until: Infinity },
        myLast: "1234567",
        discountKnown: true,
      },
      defaults(),
    );
    expect(data["Card.Median"]).toBe(BigInt(details.sales.plain.last30Days.median!));
    expect(data["Card.LastSale"]).toBe(BigInt(details.sales.plain.lastSale!.price));
    expect(data["Card.MyLastListing"]).toBe(decimal("1.234567"));
    expect(data["Card.IsEligibleForDiscount"]).toBe(false);
    expect(data["Card.OwnedCopyCount"]).toBeNull();
    expect(data["Card.FamilyIds"]).toEqual(card.families.map((f) => f.id));
  });
  it("keeps policy sale price and date together across finish, #1 and daily fallback cases", () => {
    const card = parseServicesCard(serviceDetails("42"), "42");
    const market = card.markets.plain;
    const view = { card, stale: false, until: Infinity };
    const first = {
      ...market.lastSale!,
      price: "900000000",
      soldAt: "2026-10-12T12:13:14Z",
      numberOne: true,
    };
    const regular = { ...market.lastSale!, price: "8000000" };
    market.lastSale = regular;
    const variant = { veil: false, fullArt: false };
    const target = { subjectId: "42", name: "Card", variant };
    const read = (numberOne?: boolean, finishKnown = true) => {
      const values = pricingValues(
        { ...target, numberOne, variant: finishKnown ? variant : undefined },
        { view, observedSales: [{ ...first, finish: "veil" }] },
        defaults(),
      );
      return [values["Card.LastSale"], values["Card.LastSaleDate"]];
    };
    market.sales = [{ ...first, auctionId: "a" }];
    expect(read(true)).toEqual([900000000n, first.soldAt]);
    expect(read(false)).toEqual([8000000n, regular.soldAt]);
    market.sales = [];
    expect(read(true)).toEqual([null, null]);
    market.lastSale = first;
    const day = market.daily![0];
    market.daily = [
      { ...day, day: "2026-11-22", count: 0 },
      day,
      { ...day, day: "2026-11-19", median: "10" },
    ];
    expect(read(false)).toEqual([BigInt(day.median), day.day + "T00:00:00.000Z"]);
    expect(read(undefined)).toEqual(read(false));
    market.sales.push({ ...regular, auctionId: "b" });
    expect(read(false)).toEqual([8000000n, regular.soldAt]);
    expect(read(undefined)).toEqual([8000000n, regular.soldAt]);
    expect(read(true, false)).toEqual([null, null]);
    market.daily = [];
    expect(read(undefined)).toEqual([8000000n, regular.soldAt]);
    market.sales = [];
    expect(read(undefined)).toEqual([null, null]);
  });
  it("compares the cached listing with the ordinary last sale for a market card without a serial", () => {
    const card = parseServicesCard(serviceDetails("159575"), "159575");
    card.auctions[0].price = "969690000";
    card.markets.plain.lastSale!.price = "696690000";
    card.markets.plain.daily![0].median = "1200000000";
    const target = {
      subjectId: card.id,
      name: "Squirtle",
      variant: { veil: false, fullArt: false },
    };
    const values = pricingValues(target, { view: { card, stale: true, until: 0 } }, defaults());
    expect(values["Card.IsNumberOne"]).toBeNull();
    expect(values["Card.LastSale"]).toBe(696690000n);
    expect(values["Card.LowestListed"]).toBe(969690000n);
    expect(values["Card.LowestListed"]! >= values["Card.LastSale"]!).toBe(true);
  });
  it("carries raw values across fallthrough, arithmetic errors, and missing returns until an explicit stop", () => {
    const p = policy([
      "if (!IsNull(CurrentPrice)) { return 999; }",
      "return 3.25;",
      "return 1/0;",
      "return Card.LastSale;",
      "return CurrentPrice*2;",
      "return 900;",
    ]);
    p.rules[4].stopProcessing = true;
    const result = simulate(p, { ...card, "Card.IsShiny": true });
    expect(result.raw).toBe("6.5");
    expect(result.price).toBe("5000");
    expect(result.exit).toContain(p.rules[4].name);
    expect(result.events.filter((e) => e.state !== "running").map((e) => e.state)).toEqual([
      "skipped",
      "returned",
      "skipped",
      "skipped",
      "returned",
      "unreached",
    ]);
  });
  it("inherits current settings and applies the highest matching override only once", () => {
    const p = policy(["return 0;"]);
    p.minimums = { FullArt: 1111, NumberOne: 9000 };
    const s = defaults();
    s.salesCustomMinimumsEnabled = true;
    s.salesCustomMinimums.Rare = 9500;
    const values = {
      ...card,
      "Card.IsFullArt": true,
      "Card.IsShiny": true,
      "Card.IsNumberOne": true,
    };
    expect(simulate(p, values, s).price).toBe("9500");
    s.salesCustomMinimumsEnabled = false;
    expect(simulate(p, values, s).price).toBe("9000");
    expect(simulate({ ...p, minimums: {} }, values, s).price).toBe("100000");
  });
  it("distinguishes missing floor facts that can change the price, including unknown rarity", () => {
    expect(simulate(policy(["return 10;"]), { ...card, "Card.IsShiny": null }).message).toContain(
      "IsShiny",
    );
    expect(simulate(policy(["return 5000;"]), { ...card, "Card.IsShiny": null }).price).toBe(
      "5000",
    );
    expect(
      simulate(policy(["return 20;"]), { ...card, "Card.Rarity": null }).price,
    ).toBeUndefined();
    expect(simulate(policy(["return 999;"]), { ...card, "Card.Rarity": null }).price).toBe("999");
    expect(simulate(policy(["return Card.Median;"])).price).toBeUndefined();
  });
  it("preserves legacy placeholders and promotes an enabled default", () => {
    const legacy = { id: "old", name: "Legacy", enabled: true };
    const [a, b] = readPricingPolicies([
      { ...policy([]), enabled: false, rules: [legacy] },
      { id: "b", name: "Next", rules: [legacy] },
    ]);
    expect(a.isDefault).toBe(false);
    expect(b.isDefault).toBe(true);
    expect(simulate(b).price).toBeUndefined();
  });
});
