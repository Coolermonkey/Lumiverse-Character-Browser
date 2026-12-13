import {test,expect} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';

test('real metadata route isolates users, rejects unsafe batches, and invalidates on refresh and sign out',()=>{
 const temporary=mkdtempSync(join(tmpdir(),'card-pulls-lorebook-route-'));
 const file=(name:string)=>pathToFileURL(resolve(import.meta.dir,'../../helper/src/services/card-pulls/'+name+'.ts')).href;
 const code=`
  import {mock} from 'bun:test';
  const a='11111111-1111-1111-1111-111111111111',b='22222222-2222-2222-2222-222222222222',calls=[];let networkCalls=0;
  globalThis.fetch=async()=>{networkCalls++;throw Error('Network forbidden');};
  mock.module(${JSON.stringify(file('basic-engine'))},()=>({NativeExtractor:class{
   constructor(directory){this.directory=directory;}
   async lorebooks(ids){calls.push({directory:this.directory,ids});return ids.map(id=>({id,hasLorebook:id===a?true:null}));}
   async browse(){return {cards:[],page:1,total:0,hasMore:false};}async closeBrowse(){}
  },janitorUrl:input=>({url:input,id:a})}));
  const {nativeSource,interruptCardPulls}=await import(${JSON.stringify(file('service'))});
  const read=(user,ids=[a])=>nativeSource(user,'/catalog-lorebooks',{source:'janitor',ids});
  const errors=[];for(const body of [{source:'janitor',ids:[a,b,a]},{source:'janitor',ids:[a,'../bad']},{source:'unknown',ids:[a]}]){
   try{await nativeSource('one','/catalog-lorebooks',body);errors.push('accepted');}catch(error){errors.push(error.message);}
  }
  const initial=await read('one');await read('one');const afterCache=calls.length;
  await read('two');const afterOtherUser=calls.length;
  const partial=await read('one',[a,b]);const partialAgain=await read('one',[a,b]);
  const afterUnknown=calls.length;
  const job=await nativeSource('one','/jobs',{operation:'browse',refresh:true,transient:true});
  let status=job;for(let i=0;i<100&&status.status==='running';i++){await new Promise(resolve=>setTimeout(resolve,2));status=await nativeSource('one','/jobs/'+job.id);}
  await read('one');const afterRefresh=calls.length;
  await nativeSource('one','/sign-out',{source:'janitor'});await read('one');const afterSignOut=calls.length;
  interruptCardPulls();process.stdout.write(JSON.stringify({errors,initial,partial,partialAgain,afterCache,afterOtherUser,afterUnknown,afterRefresh,afterSignOut,calls,networkCalls,status}));
 `;
 try{
  const result=spawnSync(process.execPath,['--eval',code],{encoding:'utf8',env:{...process.env,CARD_PULLS_DATA_DIR:temporary},timeout:15000,maxBuffer:1024*1024});
  expect(result.error).toBeUndefined();expect(result.status,result.stderr).toBe(0);const observed=JSON.parse(result.stdout);
  expect(observed.errors).toHaveLength(3);expect(observed.errors).not.toContain('accepted');expect(observed.networkCalls).toBe(0);
  expect(observed.initial.cards[0].hasLorebook).toBe(true);expect(observed.afterCache).toBe(1);expect(observed.afterOtherUser).toBe(2);
  expect(observed.partial.cards.map((row:any)=>row.hasLorebook)).toEqual([true,null]);expect(observed.partialAgain).toEqual(observed.partial);
  expect(observed.afterUnknown).toBe(4);expect(observed.afterRefresh).toBe(5);expect(observed.afterSignOut).toBe(6);expect(observed.status.status,observed.status.error).toBe('done');
  expect(observed.calls[0].directory).not.toBe(observed.calls[1].directory);
 }finally{
  const absolute=resolve(temporary),base=resolve(tmpdir())+sep;if(!absolute.startsWith(base)||!absolute.includes('card-pulls-lorebook-route-'))throw Error('Unexpected temporary test directory');
  rmSync(absolute,{recursive:true,force:true});
 }
});
