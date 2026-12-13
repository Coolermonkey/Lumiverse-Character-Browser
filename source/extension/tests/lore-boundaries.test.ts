import {test,expect} from 'bun:test';
import * as local from '../shared/lore-boundaries';
import * as helper from '../../helper/src/services/card-pulls/lore-boundaries';
import {cleanupModel,applyCleanup} from '../shared/lore-cleanup';
import {preview,type Capture} from '../shared/model';

const cast=[
 ['Iris Rowan',"(women's team, point guard). 20, second-year. She mentions Leon Hart, who flirts with everyone. She calls Otto Bear."],
 ['Mira Vale',"(women's team, captain). 22, fourth-year. Her schedule is arranged with Theo West, the other captain."],
 ['Hazel Reed',"(women's team, small forward). 21, third-year. Otto Gray, a second-year, has a crush on her. She is kind to him."],
 ['Rhea North',"(women's team, center). 20, second-year. She states facts flatly."],
 ['Theo West',"(men's team, captain). 22, fourth-year. He works out the schedule with Mira."],
 ['Kellan Marsh',"(men's team, shooting guard). 22, third-year, a year older than his class. He once hauled boxes."],
 ['Leon Hart',"(men's team, power forward). 21, third-year. Iris Rowan has a crush on him; he flirts back."],
 ['Otto Gray',"(men's team, center). 20, second-year. He admires Hazel Reed. Iris pranks him."],
] as const;
const raw=cast.map(([name,body])=>name+' '+body).join('  ');
const capture=(content:string):Capture=>({id:'boundary-test',source:'janitor-native',fingerprint:'one',ready:true,canCapture:false,character:{name:'Synthetic cast'},notices:[],books:[{id:'raw',kind:'raw',name:'Cast',worldInfo:{entries:{0:{content}}}}]});

for(const [label,api]of Object.entries({local,helper})){
 test(label+': eight inline biographies split at name-role-age starts, not cross-references',()=>{
  const result=api.lorePassages(raw);expect(result.map(p=>p.name)).toEqual(cast.map(([name])=>name));
  expect(result.map(p=>p.content).join('')).toBe(raw);
  for(const [i,part]of result.entries())expect(part.content.trim()).toBe(cast[i].join(' '));
 });
 test(label+': CRLF, paragraphs and single spaces preserve source and entry ends',()=>{
  for(const separator of [' ','\n','\r\n\r\n']){
   const text=cast.map(([name,body])=>name+' '+body).join(separator),parts=api.lorePassages(text);
   expect(parts).toHaveLength(8);expect(parts.map(p=>p.content).join('')).toBe(text);
  }
 });
 test(label+': mixed structured, colon, bold and bracket fields plus Markdown headings',()=>{
  const text='Name(Arden)\nAge(30)\n<behavior>\nChecks the map.\n</behavior>\n\n## Beacon\nA brass bird.\n### Personality\nCheerful.\n\n**Name:** Cedar\n**Occupation:** Gardener\n\n[Full Name: Dorian]\nSpecies: Human\n';
  const parts=api.lorePassages(text);expect(parts.map(p=>p.name)).toEqual(['Arden','Beacon','Cedar','Dorian']);
  expect(parts[0].content).toContain('</behavior>');expect(parts[1].content).toContain('### Personality');expect(parts.map(p=>p.content).join('')).toBe(text);
 });
 test(label+': character subsections stay together; heading plus Name field is one record',()=>{
  const text='## Arden\nName: Arden\nAge: 30\n\n### Appearance\nWears a coat.\n\n### Personality\nThoughtful.\n\n## Beacon\nSpecies: Clockwork bird\n\n### Abilities\nCarries messages.';
  const parts=api.lorePassages(text);expect(parts.map(p=>p.name)).toEqual(['Arden','Beacon']);expect(parts[0].content).toContain('Thoughtful.');expect(parts[1].content).toContain('Carries messages.');
 });
 test(label+': code, comments, markup and ordinary mentions cannot become boundaries',()=>{
  for(const wrapper of [(s:string)=>'```text\n'+s+'\n```',(s:string)=>'<!--\n'+s+'\n-->',(s:string)=>'<example>\n'+s+'\n</example>']){
   const text=wrapper(raw),parts=api.lorePassages(text);expect(parts).toHaveLength(1);expect(parts[0].name).toBe('');expect(parts[0].content).toBe(text);
  }
  const text='Iris Rowan tells Mira Vale about Theo West. Otto Gray, a second-year, likes Hazel. Rhea North (center) watches them.';
  expect(api.lorePassages(text)).toHaveLength(1);expect(api.lorePassages(text)[0].name).toBe('');
 });
 test(label+': opening text stays unassigned, unnamed suffix remains verbatim',()=>{
  const text='The gym is cold.  '+raw+'\n\nAn unattributed final note.',parts=api.lorePassages(text);
  expect(parts).toHaveLength(9);expect(parts[0].name).toBe('');expect(parts.map(p=>p.content).join('')).toBe(text);expect(parts.at(-1)!.content).toEndWith('An unattributed final note.');
 });
 test(label+': excessive entry counts fall back before producing an unbounded review',()=>{
  const text=Array.from({length:257},(_,i)=>'Name(Person '+i+')\nAge(30)').join('\n\n');
  expect(()=>api.lorePassages(text)).toThrow('too many sections');
 });
}

test('old saved plans retain their exact source references; new reviews use improved boundaries',()=>{
 const source=capture(raw),old=cleanupModel(source,1),current=cleanupModel(source);
 expect(old.plan.version).toBe(1);expect(old.atoms).toHaveLength(1);expect(current.plan.version).toBe(9);expect(current.atoms).toHaveLength(8);
 expect(applyCleanup(source,old.plan).books[0].worldInfo.entries[0].content).toBe(raw);
 expect(applyCleanup(source,current.plan).books.map(b=>b.name)).toEqual(cast.map(([name])=>name));
 expect(current.atoms.map(a=>a.id)).toEqual(cleanupModel(preview(source)).atoms.map(a=>a.id));
});
