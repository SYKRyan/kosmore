# KosMore 2.5.5 verification guide

## Intercepted Chromium results

The baseline used the saved 2.5.4 unpacked bundle. Both versions used the pinned Chromium build and temporary profiles. The burst comparison issued three distinct collection reads from each of five tabs with a 300 ms fixture delay. A second wave requested the same card for the same account in each tab.

| Measurement | 2.5.4 | 2.5.5 |
| --- | ---: | ---: |
| Distinct native requests completed in the burst | 15 | 15 |
| Peak simultaneous native reads | 15 | 3 |
| Fetches for five matching display reads | 5 | 1 |
| Additional native reads in the Collection loading fixture | 0 | 0 |
| Services card batches after scrolling | 7 | 7 |
| Distinct cards across those batches | 336 | 336 |
| Spare slots filled | 224 | 224 |
| Prefetched cards subsequently requested | 8 | 8 |
| Native calls across four pinned-album visits, including reload and a second tab | 4 | 4 |

The short Collection run reused 3.6% of the speculative cards. Keep the existing limit and measure longer sessions before expanding prefetch. These runs measure extension traffic against fixtures. They cannot establish live provider charges, throttling rates or production latency. The limit deliberately spreads distinct reads across more time during a burst.

## Local measurements

Open Settings → Connected Account → Performance diagnostics. Refresh counters to sample the current extension worker or reset them before a controlled comparison. The panel reports counts and timing averages. A native read is attributed to its initiating feature and endpoint family. Reads without a feature tag use the request class. Shared waiters do not count as additional native reads. Concurrency is sampled when a read starts. Tooltip timing ends at the first details render and overlay timing ends when badge and highlight work settles. Cache ages describe sampled lookups. A missing sample can reflect a disconnected account.

The worker keeps aggregates in memory. Closing and restarting the worker starts a new measurement period. Content scripts batch samples for 250 ms, so a document closed immediately can lose its last samples. Resetting counters leaves cooldowns, cached cards, ownership and user settings intact. No diagnostics leave the extension. Services provider quota, provider throttling and inbound limits remain separate dashboard measurements.

## Native reads

The worker grants at most three simultaneous read slots across game documents. It reserves capacity during background work. Action checks precede interactive, visible and background reads. Only verified display reads with the same account, browsing mode and exact path can share a cross-tab result. The game tab performs the fetch. Page navigation cancels obsolete display reads. A session check remains useful across route transitions. Identity invalidation clears private display work. Checks immediately before mutations and copy actions run independently.

Game fetch and XHR observers pass a same-origin 429 hint without reading its body. Retry-After supports relative seconds and HTTP dates, with a 30-second fallback. A separate native cooldown applies to extension-originated 429s. Neither window applies to Services. The game continues to receive its original responses.

## Market and ownership evidence

The resolver compares observed request times with Services fetch times per finish. It carries forward compatible history and separates individual auction IDs and numbered-one sales. The worker reads the observed samples for a card batch in one local transaction. Both policy runners stay cache-only. Expiry timers use the next known auction or private listing deadline and recompute from the local snapshot.

Ownership stays in the account-scoped local observation database. New Collection tiles and disappearing quantity chips can update a finish. Only the player's Collection grid treats an absent duplicate chip as one. Existing Fusion receipt storage also deduplicates identified pack, sale and transfer events.

| Observation | Evidence used |
| --- | --- |
| GET /api/openings/{id} | Matching opening ID, distinct slots and instance IDs. A presentation_complete response for a previously ready ID removes that ID. A gain requires inventory and opening evidence from the verified session. Replays can resolve slots without granting another copy. |
| GET /api/me/auctions or /api/auctions/{id} | A matching seller, personal sold state, sold group, elapsed end time and identified instance. Creating or canceling a listing does not establish a loss. |
| POST, PATCH or PUT under /api/gift, /api/gifts, /api/trade or /api/trades | Conservative fixture contract only. The response must identify a completed transfer by UUID and verified handle, with explicit sent and received arrays. Each copy needs a subject, instance and finish flags. Unrecognized payloads, offers and incomplete confirmations are ignored. No message text is stored. |

These observations never authorize a write. All pack and transfer checks run against intercepted fixtures. The transfer schema needs confirmation from real sanitized receipts before assuming coverage of other response shapes.

## Repeatable checks

1. Save an unpacked 2.5.4 directory outside dist. Run the collection-loading and album-requests browser fixtures against the old bundle before rebuilding. The album fixture also accepts KOSMORE_TEST_BUNDLE.
2. Run pnpm check from the project root. Confirm package.json, public/manifest.json and dist/manifest.json agree.
3. Install the pinned browser with pnpm exec playwright install --no-shell chromium. Set KOSMORE_UPGRADE_FROM to the saved unpacked directory and run pnpm test:browser. The backup test restarts a temporary profile after updating the bundle. The reliability tests exercise separate documents and inspect only fixture traffic.
4. For manual testing load dist as an unpacked extension, reload existing game tabs and check the version in Settings. Test focus changes, switching players, a duplicate chip disappearing and a listing expiring while its tooltip remains open.

Keep the public five-minute and private one-minute defaults. No new Services endpoint or scope is required. Compare later demand for spare batch slots over longer sessions before increasing speculative loading.
