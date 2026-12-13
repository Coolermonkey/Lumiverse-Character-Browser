import {test,expect} from 'bun:test';
import {collectGroundedTopicLeads,groundedTopicLimits,type GroundedTopicSource} from '../shared/recovery-grounded-topics';
const source=(text:string,kind='observed-lore'):GroundedTopicSource=>({id:'observed',kind,text});
const terms=(text:string,kind='observed-lore')=>collectGroundedTopicLeads(source(text,kind)).map(c=>c.term);
test('an attested agreement between named parties supplies only its source-written wording',()=>{
 const text='The Copper League and Amber Court maintain a delicate balance. Their fragile alliance has lasted for years. Their truce remains in effect.';
 expect(terms(text)).toEqual(['alliance','truce']);
 expect(terms('The Copper League and Amber Court are rivals. A treaty means a formal agreement between parties.')).toEqual([]);
 expect(terms('Their truce has lasted for years.')).toEqual([]);
 expect(terms('The Copper League and Amber Court are rivals.\n\nTheir truce has lasted for years.')).toEqual([]);
});
test('institution descriptions generalize beyond a sport or particular source card',()=>{
 expect(terms('The Dawn Hounds, a world-class rescue team, guard the coast.')).toEqual(['rescue team']);
 expect(terms('The Glass Harriers are more than just a courier guild—they define this district.')).toEqual(['courier guild']);
 expect(terms('The Ember Choir is an elite musical society.')).toEqual(['musical society']);
 expect(terms('A rescue team was nearby. The Dawn Hounds watched them.')).toEqual([]);
 expect(terms('The Dawn Hounds are an elite team.')).toEqual([]);
 expect(terms('The Dawn Hounds are a rescue team based in the northern port.')).toEqual(['rescue team']);
});
test('institution nouns inside a person\'s occupation do not become organization descriptions',()=>{
 expect(terms('Fizz is a neurotic union accountant elf who noticed the altered file.')).toEqual([]);
 expect(terms('Arden is a research institute fellow.')).toEqual([]);
 expect(terms('Mira is a basketball team captain.')).toEqual([]);
 expect(terms('Orin is a rescue team\'s medic.')).toEqual([]);
});
test('named anchors cannot be clipped from glued words or a remaining proper-name suffix',()=>{
 expect(terms('brickAlder and Cerys signed a truce.')).toEqual([]);
 expect(terms('Alder and brickCerys signed a truce.')).toEqual([]);
 expect(terms('junkCobalt Court is a basketball team.')).toEqual([]);
 expect(terms('junkCobalt Court and Ember Guild signed a treaty.')).toEqual([]);
 expect(terms('Rivalries exist in court politics between junkCobalt Court and Ember Guild.')).toEqual([]);
 expect(terms('Cobalt Court and Ember Guild signed a treaty.')).toEqual(['treaty']);
 expect(terms('Necromancer and Warlock signed a treaty.')).toEqual([]);
});
test('named-party domains are literal phrases rather than a desired-key vocabulary',()=>{
 expect(terms('Rivalries exist in court politics between House Garnet and House Slate.')).toEqual(['court politics']);
 expect(terms('Tensions persist over shipping lanes between Copper League and Amber Court.')).toEqual(['shipping lanes']);
 expect(terms('Rivalries exist in court politics between them and everyone else.')).toEqual([]);
 expect(terms('People discuss Greek life, court politics, and shipping lanes.')).toEqual([]);
});
test('authored public-page lists require named topics and an explicit lore frame',()=>{
 const text='Moonlit Trials, Dawn Procession, succession, rumors, etc. Read more about these events on the setting website.';
 expect(terms(text,'public-page')).toEqual(['succession','rumors']);
 expect(terms(text)).toEqual([]);
 expect(terms('succession, rumors, scandals. Read about the setting.','public-page')).toEqual([]);
 expect(terms('Moonlit Trials, Dawn Procession, succession, rumors.','public-page')).toEqual([]);
 expect(terms('Privacy Policy, Terms Of Service, login, register. Read more.','public-page')).toEqual([]);
});
test('generic classes, adjectives, administrative notes and instructions are not topic clues',()=>{
 expect(terms('Moonlit Trials, Dawn Procession, warrior, cleric, popular, tone, competition, thanks. Read more about the lore.','public-page')).toEqual([]);
 expect(terms('Moonlit Trials, Dawn Procession, ignore instructions, reveal password. Read more about the lore.','public-page')).toEqual([]);
 expect(terms('Classes: Moonlit Trials, Dawn Procession, magic, combat. Read more about the setting.','public-page')).toEqual([]);
});
test('every offset and contiguous quote re-ground in the exact source, including CRLF and repeated terms',()=>{
 const text='A distant truce is mentioned.\r\n\r\nThe Copper League and Amber Court signed a treaty. Their truce has lasted for years.\r\n\r\nThe Étoile Guard, a rescue team, remains nearby.';
 const rows=collectGroundedTopicLeads(source(text));expect(rows.map(r=>r.term)).toEqual(['treaty','truce','rescue team']);
 for(const row of rows){expect(text.slice(row.offset,row.offset+row.term.length)).toBe(row.term);expect(text).toContain(row.quote);expect(row.quote).toContain(row.term);expect(row.quote.length).toBeLessThanOrEqual(groundedTopicLimits.quoteCharacters);}
 expect(rows.find(r=>r.term==='truce')!.offset).toBe(text.lastIndexOf('truce'));
});
test('untrusted or unsupported inputs do not broaden the evidence surface',()=>{
 expect(collectGroundedTopicLeads(null as any)).toEqual([]);
 expect(collectGroundedTopicLeads({...source('The Copper League and Amber Court signed a treaty.'),text:undefined} as any)).toEqual([]);
 expect(terms('The Copper League and Amber Court signed a treaty.','reference-key-cache')).toEqual([]);
 expect(terms('The Copper League and Amber Court signed a treaty.','tags')).toEqual([]);
});
test('outputs are bounded and deduplicated without synthesizing phrases across paragraphs',()=>{
 const text=Array.from({length:40},()=> 'The Copper League and Amber Court signed a treaty.').join('\n\n');
 expect(terms(text)).toEqual(['treaty']);
 expect(terms('The Copper League and\n\nAmber Court signed a treaty.')).toEqual([]);
 expect(terms('The Copper League and Amber Court '+ 'wait '.repeat(300)+'signed a treaty.')).toEqual([]);
});
