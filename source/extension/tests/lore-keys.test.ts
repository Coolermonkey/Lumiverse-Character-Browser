import {test,expect} from 'bun:test';
import {selectLoreKeys} from '../shared/lore-keys';
import {cleanupModel,cleanupReview,applyCleanup,validateCleanup} from '../shared/lore-cleanup';
import {importBooks,type Capture} from '../shared/model';

const raw='[Known human syndicate in the world:\nThe Steel Brotherhood: military.\nThe Ark Collective: researchers.\n]\n\n[OMEGAS:\n[Transformation: Omegas transform.\n]\n[Gestation: Omegas carry their young.\n]]';
const capture:Capture={id:'keys',fingerprint:'v1',ready:true,canCapture:false,source:'janitor-native',character:{name:'My Card'},notices:[],books:[{id:'raw',kind:'raw',name:'Recovered',worldInfo:{entries:{0:{content:raw}}}}]};

test('faction keys name the actual subjects without heading prose',()=>{
 expect(selectLoreKeys('Known human syndicate in the world',raw.split('\n\n')[0])).toEqual({name:'Human Factions',keys:['Steel Brotherhood','Ark Collective']});
});
test('merged topic keys do not inherit every child heading',()=>{
 expect(selectLoreKeys('Omegas',raw.slice(raw.indexOf('[OMEGAS:'))).keys).toEqual(['omega','omegas']);
 expect(selectLoreKeys('Werewolves Physical Particularity','Werewolves have a feature called "knotting," which is described here.').keys).toEqual(['knotting']);
});
test('uncertain grouping is disabled until approved; explicit overrides survive compilation',()=>{
 const {plan,atoms}=cleanupModel(capture);
 const factions=plan.groups.find(group=>group.name==='Human Factions')!,omegas=plan.groups.find(group=>group.name==='Omegas')!;
 expect(cleanupReview(factions,atoms,plan)).toMatchObject({needsReview:false,enabled:true});
 expect(cleanupReview(omegas,atoms,plan)).toMatchObject({needsReview:true,enabled:false});
 omegas.reviewed=true;factions.activation='disabled';
 const output=importBooks(applyCleanup(capture,plan),plan.groups.map(group=>group.id),true);
 expect(output).toHaveLength(1);expect(output[0].book.name).toBe('My Card');
 expect(output[0].rows.find(row=>row.comment==='Omegas')).toMatchObject({disabled:false,match_whole_words:true,case_sensitive:false,use_regex:false});
 expect(output[0].rows.find(row=>row.comment==='Human Factions')?.disabled).toBe(true);
 omegas.reviewed=false;omegas.activation='enabled';
 expect(cleanupReview(omegas,atoms,plan)).toMatchObject({needsReview:true,enabled:true});
 expect(atoms.map(atom=>atom.content).join('')).toBe(raw);
});
test('review flags are validated and older plans retain disabled behavior',()=>{
 const {plan}=cleanupModel(capture);
 expect(()=>validateCleanup(capture,{...plan,groups:plan.groups.map(group=>({...group,activation:'surprise'}))})).toThrow('activation');
 expect(()=>validateCleanup(capture,{...plan,groups:plan.groups.map(group=>({...group,reviewed:'yes'}))})).toThrow('review status');
 const legacy=cleanupModel(capture,4).plan;
 expect(applyCleanup(capture,legacy).books.every(book=>book.worldInfo.entries[0].disable)).toBe(true);
});
