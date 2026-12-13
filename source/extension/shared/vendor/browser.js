'use strict';

// Character Browser browser adapter. No credentials or Chromium profile are copied.
const { mkdirSync, existsSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { randomUUID } = require('node:crypto');

const CAMOUFOX_BUILD = '158.0.1-beta.41';

function browserChoice() {
  const choice = (process.env.CARD_PULLS_BROWSER || 'camoufox').trim().toLowerCase();
  if (choice === 'chromium') {
    throw Error('Character Browser now uses Camoufox only. Remove CARD_PULLS_BROWSER=chromium or set it to camoufox, then restart Lumiverse. Your previous browser profile has been preserved. No browser was started.');
  }
  if (choice !== 'camoufox') {
    throw Error('CARD_PULLS_BROWSER must be camoufox or unset. No browser was started.');
  }
  return choice;
}

function profileDirectory(directory) {
  browserChoice();
  return join(directory, 'browser-camoufox');
}

function savedPreset(directory, getRandomPreset) {
  mkdirSync(directory, { recursive: true });
  const file = join(directory, 'card-pulls-identity.json');
  if (!existsSync(file)) {
    const os = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'macos' : 'linux';
    const preset = getRandomPreset(os, 158);
    if (!preset) throw Error('Camoufox could not create a browser identity.');
    // Exclusive creation also protects against an accidental simultaneous launch.
    writeFileSync(file, JSON.stringify({ version: 1, preset }), { flag: 'wx', mode: 0o600 });
  }
  let identity;
  try { identity = JSON.parse(readFileSync(file, 'utf8')); } catch (_) { /* handled below */ }
  if (identity?.version !== 1 || !identity.preset?.navigator || !identity.preset?.screen) {
    throw Error('The saved Camoufox identity is unreadable. Restore its backup before retrying.');
  }
  return identity.preset;
}

async function launchJanitorBrowser(directory, mode) {
  browserChoice();
  const { Camoufox, getRandomPreset } = await import('camoufox');
  return Camoufox({
    browser: CAMOUFOX_BUILD,
    persistent_context: true,
    user_data_dir: directory,
    headless: mode !== 'visible',
    ...(mode === 'remote-login' ? { viewport: { width: 440, height: 620 }, deviceScaleFactor: 2 } : {}),
    fingerprint_preset: savedPreset(directory, getRandomPreset),
    window: [1100, 820],
    exclude_addons: ['UBO'],
    addons: [join(__dirname, 'retrieval-guard')],
    serviceWorkers: 'block',
    acceptDownloads: false,
    // Do NOT disable dom.serviceWorkers.enabled: Firefox's request interception
    // uses that engine too. Playwright blocks registrations with its init script.
    firefox_user_prefs: {
      'browser.sessionstore.resume_from_crash': false,
      'browser.sessionstore.resume_session_once': false,
      'browser.startup.page': 0,
    },
    pin_cpu_cores: false,
  });
}

async function verifyInterception(context) {
  const token = randomUUID();
  const url = `http://card-pulls-check.invalid/${token}`;
  const handler = route => route.fulfill({ contentType: 'text/plain', body: token });
  const page = await context.newPage();
  try {
    await context.route(url, handler);
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 5000 });
    if (!response || await response.text() !== token) throw Error('Interception failed');
    const ready = await page.locator('meta[name="card-pulls-guard"]').getAttribute('content', { timeout: 5000 });
    if (ready !== 'v1') throw Error('Browser guard not loaded');
  } catch (error) {
    throw Error('Browser request blocking failed its startup check. Character Browser stopped before contacting the source site. Check the installed Camoufox and Playwright versions.', { cause: error });
  } finally {
    await context.unroute(url, handler).catch(() => {});
    await page.close().catch(() => {});
  }
}

module.exports = { CAMOUFOX_BUILD, browserChoice, profileDirectory, savedPreset, launchJanitorBrowser, verifyInterception };
