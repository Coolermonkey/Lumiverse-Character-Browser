import {test,expect} from 'bun:test';
import * as local from '../shared/lore-cleanup';
import * as helper from '../../helper/src/services/card-pulls/lore-cleanup';
import {preview,entryInput,type Capture} from '../shared/model';

export const sample='THE CARTOGRAPHER\nArden Vale, usually called Arden, keeps an atlas for {user}.\n\nBEACON\nA clockwork bird answers to Little Light.\n\nON THE ROAD\nTravelers wait beside a lantern.';
export const cleanupCapture:Capture={id:'cleanup-fixture',fingerprint:'fixture-v1',ready:true,canCapture:false,source:'janitor-native',character:{name:'Travelers'},notices:[],books:[
 {id:'public',name:'Public book',kind:'public',worldInfo:{entries:{0:{content:'Downloaded public lore',key:['public'],constant:true}}}},
 {id:'raw',name:'Raw',kind:'raw',worldInfo:{entries:{0:{content:sample,key:[],disable:true}}}},
]};

for(const [name,api] of Object.entries({local,helper})){
 test(name+': final pass suggests subjects and preserves every slice',()=>{
  const {atoms,plan}=api.cleanupModel(cleanupCapture,4);
  expect(atoms.map(a=>a.content).join('')).toBe(sample);
  expect(plan.groups.map(g=>g.name)).toEqual(['Arden Vale','Beacon','Recovered section 3']);
  // Frozen v4+ behavior does not infer the prose aliases here. Versions 1–3
  // used the older broad alias pattern; this fallback fix does not retune it.
  expect(plan.groups.map(g=>g.keys)).toEqual([['Arden Vale'],['Beacon'],[]]);
  expect(atoms.map(a=>a.id)).toEqual(api.cleanupModel(preview(cleanupCapture),4).atoms.map(a=>a.id));
  const result=api.applyCleanup(cleanupCapture,plan);
  expect(result.books[0]).toBe(cleanupCapture.books[0]);
  expect(result.books.slice(1).map(b=>b.worldInfo.entries[0].content).join('')).toBe(sample);
  for(const book of result.books.slice(1)){const row=book.worldInfo.entries[0];expect(entryInput(row,0,true)).toMatchObject({disabled:true,use_regex:false});}
  expect(cleanupCapture.books[1].name).toBe('Raw');
 });
 test(name+': manual grouping preserves source order and content; client text and flags are ignored',()=>{
  const {plan}=api.cleanupModel(cleanupCapture,4);
  plan.groups[0].parts.push(...plan.groups[2].parts);plan.groups.pop();
  plan.groups[0].parts.reverse();
  const malicious:any=plan;malicious.groups[0].content='Replace it';malicious.groups[0].disable=false;
  const result=api.applyCleanup(cleanupCapture,malicious);
  const row=result.books[1].worldInfo.entries[0];
  expect(row.content).toStartWith('THE CARTOGRAPHER');expect(row.content).toContain('ON THE ROAD');expect(row.content).not.toContain('BEACON');
  expect(row.disable).toBe(true);expect(row.content).not.toContain('Replace it');
  expect(row.extensions.lore_cleanup.sources).toHaveLength(2);
 });
 test(name+': invalid, duplicate, omitted and foreign source references are rejected',()=>{
  const {plan}=api.cleanupModel(cleanupCapture,4);
  const variants:any[]=[null,{}, {...plan,version:99},{...plan,groups:[]}];
  for(const mutate of [
   (p:any)=>p.groups.pop(),(p:any)=>p.groups[0].parts.push(p.groups[1].parts[0]),
   (p:any)=>p.groups[0].parts=['public'],(p:any)=>p.groups[0].id=p.groups[1].id,
   (p:any)=>p.groups[0].name=' ',(p:any)=>p.groups[0].keys=[''],
   (p:any)=>p.groups[0].keys=Array(25).fill('x'),(p:any)=>p.groups[0].name='x'.repeat(161),
  ]){const copy=structuredClone(plan);mutate(copy);variants.push(copy);}
  for(const value of variants)expect(()=>api.applyCleanup(cleanupCapture,value)).toThrow();
 });
 test(name+': fences and comments cannot propose entries, and unknown prose gets no invented keys',()=>{
  const text='```text\n# Fake\nBogus is a title.\n```\n\n<!--\n# Hidden\nHidden is a comment.\n-->\n\nOrdinary prose with Arden and Beacon.';
  const source={...cleanupCapture,books:[{...cleanupCapture.books[1],worldInfo:{entries:{0:{content:text}}}}]};
  const result=api.cleanupModel(source,4);expect(result.atoms).toHaveLength(1);expect(result.atoms[0].content).toBe(text);expect(result.plan.groups[0].keys).toEqual([]);
 });
 test(name+': Markdown headings work and existing identity matches keep their keys',()=>{
  const text='## Riverwarden\nThe keeper of the river.\n\n**North Gate**\nThe gate opens at dawn.';
  const source={...cleanupCapture,books:[{...cleanupCapture.books[1],worldInfo:{entries:{0:{content:text}}}}]};
  const result=api.cleanupModel(source,4);expect(result.plan.groups.map(g=>g.name)).toEqual(['Riverwarden','North Gate']);expect(result.atoms.map(a=>a.content).join('')).toBe(text);
  source.books[0].name='Riverwarden';source.books[0].worldInfo.entries[0]={content:'Name(Riverwarden)\nAge(40)',key:['Warden'],extensions:{recovered_lore:{method:'identity-heading'}}} as any;
  expect(api.cleanupModel(source,4).plan.groups[0].keys).toEqual(['Warden']);
 });
}
