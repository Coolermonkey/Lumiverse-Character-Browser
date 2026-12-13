import {test,expect} from 'bun:test';
import {recoveryKeywordContext,recoveryChunks,recoveryScanLimit} from '../shared/recovery-context';
import {scanRecoveryKeywords} from '../shared/recovery-keyword-scan';
import {triggerWords} from '../shared/engine';

test('long fields retain beginning, middle and end plus late short fields',()=>{
 const text='Startmarker '+('ordinary prose '.repeat(5000))+'Middlemarker '+('ordinary prose '.repeat(5000))+'Endmarker';
 const result=recoveryKeywordContext({personality:text,scenario:'Scenario marker',first_messages:['Late greeting marker']},[],[],{lore:'Recovered marker'});
 for(const marker of ['Startmarker','Middlemarker','Endmarker','Scenario marker','Late greeting marker','Recovered marker'])expect(result.text).toContain(marker);
 expect(result.truncated).toBe(false);expect(result.chunks.every(chunk=>chunk.length<=24000)).toBe(true);
});
test('sampling above the total budget covers field tails and does not starve later fields',()=>{
 const result=recoveryKeywordContext({personality:'Startmarker '+('ordinary prose '.repeat(100000))+' Endmarker',scenario:'Scenario marker'},[],[],{lore:'Recovered marker'});
 expect(result.truncated).toBe(true);expect(result.text.length).toBeLessThanOrEqual(recoveryScanLimit);
 for(const marker of ['Startmarker','Endmarker','Scenario marker','Recovered marker'])expect(result.text).toContain(marker);
});
test('overlap retains names that straddle a chunk boundary',()=>{
 const text='x '.repeat(11995)+'Talren Silver Gale is the guardian. '+('x '.repeat(1000));
 expect(recoveryChunks(text).some(chunk=>chunk.includes('Talren Silver Gale'))).toBe(true);
});
test('round-robin ranking covers later sections and merges duplicate risks and aliases',async()=>{
 const result=await scanRecoveryKeywords(['early','late'],async(text)=>text==='early'?
  [{key:'Shared Name',aliases:['Shared'],riskyKeys:[],section:'suggested'},...Array.from({length:80},(_,i)=>({key:'Early '+i,aliases:[],section:'suggested'}))]:
  [{key:'Late Name',aliases:[],section:'suggested'},{key:'Shared Name',aliases:['Shared','Other'],riskyKeys:['Shared'],section:'suggested'}]);
 expect(result.suggestions.slice(0,2).map(row=>row.key)).toEqual(['Shared Name','Late Name']);
 expect(result.suggestions.filter(row=>row.key==='Shared Name')).toHaveLength(1);
 expect(result.suggestions[0].riskyKeys).toEqual(['Shared']);
 const words=triggerWords(result.suggestions,['Shared'],'');expect(words).toContain('Late Name');expect(words).not.toContain('Shared');
});
test('one failed chunk preserves successful rankings; cancellation is not swallowed',async()=>{
 const result=await scanRecoveryKeywords(['bad','good'],async(text)=>{if(text==='bad')throw Error('fixture');return [{key:'Good Name',aliases:[],section:'suggested'}];});
 expect(result.failedChunks).toBe(1);expect(result.suggestions[0].key).toBe('Good Name');
 await expect(scanRecoveryKeywords(['text'],async()=>[],()=>{throw Error('Canceled');})).rejects.toThrow('Canceled');
});
test('primary subjects, aliases and fallback names share a bounded final message',()=>{
 const suggestions=Array.from({length:200},(_,i)=>({key:'Place '+i,aliases:['Alias '+i,'Other '+i],section:'suggested'}));
 const words=triggerWords(suggestions,Array.from({length:40},(_,i)=>'Fallback '+i),'Place 0');
 expect(words).toHaveLength(120);expect(words).toContain('Fallback 0');expect(words).toContain('Alias 0');expect(words).toContain('Place 79');expect(words).not.toContain('Place 0');
 expect(words.join(', ').length).toBeLessThanOrEqual(6000);
 const long=triggerWords(suggestions.map(row=>({...row,key:row.key+' long'.repeat(50)})),[],'');
 expect(long.join(', ').length).toBeLessThanOrEqual(6000);
});
test('script descriptions do not enter lore recovery keyword context',()=>{
 const result=recoveryKeywordContext({scripts:[{type:'advanced',title:'Scriptmarker',description:'Scriptdescription'},{type:'lorebook',title:'Worldmarker',description:'Worlddescription'}]},[],[]);
 expect(result.text).toContain('Worldmarker');expect(result.text).not.toContain('Scriptmarker');expect(result.text).not.toContain('Scriptdescription');
});
