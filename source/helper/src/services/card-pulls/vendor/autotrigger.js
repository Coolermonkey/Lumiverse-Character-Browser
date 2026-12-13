'use strict';

/**
 * Drive the JanitorAI chat UI from Playwright: pick the open chat tab and send a
 * message. Used to auto-trigger the closed lorebook (send ".", read the card from
 * the capture, then send the card text so as many entries as possible fire).
 *
 * JanitorAI's DOM is not stable across releases, so selectors are best-effort.
 */

const INPUT_CANDIDATES = [
  'textarea[placeholder]',
  'form textarea',
  'textarea',
  'div[contenteditable="true"]',
  '[contenteditable="true"]',
  '[contenteditable="plaintext-only"]',
  '[data-lexical-editor="true"]',
  '[role="textbox"]',
];

/** Choose the page that has a JanitorAI chat open (prefer a /chats/ URL). */
async function pickChatPage(context) {
  let fallback = null;
  for (const p of context.pages()) {
    const url = p.url();
    if (!url.includes('janitorai.com')) continue;
    if (/\/chats?\//i.test(url)) return p;
    fallback = fallback || p;
  }
  return fallback;
}

async function findInput(page, override, timeout = 30000) {
  const candidates = override ? [override] : INPUT_CANDIDATES;
  const deadline = Date.now() + timeout;
  // The composer renders in the top document or inside an editor iframe;
  // page.locator does not pierce frames, so scan every live frame.
  const scopes = () => {
    try {
      const main = page.mainFrame ? page.mainFrame() : null;
      return [page, ...page.frames().filter((f) => f !== main)];
    } catch (_) { return [page]; }
  };
  while (Date.now() < deadline) {
    for (const scope of scopes()) {
      for (const sel of candidates) {
        const loc = scope.locator(sel).last();
        if ((await loc.count()) > 0 && (await loc.isVisible().catch(() => false))) {
          return { loc, sel };
        }
      }
    }
    await page.waitForTimeout(300);
  }
  return null;
}

/**
 * Snapshot of what the chat page actually rendered, attached to the
 * "chat input not found" error so a JanitorAI DOM change is diagnosable from
 * the failure alone. Runs in the page; keep it free of closures.
 */
function collectComposerState() {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const q = (s) => document.querySelectorAll(s).length;
  const overlay = document.querySelector('[class*="modalOverlay" i], [class*="ModalOverlay"]');
  const textareas = Array.prototype.slice.call(document.querySelectorAll('textarea'));
  const iframes = Array.prototype.slice.call(document.querySelectorAll('iframe'));
  return {
    url: location.href,
    title: document.title.slice(0, 80),
    readyState: document.readyState,
    textareas: textareas.length,
    textareasVisible: textareas.filter(vis).length,
    editable: q('[contenteditable="true"], [contenteditable="plaintext-only"], [data-lexical-editor="true"]'),
    textboxRoles: q('[role="textbox"]'),
    iframes: iframes.length,
    iframeSrcs: iframes.map((f) => String(f.src || f.getAttribute('src') || '').slice(0, 120)),
    overlay: overlay ? (vis(overlay) ? 'visible' : 'hidden') : 'none',
    bodyStart: (document.body ? document.body.innerText : '').replace(/\s+/g, ' ').trim().slice(0, 160),
  };
}

/**
 * Full page + frame map attached to capture-input failures: the top document
 * state plus, for EVERY live frame (CDP-level, so cross-origin too), its URL
 * and what it rendered. This is what tells a Cloudflare interstitial, a
 * JanitorAI iframe app shell and a stalled hydration apart.
 */
async function describeComposerState(page) {
  const parts = [];
  try {
    parts.push(JSON.stringify(await page.evaluate(collectComposerState)));
  } catch (e) {
    parts.push('page state unavailable: ' + String((e && e.message) || e).slice(0, 120));
  }
  try {
    const frames = [];
    for (const f of page.frames()) {
      const entry = { url: String(f.url()).slice(0, 140) };
      try {
        entry.state = await f.evaluate(() => ({
          ready: document.readyState,
          textareas: document.querySelectorAll('textarea').length,
          editors: document.querySelectorAll('[role="textbox"],[contenteditable="true"],[contenteditable="plaintext-only"]').length,
          body: (document.body ? document.body.innerText : '').replace(/\s+/g, ' ').trim().slice(0, 80),
        }));
      } catch (e) {
        entry.state = 'unavailable: ' + String((e && e.message) || e).slice(0, 80);
      }
      frames.push(entry);
    }
    parts.push('frames[' + frames.length + ']: ' + JSON.stringify(frames));
  } catch (e) {
    parts.push('frames unavailable: ' + String((e && e.message) || e).slice(0, 120));
  }
  return parts.join(' | ');
}

/**
 * JanitorAI occasionally throws a modal over the chat (persona picker, content
 * disclaimer, "what's new" popup…). Its backdrop (`_modalOverlay_…`) intercepts
 * pointer events, so a click on the composer never lands and Playwright times out.
 * Best-effort dismiss: click an explicit close control inside the dialog, else
 * press Escape, and wait for the overlay to detach. No-op when nothing is open.
 * @param {import('playwright').Page} page
 */
async function dismissModals(page, { timeout = 4000 } = {}) {
  const overlay = page.locator('[class*="modalOverlay" i], [class*="ModalOverlay"]').last();
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if ((await overlay.count()) === 0) return;
    if (!(await overlay.isVisible().catch(() => false))) return;
    // Prefer an explicit close button inside the dialog over dismissing blindly.
    const close = page.locator(
      '[class*="modal" i] button[aria-label*="close" i], '
      + '[role="dialog"] button[aria-label*="close" i]').first();
    if ((await close.count()) > 0 && (await close.isVisible().catch(() => false))) {
      await close.click().catch(() => {});
    } else {
      await page.keyboard.press('Escape').catch(() => {});
    }
    await page.waitForTimeout(300);
  }
}

/** Extract a character UUID from a JanitorAI character URL (or a bare UUID). */
function parseCharacterId(input) {
  const s = String(input || '').trim();
  const m = s.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  if (!m) throw new Error('no character id found in: ' + s);
  return m[0];
}

/**
 * Run a fetch INSIDE the page so it shares the logged-in cookie jar, Cloudflare
 * clearance and TLS fingerprint, attaching the Supabase bearer token (found in
 * cookies / localStorage). Returns the raw status + text body.
 */
async function authedFetch(page, url, init = {}, limits) {
  let target;
  try { target = new URL(url); } catch (_) { /* checked below */ }
  if (!target || target.protocol !== 'https:' || target.port || target.username || target.password
      || !['janitorai.com', 'www.janitorai.com'].includes(target.hostname)) {
    throw new Error('Authenticated requests must stay on JanitorAI.');
  }
  if (limits && (limits.timeoutMs !== undefined && (!Number.isInteger(limits.timeoutMs) || limits.timeoutMs < 1)
      || limits.maxBytes !== undefined && (!Number.isInteger(limits.maxBytes) || limits.maxBytes < 1 || limits.maxBytes > 16 * 1024 * 1024)
      || limits.strictUtf8 !== undefined && typeof limits.strictUtf8 !== 'boolean')) {
    throw new Error('Invalid authenticated request limits.');
  }
  return page.evaluate(async ({ u, i, bounds }) => {
    function findToken() {
      const b64 = (s) => {
        try { return atob(s); } catch (e) { /* */ }
        try { return atob(s.replace(/-/g, '+').replace(/_/g, '/')); } catch (e) { /* */ }
        return null;
      };
      const extract = (rawIn) => {
        let raw = rawIn;
        if (!raw) return null;
        try { raw = decodeURIComponent(raw); } catch (e) { /* */ }
        if (raw.indexOf('base64-') === 0) raw = raw.slice(7);
        if (raw.indexOf('eyJ') === 0 && raw.split('.').length === 3) return raw;
        for (const s of [b64(raw), raw]) {
          if (!s) continue;
          const mm = s.match(/"access_token":"(eyJ[^"]+)"/);
          if (mm) return mm[1];
          try {
            const o = JSON.parse(s);
            const c = o && (o.access_token || o.accessToken || o.token
              || (o.currentSession && o.currentSession.access_token));
            if (typeof c === 'string' && c.indexOf('eyJ') === 0) return c;
          } catch (e) { /* */ }
        }
        return null;
      };
      try {
        const parts = {};
        for (const c of (document.cookie || '').split('; ')) {
          const eq = c.indexOf('=');
          if (eq < 0) continue;
          const mm = c.slice(0, eq).match(/^(sb-.*-auth-token)(?:\.(\d+))?$/);
          if (!mm) continue;
          const base = mm[1];
          const idx = mm[2] ? parseInt(mm[2], 10) : 0;
          (parts[base] = parts[base] || {})[idx] = c.slice(eq + 1);
        }
        for (const base in parts) {
          const idxs = Object.keys(parts[base]).map(Number).sort((a, b) => a - b);
          let joined = '';
          for (const j of idxs) joined += parts[base][j];
          const t = extract(joined);
          if (t) return t;
        }
      } catch (e) { /* */ }
      try {
        for (let k = 0; k < localStorage.length; k += 1) {
          const t = extract(localStorage.getItem(localStorage.key(k)));
          if (t) return t;
        }
      } catch (e) { /* */ }
      return null;
    }

    const token = findToken();
    const headers = Object.assign(
      { accept: 'application/json, text/plain, */*' },
      (i && i.headers) || {},
    );
    if (token) headers.authorization = 'Bearer ' + token;
    // Existing callers retain their original timeout and response behavior.
    if (!bounds) {
      const r = await fetch(u, Object.assign({ credentials: 'include' }, i, { headers, redirect: 'error', signal: AbortSignal.timeout(30000) }));
      return { status: r.status, body: await r.text() };
    }
    const controller = new AbortController();
    let timedOut = false, reader, phase = 'request', httpStatus, failureReason;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, bounds.timeoutMs ?? 30000);
    try {
      const r = await fetch(u, Object.assign({ credentials: 'include' }, i, { headers, redirect: 'error', signal: controller.signal }));
      httpStatus = Number.isInteger(r.status) && r.status >= 100 && r.status <= 599 ? r.status : undefined;
      phase = 'body';
      if (bounds.maxBytes === undefined) return { status: r.status, body: await r.text() };
      const tooLarge = () => { failureReason = 'response-too-large'; controller.abort(); throw new Error('AUTHED_FETCH_TOO_LARGE'); };
      const length = r.headers?.get('content-length');
      if (length && /^\d+$/.test(length.trim()) && Number(length) > bounds.maxBytes) tooLarge();
      if (!r.body) return { status: r.status, body: '' };
      if (typeof r.body.getReader !== 'function') { failureReason = 'body-unreadable'; throw new Error('AUTHED_FETCH_UNREADABLE'); }
      reader = r.body.getReader();
      const bytes = new Uint8Array(bounds.maxBytes);
      let size = 0;
      while (true) {
        const chunk = await reader.read();
        if (controller.signal.aborted) { failureReason = 'aborted'; throw new Error('AUTHED_FETCH_ABORTED'); }
        if (chunk.done) break;
        // Browser response streams can expose bytes from another realm (for
        // example Camoufox's isolated world), where instanceof is false.
        const byteChunk = chunk.value;
        if (!ArrayBuffer.isView(byteChunk) || Object.prototype.toString.call(byteChunk) !== '[object Uint8Array]'
            || byteChunk.BYTES_PER_ELEMENT !== 1 || !Number.isInteger(byteChunk.byteLength)
            || byteChunk.byteLength < 0 || byteChunk.length !== byteChunk.byteLength) {
          failureReason = 'body-unreadable'; throw new Error('AUTHED_FETCH_UNREADABLE');
        }
        if (size + chunk.value.byteLength > bounds.maxBytes) tooLarge();
        bytes.set(chunk.value, size); size += chunk.value.byteLength;
      }
      phase = 'decode';
      return { status: r.status, body: new TextDecoder('utf-8', {fatal: bounds.strictUtf8 === true}).decode(bytes.subarray(0, size)) };
    } catch (error) {
      // The fetch signal cancels the actual request/body, not just its waiter.
      controller.abort();
      const reason = timedOut ? 'timeout' : failureReason || (phase === 'request' ? 'request-failed' : phase === 'body' ? 'body-read-failed' : 'decode-failed');
      const names = ['Error', 'TypeError', 'ReferenceError', 'SyntaxError', 'RangeError', 'AbortError', 'TimeoutError', 'NetworkError', 'SecurityError', 'InvalidStateError', 'NotSupportedError'];
      const errorName = names.includes(error?.name) ? error.name : 'UnknownError';
      const marker = timedOut ? 'AUTHED_FETCH_TIMEOUT' : reason === 'response-too-large' ? `AUTHED_FETCH_TOO_LARGE${httpStatus ? `_HTTP_${httpStatus}` : ''}` : 'AUTHED_FETCH_FAILED';
      // Playwright serializes thrown errors. Export only these fixed fields,
      // never the browser's message, stack, response body, URL or credentials.
      throw new Error(`${marker}|phase=${phase}|reason=${reason}|errorName=${errorName}|httpStatus=${httpStatus || 0}`);
    } finally {
      clearTimeout(timer);
      try { reader?.releaseLock(); } catch (_) { /* An aborted stream can release its own lock. */ }
    }
  }, { u: url, i: init, ...(limits ? { bounds: limits } : {}) });
}

/**
 * Bind the temporary persona at creation, BEFORE the client formats its greeting.
 * Omitting persona_id makes Janitor inherit the account's default persona.
 * @returns {Promise<string>} the new chat id
 */
async function createChat(page, characterId, personaId) {
  const result = await authedFetch(page, 'https://janitorai.com/hampter/chats', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ character_id: characterId, ...(personaId ? { persona_id: personaId } : {}) }),
  });
  if (result.status >= 400) {
    throw new Error(`create chat failed: HTTP ${result.status} ${result.body.slice(0, 200)}`);
  }
  let data;
  try { data = JSON.parse(result.body); } catch (e) {
    throw new Error('create chat: response was not JSON');
  }
  if (!data || data.id == null) throw new Error('create chat: no id in response');
  return String(data.id);
}

/** Verify the owned chat's persisted persona and retain its unrendered greeting. */
async function getCaptureChat(page, chatId, personaId) {
  const r = await authedFetch(page, `https://janitorai.com/hampter/chats/${encodeURIComponent(chatId)}`);
  if (r.status >= 400) throw new Error(`verify capture persona failed: HTTP ${r.status}`);
  let data;
  try { data = JSON.parse(r.body); } catch { throw new Error('Could not verify the temporary chat persona. Nothing was extracted.'); }
  if (!data?.chat || String(data.chat.id) !== String(chatId) || data.chat.persona_id !== personaId) {
    throw new Error('JanitorAI did not select the temporary {{user}} persona. Extraction stopped to preserve placeholders.');
  }
  const greetings = Array.isArray(data.chatMessages) ? data.chatMessages.filter(m => m?.is_bot === true && m.is_main !== false) : [];
  if (greetings.length !== 1 || greetings[0].id == null || typeof greetings[0].message !== 'string') {
    throw new Error('Could not verify the original JanitorAI greeting. Extraction stopped to preserve placeholders.');
  }
  return { id: String(chatId), greeting: { id: String(greetings[0].id), text: greetings[0].message } };
}

/** Fetch full character metadata from the catalog API (description, scenario…). */
async function fetchCharacter(page, characterId, limits) {
  const result = await authedFetch(page, `https://janitorai.com/hampter/characters/${characterId}`, {}, limits);
  if (result.status >= 400) throw new Error(`fetch character failed: HTTP ${result.status}`);
  try { return JSON.parse(result.body); } catch (e) {
    throw new Error('fetch character: response was not JSON');
  }
}

/**
 * Type `text` into the chat composer and send it.
 * @param {import('playwright').Page} page
 * @param {string} text
 * @param {{inputSelector?:string, sendSelector?:string}} [opts]
 */
async function sendMessage(page, text, opts = {}) {
  // A modal shown on chat open (what's-new, disclaimer, persona picker) can
  // keep the composer from rendering at all; clear it BEFORE scanning.
  await dismissModals(page, { timeout: 2500 });
  let found = await findInput(page, opts.inputSelector, 8000);
  if (!found) {
    // A fully blank shell (challenge interstitial, or hydration that stalled
    // before rendering anything) can recover on a plain reload. Only reload
    // when the page truly rendered nothing — a hydrated chat page must not be
    // reloaded (it collides with JanitorAI's hydration/redirects in Firefox).
    const blank = await page.evaluate(() => !document.title
      && !(document.body && document.body.innerText.trim())
      && document.querySelectorAll('textarea,[contenteditable="true"],[contenteditable="plaintext-only"],[role="textbox"]').length === 0
    ).catch(() => true);
    if (blank) {
      await page.reload({ waitUntil: 'load', timeout: 30000 }).catch(() => {});
      await dismissModals(page, { timeout: 2500 });
    }
    // Blank page: the composer can only come up after the reload above. Page
    // with content but no composer yet: it may still be hydrating — keep waiting.
    found = await findInput(page, opts.inputSelector, 30000);
  }
  if (!found) {
    throw new Error('chat input not found (' + await describeComposerState(page) + ')');
  }
  const { loc, sel } = found;
  // A modal overlay (persona picker, disclaimer…) can sit over the composer and
  // swallow the click; clear it first, then retry the click once more if a new
  // overlay slipped in between the dismiss and the click.
  await dismissModals(page);
  // The previous capture can leave generation pending against the blocked
  // dummy proxy. Stop it BEFORE editing: a disabled composer cannot be clicked
  // or filled, so stopping only after fill would never unlock the next turn.
  await abortGeneration(page);
  await loc.scrollIntoViewIfNeeded({ timeout: 8000 }).catch(() => {});
  try {
    await loc.click({ timeout: 8000 });
  } catch (e) {
    await dismissModals(page);
    await loc.click({ timeout: 8000 });
  }

  if (sel.includes('contenteditable')) {
    await loc.evaluate((el) => { el.textContent = ''; });
    await page.keyboard.insertText(text);
  } else {
    await loc.fill(text, { timeout: 8000 }); // multi-line value in one shot (no premature send)
  }

  if (opts.sendSelector) {
    await page.locator(opts.sendSelector).first().click({ timeout: 8000 });
    return;
  }
  // JanitorAI's composer no longer submits on a bare Enter in every layout
  // (text just sits unsent), so Enter is only a last resort.
  const clicked = await clickSendButton(page, loc);
  if (!clicked) {
    await loc.press('Enter', { timeout: 8000 });
  }
}

/**
 * Abort an in-progress generation by clicking the composer's stop/cancel button,
 * so the send button re-enables. No-op when nothing is generating.
 * @param {import('playwright').Page} page
 */
async function abortGeneration(page, { timeout = 15000 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const stop = page.locator(
      'button[aria-label*="stop" i], button[aria-label*="cancel" i]').first();
    if ((await stop.count()) === 0) return;
    if (!(await stop.isVisible().catch(() => false))) return;
    const remaining = deadline - Date.now();
    if (remaining <= 0) return;
    await stop.click({ timeout: Math.min(2000, remaining) }).catch(() => {});
    await page.waitForTimeout(300);
  }
}

/**
 * Click the composer's send button relative to the chat input. The button
 * enables a few frames after the value changes (and only once the composer is
 * idle), so poll for it. Matches `<button aria-label="Send" class="_sendButton_…">`
 * (not a submit, not inside a <form>), excluding any stop/cancel control, then
 * falls back to the last live button in the container holding the input. Returns
 * true if a button was clicked.
 * @param {import('playwright').Page} page
 * @param {import('playwright').Locator} loc  the chat input locator
 */
async function clickSendButton(page, loc) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const clicked = await loc.evaluate((el) => {
      const isSend = (b) => {
        if (!b || b.offsetParent === null || b.disabled) return false;
        const label = (b.getAttribute('aria-label') || '').toLowerCase();
        return label.indexOf('stop') < 0 && label.indexOf('cancel') < 0;
      };
      const cands = document.querySelectorAll(
        'button[aria-label*="send" i], '
        + 'button[class*="sendButton" i], '
        + 'button[type="submit"]');
      for (let i = 0; i < cands.length; i += 1) {
        if (isSend(cands[i])) { cands[i].click(); return true; }
      }
      const scope = el.closest('form') || el.parentElement;
      if (scope) {
        const btns = Array.prototype.slice
          .call(scope.querySelectorAll('button')).filter(isSend);
        if (btns.length) { btns[btns.length - 1].click(); return true; }
      }
      return false;
    }).catch(() => false);
    if (clicked) return true;
    await page.waitForTimeout(250);
  }
  return false;
}

/**
 * Delete a chat by id via JanitorAI's API.
 * @returns {Promise<boolean>} true if deleted or already absent
 */
async function deleteChat(page, chatId) {
  if (!chatId) return false;
  const result = await authedFetch(page, `https://janitorai.com/hampter/chats/${chatId}`, {
    method: 'DELETE',
  });
  if (result.status >= 400 && result.status !== 404 && result.status !== 410) throw new Error(`delete chat failed: HTTP ${result.status}`);
  console.log(`[chat] deleted chat ${chatId}`);
  return true;
}

/** Probe whether the in-browser session is really authenticated (cookies + CF). */
async function checkLogin(page) {
  try {
    const r = await authedFetch(page, 'https://janitorai.com/hampter/profiles/mine');
    return r.status === 200;
  } catch (_) { return false; }
}

module.exports = {
  sendMessage, pickChatPage, parseCharacterId, createChat, getCaptureChat, deleteChat, fetchCharacter,
  authedFetch, checkLogin, dismissModals, findInput, collectComposerState, describeComposerState,
};
