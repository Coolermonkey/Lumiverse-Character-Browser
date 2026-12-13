import {expect,test} from 'bun:test';
import {createNativeClient} from '../src/native-client';

function deferred<T>(){let resolve!:(value:T)=>void,reject!:(reason:any)=>void;const promise=new Promise<T>((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
function api(start:any){let id=0;const secrets=new Map<string,string>();return {host:{capabilities:{'native-runners-v1':1}},permissions:{has:()=>true},uuid:{v4:()=>String(++id)},userStorage:{getJson:async()=>null},storage:{getJson:async()=>null},enclave:{get:async(key:string,user:string)=>secrets.get(user+':'+key)??null,put:async(key:string,value:string,user:string)=>{secrets.set(user+':'+key,value);}},nativeRunners:{start:async(options:any)=>{
 const handle=await start(options),call=handle.call;
 handle.call=async(message:any)=>message.type==='initialize'?{data:{credentialMigration:{version:1,sessionId:handle.sessionId,values:{chub:null,saucepan:null}}}}:message.type==='credentials-initialize'?{data:{ready:true}}:call(message);
 return handle;
 }}};}

test('late failures from a retired runner preserve the replacement and stop both owned handles',async()=>{
 const secondEntered=deferred<void>(),secondFailure=deferred<any>(),oldStopped=deferred<void>();let starts=0,oldBegins=0;
 const stopped:number[]=[];
 const client=createNativeClient(api(async()=>{
  const session=++starts;
  return {sessionId:String(session),stop:async()=>{stopped.push(session);if(session===1)oldStopped.resolve();},call:async(message:any)=>{
   if(message.type==='initialize'||message.type==='release')return {data:{}};
   if(session===1&&message.type==='begin'){
    if(++oldBegins===1)return {data:{pending:true}};
    secondEntered.resolve();return secondFailure.promise;
   }
   return {data:{data:{session}}};
  }};
 }),Date.now,async()=>{await secondEntered.promise;throw Error('Native runner exited');});
 try{
  const first=client.source('alice','/one').catch(error=>error);
  const second=client.source('alice','/two').catch(error=>error);
  await secondEntered.promise;await oldStopped.promise;
  // The old request is still outstanding when the new session becomes usable.
  expect(await client.source('alice','/recovered')).toEqual({session:2});
  secondFailure.reject(Error('Native runner exited'));
  expect((await first).code).toBe('CONNECTION_INTERRUPTED');
  expect((await second).code).toBe('CONNECTION_INTERRUPTED');
  expect(client.users()).toEqual(['alice']);
  expect(await client.source('alice','/next')).toEqual({session:2});
  expect(starts).toBe(2);expect(stopped).toEqual([1]);
 }finally{secondFailure.reject(Error('Test cleanup'));await client.dispose();}
 expect(stopped).toEqual([1,2]);
});

test('a busy background runner does not hide a second idle runner from eviction',async()=>{
 const active=new Set<string>(),checked:string[]=[],stopped:string[]=[];
 const client=createNativeClient(api(async({userId}:any)=>{
  if(active.size>=2)throw Error('Native runner session limit reached');
  active.add(userId);
  return {sessionId:userId,stop:async()=>{active.delete(userId);stopped.push(userId);},call:async(message:any)=>{
   if(message.type==='idle'){checked.push(userId);return {idle:userId!=='alice'};}
   if(message.type==='initialize'||message.type==='release')return {data:{}};
   return {data:{data:{userId}}};
  }};
 }));
 try{
  await client.source('alice','/health');await client.source('bob','/health');
  expect(await client.source('charlie','/health')).toEqual({userId:'charlie'});
  expect(checked).toEqual(['alice','bob']);expect(stopped).toEqual(['bob']);
  expect([...active]).toEqual(['alice','charlie']);
 }finally{await client.dispose();}
});

test('replacement startup waits until the retiring runner releases its profile',async()=>{
 const stopping=deferred<void>(),release=deferred<void>();let starts=0;
 const client=createNativeClient(api(async()=>{
  const session=++starts;
  return {sessionId:String(session),stop:async()=>{if(session===1){stopping.resolve();await release.promise;}},call:async(message:any)=>{
   if(message.type==='initialize'||message.type==='release')return {data:{}};
   if(session===1)throw Error('Native runner exited');
   return {data:{data:{session}}};
  }};
 }));
 try{
  const failed=client.source('alice','/failed').catch(error=>error);
  await stopping.promise;
  const replacement=client.source('alice','/recovered');
  await Bun.sleep(0);expect(starts).toBe(1);
  release.resolve();
  expect((await failed).code).toBe('CONNECTION_INTERRUPTED');
  expect(await replacement).toEqual({session:2});expect(starts).toBe(2);
 }finally{release.resolve();await client.dispose();}
});

test('runner pressure preserves background work when neither candidate is idle',async()=>{
 const active=new Set<string>(),stopped:string[]=[];
 const client=createNativeClient(api(async({userId}:any)=>{
  if(active.size>=2)throw Error('Native runner session limit reached');
  active.add(userId);
  return {sessionId:userId,stop:async()=>{active.delete(userId);stopped.push(userId);},call:async(message:any)=>
   message.type==='idle'?{idle:false}:{data:message.type==='begin'?{data:{userId}}:{}}};
 }));
 try{
  await client.source('alice','/health');await client.source('bob','/health');
  await expect(client.source('charlie','/health')).rejects.toThrow('session limit');
  expect(stopped).toEqual([]);expect([...active]).toEqual(['alice','bob']);
 }finally{await client.dispose();}
});
