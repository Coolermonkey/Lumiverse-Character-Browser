import {test,expect} from 'bun:test';
import {groundRecoveryClues,untriedRecoveryClues,appendRecoveryClues,clueQueueLimit} from '../shared/recovery-clue-queue';
import {triggerWords} from '../shared/engine';
import {assistRecoveryKeywords} from '../shared/recovery-assist';
import {supplementPageKeywords} from '../shared/recovery-page-keywords';

test('candidate observation retains overflow without altering the original selection',()=>{
 const suggestions=Array.from({length:160},(_,i)=>({key:'Qelvar'+i,aliases:[],category:'character',evidence:['named'],section:'suggested'}));
 let pool:any[]=[];const original=triggerWords(suggestions,[],''),observed=triggerWords(suggestions,[],'',rows=>pool=rows);
 expect(observed).toEqual(original);expect(pool).toHaveLength(160);expect(observed).toHaveLength(120);expect(pool.at(-1)).toEqual({term:'Qelvar159',priority:true});
});
test('only literal witnessed untried candidates enter the bounded queue',()=>{
 const candidates=[{term:'Mira',priority:true},{term:'Quorin',priority:true},{term:'North Harbor',priority:true},{term:'Existing',priority:false}];
 const grounded=groundRecoveryClues(candidates,['Mirabel works here. Quorin is a captain. North\n\nHarbor Existing']);
 expect(grounded.map(c=>c.term)).toEqual(['Quorin','Existing']);
 expect(untriedRecoveryClues(grounded,'The Captain QUORIN arrived.').map(c=>c.term)).toEqual(['Existing']);
 expect(untriedRecoveryClues([{term:'Unsupported',quote:'Someone else.',priority:true}],'')).toEqual([]);
});
test('full-name submissions cover short aliases but not distinct substring names',()=>{
 const rows=groundRecoveryClues(['Draemyr','Mira','Mirabel'].map(term=>({term,priority:true})),['House Draemyr meets Mira and Mirabel.']);
 expect(untriedRecoveryClues(rows,'House Draemyr, Mirabel').map(c=>c.term)).toEqual(['Mira']);
});
test('deferred names precede generic concepts without evicting fresh selected clues',()=>{
 const baseline=Array.from({length:118},(_,i)=>'Retained'+i);
 const queue=groundRecoveryClues([{term:'weather',priority:false},{term:'Draemyr',priority:true},{term:'Varneth',priority:true}],['Draemyr and Varneth control the weather.']);
 const result=appendRecoveryClues(baseline,queue,'');
 expect(result.words).toEqual([...baseline,'Draemyr','Varneth']);expect(result.remaining.map(c=>c.term)).toEqual(['weather']);expect(result.evidence.selectedNames).toBe(2);
 expect(JSON.stringify(result.evidence)).not.toMatch(/Draemyr|weather/);
});
test('term and character limits hold while a shorter late clue can still fit',()=>{
 const baseline=Array.from({length:59},(_,i)=>`${i}${'x'.repeat(97)}`);baseline[0]+='x'.repeat(35);const length=baseline.join(', ').length;
 expect(length).toBeLessThan(6000);
 const terms=['An extremely lengthy name that does not fit','Varneth'];
 const result=appendRecoveryClues(baseline,groundRecoveryClues(terms.map(term=>({term,priority:true})),[terms.join(', ')]),'');
 expect(result.words.slice(0,baseline.length)).toEqual(baseline);expect(result.words.join(', ').length).toBeLessThanOrEqual(6000);expect(result.words).toContain('Varneth');expect(result.words).not.toContain(terms[0]);
});
test('queue caps favor witnessed named entities even when concepts arrive first',()=>{
 const names=Array.from({length:450},(_,i)=>'Entity'+i),clues=groundRecoveryClues([{term:'weather',priority:false},...names.map(term=>({term,priority:true}))],[names.join(', ')+' weather']);
 expect(clues).toHaveLength(clueQueueLimit);expect(clues.every(c=>c.priority)).toBe(true);
});
test('a named faction at the tail of a full baseline survives and model additions become untried clues',async()=>{
 const baseline=[...Array.from({length:119},(_,i)=>'Existing'+i),'House Draemyr'];
 const result=await assistRecoveryKeywords({phase:'initial',sources:['The reed council regulates the ferries.'],baseline,attemptedText:''},async()=>({text:JSON.stringify({candidates:[{term:'reed council',quote:'The reed council regulates the ferries.',category:'faction',connection:{kind:'setting-link',anchor:'ferries',quote:'The reed council regulates the ferries.',explanation:'The council governs the local ferries.'},evidence:5,trigger:5,importance:5,settingSpecific:true}]})}));
 expect(result.words).toEqual(baseline);expect(result.evidence.omittedBaseline).toBe(0);
 const follow=appendRecoveryClues(['New Harbor'],result.deferred,baseline.join(', '));expect(follow.words).toEqual(['New Harbor','reed council']);
});
test('a full first-pass budget still permits page-only names to be queued, with credit filtering',async()=>{
 const baseline=Array.from({length:120},(_,i)=>'Existing'+i);let queue:any[]=[];
 const result=await supplementPageKeywords({words:baseline,descriptions:[{bookId:'page',sourceUrl:'fixture',source:'lorebook-page',status:'available',text:'Credits: @AuthorName\nHouse Qelvoria guards the passes.'}],message:'',
  rank:async()=>[{key:'House Qelvoria',aliases:[],category:'faction',evidence:['named']}],names:()=>[],select:triggerWords,
  onCandidates:(rows,names,sources)=>{triggerWords(rows,names,'',candidates=>queue=groundRecoveryClues(candidates,sources));}});
 expect(result.words).toEqual(baseline);expect(queue.map(c=>c.term)).toEqual(['House Qelvoria']);expect(result.evidence.reason).toBe('budget-full');expect(result.evidence.scannedCharacters).toBeGreaterThan(0);
});
