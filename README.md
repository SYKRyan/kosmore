# KosMore

A browser extension that adds card insights, shortcuts, and private reminders to Kosmora.

## Install & update

This guide covers KosMore 2.x and its Connected Account setup. KosMore requires Chromium 120 or later. On the release you want, open **Assets** and download `KosMore-<version>.zip`. If you received a test ZIP directly, use that file. Each packaged release includes a README for its version. [KosMore releases](https://github.com/SYKRyan/kosmore/releases)

**Already installed?** Check your current KosMore version on the browser’s Extensions page before changing any files. For **2.0.0 or earlier**, start with [Move an older installation](#move-an-older-installation). For **2.0.1 or later**, follow [Update in place](#update-in-place).

### First installation

1. Extract the ZIP into a folder you can keep, such as `Documents\KosMore`. Find the folder with `manifest.json` directly inside it.
2. Open the Extensions page in the browser profile you use for Kosmora. Enter `chrome://extensions` in Chrome, `edge://extensions` in Edge, or `vivaldi://extensions` in Vivaldi.
3. Enable **Developer mode**, select **Load unpacked**, and choose the folder containing `manifest.json`. Check that the version on the KosMore entry matches the ZIP. The browser loads the extension from this folder, so keep it in place.
4. Sign in to Kosmora in the same browser profile. Refresh any open Kosmora tabs. Open the browser’s **Extensions** menu and select **KosMore** to open Settings.
5. Select **Connect Account**, then **Connect**. Allow access if prompted and approve KosMore in the Kosmora sign-in window. The default connection uses the preconfigured address. Open an optional field only if you received a tester invite code or use a custom Services host.
6. Return to Settings. **Linked to** followed by your player handle confirms the connection. If the sign-in window won’t open, choose **Copy Link** and paste the sign-in link into a new tab in the same browser profile.

**Vivaldi for Android:** Extract the ZIP with your Files app and enable **Desktop Site** in Vivaldi. Open **Extensions → Manage Extensions**, enable **Developer Mode**, tap **Load unpacked**, then **Select Folder** on the folder containing `manifest.json`. Continue with account setup in step 4. [Vivaldi’s Android guide](https://help.vivaldi.com/android/android-tools/extensions-on-android/)

### Update in place

Use these steps for an unpacked installation of **2.0.1 or later**. You can skip intermediate versions.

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

### Install or update from source

Use Node.js 22.12 or later and the pnpm version in `package.json`. For 2.0.0 and earlier, export your backup first and build in a separate checkout so the old installation stays available.

1. Check out the source for the version you want. From the repository root, run `pnpm install --frozen-lockfile`, then `pnpm build`.
2. For a first installation or an older-ID migration, select the generated `dist` folder in **Load unpacked**. For an update from 2.0.1 or later, select **Reload** after rebuilding. If the browser loads KosMore from another folder, copy the contents of `dist` there before reloading.
3. Refresh Kosmora tabs and reopen Settings. The version displayed in Settings comes from `dist/manifest.json` when loading from this checkout.

## Features at a glance

Connect your Kosmora account in **Settings → Connected Account** to load shared card prices, sales history, and auction snapshots from KosMore Services. Public auction prices have a five-minute provider delay. Linking the same player in another browser also brings over confirmed listing prices. Settings, notes, and pinned shortcuts move through **Backup & restore**.

- **Card tooltips:** view market analytics, your listing history, matching friends, and private notes while browsing, including pack reveals, trade pickers, and Market Activity.
- **Mobile-friendly controls:** open tooltips with a Kosmora overlay button, optionally center them at full size, and dismiss them without activating the control underneath.
- **Pinned albums:** add owned copies to your favourite albums or remove cards from them through ordered tooltip shortcuts.
  The tooltip automatically selects your only known copy, including a locked or listed copy. With multiple copies, it shows them newest acquired first. Add defaults to the newest available copy on a general card. On a specific pack or viewer card, it selects the exact copy or opens the picker if it cannot find a match. Expand the selected row to see each copy’s ID, finish, and availability or choose another copy.
- **Customizable statistics:** choose and reorder price, auction, sales, and local sale-rate boxes.
- **Card overlays:** spot active auctions, recent sales, your listed cards, quest cards, and matches for friends' saved family preferences.
- **Friend tooltip:** expand matching friends' saved families and notes in a separate popup with Social and Profile links.
- **Social and profile reminders:** keep private family preferences and notes for players, with an optional pinned profile editor.
- **Trade reminders:** see preferred families, saved notes, and a rarity breakdown of your available matching cards while proposing a trade.
- **Sales Overlay:** compare market and listing prices, fill starting prices from presets or discounts, and flag prices below your rarity minimums.
- **Hotkeys:** assign shortcuts for 20 Kosmora destinations and for controls in the card tooltip.
- **Pack opening hotkeys:** open packs, inspect cards, and use summary actions with configurable shortcuts.
- **Backup & restore:** export and import settings, album shortcuts, family preferences, and private notes across browsers or computers.
- **Account-aware data:** keep album shortcuts and private reminders associated with the correct Kosmora account.

## Feature groups

Each feature group's top-right switch **saves and applies immediately**. For options with a **Save** and **Cancel** bar, choose **Save** to apply your edits. Turning a group off preserves its saved preferences.

Card overlays, Sales Overlay, profile reminders, trade reminders, and navigation hotkeys can work with card hover tooltips turned off. Features displayed inside the card tooltip need that tooltip enabled.

**Disable in Pulsar**, available separately under Hover tooltip and Card overlays, applies to Constellation, Aion, Photon, Horizon, Umbra, Parallax, Nadir, and Kepler. Vortex and the Pulsar hub keep their normal settings.

**Disable in Vortex** sits directly below each Pulsar control in Hover Tooltip and Card Overlays. Each option independently hides its feature throughout Vortex, including subpages, while preserving the main enabled switch. Both default to off. The hover option also hides tooltip open buttons; the overlay option also hides tooltip header indicators.

### Connected account

1. Choose **Connect** to use the default Services host. If you use a self-hosted service or received a tester invite code, expand the corresponding optional field before connecting.
2. Allow access to the Services host when prompted and approve KosMore in the Kosmora sign-in window.
3. If the browser cannot open that window, choose **Copy Link** and paste the link into a new tab in the same browser profile. This also works as the first sign-in option. If the clipboard is unavailable, copy the **Sign-in link** field manually. The link expires after ten minutes.
4. Return to Settings and check the linked handle at the top of **Connected Account**. Private open listings load on demand when the signed-in game account matches. The provider covers open single-card listings and omits lots and face-down listings.

The default URL follows extension updates. A custom URL stays in effect until you change it. To restore the default, clear the URL field and leave it. If the service address changes, choose **Connect** to link your account at the new address.

If Settings reports that access is blocked, ask the administrator to restore access and select **Retry access**. Use **Reconnect** for a new sign-in when needed. If an invite is reported as unavailable, request a new one.

**Disconnect** ends the player's Services sessions and retains synced listing history. **Erase synced listing history** asks for confirmation and clears that player's synced prices across linked browsers on their next sync.

To configure pinned albums, keep a Kosmora tab signed in as the linked player. **Pinned Albums** finds that tab automatically when you return to Settings.

Features on Kosmora pages use the account signed in on that page. Pinned shortcuts, friend reminders, and card notes retain their account associations, including when transferred in a backup. Market finish filters are shared across accounts in this browser.

### Hover tooltip

**UI Scale** adjusts the tooltip content, dimensions, and resize limits together. It starts at 100%. **Lock to browser zoom** keeps the tooltip at your chosen visual size as you zoom each game tab. You can edit the base percentage while locked. For example, a 75% base at 300% browser zoom uses a 25% effective scale.

Hover a supported card, or press its overlay button when enabled, to open KosMore's card popup. It includes rarity, finish, family links, market indicators, album shortcuts, stat boxes, and four icon tabs. The last selected tab is remembered for the next tooltip in that browser tab.

- The **Market** tab shows a price chart and summaries for Standard, Shiny, and Full art. Daily sale prices show the sale count, minimum, median, and maximum for each selected finish, grouped by UTC day from newest to oldest. The header shows **Last Sale** or **Median**, according to your Card Overlays price choice, and **Listed For** when data exists. A gold **#1** inside a Last Sale control identifies a sale of the number one copy. Select a chart point or a daily row to highlight its counterpart. Point details show the average when it can be calculated from cached prices. Listed For opens the card’s Market search.
- **My listing history:** My listing history combines saved starting prices with open single-card listings. Lots and face-down listings are omitted by Services. Refresh shows the available cached data.
- **Trade (friends):** current friends whose saved family preferences match the card. Expand a friend to see all saved families, highlighted matches, private notes, and **Social**/**Profile** links. One friend expands at a time; a single match opens automatically. This uses the same content and behavior as the companion friend tooltip.
- **Notes:** private notes for the card, shared across its copies and finishes within your account. Save or cancel edits here; these notes are stored in the extension.

Click a family badge to view that family in your collection. The footer's **Sell**, **Trade**, and **Gift** buttons open the corresponding Kosmora flow for an eligible owned copy. Complete the action in Kosmora.

Each Kosmora tab remembers whether its card tooltip is pinned and where you placed it. Drag the header to move it. **Unpin popup**, **Close**, or Escape returns that tab to opening the tooltip beside cards. New tabs inherit the pin and position from the Kosmora tab you last used, and that default survives a browser restart. A pinned tooltip shows **No Card Selected** after navigation until you inspect a card.

Configurable options:

- **Hover delay:** 100–2,000 ms before opening; default 300 ms.
- **Dismiss delay:** 0–30,000 ms after leaving both the card and tooltip; default 200 ms. Pinned tooltips stay open.
- **Tooltip width and height:** defaults 440 × 900 px, limited to the available screen space.
- **Close Unpinned Tooltips When Added to Album:** close after a successful album addition.
- **Also Close Pinned Tooltips:** a subsetting that extends the same close behavior to pinned tooltips.

The **Mobile Friendly** subgroup below tooltip height contains three options, all off by default:

- **Use Overlay Button Instead of Hover:** press the round Kosmora logo near a card's bottom-left corner. Hover and link focus stay disabled while its button is showing, and press-opened tooltips stay open until dismissed. On Sell Many, the button anchors to the listing box; on Market Activity, it anchors to Your Turn, bids, sale boxes, and journal rows, including Day by Day. Buttons scroll with their controls and leave native actions available.
- **Outside Click Closes Tooltip Only:** an outside click/tap closes an unpinned tooltip without opening or selecting the card underneath. The next click works normally. Pinned tooltips retain their normal behavior.
- **Full Screen & Centered on Open:** fill the visible viewport with a 24-pixel margin for outside-click closing. Saved size and position return when this option is turned off; dragging and resizing are unavailable in this mode.

### Pinned albums

Choose the albums that appear as shortcuts in the card tooltip. Keep a Kosmora tab open and signed in as the player shown under **Connected Account**.

- Search **Your albums**, then pin or unpin entries.
- Reorder **Pinned shortcuts** with the move controls; the tooltip follows this order and displays three compact shortcuts per row, aligned with the stat boxes. Long album names use ellipses.
- Record or clear an album hotkey in its **Pinned shortcuts** row. With a card tooltip open, press the saved hotkey to use the album button for the selected copy. Save the group to store the pins, order, and hotkeys for that account.
- Click an album shortcut to add the selected copy. Viewing one of your albums confirms membership for its cards, so the matching shortcut shows **Already added** and a remove button. Other tabs can use that confirmation for five minutes.
- Album shortcuts support capacity upgrades from the Astra Shop. If Kosmora rejects an add with a 409 conflict, the tooltip displays “This album may be full (409).” in red.

Album actions use your signed-in Kosmora account. Unpinning a shortcut only removes the shortcut from KosMore.

### Tooltip stat boxes

Show, hide, and reorder individual statistics above the tooltip tabs. Settings include a preview with example values.

- **Min Price:** lowest completed-sale price for the selected finishes.
- **Median Price:** median completed-sale price for the selected finishes.
- **Max Price:** highest completed-sale price for the selected finishes.
- **Sales · 30 days:** completed-sale count across the selected finishes.
- **Active Auctions:** open, unexpired listings matching the displayed card and finish.
- **Sale Rate · 30 days:** estimated share sold for the selected finishes, followed by the number of listings in the estimate.

Price calculations use the sales summary for each finish from Services. New stat boxes are enabled automatically without resetting your existing choices or ordering.

Sale Rate uses locally cached sales, daily history, and auctions, including stale snapshots. It divides sales by sales plus known unsold and still-open listings. Overlapping sources are counted once where identifiable. A dash means there is no sample. The Market tab shows the estimate per finish. Enabling the box makes no additional requests.

Sale observations stay in this browser, are limited to 20,000 listings with 35-day retention, and are excluded from backups. Only listings ending within the last 30 days contribute to the displayed rate.

### Card overlays

Add indicators to visible cards and tooltip headers. Each indicator can be configured independently:

- **Active auctions** shows the lowest observed auction price for the displayed finish. When you hold the lowest price, the card, tooltip, and sell button use the lowest competing listing available. If yours is the only listing, they use your price. With **Show bid counts** enabled, the numbered badge shows the bids on the displayed auction. Counts above nine appear as **9+**. Hover for the exact count. The card badge opens the Market search.
- **For Sale** appears only when you have a listing for the displayed finish. Confirming a listing or relist immediately compares its starting price with the cached market price. Changes and cancellations update the label across tabs for the same account. **Highlight my lowest listings** pulses the border green when you are lowest or tied. Once one of your listings for that finish receives a bid, the label turns steady green. With **Show bid counts** enabled, a numbered badge before **For Sale** shows the highest bid count on any one of your matching listings. **Warn when my listing is undercut** pulses the border red when another auction is cheaper and none of yours has a confirmed bid. Both highlights respect reduced motion.
- **Sale history:** a gavel for final sale prices in the last 30 days, with an optional last sale price for this finish.
- **Interested friends:** a purple friend indicator when the card's families match preferences you saved for current friends.

Click **For Sale** to open your active auction with the most bids for that card and finish. Ties favor the auction ending soonest. The **lowest listed price** badge turns green when yours is the only active auction for that finish.
- **Quest:** a gold Quest badge when the card belongs to any quest, whether you follow it or not.
  The price switches are subsettings of their respective indicators. Friend indicators on cards are passive; use the indicator inside the card tooltip to open the companion friend popup.

Compact Market Activity and journal thumbnails omit price/signal overlays. They still support the tooltip overlay button when enabled.

**Show Price Warning** outlines a card in red when the selected Last Sale or Median price for its finish exceeds that location’s threshold. Collection, Albums, Pack Openings, and Fusion each have their own switch and threshold, initially 200 Kosmo. On a new install, only Fusion warnings are enabled. Pack warnings apply to summary cards.

On Collection, KosMore loads details for visible badges and warnings after the cards appear. Scrolling can warm one more screen of cards that Kosmora has already loaded. With only hover tooltips enabled, details load when you hover or focus a card.

### Pack Openings

The **Pack Openings** switch starts on. Turn it off to pause pack price warnings, the remaining-pack count, pack shortcuts, automatic card focus, auto-skip, and found-pack dismissal in open game tabs. Turn it back on to use your saved settings and bindings again.

Find the shortcuts under **Hotkeys → Pack Opening** and the automation and display options under **Pack Openings**. Pack hotkeys start off and bindings start empty. You can also record arrows, Home, and End. Use **Save** at the bottom of Hotkeys to apply changes across all three tabs.

Kosmora handles Pack Spree natively. Older backups that include the former KosMore Pack Spree button or shortcut still import normally.

**Show remaining pack count** starts on and shows the number of ready packs below the summary buttons. Click the refresh icon beside the count to check again.

- **Next Card** tears the ready pack and steps through the reveal. A pinned tooltip follows each card as you advance. On the summary, use **Next Card**, **Previous Card**, **Focus First Card**, or **Focus Last Card** to inspect the grid with the tooltip. The selected card keeps focus while summary badges finish loading.
- **See Card** opens the focused card’s detail page. Press **Enter** on a focused summary card to use Kosmora’s close-up viewer.
- Hovering or focusing a later summary card, or using a card-navigation hotkey, cancels pending first-card autofocus for that opening.
- **Dismiss Found Pack**, **Skip Opening**, **Later**, **Share**, and **Home** activate the corresponding controls when Kosmora offers them. **Next Pack/Back to Packs** opens the next pack or returns to Packs when the summary offers that link.
- **Any key dismisses found pack** starts on under **Pack Openings** and requires pack opening hotkeys. Turn it off to use the **Dismiss Found Pack** keybind instead. Auto-dismiss and auto-skip work even with all hotkeys off.
- **Auto-dismiss found pack** starts off. Turn it on to dismiss the full-screen Rogue and Mega pack alerts automatically. The found packs still appear on the summary.
- **Auto-skip on next pack** starts off. After you activate **Next Pack** by mouse or hotkey, it presses **Skip** once when the next pack appears. Kosmora’s reveal hints must be enabled so it can warn you about special packs.

### Sales Overlay

Show price helpers beneath the starting-price field on both the single sell screen and **Sell Several Cards**.

- **Show Last Sale price:** display the latest completed-sale price for this finish in Kosmora's 30-day history.
- **Show Median price:** display the median completed-sale price for this finish over the last 30 days. This option starts off.
- **Show Lowest Listed price:** display the lowest observed auction price for this finish, using the highest bid or the starting price when there are no bids.
- **Show My Last Listing price:** display your newest confirmed original starting price for the card, across finishes, labeled **My Last Listing:**. This uses your listing history rather than a winning bid or final sale price.
- **Set price when clicked:** each price has its own subsetting to fill that card's starting-price field when clicked.
- **Price adjustment:** add or subtract a fixed amount of Kosmo from the clicked price. For example, `-1` prices one Kosmo lower. The default is `0`, and adjustments support up to six decimal places.
- **Show Discount button** lets you set a flat Kosmo amount or a percentage and choose how many consecutive unsold listings qualify. When saved history confirms that streak for the selected copy, **Discount** offers a lower starting price based on that copy’s most recent unsold listing. Refresh listing history if the relevant auctions are missing.
- **Show Custom Quick Prices** lets you add, reorder, or remove presets in settings. Click a preset on either sell screen to fill that card’s starting price.
- **Use Custom Rarity Minimums:** set your own minimum for each rarity at or above Kosmora’s minimum. KosMore warns beside the affected price and near the submit button. You can still submit a price that meets Kosmora’s minimum.

Discount, Quick Prices, and Custom Rarity Minimums are off by default. Price buttons fill only that card’s starting price and respect Kosmora’s minimum for its rarity. Review and submit listings using Kosmora’s usual sale controls.

My Last Listing uses submission time to select the latest confirmed starting price across finishes. Its local Sell badge also works offline after account verification. Use **Verify account** if the Sell page has yet to identify the signed-in player. Confirmed prices sync on connection, at browser startup, and about every five minutes while a Kosmora tab is open.

### Fusion

Under **Fusion → Show Them All and Keep Some**, choose how tooltips open and close during the **Many at once** card review. **Use Overlay Button Instead of Hover** and **Outside Click Closes Tooltip Only** both start on for this review. To change the red outline on valuable fusion cards, use **Card Overlays → Show Price Warning → Show in Fusion**.

Family Impact is disabled in this build. Check family tiers in Kosmora when choosing copies to fuse, trade, stake, or sell.

### Social

The Social switch turns reminders, trade reminders, and the friend tooltip on or off together. The **Reminders**, **Trade**, and **Tooltip** tabs keep their individual switches and preferences.

#### Reminders

On **Social**, select a friend and open **✦ KosMore** below the **Collection** and **Profile** links and above **Between You**. The launcher occupies the same location as the pinned editor. Pin the popup to keep the editor inline; unpin to return to a popup. Pinning and unpinning preserve unsaved edits.

In **Settings → Social → Reminders**, the master switch hides reminders on both pages and keeps your preferences. **Show on social page** and **Show on profile page** control where the editor appears. Each has its own pin switch. Both pages show reminders by default, with pinning off. They share private family preferences and notes for the selected player and signed-in account.

#### Profile reminders

On a player's profile, open **✦ KosMore** below the header and above Albums to edit their private family preferences and notes. The launcher occupies the pinned editor's location. This is the same reminder data used on Social, in friend matches, and during trades. The player does not have to be in your current friend list to have a profile reminder.

- Search for and add preferred card families, remove family tokens, and write private notes.
- Use **Save** to store edits or **Cancel** to restore the saved values.
- Pin the editor below the profile header and above Albums. Families appear on the left and notes on the right, stacking on narrow screens.
- While pinned, the standalone control is hidden. Unpin from the widget to return to the popup. Moving between popup and widget preserves unsaved edits.
- Use **Keep reminders pinned on profiles** in settings to control the persistent pinned display.

Preferences are private to your extension installation and account; saving them does not update the player's Kosmora profile or send them a message.

#### Trade

When proposing a trade, KosMore shows the selected player's saved family preferences. **Possible Interest** can show a breakdown by rarity once the game has loaded complete, sendable collection results for the matching families.

- On **Their card**, family badges sit below the “Only the cards…” text, above the breakdown and search bar.
- On **Your card**, the families and breakdown sit below the trade rule and above the search bar.
- On other trade steps, the family badges appear below the step numbers.
- A filled **Notes** badge appears after the family badges when saved notes exist, with a small disclosure icon when unpinned. Tap, hover, or focus to read them; pin them as a read-only **Notes** block below the badges and above Possible Interest. Unpin from the notes header.
- Counts include only your **available** matching copies, excluding locked copies and copies currently for sale. Standard, Shiny, and Full art copies are included, and each copy counts once even when families overlap.
- Results are grouped by rarity: Common, Uncommon, Rare, Epic, Legendary, and Mythic. Zero-count rarities and an empty breakdown are hidden. Filtering their cards does not change your counts.
- A spinner beside **Possible Interest** indicates calculation is in progress. Space is reserved for the counts to keep the search controls from shifting as results arrive.

Settings control **preferred family badges**, **possible interest counts**, and **saved notes** separately. **Use rarity symbols** selects Kosmora's rarity gems instead of names. Notes have their own pin setting, hover/dismiss delays, and tooltip width/height controls. Save family preferences and notes on Social or the player's profile.

#### Tooltip

Hover, focus, or click the purple friend indicator in the card tooltip header to see matching friends. This companion popup has its own pin, drag, resize, and timing controls.

- Click a friend to expand all their saved families and private notes. Matching families are highlighted.
- One friend expands at a time; a single matching friend expands automatically.
- Use **Social** or **Profile** to open that player's page. Edit their reminders there; the companion shows saved information.
- Pin the companion independently of the card tooltip. A pinned companion restores an empty view after page navigation until another card is selected.

In **Social → Tooltip**, width and height are measured at **100% UI Scale** and default to **320 × 560 px**. Set **UI Scale** in **Hover Tooltip** to scale both tooltips together. The Social Tooltip has its own **Lock to browser zoom** switch to keep its visual size as you zoom a game tab. The defaults are **100%** with the lock off. Dragging and resizing save the position and base dimensions automatically.

The friend tooltip's hover and dismiss delays default to **300 ms** and **200 ms**. To open this popup, enable card hover tooltips, Card overlays, the interested-friends indicator, and Friend tooltip.

### Hotkeys

Choose the Navigation, Pack Opening, or Hover Tooltip tab to edit its shortcuts. Each tab has its own enable switch. The shared **Save** and **Cancel** buttons apply to edits in all three tabs.

Under **Hotkeys → Navigation**, assign shortcuts for **Home**, **Collection**, **Albums**, **Tomes**, **Families**, **Fusion**, **Gallery**, **Quests**, **Atlas**, **Social**, **Market**, **My Auctions**, **My Activity**, **Alerts**, **Talents**, **Packs**, **History**, **Pulsar**, **Odyssey**, and **My Profile**.

Click a shortcut control and press a letter, number, or F1–F12, optionally with Ctrl, Alt, Shift, or Meta. Escape cancels recording and **Clear** removes a binding. Use **Save** at the bottom of Hotkeys to apply changes across all three tabs. KosMore checks for duplicate bindings across its shortcut groups.

Shortcuts work on Kosmora pages and pause while typing in fields or editors. Browser-reserved shortcuts may not reach KosMore. **Enable all hotkeys** controls every KosMore shortcut group, including pinned albums, and preserves saved bindings.

Under **Hotkeys → Hover Tooltip**, assign shortcuts to pin, refresh, or close the open tooltip, open Settings or the Market listing search, use Sell, Trade, or Gift, or switch tabs. You can also bind arrows, Home, and End. **Cycle Tabs** wraps from Notes to Market. **Next Tab** and **Previous Tab** stop at the ends. Escape also closes the tooltip.

### Backup & restore

Move your saved KosMore data to another browser or computer through a JSON file.

1. In the source browser, open **Backup & restore → Export backup** and save the file.
2. In the destination browser, open KosMore settings and choose that file in **Backup & restore**.
3. Review the import preview, select **Merge** or **Replace**, then click **Import backup**.

Backups include saved feature preferences, ordered pinned album shortcuts, market finish filters, friend families and notes, and card notes for all saved accounts. Account associations are preserved; sign into the original Kosmora account to use its restored notes and shortcuts. Exporting and importing do not require a signed-in game tab.

- **Merge:** retain destination-only entries and use backup values for matching settings and notes.
- **Replace:** remove existing supported entries absent from the backup. This requires confirmation; export the destination's data first if you want to keep a copy.

Save or cancel unsaved settings edits before importing. Backups exclude the Services connection, confirmed listing history, cached market data, Sale Rate observations, the card tooltip pin, and per-tab tooltip state. Reconnect the same player to recover previously synced starting prices. Backup files contain readable private notes, so store them somewhere you trust.
