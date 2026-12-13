import {test,expect} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';

test('native automatic greetings reuse results and receipts, isolate accounts, and cancel their owned work',()=>{
 const temporary=mkdtempSync(join(tmpdir(),'card-pulls-auto-greetings-'));
 const file=(name:string)=>pathToFileURL(resolve(import.meta.dir,'../../helper/src/services/card-pulls/'+name+'.ts')).href;
 const code=`
  import {mock} from 'bun:test';
  import {currentReadWork} from ${JSON.stringify(file('read-work'))};
  const id='11111111-1111-1111-1111-111111111111',url='https://janitorai.com/characters/'+id;
  const ids=['22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333','44444444-4444-4444-8444-444444444444'];
  const calls=[];let behavior='fail',started=false;
  globalThis.fetch=async()=>{throw Error('Network forbidden');};
  mock.module(${JSON.stringify(file('basic-engine'))},()=>({NativeExtractor:class{
    async closeBrowse(){}
    async chatGreetings(url,requestId){
      calls.push(requestId);started=true;
      if(behavior==='fail')throw Error('Creation uncertain');
      if(behavior==='wait')await new Promise((resolve,reject)=>currentReadWork().signal.addEventListener('abort',()=>reject(Error('Canceled owned greeting')),{once:true}));
      return {greetingItems:[{title:'First',html:'Hello',locked:false}],greetingCount:behavior==='partial'?2:1};
    }
  },janitorUrl:input=>({url:input,id})}));
  const {nativeSource,interruptCardPulls}=await import(${JSON.stringify(file('service'))});
  const read=(user,requestId,readKey='read')=>nativeSource(user,'/janitor-chat-greetings',{url,requestId,readKey,_client:'client'});
  const check=(condition,label)=>{if(!condition)throw Error(label);};
  await read('one',ids[0]).then(()=>{throw Error('Expected failure');},error=>check(error.message==='Creation uncertain','original failure'));
  behavior='partial';await read('one',ids[1]);
  behavior='ok';await read('one',ids[2]);
  check(calls.length===3&&calls.every(id=>id===ids[0]),'partial/failed retries must keep original receipt');
  await read('one',ids[1]);check(calls.length===3,'completed greetings cached');
  await read('two',ids[1]);check(calls.length===4&&calls[3]===ids[1],'separate user cache and receipt');
  await nativeSource('one','/sign-out',{source:'janitor'});
  await read('one',ids[2]);check(calls.length===5&&calls[4]===ids[2],'account change invalidation');
  await nativeSource('one','/sign-out',{source:'janitor'});
  behavior='wait';started=false;
  const waiting=read('one',ids[0],'waiting');
  const outcome=waiting.then(()=> 'unexpected',error=>error.message);
  for(let n=0;n<100&&!started;n++)await new Promise(resolve=>setTimeout(resolve,1));
  check(started,'started owned work');
  await read('three',ids[1],'other').then(()=>{throw Error('Unexpected parallel chat');},error=>check(error.code==='GREETINGS_BUSY','preflight contention code'));
  await nativeSource('one','/cancel-read',{readKey:'waiting',_client:'client'});
  check(await outcome==='Canceled owned greeting','cancel reached native context');
  behavior='ok';await read('one',ids[2],'retry');check(calls.at(-1)===ids[0],'reopen after cancellation reuses receipt');
  interruptCardPulls();console.log(JSON.stringify({calls: calls.length,passed:true}));
 `;
 try{
  const result=spawnSync(process.execPath,['--eval',code],{encoding:'utf8',env:{...process.env,CARD_PULLS_DATA_DIR:temporary},timeout:15000,maxBuffer:1024*1024});
  expect(result.error).toBeUndefined();expect(result.status,result.stderr).toBe(0);
  expect(JSON.parse(result.stdout)).toEqual({calls:7,passed:true});
 }finally{
  const absolute=resolve(temporary);if(!absolute.startsWith(resolve(tmpdir())+sep)||!absolute.includes('card-pulls-auto-greetings-'))throw Error('Unexpected test directory');
  rmSync(absolute,{recursive:true,force:true});
 }
});
