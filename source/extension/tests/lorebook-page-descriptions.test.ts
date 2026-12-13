import {test,expect} from 'bun:test';
import {createLorebookPageReader,lorebookPageEvidence,lorebookPageNotice} from '../shared/lorebook-page-descriptions';
import {context} from '../shared/download-context';
import {mergeLoreBenchmark,mergeLoreRecovery} from '../shared/lore-retrieval';

const page=(id:string,text='House Glasswyn guards the city.')=>({bookId:id,source:'lorebook-page' as const,sourceUrl:`https://janitorai.com/scripts/${id}`,status:'available',text});

test('entry-download read is reused, failed entry downloads still get a page, and scripts never do',async()=>{
 const calls:string[]=[];
 const reader=createLorebookPageReader(async(id)=>{calls.push(id);return page(id);},()=>{});
 await reader.read('complete','Complete');
 const pages=await reader.collect([{id:'complete',state:'downloaded'},{id:'missing',state:'unavailable'},{id:'script',state:'script'},{id:'missing',state:'unavailable'}]);
 expect(calls).toEqual(['complete','missing']);expect(pages.map(p=>p.bookId)).toEqual(calls);
 expect(lorebookPageNotice(pages)).toBe('Lorebook page descriptions: 2 of 2 available for recovery keywords.');
 const evidence=lorebookPageEvidence(pages);expect(evidence.available).toBe(2);
 expect(JSON.stringify(evidence)).not.toContain('Glasswyn');expect(evidence.pages[0].sha256).toHaveLength(64);
});

test('page reads share an eight-second budget and do not retry failures',async()=>{
 let now=0;const limits:number[]=[];
 const reader=createLorebookPageReader(async(id,options)=>{limits.push(options.timeoutMs);now+=4000;return {...page(id,''),status:'timeout'};},()=>{},()=>now);
 const result=await reader.collect(['a','b','c'].map(id=>({id,state:'unavailable'})));
 expect(limits).toEqual([4000,4000]);expect(result.map(p=>p.status)).toEqual(['timeout','timeout','skipped']);
 expect(result[2].reason).toBe('request-budget');await reader.read('a');expect(limits).toHaveLength(2);
});

test('page request count is bounded even when every request finishes immediately',async()=>{
 const calls:string[]=[];const reader=createLorebookPageReader(async id=>{calls.push(id);return page(id);},()=>{},()=>0);
 const result=await reader.collect(Array.from({length:12},(_,i)=>({id:'book'+i,state:'unavailable'})));
 expect(calls).toHaveLength(8);expect(result.filter(p=>p.reason==='request-budget')).toHaveLength(4);
});

test('a wrong-page result cannot enter keyword input or the saved text',async()=>{
 const reader=createLorebookPageReader(async()=>page('other'),()=>{});
 expect(await reader.read('expected')).toMatchObject({bookId:'expected',status:'invalid',text:'',reason:'different-page'});
});

test('rate limits and cancellation stop further optional reads',async()=>{
 let calls=0;const state={source:'janitor' as const,canceled:()=>false,active:true,pending:[]};
 await context.run(state,async()=>{
  const reader=createLorebookPageReader(async id=>{calls++;return {...page(id,''),status:'unavailable',httpStatus:429};},()=>{});
  await expect(reader.collect([{id:'a',state:'unavailable'},{id:'b',state:'unavailable'}])).rejects.toThrow('limiting');
  expect(reader.pages).toEqual([expect.objectContaining({bookId:'a',status:'interrupted',httpStatus:429})]);
 });expect(calls).toBe(1);
 await context.run({...state,canceled:()=>true},async()=>{
  const reader=createLorebookPageReader(async id=>{calls++;return page(id);},()=>{});
  await expect(reader.read('c')).rejects.toThrow('canceled');
 });expect(calls).toBe(1);
});

test('recovery merges persist fresh page input separately without importing it as entries or retaining stale input',()=>{
 const original:any={id:'card',source:'janitor-native',sourceUrl:'same',character:{name:'Card'},books:[{id:'public:a',kind:'public',worldInfo:{entries:{0:{content:'Original lore'}}}}],notices:['Lorebook page descriptions: 0 of 1 available for recovery keywords.'],loreRetrieval:{version:1,books:[{id:'a',state:'complete'}]},lorebookPageDescriptions:[page('old')]};
 const fresh:any={...original,books:[],notices:['Lorebook page descriptions: 1 of 1 available for recovery keywords.'],lorebookPageDescriptions:[page('a')],extractionDiagnostics:{recoveryMode:'benchmark',outcome:'completed',runId:'new'}};
 for(const merge of [mergeLoreBenchmark,mergeLoreRecovery]){
  const result=merge(original,fresh);expect(result.books).toEqual(original.books);
  expect(result.character).toEqual(original.character);expect(result.lorebookPageDescriptions).toEqual([page('a')]);
  expect(result.notices.filter((n:string)=>n.startsWith('Lorebook page descriptions:'))).toEqual(fresh.notices);
  fresh.lorebookPageDescriptions[0].text='mutated';expect(result.lorebookPageDescriptions[0].text).not.toBe('mutated');fresh.lorebookPageDescriptions=[page('a')];
  expect(merge(original,{...fresh,lorebookPageDescriptions:undefined}).lorebookPageDescriptions).toEqual([]);
 }
});


test('safe page failure details survive collection and diagnostics, while arbitrary error strings do not',async()=>{
 const reader=createLorebookPageReader(async id=>({...page(id,''),status:'unavailable',phase:'body',reason:'body-unreadable',errorName:'TypeError',httpStatus:200}),()=>{});
 const pages=await reader.collect([{id:'a',state:'downloaded'}]);
 expect(pages[0]).toMatchObject({phase:'body',reason:'body-unreadable',errorName:'TypeError',httpStatus:200});
 expect(lorebookPageEvidence(pages).pages[0]).toMatchObject({phase:'body',reason:'body-unreadable',errorName:'TypeError'});
 expect(lorebookPageNotice(pages)).toContain('1 failed to read.');
 const unsafe=createLorebookPageReader(async id=>({...page(id,''),status:'unavailable',phase:'PRIVATE_RESPONSE',reason:'PRIVATE_COOKIE',errorName:'PRIVATE_TOKEN'}),()=>{});
 expect(JSON.stringify(await unsafe.read('b'))).not.toContain('PRIVATE_');
});

test('page notices distinguish missing descriptions, unreadable formats, timeouts and skipped requests',()=>{
 const pages=[{...page('a',''),status:'empty',reason:'description-empty',phase:'parse'},{...page('b',''),status:'unavailable',reason:'page-store-missing',phase:'parse'},
  {...page('c',''),status:'timeout'},{...page('d',''),status:'skipped',reason:'request-budget'}];
 const notice=lorebookPageNotice(pages);
 for(const part of ['0 of 4','1 had no description','1 had an unrecognized page format','1 timed out','1 skipped at the request limit'])expect(notice).toContain(part);
});
