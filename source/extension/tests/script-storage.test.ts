import {test,expect} from 'bun:test';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseScriptResponse} from '../shared/script-source';
import {preserveScriptSources} from '../shared/script-collection';
import {mergeLoreBenchmark,mergeLoreRecovery} from '../shared/lore-retrieval';
import {preview} from '../shared/model';
import {createController} from '../shared/controller';
import {frames,Reassembler} from '../src/transport';
import {createExtension} from '../src/helper-backend';

const scriptId='abcdefab-1111-2222-3333-123456789abc';
const otherId='abcdefab-1111-2222-3333-123456789def';
// Deliberately inert but awkward source: macros, markup, CRLF, a NUL and Unicode.
const sourceText='/* SCRIPT_STORAGE_SENTINEL {User} {{char}} </pre><script> */\r\nconst name = "雪🦊";\u0000\r\n';
async function fixture(text=sourceText):Promise<any>{
 const script=await parseScriptResponse({id:scriptId,title:'Scene logic',type:'advanced'},
  {status:200,body:JSON.stringify({id:scriptId,type:'advanced',title:'Scene logic',script:text,is_code_public:true})});
 expect(script.state).toBe('retrieved');
 return {id:'script-capture',fingerprint:'before',source:'janitor-native',sourceUrl:'https://janitorai.com/characters/11111111-1111-1111-1111-111111111111',
  siteTitle:'Original card title',ready:true,canCapture:false,createdAt:123,character:{name:'Chat name',description:'Card {user}',firstMessage:'Hello {user}'},notices:[],
  books:[{id:'public:book',kind:'public',name:'Original lore',worldInfo:{entries:{0:{content:'Original lore {user}',key:['Harbor']}}}}],
  scripts:[{...script,fetchedAt:1000}],loreRetrieval:{version:1,books:[{id:'book',title:'Original lore',state:'complete'}]},
  reviewDraft:{note:'Keep my review'},extractionDiagnostics:{runId:'normal-run',recoveryMode:'standard',outcome:'completed'}};
}

test('script source and provenance survive real helper storage while history stays small',async()=>{
 const original=await fixture(),temporary=mkdtempSync(join(tmpdir(),'card-pulls-script-storage-'));
 const module=pathToFileURL(resolve(import.meta.dir,'../../helper/src/services/card-pulls/store.ts')).href;
 const code=`
  globalThis.fetch=async()=>{throw Error('Network is forbidden in script storage tests');};
  const fixture=await Bun.stdin.json();
  const {readJson,writeJson,captures}=await import(${JSON.stringify(module)});
  writeJson('script-test','captures/'+fixture.id+'.json',fixture);
  process.stdout.write(JSON.stringify({stored:readJson('script-test','captures/'+fixture.id+'.json',null),history:await captures('script-test')}));
 `;
 try{
  const result=spawnSync(process.execPath,['--eval',code],{input:JSON.stringify(original),encoding:'utf8',
   env:{...process.env,CARD_PULLS_DATA_DIR:temporary},timeout:10000,maxBuffer:1024*1024});
  expect(result.error).toBeUndefined();expect(result.status,result.stderr).toBe(0);
  const observed=JSON.parse(result.stdout);
  expect(observed.stored).toEqual(original);expect(observed.history).toHaveLength(1);
  expect(observed.history[0]).toMatchObject({id:original.id,name:original.siteTitle,status:'ready'});
  expect(JSON.stringify(observed.history)).not.toContain('SCRIPT_STORAGE_SENTINEL');
  expect(observed.history[0].scripts).toBeUndefined();
 }finally{
  const absolute=resolve(temporary),base=resolve(tmpdir())+sep;
  if(!absolute.startsWith(base)||!absolute.includes('card-pulls-script-storage-'))throw Error('Unexpected temporary script storage directory');
  rmSync(absolute,{recursive:true,force:true});
 }
});

test('preview and multi-frame transfer preserve exact script text, bytes and digest',async()=>{
 const text=sourceText+'/*'+ 'x'.repeat(350000)+'*/\r\n',original=await fixture(text),before=structuredClone(original);
 const shown=preview(original);
 expect(shown.character.description).toBe('Card {{user}}');
 expect(shown.scripts).toEqual(original.scripts);
 const stream=frames({requestId:'script-preview',data:shown}),receiver=new Reassembler();
 expect(stream.length).toBeGreaterThan(1);
 let received:any;for(const frame of stream)received=receiver.accept(frame);
 const source=received.data.scripts[0].source;
 expect(source.text).toBe(text);expect(source.characters).toBe(text.length);
 expect(source.bytes).toBe(Buffer.byteLength(text,'utf8'));
 expect(source.sha256).toBe(createHash('sha256').update(text,'utf8').digest('hex'));
 expect(original).toEqual(before);
});

test('large script previews cross the helper chunk bridge without uploading the source',async()=>{
 const original=await fixture(sourceText+'/*'+'x'.repeat(700000)+'*/'),serialized=JSON.stringify(original);
 const chunks=Array.from({length:Math.ceil(serialized.length/512000)},(_,index)=>serialized.slice(index*512000,(index+1)*512000));
 const requests:any[]=[],storage=new Map<string,any>();
 const app=createExtension({
  userStorage:{getJson:async(path:string,options:any)=>path.endsWith('helper.json')?{endpoint:'http://localhost:43127'}:structuredClone(storage.get(path)??options.fallback),setJson:async(path:string,value:any)=>{storage.set(path,structuredClone(value));}},
  enclave:{get:async()=>'fixture-token'},onFrontendMessage:()=>()=>{},
  cors:async(url:string,options:any)=>{
   const request=JSON.parse(options.body);requests.push(request);
   expect(options.body).not.toContain('SCRIPT_STORAGE_SENTINEL');
   if(url.endsWith('/v1/transfer'))return {status:200,body:JSON.stringify({data:{text:chunks[request.index]}})};
   expect(request.path).toBe('/captures/'+original.id);
   return {status:200,body:JSON.stringify({transfer:{id:'script-transfer',total:chunks.length}})};
  },
 });
 try{
  const shown=await app.dispatch('owner','preview',{id:original.id});
  expect(shown.scripts).toEqual(original.scripts);
  expect(requests.slice(1)).toEqual(chunks.map((_,index)=>({id:'script-transfer',index})));
  const receiver=new Reassembler();let received:any;
  for(const frame of frames({requestId:'from-helper',data:shown}))received=receiver.accept(frame);
  expect(received.data.scripts).toEqual(original.scripts);
 }finally{app.dispose();}
});

test('Save Card leaves scripts in the extraction and sends no script source to host imports',async()=>{
 const original=await fixture(),before=structuredClone(original),storage=new Map<string,any>(),host:any[]=[];
 const api:any={
  userStorage:{getJson:async(path:string,options:any)=>structuredClone(storage.get(options.userId+':'+path)??options.fallback),setJson:async(path:string,value:any,options:any)=>{storage.set(options.userId+':'+path,structuredClone(value));}},
  permissions:{has:async()=>true},
  world_books:{create:async(value:any)=>{host.push(['book',value]);return {id:'host-book'};},entries:{create:async(id:string,value:any)=>{host.push(['entry',id,value]);return {id:'host-entry'};}}},
  characters:{create:async(value:any)=>{host.push(['character',value]);return {id:'host-character'};}},
 };
 const handle=createController(api,async(_user,path)=>{
  if(path==='/claim-save')return {ok:true};
  if(path==='/captures/'+original.id)return structuredClone(original);
  throw Error('Unexpected source request: '+path);
 });
 expect((await handle('owner','preview',{id:original.id})).scripts).toEqual(original.scripts);
 await handle('owner','import',{id:original.id,fingerprint:original.fingerprint,books:['public:book']});
 let receipt:any;for(let i=0;i<100;i++){
  receipt=await handle('owner','receipt',{id:original.id});
  if(receipt.status!=='running')break;
  await new Promise(resolve=>setTimeout(resolve,1));
 }
 expect(receipt.status,receipt.error).toBe('done');
 expect(host.map(row=>row[0])).toEqual(['book','entry','character']);
 const serialized=JSON.stringify(host);
 expect(serialized).not.toContain('SCRIPT_STORAGE_SENTINEL');expect(serialized).not.toContain(scriptId);
 expect(serialized).not.toContain(original.scripts[0].source.sha256);
 expect(host.find(row=>row[0]==='character')[1].scripts).toBeUndefined();
 expect((await handle('owner','preview',{id:original.id})).scripts).toEqual(original.scripts);
 expect(original).toEqual(before);
});

test('normal recovery keeps held script provenance for name-only refs without reviving removed attachments',async()=>{
 const original=await fixture();original.scripts.push({...original.scripts[0],id:otherId,title:'Removed script'});
 const fresh={...structuredClone(original),id:'recovered',scripts:[{id:scriptId.toUpperCase(),title:'Updated attachment title'},{id:'new-reference',title:'New name-only attachment'}],books:[],
  extractionDiagnostics:{runId:'recovery-run',recoveryMode:'standard',outcome:'completed'}};
 const oldBefore=structuredClone(original),freshBefore=structuredClone(fresh),merged=mergeLoreRecovery(original,fresh);
 expect(merged.scripts).toHaveLength(2);
 expect(merged.scripts[0]).toEqual({...original.scripts[0],...fresh.scripts[0]});
 expect(merged.scripts[0].fetchedAt).toBe(1000);
 expect(merged.scripts[1]).toEqual(fresh.scripts[1]);expect(merged.scripts.some((row:any)=>row.id===otherId)).toBe(false);
 expect(merged.books).toEqual(original.books);expect(merged.reviewDraft).toEqual(original.reviewDraft);
 expect(merged.fingerprint).not.toBe(original.fingerprint);
 expect(original).toEqual(oldBefore);expect(fresh).toEqual(freshBefore);
 merged.scripts[0].source.text='A later UI edit';
 expect(original.scripts[0].source.text).toBe(sourceText);
});

test('explicit fresh script results supersede held metadata and absent lists preserve legacy captures',async()=>{
 const original=await fixture(),replacement=await fixture('/* deliberately different current source */');
 replacement.scripts[0].fetchedAt=2000;
 expect(preserveScriptSources(original.scripts,undefined)).toEqual(original.scripts);
 expect(preserveScriptSources(original.scripts,[])).toEqual([]);
 expect(preserveScriptSources(original.scripts,replacement.scripts)).toEqual(replacement.scripts);
 const fresh={...structuredClone(original),scripts:[],books:[]};
 expect(mergeLoreRecovery(original,fresh).scripts).toEqual([]);
 delete fresh.scripts;expect(mergeLoreRecovery(original,fresh).scripts).toEqual(original.scripts);
});

test('benchmark recovery retains original script source even when fresh results differ',async()=>{
 const original=await fixture(),fresh=await fixture('/* should never replace original source in a benchmark */');
 fresh.scripts[0].fetchedAt=2000;fresh.character.name='Different name';fresh.books=[];
 fresh.extractionDiagnostics={runId:'benchmark-run',recoveryMode:'benchmark',outcome:'completed'};
 const originalBefore=structuredClone(original),freshBefore=structuredClone(fresh),merged=mergeLoreBenchmark(original,fresh);
 for(const field of ['scripts','books','character','reviewDraft'])expect(merged[field]).toEqual(original[field]);
 expect(merged.scripts[0].source.text).toBe(sourceText);expect(merged.scripts[0].fetchedAt).toBe(1000);
 expect(merged.extractionDiagnostics).toEqual(fresh.extractionDiagnostics);
 expect(original).toEqual(originalBefore);expect(fresh).toEqual(freshBefore);
});
