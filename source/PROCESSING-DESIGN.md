# Historical browser performance proposal

This document records the original two-mode experiment. For current behavior, see [Browser scheduling](BROWSER-SCHEDULING.md).

Implemented in `work/browser-performance-lab`, then approved and merged into the Beta V0.1 candidate and ZIP on 2026-12-11. No deployment to live Lumiverse, host source edits, or signed-in profile changes. Historical prototype measurements below are separate from the merged-candidate verification recorded in [V0.1 audit](AUDIT-V0.1.md).

## Implemented behavior

The Settings page has a **Browser performance** selector directly below Browser integration. It saves per Lumiverse account, defaults to Efficiency, and does not install a browser. An unsuccessful save restores the previous selection. Phone users change the behavior of the machine hosting Lumiverse.

| Limit or behavior | Efficiency (default) | Performance |
| --- | --- | --- |
| Janitor read tabs | One reusable page, reads serialized | Separate reusable browse and preview pages, created when needed |
| Explicit card selection | Cancels this client's unfinished browse read; queues the current card first | Can proceed while an existing browse request finishes on its own page |
| Direct application requests | Up to 2 per Lumiverse account across sources | Up to 4 per Lumiverse account across sources |
| Automatic requests | At most one per request pool; pause for an open preview | Same |
| Idle browser retention | 20 seconds | 60 seconds |
| Spare Janitor preview page | Retired when switching to Efficiency, after active work finishes | Retired after 30 idle seconds |
| During Janitor extraction | Reads wait for extraction and cleanup | Reads can borrow guarded pages in the same context; capture results return independently of these reads |

The request limits apply to scheduled direct fetches and Chub gallery/lorebook browser fetches. They do not count every image, script or other page subresource. Chub still owns a separate content browser/profile; this is not a global process or RAM cap. Idle retention trades less retained memory for more cold starts. A temporary neutral tab preserves Firefox's window when replacing its final read page.

Both modes:

- Return valid cached previews before reserving scan/page resources; caches retain the existing account, source and content-filter isolation.
- Separate automatic lorebook scans from preview admission. Preview activity stops that source's active background reads and pauses new automatic paging/badge/scan work.
- Use authenticated frontend session identities for cancellation. A closed or replaced card cancels its read; another user's or another client's read cannot be canceled through that handle.
- Use renewable, expiring preview activity so a disconnected phone cannot pause scans permanently. Rapid A-to-B changes keep the pause active and suppress obsolete results.
- Abort Janitor reads by closing only their owned page, and Chub reads through request-specific page fetch controllers. A canceled page keeps the browser warm for its replacement.
- Preserve account-transition exclusion, download safety and extraction cleanup. Switching modes drains already-active work before imposing a lower concurrency limit.
- Bound waiting request queues at 32 and native jobs at the existing limit. Automatic work does not occupy every available request slot.

## Verification

- Full offline regression suite: **1,665 passed, 8 existing skips, 0 failed**, across 207 files. The legacy private Axiom fixture test remains excluded by the standard test script.
- New integration coverage includes persisted settings, cross-user/client isolation, cached previews during scans, scan preemption, obsolete preview cancellation, mode switching, page-lane ownership, and extraction/borrowed-page retirement.
- Real pinned Camoufox was launched using a copied installation and disposable profiles. Source responses were replaced with local HTML; no user account or live source was used. Production interception verification ran before the fixture route was installed.
- With a deliberately held **1,200 ms browse operation**, the native Performance preview completed in **132 ms** on a second page. Efficiency serialized that uncanceled backend task (**1,222 ms**); the actual Efficiency UI separately tests canceling an obsolete browse read when a preview opens.
- Replacing a canceled read completed in **120–142 ms** without relaunching the browser. Simultaneous read cancellations and switching from a preview-only context back to Efficiency also passed without leaking tabs or losing the context.
- Headless desktop/mobile layout checks passed at **320, 390 and 1280 px**. Mode saving and restoration worked; there was no horizontal overflow or page JavaScript error.
- All five extension/native bundles build in the original experiment, with synchronized shared modules and the packaged browser guard.

Evidence: `checks/processing-regression-final.log`, `checks/processing-browser/result.json`, `checks/processing-ui/result.json`, and screenshots in `checks/processing-ui`. Reproduction scripts are under `checks/processing-browser.ts` and `checks/processing-ui-browser.ts`. Their browser installations and profiles are test-only and must never be release assets.

## Remaining acceptance and tuning

1. Test authenticated Janitor and Chub workflows against real source responses in an explicitly selected test installation. Current results establish scheduling and cancellation behavior, not live-site latency or Cloudflare compatibility under overlap.
2. Measure memory, CPU and cold-start frequency on an actual modest desktop. Phone viewport checks do not validate hosting on Android/iOS; phone-hosted compatibility remains deferred as requested.
3. Tune the two request limits and idle timers from measurements. There is no automatic hardware detection, global RAM governor, or claim that Efficiency makes an unsupported phone browser runtime work.
4. Shared raw metadata across badges, scans and previews is not implemented in this prototype. A canceled two-card presence batch may repeat its first card after resuming. Existing completed preview caches still work.
5. Queue priority is bounded but not an aging/fair-share policy. Sustained interactive demand from several clients needs a load test before choosing fairness rules. Gallery display requests and account writes retain their existing lifecycles; cancellation handles currently cover card/attachment and browse jobs plus automatic scan tasks.

The existing release ZIP SHA-256 was rechecked unchanged:
`2611651A34EB69E8446746BC717B14A1035715F13B3ECAB2BCE4752C6288683B`.

---

## Original investigation (baseline, preserved)

The remaining text describes the original Beta V0.1 implementation and the larger proposal. The implemented subset and its limits are stated above.

# Character Browser processing and browser scheduling

Investigation for backlog item 6, 2026-12-11. This is a design proposal against the current Beta V0.1 source. No production implementation, build, deployment, extraction-policy change, or Lumiverse host modification was made. Offline observations are distinguished from proposed behavior below.

The recommended approach is two reusable Janitor read tabs, a separate extraction task, and a scheduler that gives user requests priority over automatic discovery. Chub and Saucepan need the scheduling improvements too, but generally do not need more tabs. Fix admission and cancellation first: adding tabs alone leaves several of the confirmed waits in place.

## What the current implementation actually does

| Layer | Observed behavior | Effect |
| --- | --- | --- |
| Frontend | One browse read and one info read per source. A closed preview is removed visually but its read stays in `reads`. | Opening card B waits for closed card A's job to finish. |
| Frontend background work | Lorebook scanning processes up to two cards per batch and stays active while the source panel is active. Opening a preview does not deactivate that work. | Scanning continues behind the preview. Modal visibility is not a scheduling signal. |
| Native service admission | Lorebook presence checks hold both `:info` and `:account-change`; preview jobs need `:info`. Contention is rejected rather than queued. | A background scan can produce a busy error for a user click, including on direct-request sites. |
| Preview cache | The cache is consulted inside the job, after the resource checks. Current limits are 60 seconds, 48 entries, and 8 MiB. | Even a valid cached preview can be rejected by unrelated background work. |
| Janitor read session | `CatalogSession.read` chains all reads. Normal browsing uses `context.pages()[0]`; `BrowserManager.withBrowser` also rejects concurrent calls. | Browse, metadata, favorite reads, and preview reads cannot be made concurrent simply by removing one lock. |
| Janitor during extraction | A read can borrow a dedicated page in the extraction context. Reads still serialize with one another. Extraction shutdown can close the borrowed page; the session retries that read in a new browsing context. | Some overlap already works, but a late preview can incur a browser restart and a repeated read. |
| Chub browser access | Gallery and linked-lorebook requests share a warm page and call `page.evaluate(fetch)` without navigating it for each request. Startup is shared and active reads are counted. | Multiple independent requests already overlap; another full Chub page is usually unnecessary. |
| Native messaging | Wire exchanges are serialized, but `begin` schedules asynchronous source work and returns a pending handle. Separate requests poll independently. | The transport is not a single browser-operation queue. Removing its serialization would risk credential exchanges without addressing the main problem. |
| Display | `previewLoading.ready` waits for cover and visible artwork decoding before revealing the reader; after six seconds it offers Show preview. | Slow images can look like a blocked card even after the backend has finished. Tabs cannot remove this delay. |

Source anchors: [frontend preview ownership](extension/src/frontend-native.ts:399), [frontend read dispatch](extension/src/frontend-native.ts:591), [lorebook scan loop](extension/src/browse-panel.ts:381), [service scan reservation](helper/src/services/card-pulls/service.ts:101), [service admission](helper/src/services/card-pulls/service.ts:372), [preview cache lookup](helper/src/services/card-pulls/service.ts:466), [Janitor read serialization](helper/src/services/card-pulls/catalog-session.ts:4), [Janitor page reuse](helper/src/services/card-pulls/basic-engine.ts:391), [browser manager](helper/src/services/card-pulls/vendor/capture.js:283), [Chub browser access](helper/src/services/card-pulls/chub-gallery-access.ts), [native protocol](helper/src/native-protocol.ts:30), and [artwork display gate](extension/src/preview-loading.ts).

The two-card Janitor lorebook batch can perform two sequential metadata requests with 12-second request limits. That is a potential wait budget, not a measured 24-second slowdown; navigation and session checks are separate. Pausing only between batches would still allow a user click to wait too long.

## What was verified

The isolated service fixture populated a preview cache, held an unrelated lorebook scan open, and requested that cached preview again. Janitor, Chub, and Saucepan all rejected it with the busy-source message. After releasing the scan, each returned the original cached value without another source read. The fixture made zero network requests.

A separate frontend fixture opened card A, held its job response, closed A, and opened B. Only A had been requested while its old response was held; B started after A finished. No cancellation command was sent. This confirms wasted waiting rather than a source-site refusal.

A direct `CatalogSession` fixture also confirmed that the preview callback cannot start until the held background callback completes. Existing focused tests passed: 33 tests, zero failures. These cover current cache scoping, source routing, session reuse, extraction overlap, Chub browser access, and native-runner lifecycle; passing them does not validate the proposed scheduler.

Reproducible scripts are in `../../checks/processing-investigation.ts` and `../../checks/processing-frontend-investigation.ts`. Results and test log are in `../../outputs/processing-investigation/`. An additional disposable Camoufox probe was prepared, but the development shell could not resolve the pinned browser installation and stopped before launching. No browser was downloaded and no live profile was used. This does not establish whether the live Lumiverse runtime can locate its separately installed browser.

Multi-page support is documented by Playwright: a context can contain multiple active pages without bringing each to the foreground. [Playwright pages](https://playwright.dev/docs/pages#multiple-pages). Its persistent-context documentation also prohibits multiple browser instances using the same user-data directory. [Persistent contexts](https://playwright.dev/docs/api/class-browsertype#browser-type-launch-persistent-context). The project pins its own Camoufox and Playwright versions; the actual packaged runtime still needs the disposable integration test before implementation is considered validated.

## Which work belongs where

| Task | Proposed execution | Scheduling |
| --- | --- | --- |
| Janitor search, feed selection, pagination | Browse tab | Explicit searches outrank automatic pagination; obsolete queries are discarded. |
| Janitor lorebook-presence scans and tile media badges | Reuse the browse tab between navigations | At most one background work item; yield between individual cards. Pause new work while a preview is open. |
| Janitor card preview | Interactive tab | Reserved capacity for user clicks; it must start while a browse request is still in flight. |
| Janitor attached lorebook or script preview | Interactive tab | Same preview lifetime. Keep the current access and attachment checks. Only the latest selected attachment remains wanted. |
| Janitor heart state and like/unlike | Interactive tab with separately coordinated writes | Do not navigate the tab while another request needs its DOM. Writes remain explicit, serialized, and are never replayed on an uncertain response. |
| Janitor normal greetings | Already returned preview data where available | No extra tab or source request for content already received. |
| Janitor explicit chat-based greeting retrieval | Dedicated short-lived operation, coordinated with extraction/account state | This can create a chat and records a receipt. It is not an ordinary cancelable read. Retain the present coordination initially. |
| Janitor extraction | Its own page and operation | Continue an active extraction while the user previews. Preserve account restoration and cleanup; never navigate or close its page to satisfy a preview. |
| Chub browsing, character detail, ordinary download, heart | Direct requests | Prioritized request pool; no browser tab needed. |
| Chub galleries, linked lorebooks, gallery badges | Existing shared browser page | Reserve foreground capacity. Suspend new badge work while viewing a preview; no extra page per book or image. |
| Saucepan browsing, detail, lorebooks, galleries, hearts, downloads | Direct requests | Same priority policy. Chapter reads already have three workers; make those workers share the provider request budget. |
| Sign-in / account replacement / sign-out | Existing account window or supported token flow | Exclusive account transition for that source, after safely draining incompatible work. Other sources remain usable. |
| Thumbnails and full-size images displayed in Lumiverse | Existing remote-image/display path | Separate from metadata work. Do not make browser-tab availability a prerequisite for image decoding. |
| Saving completed imports and reading download status | Existing native/host path | Continue independently; a preview must not stop saving or completion polling. |
| Datacat | Remains unavailable | No speculative browser allocation or requests. |

Janitor would normally have one tab while browsing and a second created on first preview. Reuse these tabs instead of opening a new tab for each card. Extraction can temporarily add a third task page. A brief replacement/cleanup page can be necessary; budget it explicitly rather than opening unbounded tabs. Chub retains its own isolated browser profile and typically one content page. These counts are a proposed starting limit per owned session, not a claim about total operating-system processes or RAM.

The browser is real Camoufox running on the Lumiverse server. These are internal automation tabs, not new tabs on the user's phone. Another tab does not duplicate the installed browser package, but it does consume memory and CPU. Exact overhead has not been measured.

## What happens when a card is opened

1. Open the preview shell immediately and mark its interaction active before scheduling source work. Pause new automatic browse-page loads, lorebook-presence scans, tag enrichment and tile-badge requests belonging to that view.
2. Check the rendered-preview cache before taking a browser/page slot. Validate the user, source, account generation, character identity and content-filter scope first. A hit is returned immediately through the existing host transport.
3. On a miss, dispatch the selected card through the interactive lane. An already-running browse request may finish independently on the browse tab; it must not own the preview slot.
4. Reuse a ready, trusted Janitor page for metadata fetches where possible. Navigate to the character page only when needed, including the current missing-greeting DOM fallback. Prove this against real source responses before replacing the existing navigation path.
5. If a background check already requested the same metadata, promote and share that pending read. Do not issue a duplicate merely to call it high priority. If it is obsolete or stalled, cancel it safely before replacement; the replacement follows normal retry limits.
6. Keep the background pause throughout the preview, including its gallery and lorebook views. Preview rendering, requested images and downloads continue normally. Pausing means not starting more automatic tasks; it does not freeze the browser process.
7. On close, detach the preview's subscriptions, cancel unused reads, and resume the scan only if its source, filters, query and page generation still match. Preserve completed card checks, cursor and match goal. Do not restart scanning from page one or consume its failure budget for a scheduling pause.

Rapid A-to-B preview changes should be a single handoff: cancel or detach A, make B current, and keep background work paused between them. A canceled response may never repaint B. Reopening a completed cached A should not wait for B's unrelated work.

## Scheduling and cancellation rules

Use a small scheduler per authenticated user/source account, separate from the browser session owner. Give task types explicit meanings instead of treating all `info` work as interchangeable. The backend should derive priority from validated operations, not accept arbitrary priority or arbitrary URLs from the frontend.

Priority applies to queued work: active account restoration/cleanup must finish; a current card or selected attachment outranks automatic scans; an explicit browse search outranks automatic pagination and decorative badges. Downloads retain their own queue and progress watchers. A click should not restart, starve, or cancel an already-running extraction.

Keep one active automatic metadata task per source, with work units no larger than one card. Two IDs can still share a transport envelope, but the backend must yield between IDs and return completed results. Add explicit `deferred` and `canceled` outcomes. They are not failed requests, absent lorebooks, or reasons to increment the existing unknown-result streak.

For direct requests and Chub's browser fetches, a reasonable first experiment is a total application-request budget of four per account/source, with at most one automatic discovery request and one slot unavailable to background/download work so a foreground read can start. Existing chapter workers can use up to three permits, not three new workers per concurrently open book. These are tuning candidates, not tested optimal numbers. Ensure nested operations do not reserve an outer permit while waiting for inner permits, which would deadlock. Page subresources are separate from application-request counts.

Reserve bounded queue space for interactive work. Keep only the newest queued query per view and latest preview/attachment selection. Do not accumulate dozens of obsolete card reads. Keep manual requests from another frontend session usable; one user's phone preview should not indefinitely suppress a second client's deliberate search. Automatic discovery can pause across a shared account while interactive demand exists, with fair resumption when it ends.

The backend already receives an authenticated frontend session identifier in `helper-backend.ts`. Use that trusted identifier to own read handles and preview activity. A short renewable interaction lease, released on close and expiring after a disconnected client stops renewing it, avoids a permanent pause after a mobile connection loss. Do not trust a frontend-supplied user identity or let one client cancel another client's request.

Cancellation needs to reach the actual source operation. Currently native `release` only forgets completed protocol results; it does not abort a pending read. Add a read-only cancellation command, propagate an operation signal through controller/service/adapters, and settle or invalidate the old job. Browser `page.evaluate` fetches need an explicit per-request abort mechanism; a host-side promise timeout alone does not stop them. Closing a uniquely owned read page is a fallback, not a way to cancel work on Chub's shared page. Shared requests have subscribers: abort only when no valid consumer remains.

Classify read-only work by operation, not HTTP method alone. Saucepan search and portrait-list requests use POST but are reads. Like/unlike, chat creation, sign-in, extraction and import writes have different cancellation and retry rules. A canceled read never automatically retries as part of context recovery.

## Browser lifecycle and extraction boundaries

Introduce a session owner that is responsible for opening one persistent context per profile, allocating explicit page roles, and retiring the context. Its startup promise must be shared. Each task holds a page lease; idle cleanup closes only a session with no active leases or pending critical cleanup. Keep the current roughly 60-second idle policy initially and measure before extending it. Evict unused pages separately from the account's browser session.

All existing `pages()[0]` assumptions on affected paths need replacement with owned page references. Login validation must inspect the intended page, not whichever tab happens to be first. A failed browse navigation should replace that browse page, rather than `closeBrowse()` disposing the interactive page too. Context-wide failures still invalidate all its pages in a controlled way.

Keep the verified request guard and page permissions. Browser routing disables the normal HTTP cache, and page routes take precedence over context routes, according to the [Playwright routing documentation](https://playwright.dev/docs/api/class-browsercontext#browser-context-route). Therefore adding tabs is not a reliable way to obtain a browser disk-cache speedup. Retaining loaded pages and bounded application data caches is more relevant. Do not remove routing to enable HTTP caching, or use a broad page `route.continue()` that bypasses an intended context restriction.

For the first implementation, keep the distinction between the normal read context and capture context. When extraction starts, the session owner drains or safely cancels read work before releasing the profile and opening the capture context. Preserve the existing ability to borrow a read-only page from a ready extraction context. This can still involve a bounded startup transition; it should not be described as instant preview access during every phase.

The owner must also fix extraction completion: restoration and the extraction result should finish without waiting for an unrelated preview, while context disposal waits for outstanding read leases or explicitly migrates an idempotent read once. Do not close the context under the preview and then silently re-run canceled work. Do not make a completed download appear unfinished merely to keep its browser alive.

A later unification of the read and capture context may avoid those restarts, but it is a larger change because the capture context installs different request rules, capture callbacks, and persona overrides. It is not required to solve browse-versus-preview contention. Avoid silently broadening ordinary read pages to capture privileges as part of this performance work.

Separate tabs share account state. Keep login/logout, token replacement, temporary chat workflows and extraction settings restoration coordinated. Do not run two extractions against the same account in parallel. Capture callbacks and non-rate-limit errors must be attributed to the owning extraction page; an unrelated preview's private-page error must not fail a download. Rate limiting is different: a provider 429 should pause new work for the relevant provider/account regardless of which tab observed it. Preserve the existing download cooldowns and extend equivalent awareness to read scheduling without retry storms.

## Cache and request efficiency

Move valid rendered-preview hits ahead of browser admission while retaining authorization and account-generation checks. Keep the current TTL initially. Increasing it does not fix a cache that cannot be reached. Return fast completed preview jobs inline when possible, following the existing bounded inline-catalog pattern, and retain polling for slow jobs. Avoid tying preview completion to the general maintenance loop.

There is also duplicated metadata work: Janitor's lorebook check, chat-image badge and preview each call `fetchCharacter`; Chub lorebook presence and card previews fetch the same full-character endpoint; Saucepan presence and detail read the same companion endpoint. A bounded, short-lived, account-scoped metadata read can supply several derived facts. Prefer metadata already present in browse results before requesting more. Reuse only the actual fields present; a boolean lorebook cache entry cannot stand in for full card details.

Key pending and saved data by authenticated Lumiverse user, source-account generation, canonical resource and relevant content filters. Account mutation invalidates old pending work as well as saved values. Recheck generation immediately before delivering a cache hit or source result. Source logout/expiry, refresh and content-filter changes must not leak old results into a new account/view.

Keep preview metadata separate from export authorization. This proposal does not reuse cached privacy decisions to authorize downloads or expose attachment code, and does not change the deliberate absence of a completed raw lorebook/script cache. Duplicate in-flight reads can be shared when their authorization scope matches.

Pause speculative metadata when the drawer or document is hidden; restart only current work on return. Do not fetch complete previews for every tile or create tabs for thumbnail downloads. Optional badges should not create an extra Janitor browser when none is warm, preserving the existing rule.

Finally, instrument and consider a separate display change: show available text and controls while artwork finishes loading, or bound the initial artwork wait. This is outside the browser scheduler itself and should be reviewed as a UI behavior change rather than claimed as a benefit of multi-tab processing.

## Delivery order and acceptance

1. Fix cache admission, distinguish automatic scans from interactive reads, and propagate preview activity so scans actually pause. Add structured defer/cancel results and account-generation scoping. This benefits all three available sites without a new browser tab.
2. Add read cancellation and latest-selection behavior end to end. Include the frontend's local lorebook wait loop, native jobs, browser fetch cancellation, and stale result suppression. Preserve write and download semantics.
3. Add the two Janitor read-page roles and lifecycle leases. Exercise browse failure isolation, idle cleanup, extraction borrowing and retirement, without changing extraction policy or host code.
4. Share duplicate metadata requests, enforce request budgets across nested workers, and refine inline result delivery. Tune only after measuring. Evaluate the artwork display gate separately.

Before release, require these scenarios to pass:

- A cached preview is returned while an unrelated source scan is held indefinitely, with no new browser/source request.
- An uncached Janitor preview starts on its own page before a held browse navigation is released; both pages keep the correct identity.
- Opening a preview stops new scan and badge dispatch; the one already in flight may finish. Closing resumes the same scan without duplicates, changed filters, or extra failed-check counts.
- A-to-B-to-C clicks during slow reads show only C; unused reads are canceled, and no stale callback clears C's lease.
- Switching or closing lorebook pages cancels unused chapter work and frees foreground capacity without losing valid results requested by another client.
- Two clients on one account and two separate users preserve ownership, fairness, cache isolation, and their independent download status updates.
- Extraction creation, capture, settings restoration and cleanup remain correct while a preview is open. Extraction completion does not close the preview or wait for it to display images.
- Sign-in/out, expired sessions, browser crash, rate limits, disconnect/reconnect and idle eviction leave no stuck lease, leaked page, retry storm, or post-logout cache result.
- Chub gallery/lorebook requests and Saucepan chapter workers obey the total provider budget while explicit requests remain responsive.
- Slow artwork is identified separately from queue time and source time. No source-specific latency claim is made from a local fixture.

Measure click-to-shell, queue wait, browser startup, navigation, source request, native transfer, and data-visible/artwork-visible times separately. Compare warm versus cold caches and browsers, ordinary browsing versus scans, and extraction overlap. Track page count, process memory, duplicate request count, cancellation completion, and p50/p95 latency. Log operation types and opaque IDs rather than tokens or card text. The useful success criterion is removal of unrelated waiting; external source latency, sign-in challenges and image delivery remain variable.
