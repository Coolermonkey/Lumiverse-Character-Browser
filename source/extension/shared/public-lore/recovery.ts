// Keep the normal download and look for original entries only when it cannot supply the book.
import policy from './policy.js';
type Row = Record<string, any>;
type Candidate = { key: string; aliases: string[]; riskyKeys?: string[]; section: string; caseSensitive: boolean };
export type Copy = { bookId: string; source: string; rows: unknown[] };
export type Sources = () => Promise<Copy[]>;
export type Rank = (text: string) => Promise<Candidate[]>;
type Retrieved = { book: Row; record?: Row };
type Hit = { entry: Row; source: string; matchedKey?: string };
export type Outcome = {
  id: string; title: string; state: 'downloaded' | 'partial' | 'unavailable' | 'skipped' | 'script';
  entries: Hit[]; detail: string; origin?: 'current' | 'copy';
  visibility: 'public' | 'private' | 'unknown';
};

const object = (value: unknown): value is Row => value !== null && typeof value === 'object' && !Array.isArray(value);
const list = (value: unknown) => Array.isArray(value) ? value : object(value) ? Object.values(value) : undefined;
const body = (row: Row) => row.content ?? row.text;
const readable = (row: unknown): row is Row => object(row) && typeof body(row) === 'string' && !!body(row).trim();
const labels = (row: Row): string[] => {
  const keys = row.key ?? row.keys ?? row.keywords ?? row.keysRaw;
  return [row.comment, row.name, row.title, ...(Array.isArray(keys) ? keys : typeof keys === 'string' ? keys.split(',') : [])]
    .filter((k): k is string => typeof k === 'string' && !!k.trim());
};
const clean = (key: string) => key.normalize('NFKC').trim().replace(/\s+/g, ' ');

// These are entry collections in a book export. Descriptions and executable scripts are never entry sources.
function exportRows(script: unknown): unknown[] | undefined {
  let value = script;
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return; }
  }
  if (Array.isArray(value)) return value;
  if (!object(value)) return;
  return list(value.entries) ?? list(value.lorebook?.entries) ?? (Array.isArray(value.lorebook) ? value.lorebook : undefined)
    ?? list(value.worldInfo?.entries) ?? list(value.character_book?.entries) ?? list(value.data?.character_book?.entries);
}

export function publicCopies(value: unknown, source: string): Copy[] {
  if (!object(value)) return [];
  if (value.source === 'janitor-native' && Array.isArray(value.books)) {
    return value.books.flatMap((book: unknown) => {
      if (!object(book) || book.kind !== 'public' || typeof book.id !== 'string' || !book.id.startsWith('public:')) return [];
      if (policy.enforceLoreVisibility && ['private','unknown'].includes(book.visibility)) return [];
      const rows = list(book.worldInfo?.entries);
      return rows ? [{ bookId: book.id.slice(7), rows, source }] : [];
    });
  }
  if (value.id == null || (policy.enforceLoreVisibility && (value.is_public !== true || value.is_code_public !== true))) return [];
  const rows = exportRows(value.script);
  return rows ? [{ bookId: String(value.id), rows, source }] : [];
}

function triggerIndex(suggestions: Candidate[]) {
  const sensitive = new Set<string>(), folded = new Set<string>();
  for (const term of suggestions) {
    if (term.section === 'maybe') continue;
    const risky = new Set((term.riskyKeys ?? []).map(key => clean(key).toLowerCase()));
    for (const form of [term.key, ...term.aliases]) {
      const key = clean(form);
      if (!key || risky.has(key.toLowerCase())) continue;
      if (term.caseSensitive) sensitive.add(key);
      else folded.add(key.toLowerCase());
    }
  }
  return (row: Row) => labels(row).find(label => sensitive.has(clean(label)) || folded.has(clean(label).toLowerCase()));
}

export async function extractPublicBooks(meta: Row, hooks: {
  download: (id: string, title: string) => Promise<Retrieved>;
  sources: Sources; rank: Rank; publicCardText: () => string; recover?: boolean;
}): Promise<Outcome[]> {
  const results: Outcome[] = [];
  let copies: Copy[] | undefined, match: ReturnType<typeof triggerIndex> | undefined;
  const refs = new Map<string, Row[]>();
  for (const ref of Array.isArray(meta.scripts) ? meta.scripts : []) {
    if (!object(ref) || !['lorebook', 'advanced', 'script'].includes(ref.type) || ref.id == null) continue;
    const id = String(ref.id);
    if (!id.trim()) continue;
    const group = refs.get(id) ?? [];
    group.push(ref);
    refs.set(id, group);
  }
  for (const [id, group] of refs) {
    const title = group[0].title || (group.some(ref=>ref.type==='lorebook')?'Lorebook':'Untitled script');
    let visibility: Outcome['visibility'] = group.some(ref => ref.is_public === false || ref.is_code_public === false) ? 'private' : 'unknown';
    const report = (state: Outcome['state'], detail: string, entries: Hit[] = [], origin?: Outcome['origin']) => {
      results.push({ id, title, state, entries, detail, origin, visibility });
    };
    if (!group.some(ref => ref.type === 'lorebook')) {
      report('script', 'Attached script; listed separately from lorebooks.');
      continue;
    }
    if (policy.enforceLoreVisibility && visibility === 'private') {
      report('skipped', 'The attachment marks the book or its code private.');
      continue;
    }
    let received: Retrieved;
    try { received = await hooks.download(id, title); }
    catch (error) {
      report('unavailable', 'The normal download could not be checked. ' + (error instanceof Error ? error.message : ''));
      continue;
    }
    const { book, record } = received;
    if (record?.is_public === false || record?.is_code_public === false || book.isPublic === false || book.isCodePublic === false || book.downloadState === 'private') visibility = 'private';
    else if (visibility !== 'private' && (record?.is_public === true || book.isPublic === true || group.some(ref => ref.is_public === true)) && (record?.is_code_public === true || book.isCodePublic === true || group.some(ref => ref.is_code_public === true))) visibility = 'public';
    if (String(book.id) !== id || (record?.id != null && String(record.id) !== id)) {
      report('unavailable', 'The download identified a different book.');
      continue;
    }
    if (book.isJs === true || book.attachmentKind === 'script' || ['advanced','script'].includes(record?.type)) {
      report('script', 'Attached script; listed separately from lorebooks.');
      continue;
    }
    if ([401, 403, 429].includes(book.status)) {
      report('unavailable', book.error || 'The source requires sign-in, denied access, or requested a later retry.');
      continue;
    }
    if (policy.enforceLoreVisibility && (record?.is_public === false || record?.is_code_public === false ||
        (book.downloadState === 'private' && !record))) {
      report('skipped', 'The download did not expose public book code.');
      continue;
    }
    if (book.downloadState === 'public' && book.accessible) {
      const rows = list(book.worldInfo?.entries);
      if (rows && rows.every(readable)) {
        if (visibility !== 'public' && !rows.length) { report('unavailable', 'No entries were supplied; completeness could not be verified.'); continue; }
        report('downloaded', 'Normal structured download.', rows.map(entry => ({ entry, source: 'download' })));
        continue;
      }
    }
    const confirmed = (record?.is_public === true || book.isPublic === true || group.some(r => r.is_public === true))
      && (record?.is_code_public === true || book.isCodePublic === true || group.some(r => r.is_code_public === true));
    if (policy.enforceLoreVisibility && (!confirmed || book.downloadState === 'private')) {
      report('unavailable', 'Public access to both the book and its code could not be confirmed.');
      continue;
    }

    // A malformed sibling can make the normal converter reject an entire public download.
    // Prefer readable current rows over any older edition, even when only one survived.
    const currentSources = [record, ...group].filter(object);
    let current: Hit[] = [];
    let currentComplete = false;
    for (const source of currentSources) {
      if (policy.enforceLoreVisibility && source !== record && !(source.is_public === true && source.is_code_public === true)) continue;
      const rows = exportRows(source.script);
      if (!rows) continue;
      const hits = rows.filter(readable).map(entry => ({ entry, source: source === record ? 'public download data' : 'public attachment data' }));
      if (hits.length === rows.length) {
        current = hits;
        currentComplete = true;
        break;
      }
      if (hits.length > current.length) current = hits;
    }
    if (currentComplete || current.length) {
      if (visibility !== 'public' && !current.length) { report('unavailable', 'No entries were supplied; completeness could not be verified.'); continue; }
      report(currentComplete ? 'downloaded' : 'partial', currentComplete ? 'Read the structured public export.' :
        'Some rows in the current public export were unreadable. Only intact entries are included.', current, 'current');
      continue;
    }
    if(hooks.recover===false){report('unavailable',book.error||'The normal download did not supply this lorebook. Manual recovery is available in review.');continue;}
    try { copies ??= await hooks.sources(); }
    catch (error) {
      report('unavailable', 'Could not read the separate public copies. ' + (error instanceof Error ? error.message : ''));
      continue;
    }
    const sameBook = copies.filter(copy => copy.bookId === id);
    if (sameBook.length) {
      try { match ??= triggerIndex(await hooks.rank(hooks.publicCardText())); }
      catch {
        report('unavailable', 'Keyword recovery could not read its matching data.');
        continue;
      }
      let best: Hit[] = [];
      for (const copy of sameBook) {
        const hits: Hit[] = [];
        for (const entry of copy.rows) {
          if (!readable(entry)) continue;
          const matchedKey = match(entry);
          if (matchedKey) hits.push({ entry, source: copy.source, matchedKey });
        }
        // Keep one edition intact. Input order breaks ties.
        if (hits.length > best.length) best = hits;
      }
      if (best.length) {
        report('partial', 'Keyword matches from a previous public download. The current edition could not be verified.', best, 'copy');
        continue;
      }
    }
    report('unavailable', book.error ? book.error + ' No original entries were recovered.' : 'No original entries were recovered.');
  }
  return results;
}
