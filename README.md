# Lumiverse Character Browser

Browse, preview, and import character cards from JanitorAI, Chub.ai, and Saucepan directly within Lumiverse.

![GitHub release](https://img.shields.io/github/v/release/Coolermonkey/Lumiverse-Character-Browser?include_prereleases&label=release)
![Lumiverse](https://img.shields.io/badge/Lumiverse-1.3.0%2B-blue)
![License](https://img.shields.io/badge/license-AGPL--3.0-green)

Character Browser is an unofficial community extension that brings several character card platforms into one interface. Discover new characters, inspect available greetings and lorebooks, and manage imports without switching between websites.

The extension is currently in public beta.

[Releases](https://github.com/Coolermonkey/Lumiverse-Character-Browser/releases) · [Patch notes](PATCH-NOTES.md) · [Report an issue](https://github.com/Coolermonkey/Lumiverse-Character-Browser/issues)

## Features

- **Unified browsing** — Switch between supported sites, search by character name, paste a character link, or explore available sorting and tag options.
- **Character previews** — View available descriptions, greetings, galleries, lorebooks, and other character information before importing.
- **Direct imports** — Save characters and supported attached lorebooks to your Lumiverse library.
- **Download manager** — Queue, prioritize, cancel, and retry downloads. Pause new downloads or review extracted characters when required.
- **Account integration** — Sign in to supported sites and access account-dependent features, including following feeds.
- **Content filters** — Control NSFW visibility and exclude unwanted tags across supported platforms.
- **Download history** — Revisit previous downloads and check their import status.
- **Responsive layout** — Browse and manage characters on desktop or from a mobile device connected to a Lumiverse server.

## Supported platforms

| Platform | Import method | Browser integration |
| --- | --- | --- |
| JanitorAI | Extract, review, and save | Required for browsing and sign-in |
| Chub.ai | Direct download | Integrated sign-in, additional gallery images, and linked lorebooks |
| Saucepan | Direct download | Required for integrated sign-in |
| Datacat | Currently unavailable | — |

Available information and features depend on the site and your account's access. Private or unavailable content is not guaranteed to be importable.

## Screenshots

<img src="assets/screenshots/desktop.webp" alt="Character Browser desktop view showing the JanitorAI card grid, platform tabs, search, and filters" width="100%">

*Desktop browsing interface*

<table>
  <tr>
    <td width="68%" valign="top">
      <a href="assets/screenshots/preview.webp"><img src="assets/screenshots/preview.webp" alt="Detailed character preview with description, greetings, lorebooks, and extraction controls" width="100%"></a>
    </td>
    <td width="32%" valign="top">
      <a href="assets/screenshots/mobile.jpg"><img src="assets/screenshots/mobile.jpg" alt="Character Browser on mobile, showing search, filters, account status, and a two-column card grid" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td align="center">Character preview</td>
    <td align="center">Mobile browsing (remote host)</td>
  </tr>
</table>

## Installation

**Requirements:** Lumiverse 1.3.0 or later, native runner support, and an internet connection.

> **Important:** Hosting Lumiverse directly on a mobile device is unsupported. Accessing a remotely hosted Lumiverse installation from a mobile device is supported.

### Install through Lumiverse

1. Open the **Extend** panel in Lumiverse.
2. Select **Add Extension** and choose the option to install from a GitHub repository.
3. Paste the repository URL below and install the extension.

   ```text
   https://github.com/Coolermonkey/Lumiverse-Character-Browser
   ```

4. Enable **Character Browser** and review its requested permissions. Native execution is required for the extension's background services.
5. Open **Cards** from the Lumiverse sidebar to get started.
6. If you plan to use JanitorAI or other browser-dependent features, select **Install browser** when prompted.

The repository includes the compiled extension; you do not need to build it yourself. See [Lumiverse's extension lifecycle documentation](https://docs.lumiverse.chat/lifecycle/) for more information on GitHub installation and updates.

<details>
<summary>Manual installation</summary>

1. Download the extension ZIP for the desired version from [Releases](https://github.com/Coolermonkey/Lumiverse-Character-Browser/releases) and extract it.
2. Locate the folder containing the installable `spindle.json`, `package.json`, and `dist/`. If the archive contains `jar_card_pulls/repo/`, use its contents. If it contains the full GitHub repository, use the repository root, not the development copy under `source/`.
3. Place those files in your Lumiverse installation's `data/extensions/jar_card_pulls/repo/` directory. The manifest should be located at:

   ```text
   data/extensions/jar_card_pulls/repo/spindle.json
   ```

4. Open **Extend**, select **Import local**, then enable Character Browser and review its permissions.
5. Open **Cards** and complete browser setup if needed.

</details>

## Updating

If you installed Character Browser through GitHub, select **Update** in Lumiverse's Extend panel. Refresh Lumiverse after updating if necessary. GitHub installations follow their configured branch; published release archives are available separately on the Releases page.

<details>
<summary>Update a manual installation</summary>

1. Disable Character Browser in Lumiverse and back up your existing `jar_card_pulls` directory.
2. Download and extract the new release.
3. Copy the new installable files (the contents of `jar_card_pulls/repo/` or the repository root, depending on the archive) over the existing `repo/` directory, replacing matching files.
4. Preserve your existing `storage/`, `native-runtime/`, and `repo/node_modules/` directories. Follow any additional migration instructions in the release notes.
5. Re-enable Character Browser and refresh Lumiverse.

</details>

Check the installed build under **Cards → Settings → Extractor**. Avoid uninstalling just to update: uninstalling can remove the browser installation and local runtime.

## Browser integration

Character Browser uses [Camoufox](https://github.com/daijro/camoufox), a Firefox-based browser, for features that require an actual browser session.

On first launch, the extension offers two options:

- **Install browser** — Download and configure the browser for use with Character Browser.
- **Maybe later** — Continue without browser integration. Browser-dependent features will remain unavailable until setup is completed.

The browser is not downloaded simply by enabling the extension or granting Native execution. Installation starts when you choose **Install browser**. The installer uses an approved upstream release and verifies its SHA-256 checksum before extraction.

You can install the browser later under **Settings → Browser integration**. Camoufox runs on the machine hosting Lumiverse, not necessarily the device you are using to access it.

## Using Character Browser

### Browsing and previews

Choose a platform from the Browse tab, search for a character or paste its link, and select a card to view its details. Depending on availability, the preview includes greetings, galleries, lorebooks, character definitions, and public scripts.

**JanitorAI:** Retrieving missing greetings may create an entry in your site's chat history. No chat message is sent and no model response is requested. Only retrieve content you are authorized to access.

### Accounts

Open the selected site's account menu and choose **Sign in**. Complete any verification requested by the site. Signing in enables account-dependent features, although some browsing works without an account.

Chub.ai also supports access token authentication through **Sign in another way?**. Lumiverse operators with access to the host desktop can choose **Sign in on the Lumiverse computer** to open a separate browser window instead. Only use that option on a computer you control.

### Downloads

Select **Extract** or **Download** to add a character to the download manager. Chub.ai and Saucepan imports are saved automatically when successful; JanitorAI imports require a review before saving.

Open the manager using the download indicator to monitor progress, prioritize queued downloads, cancel requests, or retry failed imports. A green checkmark indicates a completed download. Previous imports are available in History.

Download pacing is recommended. It spaces download starts from the same site by at least one minute, while separate sites can progress independently. Rate limits, verification requirements, and access restrictions may still pause downloads. Pacing does not guarantee that a site will not impose restrictions.

### Content filters

Under **Settings → Browsing**, you can control NSFW visibility and manage excluded tags. Preferences apply across supported sites and are saved to your Lumiverse account.

NSFW results are disabled by default. Filtering relies on site-provided ratings and tags, so unrated or mislabeled content may still appear. Chub.ai may return NSFW content even when the toggle is disabled; the extension displays an additional warning for that reason.

## Permissions and security

| Permission | Purpose |
| --- | --- |
| Characters | Import characters into Lumiverse |
| World Books | Import available lorebooks |
| CORS Proxy | Communicate with supported external services |
| Native Execution | Run the native helper, background services, and browser integration |

Native execution permits programs to run with the access available to the Lumiverse server account. Review Lumiverse's permission warning before granting access, and only install software you trust. The extension's source code is included in this repository for inspection.

Respect each supported platform's access restrictions, terms, and creators' rights.

## Mobile compatibility

**Mobile hosting is unsupported.** You can still use Character Browser from a phone or tablet when Lumiverse is hosted on a supported computer or server.

## Troubleshooting

<details>
<summary>Character Browser or the Cards tab is missing</summary>

Confirm that the extension is enabled in Extend. Refresh Lumiverse or restart the extension if needed. For manual installations, check that the manifest is directly inside `data/extensions/jar_card_pulls/repo/`.

</details>

<details>
<summary>Sign-in is stuck or queued</summary>

Check Native execution permissions and confirm that browser setup has completed. Cancel the current request and retry from the site's account menu. Chub.ai users can also use token authentication.

</details>

<details>
<summary>A downloaded character is missing from my library</summary>

Open the download manager and check for pending reviews or import errors. Check History for earlier downloads. JanitorAI downloads must be reviewed and saved manually.

</details>

<details>
<summary>Browser installation failed</summary>

Check the host operating system, internet connection, and Native execution permissions. Retry setup under **Settings → Browser integration**. Browser installation must be supported by the machine running Lumiverse.

</details>

## Feedback and bug reports

Character Browser is in public beta. Changes to supported websites may temporarily affect sign-in, browsing, or imports.

If you encounter a problem, [open a GitHub issue](https://github.com/Coolermonkey/Lumiverse-Character-Browser/issues) and include the extension build, Lumiverse version, host operating system, affected platform, steps to reproduce, and any relevant error messages or screenshots.

Remove passwords, access tokens, session cookies, personal information, and private character content from your report.

## Development and licensing

| Path | Contents |
| --- | --- |
| [`dist/`](dist/) | Compiled extension and native services |
| [`source/`](source/) | Source code, tests, and development documentation |
| [`spindle.json`](spindle.json) | Lumiverse extension manifest |
| [`licenses/`](licenses/) | Third-party license information |

For build and test instructions, see the [developer guide](source/DEVELOPMENT.md).

Character Browser is licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**. It includes components derived from [JAR](https://github.com/hydall/JAR) and uses Camoufox for browser integration. See [LICENSE.md](LICENSE.md) and [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt) for licensing and attribution.

Character Browser is an independent community project and is not affiliated with or endorsed by Lumiverse, JanitorAI, Chub.ai, Saucepan, or Datacat.
