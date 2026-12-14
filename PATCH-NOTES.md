# Character Browser Beta V1

**1.0.0-beta.3** · December 14, 2026 · Lumiverse 1.3.0 or later

## Release metadata

Both copies of `spindle.json` now ship with `github` and `homepage` pointing to the [Character Browser repository](https://github.com/Coolermonkey/Lumiverse-Character-Browser). The extension, helper and native service report the same build number.

This is a metadata-only release. Features, permissions, the **Beta V1** display label and the internal identifier `jar_card_pulls` are unchanged.

## Updating an existing installation

1. Disable Character Browser in Lumiverse and back up `jar_card_pulls`.
2. Merge the release ZIP’s `jar_card_pulls/repo/` contents into the existing `repo/` folder. Keep `storage/`, `native-runtime/` and `repo/node_modules/` in place.
3. Re-enable the extension and refresh Lumiverse. Under **Cards → Settings → Extractor**, confirm that the connected build is `1.0.0-beta.3`.

[Previous patch notes](https://github.com/Coolermonkey/Lumiverse-Character-Browser/blob/f43f24e4201b0ab5ab44eb13d73a3d116b17437f/PATCH-NOTES.md)
