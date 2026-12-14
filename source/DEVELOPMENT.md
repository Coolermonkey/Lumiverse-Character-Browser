# Developing Character Browser Beta V1

The display label is **Beta V1**. Build `1.0.0-beta.3` uses `jar_card_pulls` for all installations so Lumiverse can find its original account storage. Imported character and lorebook metadata retain their original keys for recovery. Keep `extension/package.json`, `extension/spindle.json` and `helper/package.json` aligned. Keep both copies of `spindle.json` identical, including the `github` and `homepage` links to [Lumiverse-Character-Browser](https://github.com/Coolermonkey/Lumiverse-Character-Browser). Settings reads `displayVersion` from the extension package. Update the manifest description and the settings test when changing the display label.

Build the UI, backend and native helper together. The build and test commands leave Lumiverse and installed user data alone. For installation and supported sites, see the [user guide](README.md).

## Build

For a fresh source copy, run `bun install` once in `helper` and once in `extension` to install their declared dependencies. Then, from `extension`, run `bun run build`. The compatibility entry point `bun checks/build.ts` from the repository root invokes the same implementation in `extension/scripts/build-extension.ts`.

The build creates five files in `extension/dist`: `backend.js`, `frontend.js`, `native-service.js`, `native-runner.mjs`, and `native-browser-worker.mjs`, plus `native-assets/retrieval-guard`. It verifies shared mirrors, packages portable guard paths, and rejects retired extraction code in each bundle. Keep the extension package, spindle manifest, and helper package versions aligned.

For a clean staging build, call `buildExtension(absoluteOutputDirectory)` from the same build module. This avoids deleting or replacing a running installation. Native runtime/profile/storage directories are never build inputs or release assets.

## Shared source contract

`extension/shared` is authoritative for common `.ts` and `.js` files. Corresponding helper copies live in `helper/src/services/card-pulls`. After changing common code, run `bun run sync:shared` from `extension`, review the result, and run the relevant tests against both entry paths. `bun run check:shared` performs a read-only check; every build also checks it and fails on drift or a missing copy.

Review both copies when changing the seven files excluded from synchronization.

| File | Reason |
| --- | --- |
| `download-safety-runtime.ts` | Native private-definition failure policy |
| `lore-cleanup.ts` | Extension compatibility with saved version 8/9 cleanup plans |
| `model.ts` | Historical tagger references retained during host imports |
| `public-lore/policy.js` | Runtime-specific policy configuration |
| `service.ts` | Runtime wiring, persistence and integration |
| `store.ts` | Different storage adapters |
| `vendor/browser.js` | Native setup/profile integration |

`extension/shared/lore-tagger` is historical extension-only compatibility code. Helper-only adapters, such as `sign-out.ts` and `vendor/browser-profile.js`, remain helper-owned. The exceptions and check are defined in `extension/scripts/shared-mirrors.ts`; do not add an exception merely to silence an accidental mismatch.

## Verification

From `extension`, `bun run test` runs the complete offline suite, including helper tests. You can also run this command from the repository root.

```powershell
bun test --preload ./checks/offline.ts --test-name-pattern '^(?!supplied Axiom source roundtrips exactly through a saved response without execution$)' ./extension/tests ./helper/tests
```

The standard runner excludes one test that needs a separately supplied private fixture. Run it explicitly when that fixture is available. Eight old advanced-UI tests are marked retired; retained planner/cleanup tests protect historical behavior and saved-data compatibility but are not evidence that those paths are shipped.

Prefer focused regression tests for behavior changes, then the full suite and complete build. Native session lifecycle tests cover recovery/eviction, source tests cover identity and account isolation, and frontend tests cover startup gating and asynchronous image/badge behavior. Offline preload rejects global fetch; it is not an OS network sandbox. Network transport fixtures must use mocks or disposable loopback servers, never existing services or user sessions.

The release ZIP includes `jar_card_pulls/repo`, source, licenses and installation instructions. Pinned packages are listed in the manifests. Exclude `node_modules`, browser profiles and binaries, user storage, credentials, captures and host files.

Use `verification.json` in the ZIP for the build and test results. Live accounts, mobile input, a clean browser installation and sustained multi-client use need separate checks.

## Preview and extraction

### Automatic JanitorAI greetings

The character description becomes visible before a missing opening or missing greeting positions trigger the existing Janitor chat reader automatically. Complete public greetings, including an intentionally blank final scenario, skip this request. The current tab and greeting position stay selected; closing the preview cancels waiting or active work. A failed or partial read exposes Retry loading greetings without automatically replaying an uncertain chat-creation request. The Greetings section explains that loading can create a chat in JanitorAI history. It does not send a chat message or generate a model response.

The native route reports a dedicated preflight contention code while other Janitor work owns the required slots. Only that code is retried automatically, with a 60-second waiting limit. Once started, the existing request timeout applies. Completed results use a separate bounded, 60-second cache; account changes invalidate it. Up to 48 recent runtime request identities reuse their own chat receipt after cache expiry, cancellation or reopening, including uncertain creation. This reuse ends on account invalidation, runtime restart or eviction; it is not a permanent guarantee of one chat per character. Partial results remain retryable with the same receipt.

### Preview cache and favorites

Card details from JanitorAI, Chub.ai and Saucepan are cached in memory for 60 seconds from completion. The cache separates Lumiverse users, sites, card IDs and content-rating settings, deduplicates overlapping reads, and returns independent copies. It retains at most 48 previews / 8 MiB across users. Expired entries are removed on the next read; least-recently-used entries are evicted when either limit is reached. Nothing is persisted to disk.

Account status changes, sign-out, login, Datacat connection actions and a source's catalog refresh invalidate its preview cache. Explicit preview Retry bypasses it. Superseded requests cannot repopulate cleared entries. Failed reads are not cached. Datacat refreshes its underlying metadata whenever the preview cache misses, avoiding a second stale cache layer. Extraction, exports, attachment-page reads, favorites and gallery access retain their independent access checks.

Browse cards become interactive as soon as their metadata and required filters are ready. Portrait loading keeps a spinner inside the image area; it no longer hides the title and controls or prevents clicking them. Load more completes when matching cards are available, without waiting for images. Existing lazy image loading and source filters remain in place.

The Janitor preview heart now uses the existing signed-in browser session. It reads current status from `GET /hampter/favorites/myfavorites/:characterId` and the optional count from `GET /hampter/favorites/character/:characterId/count`. Explicit Like and Unlike use `POST /hampter/favorites/favorite` and `POST /hampter/favorites/unfavorite`, each with only `{characterId}`. Already matching states do not produce another write. A fresh status read must confirm the change; an empty successful POST response is insufficient.

Only the exact intended card/operation POST is admitted temporarily on the preview page, once. Normal catalog policy stays read-only. Browser recovery never resends a possibly completed write, and the heart UI rechecks status after an uncertain result. Account changes exclude ongoing favorites, Janitor browser ownership remains isolated between users, and attempted writes invalidate that user's Janitor preview cache. Like status itself is never taken from the one-minute preview cache.

### Basic extraction

`extension/shared/basic-engine.ts` and its helper mirror own the active Janitor engine. `service.ts` imports that engine. Old `engine.ts`, planner modules and standalone tests are retained as inactive development references; all five production bundles are checked to reject their active engine/planner/model implementations. Ordinary import-repair code also uses the word “recovery”; it remains required and is not lore extraction. Shared files are checked for unintended drift before every build; the intentional runtime exceptions are documented in the shared source contract above.

Both `extraction-profile.ts` files define the build-time policy. The basic extractor retains `allowHiddenDefinition: true` for authorized owner access and `advancedRecovery: false`. Account settings and RPC arguments cannot override the policy.

Basic extraction preserves owned-resource cleanup and interrupted profile restoration. Cleanup failure is visible and prevents a ready hidden-definition result. Browser access/interception guards remain required. No private account state, runtime bindings or captures are copied by the installation script.

## Browsing and scheduling

Applied tags survive sort changes. Wide desktop panels place Sort by, Tags and Filters next to search. Sorting applies immediately outside the filter editor. Tags and Filters share draft changes until Apply filters. Dismissing the editor drops unapplied edits. Mobile uses the combined panel. Choosing a tag leaves the keyboard closed.

Janitor badge scheduling now waits only for relevant Janitor work. Queued refreshes for inactive sources and slow Chub requests no longer prevent visible-tile checks. Browser-busy replies carry an explicit deferral flag so they do not consume the three-attempt failure budget.

See [browser scheduling](BROWSER-SCHEDULING.md) and the [developer benchmark](BROWSER-BENCHMARK.md) for limits and measurements. The [processing proposal](PROCESSING-DESIGN.md), [earlier audit](AUDIT-V0.1.md) and [backlog review](BACKLOG-7-11.md) are historical records.

Default folder assignment and native gallery import depend on additional host APIs. Phone-hosted servers remain unverified. A phone connected to a desktop server uses that server's browser.

## Download completion updates

Each queued download has a separate status watcher at the existing 1.5-second cadence. The general maintenance loop no longer blocks those checks on account, safety or state requests, and one site's pending status response cannot hold up another site's finished download. Watchers start when downloads are created or restored, avoid overlapping checks for a job, retry failed acknowledgements, and stop on disposal. This only queries local job status; it does not retry source extraction.

Acknowledged job IDs are retained in a bounded set to filter late state/list responses. State snapshots with an older queue revision cannot clear newly tracked downloads. The regression scenarios in `extension/tests/download-completion.test.ts` exercise automatic completion without extra clicks, blocked state and other-site status requests, stale snapshots, acknowledgement retry, cancellation and disposal. Two blocked-response cases failed before the fix. These reproduce completion-path weaknesses; the exact pending request in the reported mobile incident was not recorded.

## Basic extraction reliability

Canonical UUID grouping prevents duplicated network requests and saved script rows. When a lorebook lookup returns an explicit script, the basic engine passes its original response to the existing strict script parser; it never executes it or relaxes identity/type/structured-lore checks. Ambiguous legacy payload types remain rejected. Aggregate script limits are 4 MiB of source and 8 MiB for the entire serialized results array, including skipped rows and metadata.

Ordinary attachment collection allows up to 64 lorebook requests, 60 seconds for the pass, 30 seconds per request, 16 MiB per response and 32 MiB of accepted response bodies. Requests use the existing abortable streaming reader with strict UTF-8. Completed books survive later limits or unreadable books; remaining books are explicitly missing. Cancellation and rate limits still stop extraction through the existing queue. These bounds are not evidence of live provider throughput or support for every unusually large export.

Sender retirement has a separate five-second deadline. A cleanup page is prepared before the sender is closed; a stalled preparation gets one bounded fallback. Abort signals prevent late replacements from changing the page used for restoration. If no cleanup page is available, owned chat/persona/settings cleanup is explicitly reported incomplete and the settings recovery record is retained. This bounds sender retirement, not every possible browser-process shutdown failure. Experimental recovery algorithms and public-beta policy are unchanged.

The direct-attachment tests cover both runtime copies, reused script fidelity, conflicting IDs/types, duplicate identities, request/time/byte budgets, valid large books, malformed UTF-8, actual fetch aborts, rate limiting, and late page retirement.

## Browser integrity and credentials

The approved browser catalog is `helper/src/browser-integrity.ts`. Setup resolves the current name of GitHub repository 834082440 and verifies owner ID 72637910. It requests the pinned version tag only. For a future upgrade, review the version, filenames, all six platform digests and compatibility with the pinned Camoufox library. Update the catalog and both browser launch adapters together. Run the integrity tests and a clean install before publishing. The installer rejects missing or changed digests before calling Camoufox's byte-verifying extraction path. `helper/tests/browser-integrity.test.ts` checks platform selection and exercises the installed library against matching/corrupted fixture ZIPs in an isolated cache, without downloading a browser.

Native Chub/Saucepan credentials use the fixed slots in `extension/src/credential-wire.ts`. The host adapter calls only the current user's enclave. The native adapter keeps an in-memory snapshot and queues writes on the existing serialized request/poll transport; acknowledgements do not use a recursive host call. Failed writes poison that source until reconnect, and retirement waits for an outstanding enclave write before permitting a replacement runner. Null records are retained as sign-out tombstones to prevent interrupted legacy cleanup from restoring old tokens.

Migration cleanup follows host write/read-back verification and only removes the migrated entries. Standalone helper compatibility and unrelated Datacat records retain the legacy vault adapter. Keep migration, account separation, failed writes, timeout, disposal and the actual disk adapter covered when changing this protocol. The entire backend/service/runner bundle set must be rebuilt together.

## Browser setup and user storage

Setup downloads the pinned Camoufox 158.0.1-beta.41 build using the installed package's installer. Repeated requests share an installation and a process lock prevents concurrent installers. Readiness checks the actual selected executable. Browser binaries are shared within this extension installation; profiles, credentials, and downloads remain user-specific. Janitor browsing requires the integration and sign-in. Chub token sign-in can work without it; Chub password sign-in, galleries and linked lorebook previews use it. Saucepan sign-in uses it, and browsing/download availability depends on the source's access requirements.

New browser downloads require the approved platform-specific SHA-256 digest before the installer may extract them. Missing or changed release digests stop setup. Existing browser installations are left in place; an ordinary status check does not re-download or claim to reverify an existing installation.

Native Chub and Saucepan tokens are stored in Lumiverse's per-user encrypted enclave. On first startup, existing helper-vault entries are copied and read back before those entries are removed; unrelated vault data is preserved. Interrupted migration resumes using the host copy, including a durable signed-out record. Later saves wait for host acknowledgement. If the host secret store cannot be read or written, the operation fails without falling back to local token storage. Janitor's browser profile and cookies are unchanged. This centralizes credential handling; it does not protect against a compromised operating-system account. Older builds do not read the new enclave records and may require signing in again if downgraded.

Use Lumiverse 1.3.0 with native runner support and grant the extension's Native execution permission. A fresh Lumiverse account now initializes automatically without a helper pairing, bootstrap file, or migration marker. Its stable account ID is derived from the authenticated Lumiverse user ID. Fresh data and vaults live separately under `native-runtime/fresh-users/<account>/data`. Existing migration bindings continue to use their original account and `native-runtime/data`. Mismatched bindings, incomplete migrations, corrupt bootstrap files, and orphaned legacy data stop startup without resetting or adopting that data.
