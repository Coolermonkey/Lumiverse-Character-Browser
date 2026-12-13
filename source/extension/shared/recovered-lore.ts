import type {Book} from './model';

export interface RecoveryBookHint {id: string; title: string}
export interface RecoveredSection {content: string; heading?: string; matchedBook?: RecoveryBookHint}

const identity = (value: string) => value.normalize('NFKC').trim().replace(/[:：]\s*$/, '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US');

/** Split only explicit identity records, never paragraphs or mentions of a name.
 * The slices conserve the input byte-for-byte (as a JS string). A matching title
 * is a grouping hint, not proof of original book boundaries or activation keys.
 */
export function recoveredSections(text: string, hints: readonly RecoveryBookHint[]): RecoveredSection[] {
  if (!text.trim()) return [];
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) || [];
  const headers: {start: number; heading: string}[] = [];
  let offset = 0;
  let fence = '';
  let comment = false;
  const tags: string[] = [];
  const outsideComments = (line: string) => {
    let visible = '', cursor = 0;
    while (cursor < line.length) {
      if (comment) {
        const end = line.indexOf('-->', cursor);
        if (end < 0) break;
        comment = false; cursor = end + 3;
      } else {
        const start = line.indexOf('<!--', cursor);
        if (start < 0) {visible += line.slice(cursor); break;}
        visible += line.slice(cursor, start); comment = true; cursor = start + 4;
      }
    }
    return visible;
  };
  for (let index = 0; index < lines.length; index++) {
    const original = lines[index];
    // Comments inside code are literal text; they cannot affect parsing after
    // the closing fence. Annotated fences can open, but cannot close, a block.
    const line = fence ? original : outsideComments(original);
    const marker = line.match(/^[ \t]*(`{3,}|~{3,})(.*)\r?\n?$/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = '';
    } else if (!fence) {
      const heading = line.match(/^[ \t]*\[?Name[ \t]*\(([^()\r\n]{1,160})\)[ \t]*\r?\n?$/i);
      // A second structured field avoids treating an isolated Name(...) mention
      // in prose as a new entry. Never split inside XML sections or code fences.
      if (!tags.length && heading) {
        let next = index + 1;
        while (next < lines.length && !lines[next].trim()) next++;
        if (/^[ \t]*(?:Age|Sex|Gender|Species|Appearance)\s*\(/i.test(lines[next] || '')) {
          headers.push({start: offset, heading: heading[1].trim()});
        }
      }
      for (const match of line.matchAll(/<\s*(\/?)\s*([a-z][\w-]*)\b[^>]*>/gi)) {
        const tag = match[2].toLowerCase();
        if (match[1]) {
          if (tags.at(-1) === tag) tags.pop();
        } else if (!/\/\s*>$/.test(match[0]) && !['br', 'hr', 'img', 'input', 'meta', 'link'].includes(tag)) tags.push(tag);
      }
    }
    offset += original.length;
  }
  if (!headers.length) return [{content: text}];
  const byTitle = new Map<string, RecoveryBookHint[]>();
  for (const hint of hints) {
    const key = identity(hint.title);
    if (key) byTitle.set(key, [...(byTitle.get(key) || []), hint]);
  }
  const counts = new Map<string, number>();
  for (const header of headers) counts.set(identity(header.heading), (counts.get(identity(header.heading)) || 0) + 1);
  const sections: RecoveredSection[] = [];
  if (text.slice(0, headers[0].start).trim()) sections.push({content: text.slice(0, headers[0].start)});
  else headers[0].start = 0;
  headers.forEach((header, index) => {
    const key = identity(header.heading);
    const candidates = byTitle.get(key) || [];
    const matchedBook = candidates.length === 1 && counts.get(key) === 1 ? candidates[0] : undefined;
    sections.push({content: text.slice(header.start, headers[index + 1]?.start ?? text.length), heading: header.heading, matchedBook});
  });
  return sections;
}

export function recoveredLoreBooks(text: string, hints: readonly RecoveryBookHint[], characterName: string): {books: Book[]; matched: number; unsorted: number} {
  const sections = recoveredSections(text, hints);
  const matched = sections.filter(section => section.matchedBook).length;
  const books: Book[] = [];
  const remainder = sections.filter(section => !section.matchedBook);
  sections.forEach((section, index) => {
    const {matchedBook: hint, heading} = section;
    if (!hint || !heading) return;
    books.push({id: `raw-heading-${index}`, name: heading, kind: 'raw', worldInfo: {entries: {0: {
      content: section.content, comment: heading, key: [heading], disable: true,
      extensions: {recovered_lore: {method: 'identity-heading', matchedBookId: hint.id, matchedBookTitle: hint.title, heading, suggestedKeys: [heading], keySource: 'identity-heading', originalActivationKnown: false, sourceBoundariesKnown: false}},
    }}}});
  });
  if (remainder.length) {
    // Keep separate slices as separate entries; joining them could invent a
    // relationship across a section that was assigned to a different book.
    books.push({id: 'raw', name: `${characterName} — Unsorted lore`, kind: 'raw', worldInfo: {entries: Object.fromEntries(remainder.map((section, index) => [index, {
      content: section.content, comment: section.heading ? `${section.heading} — Unassigned` : 'Unassigned recovered text', key: [], disable: true,
    }]))}});
  }
  return {books, matched, unsorted: remainder.length};
}
