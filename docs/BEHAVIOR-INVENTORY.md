# KosMore behavior inventory

This inventory describes 2.7.2. Settings names are the stored keys. Defaults below are the base values before migrations, sample policies and Collection View overrides. The suite uses synthetic players.

## Features and account boundaries

| Surface | User behavior and scope | Browser coverage |
| --- | --- | --- |
| Market price checks | Cached amounts stay visible during checks. Failed or deferred checks show a clock. Successful checks restore eligible actions even when prices are unchanged. | price-validation |
| Market Reports | Browse saved UTC sales reports by date and finish. Both archive and full reports include market trends and quest rankings. Full reports also include individual cards, families and rarities. Downloads and cache clearing apply to the linked Services player and endpoint. | market-reports |
| Ownership | Collection stacks track each finish independently. Confirmed opening, sale and transfer results apply once per identified event for the verified player. | collection-ownership, reliability |
| Shared requests | Matching display reads can share results across tabs. Optional lookups pause on rate limits. Connected Account shows local performance counters. | reliability, collection-loading, price-validation |
| Card tooltip | Hover, focus, button, delay, close, pin, move, resize, zoom, pop out, filter, charts, links and tabs. The window mirrors its source tab. | tooltip-layout, tooltip-markets, tooltip-interaction, tooltip-window |
| Market comparisons | Standard, Shiny, Full art and #1 have independent filters, summary rows, chart points and daily prices. A gold #1 beside the name follows an identified first copy. Header prices stay tied to the selected copy. | listing-capture, tooltip-markets, market-latency |
| Owned copies | Select the viewed or newest available copy. Keep a manual choice. Sell, Gift and Trade open the game workflow after revalidation. | tooltip-markets, tooltip-shortcuts, album-requests |
| Pinned albums | Choose and order per account. Add, remove or cancel, then reconcile observed changes across tabs. | album-requests, extension, tooltip-shortcuts |
| Card overlays | Sales and listings matched by finish and original #1 status, bids, player sale status, quests, friends, price warnings and custom highlights. Exclusions include profiles, Full Art, Tomes, Pulsar and Vortex. | card-indicators, for-sale, extension, policy-cache |
| Collection and albums | Save, edit, reorder, pin and switch player views with optional tooltip, overlay and highlight overrides. Median sorting requires Expert Eye. | collection-views, collection-loading |
| Packs | Reveal, recap, navigation, account inventory, remaining counts, opening shortcuts, found-pack dialogs, summary progress and cooldown. | pack-navigation, pack-status, pack-latency, recap-latency |
| Market and sales | Auction and activity links, local outcomes, one or multiple sale rows, discounts, minimums, Quick Prices, Every Card, rules and tester. Confirmed personal listing history is account-specific. | sales-pricing, batch-pricing, listing-capture, listing-history, tooltip-history, discounts, market-badges |
| Social and Trades | Current friends, reminders, saved families, notes, possible interest from complete picker pages, trade steps and action links. Private records use a verified game identity. | social-reminders, friend-tooltip, trade-interest |
| Fusion | Preview, review, results, copy observations and highlights. Family Impact is unavailable across all surfaces. Its saved preferences remain intact. | fusion-prepaint, fusion-impact, policy-cache |
| Badge layout and actions | Preview the linked handle or Shux, arrange badges by corner, choose steady green and red independently, inspect quests and bids, and manage verified listings with optional cancellation or relisting. | search-focus, services-cache, sale-family |
| Pack History | Review up to 500 completed actions per player, inspect each copy’s rarity, finish and #1 badge, resize and navigate with shortcuts. On mobile, opening history dismisses More. | pack-history |
| Focuses | Plan across all rarities in Pack Openings, Families and Buy Packs or by output rarity in Fusion. Apply saved sets, confirm chase order and optionally review temporary Fusion focuses before buying. | focus-trigger, search-focus |
| Settings | Search, autosave, location lists, navigation and shortcuts, linked Services permissions, disconnect, retry, history erasure, backup and restore, release checking. | settings-autosave, settings-panels, services-cache, copy-link, backup |

## Shortcut actions and navigation

Every action is configurable. Escape also closes a tooltip. Dynamic shortcuts for saved views and pinned albums depend on account configuration.

| Group | Action | Label | Route |
| --- | --- | --- | --- |
| Navigation | home | Home | /home |
| Navigation | collection | Collection | /collection |
| Navigation | albums | Albums | /albums |
| Navigation | tomes | Tomes | /tomes |
| Navigation | families | Families | /families |
| Navigation | fusion | Fusion | /fusion |
| Navigation | gallery | Gallery | /gallery |
| Navigation | quests | Quests | /quests |
| Navigation | atlas | Atlas | /atlas |
| Navigation | social | Social | /social |
| Navigation | marketBuy | Market | /market |
| Navigation | marketAuctions | My Auctions | /market?tab=overview&view=auctions |
| Navigation | marketActivity | My Activity | /market?tab=overview&view=mine |
| Navigation | marketAlerts | Alerts | /market#kosmore-alerts |
| Navigation | talents | Talents | /talents |
| Navigation | packs | Packs | /packs |
| Navigation | history | History | /history |
| Navigation | pulsar | Pulsar | /games |
| Navigation | odyssey | Odyssey | /odyssey |
| Navigation | profile | My Profile | /u/{verified handle} |
| Packs | focusFirstCard | Focus First Card | Current surface |
| Packs | focusLastCard | Focus Last Card | Current surface |
| Packs | nextCard | Next Card | Current surface |
| Packs | previousCard | Previous Card | Current surface |
| Packs | skipOpening | Skip Opening | Current surface |
| Packs | later | Later | Current surface |
| Packs | nextPack | Next Pack/Back to Packs | Current surface |
| Packs | dismissFoundPack | Dismiss Found Pack | Current surface |
| Packs | seeCard | See Card | Current surface |
| Packs | share | Share | Current surface |
| Packs | home | Home | Current surface |
| Pack History | toggle | Show/Hide Pack History | Across Kosmora |
| Pack History | closeHistory | Close Pack History | History panel |
| Pack History | newer | Newer Opening | History panel |
| Pack History | older | Older Opening | History panel |
| Pack History | newest | Newest Opening | History panel |
| Pack History | oldest | Oldest Opening | History panel |
| Pack History | firstCard | Focus First Card | History panel |
| Pack History | lastCard | Focus Last Card | History panel |
| Pack History | previousCard | Previous Card | History panel |
| Pack History | nextCard | Next Card | History panel |
| Pack History | inspect | Show Card Tooltip | History panel |
| Pack History | taller | Increase Height | History panel |
| Pack History | shorter | Decrease Height | History panel |
| Pack History | resetHeight | Reset Height | History panel |
| Tooltip | close | Close Tooltip | Current surface |
| Tooltip | pin | Pin/Unpin | Current surface |
| Tooltip | refresh | Refresh | Current surface |
| Tooltip | sell | Sell | Current surface |
| Tooltip | gift | Gift | Current surface |
| Tooltip | trade | Trade | Current surface |
| Tooltip | settings | Settings | Current surface |
| Tooltip | listedFor | Listed For | Current surface |
| Tooltip | marketTab | Market Tab | Current surface |
| Tooltip | historyTab | My Listing History Tab | Current surface |
| Tooltip | tradeTab | Trade Tab | Current surface |
| Tooltip | notesTab | Notes Tab | Current surface |
| Tooltip | cycleTabs | Cycle Tabs | Current surface |
| Tooltip | previousTab | Previous Tab | Current surface |
| Tooltip | nextTab | Next Tab | Current surface |

## Stat boxes

The current catalog contains minPrice, medianPrice, maxPrice, salesCount, activeAuctions, saleRate. Active Auctions uses the inspected market. The other five boxes follow the Market checkboxes. Multiple aggregate medians cannot be combined into one exact median.

The separate `kosmore.marketFinishes` preference stores an ordered subset of `plain`, `veil`, `fullart` and `numberOne`. All four start selected on a fresh profile. Saved subsets, including an empty selection, survive upgrades and backups.

## Stored settings

Optional overlayLayout, overlayClickMode, allowOverlayCancel and allowOverlayCancelAndRelist fields describe custom card behavior. The per-player focusAccounts map stores goals, defaults, chase lists and preferences when configured. Active recovery and opening records are stored separately.

| Key | Base value |
| --- | --- |
| schemaVersion | 1 |
| enabled | true |
| disableHoverTooltipInPulsar | false |
| disableHoverTooltipInVortex | false |
| disableHoverTooltipOnFullArts | false |
| disableHoverTooltipOnUserProfiles | false |
| disableHoverTooltipInTomes | false |
| useOverlayButtonInsteadOfHover | false |
| tooltipTakesFocus | false |
| outsideClickClosesTooltipOnly | false |
| fullScreenCenteredOnOpen | false |
| tooltipUiScale | 100 |
| lockTooltipToBrowserZoom | false |
| enablePopOuts | true |
| popOutMode | "window" |
| socialEnabled | true |
| socialRemindersMasterEnabled | true |
| profileRemindersEnabled | true |
| profileRemindersPinned | false |
| socialRemindersEnabled | true |
| socialRemindersPinned | false |
| tradeRemindersEnabled | true |
| showTradeFamilyBadges | true |
| showTradePossibleInterest | true |
| tradeRaritySymbols | true |
| showTradeNotes | true |
| tradeNotesPinned | false |
| tradeNotesHoverDelayMs | 300 |
| tradeNotesDismissDelayMs | 200 |
| tradeNotesWidth | 320 |
| tradeNotesHeight | 240 |
| friendTooltipEnabled | true |
| friendHoverDelayMs | 300 |
| friendDismissDelayMs | 200 |
| friendTooltipWidth | 320 |
| lockFriendTooltipToBrowserZoom | false |
| friendTooltipHeight | 560 |
| friendTooltipPosition | null |
| hotkeysEnabled | true |
| navigationHotkeysEnabled | true |
| hoverTooltipHotkeysEnabled | true |
| packOpeningsEnabled | true |
| packHistoryEnabled | true |
| reportsEnabled | true |
| reports | [Report defaults](../src/shared/market-reports.ts) · 30 days, first-use downloads, Plain finish, all panels visible, five rows per ranking, five sales per day for rising prices. Filter and sort memory are off. |
| packHistoryHotkeysEnabled | true |
| packHistoryHeight | 0 |
| showPackHistoryButton | true |
| packOpeningHotkeysEnabled | false |
| anyKeyDismissesFoundPack | true |
| autoSkipOpening | false |
| autoDismissFoundPack | false |
| showRemainingPackCount | true |
| showCustomHighlights | false |
| packShowHighlights | false |
| packHistoryShowHighlights | false |
| marketShowHighlights | false |
| collectionShowHighlights | false |
| albumsShowHighlights | false |
| fusionPreviewShowHighlights | false |
| fusionResultsShowHighlights | false |
| packHighlightPolicy | "" |
| packHistoryHighlightPolicy | "" |
| marketHighlightPolicy | "" |
| collectionHighlightPolicy | "" |
| albumsHighlightPolicy | "" |
| fusionPreviewHighlightPolicy | "" |
| fusionResultsHighlightPolicy | "" |
| highlightPolicies | [] |
| hasHadHighlightPolicy | false |
| packShowPriceWarning | false |
| showPriceWarning | true |
| collectionShowPriceWarning | false |
| collectionWarningThreshold | 200 |
| collectionWarningOmitMythic | false |
| albumsShowPriceWarning | false |
| albumsWarningThreshold | 200 |
| albumsWarningOmitMythic | false |
| packWarningThreshold | 200 |
| packWarningOmitMythic | false |
| cardOverlaysEnabled | true |
| disableCardOverlaysInPulsar | false |
| disableCardOverlaysInVortex | false |
| disableCardOverlaysOnFullArts | false |
| disableCardOverlaysOnUserProfiles | false |
| disableCardOverlaysInTomes | false |
| salesOverlaysEnabled | true |
| showSalesLastSale | true |
| salesLastSaleSetsPrice | true |
| salesLastSaleAdjustment | 0 |
| showSalesMedian | false |
| salesMedianSetsPrice | true |
| salesMedianAdjustment | 0 |
| showSalesLowestListing | true |
| salesLowestListingSetsPrice | true |
| salesLowestListingAdjustment | 0 |
| showSalesMyLastListing | true |
| salesMyLastListingSetsPrice | true |
| salesMyLastListingAdjustment | 0 |
| salesDiscountEnabled | false |
| salesDiscountAmount | 25 |
| salesDiscountMode | "flat" |
| salesDiscountThreshold | 5 |
| salesCustomPricingEnabled | true |
| salesPricingPolicies | [] |
| salesPricingFunctions | [] |
| hasHadPricingPolicy | false |
| salesCustomMinimumsEnabled | false |
| salesCustomMinimums | { ...SALE_MINIMUMS } |
| salesQuickPricesEnabled | false |
| salesQuickPrices | [] |
| statBoxesEnabled | true |
| pinnedAlbumsEnabled | true |
| closeTooltipWhenAddedToAlbum | false |
| applyCloseBehaviorToPinnedTooltips | false |
| hoverDelayMs | 300 |
| dismissDelayMs | 200 |
| popupWidth | 440 |
| popupHeight | 900 |
| popupPosition | null |
| showSaleHistoryOverlay | true |
| showLastSalePriceOverlay | true |
| useMedianOverlayPrice | false |
| showActiveAuctionsOverlay | true |
| showLowestListingPriceOverlay | true |
| showAuctionBidCounts | true |
| showOnSaleOverlay | true |
| highlightLowestListings | false |
| disableLowestListingPulse | false |
| warnUndercutListings | false |
| disableUndercutPulse | false |
| showFriendInterestOverlay | true |
| showQuestOverlay | true |
| collectionViewsEnabled | true |
| collectionViewsRestore | false |
| collectionViewsControls | true |
| collectionViewsCreate | true |
| collectionViewsUpdate | true |
| collectionViewsEdit | true |
| collectionViewsHotkeys | true |
| collectionViewsAnywhere | true |
| collectionViewsPinned | true |
| collectionViews | {} |
| fusionSettingsEnabled | true |
| fusionShowPriceWarning | true |
| fusionWarningThreshold | 200 |
| fusionReviewOverlayButton | true |
| fusionReviewOverlayButtonDisableWhenPoppedOut | true |
| fusionReviewOutsideClickOnly | true |
| fusionReviewOutsideClickOnlyDisableWhenPoppedOut | true |
| familyImpactOverlaysEnabled | true |
| useFamilyBlacklist | false |
| familyBlacklist | [] |
| showSalesFamilyOverlay | true |
| showFusionFamilyOverlay | true |
| showTradeFamilyOverlay | true |
| showVortexFamilyOverlay | true |
| stats | defaultStats() |
| hotkeys | {} |
| packOpeningHotkeys | {} |
| packHistoryHotkeys | {} |
| hoverTooltipHotkeys | {} |
| pinnedAlbums | {} |
| pinnedAlbumHotkeys | {} |
