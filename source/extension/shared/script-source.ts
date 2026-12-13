/** Validate downloaded script source as inert data. This module never runs it. */
export const SCRIPT_LIMITS = Object.freeze({
  sourceBytes: 1048576,
  responseBytes: 2097152,
  maxScripts: 16,
  requestMs: 5000,
  totalMs: 20000,
  totalSourceBytes: 4*1024*1024,
  totalStoredBytes: 8*1024*1024,
});

export type ScriptAttachmentType = 'advanced' | 'script';
export interface ScriptRef { id: string; title: string; type: ScriptAttachmentType }
export type ScriptState = 'retrieved' | 'unavailable' | 'not-script' | 'invalid' | 'too-large' | 'timeout' | 'canceled' | 'skipped';
export interface ScriptVisibility { isPublic?: boolean; isCodePublic?: boolean }
export interface ScriptResult {
  id: string;
  scriptId: string | null;
  title: string;
  attachmentType: ScriptAttachmentType | null;
  sourceKind: 'janitor-download';
  sourceUrl: string | null;
  state: ScriptState;
  reason: string;
  notices: string[];
  httpStatus?: number;
  visibility?: ScriptVisibility;
  fetchedAt?: number;
  source?: { text: string; sha256: string; bytes: number; characters: number; language: 'javascript' };
}

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const canonicalAttachmentId=(value:unknown)=>{const id=String(value);return UUID.test(id)?id.toLowerCase():id;};
const encoder = new TextEncoder();
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const attachmentType = (value: unknown): ScriptAttachmentType | null => typeof value === 'string' && ['advanced', 'script'].includes(value.toLowerCase()) ? value.toLowerCase() as ScriptAttachmentType : null;
const title = (value: unknown): string => typeof value === 'string' && value.trim() ? value.trim().slice(0, 300) : 'Untitled script';
const bytes = (text: string): number => encoder.encode(text).byteLength;

const reasons = {
  'invalid-id': 'Invalid script identifier.',
  'not-script': 'This attachment is not identified as a script.',
  'invalid-status': 'Invalid response status.',
  'http-error': 'Source was not returned.',
  'invalid-body': 'Response body must be JSON text.',
  'response-too-large': 'Response exceeds the 2 MiB limit.',
  'invalid-json': 'Response was not valid JSON.',
  'identity-mismatch': 'Returned identity does not match the requested script.',
  'returned-not-script': 'Returned attachment is not a script.',
  'structured-lore': 'The payload contains structured lorebook entries, not script source.',
  'source-empty': 'The response contains no script source.',
  'source-too-large': 'Source exceeds the 1 MiB limit; it was not truncated.',
  'reader-unavailable': 'Script downloads are unavailable for this extraction.',
  'body-unreadable': 'The response could not be read.',
  'request-failed': 'Request failed; no source was collected.',
  timeout: 'Script request exceeded its time limit.',
  canceled: 'Script collection was canceled.',
  'rate-limited': 'The source requested a wait; later script requests were skipped.',
  'request-limit': 'Per-extraction script limit reached.',
  'time-limit': 'Script collection time limit reached.',
  'storage-limit': 'Script source storage limit reached for this extraction.',
} as const;
export type ScriptFailureReason = keyof typeof reasons;

/** Only fixed messages and allowlisted metadata can escape a failed request. */
export function scriptFailure(ref: unknown, state: Exclude<ScriptState, 'retrieved'>, reason: ScriptFailureReason, extra: { httpStatus?: number; visibility?: ScriptVisibility } = {}): ScriptResult {
  const row = object(ref) ? ref : {};
  const id = typeof row.id === 'string' && UUID.test(row.id) ? row.id.toLowerCase() : null;
  const validStatus = Number.isInteger(extra.httpStatus) && extra.httpStatus! >= 100 && extra.httpStatus! <= 599 ? extra.httpStatus : undefined;
  const safeState = ['unavailable', 'not-script', 'invalid', 'too-large', 'timeout', 'canceled', 'skipped'].includes(state) ? state : 'invalid';
  const message = Object.hasOwn(reasons, reason) ? reasons[reason] : 'Script source could not be collected.';
  const result: ScriptResult = {
    id: id || 'invalid-reference', scriptId: id, title: title(row.title), attachmentType: attachmentType(row.type),
    sourceKind: 'janitor-download', sourceUrl: id ? `https://janitorai.com/scripts/${id}` : null,
    state: safeState, reason: reason === 'http-error' && validStatus !== undefined ? `Source was not returned (HTTP ${validStatus}).` : message,
    notices: [], ...(validStatus !== undefined ? { httpStatus: validStatus } : {}),
  };
  if (object(extra.visibility)) {
    result.visibility = {};
    if (typeof extra.visibility.isPublic === 'boolean') result.visibility.isPublic = extra.visibility.isPublic;
    if (typeof extra.visibility.isCodePublic === 'boolean') result.visibility.isCodePublic = extra.visibility.isCodePublic;
  }
  return result;
}

/** Discovery is type based, never inferred from names or keywords. */
export function discoverScriptRefs(meta: unknown): ScriptRef[] {
  const refs = new Map<string, ScriptRef>();
  for (const row of object(meta) && Array.isArray(meta.scripts) ? meta.scripts : []) {
    if (!object(row) || typeof row.id !== 'string' || !UUID.test(row.id)) continue;
    const type = attachmentType(row.type);
    if (!type) continue;
    const id = row.id.toLowerCase();
    if (!refs.has(id)) refs.set(id, { id, title: title(row.title), type });
  }
  return [...refs.values()];
}

function structuredLore(value: unknown): boolean {
  let rows: unknown = null;
  if (Array.isArray(value)) rows = value;
  else if (object(value)) {
    const nestedBook = Array.isArray(value.lorebook) ? value.lorebook : object(value.lorebook) ? value.lorebook.entries : undefined;
    const worldEntries = object(value.worldInfo) ? value.worldInfo.entries : undefined;
    const characterEntries = object(value.character_book) ? value.character_book.entries : undefined;
    const dataBook = object(value.data) && object(value.data.character_book) ? value.data.character_book.entries : undefined;
    rows = value.entries ?? nestedBook ?? worldEntries ?? characterEntries ?? dataBook;
  }
  if (!Array.isArray(rows) && !object(rows)) return false;
  const values = Array.isArray(rows) ? rows : Object.values(rows);
  return values.length === 0 || values.some(row => object(row) && (typeof row.content === 'string' || typeof row.text === 'string'));
}

export async function parseScriptResponse(ref: ScriptRef, response: { status: number; body: string }): Promise<ScriptResult> {
  if (!object(ref) || typeof ref.id !== 'string' || !UUID.test(ref.id)) return scriptFailure(ref, 'invalid', 'invalid-id');
  if (!attachmentType(ref.type)) return scriptFailure(ref, 'not-script', 'not-script');
  const status = response?.status;
  if (!Number.isInteger(status) || status < 100 || status > 599) return scriptFailure(ref, 'invalid', 'invalid-status');
  const extra = { httpStatus: status };
  if (status < 200 || status >= 300) return scriptFailure(ref, 'unavailable', 'http-error', extra);
  if (typeof response.body !== 'string') return scriptFailure(ref, 'invalid', 'invalid-body', extra);
  if (bytes(response.body) > SCRIPT_LIMITS.responseBytes) return scriptFailure(ref, 'too-large', 'response-too-large', extra);
  let record: unknown;
  try { record = JSON.parse(response.body); } catch { return scriptFailure(ref, 'invalid', 'invalid-json', extra); }
  if (!object(record) || typeof record.id !== 'string' || record.id.toLowerCase() !== ref.id.toLowerCase()) return scriptFailure(ref, 'invalid', 'identity-mismatch', extra);
  if (record.type != null && !attachmentType(record.type)) return scriptFailure(ref, 'not-script', 'returned-not-script', extra);
  const current: ScriptRef = { ...ref, title: title(record.title || ref.title), type: attachmentType(record.type) || ref.type };
  if (structuredLore(record.script)) return scriptFailure(current, 'not-script', 'structured-lore', extra);
  if (typeof record.script !== 'string' || !record.script.trim()) return scriptFailure(current, 'unavailable', 'source-empty', extra);
  const raw = record.script;
  const sourceBytes = bytes(raw);
  if (sourceBytes > SCRIPT_LIMITS.sourceBytes) return scriptFailure(current, 'too-large', 'source-too-large', extra);
  let decoded: unknown;
  try { decoded = JSON.parse(raw); } catch { /* JavaScript need not be JSON. */ }
  if (structuredLore(decoded)) return scriptFailure(current, 'not-script', 'structured-lore', extra);
  const visibility: ScriptVisibility = {};
  if (typeof record.is_public === 'boolean') visibility.isPublic = record.is_public;
  if (typeof record.is_code_public === 'boolean') visibility.isCodePublic = record.is_code_public;
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(raw));
  return {
    ...scriptFailure(current, 'unavailable', 'source-empty', extra),
    state: 'retrieved', reason: 'Original script source preserved. Not executed or converted.', visibility,
    source: { text: raw, sha256: [...new Uint8Array(hash)].map(n => n.toString(16).padStart(2, '0')).join(''), bytes: sourceBytes, characters: raw.length, language: 'javascript' },
  };
}
