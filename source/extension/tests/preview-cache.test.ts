import {test,expect} from 'bun:test';
import {createPreviewCache} from '../shared/preview-cache';
const scope={user:'one',source:'chub',id:'maker/card',includeNsfw:false};
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(r=>resolve=r);return {promise,resolve};}

test('preview details share an in-flight read but return independent values; TTL expires from completion',async()=>{
 let time=0,calls=0;const cache=createPreviewCache(()=>time),gate=deferred<any>();
 const load=()=>{calls++;return gate.promise;};
 const a=cache.read(scope,load),b=cache.read(scope,load);await Promise.resolve();expect(calls).toBe(1);
 time=10000;gate.resolve({tags:['original']});const first=await a;first.tags.push('changed');
 expect((await b).tags).toEqual(['original']);expect((await cache.read(scope,load)).tags).toEqual(['original']);
 time=69999;await cache.read(scope,load);expect(calls).toBe(1);
 time=70000;await cache.read(scope,load);expect(calls).toBe(2);
});
test('preview keys isolate account, site, card and content mode',async()=>{
 const cache=createPreviewCache();let calls=0;const load=async()=>({serial:++calls});
 for(const item of [scope,{...scope,user:'two'},{...scope,source:'saucepan'},{...scope,id:'other'},{...scope,includeNsfw:true}])await cache.read(item,load);
 expect(calls).toBe(5);expect((await cache.read(scope,load)).serial).toBe(1);
 cache.clear('one','chub');await cache.read({...scope,user:'two'},load);await cache.read({...scope,source:'saucepan'},load);expect(calls).toBe(5);
 await cache.read(scope,load);expect(calls).toBe(6);
});
test('retry replaces a pending result and an older completion cannot overwrite the fresh result',async()=>{
 const cache=createPreviewCache(),gate=deferred<any>();
 const old=cache.read(scope,()=>gate.promise);
 expect(await cache.read(scope,async()=>({name:'new'}),true)).toEqual({name:'new'});
 gate.resolve({name:'old'});await old;
 expect(await cache.read(scope,async()=>{throw Error('unexpected');})).toEqual({name:'new'});
});
test('account invalidation prevents a pending read from repopulating the cache',async()=>{
 const cache=createPreviewCache(),gate=deferred<any>();const old=cache.read(scope,()=>gate.promise);
 cache.clear('one','chub');gate.resolve({name:'old account'});await old;
 expect(await cache.read(scope,async()=>({name:'current account'}))).toEqual({name:'current account'});
});
test('failed reads are not cached and a failed explicit retry drops previous details',async()=>{
 const cache=createPreviewCache();await cache.read(scope,async()=>({name:'old'}));
 await expect(cache.read(scope,async()=>{throw Error('403');},true)).rejects.toThrow('403');
 expect(await cache.read(scope,async()=>({name:'new'}))).toEqual({name:'new'});
});
test('preview cache bounds entry count and bytes with LRU eviction; oversized values are not retained',async()=>{
 let calls=0;const cache=createPreviewCache(Date.now,{entries:2,bytes:80,ttl:60000});const load=async()=>({v:++calls});
 const b={...scope,id:'b'},c={...scope,id:'c'};
 await cache.read(scope,load);await cache.read(b,load);await cache.read(scope,load);await cache.read(c,load);
 expect(calls).toBe(3);await cache.read(b,load);expect(calls).toBe(4);
 const huge=async()=>{calls++;return {v:'x'.repeat(100)};};
 await cache.read(c,huge,true);await cache.read(c,huge);expect(calls).toBe(6);
 const bounded=createPreviewCache(Date.now,{entries:10,bytes:40,ttl:60000});
 await bounded.read(scope,async()=>({v:'12345'}));await bounded.read(b,async()=>({v:'67890'}));
 let reloaded=false;await bounded.read(scope,async()=>{reloaded=true;return {};});expect(reloaded).toBe(true);
});
