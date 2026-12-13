import {test,expect} from 'bun:test';
import {annotateObservedProfiles,observedProfileStatus,compactObservedProfileContext,validObservedProfileContext,profileContextLimits} from '../shared/recovery-profile-context';
const profile=(name='Alder Vale')=>`<person>\n\n${name}\n\nIdentity: A human adult serving as the northern harbor's clerk.\n\nOrigin: Grew up by the ferry with an unnamed younger sibling.\n\nPersonality: Patient and formal with strangers, warm with friends.\n\nBehavior: Keeps detailed records and waits for others to finish.\n\nSpeech: Speaks softly with a precise local harbor accent.\n\n</person>`;
const source=(text=profile(),kind='observed-lore',id='s')=>({id,kind,text});
const passages=(text=profile(),kind='observed-lore',id='s')=>[{id:'p',sourceId:id,kind,sourceOffset:0,text}];

test('structured named profiles retain exact literal proof, while bare or abbreviated names stay unknown',()=>{
 const s=source(),a=annotateObservedProfiles([s]);expect(a.subjects).toHaveLength(1);expect(a.subjects[0]).toMatchObject({subject:'Alder Vale',state:'recovered-profile-observed',completeness:'not-assessed'});
 expect(observedProfileStatus(a,'Alder Vale')).toBe('recovered-profile-observed');expect(observedProfileStatus(a,'alder vale')).toBe('recovered-profile-observed');expect(observedProfileStatus(a,'Alder')).toBe('unknown');expect(observedProfileStatus(a,'Clerk Vale')).toBe('unknown');
 for(const proof of [a.subjects[0].nameEvidence,...a.subjects[0].fieldEvidence])expect(s.text.slice(proof.start,proof.end)).toBe(proof.quote);
 expect(new Set(a.subjects[0].fieldEvidence.map(f=>f.family)).size).toBe(3);
});

test('compact demographic records identify only their subject, not people in history or group prose',()=>{
 const text='[Selene Vale:22,female,human,\nappearance=(short black hair and a plain blue coat),\npersonality=(confident, decisive and fiercely protective of her friends),\nbackstory=(She once traveled with atlas, who now avoids the harbor),\nspeech=(Quick and precise with a quiet regional accent)]\n\nThe Reed Society holds public events. Social Chair Heather Jones handles the invitations.';
 const a=annotateObservedProfiles([source(text,'newly-recovered-lore')]);expect(a.subjects.map(s=>s.subject)).toEqual(['Selene Vale']);expect(observedProfileStatus(a,'atlas')).toBe('unknown');expect(observedProfileStatus(a,'Atlas Vale')).toBe('unknown');expect(observedProfileStatus(a,'Heather Jones')).toBe('unknown');
});

test('explicit name fields work without assuming aliases or resolving fused names',()=>{
 const text='name=(NateAborn), appearance=(broad shoulders and neatly braided dark hair), personality=(quiet, thoughtful and protective of local children), backstory=(Raised beside the southern docks by foster parents), speech=(Formal phrasing with a gentle island accent)';
 const a=annotateObservedProfiles([source(text)]);expect(a.subjects.map(s=>s.subject)).toEqual(['NateAborn']);expect(observedProfileStatus(a,'Nate Aborn')).toBe('unknown');expect(observedProfileStatus(a,'Nate')).toBe('unknown');
});

test('one-line mentions, rosters, blank templates and prose labels do not claim recovered profiles',()=>{
 const texts=['Name: Aster; Age: 21; Gender: female; Species: human.','Aster is a friend of Mira. Her personality is cheerful and her speech is careful.','Aster\nIdentity: Human adult.\nPersonality: not yet specified\nHistory: to be determined\nSpeech: insert speaking style here','Aster\nIdentity: The roster lists this member here.\nOrigin: unknown\nPersonality: unspecified'];
 for(const text of texts)expect(annotateObservedProfiles([source(text)]).subjects).toEqual([]);
});

test('separate or neighboring short records cannot lend one another missing fields',()=>{
 const first='<aster>\nAster\nIdentity: A young clerk from the harbor district.\nOrigin: Grew up in a distant village with her family.\n</aster>';
 const second='<mira>\nMira\nPersonality: Cheerful and deliberate with unfamiliar visitors.\nSpeech: Speaks in a quiet northern accent.\n</mira>';
 expect(annotateObservedProfiles([source(first+'\n'+second)]).subjects).toEqual([]);
 expect(annotateObservedProfiles([source(first,'observed-lore','one'),source(second,'observed-lore','two')]).subjects).toEqual([]);
 const missingClose=first.replace('</aster>','');expect(annotateObservedProfiles([source(missingClose+'\n'+second)]).subjects).toEqual([]);
 const compact='[Alder:22,male,human,appearance=(Tall with silver hair and dark eyes.)]\n\npersonality=(Briar is loyal and always helpful.)\nbackstory=(Briar grew up within a harbor settlement.)';
 expect(annotateObservedProfiles([source(compact)]).subjects).toEqual([]);
 const explicit='[\nName: Alder\nAppearance: Tall with silver hair and dark eyes.\n]\nPersonality: Briar is loyal and always helpful.\nBackstory: Briar grew up within a harbor settlement.';
 expect(annotateObservedProfiles([source(explicit)]).subjects).toEqual([]);
});

test('card and greeting profiles are available context, never proof of recovered lore',()=>{
 for(const kind of ['card-definition','creator-description','scenario','example-dialogue','greeting-1','public-page'])expect(annotateObservedProfiles([source(profile(),kind)]).subjects[0].state).toBe('available-card-profile-observed');
 for(const kind of ['downloaded-lore','reference-book','arbitrary'])expect(annotateObservedProfiles([source(profile(),kind)]).subjects).toEqual([]);
});

test('duplicate names keep independent source evidence rather than inventing an identity or alias',()=>{
 const a=annotateObservedProfiles([source(profile(),'observed-lore','one'),source(profile(),'observed-lore','two')]);expect(a.subjects).toHaveLength(2);expect(a.evidence.duplicateSubjectNames).toBe(1);expect(a.subjects.map(s=>s.sourceId)).toEqual(['one','two']);
});

test('compact annotations validate exact structure, source coordinates and field ownership',()=>{
 const text=profile().replace('an unnamed younger sibling','Mira Thorn, a younger sibling'),p=passages(text),a=annotateObservedProfiles([source(text)],p),compact=compactObservedProfileContext(a,p);
 expect(compact).toHaveLength(1);expect(validObservedProfileContext(compact,p)).toBe(true);
 const fake=structuredClone(compact);fake[0].subject='Mira Thorn';fake[0].nameOffset=text.indexOf('Mira Thorn');expect(validObservedProfileContext(fake,p)).toBe(false);
 for(const mutate of [(r:any)=>r.sourceId='wrong',(r:any)=>r.fields[0].start++,(r:any)=>r.nameOffset++,(r:any)=>r.subject='Alder',(r:any)=>r.passageIds=['wrong']]){const rows=structuredClone(compact);mutate(rows[0]);expect(validObservedProfileContext(rows,p)).toBe(false);}
 expect(validObservedProfileContext([{...compact[0],subject:undefined}],p)).toBe(false);
 for(const row of [null,{},42,{sourceId:'s'},{subject:42},{subject:null}])expect(validObservedProfileContext([row],p)).toBe(false);
});

test('sampling gaps and clipped headers remain unknown, while consistent overlap preserves proof',()=>{
 const text=profile(),a=annotateObservedProfiles([source(text)]),split=text.indexOf('Personality:');
 const overlapping=[{id:'left',sourceId:'s',kind:'observed-lore',sourceOffset:0,text:text.slice(0,split+190)},{id:'right',sourceId:'s',kind:'observed-lore',sourceOffset:split-20,text:text.slice(split-20)}];
 const compact=compactObservedProfileContext(a,overlapping);expect(compact).toHaveLength(1);expect(validObservedProfileContext(compact,overlapping)).toBe(true);
 const gap=[{...overlapping[0],text:text.slice(0,50)},overlapping[1]];expect(compactObservedProfileContext(a,gap)).toEqual([]);expect(validObservedProfileContext(compact,gap)).toBe(false);
 const clipped=passages(text.slice(text.indexOf('Alder Vale')));clipped[0].sourceOffset=text.indexOf('Alder Vale');expect(compactObservedProfileContext(a,clipped)).toEqual([]);
 const contradictory=structuredClone(overlapping);contradictory[1].text='x'+contradictory[1].text.slice(1);expect(compactObservedProfileContext(a,contradictory)).toEqual([]);
});

test('source and proof budgets are explicit and no arbitrary object metadata is read',()=>{
 const sources=Array.from({length:80},(_,i)=>source(profile('Person '+String.fromCharCode(65+i%26)),i%2?'card-definition':'observed-lore','s'+i));
 const a=annotateObservedProfiles(sources);expect(a.subjects.length).toBeLessThanOrEqual(profileContextLimits.subjects);expect(a.evidence.proofCharacters).toBeLessThanOrEqual(profileContextLimits.proofCharacters);expect(a.evidence.sampled).toBe(true);
 const clean=annotateObservedProfiles([{...source(),referenceBooks:[{name:'Hidden Person',body:profile('Hidden Person')}]} as any]);expect(clean.subjects.map(s=>s.subject)).toEqual(['Alder Vale']);
});
