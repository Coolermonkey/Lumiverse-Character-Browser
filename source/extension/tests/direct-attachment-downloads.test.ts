import {test,expect} from 'bun:test';
import {collectDirectAttachments as extensionCollect} from '../shared/basic-engine';
import {collectDirectAttachments as helperCollect} from '../../helper/src/services/card-pulls/basic-engine';
import extensionVendor from '../shared/vendor/publiclore.js';
import helperVendor from '../../helper/src/services/card-pulls/vendor/publiclore.js';
import {context as extensionContext} from '../shared/download-context';
import {context as helperContext} from '../../helper/src/services/card-pulls/download-context';
const id='aabbccdd-aabb-4abc-8def-aabbccddeeff';
const meta={scripts:[1,2,3].map(n=>({id:'book-'+n,type:'lorebook'}))};
const book=(id:string)=>({id,title:'Fixture',accessible:true,downloadState:'public',isPublic:true,isCodePublic:true,worldInfo:{entries:{0:{content:'Whole original entry',key:['Fixture']}}}});
async function withFetch(mock:any,run:(page:any)=>Promise<void>){
 const previous={fetch:globalThis.fetch,document:(globalThis as any).document,localStorage:(globalThis as any).localStorage};
 globalThis.fetch=mock;(globalThis as any).document={cookie:''};(globalThis as any).localStorage={length:0};
 try{await run({evaluate:(fn:any,args:any)=>fn(args)});}finally{Object.assign(globalThis,previous);}
}
for(const [label,collect,vendor,context]of [['extension',extensionCollect,extensionVendor,extensionContext],['helper',helperCollect,helperVendor,helperContext]]as const){
 test(label+': direct lore downloads share a deadline and retain earlier results',async()=>{
  let clock=0;const timeouts:number[]=[];
  const actual=await collect(meta,null,{publicLore:{fetchPublicLorebook:async(_page:any,id:string,ref:any)=>{
   timeouts.push(ref.limits.timeoutMs);clock+=timeouts.length===1?59000:1000;return book(id);
  }}},()=>{},()=>clock);
  expect(timeouts).toEqual([30000,1000]);expect(actual.books).toHaveLength(2);expect(actual.outcomes[2]).toMatchObject({id:'book-3',state:'missing'});
  expect(actual.notices.join(' ')).toContain('limit');
 });
 test(label+': direct lore downloads share a byte budget and deduplicate case variants',async()=>{
  const requested:string[]=[];
  const actual=await collect({scripts:[{id:id.toUpperCase(),type:'lorebook'},{id,type:'lorebook'},...meta.scripts]},null,{publicLore:{fetchPublicLorebook:async(_p:any,id:string)=>{requested.push(id);return {...book(id),downloadBytes:16*1024*1024};}}},()=>{});
  expect(requested).toEqual([id,'book-1']);expect(actual.books).toHaveLength(2);expect(actual.outcomes.filter(row=>row.state==='missing')).toHaveLength(2);
 });
 test(label+': direct lore transport aborts oversized declared and streamed bodies',async()=>{
  for(const declared of [false,true]){
   let aborted=false;
   await withFetch(async(_url:any,options:any)=>{options.signal.addEventListener('abort',()=>{aborted=true;});return new Response(new Uint8Array(129),{headers:declared?{'content-length':'129'}:{}});},async page=>{
    const result=await vendor.fetchPublicLorebook(page,id,{limits:{timeoutMs:100,maxBytes:128,strictUtf8:true},readPageDescription:async()=>null});
    expect(result.accessible).toBe(false);expect(result.error).toContain('size limit');expect(result.worldInfo).toBeUndefined();expect(aborted).toBe(true);
   });
  }
 });
 test(label+': direct lore transport aborts stalled headers and bodies',async()=>{
  for(const phase of ['headers','body']){
   let aborted=false;
   await withFetch(async(_url:any,options:any)=>{
    if(phase==='headers')return new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>{aborted=true;reject(Error('private transport details'));}));
    return new Response(new ReadableStream({start(controller){options.signal.addEventListener('abort',()=>{aborted=true;controller.error(Error('private response details'));});}}));
   },async page=>{
    const result=await vendor.fetchPublicLorebook(page,id,{limits:{timeoutMs:5,maxBytes:1024,strictUtf8:true},readPageDescription:async()=>null});
    expect(result.error).toContain('time limit');expect(JSON.stringify(result)).not.toContain('private');expect(aborted).toBe(true);
   });
  }
 });
 test(label+': large valid lorebooks stay intact and malformed UTF-8 is not replaced',async()=>{
  const text='x'.repeat(4*1024*1024+100);
  await withFetch(async()=>new Response(JSON.stringify({id,is_public:true,is_code_public:true,script:[{content:text,key:['Fixture']}]})),async page=>{
   const result=await vendor.fetchPublicLorebook(page,id,{readPageDescription:async()=>null});expect(result.worldInfo.entries[0].content).toBe(text);
  });
  await withFetch(async()=>new Response(new Uint8Array([0xc3,0x28])),async page=>{
   const result=await vendor.fetchPublicLorebook(page,id,{readPageDescription:async()=>null});expect(result.accessible).toBe(false);expect(result.error).toContain('unreadable');
  });
 });
 test(label+': oversized rate-limit bodies still stop further attachment requests',async()=>{
  let calls=0;const state:any={source:'janitor',canceled:()=>false,active:true,pending:[]};
  await withFetch(async()=>{calls++;return new Response('private rate limit body',{status:429,headers:{'content-length':String(17*1024*1024)}});},async page=>{
   await expect(context.run(state,()=>collect(meta,page,{publicLore:vendor},()=>{}))).rejects.toThrow('limiting requests');
  });
  expect(calls).toBe(1);expect(state.issue.status).toBe(429);
 });
}
