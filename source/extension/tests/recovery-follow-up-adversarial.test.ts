import {test,expect} from 'bun:test';
import {planRecoveryFollowUp,type RecoveryFollowUpOptions} from '../shared/recovery-follow-up';

const plan=(overrides:Partial<RecoveryFollowUpOptions>)=>planRecoveryFollowUp({
 initialLore:'',returnedLore:'',attemptedText:'',rank:async()=>[],names:()=>[],select:()=>[],...overrides,
});

test('follow-up cannot invent a multiword term across a removed old paragraph',async()=>{
 const result=await plan({initialLore:'An old observation.',returnedLore:'North\n\nAn old observation.\n\nHarbor',select:()=>['North Harbor']});
 expect(result.sourceText).toBe('North\n\nHarbor');
 expect(result.words).toEqual([]);expect(result.reason).toBe('no-new-terms');
});

test('follow-up literal evidence respects separate paragraph boundaries',async()=>{
 const result=await plan({returnedLore:'A person called Aster\n\nVale is an ordinary noun in this separate section.',select:()=>['Aster Vale','ordinary noun']});
 expect(result.words).toEqual(['ordinary noun']);
});

test('a formatting-merged prior payload plus a new paragraph only scans the new paragraph',async()=>{
 const initialLore='The north gate stays closed.\n\nThe western road is impassable.';
 const returnedLore='The north gate stays closed. The western road is impassable.\n\nObsidian Reach welcomes visitors.';
 const scanned:string[]=[];
 const result=await plan({initialLore,returnedLore,rank:async text=>{scanned.push(text);return [];},select:()=>['Obsidian Reach']});
 expect(result.sourceText).toBe('Obsidian Reach welcomes visitors.');
 expect(scanned.join('\n')).not.toContain('north gate');expect(scanned.join('\n')).not.toContain('western road');
 expect(result.words).toEqual(['Obsidian Reach']);
});

test('reordering previously observed paragraphs never spends a scan or request',async()=>{
 const first='North Gate is guarded by sentinels.',second='Silver Hall keeps the archives.';let scans=0,selections=0;
 const result=await plan({initialLore:first+'\n\n'+second,returnedLore:second+'\n\n'+first,
  rank:async()=>{scans++;return [];},select:()=>{selections++;return ['North Gate'];}});
 expect(result.reason).toBe('no-new-lore');expect(scans).toBe(0);expect(selections).toBe(0);
});

test('attempted base text excludes exact words without excluding unrelated substring names',async()=>{
 const result=await plan({returnedLore:'Art, artifact, Arta, Élodie and Lod are separate names.',attemptedText:'The base says ART and ÉLODIE already.',select:()=>['Art','artifact','Arta','Élodie','Lod']});
 expect(result.words).toEqual(['artifact','Arta','Lod']);
});

test('source literals with punctuation stay literal and output is deterministic across reruns',async()=>{
 const input={returnedLore:'A+B guards the gate. C.D. watches from the tower. [Nia] keeps the register.',select:()=>['A+B','AAB','C.D.','CxDy','[Nia]','Nia']};
 const first=await plan(input),second=await plan(input);
 expect(first.words).toEqual(['A+B','C.D.','[Nia]','Nia']);expect(first).toEqual(second);
});
