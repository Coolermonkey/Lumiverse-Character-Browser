'use strict';

const { authedFetch } = require('./autotrigger');
const PAGE_BYTES = 4 * 1024 * 1024;
const TEXT_CHARACTERS = 48000;
const TIMEOUT_MS = 4000;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => object(value) && Object.prototype.hasOwnProperty.call(value, key);
const FAILURE_PHASES = ['request', 'body', 'decode', 'evaluate', 'parse'];
const FAILURE_REASONS = ['timeout', 'response-too-large', 'body-unreadable', 'aborted', 'request-failed', 'body-read-failed', 'decode-failed'];
const ERROR_NAMES = ['Error', 'TypeError', 'ReferenceError', 'SyntaxError', 'RangeError', 'AbortError', 'TimeoutError', 'NetworkError', 'SecurityError', 'InvalidStateError', 'NotSupportedError', 'UnknownError'];

function safeErrorName(error, message) {
  if (ERROR_NAMES.includes(error?.name) && error.name !== 'Error') return error.name;
  // Some evaluate adapters wrap a browser exception as a generic Error. Only
  // recognize the fixed class prefix; the rest of its message remains private.
  const wrapped = message.match(/^page\.evaluate(?:Handle)?:\s*([A-Za-z]+Error):/);
  return wrapped && ERROR_NAMES.includes(wrapped[1]) ? wrapped[1] : ERROR_NAMES.includes(error?.name) ? error.name : 'UnknownError';
}

function fetchFailure(error, phase, knownStatus) {
  const message = typeof error?.message === 'string' ? error.message : '';
  const marker = message.match(/AUTHED_FETCH_(?:FAILED|TIMEOUT|TOO_LARGE(?:_HTTP_\d{3})?)\|phase=([a-z]+)\|reason=([a-z-]+)\|errorName=([A-Za-z]+)\|httpStatus=(\d{1,3})(?!\d)/);
  if (marker && FAILURE_PHASES.includes(marker[1]) && FAILURE_REASONS.includes(marker[2]) && ERROR_NAMES.includes(marker[3])) {
    const httpStatus = Number(marker[4]);
    return { phase: marker[1], reason: marker[2], errorName: marker[3],
      ...(httpStatus >= 100 && httpStatus <= 599 ? { httpStatus } : {}) };
  }
  const errorName = safeErrorName(error, message);
  // Older fixed markers can still surface from a cached adapter. They identify
  // a limit failure but cannot establish which browser phase failed.
  const legacyStatus = Number(message.match(/AUTHED_FETCH_TOO_LARGE_HTTP_(\d{3})(?!\d)/)?.[1]);
  const httpStatus = knownStatus ?? legacyStatus;
  const reason = /\bAUTHED_FETCH_TIMEOUT\b/.test(message) ? 'timeout'
    : /\bAUTHED_FETCH_TOO_LARGE(?:_HTTP_\d{3})?\b/.test(message) ? 'response-too-large'
      : phase === 'parse' ? 'parse-failed'
        : ['TypeError', 'ReferenceError', 'SyntaxError', 'RangeError', 'InvalidStateError', 'NotSupportedError'].includes(errorName) ? 'runtime-failed' : 'unknown-failure';
  return { phase, reason, errorName, ...(Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599 ? { httpStatus } : {}) };
}

function baseResult(id, status) {
  const bookId = typeof id === 'string' && UUID.test(id) ? id.toLowerCase() : '';
  return { bookId, sourceUrl: bookId ? `https://janitorai.com/scripts/${bookId}` : '', source: 'lorebook-page', status, text: '' };
}

/** Decode visible description text without creating a DOM or evaluating markup. */
function descriptionText(value) {
  const entities = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' };
  return value.replace(/<!--[^]*?(?:-->|$)/g, '')
    .replace(/<(script|style|template|noscript)\b(?:[^"'<>]|"[^"]*"|'[^']*')*>[^]*?(?:<\/\1\s*>|$)/gi, '')
    // Inline formatting contributes no visible spaces: Grey<strong>haven</strong>
    // is still one name. Recognize tag syntax so ordinary "1 < 2 ... > 1"
    // comparisons remain text; separators preserve their paragraph boundaries.
    .replace(/<\/?([a-z][\w:-]*)(?=[\s/>])(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi, (_tag, name) => {
      if (/^hr$/i.test(name)) return '\n\n';
      if (/^(?:br|p|div|li|h[1-6]|section|article|blockquote|tr|ul|ol|pre|table|thead|tbody|tfoot|dl|dt|dd|figure|figcaption|address|aside|main|header|footer|nav|details|summary|fieldset|legend)$/i.test(name)) return '\n';
      if (/^(?:a|abbr|b|bdi|bdo|cite|code|data|del|dfn|em|font|i|ins|kbd|mark|q|rp|rt|ruby|s|samp|small|span|strike|strong|sub|sup|time|tt|u|var|wbr)$/i.test(name)) return '';
      return ' '; // Preserve the prior separator for unknown/non-text elements.
    })
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
      if (code[0] !== '#') return entities[code.toLowerCase()] ?? whole;
      const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isInteger(point) && point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : whole;
    })
    .replace(/\r\n?/g, '\n').replace(/[\t \f\v]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function sampledDescription(text) {
  if (text.length <= TEXT_CHARACTERS) return text;
  // Distribute the fixed budget across the page. A prefix-only sample misses
  // the final locations/characters on long About pages. Gaps remain explicit
  // paragraph breaks, and neither edge can create a fragment of a source word.
  const width = Math.floor((TEXT_CHARACTERS - 4) / 3);
  const starts = [0, Math.floor((text.length - width) / 2), text.length - width];
  return starts.map(offset => {
    let start = offset, end = offset + width;
    if (start && !/\s/u.test(text[start - 1])) while (start < end && !/\s/u.test(text[start])) start++;
    if (end < text.length && !/\s/u.test(text[end])) while (end > start && !/\s/u.test(text[end - 1])) end--;
    return text.slice(start, end).trim();
  }).filter(Boolean).join('\n\n');
}

/** Read only the two published page-description fields in Janitor's known
 * escaped JSON store. Script source, entries, and unrelated page prose are not
 * candidate inputs. A published-content row's own id is not a script id. */
function parseLorebookPage(html, id) {
  const base = baseResult(id, 'invalid');
  if (!base.bookId || typeof html !== 'string') return { ...base, phase: 'parse', reason: !base.bookId ? 'invalid-book-id' : 'invalid-response' };
  if (Buffer.byteLength(html, 'utf8') > PAGE_BYTES) return { ...base, status: 'too-large', phase: 'parse', reason: 'response-too-large' };
  const stores = /(?:window\.)?mbxM\.push\(\s*JSON\.parse\(\s*("(?:[^"\\]|\\.)*")\s*\)\s*\)/g;
  const candidates = [];
  let match, malformed = false, recognized = false, rejected = false, targetIsScript = false;
  while ((match = stores.exec(html))) {
    let store;
    try { store = JSON.parse(JSON.parse(match[1])); } catch (_) { malformed = true; continue; }
    if (!object(store)) { malformed = true; continue; }
    const values = [store, ...Object.values(store).filter(object)];
    const local = [];
    let storeIdentified = false, storeRejected = false;
    for (const value of values) {
      const script = own(value, 'script') && object(value.script) ? value.script : null;
      const published = own(value, 'scriptPublishedContent') && object(value.scriptPublishedContent) ? value.scriptPublishedContent : null;
      if (!script && !published) continue;
      recognized = true;
      const ids = [value.script_id, value.scriptId, value.book_id, value.bookId, script?.id, script?.script_id, script?.scriptId, published?.script_id, published?.scriptId, published?.book_id, published?.bookId].filter(value => value != null);
      const types = [value.type, script?.type, published?.type].filter(value => typeof value === 'string').map(value => value.toLowerCase());
      const wrongIdentity = ids.some(value => typeof value !== 'string' || value.toLowerCase() !== base.bookId);
      const scriptType = types.some(value => value === 'advanced' || value === 'script');
      // Metadata and published content can be sibling records. A separately
      // identified description must not override the same target's script type.
      if (scriptType && ids.length && !wrongIdentity) targetIsScript = true;
      if (wrongIdentity || scriptType) {
        rejected = true; storeRejected = true; continue;
      }
      if (ids.length) storeIdentified = true;
      const primary = typeof published?.content === 'string' ? descriptionText(published.content) : '';
      const fallback = typeof script?.description === 'string' ? descriptionText(script.description) : '';
      local.push({ text: primary || fallback, identified: ids.length > 0, published: !!primary });
    }
    // The page store can put its script metadata and published content in
    // separate sibling values. Bind those only within this one decoded store,
    // and only when every explicit identity there agrees with the requested book.
    for (const candidate of local) candidates.push({ ...candidate,
      identified: candidate.identified || candidate.published && storeIdentified && !storeRejected });
  }
  if (targetIsScript) return { ...base, phase: 'parse', reason: 'page-store-rejected' };
  const identified = candidates.filter(candidate => candidate.identified);
  // Explicit identity wins over idless related stores. Without one, do not
  // trust an idless description beside an explicitly different script.
  const eligible = identified.length ? identified : rejected ? [] : candidates;
  const published = eligible.filter(candidate => candidate.published);
  const texts = [...new Set((published.length ? published : eligible).map(candidate => candidate.text).filter(Boolean))];
  if (texts.length > 1 || !eligible.length && (rejected || malformed)) return { ...base, phase: 'parse', reason: texts.length > 1 ? 'page-store-ambiguous' : rejected ? 'page-store-rejected' : 'page-store-invalid' };
  if (!texts.length) return { ...base, status: recognized ? 'empty' : malformed ? 'invalid' : 'unavailable', phase: 'parse',
    reason: recognized ? 'description-empty' : malformed ? 'page-store-invalid' : 'page-store-missing' };
  const full = texts[0];
  const text = sampledDescription(full);
  return { ...base, status: text ? 'available' : 'empty', text, sourceCharacters: full.length, truncated: full.length > TEXT_CHARACTERS,
    ...(!text ? { phase: 'parse', reason: 'description-sampled-empty' } : {}) };
}

/** Optional public-page enrichment. Failure is a content-free status, never a
 * substitute for downloaded entries or a reason to fail the card extraction. */
async function fetchLorebookPage(page, id, options = {}) {
  const base = baseResult(id, 'invalid');
  if (!base.bookId) return { ...base, phase: 'evaluate', reason: 'invalid-book-id' };
  const timeoutMs = options.timeoutMs ?? TIMEOUT_MS, maxBytes = options.maxBytes ?? PAGE_BYTES;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000 || !Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > PAGE_BYTES) return { ...base, phase: 'evaluate', reason: 'invalid-options' };
  let phase = 'evaluate', httpStatus;
  try {
    const response = await authedFetch(page, base.sourceUrl, { headers: { accept: 'text/html' } }, { timeoutMs, maxBytes });
    const responseStatus = response?.status;
    if (!Number.isInteger(responseStatus) || responseStatus < 100 || responseStatus > 599) return { ...base, phase: 'request', reason: 'invalid-response' };
    httpStatus = responseStatus;
    if (httpStatus < 200 || httpStatus >= 300) return { ...base, status: 'unavailable', httpStatus, phase: 'request', reason: 'http-error' };
    if (typeof response.body !== 'string') return { ...base, httpStatus, phase: 'body', reason: 'invalid-response' };
    if (Buffer.byteLength(response.body, 'utf8') > maxBytes) return { ...base, status: 'too-large', httpStatus, phase: 'body', reason: 'response-too-large' };
    phase = 'parse';
    return { ...parseLorebookPage(response.body, base.bookId), httpStatus };
  } catch (error) {
    const failure = fetchFailure(error, phase, httpStatus);
    const status = failure.reason === 'timeout' ? 'timeout' : failure.reason === 'response-too-large' ? 'too-large' : 'unavailable';
    return { ...base, status, ...failure };
  }
}

module.exports = { parseLorebookPage, fetchLorebookPage };
