import {test,expect} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';

test('native preview routes reuse each site, isolate users and rating filters, and refresh after retry and sign out',()=>{
 const temporary=mkdtempSync(join(tmpdir(),'card-pulls-preview-cache-'));
 const file=(name:string)=>pathToFileURL(resolve(import.meta.dir,'../../helper/src/services/card-pulls/'+name+'.ts')).href;
 const code=`
  import {mock} from 'bun:test';
  const id='11111111-1111-1111-1111-111111111111',url='https://janitorai.com/characters/'+id,calls=[],checks=[];
  globalThis.fetch=async()=>{throw Error('Network forbidden');};
  const info=(source,fresh)=>{calls.push({source,fresh});return {name:source,url,serial:calls.length,tags:[],greetings:[]};};
  mock.module(${JSON.stringify(file('basic-engine'))},()=>({NativeExtractor:class{
    async info(){return info('janitor');}async closeBrowse(){}
  },janitorUrl:input=>({url:input,id})}));
  mock.module(${JSON.stringify(file('chub'))},()=>({chubPath:value=>value,chubRequest:()=>{},createChubSource:()=>({info:async()=>info('chub'),clearFollowingCache(){}})}));
  mock.module(${JSON.stringify(file('saucepan'))},()=>({saucepanRequest:()=>{},createSaucepanSource:()=>({info:async()=>info('saucepan'),clearGalleryCache(){}})}));
  mock.module(${JSON.stringify(file('datacat-api-source'))},()=>({createDatacatApiSource:()=>({info:async(_id,_nsfw,fresh)=>info('datacat',fresh)})}));
  const {nativeSource,interruptCardPulls}=await import(${JSON.stringify(file('service'))});
  const {writeJson}=await import(${JSON.stringify(file('store'))});
  async function read(user,source,refresh=false){
    let job=await nativeSource(user,'/jobs',{operation:source+'-info',transient:true,url,path:source==='chub'?'maker/card':id,refresh});
    for(let i=0;i<100&&job.status==='running';i++){await new Promise(r=>setTimeout(r,2));job=await nativeSource(user,'/jobs/'+job.id);}
    if(job.status!=='done')throw Error(job.error||job.status);
    return job.info;
  }
  for(const source of ['janitor','chub','saucepan','datacat']){
    writeJson('one','browser-filters.json',{includeNsfw:false});
    const first=await read('one',source),repeated=await read('one',source),fresh=await read('one',source,true),otherUser=await read('two',source);
    writeJson('one','browser-filters.json',{includeNsfw:true});const otherMode=await read('one',source);
    await nativeSource('one','/sign-out',{source});const signedOut=await read('one',source);
    checks.push({source,first:first.serial,repeated:repeated.serial,fresh:fresh.serial,otherUser:otherUser.serial,otherMode:otherMode.serial,signedOut:signedOut.serial});
  }
  interruptCardPulls();process.stdout.write(JSON.stringify({calls,checks}));
 `;
 try{
  const result=spawnSync(process.execPath,['--eval',code],{encoding:'utf8',env:{...process.env,CARD_PULLS_DATA_DIR:temporary},timeout:15000,maxBuffer:1024*1024});
  expect(result.error).toBeUndefined();expect(result.status,result.stderr).toBe(0);
  const observed=JSON.parse(result.stdout);expect(observed.checks).toHaveLength(4);
  for(const row of observed.checks){expect(row.repeated).toBe(row.first);expect(new Set([row.first,row.fresh,row.otherUser,row.otherMode,row.signedOut]).size).toBe(5);}
  expect(observed.calls).toHaveLength(20);
  expect(observed.calls.filter((row:any)=>row.source==='datacat').every((row:any)=>row.fresh===true)).toBe(true);
 }finally{
  const absolute=resolve(temporary);if(!absolute.startsWith(resolve(tmpdir())+sep)||!absolute.includes('card-pulls-preview-cache-'))throw Error('Unexpected test directory');
  rmSync(absolute,{recursive:true,force:true});
 }
});
