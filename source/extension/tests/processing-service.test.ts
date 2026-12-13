import {test,expect} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';

test('native processing keeps cached previews available while scans continue and cancels only the requesting client',()=>{
 const temporary=mkdtempSync(join(tmpdir(),'card-pulls-processing-'));
 const file=(name:string)=>pathToFileURL(resolve(import.meta.dir,'../../helper/src/services/card-pulls/'+name+'.ts')).href;
 const code=`
  import {mock,expect} from 'bun:test';
  const {currentReadWork}=await import(${JSON.stringify(file('read-work'))});
  const a='11111111-1111-1111-1111-111111111111',b='22222222-2222-2222-2222-222222222222',url=id=>'https://janitorai.com/characters/'+id;
  const calls=[];let scanStarted=false,readStarted=false,finishScan;
  globalThis.fetch=async()=>{throw Error('Unexpected network');};
  mock.module(${JSON.stringify(file('basic-engine'))},()=>({NativeExtractor:class{
    async browse(){expect(currentReadWork().yieldable).toBe(true);throw Object.assign(Error('Yielded scan'),{code:'READ_DEFERRED'});}
    async info(address){expect(currentReadWork().yieldable).not.toBe(true);calls.push(address);if(address===url(b)){readStarted=true;await new Promise((resolve,reject)=>{const signal=currentReadWork().signal;signal.addEventListener('abort',()=>reject(signal.reason),{once:true});});}return {name:'Cached card',url:address,tags:[],greetings:[]};}
    async lorebooks(){scanStarted=true;await new Promise(resolve=>{finishScan=resolve;});currentReadWork().signal.throwIfAborted();return [{id:b,hasLorebook:true}];}
    async closeBrowse(){}
  },janitorUrl:input=>({url:input,id:input.split('/').at(-1)})}));
  const {nativeSource,interruptCardPulls}=await import(${JSON.stringify(file('service'))});
  const read=(id,key,client='desktop')=>nativeSource('owner','/jobs',{operation:'janitor-info',transient:true,url:url(id),readKey:key,_client:client,inlineInfo:true});
  const wait=async(check)=>{for(let i=0;i<100&&!check();i++)await new Promise(r=>setTimeout(r,2));expect(check()).toBe(true);};
  // A stale settings screen cannot lower capacity or leave a new preference behind.
  const {userDirectory}=await import(${JSON.stringify(file('store'))});
  const fs=await import('node:fs'),path=await import('node:path');
  const folder=userDirectory('owner'),legacy=path.join(folder,'processing.json');fs.mkdirSync(folder,{recursive:true});
  const previous=JSON.stringify({mode:'efficiency'});fs.writeFileSync(legacy,previous);
  expect((await nativeSource('owner','/processing-settings')).mode).toBe('performance');
  expect((await nativeSource('owner','/save-processing',{mode:'efficiency'})).mode).toBe('performance');
  expect(fs.readFileSync(legacy,'utf8')).toBe(previous);
  expect((await nativeSource('other','/processing-settings')).mode).toBe('performance');
  expect(fs.existsSync(path.join(userDirectory('other'),'processing.json'))).toBe(false);
  const yielded=await nativeSource('owner','/jobs',{operation:'browse',transient:true,readKey:'scan-page',_client:'desktop',inlineCatalog:true});
  expect(yielded.status).toBe('deferred');expect(yielded.error).toBeUndefined();
  expect((await read(a,'first')).status).toBe('done');
  const scan=nativeSource('owner','/catalog-lorebooks',{source:'janitor',ids:[b]});await wait(()=>scanStarted);
  expect((await read(a,'cached')).status).toBe('done');expect(calls).toEqual([url(a)]);
  await nativeSource('owner','/processing-activity',{_client:'desktop',source:'janitor',active:true,revision:1});
  finishScan();expect((await scan).cards).toEqual([{id:b,hasLorebook:true}]);
  const pending=read(b,'obsolete');await wait(()=>readStarted);
  await nativeSource('owner','/cancel-read',{_client:'phone',readKey:'obsolete'});
  const running=await pending;expect(running.status).toBe('running');
  expect((await read(a,'while-other-read')).status).toBe('done');
  await nativeSource('owner','/cancel-read',{_client:'desktop',readKey:'obsolete'});
  let status=await nativeSource('owner','/jobs/'+running.id);
  for(let i=0;i<100&&status.status==='running';i++){await new Promise(r=>setTimeout(r,2));status=await nativeSource('owner','/jobs/'+running.id);}
  expect(status.status).toBe('canceled');expect(calls).toEqual([url(a),url(b)]);
  await nativeSource('owner','/processing-activity',{_client:'desktop',source:'janitor',active:false,revision:2});
  interruptCardPulls();console.log('processing service passed');
 `;
 try{
  const result=spawnSync(process.execPath,['--eval',code],{encoding:'utf8',env:{...process.env,CARD_PULLS_DATA_DIR:temporary},timeout:15000,maxBuffer:1024*1024});
  expect(result.error).toBeUndefined();expect(result.status,result.stderr).toBe(0);
 }finally{
  const target=resolve(temporary);if(!target.startsWith(resolve(tmpdir())+sep)||!target.includes('card-pulls-processing-'))throw Error('Unexpected temporary directory');
  rmSync(target,{recursive:true,force:true});
 }
});
