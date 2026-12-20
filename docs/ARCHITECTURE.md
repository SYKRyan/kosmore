# KosMore extension architecture

KosMore has three execution contexts. A page-world script can see game traffic. An isolated content script validates the observations and owns game UI. The extension service worker coordinates shared storage and KosMore Services. The extension has no authority to change what the game returns.

## Observation path

1. [The manifest](../public/manifest.json) installs the page hook at document start. [The dispatcher](../src/page-relay-install.ts) attaches work to the original fetch promise and observes XMLHttpRequest completions. Neither path depends on a tooltip being open.
2. [Page response handling](../src/page-response.ts) holds one lazy decode promise per response in a WeakMap. Fetch consumers share the clone and promise. The Collection grid taps the game's own JSON read so the first page requires zero clones. XHR observers accept JSON and text. Redirects off origin, non-API paths and unsupported body types do not yield cached facts.
3. [Relay contracts](../src/shared/page-relay.ts) describe the bounded startup queue and message shapes. [Game facts](../src/shared/game-observations.ts) projects supplemental facts into small records. For example, a friend list supplies handles and a talent response supplies Expert Eye eligibility. Unknown endpoints yield diagnostics only. Diagnostics are aggregate counts for the current document, with no URLs, headers or response bodies.
4. [The isolated listener](../src/content/game-observations.ts) checks window, origin and message type. It routes card, pack, album, listing and Fusion events to [GameClient](../src/kosmora/client.ts) and refreshes affected UI. Display switches govern presentation and Services demand. They do not gate collection of supported private observations once the account is independently verified.
5. [The background worker](../src/background.ts) validates extension senders and request shapes, coordinates tabs and installs domain handlers. The build uses the worker path declared in the manifest. Changing the entry name for schema v5 ensures an upgraded unpacked profile starts the new worker.

A page message is untrusted. It can invalidate the current account. It cannot establish a verified identity or renew the verification clock. A private observation that began before verification must not be attributed to the new account. Ephemeral opening and inventory data can support the current document without establishing ownership. Account changes clear private reads and cancel outdated work. Do not add a verification request in an observation handler.

[Collection counts](../src/content/collection-counts.ts) follow the game’s JSON decode and visible quantity badges. The document can evaluate its own quantities while identity is pending. After independent verification, only matching quantities reobserved on current player tiles can enter the account cache. Earlier copy IDs stay out of storage. Account changes and navigation discard pending results. Ownership updates refresh affected highlights and the active Settings tester. They never authorize a sale, gift, trade or album change.

## Cache ownership

| Data | Owner and lifetime | Rules |
| --- | --- | --- |
| Display reads, opening order, friends, family catalogs and counts | [GameClient](../src/kosmora/client.ts) and [shared native reads](../src/shared/native-read-cache.ts) | In-flight display reads coalesce in the document. Web Locks coordinate shared reads across tabs. Friend lists use an account key. Counts retain their exact query scope. |
| Private copies, combined card details, album pages, Fusion receipts and public market samples | [Observation store](../src/observation-store.ts) and [pricing collection](../src/pricing-collection.ts) | IndexedDB database `kosmore.pricing-collection`, version 5. The original compound keys survive. The account and copy index supports reverse lookups. A daily cleanup on open expires old market snapshots, openings, old album page groups and Fusion receipts after 90 days. |
| Ownership | [Ownership merge](../src/shared/ownership-observation.ts) | [Collection pages](../src/shared/collection-ownership.ts) reconcile grouped quantities and individual copies across matching cursors. [Finish counts](../src/shared/finish-ownership.ts) drive pricing and highlights. Each split row updates only its finish using its own request time. A complete inventory can establish absence. The separate all-copy record supports copy membership and metadata. An older combined total cannot establish a finish count. |
| Catalog and per-card album membership | [Album cache](../src/shared/album-cache.ts) | A positive sighting is evidence for that album. Filtered or partial pages cannot prove absence. Definitive writes update matching entries. Ambiguous game changes invalidate observations. |
| Trade interest | [Trade UI](../src/content/trade-interest.ts) and the client's picker observations | Use only applicable complete picker pages for counts. Incomplete data is a waiting state. Trade feed card IDs can enrich card demand. Do not store conversation text or entire trade payloads. |
| Services card, market and player data | [Services worker](../src/services-background.ts) | Apply the connected endpoint's freshness and retention rules. Private listing reads require the matching linked player. A public card hit does not authorize private access. |
| Account notes, saved preferences, reminders, policies and listing records | Existing domain storage keys and backup routines | No key rewrite or blanket clear. Disposable cache maintenance excludes these records, ownership baselines and the latest sale by finish. |

Use the observation start time to compare freshness. A slow response can fill a missing attribute without replacing a newer attribute. Target fields retain per-field times and sources. Native details retain individual times for selected copy and card attributes. Complete snapshots keep their own observation time. Do not treat missing, false and zero as equivalent.

## Settings, overlays and focus changes

[Settings autosave](../src/options/auto-save.ts) persists edited groups. Numbers commit on blur or Enter. Search filters existing controls to preserve edits. Policy drafts, pack defaults and chase order keep explicit confirmations. Import checks dependencies for seller actions and per-player focus settings.

[Card layout](../src/shared/card-layout.ts) stores ordered badge IDs by corner. A Collection View override can supply its own layout, click behavior and seller permissions. [Card actions](../src/content/card-actions.ts) display contextual information. [Relisting](../src/content/relist.ts) separates cancellation from the new listing. Closing the dialog cannot undo a cancellation.

[Pack History](../src/pack-history-store.ts) stores opening actions in the worker’s kosmore.pack-history IndexedDB database. The timeline is indexed by player, state and timestamp. A batch can reference several openings. Pending records stay hidden until completion. The 500 completed actions retained per player are separate from the pricing cache and backup export.

[Focus ranking](../src/shared/focus.ts) takes an output rarity for Fusion or null for all rarities. The Settings picker edits a draft. [FocusSession](../src/content/focus-session.ts) serializes changes per player, checks current preferences and verifies the resulting set. Only temporary Fusion edits create recovery records. Pack and Families actions cannot overwrite pending recovery. See [focus data and recovery](INTEGRATION.md#fusion-focus-data-and-recovery).

## Request policy

- Check a valid local observation first. Pricing rules and custom highlights run on cached inputs. A missing input can remain unknown.
- Reuse passive data. Resolve missing public card details through the shared Services queue. [Nearby cards](../src/content/nearby-cards.ts) searches rendered nodes in scroll order and reports at most 200 IDs. It clears old hints on input, navigation, visibility changes and direction reversals. No native paging is used to find candidates.
- [Batch selection](../src/shared/service-batching.ts) keeps short-lived hints for at most 32 documents. The worker orders interactive demand before visible and background demand, deduplicates jobs, checks cache freshness just before dispatch and fills free public slots up to 100. Nearby hints alone cannot start a request. Private and public work use separate demand groups. Retry windows and cancellation still apply.
- `servicesBatchUsage` is a Settings-only diagnostic. It counts attempted requests, card slots, distinct IDs and later demand for spare slots within this worker lifetime. Distinct tracking is bounded at 10,000 IDs and pending use tracking at 2,000. It never sends analytics. The counters reset on disconnect, worker restart or manual reset in Settings. See the [2.5.5 validation guide](RELIABILITY-2.5.5.md).
- Market prices have separate value and validation updates. See [badge behavior and verification](PRICE-VALIDATION.md).
- [Native transport](../src/kosmora/native-transport.ts) works with the [worker budget](../src/native-budget.ts) to share three scheduled read slots across game tabs. The requesting tab fetches with same-origin credentials. Matching verified display reads share a result. The worker retains only two cooldown deadlines in session storage. A game 429 suppresses optional native reads and leaves Services independent. Display reads can reuse a recent identity. Sensitive actions still require fresh checks and explicit user action. A failed or ambiguous mutation is never automatically retried. See the [native request inventory](../native-requests-todo.md).
- Settings tries active game tabs first, ignores discarded tabs and stops after the first matching session. With no suitable session it may try multiple tabs. A linked Services player alone cannot authorize a game action.

## Development and verification

For a release, match the version in `package.json` and `public/manifest.json` and update the manifest’s `background.service_worker` to `background-<version>.js`. Add `docs/release-notes/<version>.md` and run `pnpm package`. Verify the version and worker in `dist/manifest.json`. The package script writes the ZIP, SHA-256 checksum and both release note formats to `releases`.

Use the Node and pnpm versions in [package.json](../package.json). Run `pnpm format` for mechanical changes, `pnpm lint` for ESLint and Stylelint, and `pnpm check` for type checking, linting, Prettier, Vitest and a fresh build. Generated bundles, packages, dependencies, captures and release files are excluded. The compiler alias keeps TypeScript 7 for the project and supplies the compatible TypeScript parser dependency separately.

Install the pinned browser with `pnpm exec playwright install --no-shell chromium`. Run `pnpm test:browser` after building, or `pnpm verify` for both stages. Browser fixtures intercept game traffic, use temporary Chromium profiles and emulate Services. Set `KOSMORE_COLLECTION_BASELINE` and `KOSMORE_UPGRADE_FROM` to an unpacked 2.5.0 build to run the historical comparison. For the 2.6.0 upgrade check, set only `KOSMORE_UPGRADE_FROM` to the directory containing the unpacked 2.5.8 manifest. Keep that directory outside `dist` because the build regenerates it. With no old bundle the upgrade test seeds v4 storage in a temporary profile.

When adding a route, document its method, response projection, scope, timestamp and completeness rules. Add an out-of-order response test, stale account test and request budget assertion. A new native read also needs a row in the [request inventory](../native-requests-todo.md). Keep dormant features behind [their existing flags](../src/shared/feature-availability.ts).
