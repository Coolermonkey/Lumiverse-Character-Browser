import {test,expect} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';

test('Janitor background badges cache, isolate accounts and remain available from cache during a preview',()=>{
 const temporary=mkdtempSync(join(tmpdir(),'card-pulls-media-check-'));
 const file=(name:string)=>pathToFileURL(resolve(import.meta.dir,'../../helper/src/services/card-pulls/'+name+'.ts')).href;
 const code=`
  import {mock} from 'bun:test';
  let checks=0,finish;const id='11111111-1111-1111-1111-111111111111';
  globalThis.fetch=async()=>{throw Error('Network forbidden');};
  mock.module(${JSON.stringify(file('basic-engine'))},()=>({NativeExtractor:class{
    async browse(input){return {...input,cards:[],hasMore:false};}
    async mediaBadge(){checks++;return 2;}
    async info(){await new Promise(r=>finish=r);return {name:'Fixture'};}
    async closeBrowse(){}
  },janitorUrl:input=>({id,url:input})}));
  const {nativeSource,interruptCardPulls}=await import(${JSON.stringify(file('service'))});
  const before=await nativeSource('owner','/janitor-media-badge',{id});
  const list=await nativeSource('owner','/jobs',{operation:'browse',transient:true,inlineCatalog:true});
  const first=await nativeSource('owner','/janitor-media-badge',{id});
  const repeat=await nativeSource('owner','/janitor-media-badge',{id});
  const other=await nativeSource('other','/janitor-media-badge',{id});
  const job=await nativeSource('owner','/jobs',{operation:'janitor-info',transient:true,url:'https://janitorai.com/characters/'+id});
  const busy=await nativeSource('owner','/janitor-media-badge',{id});
  for(let i=0;i<30&&!finish;i++)await new Promise(r=>setTimeout(r,1));finish();
  for(let i=0;i<30&&(await nativeSource('owner','/jobs/'+job.id)).status==='running';i++)await new Promise(r=>setTimeout(r,1));
  let invalid=false;try{await nativeSource('owner','/janitor-media-badge',{id:'bad'});}catch{invalid=true;}
  interruptCardPulls();console.log(JSON.stringify({before,list:list.status,first,repeat,other,busy,checks,invalid}));
 `;
 try{
  const result=spawnSync(process.execPath,['--eval',code],{encoding:'utf8',env:{...process.env,CARD_PULLS_DATA_DIR:temporary},timeout:15000});
  expect(result.status,result.stderr).toBe(0);const value=JSON.parse(result.stdout);
  expect(value).toMatchObject({before:{media:null,deferred:true},list:'done',first:{media:2},repeat:{media:2},other:{media:null,deferred:true},busy:{media:2},checks:1,invalid:true});
 }finally{
  const absolute=resolve(temporary);if(!absolute.startsWith(resolve(tmpdir())+sep)||!absolute.includes('card-pulls-media-check-'))throw Error('Unexpected test directory');rmSync(absolute,{recursive:true,force:true});
 }
});
