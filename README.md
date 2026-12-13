# 🌐 Lumiverse Character Browser

**Browse, discover, and import character cards without leaving Lumiverse.**

Character Browser is an unofficial Lumiverse extension designed to make discovering and importing characters from popular AI roleplay platforms easier. Browse multiple platforms through a unified interface and import characters directly into your Lumiverse library.

![Version](https://img.shields.io/badge/version-Beta%20V1-blue)
![Lumiverse](https://img.shields.io/badge/Lumiverse-1.3.0%2B-purple)
![License](https://img.shields.io/badge/license-AGPL--3.0-green)
![Status](https://img.shields.io/badge/status-beta-orange)

---

## ✨ Features

- **Multi-platform browsing** — Discover characters from multiple supported platforms in one place.
- **Direct character imports** — Save characters directly to your Lumiverse library.
- **Character previews** — Review available character information before importing.
- **Lorebook support** — Import supported lorebooks alongside their associated characters.
- **Account integration** — Sign into supported platforms from within the extension.
- **Following feeds** — Browse content from creators you follow on supported platforms.
- **Search and discovery** — Find characters through platform-specific browsing and search tools.
- **Import history** — Keep track of previously downloaded characters.
- **Integrated browser** — Optional browser integration for platforms that require it.

## 🌍 Supported Platforms

| Platform | Status |
| --- | --- |
| JanitorAI | 🟢 Supported |
| Chub.ai | 🟢 Supported |
| Saucepan | 🟢 Supported |
| Datacat | 🔴 Currently unavailable |

Available features may vary between platforms depending on their functionality and restrictions.

## 📦 Installation

### Requirements

- Lumiverse **1.3.0 or newer**
- Native runner support
- An internet connection

### First-Time Installation

1. Download the latest ZIP from the **[Releases](../../releases)** page.
2. Extract the downloaded ZIP.
3. Copy the `jar_card_pulls` folder into your Lumiverse `data/extensions/` directory.
4. Open Lumiverse and navigate to **Extend**.
5. Open the menu and select **Import local**.
6. Enable **Character Browser** and grant Native execution permission.
7. Open **Cards** from the Lumiverse sidebar.

For JanitorAI support, select **Install browser** when prompted. You can also skip this step and install the browser later through the extension's settings.

Sign into the platforms you wish to use through their respective account menus.

## 🔄 Updating

Already have Character Browser installed?

1. Disable the extension in Lumiverse.
2. Back up your existing `jar_card_pulls` folder.
3. Download and extract the latest release.
4. Copy the contents of the new `jar_card_pulls/repo/` folder over your existing `repo/` folder.
5. Preserve your existing storage, native-runtime, and node_modules folders.
6. Re-enable the extension and refresh Lumiverse.

The internal extension identifier remains unchanged to preserve compatibility with existing installations and settings.

## 📖 Using Character Browser

### JanitorAI

JanitorAI requires browser integration and an authenticated account.

Browse for a character, open its preview, select **Extract**, review the retrieved information, and select **Save card**.

Previewing a character with missing greetings may create a chat in your JanitorAI history. No message is sent.

### Chub.ai & Saucepan

Select a character and use the **Download** button to import it directly into Lumiverse, including available supported lorebooks.

A green checkmark indicates a successful download.

Previously imported characters can be reviewed through **History**.

## 🚧 Beta Notice

Character Browser is currently in public beta.

Bugs, compatibility issues, and unexpected behavior may occur. Supported platforms may also introduce changes that temporarily affect browsing or importing functionality.

Feedback and bug reports are appreciated!

### Current Release

| | |
| --- | --- |
| Release | Beta V1 |
| Build | `1.0.0-beta.1` |
| Minimum Lumiverse version | `1.3.0` |

## 🔧 Troubleshooting

**Sign-in is stuck or queued**

Ensure Native execution is enabled in Lumiverse's Extend panel. Cancel the pending request and retry from the platform's account menu.

**Browser integration is not installed**

Navigate to **Settings → Browser Integration** within Character Browser to install it.

**A downloaded character is missing**

Check the extension's History panel to review the download.

**Reinstalling the extension**

Uninstalling may remove the extension's browser and local runtime. Use the update procedure instead if you wish to preserve your existing installation.

## 🐛 Reporting Issues

Encountered a bug or have a feature suggestion?

Open an issue on the **[GitHub Issues](../../issues)** page.

When reporting a bug, please include:

- Character Browser version
- Lumiverse version
- Operating system
- Affected platform
- Steps to reproduce the issue
- Relevant error messages or screenshots

Please remove any personal information, account credentials, session tokens, or private character content before submitting a report.

## 💻 Source Code

The source code, development documentation, tests, and compiled extension are included in this repository.

| Directory | Description |
| --- | --- |
| `dist/` | Compiled extension files |
| `source/` | Source code, development documentation, and tests |
| `licenses/` | Third-party licensing information |
| `spindle.json` | Lumiverse extension manifest |

## 🔒 Privacy & Permissions

Character Browser uses native execution and optional browser integration to communicate with supported platforms.

Some functionality requires signing into third-party services. Users are responsible for reviewing the permissions granted to the extension and respecting the terms of service and content ownership policies of supported platforms.

## 📜 License

This project is licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**.

See [LICENSE.md](LICENSE.md) and the `licenses/` directory for additional information.

## Disclaimer

Character Browser is an independent, unofficial community extension. It is not affiliated with, endorsed by, or officially supported by Lumiverse, JanitorAI, Chub.ai, Saucepan, or their respective developers.

---

**Enjoy Character Browser? Consider leaving a ⭐ on the repository!**
