import {test,expect} from 'bun:test';
import {createHelperTransport} from '../src/helper-transport';
import {frames} from '../src/transport';
import {createExtension,helperEndpoint} from '../src/helper-backend';

test('a broken chunk stream promptly rejects only its matching request',async()=>{
 let receive:(value:any)=>void=()=>{},seq=0;const sent:any[]=[];
 const transport=createHelperTransport({uuid:{v4:()=>String(++seq)},onBackendMessage:(fn:any)=>{receive=fn;return()=>{};},sendToBackend:(value:any)=>sent.push(value)});
 try{
  const bad=transport.request('preview').catch(error=>error);
  const good=transport.request('state');
  receive({_jarChunk:true,requestId:sent[0].requestId,total:2,index:1,text:'broken'});
  const error=await Promise.race([bad,new Promise(resolve=>setTimeout(()=>resolve('still pending'),40))]);
  expect(error).toMatchObject({code:'CONNECTION_INTERRUPTED',retryable:true});
  receive({...sent[1],data:{ready:true}});expect(await good).toEqual({ready:true});
 }finally{transport.dispose();}
});

test('layout samples store only the selected public description and viewport under the requesting user',async()=>{
 const writes:any[]=[];
 const job={operation:'janitor-info',status:'done',info:{url:'https://janitorai.com/characters/a?ref=x',descriptionHtml:'<p>Layout</p>',greetings:['excluded'],definitionHtml:'excluded'}};
 const app=createExtension({userStorage:{getJson:async()=>({endpoint:'http://localhost:43127'}),setJson:async(...args:any[])=>writes.push(args)},
  enclave:{get:async()=>'fixture'},onFrontendMessage:()=>()=>{},cors:async(_url:string,opts:any)=>{
   expect(JSON.parse(opts.body).path).toBe('/jobs/card-example');return {status:200,body:JSON.stringify({data:job})};
  }});
 const args={id:'card-example',width:290,viewportWidth:390};
 try{
  await app.dispatch('sample-owner','save-preview-layout',args);
  expect(writes).toEqual([['helper-v1/diagnostics/preview-layout.json',{format:1,source:'janitor',url:'https://janitorai.com/characters/a',width:290,viewportWidth:390,descriptionHtml:'<p>Layout</p>'},{userId:'sample-owner'}]]);
  await expect(app.dispatch('sample-owner','save-preview-layout',{...args,width:0})).rejects.toThrow();
  job.operation='inspect';await expect(app.dispatch('sample-owner','save-preview-layout',args)).rejects.toThrow();
  expect(writes).toHaveLength(1);
 }finally{app.dispose();}
});
test('helper transport correlates replies, rejects errors, and reassembles large cards',async()=>{
 let receive:(value:any)=>void=()=>{},seq=0;const sent:any[]=[];
 const transport=createHelperTransport({uuid:{v4:()=>String(++seq)},onBackendMessage:(fn:any)=>{receive=fn;return()=>{};},sendToBackend:(value:any)=>sent.push(value)});
 const first=transport.request('preview',{id:'one'}),second=transport.request('state');
 receive({...sent[1],data:{ready:true}});expect(await second).toEqual({ready:true});
 for(const frame of frames({...sent[0],data:{description:'x'.repeat(700000)}}))receive(frame);
 expect((await first).description.length).toBe(700000);
 const failure=transport.request('state');receive({...sent[2],error:'Offline',retryable:true});let error:any;try{await failure;}catch(e){error=e;}expect(error.retryable).toBe(true);transport.dispose();
});
test('pairing endpoint rejects arbitrary remote URLs, credentials and paths',()=>{
 expect(helperEndpoint('http://127.0.0.1:43127')).toBe('http://127.0.0.1:43127');
 for(const value of ['https://example.com','http://user:pass@localhost:43127','http://127.0.0.1:43127/path','http://127.0.0.1:43127?token=x'])expect(()=>helperEndpoint(value)).toThrow();
});
test('concurrent state reads share one heartbeat and filters resync after restart or disconnect',async()=>{
 let instanceId='first',online=true;
 const calls:string[]=[];
 const app=createExtension({userStorage:{getJson:async(path:string,o:any)=>path.endsWith('helper.json')?{endpoint:'http://localhost:43127'}:o.fallback,list:async()=>[]},
  enclave:{get:async()=>'fixture'},onFrontendMessage:()=>()=>{},cors:async(_url:string,opts:any)=>{
   const {path}=JSON.parse(opts.body);calls.push(path);if(!online)throw Error('Offline');
   return {status:200,body:JSON.stringify({data:path==='/heartbeat'?{instanceId,protocol:1,ready:[]}:[]})};
  }});
 try{
  await Promise.all([app.dispatch('user','state',{}),app.dispatch('user','state',{})]);expect(calls).toEqual(['/heartbeat','/filters']);
  await app.heartbeat('user');expect(calls.filter(c=>c==='/filters')).toHaveLength(1);
  instanceId='second';await app.heartbeat('user');expect(calls.filter(c=>c==='/filters')).toHaveLength(2);
  online=false;await expect(app.heartbeat('user')).rejects.toThrow();
  online=true;await app.heartbeat('user');expect(calls.filter(c=>c==='/filters')).toHaveLength(3);
 }finally{app.dispose();}
});

test('foreground recovery releases stale reads and preserves a pending download start',async()=>{
  let next=0,receive:(message:any)=>void=()=>{};const sent:any[]=[];
  const transport=createHelperTransport({uuid:{v4:()=>String(++next)},onBackendMessage:(fn:any)=>{receive=fn;return()=>{};},sendToBackend:(m:any)=>sent.push(m)});
  try{
    const browse=transport.request('start',{operation:'browse',transient:true}).catch(e=>e);
    const download=transport.request('start',{operation:'inspect',queueTicket:'queued'});
    transport.interruptReads();
    expect((await browse).code).toBe('CONNECTION_INTERRUPTED');
    receive({...sent[0],data:{id:'stale'}});receive({...sent[1],data:{id:'original'}});
    expect(await download).toEqual({id:'original'});expect(sent.length).toBe(2);
    const timeout=await transport.request('state',{},10).catch(e=>e);
    expect(timeout.code).toBe('CONNECTION_INTERRUPTED');
  }finally{transport.dispose();}
});
