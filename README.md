# KosMore

KosMore adds shortcuts and card information to Kosmora. You can check a card’s price while opening a pack, add the copy you just pulled to an album, save the filters you use most, or price a whole selection of cards before listing them.

**New to KosMore?** [Install the extension](#first-installation), connect your player account, then hover over a card in your Collection. On a touch screen, turn on **Hover Tooltip → Mobile Friendly → Use Overlay Button Instead of Hover** and tap the Kosmora logo on the card.

**What’s new in [2.8.0](docs/release-notes/2.8.0.md)** · Compare the original **#1** with other copies in the [Hover Tooltip](#hover-tooltip). Prices, auctions and pricing rules now account for the copy’s finish and #1 status. Choose steady green or red [Card Overlays](#card-overlays) independently and preview badges with your linked player name.

## Features at a glance

| I want to… | Where to start |
| --- | --- |
| Check prices, see my listings, or keep a private note on a card | [Hover Tooltip](#hover-tooltip) · [Tooltip Stat Boxes](#tooltip-stat-boxes) |
| Keep a card tooltip visible while browsing | [Pop out a card tooltip](#pop-out-a-card-tooltip) |
| Put a particular copy in an album without leaving the page | [Pinned Albums](#pinned-albums) |
| Reopen my doubles, quest cards, or another filtered collection | [Collection Views](#collection-views) |
| Spot auctions, undercuts, valuable cards, and friend or quest matches | [Card Overlays](#card-overlays) |
| Set starting prices on one card or across a whole batch | [Sales Overlay](#sales-overlay) |
| See which cards and families sold yesterday | [Market Reports](#market-reports) |
| Write a pricing rule, reuse a function, or share a policy | [Custom Pricing guide](docs/CUSTOM-PRICING.md) |
| Give selected cards a colored glow | [Custom Highlights guide](docs/CUSTOM-PRICING.md#custom-highlights) |
| Step through a pack, inspect the summary, or skip the next reveal | [Pack Openings](#pack-openings) |
| Save pack focuses or prioritize chase cards | [Pack focuses and chases](#pack-focuses-and-chases) |
| Check prices while choosing which cards to keep | [Fusion](#fusion) |
| Remember what someone collects and find cards to offer them | [Social and trade reminders](#social) |
| Jump to a page, an album, a saved view, or a tooltip action | [Hotkeys](#hotkeys) |
| Link my player or move my notes and settings to another browser | [Connected Account](#connected-account) · [Backup & Restore](#backup--restore) |

## Install & update

KosMore requires a Chromium-based browser, version 120 or later.

**Already installed?** Check your current KosMore version on the browser’s Extensions page before changing any files. For **2.0.0 or earlier**, start with [Move an older installation](#move-an-older-installation). For **2.0.1 or later**, follow [Update in place](#update-in-place).

### First installation

1. Download `KosMore-<version>.zip` from **Assets** on the release page, or use the test ZIP you received. Extract it into a folder you can keep, such as `Documents\KosMore`. Find the folder with `manifest.json` directly inside it. [KosMore releases](https://github.com/SYKRyan/kosmore/releases)
2. Open the Extensions page in the browser profile you use for Kosmora. Enter `chrome://extensions` in Chrome, `edge://extensions` in Edge, or `vivaldi://extensions` in Vivaldi.
3. Enable **Developer mode**, select **Load unpacked**, and choose the folder containing `manifest.json`. Check that the version on the KosMore entry matches the ZIP. The browser loads the extension from this folder, so keep it in place.
4. Sign in to Kosmora in the same browser profile. Refresh any open Kosmora tabs. Open the browser’s **Extensions** menu and select **KosMore** to open Settings.
5. Select **Connect Account**, then **Connect**. Allow access if prompted and approve KosMore in the Kosmora sign-in window. The default connection uses the preconfigured address. Open an optional field only if you received a tester invite code or use a custom Services host.
6. Return to Settings. **Linked to** followed by your player handle confirms the connection. If the sign-in window won’t open, choose **Copy Link** and paste the sign-in link into a new tab in the same browser profile.

**Vivaldi for Android:** Extract the ZIP with your Files app and enable **Desktop Site** in Vivaldi. Open **Extensions → Manage Extensions**, enable **Developer Mode**, tap **Load unpacked**, then **Select Folder** on the folder containing `manifest.json`. Continue with account setup in step 4. [Vivaldi’s Android guide](https://help.vivaldi.com/android/android-tools/extensions-on-android/)

### Update in place

Choose **Check for updates** in KosMore Settings to compare your installed version with the latest published release. **New version available** opens its release page. In Kosmora, a red KosMore label and a download icon also indicate an available update. Select the icon to see the release. Download its ZIP and follow the steps below for an unpacked installation of **2.0.1 or later**. You can skip intermediate versions. [KosMore releases](https://github.com/SYKRyan/kosmore/releases)

1. Open the browser profile with your existing KosMore installation. For a backup, choose **KosMore Settings → Backup & Restore → Export backup**.
2. Extract the new ZIP to a temporary folder. Copy the **contents** of the folder containing the new `manifest.json` into your existing KosMore folder. Choose **Replace** when prompted. Both manifests should occupy the same path.
3. On the browser’s Extensions page, select **Reload** (the circular arrow) on the existing KosMore entry. Its version should now match the ZIP. If it still shows the old version, check whether you copied the new files into a subfolder.
4. Refresh your Kosmora tabs and reopen Settings. Your saved settings, pinned albums, and notes carry over. If **Connect Account** appears, select it and choose **Connect**.

### Move an older installation

KosMore adopted a stable extension ID in **2.0.1**. When moving from **2.0.0 or earlier**, transfer your saved data before replacing the old installation.

1. In the old KosMore Settings, choose **Backup & Restore → Export backup** and save the JSON file.
2. Disable the old extension on the Extensions page. Extract the new ZIP into a **separate** permanent folder and follow **First installation** above, including the account-linking step.
3. In the new Settings, open **Backup & Restore**, choose your saved file, review the preview, and select **Import backup**.
4. Check that your notes, pinned albums, and shortcuts are present for the correct player before removing the disabled installation.

## Using KosMore

On desktop, select **KosMore** above **Help**. On mobile, open **More → KosMore → KosMore Settings**. You can also open Settings from the browser’s Extensions page. Search across groups with **Search settings**. Press Escape to clear the search. On narrow screens, swipe the navigation strip to see more groups.

Most changes save automatically. Press Enter or leave a numeric field to commit it. Check for a save error and use **Retry** if a change fails. Policy drafts, pack defaults and chase order have their own confirmation steps.

Switches turn features on or off. Indented checkboxes control options within a feature. Turning a feature off keeps its preferences. You can turn off **Hover Tooltip** and still use card badges, sale pricing, social and trade reminders, or navigation shortcuts.

Use **Add location** to choose where a feature applies. Only eligible locations that are missing from the list appear in the picker. **Remove** takes a location off the list and keeps its options for next time. Changes save automatically. Existing backups populate these lists from your saved preferences.

### Hover Tooltip

A gold **#1** beside the card name identifies the copy you’re inspecting. **Last Sale** or **Median**, **Listed For**, and **Active Auctions** follow that copy even if you hide its line. Select **Listed For** to search the Market.

For example, on a Shiny #1, leave **Shiny** and **#1** checked to compare ordinary Shiny sales with recorded resales of the original copy. You can make the same comparison from an ordinary card. Full art has its own numbering sequence, so its first copy stays in **Full art**. The chart shows completed sales only. Gifts and trades don’t create price points.

Hover over a card or focus its link to inspect it. This works in places such as Collection, albums, pack reveals and summaries, sell and trade pickers, and Market Activity. On the single-card Sell page, a pinned tooltip automatically follows the card you’re selling. Select a family badge to open that family in your Collection. At the bottom, **Sell**, **Trade**, and **Gift** open Kosmora’s form for an eligible owned copy. You choose the details and complete the action there.

| Tooltip tab | What you can do |
| --- | --- |
| **Market** | Compare **Standard**, **#1**, **Shiny**, and **Full art** over the last 30 days. Each checkbox controls one line and its summary and daily rows. Select a point or row to highlight the matching UTC day and variant. Points show volume, low, average when available, and high. The line tracks the median. |
| **My listing history** | See your saved starting prices and open single-card listings together. Lots and face-down listings are outside the open-listing feed. The Refresh hotkey rereads the available history. |
| **Trade** | See friends whose saved family preferences match the card. Expand a friend to read their notes and see the matching families, or open their Social page or profile. |
| **Notes** | Save a private note for the card. All copies and finishes of that card share the note within your account. |

**Keep the tooltip open.** Pin it, drag the header to move it, or drag an edge or corner to resize it. Each game tab remembers its pin, position, and selected panel. A new tab inherits the pin and position from the last game tab you used, even after a browser restart. After navigation, **No Card Selected** means the pinned tooltip is ready for the next card. **Unpin**, **Close**, or **Escape** returns it to opening beside cards.

**Adjust how it opens.** Under **Hover Tooltip**, set the hover and dismiss delays, dimensions, or **UI Scale** (20–200%). To change scale on a card tooltip, select the magnifying glass at the bottom left and drag the slider or enter a percentage. A collection view with custom tooltip settings saves its own scale. **Lock to browser zoom** keeps the tooltip at your chosen visual size when you zoom the page. **Tooltip takes focus** lets album shortcuts work after typing in a field. You can also close the tooltip after a successful album addition and choose whether that includes pinned tooltips.

**On a touch screen**, **Mobile Friendly** offers three independent choices. Use the round overlay button to open the tooltip with a tap, use **Outside Click Closes Tooltip Only** so a dismissal tap leaves the card underneath alone, or use **Full Screen & Centered on Open** for more reading space.

#### Pop out a card tooltip

Click the pop-out icon at the top left of a card tooltip to open the card in a separate window. Hover over another card in any Kosmora tab to update that window. Quest and friend badges stack beside the card name, with Quest on top when both appear.

Under **Settings → Hover Tooltip**, **Enable Pop Outs** is on by default. Choose a mode for future pop-outs. **Open Tooltip** launches that mode directly from Settings. Then hover over a card in Kosmora.

| Mode | When to use it |
| --- | --- |
| **Window** (default) | Move or maximize the tooltip like a regular window. It stays open when the tab that opened it navigates, reloads, or closes. |
| **Picture-in-Picture** | Keep a smaller tooltip above other windows in a browser that supports Document Picture-in-Picture. It closes when its opening tab loads a new document, reloads, or closes. To keep playing through page changes, click **Open Tooltip** in Settings, leave that Settings tab open, and browse in your game tab. |

Resize the pop-out by dragging its edge. Each mode remembers its own window size. The two modes share a pop-out scale, adjustable from the footer magnifying glass. On first use, the size and scale come from the hover tooltip. Tooltip and album shortcuts work in the pop-out or in the game tab supplying its current card. Close the pop-out with the window’s close button or your tooltip close shortcut to return to in-page tooltips.

### Tooltip Stat Boxes

Under **Tooltip Stat Boxes**, show, hide, or reorder the figures above the tabs. **Min Price**, **Median Price**, **Max Price**, and **Sales · 30 days** follow the variants selected in Market. When only separate summaries are available, a combined median may be unavailable. Check one variant to see its own median. **Active Auctions** counts open listings matching the inspected copy’s finish and original #1 status.

**Sale Rate · 30 days** estimates how often a listing sells from auctions this browser has observed. For example, **67% · 3** means two of three observed listings sold. The total includes known unsold and still-open listings. A dash means there are no observations for the selection. The Market tab also breaks the estimate down by variant.

### Pinned Albums

1. Keep a Kosmora tab signed in as the player shown in **Connected Account**. In **Settings → Pinned Albums**, search **Your Albums**, pin the ones you use, and put them in the order you want. You can record a hotkey beside each pin. Your changes save automatically.
2. Inspect a card. KosMore uses the copy you’re viewing when it can identify it from local data. Otherwise, it adds the first available copy in the list, newest first. Open the copy selector to see finishes, IDs, and availability or to choose a specific copy.
3. Select the album shortcut or press its hotkey. **Already added** means the card is in that album. Use the trash button to remove it from the album. Unpinning in Settings just removes the shortcut.

Viewing one of your albums confirms membership for the cards shown there. Other tabs can use that confirmation for five minutes. Upgraded album capacities are supported. If Kosmora rejects an addition with a 409 conflict, KosMore tells you the album may be full.

### Collection Views

A view remembers filters and sort order on **My cards → Collection**. For example, set **Copies → Doubles** and **Status → Available**, choose **Save As**, name the view “Doubles to sell,” and save it. Select its tab above search whenever you want that list again.

- **Choose what to save.** Include search text if you want the same search each time. The editor supports rarity, domain, family, copies, quest and active quest cards, Shiny, Full art, modified and #1 copies, status, source, and album membership. Median-price sorting requires active **Expert Eye**.
- **Change a view.** Use **Save** to update the selected view from the current filters. Use its edit button to change its name, icon, or hotkey. Drag tabs to reorder them, or unpin the bar to switch from the KosMore menu beside the filters.
- **Give a view its own display.** In the view editor, **Card Overlays** and **Hover Tooltip** let you override your usual settings independently. For example, show undercuts in your selling view, or keep a larger tooltip in another view. A tooltip override can remember its own size and position.
- **Choose what opens on your next visit.** In **Settings → Collection Views**, turn on **Restore a view on Collection visits** to reopen your last view when you arrive without URL filters. If it is unavailable, the first enabled view opens. Restore starts off.
- **Manage your views.** Settings lets you create, disable, reorder, edit, or delete views for the linked account, choose which controls appear on Collection, and limit view hotkeys to Collection or use them anywhere in Kosmora. After editing in Settings, save the section.

### Market Reports

Link KosMore Services under **Connected Account**, then open **Market → KosMore**. The first visit downloads the available reports for the last 30 completed UTC days. The tab shows yesterday in Plain by default. If yesterday is pending, the latest available date stays open until you choose **View yesterday**. The bar counts reports saved on this device. After an interruption, **Retry** uses the saved dates to resume.

Use the date arrows or picker and switch between Plain, Shiny, Full Art, and All finishes. The market overview, trends, rankings, quest and rarity breakdowns, and card explorer all use saved reports. Browsing them makes no requests for listings or prices. Sales reflect what the daily snapshot recorded and exclude #1 copies. A dash indicates unavailable data. The ≈ symbol marks estimates.

- Every report starts with **Market overview**, **Market activity**, **Quest share**, and searchable **Quest demand** rankings. Expand a quest for prices and history. Full reports also show the cards in each quest, card and family rankings, rarity breakdown, and the card explorer.
- Older reports marked **Plain archive** or **Mixed finishes archive** have a fixed finish scope. Comparisons require matching scopes on adjacent dates. A **View full report** shortcut appears when another saved date has individual card records.
- In **Market activity**, hover over a bar or focus it with the keyboard to preview the UTC date and value. Click, tap, or press Enter to open that day's report.
- Expand a card to compare daily sales and low, median, and high prices. Rising prices compares the same finish with at least five sales on each day by default. Consistent sellers looks back up to seven days.
- Compare family popularity by copies sold and by distinct card IDs. A card can contribute to multiple families and counts once toward the overall distinct total. Expand a family to see its leading cards and changes, or narrow the explorer to that family.
- **Settings → Market Reports** controls automatic checks, history downloads, opening view, filter and sort memory, visible panels and row counts. Reducing retention to 15, 7, or 3 days removes older reports. **Clear report cache** clears reports for the linked account and service on this device. Settings backups exclude the report data.

### Card Overlays

In **Settings → Card Overlays**, drag badges from the palette to a corner of the preview. The preview uses your linked player name when available and **Shux** otherwise. Move or reorder badges in the preview or list. Use Undo to reverse a change. The global layout applies immediately to Albums and the default Collection. Save a Collection View with its own override for a different layout.

Choose **Menu + card back** to open details from a badge. Select Quest to see each matching roster sorted from Mythic to Common, with a rarity symbol beside each card and your current card highlighted. Select a price for that finish’s details. Use the back arrow to return to the card. Small screens use a full-screen dialog.

**Duplicate rules.** Custom Highlights and Custom Pricing count standard, shiny and full art copies separately. If you own one standard and one shiny copy, neither matches a rule that looks for more than one copy. Revisit your Collection to refresh the counts. [How policy values work](docs/CUSTOM-PRICING.md#where-policy-values-come-from)

**Matching copies.** Price and auction badges use the displayed finish and original #1 status. An identified original #1 with no sales won’t show ordinary sale prices. Until numbering is known, KosMore uses the ordinary market for that finish. Changing Market checkboxes in a tooltip leaves the overlays alone.

**Steady listing colors.** Under **Highlight my lowest listings** and **Warn when my listing is undercut**, each **Disable Pulse Animation** checkbox starts off. Check either one to keep just that color steady. With green pulsing disabled, lowest prices and listings with bids look alike. Hover over **For Sale** for the details.

**Checking prices.** A price stays visible while KosMore checks it. A small clock marks a last-known price when a check fails or has to wait. Hover over the badge for its status and last check time, when available. Some price buttons on sell screens stay disabled until the check succeeds, even if the amount you see hasn’t changed.

| Badge | What it tells you |
| --- | --- |
| **Red sale tag** | Active auctions for this finish. Show the lowest listed price and optional bid count. When you hold the lowest price, KosMore shows the lowest competing listing if one exists. If yours is the only auction, the price badge turns green. Select the badge to search the Market. |
| **For Sale** | You have this finish listed. Select it to open your auction with the most bids (earliest end breaks a tie). **Highlight my lowest listings** pulses green when you are lowest or tied and shows steady green once one of yours has a bid. **Warn when my listing is undercut** pulses red when a competitor is cheaper and none of yours has a confirmed bid. |
| **Last Sale and Median** | See the latest sale and the median for the displayed finish over the last 30 days. Place both badges to compare them side by side. |
| **Purple friends icon** | One or more current friends match the families you saved for them. Open the indicator inside the card tooltip to see who matched. |
| **Gold Quest badge** | The card belongs to a quest, including quests you do not follow. |

Confirmed listings, relists, and cancellations update **For Sale** across tabs for the same account. **Show bid counts** adds a count to auction badges and shows the highest bid count on one of your matching listings beside **For Sale**. Hover over **9+** for the exact count.

With **Menu + card back** and **Cancel & relist** enabled, select **For Sale** on an undercut listing with no bids. Confirm cancellation to price the same copy in a dialog on the current page. Use your enabled Sales Overlay buttons or enter a price, choose a duration, then review the listing fee and select **Put card on sale**. Closing after cancellation leaves the card in your collection.

**Show Price Warning** outlines a card in red when its Last Sale or Median exceeds your threshold. Its **New For You** label and frame also turn red. Under **Warn In**, add Collection, Albums, Pack Openings (summary cards), or Fusion and set each threshold separately. All start at 200 Kosmo, with only Fusion warnings enabled initially. Collection, Albums, and Pack Openings each offer **Exclude Mythics**.

**Show Custom Highlights** applies a highlight policy to Pack Openings, Pack History, Market, Collection, Albums, Fusion Preview, or Fusion Results. Add locations under **Highlight In**. Each can follow the default policy or use its own. Use `return Card.IsMine;` to highlight your Market listings or the exact copies KosMore can still identify as yours in Pack History.

In **Highlight Policies**, choose a default hex color and add boolean rules. For example, this rule gives shiny cards a purple glow.

```text
if (Card.IsShiny) {
    HighlightColor = Purple();
    return true;
}
```

Returning `true` uses the policy color unless a rule has set `HighlightColor` for this card. A matching highlight takes priority over the red price warning. Enable **Card Overlays** and **Show Custom Highlights** to use your list. A Collection View can also choose its own highlight policy in its **Card Overlays** override. [Set up and test a highlight policy](docs/CUSTOM-PRICING.md#custom-highlights)

**Choose where tooltips and badges appear.** **Hover Tooltip** and **Card Overlays** each have a **Disable In** list. Add Full Arts, User Profiles, Tomes, Vortex, or Pulsar to hide that feature there. Tomes applies to individual tome pages. Pulsar covers Constellation, Aion, Photon, Horizon, Umbra, Parallax, Nadir, and Kepler. The hub keeps its usual settings. Hiding tooltips also hides their open buttons. Cards in profile bios and compact Market Activity thumbnails support inspection without on-card price badges.

### Sales Overlay

On **Sell** or **Sell Several Cards**, price helpers appear under the starting-price field. In **Settings → Sales Overlay**, choose the sources you want to see. Enable **Set price when … is clicked** to use a badge to fill the field. Each source can have its own adjustment of up to six decimal places. For example, set Lowest Listed to `-1` to enter one Kosmo below the displayed price.

| Price source | Amount used |
| --- | --- |
| **Last Sale** | Latest completed sale for this finish in the last 30 days. |
| **Median** | Middle completed-sale price for this finish over the last 30 days. Enable it in Settings to show it. |
| **Lowest Listed** | Lowest observed listing for this finish, using the current bid or the starting price when there are no bids. If you hold the lowest listing, the next competing price is used when available. |
| **My Last Listing** | Your latest confirmed starting price for this finish and original #1 status. An older record missing those details can be used when compatible and no exact match is available. The saved price is available offline once your account is verified. Use **Verify account** if the sell screen has yet to identify your player. |
| **Discount** | A flat amount or percentage off the latest qualifying unsold starting price once the configured unsold streak is reached. KosMore uses the card’s available listing history, which can include other copies. Canceled listings are skipped. |

**Price a batch.** On **Sell Several Cards → Every Card → Quick Prices**, choose a source to apply it across the selection, including filtered and offscreen cards. Each card gets its own price, adjustment, and game rarity minimum. A row with a missing value keeps its price and shows which source was unavailable. The last successful change shows its source and amount, including changes made with Kosmora’s own price buttons. Warnings for different sources can appear together. Editing a row manually clears its feedback. Review the rows, then submit with Kosmora’s usual sale controls.

**Use a preset or set a warning.** Enable **Show Custom Quick Prices** to add and reorder fixed prices for individual cards on either sell screen. **Use Custom Rarity Minimums** warns beside the price and near Submit when an amount is below your personal minimum. You can still submit a price that meets Kosmora’s minimum. Discount, presets, and personal minimums start off.

**Custom Pricing.** Open **Settings → Sales Overlay → Pricing Policies** to build rules visually or write scripts. The four availability fields let a rule check for active listings, families, interested players, or your last listing before choosing a price. Save a calculation or condition under **Fields and functions → My Functions** to use it across policies. On a sell screen, click **Custom Pricing** to apply your default, or use the chevron to choose another policy. The first-use **Example Policy** undercuts the lowest active listing or falls back to recent sale prices. [Custom Pricing guide](docs/CUSTOM-PRICING.md)

### Pack Openings

**Pack History** keeps the last 500 completed opening actions for each account in this browser. Opening a single pack uses one entry. Opening 100 packs in ten Pack Spree batches uses ten entries. Cards appear once you reach the summary.

Each copy has its own row with your Card Overlay indicators and actions. A **#1** badge appears beside the card name for first copies. Below the name, icons and labels show the rarity and finish. Shiny appears in green and Full Art in gold, just like in the tooltip’s copy selector. Hover a row or use your usual tooltip button to inspect a card.

Open **Pack History** above **Invite Friends** on desktop, from the KosMore icon in **More** on mobile, or from the small button in the lower-right corner during an opening. Both Pack History and its opening button start enabled. You can hide the button separately. Turning off Pack History stops recording and hides the menu item. You can still click the **KosMore** name or icon on a pack summary to view saved openings.

The KosMore label above the summary grid turns green when card badges finish loading. **Show remaining pack count** displays how many ready packs remain below the summary buttons. The summary shows the exact count below 200 and **200+ packs ready** when at least 200 remain. Use the refresh icon beside the count to check again. Inspect a summary card with its tooltip, or press **Enter** on the focused card for Kosmora’s close-up. A pinned tooltip follows the reveal as you advance. Selecting a later summary card overrides automatic first-card focus.

- **Step through packs with the keyboard.** Enable **Hotkeys → Pack Opening** and record the actions you want. **Next Card** tears the ready pack and advances the reveal. On the summary, move to the next, previous, first, or last card, then use **See Card** for its detail page. Other bindings include **Skip Opening**, **Later**, **Share**, **Home**, **Dismiss Found Pack**, and **Next Pack/Back to Packs**.
- **Handle found packs.** Under **Pack Openings**, **Any key dismisses found pack** works with pack hotkeys enabled. Turn it off to use only your dismissal binding. **Auto-dismiss found pack** can dismiss Rogue and Mega pack alerts automatically. The rewards still appear on the summary.
- **Skip the next reveal.** Enable **Auto-skip on next pack** and Kosmora’s reveal hints. After you choose **Next Pack**, KosMore presses Skip once. If Kosmora warns about a special pack, you choose how to continue.

Auto-dismiss and auto-skip start off and work independently of hotkeys. Turning **Pack Openings** off pauses the remaining count, pack shortcuts, automatic focus, auto-skip, found-pack dismissal, and pack price warnings. On the Packs page, the Next Pack shortcut prefers Pack Spree in the header when available. Otherwise it opens the first ready pack.

#### Pack focuses and chases

On **Packs**, the badges below the balance in **Buy Packs** show your active families. Select the KosMore button beside them to review quest goals across all rarities, set your saved pack or chase focuses, or change individual families. Applying a selection updates your active focuses and leaves your saved defaults unchanged.

On **Families**, the KosMore section shows your saved pack families and the families covering your active chase cards. **Applied** marks a matching selection. Choose **Apply Pack Focuses** or **Apply Chase Focuses** to switch. Use the gear beside KosMore to manage both sets in Settings. **Focus Recommendations** previews quest goals across all rarities. On phones, tap the round KosMore icon on the right.

Enable **Warn before buying packs with Fusion focuses** to review any active rarity-specific Fusion selection before buying. **Continue** completes the original purchase. **Back to Packs** or Escape cancels it. Applying pack, chase or all-rarity quest focuses ends the temporary selection.

Open **Settings → Pack Openings → Manage pack focuses and chase cards** for the linked player. These tools work independently of Fusion. Search by family name or ID, or start from a goal across all rarities. Select up to three families. **Save defaults** remembers the set for future use. **Apply now** changes your active focuses without overwriting defaults. **Save & apply** does both.

- **My Quests** looks for missing stars in followed quests. Keep a game tab signed in as the linked player.
- **Quest Volume** looks for quest cards whether or not you follow their quests.
- **Profitable Quests** estimates value from the previous UTC day’s plain sales. An estimate is not a guaranteed sale price.

Enable **Chase tools** to find a card by name or ID, choose a finish and optionally require copy #1. Add cards, reorder them and select **Confirm order**. The checkboxes below Chase tools let you include requested Full Art cards and receive acquisition prompts. Mark collected cards or reactivate them later. Saving the order leaves your pack defaults unchanged.

### Fusion

Turn on **Show Focus recommendations during Fusion** for the linked player. Select **Focus** beside Fuse or Check to preview and apply families for the selected output rarity and quest goal. The Families and Buy Packs controls work independently under Pack Openings.

After a temporary Fusion change, choose **Pack Focuses** on the results banner to restore your saved defaults or, if none were set, your previous focuses. **Chase Focuses** switches to your confirmed active priorities. **Dismiss** keeps the current set. There is no automatic restore. If you leave before deciding, look in **Pack Openings** for recovery controls.

On **Many at once**, open the **Show Them All and Keep Some** review to inspect cards before deciding which to keep. **Settings → Fusion** gives this review its own tooltip button and outside-click dismissal options, both on by default. The first tap outside an unpinned tooltip can dismiss it while preserving your card selection. Pinned card and friend tooltips step aside during review and return afterward.

Each review option has its own **Disable when popped out** checkbox, selected by default. With both selected, hovering a review card updates the pop-out and clicking **Keep** acts on the first click. Clear the checkbox under **Use Overlay Button Instead of Hover** if you prefer to tap a card’s tooltip button during review.

Include **Fusion** under **Card Overlays → Show Price Warning → Warn In** to outline valuable cards in single or mass fusion, including review and results. **Family Impact Overlay** is currently unavailable. Check family tiers in Kosmora when deciding which copies to keep.

### Social

**Save a reminder.** On **Social**, select a friend and choose **KosMore** below **Collection** and **Profile**. On a player’s profile, use the round KosMore button at the bottom left of the header. Add the families they collect, write a private note, and choose **Save**. The two editors share the same reminder for your signed-in account. You can keep notes on a profile even if the player is outside your friend list. Pin the editor to keep it on the page. Switching between pinned and popup modes keeps your draft.

**Find interested friends.** Inspect a card and open its **Trade** tab, or hover, focus, or click the purple friends icon in the tooltip header. Expand a match to see all saved families, highlighted matches, notes, and links to **Social** or **Profile**. A single match expands automatically. The companion popup has its own pin, position, size, opening and dismissal delays, and zoom lock. It shares the card tooltip’s UI Scale. To use the icon, enable **Hover Tooltip**, **Card Overlays → Show interested friends icon on cards**, and **Social → Tooltip**.

**Propose a trade.** The trade form can show the other player’s preferred families, their saved **Notes**, and **Possible Interest**. Possible Interest counts your available matching copies by rarity once Kosmora has loaded the relevant collection results. A copy matching several families counts once. Locked and listed copies are excluded. Choose rarity names or gems, and hover, tap, or pin Notes to keep them visible.

Use **Settings → Social** to toggle all three features together. Under **Reminders → Show In**, add Social or User Profiles and choose whether to keep reminders pinned on each page. **Trade** controls family badges, possible-interest counts, and notes, including the note popup’s dimensions and timing. **Tooltip** controls the companion popup.

### Hotkeys

Choose **Settings → Hotkeys**, select **Navigation**, **Pack Opening**, **Pack History**, or **Hover Tooltip**, then select an action and press the shortcut you want. Changes save automatically. Each tab has its own enable switch. **Enable all hotkeys** pauses or resumes every shortcut group, including albums and views.

- **Navigation** has shortcuts for Home, Collection, Albums, Tomes, Families, Fusion, Gallery, Quests, Atlas, Social, Market, My Auctions, My Activity, Alerts, Talents, Packs, History, Pulsar, Odyssey, and My Profile.
- **Hover Tooltip** has shortcuts for pin/unpin, refresh, close, Settings, Listed For, Sell, Trade, Gift, and each of the four tabs. **Cycle Tabs** wraps around. **Next Tab** and **Previous Tab** stop at the ends. **Escape** closes the tooltip even without a binding.
- **Pack Opening** controls the reveal and summary. Assign **album shortcuts** in **Pinned Albums** and **view shortcuts** in each Collection View’s editor.
- **Pack History** lets you assign shortcuts to show or hide the panel, close it, browse openings, move between cards, inspect a card, and adjust or reset the height. With a card focused, use **Tab** to reach its enabled controls and **Enter** to activate them. Drag the panel’s top edge to resize it. KosMore remembers the height in this browser.

Use letters, numbers, or F1–F12, optionally with Ctrl, Alt, Shift, or Meta. Pack and tooltip bindings also accept arrows, Home, and End. **Escape** cancels recording. **Clear** removes a binding. KosMore checks for conflicts and pauses shortcuts while you type. Some key combinations are reserved by the browser.

### Connected Account

KosMore shares matching lookups across tabs and gives priority to the cards you’re inspecting. Nearby cards can use spare space in a request that’s already going out. When Kosmora limits requests, optional details may take longer to appear.

Open **Settings → Connected Account → Performance diagnostics** to check loading times, request counts and visible price badges across tabs. Refresh the counters for a new reading. The measurements stay local and start over when the extension worker restarts. Resetting them keeps your settings and cached cards.

**Connect Account → Connect** links your player to KosMore Services for card details, market history, public auction snapshots, and your open single-card listings. Public auction prices have a five-minute provider delay. Private listings require the player in the game tab to match the linked account. Confirmed starting prices sync across browsers linked to that player, including at startup and about every five minutes while a game tab is open.

- If the sign-in window fails to open, choose **Copy Link** or copy the **Sign-in link** field into a new tab in the same browser profile. The link expires after ten minutes.
- The default Services address follows extension updates. For a tester invite or self-hosted service, expand the corresponding optional field before connecting. Clear a custom URL to restore the default and connect again at the new address.
- If access is blocked, use **Retry access** after the administrator restores it. Use **Reconnect** for a fresh sign-in. An unavailable tester invite requires a new code.
- **Disconnect** ends the player’s Services sessions and keeps synced listing history. **Erase synced listing history** asks for confirmation and clears that player’s synced prices across linked browsers on their next sync.

### Backup & Restore

Use a backup to move settings, pricing and highlight policies, highlight selections by location, your entire **My Functions** library, Collection Views, hotkeys, pinned albums, Market variant filters (including #1), friend families and notes, and private card notes. The file includes all saved accounts and keeps their notes, views, and album shortcuts associated with the original player. To share one policy or function, use its own export control. [Sharing policies and functions](docs/CUSTOM-PRICING.md#share-or-restore)

1. In **Settings → Backup & Restore**, choose **Export backup** and keep the JSON file somewhere private. It contains readable notes.
2. In the destination browser, save or cancel pending Settings edits, then choose the file and review the import preview. You can do this without a signed-in game tab.
3. Choose **Merge** to keep destination-only notes and accounts. Imported preferences and matching notes generally take precedence. For focuses, Merge keeps local choices and adds new chase targets after your existing priorities. Review any proposed changes to dependent switches before importing. For an account present in both, its imported view list or album shortcut list replaces the corresponding list. Choose **Replace** to restore the supported data to the backup’s contents, including removing entries absent from the file. Confirm, then choose **Import backup**.

**Restoring pricing functions.** Merge keeps local functions and resolves name conflicts for incoming policies. Replace restores the library in the file. For an older backup that omits the library, Merge keeps your current functions and Replace clears them.

Backups include card layouts, pack focus defaults, chase priorities and shortcuts. Pack History records and pending Fusion recovery stay in this browser.

Reconnect the same player to recover synced starting prices. Backups include the pop-out mode and Fusion review preferences. The remembered pop-out sizes and scale stay in the local browser profile. Backups also exclude the Services session, listing history, cached market prices, local Sale Rate observations, and per-tab tooltip state.

## Install or update from source

Use Node.js 22.12 or later and the pnpm version in `package.json`. For 2.0.0 and earlier, export your backup first and build in a separate checkout so the old installation stays available.

1. Check out the source for the version you want. From the repository root, run `pnpm install --frozen-lockfile`, then `pnpm build`.
2. For a first installation or an older-ID migration, select the generated `dist` folder in **Load unpacked**. For an update from 2.0.1 or later, select **Reload** after rebuilding. If the browser loads KosMore from another folder, copy the contents of `dist` there before reloading.
3. Refresh Kosmora tabs and reopen Settings. The version displayed in Settings comes from `dist/manifest.json` when loading from this checkout.

The integration guide describes where card, market, and account data come from and how KosMore uses them. [Extension integrations on GitHub](https://github.com/SYKRyan/kosmore/blob/main/docs/INTEGRATION.md)

### Development and testing

The [architecture guide](docs/ARCHITECTURE.md) covers observation, cache ownership, verification and the development commands. See the [behavior inventory](docs/BEHAVIOR-INVENTORY.md), [native request inventory](native-requests-todo.md) and [2.5.1 audit](docs/AUDIT-2.5.1.md) for test coverage, request budgets and known limits.

### Packaging the example pricing policy

The build defaults to `first-use`. It adds **Example Policy** only when the installation has no policies and no recorded policy history. Deleting the last policy leaves the list empty. An older installation with an empty list and no history marker counts as first use.

To build a test package that adds the example whenever it is missing, set `$env:KOSMORE_EXAMPLE_POLICY_MODE = "always"` in PowerShell before running `pnpm build` or `pnpm package`. Set the variable back to `"first-use"` for the standard behavior.
