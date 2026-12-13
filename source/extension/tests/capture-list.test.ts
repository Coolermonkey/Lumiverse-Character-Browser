import {test,expect} from 'bun:test';
import * as fs from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {captureSummary,createCaptureListing,extractionTimeline,type ExtractionOutcome} from '../shared/capture-list';
import {createController} from '../shared/controller';

function historyController(rows:any[]=[]){
  const storage=new Map<string,any>(),starts:string[]=[],cancels:string[]=[];
  const api={userStorage:{
    getJson:async(path:string,{userId,fallback}:any)=>structuredClone(storage.get(userId+'/'+path)??fallback),
    setJson:async(path:string,value:any,{userId}:any)=>{storage.set(userId+'/'+path,structuredClone(value));},
  }};
  const open=()=>createController(api as any,async(_user,path,args)=>{
    if(path==='/captures')return {captures:structuredClone(rows),active:[]};
    if(path==='/download-result')return {};
    if(path.startsWith('/jobs/'))return {status:'done'};
    if(path==='/jobs'){starts.push(args.path);return {id:'job-'+starts.length};}
    if(path==='/cancel-extraction'){cancels.push(args.id);return {};}
    throw Error('Unexpected fixture operation: '+path);
  });
  return {open,starts,cancels,storage};
}
test('Datacat token preferences survive other filter saves and stay scoped to the user',async()=>{
  const fixture=historyController(),handle=fixture.open();
  const datacatTokens={enabled:false,minimum:1200};
  await Promise.all([handle('alice','save-filters',{datacatTokens}),handle('alice','save-filters',{excludedTags:['Winter'],includeNsfw:false})]);
  expect(await fixture.open()('alice','state')).toMatchObject({filters:{excludedTags:['Winter'],datacatTokens}});
  await expect(handle('alice','save-filters',{datacatTokens:{enabled:true,minimum:-1}})).rejects.toThrow();
  expect(await handle('bob','state')).toMatchObject({filters:{excludedTags:[]}});
  expect((await handle('bob','state') as any).filters.datacatTokens).toBeUndefined();
});
test('persisted FIFO deduplicates active and waiting cards, rejects stale starts, and cancels by ticket',async()=>{
  const fixture=historyController();
  let handle=fixture.open();
  const add=(target:string,ticket:string)=>handle('alice','enqueue-download',{source:'chub',name:target,target,ticket});
  const start=(target:string,ticket:string)=>handle('alice','start',{operation:'chub-inspect',path:target,queueTicket:ticket});
  await Promise.all([add('maker/One','one'),add('maker/Two','two'),add('maker/one','again')]);
  const state=()=>handle('alice','state') as Promise<any>;
  expect((await state()).queue.waiting.map((row:any)=>row.ticket)).toEqual(['one','two']);
  expect(await start('maker/Two','two')).toMatchObject({queueChanged:true});
  await start('maker/One','one');handle=fixture.open();
  expect(await add('maker/One','dup')).toMatchObject({duplicate:true});
  expect((await state()).downloads.chub.key).toBe('chub/maker/one');
  expect(await handle('bob','state')).toMatchObject({queue:{waiting:[]}});
  await handle('alice','ack-job',{id:'job-1'});
  expect(await start('maker/One','one')).toMatchObject({queueChanged:true});
  await add('maker/Three','three');
  await handle('alice','cancel-extraction',{kind:'queued',id:'three',persisted:true});
  await handle('alice','cancel-extraction',{kind:'queued',id:'three',persisted:true});
  expect(fixture.cancels).toEqual(['three']);
  await start('maker/Two','two');expect(fixture.starts).toEqual(['maker/One','maker/Two']);
  await expect(handle('alice','enqueue-download',{source:'janitor',target:'a',ticket:'x'})).rejects.toThrow();
});
test('history deletion is scoped to the account and archived event, survives reconnect, and preserves captures and receipts',async()=>{
  const rows=[{id:'one',status:'done',ts:42},{id:'two',status:'canceled',ts:43},{id:'three',status:'download-failed',ts:44},{id:'ready',status:'ready',ts:1},{id:'busy',status:'running',ts:2}];
  const fixture=historyController(rows);let handle=fixture.open();
  fixture.storage.set('alice/imports/one.json',{status:'done',characterId:'saved',bookIds:['book']});
  for(const row of rows.slice(0,3))await handle('alice','delete-history',row);
  handle=fixture.open();await handle('alice','delete-history',rows[0]);
  for(const row of rows.slice(3))await expect(handle('alice','delete-history',row)).rejects.toThrow();
  const ids=async(user:string)=>((await handle(user,'list')) as any).captures.map((row:any)=>row.id);
  expect(await ids('alice')).toEqual(['ready','busy']);expect(await ids('bob')).toHaveLength(5);
  expect(fixture.storage.get('alice/imports/one.json')).toEqual({status:'done',characterId:'saved',bookIds:['book']});
  rows[1]={id:'two',status:'done',ts:90};expect(await ids('alice')).toContain('two');
});

test('history merges canceled captures once and preserves a later save or recovery status',()=>{
 const card={id:'a',name:'A',source:'chub',status:'ready',ts:1};
 const outcomes:ExtractionOutcome[]=[
   {id:'capture-a',captureId:'a',name:'A',source:'chub',status:'canceled',ts:5},
   {id:'job-b',name:'B',source:'chub',status:'canceled',ts:6},
   {id:'queued-c',name:'C',source:'datacat',status:'canceled',ts:3},
 ];
 const first=extractionTimeline([card],outcomes,new Set(['job-b']));
 expect(first.map(row=>[row.id,row.status])).toEqual([['a','canceled'],['queued-c','canceled']]);
 expect(first[1]).toMatchObject({reviewable:false});
 const later=extractionTimeline([{...card,status:'done',ts:10}],outcomes,new Set());
 expect(later.map(row=>[row.id,row.status])).toEqual([['a','done'],['job-b','canceled'],['queued-c','canceled']]);
 expect(extractionTimeline([{...card,status:'partial'}],outcomes,new Set()).find(row=>row.id==='a')?.status).toBe('partial');
 const deleted=extractionTimeline([],outcomes,new Set()).find(row=>row.id==='a');
 expect(deleted).toMatchObject({name:'A',source:'chub',status:'canceled',reviewable:false,ts:5});
});
async function fixture(){const dir=await fs.mkdtemp(join(tmpdir(),'card-history-'));await fs.mkdir(join(dir,'captures'));await fs.mkdir(join(dir,'imports'));return dir;}
const capture=(name:string,source='janitor-native',createdAt=10)=>({character:{name,avatarBase64:'x'.repeat(200000)},source,createdAt,sourceUrl:'https://source.example/card'});
test('history reuses small summaries, refreshes changed captures and always reads current save status',async()=>{
 const dir=await fixture();let reads=0;const listing=createCaptureListing({...fs,readFile:async(...args:any[])=>{if(String(args[0]).includes('captures'))reads++;return (fs.readFile as any)(...args);}} as any);
 const file=join(dir,'captures/one.json');await fs.writeFile(file,JSON.stringify(capture('Original','saucepan')));
 const first=await listing(dir);expect(first[0]).toMatchObject({name:'Original',status:'ready',source:'saucepan'});expect(JSON.stringify(first).length).toBeLessThan(300);
 await fs.writeFile(join(dir,'imports/one.json'),JSON.stringify({status:'done'}));expect((await listing(dir))[0].status).toBe('done');expect(reads).toBe(1);
 await fs.writeFile(file,JSON.stringify(capture('Changed name','datacat',20)));expect((await listing(dir))[0]).toMatchObject({name:'Changed name',source:'datacat',ts:20});expect(reads).toBe(2);
 await fs.unlink(file);expect(await listing(dir)).toEqual([]);
});
test('history isolates accounts, preserves source labels, recovers corrupt data and bounds reads',async()=>{
 const a=await fixture(),b=await fixture();let reading=0,peak=0;
 const listing=createCaptureListing({...fs,readFile:async(...args:any[])=>{reading++;peak=Math.max(peak,reading);try{await new Promise(r=>setTimeout(r,2));return await (fs.readFile as any)(...args);}finally{reading--;}}} as any);
 for(const [i,source]of ['janitor-native','chub','saucepan','datacat'].entries())await fs.writeFile(join(a,'captures/'+i+'.json'),JSON.stringify(capture('Account A '+i,source,i)));
 await fs.writeFile(join(b,'captures/0.json'),JSON.stringify(capture('Account B')));expect((await listing(b))[0].name).toBe('Account B');
 const rows=await listing(a);expect(rows.map(r=>r.source)).toEqual(['datacat','saucepan','chub','janitor']);expect(rows.every(r=>r.name.startsWith('Account A'))).toBe(true);expect(peak).toBeLessThanOrEqual(2);
 await fs.writeFile(join(a,'captures/0.json'),'broken');expect((await listing(a)).find(r=>r.id==='0')?.corrupt).toBe(true);
 await fs.writeFile(join(a,'captures/0.json'),JSON.stringify(capture('Repaired')));await fs.writeFile(join(a,'imports/0.json'),'bad receipt');expect((await listing(a)).find(r=>r.id==='0')).toMatchObject({name:'Repaired',status:'review'});
});

test('an archive above 500 uses the index across restarts',async()=>{
 const dir=await fixture();let reads=0;
 const io={...fs,readFile:async(path:string,...args:any[])=>{if(path.includes('captures'))reads++;return (fs.readFile as any)(path,...args);}} as any;
 for(let i=0;i<502;i++)await fs.writeFile(join(dir,'captures',i+'.json'),JSON.stringify({character:{name:'Card '+i}}));
 expect(await createCaptureListing(io)(dir)).toHaveLength(502);expect(reads).toBe(502);
 reads=0;expect(await createCaptureListing(io)(dir)).toHaveLength(502);expect(reads).toBe(0);
});


test('site titles label downloads and history, including receipts and stale cached summaries',async()=>{
 const card={...capture('ARRYN'),siteTitle:'  Your Party Sold You Out - ARRYN  '};
 expect(captureSummary('one',card).name).toBe('Your Party Sold You Out - ARRYN');
 for(const siteTitle of ['', '  ', null, 42])expect(captureSummary('one',{...card,siteTitle}).name).toBe('ARRYN');
 const dir=await fixture(),path=join(dir,'captures/one.json');await fs.writeFile(path,JSON.stringify(card));
 const stat=await fs.stat(path,{bigint:true});
 await fs.writeFile(join(dir,'history-index-v1.json'),JSON.stringify({one:{stamp:stat.mtimeNs+':'+stat.ctimeNs+':'+stat.size,summary:{id:'one',name:'ARRYN',ts:10}}}));
 await fs.writeFile(join(dir,'imports/one.json'),JSON.stringify({status:'done',name:'ARRYN',finishedAt:20}));
 expect((await createCaptureListing()(dir))[0]).toMatchObject({name:'Your Party Sold You Out - ARRYN',status:'done',ts:20});
 expect(JSON.parse(await fs.readFile(path,'utf8')).character.name).toBe('ARRYN');
});
