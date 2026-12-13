# Character Browser Beta.2

**1.0.0-beta.2** · December 13, 2026 · Lumiverse 1.3.0 or later

Changes since [Beta.1 on GitHub](https://github.com/Coolermonkey/Lumiverse-Character-Browser/tree/cd206de5c053ab26bfe92e6ef5c5631919669c11).

Beta.2 makes sign-in smoother across JanitorAI, Chub.ai and Saucepan. The panel opens as soon as you choose **Sign in**, stays in place while you type, and lets you cancel even while the browser is starting.

## Download indicator

The ring around the download button now rotates while a card is downloading or saving, even when reduced motion is enabled. It stops when there’s no active work or the connection drops. Decorative flashes and pulses still respect reduced motion.

## Smoother sign-in

- **One dialog from start to finish.** Startup and account checks stay behind a progress indicator. The site can still show verification prompts and validation errors.
- **Less jumping and flickering.** Switching fields keeps the keyboard open. Completed fields stay visible while the page catches up, and passwords stay masked. Older page updates can no longer undo a recent click or edit.
- **Better keyboard and touch controls.** Press Tab from **Cancel** to reach the first sign-in field. Use Tab and Shift+Tab to move between fields. On touchscreens, the panel keeps the active field in view and finishes scrolling before it handles the next tap.
- **Easier recovery.** If the connection drops, the panel restores your scroll position when the same form returns. A blank popup leaves the original form available while the new page loads.

## Account fixes

- **Chub.ai** — Fixed a blocked username and password request by supporting Chub.ai’s current sign-in address. Token sign-in remains available under **Sign in another way?** Closing the account menu or switching sites clears any unsubmitted token and collapses that section.
- **JanitorAI** — If the browser interrupts the account check after sign-in with `NS_BINDING_ABORTED`, Character Browser retries the check once using the same session. You don’t need to enter your credentials again for that retry.
- **Password retries** — If a site clears a rejected password, one click now focuses the empty field. The previous password stays cleared, and error feedback no longer pushes the form down.
- **Duplicate submissions** — Rapid repeat submissions are ignored for 750 milliseconds, including Enter followed by a tap. Editing a field allows an immediate retry. Other controls remain available.
- **Clearer errors** — Common browser startup and navigation errors now explain what to check next instead of displaying technical logs.

## Optional desktop sign-in

Lumiverse operators using the desktop app or a local desktop connection can choose **Sign in on the Lumiverse computer**. This opens the site in a separate Camoufox window on the computer running Lumiverse. The extension panel cannot view or control that window. The regular **Sign in** option still works inside Lumiverse.

## Browser setup

The installer can follow a Camoufox repository rename after verifying the repository and its owner. It still requires the approved Camoufox build `158.0.1-beta.41` and checks the download address and SHA-256 checksum before extraction. New upstream releases won’t automatically change the browser version.

## Updating from Beta.1

The extension keeps the same permissions, minimum Lumiverse version and internal folder name, `jar_card_pulls`.

1. Disable Character Browser in Lumiverse and back up the existing `jar_card_pulls` folder.
2. Copy the contents of the ZIP’s `jar_card_pulls/repo` into the existing `repo` folder. Keep `storage`, `native-runtime` and `node_modules` in place.
3. Re-enable the extension and refresh Lumiverse. Open **Cards → Settings → Extractor** and confirm the build reads `1.0.0-beta.2`. The display label remains **Beta V1**.
