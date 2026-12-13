# KosMore 2.5.1 audit and manual-test handoff

The audit started with the unchanged 2.5.0 extension and its tests at `23bb61d`. Use [the behavior inventory](BEHAVIOR-INVENTORY.md) for 151 settings keys, 46 shortcut actions, the navigation destinations, six statistics and feature coverage. [The architecture guide](ARCHITECTURE.md) maps the execution contexts and data owners. [The native request inventory](../native-requests-todo.md) tracks remaining read and write dependencies.

## Results

| Check | 2.5.0 baseline | 2.5.1 |
| --- | --- | --- |
| TypeScript | Passed | Passed |
| Unit tests | 401 passed | 418 passed |
| Pinned Chromium | 207 passed, 92 failed, 2 skipped | 292 passed, 0 failed, 12 skipped with original build comparison |
| Formatting and lint | 227 of 259 inspected files differed from Prettier | Prettier, ESLint and Stylelint passed |
| Upgrade | Original profile and v4 observation database | Same extension ID, 2.5.1 manifest, v5 copy index and expired snapshot cleanup verified |

The old run used one worker and the original harness. The full comparison run used three workers. Neither wall-clock duration nor the change in pass count alone measures speed or product fixes. The old tests assumed different network providers, account state and even enabled features. The first-screen comparison is an extra case when an old bundle is supplied. The upgrade case and two-tab Settings case are new. The ten additional skips require the already disabled Family Impact feature. The related tests stay in the suite behind the same feature switch. No enabled feature was intentionally removed.

## Measurements

Playwright 1.64.1 ran its pinned Chrome for Testing 156.0.8078.4 with temporary profiles, deterministic game and Services fixtures and the same rendered cards. The earlier extension was preserved before rebuilding. Both full comparison runs passed all 292 applicable browser tests. Timing and storage figures below are from the isolated comparisons. The last refinements moved batch selection and window resizing into helpers, shared HTTP retry timing and covered trade mutations. The final full run reproduced the 48-card and 200-card batch counts. These figures describe these fixtures and this host. The original 48-card benchmark failed on 2.5.0, so the comparison used the corrected harness with the original bundle. The earlier 200-card benchmark recorded its actual batch sizes separately from the new acceptance threshold.

| Scenario | 2.5.0 | 2.5.1 |
| --- | --- | --- |
| Two game tabs, two consecutive Settings session queries | 4 native identity reads, 2 matching tabs returned per query | 1 native identity read, 1 suitable tab returned per query |
| Pinned album, six cards visited twice, reloaded and revisited in a second tab | 4 native reads including one catalog read, no membership or ownership polling | Same |
| Collection, seven cold visits to different 48-card grids | 7 Services calls, 112 distinct cards, 16 IDs per call | 7 Services calls, 336 distinct cards, 48 IDs per call |
| Same seven grids revisited warm | 0 additional Services calls | 0 additional Services calls |
| Game Collection calls across cold and warm visits | 14 game reads, 0 extra native reads | 14 game reads, 0 extra native reads |
| Collection grid response clones | 0 | 0 |
| 200-card scroll, forward and back | 9 batches for 160 distinct IDs, mean 17.8 per batch | 3 batches of 2, 100 and 98 for 200 distinct IDs, mean 66.7 |
| Scroll frame times with highlights off, median and p95 | 8.3 and 8.4 ms | 8.3 and 8.5 ms |
| Scroll frame times with highlights on, median and p95 | 8.3 and 16.6 ms | 8.3 and 8.5 ms |
| Extension local storage after seven cold and warm pairs | 438 bytes | 438 bytes |
| Estimated IndexedDB usage in a separate repeat of those pairs | 274,321 bytes | 805,454 bytes |

The larger batches traded more transferred card data and roughly three times the IndexedDB usage for fewer later requests. The worker counted 224 additional IDs in spare slots, of which 8 were requested during the single short scroll after the seven trials. Six of the seven grids were never scrolled. This is a count of subsequent demand during the test window, not a prediction of long-term use. An ID fetched early does not itself prove that a request was saved. The 200-card trace still begins with a small request before the larger batches. Keep measuring this on real grids before making the candidate window larger.

### First-screen latency

Each entry gives the median in milliseconds for seven navigations, first in the single-worker comparison and then in a separate single-worker repeat with storage measurement. The first column of each pair is the original build and the second is the new build.

| Metric | Cold, first run | Warm, first run | Cold, repeat | Warm, repeat |
| --- | --- | --- | --- | --- |
| Navigation to native response | 76 → 76 | 73 → 76 | 67 → 65 | 67 → 65 |
| Native response to painted card | 13 → 15 | 10 → 12 | 12 → 11 | 12 → 11 |
| Navigation to trusted card click | 115 → 113 | 116 → 115 | 104 → 95 | 107 → 95 |
| Navigation to badge | 133 → 146 | 94 → 98 | 134 → 122 | 86 → 83 |

In the final three-worker run, the cold median badge time changed from 148 to 159 ms and the warm median from 98 to 106 ms. The native response itself arrived 8 to 9 ms later. The click and scroll checks stayed responsive. First-badge latency varied in both directions. This sample cannot establish a universal latency improvement or rule out a smaller regression. With a five-second Services delay the fixture still accepted clicks and scrolling while the result was pending.

## What changed

1. **Behavioral coverage.** The 13,803-line browser specification now shares a fixture and separate feature suites. Fixtures supply actual player state, current Services responses, native picker pages and failed or delayed data. The tests still check user-visible controls, cache reuse, request counts, linked-player boundaries, reloads, navigation and cancellation.
2. **Observation and storage.** A single fetch and XHR dispatch path shares decoding. The Collection grid reuses the game's JSON read. Tests count one extension clone on overlapping auction, Fusion card and batch listing reads, retain the original page response, and exercise both JSON and text XHR. Trade read and mutation bodies contribute only subject references. Friend records exclude unrelated fields. Older market results cannot replace a newer result for the same finish. Copy data merges known fields with timestamps. The v5 upgrade adds account and copy lookups and daily cleanup of disposable observations.
3. **Acquisition.** Services orders interactive and visible demand, coalesces IDs and rechecks freshness before using spare public slots. Native reads use a shared document scheduler. Settings stops at the first matching session. User actions retain account, ownership and mutation confirmation checks. The policy fixture checked 60 cards without initiating native reads. Explicit game reads were counted separately. Failed mutations and HTTP cooldowns have regression tests.
4. **Maintenance.** Extracted the native transport, observation store, content listener, candidate and batch selection, retry timing, sales queue, album settings, tooltip chart, signals and window resizing. Added common keyboard resizing and shared sales settings. Source and tests were formatted in a separate pass. Local review patches in the ignored `.inspection` directory separate functional changes, mechanical formatting and subsequent targeted refinements. The generated build is excluded from formatting.
5. **Handoff.** The clean-install tests and the in-place upgrade used temporary profiles. The upgrade fixture saved player settings, notes, album data and a listing record, seeded an older copy and an expired observation, restarted the same profile and checked the resulting data. The worker filename changed because Chromium could otherwise keep using old worker code after the manifest updated.

## Verification and limits

Run `pnpm check`, then `pnpm exec playwright install --no-shell chromium` and `pnpm test:browser`. The [architecture guide](ARCHITECTURE.md) describes the two optional old-build paths. Load or reload the unpacked `dist` directory and refresh already open game tabs. Verify **2.5.1** in Settings. The changes are local. No deployment or game-account action is part of this test run.

- Browser checks used fixtures. Real-account permissions, live API drift, the production sign-in callback and long-running cache growth still need field validation.
- The observer handles accessible page fetch and XHR traffic. Unknown schemas, binary responses, worker-internal requests and an unconsumed grid response cannot be assumed to supply normalized facts. Private facts with uncertain account provenance are deliberately excluded from persistent player records. Full trade messages and secrets are excluded.
- Native-only actions and fresh checks remain. Shared display reads are scoped to a document or specific cross-tab repositories. No blanket cross-tab reuse of a verified identity was introduced.
- The main controllers still contain substantial UI and lifecycle logic. Future extraction should keep the behavior suites green and preserve the split between private and public operations. A 100-ID Services batch is an upper bound, subject to available eligible cards, account permissions and freshness.
- Storage cleanup applies to disposable observation categories. It does not impose a hard cap on player-authored data, confirmed listing history or durable ownership evidence. Field-level timestamps are used for mergeable copy and card data. Whole snapshots and scoped collections retain their respective observation times.

## Original failure ledger

The primary working classifications are 57 fixture problems, 28 invalid expectations, four timing problems and three product defects. The table records the disposition for each failure. Several tests exposed more than one issue. Timing labels include cases that were intermittent and whose original trigger could not be isolated definitively. The original test numbers and lines refer to the 2.5.0 one-worker run. The current suites have different file names and ordering.

| Run | Original spec and line | Scenario | Primary class | Disposition |
| --- | --- | --- | --- | --- |
| 9 | collection-loading:101 | collection first screen and card requests: updated | Expectation | Measure original visible demand separately from the new 48-card batch. |
| 16 | collection-views:580 | reorders pinned and unpinned views without selecting or fetching cards | Timing | Synchronize with installation, settled UI or navigation. Intermittent on rerun. |
| 19 | collection-views:794 | view tooltip overrides control real cards, remember resizing and restore global behavior | Timing | Synchronize with installation, settled UI or navigation. Intermittent on rerun. |
| 28 | extension:571 | Pulsar: independent options save, cancel and hide their feature in open tabs | Fixture | Use the current settings, focus, card surfaces and available controls. |
| 29 | extension:647 | Pulsar: pinned tooltips stay hidden on entry and reload and return on exit | Fixture | Use the current settings, focus, card surfaces and available controls. |
| 79 | extension:3208 | tooltip hotkeys reuse popup actions, respect typing and native dialogs, and navigate tabs | Product | Keep the Listed For shortcut tied to an available action. |
| 85 | extension:3603 | Tooltip takes focus clears the active control on hover, including pinned updates | Fixture | Use the current settings, focus, card surfaces and available controls. |
| 96 | extension:4250 | a pinned tooltip follows card reveals and focuses the first summary card after the found-pack prompt | Fixture | Use the current settings, focus, card surfaces and available controls. |
| 110 | extension:5276 | section enable settings apply live and preserve shortcuts, stat choices and pinned albums | Fixture | Use the current settings, focus, card surfaces and available controls. |
| 115 | extension:5509 | Active Auctions counts exact-card listings, refreshes and keeps failures distinct from zero | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 116 | extension:5587 | Active Auctions can be hidden and enabled in an open popup through stat settings | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 117 | extension:5642 | pinned albums precede stat boxes and market history | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 118 | extension:5676 | daily sale prices group the selected variants by day, newest first | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 119 | extension:5688 | popup dimensions stay fixed while data loads, filters hide content, and a new card opens | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 120 | extension:5740 | variant checkboxes persist across popups and options saves without closing the current popup | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 135 | extension:6307 | a catalog failure preserves old tokens and notes remain editable while retry restores choices | Fixture | Seed the saved family and friend data required to exercise this path. |
| 136 | extension:6352 | Market is selected by default and Trade matches only current friends' saved families | Fixture | Seed the saved family and friend data required to exercise this path. |
| 137 | extension:6426 | my listing history loads only on demand, keeps native newest order, refreshes and remembers its tab | Fixture | Use the current linked history provider and private player context. |
| 138 | extension:6532 | listing performance: history fetches one batch only while selected and loads older matches on demand | Fixture | Use the current linked history provider and private player context. |
| 139 | extension:6598 | listing performance: leaving History cancels its fetch and preserves already loaded coverage | Fixture | Use the current linked history provider and private player context. |
| 140 | extension:6661 | listing performance: concurrent game tabs share their in-flight history request | Fixture | Use the current linked history provider and private player context. |
| 141 | extension:6708 | my listing history keeps unavailable and empty states distinct and retries without exposing partial results | Fixture | Use the current linked history provider and private player context. |
| 142 | extension:6741 | Trade has an empty state when no current friend's saved families match | Fixture | Seed the saved family and friend data required to exercise this path. |
| 143 | extension:6760 | a failed friend read leaves the Market tab usable and offers Retry | Fixture | Seed the saved family and friend data required to exercise this path. |
| 145 | extension:6830 | card market indicators remain independent while tooltip headers use price badges | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 146 | extension:6923 | For Sale marks only your listings, centers in albums and honors overlay settings | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 147 | extension:7118 | market overlays show sale and listing prices at top right and quest before friends at bottom right with independent price switches | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 148 | extension:7298 | saved settings independently remove the four card overlays in existing tabs | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 150 | extension:7445 | the configured dismiss delay starts after leaving and cancels on reentry | Fixture | Use the current settings, focus, card surfaces and available controls. |
| 151 | extension:7469 | a pinned popup drags, stays visible, and updates cards without moving or accepting stale results | Fixture | Use the current settings, focus, card surfaces and available controls. |
| 153 | extension:7547 | the smallest popup keeps its tabs and footer accessible by scrolling | Fixture | Use the current settings, focus, card surfaces and available controls. |
| 160 | extension:7988 | new tabs inherit the last interacted tab’s pin and position while open tabs keep their own | Fixture | Use the current settings, focus, card surfaces and available controls. |
| 163 | extension:8250 | family badge links open your collection's family page by mouse and keyboard | Fixture | Use the current settings, focus, card surfaces and available controls. |
| 164 | extension:8303 | tooltip header shows family badges and matching inline market prices independently of overlay and stat settings | Fixture | Use the current settings, focus, card surfaces and available controls. |
| 165 | extension:8443 | tooltip price badges keep their positions as history and listings change | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 166 | extension:8501 | empty market history is a centered bold message while pending and failed histories remain distinct | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 169 | extension:8716 | market activity thumbnails and names open card details in all three sections without bidding | Fixture | Use the current settings, focus, card surfaces and available controls. |
| 170 | extension:8752 | compact market activity thumbnails omit overlays while ordinary cards and popup headers retain them | Fixture | Use the current settings, focus, card surfaces and available controls. |
| 172 | extension:8829 | long-press multi-select supports popup hover, focus and pinning while preserving selection | Fixture | Use the current settings, focus, card surfaces and available controls. |
| 173 | extension:8883 | Sell Many picker supports hover and focus without selecting cards or closing its dialog | Fixture | Use the current settings, focus, card surfaces and available controls. |
| 177 | extension:9028 | sales badges fill only their own controlled batch price fields with independent adjustments | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 191 | extension:10066 | Every Card quick prices include filtered and offscreen cards and flag missing values | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 192 | extension:10126 | Every Card retains distinct missing sources when a later quick price succeeds | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 195 | extension:10398 | card and sales overlays remain independent of the hover-tooltip switch | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 200 | extension:10883 | Discount checks the outcomes of saved submissions without a history refresh | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 202 | extension:11001 | late sales prices cannot populate a replaced batch row or edit a new card automatically | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 203 | extension:11064 | listed-price links open encoded market searches and header indicators match their card overlays | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 204 | extension:11182 | listed-price links work through multi-select without toggling a card selection | Fixture | Use current Services, listing and card data and assert the corresponding visible behavior. |
| 206 | extension:11314 | pack summary star stops when offscreen overlays finish during a card entrance | Expectation | Count actual game reads separately from Services work, observed fixtures and display-only actions. |
| 207 | extension:11413 | pack summary star shows first and repeated cooldowns until overlays finish | Expectation | Count actual game reads separately from Services work, observed fixtures and display-only actions. |
| 208 | extension:11474 | 20-card pack summary loads all badges without scrolling | Expectation | Count actual game reads separately from Services work, observed fixtures and display-only actions. |
| 209 | extension:11585 | live recap prices do not hold up badges on later visible cards | Product | Paint cached recap badges independently of slow price lookups. |
| 210 | extension:11752 | performance: visible cards load concurrently without per-card pauses or full scans for unrelated updates | Expectation | Count actual game reads separately from Services work, observed fixtures and display-only actions. |
| 211 | extension:11843 | performance: repeat hovers reuse reads and album data loads only when pinned albums need it | Expectation | Count actual game reads separately from Services work, observed fixtures and display-only actions. |
| 212 | extension:11909 | performance: quest badges appear before slow market results and survive a focus refresh | Expectation | Count actual game reads separately from Services work, observed fixtures and display-only actions. |
| 213 | extension:11954 | sale rate: relays the page's own auction reads and settles them per finish from fresh histories | Expectation | Count actual game reads separately from Services work, observed fixtures and display-only actions. |
| 217 | extension:12469 | read budget: native listing capture avoids deep history on the next sell form | Expectation | Count actual game reads separately from Services work, observed fixtures and display-only actions. |
| 218 | extension:12553 | read budget: first market badge, price and tooltip data on a paginated grid | Expectation | Count actual game reads separately from Services work, observed fixtures and display-only actions. |
| 220 | extension:12706 | Sell Many shows one reconnect notice when the tab outlives an extension reload | Product | Handle an invalidated extension context and recover in the same profile. |
| 243 | friend-tooltip:189 | overlay friend icons stay passive and only the hover tooltip opens friend details | Fixture | Load the verified player and the relevant saved social data before checking friend UI. |
| 244 | friend-tooltip:212 | friend tooltip lists associated current friends and expands one complete set of saved details at a time | Fixture | Load the verified player and the relevant saved social data before checking friend UI. |
| 245 | friend-tooltip:274 | Trade tab shares friend details and supports one expanded friend, keyboard toggles and live notes | Fixture | Load the verified player and the relevant saved social data before checking friend UI. |
| 246 | friend-tooltip:360 | Trade tab expands a single friend by default and works independently of the friend tooltip switch | Fixture | Load the verified player and the relevant saved social data before checking friend UI. |
| 247 | friend-tooltip:390 | Trade tab friend actions navigate to the selected friend's Social and Profile pages | Fixture | Load the verified player and the relevant saved social data before checking friend UI. |
| 248 | friend-tooltip:406 | friend tooltip opens from the card tooltip and keeps its parent usable while moving into friend details | Fixture | Load the verified player and the relevant saved social data before checking friend UI. |
| 249 | friend-tooltip:436 | friend details navigate to Social with the friend selected and to the friend's Profile | Fixture | Load the verified player and the relevant saved social data before checking friend UI. |
| 250 | friend-tooltip:454 | friend tooltip hover and dismissal use independent timings and cancel pending opens | Fixture | Load the verified player and the relevant saved social data before checking friend UI. |
| 253 | friend-tooltip:656 | pinned friend tooltips drag and resize independently, update cards, and restore an empty shell across navigation | Fixture | Load the verified player and the relevant saved social data before checking friend UI. |
| 254 | friend-tooltip:712 | friend tooltip refreshes saved details and discards them when the signed-in account changes | Fixture | Load the verified player and the relevant saved social data before checking friend UI. |
| 255 | friend-tooltip:738 | late friend responses cannot reopen a popup for a removed card and refresh failures never expose old notes | Fixture | Load the verified player and the relevant saved social data before checking friend UI. |
| 256 | friend-tooltip:788 | friend popup interactions in collection multi-select preserve native selection | Fixture | Load the verified player and the relevant saved social data before checking friend UI. |
| 258 | listing-history:17 | two profiles sync confirmed prices, survive offline restart and respect erasure | Timing | Synchronize with installation, settled UI or navigation. Intermittent on rerun. |
| 271 | sale-family:161 | sale family impact updates before Continue, survives filters, and recalculates on draft removal | Expectation | Gated by the existing disabled Family Impact flag. |
| 272 | sale-family:197 | sale family impact combines finishes and fits sale rows with price overlays on desktop and mobile | Expectation | Gated by the existing disabled Family Impact flag. |
| 273 | sale-family:277 | single-sale minimum warning stays centered between Family Impact and submit | Expectation | Gated by the existing disabled Family Impact flag. |
| 274 | sale-family:315 | sale family calculating badge stays gray and holds layout before Safe at 1440px | Expectation | Gated by the existing disabled Family Impact flag. |
| 275 | sale-family:315 | sale family calculating badge stays gray and holds layout before Safe at 390px | Expectation | Gated by the existing disabled Family Impact flag. |
| 277 | sale-family:406 | sale family impact includes a restored batch that is filtered before content scripts load | Expectation | Gated by the existing disabled Family Impact flag. |
| 278 | sale-family:417 | family blacklist uses friend-style tokens, defaults off, saves and cancels, and updates Safe badges live | Expectation | Gated by the existing disabled Family Impact flag. |
| 279 | sale-family:529 | blacklist catalog failures preserve saved tokens and can be retried without extra impact reads | Expectation | Gated by the existing disabled Family Impact flag. |
| 280 | sale-family:580 | family impact settings follow section order, preserve preferences and save only their group | Expectation | Gated by the existing disabled Family Impact flag. |
| 282 | services-cache:11 | uses the unified Services response on a cold cache, then reuses it across tabs | Fixture | Target the account badge separately from the account heading. |
| 284 | tooltip-window:135 | minimal tooltip window follows game tabs and restores its own size and scale | Timing | Synchronize with installation, settled UI or navigation. Intermittent on rerun. |
| 286 | trade-interest:222 | direct friend routes show families and counts despite native avatar initials | Expectation | Supply game picker pages explicitly. Check completeness, reuse and no extra native paging. |
| 287 | trade-interest:251 | loading keeps the search stationary and the second card step reuses totals at desktop width | Expectation | Supply game picker pages explicitly. Check completeness, reuse and no extra native paging. |
| 288 | trade-interest:251 | loading keeps the search stationary and the second card step reuses totals at phone width | Expectation | Supply game picker pages explicitly. Check completeness, reuse and no extra native paging. |
| 289 | trade-interest:251 | loading keeps the search stationary and the second card step reuses totals at phone with rarity names width | Expectation | Supply game picker pages explicitly. Check completeness, reuse and no extra native paging. |
| 290 | trade-interest:341 | shows badges below the native note and above complete deduplicated rarity totals | Expectation | Supply game picker pages explicitly. Check completeness, reuse and no extra native paging. |
| 291 | trade-interest:430 | hides zero totals and skips collection reads for a friend without families | Expectation | Supply game picker pages explicitly. Check completeness, reuse and no extra native paging. |
| 293 | trade-interest:465 | offers retry without partial totals after a failed page and respects extension disable | Expectation | Supply game picker pages explicitly. Check completeness, reuse and no extra native paging. |
| 296 | trade-interest:642 | ignores late collection results after changing to a player with no saved families | Expectation | Supply game picker pages explicitly. Check completeness, reuse and no extra native paging. |
| 300 | trade-interest:811 | trade family impacts reuse all economic families and total copies while leaving native picks active | Expectation | Gated by the existing disabled Family Impact flag. |
