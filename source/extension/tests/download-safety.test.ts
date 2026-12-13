import {test,expect} from 'bun:test';
import {createDownloadSafety,downloadSources,type DownloadSafetyState} from '../shared/download-safety';
import {createController} from '../shared/controller';
function fixture(){let time=1_000_000,saved:DownloadSafetyState|null=null;const make=()=>createDownloadSafety(()=>saved,s=>{saved=structuredClone(s);},()=>time);return {make,advance:(ms:number)=>time+=ms,get saved(){return saved;}};}
test('all four sites can start together; master pacing covers all sites while manual pauses remain independent',()=>{
 const f=fixture(),s=f.make();for(const source of downloadSources)expect(s.reserve(source).allowed).toBe(true);
 for(const source of downloadSources)expect(s.reserve(source).allowed).toBe(false);
 s.configure(false);for(const source of downloadSources)expect(s.reserve(source).allowed).toBe(true);s.configure(true);expect(s.reserve('janitor').allowed).toBe(false);
 s.pause(true,'chub');expect(s.reserve('chub').allowed).toBe(false);
 f.advance(60_000);expect(s.reserve('janitor').allowed).toBe(true);
 s.pause(true);expect(s.reserve('saucepan').allowed).toBe(false);s.pause(false);expect(s.reserve('saucepan').allowed).toBe(true);
});
test('restart preserves pacing, per-site pauses and mandatory cooldowns',()=>{
 const f=fixture();let s=f.make();s.reserve('chub');s.pause(true,'datacat');s.failure('janitor',Error('limited'),{status:429,retryAfter:'120'});
 s=f.make();expect(s.view().sites.datacat.paused).toBe(true);expect(s.reserve('chub').allowed).toBe(false);s.configure(false);
 expect(s.reserve('janitor').allowed).toBe(false);expect(()=>s.resume('janitor')).toThrow('cooldown');expect(s.reserve('chub').allowed).toBe(true);
 f.advance(120_000);expect(s.reserve('janitor').allowed).toBe(false);s.resume('janitor');expect(s.reserve('janitor').allowed).toBe(true);
});
test('legacy site opt-outs cannot bypass the master control or discard existing cooldowns',()=>{
 const f=fixture(),old=f.make();old.reserve('chub');old.failure('janitor',Error('limited'),{status:429,retryAfter:'120'});
 const saved=structuredClone(f.saved!);(saved.sites.chub as any).pacing=false;
 const s=createDownloadSafety(()=>saved,()=>{},()=>1_000_000);
 expect(s.reserve('chub').allowed).toBe(false);expect(s.view().sites.chub).not.toHaveProperty('pacing');
 expect(s.view().sites.janitor.cooldownUntil).toBe(1_120_000);
 expect(()=>s.configure(false,'chub')).toThrow('master control');expect(s.view().pacing).toBe(true);
 s.configure(false);expect(s.reserve('chub').allowed).toBe(true);expect(s.reserve('janitor').allowed).toBe(false);
});
test('there is no count checkpoint with pacing disabled, but repeated failures still pause',()=>{
 const f=fixture(),s=f.make();s.configure(false);
 for(let i=0;i<25;i++)expect(s.reserve('chub').allowed).toBe(true);
 expect(s.view().sites.chub.reason).toBe('');expect(s.reserve('datacat').allowed).toBe(true);
 for(let i=0;i<3;i++)s.failure('datacat',Error('network problem'));
 expect(s.reserve('datacat').allowed).toBe(false);expect(()=>s.resume('datacat')).toThrow();f.advance(300_000);s.resume('datacat');expect(s.reserve('datacat').allowed).toBe(true);
});
test('verification, access and Retry-After date pauses are source-specific and diagnostics omit private data',()=>{
 const f=fixture(),s=f.make();s.configure(false);
 s.failure('datacat',{code:'DATACAT_VERIFICATION_REQUIRED',message:'secret card URL'});expect(s.view().sites.datacat.reason).toBe('verification');s.verified('datacat');expect(s.reserve('datacat').allowed).toBe(true);
 s.failure('chub',Error('secret cookie'),{status:403});expect(s.view().sites.chub.reason).toBe('access');s.verified('chub');expect(s.reserve('chub').allowed).toBe(false);
 s.failure('janitor',Error('secret token'),{status:503,retryAfter:new Date(1_120_000).toUTCString()});expect(s.view().sites.janitor.cooldownUntil).toBe(1_120_000);
 for(let i=0;i<105;i++)s.retry('saucepan',1,503);expect(s.view().events).toHaveLength(100);expect(JSON.stringify(f.saved)).not.toContain('secret');
});
test('invalid state and failed persistence cannot silently bypass safety',()=>{
 expect(()=>createDownloadSafety(()=>({} as any),()=>{})).toThrow('needs repair');
 const s=createDownloadSafety(()=>null,()=>{throw Error('disk full');});expect(()=>s.reserve('chub')).toThrow('disk full');expect(s.view().sites.chub.lastStart).toBe(0);
});
function controllerFixture(){const saved=new Map<string,any>(),starts:any[]=[];let blocked='';const api:any={userStorage:{getJson:async(p:string,o:any)=>structuredClone(saved.get(o.userId+p)??o.fallback),setJson:async(p:string,v:any,o:any)=>{saved.set(o.userId+p,structuredClone(v));}}};const handle=createController(api,async(user,path,args)=>{if(path==='/jobs'){if(args.operation.startsWith(blocked)&&blocked)return {safetyWait:true,safety:{}};const source=args.operation==='inspect'?'janitor':args.operation.split('-')[0];const job={id:'job-'+starts.length,download:{source,key:source+'/'+(args.path||args.url)}};starts.push(job);return job;}return {};});return {handle,saved,starts,block:(s:string)=>blocked=s};}
test('all sites continue past 20 starts with one-minute spacing, including after restart',()=>{
 const f=fixture();let safety=f.make();
 for(let n=0;n<25;n++){
  for(const source of downloadSources){expect(safety.reserve(source).allowed).toBe(true);expect(safety.reserve(source).allowed).toBe(false);expect(safety.view().sites[source].reason).toBe('');}
  f.advance(60_000);if(n===19)safety=f.make();
 }
});
test('legacy count checkpoints retire without clearing pacing, manual pauses or real restrictions',()=>{
 const f=fixture(),before=f.make();before.reserve('chub');before.pause(true,'saucepan');before.failure('datacat',Error('rate limited'),{status:429,retryAfter:'120'});before.failure('janitor',Error('forbidden'),{status:403});
 const saved=structuredClone(f.saved!);for(const source of downloadSources)saved.sites[source].batch=20;saved.sites.chub.reason='batch';
 let migrated:DownloadSafetyState|null=null;const after=createDownloadSafety(()=>saved,s=>{migrated=s;},()=>1_000_000);
 expect(after.view().sites.chub.reason).toBe('');expect(after.reserve('chub').allowed).toBe(false);
 expect(after.view().sites.saucepan.paused).toBe(true);expect(after.view().sites.datacat.reason).toBe('rate-limit');expect(after.view().sites.datacat.cooldownUntil).toBe(1_120_000);expect(after.view().sites.janitor.reason).toBe('access');
 after.configure(false);expect(after.reserve('chub').allowed).toBe(true);expect(after.reserve('saucepan').allowed).toBe(false);expect(after.reserve('datacat').allowed).toBe(false);expect(after.reserve('janitor').allowed).toBe(false);
 expect(migrated!.sites.chub.batch).toBe(0);expect(saved.sites.chub.batch).toBe(20);
});
const target=(source:string,n=1)=>source==='janitor'?`https://janitorai.com/characters/11111111-1111-1111-1111-${String(n).padStart(12,'0')}`:source==='chub'?'author/card'+n:`11111111-1111-1111-1111-${String(n).padStart(12,'0')}`;
test('controller persists four independent downloads, deduplicates, and acknowledges only the selected job',async()=>{
 const f=controllerFixture();for(const source of downloadSources)await f.handle('alice','enqueue-download',{source,target:target(source),ticket:source,name:source});
 for(const source of downloadSources)await f.handle('alice','start',{operation:source==='janitor'?'inspect':source+'-inspect',queueTicket:source,...(source==='janitor'?{url:target(source)}:{path:target(source)})});
 let state=await f.handle('alice','state');expect(Object.keys(state.downloads)).toHaveLength(4);expect(state.queue.waiting).toHaveLength(0);
 expect((await f.handle('alice','enqueue-download',{source:'chub',target:target('chub'),ticket:'repeat'})).duplicate).toBe(true);
 await f.handle('alice','ack-job',{id:state.downloads.chub.id});state=await f.handle('alice','state');expect(Object.keys(state.downloads)).toEqual(['janitor','saucepan','datacat']);
 expect((await f.handle('bob','state')).downloads).toEqual({});
});
test('a paused queue head does not block another site or lose its queued card; queue is bounded',async()=>{
 const f=controllerFixture();for(const source of ['chub','saucepan'])await f.handle('alice','enqueue-download',{source,target:target(source),ticket:source});f.block('chub');
 expect((await f.handle('alice','start',{operation:'chub-inspect',path:target('chub'),queueTicket:'chub'})).safetyWait).toBe(true);
 await f.handle('alice','start',{operation:'saucepan-inspect',path:target('saucepan'),queueTicket:'saucepan'});
 for(let i=2;i<=20;i++)await f.handle('alice','enqueue-download',{source:'chub',target:target('chub',i),ticket:'card-'+i});
 await expect(f.handle('alice','enqueue-download',{source:'chub',target:target('chub',21),ticket:'overflow'})).rejects.toThrow('queue is full');
 expect((await f.handle('alice','state')).queue.waiting[0].ticket).toBe('chub');
});
