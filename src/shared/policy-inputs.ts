import {
  auctionFields,
  copyDetailFields,
  nativeCardFields,
  type PricingCopy,
} from "./pricing-card";

export interface PolicyTarget extends PricingCopy {
  openingIds?: string[];
  entryIndex?: number;
  albumId?: string;
}
export function policyInputs(
  target: PolicyTarget,
  fields: Set<string>,
  minimums: boolean,
) {
  const uses = (...names: string[]) =>
    names.some((name) => fields.has("Card." + name));
  const rarity =
    !target.rarity &&
    (minimums ||
      uses("Rarity", "DiscountPrice") ||
      [...fields].some((field) =>
        /^Card\.Is(Common|Uncommon|Rare|Epic|Legendary|Mythic)$/.test(field),
      ));
  const discount = uses("DiscountPrice", "IsEligibleForDiscount");
  const copy =
    uses(...copyDetailFields, "CopyId") ||
    discount ||
    (target.numberOne === undefined &&
      (minimums || uses("IsNumberOne", "LastSale", "LastSaleDate")));
  const sales = uses(
    "LastSale",
    "LastSaleDate",
    "Median",
    "HighSale",
    "LowSale",
    "SaleCount",
  );
  const market =
    rarity ||
    sales ||
    uses(
      "Families",
      "HasFamilies",
      "FamilyIds",
      "QuestIds",
      "IsQuest",
      ...auctionFields,
    );
  return {
    market,
    sales,
    discount,
    copy,
    native:
      copy ||
      rarity ||
      !target.variant ||
      uses(
        ...nativeCardFields,
        "Families",
        "HasFamilies",
        "FamilyIds",
        "IsQuest",
      ),
    listings: discount || uses("LowestListed", "LowestListingBids"),
    latest: uses("MyLastListing", "HasMyLastListing"),
  };
}
