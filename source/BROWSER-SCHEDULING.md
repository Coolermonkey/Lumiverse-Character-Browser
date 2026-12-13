# Browser scheduling in Character Browser

Character Browser uses the former Performance settings for every account. Removed preferences stay on disk and are ignored. A settings tab left open during an upgrade can still send a legacy command, but it cannot change scheduling.

| Resource | Limit |
| --- | --- |
| JanitorAI browsing and preview | Two reusable tabs, created on demand |
| Scheduled provider requests | Four per user across sources |
| Automatic checks | One background task per queue |
| Spare preview tab | Retires after 30 seconds idle |
| Idle browsing session | Closes after 60 seconds |

The tab limit applies to JanitorAI catalog reads. Sign-in, extraction and Chub can use other browser resources. The request budget covers scheduled provider work. Page assets can make additional requests.

## Behavior

- Browsing and a JanitorAI preview can run side by side. A second interactive read can borrow the scan tab. The scan pauses silently, waits for cleanup, then resumes its unfinished step on whichever tab becomes available first. When both tabs contain foreground work, the next request waits.
- The preview starts its heart status check after the card details arrive. If a media badge or another operation holds the account lock, that check waits for release for up to 30 seconds. Closing the preview cancels it. If the wait expires the heart remains available to check again. No like or unlike is sent by this check.
- Catalog scans and automatic media/lorebook checks yield when requested work needs their occupied browser page or request slot. They continue when capacity is available and resume their unfinished read automatically after a yield. Previously displayed cards remain visible.
- Busy previews and requested lorebooks remain pending and retry automatically. Local completion signals wake them promptly; a bounded 1.5–6 second fallback handles missed signals and work on another client. Provider errors retain the existing retry UI.
- A download batch can continue while a preview is loading. During JanitorAI extraction, reads can use the active browser context after it becomes available. Cleanup waits for outstanding readers.
- Leaving a gallery, replacing a remote tag query, closing a preview, or changing search cancels obsolete reads. Late responses cannot reopen the previous content or refocus the tag input.
- Cancellation is scoped by the authenticated user and frontend session. A canceled caller cannot abort another caller's shared browser startup or cache request. Canceled/deferred checks do not enter the provider-failure cooldown.
- Scans pause silently. Extraction, account changes, likes, and saves are never replayed by this scheduler.

## December 12 browser fixes

- A JanitorAI heart click can wait up to 30 seconds behind a media check or automatic greeting. Closing the preview cancels a pending change up to submission. An uncertain write requires a status check before another attempt.
- The preview can start while its activity notification is still in transit. Missing greetings load after the description. Creating a chat uses exclusive access to the profile and may leave a chat in JanitorAI history.
- Scans defer when a slot is busy. Only actual failed lookups count toward the lorebook failure limit. Leaving History returns to a pending page if its query is still current. A new search cancels obsolete checks while preserving any lookup another client still needs.
- A cold browser leaves visible chat-image badges pending. Further browser work can wake them. Browsing on the main tab no longer delays cleanup of the spare.
- Chub discards a closed or crashed gallery session so the next gallery or linked lorebook request can reopen it.

## Verification

The isolated Camoufox check used generated pages and covered both orders of foreground completion with a peak of two read tabs. The offline tests in the browsing-contention files cover handoffs, locks, UI retries, cancellations, badge wakeups, page retirement and closed Chub sessions. See the release verification file for totals. Live account checks and hardware comparisons remain separate.
