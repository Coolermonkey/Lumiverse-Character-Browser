# Character Browser Beta V1

Build `1.0.0-beta.3` for Lumiverse 1.3.0 or later. Open **Cards** in the sidebar to browse JanitorAI, Chub.ai and Saucepan. Datacat is hidden in this beta. Saved details remain available in **History**.

This metadata-only release sets `github` and `homepage` in both manifests to the [Character Browser repository](https://github.com/Coolermonkey/Lumiverse-Character-Browser). The display label, identifier, features and permissions are unchanged.

## Install or update

Use the same ZIP for new installations and updates. The folder and internal identifier remain `jar_card_pulls` so Lumiverse can find your saved settings and history. The `source` folder is for development.

- **First install** — Copy `jar_card_pulls` into `data/extensions`. In **Extend**, choose **Import local**, enable Character Browser and grant **Native execution**.
- **Update** — Disable the extension, back up `jar_card_pulls` and copy the contents of the supplied `jar_card_pulls/repo` into the existing `jar_card_pulls/repo`. Keep `storage`, `native-runtime` and `node_modules`. Leave the existing folder name unchanged. Re-enable the extension and refresh Lumiverse.
- **Verify** — Open **Cards → Settings → Extractor**. Look for **Beta V1 · Basic extractor** and the connected build number `1.0.0-beta.3`.

On first launch, choose **Install browser** or **Maybe later**. You can return to **Settings → Browser integration** at any time. Installation runs on the computer hosting Lumiverse, even when you connect from a phone. Uninstalling removes the extension's browser and local runtime. Use the update procedure above to keep them.

## Sign in

Open the site's account menu and choose **Sign in**. The panel opens while the site loads. Press Tab from **Cancel** to reach the first visible sign-in field. Use Tab and Shift+Tab to move between fields. Completed fields stay visible while the browser responds. Complete any verification the site requests. The panel closes when the account is confirmed. Choose **Cancel** at any time to stop.

If the site clears a rejected password, select the field once to retry. Closing the account menu or switching sites clears any unsubmitted Chub.ai token.

Lumiverse operators using the desktop app or a local desktop connection can also choose **Sign in on the Lumiverse computer**. This opens a separate Camoufox window on the computer hosting Lumiverse. Use it only when you control that desktop. If no window appears, cancel and choose **Sign in**.

## Browse and save

Search by name or paste a supported character link. A link selects the matching site and shows a result tile. Select the tile to preview the character. Existing content filters still apply. **Following** requires sign-in. Searches in that view filter the feed pages already loaded.

| Site | Browser integration | Saving a character |
| --- | --- | --- |
| JanitorAI | Required for browsing and sign-in | Choose **Extract**, review the result and select **Save card**. |
| Chub.ai | Used for built-in sign-in, extra gallery images and linked lorebooks. Token sign-in is available through **Sign in another way?** | **Download** automatically imports the character and available attached lorebooks into Lumiverse. |
| Saucepan | Required for sign-in. Access depends on your account. | **Download** automatically imports the character and available attached lorebooks into Lumiverse. |

**JanitorAI previews** can create an entry in your JanitorAI chat history when missing greetings load automatically. Character Browser sends no chat message and requests no model response.

A green checkmark means the download completed. If the import failed, open **History** to check its status. Hiding a History entry keeps its checkmark. Discarding an unsaved download removes the local copy.

## JanitorAI attachments and extraction

Desktop and mobile share a **Lorebooks & Scripts** section. It lists attached lorebooks first, then scripts. Opening an attachment rechecks its ID and type against the current card and opens the reader in the same window. **Back to card preview** restores the selected section, scroll position and focus.

Lorebooks retain their About and Raw lorebook views. Scripts show their About text and show source code only when the script and its code are confirmed public. The reader displays source as plain text and never executes it. Previewing an attachment does not start an extraction or create a download.

You can open public attachments and attachments owned by your signed-in account. Other attachments can appear as descriptions. Access to an attachment page and access to its source are checked separately.

The basic extractor reads available definitions, greetings, tags, portraits, scripts and directly attached lorebooks. It supports authorized hidden definitions for their owners. It does not reconstruct missing lorebooks or use model assistance.

## Troubleshooting

- If setup stalls, check **Native execution** in **Extend**. When startup completes, a queued sign-in should open automatically. You can cancel it and retry from the site's account menu.
- If a migration warning appears, keep the existing files and make a backup before troubleshooting.
- For a report, include the build number, Lumiverse version, device, site, steps and error text. Remove private content, account details, tokens and cookies.

## Further reading

See the [release notes](FIXES-2026-12-12.md) and [developer guide](DEVELOPMENT.md) for build instructions, tests and limitations. The ZIP includes `verification.json` and `SHA256SUMS.json` for this build.
