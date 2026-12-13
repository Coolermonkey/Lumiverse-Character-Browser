# Beta V0.1 audit — 2026-12-11

The approved processing modes, Following feeds, preview spacing and disclosure changes are merged into this candidate. Three independent agents reviewed the frontend, source integrations and native/runtime paths; the primary agent reviewed the merge, cache fix and release packaging. This update creates a local Beta V0.1 package. It does not deploy to live Lumiverse, reset user data, change extraction policy or modify host source.

## Findings

### A1 — P2: canceled background gallery reads could fail an opened gallery — fixed

Opening a preview cancels background checks. A foreground Chub gallery could share the background request's pending cache promise, inherit its cancellation and fail with `READ_DEFERRED`. Cancellation also entered a 15-second failure cooldown, delaying resumed Janitor/Chub badges.

The shared [badge cache](extension/shared/badge-cache.ts) now tracks request ownership and cancellation, replaces canceled work, retries a foreground join once after preemption and excludes intentional cancellation from failure cooldown. Retiring requests cannot overwrite or remove their replacement. Normal deduplication, provider-error cooldown and account isolation are retained. The helper mirror is synchronized. Five [regression cases](extension/tests/badge-cache-cancellation.test.ts) cover the failure and its races.

### A2 — P2: an optional avatar's HTTP 403 can discard a complete card — fixed in December 12 follow-up

The direct-source avatar reader in [native service](helper/src/services/card-pulls/service.ts:73) uses the same fetch wrapper as required card data. [Download safety](helper/src/services/card-pulls/download-safety-runtime.ts:22) records every 401/403 in that context as a fatal source access failure. The adapter catches the optional avatar error and says text/lore remain available, but the later safety assertion rejects the capture and pauses the source.

Reproduced with the actual Chub adapter and safety runtime using mocked responses: successful definition plus avatar 404 keeps the card and warning; successful definition plus avatar 403 fails the capture and records an access pause. This predates V0.1's Following work. Saucepan/Datacat use the same optional-media wiring, but their full paths were not separately reproduced.

The December 12 follow-up gives optional avatars a request-specific fetch path. Image 401/403 responses preserve authorized card text and lore, with the existing missing-image notice. Required data still uses the strict fetch path. Cancellation, 429 and explicit Retry-After waits remain fatal to the download. There is no alternate-endpoint retry. Native-service regressions persist Chub, Saucepan and Datacat cards with missing/denied avatars and verify required-definition failures, concurrent requests, cancellation and cooldowns. Janitor's public-avatar callback uses the same optional-media fetch; browser extraction acceptance remains outstanding. See source/FIXES-2026-12-12.md in the packaged follow-up.

No other confirmed release-blocking or security finding was established in the reviewed paths. That is a bounded audit result, not a guarantee that every provider or browser scenario works.

## Scope

- Frontend: draft/apply/cancel filters, tag selection and focus, sort persistence, character-link search, Following, sign-in/setup, previews, galleries, cancellation and reader/disclosure layout.
- Sources: supported URL validation, request boundaries, account-scoped caches, pagination/filtering, source conversion, lorebook privacy, downloads and optional media.
- Runtime/security: queues, page ownership, extraction overlap, client/user cancellation isolation, expiring preview leases, account transitions, native transport/initialization, credential handoff, browser download verification and request/storage validation.
- Release: synchronized shared modules, all five bundles, source/runtime correspondence, complete source allowlist, unchanged extraction profile, no runtime account/profile/cache data in the ZIP, and per-file archive hashes. Previous candidate and ZIP are backed up.

## Verification

The final totals and artifact hashes are recorded in `verification.json` and `SHA256SUMS.json` at the package root. Detailed workspace evidence is in `outputs/beta-v0.1/audit`.

- Final complete offline suite: **1,677 passed, eight existing retired skips, zero failures**, including the five new cache-cancellation regressions. One legacy private-fixture test remains excluded by the documented standard runner.
- Focused agent checks: 60 frontend tests, 101 source tests, two optional-avatar reproduction cases, 30 cache/processing checks and 108 runtime/security tests passed. These overlap the full suite and are not added to its total.
- All five release bundles built with shared-mirror and portable-path checks.
- Merged-candidate Edge fixtures passed at 320, 390 and 1280 pixels, UI scales 1 and 1.5, including reduced viewport height, footer bounds, keyboard disclosures and no horizontal overflow or JavaScript errors.
- Efficiency/Performance settings saved and restored at all three widths. Browser fixtures used disposable pages and blocked external traffic.

## Acceptance gaps and exclusions

- Authenticated Following feeds and real-source concurrent browsing/preview/extraction still need live acceptance. Endpoint and scheduler fixtures do not establish live-site latency or Cloudflare compatibility.
- Physical iPhone keyboard/touch behavior, low-end server memory/CPU/cold-start costs and sustained multi-client queue fairness remain unmeasured. Phone-hosted servers remain deferred until after beta launch.
- Automatic destination folders and saving source images into Lumiverse's native gallery remain design-only: the current vanilla extension API lacks the necessary writes. No host workaround is included.
- Following keyword/tag filters operate on loaded feed pages; an empty filtered page can still have later results. Initial Chub Following reads can require multiple requests to load the followed-creator list.

Individual audit reports and reproducible evidence are preserved under `work/browser-performance-lab/checks/audit-v01-*`; the merged fix and tests are in this source package.
