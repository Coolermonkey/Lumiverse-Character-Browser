import {test,expect} from 'bun:test';
import {cleanupModel,cleanupReview,applyCleanup} from '../shared/lore-cleanup';
import {lorePassages} from '../shared/lore-boundaries';
import {selectLoreKeys} from '../shared/lore-keys';
import type {Capture} from '../shared/model';

const source=(content:string):Capture=>({id:'tagged',fingerprint:'v1',ready:true,canCapture:false,source:'janitor-native',character:{name:'Fixture'},notices:[],books:[{id:'raw',name:'Recovered',kind:'raw',worldInfo:{entries:{0:{content}}}}]});
const tagged='<Geography>\n[North:\nMountains.]\n[South:\nFields.]\n<Inner_Wood>\nName: An incidental person\nAge: 40\n</Inner_Wood>\n</Geography>\n\n<Kanli_Empire>\nKanli Empire:\nCapital: Zhaolong.\n</Kanli_Empire>';

test('matched outer wrappers split records and preserve nested content verbatim',()=>{
 for(const text of [tagged,tagged.replace(/\n/g,'\r\n')]){
  const {atoms,plan}=cleanupModel(source(text));
  expect(plan.version).toBe(9);expect(plan.groups.map(group=>group.name)).toEqual(['Geography','Kanli Empire']);
  expect(atoms).toHaveLength(2);expect(atoms.map(atom=>atom.content).join('')).toBe(text);
  expect(atoms[0].content).toContain('<Inner_Wood>');
 }
});
test('formatted name fields distinguish a single named subject and epithet',()=>{
 for(const decoration of [(s:string)=>s,(s:string)=>s.replace(/^/gm,'> ')]){
  const text=decoration('**Name:** Talren, the Silver Gale\n\n**Age:** 42\n\n>**Appearance**\nA cloak.\n\n**Name:** Arden\n**Age:** 30\nA traveler.');
  const {atoms,plan}=cleanupModel(source(text));
  expect(plan.groups).toHaveLength(2);
  expect(plan.groups[0]).toMatchObject({name:'Talren, the Silver Gale',keys:['Talren','Silver Gale']});
  expect(cleanupReview(plan.groups[0],atoms,plan).needsReview).toBe(false);
  expect(atoms.map(atom=>atom.content).join('')).toBe(text);
 }
});
test('real multi-person name fields still require grouping review',()=>{
 const {atoms,plan}=cleanupModel(source('**Name:** Arden & Cedar\n**Age:** 30\nTwo travelers.'));
 expect(cleanupReview(plan.groups[0],atoms,plan).reasons.join(' ')).toContain('multiple character profiles');
});
test('HTML, comments, code and malformed wrappers do not expose nested entries',()=>{
 for(const text of ['<div>\n'+tagged+'\n</div>','<!--\n'+tagged+'\n-->','```text\n'+tagged+'\n```',tagged.replace('</Geography>','</Wrong>')]){
  const pieces=lorePassages(text,5);expect(pieces).toHaveLength(1);expect(pieces[0].content).toBe(text);
 }
});
test('tagged attributes in ordinary character profiles do not become extra entries',()=>{
 const text='Name(Arden)\nAge(30)\n<behavior>\nKind.\n</behavior>\nName(Cedar)\nAge(31)\n<behavior>\nQuiet.\n</behavior>';
 expect(lorePassages(text,5).map(piece=>piece.name)).toEqual(['Arden','Cedar']);
});
test('ordinary prose and version-five receipts keep their earlier boundaries',()=>{
 const text='Arden is a traveler.\n\nCedar is a baker.';
 expect(cleanupModel(source(text)).atoms).toHaveLength(1);
 const legacy=cleanupModel(source(tagged),5);
 expect(legacy.atoms).toHaveLength(1);expect(applyCleanup(source(tagged),legacy.plan).books[0].worldInfo.entries[0].content).toBe(tagged);
 expect(selectLoreKeys('Talren, the Silver Gale','**Name:** Talren, the Silver Gale\n**Age:** 42',5).keys).toEqual([]);
});
test('ordinal entity titles supply specific keys instead of an abstract name',()=>{
 expect(selectLoreKeys('Despair','<Despair>\nDespair, First Judicator: An imposing figure.\n</Despair>')).toEqual({name:'Despair, First Judicator',keys:['First Judicator']});
});
