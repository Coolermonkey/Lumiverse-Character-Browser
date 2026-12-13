import {test,expect} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';

test('basic native service refuses stale recovery before state changes and preserves normal extraction',()=>{
 const temporary=mkdtempSync(join(tmpdir(),'card-pulls-basic-route-'));
 const helperFile=(name:string)=>pathToFileURL(resolve(import.meta.dir,'../../helper/src/services/card-pulls/'+name+'.ts')).href;
 const sourceUrl='https://janitorai.com/characters/11111111-1111-1111-1111-111111111111';
 const original={id:'historical-capture',source:'janitor-native',sourceUrl,siteTitle:'Original card',ready:true,fingerprint:'original-fingerprint',character:{name:'Original',description:'Original definition'},books:[{id:'old-book',worldInfo:{entries:{0:{content:'Preserved original lore',key:['original']}}}}],extractionDiagnostics:{runId:'old-run',recoveryMode:'benchmark',outcome:'completed'},diagnosticRunIds:['old-run']};
 const code=`
  import {mock} from 'bun:test';
  import {readdirSync,readFileSync} from 'node:fs';
  import {join,relative} from 'node:path';
  import {createHash} from 'node:crypto';
  const fixture=await Bun.stdin.json(),calls=[],constructors=[];
  let networkCalls=0;globalThis.fetch=async()=>{networkCalls++;throw Error('Network forbidden');};
  mock.module(${JSON.stringify(helperFile('basic-engine'))},()=>({NativeExtractor:class{
   constructor(...args){constructors.push({count:args.length,version:typeof args[6]});}
   async extract(...args){calls.push([args[0],args.length]);return {...structuredClone(fixture),id:'basic-result',extractionDiagnostics:{extractor:'basic'}};}
   async closeBrowse(){}
  },janitorUrl:input=>({url:input,id:'11111111-1111-1111-1111-111111111111'})}));
  const {readJson,writeJson}=await import(${JSON.stringify(helperFile('store'))});
  const {nativeSource,interruptCardPulls,nativeRuntimeState}=await import(${JSON.stringify(helperFile('service'))});
  const user='basic-route-owner';writeJson(user,'captures/'+fixture.id+'.json',fixture);
  writeJson(user,'state.json',{loreRecovery:{id:'old-job',captureId:fixture.id},waiting:[{operation:'janitor-recover'}]});
  function files(dir=process.env.CARD_PULLS_DATA_DIR){return readdirSync(dir,{withFileTypes:true}).flatMap(row=>row.isDirectory()?files(join(dir,row.name)):[relative(process.env.CARD_PULLS_DATA_DIR,join(dir,row.name))+':'+createHash('sha256').update(readFileSync(join(dir,row.name))).digest('hex')]).sort();}
  const before=files(),errors=[];
  for(const body of [
   {operation:'janitor-recover',captureId:fixture.id,fingerprint:fixture.fingerprint},
   {operation:'janitor-recover',captureId:'../invalid',recoveryMode:'benchmark'},
   {operation:'inspect',url:fixture.sourceUrl,recoveryMode:'benchmark',queueTicket:'old-queued-test'},
   ...['recoverLore','recover','benchmark'].map(key=>({operation:'inspect',url:fixture.sourceUrl,[key]:true})),
  ]){try{await nativeSource(user,'/jobs',body);errors.push('accepted');}catch(error){errors.push(error.code);}}
  for(const path of ['/start-lore-recovery','/cancel-lore-recovery','/lore-recovery']){try{await nativeSource(user,path,{id:'old-job'});errors.push('accepted');}catch(error){errors.push(error.code);}}
  const unchanged=JSON.stringify(files())===JSON.stringify(before),idle=nativeRuntimeState(user).active,shown=await nativeSource(user,'/captures/'+fixture.id);
  let isolated=false;try{await nativeSource('other-user','/captures/'+fixture.id);}catch{isolated=true;}
  const job=await nativeSource(user,'/jobs',{operation:'inspect',url:fixture.sourceUrl,recoveryMode:'standard'});let status=job;
  for(let i=0;i<100&&status.status==='running';i++){await new Promise(resolve=>setTimeout(resolve,2));status=await nativeSource(user,'/jobs/'+job.id);}
  const saved=readJson(user,'captures/'+fixture.id+'.json',null),fresh=readJson(user,'captures/basic-result.json',null);interruptCardPulls();
  process.stdout.write(JSON.stringify({errors,unchanged,idle,shown,isolated,status,saved,fresh,calls,constructors,networkCalls}));
 `;
 try{
  const result=spawnSync(process.execPath,['--eval',code],{input:JSON.stringify(original),encoding:'utf8',env:{...process.env,CARD_PULLS_DATA_DIR:temporary},timeout:15000,maxBuffer:1024*1024});
  expect(result.error).toBeUndefined();expect(result.status,result.stderr).toBe(0);const value=JSON.parse(result.stdout);
  expect(value.errors).toEqual(Array(9).fill('ADVANCED_EXTRACTION_UNAVAILABLE'));expect(value.unchanged).toBe(true);expect(value.idle).toBe(0);
  expect(value.shown).toEqual(original);expect(value.saved).toEqual(original);expect(value.isolated).toBe(true);
  expect(value.calls).toEqual([[sourceUrl,2]]);expect(value.constructors).toEqual([{count:7,version:'string'}]);expect(value.networkCalls).toBe(0);
  expect(value.status.status,value.status.error).toBe('done');expect(value.status.captureId).toBe('basic-result');expect(value.fresh.character).toEqual(original.character);
 }finally{
  const target=resolve(temporary);if(!target.startsWith(resolve(tmpdir())+sep)||!target.includes('card-pulls-basic-route-'))throw Error('Unexpected temporary directory');rmSync(target,{recursive:true,force:true});
 }
});
