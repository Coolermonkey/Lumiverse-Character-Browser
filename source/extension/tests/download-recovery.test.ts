import {test,expect} from 'bun:test';
import {createController} from '../shared/controller';
import {createDownloadSafety} from '../shared/download-safety';
import {createCaptureCache} from '../shared/capture-cache';
function fixture(){
 const files=new Map<string,any>(),jobs=new Map<string,any>(),cards=new Map<string,any>(),outcomes=new Map<string,string>(),created:any[]=[];
 let sequence=0,lookupError:Error|undefined,time=100_000;
 const safety=createDownloadSafety(()=>null,()=>{},()=>time);
 const api:any={permissions:{has:async()=>true},userStorage:{getJson:async(p:string,o:any)=>structuredClone(files.get(o.userId+':'+p)??o.fallback),setJson:async(p:string,v:any,o:any)=>{files.set(o.userId+':'+p,structuredClone(v));}},characters:{create:async(c:any,user:string)=>{created.push({c,user});return{id:'char-'+created.length};}},world_books:{create:async()=>({id:'book'}),entries:{create:async()=>({id:'entry'})}}};
 const native=async(user:string,path:string,args:any={})=>{
  if(path==='/download-result'){const card=[...cards.values()].find(c=>c.downloadTicket===args.ticket);return card?{captureId:card.id}:outcomes.has(args.ticket)?{outcome:outcomes.get(args.ticket)}:{};}
  if(path.startsWith('/captures/'))return structuredClone(cards.get(path.slice(10)));
  if(path==='/captures')return {captures:[...cards.values()],active:[]};
  if(path==='/jobs'){const gate=safety.reserve(args.operation.split('-')[0]==='inspect'?'janitor':args.operation.split('-')[0]);if(!gate.allowed)return{safetyWait:true,safety:gate.safety};const job={id:'job-'+(++sequence),status:'running',user};jobs.set(job.id,job);return job;}
  if(path.startsWith('/jobs/')){if(lookupError)throw lookupError;const job=jobs.get(path.slice(6));if(!job||job.user!==user)throw Object.assign(Error('This job is no longer available.'),{code:'DOWNLOAD_JOB_MISSING'});return job;}
  return {};
 };
 let handle=createController(api,native);
 const target=(source:string,n=1)=>source==='chub'?'maker/card'+n:source==='janitor'?'https://janitorai.com/characters/11111111-1111-1111-1111-'+String(n).padStart(12,'0'):'11111111-1111-1111-1111-'+String(n).padStart(12,'0');
 return {files,jobs,cards,outcomes,created,safety,target,call:(command:string,args:any={},user='alice')=>handle(user,command,args),restart(){jobs.clear();handle=createController(api,native);},fail(error:Error|undefined){lookupError=error;},advance(){time+=61_000;},
  async add(source:string,ticket:string,n=1){await handle('alice','enqueue-download',{source,target:target(source,n),ticket,name:ticket});},
  async start(source:string,ticket:string,n=1){return handle('alice','start',{operation:source==='janitor'?'inspect':source+'-inspect',...(source==='janitor'?{url:target(source,n)}:{path:target(source,n)}),queueTicket:ticket});},
  capture(ticket:string,source='chub'){const card={id:'capture-'+ticket,source:source==='janitor'?'janitor-native':source,downloadTicket:ticket,ready:true,fingerprint:ticket,character:{name:ticket,description:'definition',firstMessage:'hello'},books:[]};cards.set(card.id,card);return card;}
 };
}
test('four interrupted sources return to queue order once, preserving pauses and pacing',async()=>{
 const f=fixture(),ids:string[]=[];
 for(const source of ['chub','janitor','saucepan','datacat']){await f.add(source,source);ids.push((await f.start(source,source)).id);}
 await f.add('chub','later',2);f.safety.pause(true);f.restart();
 await Promise.all([...ids,...ids].map(id=>f.call('ack-job',{id})));
 const state=await f.call('state');expect(state.queue.waiting.map((x:any)=>x.ticket)).toEqual(['chub','janitor','saucepan','datacat','later']);expect(Object.keys(state.downloads)).toHaveLength(0);
 expect(state.queue.waiting.slice(0,4).every((x:any)=>x.resumeCount===1)).toBe(true);
 expect((await f.start('chub','chub')).safetyWait).toBe(true);f.safety.pause(false);expect((await f.start('chub','chub')).safetyWait).toBe(true);
 f.advance();const restarted=await f.start('chub','chub');expect(restarted.id).toBeTruthy();expect((await f.call('state')).queue.waiting).toHaveLength(4);
 expect((await f.call('ack-job',{id:ids[0]})).recovered).toBe(true);expect((await f.call('state')).downloads.chub.id).toBe(restarted.id);
 expect((await f.call('state',{},'bob')).queue.waiting).toHaveLength(0);
});
test('restart reuses a complete local download and does not repeat a saved or interrupted import',async()=>{
 for(const status of [undefined,'done','running','partial','failed']){
  const f=fixture();await f.add('chub','one');const job=await f.start('chub','one');const capture=f.capture('one');
  if(status)f.files.set('alice:imports/'+capture.id+'.json',{status,bookIds:[],characterId:'existing'});
  f.restart();await f.call('ack-job',{id:job.id});await f.call('ack-job',{id:job.id});
  // Wait for the intentionally asynchronous local save to finish.
  if(!status)await f.call('auto-import',{id:capture.id});
  expect(f.created).toHaveLength(status?0:1);expect((await f.call('state')).queue.waiting).toHaveLength(0);
  expect((await f.call('state')).queue.batch.items[0].captureId).toBe(capture.id);
  expect((await f.call('state')).queue.batch.items[0].status).toBe('done');
  if(status==='running')expect((await f.call('receipt',{id:capture.id})).status).toBe('interrupted');
 }
});
test('Janitor keeps review and canceled downloads never resume after restart',async()=>{
 const f=fixture();await f.add('janitor','review');const first=await f.start('janitor','review');f.capture('review','janitor');
 await f.add('chub','canceled');const second=await f.start('chub','canceled');f.outcomes.set('canceled','canceled');f.restart();
 await f.call('ack-job',{id:first.id});await f.call('ack-job',{id:second.id});expect(f.created).toHaveLength(0);expect((await f.call('state')).queue.waiting).toHaveLength(0);expect((await f.call('state')).queue.batch.items[1].status).toBe('canceled');
});
test('a transient lookup failure cannot discard or restart an active job',async()=>{
 const f=fixture();await f.add('chub','one');const job=await f.start('chub','one');f.fail(Error('Temporary storage error'));
 await expect(f.call('ack-job',{id:job.id})).rejects.toThrow('Temporary storage error');
 expect((await f.call('state')).downloads.chub.id).toBe(job.id);expect((await f.call('state')).queue.waiting).toHaveLength(0);
});
test('capture persisted before the start acknowledgement is reused without a new source request',async()=>{
 const f=fixture();await f.add('chub','crash-window');const capture=f.capture('crash-window');f.restart();
 const result=await f.start('chub','crash-window');expect(result.queueChanged).toBe(true);await f.call('auto-import',{id:capture.id});
 expect(f.jobs.size).toBe(0);expect(f.created).toHaveLength(1);expect((await f.call('state')).queue.waiting).toHaveLength(0);
});
test('archive caching shares reads, invalidates writes and respects TTL',async()=>{
 let reads=0,now=1,value=1;const cache=createCaptureCache(async()=>{reads++;return[value];},()=>now,100);
 expect(await Promise.all(Array.from({length:10},()=>cache.get('alice')))).toEqual(Array.from({length:10},()=>[1]));expect(reads).toBe(1);
 await cache.get('alice');expect(reads).toBe(1);value=2;cache.invalidate('alice');expect(await cache.get('alice')).toEqual([2]);expect(reads).toBe(2);
 now+=101;await cache.get('alice');expect(reads).toBe(3);await cache.get('bob');expect(reads).toBe(4);
});
test('invalidation during a shared scan cannot publish stale data to either waiter',async()=>{
 let release!:(v:number[])=>void,reads=0;
 const cache=createCaptureCache(async()=>{if(++reads===1)return new Promise<number[]>(resolve=>release=resolve);return[2];});
 const a=cache.get('alice'),b=cache.get('alice');cache.invalidate('alice');release([1]);
 expect(await a).toEqual([2]);expect(await b).toEqual([2]);expect(await cache.get('alice')).toEqual([2]);expect(reads).toBe(2);
});
