import {test, expect} from 'bun:test';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {SCRIPT_LIMITS, discoverScriptRefs, parseScriptResponse, scriptFailure, type ScriptRef} from '../shared/script-source';

const A = 'aa11bb22-cc33-4dd4-8ee5-ff6677889900';
const B = 'bb22cc33-dd44-4ee5-8ff6-aa7788990011';
const ref = (id = A, type = 'advanced', title = 'Example script') => ({id, title, type}) as ScriptRef;
const response = (record: unknown, status = 200) => ({status, body: JSON.stringify(record)});
const record = (script: unknown = '// Original code\ncontext.test = true;', extra: Record<string, unknown> = {}) => ({id: A, title: 'Example script', type: 'advanced', script, ...extra});
const digest = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

test('discovers only explicit scripts, canonicalizes UUIDs, and keeps one reference per ID', () => {
  expect(discoverScriptRefs({scripts: [
    ref(A.toUpperCase(), 'ADVANCED', ' First title '), ref(A, 'script', 'Duplicate'), ref(B, 'SCRIPT'),
    ref('not-an-id'), ref(A, 'lorebook'), {id: A, title: 'A script by name'}, null, 'script',
  ]})).toEqual([{id: A, title: 'First title', type: 'advanced'}, {id: B, title: 'Example script', type: 'script'}]);
  for (const value of [undefined, null, [], 'scripts', {scripts: {id: A}}, {scripts: []}]) expect(discoverScriptRefs(value)).toEqual([]);
  expect(discoverScriptRefs({scripts: Array.from({length: 20}, (_, i) => ref(`${i.toString(16).padStart(8, '0')}-cc33-4dd4-8ee5-ff6677889900`))})).toHaveLength(20);
});

test('preserves exact original UTF-8 source, BOM, line endings, whitespace, and literal escapes', async () => {
  const raw = '\uFEFF// Café 🦊\r\nconst literal = "\\n and \\u1234";\r\n\tcontext.characters = [];  \r\n';
  const parsed = await parseScriptResponse(ref(), response(record(raw)));
  expect(parsed).toMatchObject({id: A, scriptId: A, sourceKind: 'janitor-download', sourceUrl: `https://janitorai.com/scripts/${A}`, state: 'retrieved', attachmentType: 'advanced', httpStatus: 200});
  expect(parsed.source).toEqual({text: raw, sha256: digest(raw), bytes: Buffer.byteLength(raw), characters: raw.length, language: 'javascript'});
  expect(Buffer.from(parsed.source!.text).equals(Buffer.from(raw))).toBe(true);
  expect(parsed.notices).toEqual([]);
});

test('treats source, title, and metadata as inert untrusted text', async () => {
  const marker = '__scriptSourceParserExecuted';
  delete (globalThis as any)[marker];
  const raw = `globalThis.${marker} = true; throw new Error("must never execute");`;
  const unsafeTitle = '<img src=x onerror="globalThis.__scriptSourceParserExecuted=true">';
  const parsed = await parseScriptResponse(ref(), response(record(raw, {title: unsafeTitle})));
  expect(parsed.state).toBe('retrieved');
  expect(parsed.source?.text).toBe(raw);
  expect(parsed.title).toBe(unsafeTitle);
  expect((globalThis as any)[marker]).toBeUndefined();
  expect((await parseScriptResponse(ref(), response(record(raw, {title: 'x'.repeat(400)})))).title).toHaveLength(300);
});

test('requires a valid requested UUID and exact returned identity', async () => {
  for (const id of [undefined, null, 1, '', B, `${A}/other`, {id: A}]) {
    const parsed = await parseScriptResponse(ref(), response(record('original source', {id})));
    expect(parsed.state).toBe('invalid');
    expect(parsed.source).toBeUndefined();
  }
  for (const invalid of [null, {}, ref('../script'), ref('https://untrusted.example')]) {
    expect((await parseScriptResponse(invalid as any, response(record()))).state).toBe('invalid');
  }
  const parsed = await parseScriptResponse(ref(A.toUpperCase()), response(record('source', {id: A.toUpperCase()})));
  expect(parsed).toMatchObject({id: A, scriptId: A, state: 'retrieved'});
});

test('explicit lorebook or other attachment types cannot be recovered as scripts', async () => {
  for (const type of ['lorebook', 'LOREBOOK', 'unknown', '', false, 1, {}]) {
    const parsed = await parseScriptResponse(ref(), response(record('context.test = true;', {type})));
    expect(parsed.state).toBe('not-script');
    expect(parsed.source).toBeUndefined();
  }
  for (const type of ['lorebook', '', 'unknown']) expect((await parseScriptResponse(ref(A, type), response(record()))).state).toBe('not-script');
});

test('rejects structured lore across array and named entry containers, including non-string payloads', async () => {
  const entries = [{keys: ['harbor'], content: 'A lore entry.'}];
  const payloads = [entries, [], {entries}, {entries: {one: entries[0]}}, {lorebook: entries}, {lorebook: {entries}}, {worldInfo: {entries}}, {character_book: {entries}}, {data: {character_book: {entries}}}, {entries: [{text: 'Lore text'}]}];
  for (const payload of payloads) for (const script of [payload, JSON.stringify(payload)]) {
    const parsed = await parseScriptResponse(ref(), response(record(script)));
    expect(parsed.state).toBe('not-script');
    expect(parsed.source).toBeUndefined();
  }
});

test('does not classify scripts by lorebook words, and allows an absent record type only for known script references', async () => {
  const raw = '// This script uses lorebook entries.\nconst lorebook = [];\ncontext.test = true;';
  for (const type of [undefined, null, 'ADVANCED', 'script']) {
    const parsed = await parseScriptResponse(ref(), response(record(raw, {type})));
    expect(parsed.state).toBe('retrieved');
    expect(parsed.source?.text).toBe(raw);
  }
  const configuration = '{"enabled":true,"threshold":5}';
  expect((await parseScriptResponse(ref(), response(record(configuration)))).source?.text).toBe(configuration);
  expect((await parseScriptResponse({id: A, title: 'Unknown'} as any, response(record(raw, {type: undefined})))).state).toBe('not-script');
});

test('HTTP failure is reported without parsing or retaining response bodies', async () => {
  for (const status of [100, 199, 301, 401, 403, 404, 429, 500, 599]) {
    let bodyRead = false;
    const parsed = await parseScriptResponse(ref(), {status, get body() {bodyRead = true; throw new Error('secret response body');}});
    expect(parsed).toMatchObject({state: 'unavailable', httpStatus: status, reason: `Source was not returned (HTTP ${status}).`});
    expect(parsed.source).toBeUndefined();
    expect(bodyRead).toBe(false);
    expect(JSON.stringify(parsed)).not.toContain('secret');
  }
  for (const status of [0, 99, 600, NaN, Infinity, 200.5, '200', undefined]) expect((await parseScriptResponse(ref(), {status, body: 'secret'} as any)).state).toBe('invalid');
});

test('malformed, wrapped, and empty responses do not produce source', async () => {
  for (const body of ['invalid JSON', 'null', '[]', '"context.test = true;"', JSON.stringify({data: record()}), undefined, {}, 123]) {
    const parsed = await parseScriptResponse(ref(), {status: 200, body} as any);
    expect(parsed.state).toBe('invalid');
    expect(parsed.source).toBeUndefined();
  }
  for (const source of [undefined, null, 0, true, {code: 'test'}, '', '\r\n\t ']) {
    const parsed = await parseScriptResponse(ref(), response(record('placeholder', {script: source})));
    expect(parsed.state).toBe('unavailable');
    expect(parsed.source).toBeUndefined();
  }
});

test('enforces UTF-8 source and response byte limits without returning truncated code', async () => {
  const atLimit = 'é'.repeat(SCRIPT_LIMITS.sourceBytes / 2);
  expect((await parseScriptResponse(ref(), response(record(atLimit)))).source?.bytes).toBe(SCRIPT_LIMITS.sourceBytes);
  for (const source of [atLimit + 'é', 'x'.repeat(SCRIPT_LIMITS.sourceBytes + 1)]) {
    const parsed = await parseScriptResponse(ref(), response(record(source)));
    expect(parsed.state).toBe('too-large');
    expect(parsed.source).toBeUndefined();
  }
  const atResponseLimit = JSON.stringify(record('source'));
  const padded = atResponseLimit + ' '.repeat(SCRIPT_LIMITS.responseBytes - Buffer.byteLength(atResponseLimit));
  expect((await parseScriptResponse(ref(), {status: 200, body: padded})).state).toBe('retrieved');
  const parsed = await parseScriptResponse(ref(), {status: 200, body: padded + ' '});
  expect(parsed.state).toBe('too-large');
  expect(parsed.source).toBeUndefined();
});

test('visibility booleans remain metadata and do not change existing access decisions', async () => {
  const parsed = await parseScriptResponse(ref(), response(record('original source', {is_public: false, is_code_public: false})));
  expect(parsed.state).toBe('retrieved');
  expect(parsed.visibility).toEqual({isPublic: false, isCodePublic: false});
  expect((await parseScriptResponse(ref(), response(record('source', {is_public: 'secret', is_code_public: {token: 'secret'}})))).visibility).toEqual({});
});

test('failure helper exposes fixed safe messages and allowlisted metadata only', () => {
  const parsed = scriptFailure(ref(), 'unavailable', 'request-failed', {
    httpStatus: 403, visibility: {isPublic: false, isCodePublic: true, token: 'secret'},
    source: {text: 'secret'}, reason: 'secret', id: B, sourceKind: 'local-file', sourceUrl: 'https://untrusted.example',
  } as any);
  expect(parsed).toMatchObject({id: A, scriptId: A, sourceKind: 'janitor-download', sourceUrl: `https://janitorai.com/scripts/${A}`, state: 'unavailable', httpStatus: 403, visibility: {isPublic: false, isCodePublic: true}});
  expect(parsed.source).toBeUndefined();
  expect(JSON.stringify(parsed)).not.toContain('secret');
  expect(JSON.stringify(scriptFailure(ref(), 'retrieved' as any, 'secret' as any, {httpStatus: NaN}))).not.toContain('secret');
  expect(scriptFailure(ref(), 'retrieved' as any, 'secret' as any).state).toBe('invalid');
  for (const reason of ['reader-unavailable', 'request-limit', 'time-limit', 'storage-limit', 'timeout', 'response-too-large', 'request-failed', 'canceled', 'rate-limited'] as const) {
    expect(scriptFailure(ref(), 'skipped', reason).reason).not.toBe('Script source could not be collected.');
  }
});

test('supplied Axiom source roundtrips exactly through a saved response without execution', async () => {
  const fixture = new URL('../../../../../../2026-12-05/cur/work/script-extractor-prototype/fixtures/axiom-world.js', import.meta.url);
  const original = await readFile(fixture);
  expect(original.byteLength).toBe(38093);
  expect(createHash('sha256').update(original).digest('hex')).toBe('6b7c3bc879eb98f946d823162200717d6cb246b1948945c482287882d65682af');
  const parsed = await parseScriptResponse(ref(A, 'advanced', 'Axiom World'), response(record(original.toString('utf8'), {title: 'Axiom World'})));
  expect(parsed).toMatchObject({state: 'retrieved', title: 'Axiom World'});
  expect(parsed.source?.sha256).toBe('6b7c3bc879eb98f946d823162200717d6cb246b1948945c482287882d65682af');
  expect(Buffer.from(parsed.source!.text, 'utf8').equals(original)).toBe(true);
});
