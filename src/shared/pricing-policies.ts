import { defaultHighlightColor, validHexColor } from "./highlight-colors";
import { SALE_MINIMUMS, validSalePrice, type SaleRarity } from "./sales-prices";

export const variantMinimums = {
  FullArt: 100000,
  Shiny: 5000,
  NumberOne: 5000,
};
export type MinimumCategory = SaleRarity | keyof typeof variantMinimums;
export type PolicyMinimums = Partial<Record<MinimumCategory, number>>;

export interface PricingRule {
  id: string;
  name: string;
  description?: string;
  enabled: boolean;
  expression?: { version: 1; source: string };
  stopProcessing?: boolean;
}

export interface PricingPolicy {
  id: string;
  name: string;
  description?: string;
  isDefault: boolean;
  enabled?: boolean;
  minimums?: PolicyMinimums;
  defaultColor?: string;
  rules: PricingRule[];
}

export function selectDefault(
  policies: PricingPolicy[],
  id = policies.find((p) => p.enabled !== false && p.isDefault)?.id,
) {
  if (!policies.some((p) => p.enabled !== false && p.id === id))
    id = policies.find((p) => p.enabled !== false)?.id;
  return policies.map((policy) => ({ ...policy, isDefault: policy.id === id }));
}

export type ExamplePolicyMode = "always" | "first-use";
declare const __KOSMORE_EXAMPLE_POLICY_MODE__: ExamplePolicyMode;
const packagedExampleMode =
  typeof __KOSMORE_EXAMPLE_POLICY_MODE__ === "undefined"
    ? "first-use"
    : __KOSMORE_EXAMPLE_POLICY_MODE__;
const exampleId = "kosmore-example-policy";
const exampleName = "Example Policy";

export function includeExamplePolicy(
  policies: PricingPolicy[],
  previouslyHadPolicy: boolean,
  mode: ExamplePolicyMode = packagedExampleMode,
): PricingPolicy[] {
  if (mode === "first-use" && (previouslyHadPolicy || policies.length > 0)) return policies;
  if (
    policies.some((p) => p.id === exampleId || p.name.toLowerCase() === exampleName.toLowerCase())
  )
    return policies;
  const example: PricingPolicy = {
    id: exampleId,
    name: exampleName,
    description:
      "Undercut the lowest active listing by 1 Kosmo. If no listing price is available, use recent sale prices.",
    isDefault: false,
    rules: [
      {
        id: "undercut-active-listing",
        name: "Undercut Active Listing",
        description:
          "When there are active listings, subtract 1 Kosmo from the lowest price, round down, and stop.",
        enabled: true,
        stopProcessing: true,
        expression: {
          version: 1,
          source: "if (Card.ActiveListingCount > 0) {\n    return Floor(Card.LowestListed - 1);\n}",
        },
      },
      {
        id: "undercut-last-sale-median",
        name: "Undercut Last Sale/Median",
        description:
          "Use the higher of the last sale and median, subtract 1 Kosmo, and round down. If only one price is available, use that price.",
        enabled: true,
        stopProcessing: true,
        expression: {
          version: 1,
          source:
            "return Floor(Coalesce(Max(Card.LastSale, Card.Median), Card.LastSale, Card.Median) - 1);",
        },
      },
    ],
  };
  return selectDefault([...policies, example]);
}

export function exampleHighlightPolicy(): PricingPolicy {
  return {
    id: "kosmore-highlight-example",
    name: "Example Policy",
    isDefault: true,
    description: "Highlight shiny cards using the policy’s default color.",
    defaultColor: defaultHighlightColor,
    rules: [
      {
        id: "highlight-shiny",
        name: "Shiny cards",
        enabled: true,
        stopProcessing: true,
        expression: { version: 1, source: "return Card.IsShiny;" },
      },
    ],
  };
}

export function selectedHighlightPolicy(policies: PricingPolicy[], id: string) {
  return (
    policies.find((policy) => policy.id === id && policy.enabled !== false) ??
    policies.find((policy) => policy.isDefault && policy.enabled !== false)
  );
}

type NamedEntry = Record<string, unknown> & { id: string; name: string };

function namedEntries(value: unknown): NamedEntry[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.filter((entry) => {
    if (
      !entry ||
      typeof entry.id !== "string" ||
      !entry.id.trim() ||
      seen.has(entry.id) ||
      typeof entry.name !== "string" ||
      !entry.name.trim()
    )
      return false;
    seen.add(entry.id);
    return true;
  });
}

export function readPricingPolicies(value: unknown, highlights = false): PricingPolicy[] {
  return selectDefault(
    namedEntries(value).map((policy) => ({
      id: policy.id,
      name: policy.name.trim(),
      ...(typeof policy.description === "string" &&
        policy.description.trim() && {
          description: policy.description.trim(),
        }),
      isDefault: policy.isDefault === true,
      ...(policy.enabled === false && { enabled: false }),
      ...(highlights && {
        defaultColor: validHexColor(policy.defaultColor)
          ? policy.defaultColor
          : defaultHighlightColor,
      }),
      ...(!highlights && policy.minimums && typeof policy.minimums === "object"
        ? {
            minimums: Object.fromEntries(
              Object.entries(policy.minimums).filter(
                ([key, value]) =>
                  (Object.hasOwn(SALE_MINIMUMS, key) || Object.hasOwn(variantMinimums, key)) &&
                  validSalePrice(
                    value,
                    Object.hasOwn(SALE_MINIMUMS, key) ? SALE_MINIMUMS[key as SaleRarity] : 0,
                  ),
              ),
            ),
          }
        : {}),
      rules: namedEntries(policy.rules).map((rule) => ({
        id: rule.id,
        name: rule.name.trim(),
        ...(typeof rule.description === "string" &&
          rule.description.trim() && { description: rule.description.trim() }),
        enabled: rule.enabled !== false,
        ...(rule.stopProcessing === true && { stopProcessing: true }),
        ...(rule.expression &&
        typeof rule.expression === "object" &&
        "version" in rule.expression &&
        rule.expression.version === 1 &&
        "source" in rule.expression &&
        typeof rule.expression.source === "string"
          ? {
              expression: {
                version: 1 as const,
                source: rule.expression.source,
              },
            }
          : {}),
      })),
    })),
  );
}
