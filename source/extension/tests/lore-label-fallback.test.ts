import {test,expect} from 'bun:test';
import {cleanupModel,cleanupReview,cleanupAnnotations,applyCleanup} from '../shared/lore-cleanup';
import {loreLabels} from '../shared/lore-labels';
import type {Capture} from '../shared/model';

const capture=(content:string):Capture=>({id:'label-fallback',fingerprint:'fixture',source:'janitor-native',ready:true,canCapture:false,
 character:{name:'Travelers'},notices:[],books:[{id:'raw',name:'Recovered lore',kind:'raw',worldInfo:{entries:{0:{content,key:[],disable:true}}}}]});

test('generic headings rejected by the parser stay uncertain through the current key and save passes',()=>{
 for(const heading of ['ON THE ROAD','OVERVIEW','SETTING','EXAMPLE DIALOGUE','## ON THE ROAD','**OVERVIEW**']){
  const source=capture(heading+'\nTravelers wait beside a lantern.'),{atoms,plan}=cleanupModel(source);
  expect(plan.version).toBe(9);
  expect(plan.groups).toHaveLength(1);
  expect(plan.groups[0].keys).toEqual([]);
  expect(plan.groups[0].name).not.toBe(heading);
  expect(cleanupReview(plan.groups[0],atoms,plan)).toMatchObject({needsReview:true,enabled:false});
  const row=applyCleanup(source,plan).books[0].worldInfo.entries[0];
  expect(row.disable).toBe(true);expect(row.key).toEqual([]);expect(row.content).toBe(source.books[0].worldInfo.entries[0].content);
 }
});

test('fence and markup openers cannot become names or activation keys',()=>{
 for(const content of ['```text\n# Fake\nBogus is a title.\n```','~~~~text\nFake: "Bogus"\n~~~~','<!-- Fake -->\nOrdinary prose.','<div>\n# Fake\nBogus is a title.\n</div>']){
  const source=capture(content),{atoms,plan}=cleanupModel(source);
  expect(plan.groups).toHaveLength(1);expect(plan.groups[0].keys).toEqual([]);
  expect(cleanupReview(plan.groups[0],atoms,plan)).toMatchObject({needsReview:true,enabled:false});
  expect(applyCleanup(source,plan).books[0].worldInfo.entries[0].content).toBe(content);
 }
});

test('real subject introductions and explicit aliases retain their label suggestions',()=>{
 expect(loreLabels('Amber Archive\nThe archive keeps old maps.','')).toMatchObject({name:'Amber Archive',keys:['Amber Archive']});
 expect(loreLabels('## The Glass Archive\nThe archive keeps old maps.','').name).toBe('## The Glass Archive');
 expect(loreLabels('Mercury, known as "Quick Silver".\nA messenger.','')).toMatchObject({name:'Quick Silver',keys:['Quick Silver','Mercury']});
 const source=capture('THE CARTOGRAPHER\nArden Vale, usually called Arden, keeps an atlas.\n\nBEACON\nA clockwork bird answers to Little Light.');
 const {plan}=cleanupModel(source,4);
 expect(plan.groups.map(group=>({name:group.name,keys:group.keys}))).toEqual([
  {name:'Arden Vale',keys:['Arden Vale']},{name:'Beacon',keys:['Beacon']},
 ]);
 const wrapped=capture('<Arden>\nName: Arden\nAge: 34\n</Arden>');
 expect(cleanupModel(wrapped).plan.groups[0].keys).toContain('Arden');
});

test('saved names, keys, manual review and activation choices remain authoritative',()=>{
 const source=capture('ON THE ROAD\nTravelers wait beside a lantern.'),{plan}=cleanupModel(source);
 plan.groups[0]={...plan.groups[0],name:'Travel Notes',keys:['road','lantern'],reviewed:true,activation:'enabled'};
 const saved=applyCleanup(source,plan).books[0].worldInfo.entries[0];
 expect(saved).toMatchObject({comment:'Travel Notes',key:['road','lantern'],disable:false,content:source.books[0].worldInfo.entries[0].content});
 plan.groups[0].activation='disabled';
 expect(applyCleanup(source,plan).books[0].worldInfo.entries[0].disable).toBe(true);
});

test('current identity/profile aliases and supplied activation keys are preserved',()=>{
 const profile=capture('Name: Arden Vale\nAge: 34\nSpecies: Human\nNickname: Mapkeeper\nPersonality: patient.');
 const draft=cleanupModel(profile),inferred=draft.plan.groups[0];
 expect(inferred.name).toBe('Arden Vale');
 // Modern alias annotations stay advisory until the user adds one as a key.
 expect(cleanupAnnotations(draft.atoms,draft.plan).get(inferred.id)?.aliases).toContain('Mapkeeper');
 inferred.keys.push('Mapkeeper');
 expect(applyCleanup(profile,draft.plan).books[0].worldInfo.entries[0].key).toContain('Mapkeeper');
 const supplied=capture('Name(Riverwarden)\nAge(40)');
 supplied.books[0].name='Riverwarden';
 supplied.books[0].worldInfo.entries[0].key=['Warden','River Keeper'];
 supplied.books[0].worldInfo.entries[0].extensions={recovered_lore:{method:'identity-heading'}};
 const {plan}=cleanupModel(supplied);
 expect(plan.groups[0].keys).toEqual(['Warden','River Keeper']);
 expect(applyCleanup(supplied,plan).books[0].worldInfo.entries[0].key).toEqual(['Warden','River Keeper']);
});
