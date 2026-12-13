import {test,expect} from 'bun:test';
import {createDatacatSource} from '../shared/datacat';
import {datacatAttachedBooks,datacatLorebookDetail} from '../shared/datacat-lorebook-preview';
import {createController} from '../shared/controller';
import {createController as helperController} from '../../helper/src/services/card-pulls/controller';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
const id='11111111-1111-4111-8111-111111111111';
const book={name:'City archive',entries:{a:{name:'Harbor',keys:['Port'],content:'Exact lore.',extensions:{custom:true}}},extensions:{source:'author'}};
test('Datacat listing distinguishes confirmed embedded lore, unavailable source attachments and unknown exports',()=>{
 expect(datacatAttachedBooks({name:'Card'})).toMatchObject({lorebooks:[],lorebookExportCheck:true});
 const listed=datacatAttachedBooks({character_book:book,scripts:[{id:'source-id',type:'lorebook',name:'Source book'},{id:'script',type:'script'}]});
 expect(listed.lorebookExportCheck).toBe(false);expect(listed.lorebooks).toHaveLength(2);
 expect(listed.lorebooks[0]).toMatchObject({id:'embedded',title:'City archive',canOpen:true});expect(listed.lorebooks[1].canOpen).toBe(false);
 expect(datacatAttachedBooks({character_book:book},true)).toMatchObject({lorebookExportCheck:false,lorebooks:[{canOpen:false}]});
});
test('Datacat ordinary preview never transfers; explicit book read returns only original lore JSON without portrait or capture',async()=>{
 const calls:string[]=[],transfers:string[]=[];
 const source=createDatacatSource({json:async path=>{calls.push(path);return {success:true,character:{name:'Card',character_book:book}};},avatar:async()=>{throw Error('Unexpected portrait');}},async()=>{throw Error('Unexpected full transfer');},async card=>{transfers.push(card);return {data:{name:'Card',description:'Hidden definition',character_book:book}};});
 const info=await source.info(id);expect(info.lorebooks[0].title).toBe('City archive');expect(transfers).toHaveLength(0);
 const page=await source.lorebookPage(id,'embedded');expect(page.rawJson).toBe(JSON.stringify(book));expect(page.entryCount).toBe(1);expect(JSON.stringify(page)).not.toContain('Hidden definition');expect(transfers).toEqual([id]);
 await expect(source.lorebookPage(id,'../elsewhere')).rejects.toThrow();expect(transfers).toHaveLength(1);expect(calls.every(p=>p==='/api/characters/'+id)).toBe(true);
});
test('Datacat preview respects fresh download policy and propagates export rejection',async()=>{
 let blocked=true,reads=0;
 const source=createDatacatSource({json:async()=>({success:true,character:{name:'Card',downloads_disabled:blocked}}),avatar:async()=>''},undefined,async()=>{reads++;throw Object.assign(Error('Verification required'),{code:'DATACAT_VERIFICATION_REQUIRED'});});
 await expect(source.lorebookPage(id,'embedded')).rejects.toThrow('disabled');expect(reads).toBe(0);
 blocked=false;await expect(source.lorebookPage(id,'embedded')).rejects.toThrow('Verification required');expect(reads).toBe(1);
});
test('Datacat missing, empty, malformed and oversized books remain distinct',()=>{
 expect(datacatLorebookDetail(id,{name:'Card'})).toMatchObject({notice:expect.stringContaining('does not include')});
 expect(datacatLorebookDetail(id,{character_book:{entries:[]}})).toMatchObject({rawJson:'{"entries":[]}',entryCount:0});
 for(const value of ['bad',{entries:[{}]},{entries:Array.from({length:10001},()=>({content:'x'}))},{entries:[{content:'x'.repeat(8*1024*1024)}]}])expect(()=>datacatLorebookDetail(id,{character_book:value})).toThrow();
});
for(const [label,create]of [['extension',createController],['helper',helperController]] as const)test(label+' Datacat lorebook routing validates transient reads without extraction state',async()=>{
 const calls:any[]=[];const controller=create({userStorage:{getJson:async()=>{throw Error('Unexpected state read');},setJson:async()=>{throw Error('Unexpected state write');}}} as any,async(user,path,body)=>{calls.push({user,path,body});return {id:'read'};});
 const args={operation:'datacat-lorebook-info',transient:true,path:id,bookId:'embedded'};await controller('owner','start',args);
 expect(calls).toEqual([{user:'owner',path:'/jobs',body:args}]);
 for(const body of [{...args,transient:false},{...args,transient:undefined},{...args,path:'../bad'},{...args,bookId:'source-id'}])await expect(controller('owner','start',body)).rejects.toThrow();
 expect(calls).toHaveLength(1);
});
test('native Datacat lorebook export uses download pacing and leaves history and captures untouched',()=>{
 const temporary=mkdtempSync(join(tmpdir(),'card-pulls-datacat-lorebook-'));
 const module=(name:string)=>pathToFileURL(resolve(import.meta.dir,'../../helper/src/services/card-pulls/'+name+'.ts')).href;
 const code=`
  globalThis.fetch=async()=>{throw Error('Network forbidden');};
  const {DatacatClient}=await import(${JSON.stringify(module('datacat-api'))});let transfers=0,fail=false,options;
  DatacatClient.prototype.profile=async()=>({success:true,character:{id:${JSON.stringify(id)},name:'Card'}});
  DatacatClient.prototype.transfer=async function(id,opts){transfers++;options=opts;if(fail)throw Object.assign(Error('Verify'),{code:'DATACAT_VERIFICATION_REQUIRED'});return {data:{name:'Card',description:'private',character_book:${JSON.stringify(book)}}};};
  const {nativeSource}=await import(${JSON.stringify(module('service'))});
  const {downloadSafety}=await import(${JSON.stringify(module('download-safety-runtime'))});
  const {readJson}=await import(${JSON.stringify(module('store'))});
  const args={operation:'datacat-lorebook-info',transient:true,path:${JSON.stringify(id)},bookId:'embedded'};
  const wait=async id=>{for(let i=0;i<100;i++){const j=await nativeSource('owner','/jobs/'+id);if(j.status!=='running')return j;await new Promise(r=>setTimeout(r,2));}throw Error('Timed out');};
  const first=await wait((await nativeSource('owner','/jobs',args)).id);
  const paced=await nativeSource('owner','/jobs',args);
  downloadSafety().configure(false);fail=true;const failed=await wait((await nativeSource('owner','/jobs',args)).id);
  const captures=await nativeSource('owner','/captures');
  process.stdout.write(JSON.stringify({first,paced,failed,transfers,options,captures,history:readJson('owner','extraction-history.json',null),media:readJson('owner','media-badges.json',null),safety:downloadSafety().view()}));
 `;
 try{
  const result=spawnSync(process.execPath,['--eval',code],{encoding:'utf8',env:{...process.env,CARD_PULLS_DATA_DIR:temporary},timeout:15000,maxBuffer:1024*1024});
  expect(result.status,result.stderr).toBe(0);const data=JSON.parse(result.stdout);
  expect(data.first.status,data.first.error).toBe('done');expect(data.first.info.rawJson).toBe(JSON.stringify(book));expect(data.first.info.mediaCardId).toBeUndefined();expect(data.first.captureId).toBeUndefined();expect(data.first.download).toBeUndefined();
  expect(data.paced.safetyWait).toBe(true);expect(data.transfers).toBe(2);expect(data.options).toEqual({portrait:false});expect(data.failed).toMatchObject({status:'failed',verificationRequired:true,error:expect.stringContaining('Verify downloads')});
  expect(data.captures.captures).toEqual([]);expect(data.history).toBeNull();expect(data.media).toBeNull();expect(data.safety.sites.datacat.reason).toBe('verification');
 }finally{const target=resolve(temporary);if(!target.startsWith(resolve(tmpdir())+sep)||!target.includes('card-pulls-datacat-lorebook-'))throw Error('Unexpected temp directory');rmSync(target,{recursive:true,force:true});}
});
