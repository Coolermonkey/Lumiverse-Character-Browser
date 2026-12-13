import {test,expect} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
test('Janitor heart routing protects session ownership, excludes account changes and invalidates preview details after writes',()=>{
 const temporary=mkdtempSync(join(tmpdir(),'card-pulls-janitor-favorite-'));
 const file=(name:string)=>pathToFileURL(resolve(import.meta.dir,'../../helper/src/services/card-pulls/'+name+'.ts')).href;
 const code=`
 import {mock} from 'bun:test';
 const id='11111111-1111-1111-1111-111111111111',url='https://janitorai.com/characters/'+id,calls=[],errors=[];
 let release,enter,details=0;const gate=new Promise(r=>release=r),entered=new Promise(r=>enter=r);
 globalThis.fetch=async()=>{throw Error('Unexpected network');};
 mock.module(${JSON.stringify(file('basic-engine'))},()=>({NativeExtractor:class{
   async favorite(id,liked){calls.push({id,liked});if(calls.length===1){enter();await gate;}return {available:true,liked:liked??true,count:2};}
   async mediaBadge(){badgeEntered();await badgeGate;return 2;}
   async info(){details++;return {name:'Fixture',url,tags:[],greetings:[]};}async closeBrowse(){}
 },janitorUrl:input=>({url:input,id})}));
 const {nativeSource,interruptCardPulls}=await import(${JSON.stringify(file('service'))});
 async function info(user='one'){
  let job=await nativeSource(user,'/jobs',{operation:'janitor-info',url,transient:true});
  for(let i=0;i<100&&job.status==='running';i++){await new Promise(r=>setTimeout(r,2));job=await nativeSource(user,'/jobs/'+job.id);}
  if(job.status!=='done')throw Error(job.error||job.status);return job;
 }
 await info();await info();const before=details;
 const pending=nativeSource('one','/card-favorite',{source:'janitor',id,liked:true});await entered;
 await info(); // A preview read may finish, but must not release the heart's owner.
 for(const action of [()=>nativeSource('one','/sign-out',{source:'janitor'}),()=>nativeSource('one','/jobs',{operation:'janitor-login'}),()=>nativeSource('one','/jobs',{operation:'accounts-check'}),()=>nativeSource('two','/card-favorite',{source:'janitor',id}),()=>info('two')]){
  try{await action();errors.push('accepted');}catch(error){errors.push(error.message);}
 }
 release();await pending;await info();const after=details;
 await nativeSource('one','/card-favorite',{source:'janitor',id});await info();const afterRead=details;
 let releaseBadge,badgeEntered;
 const badgeGate=new Promise(r=>releaseBadge=r),badgeStarted=new Promise(r=>badgeEntered=r);
 const badge=nativeSource('one','/janitor-media-badge',{id});
 await badgeStarted;
 const read=key=>nativeSource('one','/card-favorite',{source:'janitor',id,_client:'preview',readKey:key})
   .catch(e=>({error:e.message,code:e.code}));
 const closed=read('closed'),visible=read('visible');
 await nativeSource('one','/cancel-read',{_client:'preview',readKey:'closed'});
 await info(); // The description remains usable while the badge owns the account slot.
 const during=calls.length;
 const write=await nativeSource('one','/card-favorite',{source:'janitor',id,liked:true}).then(()=>true,()=>false);
 releaseBadge();await badge;
 const overlap={closed:await closed,visible:await visible,during,write};
 await nativeSource('two','/card-favorite',{source:'janitor',id,liked:false});
 interruptCardPulls();process.stdout.write(JSON.stringify({calls,errors,before,after,afterRead,overlap}));
 `;
 try{
  const result=spawnSync(process.execPath,['--eval',code],{encoding:'utf8',env:{...process.env,CARD_PULLS_DATA_DIR:temporary},timeout:15000,maxBuffer:1024*1024});
  expect(result.error).toBeUndefined();expect(result.status,result.stderr).toBe(0);
  const value=JSON.parse(result.stdout);expect(value.before).toBe(1);expect(value.after).toBe(2);expect(value.afterRead).toBe(2);
  expect(value.errors).toHaveLength(5);expect(value.errors).not.toContain('accepted');
  expect(value.overlap.visible).toMatchObject({available:true,liked:true});
  expect(value.overlap.closed.code).toBe('READ_CANCELED');
  expect(value.overlap.during).toBe(2);expect(value.overlap.write).toBe(false);
  expect(value.calls.map((c:any)=>c.liked)).toEqual([true,undefined,undefined,false]);
 }finally{
  const absolute=resolve(temporary);if(!absolute.startsWith(resolve(tmpdir())+sep)||!absolute.includes('card-pulls-janitor-favorite-'))throw Error('Unexpected fixture path');
  rmSync(absolute,{recursive:true,force:true});
 }
});
