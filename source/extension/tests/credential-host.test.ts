import {expect,test} from 'bun:test';
import {createCredentialHost} from '../src/credential-host';
import {credentialKey,encodeCredential,decodeCredential} from '../src/credential-wire';

const token=JSON.stringify({token:'fixture-token'});
const migration=(sessionId='session')=>({version:1,sessionId,values:{chub:token,saucepan:null}});
function store(){const values=new Map<string,string>(),calls:any[]=[];return {values,calls,get:async(key:string,user:string)=>{calls.push(['get',key,user]);return values.get(user+':'+key)??null;},put:async(key:string,value:string,user:string)=>{calls.push(['put',key,user]);values.set(user+':'+key,value);}};}
test('migration copies and verifies tokens per user and keeps a durable sign-out tombstone',async()=>{
 const vault=store(),host=createCredentialHost(vault,'alice','session',()=>true);
 expect((await host.initialize(migration())).chub).toEqual({revision:0,value:token});
 expect(vault.calls.slice(0,3).map(c=>c[0])).toEqual(['get','put','get']);
 const ack=await host.write({sessionId:'session',id:1,source:'chub',revision:0,value:null});
 expect(ack).toMatchObject({revision:1});
 const fresh=createCredentialHost(vault,'alice','replacement',()=>true);
 expect((await fresh.initialize(migration('replacement'))).chub).toEqual({revision:1,value:null});
 const bob=createCredentialHost(vault,'bob','bob-session',()=>true);
 expect((await bob.initialize(migration('bob-session'))).chub.value).toBe(token);
 expect(decodeCredential(vault.values.get('alice:'+credentialKey('chub'))!).value).toBeNull();
});
test('migration refuses to activate when the enclave cannot read its write back',async()=>{
 let writes=0;const host=createCredentialHost({get:async()=>null,put:async()=>{writes++;}},'alice','session',()=>true);
 await expect(host.initialize(migration())).rejects.toThrow('could not save');expect(writes).toBe(1);
});
test('interrupted migration resumes without replacing host credentials with stale local values',async()=>{
 const vault=store(),put=vault.put;let fail=true;
 vault.put=async(key,value,user)=>{if(fail&&key===credentialKey('saucepan'))throw Error('disk failure');await put(key,value,user);};
 await expect(createCredentialHost(vault,'alice','session',()=>true).initialize(migration())).rejects.toThrow('could not save');
 fail=false;const next=migration('next');next.values.chub=JSON.stringify({token:'stale'});
 expect((await createCredentialHost(vault,'alice','next',()=>true).initialize(next)).chub.value).toBe(token);
});
test('foreign session, extra authority, replayed writes and stale revisions cause no vault access',async()=>{
 const vault=store(),host=createCredentialHost(vault,'alice','session',()=>true);await host.initialize(migration());
 const request={sessionId:'session',id:1,source:'chub',revision:0,value:null};
 for(const change of [{sessionId:'foreign'},{userId:'bob'},{key:'other-secret'},{source:'datacat'},{revision:4},{value:'not-json'}]){
  const before=vault.calls.length;await expect(host.write({...request,...change} as any)).rejects.toThrow();expect(vault.calls.length).toBe(before);
 }
 await host.write(request as any);const before=vault.calls.length;
 await expect(host.write(request as any)).rejects.toThrow();expect(vault.calls.length).toBe(before);
});
test('failed persistence is redacted and blocks subsequent writes for that source',async()=>{
 const vault=store(),host=createCredentialHost(vault,'alice','session',()=>true);await host.initialize(migration());
 vault.put=async()=>{throw Error('sensitive-token-from-provider');};
 const request={sessionId:'session',id:1,source:'chub' as const,revision:0,value:null};
 const ack=await host.write(request);expect(ack.error).toContain('could not save');expect(JSON.stringify(ack)).not.toContain('sensitive-token');
 await expect(host.write({...request,id:2})).rejects.toThrow();
});
test('closed or permission-revoked credential sessions perform no vault operations',async()=>{
 const vault=store();let permitted=true;const host=createCredentialHost(vault,'alice','session',()=>permitted);await host.initialize(migration());
 permitted=false;const before=vault.calls.length;
 await expect(host.write({sessionId:'session',id:1,source:'chub',revision:0,value:null})).rejects.toThrow('closed');
 expect(vault.calls.length).toBe(before);host.stop();
});
test('enclave records safely encode non-ASCII metadata and reject corrupt/oversized credentials',()=>{
 const record={revision:2,value:JSON.stringify({token:'fixture',name:'É 🐈'})};
 const encoded=encodeCredential(record);expect(/[^\x20-\x7e]/.test(encoded)).toBe(false);expect(decodeCredential(encoded)).toEqual(record);
 for(const bad of ['null','{}','{"version":2,"value":null,"revision":0}','{"version":1,"value":null,"revision":-1}'])expect(()=>decodeCredential(bad)).toThrow();
 expect(()=>encodeCredential({revision:0,value:JSON.stringify({token:'x'.repeat(9000)})})).toThrow();
});
