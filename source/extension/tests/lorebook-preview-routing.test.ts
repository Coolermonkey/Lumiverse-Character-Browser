import {test,expect} from 'bun:test';
import {createController} from '../shared/controller';
import {createController as helperController} from '../../helper/src/services/card-pulls/controller';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';

const cardId='11111111-1111-1111-1111-111111111111',bookId='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',cardUrl='https://janitorai.com/characters/'+cardId;
for(const [label,create]of [['extension',createController],['helper',helperController]] as const)test(label+' connected lorebook preview is validated and leaves tracked extraction state untouched',async()=>{
 const calls:any[]=[];let reads=0,writes=0;
 const controller=create({userStorage:{getJson:async()=>{reads++;throw Error('Preview must not read extraction state');},setJson:async()=>{writes++;throw Error('Preview must not write extraction state');}}} as any,async(user,path,body)=>{calls.push({user,path,body});return {id:'preview',status:'running'};});
 const args={operation:'janitor-lorebook-info',transient:true,url:cardUrl+'_display-name?source=preview',bookId:bookId.toUpperCase()};
 expect(await controller('owner','start',args)).toEqual({id:'preview',status:'running'});
 expect(calls).toEqual([{user:'owner',path:'/jobs',body:{operation:args.operation,transient:true,url:cardUrl,bookId}}]);
 for(const invalid of [{...args,transient:false},{...args,transient:undefined},{...args,url:'https://other.invalid/characters/'+cardId},{...args,url:'https://janitorai.com/scripts/'+bookId},{...args,url:'https://janitorai.com/characters/'+'-'.repeat(36)},{...args,bookId:'../private'},{...args,bookId:cardUrl}])await expect(controller('owner','start',invalid)).rejects.toThrow();
 const script={operation:'janitor-script-info',transient:true,url:cardUrl,scriptId:bookId.toUpperCase()};
 await controller('owner','start',script);expect(calls[1].body).toEqual({...script,scriptId:bookId});
 for(const body of [{...script,scriptId:undefined,bookId},{...script,transient:false}])await expect(controller('owner','start',body)).rejects.toThrow();
 expect(calls).toHaveLength(2);expect(reads).toBe(0);expect(writes).toBe(0);
});

test('native lorebook previews retain info-slot isolation without downloads, media writes, or retries',()=>{
 const temporary=mkdtempSync(join(tmpdir(),'card-pulls-lorebook-preview-'));
 const helperFile=(name:string)=>pathToFileURL(resolve(import.meta.dir,'../../helper/src/services/card-pulls/'+name+'.ts')).href;
 const code=`
  const cardUrl=${JSON.stringify(cardUrl)},bookId=${JSON.stringify(bookId)},calls=[];let release,started,releaseFinal,startedFinal,fail=false,networkCalls=0,downloads=0;
  globalThis.fetch=async()=>{networkCalls++;throw Error('Network forbidden');};
  const gate=new Promise(resolve=>{release=resolve;}),entered=new Promise(resolve=>{started=resolve;}),finalGate=new Promise(resolve=>{releaseFinal=resolve;}),finalEntered=new Promise(resolve=>{startedFinal=resolve;});
  const {NativeExtractor}=await import(${JSON.stringify(helperFile('basic-engine'))});
  NativeExtractor.prototype.lorebookPage=async function(url,id,progress,kind){
   calls.push({directory:this.directory,url,id,kind});progress('Reading connected lorebook');
   if(calls.length===1){started();await gate;}
   if(calls.length===4){startedFinal();await finalGate;}
   if(fail){fail=false;throw Object.assign(Error('The source is limiting requests (429).'),{status:429});}
   return {kind,name:'Connected attachment',url:'https://janitorai.com/scripts/'+id,tags:[],greetings:[],descriptionHtml:'<p>Author page.</p>'};
  };
  NativeExtractor.prototype.extract=async()=>{downloads++;throw Error('Preview must not extract');};
  NativeExtractor.prototype.login=async()=>{throw Error('Preview must not enter login fallback');};
  const {nativeSource,interruptCardPulls,nativeRuntimeState}=await import(${JSON.stringify(helperFile('service'))});
  const {writeJson,readJson}=await import(${JSON.stringify(helperFile('store'))});
  const state={jobId:'existing-download',downloads:{janitor:{id:'existing-download'}},queue:{waiting:[{ticket:'waiting'}]}};writeJson('owner','state.json',state);
  const args={operation:'janitor-lorebook-info',transient:true,url:cardUrl,bookId};
  const invalid=[];for(const body of [{...args,transient:false},{...args,url:'https://other.invalid/characters/x'},{...args,bookId:'../invalid'}]){try{await nativeSource('owner','/jobs',body);invalid.push('accepted');}catch(error){invalid.push(error.message);}}
  const before=nativeRuntimeState('owner').active;
  const first=await nativeSource('owner','/jobs',args);await entered;
  const busy=[];for(const [user,path,body]of [['owner','/jobs',args],['owner','/jobs',{operation:'janitor-info',transient:true,url:cardUrl}],['other','/jobs',args],['owner','/sign-out',{source:'janitor'}]]){try{await nativeSource(user,path,body);busy.push('accepted');}catch(error){busy.push(error.message);}}
  let isolated=false;try{await nativeSource('other','/jobs/'+first.id);}catch{isolated=true;}
  const wait=async(user,id)=>{for(let i=0;i<100;i++){const job=await nativeSource(user,'/jobs/'+id);if(job.status!=='running')return job;await new Promise(resolve=>setTimeout(resolve,2));}throw Error('Job did not finish');};
  release();const completed=await wait('owner',first.id);
  fail=true;const failed=await wait('owner',(await nativeSource('owner','/jobs',args)).id);
  const other=await wait('other',(await nativeSource('other','/jobs',{operation:'janitor-script-info',transient:true,url:cardUrl,scriptId:bookId})).id);
  const captures=await nativeSource('owner','/captures'),savedState=readJson('owner','state.json',null),media=readJson('owner','media-badges.json',null),history=readJson('owner','extraction-history.json',null),after=nativeRuntimeState('owner').active;
  const final=await nativeSource('other','/jobs',args);await finalEntered;interruptCardPulls();releaseFinal();const interrupted=await wait('other',final.id);
  process.stdout.write(JSON.stringify({invalid,before,busy,isolated,completed,failed,other,interrupted,calls,captures,savedState,state,media,history,after,networkCalls,downloads}));
 `;
 try{
  const result=spawnSync(process.execPath,['--eval',code],{encoding:'utf8',env:{...process.env,CARD_PULLS_DATA_DIR:temporary},timeout:15000,maxBuffer:1024*1024});
  expect(result.error).toBeUndefined();expect(result.status,result.stderr).toBe(0);const value=JSON.parse(result.stdout);
  expect(value.invalid).toHaveLength(3);expect(value.invalid).not.toContain('accepted');expect(value.before).toBe(0);
  expect(value.busy).toHaveLength(4);expect(value.busy).not.toContain('accepted');expect(value.isolated).toBe(true);
  expect(value.completed.status,value.completed.error).toBe('done');expect(value.completed.info.url).toBe('https://janitorai.com/scripts/'+bookId);
  expect(value.completed.info.mediaCardId).toBeUndefined();expect(value.completed.info.mediaBadge).toBeUndefined();expect(value.completed.download).toBeUndefined();expect(value.completed.captureId).toBeUndefined();
  expect(value.failed).toMatchObject({status:'failed',error:'The source is limiting requests (429).'});expect(value.other.status).toBe('done');expect(value.other.info.kind).toBe('script');expect(value.calls[2].kind).toBe('script');
  expect(value.calls).toHaveLength(4);expect(value.calls[0]).toMatchObject({url:cardUrl,id:bookId});expect(value.calls[2].directory).not.toBe(value.calls[0].directory);expect(value.interrupted.status).toBe('interrupted');
  expect(value.savedState).toEqual(value.state);expect(value.captures.captures).toEqual([]);expect(value.captures.active).toEqual([]);expect(value.media).toBeNull();expect(value.history).toBeNull();expect(value.after).toBe(0);expect(value.networkCalls).toBe(0);expect(value.downloads).toBe(0);
 }finally{
  const target=resolve(temporary);if(!target.startsWith(resolve(tmpdir())+sep)||!target.includes('card-pulls-lorebook-preview-'))throw Error('Unexpected temporary test directory');rmSync(target,{recursive:true,force:true});
 }
});

for(const [label,create]of [['extension',createController],['helper',helperController]] as const)test(label+' Chub attachment reads validate identifiers without reading extraction state',async()=>{
 const calls:any[]=[];const controller=create({userStorage:{getJson:async()=>{throw Error('Unexpected state read');},setJson:async()=>{throw Error('Unexpected write');}}} as any,async(user,path,body)=>{calls.push({user,path,body});return {id:'read'};});
 const args={operation:'chub-lorebook-info',transient:true,path:'characters/author/card',bookId:'linked-7'};
 await controller('owner','start',args);
 expect(calls).toEqual([{user:'owner',path:'/jobs',body:{...args,path:'author/card'}}]);
 for(const body of [{...args,transient:false},{...args,transient:undefined},{...args,path:'../bad'},{...args,bookId:'linked-0'},{...args,bookId:'other'}])await expect(controller('owner','start',body)).rejects.toThrow();
 expect(calls).toHaveLength(1);
});

test('native Chub preview stays in its user info slot with no capture or media writes',()=>{
 const temporary=mkdtempSync(join(tmpdir(),'card-pulls-chub-preview-'));
 const helperFile=(name:string)=>pathToFileURL(resolve(import.meta.dir,'../../helper/src/services/card-pulls/'+name+'.ts')).href;
 const code=`
  let network=0,release,entered,fail=false;const calls=[];
  globalThis.fetch=async()=>{network++;throw Error('No network');};
  const gate=new Promise(r=>release=r),started=new Promise(r=>entered=r);
  const {SourceAccess}=await import(${JSON.stringify(helperFile('source-access'))});
  SourceAccess.prototype.chubJson=async function(url){calls.push({directory:this.directory,url});if(calls.length===1){entered();await gate;}if(fail)throw Error('Denied (403)');return {node:{name:'Captain',fullPath:'author/captain',definition:{embedded_lorebook:{name:'Harbor',entries:[{content:'Harbor lore'}]}}}};};
  const {nativeSource,nativeRuntimeState}=await import(${JSON.stringify(helperFile('service'))});
  const {writeJson,readJson}=await import(${JSON.stringify(helperFile('store'))});
  const state={jobId:'existing',queue:{waiting:[{ticket:'waiting'}]}};writeJson('owner','state.json',state);
  const args={operation:'chub-lorebook-info',transient:true,path:'author/captain',bookId:'embedded'};
  const invalid=[];for(const body of [{...args,transient:false},{...args,path:'../bad'},{...args,bookId:'linked-0'}]){try{await nativeSource('owner','/jobs',body);invalid.push('accepted');}catch(e){invalid.push(e.message);}}
  const first=await nativeSource('owner','/jobs',args);await started;
  const busy=[];for(const [path,body]of [['/jobs',args],['/jobs',{operation:'chub-info',transient:true,path:'author/captain'}],['/sign-out',{source:'chub'}]]){try{await nativeSource('owner',path,body);busy.push('accepted');}catch(e){busy.push(e.message);}}
  let isolated=false;try{await nativeSource('other','/jobs/'+first.id);}catch{isolated=true;}
  const wait=async(user,id)=>{for(let i=0;i<100;i++){const job=await nativeSource(user,'/jobs/'+id);if(job.status!=='running')return job;await new Promise(r=>setTimeout(r,2));}throw Error('Job timeout');};
  const other=await wait('other',(await nativeSource('other','/jobs',args)).id);
  release();const completed=await wait('owner',first.id);fail=true;const failed=await wait('owner',(await nativeSource('owner','/jobs',args)).id);
  process.stdout.write(JSON.stringify({invalid,busy,isolated,other,completed,failed,calls,network,state,saved:readJson('owner','state.json',null),media:readJson('owner','media-badges.json',null),history:readJson('owner','extraction-history.json',null),captures:await nativeSource('owner','/captures'),active:nativeRuntimeState('owner').active}));
 `;
 try{
  const result=spawnSync(process.execPath,['--eval',code],{encoding:'utf8',env:{...process.env,CARD_PULLS_DATA_DIR:temporary},timeout:15000,maxBuffer:1024*1024});
  expect(result.error).toBeUndefined();expect(result.status,result.stderr).toBe(0);const v=JSON.parse(result.stdout);
  expect(v.invalid).toHaveLength(3);expect(v.invalid).not.toContain('accepted');expect(v.busy).toHaveLength(3);expect(v.busy).not.toContain('accepted');expect(v.isolated).toBe(true);
  expect(v.other.status).toBe('done');expect(v.completed.status,v.completed.error).toBe('done');expect(v.completed.info).toMatchObject({source:'chub',id:'embedded',title:'Harbor',entryCount:1});
  for(const key of ['captureId','download'])expect(v.completed[key]).toBeUndefined();for(const key of ['mediaCardId','mediaBadge'])expect(v.completed.info[key]).toBeUndefined();
  expect(v.failed).toMatchObject({status:'failed',error:'Denied (403)'});expect(v.calls).toHaveLength(3);expect(v.calls[0].directory).not.toBe(v.calls[1].directory);expect(v.network).toBe(0);
  expect(v.saved).toEqual(v.state);expect(v.media).toBeNull();expect(v.history).toBeNull();expect(v.captures.captures).toEqual([]);expect(v.captures.active).toEqual([]);expect(v.active).toBe(0);
 }finally{const target=resolve(temporary);if(!target.startsWith(resolve(tmpdir())+sep)||!target.includes('card-pulls-chub-preview-'))throw Error('Unexpected test directory');rmSync(target,{recursive:true,force:true});}
});

for(const [label,create]of [['extension',createController],['helper',helperController]] as const)test(label+' Saucepan lorebook reads validate both IDs and bypass extraction state',async()=>{
 const calls:any[]=[];const controller=create({userStorage:{getJson:async()=>{throw Error('No state read');},setJson:async()=>{throw Error('No state write');}}} as any,async(user,path,body)=>{calls.push({user,path,body});return {id:'read'};});
 const args={operation:'saucepan-lorebook-info',transient:true,path:cardId,bookId};await controller('owner','start',args);expect(calls).toEqual([{user:'owner',path:'/jobs',body:args}]);
 for(const body of [{...args,transient:false},{...args,transient:undefined},{...args,path:'../bad'},{...args,bookId:'linked-7'}])await expect(controller('owner','start',body)).rejects.toThrow();expect(calls).toHaveLength(1);
});

test('native Saucepan preview stays in its user info slot with no capture or media writes',()=>{
 const temporary=mkdtempSync(join(tmpdir(),'card-pulls-saucepan-preview-'));
 const helperFile=(name:string)=>pathToFileURL(resolve(import.meta.dir,'../../helper/src/services/card-pulls/'+name+'.ts')).href;
 const code=`
  let network=0,release,entered,fail=false;const calls=[];
  globalThis.fetch=async()=>{network++;throw Error('No network');};
  const gate=new Promise(r=>release=r),started=new Promise(r=>entered=r);
  const {SourceAccess}=await import(${JSON.stringify(helperFile('source-access'))});
  SourceAccess.prototype.json=async function(source,url){calls.push({directory:this.directory,url});if(calls.length===1){entered();await gate;}if(fail)throw Error('Denied (403)');if(url.includes('/companions/'))return {lorebooks:[{id:'22222222-2222-4222-8222-222222222222',name:'Harbor',access_level:'public'}]};if(url.endsWith('/chapters/0'))return {index:0,title:'Harbor',text_fragments:'Harbor lore'};if(url.endsWith('/chapters'))return {chapters:[{index:0}]};return {id:'22222222-2222-4222-8222-222222222222',name:'Harbor',can_read:'open',chapter_count:1};};
  const {nativeSource,nativeRuntimeState}=await import(${JSON.stringify(helperFile('service'))});
  const {writeJson,readJson}=await import(${JSON.stringify(helperFile('store'))});
  const state={jobId:'existing',queue:{waiting:[{ticket:'waiting'}]}};writeJson('owner','state.json',state);
  const args={operation:'saucepan-lorebook-info',transient:true,path:'11111111-1111-4111-8111-111111111111',bookId:'22222222-2222-4222-8222-222222222222'};
  const invalid=[];for(const body of [{...args,transient:false},{...args,path:'../bad'},{...args,bookId:'linked-0'}]){try{await nativeSource('owner','/jobs',body);invalid.push('accepted');}catch(e){invalid.push(e.message);}}
  const first=await nativeSource('owner','/jobs',args);await started;
  const busy=[];for(const [path,body]of [['/jobs',args],['/jobs',{operation:'saucepan-info',transient:true,path:'11111111-1111-4111-8111-111111111111'}],['/sign-out',{source:'saucepan'}]]){try{await nativeSource('owner',path,body);busy.push('accepted');}catch(e){busy.push(e.message);}}
  let isolated=false;try{await nativeSource('other','/jobs/'+first.id);}catch{isolated=true;}
  const wait=async(user,id)=>{for(let i=0;i<100;i++){const job=await nativeSource(user,'/jobs/'+id);if(job.status!=='running')return job;await new Promise(r=>setTimeout(r,2));}throw Error('Job timeout');};
  const other=await wait('other',(await nativeSource('other','/jobs',args)).id);
  release();const completed=await wait('owner',first.id);fail=true;const failed=await wait('owner',(await nativeSource('owner','/jobs',args)).id);
  process.stdout.write(JSON.stringify({invalid,busy,isolated,other,completed,failed,calls,network,state,saved:readJson('owner','state.json',null),media:readJson('owner','media-badges.json',null),history:readJson('owner','extraction-history.json',null),captures:await nativeSource('owner','/captures'),active:nativeRuntimeState('owner').active}));
 `;
 try{
  const result=spawnSync(process.execPath,['--eval',code],{encoding:'utf8',env:{...process.env,CARD_PULLS_DATA_DIR:temporary},timeout:15000,maxBuffer:1024*1024});
  expect(result.error).toBeUndefined();expect(result.status,result.stderr).toBe(0);const v=JSON.parse(result.stdout);
  expect(v.invalid).toHaveLength(3);expect(v.invalid).not.toContain('accepted');expect(v.busy).toHaveLength(3);expect(v.busy).not.toContain('accepted');expect(v.isolated).toBe(true);
  expect(v.other.status).toBe('done');expect(v.completed.status,v.completed.error).toBe('done');expect(v.completed.info).toMatchObject({source:'saucepan',id:'22222222-2222-4222-8222-222222222222',title:'Harbor',entryCount:1});
  for(const key of ['captureId','download'])expect(v.completed[key]).toBeUndefined();for(const key of ['mediaCardId','mediaBadge'])expect(v.completed.info[key]).toBeUndefined();
  expect(v.failed).toMatchObject({status:'failed',error:'Denied (403)'});expect(v.calls).toHaveLength(9);expect(v.calls[0].directory).not.toBe(v.calls[1].directory);expect(v.network).toBe(0);
  expect(v.saved).toEqual(v.state);expect(v.media).toBeNull();expect(v.history).toBeNull();expect(v.captures.captures).toEqual([]);expect(v.captures.active).toEqual([]);expect(v.active).toBe(0);
 }finally{const target=resolve(temporary);if(!target.startsWith(resolve(tmpdir())+sep)||!target.includes('card-pulls-saucepan-preview-'))throw Error('Unexpected test directory');rmSync(target,{recursive:true,force:true});}
});
