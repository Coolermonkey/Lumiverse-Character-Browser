# Backlog 7–11 status

Prepared 2026-12-11 in `browser-performance-lab`; the approved implementations are now merged into the Beta V0.1 candidate and release ZIP. No live deployment, Lumiverse source edit, or user-data reset.

## Status

| Item | Status |
| --- | --- |
| 7. Default import folder | Design prepared; blocked by vanilla Spindle API support. |
| 8. Save source images to native character gallery | Design prepared; blocked by vanilla Spindle API support. |
| 9. Following | Included for JanitorAI, Chub and Saucepan. Fixture-verified, not authenticated-site accepted. |
| 10. Preview spacing | Implemented for card previews and extraction reviews. |
| 11. Expandable sections | Implemented for extension-owned help, notices and settings. Creator HTML untouched. |

The folder/gallery import proposal remains a design only. Following and reader/disclosure layout are implemented. Review fixture assets are retained in the development workspace, outside the release runtime.

## Folder and gallery blockers

Reviewed the local official-nightly snapshot and current public `prolix-oc/Lumiverse` source. `CharacterCreateDTO` and `CharacterUpdateDTO` omit folder; the host's `handleCharactersCreate` and `handleCharactersUpdate` field allowlists also omit it. Adding an extra field in this extension would silently do nothing. Gallery access through `spindle.characters.getGallery` is read-only. `spindle.images` ownership tags do not create native character-gallery rows. The extension-owned gallery example is a different feature.

The host has authenticated REST routes for character folders and gallery upload/import, used by its own UI, but the documented Spindle bridge has no corresponding delegated write operation. We did not bypass that bridge, scrape host credentials, alter database files, automate internal React UI, or modify the host. Host navigation surfaces can open the character editor but do not expose folder assignment or gallery writes.

Required vanilla APIs for full implementation:
- Character folder list plus folder support in create/update; resolve user ownership server-side and reject invalid folder assignments.
- Character gallery add/upload or safe import-from-URL, gated by characters/images permissions and scoped to the effective user; return item IDs and portable references.
- For retries, a stable provenance key or a read-and-match contract to avoid duplicate gallery entries.

Proposed flow: per-user default Unfiled; destination visible and overridable in review. Source-image import is opt-in, with source gallery, page/description, first and alternate greetings included. Deduplicate candidates and stored images, preserve source order/captions, keep partial image failures separate from successful character import. Do not rewrite arbitrary creator content or promise portable replacements before host contracts are available. Automated imports must use the same backend contract so closing the browser does not lose post-save work.

References: [character API](https://docs.lumiverse.chat/backend-api/characters/), [host character handlers](https://github.com/prolix-oc/Lumiverse/blob/main/src/spindle/worker-host-content-api.ts), [host gallery routes](https://github.com/prolix-oc/Lumiverse/blob/main/src/routes/character-gallery.routes.ts), [host actions](https://docs.lumiverse.chat/frontend-api/host-surfaces/).

## Following behavior

- Janitor: authenticated `/hampter/characters` with `following=true`, language and content mode; no ranked sort. Uses its normal account browser and bounded JSON reader.
- Saucepan: authenticated GET `/api/v1/companions/following`, `limit`, `offset`, `show_nsfw`. Verified against the public site's generated client and the Following companions component in `/assets/index-ChFGISOX.js`.
- Chub: authenticated gateway `/api/timeline/v1`, filtered against `/api/follows/{username}` to exclude followed-tag matches and noncharacter items. The followed-creator list is cached for 60 seconds per user adapter and cleared on account changes. It is bounded by 20 pages / a between-request 20-second budget; an incomplete list fails visibly, never falls back to public cards. Individual requests retain existing timeouts/cancellation. Initial Following loads can require several requests for accounts following many creators.
- Keywords filter returned feed pages locally. Existing tag/content/lorebook filters remain in the browser, selections stay when changing feeds, and a visible explanation describes page-local search. Pagination follows unfiltered source rows, so a page hidden by filters can still load more. Character-link lookup retains its ordinary behavior and hides the Following explanation.
- Cache keys distinguish Following, search, tags, rating, page and cursor. Existing account-change invalidation and generation checks apply. Signed-out requests fail clearly before direct-site network work. Datacat gets no Following option.

Endpoint research: [Janitor adapter](https://github.com/Sillyanonymous/SillyTavern-CharacterLibrary/blob/main/modules/providers/janitorai/janitorai-api.js), [Chub timeline/follows API usage](https://sleazyfork.org/en/scripts/544097-chub-ai-timeline-followed-users-only/code), [Chub account API usage](https://github.com/mkrrussell0411-star/bot-browser-sillytavern-only-api/blob/main/modules/services/chubAccount.js). Independently implemented request adapters; no third-party source code copied. Janitor and Chub public home-page requests returned 403 during investigation. No authenticated source session was used in these tests.

## Layout

Readers use their visual viewport and Lumiverse UI scale to maintain outer space at normal and enlarged scaling. Header/footer remain fixed within each reader; content scrolls. Resize listeners/observers are disposed when readers close. Existing bottom safe-area padding remains. Disclosures opt in with `cp-disclosure`; full-row summary targets, chevrons, visible keyboard focus and native details/summary behavior. Action menus, entry lists and creator-authored layouts retain their existing styling.

## Validation

See [V0.1 audit](AUDIT-V0.1.md) for merged-candidate regression totals, desktop/mobile fixture checks and remaining acceptance work. Following endpoint handling is fixture-verified; authenticated source accounts were not used. Physical iOS keyboard/touch behavior and low-resource hardware measurements are outstanding.
