import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { assertDownload, observeDownloadResponse } from '../download-context';
import data from '../vendor/character-data.js';
import worldInfo from '../vendor/worldinfo.js';
import { extractPublicBooks, publicCopies, type Copy, type Rank } from './recovery';
import { definitionVisibility } from './visibility';

export function requirePublicCard(meta: any) {
  const visibility = definitionVisibility(meta);
  if (visibility === 'private') {
    throw Object.assign(Error('Private definition. Extraction requires a public JanitorAI card definition.'), { code: 'JANITOR_PRIVATE_DEFINITION' });
  }
  if (visibility === 'unknown') {
    throw Error('JanitorAI did not confirm whether this definition is public. Reopen the card and retry.');
  }
  if (!data.isCardPublic(meta)) throw Error('JanitorAI marked the definition public but returned no definition text. Retry extraction.');
}

// Read the current user's captures only on a confirmed-public failure. Read one file at a time,
// retaining only structured books attached to this card, never portraits or chat captures.
async function previousCopies(directory: string, ids: Set<string>): Promise<Copy[]> {
  const folder = join(directory, 'captures');
  const files = await readdir(folder, { withFileTypes: true }).catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'ENOENT') return [];
    throw e;
  });
  const records = [];
  for (const file of files) {
    if (!file.isFile() || !/^[a-z0-9_-]{1,128}\.json$/i.test(file.name)) continue;
    const path = join(folder, file.name);
    const info = await stat(path).catch(() => null);
    if (info && info.size <= 16 * 1024 * 1024) records.push({ path, name: file.name, time: info.mtimeMs, size: info.size });
  }
  records.sort((a, b) => b.time - a.time || a.name.localeCompare(b.name));
  const copies: Copy[] = [];
  let bytes = 0;
  for (const record of records.slice(0, 32)) {
    assertDownload();
    if (bytes + record.size > 64 * 1024 * 1024) continue;
    bytes += record.size;
    let capture;
    try { capture = JSON.parse(await readFile(record.path, 'utf8')); } catch { continue; }
    copies.push(...publicCopies(capture, record.name.slice(0, -5)).filter(copy => ids.has(copy.bookId)));
  }
  return copies;
}

// The card's public text: name, tags, blurb, scenario and greetings.
export function publicCardText(meta: any) {
  const fields = data.buildContextParts(meta);
  return [fields.description, fields.scenario, fields.greetings].filter(Boolean).join('\n\n');
}

// Distinctive terms from a card's public text, strongest first. The default
// count suits matching saved entries; the prompt capture asks for more.
export const rankCardKeywords: Rank = async (text: string, maxResults?: number) => {
  const { extractKeywords } = await import('./algorithm/keywordExtractor');
  const { loadDictionary, loadFrequency } = await import('./algorithm/dictionary');
  return extractKeywords(text, { isWord: loadDictionary(), frequencyPerMillion: loadFrequency(), maxMaybe: 0, ...(maxResults ? { maxResults } : {}) });
};

// Returns the saved books with their notices, and also the raw download
// records and per-book outcomes, so a caller can tell which attached books the
// download could not supply.
export async function collectPublicLore(meta: any, directory: string, fetchBook: (id: string, title: string) => Promise<any>, progress: (s: string) => void, recover=false) {
  const normal = new Map<string, any>();
  const outcomes = await extractPublicBooks(meta, {
    download: async (id, title) => {
      assertDownload();
      const book = await fetchBook(id, title);
      if (book.status === 429) observeDownloadResponse(429);
      assertDownload();
      normal.set(id, book);
      return { book, record: book.publicRecord };
    },
    sources: () => {
      assertDownload();
      progress('Looking for original entries in previous public downloads…');
      const attached = (meta.scripts ?? []).filter((s: any) => s?.type === 'lorebook' && s?.id != null).map((s: any) => String(s.id));
      return previousCopies(directory, new Set<string>(attached));
    },
    publicCardText: () => publicCardText(meta),
    rank: rankCardKeywords,recover,
  });
  assertDownload();
  const books = [], notices = [], scripts = [];
  for (const outcome of outcomes) {
    const book = normal.get(outcome.id);
    const name = book?.title || outcome.title;
    if (outcome.state === 'script') {
      scripts.push({id:outcome.id,title:name||'Untitled script'});
      normal.delete(outcome.id);
      continue;
    }
    if (outcome.state === 'skipped' || outcome.state === 'unavailable') {
      notices.push(name + ' was omitted. ' + outcome.detail);
      continue;
    }
    const partial = outcome.state === 'partial';
    const rows = outcome.entries.map(hit => hit.entry);
    const savedInfo = outcome.origin === 'current' ? worldInfo.buildWorldInfo(rows)
      : outcome.origin === 'copy' ? { entries: Object.fromEntries(rows.map((entry, i) => [i, entry])) }
      : book.worldInfo;
    const recovery = outcome.origin && { source: outcome.origin, partial,
      ...(outcome.origin === 'copy' && { captureId: outcome.entries[0].source, matchedKeys: outcome.entries.map(hit => hit.matchedKey) }) };
    books.push({ id: 'public:' + outcome.id, name, kind: partial ? 'public-partial' : 'public', visibility:outcome.visibility, worldInfo: savedInfo, ...(recovery && { recovery }) });
    if (recovery) notices.push(name + (partial ? outcome.origin==='copy'?' (completeness unknown). ':' (some entries unreadable). ' : '. ') + outcome.detail);
  }
  return { books, notices, scripts, records: normal, outcomes };
}
