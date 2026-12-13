import {expect,test} from 'bun:test';
import {createNativeCredentials} from '../src/native-credentials';
import {createCredentialHost} from '../../extension/src/credential-host';
import {createNativeClient} from '../../extension/src/native-client';
import {createNativeProtocol} from '../src/native-protocol';
import {credentialKey,decodeCredential} from '../../extension/src/credential-wire';
const token=(name:string)=>JSON.stringify({token:name});
const empty=()=>({chub:{revision:0,value:null},saucepan:{revision:0,value:null}});

test('native credentials stay unavailable until host verification, and writes wait for acknowledgement',async()=>{
 let removed=false;const credentials=createNativeCredentials('session',{chub:token('old'),saucepan:null},()=>{removed=true;});
 await expect(credentials.get('chub')).rejects.toThrow('not ready');
 credentials.activate({sessionId:'session',records:empty()});expect(removed).toBe(true);
 let finished=false;const write=credentials.put('chub',token('new')).then(()=>{finished=true;});
 await Promise.resolve();expect(finished).toBe(false);expect(await credentials.get('chub')).toBeNull();
 const request=credentials.writes()[0];
 expect(()=>credentials.acknowledge({...request,sessionId:'wrong',revision:1})).toThrow();
 credentials.acknowledge({...request,revision:1});await write;
 expect(await credentials.get('chub')).toBe(token('new'));expect(credentials.writes()).toEqual([]);
 expect(()=>credentials.acknowledge({...request,revision:1})).toThrow();credentials.stop();
});
test('migration cleanup failure can retry without activating native credentials',async()=>{
 let fail=true;const credentials=createNativeCredentials('session',{chub:token('old'),saucepan:null},()=>{if(fail)throw Error('cleanup failed');});
 expect(()=>credentials.activate({sessionId:'session',records:empty()})).toThrow('cleanup failed');
 expect(credentials.ready).toBe(false);fail=false;credentials.activate({sessionId:'session',records:empty()});expect(credentials.ready).toBe(true);credentials.stop();
});
test('failed, expired and stopped writes never become in-memory credentials',async()=>{
 const credentials=createNativeCredentials('session',{chub:null,saucepan:null},()=>{},5);
 credentials.activate({sessionId:'session',records:empty()});
 const write=credentials.put('chub',token('new')).catch(error=>error);const request=credentials.writes()[0];
 credentials.acknowledge({...request,error:'secret provider error'});expect((await write).message).toContain('could not save');
 await expect(credentials.get('chub')).rejects.toThrow('could not save');
 await expect(credentials.put('saucepan',token('new'))).rejects.toThrow('could not save');
 expect(credentials.writes()).toEqual([]);credentials.stop();
 const another=createNativeCredentials('next',{chub:null,saucepan:null},()=>{});another.activate({sessionId:'next',records:empty()});
 const pending=another.put('chub',token('new')).catch(error=>error);another.stop();expect((await pending).message).toContain('closed');
});

// Real protocol/client/credential adapters; only the Lumiverse host and source
// operations are fixtures. This exercises single-call serialization and async
// native jobs without any account or network access.
function integration(){
 const vault=new Map<string,string>(),legacy=new Map<string,{chub:string|null;saucepan:string|null}>(),cleaned:string[]=[],runners:any[]=[];
 let ids=0,permitted=true,putHook:(()=>Promise<void>)|undefined;
 const api={host:{capabilities:{'native-runners-v1':1}},permissions:{has:()=>permitted},uuid:{v4:()=>String(++ids)},userStorage:{getJson:async()=>null},storage:{getJson:async()=>null},
  enclave:{get:async(key:string,user:string)=>vault.get(user+':'+key)??null,put:async(key:string,value:string,user:string)=>{await putHook?.();vault.set(user+':'+key,value);}},
  nativeRunners:{start:async({userId}:any)=>{
   const sessionId='session-'+(++ids),snapshot={...(legacy.get(userId)??{chub:null,saucepan:null})};
   const credentials=createNativeCredentials(sessionId,snapshot,()=>{cleaned.push(userId);legacy.delete(userId);});
   const protocol=createNativeProtocol(async(path,body)=>{
    if(path==='/save'){await credentials.put(body.source,body.value);return {saved:true};}
    if(path==='/both'){await Promise.all([credentials.put('chub',token('chub-new')),credentials.put('saucepan',token('saucepan-new'))]);return {saved:true};}
    if(path==='/state')return {signedIn:!!await credentials.get('chub')};
    return {};
   },()=>!credentials.pending);
   const handle={sessionId,credentials,protocol,stop:async()=>{credentials.stop();protocol.stop();},call:async(message:any):Promise<any>=>{
    if(message.type==='initialize')return {data:{credentialMigration:credentials.migration()}};
    if(message.type==='credentials-initialize'){credentials.activate(message);return {data:{ready:true}};}
    const result=message.type==='credential-ack'?(credentials.acknowledge(message),{data:{}}):await protocol.call(message);
    const writes=credentials.writes();return writes.length?{...result,credentialWrites:writes}:result;
   }};runners.push(handle);return handle;
  }},
 };
 return {api,vault,legacy,cleaned,runners,revoke:()=>{permitted=false;},setPutHook:(hook:()=>Promise<void>)=>{putHook=hook;}};
}
test('native client migrates and saves two sites without deadlock or returning tokens to callers',async()=>{
 const f=integration();f.legacy.set('alice',{chub:token('legacy-token'),saucepan:null});
 const client=createNativeClient(f.api,Date.now,async()=>{await Bun.sleep(0);});
 try{
  expect(await client.source('alice','/state')).toEqual({signedIn:true});expect(f.cleaned).toEqual(['alice']);
  expect(await client.source('alice','/both')).toEqual({saved:true});
  expect(decodeCredential(f.vault.get('alice:'+credentialKey('chub'))!).value).toBe(token('chub-new'));
  expect(decodeCredential(f.vault.get('alice:'+credentialKey('saucepan'))!).value).toBe(token('saucepan-new'));
  expect(await client.source('bob','/state')).toEqual({signedIn:false});
  await client.source('alice','/save',{source:'chub',value:null});
  expect(await client.source('alice','/state')).toEqual({signedIn:false});
  expect(await client.source('bob','/state')).toEqual({signedIn:false});
 }finally{await client.dispose();}
});
test('enclave write failure is reported as failure with no token in the caller response',async()=>{
 const f=integration(),client=createNativeClient(f.api,Date.now,async()=>{await Bun.sleep(0);});
 try{await client.source('alice','/state');f.setPutHook(async()=>{throw Error('fixture-sensitive-value');});
  await expect(client.source('alice','/save',{source:'chub',value:token('private-token')})).rejects.toThrow('could not save');
  expect(decodeCredential(f.vault.get('alice:'+credentialKey('chub'))!).value).toBeNull();
 }finally{await client.dispose();}
});
test('disposal waits for an outstanding host write before completing',async()=>{
 const f=integration(),client=createNativeClient(f.api,Date.now,async()=>{await Bun.sleep(0);});
 await client.source('alice','/state');
 let release!:()=>void,entered!:()=>void;const started=new Promise<void>(resolve=>entered=resolve),gate=new Promise<void>(resolve=>release=resolve);
 f.setPutHook(async()=>{entered();await gate;});
 const write=client.source('alice','/save',{source:'chub',value:token('new')}).catch(error=>error);
 await started;let disposed=false;const closing=client.dispose().then(()=>{disposed=true;});
 await Bun.sleep(0);expect(disposed).toBe(false);release();await closing;expect(disposed).toBe(true);expect(await write).toBeInstanceOf(Error);
});
