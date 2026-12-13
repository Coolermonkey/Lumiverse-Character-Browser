'use strict';

const path = require('path');
const { launchJanitorBrowser, verifyInterception } = require('./browser.js');
const { pickChatPage, authedFetch, checkLogin } = require('./autotrigger');

const ORIGIN = 'https://janitorai.com';

/**
 * Pick the page to drive: prefer an open JanitorAI chat tab, then any
 * JanitorAI tab, then the first page (opening one if the context is empty).
 */
async function pickPage(context) {
  const chat = await pickChatPage(context);
  if (chat) return chat;
  return context.pages()[0] || (await context.newPage());
}

/** Readiness + whether a JanitorAI session is actually authenticated. */
async function getStatus(context) {
  if (!context) return { ready: false, loggedIn: false };
  const page = await pickPage(context);
  return { ready: true, loggedIn: await checkLogin(page) };
}

/**
 * Open the JanitorAI login page so the user can sign in interactively in the
 * real browser window — handling email/password, Google sign-in, Cloudflare
 * Turnstile etc. themselves. We don't automate credentials; instead, mirroring
 * GlazeFlutter's login sheet (which auto-closes once a session token appears),
 * we **poll [checkLogin] ourselves** for up to [waitMs] and resolve as soon as
 * the session is detected (or time out — the caller can just retry / run).
 */
async function openLogin(context, waitMs = 180000) {
  const page = await pickPage(context);
  if (await checkLogin(page)) return { ready: true, loggedIn: true };
  await page.goto(ORIGIN + '/login', { waitUntil: 'domcontentloaded' }).catch(() => {});
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    await page.waitForTimeout(1500);
    if (await checkLogin(page)) return { ready: true, loggedIn: true };
  }
  return { ready: true, loggedIn: false };
}

/**
 * Sign out of JanitorAI: clear cookies + site storage from the persistent
 * profile so the next status check reads as logged-out. Best-effort — the
 * persistent context writes the cleared state back to user-data/ on close.
 */
async function logout(context) {
  if (!context) return { ready: true, loggedIn: false };
  try {
    const page = await pickPage(context);
    if (!page.url().includes('janitorai.com')) {
      await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' }).catch(() => {});
    }
    await page.evaluate(() => {
      try { localStorage.clear(); } catch (_) { /* */ }
      try { sessionStorage.clear(); } catch (_) { /* */ }
    }).catch(() => {});
  } catch (_) { /* best effort */ }
  try { await context.clearCookies(); } catch (_) { /* */ }
  return { ready: true, loggedIn: false };
}

/** Throw a clear error if no JanitorAI session is active (à la Glaze's capture). */
async function requireLogin(context) {
  const page = await pickPage(context);
  // A freshly-relaunched window may still be on about:blank / mid-navigation,
  // where janitorai.com cookies + localStorage (and thus the session token)
  // aren't readable yet. Make sure we're actually on the origin and loaded
  // before deciding, and give the token a moment to become readable.
  if (!page.url().includes('janitorai.com')) {
    await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' }).catch(() => {});
  }
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  for (let i = 0; i < 4; i += 1) {
    if (await checkLogin(page)) return;
    await page.waitForTimeout(800);
  }
  throw new Error('Not logged into JanitorAI — open the JanitorAI session panel and Log in first.');
}

/** Best-effort find the character avatar URL in the chat DOM. */
async function getAvatarUrl(page) {
  try {
    return await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('img'));
      const a = imgs.find((img) =>
        img.src.includes('ella.janitorai.com')
        && (img.src.includes('/bot-avatars/') || img.src.includes('/chats/')));
      return a ? a.src : null;
    });
  } catch (_) { return null; }
}

/** Download an avatar (in-page fetch → data URL, sharing the cookie jar). */
async function downloadAvatar(page, url) {
  if (!url) return '';
  try {
    const data = await page.evaluate(async (u) => {
      const r = await fetch(u, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const blob = await r.blob();
      if (blob.size > 20 * 1024 * 1024) throw new Error('Avatar exceeds 20 MB');
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }, url);
    if (data && data.startsWith('data:image/')) return data;
  } catch (_) { /* ignore */ }
  return '';
}

/**
 * Rewrite a `/generateAlpha` REQUEST body so it carries `persona` as the active
 * user persona. JanitorAI substitutes the `{{user}}` macro with the persona's
 * name server-side while assembling the prompt; forcing a persona literally named
 * `{{user}}` makes that substitution a no-op, so the macro survives in the
 * captured RESPONSE. Mirrors the shape the real client sends (see the
 * generateAlpha request: `personas[]`, `profiles[]`, `chat.persona_id`).
 * @returns {boolean} whether anything was changed
 */
function applyPersonaOverride(body, persona) {
  const fail = () => { throw new Error('JanitorAI persona protection could not be confirmed. Extraction stopped to preserve {{user}} placeholders.'); };
  const owned = persona?.captureChat;
  if (!body || !persona?.id || persona.name !== '{{user}}' || !owned?.id ||
      String(body.chat?.id) !== owned.id || body.chat?.persona_id !== persona.id ||
      !body.profile?.id || !Array.isArray(body.chatMessages)) fail();
  const greetings = body.chatMessages.filter(m => m?.is_bot === true);
  if (greetings.length !== 1 || String(greetings[0].id) !== owned.greeting?.id || typeof owned.greeting?.text !== 'string') fail();
  // The web client formats the first message BEFORE generateAlpha. Restore only
  // this known source field, never globally replace a name in character prose.
  greetings[0].message = owned.greeting.text;
  for (const message of body.chatMessages) {
    if (!message || typeof message !== 'object') fail();
    if (message.is_bot === false) message.persona_id = persona.id;
  }
  const appearance = '';
  body.personas = [{
    appearance, id: persona.id, name: '{{user}}', user_id: body.profile.id,
  }];
  body.profiles = [{
    appearance, id: persona.id, name: '{{user}}', type: 'persona',
  }];
  // The singular profile is a separate account-name fallback in current Janitor.
  // Keep its ownership ID, but do not pass account names/appearance into capture.
  body.profile = { id: body.profile.id, name: '{{user}}', user_name: '{{user}}', user_appearance: '' };
  body.forcedPromptGenerationCacheRefetch = { ...body.forcedPromptGenerationCacheRefetch, profile: true, chat: true };
  return true;
}

/** Looks like an assembled generation payload we can extract a lorebook from. */
function looksLikePayload(obj) {
  return obj && Array.isArray(obj.messages)
    && obj.messages.some((m) => m && m.role === 'system' && typeof m.content === 'string');
}

/** Each request gets one observation, even when consecutive prompts match. */
function createCaptureDelivery(onCapture) {
  const delivered = new WeakSet();
  return (request, url, payload, source) => {
    try {
      if (delivered.has(request)) return false;
      delivered.add(request);
      onCapture({ url, payload, source });
      return true;
    } catch (_) { return false; }
  };
}

/**
 * Launch persistent Camoufox and capture prompt assembly.
 * Camoufox runs headless for retrieval and visibly for user sign-in.
 *
 * @param {object} opts
 * @param {string} opts.userDataDir  persistent profile dir (login + CF clearance)
 * @param {'visible'|'background'} opts.mode
 * @param {(rec:{url:string,payload:object,source:string})=>void} opts.onCapture
 * @param {() => (object|null)} [opts.getPersonaOverride] returns the persona to
 *        force into the outgoing `/generateAlpha` REQUEST (or null for none) —
 *        see {@link installPersonaOverride}.
 * @returns {Promise<import('playwright').BrowserContext>}
 */
async function startCapture({
  userDataDir, mode = 'background', onCapture, getPersonaOverride, allowRequest, skipInitialNavigation = false,
}) {
  const dir = path.resolve(userDataDir || './user-data');
  const context = await launchJanitorBrowser(dir, mode);
  try {
  // Camoufox blocks sockets/workers through its verified native WebExtension.
  // A later request may legitimately return the same prompt (including a
  // cached response). Deliver it so the engine can check activation evidence;
  // suppress only repeated handling of the exact same browser request.
  const deliver = createCaptureDelivery(onCapture);

  // Never forward a capture whose persona/greeting protection failed. In
  // particular, a changed request format must not fall back to a real persona.
  const protectedRequests = new WeakSet();
  await context.route(/\/generateAlpha\/?(?:\?[^#]*)?$/, async (route) => {
    const persona = getPersonaOverride ? getPersonaOverride() : null;
    const req = route.request();
    if (!persona || req.method() !== 'POST') return route.continue();
    let body;
    try {
      const raw = req.postData();
      body = JSON.parse(raw || 'null');
      applyPersonaOverride(body, persona);
    } catch (_) {
      onCapture({ error: 'JanitorAI persona protection could not be confirmed. Extraction stopped to preserve {{user}} placeholders.' });
      return route.abort('blockedbyclient');
    }
    protectedRequests.add(req);
    return route.continue({ postData: JSON.stringify(body) });
  });

  // Registered last so this guard runs before the persona rewrite. Install it
  // before the very first navigation, including session/login checks.
  if (allowRequest) await context.route('**/*', async (route) => {
    const request = route.request();
    if (!allowRequest(request.url(), request.method(), request.resourceType())) return route.abort('blockedbyclient');
    return route.fallback();
  });

  // The ONLY thing we care about is the `/generateAlpha` RESPONSE: it is the prompt
  // JanitorAI assembled for this turn, with `<...Persona>` / `<Scenario>` wrappers
  // intact — exactly what separate() strips. What the JanitorAI client does with it
  // afterwards (reformat via pygmalion mode, POST it to the configured proxy, etc.)
  // is irrelevant and is NOT captured: that downstream body is reordered and has the
  // wrappers dropped, which is precisely what we must avoid.
  context.on('response', async (response) => {
    const url = response.url();
    if (!/\/generateAlpha\/?(?:\?[^#]*)?$/.test(url)) return;
    if (getPersonaOverride?.() && !protectedRequests.has(response.request())) return;
    // Brotli-encoded JSON (Playwright decompresses for us). The request sets
    // accept: text/event-stream, so be defensive: if .json() can't parse it, read
    // raw text and pull the JSON object out before giving up.
    let body = null;
    try {
      body = await response.json();
    } catch (_) {
      try {
        const txt = await response.text();
        const i = txt.indexOf('{');
        const j = txt.lastIndexOf('}');
        if (i >= 0 && j > i) body = JSON.parse(txt.slice(i, j + 1));
      } catch (e) {
        console.warn('[capture] generateAlpha response body unavailable:', e.message);
        return;
      }
    }
    if (looksLikePayload(body)) deliver(response.request(), url, body, 'generateAlpha');
  });

  // A browser/runtime mismatch must fail before visiting the source site.
  await verifyInterception(context);

  const page = context.pages()[0] || (await context.newPage());
  // Await the initial load so the session (cookies + localStorage on the
  // janitorai.com origin) is readable as soon as the caller acts on it.
  if (!skipInitialNavigation) await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' }).catch(() => { });

  return context;
  } catch (error) {
    await context.close().catch(() => {});
    throw error;
  }
}

/**
 * Owns the capture browser's lifecycle, mirroring GlazeFlutter's
 * `JanitorWebViewProxy`: login and extraction close after their operation.
 * Catalog browsing can opt into keepOpen; its owner closes the context after
 * 60 idle seconds, before login/extraction, or when switching users. Login opens a **visible** window (so the user can
 * sign in); Camoufox extraction runs headless. Each engine has its own
 * persistent profile, keeping sign-in between launches without converting or
 * overwriting the previous Chromium profile.
 */
class BrowserManager {
  constructor(opts = {}) {
    this.opts = opts; // { userDataDir, onCapture }
    this.context = null;
    this.modeActive = null; // window mode of the currently-open context
    this.starting = null;
    this.busy = false;
    this.readers = 0;
    // Persona forced into the outgoing /generateAlpha request for the current
    // run (set by the caller before triggering, cleared after). Read live by the
    // request-rewrite route, so it can be set after the context is already open.
    this.personaOverride = null;
  }

  isReady() { return this.context != null; }

  /** Force (or clear, with null) the persona injected into /generateAlpha. */
  setPersonaOverride(persona, captureChat) { this.personaOverride = persona ? { ...persona, captureChat } : null; }

  /**
   * Ensure a context is up in the requested [mode] ('visible' | 'background').
   * If one is already open in a different mode it is closed and relaunched (a
   * persistent context can only be one window mode at a time).
   */
  async ensureStarted(mode = 'background') {
    if (this.context && this.modeActive === mode) return this.context;
    if (this.context) await this.dispose();
    if (this.starting) return this.starting;
    this.starting = startCapture({
      userDataDir: this.opts.userDataDir,
      mode,
      onCapture: this.opts.onCapture,
      getPersonaOverride: () => this.personaOverride,
      allowRequest: this.opts.allowRequest,
      skipInitialNavigation: this.opts.skipInitialNavigation,
    })
      .then((ctx) => {
        ctx.on('close', () => {
          if (this.context === ctx) { this.context = null; this.modeActive = null; }
        });
        this.context = ctx;
        this.modeActive = mode;
        this.starting = null;
        return ctx;
      })
      .catch((e) => { this.starting = null; throw e; });
    return this.starting;
  }

  /**
   * Open the browser (in [mode]), run [fn], then close it — unless [keepOpen] is
   * set (the catalog owner manages a short idle timeout). One operation at a
   * time: concurrent calls are rejected.
   */
  async withBrowser(fn, { mode = 'background', keepOpen = false, parallelRead = false } = {}) {
    if (parallelRead) {
      if (this.busy || !keepOpen || mode !== 'background') throw Error('The browser is handling an exclusive action.');
      this.readers++;
      try { return await fn(await this.ensureStarted(mode)); } finally { this.readers--; }
    }
    if (this.busy || this.readers) {
      throw new Error('the capture browser is busy (a login or extraction is already running)');
    }
    this.busy = true;
    try {
      const ctx = await this.ensureStarted(mode);
      return await fn(ctx);
    } finally {
      try {
        if (!keepOpen) await this.dispose();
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
    try { await ctx?.close(); } catch (_) { /* */ }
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
  downloadAvatar,
};
