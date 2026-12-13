Character Browser Beta V1
Build 1.0.0-beta.1

UPDATING AN EXISTING INSTALLATION
1. Disable the existing extension in Lumiverse and back up the jar_card_pulls folder. The internal identifier stays the same to preserve your installation and settings.
2. Extract this ZIP. Copy the contents of jar_card_pulls/repo over your existing repo folder. Keep the sibling storage and native-runtime folders and the existing node_modules.
3. Re-enable the extension and refresh Lumiverse once to load Character Browser. Open Cards > Settings > Extractor. Look for Beta V1 and build 1.0.0-beta.1.

FIRST INSTALLATION
1. Use Lumiverse 1.3.0 or later with native runner support. You need internet access to install dependencies and the optional browser.
2. Extract the ZIP. Put only jar_card_pulls in the Lumiverse data/extensions folder. Check for data/extensions/jar_card_pulls/repo/spindle.json.
3. In Extend, choose Import local from the menu. Enable Character Browser and grant Native execution.
4. Open Cards in the sidebar. JanitorAI needs the optional browser. Choose Install browser, then Continue to Character Browser. You can also choose Maybe later and install from Settings.
5. Sign in from the account menu for each site you use. Browser setup runs on the computer hosting Lumiverse.

BROWSING AND SAVING
- JanitorAI requires browser integration and sign-in. Previewing a card with missing greetings can create a chat in your JanitorAI history. No message is sent. Select Extract, review the result and choose Save card.
- On Chub.ai and Saucepan, Download automatically imports the character and available attached lorebooks into Lumiverse.
- A green checkmark confirms the download. Check History if the card is missing from Lumiverse.
- Following requires sign-in. Keyword searches there filter the feed pages already loaded.
- Datacat remains hidden. Previously saved details are available in History.

WHAT CHANGED
Beta V1 updates the release name and documentation. Existing settings, import controls and preview behavior are unchanged.

TROUBLESHOOTING
If sign-in stays queued after browser installation, check Native execution in Extend. You can cancel the request and retry from the site's account menu.
If you chose Maybe later, open Settings > Browser integration to install the browser on the computer running Lumiverse.

REINSTALLATION
Uninstalling removes the extension browser and local runtime. Use the update instructions above to retain them. Lumiverse can retain per-user files. Each new installation has its own welcome choice. After a verified fresh start, Character Browser removes the current user's obsolete helper reference. Existing migration warnings may need a backup or a real migration. Keep any remaining installation or migration files.

REPORTING A PROBLEM
Include the build number, Lumiverse version, device, site, steps and exact error. Redact account details and private content. Keep credentials, browser profiles and personal data out of reports.

PACKAGE CONTENTS
jar_card_pulls contains the extension. Source code, tests and build instructions are in source. The safe-fetch test certificate and key are offline test fixtures. See LICENSE.md, verification.json and SHA256SUMS.json for license, checks and file hashes.
