export interface PricingRule {
  id: string;
  name: string;
  enabled: boolean;
}

export interface PricingPolicy {
  id: string;
  name: string;
  isDefault: boolean;
  rules: PricingRule[];
}

export function selectDefault(
  policies: PricingPolicy[],
  id = policies.find((p) => p.isDefault)?.id ?? policies[0]?.id,
) {
  return policies.map((policy) => ({ ...policy, isDefault: policy.id === id }));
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

export function readPricingPolicies(value: unknown): PricingPolicy[] {
  return selectDefault(
    namedEntries(value).map((policy) => ({
      id: policy.id,
      name: policy.name.trim(),
      isDefault: policy.isDefault === true,
      rules: namedEntries(policy.rules).map((rule) => ({
        id: rule.id,
        name: rule.name.trim(),
        enabled: rule.enabled !== false,
      })),
    })),
  );
}
