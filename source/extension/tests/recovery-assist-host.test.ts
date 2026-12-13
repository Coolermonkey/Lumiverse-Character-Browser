import {test,expect} from 'bun:test';
import {createRecoveryAssistHost} from '../src/recovery-assist-host';
import {createAssistBroker} from '../../helper/src/services/card-pulls/recovery-assist-broker';
import {mapAssistInstruction} from '../shared/recovery-map-assist';
import {crossPassageAssistInstruction,prepareCrossPassageAssist,validCrossPassageAssistPrompt} from '../shared/recovery-cross-passage-assist';
import {assistInstruction} from '../shared/recovery-assist';
const settings={mode:'both' as const,connectionId:'chosen',model:'fast-fixture',provider:'fixture'};
const input={phase:'initial' as const,passages:['Qelvoria rules.'],candidates:[]};
const wait=()=>new Promise(r=>setTimeout(r,5));
function harness(generate:any,timeout=1000){
 const broker=createAssistBroker(2000),calls:any[]=[],lookups:any[]=[];let saved={...settings},permission=true;
 const api={permissions:{has:()=>permission},connections:{list:async(user:string)=>{lookups.push(user);return [{...settings,id:'chosen',name:'Fast'}];},get:async(id:string,user:string)=>{lookups.push([id,user]);return id==='chosen'?{...settings,id}:null;}},generate:{raw:async(request:any)=>{calls.push(request);return generate(request);}}};
 const source=async(user:string,path:string,body?:any)=>{if(path==='/assist-settings')return saved;if(path==='/assist-save'){saved=body;broker.cancel(user);return saved;}if(path==='/assist-poll')return broker.poll(user);if(path==='/assist-result')return broker.complete(user,body.id,body);throw Error('Unexpected path');};
 const host=createRecoveryAssistHost(api,source,timeout);
 return {broker,host,calls,lookups,deny:()=>{permission=false;},request:(user='owner',request:any=input)=>broker.request(user,saved,request,()=>{})};
}
test('host dispatch uses only the explicitly selected user-owned connection and returns no keys',async()=>{
 const h=harness(async()=>({content:'{"candidates":[]}',finish_reason:'stop'}));try{
  const result=h.request();await h.host.poll('owner');expect(await result).toMatchObject({text:'{"candidates":[]}'});
  expect(h.calls).toHaveLength(1);expect(h.calls[0]).toMatchObject({type:'raw',userId:'owner',connection_id:'chosen',model:'fast-fixture',provider:'fixture',reasoning:{source:'inherit'}});expect(h.calls[0].tools).toBeUndefined();expect(h.lookups).toContainEqual(['chosen','owner']);
  const view=await h.host.settings('owner');expect(view.connections[0]).toEqual({id:'chosen',name:'Fast',model:'fast-fixture',provider:'fixture'});
 }finally{h.host.dispose();h.broker.cancel('owner');}
});

test('host dispatches targeted evidence requests with the new prompt and preserves the legacy branch and inherited settings',async()=>{
 const h=harness(async()=>({content:'{"nodes":[]}',finish_reason:'stop'}));
 try{
  const request={task:'expand-evidence-map-v1',phase:'initial',targets:[{id:'t1',sourceId:'notes',quote:'Alder works with Coach.',anchor:'Alder',relation:'actor-role',question:'Which role works with Alder?',surfaceForms:['Coach'],phase:'initial'}],coveredTerms:['Alder']};
  const pending=h.request('owner',request);await h.host.poll('owner');await pending;
  expect(h.calls[0].messages[0].content).toBe(mapAssistInstruction);expect(JSON.parse(h.calls[0].messages[1].content)).toEqual(request);
  expect(h.calls[0]).toMatchObject({connection_id:'chosen',parameters:{temperature:0,max_tokens:10000},reasoning:{source:'inherit'}});
  const legacy=h.request();await h.host.poll('owner');await legacy;expect(h.calls[1].messages[0].content).toBe(assistInstruction);
  const invalid=h.request('owner',{...request,targets:[...request.targets,...request.targets]}).catch(e=>e.code);await h.host.poll('owner');expect(await invalid).toBe('unavailable');expect(h.calls).toHaveLength(2);
 }finally{h.host.dispose();h.broker.cancel('owner');}
});

test('host forwards bounded attempted history separately from passages and rejects an oversized history',async()=>{
 const h=harness(async()=>({content:'{"candidates":[]}',finish_reason:'stop'}));try{
  const request={...input,phase:'follow-up',attemptedClues:['Old Harbor','Varneth']};
  const result=h.request('owner',request);await h.host.poll('owner');await result;
  expect(JSON.parse(h.calls[0].messages[1].content)).toEqual(request);
  const invalid=h.request('owner',{...request,attemptedClues:Array(121).fill('Old Harbor')}).catch(e=>e.code);
  await h.host.poll('owner');expect(await invalid).toBe('unavailable');expect(h.calls).toHaveLength(1);
 }finally{h.host.dispose();h.broker.cancel('owner');}
});

test('host and broker dispatch observed cross-passage requests without changing connection, reasoning or generation budget',async()=>{
 const h=harness(async()=>({content:'{"nodes":[]}',finish_reason:'stop'}));
 try{
  const prepared=prepareCrossPassageAssist({phase:'initial',sources:[{id:'card',kind:'card-definition',text:'Alder leads the Cerulean Fleet.'},{id:'observed',kind:'observed-lore',text:'The Cerulean Fleet answers to the harborwarden at Dunmere.'}],baseline:['Cerulean Fleet'],attemptedText:'Alder leads the Cerulean Fleet.',attemptedClues:[]});
  const request=prepared.prompt;expect(request).toBeDefined();expect(validCrossPassageAssistPrompt(request)).toBe(true);
  const pending=h.request('owner',request);await h.host.poll('owner');await pending;
  expect(h.calls).toHaveLength(1);expect(h.calls[0].messages[0].content).toBe(crossPassageAssistInstruction);expect(JSON.parse(h.calls[0].messages[1].content)).toEqual(request);
  expect(h.calls[0]).toMatchObject({userId:'owner',connection_id:'chosen',model:'fast-fixture',provider:'fixture',parameters:{temperature:0,max_tokens:10000},reasoning:{source:'inherit'}});expect(h.calls[0].tools).toBeUndefined();
  const invalidRequests=[
   {...request,passages:[...request!.passages,request!.passages[0]]},
   {...request,passages:request!.passages.map((p,i)=>i===0?{...p,fullyAttempted:true,attemptedRanges:[]}:p)},
   {...request,passages:request!.passages.map((p,i)=>i===0?{...p,fullyAttempted:true,attemptedRanges:[{start:0,end:p.text.length-1}]}:p)},
   {...request,passages:request!.passages.map((p,i)=>i===0?{...p,attemptedRanges:[{start:0,end:p.text.length+1}]}:p)},
  ];
  for(const invalid of invalidRequests){const result=h.request('owner',invalid).catch(e=>e.code);await h.host.poll('owner');expect(await result).toBe('unavailable');}
  expect(h.calls).toHaveLength(1);
 }finally{h.host.dispose();h.broker.cancel('owner');}
});
test('a provider that ignores cancellation still times out and falls back',async()=>{
 const h=harness(()=>new Promise(()=>{}),15);try{const outcome=h.request().catch(e=>e.code);await h.host.poll('owner');expect(await outcome).toBe('timeout');expect(h.calls[0].signal.aborted).toBe(true);}finally{h.host.dispose();h.broker.cancel('owner');}
});

test('host forwards source-proven profile guidance and rejects fabricated or malformed annotations before generation',async()=>{
 const h=harness(async()=>({content:'{"nodes":[]}',finish_reason:'stop'}));
 try{
  const text='<alder_vale>\nAlder Vale\nIdentity: Human male, longtime harbor resident.\nOrigin: Raised near the north pier by a shipwright named Briar Holt.\nPersonality: Patient and careful when helping neighbors.\nSpeech: Quiet and precise with visiting sailors.\n</alder_vale>';
  const prepared=prepareCrossPassageAssist({phase:'follow-up',sources:[{id:'observed',kind:'newly-recovered-lore',text}],baseline:['harbor'],attemptedText:'',attemptedClues:[]});
  const request=prepared.prompt!;expect(validCrossPassageAssistPrompt(request)).toBe(true);
  expect(request.observedProfiles).toHaveLength(1);
  const profile=request.observedProfiles![0];expect(profile).toMatchObject({subject:'Alder Vale',state:'recovered-profile-observed',sourceId:'observed'});
  const pending=h.request('owner',request);await h.host.poll('owner');await pending;
  expect(JSON.parse(h.calls[0].messages[1].content)).toEqual(request);
  expect(h.calls[0]).toMatchObject({connection_id:'chosen',parameters:{temperature:0,max_tokens:10000},reasoning:{source:'inherit'}});
  const invalidProfiles=[
   {...profile,subject:'Unobserved Name'},
   {...profile,subject:'Briar Holt',nameOffset:text.indexOf('Briar Holt')},
   {...profile,sourceId:'unobserved-source'},
   {...profile,nameOffset:profile.nameOffset+1},
   {...profile,fields:profile.fields.map((f,i)=>i===0?{...f,end:text.length+1}:f)},
   {...profile,state:'all-lore-recovered'},
   {...profile,subject:42},
   {},
  ];
  for(const bad of invalidProfiles){
   const invalid={...request,observedProfiles:[bad]};expect(validCrossPassageAssistPrompt(invalid)).toBe(false);
   const result=h.request('owner',invalid).catch(e=>e.code);await h.host.poll('owner');expect(await result).toBe('unavailable');
  }
  expect(h.calls).toHaveLength(1);
  // Previously saved requests remain usable without the new optional guidance.
  const {observedProfiles,...withoutGuidance}=request;
  const legacy=h.request('owner',withoutGuidance);await h.host.poll('owner');await legacy;expect(h.calls).toHaveLength(2);
 }finally{h.host.dispose();h.broker.cancel('owner');}
});
test('permission failure does not invoke generation',async()=>{
 const h=harness(()=>{throw Error('Should not call');});try{h.deny();const outcome=h.request().catch(e=>e.code);await h.host.poll('owner');expect(await outcome).toBe('permission');expect(h.calls).toHaveLength(0);expect((await h.host.settings('owner')).available).toBe(false);}finally{h.host.dispose();h.broker.cancel('owner');}
});
test('native cancellation aborts the outstanding host request on the next poll',async()=>{
 const h=harness(()=>new Promise(()=>{}));try{const outcome=h.request().catch(e=>e.code);await h.host.poll('owner');await wait();h.broker.cancel('owner');await h.host.poll('owner');expect(await outcome).toBe('canceled');expect(h.calls[0].signal.aborted).toBe(true);}finally{h.host.dispose();h.broker.cancel('owner');}
});
test('connection ownership is validated at save and raw provider errors are not returned',async()=>{
 const h=harness(()=>{throw Error('Secret provider body');});try{
  await expect(h.host.save('owner',{mode:'both',connectionId:'other'})).rejects.toThrow('no longer available');
  const outcome=h.request().catch(e=>e.message);await h.host.poll('owner');expect(await outcome).not.toContain('Secret');
  const off=await h.host.save('owner',{mode:'off'});expect(off.mode).toBe('off');
 }finally{h.host.dispose();h.broker.cancel('owner');}
});
test('truncated provider output is not accepted',async()=>{
 const h=harness(async()=>({content:'{"candidates":[]}',finish_reason:'length'}));try{const outcome=h.request().catch(e=>e.code);await h.host.poll('owner');expect(await outcome).toBe('unavailable');}finally{h.host.dispose();h.broker.cancel('owner');}
});
test('broker isolates accounts, claims only once, rejects late results and times out without a host',async()=>{
 const b=createAssistBroker(25);const outcome=b.request('one',settings,input,()=>{}).catch(e=>e.code);
 expect(b.poll('two').requests).toEqual([]);const task=b.poll('one').requests[0];expect(b.poll('one').requests).toEqual([]);
 expect(b.complete('two',task.id,{text:'{}'}).accepted).toBe(false);expect(await outcome).toBe('timeout');expect(b.complete('one',task.id,{text:'{}'}).accepted).toBe(false);
});
test('broker notices extraction cancellation without a host polling',async()=>{
 const b=createAssistBroker(1000);let canceled=false;const outcome=b.request('one',settings,input,()=>{if(canceled)throw Error('canceled');}).catch(e=>e.code);canceled=true;expect(await outcome).toBe('canceled');expect(b.poll('one').active).toEqual([]);
});

test('host and broker preserve whitelisted request metrics without raw provider data',async()=>{
 const h=harness(async()=>({content:'{"candidates":[]}',finish_reason:'stop',reasoning:'SECRET',usage:{prompt_tokens:250,completion_tokens:80,total_tokens:330,provider_raw:{completion_tokens_details:{reasoning_tokens:20},private:'SECRET'}}}));
 try{const pending=h.request();await h.host.poll('owner');const result:any=await pending;
  expect(result.telemetry).toMatchObject({requestedReasoningSource:'inherit',timeoutMs:1000,brokerTimeoutMs:2000,finishReason:'stop',responseCharacters:17,usage:{promptTokens:250,completionTokens:80,totalTokens:330,reasoningTokens:20}});
  for(const field of ['hostElapsedMs','generationElapsedMs','brokerElapsedMs','queueWaitMs'])expect(result.telemetry[field]).toBeGreaterThanOrEqual(0);
  expect(result.telemetry.brokerElapsedMs).toBeGreaterThanOrEqual(result.telemetry.generationElapsedMs);
  expect(JSON.stringify(result)).not.toContain('SECRET');expect(result.telemetry).not.toHaveProperty('effectiveReasoning');
 }finally{h.host.dispose();h.broker.cancel('owner');}
});
test('timeout diagnostics distinguish a model request from a host that never claimed work',async()=>{
 const h=harness(()=>new Promise(()=>{}),15);
 try{const pending=h.request().catch(e=>e);await h.host.poll('owner');const error=await pending;
  expect(error.code).toBe('timeout');expect(error.telemetry).toMatchObject({requestedReasoningSource:'inherit',timeoutMs:15,brokerTimeoutMs:2000});
  expect(error.telemetry.generationElapsedMs).toBeGreaterThanOrEqual(10);expect(error.telemetry.usage).toBeUndefined();
 }finally{h.host.dispose();h.broker.cancel('owner');}
 const broker=createAssistBroker(15),error=await broker.request('owner',settings,input,()=>{}).catch(e=>e);
 expect(error.code).toBe('timeout');expect(error.telemetry.brokerTimeoutMs).toBe(15);expect(error.telemetry.queueWaitMs).toBeUndefined();expect(error.telemetry.generationElapsedMs).toBeUndefined();
});
test('broker drops unknown metadata and records generation metrics even when output is rejected',async()=>{
 const broker=createAssistBroker();const pending=broker.request('owner',settings,input,()=>{});const task=broker.poll('owner').requests[0];
 broker.complete('owner',task.id,{text:'{}',telemetry:{apiKey:'SECRET',usage:{promptTokens:100,raw:'SECRET'},generationElapsedMs:-1}});
 expect((await pending).telemetry?.usage).toEqual({promptTokens:100});
 const h=harness(async()=>({content:'truncated',finish_reason:'length',usage:{completion_tokens:10000}}));
 try{const failed=h.request().catch(e=>e);await h.host.poll('owner');const error=await failed;
  expect(error.code).toBe('unavailable');expect(error.telemetry).toMatchObject({finishReason:'length',usage:{completionTokens:10000}});
 }finally{h.host.dispose();h.broker.cancel('owner');}
});
