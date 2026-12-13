'use strict';

/**
 * Public lorebooks.
 *
 * A JanitorAI character can have **public** lorebooks attached to it (the
 * `scripts` array in the catalog/character metadata, items of `type:"lorebook"`
 * only; `type:"advanced"` attachments are executable scripts).
 * Unlike a *closed* lorebook — which only ever surfaces as triggered text inside a
 * `generateAlpha` response and must be rebuilt by an LLM — a public lorebook can be
 * downloaded whole, in its original structured form, from:
 *
 *   GET https://janitorai.com/hampter/script/<scriptId>
 *
 * whose JSON has a `script` field (a JSON **string**) holding the array of entries
 * in JanitorAI's native shape (`key`/`keysRaw`, `content`, `selectiveLogic`,
 * `insertion_order`, …). That array maps 1:1 onto a SillyTavern World Info book via
 * {@link module:worldinfo.buildWorldInfo} (the same field mapping the standalone
 * hydall/LorebookConverter uses).
 *
 * Because both the public and the closed lorebooks of a character are injected into
 * the SAME `generateAlpha` system message, the extracted text would otherwise contain
 * the public entries too. {@link publicEntryContents} feeds their verbatim content to
 * `separate()`, which cuts it back out so only the genuinely closed entries remain.
 */

const { authedFetch } = require('./autotrigger');
const policy = require('../public-lore/policy.js');
const { buildWorldInfo } = require('./worldinfo');
const { fetchLorebookPage } = require('./lorebook-page');

const ORIGIN = 'https://janitorai.com';

/** Lorebook script references ({id,title,isPublic}) attached to a character. */
function lorebookScriptRefs(meta) {
  if (!meta || !Array.isArray(meta.scripts)) return [];
  return meta.scripts
    .filter((s) => s && s.type === 'lorebook' && (s.id != null))
    .map((s) => ({
      id: String(s.id),
      title: s.title || '',
      isPublic: s.is_public !== false,
    }));
}

/**
 * The raw JavaScript source of a `/hampter/script/<id>` record when its `script`
 * field is JS rather than a JSON entries array (a JanitorAI "advanced" / Nine API
 * lorebook). Returns '' when the script is JSON, empty, or absent.
 */
function jsScriptSource(rec) {
  if (!rec) return '';
  const raw = rec.script;
  if (typeof raw !== 'string') return '';
  const s = raw.trim();
  if (!s) return '';
  try {
    JSON.parse(s);
    return ''; // Valid JSON is never JavaScript, even if its schema is unsupported.
  } catch (_) {
    // Not JSON → treat as JS source.
  }
  return s;
}

// null means unsupported; [] means a recognized, intentionally empty book.
function structuredScriptEntries(rec) {
  let raw = rec && rec.script;
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch (_) { return null; }
  }
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== 'object') return null;
  if (Array.isArray(raw.entries)) return raw.entries;
  if (raw.entries && typeof raw.entries === 'object') return Object.values(raw.entries);
  if (Array.isArray(raw.lorebook)) return raw.lorebook;
  return null;
}

/** Parse arrays and supported JSON book wrappers without a model call. */
function parseScriptEntries(rec) {
  return structuredScriptEntries(rec) || [];
}

/**
 * Fetch a single public lorebook by script id and convert it to a SillyTavern
 * World Info book. Failed requests are distinct from confirmed private books:
 * a server, login, or network failure does not establish the book's visibility.
 *
 * @param {import('playwright').Page} page  logged-in JanitorAI page (shared cookies)
 * @param {string} scriptId
 * @param {{title?:string}} [ref]
 */
async function fetchPublicLorebook(page, scriptId, ref = {}) {
  const base = { id: String(scriptId), title: ref.title || '', accessible: false };
  const failed = (message, status = 0) => ({ ...base, downloadState: 'error', error: message, status });
  let res;
  try {
    res = await authedFetch(page, `${ORIGIN}/hampter/script/${encodeURIComponent(scriptId)}`, {}, ref.limits || {timeoutMs:30000,maxBytes:16*1024*1024,strictUtf8:true});
  } catch (e) {
    const message=String(e.message||e),status=Number(message.match(/httpStatus=(\d{3})\b/)?.[1]||0);
    return failed(message.includes('AUTHED_FETCH_TOO_LARGE')?'The lorebook response exceeded the download size limit; it was not truncated.':message.includes('AUTHED_FETCH_TIMEOUT')?'The lorebook download reached its time limit. Retry when the connection is available.':'The lorebook download failed or returned unreadable data. Retry when the connection is available.',status);
  }
  base.downloadBytes=typeof res?.body==='string'?new TextEncoder().encode(res.body).byteLength:0;
  if (!res || res.status >= 400) {
    const status = res ? res.status : 0;
    const message = status === 401 ? 'Sign in to JanitorAI, then retry this download.'
      : status === 403 ? 'Access was denied. Check your JanitorAI session and retry; the code may be private.'
        : status === 404 ? 'The attached lorebook download returned HTTP 404. Its attachment was detected, but its contents were unavailable through this lookup.'
          : status === 429 ? 'JanitorAI is limiting requests. Wait a little, then retry.'
            : `JanitorAI download failed${status ? ` (HTTP ${status})` : ''}. Try again later.`;
    return failed(message, status);
  }
  let rec;
  try { rec = JSON.parse(res.body); } catch (_) {
    return failed('JanitorAI returned an unreadable response. Check your session and retry.');
  }
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return failed('JanitorAI returned an invalid lorebook. Retry the download.');
  const sameId=(a,b)=>String(a)===String(b)||/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(String(a))&&String(a).toLowerCase()===String(b).toLowerCase();
  if (rec.id != null && !sameId(rec.id,scriptId)) return { ...base, id: String(rec.id), downloadState: 'error', error: 'The source returned a different book.' };
  const retained=ref.retainScriptResponse?{scriptResponse:res}:{};
  if (rec.type === 'advanced' || rec.type === 'script') return {...base,title:rec.title||base.title,attachmentKind:'script',...retained};
  if (policy.enforceLoreVisibility && (rec.is_code_public !== true || rec.is_public === false)) return {...base, downloadState:'private'};
  const structuredEntries = structuredScriptEntries(rec);
  const entries = structuredEntries || [];
  const worldInfo = buildWorldInfo(entries);
  const entryCount = Object.keys(worldInfo.entries).length;
  // A JanitorAI "advanced" / Nine API lorebook ships its `script` as JavaScript
  // source, not a JSON entries array — so it yields no entries even though the
  // script IS public. Surface it as a JS book (rebuilt via the LLM with
  // `fromJs`) instead of letting it fall through as a private/closed lorebook.
  const scriptSource = entryCount === 0 ? jsScriptSource(rec) : '';
  // Keep the existing standard-mode description input, and share this read
  // with the extraction's bounded page collector. Failed entry downloads are
  // handled independently by that collector. Executable scripts never qualify.
  const pageDescription = scriptSource ? null : await (ref.readPageDescription
    ? ref.readPageDescription(String(scriptId), rec.title || ref.title || '')
    : fetchLorebookPage(page, String(scriptId)));
  const common = {
    downloadBytes:base.downloadBytes,
    id: String(rec.id || scriptId),
    title: rec.title || ref.title || '',
    description: pageDescription?.text || rec.description || '',
    ...(pageDescription ? { pageDescription } : {}),
    isPublic: rec.is_public === true,
    isCodePublic: rec.is_code_public === true,
  };
  if (scriptSource) {
    return { ...common, downloadState: 'public', isJs: true, scriptSource, ...retained, accessible: false, entryCount: 0, worldInfo };
  }
  const structured = structuredEntries !== null;
  if (structured && entryCount !== entries.length) {
    return { ...failed('Some downloaded lorebook entries were unreadable or empty. The download is incomplete; retry after checking the source.'), ...common, publicRecord: rec };
  }
  if (!entryCount && !structured && rec.is_code_public !== false && rec.is_public !== false) {
    return { ...failed('The downloaded lorebook had no readable script. Retry the download.'), ...common, publicRecord: rec };
  }
  const readable = entryCount > 0 || (structured && (!policy.enforceLoreVisibility || rec.is_code_public !== false));
  return {
    ...common,
    downloadState: readable ? 'public' : 'private',
    ...(!readable && { publicRecord: rec }),
    accessible: readable,
    entryCount,
    worldInfo,
  };
}

/**
 * Fetch every public lorebook attached to a character (from its metadata).
 * @returns {Promise<Array<object>>} one record per attached lorebook script
 */
async function fetchPublicLorebooks(page, meta) {
  const refs = lorebookScriptRefs(meta);
  const out = [];
  for (const ref of refs) {
    // eslint-disable-next-line no-await-in-loop
    out.push(await fetchPublicLorebook(page, ref.id, ref));
  }
  return out;
}

/**
 * Flatten the verbatim entry contents of a character's downloadable public
 * lorebooks. These are subtracted from the closed-lorebook extraction (see
 * {@link module:separate.separate}) so public content never leaks into it.
 * @param {Array<object>} publicLorebooks  records from {@link fetchPublicLorebooks}
 * @returns {string[]}
 */
function publicEntryContents(publicLorebooks) {
  const out = [];
  for (const b of publicLorebooks || []) {
    if (!b || !b.accessible || !b.worldInfo || !b.worldInfo.entries) continue;
    for (const e of Object.values(b.worldInfo.entries)) {
      if (e && typeof e.content === 'string' && e.content.trim()) out.push(e.content);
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
  publicEntryContents,
};
