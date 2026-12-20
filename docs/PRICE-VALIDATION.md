# Market price validation

KosMore keeps price text opaque while a cached value is checked. A small clock means the last check failed or Services has deferred the refresh. The price description includes the last successful snapshot time when available. This time describes the data source, so it can differ from the time a tab received the result.

| Status | Appearance | Meaning |
| --- | --- | --- |
| Fresh | Solid | The current snapshot is within its freshness window. |
| Pending | Solid | A refresh is due or underway. Existing restrictions on cached prices still apply. |
| Failed | Solid with clock | The refresh failed or no connection is available. |
| Deferred | Solid with clock | Services is in a cooldown or the card is awaiting a later check. |

## How updates reach the screen

Changes to card data continue through `servicesCardsChanged`. When a batch finishes without such a change, `servicesValidation` tells game tabs which checks settled. Tabs that hold the affected cards use a local `servicesPeek` batch. The new message carries no account information or prices. Only the matching verified account can read private listing data.

The grid can clear the stale state on the existing element. Sale controls regain their normal actions after validation. The public and private defaults remain five minutes and one minute. Known auctions expire independently. Visible entries use the next known deadline. A failed check becomes eligible on focus, reentry or normal refresh after its cooldown. The clock does not start a retry loop.

## Card details and selling in 2.6.0

Check **Last Sale** and **Median** together for the same finish. Each opens its own details in **Menu + card back** mode. Verify the median’s period, sale volume and stale state. A public lowest price alone cannot establish ownership. Verify the personal listing and bid count before offering a seller action.

Use the [intercepted cases](../tests/browser/search-focus.spec.ts) for the card back, auction ownership and cancellation followed by relisting. Verify that confirmation precedes cancellation and that a new sale requires a separate submission. Use fixtures for these writes. The daily Profitable Quests estimate uses a separate UTC report and does not validate live listing prices.

## Checking a build

1. Run the pinned Chromium test in `tests/browser/price-validation.spec.ts`. The intercepted grid includes a fresh card, an unchanged price, a changed price, an unavailable card and a later 429. The test also opens a tooltip and a sell screen. It checks for one shared read per expired subject, no native calls, restoration of the same badge within 250 ms and the expected restrictions on price actions.
2. In Settings → Connected Account → Performance diagnostics, refresh the counters. Visible prices are a point-in-time count of price badges inside the viewports of open game tabs, so two badges on a card count twice. Other metrics cover the current worker session since reset.
3. Compare unchanged validations with price recovery time. Recovery measures the interval from receipt of the Services batch through the visible overlay update. The remaining stale count records stale badges found immediately after that update. It cannot detect a tab that never received the notification.

These measurements stay local. They do not estimate provider quota or network transit time.
