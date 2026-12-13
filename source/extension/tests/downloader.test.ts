import {test,expect} from 'bun:test';
import {createController} from '../shared/controller';
function fixture(options:{failEntry?:boolean;failCleanup?:boolean;permission?:boolean}={}){
 const files=new Map<string,any>(),created:any[]=[],cards=new Map<string,any>();let sequence=0;
 for(const source of ['chub','datacat','saucepan','janitor-native'])cards.set(source,{id:source,source,ready:true,fingerprint:'v1',character:{name:source,description:'Full definition',firstMessage:'First',alternateGreetings:['Second']},notices:['Fixture source notice'],books:[{id:'lore',kind:'public',name:'World',worldInfo:{entries:{0:{key:['world'],content:'Lore'}}}}]});
 const api:any={userStorage:{getJson:async(p:string,o:any)=>structuredClone(files.get(o.userId+':'+p)??o.fallback),setJson:async(p:string,v:any,o:any)=>{files.set(o.userId+':'+p,structuredClone(v));}},permissions:{has:async()=>options.permission!==false},world_books:{create:async(v:any,user:string)=>{const id='book'+(++sequence);created.push({kind:'book',id,user,value:v});return {id};},entries:{create:async()=>{if(options.failEntry)throw Error('Entry failure');return {id:'entry'};}},delete:async()=>{if(options.failCleanup)throw Error('Cleanup failure');}},characters:{create:async(v:any,user:string)=>{const id='char'+(++sequence);created.push({kind:'character',id,user,value:v});return {id};},delete:async()=>{}}};
 const jobs=new Map<string,any>();const native=async(user:string,path:string,args:any)=>{if(path.startsWith('/captures/'))return structuredClone(cards.get(path.slice(10)));if(path==='/jobs'){const id='job'+(++sequence),job={id,status:'running'};jobs.set(id,job);return job;}if(path.startsWith('/jobs/'))return jobs.get(path.slice(6));return {};};
 return {api,files,created,cards,jobs,open:()=>createController(api,native)};
}
test('direct sources save concurrently without review and repeated auto-save calls cannot duplicate cards',async()=>{
 const f=fixture(),handle=f.open();const results=await Promise.all(['chub','datacat','saucepan','chub'].map(id=>handle('alice','auto-import',{id})));
 expect(results.every(r=>r.status==='done')).toBe(true);expect(f.created.filter(x=>x.kind==='character')).toHaveLength(3);expect(f.created.filter(x=>x.kind==='book')).toHaveLength(3);
 for(const row of f.created.filter(x=>x.kind==='character')){expect(row.user).toBe('alice');expect(row.value.world_book_ids).toHaveLength(1);expect(row.value.alternate_greetings).toEqual(['Second']);}
 await f.open()('alice','auto-import',{id:'chub'});expect(f.created.filter(x=>x.kind==='character')).toHaveLength(3);
 expect(await handle('bob','receipt',{id:'chub'})).toBeNull();
});
test('automatic save refuses Janitor, validates grants, and preserves failures for explicit recovery',async()=>{
 const f=fixture(),handle=f.open();await expect(handle('alice','auto-import',{id:'janitor-native'})).rejects.toThrow('require review');expect(f.created).toHaveLength(0);
 const denied=fixture({permission:false});await expect(denied.open()('alice','auto-import',{id:'chub'})).rejects.toThrow('Grant');expect(denied.created).toHaveLength(0);
 for(const failCleanup of [false,true]){const broken=fixture({failEntry:true,failCleanup}),run=broken.open();expect((await run('alice','auto-import',{id:'chub'})).status).toBe(failCleanup?'partial':'failed');await run('alice','auto-import',{id:'chub'});expect(broken.created).toHaveLength(1);}
});
test('interrupted automatic saves are never blindly repeated after restart',async()=>{
 const f=fixture();f.files.set('alice:imports/chub.json',{status:'running',bookIds:['previous-book']});const receipt=await f.open()('alice','auto-import',{id:'chub'});expect(receipt.status).toBe('interrupted');expect(f.created).toHaveLength(0);
});
test('priority persists global queue order, leaves active jobs intact, and scopes changes to the account',async()=>{
 const f=fixture();let handle=f.open();const add=(source:string,target:string,ticket:string)=>handle('alice','enqueue-download',{source,target,ticket,name:ticket});
 await add('chub','maker/one','first');await handle('alice','start',{operation:'chub-inspect',path:'maker/one',queueTicket:'first'});
 await add('chub','maker/two','second');await add('datacat','11111111-1111-1111-1111-111111111111','third');await add('chub','maker/four','fourth');
 const stateBefore=await handle('alice','state');await expect(handle('bob','prioritize-download',{ticket:'fourth'})).rejects.toThrow();
 await handle('alice','prioritize-download',{ticket:'fourth'});handle=f.open();const state=await handle('alice','state');
 expect(state.queue.waiting.map((r:any)=>r.ticket)).toEqual(['fourth','second','third']);expect(state.queue.batch.items.map((r:any)=>r.ticket)).toEqual(['first','fourth','second','third']);expect(state.downloads).toEqual(stateBefore.downloads);
 await expect(handle('alice','prioritize-download',{ticket:'first'})).rejects.toThrow('already started');
 await expect(handle('alice','ack-job',{id:state.downloads.chub.id})).rejects.toThrow('still running');
 f.jobs.get(state.downloads.chub.id).status='done';await handle('alice','ack-job',{id:state.downloads.chub.id});
 const done=await handle('alice','state');expect(done.queue.batch.items[0].status).toBe('done');expect(done.downloads).toEqual({});
 await handle('alice','cancel-extraction',{kind:'queued',persisted:true,id:'fourth'});expect((await handle('alice','state')).queue.batch.items[1].status).toBe('canceled');
});
