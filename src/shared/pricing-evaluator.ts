import { compile, evaluate, scriptRun, type ScriptStep } from "./expressions";
import { functionLibrary, type PricingFunction } from "./pricing-functions";
import {
  decimalText,
  functions,
  type Catalog,
  type Field,
  type Values,
  type ScriptVariables,
} from "./expression-values";
import { SALE_MINIMUMS, settingMicros, type SaleRarity } from "./sales-prices";
import {
  variantMinimums,
  type MinimumCategory,
  type PricingPolicy,
} from "./pricing-policies";
import type { Settings } from "./types";

const fields: Record<string, Field> = {};
function group(type: Field["type"], entries: Record<string, string>) {
  for (const [name, description] of Object.entries(entries))
    fields["Card." + name] = { type, description };
}
group("text", {
  Id: "Subject ID shared by every copy.",
  CopyId: "Unique ID of this owned copy.",
  Name: "Card name.",
  Rarity: "Subject rarity, e.g. Legendary.",
  Finish: "Market finish of this copy: Standard, Shiny, or Full art.",
  State: "Current state of this owned copy.",
  LastSaleDate: "Date and time of the latest sale for this finish (ISO text).",
  AcquiredAt: "Date and time this copy was acquired (ISO text).",
});
group("list", {
  Families: "Family names for this subject.",
  FamilyIds: "Family IDs for this subject.",
  QuestIds: "Quest IDs for this subject.",
});
group("boolean", {
  HasActiveListings: "At least one active listing matches this finish.",
  HasFamilies: "This subject has at least one known family.",
  HasInterest: "At least one player is interested in this subject.",
  HasMyLastListing: "Your account has a recorded starting price for this subject.",
  IsStandard: "Copy has neither shiny nor full-art finish.",
  IsFullArt: "This copy has full art.",
  IsShiny: "This copy is shiny.",
  IsNumberOne: "This is a #1 copy.",
  IsQuest: "Subject belongs to a quest.",
  IsAlbumLocked: "This copy is locked in an album.",
  IsInTrade: "This copy is in a trade.",
  IsExclusive: "Exclusive copy.",
  IsEligibleForDiscount:
    "Personal listing history meets the configured discount threshold.",
});
group("decimal", {
  Serial: "Serial number of this copy.",
  OwnedCopyCount: "Total owned copies of this subject.",
  Interest: "Players interested in the subject.",
  Readership: "Readership count for the subject.",
  Median: "Median sale price for this finish over 30 days, in Kosmo.",
  LastSale: "Latest completed sale for this finish, in Kosmo.",
  LowestListed: "Lowest active price for this finish, in Kosmo.",
  LowSale: "Low sale price from market history for this finish, in Kosmo.",
  HighSale: "High sale price from market history for this finish, in Kosmo.",
  SaleCount: "Completed sales for this finish over 30 days.",
  ActiveListingCount: "Active listings for this finish.",
  LowestListingBids: "Bids on the lowest listing for this finish.",
  MyLastListing:
    "Most recently recorded starting price for this subject on your account, in Kosmo.",
  DiscountPrice: "Starting price after your configured discount, in Kosmo.",
});
fields.CurrentPrice = {
  type: "decimal",
  description:
    "Running price before minimums. Starts unavailable and can be cleared.",
};
fields.FailureMessage = {type: "text", description: "Validation message used when a rule returns an unavailable price."};
fields.SuccessMessage = {type: "text", description: "Optional listing message when the policy applies a price."};
export const pricingCatalog: Catalog = {
  fields,
  functions,
  returns: "decimal",
  scriptKind: "rule",
};
export function listingSuccessText(source: string, displayed: string, batch: boolean, custom?: string | null) {
  if (custom?.trim()) return custom;
  return batch ? `${source} · ${displayed} Kosmo` : `Starting price set to ${displayed} Kosmo (${source}).`;
}
export type FloorSettings = Pick<
  Settings,
  "salesCustomMinimumsEnabled" | "salesCustomMinimums"
>;
export function minimumFor(
  category: MinimumCategory,
  policy: PricingPolicy,
  settings: FloorSettings,
) {
  const override = policy.minimums?.[category];
  if (Object.hasOwn(variantMinimums, category))
    return (
      override ?? variantMinimums[category as keyof typeof variantMinimums]
    );
  const rarity = category as SaleRarity;
  return Math.max(
    SALE_MINIMUMS[rarity],
    override ??
      (settings.salesCustomMinimumsEnabled
        ? settings.salesCustomMinimums[rarity]
        : SALE_MINIMUMS[rarity]),
  );
}
function applyFloor(
  raw: bigint,
  values: Values,
  policy: PricingPolicy,
  settings: FloorSettings,
) {
  let applied = raw,
    winner = "";
  const possible: { minimum: bigint; field: string }[] = [];
  const check = (category: MinimumCategory, known: boolean, field: string) => {
    const floor = settingMicros(minimumFor(category, policy, settings))!;
    if (!known) possible.push({ minimum: floor, field });
    else if (floor > applied) {
      applied = floor;
      winner = category;
    }
  };
  const rarity = values["Card.Rarity"];
  if (typeof rarity === "string" && Object.hasOwn(SALE_MINIMUMS, rarity))
    check(rarity as SaleRarity, true, "Rarity");
  else {
    const rarities = Object.keys(SALE_MINIMUMS) as SaleRarity[];
    const lowest = rarities.reduce((a, b) =>
      minimumFor(a, policy, settings) <= minimumFor(b, policy, settings)
        ? a
        : b,
    );
    check(lowest, true, "Rarity");
    if (winner) winner = "Rarity";
    for (const r of rarities) check(r, false, "Rarity");
  }
  for (const category of Object.keys(
    variantMinimums,
  ) as (keyof typeof variantMinimums)[]) {
    const field = "Is" + category,
      value = values["Card." + field];
    if (value !== false) check(category, value === true, field);
  }
  const missing = [
    ...new Set(possible.filter((x) => x.minimum > applied).map((x) => x.field)),
  ];
  if (missing.length)
    return {
      message:
        "Cannot determine the minimum without " + missing.join(", ") + ".",
      price: undefined,
    };
  const label =
    ({ NumberOne: "#1", FullArt: "Full art" } as Record<string, string>)[
      winner
    ] ?? winner;
  return {
    minimum: winner ? label : undefined,
    message: winner
      ? "Returned " +
        decimalText(raw) +
        ". " +
        label +
        " minimum raised the price to " +
        decimalText(applied) +
        " Kosmo."
      : "Returned " + decimalText(raw) + " Kosmo.",
    price: decimalText(applied),
  };
}
export function preparePolicy(policy: PricingPolicy, definitions: PricingFunction[] = []) {
  const { catalog } = functionLibrary(pricingCatalog, definitions);
  const fields = new Set<string>();
  const rules = policy.rules.map((rule) => {
    try {
      const compiled = compile(rule.expression?.source ?? "", catalog);
      if (rule.enabled) {
        for (const field of compiled.fields) fields.add(field);
        for (const name of compiled.calls)
          for (const field of catalog.functions[name].script?.fields ?? []) fields.add(field);
      }
      return { rule, compiled };
    } catch (error) {
      return { rule, error: (error as Error).message };
    }
  });
  return { policy, rules, fields, catalog };
}
export interface TraceEvent {
  index: number;
  state: "running" | "disabled" | "unreached" | "skipped" | "returned" | "failed";
  message: string;
  steps?: ScriptStep[];
}
export function* runPolicy(
  prepared: ReturnType<typeof preparePolicy>,
  values: Values,
  settings: FloorSettings,
  detailed = false,
): Generator<
  TraceEvent,
  {
    price?: string;
    raw?: string;
    minimum?: string;
    message: string;
    exit: string;
    variables: ScriptVariables;
  }
> {
  const run = scriptRun();
  const { variables } = run;
  let stopped = false,
    exit = "End of policy";
  for (const [index, { rule, compiled, error }] of prepared.rules.entries()) {
    if (stopped || !rule.enabled) {
      yield {
        index,
        state: stopped ? "unreached" : "disabled",
        message: stopped ? "Not reached" : "Disabled",
      };
      continue;
    }
    yield { index, state: "running", message: "Running" };
    const steps: ScriptStep[] | undefined = detailed ? [] : undefined;
    try {
      if (!compiled) throw new Error(error);
      const v = evaluate(
        compiled.body,
        prepared.catalog,
        values, run, steps ? step => steps.push(step) : undefined,
      );
      const outcome = typeof v === "bigint" ? "Returned " + decimalText(v) + " Kosmo"
        : v === null ? run.failureReason : null;
      if (outcome === null) {
        yield {
          index,
          state: "skipped",
          message:
            v === undefined
              ? "No return path"
              : "Returned an unavailable value",
          steps,
        };
        continue;
      }
      if (rule.stopProcessing) {
        stopped = true;
        exit = "Stopped at " + rule.name;
      }
      yield {
        index,
        state: typeof v === "bigint" ? "returned" : "failed",
        message: outcome,
        steps,
      };
    } catch (cause) {
      yield {
        index,
        state: "skipped",
        message: (cause as Error).message,
        steps,
      };
    }
  }
  const current = variables.CurrentPrice;
  return current === null
    ? { exit, variables, message: run.failureReason ?? "No rule returned a price." }
    : {
        exit,
        variables,
        raw: decimalText(current),
        ...applyFloor(current, values, prepared.policy, settings),
      };
}
