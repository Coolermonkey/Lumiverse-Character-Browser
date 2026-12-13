import {test, expect} from 'bun:test';
import * as extension from '../shared/recovered-lore';
import * as helper from '../../helper/src/services/card-pulls/recovered-lore';
import {entries, entryInput} from '../shared/model';

const hints = [{id: 'a', title: ' ARDEN : '}, {id: 'b', title: 'Beacon'}];
const arden = '[Name(Arden)\nAge(34)\nOccupation(Cartographer)\n]\n\n<behavior>\nChecks the map twice.\n</behavior>\n\n';
const beacon = 'Name(Beacon)\nSpecies(Clockwork bird)\nAppearance(Brass wings)';

for (const [name, api] of Object.entries({extension, helper})) {
  test(`${name}: comment text and an annotated fence cannot manufacture a matched identity`, () => {
    const comment = '<!--\n' + arden + '-->\n\n';
    const fence = '```text\n```still-code\n' + arden + '```\n\n';
    for (const prefix of [comment, fence]) {
      const text = prefix + beacon;
      const sections = api.recoveredSections(text, hints);
      expect(sections.map(s => s.matchedBook?.id)).toEqual([undefined, 'b']);
      expect(sections.map(s => s.content).join('')).toBe(text);
    }
  });
  test(`${name}: separates identity records, keeping behavior with its subject and exact content`, () => {
    const text = arden + beacon;
    const sections = api.recoveredSections(text, hints);
    expect(sections.map(s => s.content).join('')).toBe(text);
    expect(sections.map(s => s.matchedBook?.id)).toEqual(['a', 'b']);
    expect(sections[0].content).toBe(arden);
    const result = api.recoveredLoreBooks(text, hints, 'Travelers');
    expect(result.matched).toBe(2); expect(result.unsorted).toBe(0);
    expect(new Set(result.books.map(b => b.id)).size).toBe(2);
    expect(result.books.map(b => b.name)).toEqual(['Arden', 'Beacon']);
    expect(result.books.flatMap(entries).map(e => e.content)).toEqual([arden, beacon]);
    for (const book of result.books) {
      const row = entries(book)[0];
      expect(book.kind).toBe('raw'); expect(row.key).toEqual([book.name]); expect(row.comment).toBe(book.name);
      expect(row.extensions.recovered_lore.suggestedKeys).toEqual(row.key);
      expect(entryInput(row, 0, true).key).toEqual([book.name]); expect(row.disable).toBe(true);
      expect(row.extensions.recovered_lore.sourceBoundariesKnown).toBe(false);
      expect(entryInput({...row, disable: false}, 0, book.kind === 'raw').disabled).toBe(true);
    }
  });

  test(`${name}: preserves preamble and unmatched records without assigning them to a neighbor`, () => {
    const unknown = 'Name(Cedar)\nAge(50)\nDescription(Tends the orchard)\n\n';
    const text = 'Unattributed setting.\n\n' + arden + unknown + beacon;
    const sections = api.recoveredSections(text, hints);
    expect(sections.map(s => s.content).join('')).toBe(text);
    expect(sections.map(s => s.matchedBook?.id)).toEqual([undefined, 'a', undefined, 'b']);
    const result = api.recoveredLoreBooks(text, hints, 'Travelers');
    expect(result.matched).toBe(2); expect(result.unsorted).toBe(2);
    const raw = result.books.find(b => b.id === 'raw')!;
    expect(raw.name).toBe('Travelers — Unsorted lore');
    expect(entries(raw).every(e => e.key.length === 0)).toBe(true);
    expect(entries(raw).map(e => e.content)).toEqual(['Unattributed setting.\n\n', unknown]);
    expect(result.books.flatMap(entries).reduce((n,e) => n + e.content.length, 0)).toBe(text.length);
  });

  test(`${name}: ambiguous duplicate titles and repeated identities stay unassigned`, () => {
    const text = arden + beacon;
    expect(api.recoveredSections(text, [...hints, {id: 'duplicate', title: 'Arden'}]).map(s => s.matchedBook?.id)).toEqual([undefined, 'b']);
    const repeated = arden + arden + beacon;
    const sections = api.recoveredSections(repeated, hints);
    expect(sections.map(s => s.matchedBook?.id)).toEqual([undefined, undefined, 'b']);
    expect(sections.map(s => s.content).join('')).toBe(repeated);
    expect(api.recoveredSections(arden, [{id:'similar', title:'Arden Family'}])[0].matchedBook).toBeUndefined();
  });

  test(`${name}: ignores nested and prose identities, preserves CRLF/Unicode/whitespace`, () => {
    const nested = '<example>\n' + arden + '</example>\n\n';
    const fenced = '```text\n' + arden + '```\n\n';
    const prose = 'Name(Arden)\nThis is a mention rather than an identity record.\n\n';
    for (const prefix of [nested, fenced, prose]) {
      const sections = api.recoveredSections(prefix + beacon, hints);
      expect(sections.map(s => s.matchedBook?.id)).toEqual([undefined, 'b']);
      expect(sections.map(s => s.content).join('')).toBe(prefix + beacon);
    }
    const text = (' \n[Name(Éloïse)\nAge(29)\n\n' + beacon + '\n').replace(/\n/g,'\r\n');
    const sections = api.recoveredSections(text, [...hints, {id: 'unicode', title: 'ÉLOÏSE'}]);
    expect(sections.map(s => s.content).join('')).toBe(text);
    expect(sections.map(s => s.matchedBook?.id)).toEqual(['unicode','b']);
  });

  test(`${name}: ordinary recovered text retains the existing fallback; blank text adds nothing`, () => {
    const text = 'A place with no identity heading.\nAnother paragraph.';
    const result = api.recoveredLoreBooks(text, hints, 'Travelers');
    expect(result).toMatchObject({matched:0, unsorted:1});
    expect(result.books[0]).toMatchObject({id:'raw',kind:'raw',worldInfo:{entries:{0:{content:text,key:[],disable:true}}}});
    expect(api.recoveredLoreBooks(' \n', hints, 'Travelers').books).toEqual([]);
  });
}
