import {test,expect} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createController} from '../shared/controller';
import {cleanupModel,applyCleanup} from '../shared/lore-cleanup';
import {preview,importBooks} from '../shared/model';
import {mergeLoreRecovery} from '../shared/lore-retrieval';

const sourceUrl='https://janitorai.com/characters/11111111-1111-1111-1111-111111111111';
function report(runId:string){
 return {schemaVersion:1,analysisVersion:'normalized-full-body-v1',engineVersion:'test-runtime',runId,sourceUrl,
  startedAt:'2026-12-05T12:00:00.000Z',references:{books:[],counts:{},truncated:false},turns:[],
  aggregate:{bootstrap:{},final:{},union:{matchedEntries:2}}};
}
function capture(id:string,runId:string):any{
 return {id,source:'janitor-native',sourceUrl,siteTitle:'Card title',fingerprint:'fingerprint-'+id,
  ready:true,canCapture:true,notices:[],downloadTicket:'ticket-'+id,
  character:{name:'Chat name',description:'Hello {user}',firstMessage:'Welcome {user}',alternateGreetings:[],avatarBase64:'data:image/png;base64,AA=='},
  books:[{id:'raw',kind:'raw',name:'Recovered lore',worldInfo:{entries:{0:{content:'[Northreach: Northreach is a city beside the river.]',key:[],disable:true}}}}],
  loreRetrieval:{version:1,books:[{id:'book-1',title:'Setting',state:'partial'}]},
  extractionDiagnostics:report(runId),diagnosticRunIds:[runId]};
}

/** Exercise the real helper store in a separate process with a disposable data
 * root. No test can resolve its storage paths into the user's live helper data. */
function roundTrip(captures:any[]){
 const temporary=mkdtempSync(join(tmpdir(),'card-pulls-diagnostics-test-'));
 const storeUrl=pathToFileURL(resolve(import.meta.dir,'../../helper/src/services/card-pulls/store.ts')).href;
 const code=`
  import {readJson,writeJson} from ${JSON.stringify(storeUrl)};
  globalThis.fetch=async()=>{throw Error('Network is forbidden in storage tests');};
  const values=await Bun.stdin.json();
  for(const value of values)writeJson('diagnostics-test','captures/'+value.id+'.json',value);
  process.stdout.write(JSON.stringify(values.map(value=>readJson('diagnostics-test','captures/'+value.id+'.json',null))));
 `;
 try{
  const result=spawnSync(process.execPath,['--eval',code],{
   input:JSON.stringify(captures),encoding:'utf8',env:{...process.env,CARD_PULLS_DATA_DIR:temporary},
   timeout:15000,maxBuffer:1024*1024,
  });
  expect(result.error).toBeUndefined();expect(result.status,result.stderr).toBe(0);
  return JSON.parse(result.stdout);
 }finally{
  const absolute=resolve(temporary),base=resolve(tmpdir())+sep;
  if(!absolute.startsWith(base)||!absolute.includes('card-pulls-diagnostics-test-'))throw Error('Unexpected temporary storage path');
  rmSync(absolute,{recursive:true,force:true});
 }
}

function controllerFixture(cards:any[]){
 const saved=new Map<string,any>(),stored=new Map(cards.map(card=>[card.id,structuredClone(card)]));
 const sourceCalls:string[]=[],inventory:{characters:any[];books:any[]}={characters:[],books:[]};
 const api:any={permissions:{has:async()=>true},userStorage:{
  getJson:async(path:string,options:any)=>structuredClone(saved.get(path)??options.fallback),
  setJson:async(path:string,value:any)=>{saved.set(path,structuredClone(value));},
 },characters:{create:async(value:any)=>{inventory.characters.push(structuredClone(value));return {id:'character-1'};},setAvatar:async()=>{}},
 world_books:{create:async(value:any)=>{inventory.books.push({...structuredClone(value),entries:[]});return {id:'world-1'};},
  entries:{create:async(_id:string,value:any)=>{inventory.books[0].entries.push(structuredClone(value));return {id:'entry-'+inventory.books[0].entries.length};}}}};
 const handle=createController(api,async(_user,path,args={})=>{
  sourceCalls.push(path);
  if(path.startsWith('/captures/'))return structuredClone(stored.get(path.slice(10)));
  if(path==='/claim-save'){
   expect(stored.get(args.id)?.fingerprint).toBe(args.fingerprint);
   return {ok:true};
  }
  if(path==='/download-result'){
   const card=[...stored.values()].find(card=>card.downloadTicket===args.ticket);
   return card?{captureId:card.id}:{};
  }
  throw Error('Unexpected native request: '+path);
 });
 return {saved,stored,sourceCalls,inventory,call:(command:string,args:any={})=>handle('diagnostics-test',command,args)};
}

test('actual capture JSON storage keeps separate reports for repeat extractions of the same card',()=>{
 const first=capture('capture-first','run-first'),second=capture('capture-second','run-second');
 second.extractionDiagnostics.aggregate.union.matchedEntries=3;
 const [readFirst,readSecond]=roundTrip([first,second]);
 expect(readFirst).toEqual(first);expect(readSecond).toEqual(second);
 expect(readFirst.id).not.toBe(readSecond.id);
 expect(readFirst.extractionDiagnostics.runId).toBe('run-first');
 expect(readFirst.extractionDiagnostics.aggregate.union.matchedEntries).toBe(2);
 expect(readSecond.extractionDiagnostics.runId).toBe('run-second');
});

test('preview, cleanup and compiled import preserve extraction diagnostics without modifying their source snapshot',()=>{
 const [card]=roundTrip([capture('capture-cleanup','run-cleanup')]),original=structuredClone(card);
 const {plan}=cleanupModel(card),cleaned=applyCleanup(card,plan),shown=preview(cleaned,true);
 expect(shown.extractionDiagnostics).toEqual(original.extractionDiagnostics);
 expect(shown.diagnosticRunIds).toEqual(['run-cleanup']);
 expect(shown.character.description).toBe('Hello {{user}}');
 expect(shown.character.avatarBase64).toBeUndefined();
 const compiled=importBooks(cleaned,plan.groups.map(group=>group.id),true,true);
 expect(compiled).toHaveLength(1);expect(compiled[0].rows).toHaveLength(1);
 expect(card).toEqual(original);
 expect(cleaned.extractionDiagnostics).toEqual(original.extractionDiagnostics);
});

test('saved review and import keep the original report while a later capture has its own report',async()=>{
 const cards=roundTrip([capture('capture-saved','run-saved'),capture('capture-later','run-later')]);
 const f=controllerFixture(cards),card=cards[0],{plan}=cleanupModel(card);
 await f.call('import',{id:card.id,fingerprint:card.fingerprint,books:plan.groups.map(group=>group.id),loreCleanup:plan});
 let receipt:any;
 for(let attempt=0;attempt<100;attempt++){
  receipt=await f.call('receipt',{id:card.id});if(receipt.status!=='running')break;
  await new Promise(resolve=>setTimeout(resolve,2));
 }
 expect(receipt.status).toBe('done');expect(f.inventory.books).toHaveLength(1);
 const first=await f.call('preview',{id:card.id}),later=await f.call('preview',{id:cards[1].id});
 expect(first.extractionDiagnostics).toEqual(card.extractionDiagnostics);
 expect(first.diagnosticRunIds).toEqual(['run-saved']);
 expect(later.extractionDiagnostics.runId).toBe('run-later');
 expect(f.stored.get(card.id)).toEqual(card);
});

test('a reused completed download retains its report and does not start another extraction',async()=>{
 const [card]=roundTrip([capture('capture-reused','run-reused')]),f=controllerFixture([card]);
 await f.call('enqueue-download',{source:'janitor',target:sourceUrl,ticket:card.downloadTicket,name:'Card title'});
 const result=await f.call('start',{operation:'inspect',url:sourceUrl,queueTicket:card.downloadTicket});
 expect(result.queueChanged).toBe(true);expect(f.sourceCalls).not.toContain('/jobs');
 const shown=await f.call('preview',{id:card.id});
 expect(shown.extractionDiagnostics).toEqual(card.extractionDiagnostics);
 expect(f.stored.get(card.id)).toEqual(card);
});

test('manual recovery replaces latest diagnostics while retaining all immutable report run IDs',()=>{
 const original=capture('capture-original','run-original'),fresh=capture('capture-fresh','run-fresh');
 const beforeOriginal=structuredClone(original),beforeFresh=structuredClone(fresh);
 const merged=mergeLoreRecovery(original,fresh);
 expect(merged.id).toBe(original.id);
 expect(merged.extractionDiagnostics).toEqual(fresh.extractionDiagnostics);
 expect(merged.diagnosticRunIds).toEqual(['run-original','run-fresh']);
 expect(merged.fingerprint).not.toBe(original.fingerprint);
 expect(mergeLoreRecovery(merged,fresh).diagnosticRunIds).toEqual(['run-original','run-fresh']);
 expect(original).toEqual(beforeOriginal);expect(fresh).toEqual(beforeFresh);
 merged.extractionDiagnostics.aggregate.union.matchedEntries=999;
 expect(fresh.extractionDiagnostics.aggregate.union.matchedEntries).toBe(2);
});

test('a recovery without diagnostics clears stale latest results but preserves earlier report links',()=>{
 const original=capture('capture-original','run-original'),fresh=capture('capture-legacy','run-unused');
 delete fresh.extractionDiagnostics;delete fresh.diagnosticRunIds;
 const merged=mergeLoreRecovery(original,fresh),[persisted]=roundTrip([merged]);
 expect(merged.extractionDiagnostics).toBeUndefined();expect(persisted.extractionDiagnostics).toBeUndefined();
 expect(persisted.diagnosticRunIds).toEqual(['run-original']);
 expect(original.extractionDiagnostics.runId).toBe('run-original');
});

test('a legacy capture gains only the fresh diagnostic run and preserves valid earlier run IDs',()=>{
 const original=capture('capture-old','run-old'),fresh=capture('capture-new','run-new');
 delete original.extractionDiagnostics;
 original.diagnosticRunIds=['run-earlier','run-earlier',null,'../not-a-run'];
 const merged=mergeLoreRecovery(original,fresh);
 expect(merged.diagnosticRunIds).toEqual(['run-earlier','run-new']);
 expect(merged.extractionDiagnostics.runId).toBe('run-new');
});
