import type { PricingPolicy } from "../shared/pricing-policies";

export function renderHighlightChoices(
  select: HTMLSelectElement,
  policies: PricingPolicy[],
  selected: string,
) {
  const enabled = policies.filter((policy) => policy.enabled !== false);
  const name = enabled.find((policy) => policy.isDefault)?.name;
  select.replaceChildren(
    new Option(name ? "Use default policy (" + name + ")" : "Use default policy", ""),
  );
  for (const policy of enabled) select.add(new Option(policy.name, policy.id));
  select.value = enabled.some((policy) => policy.id === selected) ? selected : "";
}
