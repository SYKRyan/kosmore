# Native Kosmora request inventory

All paths below start with `/api`. These are extension-initiated requests. The page observer never issues a request. Update this list when adding a transport call or changing a fallback. Services card details supply public card metadata, auctions, history and optionally linked-player listings, but do not attest to the current browser's game session or permission to mutate it.

| Method and path | Consumer and trigger | Current safeguards and reuse | Remaining work |
| --- | --- | --- | --- |
| GET /me | Private UI, Settings discovery, Collection Views, profile navigation, private actions | Share in-flight checks within a document. Display checks reuse verified identity briefly. Page hints can invalidate identity but cannot verify a player. Writes require fresh verification. | Two Settings queries with two matching tabs went from four reads to one. Measure miss and account-switch cases. Never substitute a linked Services account for the current game session. |
| GET /collection/{subject} | Pinned albums, copy picker, Sell, Gift, For Sale link | Collection totals and duplicate highlights use observed grid quantities without a detail request. Reuse observed copies and the 30-second display cache. Recheck ownership immediately before sensitive actions. | Determine whether more complete native snapshots can remove remaining display misses. Keep the action checks. |
| GET /me/auctions | Resolve an explicitly selected For Sale link to a game auction UUID | Match known finish, original #1 status and displayed listing. Page selling results only as needed. | Services identifiers are opaque. Revisit if Services can provide native links. |
| GET /albums | Settings and pinned albums catalog | Five-minute account cache, shared across tabs, also populated by game responses. | Assess invalidation after rename, creation and deletion. |
| GET /albums?contains={subject} | Verify stale removal, confirm deletion, resolve ambiguous addition | Account and subject membership, five minutes fresh and another day retained. No hover membership polling. | Investigate definitive mutation receipts. A filtered binder cannot prove absence. |
| POST /albums/{album}/items | Explicit add with selected, verified copy | Serialize duplicate actions. One write. Accept a definitive response or verify membership. | Retain native action. Never replay an ambiguous result. |
| DELETE /albums/{album}/items/{subject} | Explicit removal | Verify player, check stale evidence, confirm outcome. One write. | Retain native action. Never replay. |
| GET /friends | Social preferences, friend badges and tooltips | Account-scoped five-minute cache with cross-tab locking. Reuse observed complete friend lists. | Evaluate invalidation on friendship changes. Services has no equivalent list. |
| GET /atlas/families | Family selector and Collection View editor | Shared one-hour domain catalog, including complete game responses. | Revisit if Services offers the full taxonomy. Individual card families are insufficient. |
| GET /talents3 | Expert Eye eligibility for median sorting | Only for eligible accounts. Coalesce concurrent reads. Refresh before applying a median view since eligibility can change between clicks. | Confirm reliable invalidation on skill changes. |
| GET /packs/inventory | Remaining packs and opener controls | Use complete observations for the current page for 30 seconds. Coalesce pending reads. Explicit refresh bypasses stale inventory. | A completed opening removes a matching ready ID. Incomplete inventories cannot supply deltas. |
| GET /openings/{id} | Resolve missing recap or reveal slots | Use observed openings and cached slot order, including verified account records from earlier documents. Fetch only as far as necessary. | Measure incomplete multi-pack receipts. Never infer ownership from a slot alone. |
| GET /quests | Open a quest roster or calculate My Quests | Resolve matching roster names in Services batches. Followed progress belongs to the verified player. | Keep roster and progress scopes separate. |
| GET /preferences | Inspect or verify active focus families | Recheck before and after a change. | Reject a changed starting set. |
| PUT /preferences/focus | Explicit apply or restore | Serialize by player and verify by reading preferences. | Never replay an uncertain write. |
| GET /atlas | Search drawn chase cards | Debounced name or ID search, up to 36 results. | Ignore stale responses. |
| GET /full-art-requests | Show or refresh requested Full Art cards | Requires Chase tools and the requested cards option. | Preserve unsaved priorities. |
| GET /auctions/{id} | Verify a listing before cancellation or reconcile an uncertain response | Check owner, copy, finish, state, price and bids. | Require a fresh review on mismatch. |
| DELETE /auctions/{id} | Explicit cancellation | Verify a matching open listing with zero bids. | Do not retry ambiguous submissions. |
| POST /auctions/quote | Review the relisting fee | Uses the selected copy and proposed price. | Keep quotes separate from submission. |
| POST /auctions | Confirm a new listing after cancellation | Recheck the copy and player. | Never submit on dialog close. |
| GET /families | Dormant Family Impact milestones | Reuse game responses or cached thresholds when enabled. | Keep feature flag unchanged. |
| GET /me/families | Dormant Family Impact counts | Scoped batches of 50 or complete pages of 1,000. Cache by account and query. | Reuse only matching scopes and complete pages. Review invalidation after collection changes. |

Pricing expressions, highlight evaluation and trade-interest calculations must not initiate native reads. Trade counts require complete observed picker pages. Public enrichment belongs in the existing Services queue. Test against cold and warm multi-tab profiles before changing a fallback.

## Copy identification and preview

The four tooltip variants reuse the same Services card response and observed sales. Existing observations of copy IDs, serials and number-one flags can establish the original. Switching variants, showing the header icon and disabling listing pulses add no native requests. The layout preview uses the existing link in the extension worker. The Collection View editor can ask for the matching name without another game identity read.

## 2.5.5 review

The extension worker budgets three native reads across game tabs. Equivalent display reads coalesce for a verified account and exact path. Sensitive actions require independent checks. Session storage retains the native cooldown and a separate game-reported cooldown for optional reads. The worker tries active game tabs first for Settings and stops on a matching account. The native transport, Services worker and listing-history synchronization understand both seconds and HTTP dates in Retry-After. No mutation is automatically replayed. See [the audit](docs/AUDIT-2.5.1.md) for measurements and [the architecture guide](docs/ARCHITECTURE.md) for the storage and identity boundaries.
