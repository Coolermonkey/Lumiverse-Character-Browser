// @bun
var __create = Object.create;
var __getProtoOf = Object.getPrototypeOf;
var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
function __accessProp(key) {
  return this[key];
}
var __toESMCache_node;
var __toESMCache_esm;
var __toESM = (mod, isNodeMode, target) => {
  var canCache = mod != null && typeof mod === "object";
  if (canCache) {
    var cache = isNodeMode ? __toESMCache_node ??= new WeakMap : __toESMCache_esm ??= new WeakMap;
    var cached = cache.get(mod);
    if (cached)
      return cached;
  }
  target = mod != null ? __create(__getProtoOf(mod)) : {};
  const to = isNodeMode || !mod || !mod.__esModule || !__hasOwnProp.call(mod, "default") ? __defProp(target, "default", { value: mod, enumerable: true }) : target;
  if (mod && typeof mod === "object" || typeof mod === "function") {
    for (let key of __getOwnPropNames(mod))
      if (!__hasOwnProp.call(to, key))
        __defProp(to, key, {
          get: __accessProp.bind(mod, key),
          enumerable: true
        });
  }
  if (canCache)
    cache.set(mod, to);
  return to;
};
var __commonJS = (cb, mod) => () => (mod || cb((mod = { exports: {} }).exports, mod), mod.exports);
var __require = import.meta.require;

// helper/package.json
var require_package = __commonJS(function(exports, module) {
  module.exports = {
    name: "card-pulls-helper",
    version: "1.0.0-beta.2",
    private: true,
    type: "module",
    license: "AGPL-3.0-only",
    dependencies: {
      camoufox: "0.5.9",
      playwright: "1.61.1",
      "playwright-core": "1.62.0"
    },
    scripts: {
      start: "bun run src/server.ts"
    }
  };
});

// helper/src/services/card-pulls/vendor/browser-profile.js
var require_browser_profile = __commonJS(function(exports, module) {
  var { existsSync, lstatSync, mkdirSync, renameSync, readdirSync, rmdirSync } = __require("fs");
  var { resolve, relative, join, dirname, parse, isAbsolute } = __require("path");
  var { createHash } = __require("crypto");
  function assertDirectories(directory) {
    const absolute = resolve(directory), root = parse(absolute).root;
    let current = root;
    for (const part of relative(root, absolute).split(/[\\/]/).filter(Boolean)) {
      current = join(current, part);
      const entry = lstatSync(current, { throwIfNoEntry: false });
      if (entry && (!entry.isDirectory() || entry.isSymbolicLink()))
        throw Error("Cannot use a redirected Character Browser browser profile.");
    }
  }
  function resolveBrowserProfile(directory, runtimeRoot = process.env.CARD_PULLS_RUNTIME_ROOT) {
    if (!runtimeRoot)
      return directory;
    const root = resolve(runtimeRoot), original = resolve(directory), key = relative(root, original);
    if (!key || key === ".." || key.startsWith(".." + __require("path").sep) || isAbsolute(key))
      throw Error("Browser profile is outside Character Browser storage.");
    const destination = join(root, "profiles", createHash("sha256").update(key.replace(/\\/g, "/")).digest("hex").slice(0, 24));
    assertDirectories(original);
    assertDirectories(destination);
    if (existsSync(original)) {
      if (existsSync(destination)) {
        if (readdirSync(original).length)
          throw Error("Two browser profiles exist for this account. Preserve both and resolve the storage conflict before retrying.");
        rmdirSync(original);
        return destination;
      }
      mkdirSync(dirname(destination), { recursive: true });
      renameSync(original, destination);
    }
    return destination;
  }
  module.exports = { resolveBrowserProfile, assertDirectories };
});

// helper/src/services/card-pulls/vendor/browser.js
var require_browser = __commonJS(function(exports, module) {
  var __dirname = import.meta.dir + "/native-assets";
  var { mkdirSync, existsSync, readFileSync, writeFileSync } = __require("fs");
  var { join } = __require("path");
  var { randomUUID } = __require("crypto");
  var { resolveBrowserProfile } = require_browser_profile();
  var CAMOUFOX_BUILD = "158.0.1-beta.41";
  function browserChoice() {
    const choice = (process.env.CARD_PULLS_BROWSER || "camoufox").trim().toLowerCase();
    if (choice === "chromium") {
      throw Error("Character Browser now uses Camoufox only. Remove CARD_PULLS_BROWSER=chromium or set it to camoufox, then restart the Character Browser helper. Your previous browser profile has been preserved. No browser was started.");
    }
    if (choice !== "camoufox") {
      throw Error("CARD_PULLS_BROWSER must be camoufox or unset. No browser was started.");
    }
    return choice;
  }
  function profileDirectory(directory) {
    browserChoice();
    return join(directory, "browser-camoufox");
  }
  function savedPreset(directory, getRandomPreset) {
    mkdirSync(directory, { recursive: true });
    const file = join(directory, "card-pulls-identity.json");
    if (!existsSync(file)) {
      const os = process.platform === "win32" ? "windows" : process.platform === "darwin" ? "macos" : "linux";
      const preset = getRandomPreset(os, 158);
      if (!preset)
        throw Error("Camoufox could not create a browser identity.");
      writeFileSync(file, JSON.stringify({ version: 1, preset }), { flag: "wx", mode: 384 });
    }
    let identity;
    try {
      identity = JSON.parse(readFileSync(file, "utf8"));
    } catch (_) {}
    if (identity?.version !== 1 || !identity.preset?.navigator || !identity.preset?.screen) {
      throw Error("The saved Camoufox identity is unreadable. Restore its backup before retrying.");
    }
    return identity.preset;
  }
  async function launchJanitorBrowser(directory, mode) {
    browserChoice();
    directory = resolveBrowserProfile(directory);
    const { selectedLaunchPath } = await import("camoufox/dist/pkgman.js");
    try {
      if (!existsSync(selectedLaunchPath(CAMOUFOX_BUILD)))
        throw Error("Missing browser");
    } catch {
      throw Error("Browser integration isn\u2019t installed. Open Character Browser Settings \u2192 Browser integration to set it up, then retry.");
    }
    const { Camoufox, getRandomPreset } = await import("camoufox");
    const context = await Camoufox({
      browser: CAMOUFOX_BUILD,
      persistent_context: true,
      user_data_dir: directory,
      headless: mode !== "visible",
      timeout: 30000,
      ...mode === "remote-login" ? { viewport: { width: 440, height: 620 }, deviceScaleFactor: 2 } : {},
      fingerprint_preset: savedPreset(directory, getRandomPreset),
      window: [1100, 820],
      exclude_addons: ["UBO"],
      addons: [process.env.CARD_PULLS_GUARD_PATH || join(__dirname, "retrieval-guard")],
      serviceWorkers: "block",
      acceptDownloads: false,
      firefox_user_prefs: {
        "browser.sessionstore.resume_from_crash": false,
        "browser.sessionstore.resume_session_once": false,
        "browser.startup.page": 0
      },
      pin_cpu_cores: false
    });
    context.setDefaultTimeout(15000);
    context.setDefaultNavigationTimeout(20000);
    return context;
  }
  async function verifyInterception(context) {
    const token = randomUUID();
    const url = `http://card-pulls-check.invalid/${token}`;
    const handler = (route) => route.fulfill({ contentType: "text/plain", body: token });
    const page = await context.newPage();
    try {
      await context.route(url, handler);
      const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 5000 });
      if (!response || await response.text() !== token)
        throw Error("Interception failed");
      const ready = await page.locator('meta[name="card-pulls-guard"]').getAttribute("content", { timeout: 5000 });
      if (ready !== "v1")
        throw Error("Browser guard not loaded");
    } catch (error) {
      throw Error("Browser request blocking failed its startup check. Character Browser stopped before contacting the source site. Check the installed Camoufox and Playwright versions.", { cause: error });
    } finally {
      await context.unroute(url, handler).catch(() => {});
      await page.close().catch(() => {});
    }
  }
  module.exports = { CAMOUFOX_BUILD, browserChoice, profileDirectory, savedPreset, launchJanitorBrowser, verifyInterception };
});

// helper/src/services/card-pulls/vendor/autotrigger.js
var require_autotrigger = __commonJS(function(exports, module) {
  var INPUT_CANDIDATES = [
    "textarea[placeholder]",
    "form textarea",
    "textarea",
    'div[contenteditable="true"]',
    '[contenteditable="true"]',
    '[contenteditable="plaintext-only"]',
    '[data-lexical-editor="true"]',
    '[role="textbox"]'
  ];
  async function pickChatPage(context) {
    let fallback = null;
    for (const p of context.pages()) {
      const url = p.url();
      if (!url.includes("janitorai.com"))
        continue;
      if (/\/chats?\//i.test(url))
        return p;
      fallback = fallback || p;
    }
    return fallback;
  }
  async function findInput(page, override, timeout = 30000) {
    const candidates = override ? [override] : INPUT_CANDIDATES;
    const deadline = Date.now() + timeout;
    const scopes = () => {
      try {
        const main = page.mainFrame ? page.mainFrame() : null;
        return [page, ...page.frames().filter((f) => f !== main)];
      } catch (_) {
        return [page];
      }
    };
    while (Date.now() < deadline) {
      for (const scope of scopes()) {
        for (const sel of candidates) {
          const loc = scope.locator(sel).last();
          if (await loc.count() > 0 && await loc.isVisible().catch(() => false)) {
            return { loc, sel };
          }
        }
      }
      await page.waitForTimeout(300);
    }
    return null;
  }
  function collectComposerState() {
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const q = (s) => document.querySelectorAll(s).length;
    const overlay = document.querySelector('[class*="modalOverlay" i], [class*="ModalOverlay"]');
    const textareas = Array.prototype.slice.call(document.querySelectorAll("textarea"));
    const iframes = Array.prototype.slice.call(document.querySelectorAll("iframe"));
    return {
      url: location.href,
      title: document.title.slice(0, 80),
      readyState: document.readyState,
      textareas: textareas.length,
      textareasVisible: textareas.filter(vis).length,
      editable: q('[contenteditable="true"], [contenteditable="plaintext-only"], [data-lexical-editor="true"]'),
      textboxRoles: q('[role="textbox"]'),
      iframes: iframes.length,
      iframeSrcs: iframes.map((f) => String(f.src || f.getAttribute("src") || "").slice(0, 120)),
      overlay: overlay ? vis(overlay) ? "visible" : "hidden" : "none",
      bodyStart: (document.body ? document.body.innerText : "").replace(/\s+/g, " ").trim().slice(0, 160)
    };
  }
  async function describeComposerState(page) {
    const parts = [];
    try {
      parts.push(JSON.stringify(await page.evaluate(collectComposerState)));
    } catch (e) {
      parts.push("page state unavailable: " + String(e && e.message || e).slice(0, 120));
    }
    try {
      const frames = [];
      for (const f of page.frames()) {
        const entry = { url: String(f.url()).slice(0, 140) };
        try {
          entry.state = await f.evaluate(() => ({
            ready: document.readyState,
            textareas: document.querySelectorAll("textarea").length,
            editors: document.querySelectorAll('[role="textbox"],[contenteditable="true"],[contenteditable="plaintext-only"]').length,
            body: (document.body ? document.body.innerText : "").replace(/\s+/g, " ").trim().slice(0, 80)
          }));
        } catch (e) {
          entry.state = "unavailable: " + String(e && e.message || e).slice(0, 80);
        }
        frames.push(entry);
      }
      parts.push("frames[" + frames.length + "]: " + JSON.stringify(frames));
    } catch (e) {
      parts.push("frames unavailable: " + String(e && e.message || e).slice(0, 120));
    }
    return parts.join(" | ");
  }
  async function dismissModals(page, { timeout = 4000 } = {}) {
    const overlay = page.locator('[class*="modalOverlay" i], [class*="ModalOverlay"]').last();
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (await overlay.count() === 0)
        return;
      if (!await overlay.isVisible().catch(() => false))
        return;
      const close = page.locator('[class*="modal" i] button[aria-label*="close" i], ' + '[role="dialog"] button[aria-label*="close" i]').first();
      if (await close.count() > 0 && await close.isVisible().catch(() => false)) {
        await close.click().catch(() => {});
      } else {
        await page.keyboard.press("Escape").catch(() => {});
      }
      await page.waitForTimeout(300);
    }
  }
  function parseCharacterId(input) {
    const s = String(input || "").trim();
    const m = s.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    if (!m)
      throw new Error("no character id found in: " + s);
    return m[0];
  }
  async function authedFetch(page, url, init = {}, limits) {
    let target;
    try {
      target = new URL(url);
    } catch (_) {}
    if (!target || target.protocol !== "https:" || target.port || target.username || target.password || !["janitorai.com", "www.janitorai.com"].includes(target.hostname)) {
      throw new Error("Authenticated requests must stay on JanitorAI.");
    }
    if (limits && (limits.timeoutMs !== undefined && (!Number.isInteger(limits.timeoutMs) || limits.timeoutMs < 1) || limits.maxBytes !== undefined && (!Number.isInteger(limits.maxBytes) || limits.maxBytes < 1 || limits.maxBytes > 16 * 1024 * 1024) || limits.strictUtf8 !== undefined && typeof limits.strictUtf8 !== "boolean")) {
      throw new Error("Invalid authenticated request limits.");
    }
    return page.evaluate(async ({ u, i, bounds }) => {
      function findToken() {
        const b64 = (s) => {
          try {
            return atob(s);
          } catch (e) {}
          try {
            return atob(s.replace(/-/g, "+").replace(/_/g, "/"));
          } catch (e) {}
          return null;
        };
        const extract = (rawIn) => {
          let raw = rawIn;
          if (!raw)
            return null;
          try {
            raw = decodeURIComponent(raw);
          } catch (e) {}
          if (raw.indexOf("base64-") === 0)
            raw = raw.slice(7);
          if (raw.indexOf("eyJ") === 0 && raw.split(".").length === 3)
            return raw;
          for (const s of [b64(raw), raw]) {
            if (!s)
              continue;
            const mm = s.match(/"access_token":"(eyJ[^"]+)"/);
            if (mm)
              return mm[1];
            try {
              const o = JSON.parse(s);
              const c = o && (o.access_token || o.accessToken || o.token || o.currentSession && o.currentSession.access_token);
              if (typeof c === "string" && c.indexOf("eyJ") === 0)
                return c;
            } catch (e) {}
          }
          return null;
        };
        try {
          const parts = {};
          for (const c of (document.cookie || "").split("; ")) {
            const eq = c.indexOf("=");
            if (eq < 0)
              continue;
            const mm = c.slice(0, eq).match(/^(sb-.*-auth-token)(?:\.(\d+))?$/);
            if (!mm)
              continue;
            const base = mm[1];
            const idx = mm[2] ? parseInt(mm[2], 10) : 0;
            (parts[base] = parts[base] || {})[idx] = c.slice(eq + 1);
          }
          for (const base in parts) {
            const idxs = Object.keys(parts[base]).map(Number).sort((a, b) => a - b);
            let joined = "";
            for (const j of idxs)
              joined += parts[base][j];
            const t = extract(joined);
            if (t)
              return t;
          }
        } catch (e) {}
        try {
          for (let k = 0;k < localStorage.length; k += 1) {
            const t = extract(localStorage.getItem(localStorage.key(k)));
            if (t)
              return t;
          }
        } catch (e) {}
        return null;
      }
      const token = findToken();
      const headers = Object.assign({ accept: "application/json, text/plain, */*" }, i && i.headers || {});
      if (token)
        headers.authorization = "Bearer " + token;
      if (!bounds) {
        const r = await fetch(u, Object.assign({ credentials: "include" }, i, { headers, redirect: "error", signal: AbortSignal.timeout(30000) }));
        return { status: r.status, body: await r.text() };
      }
      const controller = new AbortController;
      let timedOut = false, reader, phase = "request", httpStatus, failureReason;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, bounds.timeoutMs ?? 30000);
      try {
        const r = await fetch(u, Object.assign({ credentials: "include" }, i, { headers, redirect: "error", signal: controller.signal }));
        httpStatus = Number.isInteger(r.status) && r.status >= 100 && r.status <= 599 ? r.status : undefined;
        phase = "body";
        if (bounds.maxBytes === undefined)
          return { status: r.status, body: await r.text() };
        const tooLarge = () => {
          failureReason = "response-too-large";
          controller.abort();
          throw new Error("AUTHED_FETCH_TOO_LARGE");
        };
        const length = r.headers?.get("content-length");
        if (length && /^\d+$/.test(length.trim()) && Number(length) > bounds.maxBytes)
          tooLarge();
        if (!r.body)
          return { status: r.status, body: "" };
        if (typeof r.body.getReader !== "function") {
          failureReason = "body-unreadable";
          throw new Error("AUTHED_FETCH_UNREADABLE");
        }
        reader = r.body.getReader();
        const bytes = new Uint8Array(bounds.maxBytes);
        let size = 0;
        while (true) {
          const chunk = await reader.read();
          if (controller.signal.aborted) {
            failureReason = "aborted";
            throw new Error("AUTHED_FETCH_ABORTED");
          }
          if (chunk.done)
            break;
          const byteChunk = chunk.value;
          if (!ArrayBuffer.isView(byteChunk) || Object.prototype.toString.call(byteChunk) !== "[object Uint8Array]" || byteChunk.BYTES_PER_ELEMENT !== 1 || !Number.isInteger(byteChunk.byteLength) || byteChunk.byteLength < 0 || byteChunk.length !== byteChunk.byteLength) {
            failureReason = "body-unreadable";
            throw new Error("AUTHED_FETCH_UNREADABLE");
          }
          if (size + chunk.value.byteLength > bounds.maxBytes)
            tooLarge();
          bytes.set(chunk.value, size);
          size += chunk.value.byteLength;
        }
        phase = "decode";
        return { status: r.status, body: new TextDecoder("utf-8", { fatal: bounds.strictUtf8 === true }).decode(bytes.subarray(0, size)) };
      } catch (error) {
        controller.abort();
        const reason = timedOut ? "timeout" : failureReason || (phase === "request" ? "request-failed" : phase === "body" ? "body-read-failed" : "decode-failed");
        const names = ["Error", "TypeError", "ReferenceError", "SyntaxError", "RangeError", "AbortError", "TimeoutError", "NetworkError", "SecurityError", "InvalidStateError", "NotSupportedError"];
        const errorName = names.includes(error?.name) ? error.name : "UnknownError";
        const marker = timedOut ? "AUTHED_FETCH_TIMEOUT" : reason === "response-too-large" ? `AUTHED_FETCH_TOO_LARGE${httpStatus ? `_HTTP_${httpStatus}` : ""}` : "AUTHED_FETCH_FAILED";
        throw new Error(`${marker}|phase=${phase}|reason=${reason}|errorName=${errorName}|httpStatus=${httpStatus || 0}`);
      } finally {
        clearTimeout(timer);
        try {
          reader?.releaseLock();
        } catch (_) {}
      }
    }, { u: url, i: init, ...limits ? { bounds: limits } : {} });
  }
  async function createChat(page, characterId, personaId) {
    const result = await authedFetch(page, "https://janitorai.com/hampter/chats", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ character_id: characterId, ...personaId ? { persona_id: personaId } : {} })
    });
    if (result.status >= 400) {
      throw new Error(`create chat failed: HTTP ${result.status} ${result.body.slice(0, 200)}`);
    }
    let data;
    try {
      data = JSON.parse(result.body);
    } catch (e) {
      throw new Error("create chat: response was not JSON");
    }
    if (!data || data.id == null)
      throw new Error("create chat: no id in response");
    return String(data.id);
  }
  async function getCaptureChat(page, chatId, personaId) {
    const r = await authedFetch(page, `https://janitorai.com/hampter/chats/${encodeURIComponent(chatId)}`);
    if (r.status >= 400)
      throw new Error(`verify capture persona failed: HTTP ${r.status}`);
    let data;
    try {
      data = JSON.parse(r.body);
    } catch {
      throw new Error("Could not verify the temporary chat persona. Nothing was extracted.");
    }
    if (!data?.chat || String(data.chat.id) !== String(chatId) || data.chat.persona_id !== personaId) {
      throw new Error("JanitorAI did not select the temporary {{user}} persona. Extraction stopped to preserve placeholders.");
    }
    const greetings = Array.isArray(data.chatMessages) ? data.chatMessages.filter((m) => m?.is_bot === true && m.is_main !== false) : [];
    if (greetings.length !== 1 || greetings[0].id == null || typeof greetings[0].message !== "string") {
      throw new Error("Could not verify the original JanitorAI greeting. Extraction stopped to preserve placeholders.");
    }
    return { id: String(chatId), greeting: { id: String(greetings[0].id), text: greetings[0].message } };
  }
  async function fetchCharacter(page, characterId, limits) {
    const result = await authedFetch(page, `https://janitorai.com/hampter/characters/${characterId}`, {}, limits);
    if (result.status >= 400)
      throw new Error(`fetch character failed: HTTP ${result.status}`);
    try {
      return JSON.parse(result.body);
    } catch (e) {
      throw new Error("fetch character: response was not JSON");
    }
  }
  async function sendMessage(page, text, opts = {}) {
    await dismissModals(page, { timeout: 2500 });
    let found = await findInput(page, opts.inputSelector, 8000);
    if (!found) {
      const blank = await page.evaluate(() => !document.title && !(document.body && document.body.innerText.trim()) && document.querySelectorAll('textarea,[contenteditable="true"],[contenteditable="plaintext-only"],[role="textbox"]').length === 0).catch(() => true);
      if (blank) {
        await page.reload({ waitUntil: "load", timeout: 30000 }).catch(() => {});
        await dismissModals(page, { timeout: 2500 });
      }
      found = await findInput(page, opts.inputSelector, 30000);
    }
    if (!found) {
      throw new Error("chat input not found (" + await describeComposerState(page) + ")");
    }
    const { loc, sel } = found;
    await dismissModals(page);
    await abortGeneration(page);
    await loc.scrollIntoViewIfNeeded({ timeout: 8000 }).catch(() => {});
    try {
      await loc.click({ timeout: 8000 });
    } catch (e) {
      await dismissModals(page);
      await loc.click({ timeout: 8000 });
    }
    if (sel.includes("contenteditable")) {
      await loc.evaluate((el) => {
        el.textContent = "";
      });
      await page.keyboard.insertText(text);
    } else {
      await loc.fill(text, { timeout: 8000 });
    }
    if (opts.sendSelector) {
      await page.locator(opts.sendSelector).first().click({ timeout: 8000 });
      return;
    }
    const clicked = await clickSendButton(page, loc);
    if (!clicked) {
      await loc.press("Enter", { timeout: 8000 });
    }
  }
  async function abortGeneration(page, { timeout = 15000 } = {}) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const stop = page.locator('button[aria-label*="stop" i], button[aria-label*="cancel" i]').first();
      if (await stop.count() === 0)
        return;
      if (!await stop.isVisible().catch(() => false))
        return;
      const remaining = deadline - Date.now();
      if (remaining <= 0)
        return;
      await stop.click({ timeout: Math.min(2000, remaining) }).catch(() => {});
      await page.waitForTimeout(300);
    }
  }
  async function clickSendButton(page, loc) {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const clicked = await loc.evaluate((el) => {
        const isSend = (b) => {
          if (!b || b.offsetParent === null || b.disabled)
            return false;
          const label = (b.getAttribute("aria-label") || "").toLowerCase();
          return label.indexOf("stop") < 0 && label.indexOf("cancel") < 0;
        };
        const cands = document.querySelectorAll('button[aria-label*="send" i], ' + 'button[class*="sendButton" i], ' + 'button[type="submit"]');
        for (let i = 0;i < cands.length; i += 1) {
          if (isSend(cands[i])) {
            cands[i].click();
            return true;
          }
        }
        const scope = el.closest("form") || el.parentElement;
        if (scope) {
          const btns = Array.prototype.slice.call(scope.querySelectorAll("button")).filter(isSend);
          if (btns.length) {
            btns[btns.length - 1].click();
            return true;
          }
        }
        return false;
      }).catch(() => false);
      if (clicked)
        return true;
      await page.waitForTimeout(250);
    }
    return false;
  }
  async function deleteChat(page, chatId) {
    if (!chatId)
      return false;
    const result = await authedFetch(page, `https://janitorai.com/hampter/chats/${chatId}`, {
      method: "DELETE"
    });
    if (result.status >= 400 && result.status !== 404 && result.status !== 410)
      throw new Error(`delete chat failed: HTTP ${result.status}`);
    console.log(`[chat] deleted chat ${chatId}`);
    return true;
  }
  async function checkLogin(page) {
    try {
      const r = await authedFetch(page, "https://janitorai.com/hampter/profiles/mine");
      return r.status === 200;
    } catch (_) {
      return false;
    }
  }
  module.exports = {
    sendMessage,
    pickChatPage,
    parseCharacterId,
    createChat,
    getCaptureChat,
    deleteChat,
    fetchCharacter,
    authedFetch,
    checkLogin,
    dismissModals,
    findInput,
    collectComposerState,
    describeComposerState
  };
});

// helper/src/services/card-pulls/vendor/capture.js
var require_capture = __commonJS(function(exports, module) {
  var path = __require("path");
  var { launchJanitorBrowser, verifyInterception } = require_browser();
  var { pickChatPage, authedFetch, checkLogin } = require_autotrigger();
  var ORIGIN = "https://janitorai.com";
  async function pickPage(context) {
    const chat = await pickChatPage(context);
    if (chat)
      return chat;
    return context.pages()[0] || await context.newPage();
  }
  async function getStatus(context) {
    if (!context)
      return { ready: false, loggedIn: false };
    const page = await pickPage(context);
    return { ready: true, loggedIn: await checkLogin(page) };
  }
  async function openLogin(context, waitMs = 180000) {
    const page = await pickPage(context);
    if (await checkLogin(page))
      return { ready: true, loggedIn: true };
    await page.goto(ORIGIN + "/login", { waitUntil: "domcontentloaded" }).catch(() => {});
    const deadline = Date.now() + waitMs;
    while (Date.now() < deadline) {
      await page.waitForTimeout(1500);
      if (await checkLogin(page))
        return { ready: true, loggedIn: true };
    }
    return { ready: true, loggedIn: false };
  }
  async function logout(context) {
    if (!context)
      return { ready: true, loggedIn: false };
    try {
      const page = await pickPage(context);
      if (!page.url().includes("janitorai.com")) {
        await page.goto(ORIGIN, { waitUntil: "domcontentloaded" }).catch(() => {});
      }
      await page.evaluate(() => {
        try {
          localStorage.clear();
        } catch (_) {}
        try {
          sessionStorage.clear();
        } catch (_) {}
      }).catch(() => {});
    } catch (_) {}
    try {
      await context.clearCookies();
    } catch (_) {}
    return { ready: true, loggedIn: false };
  }
  async function requireLogin(context) {
    const page = await pickPage(context);
    if (!page.url().includes("janitorai.com")) {
      await page.goto(ORIGIN, { waitUntil: "domcontentloaded" }).catch(() => {});
    }
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    for (let i = 0;i < 4; i += 1) {
      if (await checkLogin(page))
        return;
      await page.waitForTimeout(800);
    }
    throw new Error("Not logged into JanitorAI \u2014 open the JanitorAI session panel and Log in first.");
  }
  async function getAvatarUrl(page) {
    try {
      return await page.evaluate(() => {
        const imgs = Array.from(document.querySelectorAll("img"));
        const a = imgs.find((img) => img.src.includes("ella.janitorai.com") && (img.src.includes("/bot-avatars/") || img.src.includes("/chats/")));
        return a ? a.src : null;
      });
    } catch (_) {
      return null;
    }
  }
  async function downloadAvatar(page, url) {
    if (!url)
      return "";
    try {
      const data = await page.evaluate(async (u) => {
        const r = await fetch(u, { signal: AbortSignal.timeout(30000) });
        if (!r.ok)
          throw new Error("HTTP " + r.status);
        const blob = await r.blob();
        if (blob.size > 20 * 1024 * 1024)
          throw new Error("Avatar exceeds 20 MB");
        return new Promise((resolve, reject) => {
          const reader = new FileReader;
          reader.onloadend = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
      }, url);
      if (data && data.startsWith("data:image/"))
        return data;
    } catch (_) {}
    return "";
  }
  function applyPersonaOverride(body, persona) {
    const fail = () => {
      throw new Error("JanitorAI persona protection could not be confirmed. Extraction stopped to preserve {{user}} placeholders.");
    };
    const owned = persona?.captureChat;
    if (!body || !persona?.id || persona.name !== "{{user}}" || !owned?.id || String(body.chat?.id) !== owned.id || body.chat?.persona_id !== persona.id || !body.profile?.id || !Array.isArray(body.chatMessages))
      fail();
    const greetings = body.chatMessages.filter((m) => m?.is_bot === true);
    if (greetings.length !== 1 || String(greetings[0].id) !== owned.greeting?.id || typeof owned.greeting?.text !== "string")
      fail();
    greetings[0].message = owned.greeting.text;
    for (const message of body.chatMessages) {
      if (!message || typeof message !== "object")
        fail();
      if (message.is_bot === false)
        message.persona_id = persona.id;
    }
    const appearance = "";
    body.personas = [{
      appearance,
      id: persona.id,
      name: "{{user}}",
      user_id: body.profile.id
    }];
    body.profiles = [{
      appearance,
      id: persona.id,
      name: "{{user}}",
      type: "persona"
    }];
    body.profile = { id: body.profile.id, name: "{{user}}", user_name: "{{user}}", user_appearance: "" };
    body.forcedPromptGenerationCacheRefetch = { ...body.forcedPromptGenerationCacheRefetch, profile: true, chat: true };
    return true;
  }
  function looksLikePayload(obj) {
    return obj && Array.isArray(obj.messages) && obj.messages.some((m) => m && m.role === "system" && typeof m.content === "string");
  }
  function createCaptureDelivery(onCapture) {
    const delivered = new WeakSet;
    return (request, url, payload, source) => {
      try {
        if (delivered.has(request))
          return false;
        delivered.add(request);
        onCapture({ url, payload, source });
        return true;
      } catch (_) {
        return false;
      }
    };
  }
  async function startCapture({
    userDataDir,
    mode = "background",
    onCapture,
    getPersonaOverride,
    allowRequest,
    skipInitialNavigation = false
  }) {
    const dir = path.resolve(userDataDir || "./user-data");
    const context = await launchJanitorBrowser(dir, mode);
    try {
      const deliver = createCaptureDelivery(onCapture);
      const protectedRequests = new WeakSet;
      await context.route(/\/generateAlpha\/?(?:\?[^#]*)?$/, async (route) => {
        const persona = getPersonaOverride ? getPersonaOverride() : null;
        const req = route.request();
        if (!persona || req.method() !== "POST")
          return route.continue();
        let body;
        try {
          const raw = req.postData();
          body = JSON.parse(raw || "null");
          applyPersonaOverride(body, persona);
        } catch (_) {
          onCapture({ error: "JanitorAI persona protection could not be confirmed. Extraction stopped to preserve {{user}} placeholders." });
          return route.abort("blockedbyclient");
        }
        protectedRequests.add(req);
        return route.continue({ postData: JSON.stringify(body) });
      });
      if (allowRequest)
        await context.route("**/*", async (route) => {
          const request = route.request();
          if (!allowRequest(request.url(), request.method(), request.resourceType()))
            return route.abort("blockedbyclient");
          return route.fallback();
        });
      context.on("response", async (response) => {
        const url = response.url();
        if (!/\/generateAlpha\/?(?:\?[^#]*)?$/.test(url))
          return;
        if (getPersonaOverride?.() && !protectedRequests.has(response.request()))
          return;
        let body = null;
        try {
          body = await response.json();
        } catch (_) {
          try {
            const txt = await response.text();
            const i = txt.indexOf("{");
            const j = txt.lastIndexOf("}");
            if (i >= 0 && j > i)
              body = JSON.parse(txt.slice(i, j + 1));
          } catch (e) {
            console.warn("[capture] generateAlpha response body unavailable:", e.message);
            return;
          }
        }
        if (looksLikePayload(body))
          deliver(response.request(), url, body, "generateAlpha");
      });
      await verifyInterception(context);
      const page = context.pages()[0] || await context.newPage();
      if (!skipInitialNavigation)
        await page.goto(ORIGIN, { waitUntil: "domcontentloaded" }).catch(() => {});
      return context;
    } catch (error) {
      await context.close().catch(() => {});
      throw error;
    }
  }

  class BrowserManager {
    constructor(opts = {}) {
      this.opts = opts;
      this.context = null;
      this.modeActive = null;
      this.starting = null;
      this.busy = false;
      this.readers = 0;
      this.personaOverride = null;
    }
    isReady() {
      return this.context != null;
    }
    setPersonaOverride(persona, captureChat) {
      this.personaOverride = persona ? { ...persona, captureChat } : null;
    }
    async ensureStarted(mode = "background") {
      if (this.context && this.modeActive === mode)
        return this.context;
      if (this.context)
        await this.dispose();
      if (this.starting)
        return this.starting;
      this.starting = startCapture({
        userDataDir: this.opts.userDataDir,
        mode,
        onCapture: this.opts.onCapture,
        getPersonaOverride: () => this.personaOverride,
        allowRequest: this.opts.allowRequest,
        skipInitialNavigation: this.opts.skipInitialNavigation
      }).then((ctx) => {
        ctx.on("close", () => {
          if (this.context === ctx) {
            this.context = null;
            this.modeActive = null;
          }
        });
        this.context = ctx;
        this.modeActive = mode;
        this.starting = null;
        return ctx;
      }).catch((e) => {
        this.starting = null;
        throw e;
      });
      return this.starting;
    }
    async withBrowser(fn, { mode = "background", keepOpen = false, parallelRead = false } = {}) {
      if (parallelRead) {
        if (this.busy || !keepOpen || mode !== "background")
          throw Error("The browser is handling an exclusive action.");
        this.readers++;
        try {
          return await fn(await this.ensureStarted(mode));
        } finally {
          this.readers--;
        }
      }
      if (this.busy || this.readers) {
        throw new Error("the capture browser is busy (a login or extraction is already running)");
      }
      this.busy = true;
      try {
        const ctx = await this.ensureStarted(mode);
        return await fn(ctx);
      } finally {
        try {
          if (!keepOpen)
            await this.dispose();
        } finally {
          this.busy = false;
        }
      }
    }
    async dispose() {
      const ctx = this.context;
      this.context = null;
      this.modeActive = null;
      this.starting = null;
      try {
        await ctx?.close();
      } catch (_) {}
    }
  }
  module.exports = {
    applyPersonaOverride,
    createCaptureDelivery,
    startCapture,
    BrowserManager,
    pickPage,
    getStatus,
    openLogin,
    logout,
    requireLogin,
    getAvatarUrl,
    downloadAvatar
  };
});

// helper/src/services/card-pulls/vendor/atomicFile.js
var require_atomicFile = __commonJS(function(exports, module) {
  var fs = __require("fs");
  var path = __require("path");
  var { randomUUID } = __require("crypto");
  function writeAtomic(file, data, encoding = "utf8") {
    const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID()}.tmp`);
    let fd;
    try {
      fd = fs.openSync(temporary, "wx", 384);
      fs.writeFileSync(fd, data, encoding);
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fd = undefined;
      fs.renameSync(temporary, file);
    } finally {
      if (fd !== undefined)
        fs.closeSync(fd);
      try {
        fs.unlinkSync(temporary);
      } catch (e) {
        if (e.code !== "ENOENT")
          throw e;
      }
    }
  }
  module.exports = { writeAtomic };
});

// helper/src/services/card-pulls/vendor/profile.js
var require_profile = __commonJS(function(exports, module) {
  var crypto2 = __require("crypto");
  var fs = __require("fs");
  var path = __require("path");
  var { writeAtomic } = require_atomicFile();
  var { authedFetch } = require_autotrigger();
  var recoveryPaths = new WeakMap;
  function setRecoveryPath(page, file) {
    recoveryPaths.set(page, path.resolve(file));
  }
  function recoveryFile(page) {
    const file = recoveryPaths.get(page);
    if (!file)
      throw new Error("Lumiverse recovery path is missing");
    return file;
  }
  var API_SETTINGS_URL = "https://janitorai.com/hampter/api-settings";
  var PROXY_CONFIGS_URL = `${API_SETTINGS_URL}/proxy-configs`;
  function randomString(len) {
    const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
    let s = "";
    for (let i = 0;i < len; i += 1) {
      s += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return s;
  }
  function buildDummyPreset() {
    const port = 8001 + Math.floor(Math.random() * 57000);
    return {
      api_key: `sk-${randomString(48)}`,
      api_url: `http://127.0.0.1:${port}/v1/chat/completions`,
      model: "gpt-4o",
      name: randomString(12),
      prompt_id: null,
      client_id: crypto2.randomUUID()
    };
  }
  async function getApiSettings(page) {
    const r = await authedFetch(page, API_SETTINGS_URL);
    if (r.status >= 400)
      throw new Error(`get api-settings failed: HTTP ${r.status}`);
    try {
      return JSON.parse(r.body);
    } catch (e) {
      throw new Error("get api-settings: response was not JSON");
    }
  }
  async function patchApiSettings(page, patch) {
    const r = await authedFetch(page, API_SETTINGS_URL, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch)
    });
    if (r.status >= 400) {
      throw new Error(`patch api-settings failed: HTTP ${r.status} ${r.body.slice(0, 200)}`);
    }
    return r.body;
  }
  async function createProxyConfig(page, preset) {
    const r = await authedFetch(page, PROXY_CONFIGS_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(preset)
    });
    if (r.status >= 400) {
      throw new Error(`create proxy-config failed: HTTP ${r.status} ${r.body.slice(0, 200)}`);
    }
    return r.body;
  }
  async function deleteProxyConfig(page, serverId) {
    const r = await authedFetch(page, `${PROXY_CONFIGS_URL}/${serverId}`, { method: "DELETE" });
    if (r.status >= 400 && r.status !== 404)
      throw new Error(`delete proxy-config failed: HTTP ${r.status}`);
    return r.body;
  }
  async function enterExtractionMode(page) {
    if (fs.existsSync(recoveryFile(page))) {
      await restoreProfile(page, JSON.parse(fs.readFileSync(recoveryFile(page), "utf8")));
    }
    const before = await getApiSettings(page);
    const settings = before && before.settings || {};
    const originalSelectedId = settings.selected_proxy_config_id || null;
    const originalSource = settings.source || null;
    const originalGen = settings.generation_settings || null;
    const dummy = buildDummyPreset();
    const snapshot = {
      selectedProxyConfigId: originalSelectedId,
      source: originalSource,
      generationSettings: originalGen,
      dummyServerId: null,
      dummyClientId: dummy.client_id
    };
    writeAtomic(recoveryFile(page), JSON.stringify(snapshot, null, 2));
    try {
      await createProxyConfig(page, dummy);
      const after = await getApiSettings(page);
      const created = (after && after.proxy_configs || []).find((p) => p && p.client_id === dummy.client_id);
      if (!created || !created.id)
        throw new Error("dummy proxy preset not found after create");
      const dummyServerId = created.id;
      snapshot.dummyServerId = dummyServerId;
      writeAtomic(recoveryFile(page), JSON.stringify(snapshot, null, 2));
      await patchApiSettings(page, { selected_proxy_config_id: dummyServerId });
      try {
        await patchApiSettings(page, { source: "proxy" });
      } catch (e) {
        console.warn("[profile] could not force source=proxy:", e.message);
      }
      const prevCtx = originalGen && originalGen.context_length;
      try {
        await patchApiSettings(page, {
          generation_settings: Object.assign({}, originalGen, { context_length: 0 })
        });
      } catch (e) {
        console.warn("[profile] could not force context_length 0:", e.message);
      }
      console.log(`[profile] extraction mode on (context_length ${prevCtx} -> 0, dummy proxy ${dummyServerId} selected)`);
      return snapshot;
    } catch (error) {
      try {
        await restoreProfile(page, snapshot);
      } catch (cleanupError) {
        throw new Error(`${error.message}. ${cleanupError.message}`);
      }
      throw error;
    }
  }
  async function restoreProfile(page, snapshot) {
    if (!snapshot)
      return;
    try {
      if (!snapshot.dummyServerId && snapshot.dummyClientId) {
        const current = await getApiSettings(page);
        const dummy = (current.proxy_configs || []).find((p) => p.client_id === snapshot.dummyClientId);
        snapshot.dummyServerId = dummy ? dummy.id : null;
      }
      const patch = { selected_proxy_config_id: snapshot.selectedProxyConfigId || null };
      if (snapshot.source)
        patch.source = snapshot.source;
      if (snapshot.generationSettings)
        patch.generation_settings = snapshot.generationSettings;
      await patchApiSettings(page, patch);
      if (snapshot.dummyServerId) {
        await deleteProxyConfig(page, snapshot.dummyServerId);
      }
      if (fs.existsSync(recoveryFile(page)))
        fs.unlinkSync(recoveryFile(page));
      console.log("[profile] restored api-settings (selection + generation settings, dummy removed)");
    } catch (error) {
      throw new Error(`Janitor settings cleanup failed: ${error.message}. Recovery details have been kept; the next extraction will retry restoration before making changes.`);
    }
  }
  module.exports = {
    getApiSettings,
    enterExtractionMode,
    restoreProfile,
    setRecoveryPath,
    API_SETTINGS_URL
  };
});

// helper/src/services/card-pulls/vendor/personas.js
var require_personas = __commonJS(function(exports, module) {
  var { authedFetch } = require_autotrigger();
  var PERSONAS_URL = "https://janitorai.com/hampter/personas";
  var USER_MACRO_NAME = "{{user}}";
  function asPersonaList(parsed) {
    if (Array.isArray(parsed))
      return parsed;
    if (parsed && Array.isArray(parsed.personas))
      return parsed.personas;
    if (parsed && Array.isArray(parsed.data))
      return parsed.data;
    return [];
  }
  async function listPersonas(page) {
    const r = await authedFetch(page, PERSONAS_URL);
    if (r.status >= 400)
      throw new Error(`list personas failed: HTTP ${r.status}`);
    try {
      return asPersonaList(JSON.parse(r.body));
    } catch (e) {
      throw new Error("list personas: response was not JSON");
    }
  }
  async function createPersona(page, name) {
    const r = await authedFetch(page, PERSONAS_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        appearance: "",
        avatar: "",
        groupId: null,
        name,
        pronouns: null
      })
    });
    if (r.status >= 400) {
      throw new Error(`create persona failed: HTTP ${r.status} ${r.body.slice(0, 200)}`);
    }
    try {
      return JSON.parse(r.body);
    } catch (e) {
      throw new Error("create persona: response was not JSON");
    }
  }
  async function ensureUserMacroPersona(page) {
    let existing = [];
    try {
      existing = await listPersonas(page);
    } catch (e) {
      console.warn("[persona] could not list personas:", e.message);
    }
    const found = existing.find((p) => p && p.name === USER_MACRO_NAME);
    if (found) {
      console.log(`[persona] reusing existing "${USER_MACRO_NAME}" persona ${found.id}`);
      return found;
    }
    const created = await createPersona(page, USER_MACRO_NAME);
    console.log(`[persona] created "${USER_MACRO_NAME}" persona ${created.id}`);
    return created;
  }
  async function deletePersona(page, personaId) {
    if (!personaId)
      return false;
    const r = await authedFetch(page, `${PERSONAS_URL}/${personaId}`, { method: "DELETE" });
    if (r.status >= 400 && r.status !== 404 && r.status !== 410)
      throw new Error(`delete persona failed: HTTP ${r.status}`);
    console.log(`[persona] deleted persona ${personaId}`);
    return true;
  }
  module.exports = {
    listPersonas,
    createPersona,
    ensureUserMacroPersona,
    deletePersona,
    PERSONAS_URL,
    USER_MACRO_NAME
  };
});

// helper/src/services/card-pulls/public-lore/policy.js
var require_policy = __commonJS(function(exports, module) {
  module.exports = { enforceLoreVisibility: false };
});

// helper/src/services/card-pulls/vendor/worldinfo.js
var require_worldinfo = __commonJS(function(exports, module) {
  function asArray(v) {
    if (Array.isArray(v))
      return v.map((x) => String(x).trim()).filter(Boolean);
    if (typeof v === "string") {
      return v.split(",").map((x) => x.trim()).filter(Boolean);
    }
    return [];
  }
  var bool = (value, fallback) => typeof value === "boolean" ? value : fallback;
  var number = (value, fallback) => Number.isFinite(value) ? value : fallback;
  var string = (value, fallback) => typeof value === "string" ? value : fallback;
  var nullableBool = (value) => typeof value === "boolean" ? value : null;
  function buildEntry(raw, uid) {
    const key = asArray(raw.key ?? raw.keys ?? raw.keywords ?? raw.keysRaw);
    const keysecondary = asArray(raw.keysecondary || raw.secondary_keys || raw.keySecondary);
    const source = raw.content || raw.text;
    const content = typeof source === "string" ? source : "";
    const comment = String(raw.comment || raw.title || raw.name || raw.category || `Entry ${uid}`).trim();
    const order = Number.isFinite(raw.order) ? raw.order : Number.isFinite(raw.priority) ? raw.priority : Number.isFinite(raw.insertion_order) ? raw.insertion_order : 100;
    const constant = raw.constant === true;
    const suppliedProbability = number(raw.probability, 100);
    const probability = Math.min(100, Math.max(0, typeof raw.useProbability !== "boolean" && suppliedProbability <= 1 ? suppliedProbability * 100 : suppliedProbability));
    return {
      extensions: { ...raw.extensions || {}, janitorSource: raw },
      uid,
      key,
      keysecondary,
      comment,
      content,
      constant,
      selective: bool(raw.selective, !constant),
      order,
      position: Number.isFinite(raw.position) ? raw.position : 0,
      disable: bool(raw.disable, raw.disabled === true || raw.enabled === false),
      displayIndex: uid,
      addMemo: bool(raw.addMemo, true),
      group: string(raw.group, ""),
      groupOverride: bool(raw.groupOverride, false),
      groupWeight: Number.isFinite(raw.groupWeight) ? raw.groupWeight : 100,
      sticky: number(raw.sticky, 0),
      cooldown: number(raw.cooldown, 0),
      delay: number(raw.delay, 0),
      probability,
      depth: number(raw.depth, 4),
      useProbability: bool(raw.useProbability, true),
      role: number(raw.role, null),
      vectorized: bool(raw.vectorized, false),
      excludeRecursion: bool(raw.excludeRecursion, false),
      preventRecursion: bool(raw.preventRecursion, false),
      delayUntilRecursion: typeof raw.delayUntilRecursion === "boolean" ? raw.delayUntilRecursion : number(raw.delayUntilRecursion, false),
      scanDepth: number(raw.scanDepth, null),
      caseSensitive: nullableBool(raw.caseSensitive !== undefined ? raw.caseSensitive : raw.case_sensitive),
      matchWholeWords: nullableBool(raw.matchWholeWords),
      useGroupScoring: nullableBool(raw.useGroupScoring),
      automationId: string(raw.automationId, ""),
      selectiveLogic: Number.isFinite(raw.selectiveLogic) ? raw.selectiveLogic : 0,
      ignoreBudget: bool(raw.ignoreBudget, false),
      matchPersonaDescription: bool(raw.matchPersonaDescription, false),
      matchCharacterDescription: bool(raw.matchCharacterDescription, false),
      matchCharacterPersonality: bool(raw.matchCharacterPersonality, false),
      matchCharacterDepthPrompt: bool(raw.matchCharacterDepthPrompt, false),
      matchScenario: bool(raw.matchScenario, false),
      matchCreatorNotes: bool(raw.matchCreatorNotes, false),
      outletName: string(raw.outletName, ""),
      triggers: asArray(raw.triggers),
      characterFilter: {
        isExclude: bool(raw.characterFilter?.isExclude, false),
        names: asArray(raw.characterFilter?.names),
        tags: asArray(raw.characterFilter?.tags)
      }
    };
  }
  function buildWorldInfo(rawEntries) {
    const entries = {};
    let uid = 0;
    for (const raw of rawEntries) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw))
        continue;
      const entry = buildEntry(raw, uid);
      if (!entry.content.trim())
        continue;
      entries[String(uid)] = entry;
      uid += 1;
    }
    return { entries };
  }
  function coerceEntries(parsed) {
    if (Array.isArray(parsed))
      return parsed;
    if (parsed && Array.isArray(parsed.entries))
      return parsed.entries;
    if (parsed && parsed.entries && typeof parsed.entries === "object") {
      return Object.values(parsed.entries);
    }
    if (parsed && Array.isArray(parsed.lorebook))
      return parsed.lorebook;
    return [];
  }
  module.exports = { buildWorldInfo, buildEntry, coerceEntries };
});

// helper/src/services/card-pulls/vendor/lorebook-page.js
var require_lorebook_page = __commonJS(function(exports, module) {
  var { authedFetch } = require_autotrigger();
  var PAGE_BYTES = 4 * 1024 * 1024;
  var TEXT_CHARACTERS = 48000;
  var TIMEOUT_MS = 4000;
  var UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  var object = (value) => value && typeof value === "object" && !Array.isArray(value);
  var own = (value, key) => object(value) && Object.prototype.hasOwnProperty.call(value, key);
  var FAILURE_PHASES = ["request", "body", "decode", "evaluate", "parse"];
  var FAILURE_REASONS = ["timeout", "response-too-large", "body-unreadable", "aborted", "request-failed", "body-read-failed", "decode-failed"];
  var ERROR_NAMES = ["Error", "TypeError", "ReferenceError", "SyntaxError", "RangeError", "AbortError", "TimeoutError", "NetworkError", "SecurityError", "InvalidStateError", "NotSupportedError", "UnknownError"];
  function safeErrorName(error, message) {
    if (ERROR_NAMES.includes(error?.name) && error.name !== "Error")
      return error.name;
    const wrapped = message.match(/^page\.evaluate(?:Handle)?:\s*([A-Za-z]+Error):/);
    return wrapped && ERROR_NAMES.includes(wrapped[1]) ? wrapped[1] : ERROR_NAMES.includes(error?.name) ? error.name : "UnknownError";
  }
  function fetchFailure(error, phase, knownStatus) {
    const message = typeof error?.message === "string" ? error.message : "";
    const marker = message.match(/AUTHED_FETCH_(?:FAILED|TIMEOUT|TOO_LARGE(?:_HTTP_\d{3})?)\|phase=([a-z]+)\|reason=([a-z-]+)\|errorName=([A-Za-z]+)\|httpStatus=(\d{1,3})(?!\d)/);
    if (marker && FAILURE_PHASES.includes(marker[1]) && FAILURE_REASONS.includes(marker[2]) && ERROR_NAMES.includes(marker[3])) {
      const httpStatus = Number(marker[4]);
      return {
        phase: marker[1],
        reason: marker[2],
        errorName: marker[3],
        ...httpStatus >= 100 && httpStatus <= 599 ? { httpStatus } : {}
      };
    }
    const errorName = safeErrorName(error, message);
    const legacyStatus = Number(message.match(/AUTHED_FETCH_TOO_LARGE_HTTP_(\d{3})(?!\d)/)?.[1]);
    const httpStatus = knownStatus ?? legacyStatus;
    const reason = /\bAUTHED_FETCH_TIMEOUT\b/.test(message) ? "timeout" : /\bAUTHED_FETCH_TOO_LARGE(?:_HTTP_\d{3})?\b/.test(message) ? "response-too-large" : phase === "parse" ? "parse-failed" : ["TypeError", "ReferenceError", "SyntaxError", "RangeError", "InvalidStateError", "NotSupportedError"].includes(errorName) ? "runtime-failed" : "unknown-failure";
    return { phase, reason, errorName, ...Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599 ? { httpStatus } : {} };
  }
  function baseResult(id, status) {
    const bookId = typeof id === "string" && UUID.test(id) ? id.toLowerCase() : "";
    return { bookId, sourceUrl: bookId ? `https://janitorai.com/scripts/${bookId}` : "", source: "lorebook-page", status, text: "" };
  }
  function descriptionText(value) {
    const entities = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", ndash: "\u2013", mdash: "\u2014", hellip: "\u2026", lsquo: "\u2018", rsquo: "\u2019", ldquo: "\u201C", rdquo: "\u201D" };
    return value.replace(/<!--[^]*?(?:-->|$)/g, "").replace(/<(script|style|template|noscript)\b(?:[^"'<>]|"[^"]*"|'[^']*')*>[^]*?(?:<\/\1\s*>|$)/gi, "").replace(/<\/?([a-z][\w:-]*)(?=[\s/>])(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi, (_tag, name) => {
      if (/^hr$/i.test(name))
        return `

`;
      if (/^(?:br|p|div|li|h[1-6]|section|article|blockquote|tr|ul|ol|pre|table|thead|tbody|tfoot|dl|dt|dd|figure|figcaption|address|aside|main|header|footer|nav|details|summary|fieldset|legend)$/i.test(name))
        return `
`;
      if (/^(?:a|abbr|b|bdi|bdo|cite|code|data|del|dfn|em|font|i|ins|kbd|mark|q|rp|rt|ruby|s|samp|small|span|strike|strong|sub|sup|time|tt|u|var|wbr)$/i.test(name))
        return "";
      return " ";
    }).replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
      if (code[0] !== "#")
        return entities[code.toLowerCase()] ?? whole;
      const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isInteger(point) && point > 0 && point <= 1114111 && !(point >= 55296 && point <= 57343) ? String.fromCodePoint(point) : whole;
    }).replace(/\r\n?/g, `
`).replace(/[\t \f\v]+/g, " ").replace(/ *\n */g, `
`).replace(/\n{3,}/g, `

`).trim();
  }
  function sampledDescription(text) {
    if (text.length <= TEXT_CHARACTERS)
      return text;
    const width = Math.floor((TEXT_CHARACTERS - 4) / 3);
    const starts = [0, Math.floor((text.length - width) / 2), text.length - width];
    return starts.map((offset) => {
      let start = offset, end = offset + width;
      if (start && !/\s/u.test(text[start - 1]))
        while (start < end && !/\s/u.test(text[start]))
          start++;
      if (end < text.length && !/\s/u.test(text[end]))
        while (end > start && !/\s/u.test(text[end - 1]))
          end--;
      return text.slice(start, end).trim();
    }).filter(Boolean).join(`

`);
  }
  function parseLorebookPage(html, id) {
    const base = baseResult(id, "invalid");
    if (!base.bookId || typeof html !== "string")
      return { ...base, phase: "parse", reason: !base.bookId ? "invalid-book-id" : "invalid-response" };
    if (Buffer.byteLength(html, "utf8") > PAGE_BYTES)
      return { ...base, status: "too-large", phase: "parse", reason: "response-too-large" };
    const stores = /(?:window\.)?mbxM\.push\(\s*JSON\.parse\(\s*("(?:[^"\\]|\\.)*")\s*\)\s*\)/g;
    const candidates = [];
    let match, malformed = false, recognized = false, rejected = false, targetIsScript = false;
    while (match = stores.exec(html)) {
      let store;
      try {
        store = JSON.parse(JSON.parse(match[1]));
      } catch (_) {
        malformed = true;
        continue;
      }
      if (!object(store)) {
        malformed = true;
        continue;
      }
      const values = [store, ...Object.values(store).filter(object)];
      const local = [];
      let storeIdentified = false, storeRejected = false;
      for (const value of values) {
        const script = own(value, "script") && object(value.script) ? value.script : null;
        const published = own(value, "scriptPublishedContent") && object(value.scriptPublishedContent) ? value.scriptPublishedContent : null;
        if (!script && !published)
          continue;
        recognized = true;
        const ids = [value.script_id, value.scriptId, value.book_id, value.bookId, script?.id, script?.script_id, script?.scriptId, published?.script_id, published?.scriptId, published?.book_id, published?.bookId].filter((value) => value != null);
        const types = [value.type, script?.type, published?.type].filter((value) => typeof value === "string").map((value) => value.toLowerCase());
        const wrongIdentity = ids.some((value) => typeof value !== "string" || value.toLowerCase() !== base.bookId);
        const scriptType = types.some((value) => value === "advanced" || value === "script");
        if (scriptType && ids.length && !wrongIdentity)
          targetIsScript = true;
        if (wrongIdentity || scriptType) {
          rejected = true;
          storeRejected = true;
          continue;
        }
        if (ids.length)
          storeIdentified = true;
        const primary = typeof published?.content === "string" ? descriptionText(published.content) : "";
        const fallback = typeof script?.description === "string" ? descriptionText(script.description) : "";
        local.push({ text: primary || fallback, identified: ids.length > 0, published: !!primary });
      }
      for (const candidate of local)
        candidates.push({
          ...candidate,
          identified: candidate.identified || candidate.published && storeIdentified && !storeRejected
        });
    }
    if (targetIsScript)
      return { ...base, phase: "parse", reason: "page-store-rejected" };
    const identified = candidates.filter((candidate) => candidate.identified);
    const eligible = identified.length ? identified : rejected ? [] : candidates;
    const published = eligible.filter((candidate) => candidate.published);
    const texts = [...new Set((published.length ? published : eligible).map((candidate) => candidate.text).filter(Boolean))];
    if (texts.length > 1 || !eligible.length && (rejected || malformed))
      return { ...base, phase: "parse", reason: texts.length > 1 ? "page-store-ambiguous" : rejected ? "page-store-rejected" : "page-store-invalid" };
    if (!texts.length)
      return {
        ...base,
        status: recognized ? "empty" : malformed ? "invalid" : "unavailable",
        phase: "parse",
        reason: recognized ? "description-empty" : malformed ? "page-store-invalid" : "page-store-missing"
      };
    const full = texts[0];
    const text = sampledDescription(full);
    return {
      ...base,
      status: text ? "available" : "empty",
      text,
      sourceCharacters: full.length,
      truncated: full.length > TEXT_CHARACTERS,
      ...!text ? { phase: "parse", reason: "description-sampled-empty" } : {}
    };
  }
  async function fetchLorebookPage(page, id, options = {}) {
    const base = baseResult(id, "invalid");
    if (!base.bookId)
      return { ...base, phase: "evaluate", reason: "invalid-book-id" };
    const timeoutMs = options.timeoutMs ?? TIMEOUT_MS, maxBytes = options.maxBytes ?? PAGE_BYTES;
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000 || !Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > PAGE_BYTES)
      return { ...base, phase: "evaluate", reason: "invalid-options" };
    let phase = "evaluate", httpStatus;
    try {
      const response = await authedFetch(page, base.sourceUrl, { headers: { accept: "text/html" } }, { timeoutMs, maxBytes });
      const responseStatus = response?.status;
      if (!Number.isInteger(responseStatus) || responseStatus < 100 || responseStatus > 599)
        return { ...base, phase: "request", reason: "invalid-response" };
      httpStatus = responseStatus;
      if (httpStatus < 200 || httpStatus >= 300)
        return { ...base, status: "unavailable", httpStatus, phase: "request", reason: "http-error" };
      if (typeof response.body !== "string")
        return { ...base, httpStatus, phase: "body", reason: "invalid-response" };
      if (Buffer.byteLength(response.body, "utf8") > maxBytes)
        return { ...base, status: "too-large", httpStatus, phase: "body", reason: "response-too-large" };
      phase = "parse";
      return { ...parseLorebookPage(response.body, base.bookId), httpStatus };
    } catch (error) {
      const failure = fetchFailure(error, phase, httpStatus);
      const status = failure.reason === "timeout" ? "timeout" : failure.reason === "response-too-large" ? "too-large" : "unavailable";
      return { ...base, status, ...failure };
    }
  }
  module.exports = { parseLorebookPage, fetchLorebookPage };
});

// helper/src/services/card-pulls/vendor/publiclore.js
var require_publiclore = __commonJS(function(exports, module) {
  var { authedFetch } = require_autotrigger();
  var policy = require_policy();
  var { buildWorldInfo } = require_worldinfo();
  var { fetchLorebookPage } = require_lorebook_page();
  var ORIGIN = "https://janitorai.com";
  function lorebookScriptRefs(meta) {
    if (!meta || !Array.isArray(meta.scripts))
      return [];
    return meta.scripts.filter((s) => s && s.type === "lorebook" && s.id != null).map((s) => ({
      id: String(s.id),
      title: s.title || "",
      isPublic: s.is_public !== false
    }));
  }
  function jsScriptSource(rec) {
    if (!rec)
      return "";
    const raw = rec.script;
    if (typeof raw !== "string")
      return "";
    const s = raw.trim();
    if (!s)
      return "";
    try {
      JSON.parse(s);
      return "";
    } catch (_) {}
    return s;
  }
  function structuredScriptEntries(rec) {
    let raw = rec && rec.script;
    if (typeof raw === "string") {
      try {
        raw = JSON.parse(raw);
      } catch (_) {
        return null;
      }
    }
    if (Array.isArray(raw))
      return raw;
    if (!raw || typeof raw !== "object")
      return null;
    if (Array.isArray(raw.entries))
      return raw.entries;
    if (raw.entries && typeof raw.entries === "object")
      return Object.values(raw.entries);
    if (Array.isArray(raw.lorebook))
      return raw.lorebook;
    return null;
  }
  function parseScriptEntries(rec) {
    return structuredScriptEntries(rec) || [];
  }
  async function fetchPublicLorebook(page, scriptId, ref = {}) {
    const base = { id: String(scriptId), title: ref.title || "", accessible: false };
    const failed = (message, status = 0) => ({ ...base, downloadState: "error", error: message, status });
    let res;
    try {
      res = await authedFetch(page, `${ORIGIN}/hampter/script/${encodeURIComponent(scriptId)}`, {}, ref.limits || { timeoutMs: 30000, maxBytes: 16 * 1024 * 1024, strictUtf8: true });
    } catch (e) {
      const message = String(e.message || e), status = Number(message.match(/httpStatus=(\d{3})\b/)?.[1] || 0);
      return failed(message.includes("AUTHED_FETCH_TOO_LARGE") ? "The lorebook response exceeded the download size limit; it was not truncated." : message.includes("AUTHED_FETCH_TIMEOUT") ? "The lorebook download reached its time limit. Retry when the connection is available." : "The lorebook download failed or returned unreadable data. Retry when the connection is available.", status);
    }
    base.downloadBytes = typeof res?.body === "string" ? new TextEncoder().encode(res.body).byteLength : 0;
    if (!res || res.status >= 400) {
      const status = res ? res.status : 0;
      const message = status === 401 ? "Sign in to JanitorAI, then retry this download." : status === 403 ? "Access was denied. Check your JanitorAI session and retry; the code may be private." : status === 404 ? "The attached lorebook download returned HTTP 404. Its attachment was detected, but its contents were unavailable through this lookup." : status === 429 ? "JanitorAI is limiting requests. Wait a little, then retry." : `JanitorAI download failed${status ? ` (HTTP ${status})` : ""}. Try again later.`;
      return failed(message, status);
    }
    let rec;
    try {
      rec = JSON.parse(res.body);
    } catch (_) {
      return failed("JanitorAI returned an unreadable response. Check your session and retry.");
    }
    if (!rec || typeof rec !== "object" || Array.isArray(rec))
      return failed("JanitorAI returned an invalid lorebook. Retry the download.");
    const sameId = (a, b) => String(a) === String(b) || /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(String(a)) && String(a).toLowerCase() === String(b).toLowerCase();
    if (rec.id != null && !sameId(rec.id, scriptId))
      return { ...base, id: String(rec.id), downloadState: "error", error: "The source returned a different book." };
    const retained = ref.retainScriptResponse ? { scriptResponse: res } : {};
    if (rec.type === "advanced" || rec.type === "script")
      return { ...base, title: rec.title || base.title, attachmentKind: "script", ...retained };
    if (policy.enforceLoreVisibility && (rec.is_code_public !== true || rec.is_public === false))
      return { ...base, downloadState: "private" };
    const structuredEntries = structuredScriptEntries(rec);
    const entries = structuredEntries || [];
    const worldInfo = buildWorldInfo(entries);
    const entryCount = Object.keys(worldInfo.entries).length;
    const scriptSource = entryCount === 0 ? jsScriptSource(rec) : "";
    const pageDescription = scriptSource ? null : await (ref.readPageDescription ? ref.readPageDescription(String(scriptId), rec.title || ref.title || "") : fetchLorebookPage(page, String(scriptId)));
    const common = {
      downloadBytes: base.downloadBytes,
      id: String(rec.id || scriptId),
      title: rec.title || ref.title || "",
      description: pageDescription?.text || rec.description || "",
      ...pageDescription ? { pageDescription } : {},
      isPublic: rec.is_public === true,
      isCodePublic: rec.is_code_public === true
    };
    if (scriptSource) {
      return { ...common, downloadState: "public", isJs: true, scriptSource, ...retained, accessible: false, entryCount: 0, worldInfo };
    }
    const structured = structuredEntries !== null;
    if (structured && entryCount !== entries.length) {
      return { ...failed("Some downloaded lorebook entries were unreadable or empty. The download is incomplete; retry after checking the source."), ...common, publicRecord: rec };
    }
    if (!entryCount && !structured && rec.is_code_public !== false && rec.is_public !== false) {
      return { ...failed("The downloaded lorebook had no readable script. Retry the download."), ...common, publicRecord: rec };
    }
    const readable = entryCount > 0 || structured && (!policy.enforceLoreVisibility || rec.is_code_public !== false);
    return {
      ...common,
      downloadState: readable ? "public" : "private",
      ...!readable && { publicRecord: rec },
      accessible: readable,
      entryCount,
      worldInfo
    };
  }
  async function fetchPublicLorebooks(page, meta) {
    const refs = lorebookScriptRefs(meta);
    const out = [];
    for (const ref of refs) {
      out.push(await fetchPublicLorebook(page, ref.id, ref));
    }
    return out;
  }
  function publicEntryContents(publicLorebooks) {
    const out = [];
    for (const b of publicLorebooks || []) {
      if (!b || !b.accessible || !b.worldInfo || !b.worldInfo.entries)
        continue;
      for (const e of Object.values(b.worldInfo.entries)) {
        if (e && typeof e.content === "string" && e.content.trim())
          out.push(e.content);
      }
    }
    return out;
  }
  module.exports = {
    lorebookScriptRefs,
    jsScriptSource,
    parseScriptEntries,
    fetchPublicLorebook,
    fetchPublicLorebooks,
    publicEntryContents
  };
});

// helper/src/services/card-pulls/vendor/separate.js
var require_separate = __commonJS(function(exports, module) {
  function norm(s) {
    return s.replace(/\s+/g, " ").trim().toLowerCase();
  }
  function getSystemContent(payload) {
    const msgs = payload && Array.isArray(payload.messages) ? payload.messages : [];
    return msgs.filter((m) => m && m.role === "system" && typeof m.content === "string").map((m) => m.content).filter((text) => text.trim()).join(`

`);
  }
  function stripWrappers(text) {
    const removed = [];
    const warnings = [];
    let out = text;
    if (/^\s*\[/.test(out))
      warnings.push("Leading bracketed text was kept because it may contain lore. Review the extracted text before building a lorebook.");
    out = out.replace(/<([^<>\/\n]*?Persona)>[\s\S]*?<\/\1>/gi, (m, tag) => {
      const label = tag.trim().toLowerCase() === "userpersona" ? "userPersona" : "card";
      removed.push({ label, text: m });
      return `
`;
    });
    out = out.replace(/<Scenario>[\s\S]*?<\/Scenario>/gi, (m) => {
      removed.push({ label: "scenario", text: m });
      return `
`;
    });
    out = out.replace(/<Example[^<>\n]*>[\s\S]*?<\/Example[^<>\n]*>/gi, (m) => {
      removed.push({ label: "example", text: m });
      return `
`;
    });
    if (/<\/?[^<>\/\n]*?Persona>/i.test(out))
      warnings.push("Some persona markers could not be matched. Their text was kept; review it before building a lorebook.");
    return { out, removed, warnings };
  }
  function subtractKnownCard(text, knownCard) {
    if (!knownCard || !knownCard.trim())
      return { out: text, removed: [] };
    const known = new Set;
    for (const line of knownCard.split(`
`)) {
      const n = norm(line);
      if (n.length >= 12)
        known.add(n);
    }
    const removed = [];
    const kept = [];
    for (const line of text.split(`
`)) {
      const n = norm(line);
      if (n.length >= 12 && known.has(n))
        removed.push(line);
      else
        kept.push(line);
    }
    return { out: kept.join(`
`), removed };
  }
  function loosePattern(needle) {
    return needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+").replace(/['\u2018\u2019\u02BC]/g, "['\\u2018\\u2019\\u02BC]").replace(/["\u201C\u201D]/g, '["\\u201C\\u201D]').replace(/[-\u2013\u2014]/g, "[-\\u2013\\u2014]");
  }
  function stripPublicEntries(text, publicContents) {
    if (!Array.isArray(publicContents) || !publicContents.length) {
      return { out: text, removed: [] };
    }
    let out = text;
    const removed = [];
    for (const content of publicContents) {
      const needle = String(content || "").trim();
      if (needle.length < 12)
        continue;
      let re;
      try {
        re = new RegExp(loosePattern(needle), "gi");
      } catch (_) {
        continue;
      }
      out = out.replace(re, (m) => {
        removed.push(m);
        return `
`;
      });
    }
    return { out, removed };
  }
  function tidy(text) {
    return text.replace(/[ \t]+\n/g, `
`).replace(/\n{3,}/g, `

`).trim();
  }
  function splitEntries(text) {
    return text.split(/\n\s*\n/).map((b) => b.trim()).filter((b) => b.length > 0);
  }
  function extractCard(payload) {
    const sys = getSystemContent(payload);
    const re = /<(([^<>\/\n]*?)Persona)>([\s\S]*?)<\/\1>/gi;
    let m;
    while (m = re.exec(sys)) {
      if (m[2].trim().toLowerCase() === "user")
        continue;
      return m[3].trim();
    }
    return "";
  }
  function extractCharName(payload) {
    const sys = getSystemContent(payload);
    const re = /<(?!\/)([^<>\n]*?)Persona>/gi;
    let m;
    while (m = re.exec(sys)) {
      if (m[1].trim().toLowerCase() === "user")
        continue;
      const name = m[1].replace(/['\u2019]s\s*$/i, "").trim();
      if (name)
        return name;
    }
    return "";
  }
  function extractScenario(payload) {
    const sys = getSystemContent(payload);
    const m = sys.match(/<Scenario>([\s\S]*?)<\/Scenario>/i);
    return m ? m[1].trim() : "";
  }
  function extractExample(payload) {
    const sys = getSystemContent(payload);
    const m = sys.match(/<Example[^<>\n]*?>([\s\S]*?)<\/Example[^<>\n]*?>/i);
    return m ? m[1].trim() : "";
  }
  function extractFirstMessage(payload) {
    const msgs = payload && Array.isArray(payload.messages) ? payload.messages : [];
    const assistant = msgs.find((m) => m && m.role === "assistant");
    return assistant && typeof assistant.content === "string" ? assistant.content.trim() : "";
  }
  function separate(payload, knownCard, publicContents) {
    const systemContent = getSystemContent(payload);
    const a = stripWrappers(systemContent);
    const b = subtractKnownCard(a.out, knownCard);
    const c = stripPublicEntries(b.out, publicContents);
    const lorebookText = tidy(c.out);
    const removed = a.removed.concat(b.removed.length ? [{ label: "knownCard", text: b.removed.join(`
`) }] : [], c.removed.length ? [{ label: "publicLorebook", text: c.removed.join(`

`) }] : []);
    return {
      systemContent,
      warnings: a.warnings,
      lorebookText,
      removed,
      entries: splitEntries(lorebookText)
    };
  }
  function separateLore(text, publicContents) {
    return tidy(stripPublicEntries(text, publicContents).out);
  }
  module.exports = {
    separateLore,
    separate,
    splitEntries,
    getSystemContent,
    extractCard,
    extractCharName,
    extractScenario,
    extractExample,
    extractFirstMessage
  };
});

// helper/src/services/card-pulls/vendor/character-data.js
var require_character_data = __commonJS(function(exports, module) {
  var { separate, extractFirstMessage, extractCharName, extractCard, extractScenario, extractExample } = require_separate();
  function htmlToText(html) {
    return String(html || "").replace(/<br\s*\/?>/gi, `
`).replace(/<\/(p|div|li|h\d)>/gi, `
`).replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\n{3,}/g, `

`).replace(/[ \t]+/g, " ").trim();
  }
  function buildContextParts(meta) {
    const empty = { description: "", scenario: "", greetings: "", lorebooks: "" };
    if (!meta)
      return empty;
    const descParts = [];
    if (meta.name)
      descParts.push(`Name: ${meta.name}`);
    if (Array.isArray(meta.custom_tags) && meta.custom_tags.length) {
      descParts.push(`Tags: ${meta.custom_tags.join(", ")}`);
    }
    const desc = htmlToText(meta.description);
    if (desc)
      descParts.push(`Card description:
${desc}`);
    const greetings = collectGreetings(meta, "");
    let lorebooks = "";
    if (Array.isArray(meta.scripts)) {
      const books = meta.scripts.filter((s) => s && (s.type === "lorebook" || s.type === "advanced")).map((s) => {
        const title = String(s.title || "").trim();
        const d = htmlToText(s.description);
        if (!title && !d)
          return "";
        return `- ${title}${d ? `: ${d}` : ""}`;
      }).filter(Boolean);
      if (books.length)
        lorebooks = books.join(`
`);
    }
    return {
      description: descParts.join(`

`),
      scenario: htmlToText(meta.scenario),
      greetings: greetings.join(`

---

`),
      lorebooks
    };
  }
  function combineContext(ctx) {
    if (!ctx)
      return "";
    const parts = [];
    if (ctx.description)
      parts.push(ctx.description);
    if (ctx.scenario)
      parts.push(`Scenario:
${ctx.scenario}`);
    if (ctx.greetings)
      parts.push(`Opening message(s):
${ctx.greetings}`);
    if (ctx.lorebooks) {
      parts.push(`Attached lorebooks (public descriptions only \u2014 contents hidden):
${ctx.lorebooks}`);
    }
    return parts.join(`

`);
  }
  function greetingText(value) {
    if (typeof value === "string")
      return value;
    if (!value || typeof value !== "object" || Array.isArray(value))
      return;
    const fields = [value.message, value.text, value.content, value.first_message, value.first_mes, value.firstMessage];
    return fields.find((field) => typeof field === "string" && field.trim()) ?? fields.find((field) => typeof field === "string");
  }
  function greetingSlots(list, keepOpening = false) {
    if (!Array.isArray(list))
      return [];
    return list.flatMap((value, index) => {
      if (value === null)
        return [""];
      const text = greetingText(value);
      if (text !== undefined)
        return [text];
      return keepOpening && index === 0 ? [""] : [];
    });
  }
  function collectGreetings(meta, capturedFirst) {
    const messages = greetingSlots(meta?.first_messages ?? meta?.firstMessages, true);
    const alternates = greetingSlots(meta?.alternate_greetings ?? meta?.alternateGreetings);
    const scalarFields = [meta?.first_message, meta?.first_mes, meta?.firstMessage].map(greetingText);
    const primary = [...scalarFields, greetingText(capturedFirst)].find((value) => value?.trim());
    if (messages.length === 0) {
      if (primary === undefined && !alternates.length && scalarFields.every((value) => value === undefined))
        return [];
      return [primary ?? "", ...alternates];
    }
    const matches = (a, b) => a.trim() === b.trim();
    const alternatesOnly = alternates.length === messages.length && alternates.every((s, i) => matches(s, messages[i]));
    if (alternatesOnly) {
      if (primary !== undefined && matches(messages[0], primary))
        return [primary, ...messages.slice(1)];
      return [primary ?? "", ...messages];
    }
    if (primary !== undefined) {
      if (!messages[0].trim() || matches(messages[0], primary))
        messages[0] = primary;
      else if (!messages.some((s) => matches(s, primary)))
        messages.unshift(primary);
    }
    const represented = new Map;
    for (const message of messages.slice(1)) {
      const key = message.trim();
      represented.set(key, (represented.get(key) ?? 0) + 1);
    }
    for (const alternate of alternates) {
      const key = alternate.trim();
      const remaining = represented.get(key) ?? 0;
      if (remaining)
        represented.set(key, remaining - 1);
      else
        messages.push(alternate);
    }
    return messages;
  }
  function isCardPublic(meta) {
    return !!(meta && (meta.showdefinition === true || meta.showdefinition === 1) && (String(meta.personality || "").trim() || String(meta.scenario || "").trim()));
  }
  function buildPublicCharacter(meta, avatarBase64) {
    const greetings = collectGreetings(meta, "");
    return {
      name: meta && meta.name || "",
      avatarBase64: avatarBase64 || "",
      description: String(meta && meta.personality || "").trim(),
      personality: "",
      scenario: String(meta && meta.scenario || "").trim(),
      firstMessage: greetings[0] || "",
      alternateGreetings: greetings.slice(1),
      exampleMessages: String(meta && meta.example_dialogs || "").trim(),
      creatorNotes: meta && meta.description || "",
      tags: meta && meta.custom_tags || [],
      definitionSource: "janitor"
    };
  }
  function assembleResult(fullCap, card, ctx, meta, avatarBase64, publicContents) {
    const sep = separate(fullCap.payload, "", publicContents);
    const payload = fullCap.payload;
    const greetings = collectGreetings(meta, extractFirstMessage(payload));
    const character = isCardPublic(meta) ? buildPublicCharacter(meta, avatarBase64) : {
      name: extractCharName(payload) || meta && meta.name || "",
      avatarBase64: avatarBase64 || "",
      description: extractCard(payload) || card || "",
      personality: "",
      scenario: extractScenario(payload) || meta && meta.scenario || "",
      firstMessage: greetings[0] || "",
      alternateGreetings: greetings.slice(1),
      exampleMessages: extractExample(payload) || "",
      creatorNotes: meta && meta.description || "",
      tags: meta && meta.custom_tags || [],
      definitionSource: "reconstructed"
    };
    return {
      lorebookText: sep.lorebookText,
      card,
      catalog: combineContext(ctx),
      character
    };
  }
  module.exports = { buildContextParts, combineContext, collectGreetings, isCardPublic, buildPublicCharacter, assembleResult };
});

// helper/src/services/card-pulls/vendor/captureWaiter.js
var require_captureWaiter = __commonJS(function(exports, module) {
  function createCaptureWaiter(waiters, timeout) {
    let resolve, reject;
    const promise = new Promise((yes, no) => {
      resolve = yes;
      reject = no;
    });
    promise.catch(() => {});
    let timer;
    const finish = (fn, value) => {
      clearTimeout(timer);
      waiters.delete(waiter);
      fn(value);
    };
    const waiter = {
      promise,
      resolve: (value) => finish(resolve, value),
      cancel: (error = new Error("Capture cancelled")) => finish(reject, error)
    };
    timer = setTimeout(() => waiter.cancel(new Error("timed out waiting for a generateAlpha capture")), timeout);
    waiters.add(waiter);
    return waiter;
  }
  module.exports = { createCaptureWaiter };
});

// helper/src/services/card-pulls/read-work.ts
import { AsyncLocalStorage } from "async_hooks";
var context = new AsyncLocalStorage;
var currentReadWork = () => context.getStore() ?? { priority: "browse" };
var runReadWork = (work, action) => context.run(work, action);
var canceledRead = () => Object.assign(Error("This read was canceled."), { name: "AbortError", code: "READ_CANCELED" });
var deferredRead = () => Object.assign(Error("Background work is paused."), { code: "READ_DEFERRED" });
function assertReadActive() {
  currentReadWork().signal?.throwIfAborted();
}
function isDeferredRead(error) {
  return error?.code === "READ_DEFERRED" || error?.code === "READ_CANCELED" || error?.name === "AbortError";
}
var rank = { interactive: 0, download: 1, browse: 2, background: 3 };

class WorkQueue {
  limit;
  maxQueued;
  waiting = [];
  active = new Set;
  constructor(limit, maxQueued = 32) {
    this.limit = limit;
    this.maxQueued = maxQueued;
  }
  run(action, work = currentReadWork(), options = {}) {
    if (work.signal?.aborted)
      return Promise.reject(work.signal.reason ?? canceledRead());
    if (this.waiting.length >= this.maxQueued)
      return Promise.reject(Error("Too many requests are waiting. Try again shortly."));
    return new Promise((resolve, reject) => {
      const ticket = { work, action, resolve, reject, key: options.key, exclusive: !!options.exclusive, deferWhenBusy: options.deferWhenBusy, off: () => {} };
      const abort = () => {
        const index = this.waiting.indexOf(ticket);
        if (index < 0)
          return;
        this.waiting.splice(index, 1);
        ticket.off();
        reject(work.signal?.reason ?? canceledRead());
        this.wake();
      };
      work.signal?.addEventListener("abort", abort, { once: true });
      ticket.off = () => work.signal?.removeEventListener("abort", abort);
      this.waiting.push(ticket);
      this.wake();
      if (ticket.deferWhenBusy && this.waiting.includes(ticket)) {
        this.waiting.splice(this.waiting.indexOf(ticket), 1);
        ticket.off();
        reject(deferredRead());
      }
    });
  }
  wake() {
    this.waiting.sort((a, b) => rank[a.work.priority] - rank[b.work.priority]);
    while (this.active.size < Math.max(1, this.limit())) {
      if ([...this.active].some((row) => row.exclusive))
        return;
      const firstExclusive = this.waiting.findIndex((row) => row.exclusive);
      const index = this.waiting.findIndex((row, i) => (firstExclusive < 0 || i <= firstExclusive) && (!row.exclusive || !this.active.size) && (!row.key || ![...this.active].some((active) => active.key === row.key)) && (row.work.priority !== "background" || ![...this.active].some((active) => active.work.priority === "background")));
      if (index < 0) {
        this.yieldForWaiting();
        return;
      }
      const ticket = this.waiting.splice(index, 1)[0];
      this.active.add(ticket);
      const controller = ticket.work.yieldable ? new AbortController : undefined;
      ticket.controller = controller;
      const signal = controller ? ticket.work.signal ? AbortSignal.any([ticket.work.signal, controller.signal]) : controller.signal : ticket.work.signal;
      let resume = false;
      runReadWork({ ...ticket.work, signal }, async () => {
        signal?.throwIfAborted();
        return ticket.action();
      }).then(ticket.resolve, (error) => {
        if (controller?.signal.aborted && !ticket.work.signal?.aborted && !ticket.deferWhenBusy)
          resume = true;
        else
          ticket.reject(error);
      }).finally(() => {
        this.active.delete(ticket);
        ticket.controller = undefined;
        if (resume) {
          if (ticket.work.signal?.aborted) {
            ticket.off();
            ticket.reject(ticket.work.signal.reason ?? canceledRead());
          } else
            this.waiting.push(ticket);
        } else
          ticket.off();
        this.wake();
      });
    }
    this.yieldForWaiting();
  }
  yieldForWaiting() {
    const next = this.waiting[0];
    if (!next)
      return;
    const occupied = [...this.active];
    const sameLane = next.key ? occupied.filter((row) => row.key === next.key) : [];
    const candidates = sameLane.length && !next.exclusive ? sameLane : occupied;
    if (!next.exclusive && candidates.some((row) => row.controller?.signal.aborted))
      return;
    const conflicts = candidates.filter((row) => row.controller && !row.controller.signal.aborted && rank[row.work.priority] > rank[next.work.priority] && (next.exclusive || row.exclusive || next.key && row.key === next.key || this.active.size >= Math.max(1, this.limit())));
    for (const row of next.exclusive ? conflicts : conflicts.slice(0, 1))
      row.controller.abort(deferredRead());
  }
  get busy() {
    return this.active.size + this.waiting.length;
  }
}
var retiringPages = new WeakMap;
async function closeReadPage(page) {
  const browserContext = page.context?.();
  if (!browserContext) {
    await page.close().catch(() => {});
    return;
  }
  let state = retiringPages.get(browserContext);
  if (!state) {
    state = { closing: new Set };
    retiringPages.set(browserContext, state);
  }
  state.closing.add(page);
  try {
    if (!browserContext.pages().some((other) => !other.isClosed() && !state.closing.has(other))) {
      state.anchor ??= browserContext.newPage();
      await state.anchor.catch(() => {});
    }
    await page.close().catch(() => {});
  } finally {
    state.closing.delete(page);
    if (!state.closing.size)
      state.anchor = undefined;
  }
}
async function withReadPage(page, action) {
  const signal = currentReadWork().signal;
  let closing;
  const abort = () => {
    closing ??= closeReadPage(page);
  };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    if (signal?.aborted) {
      abort();
      signal.throwIfAborted();
    }
    const value = await action();
    signal?.throwIfAborted();
    return value;
  } catch (error) {
    if (signal?.aborted)
      throw signal.reason ?? canceledRead();
    throw error;
  } finally {
    signal?.removeEventListener("abort", abort);
    await closing;
  }
}
function waitForRead(promise, signal) {
  if (!signal)
    return promise;
  if (signal.aborted)
    return Promise.reject(signal.reason ?? canceledRead());
  return new Promise((resolve, reject) => {
    const abort = () => {
      signal.removeEventListener("abort", abort);
      reject(signal.reason ?? canceledRead());
    };
    signal.addEventListener("abort", abort, { once: true });
    promise.then((value) => {
      signal.removeEventListener("abort", abort);
      resolve(value);
    }, (error) => {
      signal.removeEventListener("abort", abort);
      reject(error);
    });
  });
}

// helper/src/services/card-pulls/processing-policy.ts
var processingPolicy = {
  readTabs: 2,
  requests: 4,
  browserIdleMs: 60000,
  spareTabIdleMs: 30000
};

// helper/src/services/card-pulls/processing-runtime.ts
class ProcessingRuntime {
  now;
  pools = new Map;
  activity = new Map;
  backgrounds = new Set;
  reads = new Map;
  canceled = new Map;
  constructor(now = Date.now) {
    this.now = now;
  }
  sweep() {
    for (const [key, value] of this.activity)
      if (value.expires <= this.now())
        this.activity.delete(key);
    for (const [key, until] of this.canceled)
      if (until <= this.now())
        this.canceled.delete(key);
  }
  paused(user, source) {
    this.sweep();
    return [...this.activity.values()].some((row) => row.user === user && row.source === source && row.until > this.now());
  }
  interaction(user, client, source, active, revision) {
    if (!client || client.length > 200 || !["janitor", "chub", "saucepan", "datacat"].includes(source) || !Number.isSafeInteger(revision) || revision < 0)
      throw Error("Invalid preview activity.");
    this.sweep();
    const key = JSON.stringify([user, client]), previous = this.activity.get(key);
    if (previous && previous.revision > revision)
      return { active: previous.until > this.now() };
    if (!previous && this.activity.size >= 64)
      throw Error("Too many connected previews.");
    this.activity.set(key, { user, source, revision, until: active ? this.now() + 20000 : 0, expires: this.now() + 30000 });
    return { active };
  }
  async background(user, source, action, caller) {
    const task = { user, source, controller: new AbortController };
    this.backgrounds.add(task);
    const signal = caller ? AbortSignal.any([task.controller.signal, caller]) : task.controller.signal;
    try {
      signal.throwIfAborted();
      const result = await runReadWork({ priority: "background", yieldable: true, signal }, action);
      signal.throwIfAborted();
      return result;
    } finally {
      this.backgrounds.delete(task);
    }
  }
  readKey(user, client, key) {
    if (typeof client !== "string" || !client || client.length > 200 || typeof key !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(key))
      throw Error("Invalid read handle.");
    return JSON.stringify([user, client, key]);
  }
  begin(user, client, key) {
    this.sweep();
    const id = this.readKey(user, client, key);
    if (this.reads.has(id))
      throw Error("This read is already running.");
    if (this.reads.size >= 64)
      throw Error("Too many active reads.");
    const controller = new AbortController;
    this.reads.set(id, controller);
    if (this.canceled.has(id))
      controller.abort(canceledRead());
    return { signal: controller.signal, close: () => {
      if (this.reads.get(id) === controller)
        this.reads.delete(id);
    } };
  }
  cancel(user, client, key) {
    this.sweep();
    const id = this.readKey(user, client, key);
    this.reads.get(id)?.abort(canceledRead());
    this.canceled.set(id, this.now() + 120000);
    while (this.canceled.size > 128)
      this.canceled.delete(this.canceled.keys().next().value);
    return { canceled: true };
  }
  network(user, action) {
    let pool = this.pools.get(user);
    if (!pool) {
      pool = new WorkQueue(() => processingPolicy.requests);
      this.pools.set(user, pool);
    }
    const work = currentReadWork();
    return pool.run(action, work, { deferWhenBusy: work.priority === "background" });
  }
  stop() {
    for (const controller of this.reads.values())
      controller.abort(canceledRead());
    for (const task of this.backgrounds)
      task.controller.abort(deferredRead());
    this.activity.clear();
  }
}

// helper/src/services/card-pulls/character-link.ts
var uuid = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
var invalid = "Paste a character page link from JanitorAI, Chub.ai, or Saucepan.";
function characterSearch(value, source) {
  const search = typeof value === "string" ? value.trim() : "";
  const looksLikeLink = /^[a-z][a-z\d+.-]*:/i.test(search) || /^(?:\/\/|www\.)/i.test(search) || /^[^\s/]+\.[a-z]{2,}(?::\d+)?(?:[/?#]|$)/i.test(search) || /^[\w.-]+[\\/]/.test(search);
  if (!looksLikeLink) {
    if (search.length > 150)
      throw Error("Use a search of 150 characters or fewer.");
    return { search };
  }
  if (search.length > 2048 || /[\s\\]/.test(search))
    throw Error(invalid);
  const raw = /^https:\/\/([^/?#]+)(\/[^?#]*)?(?:[?#].*)?$/i.exec(search);
  if (!raw || !raw[1] || !/^([a-z\d-]+\.)+[a-z]+$/i.test(raw[1]))
    throw Error(invalid);
  const host = raw[1].toLowerCase(), path = raw[2] || "/";
  let link, match;
  if (["janitorai.com", "www.janitorai.com"].includes(host) && (match = new RegExp("^/characters/(" + uuid + ")(?:_[a-z0-9_-]+)?/?$", "i").exec(path))) {
    const id = match[1].toLowerCase();
    link = { source: "janitor", id, url: "https://janitorai.com/characters/" + id };
  } else if (host === "chub.ai" && (match = /^\/characters\/([\w.-]{1,150})\/([\w.-]{1,250})\/?$/.exec(path)) && !match.slice(1).some((v) => v === "." || v === "..")) {
    const id = match[1] + "/" + match[2];
    link = { source: "chub", id, url: "https://chub.ai/characters/" + id };
  } else if (host === "saucepan.ai" && (match = new RegExp("^/companion/(" + uuid + ")/?$", "i").exec(path))) {
    const id = match[1].toLowerCase();
    link = { source: "saucepan", id, url: "https://saucepan.ai/companion/" + id };
  } else if (host === "datacat.run" && (match = new RegExp("^/characters/recent/(" + uuid + ")/?$", "i").exec(path))) {
    const id = match[1].toLowerCase();
    link = { source: "datacat", id, url: "https://datacat.run/characters/recent/" + id };
  }
  if (!link)
    throw Error(invalid);
  if (link.source === "datacat")
    throw Error("Datacat is currently unavailable.");
  if (source && source !== link.source)
    throw Error("This character link belongs to a different site.");
  return { search: link.url, link };
}
function catalogCacheKey(request) {
  return request.url + (request.link || request.feed === "following" ? "#character-view=" + JSON.stringify([request.feed, request.period || "24h", request.nsfw, request.tags, request.search]) : "");
}

// helper/src/services/card-pulls/datacat-lorebook-preview.ts
var record = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var text = (v) => typeof v === "string" ? v.trim() : "";
function datacatBookId(value) {
  if (value !== "embedded")
    throw Error("Choose the embedded Datacat lorebook.");
  return "embedded";
}
function datacatAttachedBooks(meta, blocked = false) {
  const book = meta?.character_book ?? meta?.embedded_lorebook;
  const lorebooks = [];
  if (record(book))
    lorebooks.push({ id: "embedded", title: text(book.name) || "Embedded lorebook", description: text(book.description), kind: "lorebook", attachmentType: "embedded", canOpen: !blocked, visibility: "unknown" });
  const seen = new Set;
  for (const item of Array.isArray(meta?.scripts) ? meta.scripts : []) {
    if (item?.type !== "lorebook" || !text(item.id) || seen.has(item.id))
      continue;
    seen.add(item.id);
    if (lorebooks.length >= 256)
      break;
    lorebooks.push({ id: "source-" + item.id, title: text(item.name) || text(item.title) || "Source lorebook", description: "Listed by the original source. Datacat does not provide a separate reader for this attachment.", kind: "lorebook", attachmentType: "linked", canOpen: false, visibility: "unknown" });
  }
  return { lorebooks, lorebookExportCheck: !blocked && !record(book), lorebookNotice: blocked ? "Datacat downloads are disabled or unavailable for this card." : "Lorebook data is read from the card export when you open it. Download verification and pacing apply. Original-source attachments may not be included." };
}
function datacatLorebookDetail(cardId, data) {
  const book = data?.character_book;
  const base = { source: "datacat", id: "embedded", kind: "lorebook", attachmentType: "embedded", title: text(book?.name) || text(data?.name) || "Card lorebook", url: "https://datacat.run/characters/recent/" + cardId, visibility: "unknown", pageAvailable: false, descriptionHtml: "" };
  if (book == null)
    return { ...base, notice: "This Datacat export does not include an embedded lorebook. Attachments listed on the original site may be absent from the export." };
  if (!record(book))
    throw Error("Datacat returned unsupported lorebook data.");
  const rows = Array.isArray(book.entries) ? book.entries : record(book.entries) ? Object.values(book.entries) : null;
  if (!rows || rows.length > 1e4 || rows.some((row) => !record(row) || typeof (row.content ?? row.text) !== "string"))
    throw Error("Datacat returned unsupported or oversized lorebook entries.");
  const rawJson = JSON.stringify(book);
  if (new TextEncoder().encode(rawJson).length > 8 * 1024 * 1024)
    throw Error("This lorebook exceeds the preview size limit.");
  return { ...base, rawJson, entryCount: rows.length };
}

// helper/src/services/card-pulls/direct-card.ts
import { createHash, randomUUID } from "crypto";
var text2 = (v) => typeof v === "string" ? v : "";
function chubPath(value) {
  const raw = text2(value).replace(/^characters\//, "");
  if (!/^[\w.-]{1,150}\/[\w.-]{1,250}$/.test(raw) || raw.split("/").some((p) => p === "." || p === ".."))
    throw Error("Invalid Chub character path.");
  return raw;
}
function uuid2(value) {
  const id = text2(value);
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))
    throw Error("Invalid source card identifier.");
  return id.toLowerCase();
}
function publicImage(value, hosts) {
  try {
    const u = new URL(text2(value));
    return u.protocol === "https:" && !u.username && !u.password && !u.port && hosts.includes(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
}
function directCard(source, id, url, data, books = [], notices = []) {
  if (!data || typeof data !== "object" || !text2(data.name).trim() || !text2(data.description).trim())
    throw Error("The source did not return a complete character definition. Nothing was saved.");
  for (const key of ["alternate_greetings", "tags"])
    if (data[key] != null && (!Array.isArray(data[key]) || data[key].some((v) => typeof v !== "string")))
      throw Error("The source returned malformed " + key + ". Nothing was saved.");
  const character = { name: data.name, description: text2(data.description), personality: text2(data.personality), scenario: text2(data.scenario), firstMessage: text2(data.first_mes), alternateGreetings: data.alternate_greetings || [], exampleMessages: text2(data.mes_example), creatorNotes: text2(data.creator_notes), creator: text2(data.creator), systemPrompt: text2(data.system_prompt), postHistoryInstructions: text2(data.post_history_instructions), tags: data.tags || [], extensions: data.extensions && typeof data.extensions === "object" && !Array.isArray(data.extensions) ? data.extensions : {} };
  return { id: randomUUID(), source, sourceId: id, sourceUrl: url, createdAt: Date.now(), character, books, notices, ready: true, canCapture: false, fingerprint: "" };
}
async function finishCard(card, avatar, readAvatar) {
  if (avatar)
    try {
      card.character.avatarBase64 = await readAvatar(avatar);
      if (!card.character.avatarBase64)
        throw Error();
    } catch {
      card.notices.push("The avatar could not be downloaded. The card text and available lore are still included.");
    }
  card.fingerprint = createHash("sha256").update(JSON.stringify(card)).digest("hex");
  return card;
}
function embeddedBook(value, name) {
  if (value == null)
    return [];
  if (!value.entries || typeof value.entries !== "object")
    throw Error("The downloaded lorebook is malformed. Nothing was saved.");
  if (!Object.keys(value.entries).length)
    return [];
  return [{ id: "embedded", name: text2(value.name) || name + " lore", kind: "public", worldInfo: value }];
}

// helper/src/services/card-pulls/chub-lorebook-preview.ts
var record2 = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var text3 = (v) => typeof v === "string" ? v.trim() : "";
function chubBookId(value) {
  if (value === "embedded")
    return value;
  if (typeof value === "string" && /^linked-[1-9]\d{0,15}$/.test(value) && Number.isSafeInteger(Number(value.slice(7))))
    return value;
  throw Error("Choose a valid attached Chub lorebook.");
}
function chubPreviewCard(data, path) {
  const node = data?.node;
  if (!record2(node) || !text3(node.name))
    throw Error("Chub did not return this character page.");
  if (node.fullPath != null && chubPath(node.fullPath) !== path)
    throw Error("Chub returned a different character.");
  return node;
}
function chubLinkedBook(data, id, path) {
  chubBookId("linked-" + id);
  const item = data?.node;
  if (!record2(item))
    throw Error("Chub did not supply this lorebook.");
  const actualPath = item.fullPath == null ? undefined : chubPath(text3(item.fullPath).replace(/^lorebooks\//, ""));
  if (item.id != null && String(item.id) !== id || actualPath && path && actualPath !== path || !(String(item.id) === id || actualPath && actualPath === path))
    throw Error("Chub returned a different or unidentified lorebook.");
  if (!record2(item.definition))
    throw Error("Chub did not make this lorebook\u2019s data available to your account.");
  return { item, actualPath, definition: item.definition };
}
function chubAttachedBooks(data) {
  const node = data?.node, def = node?.definition, books = [];
  const embedded = def?.embedded_lorebook ?? def?.character_book;
  if (embedded != null)
    books.push({ id: "embedded", title: text3(embedded.name) || "Embedded lorebook", kind: "lorebook", attachmentType: "embedded", canOpen: true, visibility: "unknown" });
  const ids = new Set;
  for (const raw of Array.isArray(node?.related_lorebooks) ? node.related_lorebooks : []) {
    const value = typeof raw === "number" && Number.isSafeInteger(raw) ? String(raw) : typeof raw === "string" ? raw : "";
    if (!/^[1-9]\d{0,15}$/.test(value) || !Number.isSafeInteger(Number(value)) || ids.has(value))
      continue;
    ids.add(value);
    if (books.length >= 101)
      break;
    const ref = data.nodes?.[value];
    books.push({ id: "linked-" + value, title: text3(ref?.name) || text3(ref?.definition?.name) || "Linked lorebook " + value, kind: "lorebook", attachmentType: "linked", canOpen: true, visibility: "unknown" });
  }
  return books;
}
async function chubLorebookPage(pathValue, bookValue, read) {
  const path = chubPath(pathValue), id = chubBookId(bookValue);
  const data = await read("https://api.chub.ai/api/characters/" + path + "?full=true"), node = chubPreviewCard(data, path);
  const ref = chubAttachedBooks(data).find((book) => book.id === id);
  if (!ref)
    throw Error("This lorebook is no longer attached to this card. Reopen the card preview.");
  let book, title = ref.title, url = "https://chub.ai/characters/" + path;
  if (id === "embedded")
    book = node.definition?.embedded_lorebook ?? node.definition?.character_book;
  else {
    const numeric = id.slice(7), linkedRef = data.nodes?.[numeric];
    const linkedPath = linkedRef?.fullPath ? chubPath(text3(linkedRef.fullPath).replace(/^lorebooks\//, "")) : undefined;
    const linked = await read("https://api.chub.ai/api/lorebooks/" + (linkedPath || numeric) + "?full=true");
    const { item, actualPath, definition: def } = chubLinkedBook(linked, numeric, linkedPath);
    book = def.embedded_lorebook ?? def.character_book ?? (def.entries != null ? def : undefined);
    title = text3(item.name) || text3(book?.name) || title;
    if (actualPath || linkedPath)
      url = "https://chub.ai/lorebooks/" + (actualPath || linkedPath);
  }
  if (!record2(book))
    throw Error("Chub did not supply structured lorebook data.");
  const rows = Array.isArray(book.entries) ? book.entries : record2(book.entries) ? Object.values(book.entries) : null;
  if (!rows || rows.length > 1e4 || rows.some((row) => !record2(row) || typeof (row.content ?? row.text) !== "string"))
    throw Error("Chub returned unsupported or oversized lorebook entries.");
  let rawJson;
  try {
    rawJson = JSON.stringify(book);
  } catch {
    throw Error("Chub returned unreadable lorebook data.");
  }
  if (new TextEncoder().encode(rawJson).length > 8 * 1024 * 1024)
    throw Error("This lorebook exceeds the preview size limit.");
  return { source: "chub", id, kind: "lorebook", attachmentType: ref.attachmentType, title, url, rawJson, entryCount: rows.length, visibility: "unknown", pageAvailable: false, descriptionHtml: "" };
}

// helper/src/services/card-pulls/model.ts
function captureDisplayName(capture) {
  for (const value of [capture?.siteTitle, capture?.character?.name])
    if (typeof value === "string" && value.trim())
      return value.trim();
  return "Untitled";
}
function avatarInput(value) {
  if (!value)
    return null;
  const match = typeof value === "string" && value.match(/^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,([a-z0-9+/=\r\n]+)$/i);
  if (!match || match[2].length > 28000000)
    throw new Error("The captured avatar is invalid or exceeds 20 MB. Review the retrieved card.");
  const ext = /^jpe?g$/i.test(match[1]) ? "jpeg" : match[1].toLowerCase();
  return { data: new Uint8Array(Buffer.from(match[2], "base64")), filename: `avatar.${ext}`, mime_type: `image/${ext}` };
}

// helper/src/services/card-pulls/downloaded-cards.ts
var uuid3 = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function identity(source, value) {
  if (typeof value !== "string" || !value)
    return null;
  let id = value;
  if (/^https?:/i.test(value)) {
    let url;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    if (url.protocol !== "https:" || url.username || url.password || url.port)
      return null;
    const host = url.hostname.replace(/^www\./, "");
    const match = source === "janitor" && host === "janitorai.com" ? url.pathname.match(/^\/characters\/([^/]+)\/?$/) : source === "chub" && ["chub.ai", "characterhub.org"].includes(host) ? url.pathname.match(/^\/characters\/(.+?)\/?$/) : source === "saucepan" && host === "saucepan.ai" ? url.pathname.match(/^\/companion\/([^/]+)\/?$/) : source === "datacat" && host === "datacat.run" ? url.pathname.match(/^\/characters\/(?:recent\/)?([^/]+)\/?$/) : null;
    if (!match)
      return null;
    id = match[1];
    if (source === "janitor")
      id = id.split("_")[0];
  }
  if (source === "chub") {
    id = id.replace(/^characters\//, "");
    if (!/^[\w.-]{1,150}\/[\w.-]{1,250}$/.test(id) || id.split("/").some((part) => part === "." || part === ".."))
      return null;
    return source + ":" + id.toLowerCase();
  }
  return ["janitor", "saucepan", "datacat"].includes(source) && uuid3.test(id) ? source + ":" + id.toLowerCase() : null;
}
function downloadedCardKey(source, card) {
  if (!card || typeof card !== "object")
    return null;
  for (const value of [card.sourceId, card.chubPath, card.path, card.sourceUrl, card.url, card.id]) {
    const key = identity(source, value);
    if (key)
      return key;
  }
  return null;
}
function downloadedCardKeys(rows) {
  return [...new Set(rows.filter((row) => !row.corrupt && !["canceled", "download-failed", "unreadable"].includes(row.status) && typeof row.downloadKey === "string").map((row) => row.downloadKey))];
}

// helper/src/services/card-pulls/service.ts
var import_package = __toESM(require_package(), 1);

// helper/src/services/card-pulls/login-view.ts
import { randomBytes, timingSafeEqual } from "crypto";
var sources = ["janitor", "chub", "saucepan", "datacat"];
var hostnames = { janitor: ["janitorai.com", "www.janitorai.com"], chub: ["chub.ai", "www.chub.ai", "gateway.chub.ai"], saucepan: ["saucepan.ai", "www.saucepan.ai"], datacat: ["datacat.run", "www.datacat.run"] };
function loginPageAllowed(source, value) {
  if (value === "about:blank")
    return true;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password && !u.port && (hostnames[source].includes(u.hostname) || u.hostname === "discord.com" && /^\/(?:login|register|oauth2|api\/(?:v\d+\/)?(?:auth|oauth2))(?:\/|$)/.test(u.pathname) || source === "janitor" && u.hostname.endsWith(".supabase.co"));
  } catch {
    return false;
  }
}
async function fieldPositions(row, page, url) {
  if (row.form?.page !== page || row.form?.url !== url) {
    await row.form?.handle.dispose().catch(() => {});
    row.form = undefined;
    const id = randomBytes(12).toString("hex");
    const handle = await page.evaluateHandle((prefix) => ({ prefix, sequence: 0, buttons: new WeakMap, keys: new WeakMap, groups: new WeakMap }), id);
    row.form = { id, page, url, handle };
  }
  const form = row.form;
  try {
    return await page.evaluate((registry) => {
      const inputs = Array.from(document.querySelectorAll("input:not([disabled]):not([readonly])"));
      const groupFor = (form) => {
        if (!form)
          return;
        let group = registry.groups.get(form);
        if (group === undefined) {
          group = ++registry.sequence;
          registry.groups.set(form, group);
        }
        return group;
      };
      const fields = inputs.filter((node) => ["text", "email", "password", "tel", "search", "url"].includes(node.type)).slice(0, 40).flatMap((node) => {
        const rect = node.getBoundingClientRect();
        const x = Math.max(0, rect.left), y = Math.max(0, rect.top);
        let right = Math.min(innerWidth, rect.right);
        const bottom = Math.min(innerHeight, rect.bottom);
        if (right <= x || bottom <= y || document.elementFromPoint((x + right) / 2, (y + bottom) / 2) !== node)
          return [];
        let key = registry.keys.get(node);
        if (!key || key.type !== node.type) {
          key = { id: registry.prefix + "-" + ++registry.sequence, type: node.type };
          registry.keys.set(node, key);
        }
        const group = groupFor(node.form);
        const mid = (y + bottom) / 2;
        for (let px = 8;px <= Math.min(64, (right - x) / 3); px += 6) {
          const other = document.elementFromPoint(right - px, mid);
          if (!other || other === node)
            continue;
          const control = other.closest("button,[role=button],a,svg");
          if (!control)
            continue;
          const left = control.getBoundingClientRect().left;
          if (left > (x + right) / 2)
            right = left;
          break;
        }
        const css = getComputedStyle(node);
        const rgb = (s) => s.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/)?.slice(1).map(Number);
        let bg = rgb(css.backgroundColor);
        for (let p = node.parentElement;p && !bg; p = p.parentElement)
          bg = rgb(getComputedStyle(p).backgroundColor);
        const metrics = { bg, fg: rgb(css.color), padding: parseFloat(css.paddingLeft), size: parseFloat(css.fontSize), radius: parseFloat(css.borderTopLeftRadius) };
        return [{
          id: key.id,
          group,
          metrics,
          filled: node.value.length > 0,
          x: x / innerWidth,
          y: y / innerHeight,
          right: right / innerWidth,
          bottom: bottom / innerHeight,
          password: node.type === "password",
          email: node.type === "email"
        }];
      });
      const submits = Array.from(document.querySelectorAll("button,input[type=submit],input[type=image]")).filter((node) => node.form && (node.type === "submit" || node.type === "image") && !node.matches(":disabled")).slice(0, 40).flatMap((node) => {
        const rect = node.getBoundingClientRect();
        const x = Math.max(0, rect.left), y = Math.max(0, rect.top);
        const right = Math.min(innerWidth, rect.right), bottom = Math.min(innerHeight, rect.bottom);
        if (right <= x || bottom <= y || !node.contains(document.elementFromPoint((x + right) / 2, (y + bottom) / 2)))
          return [];
        let id = registry.buttons.get(node);
        if (id === undefined) {
          id = ++registry.sequence;
          registry.buttons.set(node, id);
        }
        return [{ id, group: groupFor(node.form), x: x / innerWidth, y: y / innerHeight, right: right / innerWidth, bottom: bottom / innerHeight }];
      });
      return { fields, submits };
    }, form.handle);
  } catch (error) {
    if (row.form === form)
      row.form = undefined;
    await form.handle.dispose().catch(() => {});
    throw error;
  }
}
async function fitLoginDocument(page) {
  const height = await page.evaluate(() => {
    const doc = document.documentElement;
    if (doc.dataset.cardPullsViewport === "ready")
      return 0;
    if (!document.body || document.readyState === "loading")
      return 0;
    const scrollers = Array.from(document.querySelectorAll("main,form,section,div")).slice(0, 400);
    const nested = scrollers.reduce((extra, node) => {
      if (node.clientHeight < 100 || node.clientWidth < innerWidth / 2 || !["auto", "scroll"].includes(getComputedStyle(node).overflowY))
        return extra;
      return Math.max(extra, node.scrollHeight - node.clientHeight);
    }, 0);
    const needed = Math.max(doc.scrollHeight, document.body.scrollHeight, 620 + nested);
    if (needed <= 620)
      return 0;
    doc.dataset.cardPullsViewport = "ready";
    return Math.min(1800, Math.ceil(needed));
  });
  if (height && height !== page.viewportSize()?.height)
    await page.setViewportSize({ width: 440, height });
}
async function pagePhase(row, page, url, time) {
  const path = new URL(url).pathname;
  const home = /^\/(?:home|explore|discover)?\/?$/.test(path);
  const initial = row.shownPage !== page || row.shownUrl !== url;
  if (!row.confirming && !initial)
    return;
  const kind = await page.evaluate(() => {
    const visible = (selector) => Array.from(document.querySelectorAll(selector)).some((n) => {
      const r = n.getBoundingClientRect();
      return r.width > 8 && r.height > 8 && getComputedStyle(n).visibility !== "hidden";
    });
    if (visible("iframe,[role=alert],input[autocomplete=one-time-code]"))
      return "prompt";
    if (!document.body || document.readyState === "loading")
      return "loading";
    if (visible("input[type=password],input[type=email],input[autocomplete=username]"))
      return "form";
    if (!document.body.innerText.trim() && !visible("button,input,a,canvas"))
      return "loading";
    return "other";
  });
  if (kind === "prompt" || kind === "form" && !row.confirming)
    return;
  if (row.confirming)
    return { ready: false, confirming: true };
  if (!row.landing || row.landing.page !== page || row.landing.url !== url)
    row.landing = { page, url, at: time };
  const age = time - row.landing.at;
  if (home && age < 3500)
    return { ready: false, confirming: !!row.shownPage };
  if (kind === "loading" && age < 6000 || age < 650)
    return { ready: false };
}
var unavailable = () => Error("This sign-in window is unavailable or has expired. Start sign-in again.");
function createLoginViews(now = Date.now) {
  const sessions = new Map;
  async function finish(id, canceled = false) {
    const row = sessions.get(id);
    if (!row)
      return;
    sessions.delete(id);
    if (canceled)
      row.onCancel();
    row.frames.clear();
    row.cached = undefined;
    await row.context?.close().catch(() => {});
  }
  function lookup(owner, access) {
    const row = typeof access?.id === "string" ? sessions.get(access.id) : undefined;
    if (!row || row.owner !== owner || typeof access.token !== "string" || !/^[a-f0-9]{64}$/.test(access.token) || !timingSafeEqual(Buffer.from(row.access.token), Buffer.from(access.token)))
      throw unavailable();
    if (now() - row.created >= 600000 || !row.access.desktop && now() - row.touched >= 120000) {
      finish(row.access.id, true);
      throw unavailable();
    }
    return row;
  }
  function sweep() {
    for (const row of sessions.values())
      if (now() - row.created >= 600000 || !row.access.desktop && now() - row.touched >= 120000)
        finish(row.access.id, true);
  }
  const timer = setInterval(sweep, 1e4);
  timer.unref?.();
  function pages(row) {
    const open = (row.context?.pages() || []).filter((p) => !p.isClosed());
    for (const page of open)
      if (!row.pageIds.has(page))
        row.pageIds.set(page, randomBytes(12).toString("hex"));
    for (const page of row.pageIds.keys())
      if (!open.includes(page))
        row.pageIds.delete(page);
    if (row.pendingPage && !open.includes(row.pendingPage))
      row.pendingPage = undefined;
    const visible = open.filter((p) => p.url() !== "about:blank");
    return (visible.length ? visible : open).slice(-6);
  }
  async function capture(row) {
    const access = row.access;
    if (access.desktop)
      throw Error("Use the separate sign-in window.");
    const revision = row.revision;
    if (!row.context)
      return { ready: false };
    if (row.pending)
      return row.pending;
    row.pending = (async () => {
      const open = pages(row);
      if (!open.length)
        return { ready: false };
      if (row.pendingPage && open.includes(row.pendingPage) && row.pendingPage.url() !== "about:blank") {
        row.selected = row.pendingPage;
        row.pendingPage = undefined;
      }
      const page = open.includes(row.selected) ? row.selected : open.at(-1);
      row.selected = page;
      const url = page.url(), allowed = loginPageAllowed(row.source, url);
      if (url === "about:blank")
        return { ready: false, confirming: !!row.confirming };
      const tabs = open.filter((p) => p.url() !== "about:blank").map((p) => ({ id: row.pageIds.get(p), host: (() => {
        try {
          return new URL(p.url()).hostname;
        } catch {
          return "Unavailable";
        }
      })() }));
      if (!allowed)
        return { ready: false, blocked: true, tabs, pageId: row.pageIds.get(page) };
      const cached = row.frames.get(row.cached?.id);
      if (cached && cached.page === page && cached.url === url && now() - row.lastFrame < 250)
        return { ...row.cached, tabs };
      try {
        if (page.evaluate && hostnames[row.source].includes(new URL(url).hostname)) {
          const phase = await pagePhase(row, page, url, now());
          if (phase)
            return phase;
          await fitLoginDocument(page);
        }
        if (page.url() !== url || row.selected !== page || !sessions.has(access.id))
          return { ready: false };
        let bytes = await page.screenshot({ type: "jpeg", quality: 86, scale: "device", timeout: 5000 });
        if (bytes.length > 360 * 1024) {
          if (page.url() !== url || row.selected !== page || !sessions.has(access.id))
            return { ready: false };
          bytes = await page.screenshot({ type: "jpeg", quality: 78, scale: "css", timeout: 5000 });
        }
        if (bytes.length > 2000000)
          throw Error("Frame too large");
        if (page.url() !== url || row.selected !== page || !sessions.has(access.id))
          return { ready: false };
        const firstParty = url !== "about:blank" && hostnames[row.source].includes(new URL(url).hostname);
        const controls = firstParty && page.locator ? await fieldPositions(row, page, url).catch(() => {
          return;
        }) : undefined;
        if (page.url() !== url || row.selected !== page || !sessions.has(access.id))
          return { ready: false };
        if (revision !== row.revision || row.input)
          return { ready: false };
        const viewport = page.viewportSize() || { width: 440, height: 620 }, id = randomBytes(12).toString("hex");
        row.frames.set(id, { page, url, at: now() });
        while (row.frames.size > 4)
          row.frames.delete(row.frames.keys().next().value);
        const image = "data:image/jpeg;base64," + bytes.toString("base64");
        const imageKey = cached && cached.page === page && cached.url === url && row.cached?.image === image ? row.cached.imageKey : id;
        row.shownPage = page;
        row.shownUrl = url;
        row.landing = undefined;
        row.lastFrame = now();
        return row.cached = { ready: true, fields: controls?.fields, submits: controls?.submits, formId: controls?.fields ? row.form?.id : undefined, externalProvider: !firstParty && url !== "about:blank", id, pageId: row.pageIds.get(page), tabs, width: viewport.width, height: viewport.height, image, imageKey };
      } catch (error) {
        if (row.confirming || page.isClosed() || page.url() !== url || /navigation|execution context was destroyed/i.test(String(error)))
          return { ready: false, confirming: !!row.confirming };
        throw Error("The sign-in page is changing. Wait a moment and try again.");
      }
    })().finally(() => {
      row.pending = undefined;
    });
    return row.pending;
  }
  async function frame(owner, access) {
    const row = lookup(owner, access);
    row.touched = now();
    const result = await capture(row);
    if (result.ready && result.imageKey && result.imageKey === access.knownImage) {
      const { image, ...metadata } = result;
      return { ...metadata, imageUnchanged: true };
    }
    return result;
  }
  async function input(owner, access, value) {
    const row = lookup(owner, access);
    row.touched = now();
    if (row.access.desktop)
      throw Error("Use the separate sign-in window.");
    if (now() - row.windowAt >= 1000) {
      row.windowAt = now();
      row.inputs = 0;
    }
    if (++row.inputs > 15)
      throw Error("Please slow down and wait for the sign-in page.");
    if (row.input)
      throw Error("Wait for the previous input to finish.");
    if (value?.kind === "select") {
      const page = pages(row).find((p) => row.pageIds.get(p) === value.pageId);
      if (!page)
        throw unavailable();
      row.revision++;
      row.pendingPage = undefined;
      row.selected = page;
      row.cached = undefined;
      return;
    }
    const current = row.frames.get(value?.frameId);
    if (!current || now() - current.at > 15000 || current.page.isClosed() || current.page !== row.selected || current.url !== current.page.url() || !loginPageAllowed(row.source, current.url))
      throw Error("The page changed. Wait for the latest view, then try again.");
    const page = current.page, size = page.viewportSize() || { width: 440, height: 620 };
    let apply;
    if (value.kind === "touch-focus" && /^[a-zA-Z0-9-]{1,80}$/.test(value.editorId) && Number.isFinite(value.x) && value.x >= 0 && value.x <= 1 && Number.isFinite(value.y) && value.y >= 0 && value.y <= 1 && current.url !== "about:blank" && hostnames[row.source].includes(new URL(current.url).hostname)) {
      apply = async () => {
        const previous = row.editor;
        row.editor = undefined;
        await previous?.handle.dispose();
        const x = Math.min(size.width - 1, value.x * size.width), y = Math.min(size.height - 1, value.y * size.height);
        const handle = await page.evaluateHandle(({ x, y }) => document.elementFromPoint(x, y), { x, y });
        try {
          const form = row.form;
          if (!form || form.page !== page || form.url !== current.url)
            throw Error("Field changed");
          if (value.expectedText !== undefined && (typeof value.expectedText !== "string" || value.expectedText.length > 4096))
            throw Error("Invalid draft");
          const type = await handle.evaluate((node, { registry, id, expectedText }) => {
            const key = registry.keys.get(node);
            const matches = key && (id === undefined ? node.value.length === 0 : key.id === id);
            return matches && key.type === node.type && node.isConnected && !node.disabled && !node.readOnly && (expectedText === undefined || node.value === expectedText) ? node.type : null;
          }, { registry: form.handle, id: value.fieldId, expectedText: value.expectedText });
          if (!type)
            throw Error("Field moved or its contents changed");
          await page.mouse.click(x, y);
          if (page.url() !== current.url || !await handle.evaluate((node, type) => node === document.activeElement && node.type === type, type))
            throw Error("Field changed");
          row.editor = { id: value.editorId, page, url: current.url, handle, type };
        } catch (err) {
          await handle.dispose();
          throw err;
        }
      };
    } else if (value.kind === "touch-edit" || value.kind === "touch-enter") {
      const editor = row.editor;
      if (!editor || editor.id !== value.editorId || editor.url !== current.url || editor.page !== page)
        throw Error("Select the field again.");
      if (value.kind === "touch-edit" && (typeof value.text !== "string" || value.text.length > 4096 || /[\x00-\x1f\x7f]/.test(value.text)))
        throw Error("Unsupported sign-in input.");
      apply = async () => {
        if (!await editor.handle.evaluate((node, type) => node.isConnected && !node.readOnly && !node.disabled && document.activeElement === node && node.type === type, editor.type))
          throw Error("Field changed");
        if (value.kind === "touch-enter")
          await editor.handle.press("Enter", { timeout: 1500 });
        else
          await editor.handle.fill(value.text, { timeout: 1500 });
      };
    } else if (value.kind === "tap" && Number.isFinite(value.x) && value.x >= 0 && value.x <= 1 && Number.isFinite(value.y) && value.y >= 0 && value.y <= 1)
      apply = () => page.mouse.click(Math.min(size.width - 1, value.x * size.width), Math.min(size.height - 1, value.y * size.height));
    else if (value.kind === "scroll" && Number.isFinite(value.delta) && Math.abs(value.delta) <= 1200)
      apply = () => page.mouse.wheel(0, value.delta);
    else
      throw Error("Unsupported sign-in input.");
    row.revision++;
    row.input = (async () => {
      try {
        await apply();
      } catch (cause) {
        throw Error("Could not send input to the sign-in page. Try again.", { cause });
      } finally {
        row.revision++;
        row.cached = undefined;
      }
    })().finally(() => {
      row.input = undefined;
    });
    await row.input;
  }
  return {
    create(owner, source, onCancel = () => {}, desktop = false) {
      sweep();
      if (!owner || !sources.includes(source))
        throw unavailable();
      if (sessions.size >= 8 || [...sessions.values()].some((row) => row.owner === owner))
        throw Error("Finish or cancel your existing sign-in window first.");
      const access = { id: randomBytes(24).toString("hex"), token: randomBytes(32).toString("hex"), ...desktop ? { desktop: true } : {} };
      const row = { revision: 0, owner, source, access, onCancel, created: now(), touched: now(), pageIds: new Map, frames: new Map, lastFrame: 0, windowAt: now(), inputs: 0 };
      sessions.set(access.id, row);
      const hook = { desktop, confirming: (active = true) => {
        row.confirming = active;
        row.revision++;
        row.cached = undefined;
        row.frames.clear();
      }, assertActive: () => {
        if (!sessions.has(access.id))
          throw unavailable();
      }, attach: async (context) => {
        if (!sessions.has(access.id)) {
          await context.close().catch(() => {});
          throw unavailable();
        }
        const close = context.close.bind(context);
        let closing;
        context.close = () => closing ??= (async () => {
          await close();
        })();
        row.context = context;
        if (desktop)
          return;
        context.on("page", (page) => {
          row.pendingPage = page;
          row.cached = undefined;
          page.setViewportSize({ width: 440, height: 620 }).catch(() => {});
        });
        for (const page of context.pages())
          await page.setViewportSize({ width: 440, height: 620 });
      } };
      return { access, hook, finish: () => finish(access.id) };
    },
    frame,
    input,
    async cancel(owner, access) {
      lookup(owner, access);
      await finish(access.id, true);
      return { canceled: true };
    },
    sweep,
    async dispose() {
      clearInterval(timer);
      await Promise.all([...sessions.keys()].map((id) => finish(id)));
    }
  };
}

// helper/src/services/card-pulls/media-types.ts
function imageKey(value, base) {
  if (typeof value !== "string" || !value.trim() || /^#/.test(value.trim()))
    return "";
  try {
    const url = new URL(value, base);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
      return "";
    url.hash = "";
    if (["https://datacat.run", "https://media.datacat.run"].includes(url.origin) && /^\/api\/media\/[\w-]+\/[\da-f-]{36}\/view$/i.test(url.pathname))
      url.searchParams.delete("token");
    for (const size of ["width", "height", "quality"])
      url.searchParams.delete(size);
    if (url.hostname === "saucepan.ai")
      url.pathname = url.pathname.replace(/^(\/cdn\/[^/]+)\/(?:card|highres)$/, "$1");
    return url.href;
  } catch {
    return "";
  }
}
function extraGallery(images, cover, requireKnownCoverForSingle = false) {
  if (!Array.isArray(images) || !images.length)
    return false;
  const covers = new Set((Array.isArray(cover) ? cover : [cover]).map((value) => imageKey(value)).filter(Boolean));
  if (requireKnownCoverForSingle && !covers.size) {
    const keys = new Set(images.filter((item) => !item?.isCover).map((item) => imageKey(item?.url)).filter(Boolean));
    return keys.size > 1;
  }
  return images.some((item) => {
    const url = imageKey(item?.url);
    return !item?.isCover && !!url && !covers.has(url);
  });
}

// helper/src/services/card-pulls/card-media.ts
function embeddedImage(value, base, covers, markdown) {
  if (typeof value !== "string" || !value)
    return false;
  const text = value.slice(0, 200000);
  if (!/<img[\s/>]/i.test(text) && !(markdown && text.includes("![")))
    return false;
  const html = markdown ? Bun.markdown.html(text) : text;
  let found = false;
  new HTMLRewriter().on("img[src]", { element(image) {
    if (found)
      return;
    const src = image.getAttribute("src");
    if (!src?.trim())
      return;
    const url = imageKey(src.replace(/&(?:amp|#0*38|#x0*26);/gi, "&"), base);
    if (url && !covers.has(url))
      found = true;
  } }).transform(html);
  return found;
}
function datacatPageArtwork(value, base, covers) {
  return embeddedImage(value, base, new Set(covers.map((v) => imageKey(v, base)).filter(Boolean)), true) ? 4 /* Page */ : 0 /* None */;
}
function chubExpressions(extensions) {
  const mapping = extensions?.chub?.expressions?.expressions;
  return !!mapping && typeof mapping === "object" && !Array.isArray(mapping) && Object.values(mapping).some((url) => typeof url === "string" && url.startsWith("https://") && !!imageKey(url));
}
function infoMedia(info, alternateCovers = info.mediaCoverKeys ?? []) {
  const cover = new Set([info.avatar, ...alternateCovers].map((v) => imageKey(v, info.url)));
  const hasImage = (v) => embeddedImage(v, info.url, cover, false);
  const chat = info.hasChatImages === true || hasImage(info.scenarioHtml) || hasImage(info.definitionHtml) || Array.isArray(info.greetingItems) && info.greetingItems.some((g) => !g?.locked && hasImage(g?.html)) || Array.isArray(info.greetings) && info.greetings.some(hasImage);
  const gallery = info.hasGallery === true || extraGallery(info.gallery, info.avatar);
  return (gallery ? 1 /* Gallery */ : 0) | (chat ? 2 /* Chat */ : 0);
}
function captureMedia(capture) {
  const c = capture.character;
  const gallery = !["datacat", "chub", "saucepan"].includes(capture.source) && capture.hasGallery === true ? 1 /* Gallery */ : 0 /* None */;
  if (capture.source === "datacat" && !Array.isArray(capture.mediaCoverKeys))
    return 0 /* None */;
  if (!c)
    return gallery;
  const cover = new Set([imageKey(capture.mediaCoverUrl), ...capture.mediaCoverKeys ?? []]);
  const hasImage = (text) => embeddedImage(text, capture.sourceUrl, cover, true);
  if (chubExpressions(c.extensions) || [c.firstMessage, c.exampleMessages, c.scenario, c.description, c.personality, c.systemPrompt, c.postHistoryInstructions].some(hasImage) || Array.isArray(c.alternateGreetings) && c.alternateGreetings.some(hasImage))
    return gallery | 2 /* Chat */;
  for (const book of Array.isArray(capture.books) ? capture.books : []) {
    const rows = book?.worldInfo?.entries;
    if (rows && typeof rows === "object" && Object.values(rows).some((r) => hasImage(r?.content)))
      return gallery | 2 /* Chat */;
  }
  return gallery;
}
var maxCards = 1000;
var month = 30 * 24 * 3600000;
function createMediaIndex(read, write, now = Date.now) {
  const users = new Map;
  function load(user) {
    let index = users.get(user);
    if (!index) {
      index = new Map;
      try {
        const saved = read(user);
        if (Array.isArray(saved))
          for (const row of saved.slice(-maxCards)) {
            if (Array.isArray(row) && typeof row[0] === "string" && Number.isInteger(row[1]) && row[1] > 0 && row[1] <= 3 && Number.isFinite(row[2]) && row[2] > now() - month)
              index.set(row[0], [row[0], row[1], row[2]]);
          }
      } catch {}
      users.set(user, index);
      if (users.size > 8)
        users.delete(users.keys().next().value);
    }
    return index;
  }
  function get(user, key) {
    const row = load(user).get(key);
    return row && row[2] > now() - month ? row[1] : 0 /* None */;
  }
  function remember(user, key, media) {
    const known = get(user, key);
    if (!media)
      return known;
    const index = load(user), combined = media | known, at = now();
    if (combined === known && index.get(key)[2] > at - 86400000)
      return known;
    index.delete(key);
    index.set(key, [key, combined, at]);
    if (index.size > maxCards)
      index.delete(index.keys().next().value);
    try {
      write(user, [...index.values()]);
    } catch {}
    return combined;
  }
  return { get, remember };
}

// helper/src/services/card-pulls/gallery.ts
function uniqueImages(images) {
  const seen = new Set;
  return images.filter((image) => {
    if (seen.has(image.url))
      return false;
    seen.add(image.url);
    return true;
  });
}
async function chubGallery(id, includeNsfw, read) {
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0)
    throw Error("Invalid Chub gallery identifier.");
  const data = await read("gallery/project/" + id + "?limit=48&count=false");
  if (!Array.isArray(data?.nodes))
    throw Error("Chub did not return a readable gallery.");
  const hosts = ["images.characterhub.org", "avatars.charhub.io", "avatars.chub.ai", "cdn.chub.ai", "chub.ai"];
  return uniqueImages(data.nodes.slice(0, 48).flatMap((row) => {
    if (!row || row.is_failed === true || row.is_done === false || !includeNsfw && row.nsfw_image)
      return [];
    const url = publicImage(row.primary_image_path || row.image_path || row.url, hosts);
    return url ? [{ url, label: text2(row.name).trim().slice(0, 120) }] : [];
  }));
}
function datacatGallery(meta, cover) {
  const upload = meta.directUpload ?? meta.direct_upload;
  const assets = meta.directUploadMediaAssets ?? meta.direct_upload_media_assets ?? upload?.mediaAssets ?? upload?.media_assets;
  if (!Array.isArray(assets))
    return [];
  const images = cover ? [{ url: cover, label: "Main portrait" }] : [];
  for (const asset of assets.slice(0, 200)) {
    if (!asset || asset.is_private === true || asset.isPrivate === true || asset.is_locked === true || asset.isLocked === true)
      continue;
    const isCover = typeof asset.role === "string" && asset.role.trim().toLowerCase() === "avatar";
    if (cover && isCover)
      continue;
    for (const value of [asset.mediaViewUrl, asset.media_view_url, asset.url, asset.largeUrl, asset.large_url, asset.mediumUrl, asset.medium_url, asset.originalUrl, asset.original_url]) {
      if (typeof value !== "string")
        continue;
      const url = publicImage(value.startsWith("/") && !value.startsWith("//") ? "https://datacat.run" + value : value, ["datacat.run", "media.datacat.run"]);
      if (!url || !/^\/api\/media\/[\w-]+\/[\da-f-]{36}\/view$/i.test(new URL(url).pathname))
        continue;
      images.push({ url, isCover, label: text2(asset.label || asset.name).slice(0, 120), nsfw: !!(asset.isNsfw || asset.is_nsfw || asset.nsfw) });
      break;
    }
  }
  return uniqueImages(images);
}

// helper/src/services/card-pulls/badge-cache.ts
function createBadgeCache(now = Date.now, maxPending = 4, maxEntries = 512) {
  const saved = new Map, pending = new Map;
  function store(key, value, ttl) {
    saved.delete(key);
    saved.set(key, { value, until: now() + ttl });
    if (saved.size > maxEntries)
      saved.delete(saved.keys().next().value);
  }
  async function lookup(key, read, foreground = false) {
    const signal = currentReadWork().signal;
    for (let attempt = 0;; attempt++) {
      signal?.throwIfAborted();
      const cached = saved.get(key);
      if (cached && now() < cached.until && (cached.value !== null || !foreground))
        return cached.value;
      let task = pending.get(key);
      if (task?.signal?.aborted) {
        pending.delete(key);
        task = undefined;
      }
      const joined = !!task;
      if (!task) {
        if (!foreground && pending.size >= maxPending)
          return null;
        const owned = { signal, promise: undefined };
        owned.promise = Promise.resolve().then(read).then((value) => {
          signal?.throwIfAborted();
          if (pending.get(key) === owned)
            store(key, value, 15 * 60000);
          return value;
        }, (error) => {
          if (pending.get(key) === owned && !signal?.aborted && !isDeferredRead(error))
            store(key, null, 15000);
          throw error;
        }).finally(() => {
          if (pending.get(key) === owned)
            pending.delete(key);
        });
        task = owned;
        pending.set(key, task);
      }
      try {
        return await waitForRead(task.promise, signal);
      } catch (error) {
        if (foreground && joined && attempt === 0 && !signal?.aborted && (task.signal?.aborted || isDeferredRead(error)))
          continue;
        if (foreground || currentReadWork().priority === "background" && isDeferredRead(error))
          throw error;
        return null;
      }
    }
  }
  function peek(key) {
    const entry = saved.get(key);
    return entry && now() < entry.until ? entry.value : null;
  }
  return Object.assign(lookup, { peek });
}

// helper/src/services/card-pulls/chub-gallery-badges.ts
function createChubGalleries(read, now = Date.now) {
  let lookup = createBadgeCache(now, 4, 96);
  async function images(id, includeNsfw, foreground = false) {
    if (!Number.isSafeInteger(id) || id <= 0)
      throw Error("Invalid Chub gallery identifier.");
    return lookup(id + ":" + includeNsfw, () => chubGallery(id, includeNsfw, read), foreground);
  }
  return {
    clear() {
      lookup = createBadgeCache(now, 4, 96);
    },
    async hasGallery(id, cover, includeNsfw) {
      const rows = await images(id, includeNsfw);
      return rows === null ? null : extraGallery(rows, cover, true);
    },
    async gallery(id, cover, includeNsfw) {
      const rows = await images(id, includeNsfw, true);
      return rows && extraGallery(rows, cover) ? rows : [];
    }
  };
}

// helper/src/services/card-pulls/preview-cache.ts
function createPreviewCache(now = Date.now, limits = { entries: 48, bytes: 8 * 1024 * 1024, ttl: 60000 }) {
  const saved = new Map;
  const pending = new Map;
  let bytes = 0;
  const drop = (key) => {
    const row = saved.get(key);
    if (row) {
      bytes -= row.size;
      saved.delete(key);
    }
  };
  return {
    peek(scope) {
      const key = JSON.stringify([scope.user, scope.source, scope.id, scope.includeNsfw]), hit = saved.get(key);
      if (!hit)
        return;
      if (now() - hit.at >= limits.ttl) {
        drop(key);
        return;
      }
      saved.delete(key);
      saved.set(key, hit);
      return JSON.parse(hit.json);
    },
    async read(scope, load, fresh = false, signal) {
      const key = JSON.stringify([scope.user, scope.source, scope.id, scope.includeNsfw]);
      for (const [id, row] of saved)
        if (now() - row.at >= limits.ttl)
          drop(id);
      if (fresh) {
        drop(key);
        pending.delete(key);
      }
      const hit = saved.get(key);
      if (hit) {
        saved.delete(key);
        saved.set(key, hit);
        return JSON.parse(hit.json);
      }
      const reading = pending.get(key);
      if (reading && !reading.signal?.aborted && reading.signal === signal)
        return JSON.parse(await reading.promise);
      const task = { scope: { ...scope }, signal, promise: undefined };
      task.promise = Promise.resolve().then(load).then((value) => {
        signal?.throwIfAborted();
        const json = JSON.stringify(value), size = json.length * 2;
        if (pending.get(key) === task && size <= limits.bytes) {
          drop(key);
          saved.set(key, { scope: task.scope, json, size, at: now() });
          bytes += size;
          while (saved.size > limits.entries || bytes > limits.bytes)
            drop(saved.keys().next().value);
        }
        return json;
      }).finally(() => {
        if (pending.get(key) === task)
          pending.delete(key);
      });
      pending.set(key, task);
      return JSON.parse(await task.promise);
    },
    clear(user, source) {
      const matches = (scope) => scope.user === user && (!source || scope.source === source);
      for (const [key, row] of saved)
        if (matches(row.scope))
          drop(key);
      for (const [key, row] of pending)
        if (matches(row.scope))
          pending.delete(key);
    }
  };
}

// helper/src/services/card-pulls/service.ts
import { randomUUID as randomUUID10 } from "crypto";

// helper/src/services/card-pulls/basic-engine.ts
import { createHash as createHash2, randomUUID as randomUUID3 } from "crypto";

// helper/src/services/card-pulls/following.ts
function followingText(cards, search) {
  const needle = search.trim().toLocaleLowerCase();
  return needle ? cards.filter((card) => [card.name, card.description, card.creator].some((value) => String(value || "").toLocaleLowerCase().includes(needle))) : cards;
}
function followingSignIn(source) {
  return `Sign in to ${source} using the account menu to see cards from creators you follow.`;
}
function janitorFollowingUrl(page, nsfw) {
  return "https://janitorai.com/hampter/characters?" + new URLSearchParams({ page: String(page), language: "en", following: "true", mode: nsfw ? "all" : "sfw" });
}
function janitorFollowingRows(data, page) {
  if (!Array.isArray(data?.data))
    throw Error("JanitorAI did not return its Following feed.");
  const size = Number.isSafeInteger(data.size) && data.size > 0 ? data.size : 40;
  const rows = data.data.slice(0, 100);
  const hasMore = page < 300 && data.data.length > 0 && (Number.isSafeInteger(data.total) && data.total >= 0 ? page * size < data.total : data.data.length >= size);
  return { rows, hasMore };
}

// helper/src/services/card-pulls/card-favorite.ts
function favoriteRequest(source, id, liked) {
  if (source !== "saucepan" && source !== "chub" && source !== "janitor")
    throw Error("Liking is not available for this site yet.");
  if (liked !== undefined && typeof liked !== "boolean")
    throw Error("Choose whether to like this card.");
  return { source, id: source === "chub" ? chubPath(id) : uuid2(id), liked };
}
function saucepanFavoriteState(data, id) {
  const card = data?.companion;
  if (!card || card.id !== id || typeof card.is_favorited !== "boolean")
    throw Error("Saucepan did not confirm your like status. Try checking again.");
  return { available: true, liked: card.is_favorited, count: Number.isSafeInteger(card.favorite_count) && card.favorite_count >= 0 ? card.favorite_count : null };
}
function chubFavoriteDetails(data, path, expectedProjectId) {
  const fail = () => {
    throw Error("Chub did not confirm your like status. Try checking again.");
  };
  const node = data?.node;
  if (data?.error || data?.success === false || (Array.isArray(data?.errors) ? data.errors.length : data?.errors))
    return fail();
  if (!node || !Number.isSafeInteger(node.id) || node.id < 1 || expectedProjectId !== undefined && node.id !== expectedProjectId)
    return fail();
  if (typeof node.fullPath !== "string" || node.projectSpace != null && node.projectSpace !== "characters")
    return fail();
  try {
    if (chubPath(node.fullPath) !== chubPath(path))
      return fail();
  } catch {
    return fail();
  }
  const top = data.is_favorite, inside = node.is_favorite;
  if (top !== undefined && typeof top !== "boolean" || inside !== undefined && typeof inside !== "boolean")
    return fail();
  if (typeof top !== "boolean" && typeof inside !== "boolean" || typeof top === "boolean" && typeof inside === "boolean" && top !== inside)
    return fail();
  return { projectId: node.id, state: { available: true, liked: typeof top === "boolean" ? top : inside, count: Number.isSafeInteger(node.n_favorites) && node.n_favorites >= 0 ? node.n_favorites : null } };
}

// helper/src/services/card-pulls/janitor-favorite.ts
var origin = "https://janitorai.com";
var base = origin + "/hampter/favorites/";
var limits = { timeoutMs: 12000, maxBytes: 64 * 1024 };
var signedOut = () => ({ available: false, liked: null, count: null, message: "Sign in to JanitorAI to like cards." });
function json(reply) {
  if (reply.status < 200 || reply.status >= 300)
    throw Error("JanitorAI could not confirm the like request (HTTP " + reply.status + "). Check the heart again.");
  try {
    return JSON.parse(reply.body);
  } catch {
    throw Error("JanitorAI returned an unreadable like response. Check the heart again.");
  }
}
async function janitorFavorite(request, value, desired, beforeWrite = () => {}) {
  const { id, liked } = favoriteRequest("janitor", value, desired);
  const read = async () => {
    const reply = await request(base + "myfavorites/" + id, { method: "GET", cache: "no-store", redirect: "error" }, limits);
    if (reply.status === 401)
      return null;
    const state = json(reply);
    if (typeof state !== "boolean")
      throw Error("JanitorAI did not confirm your like status. Check the heart again.");
    return state;
  };
  let state = await read();
  if (state === null) {
    if (liked !== undefined)
      throw Error(signedOut().message);
    return signedOut();
  }
  if (liked !== undefined && state !== liked) {
    beforeWrite();
    const reply = await request(base + (liked ? "favorite" : "unfavorite"), { method: "POST", redirect: "error", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ characterId: id }) }, limits);
    const result = json(reply);
    if (!result || typeof result !== "object" || Array.isArray(result) || result.error || result.success === false)
      throw Error("JanitorAI did not accept the like request. Check the heart again.");
    state = await read();
    if (state !== liked)
      throw Error("JanitorAI has not confirmed the updated like status. Check the heart again.");
  }
  let count = null;
  try {
    const data = json(await request(base + "character/" + id + "/count", { method: "GET", cache: "no-store", redirect: "error" }, limits));
    if (Number.isSafeInteger(data?.favoritesCount) && data.favoritesCount >= 0)
      count = data.favoritesCount;
  } catch {}
  return { available: true, liked: state, count };
}
function allowedJanitorFavoriteWrite(url, method, body, id, liked) {
  if (method !== "POST" || url !== base + (liked ? "favorite" : "unfavorite"))
    return false;
  try {
    const data = JSON.parse(body || "");
    return !!data && Object.keys(data).length === 1 && data.characterId === id;
  } catch {
    return false;
  }
}

// helper/src/services/card-pulls/basic-engine.ts
import { join as join2 } from "path";
import { existsSync as existsSync2, mkdirSync as mkdirSync2 } from "fs";

// helper/src/services/card-pulls/download-context.ts
import { AsyncLocalStorage as AsyncLocalStorage2 } from "async_hooks";
var context2 = new AsyncLocalStorage2;
function issueError(issue) {
  return Object.assign(Error(issue.status === 429 ? "The source is limiting requests. Downloads are paused." : "The source restricted this request. Check access before continuing downloads."), { status: issue.status });
}
function assertDownload() {
  const ctx = context2.getStore();
  if (ctx?.canceled())
    throw Error("Download canceled.");
  if (ctx?.issue)
    throw issueError(ctx.issue);
}
function observeDownloadResponse(status, headers) {
  const ctx = context2.getStore();
  if (ctx && [401, 403, 429].includes(status) && (!ctx.issue || status === 429))
    ctx.issue = { status, retryAfter: headers?.["retry-after"] };
}
function downloadResponseObserver() {
  const ctx = context2.getStore();
  return (response) => {
    if (!ctx?.active)
      return;
    const status = response.status();
    if (![401, 403, 429].includes(status))
      return;
    let host = "";
    try {
      host = new URL(response.url()).hostname;
    } catch {
      return;
    }
    if (host !== "janitorai.com" && !host.endsWith(".janitorai.com"))
      return;
    if (status !== 429 && response.request?.().resourceType?.() !== "document")
      return;
    if (!ctx.issue || status === 429)
      ctx.issue = { status };
    const pending = Promise.resolve(response.allHeaders?.() ?? response.headers?.() ?? {}).then((headers) => {
      const issue = ctx.issue;
      if (issue && issue.status === status)
        issue.retryAfter = headers["retry-after"];
    }).catch(() => {});
    ctx.pending.push(pending);
  };
}

// helper/src/services/card-pulls/extraction-profile.ts
var JANITOR_EXTRACTION_PROFILE = Object.freeze({
  channel: "master",
  extractor: "basic",
  allowHiddenDefinition: true,
  advancedRecovery: false
});

// helper/src/services/card-pulls/basic-engine.ts
var import_capture = __toESM(require_capture(), 1);
var import_browser = __toESM(require_browser(), 1);
var import_autotrigger = __toESM(require_autotrigger(), 1);
var import_profile = __toESM(require_profile(), 1);
var import_personas = __toESM(require_personas(), 1);
var import_publiclore = __toESM(require_publiclore(), 1);
var import_character_data2 = __toESM(require_character_data(), 1);
var import_separate = __toESM(require_separate(), 1);
var import_captureWaiter = __toESM(require_captureWaiter(), 1);
var import_worldinfo = __toESM(require_worldinfo(), 1);
var import_policy2 = __toESM(require_policy(), 1);

// helper/src/services/card-pulls/script-source.ts
var SCRIPT_LIMITS = Object.freeze({
  sourceBytes: 1048576,
  responseBytes: 2097152,
  maxScripts: 16,
  requestMs: 5000,
  totalMs: 20000,
  totalSourceBytes: 4 * 1024 * 1024,
  totalStoredBytes: 8 * 1024 * 1024
});
var UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
var canonicalAttachmentId = (value) => {
  const id = String(value);
  return UUID.test(id) ? id.toLowerCase() : id;
};
var encoder = new TextEncoder;
var object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
var attachmentType = (value) => typeof value === "string" && ["advanced", "script"].includes(value.toLowerCase()) ? value.toLowerCase() : null;
var title = (value) => typeof value === "string" && value.trim() ? value.trim().slice(0, 300) : "Untitled script";
var bytes = (text) => encoder.encode(text).byteLength;
var reasons = {
  "invalid-id": "Invalid script identifier.",
  "not-script": "This attachment is not identified as a script.",
  "invalid-status": "Invalid response status.",
  "http-error": "Source was not returned.",
  "invalid-body": "Response body must be JSON text.",
  "response-too-large": "Response exceeds the 2 MiB limit.",
  "invalid-json": "Response was not valid JSON.",
  "identity-mismatch": "Returned identity does not match the requested script.",
  "returned-not-script": "Returned attachment is not a script.",
  "structured-lore": "The payload contains structured lorebook entries, not script source.",
  "source-empty": "The response contains no script source.",
  "source-too-large": "Source exceeds the 1 MiB limit; it was not truncated.",
  "reader-unavailable": "Script downloads are unavailable for this extraction.",
  "body-unreadable": "The response could not be read.",
  "request-failed": "Request failed; no source was collected.",
  timeout: "Script request exceeded its time limit.",
  canceled: "Script collection was canceled.",
  "rate-limited": "The source requested a wait; later script requests were skipped.",
  "request-limit": "Per-extraction script limit reached.",
  "time-limit": "Script collection time limit reached.",
  "storage-limit": "Script source storage limit reached for this extraction."
};
function scriptFailure(ref, state, reason, extra = {}) {
  const row = object(ref) ? ref : {};
  const id = typeof row.id === "string" && UUID.test(row.id) ? row.id.toLowerCase() : null;
  const validStatus = Number.isInteger(extra.httpStatus) && extra.httpStatus >= 100 && extra.httpStatus <= 599 ? extra.httpStatus : undefined;
  const safeState = ["unavailable", "not-script", "invalid", "too-large", "timeout", "canceled", "skipped"].includes(state) ? state : "invalid";
  const message = Object.hasOwn(reasons, reason) ? reasons[reason] : "Script source could not be collected.";
  const result = {
    id: id || "invalid-reference",
    scriptId: id,
    title: title(row.title),
    attachmentType: attachmentType(row.type),
    sourceKind: "janitor-download",
    sourceUrl: id ? `https://janitorai.com/scripts/${id}` : null,
    state: safeState,
    reason: reason === "http-error" && validStatus !== undefined ? `Source was not returned (HTTP ${validStatus}).` : message,
    notices: [],
    ...validStatus !== undefined ? { httpStatus: validStatus } : {}
  };
  if (object(extra.visibility)) {
    result.visibility = {};
    if (typeof extra.visibility.isPublic === "boolean")
      result.visibility.isPublic = extra.visibility.isPublic;
    if (typeof extra.visibility.isCodePublic === "boolean")
      result.visibility.isCodePublic = extra.visibility.isCodePublic;
  }
  return result;
}
function discoverScriptRefs(meta) {
  const refs = new Map;
  for (const row of object(meta) && Array.isArray(meta.scripts) ? meta.scripts : []) {
    if (!object(row) || typeof row.id !== "string" || !UUID.test(row.id))
      continue;
    const type = attachmentType(row.type);
    if (!type)
      continue;
    const id = row.id.toLowerCase();
    if (!refs.has(id))
      refs.set(id, { id, title: title(row.title), type });
  }
  return [...refs.values()];
}
function structuredLore(value) {
  let rows = null;
  if (Array.isArray(value))
    rows = value;
  else if (object(value)) {
    const nestedBook = Array.isArray(value.lorebook) ? value.lorebook : object(value.lorebook) ? value.lorebook.entries : undefined;
    const worldEntries = object(value.worldInfo) ? value.worldInfo.entries : undefined;
    const characterEntries = object(value.character_book) ? value.character_book.entries : undefined;
    const dataBook = object(value.data) && object(value.data.character_book) ? value.data.character_book.entries : undefined;
    rows = value.entries ?? nestedBook ?? worldEntries ?? characterEntries ?? dataBook;
  }
  if (!Array.isArray(rows) && !object(rows))
    return false;
  const values = Array.isArray(rows) ? rows : Object.values(rows);
  return values.length === 0 || values.some((row) => object(row) && (typeof row.content === "string" || typeof row.text === "string"));
}
async function parseScriptResponse(ref, response) {
  if (!object(ref) || typeof ref.id !== "string" || !UUID.test(ref.id))
    return scriptFailure(ref, "invalid", "invalid-id");
  if (!attachmentType(ref.type))
    return scriptFailure(ref, "not-script", "not-script");
  const status = response?.status;
  if (!Number.isInteger(status) || status < 100 || status > 599)
    return scriptFailure(ref, "invalid", "invalid-status");
  const extra = { httpStatus: status };
  if (status < 200 || status >= 300)
    return scriptFailure(ref, "unavailable", "http-error", extra);
  if (typeof response.body !== "string")
    return scriptFailure(ref, "invalid", "invalid-body", extra);
  if (bytes(response.body) > SCRIPT_LIMITS.responseBytes)
    return scriptFailure(ref, "too-large", "response-too-large", extra);
  let record;
  try {
    record = JSON.parse(response.body);
  } catch {
    return scriptFailure(ref, "invalid", "invalid-json", extra);
  }
  if (!object(record) || typeof record.id !== "string" || record.id.toLowerCase() !== ref.id.toLowerCase())
    return scriptFailure(ref, "invalid", "identity-mismatch", extra);
  if (record.type != null && !attachmentType(record.type))
    return scriptFailure(ref, "not-script", "returned-not-script", extra);
  const current = { ...ref, title: title(record.title || ref.title), type: attachmentType(record.type) || ref.type };
  if (structuredLore(record.script))
    return scriptFailure(current, "not-script", "structured-lore", extra);
  if (typeof record.script !== "string" || !record.script.trim())
    return scriptFailure(current, "unavailable", "source-empty", extra);
  const raw = record.script;
  const sourceBytes = bytes(raw);
  if (sourceBytes > SCRIPT_LIMITS.sourceBytes)
    return scriptFailure(current, "too-large", "source-too-large", extra);
  let decoded;
  try {
    decoded = JSON.parse(raw);
  } catch {}
  if (structuredLore(decoded))
    return scriptFailure(current, "not-script", "structured-lore", extra);
  const visibility = {};
  if (typeof record.is_public === "boolean")
    visibility.isPublic = record.is_public;
  if (typeof record.is_code_public === "boolean")
    visibility.isCodePublic = record.is_code_public;
  const hash = await crypto.subtle.digest("SHA-256", encoder.encode(raw));
  return {
    ...scriptFailure(current, "unavailable", "source-empty", extra),
    state: "retrieved",
    reason: "Original script source preserved. Not executed or converted.",
    visibility,
    source: { text: raw, sha256: [...new Uint8Array(hash)].map((n) => n.toString(16).padStart(2, "0")).join(""), bytes: sourceBytes, characters: raw.length, language: "javascript" }
  };
}

// helper/src/services/card-pulls/script-collection.ts
async function collectScriptSources(attachments, request, progress, now = Date.now, downloaded = new Map) {
  const unique = new Map;
  for (const ref of attachments) {
    const id = canonicalAttachmentId(ref.id);
    if (!unique.has(id))
      unique.set(id, { id, title: ref.title, type: ref.type });
  }
  const refs = discoverScriptRefs({ scripts: [...unique.values()].map((ref) => ({ ...ref, type: ref.type === "advanced" ? "advanced" : "script" })) });
  const valid = new Map(refs.map((ref) => [ref.id, ref])), indices = new Map;
  const rows = [...unique.values()].map((ref, index) => {
    indices.set(ref.id, index);
    const found = valid.get(ref.id);
    return found ? { ...scriptFailure(found, "skipped", "storage-limit"), fetchedAt: now() } : { id: ref.id.slice(0, 200), title: String(ref.title || "Untitled script").slice(0, 300), state: "invalid", reason: "The attachment has an invalid script identifier." };
  });
  const storedSize = (value) => new TextEncoder().encode(JSON.stringify(value)).byteLength;
  let requested = 0, spent = 0, totalBytes = 0, storedBytes = storedSize(rows);
  if (storedBytes > SCRIPT_LIMITS.totalStoredBytes)
    throw Error("Too many script references to store safely.");
  for (const ref of refs) {
    assertDownload();
    let result;
    const held = downloaded.get(ref.id);
    if (held)
      result = await parseScriptResponse(ref, held);
    else if (!request)
      result = scriptFailure(ref, "skipped", "reader-unavailable");
    else if (requested >= SCRIPT_LIMITS.maxScripts)
      result = scriptFailure(ref, "skipped", "request-limit");
    else if (spent >= SCRIPT_LIMITS.totalMs)
      result = scriptFailure(ref, "skipped", "time-limit");
    else if (totalBytes >= SCRIPT_LIMITS.totalSourceBytes)
      result = scriptFailure(ref, "skipped", "storage-limit");
    else {
      progress(`Reading attached script ${requested + 1} of ${refs.length}\u2026`);
      const started = now();
      requested++;
      try {
        const response = await request(`https://janitorai.com/hampter/script/${ref.id}`, { method: "GET", headers: { accept: "application/json" } }, { timeoutMs: Math.max(1, Math.min(SCRIPT_LIMITS.requestMs, SCRIPT_LIMITS.totalMs - spent)), maxBytes: SCRIPT_LIMITS.responseBytes, strictUtf8: true });
        if (response?.status === 429) {
          observeDownloadResponse(429);
          throw Object.assign(Error("Source is limiting requests."), { status: 429 });
        }
        assertDownload();
        result = await parseScriptResponse(ref, response);
      } catch (error) {
        assertDownload();
        if (error?.status === 429)
          throw error;
        const message = String(error?.message || "");
        if (message.includes("AUTHED_FETCH_") && /(?:httpStatus=429\b|_HTTP_429\b)/.test(message)) {
          observeDownloadResponse(429);
          assertDownload();
          throw Object.assign(Error("Source is limiting requests."), { status: 429 });
        }
        result = message.includes("AUTHED_FETCH_TIMEOUT") ? scriptFailure(ref, "timeout", "timeout") : message.includes("AUTHED_FETCH_TOO_LARGE") ? scriptFailure(ref, "too-large", "response-too-large") : scriptFailure(ref, "unavailable", "request-failed");
      } finally {
        spent += Math.max(0, now() - started);
      }
    }
    assertDownload();
    const index = indices.get(ref.id), previous = storedSize(rows[index]);
    let candidate = { ...result, fetchedAt: now() }, size = storedSize(candidate);
    if (totalBytes + (candidate.source?.bytes || 0) > SCRIPT_LIMITS.totalSourceBytes || storedBytes - previous + size > SCRIPT_LIMITS.totalStoredBytes) {
      candidate = { ...scriptFailure(ref, "skipped", "storage-limit"), fetchedAt: rows[index].fetchedAt };
      size = storedSize(candidate);
    }
    totalBytes += candidate.source?.bytes || 0;
    storedBytes += size - previous;
    rows[index] = candidate;
  }
  return rows;
}

// helper/src/services/card-pulls/capture-turn.ts
async function finishCaptureRetirement(stop, timeoutMs = 5000) {
  const controller = new AbortController;
  let timer;
  try {
    await Promise.race([
      Promise.resolve().then(() => stop(controller.signal)),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(Object.assign(Error("Timed out retiring the capture page. Account cleanup will still be attempted."), { code: "CAPTURE_RETIRE_TIMEOUT" }));
        }, timeoutMs);
      })
    ]);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
async function runCaptureTurn(options) {
  options.capture.catch(() => {});
  let timeout;
  let poll;
  let started = false, stopped = false;
  const clear = () => {
    clearTimeout(timeout);
    clearInterval(poll);
  };
  try {
    options.assertActive();
    const deadline = new Promise((_resolve, reject) => {
      timeout = setTimeout(() => reject(Object.assign(Error("Timed out completing the JanitorAI message send and prompt capture."), { code: "CAPTURE_TURN_TIMEOUT" })), options.timeoutMs);
      poll = setInterval(() => {
        try {
          options.assertActive();
        } catch (error) {
          reject(error);
        }
      }, options.pollMs ?? 250);
    });
    const sender = Promise.resolve().then(() => {
      if (stopped)
        throw Error("Capture turn stopped before sending.");
      options.assertActive();
      started = true;
      return options.send();
    });
    const [, record] = await Promise.race([
      Promise.all([sender, options.capture]),
      deadline
    ]);
    options.assertActive();
    return record;
  } catch (error) {
    stopped = true;
    clear();
    try {
      options.cancelCapture(error);
    } catch {}
    if (started) {
      try {
        await finishCaptureRetirement(options.stopSend, options.retirementMs);
      } catch (retirement) {
        if (retirement?.code === "CAPTURE_RETIRE_TIMEOUT")
          throw Object.assign(retirement, { cause: error });
      }
    }
    throw error;
  } finally {
    clear();
  }
}

// helper/src/services/card-pulls/prompt-request-monitor.ts
function startPromptRequestMonitor(page) {
  const state = { requestSeen: false };
  let active = true, firstRequest;
  const onRequest = (request) => {
    if (!active || state.requestSeen)
      return;
    try {
      if (request.method() !== "POST")
        return;
      const url = new URL(request.url());
      if (url.origin !== "https://janitorai.com" || !/^\/(?:hampter\/)?generateAlpha\/?$/.test(url.pathname))
        return;
      firstRequest = request;
      state.requestSeen = true;
      state.requestStartedAt = Date.now();
    } catch {}
  };
  const onResponse = (response) => {
    if (!active || !state.requestSeen || state.responseReceivedAt !== undefined)
      return;
    try {
      if (response.request() !== firstRequest)
        return;
      const status = response.status();
      if (!Number.isInteger(status) || status < 100 || status > 599)
        return;
      state.responseStatus = status;
      state.responseReceivedAt = Date.now();
    } catch {}
  };
  const onRequestFailed = (request) => {
    if (active && state.requestSeen && request === firstRequest)
      state.requestFailed = true;
  };
  const listeners = [
    ["request", onRequest],
    ["response", onResponse],
    ["requestfailed", onRequestFailed]
  ];
  for (const [event, listener] of listeners) {
    try {
      page.on?.(event, listener);
    } catch {}
  }
  return {
    snapshot: () => ({ ...state }),
    dispose() {
      if (!active)
        return;
      active = false;
      firstRequest = undefined;
      for (const [event, listener] of listeners) {
        try {
          if (typeof page.off === "function")
            page.off(event, listener);
          else
            page.removeListener?.(event, listener);
        } catch {}
      }
    }
  };
}

// helper/src/services/card-pulls/network-policy.ts
var janitorAssetHosts = new Set([
  "frontend-production-assets.b-cdn.net",
  "janitorsunite.b-cdn.net",
  "fonts.googleapis.com"
]);
function janitorNetworkTarget(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.port || url.username || url.password)
      return false;
    const host = url.hostname;
    return host === "janitorai.com" || host.endsWith(".janitorai.com") || host.endsWith(".supabase.co") || host === "challenges.cloudflare.com" || janitorAssetHosts.has(host);
  } catch {
    return false;
  }
}

// helper/src/services/card-pulls/creator-profile.ts
var uuid4 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var origins = { janitor: "https://janitorai.com", chub: "https://chub.ai", saucepan: "https://saucepan.ai", datacat: "https://datacat.run" };
var text4 = (v) => typeof v === "string" ? v.trim() : "";
function janitorCreatorName(meta) {
  for (const value of [meta?.creator_name, meta?.creator?.username]) {
    const name = text4(value).replace(/^@+/, "").trim();
    if (name)
      return name;
  }
  return "";
}
function handle(value) {
  const name = text4(value).replace(/^@/, "");
  return /^[\p{L}\p{M}\p{N}_.~-]{1,150}$/u.test(name) && name !== "." && name !== ".." ? name : "";
}
function isAnonymousChubCreator(meta) {
  if (!meta)
    return false;
  const owner = text4(meta.path || meta.fullPath).replace(/^characters\//, "").split("/")[0];
  return [text4(meta.creator), owner].some((name) => name.replace(/^@+/, "").toLowerCase() === "anonymous");
}
function creatorProfile(source, meta) {
  const origin = origins[source];
  if (!origin || !meta)
    return null;
  if (source === "chub" && isAnonymousChubCreator(meta))
    return null;
  const supplied = text4(meta.creatorProfileUrl || meta.creator_profile_url);
  if (supplied)
    try {
      const u = new URL(supplied, origin);
      const parts = u.pathname.replace(/\/$/, "").slice(1).split("/");
      if (u.origin === origin && !u.username && !u.password) {
        const [section, key, id] = parts;
        if (parts.length === 2 && ((source === "janitor" && section === "profiles" || source === "datacat" && section === "user") && uuid4.test(key) || (source === "chub" && section === "users" || source === "saucepan" && section === "u") && handle(decodeURIComponent(key))) || parts.length === 3 && source === "datacat" && section === "creators" && ["janitor", "sauce"].includes(key) && uuid4.test(id)) {
          return origin + u.pathname;
        }
      }
    } catch {}
  if (source === "janitor") {
    const id = text4(meta.creator_id || meta.creator?.id || meta.creatorId || meta.user_id);
    return uuid4.test(id) ? origin + "/profiles/" + id : null;
  }
  if (source === "datacat") {
    const raw = text4(meta.creatorId || meta.creator_id || meta.sourceCreatorId || meta.source_creator_id);
    const [prefix, id] = raw.includes(":") ? raw.split(":", 2) : ["", raw];
    if (!uuid4.test(id) || raw.split(":").length > 2)
      return null;
    const kind = (prefix || text4(meta.sourceKind || meta.source_kind || meta.primary_content_source_kind) || "janitor").toLowerCase();
    if (["datacat", "original", "direct", "direct_upload"].includes(kind))
      return origin + "/user/" + id;
    if (["saucepan", "sauce"].includes(kind))
      return origin + "/creators/sauce/" + id;
    return ["janitor", "janitorai"].includes(kind) ? origin + "/creators/janitor/" + id : null;
  }
  const name = handle(source === "chub" ? text4(meta.path).split("/")[0] || meta.creator : meta.author_handle || meta.creator);
  return name ? origin + (source === "chub" ? "/users/" : "/u/") + encodeURIComponent(name) : null;
}

// helper/src/services/card-pulls/lorebook-presence.ts
var object2 = (value) => !!value && typeof value === "object" && !Array.isArray(value);
var owns = (value, key) => object2(value) && Object.prototype.hasOwnProperty.call(value, key);
var id = (value) => typeof value === "string" ? !!value.trim() && value.length <= 500 : typeof value === "number" && Number.isSafeInteger(value) && value > 0;
function attachments(value) {
  if (!Array.isArray(value))
    return null;
  if (value.some((row) => object2(row) && row.type === "lorebook" && id(row.id)))
    return true;
  return value.every((row) => object2(row) && id(row.id) && ["script", "advanced"].includes(row.type)) ? false : null;
}
function embedded(owner, key) {
  if (!owns(owner, key))
    return null;
  const value = owner[key];
  if (value === null)
    return false;
  return object2(value) && value.entries !== null && typeof value.entries === "object" ? true : null;
}
function inlineBook(owner) {
  const keys = ["embedded_lorebook", "character_book"].filter((key) => owns(owner, key));
  if (!keys.length)
    return null;
  const values = keys.map((key) => embedded(owner, key));
  return values.includes(true) ? true : values.every((value) => value === false) ? false : null;
}
var combine = (a, b) => a === true || b === true ? true : a === false && b === false ? false : null;
function janitorLorebookPresence(meta) {
  return object2(meta) ? attachments(meta.scripts) : null;
}
function chubLorebookPresence(node) {
  if (!object2(node))
    return null;
  const related = Array.isArray(node.related_lorebooks) ? node.related_lorebooks.some(id) ? true : node.related_lorebooks.length === 0 ? false : null : null;
  return combine(related, inlineBook(node.definition));
}
function saucepanLorebookPresence(meta) {
  if (!object2(meta) || !Number.isSafeInteger(meta.lorebook_count) || meta.lorebook_count < 0)
    return null;
  return meta.lorebook_count > 0;
}
function datacatLorebookPresence(meta) {
  if (!object2(meta))
    return null;
  return combine(attachments(meta.scripts), inlineBook(meta));
}

// helper/src/services/card-pulls/tags.ts
var label = (value) => value.normalize("NFKC").trim().replace(/^[^\p{L}\p{N}]+/u, "").trim();
var tagKey = (value) => label(value).toLowerCase().replace(/[\s_-]+/g, "");
function catalogTags(...groups) {
  const result = new Map;
  const add = (value) => {
    if (typeof value !== "string")
      return;
    const name = label(value).slice(0, 100), key = tagKey(name);
    if (key && !result.has(key) && result.size < 512)
      result.set(key, name);
  };
  for (let group of groups) {
    if (typeof group === "string" && group.startsWith("[")) {
      try {
        group = JSON.parse(group);
      } catch {
        continue;
      }
    }
    if (!Array.isArray(group))
      continue;
    for (const value of group)
      if (typeof value === "string")
        add(value);
      else if (value && typeof value === "object") {
        add(value.name || value.label || value.tag_name);
        add(value.slug || value.tagSlug);
      }
  }
  return [...result.values()];
}
function validateTagFilters(value, source) {
  if (value === undefined)
    return [];
  if (!Array.isArray(value) || value.length > 20)
    throw Error("Choose up to 20 tags.");
  const tags = new Map;
  for (const item of value) {
    if (!item || typeof item.value !== "string" || !item.value.trim() || item.value.length > 100 || /[,\r\n]/.test(item.value) || typeof item.label !== "string" || !tagKey(item.label) || item.label.length > 100)
      throw Error("Invalid selected tag.");
    const id = item.value.trim();
    if (source === "datacat" && !/^[1-9][0-9]{0,9}$/.test(id) || source === "janitor" && !/^(?:[1-9][0-9]{0,9}|custom:.+)$/.test(id) || source === "saucepan" && !/^[a-z0-9_]+$/.test(id))
      throw Error("Invalid source tag.");
    tags.set(id, { value: id, label: catalogTags([item.label])[0] });
  }
  return [...tags.values()];
}
function contentRating(primary, ...flags) {
  if ([primary, ...flags].some((v) => v === true || v === 1))
    return true;
  return primary === false || primary === 0 ? false : null;
}

// helper/src/services/card-pulls/catalog.ts
var origin2 = "https://janitorai.com";
function catalogRequest(input = {}) {
  const { search, link } = characterSearch(input.search, "janitor");
  const page = input.page == null ? 1 : Number(input.page);
  const feed = input.feed ?? "trending";
  const requestedPeriod = input.period ?? "24h";
  if (!["trending", "popular", "following"].includes(feed) || !["24h", "week"].includes(requestedPeriod))
    throw Error("Choose Trending, Popular, or Following.");
  const period = feed === "popular" ? "24h" : requestedPeriod;
  if (!Number.isSafeInteger(page) || page < 1 || page > 300 || link && page !== 1)
    throw Error("Choose a valid catalog page.");
  const nsfw = input.nsfw === true, tags = validateTagFilters(input.tags, "janitor");
  const sourceFeed = feed === "popular" ? "popular" : period === "week" ? "trending" : "trending24";
  const url = new URL(search || tags.length ? "/search" : "/", origin2);
  if (search || tags.length) {
    url.searchParams.set("mode", nsfw ? "all" : "sfw");
    url.searchParams.set("sort", sourceFeed);
    url.searchParams.set("search", search);
  } else {
    url.searchParams.set("segment", sourceFeed);
    url.searchParams.set("view", nsfw ? "all" : "sfw");
  }
  const ids = tags.filter((t) => !t.value.startsWith("custom:")).map((t) => t.value), custom = tags.filter((t) => t.value.startsWith("custom:")).map((t) => t.value.slice(7));
  if (ids.length)
    url.searchParams.set("tag_id", ids.join(","));
  if (custom.length)
    url.searchParams.set("custom_tags", custom.join(","));
  url.searchParams.set("page", String(page));
  return { url: link?.url || (feed === "following" ? "https://janitorai.com/?segment=following&page=" + page + "&view=" + (nsfw ? "all" : "sfw") : url.href), page, search, feed, period, nsfw, tags, ...link && { link } };
}
function catalogAvatar(value, width = 320) {
  if (typeof value !== "string" || !value || value.length > 2048)
    return null;
  try {
    const url = new URL(/^https:\/\//i.test(value) ? value : `https://ella.janitorai.com/bot-avatars/${encodeURIComponent(value)}?width=${width}`);
    return url.protocol === "https:" && !url.port && !url.username && !url.password && (url.hostname === "janitorai.com" || url.hostname.endsWith(".janitorai.com") || url.hostname === "janitorsunite.b-cdn.net") ? url.href : null;
  } catch {
    return null;
  }
}
function parseCatalog(html, page) {
  if (html.length > 25000000)
    throw Error("The catalog response was too large. Try a narrower search.");
  for (const match of html.matchAll(/JSON\.parse\("((?:[^"\\]|\\.)*)"\)/g)) {
    let store;
    try {
      store = JSON.parse(JSON.parse('"' + match[1] + '"'));
    } catch {
      continue;
    }
    if (!store || typeof store !== "object")
      continue;
    for (const value of Object.values(store)) {
      if (!value || !Array.isArray(value.characters) || !Number.isFinite(value.pageSize))
        continue;
      const listed = value.characters.filter((c) => c && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(c.id) && !c.is_deleted && !c.is_force_remove);
      const cards = listed.slice(0, 100).map(janitorCatalogCard);
      const size = Math.max(1, value.pageSize), limit = value.paginationLimit || 1e4;
      const hasTotal = Number.isFinite(value.pageableTotalCharacters);
      const total = hasTotal ? Math.max(0, value.pageableTotalCharacters) : (page - 1) * size + value.characters.length;
      const hasMore = page < 300 && value.characters.length > 0 && page * size < limit && (hasTotal ? page * size < total : value.characters.length >= size);
      return { cards, page, total, hasMore };
    }
  }
  throw Error("JanitorAI did not provide the catalog. Use Sign in / verify access on your PC to complete any CAPTCHA, then retry.");
}
function janitorCatalogCard(c) {
  return {
    creatorProfileUrl: creatorProfile("janitor", c),
    id: c.id,
    name: typeof c.name === "string" ? c.name.slice(0, 300) : "Untitled",
    creator: typeof c.creator_name === "string" ? c.creator_name.slice(0, 150) : "",
    description: typeof c.description === "string" ? c.description.replace(/<[^>]*>/g, " ").slice(0, 1800) : "",
    avatar: catalogAvatar(c.avatar),
    url: origin2 + "/characters/" + c.id,
    publicDefinition: c.showdefinition === true || c.showdefinition === 1,
    tags: catalogTags(c.tags, c.custom_tags),
    tagsKnown: true,
    nsfw: contentRating(c.is_nsfw, c.is_image_nsfw),
    hasLorebook: janitorLorebookPresence(c)
  };
}
function allowCatalogRequest(url, method, resourceType) {
  if (!janitorNetworkTarget(url))
    return false;
  if (["image", "media", "font"].includes(resourceType || ""))
    return false;
  if (["GET", "HEAD", "OPTIONS"].includes(method))
    return true;
  const parsed = new URL(url);
  return parsed.protocol === "https:" && parsed.hostname.endsWith(".supabase.co") && parsed.pathname.startsWith("/auth/v1/");
}

// helper/src/services/card-pulls/catalog-lorebooks.ts
function catalogLorebookRequest(input) {
  const source = input?.source;
  if (!["janitor", "chub", "saucepan", "datacat"].includes(source) || !Array.isArray(input?.ids) || !input.ids.length || input.ids.length > 2)
    throw Error("Choose up to two source cards to check for lorebooks.");
  const ids = [...new Set(input.ids.map(source === "chub" ? chubPath : uuid2))];
  return { source, ids };
}
function createCatalogLorebookCache(load, now = Date.now, limits = { entries: 512, pending: 8, ttl: 600000 }) {
  const saved = new Map, pending = new Map;
  const keyOf = (user, source, id) => JSON.stringify([user, source, id]);
  function clear(user, source) {
    const matches = (key) => {
      const parts = JSON.parse(key);
      return parts[0] === user && (!source || parts[1] === source);
    };
    for (const key of saved.keys())
      if (matches(key))
        saved.delete(key);
    for (const [key, value] of pending)
      if (matches(key))
        value.active = false;
  }
  async function read(user, input) {
    if (typeof user !== "string" || !user)
      throw Error("Your Lumiverse session is missing. Sign in again.");
    const { source, ids } = catalogLorebookRequest(input), tasks = new Map, missing = [];
    const work = currentReadWork(), batches = new Set;
    work.signal?.throwIfAborted();
    for (const id of ids) {
      const key = keyOf(user, source, id), cached = saved.get(key), waiting = pending.get(key);
      if (cached && cached.until > now()) {
        saved.delete(key);
        saved.set(key, cached);
        tasks.set(id, Promise.resolve(cached.value));
      } else if (waiting && !waiting.batch.controller.signal.aborted) {
        tasks.set(id, waiting.active ? waiting.promise : Promise.resolve(null));
        if (waiting.active)
          batches.add(waiting.batch);
      } else {
        saved.delete(key);
        missing.push(id);
      }
    }
    if (missing.length && pending.size + missing.length > limits.pending && work.priority === "background")
      throw deferredRead();
    if (missing.length && pending.size + missing.length <= limits.pending) {
      const owner = { controller: new AbortController, readers: 0, finished: false };
      batches.add(owner);
      const signal = owner.controller.signal;
      const batch = Promise.resolve().then(() => {
        signal.throwIfAborted();
        return runReadWork({ ...work, signal }, () => load(user, source, missing));
      }).catch((error) => {
        if (isDeferredRead(error))
          throw error;
        return [];
      }).finally(() => {
        owner.finished = true;
      });
      for (const id of missing) {
        const key = keyOf(user, source, id), waiting = { active: true, promise: Promise.resolve(null), batch: owner };
        waiting.promise = batch.then((rows) => {
          if (!waiting.active || signal.aborted || pending.get(key) !== waiting)
            return null;
          const found = Array.isArray(rows) ? rows.find((row) => row?.id === id) : undefined, value = typeof found?.hasLorebook === "boolean" ? found.hasLorebook : null;
          saved.delete(key);
          if (value !== null)
            saved.set(key, { until: now() + limits.ttl, value });
          while (saved.size > limits.entries)
            saved.delete(saved.keys().next().value);
          return value;
        }).finally(() => {
          if (pending.get(key) === waiting)
            pending.delete(key);
        });
        pending.set(key, waiting);
        tasks.set(id, waiting.promise);
      }
    }
    for (const batch of batches)
      batch.readers++;
    try {
      const rows = Promise.all(ids.map(async (id) => ({ id, hasLorebook: await (tasks.get(id) ?? Promise.resolve(null)) })));
      return { cards: await waitForRead(rows, work.signal) };
    } finally {
      for (const batch of batches)
        if (!--batch.readers && !batch.finished)
          batch.controller.abort(canceledRead());
    }
  }
  return { read, clear };
}

// helper/src/services/card-pulls/catalog-session.ts
class CatalogSession {
  reads = new Set;
  scans = new Set;
  extraction = null;
  queue = new WorkQueue(() => processingPolicy.readTabs);
  assigned = new Set;
  read(standalone, existing, lane = "browse") {
    const window = this.extraction, parent = currentReadWork();
    const controller = parent.yieldable ? new AbortController : undefined;
    const work = controller ? { ...parent, signal: parent.signal ? AbortSignal.any([parent.signal, controller.signal]) : controller.signal } : parent;
    if (controller)
      this.scans.add(controller);
    const result = (async () => {
      const context = window ? await waitForRead(window.ready, work.signal) : null;
      work.signal?.throwIfAborted();
      return this.queue.run(async () => {
        if (window && context && !window.closing) {
          const release = window.borrow();
          try {
            return await existing(context);
          } catch (error) {
            if (!window.closing || isDeferredRead(error) || work.signal?.aborted)
              throw error;
          } finally {
            release();
          }
        }
        if (window)
          await waitForRead(window.done, work.signal);
        work.signal?.throwIfAborted();
        const preferred = lane ?? "info";
        const slot = this.assigned.has(preferred) ? preferred === "info" ? "browse" : "info" : preferred;
        this.assigned.add(slot);
        try {
          return await standalone(slot);
        } finally {
          this.assigned.delete(slot);
        }
      }, work, { key: lane ?? undefined, deferWhenBusy: work.priority === "background" });
    })();
    this.reads.add(result);
    result.finally(() => {
      this.reads.delete(result);
      if (controller)
        this.scans.delete(controller);
    }).catch(() => {});
    return result;
  }
  async extract(run) {
    if (this.extraction?.closing)
      await this.extraction.done;
    if (this.extraction)
      throw Error("An extraction is already running.");
    const previousReads = [...this.reads], window = new ReadWindow;
    this.extraction = window;
    for (const scan of this.scans)
      scan.abort(deferredRead());
    try {
      await Promise.allSettled(previousReads);
      return await run(window);
    } finally {
      window.close();
      window.finish().finally(() => {
        if (this.extraction === window)
          this.extraction = null;
      });
    }
  }
}

class ReadWindow {
  publish;
  finished;
  ready = new Promise((resolve) => {
    this.publish = resolve;
  });
  done = new Promise((resolve) => {
    this.finished = resolve;
  });
  closing = false;
  readers = 0;
  idle = [];
  retirement;
  finishing;
  borrow() {
    if (this.closing)
      throw Error("The browser is retiring.");
    this.readers++;
    let released = false;
    return () => {
      if (released)
        return;
      released = true;
      if (!--this.readers)
        this.idle.splice(0).forEach((resolve) => resolve());
    };
  }
  retire(close) {
    this.retirement = close;
  }
  close() {
    this.closing = true;
    this.publish(null);
  }
  finish() {
    return this.finishing ??= (async () => {
      try {
        if (this.readers)
          await new Promise((resolve) => this.idle.push(resolve));
        await this.retirement?.();
      } finally {
        this.finished();
      }
    })().catch(() => {});
  }
}

// helper/src/services/card-pulls/public-lore/visibility.ts
function definitionVisibility(meta) {
  if (meta?.is_public === false || meta?.is_private === true || meta?.showdefinition === false || meta?.showdefinition === 0)
    return "private";
  if (meta?.showdefinition === true || meta?.showdefinition === 1)
    return "public";
  return "unknown";
}

// helper/src/services/card-pulls/lorebook-preview.ts
var import_policy = __toESM(require_policy(), 1);
var LOREBOOK_PREVIEW_LIMITS = Object.freeze({ responseBytes: 4 * 1024 * 1024, rawBytes: 8 * 1024 * 1024, descriptionCharacters: 1e6, requestMs: 6000, entries: 1e4, attachments: 100 });
var UUID2 = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
var object3 = (value) => !!value && typeof value === "object" && !Array.isArray(value);
var text5 = (value) => typeof value === "string" ? value : "";
var bytes2 = (value) => new TextEncoder().encode(value).byteLength;
function lorebookIdentifier(value) {
  if (typeof value !== "string" || !UUID2.test(value))
    throw Error("Choose a valid attached lorebook.");
  return value.toLowerCase();
}
function visibility(...records) {
  if (records.some((row) => row?.is_public === false || row?.is_private === true))
    return "private";
  if (records.some((row) => row?.is_public === true))
    return "public";
  return "unknown";
}
function codeVisibility(...records) {
  if (records.some((row) => row?.is_code_public === false))
    return false;
  if (records.some((row) => row?.is_code_public === true))
    return true;
}
function shortDescription(value) {
  return text5(value).slice(0, 1e4).replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, "").replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/\s+/g, " ").trim().slice(0, 1200);
}
function janitorAttachments(meta, viewerId) {
  const lorebooks = [], scripts = [];
  if (!object3(meta) || !Array.isArray(meta.scripts))
    return { lorebooks, scripts };
  const groups = new Map;
  for (const row of meta.scripts.slice(0, 2000)) {
    if (!object3(row) || typeof row.id !== "string" || !UUID2.test(row.id))
      continue;
    const id = row.id.toLowerCase();
    if (!groups.has(id))
      groups.set(id, []);
    groups.get(id).push(row);
  }
  for (const [id, rows] of groups) {
    const books = rows.filter((row) => text5(row.type).toLowerCase() === "lorebook"), programs = rows.filter((row) => ["advanced", "script"].includes(text5(row.type).toLowerCase()));
    if (Boolean(books.length) === Boolean(programs.length))
      continue;
    const kind = books.length ? "lorebook" : "script", refs = books.length ? books : programs;
    const description = refs.map((row) => shortDescription(row.description)).find(Boolean), codePublic = codeVisibility(...rows);
    const status = visibility(...rows), owners = new Set(rows.map((row) => text5(row.user_id).toLowerCase()).filter(Boolean));
    const canOpen = status === "public" || typeof viewerId === "string" && UUID2.test(viewerId) && owners.size === 1 && owners.has(viewerId.toLowerCase());
    const ref = {
      id,
      title: refs.map((row) => text5(row.title).trim()).find(Boolean)?.slice(0, 300) || "Untitled " + kind,
      ...description ? { description } : {},
      canOpen,
      ...canOpen ? { url: "https://janitorai.com/scripts/" + id } : {},
      visibility: status,
      ...codePublic !== undefined ? { codePublic } : {}
    };
    if (kind === "lorebook" && lorebooks.length < LOREBOOK_PREVIEW_LIMITS.attachments)
      lorebooks.push({ ...ref, kind });
    if (kind === "script" && scripts.length < LOREBOOK_PREVIEW_LIMITS.attachments)
      scripts.push({ ...ref, kind });
  }
  return { lorebooks, scripts };
}
function needsAttachmentViewer(meta, id) {
  return object3(meta) && Array.isArray(meta.scripts) && meta.scripts.slice(0, 2000).some((row) => object3(row) && typeof row.id === "string" && UUID2.test(row.id) && (!id || row.id.toLowerCase() === id) && ["lorebook", "script", "advanced"].includes(text5(row.type).toLowerCase()) && visibility(row) !== "public" && typeof row.user_id === "string" && UUID2.test(row.user_id));
}
function renderDescription(raw) {
  const bounded = raw.slice(0, LOREBOOK_PREVIEW_LIMITS.descriptionCharacters), html = Bun.markdown.html(bounded);
  let result = html.slice(0, LOREBOOK_PREVIEW_LIMITS.descriptionCharacters);
  if (result.lastIndexOf("<") > result.lastIndexOf(">"))
    result = result.slice(0, result.lastIndexOf("<"));
  return { html: result, truncated: raw.length > bounded.length || html.length > result.length };
}
function meaningful(raw) {
  const inert = raw.replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, "");
  return !!inert.replace(/<[^>]*>/g, "").replace(/&nbsp;|&#160;/gi, " ").trim() || /<(?:img|video|audio)\b/i.test(inert);
}
function parseLorebookAbout(html, value, kind = "lorebook") {
  const id = lorebookIdentifier(value), empty = { descriptionHtml: "", pageAvailable: false };
  if (typeof html !== "string" || bytes2(html) > LOREBOOK_PREVIEW_LIMITS.responseBytes)
    return { ...empty, notice: "The attachment page could not be read within the preview size limit." };
  const stores = /(?:window\.)?mbxM\.push\(\s*JSON\.parse\(\s*("(?:[^"\\]|\\.)*")\s*\)\s*\)/g;
  const candidates = [];
  let match, kindConflict = false;
  const confirmed = [];
  while (match = stores.exec(html)) {
    let store;
    try {
      store = JSON.parse(JSON.parse(match[1]));
    } catch {
      continue;
    }
    if (!object3(store))
      continue;
    const local = [];
    let storeIdentified = false, storeRejected = false;
    for (const value of [store, ...Object.values(store).filter(object3)]) {
      const script = object3(value.script) ? value.script : null, published = object3(value.scriptPublishedContent) ? value.scriptPublishedContent : null;
      if (!script && !published)
        continue;
      const ids = [value.script_id, value.scriptId, value.book_id, value.bookId, script?.id, script?.script_id, script?.scriptId, published?.script_id, published?.scriptId, published?.book_id, published?.bookId].filter((id) => id != null);
      const wrong = ids.some((given) => typeof given !== "string" || given.toLowerCase() !== id);
      const executable = [value.type, script?.type, published?.type].some((type) => typeof type === "string" && ["advanced", "script"].includes(type.toLowerCase()));
      const book = [value.type, script?.type, published?.type].some((type) => text5(type).toLowerCase() === "lorebook");
      const conflicting = kind === "script" ? book : executable;
      if (conflicting && ids.length && !wrong)
        kindConflict = true;
      if (wrong || conflicting) {
        storeRejected = true;
        continue;
      }
      if (typeof script?.id === "string" && script.id.toLowerCase() === id && (kind === "script" ? executable : book))
        confirmed.push(script);
      if (ids.length)
        storeIdentified = true;
      const primary = text5(published?.content), fallback = text5(script?.description), hasPublished = meaningful(primary);
      local.push({ raw: hasPublished ? primary : fallback, identified: ids.length > 0, published: hasPublished });
    }
    for (const candidate of local)
      candidates.push({ ...candidate, identified: candidate.identified || candidate.published && storeIdentified && !storeRejected });
  }
  if (kindConflict)
    return { ...empty, kindMismatch: true, notice: kind === "script" ? "The source identified a different attachment type." : "This attachment was identified as a script rather than a lorebook." };
  const permissions = confirmed.length ? { visibility: visibility(...confirmed), codePublic: codeVisibility(...confirmed) } : {};
  const eligible = candidates.filter((candidate) => candidate.identified), published = eligible.filter((candidate) => candidate.published);
  const values = [...new Set((published.length ? published : eligible).map((candidate) => candidate.raw).filter(meaningful))];
  if (!values.length)
    return { ...empty, ...permissions };
  if (values.length > 1)
    return { ...empty, ...permissions, notice: "The page supplied conflicting descriptions for this " + kind + "." };
  const rendered = renderDescription(values[0]);
  return { ...permissions, descriptionHtml: rendered.html, pageAvailable: !!rendered.html, ...rendered.truncated ? { notice: "This description exceeds the preview size limit. Open JanitorAI to read the rest." } : {} };
}
function parseLorebookExport(body, attachment) {
  const id = lorebookIdentifier(attachment.id);
  if (typeof body !== "string" || bytes2(body) > LOREBOOK_PREVIEW_LIMITS.responseBytes)
    return { notice: "The raw lorebook export exceeds the preview size limit or was unreadable." };
  let record;
  try {
    record = JSON.parse(body);
  } catch {
    return { notice: "The source did not return a readable lorebook export." };
  }
  if (!object3(record) || typeof record.id !== "string" || record.id.toLowerCase() !== id)
    return { notice: "The source returned a different or unidentified lorebook." };
  if (record.type != null && record.type !== "lorebook")
    return { notice: "The attachment did not return a structured lorebook." };
  const status = visibility(record, ...attachment.visibility === "private" ? [{ is_public: false }] : attachment.visibility === "public" ? [{ is_public: true }] : []);
  const codePublic = codeVisibility(record, ...typeof attachment.codePublic === "boolean" ? [{ is_code_public: attachment.codePublic }] : []);
  const base = { visibility: status, ...codePublic !== undefined ? { codePublic } : {}, ...text5(record.title).trim() ? { title: text5(record.title).trim().slice(0, 300) } : {} };
  if (meaningful(text5(record.description)))
    base.descriptionHtml = renderDescription(record.description).html;
  if (import_policy.default.enforceLoreVisibility && (status !== "public" || codePublic !== true))
    return { ...base, notice: "The source did not confirm public access to the lorebook code." };
  let raw = record.script;
  if (typeof raw === "string")
    try {
      raw = JSON.parse(raw);
    } catch {
      return { ...base, notice: "The source did not expose structured lorebook entries." };
    }
  let rows;
  if (Array.isArray(raw))
    rows = raw;
  else if (object3(raw)) {
    rows = raw.entries ?? (Array.isArray(raw.lorebook) ? raw.lorebook : raw.lorebook?.entries) ?? raw.worldInfo?.entries ?? raw.character_book?.entries ?? raw.data?.character_book?.entries;
    if (object3(rows))
      rows = Object.values(rows);
  }
  if (!Array.isArray(rows) || rows.length > LOREBOOK_PREVIEW_LIMITS.entries || rows.some((row) => !object3(row) || typeof (row.content ?? row.text) !== "string"))
    return { ...base, notice: "The source did not return a supported structured entry export." };
  if (!rows.length && (status !== "public" || codePublic !== true))
    return { ...base, notice: "No entries were supplied; the source did not confirm a complete empty public book." };
  let rawJson;
  try {
    rawJson = JSON.stringify(rows);
  } catch {
    return { ...base, notice: "The raw export was too deeply nested to preview safely." };
  }
  if (bytes2(rawJson) > LOREBOOK_PREVIEW_LIMITS.rawBytes)
    return { ...base, notice: "The raw export exceeds the preview size limit." };
  return { ...base, rawJson, entryCount: rows.length };
}
function limitedError() {
  return Object.assign(Error("JanitorAI is limiting requests. Wait a little before opening another attachment."), { status: 429 });
}
async function readJanitorLorebookPreview(attachment, request) {
  if (attachment.canOpen === false)
    throw Error("This attachment has no page available to this account.");
  const id = lorebookIdentifier(attachment.id), url = "https://janitorai.com/scripts/" + id;
  const result = { ...attachment.kind === "script" ? { kind: "script" } : {}, source: "janitor", id, title: attachment.title, url, descriptionHtml: "", visibility: attachment.visibility, ...typeof attachment.codePublic === "boolean" ? { codePublic: attachment.codePublic } : {}, pageAvailable: false };
  const notices = [];
  const read = async (target, accept, maxBytes = LOREBOOK_PREVIEW_LIMITS.responseBytes) => {
    try {
      const response = await request(target, { method: "GET", headers: { accept } }, { timeoutMs: LOREBOOK_PREVIEW_LIMITS.requestMs, maxBytes, strictUtf8: true });
      if (response?.status === 429)
        throw limitedError();
      if (!response || !Number.isInteger(response.status) || response.status < 100 || response.status > 599 || typeof response.body !== "string" || bytes2(response.body) > maxBytes)
        return;
      return response;
    } catch (error) {
      if (error?.status === 429 || /\bhttpStatus=429\b|\bAUTHED_FETCH_TOO_LARGE_HTTP_429\b/.test(String(error?.message || "")))
        throw limitedError();
      return;
    }
  };
  const about = await read(url, "text/html");
  if (about && about.status >= 200 && about.status < 300) {
    const parsed = parseLorebookAbout(about.body, id, attachment.kind);
    result.descriptionHtml = parsed.descriptionHtml;
    result.pageAvailable = parsed.pageAvailable;
    if (parsed.visibility === "private" || result.visibility === "unknown" && parsed.visibility)
      result.visibility = parsed.visibility;
    if (parsed.codePublic === false || result.codePublic === undefined)
      result.codePublic = parsed.codePublic;
    if (parsed.kindMismatch)
      return { ...result, notice: parsed.notice };
    if (parsed.notice)
      notices.push(parsed.notice);
  } else if (!about || ![404, 410].includes(about.status)) {
    notices.push(about ? "The published description is unavailable (HTTP " + about.status + ")." : "The published description could not be read.");
  }
  const useListingDescription = () => {
    if (!result.pageAvailable && attachment.description) {
      const literal = attachment.description.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      result.descriptionHtml = "<p>" + literal + "</p>";
      result.pageAvailable = true;
    }
  };
  if (attachment.kind === "script") {
    useListingDescription();
    const denied = about && [401, 403, 404, 410].includes(about.status);
    if (!denied && result.visibility === "public" && result.codePublic === true) {
      const response = await read("https://janitorai.com/hampter/script/" + id, "application/json", SCRIPT_LIMITS.responseBytes);
      if (response) {
        const parsed = await parseScriptResponse({ id, title: result.title, type: "script" }, response);
        if (parsed.visibility?.isPublic === false)
          result.visibility = "private";
        if (parsed.visibility?.isCodePublic === false)
          result.codePublic = false;
        if (parsed.state === "retrieved" && parsed.visibility?.isPublic !== false && parsed.visibility?.isCodePublic !== false) {
          result.rawSource = parsed.source?.text;
          result.title = parsed.title;
        } else
          notices.push(parsed.state === "retrieved" ? "The script source is unavailable." : parsed.reason);
      } else
        notices.push("The script source could not be read.");
    }
    if (notices.length)
      result.notice = notices.join(" ");
    return result;
  }
  if (attachment.canOpen === true && attachment.visibility !== "public") {
    useListingDescription();
    if (notices.length)
      result.notice = notices.join(" ");
    return result;
  }
  const exported = await read("https://janitorai.com/hampter/script/" + id, "application/json");
  if (exported && exported.status >= 200 && exported.status < 300) {
    const parsed = parseLorebookExport(exported.body, { ...attachment, visibility: result.visibility, codePublic: result.codePublic });
    if (parsed.title)
      result.title = parsed.title;
    if (parsed.visibility)
      result.visibility = parsed.visibility;
    if (parsed.codePublic !== undefined)
      result.codePublic = parsed.codePublic;
    if (!result.descriptionHtml && parsed.descriptionHtml) {
      result.descriptionHtml = parsed.descriptionHtml;
      result.pageAvailable = true;
    }
    if (parsed.rawJson !== undefined) {
      result.rawJson = parsed.rawJson;
      result.entryCount = parsed.entryCount;
    }
    if (parsed.notice)
      notices.push(parsed.notice);
  } else if (!(result.codePublic === false && exported && [403, 404].includes(exported.status))) {
    notices.push(exported ? "Raw entries are unavailable (HTTP " + exported.status + ")." : "The raw entry export could not be read.");
  }
  useListingDescription();
  if (notices.length)
    result.notice = [...new Set(notices)].join(" ");
  return result;
}

// helper/src/services/card-pulls/page-info.ts
var text6 = (v) => typeof v === "string" ? v : "";
var pageText = (v) => text6(v).slice(0, 200000);
var pageHtml = (v) => Bun.markdown.html(pageText(v));
function pageTags(...groups) {
  const tags = new Map;
  for (const group of groups)
    if (Array.isArray(group))
      for (const item of group.slice(0, 512)) {
        const label = text6(typeof item === "string" ? item : item?.name || item?.label || item?.tag_name || item?.slug).trim().slice(0, 100), key = tagKey(label);
        if (key && !tags.has(key) && tags.size < 60)
          tags.set(key, label);
      }
  return [...tags.values()];
}
function pageGreetingInfo(values, total) {
  const greetingItems = values.slice(0, 30).map((value, i) => ({ title: text6(value.title).trim().slice(0, 200) || (i === 0 ? "First greeting" : `Alternate greeting ${i}`), html: value.locked ? "" : pageHtml(value.text), locked: value.locked === true }));
  const greetingCount = typeof total === "number" && Number.isSafeInteger(total) && total >= values.length && total <= 1e4 ? total : values.length;
  return { greetingItems, greetingCount };
}
function pageStats(values) {
  return Object.entries(values).flatMap(([label, value]) => typeof value === "number" && Number.isFinite(value) && value >= 0 && Number.isSafeInteger(value) ? [{ label, value }] : []).slice(0, 6);
}
function janitorPageInfo(meta, url, greetings, viewerId) {
  if (!text6(meta?.name).trim())
    throw Error("JanitorAI did not return the character page. Use Sign in / verify access, then retry.");
  const visible = definitionVisibility(meta) === "public";
  const limit = 1e6, raw = text6(meta.description);
  const rendered = Bun.markdown.html(raw.slice(0, limit));
  const shortened = raw.length > limit || rendered.length > limit;
  let descriptionHtml = rendered.slice(0, limit);
  if (shortened && descriptionHtml.lastIndexOf("<") > descriptionHtml.lastIndexOf(">"))
    descriptionHtml = descriptionHtml.slice(0, descriptionHtml.lastIndexOf("<"));
  return { source: "janitor", creatorProfileUrl: creatorProfile("janitor", meta), url, name: meta.name, creator: janitorCreatorName(meta), avatar: catalogAvatar(meta.avatar || meta.profile_image, 800), descriptionHtml, tags: pageTags(meta.tags, meta.custom_tags), ...janitorAttachments(meta, viewerId), ...pageGreetingInfo(greetings.map((text) => ({ text }))), definitionHtml: visible ? pageHtml(meta.personality) : "", scenarioHtml: visible ? pageHtml(meta.scenario) : "", definitionPublic: visible, ...shortened ? { notice: "This description exceeds the preview size limit. Open the source page to read the rest." } : {} };
}

// helper/src/services/card-pulls/janitor-greeting-preview.ts
function pageGreetingRecords(id) {
  const location2 = document.location;
  if (location2.protocol !== "https:" || !["janitorai.com", "www.janitorai.com"].includes(location2.hostname))
    return [];
  if (!new RegExp("^/characters/" + id + "(?:[_/]|$)", "i").test(location2.pathname))
    return [];
  const records = [];
  let remaining = 8000000;
  for (const script of document.scripts) {
    if (script.hasAttribute("src"))
      continue;
    const source = script.textContent?.trim() || "";
    if (!source.startsWith("window.mbxM.push(") || source.length > remaining)
      continue;
    remaining -= source.length;
    const start = /^window\.mbxM\.push\(\s*JSON\.parse\(\s*/.exec(source);
    const end = /\)\s*\)\s*;?$/.exec(source);
    if (!start || !end || source[start[0].length] !== '"')
      continue;
    let store;
    try {
      store = JSON.parse(JSON.parse(source.slice(start[0].length, end.index)));
    } catch {
      continue;
    }
    if (!store || typeof store !== "object")
      continue;
    for (const entry of [store, ...Object.values(store)]) {
      if (!entry || typeof entry !== "object")
        continue;
      const card = [entry.character, entry, ...Array.isArray(entry.characters) ? entry.characters : []].find((item) => typeof item?.id === "string" && item.id.toLowerCase() === id.toLowerCase());
      if (!card || card.is_deleted || card.is_force_remove)
        continue;
      const fields = {};
      for (const key of ["first_message", "first_mes", "firstMessage", "first_messages", "firstMessages", "alternate_greetings", "alternateGreetings"]) {
        if (Object.hasOwn(card, key))
          fields[key] = card[key];
      }
      if (Object.keys(fields).length)
        records.push(fields);
    }
  }
  return records;
}
function reconcilePageGreetings(metadata, page) {
  if (!page[0]?.trim() || metadata[0]?.trim())
    return metadata;
  if (!metadata.length)
    return page;
  const normalized = (list) => list.map((s) => s.trim()).filter(Boolean);
  const known = normalized(metadata), published = normalized(page);
  if (metadata.length === page.length && known.length === published.length && known.every((text, index) => text === published[index]))
    return page;
  if (metadata.length === page.length && metadata.length >= 3 && metadata.slice(1).every((text, i) => text.trim() && text.trim() === page[i].trim()))
    return page;
  if (metadata.slice(1).some((text) => text.trim() === page[0].trim()))
    return metadata;
  if (page.length === 1)
    return [page[0], ...metadata.slice(1)];
  if (metadata.slice(1).some((text, i) => text.trim() && page[i + 1]?.trim() && text.trim() !== page[i + 1].trim()))
    return metadata;
  return Array.from({ length: Math.max(metadata.length, page.length) }, (_, i) => metadata[i]?.trim() ? metadata[i] : page[i] ?? metadata[i]);
}

// helper/src/services/card-pulls/janitor-chat-carousel.ts
function readSlide(step) {
  if (document.location.origin !== "https://janitorai.com" || document.location.pathname !== "/chats/" + step.chatId)
    return null;
  const visible = (el) => el.getClientRects().length > 0 && document.defaultView.getComputedStyle(el).visibility !== "hidden";
  const expected = new RegExp("^" + step.index + "\\s*/\\s*(\\d+)$");
  const counters = Array.from(document.querySelectorAll("span,small,div,p")).filter((el) => el.childElementCount <= 3 && expected.test(el.textContent?.trim() || "") && !Array.from(el.children).some((child) => expected.test(child.textContent?.trim() || "")) && visible(el));
  if (counters.length !== 1)
    return null;
  const counter = counters[0], total = Number(expected.exec(counter.textContent.trim())[1]);
  if (total < step.index || total > 1e4 || step.total && total !== step.total)
    return null;
  const normalize = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  let selector = step.selector;
  if (!selector) {
    const raw = new document.defaultView.DOMParser().parseFromString(step.primary, "text/html").body.textContent || "";
    const words = normalize(raw).split(/\s+/);
    const tail = words.slice(-6).join(" ");
    for (const candidate of ['[data-testid="message-content"]', ".message-content", ".markdown-body", '[class*="markdown" i]', "[data-message-id]", "article"]) {
      const nodes = Array.from(document.querySelectorAll(candidate)).filter(visible);
      if (nodes.length !== 1)
        continue;
      if (tail ? !normalize(nodes[0].innerText).includes(tail) : ["[data-message-id]", "article"].includes(candidate))
        continue;
      selector = candidate;
      break;
    }
  }
  if (!selector)
    return null;
  const messages = Array.from(document.querySelectorAll(selector)).filter(visible);
  if (messages.length !== 1 || messages[0].contains(counter) || messages[0].querySelector('textarea,input,button,[contenteditable="true"]'))
    return null;
  const text = messages[0].innerText.trim();
  let advanced = false;
  if (step.index < Math.min(total, 30)) {
    let group = counter.parentElement;
    for (let depth = 0;group && depth < 4; depth++, group = group.parentElement) {
      if (group.querySelector('textarea,input,[contenteditable="true"]'))
        break;
      const buttons = Array.from(group.querySelectorAll('button,[role="button"]')).filter((node) => visible(node) && !node.matches(':disabled,[aria-disabled="true"]') && !node.closest("form"));
      if (buttons.length > 2)
        break;
      const next = buttons.filter((node) => /^(next( (greeting|message|slide|swipe))?|chevron right|[\u2192\u203A\u276F])$/i.test((node.getAttribute("aria-label") || node.title || node.textContent || "").trim()) || node.querySelector('svg.lucide-chevron-right,svg[data-icon="chevron-right"],svg[data-icon="angle-right"]'));
      if (next.length === 1) {
        next[0].click();
        advanced = true;
        break;
      }
      if (!next.length && group.textContent?.trim() === counter.textContent?.trim()) {
        const after = buttons.filter((node) => (counter.compareDocumentPosition(node) & 4) !== 0 && node.querySelector("svg") && !node.getAttribute("aria-label") && !node.title);
        if (after.length === 1) {
          after[0].click();
          advanced = true;
          break;
        }
      }
    }
  }
  return { total, selector, text, advanced };
}
async function readChatCarousel(page, chatId, primary) {
  const texts = [];
  let total = 0, selector = "";
  try {
    await page.goto("https://janitorai.com/chats/" + chatId, { waitUntil: "domcontentloaded", timeout: 1e4 });
    const deadline = Date.now() + 8000;
    for (let index = 1;index <= 30 && Date.now() < deadline; index++) {
      const counter = page.getByText(new RegExp("^" + index + "\\s*/\\s*\\d+$"));
      await counter.first().waitFor({ state: "visible", timeout: Math.max(1, Math.min(3000, deadline - Date.now())) });
      const slide = await page.evaluate(readSlide, { chatId, index, total, selector, primary: index === 1 ? primary : "" });
      if (!slide)
        break;
      total = slide.total;
      selector = slide.selector;
      texts.push(slide.text);
      if (!slide.advanced)
        break;
    }
  } catch {}
  return { texts, total };
}

// helper/src/services/card-pulls/janitor-chat-greetings.ts
var import_character_data = __toESM(require_character_data(), 1);
var chatEndpoint = "https://janitorai.com/hampter/chats";
async function getChatId(requestId, cardId, receipts, create) {
  const rows = receipts.read();
  const existing = rows.find((row) => row.requestId === requestId);
  if (existing) {
    if (existing.cardId !== cardId)
      throw Error("This greeting request belongs to another card.");
    if (!existing.chatId)
      throw Error("JanitorAI may already have created this chat. Check your JanitorAI chat list before starting another from a new preview.");
    return existing.chatId;
  }
  const receipt = { requestId, cardId };
  const recent = [...rows.slice(-63), receipt];
  receipts.write(recent);
  let id;
  try {
    id = await create();
  } catch (error) {
    const status = /HTTP (\d{3})/.exec(String(error.message))?.[1];
    if (status && ["400", "401", "403", "404", "429"].includes(status)) {
      receipts.write(recent.slice(0, -1));
      throw Error("JanitorAI declined to start the chat (HTTP " + status + "). Check your site access and try again.");
    }
    throw Error("Chat creation could not be confirmed. Check your JanitorAI chat list before starting another from a new preview.");
  }
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id))
    throw Error("JanitorAI returned an unrecognized chat ID. Check your JanitorAI chat list.");
  receipt.chatId = id;
  receipts.write(recent);
  return id;
}
function chatOpeningSlots(snapshot, cardId, chatId, metadata) {
  const chat = snapshot?.chat;
  if (!chat || String(chat.id) !== chatId || chat.character_id != null && String(chat.character_id).toLowerCase() !== cardId)
    throw Error("JanitorAI returned a different chat or character.");
  const rows = snapshot.chatMessages;
  if (!Array.isArray(rows) || rows.some((row) => row?.is_bot !== true || typeof row.message !== "string" || row.chat_id != null && String(row.chat_id) !== chatId))
    throw Error("This chat does not contain only opening greetings.");
  if (!rows.length)
    return [];
  const active = rows.filter((row) => row.is_main !== false);
  if (active.length !== 1)
    throw Error("JanitorAI did not identify the selected opening greeting.");
  const primary = active[0].message;
  const fromChat = [primary, ...rows.filter((row) => row !== active[0]).map((row) => row.message)];
  const card = [snapshot.character, chat.character].find((value) => value && String(value.id).toLowerCase() === cardId);
  const published = import_character_data.default.collectGreetings(metadata, primary);
  const embedded = import_character_data.default.collectGreetings(card, primary);
  const listed = embedded.length >= published.length ? embedded : published;
  if (fromChat.length >= listed.length)
    return fromChat;
  const slots = listed.slice();
  slots[0] = primary;
  for (let i = 1;i < slots.length; i++) {
    if (embedded.length === slots.length && typeof embedded[i] === "string" && !slots[i])
      slots[i] = embedded[i];
    if (published.length === slots.length && typeof published[i] === "string" && !slots[i])
      slots[i] = published[i];
  }
  return slots;
}
async function readChatGreetings(context, source, requestId, receipts, modules) {
  let ownedChat = "", permitCreation = false;
  await context.route("**/*", (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    if (method === "POST" && url.href === chatEndpoint && permitCreation) {
      let body;
      try {
        body = req.postDataJSON();
      } catch {}
      if (body?.character_id === source.id && Object.keys(body).length === 1) {
        permitCreation = false;
        return route.continue();
      }
    }
    if (["janitorai.com", "www.janitorai.com"].includes(url.hostname) && /^\/(?:hampter\/)?chats(?:\/|$)/.test(url.pathname) && (!ownedChat || !["/hampter/chats/" + ownedChat, "/chats/" + ownedChat].includes(url.pathname)))
      return route.abort();
    return allowCatalogRequest(url.href, method, req.resourceType()) ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  assertReadActive();
  await page.goto(source.url, { waitUntil: "domcontentloaded", timeout: 20000 });
  await modules.capture.requireLogin({ pages: () => [page] });
  assertReadActive();
  ownedChat = await getChatId(requestId, source.id, receipts, async () => {
    assertReadActive();
    permitCreation = true;
    try {
      return await modules.trigger.createChat(page, source.id);
    } finally {
      permitCreation = false;
    }
  });
  assertReadActive();
  const response = await modules.trigger.authedFetch(page, chatEndpoint + "/" + ownedChat);
  if (response.status !== 200)
    throw Error("Could not read the new chat (HTTP " + response.status + "). Retry to read the same chat.");
  let snapshot;
  try {
    snapshot = JSON.parse(response.body);
  } catch {
    throw Error("JanitorAI returned unreadable greetings. Retry to read the same chat.");
  }
  let slots = chatOpeningSlots(snapshot, source.id, ownedChat, undefined);
  if (snapshot.chatMessages.length === 1 && (slots.length < 2 || slots.slice(1).some((text) => !text.trim()))) {
    const meta = await modules.trigger.fetchCharacter(page, source.id).catch(() => null);
    if (meta?.name && (meta.id == null || String(meta.id).toLowerCase() === source.id))
      slots = chatOpeningSlots(snapshot, source.id, ownedChat, meta);
  }
  let total = slots.length;
  if (snapshot.chatMessages.length <= 1 || !slots[0]?.trim() || snapshot.chatMessages.length < slots.length) {
    const visible = await readChatCarousel(page, ownedChat, slots[0] || "");
    if (visible.total) {
      total = visible.total;
      if (slots.length !== total)
        slots = slots.slice(0, 1);
      for (let i = 0;i < visible.texts.length; i++) {
        if (!slots[i]?.trim())
          slots[i] = visible.texts[i].replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      }
    }
    if (!slots.length || !slots[0].trim() && !visible.texts.length)
      throw Error("Could not read the first greeting from the new chat. Retry to read the same chat.");
  }
  return pageGreetingInfo(slots.map((text) => ({ text })), total);
}

// helper/src/services/card-pulls/accounts.ts
var accountSources = ["janitor", "chub", "saucepan", "datacat"];
function accountStatus(source, state, username, message) {
  const name = typeof username === "string" ? username.replace(/[\x00-\x1f\x7f]/g, "").trim().slice(0, 100) : "";
  return { source, state, ...state === "signed_in" && name ? { username: name } : {}, checkedAt: Date.now(), ...message ? { message } : {} };
}
function hasConfirmedJanitorSession(status) {
  return status?.source === "janitor" && (status.state === "signed_in" || status.confirmedSession === true);
}
function savedAccountStatus(source, status) {
  if (!status || source === "janitor" && status.state === "expired" && !hasConfirmedJanitorSession(status))
    return accountStatus(source, "signed_out");
  return status;
}
function usernameFrom(value) {
  for (const item of [value, value?.user, value?.profile, value?.data, value?.data?.user, value?.data?.profile])
    for (const key of ["username", "user_name", "handle"])
      if (typeof item?.[key] === "string" && item[key].trim() && item[key] !== "default_user")
        return item[key];
}
function profileStatus(source, status, data, hadSession = true) {
  if (status === 401)
    return accountStatus(source, hadSession ? "expired" : "signed_out");
  if (status === 403)
    return accountStatus(source, "verification_required");
  if (status !== 200 || !data || typeof data !== "object")
    return accountStatus(source, "error");
  if (source === "datacat") {
    if (data.success && data.valid && data.user)
      return accountStatus(source, "signed_in", usernameFrom(data.user));
    if (data.reason === "anonymous")
      return accountStatus(source, "guest");
    if (data.valid === false || data.success === false)
      return accountStatus(source, hadSession ? "expired" : "signed_out");
    return accountStatus(source, "error");
  }
  if (source === "chub" && !usernameFrom(data))
    return accountStatus(source, "error");
  if (data.error || data.success === false)
    return accountStatus(source, "error");
  if (!usernameFrom(data) && ![data, data.user, data.profile, data.data].some((item) => typeof item?.id === "string" && item.id.length > 0 || typeof item?.id === "number" && item.id > 0))
    return accountStatus(source, "error");
  return accountStatus(source, "signed_in", usernameFrom(data));
}

// helper/src/services/card-pulls/extraction-diagnostic-store.ts
import { existsSync, mkdirSync, renameSync, unlinkSync, writeFileSync } from "fs";
import { join } from "path";
import { randomUUID as randomUUID2 } from "crypto";
function writeExtractionDiagnostics(directory, report) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(report.runId))
    throw Error("Invalid diagnostic run identifier.");
  const folder = join(directory, "extraction-diagnostics"), path = join(folder, report.runId + ".json");
  mkdirSync(folder, { recursive: true });
  if (existsSync(path))
    throw Error("This diagnostic run was already recorded.");
  const temporary = join(folder, report.runId + "." + randomUUID2() + ".tmp");
  try {
    writeFileSync(temporary, JSON.stringify(report), { flag: "wx", mode: 384 });
    if (existsSync(path))
      throw Error("This diagnostic run was already recorded.");
    renameSync(temporary, path);
  } finally {
    if (existsSync(temporary))
      unlinkSync(temporary);
  }
}

// helper/src/services/card-pulls/basic-engine.ts
function pageInterrupted(error) {
  return /NS_BINDING_ABORTED|navigation[^\n]*interrupted|execution context[^\n]*destroyed|frame[^\n]*detached|(?:target page|page)[^\n]*(?:has been |was )?closed/i.test(String(error?.message || error));
}
function cleanupDetail(error) {
  return String(error?.message || error).replace(/\x1b\[[0-9;]*m/g, "").split(`
`)[0].replace(/(HTTP \d{3})[\s\S]*/, "$1").slice(0, 300);
}
async function p_waitForLoad(p, settleMs) {
  try {
    await p.waitForLoadState?.("load", { timeout: 1e4 });
  } catch {}
  try {
    await p.waitForTimeout(settleMs);
  } catch {}
}
function janitorUrl(value) {
  let url;
  try {
    url = new URL(String(value));
  } catch {
    throw Error("Paste a JanitorAI character URL.");
  }
  if (url.protocol !== "https:" || !["janitorai.com", "www.janitorai.com"].includes(url.hostname) || url.port || url.username || url.password)
    throw Error("Use a normal https://janitorai.com/characters/\u2026 URL.");
  const match = url.pathname.match(/^\/characters\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})(?:[_/].*)?$/i);
  if (!match)
    throw Error("That is not a JanitorAI character page.");
  return { id: match[1], url: `https://janitorai.com/characters/${match[1]}` };
}
function allowCaptureRequest(url, method) {
  if (!janitorNetworkTarget(url))
    return false;
  if (["GET", "HEAD", "OPTIONS"].includes(method))
    return true;
  const parsed = new URL(url);
  if (parsed.protocol !== "https:")
    return false;
  if (parsed.hostname.endsWith(".supabase.co") && parsed.pathname.startsWith("/auth/v1/"))
    return true;
  if (!["janitorai.com", "www.janitorai.com"].includes(parsed.hostname))
    return false;
  if (/\/generateAlpha\/?$/.test(parsed.pathname))
    return true;
  if (!parsed.pathname.startsWith("/hampter/"))
    return false;
  return !/(?:generate|completion|inference)/i.test(parsed.pathname);
}
function allowLoginRequest(value, method, document2 = false) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password)
    return false;
  const identity = ["accounts.google.com", "discord.com"].includes(url.hostname);
  const asset = ["www.gstatic.com", "ssl.gstatic.com", "accounts.gstatic.com", "lh3.googleusercontent.com"].includes(url.hostname);
  if (!janitorNetworkTarget(value) && !identity && !asset)
    return false;
  if (["GET", "HEAD", "OPTIONS"].includes(method))
    return true;
  if (method !== "POST")
    return false;
  if (url.hostname === "accounts.google.com")
    return true;
  if (url.hostname === "discord.com")
    return /^\/api\/(?:v\d+\/)?(?:auth|oauth2)(?:\/|$)/.test(url.pathname);
  if (url.hostname === "challenges.cloudflare.com")
    return true;
  if (url.hostname.endsWith(".supabase.co"))
    return url.pathname.startsWith("/auth/v1/");
  return ["janitorai.com", "www.janitorai.com"].includes(url.hostname) && (url.pathname.startsWith("/cdn-cgi/challenge-platform/") || document2 && url.pathname === "/login");
}
var object4 = (value) => !!value && typeof value === "object" && !Array.isArray(value);
var entryList = (value) => Array.isArray(value) ? value : object4(value) ? Object.values(value) : undefined;
var readableEntry = (value) => object4(value) && typeof (value.content ?? value.text) === "string" && !!(value.content ?? value.text).trim();
function currentExportRows(value) {
  if (typeof value === "string")
    try {
      value = JSON.parse(value);
    } catch {
      return;
    }
  if (Array.isArray(value))
    return value;
  if (!object4(value))
    return;
  return entryList(value.entries) ?? entryList(value.lorebook?.entries) ?? (Array.isArray(value.lorebook) ? value.lorebook : undefined) ?? entryList(value.worldInfo?.entries) ?? entryList(value.character_book?.entries) ?? entryList(value.data?.character_book?.entries);
}
var DIRECT_ATTACHMENT_LIMITS = Object.freeze({ maxRequests: 64, requestMs: 30000, totalMs: 60000, responseBytes: 16 * 1024 * 1024, totalBytes: 32 * 1024 * 1024 });
async function collectDirectAttachments(meta, page, m, progress, now = Date.now) {
  const started = now();
  let requested = 0, received = 0;
  const groups = new Map;
  for (const ref of Array.isArray(meta.scripts) ? meta.scripts : []) {
    if (!object4(ref) || !["lorebook", "advanced", "script"].includes(ref.type) || ref.id == null)
      continue;
    const id = canonicalAttachmentId(ref.id);
    if (!id.trim())
      continue;
    groups.set(id, [...groups.get(id) || [], ref]);
  }
  const books = [], scripts = [], outcomes = [], notices = [], scriptResponses = new Map;
  for (const [id, refs] of groups) {
    assertDownload();
    let title = String(refs[0].title || (refs.some((ref) => ref.type === "lorebook") ? "Lorebook" : "Untitled script"));
    const scriptRef = () => ({ id, title, type: refs.find((ref) => ["advanced", "script"].includes(ref.type))?.type || "script" });
    if (!refs.some((ref) => ref.type === "lorebook")) {
      scripts.push(scriptRef());
      continue;
    }
    let visibility = refs.some((ref) => ref.is_public === false || ref.is_code_public === false) ? "private" : "unknown";
    const missing = (detail) => {
      outcomes.push({ id, title, state: "missing", visibility, detail });
      notices.push(title + " was omitted. " + detail);
    };
    if (import_policy2.default.enforceLoreVisibility && visibility === "private") {
      missing("The attachment marks the book or its code private.");
      continue;
    }
    progress("Reading attached lorebooks\u2026");
    const remaining = DIRECT_ATTACHMENT_LIMITS.totalMs - Math.max(0, now() - started);
    if (requested >= DIRECT_ATTACHMENT_LIMITS.maxRequests || remaining <= 0 || received >= DIRECT_ATTACHMENT_LIMITS.totalBytes) {
      const reason = remaining <= 0 ? "time" : received >= DIRECT_ATTACHMENT_LIMITS.totalBytes ? "size" : "request";
      missing("The attachment " + reason + " limit was reached. Previously downloaded books were kept; this book was not downloaded.");
      continue;
    }
    let book;
    try {
      requested++;
      book = await m.publicLore.fetchPublicLorebook(page, id, { title, readPageDescription: async () => null, retainScriptResponse: true, limits: { timeoutMs: Math.max(1, Math.min(DIRECT_ATTACHMENT_LIMITS.requestMs, Math.floor(remaining))), maxBytes: Math.min(DIRECT_ATTACHMENT_LIMITS.responseBytes, DIRECT_ATTACHMENT_LIMITS.totalBytes - received), strictUtf8: true } });
    } catch (error) {
      assertDownload();
      missing(cleanupDetail(error));
      continue;
    }
    if (Number.isSafeInteger(book?.downloadBytes) && book.downloadBytes > 0)
      received += book.downloadBytes;
    if (book?.status === 429)
      observeDownloadResponse(429);
    assertDownload();
    if (!object4(book) || canonicalAttachmentId(book.id) !== id || book.publicRecord?.id != null && canonicalAttachmentId(book.publicRecord.id) !== id) {
      missing("The download identified a different or invalid book.");
      continue;
    }
    const record = book.publicRecord;
    title = String(book.title || title);
    if (record?.is_public === false || record?.is_code_public === false || book.isPublic === false || book.isCodePublic === false || book.downloadState === "private")
      visibility = "private";
    else if (visibility !== "private" && (record?.is_public === true || book.isPublic === true || refs.some((ref) => ref.is_public === true)) && (record?.is_code_public === true || book.isCodePublic === true || refs.some((ref) => ref.is_code_public === true)))
      visibility = "public";
    if (book.isJs === true || book.attachmentKind === "script" || ["advanced", "script"].includes(record?.type)) {
      scripts.push(scriptRef());
      if (book.scriptResponse)
        scriptResponses.set(id, book.scriptResponse);
      continue;
    }
    if ([401, 403, 429].includes(book.status)) {
      missing(cleanupDetail(book.error || "The source returned HTTP " + book.status + "."));
      continue;
    }
    if (import_policy2.default.enforceLoreVisibility && visibility === "private") {
      missing("The download did not expose public book code.");
      continue;
    }
    const rows = entryList(book.worldInfo?.entries);
    if (book.downloadState === "public" && book.accessible && rows && rows.every(readableEntry)) {
      if (!rows.length && visibility !== "public") {
        missing("No entries were supplied; completeness could not be verified.");
        continue;
      }
      books.push({ id: "public:" + id, name: title, kind: "public", visibility, worldInfo: book.worldInfo });
      outcomes.push({ id, title, state: "complete", visibility, detail: "Normal structured download." });
      continue;
    }
    if (import_policy2.default.enforceLoreVisibility && visibility !== "public") {
      missing("Public access to both the book and its code could not be confirmed.");
      continue;
    }
    let current = [], complete = false;
    for (const source of [record, ...refs].filter(object4)) {
      if (["advanced", "script"].includes(source.type))
        continue;
      if (import_policy2.default.enforceLoreVisibility && source !== record && !(source.is_public === true && source.is_code_public === true))
        continue;
      const raw = currentExportRows(source.script);
      if (!raw)
        continue;
      const intact = raw.filter(readableEntry);
      if (intact.length === raw.length) {
        current = intact;
        complete = true;
        break;
      }
      if (intact.length > current.length)
        current = intact;
    }
    if (complete || current.length) {
      if (!current.length && visibility !== "public") {
        missing("No entries were supplied; completeness could not be verified.");
        continue;
      }
      const converted = import_worldinfo.default.buildWorldInfo(current), saved = Object.values(converted.entries || {});
      if (saved.length || complete && !current.length) {
        const partial = !complete || saved.length !== current.length;
        books.push({ id: "public:" + id, name: title, kind: partial ? "public-partial" : "public", visibility, worldInfo: converted, recovery: { source: "current", partial } });
        const detail = partial ? "Some current entries were unreadable. Only intact downloaded entries were retained." : "Read the current structured export.";
        outcomes.push({ id, title, state: partial ? "partial" : "complete", visibility, detail });
        notices.push(title + ". " + detail);
        continue;
      }
    }
    missing(cleanupDetail(book.error || "The source did not supply readable structured entries. No prompt recovery was attempted."));
  }
  return { books, scripts, outcomes, notices, scriptResponses };
}

class NativeExtractor {
  directory;
  modules;
  browseIdleMs;
  onAccount;
  readAvatar;
  confirmedSession;
  engineVersion;
  catalogSession = new CatalogSession;
  readPages = new Map;
  readyPages = new Map;
  readingPages = new Set;
  browseUses = 0;
  pageRetirement = Promise.resolve();
  spareIdle;
  browseBrowser = null;
  browseIdle;
  browseClosing = Promise.resolve();
  constructor(directory, modules = { capture: import_capture.default, trigger: import_autotrigger.default, profiles: import_profile.default, personas: import_personas.default, publicLore: import_publiclore.default, data: import_character_data2.default, separator: import_separate.default, waiterModule: import_captureWaiter.default }, browseIdleMs = processingPolicy.browserIdleMs, onAccount, readAvatar, confirmedSession = false, engineVersion = "unknown") {
    this.directory = directory;
    this.modules = modules;
    this.browseIdleMs = browseIdleMs;
    this.onAccount = onAccount;
    this.readAvatar = readAvatar;
    this.confirmedSession = confirmedSession;
    this.engineVersion = engineVersion;
  }
  trimReadPages() {
    if (this.spareIdle !== undefined)
      return;
    const page = this.readPages.get("info");
    if (!page || this.readingPages.has(page))
      return;
    const close = () => {
      this.spareIdle = undefined;
      if (this.readPages.get("info") !== page || this.readingPages.has(page))
        return;
      this.readPages.delete("info");
      this.readyPages.delete(page);
      this.pageRetirement = this.pageRetirement.then(() => closeReadPage(page)).catch(() => {});
    };
    this.spareIdle = setTimeout(close, processingPolicy.spareTabIdleMs);
    this.spareIdle.unref?.();
  }
  armBrowseIdle() {
    clearTimeout(this.browseIdle);
    if (!this.browseBrowser || this.browseUses)
      return;
    this.browseIdle = setTimeout(() => {
      if (!this.browseUses)
        this.closeBrowse().catch(() => {});
    }, Math.min(this.browseIdleMs, processingPolicy.browserIdleMs));
    this.browseIdle.unref?.();
  }
  async probeProfile(page) {
    let status;
    try {
      const response = await this.modules.trigger.authedFetch(page, "https://janitorai.com/hampter/profiles/mine");
      let body;
      try {
        body = JSON.parse(response.body);
      } catch {}
      status = profileStatus("janitor", response.status, body, this.confirmedSession);
    } catch {
      status = accountStatus("janitor", "error");
    }
    return status;
  }
  reportAccount(status) {
    if (status.state === "signed_in")
      this.confirmedSession = true;
    if (this.confirmedSession)
      status.confirmedSession = true;
    this.onAccount?.(status);
    return status;
  }
  async profile(page) {
    return this.reportAccount(await this.probeProfile(page));
  }
  async account() {
    try {
      return await this.readPage(catalogRequest().url, () => {}, (page) => this.profile(page), false);
    } catch {
      return this.reportAccount(accountStatus("janitor", "error"));
    }
  }
  makeBrowser(onCapture, allowRequest, skipInitialNavigation = false) {
    mkdirSync2(this.directory, { recursive: true });
    return new this.modules.capture.BrowserManager({ userDataDir: import_browser.default.profileDirectory(this.directory), onCapture, allowRequest, skipInitialNavigation });
  }
  async closeBrowse() {
    clearTimeout(this.browseIdle);
    clearTimeout(this.spareIdle);
    this.spareIdle = undefined;
    this.browseIdle = undefined;
    this.readPages.clear();
    this.readyPages.clear();
    const browser = this.browseBrowser;
    this.browseBrowser = null;
    if (browser)
      this.browseClosing = this.browseClosing.then(async () => {
        try {
          await browser.starting;
        } catch {}
        await this.pageRetirement;
        await browser.dispose();
      });
    return this.browseClosing;
  }
  async login(remote) {
    await this.closeBrowse();
    const browser = this.makeBrowser(() => {}, undefined, !!remote);
    return browser.withBrowser(async (ctx) => {
      if (remote)
        await ctx.route("**/*", (route) => {
          const r = route.request();
          return allowLoginRequest(r.url(), r.method(), r.isNavigationRequest() && r.resourceType() === "document") ? route.continue() : route.abort();
        });
      if (remote)
        await remote.attach(ctx);
      const result = await this.modules.capture.openLogin(ctx);
      if (!result.loggedIn)
        throw Error("JanitorAI sign-in was not completed.");
      remote?.confirming?.();
      let page = ctx.pages()[0] || await ctx.newPage();
      const catalogUrl = catalogRequest().url;
      for (let attempt = 0;attempt < 2; attempt++) {
        remote?.assertActive?.();
        try {
          const response = await page.goto(catalogUrl, { waitUntil: "domcontentloaded" });
          if (response?.status?.() === 429)
            throw Error("JanitorAI is limiting requests. Wait a little before trying again.");
          break;
        } catch (error) {
          remote?.assertActive?.();
          if (!String(error?.message).includes("NS_BINDING_ABORTED"))
            throw error;
          if (attempt)
            throw Error("JanitorAI interrupted the sign-in check twice. Check your account status on Browse before signing in again.");
          page = await ctx.newPage();
        }
      }
      const deadline = Date.now() + 180000;
      let checks = 0;
      while (Date.now() < deadline) {
        let readable = false;
        try {
          parseCatalog(await page.content(), 1);
          readable = true;
        } catch {}
        if (readable) {
          const status = await this.probeProfile(page);
          remote?.assertActive?.();
          if (status.state !== "signed_in")
            throw Error("JanitorAI login could not be confirmed. Check your account using the JanitorAI account status on Browse.");
          return this.reportAccount(status);
        }
        if (++checks === 3)
          remote?.confirming?.(false);
        await page.waitForTimeout(1500);
      }
      throw Error("Catalog access is still blocked. Complete the CAPTCHA in the sign-in window and try again.");
    }, { mode: remote && !remote.desktop ? "remote-login" : "visible" });
  }
  async browse(input, progress) {
    const request = catalogRequest(input);
    return this.readPage(request.url, progress, async (page) => {
      let result;
      if (request.link) {
        const meta = await this.modules.trigger.fetchCharacter(page, request.link.id);
        if (typeof meta?.id !== "string" || meta.id.toLowerCase() !== request.link.id || !meta.name || meta.is_deleted || meta.is_force_remove)
          throw Error("JanitorAI did not return this character. It may be private or no longer available.");
        result = { cards: [janitorCatalogCard({ ...meta, id: request.link.id })], page: 1, total: 1, hasMore: false };
      } else if (request.feed === "following") {
        const status = await this.probeProfile(page);
        if (status.state !== "signed_in") {
          this.reportAccount(status);
          throw Error(followingSignIn("JanitorAI"));
        }
        const response = await this.modules.trigger.authedFetch(page, janitorFollowingUrl(request.page, request.nsfw), { method: "GET", headers: { accept: "application/json" } }, { timeoutMs: 15000, maxBytes: 8 * 1024 * 1024, strictUtf8: true });
        if (response.status === 401)
          throw Error(followingSignIn("JanitorAI"));
        if (response.status !== 200)
          throw Error("JanitorAI Following could not be loaded (" + response.status + "). Retry shortly.");
        let data;
        try {
          data = JSON.parse(response.body);
        } catch {
          throw Error("JanitorAI did not return its Following feed.");
        }
        const { rows, hasMore } = janitorFollowingRows(data, request.page);
        const cards = rows.filter((c) => c && /^[a-f0-9-]{36}$/i.test(c.id) && !c.is_deleted && !c.is_force_remove).map(janitorCatalogCard);
        result = { cards: followingText(cards, request.search), page: request.page, hasMore };
      } else
        result = parseCatalog(await page.content(), request.page);
      return { ...result, search: request.search, feed: request.feed, period: request.period, nsfw: request.nsfw, tags: request.tags };
    }, true, false, "browse");
  }
  async mediaBadge(input) {
    const { id } = favoriteRequest("janitor", input);
    if (!this.browseBrowser)
      return null;
    return this.readPage(catalogRequest().url, () => {}, async (page) => {
      const meta = await this.modules.trigger.fetchCharacter(page, id, { timeoutMs: 3500, maxBytes: 2 * 1024 * 1024 });
      if (typeof meta?.id !== "string" || meta.id.toLowerCase() !== id.toLowerCase())
        throw Error("Unconfirmed card metadata");
      return infoMedia(janitorPageInfo(meta, "https://janitorai.com/characters/" + id, this.modules.data.collectGreetings(meta, "")));
    }, true, true, "browse");
  }
  async lorebooks(input) {
    const { ids } = catalogLorebookRequest({ source: "janitor", ids: input });
    return this.readPage(catalogRequest().url, () => {}, async (page) => {
      const cards = [];
      for (const id of ids) {
        assertReadActive();
        try {
          const meta = await this.modules.trigger.fetchCharacter(page, id, { timeoutMs: 12000, maxBytes: 2 * 1024 * 1024 });
          cards.push({ id, hasLorebook: janitorLorebookPresence(meta) });
        } catch {
          assertReadActive();
          cards.push({ id, hasLorebook: null });
        }
      }
      return cards;
    }, true, true, "browse");
  }
  async chatGreetings(input, requestId, receipts) {
    const source = janitorUrl(input);
    assertReadActive();
    await this.closeBrowse();
    assertReadActive();
    const ctx = await import_browser.default.launchJanitorBrowser(import_browser.default.profileDirectory(this.directory), "background");
    const signal = currentReadWork().signal;
    let closing;
    const close = () => closing ??= Promise.resolve(ctx.close());
    const abort = () => {
      close().catch(() => {});
    };
    signal?.addEventListener("abort", abort, { once: true });
    try {
      assertReadActive();
      await import_browser.default.verifyInterception(ctx);
      assertReadActive();
      const result = await readChatGreetings(ctx, { ...source, id: source.id.toLowerCase() }, requestId, receipts, this.modules);
      assertReadActive();
      return result;
    } finally {
      signal?.removeEventListener("abort", abort);
      await close();
    }
  }
  async attachmentViewer(page, meta, id) {
    if (!needsAttachmentViewer(meta, id))
      return;
    try {
      const r = await this.modules.trigger.authedFetch(page, "https://janitorai.com/hampter/profiles/mine", { method: "GET", headers: { accept: "application/json" } }, { timeoutMs: 3500, maxBytes: 256 * 1024, strictUtf8: true });
      if (r.status !== 200)
        return;
      const profile = JSON.parse(r.body);
      if (!profile || profile.error || profile.success === false)
        return;
      const ids = new Set([profile.id, profile.profile?.id, profile.user?.id].filter((x) => typeof x === "string").map((x) => x.toLowerCase()));
      if (ids.size === 1)
        return [...ids][0];
    } catch {}
  }
  async favorite(value, desired, beforeWrite) {
    const { id, liked } = favoriteRequest("janitor", value, desired);
    let writeAttempted = false;
    return this.readPage("https://janitorai.com/characters/" + id, () => {}, async (page) => {
      if (writeAttempted)
        throw Error("The like request was interrupted. Check the heart again before changing it.");
      const request = (url, init, bounds) => this.modules.trigger.authedFetch(page, url, init, bounds);
      const pattern = "https://janitorai.com/hampter/favorites/" + (liked ? "favorite" : "unfavorite");
      let writeAllowed = false;
      const route = async (route) => {
        const req = route.request();
        if (writeAllowed && allowedJanitorFavoriteWrite(req.url(), req.method(), req.postData(), id, liked)) {
          writeAllowed = false;
          return route.continue();
        }
        return route.abort("blockedbyclient");
      };
      if (liked !== undefined)
        await page.route(pattern, route);
      try {
        return await janitorFavorite(request, id, liked, () => {
          beforeWrite?.();
          writeAttempted = true;
          writeAllowed = true;
        });
      } finally {
        if (liked !== undefined)
          await page.unroute(pattern, route).catch(() => {});
      }
    }, true, true);
  }
  async info(input, progress) {
    const source = janitorUrl(input);
    return this.readPage(source.url, progress, async (page) => {
      const meta = await this.modules.trigger.fetchCharacter(page, source.id);
      let greetings = this.modules.data.collectGreetings(meta, "");
      if (!greetings[0]?.trim() && typeof page.evaluate === "function") {
        const records = await page.evaluate(pageGreetingRecords, source.id).catch(() => []);
        for (const record of records) {
          greetings = reconcilePageGreetings(greetings, this.modules.data.collectGreetings(record, ""));
          if (greetings[0]?.trim())
            break;
        }
      }
      return janitorPageInfo(meta, source.url, greetings, await this.attachmentViewer(page, meta));
    });
  }
  async lorebookPage(input, bookId, progress, kind = "lorebook") {
    const source = janitorUrl(input), id = lorebookIdentifier(bookId);
    return this.readPage(source.url, progress, async (page) => {
      const meta = await this.modules.trigger.fetchCharacter(page, source.id, { timeoutMs: 12000, maxBytes: LOREBOOK_PREVIEW_LIMITS.responseBytes });
      if (!meta || typeof meta.name !== "string" || !meta.name.trim() || typeof meta.id !== "string" || meta.id.toLowerCase() !== source.id.toLowerCase())
        throw Error("JanitorAI did not confirm the requested character. Reopen its preview and try again.");
      const lists = janitorAttachments(meta, await this.attachmentViewer(page, meta, id));
      const attachment = (kind === "script" ? lists.scripts : lists.lorebooks).find((item) => item.id === id);
      if (!attachment)
        throw Error("This " + kind + " is not attached to the requested character. Reopen its preview to refresh the list.");
      if (!attachment.canOpen)
        throw Error("This " + kind + " has no page available to this account. Reopen its card preview to refresh the list.");
      if (typeof this.modules.trigger.authedFetch !== "function")
        throw Error("The " + kind + " preview reader is unavailable.");
      progress("Reading the attached " + kind + " page\u2026");
      return readJanitorLorebookPreview(attachment, (url, init, limits) => this.modules.trigger.authedFetch(page, url, init, limits));
    });
  }
  async readPage(url, progress, read, checkLogin = true, reuseLoadedCatalog = false, lane = "info") {
    return this.catalogSession.read((slot) => this.readCatalogPage(url, progress, read, checkLogin, reuseLoadedCatalog, slot), async (context) => {
      progress("Loading the JanitorAI page\u2026");
      const page = await context.newPage();
      try {
        return await withReadPage(page, async () => {
          await page.route("**/*", (route) => {
            const request = route.request();
            return allowCatalogRequest(request.url(), request.method(), request.resourceType()) ? route.fallback() : route.abort("blockedbyclient");
          });
          const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 });
          if (response?.status() === 429)
            throw Error("JanitorAI is limiting requests. Try again shortly.");
          if (checkLogin)
            await this.modules.capture.requireLogin({ pages: () => [page] });
          return await read(page);
        });
      } finally {
        await page.close().catch(() => {});
      }
    }, currentReadWork().priority === "background" ? "browse" : lane === "info" && currentReadWork().priority === "interactive" ? null : lane);
  }
  catalogPageUrl(page) {
    try {
      if (typeof page.isClosed !== "function" || page.isClosed())
        return "";
      const url = new URL(page.url());
      if (url.protocol !== "https:" || url.username || url.password || url.port || !["janitorai.com", "www.janitorai.com"].includes(url.hostname))
        return "";
      if (!["/", "/search"].includes(url.pathname) && !/^\/characters\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}(?:[_/].*)?$/i.test(url.pathname))
        return "";
      return url.href;
    } catch {
      return "";
    }
  }
  async readCatalogPage(url, progress, read, checkLogin, reuseLoadedCatalog = false, lane = "info") {
    clearTimeout(this.browseIdle);
    await this.browseClosing;
    await this.pageRetirement;
    assertReadActive();
    const browser = this.browseBrowser ?? (this.browseBrowser = this.makeBrowser(() => {}, allowCatalogRequest, true));
    this.browseUses++;
    let owned;
    try {
      return await browser.withBrowser(async (ctx) => {
        assertReadActive();
        progress("Loading the JanitorAI page\u2026");
        if (lane === "info") {
          clearTimeout(this.spareIdle);
          this.spareIdle = undefined;
        }
        let page = this.readPages.get(lane), response;
        if (!page || page.isClosed?.()) {
          page = ctx.pages().find((candidate) => !candidate.isClosed?.() && ![...this.readPages.values()].includes(candidate)) || await ctx.newPage();
          this.readPages.set(lane, page);
        }
        owned = page;
        this.readingPages.add(page);
        return withReadPage(page, async () => {
          const state = this.readyPages.get(page), trustedUrl = this.catalogPageUrl(page);
          const reuse = reuseLoadedCatalog && checkLogin && !!state && !!trustedUrl && trustedUrl === state.url && await page.evaluate((expected) => location.href === expected && document.readyState !== "loading", trustedUrl).catch(() => false);
          if (!reuse) {
            this.readyPages.delete(page);
            try {
              response = await page.goto(url, { waitUntil: "domcontentloaded" });
            } catch (error) {
              assertReadActive();
              if (!String(error.message).includes("NS_BINDING_ABORTED"))
                throw error;
              const previous = page;
              page = await ctx.newPage();
              this.readPages.set(lane, page);
              this.readingPages.delete(previous);
              this.readingPages.add(page);
              owned = page;
              await previous.close().catch(() => {});
              return withReadPage(page, async () => {
                const response = await page.goto(url, { waitUntil: "domcontentloaded" });
                if (response?.status() === 429)
                  throw Error("JanitorAI is limiting requests. Wait a little before loading more cards.");
                if (checkLogin)
                  await this.modules.capture.requireLogin({ pages: () => [page] });
                if (checkLogin)
                  this.readyPages.set(page, { url: this.catalogPageUrl(page), checkedAt: Date.now() });
                return read(page);
              });
            }
          }
          if (response?.status() === 429)
            throw Error("JanitorAI is limiting requests. Wait a little before loading more cards.");
          if (checkLogin && (!state || Date.now() - state.checkedAt >= 60000)) {
            try {
              await this.modules.capture.requireLogin({ pages: () => [page] });
            } catch {
              assertReadActive();
              if (this.onAccount)
                await this.profile(page);
              throw Error("Open Character Browser settings to log in to JanitorAI or verify access on your Lumiverse PC, then retry browsing.");
            }
          }
          if (checkLogin)
            this.readyPages.set(page, { url: this.catalogPageUrl(page), checkedAt: state?.checkedAt && Date.now() - state.checkedAt < 60000 ? state.checkedAt : Date.now() });
          return read(page);
        });
      }, { mode: "background", keepOpen: true, parallelRead: true });
    } catch (error) {
      if (owned) {
        this.readyPages.delete(owned);
        for (const [role, page] of this.readPages)
          if (page === owned)
            this.readPages.delete(role);
        await owned.close?.().catch(() => {});
      }
      if (this.browseUses === 1 && !isDeferredRead(error) && !currentReadWork().signal?.aborted)
        await this.closeBrowse();
      throw error;
    } finally {
      this.readingPages.delete(owned);
      this.browseUses--;
      if (this.browseBrowser === browser) {
        this.trimReadPages();
        this.armBrowseIdle();
      }
    }
  }
  async extract(input, progress, recoverLore = false, mode = "standard") {
    if (recoverLore !== false || mode !== "standard")
      throw Error("Advanced lore recovery and recovery tests are not available in the basic Janitor extractor.");
    return this.catalogSession.extract((window) => this.runExtraction(input, progress, window));
  }
  async runExtraction(input, progress, window) {
    await this.closeBrowse();
    const source = janitorUrl(input), m = this.modules, runId = randomUUID3(), startedAt = Date.now();
    let definitionPublic = null, promptCaptureAttempted = false, captured = false, cleanupEvidence, downloads = [];
    const warnings = new Set, waiters = new Set;
    const submissionAttempts = [];
    const report = (outcome) => ({
      schemaVersion: 1,
      analysisVersion: "basic-extraction-v1",
      runId,
      sourceUrl: source.url,
      engineVersion: this.engineVersion,
      extractionProfile: { ...JANITOR_EXTRACTION_PROFILE },
      startedAt,
      finishedAt: Date.now(),
      outcome,
      definitionPublic,
      promptCaptureAttempted,
      definitionCapture: { attempted: promptCaptureAttempted, captured },
      recoveryRequested: false,
      downloads,
      submissionAttempts,
      ...cleanupEvidence ? { cleanup: cleanupEvidence } : {},
      diagnosticWarnings: [...warnings]
    });
    let browser;
    const basicExtract = async (ctx) => {
      progress("Checking your JanitorAI sign-in\u2026");
      const diagnostics = { pageErrors: [], console: [], failed: [], responses: [] };
      const attach = (p) => {
        try {
          p.on?.("pageerror", (e) => {
            diagnostics.pageErrors.push(String(e?.message || e).slice(0, 200));
            if (diagnostics.pageErrors.length > 30)
              diagnostics.pageErrors.shift();
          });
          p.on?.("console", (msg) => {
            try {
              const kind = msg?.type();
              if (kind === "error" || kind === "warning")
                diagnostics.console.push(kind + ": " + String(msg.text()).slice(0, 160));
            } catch {}
            if (diagnostics.console.length > 20)
              diagnostics.console.shift();
          });
          p.on?.("requestfailed", (r) => {
            try {
              diagnostics.failed.push(String(r.url()).slice(0, 140) + " \u2014 " + String(r.failure()?.errorText || "unknown"));
            } catch {}
            if (diagnostics.failed.length > 40)
              diagnostics.failed.shift();
          });
          p.on?.("response", downloadResponseObserver());
          p.on?.("response", (r) => {
            try {
              const u = String(r.url());
              if (/janitorai\.com\/chats\//.test(u))
                diagnostics.responses.push(r.status() + " " + u.slice(0, 120));
            } catch {}
            if (diagnostics.responses.length > 10)
              diagnostics.responses.shift();
          });
        } catch {}
      };
      for (const existing of ctx.pages())
        attach(existing);
      let page = ctx.pages()[0] || await ctx.newPage();
      const recoveryPath = join2(this.directory, "profile-recovery.json");
      const freshPage = async () => {
        const previous = page;
        page = await ctx.newPage();
        attach(page);
        m.profiles.setRecoveryPath(page, recoveryPath);
        await previous.close().catch(() => {});
      };
      const navigate = async (url) => {
        try {
          const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 });
          if (response?.status) {
            observeDownloadResponse(response.status(), await response.allHeaders?.());
            assertDownload();
          }
        } catch (error) {
          if (!pageInterrupted(error))
            throw error;
          await freshPage();
          const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 });
          if (response?.status) {
            observeDownloadResponse(response.status(), await response.allHeaders?.());
            assertDownload();
          }
        }
      };
      await navigate(source.url);
      try {
        await m.capture.requireLogin(ctx);
      } catch {
        if (this.onAccount)
          await this.profile(page);
        throw Error("Log in to JanitorAI in Character Browser settings, then click Extract again. Use the in-app sign-in panel from your phone or PC.");
      }
      window.publish(ctx);
      progress("Reading character data and lorebooks\u2026");
      const meta = await m.trigger.fetchCharacter(page, source.id);
      assertDownload();
      if (!meta || typeof meta.name !== "string" || !meta.name.trim())
        throw Error("JanitorAI returned incomplete character metadata. Try again after signing in.");
      if (meta.id != null && String(meta.id).toLowerCase() !== source.id.toLowerCase())
        throw Error("JanitorAI returned a different character. Reopen the card and retry.");
      definitionPublic = m.data.isCardPublic(meta);
      if (!definitionPublic && !JANITOR_EXTRACTION_PROFILE.allowHiddenDefinition)
        throw Error("This Janitor extraction profile requires an exposed character definition.");
      const lore = await collectDirectAttachments(meta, page, m, progress);
      assertDownload();
      downloads = lore.outcomes.map((row) => ({ bookId: row.id, state: row.state, visibility: row.visibility, origin: "current", entries: Object.keys(lore.books.find((book) => book.id === "public:" + row.id)?.worldInfo.entries || {}).length }));
      const scripts = await collectScriptSources(lore.scripts, m.trigger.authedFetch ? (url, init, limits) => m.trigger.authedFetch(page, url, init, limits) : undefined, progress, Date.now, lore.scriptResponses);
      lore.scriptResponses.clear();
      assertDownload();
      const sourceAvatar = meta.avatar || meta.profile_image || await m.capture.getAvatarUrl(page) || "";
      const avatarUrl = catalogAvatar(sourceAvatar, 1200);
      const notices = [...lore.notices];
      let avatar = "", avatarError = "";
      if (avatarUrl)
        try {
          avatar = this.readAvatar ? await this.readAvatar(avatarUrl) : await m.capture.downloadAvatar(page, avatarUrl);
        } catch (error) {
          avatarError = cleanupDetail(error);
        }
      if (sourceAvatar && !avatar)
        notices.push("The avatar could not be retrieved from JanitorAI. This card will save without an avatar." + (avatarError ? " " + avatarError : ""));
      if (existsSync2(recoveryPath))
        notices.push("A previous version left a JanitorAI settings recovery record. Review your settings on the original JanitorAI account.");
      assertDownload();
      let character = definitionPublic ? m.data.buildPublicCharacter(meta, avatar) : null;
      if (!definitionPublic) {
        assertDownload();
        promptCaptureAttempted = true;
        progress("Capturing the hidden definition in a temporary chat\u2026");
        m.profiles.setRecoveryPath(page, recoveryPath);
        cleanupEvidence = { status: "setup", failures: [] };
        let snapshot;
        try {
          snapshot = await m.profiles.enterExtractionMode(page);
        } catch (error) {
          cleanupEvidence = { status: "setup-failed", failures: [], restorationHandledByAdapter: true };
          throw error;
        }
        let ownedPersona = null, ownedChat = null;
        const cleanup = [];
        let extractionError = null;
        let cleanupPageReady = true;
        const prepareCleanupPage = async (signal) => {
          const replacement = await ctx.newPage();
          if (signal.aborted) {
            replacement.close({ runBeforeUnload: false }).catch(() => {});
            return;
          }
          m.profiles.setRecoveryPath(replacement, recoveryPath);
          page = replacement;
          cleanupPageReady = true;
        };
        try {
          assertDownload();
          const configured = await m.profiles.getApiSettings(page);
          if (configured?.settings?.selected_proxy_config_id !== snapshot.dummyServerId || configured?.settings?.source !== "proxy" || configured?.settings?.generation_settings?.context_length !== 0)
            throw Error("JanitorAI did not confirm the no-provider capture settings. Extraction stopped and your settings will be restored.");
          assertDownload();
          ownedPersona = await m.personas.createPersona(page, "{{user}}");
          if (!ownedPersona?.id || ownedPersona.name !== "{{user}}")
            throw Error("Could not confirm a temporary {{user}} persona; capture stopped to preserve placeholders.");
          assertDownload();
          ownedChat = await m.trigger.createChat(page, source.id, ownedPersona.id);
          const captureChat = await m.trigger.getCaptureChat(page, ownedChat, ownedPersona.id);
          browser.setPersonaOverride(ownedPersona, captureChat);
          await navigate(`https://janitorai.com/chats/${ownedChat}`);
          const shellState = async (p) => {
            try {
              return await p.evaluate(() => ({ title: document.title, body: (document.body ? document.body.innerText : "").trim(), editors: document.querySelectorAll('textarea,[contenteditable="true"],[contenteditable="plaintext-only"],[role="textbox"]').length }));
            } catch {
              return { title: "", body: "", editors: 0 };
            }
          };
          const isBlank = (s) => !s.title && !s.body && !s.editors;
          await p_waitForLoad(page, 3000);
          if (isBlank(await shellState(page))) {
            const retry = await ctx.newPage().catch(() => null);
            if (retry) {
              let loaded = false;
              try {
                await retry.goto(`https://janitorai.com/chats/${ownedChat}`, { waitUntil: "domcontentloaded", timeout: 20000 });
                loaded = true;
              } catch {}
              await p_waitForLoad(retry, 3000);
              if (loaded && !isBlank(await shellState(retry))) {
                const previous = page;
                page = retry;
                m.profiles.setRecoveryPath(page, recoveryPath);
                await previous.close().catch(() => {});
              } else
                await retry.close().catch(() => {});
            }
          }
          assertDownload();
          const text = ".", timeout = 60000, attempt = { phase: "definition", characters: 1, sha256: createHash2("sha256").update(text).digest("hex"), responseCaptured: false, sendCompleted: false, startedAt: Date.now() };
          submissionAttempts.push(attempt);
          const waiter = m.waiterModule.createCaptureWaiter(waiters, timeout), sendPage = page, monitor = startPromptRequestMonitor(sendPage);
          let turnFinished = false, probe;
          try {
            probe = await runCaptureTurn({
              timeoutMs: timeout,
              assertActive: assertDownload,
              send: async () => {
                await m.trigger.sendMessage(sendPage, text, {});
                if (!turnFinished)
                  attempt.sendCompleted = true;
              },
              capture: waiter.promise.then((record) => {
                if (!turnFinished)
                  attempt.responseCaptured = true;
                return record;
              }),
              cancelCapture: (error) => {
                turnFinished = true;
                waiter.cancel(error);
              },
              stopSend: async (signal) => {
                cleanupPageReady = false;
                try {
                  await prepareCleanupPage(signal);
                } finally {
                  await sendPage.close({ runBeforeUnload: false });
                }
              }
            });
          } catch (error) {
            attempt.failure = /timed out|timeout/i.test(String(error?.message || error)) ? "timeout" : /cancel/i.test(String(error?.message || error)) ? "canceled" : "send-or-capture-failed";
            waiter.cancel(error);
            throw error;
          } finally {
            turnFinished = true;
            monitor.dispose();
            attempt.request = monitor.snapshot();
            attempt.finishedAt = Date.now();
          }
          assertDownload();
          const card = m.separator.extractCard(probe.payload);
          if (!card)
            throw Error("JanitorAI did not expose a complete character definition in this capture. Nothing was saved to Characters.");
          const publicContents = lore.books.flatMap((book) => Object.values(book.worldInfo.entries).map((row) => row.content).filter((value) => typeof value === "string" && value.trim()));
          const built = m.data.assembleResult(probe, card, m.data.buildContextParts(meta), meta, avatar, publicContents);
          character = built.character;
          notices.push(...m.separator.separate(probe.payload, "", publicContents).warnings || []);
          captured = true;
        } catch (error) {
          extractionError = error;
        } finally {
          progress("Restoring JanitorAI settings and removing the temporary chat\u2026");
          cleanupEvidence = { status: "running", failures: [] };
          for (const waiter of [...waiters])
            waiter.cancel();
          browser.setPersonaOverride(null);
          if (!cleanupPageReady)
            try {
              await finishCaptureRetirement(prepareCleanupPage);
            } catch {}
          if (ownedChat && cleanupPageReady)
            try {
              await navigate(source.url);
            } catch {}
          const clean = async (label, action, settings = false) => {
            let firstError;
            try {
              if (!cleanupPageReady)
                throw Error("A separate browser page could not be prepared for account cleanup.");
              try {
                if (await action() === false)
                  throw Error("JanitorAI did not confirm deletion.");
                return;
              } catch (error) {
                firstError = error;
                if (!pageInterrupted(error))
                  throw error;
              }
              await freshPage();
              await page.goto(source.url, { waitUntil: "domcontentloaded", timeout: 20000 });
              if (await action() === false)
                throw Error("JanitorAI did not confirm deletion.");
            } catch (error) {
              const detail = firstError && firstError !== error ? `${cleanupDetail(firstError)}; retry failed: ${cleanupDetail(error)}` : cleanupDetail(error);
              cleanup.push(`${label}. ${detail}${settings ? " Saved settings recovery will be retried before the next extraction." : ""}`);
              cleanupEvidence.failures.push(settings ? "settings" : label.startsWith("Temporary Janitor chat") ? "chat" : "persona");
            }
          };
          if (ownedChat)
            await clean(`Temporary Janitor chat ${ownedChat} could not be removed`, () => m.trigger.deleteChat(page, ownedChat));
          if (ownedPersona?.id)
            await clean(`Temporary persona ${ownedPersona.id} could not be removed`, () => m.personas.deletePersona(page, ownedPersona.id));
          await clean("Janitor settings could not be restored", () => m.profiles.restoreProfile(page, snapshot), true);
          cleanupEvidence.status = cleanup.length ? "failed" : "restored";
        }
        notices.push(...cleanup);
        if (cleanup.length) {
          warnings.add("account-cleanup-failed");
          throw Error(cleanup.join(" "));
        }
        if (extractionError) {
          assertDownload();
          const detail = ["chat responses: " + JSON.stringify(diagnostics.responses), "page errors: " + JSON.stringify(diagnostics.pageErrors.slice(-8)), "console: " + JSON.stringify(diagnostics.console.slice(-8)), "failed requests: " + JSON.stringify(diagnostics.failed.slice(-12))].join(" | ");
          throw Error([cleanupDetail(extractionError), detail].join(" "));
        }
      }
      assertDownload();
      if (!character)
        throw Error("No complete character definition was retrieved.");
      const author = janitorCreatorName(meta);
      character = { ...character, ...author ? { creator: "@" + author } : {}, tags: pageTags(meta.tags, meta.custom_tags) };
      return {
        id: runId,
        source: "janitor-native",
        sourceUrl: source.url,
        siteTitle: meta.name.trim(),
        mediaCoverUrl: avatarUrl,
        character,
        books: lore.books,
        scripts,
        lorebookPageDescriptions: [],
        notices,
        ready: true,
        canCapture: false,
        captured,
        recoveryDiagnostics: [],
        loreRetrieval: { version: 1, books: lore.outcomes.map(({ id, title, state }) => ({ id, title, state })), attempted: false },
        createdAt: Date.now()
      };
    };
    try {
      browser = this.makeBrowser((record) => {
        for (const waiter of [...waiters])
          record.error ? waiter.cancel(new Error(record.error)) : waiter.resolve(record);
      }, allowCaptureRequest, true);
      window.retire(async () => {
        await browser.dispose?.();
      });
      const result = await browser.withBrowser(async (ctx) => {
        try {
          return await basicExtract(ctx);
        } finally {
          window.close();
        }
      }, { mode: "background", keepOpen: true });
      progress("Saving extraction results and diagnostics\u2026");
      const diagnostic = report("completed");
      result.extractionDiagnostics = diagnostic;
      result.diagnosticRunIds = [runId];
      try {
        writeExtractionDiagnostics(this.directory, diagnostic);
      } catch {
        result.notices.push("This extraction\u2019s diagnostic archive could not be saved. Its report is still included in the capture.");
      }
      result.fingerprint = createHash2("sha256").update(JSON.stringify(result)).digest("hex");
      return result;
    } catch (error) {
      try {
        writeExtractionDiagnostics(this.directory, report("failed"));
      } catch {}
      throw error;
    } finally {
      for (const waiter of [...waiters])
        waiter.cancel();
    }
  }
}

// helper/src/services/card-pulls/capture-cache.ts
function createCaptureCache(load, now = Date.now, ttl = 60000) {
  const entries = new Map;
  const entry = (key) => {
    let item = entries.get(key);
    if (!item) {
      item = { generation: 0, loadedAt: 0 };
      entries.set(key, item);
    }
    return item;
  };
  function invalidate(key) {
    const item = entry(key);
    item.generation++;
    item.value = undefined;
  }
  function update(key, change) {
    const item = entries.get(key);
    if (!item)
      return;
    if (item.pending || item.value === undefined || now() - item.loadedAt >= ttl) {
      invalidate(key);
      return;
    }
    item.value = change(item.value);
  }
  async function get(key) {
    const item = entry(key);
    if (item.value !== undefined && now() - item.loadedAt < ttl)
      return item.value;
    if (item.pending) {
      await item.pending;
      return get(key);
    }
    const generation = item.generation;
    const task = load(key).then((value) => {
      if (generation === item.generation) {
        item.value = value;
        item.loadedAt = now();
      }
      return value;
    }).finally(() => {
      if (item.pending === task)
        item.pending = undefined;
    });
    item.pending = task;
    const value = await task;
    return generation === item.generation ? value : get(key);
  }
  return { get, invalidate, update };
}

// helper/src/services/card-pulls/capture-list.ts
import * as fs from "fs/promises";
import { join as join3 } from "path";
import { randomUUID as randomUUID4 } from "crypto";
function captureSummary(id, capture) {
  const source = ["chub", "saucepan", "datacat"].includes(capture.source) ? capture.source : "janitor";
  const downloadKey = capture.ready === true ? downloadedCardKey(source, { sourceId: capture.sourceId, chubPath: capture.chubPath, sourceUrl: capture.sourceUrl }) : null;
  return { ...downloadKey ? { downloadKey } : {}, id, name: captureDisplayName(capture), ts: capture.createdAt || 0, source, noticeCount: Array.isArray(capture.notices) ? capture.notices.length : 0, ...capture.sourceUrl !== undefined && { sourceUrl: capture.sourceUrl }, ...capture.downloadTicket !== undefined && { downloadTicket: capture.downloadTicket }, ...capture.queuedAt !== undefined && { queuedAt: capture.queuedAt } };
}
function newestCapture(a, b) {
  return b.ts - a.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
function withReceipt(value, receipt) {
  const status = receipt?.status || "ready";
  return { ...value, status, ts: status === "done" && Number.isFinite(receipt.finishedAt) ? receipt.finishedAt : value.ts };
}
function extractionTimeline(captures, outcomes, activeIds) {
  const canceled = new Map(outcomes.filter((row) => row.captureId).map((row) => [row.captureId, row]));
  const rows = captures.map((card) => {
    const outcome = canceled.get(card.id);
    return outcome && card.status === "ready" ? { ...card, status: "canceled", ts: outcome.ts } : card;
  });
  const present = new Set(captures.map((card) => card.id));
  return [...rows, ...outcomes.filter((row) => row.captureId ? !present.has(row.captureId) : !activeIds.has(row.id)).map((row) => ({ ...row, id: row.captureId || row.id, reviewable: false }))].sort((a, b) => b.ts - a.ts);
}
function createCaptureListing(io = fs) {
  const pending = new Map;
  async function summary(directory, id, index) {
    const path = join3(directory, "captures", id + ".json");
    try {
      const stat = await io.stat(path, { bigint: true });
      const stamp = stat.mtimeNs + ":" + stat.ctimeNs + ":" + stat.size;
      const saved = index[id];
      if (saved?.version === 3 && saved.stamp === stamp && saved.summary?.id === id && typeof saved.summary.name === "string")
        return saved.summary;
      const capture = JSON.parse(await io.readFile(path, "utf8"));
      const value = captureSummary(id, capture);
      index[id] = { stamp, version: 3, summary: value };
      return value;
    } catch {
      return { id, name: "Unreadable capture", ts: 0, corrupt: true };
    }
  }
  async function list(directory) {
    let files;
    try {
      files = await io.readdir(join3(directory, "captures"));
    } catch (e) {
      if (e.code === "ENOENT")
        return [];
      throw e;
    }
    const ids = files.filter((file) => /^[a-zA-Z0-9_-]+\.json$/.test(file)).map((file) => file.slice(0, -5));
    const indexFile = join3(directory, "history-index-v1.json");
    let index = Object.create(null);
    let before = "";
    try {
      before = await io.readFile(indexFile, "utf8");
      index = Object.assign(Object.create(null), JSON.parse(before));
    } catch {}
    const live = new Set(ids);
    for (const id of Object.keys(index))
      if (!live.has(id))
        delete index[id];
    const result = [];
    for (let offset = 0;offset < ids.length; offset += 2) {
      const batch = await Promise.all(ids.slice(offset, offset + 2).map(async (id) => {
        const value = await summary(directory, id, index);
        if (value.corrupt)
          return { ...value };
        try {
          return withReceipt(value, JSON.parse(await io.readFile(join3(directory, "imports", id + ".json"), "utf8")));
        } catch (e) {
          return { ...value, status: e.code === "ENOENT" ? "ready" : "review" };
        }
      }));
      result.push(...batch);
    }
    const next = JSON.stringify(index);
    if (next !== before) {
      const tmp = indexFile + "." + randomUUID4() + ".tmp";
      try {
        await io.writeFile(tmp, next);
        await io.rename(tmp, indexFile);
      } catch {
        await io.unlink(tmp).catch(() => {});
      }
    }
    return result.sort(newestCapture);
  }
  return (directory) => {
    const existing = pending.get(directory);
    if (existing)
      return existing;
    const task = list(directory).finally(() => pending.delete(directory));
    pending.set(directory, task);
    return task;
  };
}

// helper/src/services/card-pulls/store.ts
import { existsSync as existsSync3, readFileSync, mkdirSync as mkdirSync3, renameSync as renameSync2, writeFileSync as writeFileSync2, unlinkSync as unlinkSync2 } from "fs";
import { dirname, join as join5 } from "path";
import { randomUUID as randomUUID5 } from "crypto";

// helper/src/env.ts
import { resolve, join as join4 } from "path";
import { homedir } from "os";
var env = { dataDir: resolve(process.env.CARD_PULLS_DATA_DIR || join4(process.env.LOCALAPPDATA || join4(homedir(), ".local", "share"), "CardPullsHelper")) };

// helper/src/services/card-pulls/store.ts
function safeId(value) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(value))
    throw Error("Invalid identifier.");
  return value;
}
function userDirectory(user) {
  return join5(env.dataDir, "users", safeId(user), "card-pulls");
}
function filePath(user, file) {
  if (!/^(?:captures|imports)\/[a-zA-Z0-9_-]{1,128}\.json$/.test(file) && !["state.json", "config.json", "recovery-assist.json", "browser-filters.json", "browser-benchmark.json", "greeting-chats.json", "accounts.json", "media-badges.json", "extraction-history.json", "deleted-history.json", "native-interruption.json"].includes(file))
    throw Error("Invalid storage path.");
  return join5(userDirectory(user), file);
}
function readJson(user, file, fallback) {
  const path = filePath(user, file);
  if (!existsSync3(path))
    return fallback;
  return JSON.parse(readFileSync(path, "utf8"));
}
function writeJson(user, file, value) {
  const path = filePath(user, file);
  mkdirSync3(dirname(path), { recursive: true });
  const temporary = path + "." + randomUUID5() + ".tmp";
  writeFileSync2(temporary, JSON.stringify(value));
  renameSync2(temporary, path);
  const match = /^(captures|imports)\/(.+)\.json$/.exec(file);
  if (match)
    updateListing(user, match[2], match[1] === "captures", value);
  else if (file === "extraction-history.json" || file === "deleted-history.json")
    bumpHistory(user);
}
var listCaptures = createCaptureListing();
var historyEpoch = randomUUID5();
var historyRevisions = new Map;
var captureCache = createCaptureCache(async (user) => {
  const result = await listCaptures(userDirectory(user));
  historyRevisions.set(user, (historyRevisions.get(user) || 0) + 1);
  return result;
});
function historyVersion(user) {
  return historyEpoch + ":" + user + ":" + (historyRevisions.get(user) || 0);
}
function bumpHistory(user) {
  historyRevisions.set(user, (historyRevisions.get(user) || 0) + 1);
}
function invalidateHistory(user) {
  bumpHistory(user);
  captureCache.invalidate(user);
}
function updateListing(user, id, isCapture, value) {
  bumpHistory(user);
  captureCache.update(user, (rows) => {
    try {
      const previous = rows.find((row) => row.id === id);
      if (!isCapture && !previous)
        return rows;
      let summary = isCapture ? captureSummary(id, value) : previous;
      if (summary.corrupt)
        return;
      const receipt = isCapture ? readJson(user, "imports/" + id + ".json", null) : value;
      if (!isCapture && previous?.status === "done" && !(receipt?.status === "done" && Number.isFinite(receipt.finishedAt))) {
        summary = captureSummary(id, readJson(user, "captures/" + id + ".json", null));
      }
      const next = withReceipt(summary, receipt);
      const updated = previous ? rows.map((row) => row === previous ? next : row) : [...rows, next];
      return updated.sort(newestCapture);
    } catch {
      return;
    }
  });
}
function captures(user, force = false) {
  if (force)
    invalidateHistory(user);
  return captureCache.get(user);
}
function extractionOutcomes(user) {
  return readJson(user, "extraction-history.json", []);
}
function recordOutcome(user, row) {
  const rows = extractionOutcomes(user), existing = rows.find((item) => item.id === row.id);
  if (existing)
    return existing;
  const saved = { ...row, ts: Date.now() };
  writeJson(user, "extraction-history.json", [saved, ...rows]);
  return saved;
}
function discardCapture(user, id) {
  id = safeId(id);
  if (existsSync3(filePath(user, "imports/" + id + ".json")))
    throw Error("This card already has a save record. Refresh Recent Extractions to see its status.");
  const previous = extractionOutcomes(user).find((row) => row.captureId === id && row.status === "canceled");
  const capture = readJson(user, "captures/" + id + ".json", null);
  if (!capture && !previous)
    throw Error("This extraction is no longer available.");
  const state = readJson(user, "state.json", {});
  if (state.captureId === id) {
    delete state.captureId;
    writeJson(user, "state.json", state);
  }
  if (capture) {
    const outcome = recordOutcome(user, { id: "capture-" + id, captureId: id, downloadTicket: capture.downloadTicket, name: captureDisplayName(capture), source: capture.source === "janitor-native" ? "janitor" : capture.source, status: "canceled" });
    unlinkSync2(filePath(user, "captures/" + id + ".json"));
    bumpHistory(user);
    captureCache.update(user, (rows) => rows.filter((row) => row.id !== id));
    return outcome;
  }
  return previous;
}

// helper/src/services/card-pulls/extraction-lifetime.ts
function createExtractionLifetime(events, bundleToken, onStop) {
  let stopped = false;
  const interrupt = () => {
    if (stopped)
      return;
    stopped = true;
    onStop?.();
  };
  const message = (value) => {
    if (bundleToken && value?.type === "bundle-shutdown" && value.token === bundleToken)
      interrupt();
  };
  events.on("SIGINT", interrupt);
  events.on("SIGTERM", interrupt);
  events.on("disconnect", interrupt);
  if (bundleToken)
    events.on("message", message);
  return {
    interrupt,
    assertActive() {
      if (stopped)
        throw Object.assign(Error("Lumiverse is closing. This download will resume after reopening."), { code: "DOWNLOAD_INTERRUPTED", retryable: true });
    },
    dispose() {
      events.off("SIGINT", interrupt);
      events.off("SIGTERM", interrupt);
      events.off("disconnect", interrupt);
      if (bundleToken)
        events.off("message", message);
    }
  };
}

// helper/src/services/card-pulls/chub.ts
import { createHash as createHash3, randomUUID as randomUUID6 } from "crypto";
var text7 = (value) => typeof value === "string" ? value : "";
var plain = (value) => text7(value).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
function chubImage(value) {
  try {
    const u = new URL(text7(value));
    return u.protocol === "https:" && !u.username && !u.password && !u.port && ["images.characterhub.org", "avatars.charhub.io", "avatars.chub.ai", "chub.ai", "cdn.chub.ai"].includes(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
}
function chubCovers(node) {
  return [...new Set([chubImage(node.avatar_url), chubImage(node.max_res_url)].filter((url) => !!url))];
}
function chubRating(node, tags) {
  const flag = (value) => value === "true" || value === "1" ? true : value === "false" || value === "0" ? false : value;
  const primary = [node.is_nsfw, node.nsfw, node.isNsfw].map(flag);
  const labels = catalogTags(tags, node.labels).map((tag) => tag.toLowerCase());
  const explicitlySafe = primary.some((v) => v === false || v === 0) || labels.includes("sfw");
  return contentRating(explicitlySafe ? false : null, ...primary, flag(node.nsfw_image), flag(node.is_nsfl), flag(node.nsfl), labels.includes("nsfw") || labels.includes("nsfl"));
}
function chubRequest(input) {
  const feed = input.feed ?? "trending", page = input.page ?? 1, { search, link } = characterSearch(input.search, "chub");
  if (!["trending", "popular", "newest", "following"].includes(feed) || !Number.isInteger(page) || page < 1 || page > 500 || link && page !== 1)
    throw Error("Invalid Chub browsing options.");
  const cursor = text7(input.cursor);
  if (cursor.length > 4000)
    throw Error("Invalid page cursor.");
  const sort = feed === "popular" ? "star_count" : feed === "newest" ? "created_at" : search ? "n_favorites" : "trending";
  const nsfw = input.nsfw === true, tags = validateTagFilters(input.tags, "chub");
  const params = new URLSearchParams({ namespace: "characters", search, first: "20", page: String(page), sort, asc: "false", nsfw: String(nsfw), nsfl: "false", include_forks: "true" });
  if (tags.length)
    params.set("topics", tags.map((t) => t.value).join(","));
  if (cursor)
    params.set("cursor", cursor);
  return { source: "chub", feed, search, page, nsfw, tags, cursor, url: link ? "https://api.chub.ai/api/characters/" + link.id + "?full=true" : feed === "following" ? "https://api.chub.ai/api/timeline/v1?" + new URLSearchParams({ page: String(page), first: "20", count: "false", nsfw: String(nsfw), nsfl: "false", ...cursor ? { cursor } : {} }) : "https://api.chub.ai/search?" + params, ...link && { link } };
}
function createChubSource(read) {
  let generation = 0, followed = null;
  async function followedCreators() {
    if (followed && Date.now() - followed.at < 60000)
      return followed.users;
    const epoch = generation, started = Date.now(), profile = await read.json("https://api.chub.ai/api/account?tokens=false");
    const username = text7(profile?.user_name || profile?.username);
    if (!username || username === "You")
      throw Error("Sign in to Chub.ai using the account menu to view Following.");
    const users = new Set;
    for (let page = 1;page <= 20; page++) {
      if (Date.now() - started > 20000)
        throw Error("The followed-creators list took too long. Retry Following.");
      const data = await read.json("https://api.chub.ai/api/follows/" + encodeURIComponent(username) + "?page=" + page);
      if (epoch !== generation)
        throw Error("Chub account changed. Retry Following.");
      if (!Array.isArray(data?.follows) || !Array.isArray(data?.tag_follows))
        throw Error("Chub did not return its followed-creators list.");
      for (const user of data.follows) {
        const name = text7(user?.username || user?.user_name);
        if (name)
          users.add(name.toLowerCase());
      }
      if (!data.follows.length && !data.tag_follows.length) {
        followed = { at: Date.now(), users };
        return users;
      }
    }
    throw Error("The followed-creators list is too large to confirm in one pass. Following is unavailable for this account.");
  }
  return {
    clearFollowingCache() {
      generation++;
      followed = null;
    },
    lorebookPage: (path, id) => chubLorebookPage(path, id, read.json),
    async lorebooks(value) {
      const path = chubPath(value), data = await read.json("https://api.chub.ai/api/characters/" + path + "?full=true");
      if (!data?.node || !text7(data.node.name))
        throw Error("Chub did not return the character metadata.");
      return chubLorebookPresence(data.node);
    },
    async info(value) {
      const path = chubPath(value), data = await read.json("https://api.chub.ai/api/characters/" + path + "?full=true"), node = data?.node;
      chubPreviewCard(data, path);
      const def = node.definition || {};
      return { source: "chub", lorebooks: chubAttachedBooks(data), galleryCovers: chubCovers(node), hasChatImages: chubExpressions(def.extensions), galleryId: Number.isSafeInteger(node.id) && node.id > 0 ? node.id : undefined, url: "https://chub.ai/characters/" + path, name: text7(node.name || def.name), creator: path.split("/")[0], avatar: chubImage(node.max_res_url) || chubImage(node.avatar_url), tagline: text7(node.tagline).slice(0, 1000), descriptionHtml: pageHtml(text7(node.description).trim() ? node.description : def.description), tags: pageTags(node.topics, def.tags), ...pageGreetingInfo([def.first_message ?? def.first_mes, ...Array.isArray(def.alternate_greetings) ? def.alternate_greetings : []].filter((g) => typeof g === "string").map((text) => ({ text }))), definitionHtml: pageHtml([text7(def.personality), text7(def.tavern_personality)].filter(Boolean).join(`

`)), scenarioHtml: pageHtml(def.scenario), stats: pageStats({ Favorites: node.n_favorites, Chats: node.nChats, Messages: node.nMessages }), definitionPublic: !!node.definition };
    },
    async browse(input) {
      const options = chubRequest(input), data = await read.json(options.url);
      const direct = options.link ? chubPreviewCard(data, options.link.id) : null;
      const rawNodes = direct ? [{ ...direct, fullPath: options.link.id }] : data?.data?.nodes;
      const users = options.feed === "following" && !options.link ? await followedCreators() : null;
      const nodes = Array.isArray(rawNodes) && users ? rawNodes.filter((node) => {
        try {
          return users.has(chubPath(node?.fullPath).split("/")[0].toLowerCase()) && !node.entries && (!node.namespace || node.namespace === "characters");
        } catch {
          return false;
        }
      }) : rawNodes;
      if (!Array.isArray(nodes))
        throw Error("Chub returned an unexpected catalog response. Try again shortly.");
      const cards = nodes.slice(0, users ? 100 : 20).flatMap((node) => {
        try {
          const path = chubPath(node.fullPath), tags = catalogTags(node.topics);
          if (!text7(node.name))
            return [];
          const listing = text7(node.description);
          const preview = listing.slice(0, 16000);
          return [{
            id: path,
            path,
            name: text7(node.name),
            creator: path.split("/")[0],
            url: "https://chub.ai/characters/" + path,
            description: plain(node.tagline || listing).slice(0, 900),
            tagline: plain(node.tagline).slice(0, 1000),
            descriptionHtml: pageHtml(preview),
            listingTruncated: preview.length < listing.length,
            avatar: chubImage(node.avatar_url) || chubImage(node.max_res_url),
            galleryCovers: chubCovers(node),
            galleryProjectId: Number.isSafeInteger(node.id) && node.id > 0 ? node.id : undefined,
            tags,
            tagsKnown: true,
            nsfw: chubRating(node, tags),
            sfwListing: options.feed !== "following" && !options.link && !options.nsfw,
            hasLorebook: chubLorebookPresence(node)
          }];
        } catch {
          return [];
        }
      });
      const cursor = options.link ? "" : text7(options.feed === "following" ? data.cursor || data.data?.cursor : data.cursor);
      const hasMore = !options.link && options.page < 500 && rawNodes.length > 0 && (cursor ? cursor !== options.cursor : options.feed === "following" || rawNodes.length >= 20);
      return { ...options, cards: users ? followingText(cards, options.search) : cards, cursor, hasMore };
    },
    async extract(value) {
      const path = chubPath(value), data = await read.json("https://api.chub.ai/api/characters/" + path + "?full=true"), node = data?.node;
      chubPreviewCard(data, path);
      if (!node || !node.definition || typeof node.definition !== "object")
        throw Error("Chub did not return a full character definition. Nothing was saved.");
      const def = node.definition, name = text7(def.name || node.name);
      if (!name)
        throw Error("This Chub card has no name.");
      const character = { name, description: text7(def.personality ?? def.description), personality: text7(def.tavern_personality), scenario: text7(def.scenario), firstMessage: text7(def.first_message ?? def.first_mes), exampleMessages: text7(def.example_dialogs ?? def.mes_example), creatorNotes: text7(def.description ?? def.creator_notes), creator: path.split("/")[0], systemPrompt: text7(def.system_prompt), postHistoryInstructions: text7(def.post_history_instructions), alternateGreetings: def.alternate_greetings ?? [], tags: node.topics ?? def.tags ?? [], extensions: typeof def.extensions === "object" && !Array.isArray(def.extensions) ? def.extensions : {} };
      const books = [], notices = [];
      const makeBook = (id, title, book) => {
        if (book == null)
          return;
        if (!book.entries || typeof book.entries !== "object")
          throw Error("A Chub lorebook has malformed entries. Nothing was saved.");
        return { id, name: text7(book.name) || title, kind: "public", worldInfo: { ...book, entries: book.entries } };
      };
      const embedded = makeBook("embedded", name + " lore", def.embedded_lorebook ?? def.character_book);
      if (embedded)
        books.push(embedded);
      const related = Array.isArray(node.related_lorebooks) ? [...new Set(node.related_lorebooks.map(String))] : [];
      if (related.length > 20)
        notices.push("Only the first 20 linked lorebooks were retrieved.");
      const selected = related.slice(0, 20), results = new Array(selected.length);
      let next = 0, failed = false, failure;
      const worker = async () => {
        while (!failed) {
          const slot = next++;
          if (slot >= selected.length)
            return;
          const id = selected[slot];
          try {
            assertDownload();
            chubBookId("linked-" + id);
            const ref = data.nodes?.[id], linkedPath = ref?.fullPath ? chubPath(String(ref.fullPath).replace(/^lorebooks\//, "")) : undefined;
            const linked = await read.json("https://api.chub.ai/api/lorebooks/" + (linkedPath || id) + "?full=true");
            assertDownload();
            if (failed)
              return;
            const { definition: book } = chubLinkedBook(linked, id, linkedPath);
            const contents = book.embedded_lorebook ?? book.character_book ?? (book.entries ? book : null);
            if (!contents)
              throw Error("Entries unavailable");
            results[slot] = { book: makeBook("linked-" + id, text7(ref?.name) || text7(book.name) || "Linked lorebook", contents) };
          } catch (error) {
            try {
              assertDownload();
              if (error?.status === 429)
                throw error;
            } catch (blocked) {
              if (!failed) {
                failed = true;
                failure = blocked;
              }
              return;
            }
            results[slot] = { notice: "A linked lorebook could not be retrieved (reference " + id.slice(0, 80) + ")." };
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(3, selected.length) }, () => worker()));
      if (failed)
        throw failure;
      for (const result of results) {
        if (result.book)
          books.push(result.book);
        if (result.notice)
          notices.push(result.notice);
      }
      assertDownload();
      const avatar = chubImage(node.max_res_url) || chubImage(node.avatar_url);
      if (avatar) {
        try {
          character.avatarBase64 = await read.avatar(avatar);
          if (!character.avatarBase64)
            throw Error();
        } catch {
          notices.push("The avatar could not be downloaded. Card text and lore are still available.");
        }
      }
      const result = { id: randomUUID6(), source: "chub", siteTitle: typeof node.name === "string" ? node.name.trim() : undefined, sourceUrl: "https://chub.ai/characters/" + path, chubPath: path, mediaCoverUrl: chubImage(node.max_res_url) || chubImage(node.avatar_url), createdAt: Date.now(), character, books, notices, ready: true, canCapture: false, fingerprint: "" };
      result.fingerprint = createHash3("sha256").update(JSON.stringify(result)).digest("hex");
      return result;
    }
  };
}

// helper/src/services/card-pulls/download-safety-runtime.ts
import { existsSync as existsSync4, mkdirSync as mkdirSync4, readFileSync as readFileSync2, writeFileSync as writeFileSync3, renameSync as renameSync3 } from "fs";
import { join as join6 } from "path";
import { randomUUID as randomUUID7 } from "crypto";

// helper/src/utils/safe-fetch.ts
import { lookup, resolve4, resolve6 } from "dns/promises";
import { isIP } from "net";
var getEffectiveDnsSettings = () => ({ dohFallbackEnabled: false, dohEndpoint: "https://cloudflare-dns.com/dns-query" });
var MAX_REDIRECTS = 5;
var DEFAULT_MAX_BYTES = 10 * 1024 * 1024;
var DEFAULT_DNS_TIMEOUT_MS = 5000;
var DEFAULT_USER_AGENT = (() => {
  try {
    const pkg = require_package();
    const version = typeof pkg.version === "string" && pkg.version.trim() ? pkg.version.trim() : "unknown";
    return `Lumiverse/${version}`;
  } catch {
    return "Lumiverse/unknown";
  }
})();
var DOH_TIMEOUT_MS = 5000;
var DNS_TYPE_A = 1;
var DNS_TYPE_AAAA = 28;

class SSRFError extends Error {
  constructor(message) {
    super(message);
    this.name = "SSRFError";
  }
}

class JavaScriptDownloadError extends Error {
  constructor(reason) {
    super(`JavaScript downloads are blocked: ${reason}`);
    this.name = "JavaScriptDownloadError";
  }
}
var JAVASCRIPT_CONTENT_TYPES = new Set([
  "text/javascript",
  "application/javascript",
  "application/ecmascript",
  "application/x-ecmascript",
  "application/x-javascript",
  "text/ecmascript",
  "text/javascript1.0",
  "text/javascript1.1",
  "text/javascript1.2",
  "text/javascript1.3",
  "text/javascript1.4",
  "text/javascript1.5",
  "text/jscript",
  "text/livescript",
  "text/x-ecmascript",
  "text/x-javascript"
]);
function isJavaScriptFilename(value) {
  const decoded = value.replace(/%([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
  return /\.(?:js|mjs|cjs|es)(?:[;/\\]|$)/i.test(decoded.trim());
}
function assertNonJavaScriptResponse(response) {
  const contentType = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (JAVASCRIPT_CONTENT_TYPES.has(contentType)) {
    throw new JavaScriptDownloadError(`response Content-Type is ${contentType}`);
  }
  const disposition = response.headers.get("content-disposition") || "";
  const filenames = /(?:^|;)\s*filename(\*)?\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^;]*))/gi;
  for (const match of disposition.matchAll(filenames)) {
    let filename = (match[2] ?? match[3]).trim().replace(/\\(.)/g, "$1");
    if (match[1])
      filename = filename.replace(/^[^']*'[^']*'/, "");
    if (isJavaScriptFilename(filename)) {
      throw new JavaScriptDownloadError("response download filename identifies JavaScript");
    }
  }
}
var PRIVATE_V4_RANGES = [
  [2130706432, 4278190080, 8],
  [167772160, 4278190080, 8],
  [1681915904, 4290772992, 10],
  [2886729728, 4293918720, 12],
  [3232235520, 4294901760, 16],
  [2851995648, 4294901760, 16],
  [0, 4278190080, 8],
  [3221225472, 4294967288, 29],
  [3323068416, 4294836224, 15],
  [3758096384, 4026531840, 4],
  [4026531840, 4026531840, 4]
];
function ipv4ToInt(ip) {
  const parts = ip.split(".").map(Number);
  return (parts[0] << 24 | parts[1] << 16 | parts[2] << 8 | parts[3]) >>> 0;
}
function isPrivateIPv4(ip) {
  const addr = ipv4ToInt(ip);
  for (const [network, mask] of PRIVATE_V4_RANGES) {
    if ((addr & mask) >>> 0 === network)
      return true;
  }
  return false;
}
function isLoopbackIPv4(ip) {
  return (ipv4ToInt(ip) & 4278190080) >>> 0 === 2130706432;
}
function ipv6ToWords(ip) {
  const normalized = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (isIP(normalized) !== 6)
    return null;
  const dotted = normalized.match(/(\d+\.\d+\.\d+\.\d+)$/);
  let expanded = normalized;
  if (dotted) {
    const v4 = ipv4ToInt(dotted[1]);
    expanded = `${normalized.slice(0, -dotted[1].length)}${(v4 >>> 16).toString(16)}:${(v4 & 65535).toString(16)}`;
  }
  const halves = expanded.split("::");
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length > 1 && halves[1] ? halves[1].split(":") : [];
  const zeros = halves.length > 1 ? 8 - left.length - right.length : 0;
  if (zeros < 0 || halves.length === 1 && left.length !== 8)
    return null;
  return [...left, ...Array(zeros).fill("0"), ...right].map((word) => Number.parseInt(word, 16));
}
function mappedIPv4(ip) {
  const words = ipv6ToWords(ip);
  if (!words || words.slice(0, 5).some((word) => word !== 0) || words[5] !== 65535)
    return null;
  return `${words[6] >>> 8}.${words[6] & 255}.${words[7] >>> 8}.${words[7] & 255}`;
}
function isPrivateIPv6(ip) {
  const words = ipv6ToWords(ip);
  if (!words)
    return false;
  if (words.slice(0, 7).every((word) => word === 0) && (words[7] === 0 || words[7] === 1))
    return true;
  const mapped = mappedIPv4(ip);
  if (mapped)
    return isPrivateIPv4(mapped);
  if ((words[0] & 65024) === 64512)
    return true;
  return (words[0] & 65472) === 65152;
}
function isLoopbackIPv6(ip) {
  const words = ipv6ToWords(ip);
  if (!words)
    return false;
  if (words.slice(0, 7).every((word) => word === 0) && words[7] === 1)
    return true;
  const mapped = mappedIPv4(ip);
  return mapped ? isLoopbackIPv4(mapped) : false;
}
var BLOCKED_HOSTNAMES = new Set([
  "metadata.google.internal",
  "metadata.goog"
]);
function normalizeHostname(hostname) {
  return hostname.toLowerCase().replace(/\.+$/g, "");
}
function isLocalhostName(hostname) {
  return hostname === "localhost" || hostname.endsWith(".localhost");
}
async function resolveViaDoh(hostname, endpoint, timeoutMs) {
  const controller = new AbortController;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const query = async (type) => {
    const url = new URL(endpoint);
    url.searchParams.set("name", hostname);
    url.searchParams.set("type", type === DNS_TYPE_A ? "A" : "AAAA");
    const res = await fetch(url.toString(), {
      headers: { accept: "application/dns-json" },
      signal: controller.signal
    });
    if (!res.ok)
      return [];
    const body = await res.json().catch(() => null);
    if (!body || body.Status !== 0 || !Array.isArray(body.Answer))
      return [];
    const ips = [];
    for (const ans of body.Answer) {
      if (ans.type === type && typeof ans.data === "string")
        ips.push(ans.data);
    }
    return ips;
  };
  try {
    const [v4, v6] = await Promise.all([
      query(DNS_TYPE_A).catch(() => []),
      query(DNS_TYPE_AAAA).catch(() => [])
    ]);
    return { v4, v6 };
  } finally {
    clearTimeout(timer);
  }
}
function allowsLoopback(options) {
  return Boolean(options?.allowLoopback || options?.allowPrivate);
}
async function validatedAddresses(hostname, options) {
  hostname = normalizeHostname(hostname);
  if (BLOCKED_HOSTNAMES.has(hostname)) {
    throw new SSRFError(`Blocked hostname: ${hostname}`);
  }
  if (isLocalhostName(hostname)) {
    if (allowsLoopback(options))
      return ["127.0.0.1", "::1"];
    throw new SSRFError(`URL resolves to private IP: ${hostname}`);
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(hostname)) {
    if (allowsLoopback(options) && isLoopbackIPv4(hostname))
      return [hostname];
    if (options?.allowPrivate && isPrivateIPv4(hostname))
      return [hostname];
    if (isPrivateIPv4(hostname)) {
      throw new SSRFError(`URL resolves to private IP: ${hostname}`);
    }
    return [hostname];
  }
  if (hostname.startsWith("[") || hostname.includes(":")) {
    const bare = hostname.replace(/^\[|\]$/g, "");
    if (allowsLoopback(options) && isLoopbackIPv6(bare))
      return [bare];
    if (options?.allowPrivate && isPrivateIPv6(bare))
      return [bare];
    if (isPrivateIPv6(bare)) {
      throw new SSRFError(`URL resolves to private IP: ${bare}`);
    }
    return [bare];
  }
  const dnsTimeoutMs = options?.dnsTimeoutMs ?? DEFAULT_DNS_TIMEOUT_MS;
  const v4Addrs = new Set;
  const v6Addrs = new Set;
  const resolvers = [
    resolve4(hostname).then((addrs) => addrs.forEach((a) => v4Addrs.add(a)), () => {}),
    resolve6(hostname).then((addrs) => addrs.forEach((a) => v6Addrs.add(a)), () => {}),
    lookup(hostname, { all: true }).then((addrs) => {
      for (const a of addrs) {
        if (a.family === 4)
          v4Addrs.add(a.address);
        else if (a.family === 6)
          v6Addrs.add(a.address);
      }
    }, () => {})
  ];
  let timedOut = false;
  let timeoutId;
  const timeoutPromise = new Promise((resolve) => {
    timeoutId = setTimeout(() => {
      timedOut = true;
      resolve();
    }, dnsTimeoutMs);
  });
  try {
    await Promise.race([Promise.allSettled(resolvers), timeoutPromise]);
  } finally {
    if (timeoutId)
      clearTimeout(timeoutId);
  }
  if (v4Addrs.size === 0 && v6Addrs.size === 0) {
    const dns = getEffectiveDnsSettings();
    if (dns.dohFallbackEnabled) {
      try {
        const doh = await resolveViaDoh(hostname, dns.dohEndpoint, DOH_TIMEOUT_MS);
        doh.v4.forEach((a) => v4Addrs.add(a));
        doh.v6.forEach((a) => v6Addrs.add(a));
      } catch {}
    }
  }
  if (v4Addrs.size === 0 && v6Addrs.size === 0) {
    throw new SSRFError(timedOut ? `DNS resolution timed out after ${dnsTimeoutMs}ms for hostname: ${hostname}` : `Could not resolve hostname: ${hostname}`);
  }
  for (const ip of v4Addrs) {
    if (isIP(ip) !== 4)
      throw new SSRFError(`Invalid IPv4 DNS answer for hostname: ${hostname}`);
    if (allowsLoopback(options) && isLoopbackIPv4(ip))
      continue;
    if (options?.allowPrivate && isPrivateIPv4(ip))
      continue;
    if (isPrivateIPv4(ip)) {
      throw new SSRFError(`URL resolves to private IP: ${ip} (from ${hostname})`);
    }
  }
  for (const ip of v6Addrs) {
    if (isIP(ip) !== 6)
      throw new SSRFError(`Invalid IPv6 DNS answer for hostname: ${hostname}`);
    if (allowsLoopback(options) && isLoopbackIPv6(ip))
      continue;
    if (options?.allowPrivate && isPrivateIPv6(ip))
      continue;
    if (isPrivateIPv6(ip)) {
      throw new SSRFError(`URL resolves to private IP: ${ip} (from ${hostname})`);
    }
  }
  return [...v4Addrs, ...v6Addrs];
}
async function safeFetch(url, options) {
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_BYTES;
  const timeoutMs = options?.timeoutMs ?? 30000;
  const allowedOrigins = options?.allowedOrigins ? new Set(options.allowedOrigins.map((origin) => new URL(origin).origin.toLowerCase())) : null;
  let currentUrl = url;
  let method = options?.method ?? "GET";
  let body = options?.body ?? null;
  for (let redirects = 0;redirects <= MAX_REDIRECTS; redirects++) {
    options?.signal?.throwIfAborted();
    let parsed;
    try {
      parsed = new URL(currentUrl);
    } catch {
      throw new SSRFError(`Invalid URL: ${currentUrl}`);
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new SSRFError(`Only http and https URLs are allowed, got: ${parsed.protocol}`);
    }
    if (allowedOrigins && !allowedOrigins.has(parsed.origin.toLowerCase())) {
      throw new SSRFError(`URL origin is not allowed: ${parsed.origin.toLowerCase()}`);
    }
    if (options?.blockJavaScript && isJavaScriptFilename(parsed.pathname)) {
      throw new JavaScriptDownloadError("URL path identifies a JavaScript file");
    }
    const addresses = await validatedAddresses(parsed.hostname, {
      allowLoopback: options?.allowLoopback,
      allowPrivate: options?.allowPrivate,
      dnsTimeoutMs: options?.dnsTimeoutMs
    });
    const controller = new AbortController;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    let response;
    try {
      const headers = new Headers(options?.headers);
      if (!headers.get("user-agent")?.trim()) {
        headers.set("User-Agent", DEFAULT_USER_AGENT);
      }
      headers.set("Host", parsed.host);
      const hostname = parsed.hostname.replace(/^\[|\]$/g, "");
      for (let index = 0;; index++) {
        const target = new URL(parsed);
        const address = addresses[index];
        target.hostname = address.includes(":") ? `[${address}]` : address;
        try {
          response = await fetch(target.toString(), {
            method,
            body,
            redirect: "manual",
            proxy: false,
            ...parsed.protocol === "https:" && !isIP(hostname) ? { tls: { serverName: hostname } } : {},
            signal: options?.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal,
            headers
          });
          break;
        } catch (error) {
          if (index + 1 >= addresses.length || !["ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH"].includes(error?.code))
            throw error;
        }
      }
    } catch (err) {
      clearTimeout(timer);
      if (err.name === "AbortError") {
        throw new SSRFError(`Request timed out after ${timeoutMs}ms`);
      }
      throw err;
    }
    if (options?.blockJavaScript) {
      try {
        assertNonJavaScriptResponse(response);
      } catch (error) {
        clearTimeout(timer);
        controller.abort();
        response.body?.cancel().catch(() => {});
        throw error;
      }
    }
    if (response.status >= 300 && response.status < 400) {
      clearTimeout(timer);
      await response.body?.cancel();
      if (options?.redirect === "error") {
        throw new SSRFError(`Redirects are not allowed for this request (status ${response.status})`);
      }
      const location2 = response.headers.get("location");
      if (!location2) {
        throw new SSRFError(`Redirect with no Location header (status ${response.status})`);
      }
      const previousUrl = currentUrl;
      currentUrl = new URL(location2, currentUrl).toString();
      const upperMethod = method.toUpperCase();
      if (response.status === 303 || (response.status === 301 || response.status === 302) && upperMethod === "POST") {
        method = "GET";
        body = null;
      }
      if (new URL(previousUrl).origin !== new URL(currentUrl).origin && options?.headers) {
        const redirectedHeaders = new Headers(options.headers);
        redirectedHeaders.delete("authorization");
        redirectedHeaders.delete("cookie");
        redirectedHeaders.delete("proxy-authorization");
        options = { ...options, headers: redirectedHeaders };
      }
      continue;
    }
    const contentLength = response.headers.get("content-length");
    if (contentLength && Number.parseInt(contentLength, 10) > maxBytes) {
      clearTimeout(timer);
      await response.body?.cancel();
      throw new SSRFError(`Response too large: ${contentLength} bytes (max ${maxBytes})`);
    }
    if (!response.body) {
      clearTimeout(timer);
      return response;
    }
    const reader = response.body.getReader();
    let received = 0;
    const clearBodyTimer = () => clearTimeout(timer);
    const limitedBody = new ReadableStream({
      async pull(controller) {
        try {
          const { done, value } = await reader.read();
          if (done) {
            clearBodyTimer();
            controller.close();
            reader.releaseLock();
            return;
          }
          received += value.byteLength;
          if (received > maxBytes) {
            clearBodyTimer();
            await reader.cancel();
            controller.error(new SSRFError(`Response too large: more than ${maxBytes} bytes`));
            return;
          }
          controller.enqueue(value);
        } catch (error) {
          clearBodyTimer();
          controller.error(timedOut ? new SSRFError(`Request timed out after ${timeoutMs}ms`) : error);
        }
      },
      async cancel(reason) {
        clearBodyTimer();
        await reader.cancel(reason);
      }
    });
    return new Response(limitedBody, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers
    });
  }
  throw new SSRFError(`Too many redirects (max ${MAX_REDIRECTS})`);
}

// helper/src/services/card-pulls/download-safety.ts
var downloadSources = ["janitor", "chub", "saucepan", "datacat"];
var downloadQueueLimit = 20;
var downloadIntervalMs = 60000;
function initialDownloadSafety() {
  return { revision: 0, pacing: true, paused: false, sites: Object.fromEntries(downloadSources.map((s) => [s, { paused: false, lastStart: 0, cooldownUntil: 0, reason: "", failures: 0, batch: 0 }])), events: [] };
}
function retryAfterTime(value, now = Date.now()) {
  if (!value)
    return 0;
  const seconds = Number(value), date = Number.isFinite(seconds) && seconds >= 0 ? now + seconds * 1000 : Date.parse(value);
  return Number.isFinite(date) && date > now ? Math.min(date, Number.MAX_SAFE_INTEGER) : 0;
}
function createDownloadSafety(read, write, now = Date.now) {
  let state = structuredClone(read() ?? initialDownloadSafety());
  if (typeof state.pacing !== "boolean" || typeof state.paused !== "boolean" || !Number.isSafeInteger(state.revision) || !Array.isArray(state.events) || downloadSources.some((s) => !state.sites?.[s] || typeof state.sites[s].reason !== "string" || typeof state.sites[s].paused !== "boolean" || ["lastStart", "cooldownUntil", "failures", "batch"].some((k) => !Number.isFinite(state.sites[s][k]) || state.sites[s][k] < 0)))
    throw Error("Download safety state needs repair. Downloads remain unavailable.");
  for (const id of downloadSources) {
    const { pacing: _legacy, ...site } = state.sites[id];
    site.batch = 0;
    if (site.reason === "batch")
      site.reason = "";
    state.sites[id] = site;
  }
  const source = (value) => {
    if (!downloadSources.includes(value))
      throw Error("Choose a valid download source.");
    return value;
  };
  const change = (fn) => {
    const next = structuredClone(state);
    fn(next);
    next.revision++;
    write(next);
    state = next;
  };
  const event = (s, site, name, status, attempt) => {
    s.events.push({ at: now(), source: site, event: name, ...Number.isInteger(status) ? { status } : {}, ...Number.isInteger(attempt) ? { attempt } : {} });
    s.events = s.events.slice(-100);
  };
  function view() {
    return { ...structuredClone(state), now: now(), intervalMs: downloadIntervalMs, queueLimit: downloadQueueLimit, sites: Object.fromEntries(downloadSources.map((site) => {
      const s = state.sites[site];
      return [site, { ...s, nextAt: Math.max(s.cooldownUntil, state.pacing && s.lastStart ? s.lastStart + downloadIntervalMs : 0), reason: s.reason }];
    })) };
  }
  return {
    view,
    configure(pacing, value) {
      if (value !== undefined)
        throw Error("Pacing now uses one master control. Refresh Character Browser settings.");
      if (typeof pacing !== "boolean")
        throw Error("Choose whether extraction pacing is enabled.");
      change((s) => {
        s.pacing = pacing;
      });
      return view();
    },
    pause(paused, value) {
      if (typeof paused !== "boolean")
        throw Error("Choose whether downloads are paused.");
      const site = value === undefined ? null : source(value);
      change((s) => {
        if (site)
          s.sites[site].paused = paused;
        else
          s.paused = paused;
      });
      return view();
    },
    resume(value) {
      const site = source(value);
      if (state.sites[site].cooldownUntil > now())
        throw Error("The site cooldown has not ended. Wait for the countdown.");
      change((s) => {
        Object.assign(s.sites[site], { reason: "", failures: 0, batch: 0 });
        event(s, site, "continued");
      });
      return view();
    },
    verified(value) {
      const site = source(value);
      if (state.sites[site].reason === "verification")
        change((s) => {
          s.sites[site].reason = "";
          event(s, site, "verification-completed");
        });
    },
    reserve(value) {
      const site = source(value), snapshot = view(), s = snapshot.sites[site];
      if (snapshot.paused || s.paused || s.reason || s.nextAt > now())
        return { allowed: false, safety: snapshot };
      change((next) => {
        next.sites[site].lastStart = now();
        event(next, site, "started");
      });
      return { allowed: true, safety: view() };
    },
    success(value) {
      const site = source(value);
      change((s) => {
        s.sites[site].failures = 0;
        event(s, site, "completed");
      });
    },
    canceled(value) {
      const site = source(value);
      change((s) => event(s, site, "canceled"));
    },
    retry(value, attempt, status) {
      const site = source(value);
      change((s) => event(s, site, "read-retry", status, attempt));
    },
    failure(value, error, issue) {
      const site = source(value), message = String(error?.message || ""), status = issue?.status ?? error?.status;
      change((s) => {
        const row = s.sites[site];
        row.failures++;
        if (status === 429 || retryAfterTime(issue?.retryAfter, now()) || /limiting requests|too many requests/i.test(message)) {
          row.cooldownUntil = Math.max(row.cooldownUntil, retryAfterTime(issue?.retryAfter, now()) || now() + 15 * 60000);
          row.reason = "rate-limit";
        } else if (error?.code === "DATACAT_VERIFICATION_REQUIRED" || /verification|captcha|cloudflare|security check|log in|sign in|access expired/i.test(message))
          row.reason = "verification";
        else if (status === 401 || status === 403 || /restricted access|forbidden|declined.*403/i.test(message))
          row.reason = "access";
        else if (row.failures >= 3) {
          row.reason = "failures";
          row.cooldownUntil = Math.max(row.cooldownUntil, now() + 5 * 60000);
        }
        event(s, site, "failed", status);
      });
    }
  };
}

// helper/src/services/card-pulls/download-safety-runtime.ts
var directory = join6(env.dataDir, "card-pulls-safety");
var file = join6(directory, "state.json");
var instance;
function downloadSafety() {
  return instance ??= createDownloadSafety(() => existsSync4(file) ? JSON.parse(readFileSync2(file, "utf8")) : null, (state) => {
    mkdirSync4(directory, { recursive: true });
    const tmp = file + "." + randomUUID7() + ".tmp";
    writeFileSync3(tmp, JSON.stringify(state));
    renameSync3(tmp, file);
  });
}
var downloadFetch = (...args) => fetchDownload(args, false);
var downloadOptionalMediaFetch = (...args) => fetchDownload(args, true);
async function fetchDownload(args, optionalMedia) {
  const ctx = context2.getStore();
  if (!ctx)
    return safeFetch(...args);
  const method = String(args[1]?.method || "GET").toUpperCase();
  for (let attempt = 0;; attempt++) {
    assertDownload();
    let response;
    try {
      response = await safeFetch(...args);
    } catch (error) {
      if (method !== "GET" || attempt >= 2 || !/timeout|timed out|fetch failed|connection|network|socket/i.test(String(error.message)))
        throw error;
      downloadSafety().retry(ctx.source, attempt + 1);
      await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 2000 : 5000));
      continue;
    }
    if (!optionalMedia || ![401, 403].includes(response.status) || retryAfterTime(response.headers.get("retry-after")))
      observeDownloadResponse(response.status, Object.fromEntries(response.headers));
    if (response.status === 429)
      throw issueError(ctx.issue);
    if (response.status >= 500 && retryAfterTime(response.headers.get("retry-after"))) {
      ctx.issue = { status: response.status, retryAfter: response.headers.get("retry-after") };
      throw Object.assign(Error("The source requested a waiting period. Downloads are paused."), { status: response.status });
    }
    if (method === "GET" && response.status >= 500 && attempt < 2) {
      await response.body?.cancel();
      downloadSafety().retry(ctx.source, attempt + 1, response.status);
      await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 2000 : 5000));
      continue;
    }
    return response;
  }
}
async function runDownload(source, canceled, run) {
  return context2.run({ source, canceled, active: true, pending: [] }, async () => {
    try {
      const result = await run();
      await Promise.all(context2.getStore().pending);
      assertDownload();
      downloadSafety().success(source);
      return result;
    } catch (error) {
      const ctx = context2.getStore();
      await Promise.all(ctx.pending);
      if (canceled())
        downloadSafety().canceled(source);
      else if (ctx.issue || !["DOWNLOAD_INTERRUPTED", "JANITOR_PRIVATE_DEFINITION"].includes(error?.code))
        downloadSafety().failure(source, error, ctx.issue);
      throw error;
    } finally {
      context2.getStore().active = false;
    }
  });
}

// helper/src/services/card-pulls/janitor-avatar.ts
var maxBytes = 20 * 1024 * 1024;
async function downloadJanitorAvatar(url, fetchImage) {
  const normalized = /^https:\/\//i.test(url) ? catalogAvatar(url) : null;
  if (!normalized)
    throw Error("Unsupported JanitorAI avatar URL.");
  const allowedOrigins = [...new Set([new URL(normalized).origin, "https://ella.janitorai.com", "https://janitorsunite.b-cdn.net"])];
  const response = await fetchImage(normalized, { maxBytes, timeoutMs: 30000, allowedOrigins });
  const mime = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!response.ok || !/^image\/(png|jpeg|jpg|webp|gif|avif)$/.test(mime)) {
    await response.body?.cancel();
    throw Error(!response.ok ? `Avatar download returned HTTP ${response.status}.` : "Avatar download did not return a supported image.");
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > maxBytes)
    throw Error("Avatar download was empty or exceeded 20 MB.");
  return `data:${mime};base64,${bytes.toString("base64")}`;
}

// helper/src/services/secrets.service.ts
import { createCipheriv, createDecipheriv, randomBytes as randomBytes2 } from "crypto";
import { existsSync as existsSync5, mkdirSync as mkdirSync5, readFileSync as readFileSync3, writeFileSync as writeFileSync4, renameSync as renameSync4, unlinkSync as unlinkSync3 } from "fs";
import { join as join7 } from "path";

// extension/src/credential-wire.ts
var credentialSources = ["chub", "saucepan"];
var legacyCredentialKey = (source) => "card_pulls_" + source + "_session";
function credentialValue(value) {
  if (value === null)
    return true;
  if (typeof value !== "string" || value.length > 16000)
    return false;
  try {
    const parsed = JSON.parse(value);
    return !!parsed && typeof parsed === "object" && !Array.isArray(parsed) && typeof parsed.token === "string" && parsed.token.length > 0 && parsed.token.length <= 8192;
  } catch {
    return false;
  }
}
function credentialRecord(value) {
  return !!value && typeof value === "object" && Object.keys(value).every((k) => k === "revision" || k === "value") && Number.isSafeInteger(value.revision) && value.revision >= 0 && credentialValue(value.value);
}
function credentialRecords(value) {
  return !!value && typeof value === "object" && Object.keys(value).length === credentialSources.length && credentialSources.every((source) => credentialRecord(value[source]));
}

// helper/src/services/secrets.service.ts
var directory2 = join7(env.dataDir, "vault");
function key(create = false) {
  const file = join7(directory2, "key");
  if (!existsSync5(file)) {
    if (!create)
      throw Error("Helper vault key is missing. Restore its backup.");
    mkdirSync5(directory2, { recursive: true, mode: 448 });
    writeFileSync4(file, randomBytes2(32), { flag: "wx", mode: 384 });
  }
  const value = readFileSync3(file);
  if (value.length !== 32)
    throw Error("Helper vault key is unreadable. Restore its backup.");
  return value;
}
function file2(user) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(user))
    throw Error("Invalid helper account");
  return join7(directory2, user + ".json");
}
function read(user) {
  const path = file2(user);
  if (!existsSync5(path))
    return {};
  const secret = key(), value = JSON.parse(readFileSync3(path, "utf8")), decipher = createDecipheriv("aes-256-gcm", secret, Buffer.from(value.iv, "hex"));
  decipher.setAuthTag(Buffer.from(value.tag, "hex"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(value.data, "base64")), decipher.final()]).toString("utf8"));
}
function write(user, values) {
  const secret = key(true), iv = randomBytes2(12), cipher = createCipheriv("aes-256-gcm", secret, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(values), "utf8"), cipher.final()]);
  const path = file2(user), tmp = path + ".tmp";
  writeFileSync4(tmp, JSON.stringify({ iv: iv.toString("hex"), tag: cipher.getAuthTag().toString("hex"), data: data.toString("base64") }), { mode: 384 });
  renameSync4(tmp, path);
}
var nativeStore;
var managedSource = (name) => credentialSources.find((source) => legacyCredentialKey(source) === name);
function managed(user, name) {
  const source = managedSource(name);
  if (!source || !nativeStore)
    return null;
  if (nativeStore.user !== user)
    throw Error("Credential account does not match this native session.");
  return { source, store: nativeStore.store };
}
function bindNativeCredentials(user, store) {
  if (nativeStore)
    throw Error("Native credential storage is already bound.");
  nativeStore = { user, store };
}
function legacyCredentials(user) {
  try {
    const values = read(user);
    return { chub: values[legacyCredentialKey("chub")] ?? null, saucepan: values[legacyCredentialKey("saucepan")] ?? null };
  } catch {
    throw Error("Previous Character Browser credentials could not be read. Restore the matching helper vault backup.");
  }
}
function removeLegacyCredentials(user, snapshot) {
  const values = read(user);
  let changed = false;
  for (const source of credentialSources) {
    const name = legacyCredentialKey(source);
    if (Object.hasOwn(values, name)) {
      if (values[name] !== snapshot[source])
        throw Error("Site credentials changed during migration. Reconnect Character Browser.");
      delete values[name];
      changed = true;
    }
  }
  if (changed) {
    if (Object.keys(values).length)
      write(user, values);
    else
      unlinkSync3(file2(user));
  }
}
async function getSecret(user, name) {
  const native = managed(user, name);
  return native ? native.store.get(native.source) : read(user)[name] ?? null;
}
async function putSecret(user, name, value) {
  const native = managed(user, name);
  if (native)
    return native.store.put(native.source, value);
  const values = read(user);
  values[name] = value;
  write(user, values);
}
async function deleteSecret(user, name) {
  const native = managed(user, name);
  if (native)
    return native.store.put(native.source, null);
  const values = read(user);
  if (Object.hasOwn(values, name)) {
    delete values[name];
    write(user, values);
  }
}

// helper/src/services/card-pulls/sign-out.ts
import { lstatSync, rmSync } from "fs";
import { join as join8 } from "path";
var import_browser_profile = __toESM(require_browser_profile(), 1);
function clearSiteStorage(dataDir, user, source) {
  if (!accountSources.includes(source))
    throw Error("Unknown Character Browser site.");
  const profile = source === "janitor" ? ["browser-camoufox"] : ["source-access", source + "-camoufox"];
  clearProfile(dataDir, user, profile);
  if (source === "chub")
    clearProfile(dataDir, user, ["source-access", "chub-gallery-camoufox"]);
}
function clearProfile(dataDir, user, profile) {
  const directory = import_browser_profile.default.resolveBrowserProfile(join8(dataDir, "users", safeId(user), "card-pulls", ...profile));
  import_browser_profile.default.assertDirectories(directory);
  const stores = ["storage", "sessionstore-backups", "sessionstore.jsonlz4", "sessionstore.js", "sessionstore.bak"];
  for (const db of ["cookies.sqlite", "webappsstore.sqlite", "storage.sqlite"]) {
    for (const suffix of ["", "-wal", "-shm", "-journal"])
      stores.push(db + suffix);
  }
  for (const name of stores) {
    const path = join8(directory, name), entry = lstatSync(path, { throwIfNoEntry: false });
    if (entry)
      rmSync(path, { recursive: entry.isDirectory() && !entry.isSymbolicLink(), force: true });
  }
}

// helper/src/services/card-pulls/source-access.ts
import { randomBytes as randomBytes3 } from "crypto";
import { join as join10 } from "path";
import { mkdirSync as mkdirSync7 } from "fs";
var import_browser3 = __toESM(require_browser(), 1);

// helper/src/services/card-pulls/chub-gallery-access.ts
import { randomUUID as randomUUID8 } from "crypto";
var import_browser2 = __toESM(require_browser(), 1);
import { join as join9 } from "path";
import { mkdirSync as mkdirSync6 } from "fs";
var origin3 = "https://gateway.chub.ai";
function allowedChubGalleryRequest(value, method) {
  if (!["GET", "HEAD", "OPTIONS"].includes(method))
    return false;
  let u;
  try {
    u = new URL(value);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port)
    return false;
  return u.origin === "https://chub.ai" || u.origin === origin3;
}

class ChubGalleryAccess {
  directory;
  deps;
  opening = null;
  stopped = false;
  closing = Promise.resolve();
  active = 0;
  idle = null;
  constructor(directory, deps = {}) {
    this.directory = directory;
    this.deps = deps;
  }
  async start() {
    await this.closing;
    if (this.stopped)
      throw Error("Character Browser is shutting down.");
    import_browser2.default.browserChoice();
    const directory = join9(this.directory, "source-access", "chub-gallery-camoufox");
    mkdirSync6(directory, { recursive: true });
    const context = await (this.deps.launch ? this.deps.launch(directory, { headless: true, serviceWorkers: "block", acceptDownloads: false }) : import_browser2.default.launchJanitorBrowser(directory, "headless"));
    try {
      if (this.stopped)
        throw Error("Character Browser is shutting down.");
      if (this.deps.verify)
        await this.deps.verify(context);
      else if (!this.deps.launch)
        await import_browser2.default.verifyInterception(context);
      await context.route("**/*", (route) => {
        const r = route.request();
        return allowedChubGalleryRequest(r.url(), r.method()) ? route.continue() : route.abort();
      });
      const page = await context.newPage();
      const response = await page.goto("https://chub.ai/", { waitUntil: "domcontentloaded", timeout: 30000 });
      if (!response?.ok() || new URL(page.url()).origin !== "https://chub.ai")
        throw Error("Chub blocked the content browser. Open Chub.ai to check access, then retry.");
      if (this.stopped)
        throw Error("Character Browser is shutting down.");
      return { context, page };
    } catch (error) {
      await context.close().catch(() => {});
      throw error;
    }
  }
  async read(path, token) {
    if (this.stopped)
      throw Error("Character Browser is shutting down.");
    if (!/^gallery\/project\/[1-9][0-9]*\?limit=48&count=false$/.test(path))
      throw Error("Unsupported Chub gallery request.");
    return this.scheduledContent(path, token, "gallery");
  }
  async readLorebook(path, token) {
    const match = /^lorebooks\/([\w.-]{1,150}\/[\w.-]{1,250}|[1-9][0-9]{0,15})\?full=true$/.exec(path);
    if (!match || match[1].split("/").some((part) => part === "." || part === "..") || !match[1].includes("/") && !Number.isSafeInteger(Number(match[1])))
      throw Error("Unsupported Chub lorebook request.");
    return this.scheduledContent(path, token, "lorebook");
  }
  scheduledContent(path, token, kind) {
    return this.deps.network ? this.deps.network(() => this.readContent(path, token, kind)) : this.readContent(path, token, kind);
  }
  async readContent(path, token, kind) {
    assertReadActive();
    if (this.stopped)
      throw Error("Character Browser is shutting down.");
    if (this.idle) {
      clearTimeout(this.idle);
      this.idle = null;
    }
    this.active++;
    let session = null;
    try {
      if (!this.opening) {
        const task = this.start();
        this.opening = task;
        const retire = () => {
          if (this.opening === task)
            this.release();
        };
        task.then(({ context, page }) => {
          if (this.opening !== task)
            return;
          page.once?.("crash", retire);
          page.once?.("close", retire);
          context.once?.("close", retire);
        }, () => {
          if (this.opening === task)
            this.opening = null;
        });
      }
      session = this.opening;
      const { page } = await waitForRead(session, currentReadWork().signal);
      if (page.isClosed?.()) {
        if (this.opening === session)
          this.release();
        throw Error("The Chub browser page closed. Retry to reopen it.");
      }
      if (this.stopped)
        throw Error("Character Browser is shutting down.");
      assertReadActive();
      const signal = currentReadWork().signal, requestId = signal ? randomUUID8() : undefined;
      let abortTask;
      const abort = () => {
        abortTask = page.evaluate((id) => {
          const host = globalThis, requests = host.__cardPullsReads ??= new Map;
          const controller = requests.get(id);
          if (controller)
            controller.abort();
          else
            requests.set(id, null);
        }, requestId).catch(() => {});
      };
      signal?.addEventListener("abort", abort, { once: true });
      let result;
      try {
        signal?.throwIfAborted();
        result = await page.evaluate(async ({ url, token, requestId }) => {
          const controller = new AbortController, timer = setTimeout(() => controller.abort(), 15000);
          const host = globalThis, requests = host.__cardPullsReads ??= new Map;
          if (requestId) {
            if (requests.has(requestId) && requests.get(requestId) === null)
              controller.abort();
            requests.set(requestId, controller);
          }
          try {
            const headers = { Accept: "application/json" };
            if (token) {
              headers.samwise = token;
              headers["CH-API-KEY"] = token;
            }
            const r = await fetch(url, { method: "GET", headers, credentials: "omit", redirect: "error", signal: controller.signal });
            if (!r.ok) {
              await r.body?.cancel();
              return { status: r.status };
            }
            if (!(r.headers.get("content-type") || "").includes("application/json")) {
              await r.body?.cancel();
              return { error: "unreadable" };
            }
            const reader = r.body?.getReader();
            if (!reader)
              return { error: "unreadable" };
            const decoder = new TextDecoder;
            let text = "", bytes = 0;
            while (true) {
              const { done, value } = await reader.read();
              if (done)
                break;
              bytes += value.byteLength;
              if (bytes > 12 * 1024 * 1024) {
                await reader.cancel();
                return { error: "large" };
              }
              text += decoder.decode(value, { stream: true });
            }
            text += decoder.decode();
            return { status: r.status, data: JSON.parse(text) };
          } catch {
            return { error: "unavailable" };
          } finally {
            clearTimeout(timer);
            if (requestId)
              requests.delete(requestId);
          }
        }, { url: origin3 + "/api/" + path, token, requestId });
      } finally {
        signal?.removeEventListener("abort", abort);
        if (abortTask) {
          await abortTask;
          await page.evaluate((id) => globalThis.__cardPullsReads?.delete(id), requestId).catch(() => {});
        }
      }
      assertReadActive();
      if (this.stopped)
        throw Error("Character Browser is shutting down.");
      if (result.status === 401)
        throw Object.assign(Error((token ? "Sign in to Chub.ai again" : "Sign in to Chub.ai") + " in Character Browser settings to view this " + kind + "."), { status: 401 });
      if (result.status === 403)
        throw Object.assign(Error("Chub denied access to this " + kind + " (403). Check that it opens on Chub.ai, then retry."), { status: 403 });
      if (result.status === 429)
        throw Object.assign(Error("Chub is limiting " + kind + " requests. Wait a little before retrying."), { status: 429 });
      if (result.error === "large")
        throw Error("Chub returned a " + kind + " response that is too large.");
      if (!result.data)
        throw Error("Chub\u2019s " + kind + " could not be read" + (result.status ? " (" + result.status + ")" : "") + ". Try again shortly.");
      return result.data;
    } catch (error) {
      if (session && this.opening === session && /Target (?:page, context or browser has been closed|closed)|page crashed|browser has been closed/i.test(String(error?.message)))
        this.release();
      throw error;
    } finally {
      this.active--;
      if (!this.active && !this.stopped && this.opening) {
        this.idle = setTimeout(() => {
          this.idle = null;
          this.release();
        }, processingPolicy.browserIdleMs);
        this.idle.unref?.();
      }
    }
  }
  release() {
    const task = this.opening;
    this.opening = null;
    return this.closing = this.closing.then(async () => {
      const session = await task?.catch(() => null);
      await session?.context.close().catch(() => {});
    });
  }
  async close() {
    this.stopped = true;
    if (this.idle)
      clearTimeout(this.idle);
    this.idle = null;
    await this.release();
  }
}

// helper/src/services/card-pulls/source-access.ts
var origins2 = { saucepan: "https://saucepan.ai", datacat: "https://datacat.run", chub: "https://chub.ai" };
var names = { saucepan: "Saucepan", datacat: "Datacat" };
function allowedSourcePath(source, path, method = "GET") {
  if (!path.startsWith("/api/") || path.includes("\\"))
    return false;
  let u;
  try {
    u = new URL(path, origins2[source]);
  } catch {
    return false;
  }
  if (u.origin !== origins2[source])
    return false;
  const id = "[a-f0-9-]{36}";
  return source === "saucepan" ? method === "POST" && ["/api/v1/search", "/api/v1/companions/unlocked-portraits-batch"].includes(u.pathname) || method === "GET" && (u.pathname === "/api/v1/companions/following" || new RegExp("^/api/v2/companions/" + id + "(?:/lorebooks)?$", "i").test(u.pathname) || u.pathname === "/api/v1/companion/definition" || new RegExp("^/api/v2/lorebooks/" + id + "(?:/chapters(?:/[0-9]+)?)?$", "i").test(u.pathname)) : method === "GET" && (u.pathname === "/api/characters/recent-public" || u.pathname === "/api/tags/faceted" || new RegExp("^/api/characters/" + id + "(?:/download)?$", "i").test(u.pathname));
}
function allowVerificationRequest(source, value, method, navigationPath) {
  let u;
  try {
    u = new URL(value);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port)
    return false;
  const host = new URL(origins2[source]).hostname;
  const resources = ["challenges.cloudflare.com", "fonts.googleapis.com", "fonts.gstatic.com", "cdnjs.cloudflare.com", "cdn.jsdelivr.net"];
  if (u.hostname !== host && !u.hostname.endsWith("." + host) && !resources.includes(u.hostname) && !(source === "datacat" && u.hostname === "ella.janitorai.com"))
    return false;
  if (["GET", "HEAD", "OPTIONS"].includes(method))
    return true;
  if (u.hostname === "challenges.cloudflare.com")
    return true;
  if (source === "chub" && method === "POST" && u.pathname === "/authentication/login")
    return u.origin === "https://ro.chub.ai" || u.origin === "https://gateway.chub.ai";
  if (source === "chub" && u.origin === "https://gateway.chub.ai")
    return u.pathname.startsWith("/cdn-cgi/challenge-platform/");
  if (u.origin !== origins2[source])
    return false;
  if (u.pathname.startsWith("/cdn-cgi/challenge-platform/"))
    return true;
  if (method === "POST" && u.pathname === navigationPath && (source === "saucepan" ? navigationPath === "/sign-in" : navigationPath === "/login" || source === "datacat" && /^\/characters\/recent\/[a-f0-9-]{36}$/.test(navigationPath)))
    return true;
  if (source === "chub")
    return false;
  if (source === "saucepan")
    return method === "POST" && (u.pathname.startsWith("/api/v1/auth/") || u.pathname === "/api/v1/search");
  return method === "POST" && (u.pathname.startsWith("/api/auth/") || u.pathname === "/api/liberator/identify" || u.pathname === "/api/character-downloads/turnstile/verify");
}
function isGuestSession(auth) {
  return auth?.kind === "guest" || !auth?.kind && !!auth?.device && !Object.hasOwn(auth, "cookie");
}

class SourceAccess {
  directory;
  deps;
  browser = null;
  launching = null;
  stopped = false;
  guestPending = null;
  galleryBrowser = null;
  accountEpoch = new Map;
  constructor(directory, deps) {
    this.directory = directory;
    this.deps = deps;
  }
  launchAccountWindow(directory, remote) {
    if (!this.deps.launch)
      return import_browser3.default.launchJanitorBrowser(directory, remote && !remote.desktop ? "remote-login" : "visible");
    return this.deps.launch(directory, {
      headless: !!remote && !remote.desktop,
      serviceWorkers: "block",
      acceptDownloads: false,
      ...remote && !remote.desktop ? { viewport: { width: 440, height: 620 }, deviceScaleFactor: 2 } : { viewport: { width: 1100, height: 800 } }
    });
  }
  key(source) {
    return "card_pulls_" + source + "_session";
  }
  async credentials(source) {
    const value = await this.deps.get(this.key(source));
    return value ? JSON.parse(value) : null;
  }
  invalidateAccount(source) {
    this.accountEpoch.set(source, (this.accountEpoch.get(source) || 0) + 1);
  }
  async save(source, value, remote) {
    remote?.assertActive?.();
    await this.deps.put(this.key(source), JSON.stringify(value));
    this.invalidateAccount(source);
  }
  async currentAccount(source, auth, epoch) {
    const current = await this.credentials(source);
    return !this.stopped && epoch === (this.accountEpoch.get(source) || 0) && auth?.token === current?.token;
  }
  async assertAccount(source, auth, epoch) {
    if (!await this.currentAccount(source, auth, epoch))
      throw Error((source === "chub" ? "Chub" : names[source]) + " account changed. Reopen the content to try again.");
  }
  report(status) {
    this.deps.accountChanged?.(status);
    return status;
  }
  async probe(source, auth) {
    if (!auth?.token)
      return accountStatus(source, source === "datacat" ? "guest" : "signed_out");
    const url = source === "chub" ? "https://gateway.chub.ai/api/account?tokens=false" : source === "saucepan" ? origins2.saucepan + "/api/v1/users/me" : origins2.datacat + "/api/auth/verify";
    const headers = { Accept: "application/json" };
    if (source === "chub") {
      headers.samwise = auth.token;
      headers["CH-API-KEY"] = auth.token;
    } else if (source === "saucepan")
      headers.Authorization = "Bearer " + auth.token;
    else
      headers["Content-Type"] = "application/json";
    try {
      const r = await this.deps.fetch(url, { method: source === "datacat" ? "POST" : "GET", headers, ...source === "datacat" ? { body: JSON.stringify({ token: auth.token }) } : {}, allowedOrigins: [new URL(url).origin], timeoutMs: 1e4, maxBytes: 1e6 });
      const guest = source === "datacat" && isGuestSession(auth);
      const status = profileStatus(source, r.status, await r.json().catch(() => null), !guest);
      return guest && status.state === "signed_out" ? accountStatus(source, "guest") : status;
    } catch {
      return accountStatus(source, "error");
    }
  }
  async account(source) {
    const auth = await this.credentials(source), epoch = this.accountEpoch.get(source) || 0;
    const status = await this.probe(source, auth);
    await this.assertAccount(source, auth, epoch);
    return this.report(status);
  }
  async linkChub(value) {
    if (typeof value !== "string" || !value.length || value.length > 4096 || /[^!-~]/.test(value))
      throw Error("Enter the token from Chub\u2019s Tokens page.");
    const auth = { token: value, kind: "account" };
    const status = await this.probe("chub", auth);
    if (status.state !== "signed_in")
      throw Error(status.state === "expired" ? "Chub rejected this token. Copy a current token from Chub and try again." : "Chub could not confirm an account for this token. Check the token and try again.");
    if (this.stopped)
      throw Error("Lumiverse is shutting down.");
    await this.save("chub", auth);
    return this.report(status);
  }
  async chubJson(url) {
    if (this.stopped)
      throw Error("Lumiverse is shutting down.");
    const u = new URL(url);
    if (u.origin !== "https://api.chub.ai" || u.username || u.password)
      throw Error("Unsupported Chub request.");
    if (u.pathname.startsWith("/api/lorebooks/")) {
      if (u.hash)
        throw Error("Unsupported Chub lorebook request.");
      return this.chubBrowserJson(u.pathname.slice(5) + u.search, "lorebook");
    }
    const target = new URL(u.href);
    const followingPath = /^\/api\/(?:account$|timeline\/v1$|follows\/[^/]+$)/.test(target.pathname);
    if (followingPath || /^\/api\/(?:characters|lorebooks)\//.test(target.pathname))
      target.hostname = "gateway.chub.ai";
    const auth = await this.credentials("chub"), epoch = this.accountEpoch.get("chub") || 0, headers = { Accept: "application/json" };
    if (followingPath && !auth?.token)
      throw Error(followingSignIn("Chub.ai"));
    if (auth?.token) {
      headers.samwise = auth.token;
      headers["CH-API-KEY"] = auth.token;
    }
    const r = await this.deps.fetch(target.href, { headers, allowedOrigins: [target.origin], timeoutMs: 20000, maxBytes: 12 * 1024 * 1024 });
    await this.assertAccount("chub", auth, epoch);
    if (r.status === 401) {
      if (auth?.token === (await this.credentials("chub"))?.token) {
        this.report(accountStatus("chub", auth?.token ? "expired" : "signed_out"));
      }
      throw Error(auth?.token ? "Log in to Chub.ai again in Character Browser settings." : "Sign in to Chub.ai in Character Browser settings to access this content.");
    }
    if (r.status === 403 && u.pathname.startsWith("/api/characters/")) {
      throw Object.assign(Error("Chub denied access to this card\u2019s full details (403)."), { status: 403 });
    }
    if (!r.ok)
      throw Error("Chub is unavailable (" + r.status + "). Try again shortly.");
    const data = await r.json();
    await this.assertAccount("chub", auth, epoch);
    return data;
  }
  async chubGalleryJson(path) {
    return this.chubBrowserJson(path, "gallery");
  }
  async chubBrowserJson(path, kind) {
    if (this.stopped)
      throw Error("Lumiverse is shutting down.");
    const auth = await this.credentials("chub"), epoch = this.accountEpoch.get("chub") || 0;
    const browser = this.galleryBrowser ??= new ChubGalleryAccess(this.directory, this.deps);
    try {
      const data = await (kind === "lorebook" ? browser.readLorebook(path, auth?.token) : browser.read(path, auth?.token));
      await this.assertAccount("chub", auth, epoch);
      return data;
    } catch (error) {
      if (error?.status === 429)
        observeDownloadResponse(429);
      if (error?.status === 401 && await this.currentAccount("chub", auth, epoch))
        this.report(accountStatus("chub", auth?.token ? "expired" : "signed_out"));
      throw error;
    }
  }
  async closeChubGallery() {
    const browser = this.galleryBrowser;
    this.galleryBrowser = null;
    await browser?.close();
  }
  async login(source, progress, remote) {
    if (this.stopped)
      throw Error("Lumiverse is shutting down.");
    import_browser3.default.browserChoice();
    const directory = join10(this.directory, "source-access", source + "-camoufox");
    mkdirSync7(directory, { recursive: true });
    this.launching = this.launchAccountWindow(directory, remote);
    const context = await this.launching;
    this.browser = context;
    this.launching = null;
    const navigationPath = source === "saucepan" ? "/sign-in" : "/login";
    try {
      if (this.stopped)
        throw Error("Lumiverse is shutting down.");
      await context.route("**/*", (route) => {
        const r = route.request();
        return allowVerificationRequest(source, r.url(), r.method(), r.isNavigationRequest?.() && r.resourceType?.() === "document" ? navigationPath : undefined) ? route.continue() : route.abort();
      });
      if (this.deps.verify)
        await this.deps.verify(context);
      else if (!this.deps.launch)
        await import_browser3.default.verifyInterception(context);
      if (remote)
        await remote.attach(context);
      const page = context.pages()[0] || await context.newPage();
      progress("Log in to " + (source === "chub" ? "Chub.ai" : source === "datacat" ? "Datacat" : "Saucepan") + (remote && !remote.desktop ? " in the sign-in panel. Complete any human verification there." : " in the window on your Lumiverse PC. Complete any human verification there."));
      await page.goto(origins2[source] + navigationPath, { waitUntil: "domcontentloaded", timeout: 45000 });
      const deadline = Date.now() + 300000;
      let lastToken = "", lastCheck = 0;
      while (Date.now() < deadline && !this.stopped) {
        if (!context.pages().length)
          throw Error("The sign-in window was closed before sign-in finished.");
        const auth = await page.evaluate(({ source, origin }) => {
          if (location.origin !== origin)
            return null;
          const token = localStorage.getItem(source === "chub" ? "URQL_TOKEN" : source === "saucepan" ? "hallucination/auth_token" : "liberator_session_token");
          return token ? { token, ...source === "datacat" ? { device: localStorage.getItem("liberator_device_token") } : {} } : null;
        }, { source, origin: origins2[source] }).catch(() => null);
        if (auth?.token && (auth.token !== lastToken || Date.now() - lastCheck >= 1e4)) {
          lastToken = auth.token;
          lastCheck = Date.now();
          const lastStatus = await this.probe(source, auth);
          if (lastStatus.state === "signed_in") {
            remote?.confirming?.();
            if (this.stopped)
              throw Error("Lumiverse is shutting down.");
            if (source === "datacat") {
              const cookies = await context.cookies(origins2.datacat + "/api/");
              auth.cookie = cookies.map((c) => c.name + "=" + c.value).join("; ");
            }
            await this.save(source, { ...auth, kind: "account" }, remote);
            return this.report(lastStatus);
          }
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
      throw Error("Login was not confirmed. Complete sign-in in the source window and try again.");
    } finally {
      if (this.browser === context)
        this.browser = null;
      await context.close().catch(() => {});
    }
  }
  async guest(rejectedToken) {
    if (this.guestPending)
      return this.guestPending;
    this.guestPending = this.loadGuest(rejectedToken).finally(() => {
      this.guestPending = null;
    });
    return this.guestPending;
  }
  async loadGuest(rejectedToken) {
    let saved = await this.credentials("datacat");
    if (saved?.token && saved.token !== rejectedToken)
      return saved;
    const device = "anon_" + randomBytes3(16).toString("hex") + "_" + Date.now().toString(36);
    const r = await this.deps.fetch(origins2.datacat + "/api/liberator/identify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deviceToken: device }), allowedOrigins: [origins2.datacat], timeoutMs: 20000, maxBytes: 1e6 });
    const data = await r.json().catch(() => null);
    if (!r.ok || !data?.success || typeof data.sessionToken !== "string")
      throw Error("Datacat could not start its guest browsing session. Try again shortly.");
    const current = await this.credentials("datacat");
    if (current?.token && current.token !== saved?.token)
      return current;
    saved = { token: data.sessionToken, device, kind: "guest" };
    await this.save("datacat", saved);
    return saved;
  }
  async chubFavorite(value, desired) {
    const { id, liked } = favoriteRequest("chub", value, desired);
    if (this.stopped)
      throw Error("Character Browser is shutting down.");
    const auth = await this.credentials("chub"), epoch = this.accountEpoch.get("chub") || 0;
    if (!auth?.token) {
      const message = "Sign in to Chub.ai using its account status on Browse to like this card.";
      if (liked !== undefined)
        throw Error(message);
      return { available: false, liked: null, count: null, message };
    }
    const assertCurrent = async () => {
      if (this.stopped)
        throw Error("Character Browser is shutting down.");
      await this.assertAccount("chub", auth, epoch);
      if (this.stopped)
        throw Error("Character Browser is shutting down.");
    };
    const request = async (path, method = "GET") => {
      await assertCurrent();
      let response;
      try {
        response = await this.deps.fetch("https://gateway.chub.ai" + path, {
          method,
          redirect: "error",
          headers: { Accept: "application/json", samwise: auth.token, "CH-API-KEY": auth.token, "Cache-Control": "no-cache", ...method === "POST" ? { "Content-Type": "application/json" } : {} },
          ...method === "POST" ? { body: "{}" } : {},
          allowedOrigins: ["https://gateway.chub.ai"],
          timeoutMs: 1e4,
          maxBytes: 12 * 1024 * 1024
        });
      } catch {
        throw Error("Chub could not confirm this action. Check the like status before trying again.");
      }
      await assertCurrent();
      if (response.status === 401) {
        this.report(accountStatus("chub", "expired"));
        throw Error("Sign in to Chub.ai again using its account status on Browse.");
      }
      if (response.status === 403)
        throw Error("Chub did not allow this action (403). Check that your Chub account can access this card.");
      if (response.status === 429)
        throw Error("Chub is limiting requests. Wait before trying again.");
      if (!response.ok)
        throw Error("Chub could not confirm this action (" + response.status + "). Check the like status before trying again.");
      return response;
    };
    const read = async (projectId) => {
      const response = await request("/api/characters/" + id + "?full=true");
      const result = chubFavoriteDetails(await response.json().catch(() => null), id, projectId);
      await assertCurrent();
      return result;
    };
    const before = await read();
    if (liked === undefined || before.state.liked === liked)
      return before.state;
    const response = await request("/api/favorites/" + before.projectId, liked ? "POST" : "DELETE");
    const result = await response.json().catch(() => null);
    if (result?.success === false || result?.error || (Array.isArray(result?.errors) ? result.errors.length : result?.errors))
      throw Error("Chub did not accept the like change. Check its status before trying again.");
    const after = await read(before.projectId);
    if (after.state.liked !== liked)
      throw Error("Chub has not confirmed the like change. Check its status again.");
    return after.state;
  }
  async saucepanFavorite(value, desired) {
    const { id, liked } = favoriteRequest("saucepan", value, desired);
    if (this.stopped)
      throw Error("Character Browser is shutting down.");
    const auth = await this.credentials("saucepan"), epoch = this.accountEpoch.get("saucepan") || 0;
    if (!auth?.token) {
      const message = "Sign in to Saucepan using its account status on Browse to like this card.";
      if (liked !== undefined)
        throw Error(message);
      return { available: false, liked: null, count: null, message };
    }
    const request = async (path, method = "GET", body) => {
      if (this.stopped)
        throw Error("Character Browser is shutting down.");
      await this.assertAccount("saucepan", auth, epoch);
      const response = await this.deps.fetch(origins2.saucepan + path, {
        method,
        headers: { Accept: "application/json", Authorization: "Bearer " + auth.token, ...body ? { "Content-Type": "application/json" } : {} },
        ...body ? { body: JSON.stringify(body) } : {},
        allowedOrigins: [origins2.saucepan],
        timeoutMs: 1e4,
        maxBytes: 4 * 1024 * 1024
      });
      await this.assertAccount("saucepan", auth, epoch);
      if (response.status === 401) {
        this.report(accountStatus("saucepan", "expired"));
        throw Error("Sign in to Saucepan again using its account status on Browse.");
      }
      if (response.status === 403)
        throw Error("Saucepan did not allow this action. Check that your Saucepan account is verified and can access this card.");
      if (response.status === 429)
        throw Error("Saucepan is limiting requests. Wait before trying again.");
      if (!response.ok)
        throw Error("Saucepan could not confirm this action (" + response.status + "). Check the like status before trying again.");
      return response;
    };
    if (liked !== undefined) {
      const response = await request("/api/v1/companions/favorite", liked ? "POST" : "DELETE", { companion_id: id });
      const result = await response.json().catch(() => null);
      if (result?.success === false || result?.error)
        throw Error("Saucepan did not accept the like change. Check its status before trying again.");
    }
    const response = await request("/api/v2/companions/" + id);
    const state = saucepanFavoriteState(await response.json().catch(() => null), id);
    await this.assertAccount("saucepan", auth, epoch);
    if (liked !== undefined && state.liked !== liked)
      throw Error("Saucepan has not confirmed the like change. Check its status again.");
    return state;
  }
  async json(source, path, method = "GET", body, retried = false) {
    if (this.stopped)
      throw Error("Lumiverse is shutting down.");
    if (!allowedSourcePath(source, path, method))
      throw Error("Unsupported source request.");
    const auth = source === "datacat" ? await this.guest() : await this.credentials(source), epoch = this.accountEpoch.get(source) || 0, headers = { Accept: "application/json" };
    if (source === "saucepan" && new URL(path, origins2.saucepan).pathname === "/api/v1/companions/following" && !auth?.token)
      throw Error(followingSignIn("Saucepan"));
    if (source === "saucepan" && auth?.token)
      headers.Authorization = "Bearer " + auth.token;
    if (source === "datacat") {
      headers["X-Session-Token"] = auth.token;
      if (auth.device)
        headers["X-Device-Token"] = auth.device;
      if (auth.cookie)
        headers.Cookie = auth.cookie;
    }
    if (body)
      headers["Content-Type"] = "application/json";
    const r = await this.deps.fetch(origins2[source] + path, { method, headers, body: body ? JSON.stringify(body) : undefined, allowedOrigins: [origins2[source]], timeoutMs: 25000, maxBytes: 16 * 1024 * 1024 });
    const data = await r.json().catch(() => null);
    await this.assertAccount(source, auth, epoch);
    if (source === "datacat" && (data?.error === "CHARACTER_DOWNLOAD_TURNSTILE_REQUIRED" || String(data?.error || "").startsWith("TURNSTILE_")))
      throw Error("Datacat requires human verification. Open this card\u2019s Info popup, choose Verify downloads, then retry Extract.");
    const guestSession = source === "datacat" && isGuestSession(auth);
    if (source === "datacat" && r.status === 401 && !retried && guestSession) {
      await this.guest(auth.token);
      return this.json(source, path, method, body, true);
    }
    if (r.status === 401 && source === "saucepan" && !auth?.token && path === "/api/v1/companions/unlocked-portraits-batch")
      throw Error("Sign in to Saucepan in Character Browser settings to view additional portraits.");
    if (r.status === 401) {
      const hadAccount = !!auth?.token && !guestSession;
      if (auth?.token === (await this.credentials(source))?.token) {
        this.report(accountStatus(source, hadAccount ? "expired" : source === "datacat" ? "guest" : "signed_out"));
      }
      throw Error(hadAccount ? "Log in to " + names[source] + " again in Character Browser settings." : "Sign in to " + names[source] + " in Character Browser settings to access this content.");
    }
    if (r.status === 403 && source === "saucepan" && path === "/api/v1/search" && !auth?.token)
      throw Error("This Saucepan view could not be loaded as a guest. Log in to Saucepan in Character Browser settings, then retry browsing.");
    if (r.status === 403)
      throw Error(names[source] + " has restricted access to this card. Nothing was saved.");
    if (r.status === 429)
      throw Error(names[source] + " is limiting requests. Wait a little before trying again.");
    if (!r.ok || !data)
      throw Error(names[source] + " returned an unavailable or unreadable response (" + r.status + ").");
    return data;
  }
  async connect(source, reference, progress, remote) {
    if (this.stopped)
      throw Error("Lumiverse is shutting down.");
    import_browser3.default.browserChoice();
    const id = source === "datacat" ? uuid2(reference) : null;
    const auth = source === "datacat" ? await this.guest() : await this.credentials(source);
    const navigationPath = source === "saucepan" ? "/sign-in" : "/characters/recent/" + id;
    const directory = join10(this.directory, "source-access", source + "-camoufox");
    mkdirSync7(directory, { recursive: true });
    this.launching = this.launchAccountWindow(directory, remote);
    const context = await this.launching;
    this.browser = context;
    this.launching = null;
    try {
      if (this.stopped)
        throw Error("Lumiverse is shutting down.");
      await context.route("**/*", (route) => {
        const request = route.request(), document2 = request.isNavigationRequest?.() && request.resourceType?.() === "document";
        return allowVerificationRequest(source, request.url(), request.method(), document2 ? navigationPath : undefined) ? route.continue() : route.abort();
      });
      if (this.deps.verify)
        await this.deps.verify(context);
      else if (!this.deps.launch)
        await import_browser3.default.verifyInterception(context);
      if (source === "datacat")
        await context.addInitScript(({ token, device }) => {
          if (location.origin === "https://datacat.run") {
            if (!localStorage.getItem("liberator_session_token"))
              localStorage.setItem("liberator_session_token", token);
            if (device && !localStorage.getItem("liberator_device_token"))
              localStorage.setItem("liberator_device_token", device);
          }
        }, auth);
      if (remote)
        await remote.attach(context);
      const page = context.pages()[0] || await context.newPage();
      let verified = false, verificationError = "";
      page.on?.("console", (message) => {
        const text = message.text();
        if (!text.includes("[CharacterDownload] Turnstile widget error"))
          return;
        verificationError = "Datacat\u2019s human-verification widget could not complete. Close this window and retry Verify downloads; no card has been imported.";
        progress(verificationError);
      });
      if (source === "datacat")
        context.on("response", async (response) => {
          try {
            const u = new URL(response.url());
            if (u.origin !== origins2.datacat)
              return;
            if (u.pathname === "/api/character-downloads/turnstile/verify") {
              const data = await response.json();
              if (response.ok() && data?.success && data.verified !== false)
                verified = true;
              else {
                const code = typeof data?.error === "string" && /^[A-Z_0-9]{1,80}$/.test(data.error) ? " (" + data.error + ")" : "";
                verificationError = "Datacat did not accept the human verification" + code + ". Retry the check in its window, or close it and try again.";
                progress(verificationError);
              }
            }
            if (u.pathname === "/api/characters/" + id + "/download" && response.ok())
              verified = true;
          } catch {}
        });
      progress(remote ? "Complete sign-in or human verification in the sign-in panel." : source === "saucepan" ? "Sign in to Saucepan in the window on your Lumiverse PC." : "On your Lumiverse PC, use Datacat\u2019s Download JSON or PNG button for this card and complete its human verification. Then return here and retry Extract.");
      await page.goto(origins2[source] + navigationPath, { waitUntil: "domcontentloaded", timeout: 45000 });
      const deadline = Date.now() + 300000;
      while (Date.now() < deadline && !this.stopped) {
        if (!context.pages().length)
          throw Error(verificationError || "The source window was closed. Use the access button to try again.");
        if (source === "saucepan") {
          const token = await page.evaluate(() => location.origin === "https://saucepan.ai" ? localStorage.getItem("hallucination/auth_token") : null).catch(() => null);
          if (token) {
            const r = await this.deps.fetch(origins2.saucepan + "/api/v1/users/me", { headers: { Authorization: "Bearer " + token }, allowedOrigins: [origins2.saucepan], timeoutMs: 1e4, maxBytes: 1e6 });
            if (r.ok) {
              await this.save(source, { token }, remote);
              return { signedIn: true };
            }
          }
        } else if (verified) {
          const session = await page.evaluate(() => ({ token: localStorage.getItem("liberator_session_token"), device: localStorage.getItem("liberator_device_token") }));
          if (!session.token)
            throw Error("Datacat verification finished without a session. Please try again.");
          const cookies = await context.cookies(origins2.datacat + "/api/characters/" + id + "/download");
          const cookie = cookies.map((c) => c.name + "=" + c.value).join("; ");
          await this.save(source, { ...session, cookie, kind: session.token === auth.token ? auth.kind ?? (Object.hasOwn(auth, "cookie") ? "account" : "guest") : "account" }, remote);
          return { signedIn: true };
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
      throw Error(verificationError || "Source sign-in or verification was not completed. Nothing was imported.");
    } finally {
      if (this.browser === context)
        this.browser = null;
      await context.close().catch(() => {});
    }
  }
  async close() {
    this.stopped = true;
    await this.closeChubGallery();
    const context = this.browser || await this.launching?.catch(() => null);
    if (context)
      await context.close().catch(() => {});
    this.browser = null;
  }
}

// helper/src/services/card-pulls/datacat-api.ts
import { randomUUID as randomUUID9 } from "crypto";

// helper/src/services/card-pulls/datacat-tokens.ts
function validTokenCount(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

// helper/src/services/card-pulls/detail-cache.ts
function createDetailCache(load, now = Date.now, limits = { entries: 24, bytes: 4 * 1024 * 1024, ttl: 30000 }) {
  const saved = new Map;
  const pending = new Map;
  let bytes = 0;
  function drop(id) {
    const row = saved.get(id);
    if (row) {
      bytes -= row.size;
      saved.delete(id);
    }
  }
  return function detail(id, fresh = false) {
    if (fresh) {
      drop(id);
      pending.delete(id);
      return load(id);
    }
    const hit = saved.get(id);
    if (hit && now() - hit.at < limits.ttl) {
      saved.delete(id);
      saved.set(id, hit);
      return Promise.resolve(hit.value);
    }
    drop(id);
    const reading = pending.get(id);
    if (reading)
      return reading;
    const result = Promise.resolve().then(() => load(id)).then((value) => {
      const size = JSON.stringify(value).length * 2;
      if (pending.get(id) === result && size <= limits.bytes) {
        drop(id);
        saved.set(id, { value, at: now(), size });
        bytes += size;
        while (saved.size > limits.entries || bytes > limits.bytes)
          drop(saved.keys().next().value);
      }
      return value;
    }).finally(() => {
      if (pending.get(id) === result)
        pending.delete(id);
    });
    pending.set(id, result);
    return result;
  };
}

// helper/src/services/card-pulls/datacat.ts
function datacatImage(meta, size = "full") {
  const variants = meta.avatarVariantUrls || meta.avatar_variant_urls || {};
  const sizes = size === "thumb" ? [variants.thumb, variants.card] : size === "card" ? [variants.card, variants.thumb] : [variants.hero, variants.original];
  const candidates = [...sizes, meta.avatarDisplayUrl, meta.avatar_display_url, meta.avatarSelfArchiveUrl, meta.avatar_self_archive_url, meta.avatar];
  for (const raw of candidates) {
    if (typeof raw !== "string" || !raw)
      continue;
    const url = raw.startsWith("/") && !raw.startsWith("//") ? "https://datacat.run" + raw : raw.startsWith("https://") ? raw : /^[a-zA-Z0-9_.-]+$/.test(raw) ? "https://ella.janitorai.com/bot-avatars/" + encodeURIComponent(raw) : "";
    const safe = publicImage(url, ["datacat.run", "media.datacat.run", "ella.janitorai.com", "saucepan.ai", "cdn.saucepan.ai"]);
    if (safe)
      return safe;
  }
  return null;
}
function datacatRequest(input = {}) {
  const feed = input.feed ?? "newest", { search } = characterSearch(input.search, "datacat"), page = input.page ?? 1;
  if (!["trending", "popular", "newest"].includes(feed) || !Number.isSafeInteger(page) || page < 1 || page > 500 || search.length > 150)
    throw Error("Invalid Datacat browsing options.");
  const nsfw = input.nsfw === true, tags = validateTagFilters(input.tags, "datacat");
  const { minTotalTokens = 0 } = input;
  if (!validTokenCount(minTotalTokens))
    throw Error("Choose a non-negative whole number for minimum tokens.");
  const params = new URLSearchParams({ limit: "24", offset: String((page - 1) * 24), skipCount: "1", minTotalTokens: String(minTotalTokens), downloadableOnly: "1", sort: feed === "popular" ? "chat_count" : feed === "trending" ? "score" : "fresh", search });
  const ids = [...new Set([...nsfw ? [] : ["1"], ...tags.map((t) => t.value)])];
  if (ids.length)
    params.set("tagIds", ids.join(","));
  const path = "/api/characters/recent-public?" + params;
  return { source: "datacat", feed, search, page, nsfw, tags, minTotalTokens, period: "24h", path, url: "https://datacat.run" + path };
}
function datacatBlocked(c) {
  return c?.downloads_disabled === true || c?.downloadsDisabled === true || c?.deleted_by_creator_policy === true || c?.deletedByCreatorPolicy === true || c?.characterUnavailable === true || String(c?.download_access_policy || c?.downloadAccessPolicy || c?.creatorDownloadAccessPolicy || "").toUpperCase() === "DISABLE_JSON_PNG" || ["dormant", "deleted"].includes(String(c?.creator_lifecycle_status || c?.creatorLifecycleStatus || "").toLowerCase());
}
function datacatCoverKeys(meta, url) {
  const variants = meta.avatarVariantUrls || meta.avatar_variant_urls || {};
  const urls = [datacatImage(meta), meta.avatar, meta.avatarDisplayUrl, meta.avatar_display_url, meta.avatarSelfArchiveUrl, meta.avatar_self_archive_url, ...Object.values(variants)];
  return [...new Set(urls.map((value) => imageKey(value, url)).filter(Boolean))];
}
function datacatGreetings(meta) {
  const alternates = meta.alternate_greetings ?? meta.alternateGreetings;
  const texts = [meta.first_message ?? meta.firstMessage, ...Array.isArray(alternates) ? alternates : []];
  return pageGreetingInfo(texts.filter((g) => typeof g === "string").map((text) => ({ text })));
}
function visibleDatacatGallery(meta, cover, coverKeys, includeNsfw) {
  return datacatGallery(meta, cover).filter((image) => (includeNsfw || !image.nsfw) && (image.url === cover || !image.isCover && !coverKeys.includes(imageKey(image.url))));
}
function datacatListedMedia(meta, url, includeNsfw) {
  const cover = datacatImage(meta);
  const coverKeys = datacatCoverKeys(meta, url);
  const gallery = visibleDatacatGallery(meta, cover, coverKeys, includeNsfw);
  const page = datacatPageArtwork(meta.rawDescription || meta.raw_description || meta.description, url, coverKeys);
  return page | (extraGallery(gallery, cover) ? 1 /* Gallery */ : 0 /* None */);
}
function createDatacatSource(read, linkedTransfer, lorebookTransfer) {
  const cachedDetail = createDetailCache(async (id) => {
    const d = await read.json("/api/characters/" + id);
    if (!d?.success || !d.character || !text2(d.character.name))
      throw Error("Datacat did not return this card.");
    return { id, meta: d.character };
  });
  const detail = (value, fresh = false) => cachedDetail(uuid2(value), fresh);
  return {
    async lorebookPage(value, bookValue) {
      const id = uuid2(value);
      datacatBookId(bookValue);
      const meta = (await detail(id, true)).meta;
      if (datacatBlocked(meta))
        throw Error("The creator has disabled downloads for this card.");
      const result = lorebookTransfer ? await lorebookTransfer(id) : linkedTransfer ? await linkedTransfer(id) : await read.json("/api/characters/" + id + "/download");
      if (!result || result.success === false || !result.data)
        throw Error("Datacat did not provide a downloadable card.");
      return datacatLorebookDetail(id, result.data);
    },
    async lorebooks(value) {
      return datacatLorebookPresence((await detail(value, true)).meta);
    },
    async tags(value) {
      const id = uuid2(value), d = await read.json("/api/characters/" + id + "?summary=1");
      if (!d?.success || !d.character || !Array.isArray(d.character.tags) && !Array.isArray(d.character.custom_tags) && !Array.isArray(d.character.customTags))
        throw Error("Tags are unavailable for this card.");
      return { id, tags: catalogTags(d.character.tags, d.character.custom_tags, d.character.customTags), tagsKnown: true };
    },
    async media(value, includeNsfw) {
      const { id, meta } = await detail(value);
      if (datacatBlocked(meta) || meta.is_public === false || meta.isPublic === false || !includeNsfw && contentRating(meta.isNsfw ?? meta.is_nsfw, meta.is_image_nsfw) !== false)
        return 0 /* None */;
      const url = "https://datacat.run/characters/recent/" + id;
      const chat = infoMedia({ url, ...datacatGreetings(meta), mediaCoverKeys: datacatCoverKeys(meta, url) });
      return datacatListedMedia(meta, url, includeNsfw) | chat & 2 /* Chat */;
    },
    async browse(input) {
      const o = datacatRequest(input), d = await read.json(o.path);
      if (!d?.success || !Array.isArray(d.characters))
        throw Error("Datacat returned an unexpected catalog response.");
      const cards = d.characters.slice(0, 24).flatMap((c) => {
        try {
          if (datacatBlocked(c))
            return [];
          const id = uuid2(c.characterId || c.character_id), url = "https://datacat.run/characters/recent/" + id;
          const mediaBadge = datacatListedMedia(c, url, o.nsfw);
          return [{
            id,
            path: id,
            url,
            hasGallery: !!(mediaBadge & 1 /* Gallery */),
            mediaBadge,
            name: text2(c.name),
            creatorProfileUrl: creatorProfile("datacat", c),
            creator: text2(c.creatorName || c.creator_name),
            description: text2(c.description || c.rawDescription).replace(/<[^>]*>/g, " ").slice(0, 900),
            avatar: datacatImage(c, "card"),
            thumbnail: datacatImage(c, "thumb"),
            tags: catalogTags(c.tags, c.custom_tags, c.customTags),
            tagsKnown: Array.isArray(c.tags) || Array.isArray(c.custom_tags) || Array.isArray(c.customTags),
            nsfw: contentRating(c.isNsfw ?? c.is_nsfw, c.is_image_nsfw),
            hasLorebook: datacatLorebookPresence(c)
          }];
        } catch {
          return [];
        }
      });
      return { ...o, cards, hasMore: o.page < 500 && (d.rawCount ?? d.characters.length) > 0 && (typeof d.hasMore === "boolean" ? d.hasMore : Number.isFinite(d.totalCount) && d.totalCount >= 0 ? d.totalCount > o.page * 24 : d.characters.length >= 24) };
    },
    async info(value, includeNsfw = false, fresh = false) {
      const { id, meta } = await detail(value, fresh), url = "https://datacat.run/characters/recent/" + id;
      const avatar = datacatImage(meta), mediaCoverKeys = datacatCoverKeys(meta, url);
      return { ...datacatAttachedBooks(meta, datacatBlocked(meta)), source: "datacat", gallery: visibleDatacatGallery(meta, avatar, mediaCoverKeys, includeNsfw), mediaCoverKeys, url, name: meta.name, creatorProfileUrl: creatorProfile("datacat", meta), creator: text2(meta.creator_name || meta.creatorName), avatar, descriptionHtml: pageHtml(meta.description), tags: pageTags(meta.tags, meta.custom_tags, meta.customTags), ...datacatGreetings(meta), stats: pageStats({ Chats: meta.stats?.chat, Messages: meta.stats?.message, Favorites: meta.stats?.favoritesCount?.favoritesCount }), definitionPublic: !datacatBlocked(meta), notice: datacatBlocked(meta) ? "Downloads are disabled or unavailable for this card." : "" };
    },
    async extract(value) {
      const id = uuid2(value);
      const linked = await linkedTransfer?.(id);
      const meta = linked ? linked.meta : (await detail(id, true)).meta;
      if (datacatBlocked(meta))
        throw Error("This creator has disabled Datacat downloads or made the card unavailable. Nothing was saved.");
      const download = linked ? { data: linked.data } : await read.json("/api/characters/" + id + "/download");
      if (download?.success === false || !download?.data)
        throw Error("Datacat did not provide a downloadable card. Nothing was saved.");
      const d = download.data, notes = [];
      const data = { ...d, name: d.name || meta.chat_name || meta.name, creator: text2(meta.creator_name) || text2(meta.creator?.name) || text2(d.creator), extensions: { ...d.extensions || {}, datacat: { ...d.extensions?.datacat, id, sourceKind: meta.primary_content_source_kind || d.extensions?.datacat?.sourceKind } } };
      if (!data.description && text2(data.personality)) {
        data.description = data.personality;
        data.personality = "";
      }
      const books = embeddedBook(d.character_book, data.name);
      if (!books.length && Array.isArray(meta.scripts) && meta.scripts.length)
        notes.push("Datacat\u2019s download did not include the source\u2019s scripts or attached lore. These are not run or recreated by Character Browser.");
      const cover = datacatImage(meta), card = directCard("datacat", id, "https://datacat.run/characters/recent/" + id, data, books, notes);
      card.siteTitle = text2(meta.name).trim();
      card.mediaCoverKeys = datacatCoverKeys(meta, card.sourceUrl);
      card.mediaCoverUrl = cover;
      if (linked) {
        if (!linked.portrait)
          card.notices.push("Datacat did not supply a portrait with this transfer.");
        return finishCard(card, linked.portrait, async (value) => value);
      }
      return finishCard(card, cover, read.avatar);
    }
  };
}

// helper/src/services/card-pulls/datacat-flow.ts
function publicFlow(flow) {
  return { id: flow.id, flow: flow.flow, url: flow.url, expires: flow.expires, interval: flow.interval };
}

// helper/src/services/card-pulls/datacat-api.ts
var datacatClientKey = "card_pulls_datacat_api_v1";
var origin4 = "https://datacat.run";
function failure(message, code, status = 0, retryAfterMs = 0) {
  return Object.assign(Error(message), { code, status, retryable: status === 429 || status >= 500 || code === "DATACAT_NETWORK", retryAfterMs });
}
function expiry(value) {
  const n = Date.parse(String(value || ""));
  return Number.isFinite(n) ? n : 0;
}
function delay(header, now) {
  if (!header)
    return 0;
  const n = Number(header);
  return Number.isFinite(n) && n >= 0 ? n * 1000 : Math.max(0, expiry(header) - now);
}
function sourceQuery(sourceKind) {
  return sourceKind ? "?" + new URLSearchParams({ sourceKind }) : "";
}

class DatacatClient {
  io;
  now;
  tail = Promise.resolve();
  sources = new Map;
  constructor(io, now = Date.now) {
    this.io = io;
    this.now = now;
  }
  run(work) {
    const task = this.tail.then(work);
    this.tail = task.catch(() => {});
    return task;
  }
  async load() {
    const raw = await this.io.get(datacatClientKey);
    if (!raw)
      return null;
    const s = JSON.parse(raw);
    if (!s || typeof s.clientId !== "string" || typeof s.installationId !== "string")
      throw Error("Datacat settings are invalid.");
    return s;
  }
  save(s) {
    return this.io.put(datacatClientKey, JSON.stringify(s));
  }
  async required() {
    const s = await this.load();
    if (!s)
      throw failure("Add the client ID approved for Character Browser in Datacat settings.", "DATACAT_NOT_CONFIGURED");
    return s;
  }
  token(s) {
    return s.token && (!s.tokenExpiresAt || s.tokenExpiresAt > this.now()) ? s.token : undefined;
  }
  view(s) {
    return { configured: !!s, linked: !!s && !!this.token(s), hosted: !!s, independent: true, accountState: s?.accountState || "unlinked", verificationExpiresAt: s?.lease && (s.leaseExpiresAt || 0) > this.now() ? new Date(s.leaseExpiresAt).toISOString() : null, ...s?.pending && s.pending.expires > this.now() ? { pending: publicFlow(s.pending) } : {} };
  }
  settings() {
    return this.run(async () => this.view(await this.load()));
  }
  async request(s, path, body, method = body ? "POST" : "GET", optionalMedia = false) {
    if (!/^\/(?:capabilities|characters(?:\/[a-f0-9-]{36}(?:\/(?:card|avatar))?)?|fresh|tags|account(?:\/status)?|account-links(?:\/[a-f0-9-]{36}\/token)?|verifications(?:\/[a-f0-9-]{36}(?:\/token)?)?)(?:\?[^#\\\s]*)?$/i.test(path))
      throw Error("Unsupported Datacat API request.");
    if (s.retryAt && s.retryAt > this.now())
      throw failure("Datacat requested a waiting period. Try again shortly.", "DATACAT_RATE_LIMIT", 429, s.retryAt - this.now());
    const headers = { Accept: /\/avatar(?:\?|$)/.test(path) ? "image/*" : "application/json", "X-Datacat-Client-Id": s.clientId, "X-Datacat-Installation-Id": s.installationId, "X-Datacat-Client": "Character Browser/independent-1" };
    const token = this.token(s);
    if (token)
      headers.Authorization = "Bearer " + token;
    const transfer = /\/(card|avatar)(?:\?|$)/.test(path);
    if (transfer && s.lease && (s.leaseExpiresAt || 0) > this.now())
      headers["X-Datacat-Verification-Lease"] = s.lease;
    if (body)
      headers["Content-Type"] = "application/json";
    let response;
    try {
      response = await (optionalMedia && this.io.optionalMediaFetch ? this.io.optionalMediaFetch.bind(this.io) : this.io.fetch.bind(this.io))(origin4 + "/api/client/v1" + path, { method, headers, body: body ? JSON.stringify(body) : undefined, allowedOrigins: [origin4], timeoutMs: 25000, maxBytes: transfer ? 20 * 1024 * 1024 : 4 * 1024 * 1024 });
    } catch (error) {
      if (error?.code || error?.status || error?.retryable)
        throw error;
      throw failure("Datacat connection interrupted. Try again shortly.", "DATACAT_NETWORK");
    }
    if (response.status === 429 || response.status >= 500) {
      const wait = delay(response.headers.get("Retry-After"), this.now()) || (response.status === 429 ? 3000 : 0);
      if (wait) {
        s.retryAt = this.now() + wait;
        const saved = await this.load();
        if (saved?.clientId === s.clientId && saved.installationId === s.installationId)
          await this.save(s);
      }
      await response.body?.cancel();
      throw failure("Datacat is temporarily unavailable or limiting requests. Try again shortly.", "DATACAT_RATE_LIMIT", response.status, wait);
    }
    return response;
  }
  async json(response) {
    const data = await response.json().catch(() => null);
    if (response.ok && data && typeof data === "object" && !Array.isArray(data) && data.success !== false)
      return data;
    const code = typeof data?.error === "string" ? data.error : "";
    if (response.status === 409 && ["LINK_PENDING", "VERIFICATION_PENDING"].includes(code))
      return { pending: true };
    if (data?.verificationRequired === true || data?.securityCheckRequired === true || code === "CLIENT_VERIFICATION_REQUIRED")
      throw failure("Datacat requires a security check before this card can be extracted.", "DATACAT_VERIFICATION_REQUIRED", response.status);
    if (response.status === 401)
      throw failure("Datacat access expired. Link your account again.", "DATACAT_AUTH_REQUIRED", 401);
    if (response.status === 403)
      throw failure("Datacat has not approved this client or the required permission (403).", "DATACAT_SCOPE_REQUIRED", 403);
    throw failure("Datacat declined the request (HTTP " + response.status + ").", "DATACAT_REQUEST_FAILED", response.status);
  }
  account(data) {
    if (data.accountState === "logged_in" && data.account)
      return accountStatus("datacat", "signed_in", data.account.username || data.account.displayName);
    return accountStatus("datacat", ["linked_anonymous", "unlinked"].includes(data.accountState) ? "guest" : "expired");
  }
  status() {
    return this.run(async () => {
      const s = await this.load();
      if (!s)
        return accountStatus("datacat", "guest");
      if (s.token && !this.token(s))
        return accountStatus("datacat", "expired");
      const response = await this.request(s, "/account/status");
      if (response.status === 401) {
        s.tokenExpiresAt = this.now() - 1;
        await this.save(s);
        return accountStatus("datacat", "expired");
      }
      return this.account(await this.json(response));
    });
  }
  read(path) {
    return this.run(async () => {
      if (!/^\/(characters(?:\/[a-f0-9-]{36})?|tags|fresh|capabilities)(?:\?|$)/i.test(path))
        throw Error("Unsupported Datacat discovery request.");
      return this.json(await this.request(await this.required(), path));
    });
  }
  remember(c) {
    if (typeof c?.id !== "string" || typeof c.sourceKind !== "string")
      return;
    const previous = this.sources.get(c.id);
    this.sources.set(c.id, previous !== undefined && previous !== c.sourceKind ? "" : c.sourceKind);
    while (this.sources.size > 2000)
      this.sources.delete(this.sources.keys().next().value);
  }
  source(id) {
    const source = this.sources.get(id);
    if (source === "")
      throw Error("Datacat returned this ID for multiple sources. Select the card on the original site.");
    return source;
  }
  profile(idValue) {
    const id = uuid2(idValue);
    return this.read("/characters/" + id + sourceQuery(this.source(id)));
  }
  action(action, input = {}) {
    return this.run(async () => {
      if (action === "settings")
        return this.view(await this.load());
      if (action === "configure") {
        const clientId = typeof input.clientId === "string" ? input.clientId.trim() : "";
        if (!/^[a-z0-9._-]{1,160}$/i.test(clientId) || clientId.toLowerCase() === "datacat_lumiverse")
          throw Error("Enter the client ID Datacat approved for Character Browser.");
        const previous = await this.load();
        if (previous?.clientId === clientId)
          return this.view(previous);
        if (previous && (this.token(previous) || previous.pending && previous.pending.expires > this.now()))
          throw Error("Disconnect the account and cancel any pending request before changing the client ID.");
        const s = { clientId, installationId: randomUUID9() };
        const result = await this.json(await this.request(s, "/characters?limit=1"));
        if (!Array.isArray(result.characters))
          throw Error("Datacat did not confirm catalogue access.");
        await this.save(s);
        this.sources.clear();
        return this.view(s);
      }
      const s = await this.required();
      if (action === "disconnect") {
        if (this.token(s)) {
          const r = await this.request(s, "/account", undefined, "DELETE");
          if (!r.ok && r.status !== 401)
            await this.json(r);
        }
        const cleared = { clientId: s.clientId, installationId: s.installationId };
        await this.save(cleared);
        this.sources.clear();
        return { ...this.view(cleared), account: accountStatus("datacat", "guest") };
      }
      if (action === "cancel") {
        if (s.pending && s.pending.id !== input.id)
          throw Error("This Datacat request was replaced.");
        delete s.pending;
        delete s.completed;
        await this.save(s);
        return { cancelled: true };
      }
      if (action === "account" || action === "guest" || action === "verification") {
        if (s.pending && s.pending.expires > this.now())
          return publicFlow(s.pending);
        const verification = action === "verification";
        const data = await this.json(await this.request(s, verification ? "/verifications" : "/account-links", { installationId: s.installationId, clientName: "Character Browser", clientVersion: "independent-1", ...verification ? { action: "character_transfer" } : {} }));
        let url;
        try {
          url = new URL(verification ? data.verificationUriComplete : data.authorizationUriComplete);
        } catch {
          throw Error("Datacat returned an invalid approval address.");
        }
        if (url.origin !== origin4 || url.username || url.password || url.pathname !== (verification ? "/client-verify" : "/client-link"))
          throw Error("Datacat returned an invalid approval address.");
        if (!verification) {
          for (const key of ["login", "anonymous", "switch"])
            url.searchParams.delete(key);
          url.searchParams.set(action === "guest" ? "anonymous" : "login", "1");
          if (s.token)
            url.searchParams.set("switch", "1");
        }
        if (typeof data.deviceCode !== "string" || !data.deviceCode)
          throw Error("Datacat did not issue a device code.");
        const seconds = Number(data.interval ?? 3), duration = Number(data.expiresIn ?? 600);
        if (!Number.isFinite(seconds) || seconds < 1 || seconds > 600 || !Number.isFinite(duration) || duration <= 0 || duration > 3600)
          throw Error("Datacat returned invalid authorization timing.");
        s.pending = { id: uuid2(verification ? data.verificationId : data.linkId), flow: action, url: url.href, device: data.deviceCode, interval: seconds * 1000, expires: this.now() + duration * 1000, next: this.now() + seconds * 1000 };
        delete s.completed;
        await this.save(s);
        return publicFlow(s.pending);
      }
      if (action !== "poll")
        throw Error("Unsupported Datacat action.");
      if (s.completed?.id === input.id && s.completed.expires > this.now())
        return s.completed.result;
      const flow = s.pending;
      if (!flow || flow.id !== input.id || flow.expires <= this.now())
        throw Error("This Datacat request expired or was replaced. Start again.");
      const wait = Math.max(flow.next, s.retryAt || 0) - this.now();
      if (wait > 0)
        return { pending: true, interval: wait };
      flow.next = this.now() + flow.interval;
      await this.save(s);
      try {
        const account = flow.flow !== "verification";
        const data = await this.json(await this.request(s, (account ? "/account-links/" : "/verifications/") + flow.id + "/token", { deviceCode: flow.device, installationId: s.installationId }));
        if (data.pending)
          return { pending: true, interval: flow.interval };
        let result;
        if (account) {
          if (typeof data.accessToken !== "string" || !data.accessToken || !["logged_in", "linked_anonymous"].includes(data.accountState) || flow.flow === "account" && data.accountState !== "logged_in" || data.accountState === "logged_in" && !data.account)
            throw Error("Datacat did not confirm the requested signed-in account.");
          if (data.expiresAt !== undefined && expiry(data.expiresAt) <= this.now())
            throw Error("Datacat returned an expired account token.");
          s.token = data.accessToken;
          s.tokenExpiresAt = expiry(data.expiresAt) || undefined;
          s.accountState = data.accountState;
          delete s.lease;
          delete s.leaseExpiresAt;
          this.sources.clear();
          result = { account: this.account(data) };
        } else {
          if (typeof data.leaseToken !== "string" || !data.leaseToken || expiry(data.expiresAt) <= this.now())
            throw Error("Datacat did not issue a valid verification lease.");
          s.lease = data.leaseToken;
          s.leaseExpiresAt = expiry(data.expiresAt);
          result = { verified: true, verificationExpiresAt: new Date(s.leaseExpiresAt).toISOString() };
        }
        delete s.pending;
        s.completed = { id: flow.id, expires: this.now() + 600000, result };
        await this.save(s);
        return result;
      } catch (error) {
        if (!error?.retryable) {
          delete s.pending;
          await this.save(s);
        }
        throw error;
      }
    });
  }
  transfer(idValue, options = {}) {
    return this.run(async () => {
      const s = await this.required(), id = uuid2(idValue), profile = await this.json(await this.request(s, "/characters/" + id + sourceQuery(this.source(id))));
      const meta = profile.character;
      if (meta?.id !== id)
        throw Error("Datacat did not return the requested character.");
      if (datacatBlocked(meta))
        throw Error("The creator has disabled downloads for this card.");
      const path = (kind) => {
        const p = meta.clientPaths?.[kind];
        if (typeof p !== "string")
          return null;
        if (p.split("?")[0] !== "/characters/" + id + "/" + kind || /[\\#\s]/.test(p))
          throw Error("Datacat returned an invalid transfer path.");
        return p;
      };
      const cardPath = path("card");
      if (!cardPath)
        throw Error("Datacat has not made this card available for transfer.");
      const exported = await this.json(await this.request(s, cardPath));
      if (exported.spec !== "chara_card_v2" || !exported.data || typeof exported.data.name !== "string")
        throw Error("Datacat returned an unsupported character card.");
      let portrait = null;
      const avatarPath = options.portrait === false ? null : path("avatar");
      if (avatarPath && meta.image?.status !== "unavailable") {
        const response = await this.request(s, avatarPath, undefined, "GET", true);
        if (!response.ok) {
          if (![401, 403, 404].includes(response.status))
            await this.json(response);
          await response.body?.cancel();
        }
        const mime = (response.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
        if (response.ok) {
          if (!/^image\/(png|jpeg|gif|webp|avif)$/.test(mime))
            throw Error("Datacat returned an invalid portrait.");
          portrait = "data:" + mime + ";base64," + Buffer.from(await response.arrayBuffer()).toString("base64");
        }
      }
      return { data: exported.data, meta, portrait };
    });
  }
}

// helper/src/services/card-pulls/datacat-api-source.ts
function datacatApiCharacter(c) {
  return {
    ...c,
    characterId: c.id,
    creatorName: c.creator?.name,
    creator_name: c.creator?.name,
    creator_id: c.creator?.ref || c.creator?.id,
    creator_ref: c.creator?.ref,
    chat_name: c.chatName,
    creatorProfileUrl: c.creator?.id && c.creator?.sourceKind === "janitor" ? "https://datacat.run/creators/janitor/" + c.creator.id : undefined,
    primary_content_source_kind: c.sourceKind,
    isNsfw: c.nsfw,
    avatarDisplayUrl: c.image?.url || c.avatarUrl,
    stats: { ...c.stats, chat: c.stats?.chats, message: c.stats?.messages }
  };
}
function createDatacatApiSource(client, avatar) {
  let capabilities;
  const limits = () => capabilities ??= client.read("/capabilities").catch((error) => {
    capabilities = undefined;
    throw error;
  });
  const source = createDatacatSource({ avatar, json: async (path) => {
    const url = new URL(path, "https://datacat.run");
    if (url.pathname === "/api/characters/recent-public") {
      const caps = await limits(), params = new URLSearchParams;
      const pageSize = Math.max(1, Math.min(24, Number(caps.paging?.maxPageSize) || 24));
      for (const key of ["search", "tagIds", "sort"]) {
        const value = url.searchParams.get(key);
        if (value)
          params.set(key, key === "search" ? value.slice(0, 120) : value);
      }
      params.set("limit", String(pageSize));
      params.set("offset", String(Number(url.searchParams.get("offset") || 0) / 24 * pageSize));
      const result = await client.read("/characters?" + params);
      if (!Array.isArray(result.characters) || typeof result.paging?.hasMore !== "boolean")
        throw Error("Datacat returned an unexpected catalog response.");
      const minimum = Number(url.searchParams.get("minTotalTokens") || 0);
      const characters = result.characters.flatMap((c) => {
        client.remember(c);
        if (minimum > 0 && (!Number.isFinite(c.totalTokens) || c.totalTokens < minimum))
          return [];
        return [datacatApiCharacter(c)];
      });
      return { success: true, characters, rawCount: result.characters.length, hasMore: result.paging.hasMore };
    }
    const match = /^\/api\/characters\/([a-f0-9-]{36})$/i.exec(url.pathname);
    if (!match)
      throw Error("Unsupported Datacat preview request.");
    const result = await client.profile(match[1]);
    if (!result.character || result.character.id !== match[1])
      throw Error("Datacat did not return this card.");
    client.remember(result.character);
    return { ...result, character: datacatApiCharacter(result.character) };
  } }, async (id) => {
    const result = await client.transfer(id);
    return { ...result, meta: datacatApiCharacter(result.meta) };
  }, (id) => client.transfer(id, { portrait: false }));
  return source;
}

// helper/src/services/card-pulls/saucepan-lorebook-preview.ts
var record3 = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var count = (v) => Number.isSafeInteger(v) && v >= 0 ? v : undefined;
function createSaucepanLorebookPreview(read, decode) {
  async function list(value) {
    const id = uuid2(value), data = await read.json("/api/v2/companions/" + id + "/lorebooks");
    if (!record3(data) || !Array.isArray(data.lorebooks))
      throw Error("Saucepan did not return the attached lorebook list.");
    const seen = new Set, lorebooks = data.lorebooks.map((book) => {
      if (!record3(book))
        throw Error("Saucepan returned an unreadable lorebook listing.");
      const bookId = uuid2(book.id);
      if (seen.has(bookId))
        return null;
      seen.add(bookId);
      return { id: bookId, title: text2(book.name).trim() || "Untitled lorebook", description: text2(book.short_description), kind: "lorebook", attachmentType: "linked", canOpen: true, visibility: book.access_level === "public" ? "public" : book.access_level === "private" ? "private" : "unknown" };
    }).filter(Boolean);
    if (lorebooks.length > 256)
      throw Error("This companion has too many lorebooks to preview.");
    const reported = count(data.lorebook_count), missing = reported === undefined ? 0 : Math.max(0, reported - lorebooks.length);
    return { lorebooks, notice: missing ? `Saucepan reports ${missing} additional attached lorebook${missing === 1 ? "" : "s"} but has not made their details available to your account.` : "" };
  }
  async function page(cardValue, bookValue) {
    const cardId = uuid2(cardValue), id = uuid2(bookValue), listing = await list(cardId), ref = listing.lorebooks.find((b) => b.id === id);
    if (!ref)
      throw Error("This lorebook is no longer available on this card. Reopen the card preview.");
    const meta = await read.json("/api/v2/lorebooks/" + id);
    if (!record3(meta) || uuid2(meta.id) !== id)
      throw Error("Saucepan returned a different lorebook.");
    const detail = { source: "saucepan", id, kind: "lorebook", attachmentType: "linked", title: text2(meta.name).trim() || ref.title, visibility: ref.visibility, pageAvailable: false, descriptionHtml: "" };
    if (meta.can_read !== "open")
      return { ...detail, notice: "Saucepan has not made this lorebook\u2019s chapter text available to your account." };
    const toc = await read.json("/api/v2/lorebooks/" + id + "/chapters");
    if (!record3(toc) || !Array.isArray(toc.chapters) || toc.chapters.length > 200)
      throw Error("Saucepan returned an unsupported or oversized chapter list.");
    if (count(meta.chapter_count) !== undefined && meta.chapter_count !== toc.chapters.length)
      throw Error("Saucepan did not return every chapter. Reopen the lorebook to try again.");
    const indices = new Set;
    for (const row of toc.chapters) {
      if (!record3(row) || count(row.index) === undefined || row.index > 1e4 || indices.has(row.index))
        throw Error("Saucepan returned invalid chapter identifiers.");
      indices.add(row.index);
    }
    const entries = new Array(toc.chapters.length);
    let size = 0, next = 0, failed = false, failure;
    async function worker() {
      while (!failed) {
        const slot = next++;
        if (slot >= toc.chapters.length)
          return;
        const row = toc.chapters[slot];
        try {
          const chapter = await read.json("/api/v2/lorebooks/" + id + "/chapters/" + row.index);
          if (failed)
            return;
          if (!record3(chapter) || chapter.index !== row.index)
            throw Error("Saucepan returned a different chapter.");
          if (chapter.is_locked === true || chapter.text_fragments == null)
            throw Error("Saucepan did not make every chapter\u2019s text available.");
          const content = decode(chapter.text_fragments), name = text2(chapter.title).trim() || text2(row.title).trim() || "Chapter " + (row.index + 1);
          const entry = { name, content, extensions: { saucepan: { chapter_index: row.index, ...count(row.level) !== undefined ? { level: row.level } : {} } } };
          size += new TextEncoder().encode(JSON.stringify(entry)).length;
          if (size > 8 * 1024 * 1024)
            throw Error("This lorebook exceeds the preview size limit.");
          entries[slot] = entry;
        } catch (error) {
          if (!failed) {
            failed = true;
            failure = error;
          }
          return;
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, toc.chapters.length) }, () => worker()));
    if (failed)
      throw failure;
    const rawJson = JSON.stringify({ name: detail.title, entries, extensions: { saucepan: { id, format: "chapters" } } });
    return { ...detail, rawJson, entryCount: entries.length, notice: "Saucepan chapters are shown as entries. The JSON view is assembled from those chapters." };
  }
  return { list, page };
}

// helper/src/services/card-pulls/saucepan.ts
function saucepanImage(value, size = "highres") {
  const id = typeof value === "object" ? value?.id : value;
  try {
    return "https://saucepan.ai/cdn/" + uuid2(id) + "/" + size;
  } catch {
    return publicImage(value, ["saucepan.ai", "cdn.saucepan.ai"]);
  }
}
function portraitImages(rows, unlocked) {
  if (!Array.isArray(rows))
    return [];
  return uniqueImages(rows.slice(0, 200).flatMap((p) => {
    if (!p || p.is_locked === true || !unlocked && p.gallery_only !== true)
      return [];
    const url = saucepanImage(p.image);
    return url ? [{ url, label: text2(p.name || p.caption).trim().slice(0, 120), nsfw: contentRating(p.sus, p.very_sus) === true }] : [];
  }));
}
function saucepanCover(meta, portraits = portraitImages(meta.portraits, meta.unlocked_portraits === true)) {
  return saucepanImage(meta.image) || portraits[0]?.url || null;
}
function listedPortraits(meta, includeNsfw) {
  const portraits = portraitImages(meta.portraits, meta.unlocked_portraits === true);
  const visible = portraits.filter((p) => includeNsfw || !p.nsfw);
  const cover = saucepanCover(meta, visible);
  const locked = Array.isArray(meta.portraits) ? meta.portraits.slice(0, 200).filter((p) => p?.is_locked === true).length : 0;
  const incomplete = meta.hide_portrait_count !== true && Number.isSafeInteger(meta.portrait_count) && meta.portrait_count > portraits.length + locked;
  return { visible, cover, incomplete };
}
function saucepanRequest(input = {}) {
  const feed = input.feed ?? "trending", page = input.page ?? 1, nsfw = input.nsfw === true, { search, link } = characterSearch(input.search, "saucepan");
  if (!["trending", "popular", "newest", "following"].includes(feed) || !Number.isSafeInteger(page) || page < 1 || page > 500 || link && page !== 1)
    throw Error("Invalid Saucepan browsing options.");
  const tags = validateTagFilters(input.tags, "saucepan");
  const body = { text_search: search || null, tags: tags.map((t) => t.value), excluded_tags: [], fandom_tags: [], excluded_fandom_tags: [], match_all_fandom_tags: false, limit: 24, offset: (page - 1) * 24, sus: nsfw, extra_spicy: nsfw ? null : false, order_by: feed === "popular" ? "popularity" : feed === "newest" ? "created" : "trending", asc: false, posted_at_from: null, posted_at_to: null, match_all_tags: true, hide_hidden_content: false, open_definition_only: true };
  return { source: "saucepan", feed, search, page, nsfw, tags, period: "24h", body, url: link ? "https://saucepan.ai/api/v2/companions/" + link.id : feed === "following" ? "https://saucepan.ai/api/v1/companions/following?" + new URLSearchParams({ limit: "24", offset: String((page - 1) * 24), show_nsfw: String(nsfw) }) : "https://saucepan.ai/api/v1/search#" + JSON.stringify(body), ...link && { link } };
}
function saucepanText(value) {
  if (typeof value === "string")
    return value;
  if (!value || !Array.isArray(value.fragments) || !Number.isInteger(value.mask))
    throw Error("Saucepan returned an unreadable text section. Nothing was saved.");
  if (value.version !== undefined && value.version !== 1)
    throw Error("Saucepan returned an unsupported text format. Nothing was saved.");
  if (value.fragments.length > 50000)
    throw Error("Saucepan text section is too large.");
  const rotate = (n, b) => (n << b | n >>> 32 - b) >>> 0, mask = value.mask >>> 0;
  const parts = value.fragments.flatMap((f) => {
    if (typeof f?.text !== "string" || !Number.isInteger(f.key) || !Number.isInteger(f.proof))
      throw Error("Saucepan returned an unreadable text fragment. Nothing was saved.");
    const slot = (f.key ^ mask) >>> 0;
    let hash = (2166136261 ^ rotate(mask, 7) ^ rotate(slot, 13)) >>> 0;
    for (const byte of new TextEncoder().encode(f.text))
      hash = Math.imul(hash ^ byte, 16777619) >>> 0;
    return hash === f.proof >>> 0 ? [{ slot, text: f.text }] : [];
  });
  const result = parts.sort((a, b) => a.slot - b.slot).map((p) => p.text).join("");
  if (result.length > 2000000)
    throw Error("Saucepan text section is too large.");
  return result;
}
function createSaucepanSource(read) {
  const lorebookPreview = createSaucepanLorebookPreview(read, saucepanText);
  let portraitCache = createBadgeCache(Date.now, 2, 64);
  async function unlockedPortraits(value, includeNsfw, foreground) {
    const id = uuid2(value), cache = portraitCache;
    const rows = await cache(id, async () => {
      const result = await read.json("/api/v1/companions/unlocked-portraits-batch", "POST", { companion_ids: [id] });
      const item = Array.isArray(result?.items) ? result.items.find((row) => row?.companion_id === id) : null;
      if (!Array.isArray(item?.portraits))
        throw Error("Saucepan did not return the requested portrait list.");
      return portraitImages(item.portraits, true);
    }, foreground);
    if (cache !== portraitCache)
      throw Error("Saucepan access changed. Retry the gallery.");
    return rows?.filter((p) => includeNsfw || !p.nsfw) ?? null;
  }
  async function detail(value) {
    const id = uuid2(value), result = await read.json("/api/v2/companions/" + id);
    if (!result?.companion || !text2(result.companion.name || result.companion.display_name))
      throw Error("Saucepan did not return this companion.");
    return { id, meta: result.companion };
  }
  function greetings(meta) {
    return (meta.starting_scenarios_fragments || []).map((s) => ({ locked: s.is_locked === true, text: s.is_locked === true || !s.message ? "" : saucepanText(s.message) }));
  }
  return {
    lorebookPage: lorebookPreview.page,
    async lorebooks(value) {
      return saucepanLorebookPresence((await detail(value)).meta);
    },
    clearGalleryCache() {
      portraitCache = createBadgeCache(Date.now, 2, 64);
    },
    async hasGallery(value, cover, includeNsfw) {
      const rows = await unlockedPortraits(value, includeNsfw, false);
      return rows === null ? null : extraGallery(rows, cover, true);
    },
    async gallery(value, includeNsfw) {
      return await unlockedPortraits(value, includeNsfw, true) ?? [];
    },
    async browse(input) {
      const opts = saucepanRequest(input);
      let data;
      if (opts.link) {
        const { id, meta } = await detail(opts.link.id);
        if (meta.id != null && uuid2(meta.id) !== id)
          throw Error("Saucepan returned a different companion.");
        data = { companions: [{ ...meta, id }], total_count: 1 };
      } else
        data = opts.feed === "following" ? await read.json(new URL(opts.url).pathname + new URL(opts.url).search) : await read.json("/api/v1/search", "POST", opts.body);
      if (!Array.isArray(data?.companions))
        throw Error("Saucepan returned an unexpected catalog response.");
      const cards = data.companions.slice(0, 24).flatMap((c) => {
        try {
          const id = uuid2(c.id), portraits = listedPortraits(c, opts.nsfw);
          const hasGallery = extraGallery(portraits.visible, portraits.cover, true);
          return [{ id, path: id, hasGallery, galleryLookupId: portraits.incomplete && !hasGallery ? id : undefined, url: "https://saucepan.ai/companion/" + id, name: text2(c.display_name || c.name), creator: text2(c.author_handle), description: text2(c.short_description), avatar: saucepanImage(c.image, "card") || portraits.cover, tags: catalogTags(c.tags, c.fandom_tags), tagsKnown: true, nsfw: contentRating(c.sus, c.very_sus), hasLorebook: saucepanLorebookPresence(c) }];
        } catch {
          return [];
        }
      });
      return { ...opts, cards: opts.feed === "following" && !opts.link ? followingText(cards, opts.search) : cards, hasMore: opts.page < 500 && data.companions.length > 0 && (Number.isFinite(data.total_count) && data.total_count >= 0 ? data.total_count > opts.page * 24 : data.companions.length >= 24) };
    },
    async info(value, includeNsfw = false) {
      const { id, meta } = await detail(value);
      let lorebooks = meta.lorebook_count === 0 ? [] : undefined, lorebookNotice = "";
      if (Number(meta.lorebook_count) > 0) {
        try {
          const result = await lorebookPreview.list(id);
          lorebooks = result.lorebooks.length || !result.notice ? result.lorebooks : undefined;
          lorebookNotice = result.notice;
        } catch (error) {
          lorebooks = undefined;
          lorebookNotice = "The attached lorebook list could not be loaded. " + (error.message || "Retry the card preview.");
        }
      }
      const starting = Array.isArray(meta.starting_scenarios_fragments) ? meta.starting_scenarios_fragments : [];
      const listed = listedPortraits(meta, includeNsfw);
      let visible = listed.visible, galleryId;
      if (listed.incomplete) {
        const known = portraitCache.peek(id);
        if (known === null)
          galleryId = id;
        else
          visible = [...visible, ...known.filter((p) => includeNsfw || !p.nsfw)];
      }
      const cover = listed.cover || visible[0]?.url || null, coverKey = imageKey(cover);
      const seen = new Set;
      const gallery = [];
      for (const image of visible) {
        const key = imageKey(image.url);
        if (seen.has(key))
          continue;
        seen.add(key);
        if (key === coverKey)
          gallery.unshift({ ...image, label: image.label || "Main portrait" });
        else
          gallery.push(image);
      }
      const hasGallery = extraGallery(gallery, cover, true);
      return { lorebooks, lorebookNotice, gallery: hasGallery ? gallery : [], hasGallery, galleryId, source: "saucepan", url: "https://saucepan.ai/companion/" + id, name: text2(meta.display_name || meta.name), creator: text2(meta.author_handle), avatar: cover, tagline: text2(meta.short_description).slice(0, 1000), descriptionIsListingExcerpt: !meta.full_description_fragments, descriptionHtml: pageHtml(meta.full_description_fragments ? saucepanText(meta.full_description_fragments) : meta.short_description), tags: pageTags(meta.tags, meta.fandom_tags), ...pageGreetingInfo(starting.slice(0, 30).map((s, i) => ({ title: text2(s.title) || `Starting scenario ${i + 1}`, locked: s.is_locked === true, text: s.is_locked === true || !s.message ? "" : saucepanText(s.message) })), Math.max(starting.length, Number.isSafeInteger(meta.scenario_count) ? meta.scenario_count : 0)), stats: pageStats({ Favorites: meta.favorite_count, Chats: meta.chat_count, Lorebooks: meta.lorebook_count }), definitionPublic: meta.open_definition === true, notice: meta.open_definition === false ? "The creator has locked this definition. It cannot be imported." : "" };
    },
    async extract(value) {
      const { id, meta } = await detail(value);
      if (meta.open_definition !== true)
        throw Error("This Saucepan definition is locked or unavailable. Nothing was saved.");
      const definition = await read.json("/api/v1/companion/definition?companion_id=" + id);
      if (!Array.isArray(definition?.sections))
        throw Error("Saucepan did not return the definition sections. Nothing was saved.");
      const sections = new Map;
      for (const s of definition.sections) {
        if (text2(s?.title) && s.content)
          sections.set(s.title, saucepanText(s.content));
      }
      const starting = meta.starting_scenarios_fragments ?? [];
      if (!Array.isArray(starting) || starting.some((s) => !s || !s.is_locked && s.message == null))
        throw Error("Saucepan omitted the text of a greeting. Retry the extraction before saving.");
      const g = greetings(meta);
      if (meta.locked_starting_message || g.some((s) => s.locked) || Number(meta.scenario_count) > g.length)
        throw Error("Saucepan did not provide every greeting. Sign in and check this companion\u2019s access before trying again. Nothing was saved.");
      const notes = [];
      if (Number(meta.lorebook_count) > 0)
        notes.push("This companion has " + meta.lorebook_count + " attached Saucepan lorebook(s). They are not included in the definition download.");
      if (meta.has_playbook)
        notes.push("Saucepan playbooks require its own chat engine and are not included.");
      const data = { name: meta.name || meta.display_name, description: sections.get("Companion Core"), first_mes: g[0]?.text || "", alternate_greetings: g.slice(1).map((s) => s.text), mes_example: sections.get("Example Dialogue"), system_prompt: sections.get("Advanced Prompt"), post_history_instructions: sections.get("Response Formatting Instructions"), creator_notes: meta.full_description_fragments ? saucepanText(meta.full_description_fragments) : "", creator: meta.author_handle, tags: meta.tags, extensions: { saucepan: { id, definitionSections: Object.fromEntries(sections), greetingTitles: (meta.starting_scenarios_fragments || []).map((s) => text2(s.title)) } } };
      const portraits = portraitImages(meta.portraits, meta.unlocked_portraits === true), cover = saucepanCover(meta, portraits);
      const card = directCard("saucepan", id, "https://saucepan.ai/companion/" + id, data, [], notes);
      card.siteTitle = text2(meta.display_name).trim() || text2(meta.name).trim();
      card.mediaCoverUrl = cover;
      return finishCard(card, cover, read.avatar);
    }
  };
}

// helper/src/services/card-pulls/datacat-tags.ts
function createDatacatTagCache(fetchTags, concurrency = 6, now = Date.now) {
  const cache = new Map;
  const pending = new Map, queue = [];
  let active = 0, closed = false;
  const missing = (id) => ({ id, tags: [], tagsKnown: false });
  const peek = (user, id) => {
    const key = user + ":" + id, entry = cache.get(key);
    if (entry && now() - entry.at < 600000)
      return entry.value;
    if (entry)
      cache.delete(key);
    return;
  };
  function pump() {
    while (!closed && active < concurrency && queue.length) {
      const task = queue.shift();
      active++;
      Promise.resolve().then(() => fetchTags(task.user, task.id)).then((value) => {
        if (closed)
          return missing(task.id);
        if (value.tagsKnown && Array.isArray(value.tags)) {
          cache.set(task.key, { at: now(), value });
          while (cache.size > 500)
            cache.delete(cache.keys().next().value);
          return value;
        }
        return missing(task.id);
      }).catch(() => missing(task.id)).then((value) => {
        pending.delete(task.key);
        active--;
        task.resolve(value);
        pump();
      });
    }
  }
  function read(user, id) {
    if (closed)
      return Promise.resolve(missing(id));
    const cached = peek(user, id);
    if (cached)
      return Promise.resolve(cached);
    const key = user + ":" + id, existing = pending.get(key);
    if (existing)
      return existing.promise;
    if (queue.length >= 96)
      return Promise.resolve(missing(id));
    let resolve;
    const promise = new Promise((r) => resolve = r);
    const task = { key, user, id, resolve, promise };
    pending.set(key, task);
    queue.push(task);
    pump();
    return promise;
  }
  return { read, peek, close() {
    closed = true;
    for (const task of queue.splice(0)) {
      pending.delete(task.key);
      task.resolve(missing(task.id));
    }
    cache.clear();
  } };
}

// helper/src/services/card-pulls/source-actions.ts
var sourceJobKinds = ["browse", "info", "inspect"];
function sourceActionKey(user, source) {
  return source === "janitor" ? "janitor" : user + ":" + source;
}
function accountChangeSlots(user, source) {
  const prefix = sourceActionKey(user, source);
  return [...sourceJobKinds, "scan", "account-change", "account-transition"].map((kind) => prefix + ":" + kind);
}
function catalogCachePrefix(user, source) {
  const origins = { janitor: "https://janitorai.com", chub: "https://api.chub.ai", saucepan: "https://saucepan.ai", datacat: "https://datacat.run" };
  return user + ":" + origins[source] + "/";
}

// helper/src/services/card-pulls/service.ts
var loginViews = createLoginViews();
var previewCache = createPreviewCache();
var greetingCache = createPreviewCache();
var greetingRequests = new Map;
function accountsFor(user) {
  const saved = readJson(user, "accounts.json", {});
  return accountSources.map((source) => savedAccountStatus(source, saved[source]));
}
function saveAccount(user, status) {
  lifetime.assertActive();
  const generationKey = JSON.stringify([user, status.source]);
  accountGenerations.set(generationKey, accountGeneration(user, status.source) + 1);
  previewCache.clear(user, status.source);
  greetingCache.clear(user, status.source);
  if (status.source === "janitor") {
    for (const [key, row] of greetingRequests)
      if (row.user === user)
        greetingRequests.delete(key);
  }
  const prefix = catalogCachePrefix(user, status.source);
  for (const key of catalogCache.keys())
    if (key.startsWith(prefix))
      catalogCache.delete(key);
  if (status.source === "janitor")
    janitorMediaCache = createBadgeCache(Date.now, 1);
  catalogLorebooks.clear(user, status.source);
  if (status.source === "saucepan")
    directAdapters.get(user)?.saucepan.clearGalleryCache();
  if (status.source === "chub") {
    directAdapters.get(user)?.chubGalleries.clear();
    directAdapters.get(user)?.chub.clearFollowingCache();
  }
  const saved = readJson(user, "accounts.json", {});
  writeJson(user, "accounts.json", { ...saved, [status.source]: status });
}
var browsingSession = null;
var openingSession = null;
var lifetime = createExtractionLifetime(process, process.env.LUMIVERSE_BUNDLE_READY_TOKEN, () => {
  processing.stop();
  loginViews.dispose();
  tagCache.close();
  browsingSession?.extractor.closeBrowse().catch(() => {});
  for (const access of connections.values())
    access.close();
});
function nativeRuntimeState(user) {
  return { active: [...jobs.values()].filter((row) => row.user === user && row.job.status === "running" && row.job.phase !== "downloaded").length + busyResources.size };
}
async function stopNativeRuntime(user) {
  for (const { job } of jobs.values())
    if (job.status === "running" && job.phase !== "downloaded") {
      job.cancelRequested = true;
      job.status = "interrupted";
    }
  writeJson(user, "native-interruption.json", { at: Date.now(), jobs: [...jobs.values()].filter((row) => row.user === user).map(({ job }) => ({ id: job.id, operation: job.operation, status: job.status, captureId: job.captureId, recoveryFor: job.recoveryFor })) });
  lifetime.interrupt();
  await Promise.allSettled([loginViews.dispose(), browsingSession?.extractor.closeBrowse(), ...Array.from(connections.values(), (access) => access.close())]);
}
var connections = new Map;
var directAdapters = new Map;
function directSourcesFor(user) {
  const existing = directAdapters.get(user);
  if (existing)
    return existing;
  let access = connections.get(user);
  if (!access) {
    access = new SourceAccess(userDirectory(user), { get: (key) => getSecret(user, key), put: (key, value) => putSecret(user, key, value), fetch: (url, options) => budgetFetch(user, url, options), network: (action) => processing.network(user, action), accountChanged: (status) => saveAccount(user, status) });
    connections.set(user, access);
  }
  const avatar = async (url) => {
    const r = await budgetFetch(user, url, { timeoutMs: 15000, maxBytes: 20 * 1024 * 1024 }, downloadOptionalMediaFetch);
    const mime = (r.headers.get("content-type") || "").split(";")[0];
    if (!r.ok || !/^image\/(png|jpeg|jpg|webp|gif|avif)$/.test(mime))
      throw Error("Avatar unavailable");
    return "data:" + mime + ";base64," + Buffer.from(await r.arrayBuffer()).toString("base64");
  };
  const client = new DatacatClient({ get: (key) => getSecret(user, key), put: (key, value) => putSecret(user, key, value), fetch: (url, options) => budgetFetch(user, url, options), optionalMediaFetch: (url, options) => budgetFetch(user, url, options, downloadOptionalMediaFetch) });
  const result = { access, client, chubGalleries: createChubGalleries((path) => access.chubGalleryJson(path)), chub: createChubSource({ json: (url) => access.chubJson(url), avatar }), saucepan: createSaucepanSource({ json: (path, method, body) => access.json("saucepan", path, method, body), avatar }), datacat: createDatacatApiSource(client, avatar) };
  directAdapters.set(user, result);
  return result;
}
var datacatMediaCache = createBadgeCache(Date.now, 3);
var janitorMediaCache = createBadgeCache(Date.now, 1);
var mediaIndex = createMediaIndex((user) => readJson(user, "media-badges.json", []), (user, rows) => writeJson(user, "media-badges.json", rows));
function observedMedia(user, source, id, media = 0 /* None */) {
  if (!id)
    return media;
  const key = (source === "datacat" ? "datacat-v2" : source) + ":" + id;
  const mask = source === "janitor" ? 3 /* Both */ : 2 /* Chat */;
  return media | mediaIndex.remember(user, key, media & mask) & mask;
}
function reviewWithMedia(user, capture) {
  const source = capture.source === "janitor-native" ? "janitor" : capture.source;
  let id = source === "chub" ? capture.chubPath : capture.sourceId;
  if (source === "janitor") {
    try {
      id = janitorUrl(capture.sourceUrl).id;
    } catch {
      return capture;
    }
  }
  if (!id || !["janitor", "chub", "saucepan", "datacat"].includes(source))
    return capture;
  const mediaBadge = observedMedia(user, source, id, captureMedia(capture));
  return { ...capture, mediaSource: source, mediaCardId: id, mediaBadge };
}
var jobs = new Map;
var processing = new ProcessingRuntime;
var accountGenerations = new Map;
var accountGeneration = (user, source) => accountGenerations.get(JSON.stringify([user, source])) || 0;
async function budgetFetch(user, url, options = {}, fetch2 = downloadFetch) {
  return processing.network(user, async () => {
    const signal = currentReadWork().signal;
    assertReadActive();
    const response = await fetch2(url, { ...options, ...signal ? { signal: options.signal ? AbortSignal.any([signal, options.signal]) : signal } : {} });
    const data = response.body ? await response.arrayBuffer() : null;
    assertReadActive();
    return new Response(data, { status: response.status, statusText: response.statusText, headers: response.headers });
  });
}
function loreRecoveryJob(user, id) {
  return [...jobs.values()].filter((entry) => entry.user === user && entry.job.recoveryFor === id).sort((a, b) => b.job.createdAt - a.job.createdAt)[0]?.job;
}
function assertLoreRecoveryIdle(user, id) {
  if ([...jobs.values()].some((entry) => entry.user === user && entry.job.recoveryFor === id && entry.job.status === "running"))
    throw Error("Lore recovery is still running. Wait for it to finish or cancel it before saving.");
}
var catalogCache = new Map;
var catalogLorebooks = createCatalogLorebookCache(async (user, source, ids) => {
  lifetime.assertActive();
  const prefix = sourceActionKey(user, source);
  if (busyResources.has(prefix + ":scan") || busyResources.has(prefix + ":account-transition") || source === "janitor" && janitorOwner !== null && janitorOwner !== user)
    throw deferredRead();
  try {
    return await withSlots([prefix + ":scan"], async () => {
      if (source === "janitor") {
        janitorOwner = user;
        const cards = [];
        for (const id of ids) {
          assertReadActive();
          cards.push(...await (await extractorFor(user)).lorebooks([id]));
        }
        return cards;
      }
      const adapter = directSourcesFor(user)[source], cards = [];
      for (const id of ids) {
        lifetime.assertActive();
        assertReadActive();
        try {
          cards.push({ id, hasLorebook: await adapter.lorebooks(id) });
        } catch (error) {
          assertReadActive();
          if (isDeferredRead(error))
            throw error;
          cards.push({ id, hasLorebook: null });
        }
      }
      return cards;
    });
  } finally {
    if (source === "janitor" && ![...sourceJobKinds, "favorite", "scan"].some((kind) => busyResources.has("janitor:" + kind)))
      janitorOwner = null;
  }
});
var tagOptionsCache = new Map;
var tagCache = createDatacatTagCache((user, id) => directSourcesFor(user).datacat.tags(id));
var busyResources = new Set;
var resourceCounts = new Map;
var pendingHeartChecks = new Set;
function holdResources(keys) {
  for (const key of keys) {
    resourceCounts.set(key, (resourceCounts.get(key) || 0) + 1);
    busyResources.add(key);
  }
}
function releaseResources(keys) {
  for (const key of keys) {
    const remaining = (resourceCounts.get(key) || 1) - 1;
    if (remaining) {
      resourceCounts.set(key, remaining);
      continue;
    }
    resourceCounts.delete(key);
    busyResources.delete(key);
    if (key === "janitor:account-change")
      for (const wake of pendingHeartChecks)
        wake();
  }
}
function waitForHeartCheck(signal, remaining) {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      pendingHeartChecks.delete(wake);
      signal.removeEventListener("abort", abort);
    };
    const wake = () => {
      cleanup();
      resolve();
    };
    const abort = () => {
      cleanup();
      reject(signal.reason);
    };
    const timer = setTimeout(wake, remaining);
    pendingHeartChecks.add(wake);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted)
      abort();
  });
}
var janitorOwner = null;
async function withSlots(keys, action) {
  if (keys.some((key) => busyResources.has(key)))
    throw Object.assign(Error("A site action is in progress. Let it finish and try again."), { retryable: true });
  holdResources(keys);
  try {
    return await action();
  } finally {
    releaseResources(keys);
  }
}
async function signOut(user, source) {
  lifetime.assertActive();
  if (!accountSources.includes(source))
    throw Error("Choose a site to sign out of.");
  return withSlots(accountChangeSlots(user, source), async () => {
    if (source === "janitor" && browsingSession?.user === user) {
      await browsingSession.extractor.closeBrowse();
      browsingSession = null;
    }
    if (source === "datacat") {
      const client = directSourcesFor(user).client;
      const settings = await client.settings();
      if (settings.configured)
        await client.action("disconnect");
    }
    if (source === "chub")
      await connections.get(user)?.closeChubGallery();
    clearSiteStorage(env.dataDir, user, source);
    if (source !== "janitor") {
      await deleteSecret(user, "card_pulls_" + source + "_session");
      connections.get(user)?.invalidateAccount(source);
    }
    const status = accountStatus(source, source === "datacat" ? "guest" : "signed_out");
    saveAccount(user, status);
    for (const key of catalogCache.keys())
      if (key.startsWith(user + ":"))
        catalogCache.delete(key);
    return status;
  });
}
async function extractorFor(user) {
  if (browsingSession?.user === user)
    return browsingSession.extractor;
  if (openingSession?.user === user)
    return openingSession.ready;
  const ready = (async () => {
    await browsingSession?.extractor.closeBrowse();
    lifetime.assertActive();
    const saved = readJson(user, "accounts.json", {});
    const extractor = new NativeExtractor(userDirectory(user), undefined, 60000, (status) => saveAccount(user, status), (url) => downloadJanitorAvatar(url, downloadOptionalMediaFetch), hasConfirmedJanitorSession(saved.janitor), import_package.version);
    browsingSession = { user, extractor };
    return extractor;
  })();
  openingSession = { user, ready };
  try {
    return await ready;
  } finally {
    if (openingSession?.ready === ready)
      openingSession = null;
  }
}
async function nativeSource(user, path, body) {
  if (path === "/processing-settings" || path === "/save-processing")
    return { mode: "performance" };
  if (path === "/processing-activity")
    return processing.interaction(user, body?._client, body?.source, body?.active === true, body?.revision);
  if (path === "/cancel-read")
    return processing.cancel(user, body?._client, body?.readKey);
  const heartCheck = path === "/card-favorite" && body?.source === "janitor" && body.liked === undefined;
  if ((heartCheck || ["/gallery", "/tag-options", "/janitor-chat-greetings"].includes(path)) && body?.readKey !== undefined) {
    const handle = processing.begin(user, body._client, body.readKey);
    try {
      return await runReadWork({ priority: "interactive", signal: handle.signal }, async () => {
        assertReadActive();
        const result = await nativeSource(user, path, { ...body, readKey: undefined });
        assertReadActive();
        return result;
      });
    } finally {
      handle.close();
    }
  }
  if (["/gallery", "/card-favorite", "/janitor-chat-greetings"].includes(path) && currentReadWork().priority !== "interactive") {
    return runReadWork({ priority: "interactive", signal: currentReadWork().signal }, () => nativeSource(user, path, body));
  }
  const backgroundSource = path === "/catalog-lorebooks" ? body?.source : path === "/janitor-media-badge" ? "janitor" : path === "/chub-gallery-badge" ? "chub" : path === "/saucepan-gallery-badge" ? "saucepan" : null;
  if (backgroundSource && currentReadWork().priority !== "background") {
    if (!accountSources.includes(backgroundSource))
      throw Error("Unsupported background source.");
    const handle = path === "/catalog-lorebooks" && body.readKey !== undefined ? processing.begin(user, body._client, body.readKey) : undefined;
    try {
      return await processing.background(user, backgroundSource, () => nativeSource(user, path, body), handle?.signal);
    } catch (error) {
      if (isDeferredRead(error))
        return path === "/catalog-lorebooks" ? { cards: [], deferred: true } : { media: null, hasGallery: null, deferred: true, ...error.waitingForBrowser && { waitingForBrowser: true } };
      throw error;
    } finally {
      handle?.close();
    }
  }
  if (path === "/assist-poll")
    return null;
  if (path.startsWith("/assist-") || ["/start-lore-recovery", "/cancel-lore-recovery", "/lore-recovery"].includes(path) || path === "/jobs" && (body?.operation === "janitor-recover" || body?.recoveryMode !== undefined && body.recoveryMode !== "standard" || body?.recoverLore === true || body?.recover === true || body?.benchmark === true)) {
    throw Object.assign(Error("Advanced lore recovery, recovery tests, and LLM assistance are unavailable in the basic extractor."), { code: "ADVANCED_EXTRACTION_UNAVAILABLE" });
  }
  if (path === "/card-favorite") {
    lifetime.assertActive();
    const { source, id, liked } = favoriteRequest(body?.source, body?.id, body?.liked);
    const prefix = sourceActionKey(user, source);
    if (source === "janitor") {
      const wait = liked !== undefined && body.waitKey !== undefined ? processing.begin(user, body._client, body.waitKey) : undefined;
      const signal = wait?.signal ?? currentReadWork().signal;
      const generation = accountGeneration(user, source);
      const check = () => {
        lifetime.assertActive();
        signal?.throwIfAborted();
        if (generation !== accountGeneration(user, source))
          throw Error("The JanitorAI account changed. Reopen this card.");
      };
      try {
        const blocked = () => heartCheck ? busyResources.has("janitor:account-change") : busyResources.has("janitor:badge") || busyResources.has("janitor:greetings");
        if (signal && (heartCheck || wait)) {
          check();
          const deadline = Date.now() + 30000;
          while (blocked() && (janitorOwner === null || janitorOwner === user)) {
            const remaining = deadline - Date.now();
            if (remaining <= 0) {
              if (heartCheck)
                return { available: false, liked: null, count: null, message: "Select the heart to check your JanitorAI like status." };
              break;
            }
            await waitForHeartCheck(signal, remaining);
            check();
          }
        }
        if (liked !== undefined && busyResources.has("janitor:greetings"))
          throw Error("JanitorAI is still loading greetings. Try the heart again shortly.");
        if (liked !== undefined && busyResources.has("janitor:inspect"))
          throw Error("Wait for the JanitorAI extraction to finish before changing likes.");
        if (janitorOwner !== null && janitorOwner !== user)
          throw Error("The JanitorAI browser is busy. Try again shortly.");
        return await withSlots(["janitor:favorite", "janitor:account-change"], async () => {
          janitorOwner = user;
          const extractor = await extractorFor(user);
          check();
          try {
            return await extractor.favorite(id, liked, () => {
              check();
              wait?.close();
            });
          } finally {
            if (liked !== undefined)
              previewCache.clear(user, "janitor");
          }
        });
      } finally {
        wait?.close();
        if (![...sourceJobKinds, "favorite", "scan", "badge"].some((kind) => busyResources.has("janitor:" + kind)))
          janitorOwner = null;
      }
    }
    const slots = source === "chub" ? [prefix + ":favorite", ...liked === undefined ? [] : [prefix + ":account-change"]] : [prefix + ":account-change"];
    return withSlots(slots, () => {
      const access = directSourcesFor(user).access;
      return source === "chub" ? access.chubFavorite(id, liked) : access.saucepanFavorite(id, liked);
    });
  }
  if (path === "/login-frame")
    return loginViews.frame(user, body);
  if (path === "/login-input")
    return loginViews.input(user, body, body?.input).then(() => ({ sent: true }));
  if (path === "/login-cancel")
    return loginViews.cancel(user, body);
  if (path === "/safety")
    return downloadSafety().view();
  if (path === "/save-safety")
    return downloadSafety().configure(body?.pacing, body?.source);
  if (path === "/pause-downloads")
    return downloadSafety().pause(body?.paused, body?.source);
  if (path === "/resume-downloads")
    return downloadSafety().resume(body?.source);
  if (path === "/janitor-chat-greetings") {
    lifetime.assertActive();
    assertReadActive();
    const source = janitorUrl(body?.url), requestId = uuid2(body?.requestId);
    const scope = { user, source: "janitor", id: source.id.toLowerCase(), includeNsfw: false };
    const cached = greetingCache.peek(scope);
    if (cached?.greetingItems?.length && cached.greetingItems.length >= Math.min(cached.greetingCount, 30))
      return cached;
    const slots = [...accountChangeSlots(user, "janitor"), "janitor:greetings"];
    if (pendingHeartChecks.size || slots.some((key) => busyResources.has(key)))
      throw Object.assign(Error("Waiting for the JanitorAI browser\u2026"), { code: "GREETINGS_BUSY" });
    return withSlots(slots, () => greetingCache.read(scope, async () => {
      assertReadActive();
      const key = JSON.stringify([user, scope.id]);
      const receipt = greetingRequests.get(key) || { user, requestId };
      greetingRequests.delete(key);
      greetingRequests.set(key, receipt);
      while (greetingRequests.size > 48)
        greetingRequests.delete(greetingRequests.keys().next().value);
      const extractor = await extractorFor(user);
      const result = await extractor.chatGreetings(source.url, receipt.requestId, {
        read: () => readJson(user, "greeting-chats.json", []),
        write: (rows) => writeJson(user, "greeting-chats.json", rows)
      });
      if (!result?.greetingItems?.length)
        throw Error("JanitorAI did not return any opening greetings.");
      return result;
    }, !!cached, currentReadWork().signal));
  }
  if (path === "/janitor-media-badge") {
    lifetime.assertActive();
    const id = uuid2(body?.id);
    if (janitorOwner !== null && janitorOwner !== user || pendingHeartChecks.size || busyResources.has("janitor:account-change"))
      return { media: null, deferred: true };
    if (browsingSession?.user !== user)
      return { media: null, deferred: true, waitingForBrowser: true };
    const cache = janitorMediaCache;
    const media = await cache(JSON.stringify([user, id]), () => withSlots(["janitor:account-change", "janitor:badge"], async () => {
      janitorOwner = user;
      try {
        const value = await browsingSession.extractor.mediaBadge(id);
        if (value === null)
          throw Object.assign(deferredRead(), { waitingForBrowser: true });
        return value;
      } finally {
        if (![...sourceJobKinds, "favorite", "scan"].some((kind) => busyResources.has("janitor:" + kind)))
          janitorOwner = null;
      }
    }));
    lifetime.assertActive();
    return { media: cache !== janitorMediaCache ? null : media === null ? null : observedMedia(user, "janitor", id, media) };
  }
  if (path === "/datacat-media-badge") {
    lifetime.assertActive();
    const id = uuid2(body.id), includeNsfw = body.includeNsfw === true;
    const media = await datacatMediaCache(user + ":" + id + ":" + includeNsfw, () => directSourcesFor(user).datacat.media(id, includeNsfw));
    return { media };
  }
  if (path === "/saucepan-gallery-badge") {
    lifetime.assertActive();
    return { hasGallery: await directSourcesFor(user).saucepan.hasGallery(body.id, body.cover, body.includeNsfw) };
  }
  if (path === "/chub-gallery-badge") {
    if (busyResources.has(sourceActionKey(user, "chub") + ":account-change"))
      throw Error("Chub account is changing. Retry shortly.");
    lifetime.assertActive();
    return { hasGallery: await directSourcesFor(user).chubGalleries.hasGallery(body.id, body.cover, body.includeNsfw) };
  }
  if (path === "/gallery") {
    if (body?.source === "chub" && busyResources.has(sourceActionKey(user, "chub") + ":account-change"))
      throw Error("Chub account is changing. Retry shortly.");
    lifetime.assertActive();
    const chub = body.source === "chub";
    if (!chub && body.source !== "saucepan")
      throw Error("Unsupported gallery source.");
    const images = chub ? await directSourcesFor(user).chubGalleries.gallery(body.id, body.cover, body.includeNsfw) : await directSourcesFor(user).saucepan.gallery(body.id, body.includeNsfw);
    lifetime.assertActive();
    return chub || extraGallery(images, body.cover, true) ? images : [];
  }
  if (path === "/sign-out")
    return signOut(user, body?.source);
  if (path === "/chub-link") {
    lifetime.assertActive();
    return withSlots(accountChangeSlots(user, "chub"), () => directSourcesFor(user).access.linkChub(body?.token));
  }
  if (path === "/accounts")
    return { accounts: accountsFor(user), datacatClient: await directSourcesFor(user).client.settings() };
  if (path === "/datacat-client") {
    lifetime.assertActive();
    if (body?.action !== "settings")
      previewCache.clear(user, "datacat");
    const act = () => directSourcesFor(user).client.action(body?.action, body);
    const result = body?.action === "settings" ? await act() : await withSlots(accountChangeSlots(user, "datacat"), act);
    if ("account" in result && result.account)
      saveAccount(user, result.account);
    if (result.verified)
      downloadSafety().verified("datacat");
    return result;
  }
  if (path === "/tag-options") {
    if (body?.source !== "datacat" || typeof body.query !== "string" || body.query.length > 100)
      throw Error("Invalid tag search.");
    lifetime.assertActive();
    const query = body.query.trim(), key = user + ":" + query.toLowerCase(), cached = tagOptionsCache.get(key);
    if (cached && Date.now() - cached.at < 600000)
      return cached.result;
    const params = new URLSearchParams({ limit: "100", offset: "0", sort: "count", search: query.slice(0, 80) });
    const data = await directSourcesFor(user).client.read("/tags?" + params);
    assertReadActive();
    if (!data?.success || !Array.isArray(data.tags))
      throw Error("Datacat tags are unavailable. Try again.");
    const result = { tags: data.tags.slice(0, 100).filter((t) => Number.isSafeInteger(t.id) && t.id > 0 && typeof t.name === "string").map((t) => ({ value: String(t.id), label: t.name.slice(0, 100) })) };
    lifetime.assertActive();
    tagOptionsCache.set(key, { at: Date.now(), result });
    while (tagOptionsCache.size > 100)
      tagOptionsCache.delete(tagOptionsCache.keys().next().value);
    return result;
  }
  if (path === "/catalog-tags") {
    if (body?.source !== "datacat" || !Array.isArray(body.ids) || !body.ids.length || body.ids.length > 4)
      throw Error("Choose up to four Datacat cards to read tags.");
    lifetime.assertActive();
    const ids = [...new Set(body.ids.map(uuid2))];
    return { cards: await Promise.all(ids.map((id) => tagCache.read(user, id))) };
  }
  if (path === "/catalog-lorebooks") {
    lifetime.assertActive();
    const request = catalogLorebookRequest(body);
    assertReadActive();
    if (busyResources.has(sourceActionKey(user, request.source) + ":account-transition"))
      throw deferredRead();
    const result = await catalogLorebooks.read(user, request);
    lifetime.assertActive();
    return result;
  }
  if (path === "/download-result") {
    const ticket = safeId(body.ticket);
    const outcome = extractionOutcomes(user).find((row) => row.downloadTicket === ticket || row.id === "queued-" + ticket || body.id && row.id === "job-" + body.id);
    if (outcome?.status === "canceled")
      return { outcome: outcome.status };
    const prior = [...jobs.values()].find((entry) => entry.user === user && entry.job.queueTicket === ticket && entry.job.status !== "interrupted");
    if (prior)
      return { job: { ...prior.job } };
    const rows = await captures(user), card = rows.find((row) => row.downloadTicket === ticket);
    if (card)
      return { captureId: card.id };
    return outcome ? { outcome: outcome.status } : {};
  }
  if (path === "/captures") {
    const cards = await captures(user, body?.force === true);
    const active = [...jobs.values()].filter((entry) => entry.user === user && entry.job.download && entry.job.status === "running").map(({ job }) => ({ ...job.download, id: job.id, ticket: job.queueTicket, captureId: job.captureId, canceling: !!job.cancelRequested, phase: job.phase, ts: job.createdAt }));
    const version = historyVersion(user);
    if (body?.version === version)
      return { unchanged: true, version, active };
    const timeline = extractionTimeline(cards, extractionOutcomes(user), new Set(active.map((row) => "job-" + row.id)));
    return { version, captures: timeline, downloadedKeys: downloadedCardKeys(timeline), active };
  }
  if (path === "/cancel-extraction") {
    const id = safeId(body?.id);
    if (body.kind === "capture") {
      assertLoreRecoveryIdle(user, id);
      return discardCapture(user, id);
    }
    if (body.kind === "queued" && ["janitor", "chub", "datacat", "saucepan"].includes(body.source) && typeof body.name === "string" && body.name.trim()) {
      const saved = recordOutcome(user, { id: "queued-" + id, downloadTicket: id, source: body.source, name: body.name.trim().slice(0, 300), status: "canceled" });
      for (const entry of jobs.values())
        if (entry.user === user && entry.job.queueTicket === id && entry.job.status === "running" && !entry.job.captureId)
          entry.job.cancelRequested = true;
      return saved;
    }
    if (body.kind !== "job")
      throw Error("Choose an extraction to cancel.");
    const entry = jobs.get(id);
    if (!entry || entry.user !== user || !entry.job.download)
      throw Error("This extraction is no longer active. Refresh History.");
    const job = entry.job;
    if (job.phase === "saving")
      throw Error("This card is being saved to Lumiverse. Let the save finish.");
    if (job.captureId) {
      const saved = discardCapture(user, job.captureId);
      job.status = "canceled";
      return saved;
    }
    if (job.status === "failed" && !job.verificationRequired)
      throw Error("This download has already failed.");
    const saved = recordOutcome(user, { ...job.download, id: "job-" + id, downloadTicket: job.queueTicket, status: "canceled" });
    job.cancelRequested = true;
    if (job.status !== "running") {
      job.status = "canceled";
      delete job.verificationRequired;
    }
    return saved;
  }
  if (path.startsWith("/captures/")) {
    const id = safeId(path.slice(10));
    const capture = readJson(user, `captures/${id}.json`, null);
    if (!capture)
      throw Error("Capture not found.");
    const job = loreRecoveryJob(user, id);
    const result = { ...capture, ...job ? { loreRecoveryJob: { id: job.id, status: job.status, message: job.message, error: job.error, cancelRequested: job.cancelRequested, recoveryMode: job.recoveryMode } } : {} };
    return body?.reviewMedia ? reviewWithMedia(user, result) : result;
  }
  if (path.startsWith("/jobs/")) {
    const id = safeId(path.slice(6)), entry = jobs.get(id);
    if (!entry || entry.user !== user)
      throw Object.assign(Error("This job is no longer available. Checking its saved download before resuming."), { code: "DOWNLOAD_JOB_MISSING" });
    return { ...entry.job };
  }
  if (path === "/jobs") {
    lifetime.assertActive();
    if (!["inspect", "janitor-login", "browse", "chub-browse", "chub-inspect", "janitor-info", "janitor-lorebook-info", "janitor-script-info", "chub-lorebook-info", "saucepan-lorebook-info", "datacat-lorebook-info", "chub-info", "saucepan-browse", "saucepan-info", "saucepan-inspect", "saucepan-login", "datacat-browse", "datacat-info", "datacat-inspect", "datacat-verify", "chub-login", "datacat-login", "accounts-check"].includes(body?.operation))
      throw Error("Unsupported native extraction operation.");
    const attachmentKind = body.operation === "janitor-script-info" ? "script" : body.operation === "janitor-lorebook-info" ? "lorebook" : null;
    if ((attachmentKind || body.operation === "chub-lorebook-info" || body.operation === "saucepan-lorebook-info" || body.operation === "datacat-lorebook-info") && body.transient !== true)
      throw Error("Attachment pages are available as preview reads only.");
    const datacatBook = body.operation === "datacat-lorebook-info" ? { path: uuid2(body.path), id: datacatBookId(body.bookId) } : null;
    const saucepanBook = body.operation === "saucepan-lorebook-info" ? { path: uuid2(body.path), id: uuid2(body.bookId) } : null;
    const chubBook = body.operation === "chub-lorebook-info" ? { path: chubPath(body.path), id: chubBookId(body.bookId) } : null;
    const lorebook = attachmentKind ? { url: janitorUrl(body.url).url, id: uuid2(attachmentKind === "script" ? body.scriptId : body.bookId), kind: attachmentKind } : null;
    if (body.operation === "datacat-login" || body.operation === "datacat-verify")
      throw Error("Use Datacat account linking or Verify downloads in the account panel.");
    const directSource = body.operation.startsWith("saucepan-") ? "saucepan" : body.operation.startsWith("datacat-") ? "datacat" : null;
    const directId = directSource && ["info", "inspect", "verify"].includes(body.operation.split("-")[1]) ? uuid2(body.path) : null;
    const infoSource = body.operation === "janitor-info" ? "janitor" : body.operation === "chub-info" ? "chub" : null;
    const infoId = infoSource === "janitor" ? janitorUrl(body.url).url : infoSource === "chub" ? chubPath(body.path) : null;
    const url = body.operation === "inspect" ? janitorUrl(body.url).url : null;
    const chubId = body.operation === "chub-inspect" ? chubPath(body.path) : null;
    if (body.queueTicket && (chubId || directId || url) && (body.operation === "inspect" || body.operation.endsWith("-inspect"))) {
      const prior = [...jobs.values()].find((entry) => entry.user === user && entry.job.queueTicket === body.queueTicket);
      if (prior)
        return { ...prior.job };
      if (extractionOutcomes(user).some((row) => row.id === "queued-" + body.queueTicket && row.status === "canceled"))
        return { queueCanceled: true };
    }
    const catalog = body.operation === "browse" ? catalogRequest(body) : body.operation === "chub-browse" ? chubRequest(body) : body.operation === "saucepan-browse" ? saucepanRequest(body) : body.operation === "datacat-browse" ? datacatRequest(body) : null;
    for (const [id, entry] of jobs)
      if (entry.job.status !== "running" && Date.now() - entry.job.createdAt > 3600000)
        jobs.delete(id);
    const site = directSource || (body.operation.startsWith("chub-") ? "chub" : "janitor");
    const sites = body.operation === "accounts-check" ? accountSources : [site];
    const kind = body.operation.split("-").at(-1);
    const kinds = sourceJobKinds.includes(kind) ? [kind] : sourceJobKinds;
    const resources = sites.flatMap((site) => kinds.map((kind) => sourceActionKey(user, site) + ":" + kind));
    if (body.operation.endsWith("-login") || body.operation === "accounts-check") {
      for (const accountSite of sites)
        resources.push(sourceActionKey(user, accountSite) + ":account-change", sourceActionKey(user, accountSite) + ":account-transition", sourceActionKey(user, accountSite) + ":scan");
    }
    const readOnly = body.transient === true && (!!catalog || kind === "info");
    const infoScope = !lorebook && !chubBook && !saucepanBook && !datacatBook && kind === "info" ? { user, source: site, id: infoId || directId, includeNsfw: readJson(user, "browser-filters.json", {}).includeNsfw === true } : null;
    if (readOnly && busyResources.has(sourceActionKey(user, site) + ":account-transition"))
      throw Object.assign(Error("The site account is changing."), { code: "RESOURCE_BUSY" });
    const cachedInfo = infoScope && body.refresh !== true ? previewCache.peek(infoScope) : undefined;
    const generation = accountGeneration(user, site);
    if (!cachedInfo && sites.includes("janitor") && janitorOwner !== null && janitorOwner !== user)
      throw Error("The JanitorAI browser is busy. Try again shortly.");
    if (site !== "janitor" && (body.operation.endsWith("-login") || body.operation === "datacat-verify"))
      resources.push(user + ":login-window");
    if (body.transient !== true && kind !== "inspect")
      resources.push(user + ":foreground");
    if (kind === "inspect" || datacatBook)
      resources.push("download:" + site);
    if (!cachedInfo && resources.some((key) => busyResources.has(key) && !(readOnly && body.readKey && body._client && [sourceActionKey(user, site) + ":info", sourceActionKey(user, site) + ":browse"].includes(key))))
      throw Object.assign(Error("Another Character Browser action is running for this source."), { code: readOnly ? "RESOURCE_BUSY" : undefined });
    if (cachedInfo)
      resources.length = 0;
    while (jobs.size >= 30) {
      const finished = [...jobs].find(([, entry]) => entry.job.status !== "running");
      if (!finished)
        throw Error("Character Browser is busy. Try again shortly.");
      jobs.delete(finished[0]);
    }
    if (kind === "inspect" || datacatBook) {
      const gate = downloadSafety().reserve(site);
      if (!gate.allowed)
        return { safetyWait: true, safety: gate.safety };
    }
    const job = { id: randomUUID10(), operation: body.operation, status: "running", createdAt: Date.now(), message: body.operation.endsWith("-login") ? body.remoteLogin === true && !body.desktopLogin ? "Complete sign-in in the panel." : "Complete sign-in on the computer running Lumiverse." : catalog ? `Loading ${directSource === "saucepan" ? "Saucepan" : directSource === "datacat" ? "Datacat" : body.operation === "chub-browse" ? "Chub.ai" : "JanitorAI"} cards\u2026` : chubBook || saucepanBook || datacatBook ? "Loading lorebook data\u2026" : lorebook ? "Loading " + lorebook.kind + " page\u2026" : infoId ? "Loading character page\u2026" : "Starting extraction\u2026" };
    if (kind === "inspect")
      job.download = { source: site, name: typeof body.cardName === "string" && body.cardName.trim().slice(0, 300) || chubId || directId || url || "Card" };
    if (job.download && (chubId || directId || url)) {
      job.download.key = site + "/" + (chubId || directId || url).toLowerCase();
      if (body.queueTicket)
        job.queueTicket = body.queueTicket;
    }
    const remote = body.remoteLogin === true && (body.operation.endsWith("-login") || body.operation === "datacat-verify") ? loginViews.create(user, site, () => {
      job.cancelRequested = true;
    }, body.desktopLogin === true) : undefined;
    const readHandle = readOnly && body.readKey ? processing.begin(user, body._client, body.readKey) : undefined;
    jobs.set(job.id, { user, job });
    holdResources(resources);
    const keepCapture = (capture) => {
      lifetime.assertActive();
      if (job.cancelRequested)
        return;
      assertDownload();
      if (!(typeof capture.siteTitle === "string" && capture.siteTitle.trim()) && typeof body.cardName === "string" && body.cardName.trim())
        capture.siteTitle = body.cardName.trim();
      if (job.download)
        job.download.name = captureDisplayName(capture);
      capture.downloadTicket = body.queueTicket;
      capture.queuedAt = body.queuedAt || job.createdAt;
      writeJson(user, `captures/${capture.id}.json`, capture);
      job.captureId = capture.id;
      if (site !== "janitor") {
        job.phase = "downloaded";
        job.message = "Waiting for Lumiverse to save\u2026";
      }
    };
    if (!cachedInfo && sites.includes("janitor"))
      janitorOwner = user;
    const run = async () => {
      if (catalog && body.refresh === true) {
        previewCache.clear(user, site);
        catalogLorebooks.clear(user, site);
        const prefix = user + ":" + new URL(catalog.url).origin + "/";
        for (const key of catalogCache.keys())
          if (key.startsWith(prefix))
            catalogCache.delete(key);
      }
      const chub = directSourcesFor(user).chub;
      if (cachedInfo) {
        job.info = cachedInfo;
      } else if (body.operation === "accounts-check") {
        job.message = "Checking site accounts\u2026";
        const sources = directSourcesFor(user);
        await Promise.all([sources.access.account("chub"), sources.access.account("saucepan"), (async () => {
          const linked = await sources.client.status().catch(() => accountStatus("datacat", "error"));
          if (linked)
            saveAccount(user, linked);
          else
            await sources.access.account("datacat");
        })(), (async () => {
          await (await extractorFor(user)).account();
        })()]);
        job.accounts = accountsFor(user);
      } else if (body.operation.endsWith("-login")) {
        previewCache.clear(user, site);
        if (body.operation === "janitor-login")
          await (await extractorFor(user)).login(remote?.hook);
        else
          await directSourcesFor(user).access.login(body.operation.split("-")[0], (message) => {
            job.message = message;
          }, remote?.hook);
        lifetime.assertActive();
        job.accounts = accountsFor(user);
        if (job.accounts.some((account) => account.source === site && account.state === "signed_in"))
          downloadSafety().verified(site);
        for (const key of catalogCache.keys())
          if (key.startsWith(user + ":"))
            catalogCache.delete(key);
      } else if (directSource && !saucepanBook && !datacatBook) {
        const sources = directSourcesFor(user), adapter = sources[directSource];
        if (body.operation.endsWith("-browse")) {
          const key = user + ":" + catalogCacheKey(catalog) + (directSource === "datacat" ? "#nsfw=" + Number(catalog.nsfw) : ""), cached = catalogCache.get(key);
          if (cached && Date.now() - cached.at < 120000)
            job.catalog = cached.result;
          else {
            job.catalog = await adapter.browse(body);
            catalogCache.set(key, { at: Date.now(), result: job.catalog });
            while (catalogCache.size > 20)
              catalogCache.delete(catalogCache.keys().next().value);
          }
          if (directSource === "datacat") {
            const cards = job.catalog.cards.map((card) => ({ ...card, ...tagCache.peek(user, card.id) }));
            job.catalog = { ...job.catalog, tags: catalog.tags, cards };
          }
        } else if (body.operation.endsWith("-info")) {
          const includeNsfw = readJson(user, "browser-filters.json", {}).includeNsfw === true;
          job.info = await previewCache.read({ user, source: directSource, id: directId, includeNsfw }, () => directSource === "datacat" ? sources.datacat.info(directId, includeNsfw, true) : sources.saucepan.info(directId, includeNsfw), body.refresh === true, currentReadWork().signal);
          if (directSource === "saucepan")
            job.info.includeNsfw = includeNsfw;
        } else if (body.operation.endsWith("-inspect")) {
          keepCapture(await adapter.extract(directId));
        } else {
          await sources.access.connect(directSource, directId, (message) => {
            job.message = message;
          }, remote?.hook);
          if (directSource === "saucepan")
            sources.saucepan.clearGalleryCache();
          for (const key of catalogCache.keys())
            if (key.startsWith(user + ":"))
              catalogCache.delete(key);
        }
        lifetime.assertActive();
      } else if (datacatBook) {
        job.info = await directSourcesFor(user).datacat.lorebookPage(datacatBook.path, datacatBook.id);
        lifetime.assertActive();
      } else if (saucepanBook) {
        job.info = await directSourcesFor(user).saucepan.lorebookPage(saucepanBook.path, saucepanBook.id);
        lifetime.assertActive();
      } else if (chubBook) {
        job.info = await chub.lorebookPage(chubBook.path, chubBook.id);
        lifetime.assertActive();
      } else if (lorebook) {
        job.info = await (await extractorFor(user)).lorebookPage(lorebook.url, lorebook.id, (message) => {
          job.message = message;
        }, lorebook.kind);
        lifetime.assertActive();
      } else if (infoId) {
        job.info = await previewCache.read({ user, source: infoSource, id: infoId, includeNsfw: readJson(user, "browser-filters.json", {}).includeNsfw === true }, async () => infoSource === "chub" ? chub.info(infoId) : (await extractorFor(user)).info(infoId, (message) => {
          job.message = message;
        }), body.refresh === true, currentReadWork().signal);
        lifetime.assertActive();
      } else if (url || chubId) {
        const progress = (message) => {
          job.message = message;
        };
        const capture = chubId ? await chub.extract(chubId) : await (await extractorFor(user)).extract(url, progress);
        keepCapture(capture);
      } else if (catalog) {
        const key = user + ":" + catalogCacheKey(catalog), cached = catalogCache.get(key);
        if (cached && Date.now() - cached.at < 120000)
          job.catalog = cached.result;
        else {
          job.catalog = body.operation === "chub-browse" ? await chub.browse(body) : await (await extractorFor(user)).browse(catalog, (message) => {
            job.message = message;
          });
          catalogCache.set(key, { at: Date.now(), result: job.catalog });
          while (catalogCache.size > 20)
            catalogCache.delete(catalogCache.keys().next().value);
        }
      } else {
        const extractor = await extractorFor(user);
        await extractor.login();
        for (const key of catalogCache.keys())
          if (key.startsWith(user + ":"))
            catalogCache.delete(key);
      }
      if (readOnly) {
        assertReadActive();
        if (accountGeneration(user, site) !== generation)
          throw Error("The site account changed. Reopen this card.");
      }
      if (job.info && !lorebook && !chubBook && !saucepanBook && !datacatBook) {
        const id = site === "janitor" ? janitorUrl(job.info.url).id : infoId || directId;
        job.info.mediaCardId = id;
        job.info.mediaBadge = observedMedia(user, site, id, infoMedia(job.info));
      }
      if (job.catalog) {
        job.catalog = { ...job.catalog, cards: job.catalog.cards.map((card) => ({
          ...card,
          mediaBadge: (card.mediaBadge || 0) | (card.hasGallery ? 1 /* Gallery */ : 0) | observedMedia(user, site, card.id)
        })) };
      }
      job.status = job.cancelRequested ? "canceled" : job.phase === "downloaded" ? "running" : "done";
    };
    const execute = () => job.download || datacatBook ? runDownload(site, () => !!job.cancelRequested, async () => {
      try {
        return await run();
      } catch (error) {
        lifetime.assertActive();
        throw error;
      }
    }) : run();
    const completion = runReadWork({ priority: readOnly ? kind === "info" ? "interactive" : "browse" : job.download ? "download" : "interactive", signal: readHandle?.signal, yieldable: readOnly && !!catalog }, execute).catch((error) => {
      if (readHandle?.signal.aborted) {
        job.status = "canceled";
        return;
      }
      if (readOnly && catalog && error?.code === "READ_DEFERRED") {
        job.status = "deferred";
        return;
      }
      if (job.cancelRequested) {
        job.status = "canceled";
        return;
      }
      if (error?.code === "DOWNLOAD_INTERRUPTED") {
        job.status = "interrupted";
        job.error = error.message;
        return;
      }
      job.status = "failed";
      job.error = String(error.message || error);
      if (job.captureId) {
        job.saveError = job.error;
        job.phase = "attention";
        return;
      }
      if ((body.operation === "datacat-inspect" || datacatBook) && error.code === "DATACAT_VERIFICATION_REQUIRED") {
        job.verificationRequired = true;
        job.retryPath = datacatBook?.path ?? directId;
        if (datacatBook)
          job.error = "Datacat requires download verification. Use Verify downloads in the Datacat account panel, then retry this lorebook.";
      } else if (job.download) {
        try {
          recordOutcome(user, { ...job.download, id: "job-" + job.id, downloadTicket: job.queueTicket, status: "download-failed" });
        } catch {
          job.error += " The download failure could not be recorded in History.";
        }
      }
    }).finally(() => {
      remote?.finish();
      readHandle?.close();
      job.finishedAt = Date.now();
      releaseResources(resources);
      if (![...sourceJobKinds, "favorite", "scan"].some((kind) => busyResources.has("janitor:" + kind)))
        janitorOwner = null;
    });
    if (readOnly && (body.inlineCatalog === true || body.inlineInfo === true || cachedInfo)) {
      let timer;
      try {
        await Promise.race([completion, new Promise((resolve) => {
          timer = setTimeout(resolve, 300);
        })]);
      } finally {
        clearTimeout(timer);
      }
    }
    return { ...job, ...remote ? { loginView: remote.access } : {} };
  }
  throw Error("Unsupported native source request.");
}
function readyDownloads(user) {
  return [...jobs.values()].filter((row) => row.user === user && row.job.phase === "downloaded").map((row) => ({ ...row.job }));
}
function markSaved(user, id, receipt) {
  const entry = jobs.get(id);
  if (!entry || entry.user !== user)
    return;
  const job = entry.job;
  if (job.captureId !== receipt.captureId)
    throw Error("Wrong save receipt");
  job.saved = receipt.status === "done";
  job.saveStatus = receipt.status;
  job.saveError = receipt.error;
  job.status = "done";
  job.phase = job.saved ? "saved" : "attention";
}

// helper/src/native-browser.ts
import { existsSync as existsSync7 } from "fs";

// helper/src/native-lock.ts
import { mkdirSync as mkdirSync8, readFileSync as readFileSync4, writeFileSync as writeFileSync5, unlinkSync as unlinkSync4 } from "fs";
import { join as join11 } from "path";
function acquireNativeLock(root, account, sessionId) {
  const dir = join11(root, "locks");
  mkdirSync8(dir, { recursive: true });
  const path = join11(dir, account + ".json");
  const owns = () => {
    try {
      return JSON.parse(readFileSync4(path, "utf8")).sessionId === sessionId;
    } catch {
      return false;
    }
  };
  const claim = () => writeFileSync5(path, JSON.stringify({ pid: process.pid, sessionId }), { flag: "wx", mode: 384 });
  try {
    claim();
  } catch (error) {
    if (error.code !== "EEXIST")
      throw error;
    let prior;
    try {
      prior = JSON.parse(readFileSync4(path, "utf8"));
    } catch {
      throw Error("Native profile lock is unreadable. Restore or inspect it before starting.");
    }
    if (!Number.isInteger(prior.pid) || prior.pid <= 0)
      throw Error("Invalid native profile lock.");
    let alive = true;
    try {
      process.kill(prior.pid, 0);
    } catch (e) {
      if (e.code === "ESRCH")
        alive = false;
    }
    if (alive)
      throw Object.assign(Error("This account already has a native extractor running. Wait for it to stop."), { code: "NATIVE_PROFILE_BUSY" });
    if (readFileSync4(path, "utf8") !== JSON.stringify(prior))
      throw Error("Native profile lock changed. Retry.");
    unlinkSync4(path);
    claim();
  }
  return () => {
    if (owns())
      unlinkSync4(path);
  };
}

// helper/src/native-browser-process.ts
import { spawn } from "child_process";
import { mkdirSync as mkdirSync9, mkdtempSync, rmSync as rmSync2, renameSync as renameSync5, existsSync as existsSync6 } from "fs";
import { join as join12, resolve as resolve2, relative, dirname as dirname2, isAbsolute } from "path";
import { fileURLToPath } from "url";
async function installBrowserProcess(root, build, signal, progress) {
  signal.throwIfAborted();
  const base = resolve2(root, "browser-installs");
  mkdirSync9(base, { recursive: true });
  const stage = mkdtempSync(join12(base, "setup-"));
  const temp = join12(stage, "tmp");
  mkdirSync9(temp);
  try {
    let versionPath = "", failure = "";
    await new Promise((done, reject) => {
      const child = spawn(process.execPath, [fileURLToPath(new URL("./native-browser-worker.mjs", import.meta.url)), build], {
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, LOCALAPPDATA: join12(stage, "cache"), XDG_CACHE_HOME: join12(stage, "cache"), HOME: join12(stage, "home"), TMPDIR: temp, TEMP: temp, TMP: temp }
      });
      let buffered = "", expired = false;
      const abort = () => {
        child.kill("SIGKILL");
      };
      const timer = setTimeout(() => {
        expired = true;
        abort();
      }, 15 * 60 * 1000);
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted)
        abort();
      child.stdout.on("data", (chunk) => {
        buffered += String(chunk);
        let end;
        while ((end = buffered.indexOf(`
`)) >= 0) {
          const line = buffered.slice(0, end);
          buffered = buffered.slice(end + 1);
          if (!line.startsWith("CARD_PULLS_SETUP "))
            continue;
          try {
            const value = JSON.parse(line.slice(17));
            if (value.complete)
              versionPath = value.complete;
            else if (value.error)
              failure = value.error;
            else if (["preparing", "downloading", "installing"].includes(value.phase))
              progress(value);
          } catch {}
        }
        if (buffered.length > 8192)
          buffered = "";
      });
      child.stderr.on("data", () => {});
      child.once("error", (error) => {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        reject(error);
      });
      child.once("close", (code) => {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        if (signal.aborted)
          reject(signal.reason);
        else if (expired)
          reject(Error("Browser installation timed out. Please retry."));
        else if (code !== 0 || !versionPath)
          reject(Error(failure || "Browser installation failed. Please retry."));
        else
          done();
      });
    });
    signal.throwIfAborted();
    const { INSTALL_DIR } = await import("camoufox/dist/paths.js");
    const source = resolve2(stage, versionPath), rel = relative(stage, source);
    if (!rel || rel.startsWith("..") || isAbsolute(rel) || !existsSync6(join12(source, "version.json")))
      throw Error("Invalid browser installation result.");
    const segments = rel.split(/[\\/]/), index = segments.lastIndexOf("browsers");
    if (index < 0 || segments.length !== index + 3)
      throw Error("Invalid browser version directory.");
    const target = resolve2(INSTALL_DIR, ...segments.slice(index));
    const targetRel = relative(resolve2(INSTALL_DIR), target);
    if (targetRel.startsWith("..") || isAbsolute(targetRel))
      throw Error("Invalid browser destination.");
    mkdirSync9(dirname2(target), { recursive: true });
    if (existsSync6(target))
      rmSync2(target, { recursive: true, force: true });
    renameSync5(source, target);
  } finally {
    const rel = relative(base, stage);
    if (rel && !rel.startsWith("..") && !isAbsolute(rel))
      rmSync2(stage, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

// helper/src/browser-integrity.ts
var VERIFIED_BROWSER_BUILD = "158.0.1-beta.41";

// helper/src/native-browser.ts
var build = VERIFIED_BROWSER_BUILD;
function createBrowserSetup(root, sessionId, deps) {
  const dependencies = deps ?? {
    async installed() {
      const { selectedLaunchPath } = await import("camoufox/dist/pkgman.js");
      try {
        return existsSync7(selectedLaunchPath(build));
      } catch {
        return false;
      }
    },
    install: (signal, progress) => installBrowserProcess(root, build, signal, progress),
    lock: () => acquireNativeLock(root, "browser-setup", sessionId)
  };
  let pending, error, stopped = false, controller, progress;
  async function status() {
    return { browserReady: !pending && await dependencies.installed(), browserSetup: { status: pending ? controller?.signal.aborted ? "canceling" : "installing" : error ? "failed" : "idle", ...pending ? progress : {}, ...error ? { error } : {} } };
  }
  async function start() {
    if (stopped)
      throw Error("Native extractor is stopping.");
    if (pending)
      return status();
    controller = new AbortController;
    const signal = controller.signal;
    error = undefined;
    progress = { phase: "preparing" };
    pending = (async () => {
      let release;
      try {
        error = undefined;
        if (await dependencies.installed())
          return;
        signal.throwIfAborted();
        release = dependencies.lock();
        if (stopped)
          throw Error("Native extractor is stopping.");
        if (!await dependencies.installed())
          await dependencies.install(signal, (value) => {
            if (!signal.aborted)
              progress = value;
          });
        signal.throwIfAborted();
        if (!await dependencies.installed())
          throw Error("Browser setup finished without a usable browser. Retry setup.");
      } catch (cause) {
        if (!signal.aborted)
          error = cause?.message || "Browser setup failed.";
      } finally {
        release?.();
      }
    })().finally(() => {
      pending = undefined;
      progress = undefined;
    });
    return status();
  }
  async function cancel() {
    controller?.abort();
    await pending;
    return status();
  }
  return { status, start, cancel, async stop() {
    stopped = true;
    await cancel();
  }, busy: () => !!pending };
}

// helper/src/native-service.ts
var import_package3 = __toESM(require_package(), 1);

// helper/src/native-credentials.ts
var failedMessage = "Lumiverse could not save the site credentials. Reconnect Character Browser and try again.";
function createNativeCredentials(sessionId, legacy, removeLegacy, timeoutMs = 30000) {
  let records, stopped = false, sequence = 0;
  const pending = new Map, failed = new Set;
  function check(source) {
    if (stopped || !records)
      throw Error("Native credential storage is not ready.");
    if (source && failed.has(source))
      throw Error(failedMessage);
  }
  return {
    migration() {
      return { version: 1, sessionId, values: { ...legacy } };
    },
    activate(message) {
      if (stopped || records || message?.sessionId !== sessionId || !credentialRecords(message.records))
        throw Error("Invalid credential initialization.");
      removeLegacy();
      records = structuredClone(message.records);
      for (const source of credentialSources)
        legacy[source] = null;
    },
    async get(source) {
      check(source);
      return records[source].value;
    },
    async put(source, value) {
      check(source);
      if (!credentialValue(value))
        throw Error("Invalid site credentials.");
      if (pending.has(source))
        throw Error("Site credentials are already being updated.");
      const request = { sessionId, id: ++sequence, source, revision: records[source].revision, value };
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(source);
          failed.add(source);
          reject(Error(failedMessage));
        }, timeoutMs);
        pending.set(source, { request, resolve, reject, timer });
      });
    },
    writes() {
      return [...pending.values()].map((row) => ({ ...row.request }));
    },
    acknowledge(message) {
      check();
      const row = pending.get(message?.source);
      if (!row || message.sessionId !== sessionId || message.id !== row.request.id || !message.error && message.revision !== row.request.revision + 1)
        throw Error("Invalid credential acknowledgement.");
      clearTimeout(row.timer);
      pending.delete(row.request.source);
      if (message.error) {
        failed.add(row.request.source);
        row.reject(Error(failedMessage));
      } else {
        records[row.request.source] = { revision: message.revision, value: row.request.value };
        row.resolve();
      }
    },
    get ready() {
      return !!records && !stopped;
    },
    get pending() {
      return pending.size;
    },
    stop() {
      stopped = true;
      records = undefined;
      for (const source of credentialSources)
        legacy[source] = null;
      for (const row of pending.values()) {
        clearTimeout(row.timer);
        row.reject(Error("Credential session is closed."));
      }
      pending.clear();
      failed.clear();
    }
  };
}

// extension/shared/browser-benchmark.ts
function isCurrentBenchmarkReport(report) {
  const value = report;
  return value?.format === 1 && value.fixtureVersion === 1 && Array.isArray(value.modes) && value.modes.length === 1 && value.modes[0]?.mode === "performance" && Array.isArray(value.runOrder) && value.runOrder.length === 1 && value.runOrder[0] === "performance";
}
function isSavedBenchmarkReport(report) {
  if (isCurrentBenchmarkReport(report))
    return true;
  const value = report;
  return value?.format === 1 && value.fixtureVersion === 1 && Array.isArray(value.modes) && value.modes.length === 2 && value.modes.some((row) => row?.mode === "performance") && value.modes.some((row) => row?.mode === "efficiency");
}
var benchmarkActive = (state) => state.status === "running" || state.status === "canceling";
function benchmarkSamples(values) {
  if (!values.length || values.some((value) => !Number.isFinite(value) || value < 0))
    throw Error("Invalid benchmark timings.");
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return { count: sorted.length, medianMs: Math.round(sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2), p95Ms: Math.round(sorted[Math.ceil(sorted.length * 0.95) - 1]) };
}

// helper/src/browser-benchmark.ts
import { spawn as spawn2 } from "child_process";
import { mkdirSync as mkdirSync10, mkdtempSync as mkdtempSync2, rmSync as rmSync3 } from "fs";
import { join as join13, resolve as resolve3, relative as relative2, isAbsolute as isAbsolute2 } from "path";
import { fileURLToPath as fileURLToPath2 } from "url";
async function runBenchmarkProcess(root, signal, progress) {
  signal.throwIfAborted();
  const base = resolve3(root, "benchmarks");
  mkdirSync10(base, { recursive: true });
  const directory = mkdtempSync2(join13(base, "run-"));
  try {
    return await new Promise((done, reject) => {
      const child = spawn2(process.execPath, [fileURLToPath2(new URL("./native-runner.mjs", import.meta.url)), "--card-pulls-benchmark", directory], {
        windowsHide: true,
        detached: process.platform !== "win32",
        stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, CARD_PULLS_RUNTIME_ROOT: directory, CARD_PULLS_DATA_DIR: join13(directory, "data") }
      });
      let buffered = "", result, failure = "", expired = false, forced;
      const force = () => {
        if (!child.pid)
          return;
        if (process.platform === "win32") {
          const kill = spawn2("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
          kill.on("error", () => {
            child.kill("SIGKILL");
          });
        } else {
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch {
            child.kill("SIGKILL");
          }
        }
      };
      const abort = () => {
        if (forced)
          return;
        child.stdin.write(`cancel
`);
        forced = setTimeout(force, 1e4);
      };
      child.stdin.on("error", () => {});
      const deadline = setTimeout(() => {
        expired = true;
        abort();
      }, 4 * 60 * 1000);
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted)
        abort();
      const finish = () => {
        clearTimeout(deadline);
        clearTimeout(forced);
        signal.removeEventListener("abort", abort);
      };
      child.stdout.on("data", (chunk) => {
        buffered += String(chunk);
        let end;
        while ((end = buffered.indexOf(`
`)) >= 0) {
          const line = buffered.slice(0, end);
          buffered = buffered.slice(end + 1);
          if (!line.startsWith("CARD_PULLS_BENCHMARK "))
            continue;
          try {
            const value = JSON.parse(line.slice("CARD_PULLS_BENCHMARK ".length));
            if (isCurrentBenchmarkReport(value.report))
              result = value.report;
            else if (typeof value.error === "string")
              failure = value.error.slice(0, 400);
            else if (Number.isFinite(value.progress) && typeof value.phase === "string")
              progress({ progress: Math.max(0, Math.min(100, value.progress)), phase: value.phase.slice(0, 160) });
          } catch {}
        }
        if (buffered.length > 64000)
          buffered = "";
      });
      child.stderr.on("data", () => {});
      child.once("error", (error) => {
        finish();
        reject(error);
      });
      child.once("close", (code) => {
        finish();
        if (signal.aborted)
          reject(signal.reason ?? Error("Benchmark canceled."));
        else if (expired)
          reject(Error("Benchmark timed out. Its test browser was stopped."));
        else if (code !== 0 || !result)
          reject(Error(failure || "Benchmark did not finish. Retry after closing other applications."));
        else
          done(result);
      });
    });
  } finally {
    const path = resolve3(directory), rel = relative2(base, path);
    if (rel && !rel.startsWith("..") && !isAbsolute2(rel))
      rmSync3(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
  }
}
function createBrowserBenchmark(root, sessionId, deps) {
  let state = { status: "idle", progress: 0, phase: "Ready", report: deps.load() }, pending, controller, stopped = false;
  const snapshot = () => structuredClone(state);
  function start() {
    if (stopped)
      throw Error("Native extractor is stopping.");
    if (pending)
      return snapshot();
    if (deps.busy())
      throw Error("Finish current Character Browser actions before starting the benchmark.");
    state = { status: "running", progress: 0, phase: "Preparing local benchmark", report: state.report };
    controller = new AbortController;
    const signal = controller.signal;
    pending = (async () => {
      let release, otherActivity = false;
      try {
        if (!await deps.available())
          throw Error("Install browser integration in Character Browser settings before benchmarking.");
        signal.throwIfAborted();
        try {
          release = deps.lock ? deps.lock() : acquireNativeLock(root, "browser-benchmark", sessionId);
        } catch (error) {
          if (error?.code === "NATIVE_PROFILE_BUSY")
            throw Error("Another browser benchmark is running on this server. Try again when it finishes.");
          throw error;
        }
        const report = await (deps.run ?? ((signal, progress) => runBenchmarkProcess(root, signal, progress)))(signal, (event) => {
          otherActivity ||= deps.busy();
          if (signal.aborted)
            return;
          if ("progress" in event) {
            state.progress = event.progress;
            state.phase = event.phase;
          }
        });
        signal.throwIfAborted();
        report.otherActivityDetected ||= otherActivity || deps.busy();
        deps.save(report);
        state = { status: "complete", progress: 100, phase: "Benchmark complete", report };
      } catch (error) {
        state = { ...state, status: signal.aborted ? "canceled" : "failed", phase: signal.aborted ? "Benchmark canceled" : "Benchmark failed", error: signal.aborted ? undefined : String(error?.message || error).slice(0, 400) };
      } finally {
        release?.();
      }
    })().finally(() => {
      pending = undefined;
    });
    return snapshot();
  }
  return { start, status: snapshot, busy: () => !!pending, cancel() {
    if (benchmarkActive(state)) {
      state.status = "canceling";
      state.phase = "Stopping the test browser\u2026";
      controller?.abort(Error("Benchmark canceled."));
    }
    return snapshot();
  }, async stop() {
    stopped = true;
    this.cancel();
    await pending;
  } };
}

// helper/src/browser-benchmark-runner.ts
import { cpus, totalmem } from "os";
import { join as join14 } from "path";
import { deflateSync } from "zlib";
var import_capture2 = __toESM(require_capture(), 1);

// helper/src/benchmark-resources.ts
import { execFile } from "child_process";
import { promisify } from "util";
var exec = promisify(execFile);
function processTree(rows, root, excluded = []) {
  const omitted = new Set(excluded), ids = new Set([root]);
  for (let changed = true;changed; ) {
    changed = false;
    for (const row of rows)
      if (omitted.has(row.parent) && !omitted.has(row.id)) {
        omitted.add(row.id);
        changed = true;
      }
  }
  for (let changed = true;changed; ) {
    changed = false;
    for (const row of rows)
      if (ids.has(row.parent) && !ids.has(row.id) && !omitted.has(row.id)) {
        ids.add(row.id);
        changed = true;
      }
  }
  return rows.filter((row) => ids.has(row.id) && !omitted.has(row.id));
}
function cpuTimeMs(text) {
  const match = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/.exec(text.trim());
  if (!match)
    throw Error("Unsupported process CPU time.");
  return (+(match[1] || 0) * 86400 + +(match[2] || 0) * 3600 + +match[3] * 60 + +match[4]) * 1000;
}
async function sampleTree() {
  if (process.platform === "win32") {
    const script = "$rows=Get-CimInstance Win32_Process; [pscustomobject]@{sampler=$PID; rows=@($rows | ForEach-Object { [pscustomobject]@{id=$_.ProcessId;parent=$_.ParentProcessId;memory=[double]$_.PrivatePageCount;cpuMs=([double]$_.KernelModeTime+[double]$_.UserModeTime)/10000} })} | ConvertTo-Json -Compress -Depth 4";
    const { stdout } = await exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, timeout: 5000, maxBuffer: 2000000 });
    const parsed = JSON.parse(stdout);
    return processTree(parsed.rows, process.pid, [parsed.sampler]);
  }
  if (!["linux", "darwin"].includes(process.platform))
    throw Error("Process metrics unavailable.");
  const command = exec("ps", ["-axo", "pid=,ppid=,rss=,time="], { timeout: 5000, maxBuffer: 2000000 });
  const { stdout } = await command;
  const rows = stdout.trim().split(`
`).map((line) => {
    const [id, parent, rss, cpu] = line.trim().split(/\s+/);
    return { id: +id, parent: +parent, memory: +rss * 1024, cpuMs: cpuTimeMs(cpu) };
  });
  return processTree(rows, process.pid, command.child.pid ? [command.child.pid] : []);
}
function createResourceSampler(read = sampleTree, now = performance.now.bind(performance)) {
  let stopped = false, timer, pending;
  let samples = 0, failures = 0, peak = 0, last = 0, cpu = 0, processes = 0, firstAt = 0, lastAt = 0, activeCpuPercent = null;
  const seen = new Map;
  let result;
  const take = () => pending ??= (async () => {
    try {
      const rows = await read();
      if (!rows.some((row) => row.id === process.pid))
        throw Error("Missing benchmark process.");
      const at = now();
      if (!samples)
        firstAt = at;
      lastAt = at;
      last = rows.reduce((n, row) => n + row.memory, 0);
      peak = Math.max(peak, last);
      processes = Math.max(processes, rows.length);
      for (const row of rows) {
        const previous = seen.get(row.id);
        cpu += Math.max(0, row.cpuMs - (previous ?? (samples ? 0 : row.cpuMs)));
        seen.set(row.id, row.cpuMs);
      }
      samples++;
    } catch {
      failures++;
    }
  })().finally(() => {
    pending = undefined;
  });
  async function loop() {
    await take();
    if (!stopped)
      timer = setTimeout(loop, 1000);
  }
  return {
    async start() {
      await take();
      if (!stopped)
        timer = setTimeout(loop, 1000);
    },
    async beginIdle() {
      await take();
      if (samples > 1 && lastAt > firstAt)
        activeCpuPercent = Math.round(cpu / (lastAt - firstAt) * 1000) / 10;
    },
    stop() {
      return result ??= (async () => {
        stopped = true;
        clearTimeout(timer);
        await pending;
        await take();
        if (!samples)
          return null;
        return { samples, memoryKind: process.platform === "win32" ? "private-bytes" : "rss", peakMemoryBytes: peak, idleMemoryBytes: last, cpuMs: Math.round(cpu), averageCpuPercent: lastAt > firstAt ? Math.round(cpu / (lastAt - firstAt) * 1000) / 10 : 0, activeCpuPercent, peakProcesses: processes, unavailableSamples: failures };
      })();
    }
  };
}

// helper/src/browser-benchmark-runner.ts
var import_package2 = __toESM(require_package(), 1);
function benchmarkFixture() {
  const crc = (bytes) => {
    let crc = 4294967295;
    for (const value of bytes) {
      crc ^= value;
      for (let i = 0;i < 8; i++)
        crc = crc >>> 1 ^ (crc & 1 ? 3988292384 : 0);
    }
    return (crc ^ 4294967295) >>> 0;
  };
  const chunk = (name, bytes) => {
    const body = Buffer.concat([Buffer.from(name), bytes]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(bytes.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), out.length - 4);
    return out;
  };
  const images = Array.from({ length: 24 }, (_, index) => {
    const width = 256, height = 320, raw = Buffer.alloc(height * (width * 3 + 1)), header = Buffer.alloc(13);
    header.writeUInt32BE(width);
    header.writeUInt32BE(height, 4);
    header[8] = 8;
    header[9] = 2;
    for (let y = 0;y < height; y++) {
      raw[y * (width * 3 + 1)] = 1;
      for (let x = 0;x < width; x++) {
        const offset = y * (width * 3 + 1) + 1 + x * 3;
        raw[offset] = (x + index * 17) % 256 - (x ? (x - 1 + index * 17) % 256 : 0) & 255;
        raw[offset + 1] = x ? 0 : (y + index * 23) % 256;
        raw[offset + 2] = (x + y + index * 7) % 256 - (x ? (x - 1 + y + index * 7) % 256 : 0) & 255;
      }
    }
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]).toString("base64");
  });
  return '<!doctype html><html><meta charset="utf-8"><title>Character Browser benchmark fixture</title><style>body{font:16px sans-serif;background:#17121f;color:#eee;margin:24px}main{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}article{padding:12px;background:#292334;border-radius:12px}img{width:100%;height:180px;object-fit:cover}</style><h1>Local test cards</h1><main>' + images.map((png, i) => `<article><img alt="Test artwork ${i + 1}" src="data:image/png;base64,${png}"><h2>Test card ${i + 1}</h2><p>Generated benchmark content. No account data.</p></article>`).join("") + "</main></html>";
}
var wait = (ms, signal) => new Promise((resolve, reject) => {
  signal.throwIfAborted();
  const abort = () => {
    clearTimeout(timer);
    reject(signal.reason);
  };
  const timer = setTimeout(() => {
    signal.removeEventListener("abort", abort);
    resolve();
  }, ms);
  signal.addEventListener("abort", abort, { once: true });
});
var gate = () => {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
};
async function runBrowserBenchmark(directory, signal, emit) {
  const started = performance.now(), startedAt = new Date().toISOString(), fixture = benchmarkFixture();
  const mode = "performance";
  let result;
  signal.throwIfAborted();
  const progress = (value, phase) => emit({ progress: Math.round(value), phase });
  progress(0, "Starting a fresh test browser");
  let context, closed = false, peakTabs = 0, scanResumes = 0;

  class FixtureManager extends import_capture2.default.BrowserManager {
    async ensureStarted(browserMode) {
      const ctx = await super.ensureStarted(browserMode);
      if (context !== ctx) {
        context = ctx;
        closed = false;
        ctx.on("close", () => {
          closed = true;
        });
        await ctx.route("**/*", (route) => route.request().resourceType() === "document" && route.request().method() === "GET" ? route.fulfill({ contentType: "text/html", body: fixture }) : route.abort());
      }
      return ctx;
    }
  }
  const sampler = createResourceSampler();
  await sampler.start();
  const engine = new NativeExtractor(join14(directory, mode), { capture: { ...import_capture2.default, BrowserManager: FixtureManager } }, processingPolicy.browserIdleMs, undefined, undefined, false, "benchmark");
  const read = (lane, action, override, yieldable = false) => runReadWork({ priority: lane === "info" ? "interactive" : "browse", signal: override ? AbortSignal.any([signal, override]) : signal, yieldable }, () => engine.readPage("https://janitorai.com/", () => {}, async (page) => {
    peakTabs = Math.max(peakTabs, context.pages().length);
    return action(page);
  }, false, false, lane));
  const render = async (page) => {
    const count = await page.evaluate(async () => {
      await Promise.all([...document.images].map((image) => image.decode()));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return document.querySelectorAll("article").length;
    });
    if (count !== 24)
      throw Error("The benchmark page did not load correctly.");
  };
  try {
    const cold = performance.now();
    await read("browse", render);
    const startupMs = Math.round(performance.now() - cold);
    progress(12, "Measuring repeat loads");
    const warm = [], duringScan = [];
    for (let i = 0;i < 7; i++) {
      const at = performance.now();
      await read("info", render);
      warm.push(performance.now() - at);
      progress(12 + (i + 1) * 3, "Repeat load " + (i + 1) + " of 7");
    }
    for (let i = 0;i < 5; i++) {
      progress(35 + i * 5, "Preview during a scan " + (i + 1) + " of 5");
      const entered = gate();
      let attempts = 0;
      const scan = read("browse", async (page) => {
        attempts++;
        entered.resolve();
        await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 1200)));
      }, undefined, true);
      const settled = scan.then(() => ({ ok: true }), (error) => ({ ok: false, error }));
      await Promise.race([entered.promise, settled.then((result) => {
        if (!result.ok)
          throw result.error;
      })]);
      const at = performance.now();
      await read("info", render);
      duringScan.push(performance.now() - at);
      const outcome = await settled;
      if (!outcome.ok)
        throw outcome.error;
      scanResumes += Math.max(0, attempts - 1);
    }
    progress(62, "Canceling and reopening a preview");
    const cancellation = new AbortController, entered = gate();
    const obsolete = read("info", async (page) => {
      entered.resolve();
      await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 20000)));
    }, cancellation.signal).then(() => null, (error) => error);
    await Promise.race([entered.promise, obsolete.then((error) => {
      if (error)
        throw error;
    })]);
    const at = performance.now();
    cancellation.abort(canceledRead());
    const error = await obsolete;
    if (error?.code !== "READ_CANCELED")
      throw Error("Preview cancellation did not complete.");
    await read("info", render);
    const cancelAndReopenMs = Math.round(performance.now() - at);
    const idleAt = performance.now(), idleLimit = processingPolicy.browserIdleMs;
    await sampler.beginIdle();
    while (!closed && performance.now() - idleAt < idleLimit + 8000) {
      progress(66 + Math.min(30, (performance.now() - idleAt) / idleLimit * 30), "Checking idle cleanup \xB7 " + Math.ceil(Math.max(0, idleLimit - (performance.now() - idleAt)) / 1000) + "s");
      await wait(500, signal);
    }
    const idleClosed = closed, idleCloseMs = closed ? Math.round(performance.now() - idleAt) : null;
    await engine.closeBrowse();
    const resources = await sampler.stop();
    if (resources && !idleClosed)
      resources.idleMemoryBytes = null;
    result = { mode, startupMs, warm: benchmarkSamples(warm), duringScan: benchmarkSamples(duringScan), cancelAndReopenMs, scanResumes, peakTabs, idleClosed, idleCloseMs, resources };
  } finally {
    await engine.closeBrowse();
    await sampler.stop();
  }
  signal.throwIfAborted();
  const report = { format: 1, fixtureVersion: 1, version: import_package2.version, browserBuild: VERIFIED_BROWSER_BUILD, startedAt, elapsedMs: Math.round(performance.now() - started), environment: { platform: process.platform, arch: process.arch, logicalCpus: cpus().length, totalMemoryBytes: totalmem() }, runOrder: [mode], modes: [result], otherActivityDetected: false };
  progress(100, "Complete");
  emit({ report });
  return report;
}
async function benchmarkWorker(directory) {
  const controller = new AbortController;
  const stop = () => controller.abort(canceledRead());
  process.stdin.resume();
  process.stdin.on("data", stop);
  process.stdin.once("end", stop);
  process.once("SIGTERM", stop);
  const report = (value) => process.stdout.write("CARD_PULLS_BENCHMARK " + JSON.stringify(value) + `
`);
  try {
    await runBrowserBenchmark(directory, controller.signal, report);
  } catch (error) {
    report(controller.signal.aborted ? { canceled: true } : { error: String(error?.message || "Benchmark failed.").slice(0, 400) });
    process.exitCode = controller.signal.aborted ? 0 : 1;
  } finally {
    process.stdin.removeListener("data", stop);
    process.stdin.removeListener("end", stop);
    process.removeListener("SIGTERM", stop);
    process.stdin.pause();
  }
}

// helper/src/native-service.ts
function createSourceService(user, sessionId, root) {
  let stopped = false;
  const legacy = legacyCredentials(user);
  const credentials = createNativeCredentials(sessionId, legacy, () => removeLegacyCredentials(user, legacy));
  bindNativeCredentials(user, credentials);
  const browser = createBrowserSetup(root, sessionId);
  const benchmark = createBrowserBenchmark(root, sessionId, {
    available: async () => !browser.busy() && (await browser.status()).browserReady,
    busy: () => browser.busy() || nativeRuntimeState(user).active > 0,
    load: () => {
      try {
        const report = readJson(user, "browser-benchmark.json", undefined);
        return isSavedBenchmarkReport(report) ? report : undefined;
      } catch {
        return;
      }
    },
    save: (report) => writeJson(user, "browser-benchmark.json", report)
  });
  return {
    credentials,
    idle: () => !benchmark.busy() && !browser.busy() && !credentials.pending && nativeRuntimeState(user).active === 0,
    async source(path, data = {}) {
      if (stopped)
        throw Error("Native extractor is stopping.");
      if (path === "/browser-benchmark-status")
        return benchmark.status();
      if (path === "/browser-benchmark-start")
        return benchmark.start();
      if (path === "/browser-benchmark-cancel")
        return benchmark.cancel();
      if (path === "/native-health")
        return { version: import_package3.version, ...await browser.status(), mode: "native", extractionProfile: JANITOR_EXTRACTION_PROFILE };
      if (path === "/native-browser-setup")
        return browser.start();
      if (path === "/native-browser-cancel")
        return browser.cancel();
      if (path === "/heartbeat")
        return { protocol: 1, version: import_package3.version, instanceId: sessionId, ready: readyDownloads(user) };
      if (path === "/filters") {
        writeJson(user, "browser-filters.json", { includeNsfw: data.includeNsfw === true });
        return {};
      }
      if (path === "/claim-save") {
        const id = safeId(data.id), capture = readJson(user, "captures/" + id + ".json", null);
        if (!capture)
          throw Error("Capture no longer available.");
        assertLoreRecoveryIdle(user, id);
        if (data.fingerprint && data.fingerprint !== capture.fingerprint)
          throw Error("The extraction changed. Reopen its review before saving.");
        if (!readJson(user, "imports/" + id + ".json", null))
          writeJson(user, "imports/" + id + ".json", { captureId: id, status: "interrupted" });
        return {};
      }
      if (path === "/receipt") {
        const id = safeId(data.captureId);
        if (!["running", "done", "failed", "partial", "interrupted"].includes(data.status))
          throw Error("Invalid save receipt");
        writeJson(user, "imports/" + id + ".json", data);
        return {};
      }
      if (path === "/save-result") {
        markSaved(user, safeId(data.jobId), data.receipt);
        return {};
      }
      if (path === "/avatar") {
        const value = readJson(user, "captures/" + safeId(data.id) + ".json", null)?.character?.avatarBase64 || null;
        avatarInput(value);
        return value;
      }
      if (path === "/pending-captures") {
        const rows = await captures(user);
        return rows.filter((row) => row.source !== "janitor" && ["ready", "running", "interrupted"].includes(row.status)).map((row) => ({ captureId: row.id }));
      }
      return nativeSource(user, path, data);
    },
    async stop() {
      if (stopped)
        return;
      stopped = true;
      credentials.stop();
      await benchmark.stop();
      await browser.stop();
      await stopNativeRuntime(user);
    }
  };
}
export {
  benchmarkWorker,
  createSourceService
};
