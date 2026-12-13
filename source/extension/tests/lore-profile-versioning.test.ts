import {test,expect} from 'bun:test';
import {cleanupModel,cleanupAnnotations,applyCleanup} from '../shared/lore-cleanup';
import {tagBook as legacy} from '../shared/lore-tagger/v1/tagger';
import {importBooks,type Capture} from '../shared/model';

const content='[Description Character Finch (real name: Mira Vale).\nAge: 34\nPersonality: patient\n]\n\n[Description Character Rowan Gray.\nAge: 27\nPersonality: quiet\nFinch and Mira Vale visited.]';
const capture:Capture={id:'versioned-profiles',fingerprint:'test',source:'janitor-native',ready:true,canCapture:false,
 character:{name:'Profiles'},notices:[],books:[{id:'raw',kind:'raw',name:'Recovered',worldInfo:{entries:{0:{content,disable:true}}}}]};

test('version-eight annotations remain frozen while new profiles improve only version nine',()=>{
 const old=cleanupModel(capture,8),current=cleanupModel(capture,9);
 expect(current.atoms).toEqual(old.atoms);expect(current.plan.groups).toEqual(old.plan.groups);
 const oldTags=cleanupAnnotations(old.atoms,old.plan),newTags=cleanupAnnotations(current.atoms,current.plan);
 const rows=old.plan.groups.map(group=>({uid:group.id,comment:group.name,key:group.keys,
  content:old.atoms.filter(atom=>group.parts.includes(atom.id)).map(atom=>atom.content).join('')}));
 expect([...oldTags.values()]).toEqual(legacy({bookId:'recovered-lore',entries:rows}).entries);
 expect([...newTags.values()].map(row=>row.type)).toEqual(['character','character']);
 expect([...oldTags.values()][0].type).toBeNull();
 expect([...newTags.values()][0].aliases).toContain('Mira Vale');
 for(const [version,model] of [[8,old],[9,current]] as const){
  const output=applyCleanup(capture,model.plan),saved=importBooks(output,model.plan.groups.map(group=>group.id),true)[0].rows;
  expect(saved.map(row=>row.content).join('')).toBe(content);
  expect(saved[0].extensions.lore_tagger.version).toBe(version===8?1:2);
  expect(importBooks(output,[model.plan.groups[1].id],true)[0].rows[0].extensions.lore_tagger.references).toEqual([]);
 }
});
