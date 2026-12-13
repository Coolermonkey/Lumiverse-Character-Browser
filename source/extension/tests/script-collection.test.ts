import {test,expect} from 'bun:test';
import {collectScriptSources} from '../shared/script-collection';
import {context} from '../shared/download-context';
import trigger from '../shared/vendor/autotrigger';

const id=(n:number)=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
const refs=(count:number)=>Array.from({length:count},(_,n)=>({id:id(n),title:'Script '+n}));
const reply=(url:string,script='// Original source\r\n')=>({status:200,body:JSON.stringify({id:url.split('/').pop(),type:'advanced',script})});

test('script collection uses exact identity, bounded authenticated transport and preserves source',async()=>{
 const source='\uFEFF// Héllo 🌙\r\nglobalThis.SHOULD_NOT_EXECUTE=true;\r\n';
 const calls:any[]=[];
 const rows=await collectScriptSources(refs(2),async(...args)=>{calls.push(args);return reply(args[0],source);},()=>{});
 expect(calls).toHaveLength(2);
 expect(calls[0]).toEqual([`https://janitorai.com/hampter/script/${id(0)}`,{method:'GET',headers:{accept:'application/json'}},{timeoutMs:5000,maxBytes:2097152,strictUtf8:true}]);
 expect(rows[0]).toMatchObject({id:id(0),sourceKind:'janitor-download',state:'retrieved',source:{text:source,bytes:Buffer.byteLength(source)}});
 expect((globalThis as any).SHOULD_NOT_EXECUTE).toBeUndefined();
 expect((rows[0] as any).fetchedAt).toBeGreaterThan(0);
});

test('optional script failures retain references without leaking server bodies or transport messages',async()=>{
 let n=0;
 const rows=await collectScriptSources(refs(4),async url=>{
  if(n++===0)return {status:403,body:'PRIVATE_DENIED_BODY'};
  if(n===2)throw Error('PRIVATE_TOKEN_TRANSPORT');
  if(n===3)throw Error('AUTHED_FETCH_TIMEOUT|PRIVATE_DETAIL');
  return reply(url);
 },()=>{});
 expect(rows.map(row=>row.state)).toEqual(['unavailable','unavailable','timeout','retrieved']);
 expect(JSON.stringify(rows)).not.toContain('PRIVATE');
});

test('script and advanced metadata retain their type when the response omits it',async()=>{
 for(const type of ['script','advanced']){
  const rows=await collectScriptSources([{...refs(1)[0],type}],async url=>({status:200,body:JSON.stringify({id:url.split('/').pop(),script:'// source'})}),()=>{});
  expect((rows[0] as any).attachmentType).toBe(type);
 }
});

test('script collection respects request and elapsed budgets',async()=>{
 let calls=0;
 const rows=await collectScriptSources(refs(18),async url=>{calls++;return reply(url);},()=>{});
 expect(calls).toBe(16);expect(rows).toHaveLength(18);expect(rows.slice(16).every(row=>row.state==='skipped')).toBe(true);
 let clock=0;calls=0;
 const timed=await collectScriptSources(refs(5),async url=>{calls++;clock+=10000;return reply(url);},()=>{},()=>clock);
 expect(calls).toBe(2);expect(timed.slice(2).every(row=>row.state==='skipped')).toBe(true);
});

test('canonical output removes case-variant duplicates without merging distinct script identities',async()=>{
 const a='aabbccdd-aabb-4abc-8def-aabbccddeeff',b='bbccddaa-aabb-4abc-8def-aabbccddeeff';let calls=0;
 const rows=await collectScriptSources([{id:a},{id:a.toUpperCase()},{id:b}],async url=>{calls++;return reply(url);},()=>{});
 expect(calls).toBe(2);expect(rows.map(row=>row.id)).toEqual([a,b]);
});

test('the capture has an aggregate source limit without truncating or losing attachments',async()=>{
 const text='x'.repeat(1024*1024);let calls=0;
 const rows=await collectScriptSources(refs(6),async url=>{calls++;return reply(url,text);},()=>{});
 expect(calls).toBe(4);expect(rows).toHaveLength(6);
 expect(rows.slice(0,4).every((row:any)=>row.source.text===text)).toBe(true);
 expect(rows.slice(4).every(row=>row.state==='skipped')).toBe(true);
});

test('rate limits stop the script pass and preserve the existing download queue cooldown',async()=>{
 let calls=0;
 const state:any={source:'janitor',canceled:()=>false,active:true,pending:[]};
 await context.run(state,async()=>{
  await expect(collectScriptSources(refs(3),async()=>{calls++;return {status:429,body:'PRIVATE'};},()=>{})).rejects.toThrow('limiting requests');
 });
 expect(calls).toBe(1);expect(state.issue.status).toBe(429);
});

test('escaped source is bounded by stored JSON size as well as raw bytes',async()=>{
 const text='\u0000'.repeat(240000);
 const rows=await collectScriptSources(refs(10),async url=>reply(url,text),()=>{});
 expect(rows.some(row=>row.state==='skipped')).toBe(true);
 expect(new TextEncoder().encode(JSON.stringify(rows)).byteLength).toBeLessThanOrEqual(8*1024*1024);
 expect(rows.filter((row:any)=>row.source).every((row:any)=>row.source.text===text)).toBe(true);
});

test('reused script responses obey identity, type, structure and aggregate limits without refetching',async()=>{
 const attachments=refs(7),large='x'.repeat(1024*1024),downloaded=new Map(attachments.map(ref=>[ref.id,reply(ref.id,large)]));
 const held=await collectScriptSources(attachments,async()=>{throw Error('must not refetch');},()=>{},Date.now,downloaded);
 expect(held.filter(row=>row.source)).toHaveLength(4);expect(held.slice(4).every(row=>row.state==='skipped')).toBe(true);
 for(const record of [{id:id(1),type:'advanced',script:'wrong identity'},{id:id(0),type:'lorebook',script:'legacy ambiguous code'},{id:id(0),type:'advanced',script:JSON.stringify([{content:'structured lore'}])}]){
  const rows=await collectScriptSources(refs(1),async()=>{throw Error('must not refetch');},()=>{},Date.now,new Map([[id(0),{status:200,body:JSON.stringify(record)}]]));
  expect(rows[0].source).toBeUndefined();expect(['invalid','not-script']).toContain(rows[0].state);
 }
});

test('canceling a collection prevents any later request and rejects the unfinished extraction',async()=>{
 let canceled=false,calls=0;
 await context.run({source:'janitor',canceled:()=>canceled,active:true,pending:[]},async()=>{
  await expect(collectScriptSources(refs(3),async url=>{calls++;canceled=true;return reply(url);},()=>{})).rejects.toThrow('Download canceled');
 });
 expect(calls).toBe(1);
});

test('a rate-limited response with an unreadable body still stops the queue',async()=>{
 let calls=0;
 const state:any={source:'janitor',canceled:()=>false,active:true,pending:[]};
 await context.run(state,async()=>{
  await expect(collectScriptSources(refs(2),async()=>{calls++;throw Error('AUTHED_FETCH_TOO_LARGE_HTTP_429|phase=body|reason=response-too-large|httpStatus=429');},()=>{})).rejects.toThrow('limiting requests');
 });
 expect(calls).toBe(1);expect(state.issue.status).toBe(429);
});

test('invalid references and unavailable transport never issue requests',async()=>{
 const invalid=await collectScriptSources([{id:'../../unsafe',title:'Old ref'}],async()=>{throw Error('must not request');},()=>{});
 expect(invalid).toMatchObject([{id:'../../unsafe',state:'invalid'}]);
 const skipped=await collectScriptSources(refs(1),undefined,()=>{});
 expect(skipped[0].state).toBe('skipped');
});

test('strict script transport rejects malformed UTF-8 rather than changing source bytes',async()=>{
 const page={evaluate:async(fn:any,args:any)=>{
  const previous={fetch:globalThis.fetch,document:(globalThis as any).document,localStorage:(globalThis as any).localStorage};
  try{
   (globalThis as any).document={cookie:''};(globalThis as any).localStorage={length:0};
   globalThis.fetch=(async()=>new Response(new Uint8Array([0xc3,0x28]))) as any;
   return await fn(args);
  }finally{globalThis.fetch=previous.fetch;(globalThis as any).document=previous.document;(globalThis as any).localStorage=previous.localStorage;}
 }};
 await expect(trigger.authedFetch(page,`https://janitorai.com/hampter/script/${id(0)}`,{}, {timeoutMs:50,maxBytes:1024,strictUtf8:true})).rejects.toThrow('phase=decode');
 expect(await trigger.authedFetch(page,`https://janitorai.com/hampter/script/${id(0)}`,{}, {timeoutMs:50,maxBytes:1024})).toEqual({status:200,body:'�('});
});
