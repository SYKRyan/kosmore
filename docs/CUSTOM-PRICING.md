# Custom Pricing

A pricing policy calculates a starting price in Kosmo for the specific copy you’re selling. Open **Settings → Sales Overlay → Pricing Policies** to create one. **Show Custom Pricing button** controls whether the policy button appears on sell screens.

## Start with a policy

On first use, KosMore adds **Example Policy** with two rules, in this order.

1. **Undercut Active Listing** checks for active listings for this finish. If the lowest listing price is available, it subtracts 1 Kosmo, rounds down, and stops.
2. **Undercut Last Sale/Median** takes the higher available price from Last Sale and the 30-day Median, subtracts 1, and rounds down. A Last Sale of 90 and a Median of 100 produce 99 before minimums. If both prices are unavailable, the policy leaves the starting price as entered.

Choose **New Policy** to start from scratch. Give the policy a name, add rules, and use the arrows to set their order. Optional policy and rule descriptions appear beneath their names in the lists. Save each rule into the policy draft, then **Save** the policy to keep your changes.

## Write a rule

**Expression Builder** opens first. Add an **If** block, choose a field and comparison, then add a **Return** inside the branch. Group conditions with **All of**, **Any of**, or **None of**. Add **Else if** or **Else** for another outcome, or leave the other path empty to continue to the next rule.

To price a shiny quest card at 10% above its median, group **Is Shiny** and **Is Quest** with **All of**, then return **Median** multiplied by `1.10`. Switch to **Expression Editor** to see the same rule as a script.

```text
if (Card.IsShiny && Card.IsQuest) {
  return Card.Median * 1.10;
}
```

Both editors edit the same rule. An incomplete script shows the error location and keeps the last valid builder view read-only until you fix or discard the edit. Type `Card.` or press **Ctrl+Space** for suggestions in the fields and functions pane. Use the arrow keys to choose and **Enter** or **Tab** to insert. Otherwise **Tab** indents and **Esc**, then **Tab**, leaves the editor.

| What you need | Fields or functions |
| --- | --- |
| Identify a copy | Name, ID, rarity, finish, serial, #1, families, quests, owned count, album lock, and trade state. The side pane lists every field and its type. |
| Read a price | `Card.Median`, `Card.LastSale`, `Card.LowestListed`, and `Card.ActiveListingCount` use the copy’s finish. `Card.MyLastListing`, `Card.IsEligibleForDiscount`, and `Card.DiscountPrice` use your listing history. |
| Calculate or compare | Use arithmetic, parentheses, comparisons such as `==` and `>=`, and Boolean operators `&&`, `||`, and `!`. Numeric functions include `Sum`, `Avg`, `Min`, `Max`, `Round`, `Floor`, `Ceil`, and `Abs`. |
| Handle lists or missing data | `Contains` and `Count` work on lists. Missing values appear as `null`. Use `IsNull` to check a value or `Coalesce(Card.LastSale, Card.Median)` to select the first available price. |

## How the final price is chosen

Enabled rules run from top to bottom. A successful decimal return sets `CurrentPrice`, which starts empty and supports six decimal places. **Stop Processing** starts on for new rules and exits on a successful return. Turn it off if a later rule should adjust the price. A rule with no matching return, an unavailable result, or an arithmetic error leaves the previous return in place and processing continues.

After the last successful return, KosMore applies the **highest applicable minimum once**. On **Minimums**, each rarity inherits its enabled Sales Overlay minimum or the game minimum. Full art defaults to **100,000**, shiny to **5,000**, and #1 to **5,000** Kosmo. Override categories independently or reset one to resume inheritance. The game rarity minimum always applies. If no rule produces a price, or a missing fact could change the final amount, the sell field keeps its value and shows the reason.

## Test, apply, and share

- **Test the draft.** On **Test**, search the local cache by card name or ID. Select an owned copy for the active account or a cached market card and its finish. Stale entries work offline. Expand **Card values and overrides** to change inputs temporarily. **Is Number One** starts overridden to `false`. Select `true` to test the #1 minimum, or clear the override to use the cached value. **Run** shows each branch, return or skip, where processing ended, and how the raw price became the final price.
- **Apply on a sale.** On Sell Single, a Sell Several row, or **Every Card → Quick Prices**, click **Custom Pricing** for the enabled default. The chevron lists enabled policies in order and applies your choice once. Disabling or deleting the default promotes the first enabled policy. Every Card prices each editable row separately, including filtered or offscreen rows. Review the prices before submitting the sale.
- **Share one policy.** **Export Policy** downloads the open draft as JSON, including descriptions, ordered rules, Enabled and Stop Processing settings, and minimum overrides. Beside **New Policy**, choose **Import Policy** to open the file as a new draft. Review, test, or rename it, then **Save**. The recipient keeps their existing default unless they select a new one.
