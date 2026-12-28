# Custom Pricing and Custom Highlights

A pricing policy calculates a starting price in Kosmo for the specific copy you’re selling. Open **Settings → Sales Overlay → Pricing Policies** to create one. **Show Custom Pricing button** controls whether the policy button appears on sell screens.

## Comparing prices

Prices and active listings match the displayed finish and original #1 status. Each subject has one original #1, which can be standard or Shiny. Its market stays separate even when no price is available. Full Art serial 1 uses Full Art prices. Until numbering is known, the card uses ordinary prices for its finish. **My Last Listing** prefers an exact match and can still use older records with missing information when nothing known conflicts.

To compare prices before applying a rule, open the [tooltip Market tab](../README.md#hover-tooltip). On a Shiny #1, **Shiny** shows ordinary copies and **#1** shows the original’s recorded sales. Those filters affect the graph, tables and selected statistics only. The rule still uses the copy being priced. Changing a **Disable Pulse Animation** preference also leaves policy inputs unchanged.

Place **Last Sale** and **Median** on the same card in **Settings → Card Overlays** to compare them for the displayed finish. Moving a badge changes its position only. Choose starting-price helpers separately under **Sales Overlay**. For an eligible **Cancel & relist** action, review the new starting price, duration and fee before submitting. Closing the pricing dialog leaves the original listing canceled.

To change where a highlight applies, use **Add location** in Card Overlays. Removing a location preserves its choices. Collection and Albums have separate price warning thresholds. Settings changes save automatically, while a policy draft still needs **Save**.

## Where policy values come from

Highlights, Custom Pricing, and the Settings tester evaluate the displayed card and the extension’s local cache. Seeing cards can warm public market data through the normal KosMore Services batch. Running a rule never fetches a Kosmora account, opening, collection detail, or private listing.

Prices and auction counts use the last retained snapshots, with ended auctions excluded. Ownership, interest, readership, and individual copy details become available when KosMore observes the game load them for a verified account. An opening can identify the exact displayed copy. A missing fact stays unavailable under the field’s normal rules. New observations update highlights across tabs. To apply a new observation to a sale price, run Custom Pricing again.

For a duplicate Mythic highlight, use `return Card.IsMythic && Card.OwnedCopyCount > 1;`. `Card.OwnedCopyCount` follows the game’s stack for the displayed finish. One standard and one shiny copy count as one each. Two standard copies plus a single shiny and a single full art highlight only the standard stack. The same rule applies in Custom Pricing and the Settings tester.

A grouped Collection row supplies its own quantity immediately, even when other finishes are filtered out or on another page. A missing duplicate badge on a native Collection tile means one. When only a minimum is available, for example in an album picker, a ×2 badge proves `> 1` while equality and arithmetic remain unavailable. KosMore never fetches another page or opens Owned Copies to run a policy.

When KosMore can identify the affected copies, confirmed pack openings, completed sales, gifts and trades can update ownership. Listing a card or offering a trade does not remove it from your count. If a result lacks enough detail, revisit your Collection to refresh the stack.

An album placement identifies the selected copy. A confirmed Fusion can update known copy IDs or leave only a minimum when the response omits IDs. Sendable trade quantities describe copies eligible to send and are cached separately from ownership.

## Start with a policy

On first use, KosMore adds **Example Policy** with two rules, in this order.

1. **Undercut Active Listing** checks for active listings matching this finish and #1 status. If the lowest listing price is available, it subtracts 1 Kosmo, rounds down, and stops.
2. **Undercut Last Sale/Median** takes the higher available price from Last Sale and the 30-day Median, subtracts 1, and rounds down. A Last Sale of 90 and a Median of 100 produce 99 before minimums. If both prices are unavailable, the policy leaves the starting price as entered.

Choose **New Policy** to start from scratch, or use the **Duplicate** icon beside Edit to open a copy. Both pricing and highlight policy lists support duplication. Give the policy a name, add rules, and use the arrows to set their order. Optional policy and rule descriptions appear beneath their names in the lists. Save each rule into the policy draft, then **Save** the policy to keep your changes.

## Custom Highlights

To try highlights on your Collection, open **Settings → Card Overlays**. Enable **Card Overlays** and **Show Custom Highlights**. Under **Highlight In**, choose **Collection** from **Add location** and leave **Use default policy** selected. The first-use **Example Policy** gives shiny cards a turquoise glow (`#42EFDC`). Highlights start off with an empty location list.

You can also add Albums, Pack Openings, Pack History, Market, Fusion Preview, and Fusion Results. Each row has its own policy selector. Removing a location keeps its selection for next time. **Use default policy** follows changes to the default. If you disable or delete a location’s chosen policy, that location falls back to the enabled default. A saved Collection View can choose a different policy in its **Card Overlays** override.

**Pack Openings** highlights recap cards and requires Pack Openings to be enabled. **Pack History** highlights thumbnails wherever you open the panel, even over a saved Collection View. **Market** highlights individual listing cards. Both new locations work without badges and use only the displayed page and local data. Enabling them adds no network requests.

Use `return Card.IsMine;` to highlight your listings or the copies you still own. On Market, each listing has its own “Yours” label. In Pack History, KosMore checks the exact copy ID against the latest ownership information it has seen. Another copy of the same card cannot establish ownership. Changes on another device may take time to appear.

Your Collection and cards you are selling count as yours. In an album, the owner of the album matters. If KosMore cannot confirm ownership, `Card.IsMine` returns `false`, so `!Card.IsMine` also matches unknown ownership.

Under **Highlight Policies**, duplicate the example or choose **New Policy**. Set **Default Highlight Color**, then add a rule. For example, this script highlights mythics in gold and other shiny cards in the policy color.

```text
if (Card.IsMythic) {
    HighlightColor = "#FFD700";
    return true;
}
return Card.IsShiny;
```

| Rule result | What happens on this card |
| --- | --- |
| `return true;` | Applies the current `HighlightColor`, or the policy color if the variable is empty. |
| `return false;` | Removes any custom highlight chosen by an earlier rule. An applicable red price warning can show. |
| `return null;` or no return | Keeps the previous highlight decision and continues to the next enabled rule. |

**Stop Processing** starts on for new rules. Either boolean return stops the policy when this switch is on. To give later rules a chance on a nonmatch, put the return inside an `if` and leave the other path empty. With **Stop Processing** off, the last boolean return decides the result.

`HighlightColor` carries forward between rules for the same card. Use `HighlightColor.Clear();` before a later `return true;` to restore the policy color. Colors accept hex strings with 3, 4, 6, or 8 digits after `#`, or the built-ins `Red()`, `Orange()`, `Yellow()`, `Green()`, `Blue()`, `Purple()`, `Pink()`, `White()`, and `Black()`.

On **Test**, choose a cached card and select **Run**. Check **Apply Highlight** or **Don't Apply Highlight** and read the rule trace to see which return decided it. For the script above, try a mythic, a shiny non-mythic, and an ordinary common. Save the policy when the results match what you want to see.

## Write a rule

**Expression Builder** opens first. Add an **If** block, choose a field and comparison, then add a **Return** inside the branch. Group conditions with **All of**, **Any of**, or **None of**. Add **Else if** or **Else** for another outcome, or leave the other path empty to continue to the next rule.

To price a shiny quest card at 10% above its median, group **Is Shiny** and **Is Quest** with **All of**, then return **Median** multiplied by `1.10`. Switch to **Expression Editor** to see the same rule as a script.

```text
if (Card.IsShiny && Card.IsQuest) {
    return Card.Median * 1.10;
}
```

Both editors edit the same rule. An incomplete script shows the error location and keeps the last valid builder view read-only until you fix or discard the edit.

- **Find a field or function.** Type `Card.` or press **Ctrl+Space**. Choose a suggestion with the arrow keys and press **Enter** or **Tab** to insert it. On a phone, tap **Fields and functions** to open the searchable pane. On wider screens it sits beside the code.
- **Write a branch.** Type `{` after `if`, `else if`, or `else`, then press **Enter**. The editor adds or reuses the closing brace and leaves the cursor one indent inside the block. Scripts use a monospace font with four columns per indent. Place the cursor beside either brace, or select one, to highlight its partner. **Tab** indents when suggestions are closed. **Shift+Tab** outdents a line or selection. **Esc**, then **Tab**, moves focus out of the script.
- **Explain a calculation.** Use `//` on its own line or after code. The comment runs to the end of the line. Inside a quoted string, `//` is ordinary text. These editing controls also work in function scripts.

| What you need | Fields or functions |
| --- | --- |
| Identify a copy | Name, ID, rarity, finish, serial, #1, families, quests, owned count, album lock, and trade state. The side pane lists every field and its type. |
| Read a price | `Card.Median`, `Card.LastSale`, `Card.LowestListed`, and `Card.ActiveListingCount` use the copy’s finish and original #1 status. `Card.MyLastListing`, `Card.IsEligibleForDiscount`, and `Card.DiscountPrice` use your listing history. |
| Check rarity | Use `Card.IsMythic`, `Card.IsLegendary`, `Card.IsEpic`, `Card.IsRare`, `Card.IsUncommon`, or `Card.IsCommon`. Each is false when the rarity is unavailable. `Card.Rarity` provides the text value. |
| Calculate or compare | Use arithmetic, parentheses, comparisons such as `==` and `>=`, and Boolean operators `&&`, `\|\|`, and `!`. Numeric functions include `Sum`, `Avg`, `Min`, `Max`, `Round`, `Floor`, `Ceil`, and `Abs`. |
| Calculate a percentage | `Percentage(partialValue, totalValue)` returns a decimal percent. For example, `Percentage(15, 60)` returns `25`. A missing input gives `null`. A zero total raises the same error as division by zero. |
| Handle lists or missing data | `Contains` and `Count` work on lists. Missing values appear as `null`. Use `IsNull` to check a value or `Coalesce(Card.LastSale, Card.Median)` to select the first available price. |

### Choose a fallback when data is missing

Each field below returns a boolean. An empty or unavailable input produces `false`, so a rule can take its `else` branch.

| Field | When it returns `true` |
| --- | --- |
| `Card.HasActiveListings` | At least one unexpired listing matches this card’s finish and original #1 status. It uses the same count as `Card.ActiveListingCount`. |
| `Card.HasFamilies` | `Card.Families` contains at least one family. |
| `Card.HasInterest` | `Card.Interest` is greater than zero. |
| `Card.HasMyLastListing` | The current account has a compatible recorded starting price for this card in `Card.MyLastListing`. |

For a completed-sale price, check the specific value your rule needs. For example, `Coalesce(Card.Median, Card.LastSale)` uses the last sale when the median is unavailable.

`Card.LastSale` and `Card.LastSaleDate` use the newest cached sale matching the finish and #1 status. A #1 copy requires a confirmed #1 sale. With unknown #1 status, a market card can use the newest sale for its finish if that sale was ordinary. When only a daily estimate applies, both fields use the latest populated day’s median and midnight UTC on that day. Both fields are unavailable if the finish is unknown or no qualifying data exists.

The red price tag shows the lowest matching listing. The gold gavel shows the last sale or the median, depending on your overlay setting. In Settings, the policy trace shows the field values used in a comparison. On your collection grid, a native ×3 badge can establish a minimum of three even when the game restored the page without a request. Once the account is verified, other tabs and the tester can use that observation.

### Explain the listing result

Assign `FailureMessage` before returning an unavailable price. A rule can try another price first. This example uses the median when available, explains a last-sale fallback, and shows a warning if neither price exists.

```text
if (!IsNull(Card.Median)) {
    return Card.Median;
}
FailureMessage = "This finish has no median or completed sale.";
if (!IsNull(Card.LastSale)) {
    FailureMessage.Clear();
    SuccessMessage = "Used the last sale because the median is unavailable.";
    return Card.LastSale;
}
return null;
```

For a short failure branch, `return "No median for this finish";` is shorthand for setting `FailureMessage` and returning `null`. Both forms clear `CurrentPrice` and honor **Stop Processing**. With the switch off, a later rule can recover with a price or return a different reason. Setting a message alone lets the script continue.

Each listing starts with all three variables set to `null`. Rules and My Functions can read them and assign text or `null` to either message. Only functions declared **text** can return text. A decimal function can set a failure reason and return `null`. Its caller decides whether to return that result. A nonblank `SuccessMessage` replaces the listing’s default success label after a price is applied.

In the visual builder, choose **+ Variable** to set a message or add a clear operation.

| Statement | Effect |
| --- | --- |
| `FailureMessage.Clear();` | Clears the message and any pending failure warning. If the policy ends without a price, the listing uses its default warning. |
| `SuccessMessage.Clear();` | Clears the custom success label. |
| `CurrentPrice.Clear();` | Makes the running price unavailable. The listing keeps its entered price until the policy applies a new one. |
| `ClearAll();` | Clears all three variables and the pending failure warning. |

## My Functions

In the Expression Editor’s **Fields and functions** sidebar, choose **My Functions → New Function**. Give it a callable name such as `TargetPrice`, a description, and a return type of **boolean**, **decimal**, or **text**. Build its body visually or enter a script. For example, this decimal function undercuts an active listing and otherwise falls back to your last listing or 100 Kosmo.

```text
if (Card.HasActiveListings) {
    return Floor(Card.LowestListed - 1); // Subtract one Kosmo and round down.
}
if (Card.HasMyLastListing) {
    return Card.MyLastListing;
}
return 100;
```

Use `return TargetPrice();` in any pricing rule. Functions take no arguments. Each call sees the current card and the rule’s `CurrentPrice`. Functions can call other functions, provided the calls never loop back to the starting function. The visual builder offers each function wherever its return type fits.

Both policy editors use the same **My Functions** library. A helper that reads only card fields, such as `return Card.IsShiny && Card.IsQuest;`, works in both. A helper that reads `CurrentPrice` or sets a listing message is pricing-only. A helper that sets `HighlightColor` is highlight-only. A function that calls another helper inherits its restrictions.

Functions that can write or clear variables execute on each call, including through nested calls. If a rule exceeds 4,096 such calls, the tester reports the limit and the policy advances to the next rule.

Select a function’s name to insert a call, or use the pencil icon in its row to edit its name, description, return type, or script. **New Function** and **Import Function** sit below the list on the right. Renaming updates the calls in your policies, other functions, and open draft. If deleting a function or changing its return type would break a caller, the editor identifies it so you can update it first. In a regular policy editor, saving a function updates the shared library immediately, even if you later cancel the rule or policy.

## How the final price is chosen

Enabled rules run from top to bottom. A decimal return sets `CurrentPrice`, which supports six decimal places. **Stop Processing** starts on for new rules and exits when a rule returns a price or a failure reason. A missing return, a null return without a message, or an arithmetic error skips the rule and carries the current variables forward.

After the last successful return, KosMore applies the **highest applicable minimum once**. On **Minimums**, each rarity inherits its enabled Sales Overlay minimum or the game minimum. Full art defaults to **100,000**, shiny to **5,000**, and #1 to **5,000** Kosmo. Override categories independently or reset one to resume inheritance. The game rarity minimum always applies. If no rule produces a price, or a missing fact could change the final amount, the sell field keeps its value and shows the reason.

## Test and apply

- **Test the draft.** On **Test**, search the local cache by card name or ID. Select an owned copy for the active account or a cached market card and its finish. Stale entries work offline. Expand **Card values and overrides** to change inputs temporarily. **Is Number One** starts with the selected copy’s cached value. Changing the finish or #1 status updates the sale price and date unless you explicitly override those fields. **Run** shows each branch, return or skip, where processing ended, and how the raw price became the final price.
- **Apply on a sale.** On Sell Single, a Sell Several row, or **Every Card → Quick Prices**, click **Custom Pricing** for the enabled default. The chevron lists enabled policies in order and applies your choice once. Disabling or deleting the default promotes the first enabled policy. Every Card prices each editable row separately, including filtered or offscreen rows. Review the prices before submitting the sale.

Changing a test input also updates its availability field unless you override that field directly. To exercise both sides of a condition, override **Interest** to `0`, run the policy, then change it to `1` and run again. **Has Interest** follows the change. Test overrides apply only in the tester.

The rule trace shows the values of `CurrentPrice`, `FailureMessage`, and `SuccessMessage` after each executed step. Changed values are highlighted. Function calls are indented so you can follow a message back to the function that set it. The final result previews the listing feedback alongside the applied minimum and exit reason.

## Share or restore

| What to move | What to do |
| --- | --- |
| One function | In **My Functions**, click the pencil beside the function, then **Export Function** at the top of the editor. The JSON includes the function and every other function it calls, directly or indirectly. The recipient chooses **My Functions → Import Function**. |
| One policy | **Export Policy** downloads the open draft, its ordered rules, descriptions, switches, and functions called by any rule, including disabled rules. Pricing exports include minimum overrides. Highlight exports include the default color. Choose **Import Policy** in the matching policy list to open a new draft. Test it with its bundled functions, then **Save** to keep both or **Cancel** to discard the import. |
| All policies and functions | Choose **Settings → Backup & Restore → Export backup**. The backup includes unused functions as well as the functions your policies call. |

The recipient keeps their existing default policy unless they select a new one. Imports reuse matching function definitions. If a name already belongs to a different definition, KosMore keeps both, gives the incoming function a unique name such as `TargetPrice_2`, and updates the imported calls. Importing the same unchanged file again reuses that copy.

Earlier policy exports and backups still import. When restoring a backup, **Merge** keeps destination-only functions and policies. **Replace** restores the backed-up library. For older backups that omit functions, Merge keeps your library and Replace restores an empty one.
