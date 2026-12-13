// @bun
// helper/src/native-browser-worker.ts
import { relative, resolve } from "path";
import { CamoufoxFetcher, RepoConfig, taggedVersions, webdl, selectedLaunchPath } from "camoufox/dist/pkgman.js";
import { findInstalledVersion } from "camoufox/dist/multiversion.js";

// helper/src/browser-integrity.ts
var repositoryId = 834082440;
var ownerId = 72637910;
async function browserRepository(request = fetch) {
  const response = await request("https://api.github.com/repositories/" + repositoryId, {
    redirect: "error",
    signal: AbortSignal.timeout(20000),
    headers: { Accept: "application/vnd.github+json" }
  });
  if (!response.ok)
    throw Error("GitHub could not confirm the browser repository (" + response.status + "). Retry setup later.");
  const repo = await response.json();
  if (repo?.id !== repositoryId || repo.owner?.id !== ownerId || typeof repo.full_name !== "string" || !/^[a-zA-Z0-9-]+\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(repo.full_name)) {
    throw Error("The browser repository could not be verified. Check for a Character Browser update.");
  }
  return repo.full_name;
}
var VERIFIED_BROWSER_BUILD = "158.0.1-beta.41";
var hashes = {
  "lin.arm64": "60e25f6eb95e13d9ec655bc02913d51057e669cb31542e6ace9d2190ab5380af",
  "lin.x86_64": "3f2eb1d0451fa58e45e43e55f5e6181565069791ae60c0574f0ceb1f01341c33",
  "mac.arm64": "9038f86d666c9780b6fff199d488737b8596c01f24e3e517845a0ecfb0cf8add",
  "mac.x86_64": "1afd6caa1e82caa41a4f56d8519f673e36b0835700b1c9c904e78a84c5711f3a",
  "win.i686": "5c6b4e57764ff6caa568c6ce77a01c03c7ad5da560c3e22097def2c28235f09d",
  "win.x86_64": "2644bd14f1cc345c768f6a70b576bcc87eb3d0bf0df54856d6fe0bbc3027515f"
};
function requireVerifiedBrowserAsset(build, asset, os, arch, repository) {
  const expected = hashes[os + "." + arch];
  if (build !== VERIFIED_BROWSER_BUILD || asset.version.fullString !== build || !expected)
    throw Error("This browser build is not approved for this platform.");
  const url = "https://github.com/" + repository + "/releases/download/v" + build + "/camoufox-" + build + "-" + os + "." + arch + ".zip";
  if (asset.url !== url)
    throw Error("The browser download address changed unexpectedly. Check for a Character Browser update.");
  if (!asset.sha256 || !/^[a-f0-9]{64}$/i.test(asset.sha256) || asset.sha256.toLowerCase() !== expected)
    throw Error("Browser download verification is unavailable or does not match the approved release. Please retry later.");
  return expected;
}

// helper/src/native-browser-worker.ts
var report = (value) => process.stdout.write("CARD_PULLS_SETUP " + JSON.stringify(value) + `
`);
try {
  const build = process.argv[2];
  if (build !== VERIFIED_BROWSER_BUILD)
    throw Error("This browser version is not approved. Update Character Browser.");
  report({ phase: "preparing" });
  const repository = await browserRepository();
  const repo = RepoConfig.getDefault();
  const lookup = new RepoConfig({ ...repo, repos: [repository] });
  const version = (await taggedVersions(lookup, "v" + build)).find((v) => v.version.fullString === build);
  if (!version)
    throw Error("The approved browser build is unavailable for this platform. Check for a Character Browser update.");
  version.sha256 = requireVerifiedBrowserAsset(build, version, repo.getOsName(), repo.getArch(), repository);

  class ProgressFetcher extends CamoufoxFetcher {
    static async downloadFile(file, url) {
      let last = 0;
      report({ phase: "downloading", downloaded: 0, total: version.assetSize || 0 });
      await webdl(url, undefined, false, file, { progressCallback(downloaded, total) {
        const now = Date.now();
        if (now - last < 200 && downloaded !== total)
          return;
        last = now;
        report({ phase: "downloading", downloaded, total: total || version.assetSize || 0 });
      } });
      report({ phase: "installing" });
    }
  }
  await new ProgressFetcher(repo, version).install();
  selectedLaunchPath(build);
  const installed = findInstalledVersion(build);
  if (!installed)
    throw Error("The browser could not be verified.");
  report({ complete: relative(resolve(process.env.TMPDIR, ".."), installed) });
} catch (error) {
  report({ error: String(error?.message || "Browser setup failed.").slice(0, 400) });
  process.exitCode = 1;
}
