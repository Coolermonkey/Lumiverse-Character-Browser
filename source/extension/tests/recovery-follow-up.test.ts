import {test,expect} from 'bun:test';
import {planRecoveryFollowUp,type RecoveryFollowUpOptions} from '../shared/recovery-follow-up';
import {recoveryScanLimit} from '../shared/recovery-context';

const options=(overrides:Partial<RecoveryFollowUpOptions>={}):RecoveryFollowUpOptions=>({
 initialLore:'',returnedLore:'Aster Vale guards the northern gate.',attemptedText:'',
 rank:async()=>[{key:'Aster Vale',aliases:[],section:'suggested'}],names:()=>[],
 select:(suggestions,names)=>[...suggestions.flatMap(row=>[row.key,...row.aliases]),...names],...overrides,
});

test('empty, unchanged and whitespace-only lore skip ranking and selection',async()=>{
 for(const [initialLore,returnedLore] of [['',''],['',' \n\t '],['Aster Vale guards the gate.',' Aster  Vale\nguards the gate. ']]){
  let calls=0;
  const result=await planRecoveryFollowUp(options({initialLore,returnedLore,rank:async()=>{calls++;return [];},select:()=>{calls++;return [];}}));
  expect(result.reason).toBe('no-new-lore');expect(result.sourceCharacters).toBe(0);expect(calls).toBe(0);
 }
});

test('already observed and repeated paragraphs are removed without rewriting new spelling',async()=>{
 let scanned='';
 const result=await planRecoveryFollowUp(options({initialLore:'Old Harbor\nis quiet.',returnedLore:'Old  Harbor is quiet.\r\n\r\n  Élodie Vale keeps watch.\r\n\r\nÉlodie  Vale keeps watch.',rank:async text=>{scanned+=text;return [{key:'Élodie Vale',aliases:[]}];}}));
 expect(result.sourceText).toBe('Élodie Vale keeps watch.');expect(scanned).toBe(result.sourceText);expect(result.words).toEqual(['Élodie Vale']);
});

test('a formatting-only merge of observed paragraphs also skips',async()=>{
 const result=await planRecoveryFollowUp(options({initialLore:'Old Harbor is quiet.\n\nAster Vale keeps watch.',returnedLore:' Old Harbor is quiet. Aster Vale keeps watch. '}));
 expect(result.reason).toBe('no-new-lore');
});

test('newly visible names and authored aliases pass; attempted and unseen terms do not',async()=>{
 const result=await planRecoveryFollowUp(options({returnedLore:'Aster Vale, known as The Lantern, meets Rowan at Old Harbor.',attemptedText:'Rowan, Old Harbor',rank:async()=>[{key:'Aster Vale',aliases:['The Lantern','Rowan','Invented Alias']}],names:()=>['Old Harbor']}));
 expect(result.words).toEqual(['Aster Vale','The Lantern']);expect(result.reason).toBe('ready');
});

test('previously offered terms return no-new-terms even if the selector returns them',async()=>{
 const result=await planRecoveryFollowUp(options({attemptedText:'ASTER\nVALE'}));
 expect(result.reason).toBe('no-new-terms');expect(result.words).toEqual([]);expect(result.sections).toBe(1);
});

test('Unicode whole-word checks reject exact mentions but do not confuse substrings',async()=>{
 const words=['Mira','Míra','東京','A+B','Nora'];
 const result=await planRecoveryFollowUp(options({returnedLore:'Mira, Míra, 東京, A+B and Nora are names.',attemptedText:'Mirabel met MÍRA in 東京湾. AAB. _Nora_',rank:async()=>[],select:()=>words}));
 expect(result.words).toEqual(['Mira','東京','A+B']);
});

test('normalization-only term repeats collapse while source spelling survives',async()=>{
 const result=await planRecoveryFollowUp(options({returnedLore:'Ａｓｔｅｒ Vale and Élodie are present.',rank:async()=>[],select:()=>['Ａｓｔｅｒ Vale','Aster Vale','Élodie','E\u0301lodie']}));
 expect(result.words).toEqual(['Ａｓｔｅｒ Vale','Élodie']);
});

test('selector cannot add terms absent from the scanned lore or use a substring as evidence',async()=>{
 const result=await planRecoveryFollowUp(options({returnedLore:'Mirabel lives here.',rank:async()=>[],select:()=>['Mira','Unknown Name']}));
 expect(result.reason).toBe('no-new-terms');expect(result.words).toEqual([]);
});

test('count and character quotas bound selector output without synthesizing terms',async()=>{
 const short=Array.from({length:150},(_,i)=>`Person ${i}`);
 const many=await planRecoveryFollowUp(options({returnedLore:short.join(', '),rank:async()=>[],select:()=>short}));
 expect(many.words).toEqual(short.slice(0,120));expect(many.words.join(', ').length).toBeLessThanOrEqual(6000);
 const long=Array.from({length:10},(_,i)=>`Person ${i} ${'a'.repeat(990)}`);
 const bounded=await planRecoveryFollowUp(options({returnedLore:[...long,'Tail Name'].join(', '),rank:async()=>[],select:()=>[...long,'Tail Name']}));
 expect(bounded.words.join(', ').length).toBeLessThanOrEqual(6000);expect(bounded.words).toContain('Tail Name');expect(bounded.words.length).toBeLessThan(long.length);
});

test('fallback names interleave across chunks and cap at 400',async()=>{
 let sequence=0,selectedNames:string[]=[];
 await planRecoveryFollowUp(options({returnedLore:'source prose '.repeat(6000),rank:async()=>[],names:()=>{const section=sequence++;return Array.from({length:450},(_,i)=>`Section ${section} Name ${i}`);},select:(_suggestions,names)=>{selectedNames=names;return [];}}));
 expect(sequence).toBeGreaterThan(1);expect(selectedNames).toHaveLength(400);
 expect(selectedNames.slice(0,sequence)).toEqual(Array.from({length:sequence},(_,i)=>`Section ${i} Name 0`));
 expect(selectedNames.filter(name=>name==='Section 0 Name 0')).toHaveLength(1);
});

test('large sources disclose sampling and cannot exceed the shared scan budget',async()=>{
 let maxChunk=0;
 const returnedLore='Startmarker '+('ordinary prose '.repeat(100000))+' Endmarker';
 const result=await planRecoveryFollowUp(options({returnedLore,rank:async text=>{maxChunk=Math.max(maxChunk,text.length);return [];},select:()=>['Startmarker','Endmarker']}));
 expect(result.sampled).toBe(true);expect(result.sourceCharacters).toBe(returnedLore.length);expect(result.scannedCharacters).toBeLessThanOrEqual(recoveryScanLimit);
 expect(result.sourceText.length).toBe(result.scannedCharacters);expect(maxChunk).toBeLessThanOrEqual(24000);expect(result.words).toEqual(['Startmarker','Endmarker']);
});

test('one failed chunk preserves successful sections with transparent failure metadata',async()=>{
 let call=0;
 const result=await planRecoveryFollowUp(options({returnedLore:'ordinary prose '.repeat(2500)+'\n\nAster Vale arrives.',rank:async()=>{if(call++===0)throw Error('one failed');return [{key:'Aster Vale',aliases:[]}];}}));
 expect(result.reason).toBe('ready');expect(result.failedSections).toBe(1);expect(result.sections).toBeGreaterThan(1);expect(result.words).toEqual(['Aster Vale']);
});

test('all failed chunks skip even when fallback names could be available',async()=>{
 let namesCalled=false;
 const result=await planRecoveryFollowUp(options({rank:async()=>{throw Error('failed');},names:()=>{namesCalled=true;return ['Aster Vale'];}}));
 expect(result.reason).toBe('scan-failed');expect(result.failedSections).toBe(result.sections);expect(result.words).toEqual([]);expect(namesCalled).toBe(false);
});

test('cancellation from beforeChunk propagates without becoming a scan failure',async()=>{
 await expect(planRecoveryFollowUp(options({beforeChunk:()=>{throw Error('Canceled');}}))).rejects.toThrow('Canceled');
});
