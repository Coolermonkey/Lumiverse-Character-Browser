# 🌐 Lumiverse Character Browser

**Browse, preview and import character cards without leaving Lumiverse.**

![Version](https://img.shields.io/badge/version-1.0.0--beta.3-blue)
![Lumiverse](https://img.shields.io/badge/Lumiverse-1.3.0%2B-purple)
![License](https://img.shields.io/badge/license-AGPL--3.0-green)
![Status](https://img.shields.io/badge/status-beta-orange)

Character Browser is an unofficial Lumiverse extension for JanitorAI, Chub.ai and Saucepan. Search by name, paste a character link or browse creators you follow. Preview available greetings, galleries and lorebooks before importing a card. Open **History** to revisit earlier imports.

**Beta V1 · `1.0.0-beta.3`** is a metadata-only update. Both manifests link to the same GitHub repository. Functionality and permissions are unchanged. [Read the patch notes](PATCH-NOTES.md) · [Report an issue](https://github.com/Coolermonkey/Lumiverse-Character-Browser/issues)

## 🌍 Supported platforms

| Site | Browser integration | Import |
| --- | --- | --- |
| JanitorAI | Required for browsing and sign-in | Choose **Extract**, review the character and select **Save card**. |
| Chub.ai | Used for built-in sign-in, extra gallery images and linked lorebooks. Token sign-in is also available. | Choose **Download** to import the character and available lorebooks. |
| Saucepan | Required for sign-in | Choose **Download** to import the character and available lorebooks. |

Datacat is unavailable in this beta. Site permissions and account access determine which content you can import.

**JanitorAI preview notice** — If a character has missing greetings, opening the preview may create a chat in your JanitorAI history. No message is sent.

## 📦 Installation

You need Lumiverse **1.3.0 or newer** with native runner support and an internet connection.

1. Download `Character-Browser-Beta-V1-1.0.0-beta.3.zip` from [Releases](https://github.com/Coolermonkey/Lumiverse-Character-Browser/releases) when available. Extract the ZIP and copy the included `jar_card_pulls` folder into Lumiverse’s `data/extensions/` directory.
2. Check that the manifest is at `data/extensions/jar_card_pulls/repo/spindle.json`.
3. In Lumiverse, open **Extend**, choose **Import local** from the menu, enable **Character Browser** and grant **Native execution**.
4. Open **Cards** in the sidebar. For JanitorAI, choose **Install browser**. You can skip setup and install the browser later in Character Browser settings.

**Using GitHub’s Code → Download ZIP instead?** Extract the archive and create `data/extensions/jar_card_pulls/repo/`. Copy the contents of the extracted project folder into `repo/` so that `spindle.json` sits directly inside it. Continue from step 2.

## 🔄 Updating

1. Disable Character Browser in Lumiverse and back up the existing `jar_card_pulls` folder.
2. Extract the new version. Merge the contents of the installer’s `jar_card_pulls/repo/` folder into the existing `repo/` folder, replacing matching files. For a GitHub source archive, use the folder containing the top-level `spindle.json`.
3. Keep the existing `storage/`, `native-runtime/` and `repo/node_modules/` folders in place.
4. Re-enable the extension and refresh Lumiverse. Under **Cards → Settings → Extractor**, confirm the connected build is `1.0.0-beta.3`. The display label remains **Beta V1**.

## 📖 Using Character Browser

- **Sign in** — Open the site’s account menu. Choose **Sign in** and complete any verification the site requests. On Chub.ai, use **Sign in another way?** to connect with an access token.
- **Desktop sign-in** — Lumiverse operators using the desktop app or a local desktop connection can choose **Sign in on the Lumiverse computer**. The window opens on the computer running Lumiverse. Only use this option on a desktop you control.
- **Following** — Sign in to see cards from creators you follow. If a feed appears empty, check your content filters and excluded tags under **Settings → Browsing**.
- **Downloads** — Select the arrow in the bottom-right corner to open the queue. The ring rotates during downloads and saves, including when reduced motion is enabled. A green checkmark indicates completion.

## 🔧 Troubleshooting

**Sign-in is stuck or queued**  
Check **Native execution** in Lumiverse’s **Extend** panel and **Browser integration** in Character Browser settings. Check the site’s account status before retrying.

**An imported character is missing**  
Open the download queue to check for a pending review or an error. Check **History** for previous downloads.

**Updating or reinstalling**  
Uninstalling can remove the extension’s browser and local runtime. To keep your current installation, use the update steps above.

## 🐛 Reporting issues

This extension is in public beta. Changes to supported sites can affect browsing, sign-in or imports.

[Open an issue](https://github.com/Coolermonkey/Lumiverse-Character-Browser/issues) with your extension build, Lumiverse version, operating system, affected site, steps to reproduce and any relevant error message. Remove credentials, tokens, personal details and private character content from logs and screenshots.

## 💻 Source code

| Path | Contents |
| --- | --- |
| [spindle.json](spindle.json) | Lumiverse extension manifest |
| [dist/](dist/) | Compiled extension and native runner |
| [source/](source/) | Extension and helper source, tests and [build instructions](source/DEVELOPMENT.md) |
| [licenses/](licenses/) | Third-party licenses |

Run the development commands in the [developer guide](source/DEVELOPMENT.md) from the `source/` directory. The development build writes to `source/extension/dist/`.

## 🔒 Privacy and permissions

Character Browser uses native execution and optional browser integration to communicate with supported platforms. Review the requested permissions and use content in accordance with each platform’s terms and the creator’s rights.

## 📜 License

Licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**. See [LICENSE.md](LICENSE.md), [third-party notices](THIRD-PARTY-NOTICES.txt) and [licenses/](licenses/).

Character Browser is an independent community extension. It is not affiliated with or endorsed by Lumiverse, JanitorAI, Chub.ai, Saucepan or their developers.

---

**Enjoy Character Browser? Consider leaving a ⭐ on the repository!**
