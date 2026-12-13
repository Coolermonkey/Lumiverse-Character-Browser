import {test,expect} from 'bun:test';
import {createChubSource} from '../src/services/card-pulls/chub';
import {createDetailCache} from '../src/services/card-pulls/detail-cache';
import {SourceAccess} from '../src/services/card-pulls/source-access';
import {context} from '../src/services/card-pulls/download-context';

function deferred<T>(){let resolve!:(value:T)=>void,reject!:(error:unknown)=>void;const promise=new Promise<T>((ok,no)=>{resolve=ok;reject=no;});return {promise,resolve,reject};}
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const card=(ids:number[]=[])=>({node:{id:1,fullPath:'maker/card',name:'Card',definition:{name:'Card',personality:'Definition'},related_lorebooks:ids},nodes:Object.fromEntries(ids.map(id=>[id,{name:'Book '+id,fullPath:'maker/book-'+id}]))});
const book=(id:number)=>({node:{id,fullPath:'maker/book-'+id,definition:{name:'Book '+id,entries:[{content:'Lore '+id,keys:['key']}]}}});

test('Chub extraction rejects another character and omits wrong or unidentified linked books',async()=>{
  const wrong=createChubSource({avatar:async()=>null,json:async()=>({node:{...card().node,fullPath:'another/card'}})});
  await expect(wrong.extract('maker/card')).rejects.toThrow('different character');
  for(const response of [{node:{...book(7).node,id:8}},{node:{...book(7).node,fullPath:'another/book'}},{node:{definition:book(7).node.definition}}]){
    const source=createChubSource({avatar:async()=>null,json:async url=>url.includes('/characters/')?card([7]):response});
    const result=await source.extract('maker/card');expect(result.books).toEqual([]);
    expect(result.notices).toEqual(['A linked lorebook could not be retrieved (reference 7).']);
  }
});

test('Chub linked books overlap at most three reads and preserve attachment order and partial failures',async()=>{
  const waiting=new Map<number,ReturnType<typeof deferred<any>>>(),started:number[]=[];let active=0,peak=0;
  const source=createChubSource({avatar:async()=>null,json:async url=>{
    if(url.includes('/characters/'))return card([1,2,3,4,5]);
    const id=Number(/book-(\d+)/.exec(url)![1]),gate=deferred<any>();waiting.set(id,gate);started.push(id);peak=Math.max(peak,++active);
    try{return await gate.promise;}finally{active--;}
  }});
  const result=source.extract('maker/card');await tick();expect(started).toEqual([1,2,3]);
  waiting.get(3)!.resolve(book(3));await tick();expect(started).toEqual([1,2,3,4]);
  waiting.get(2)!.reject(Error('Missing optional book'));await tick();expect(started).toEqual([1,2,3,4,5]);
  for(const id of [5,4,1])waiting.get(id)!.resolve(book(id));
  const capture=await result;expect(peak).toBe(3);expect(active).toBe(0);
  expect(capture.books.map(row=>row.id)).toEqual(['linked-1','linked-3','linked-4','linked-5']);
  expect(capture.notices).toEqual(['A linked lorebook could not be retrieved (reference 2).']);
});

for(const reason of ['cancel','rate-limit'] as const)test('Chub '+reason+' stops new lorebook reads and drains pending work',async()=>{
  let canceled=false,started=0,settled=false,avatarReads=0;const gates=Array.from({length:3},()=>deferred<any>());
  const source=createChubSource({avatar:async()=>{avatarReads++;return null;},json:async url=>{
    if(url.includes('/characters/'))return {...card([1,2,3,4,5]),node:{...card([1,2,3,4,5]).node,max_res_url:'https://chub.ai/avatar.png'}};
    return gates[started++].promise;
  }});
  const result=context.run({source:'chub',canceled:()=>canceled,active:true,pending:[]},()=>source.extract('maker/card'));
  void result.then(()=>{settled=true;},()=>{settled=true;});await tick();expect(started).toBe(3);
  if(reason==='cancel'){canceled=true;gates[0].resolve(book(1));}else gates[0].reject(Object.assign(Error('Rate limited'),{status:429}));
  await tick();expect(started).toBe(3);expect(settled).toBe(false);
  gates[1].resolve(book(2));gates[2].resolve(book(3));
  await expect(result).rejects.toThrow(reason==='cancel'?'canceled':'Rate limited');expect(started).toBe(3);expect(avatarReads).toBe(0);
});

test('fresh metadata invalidates older pending writes without disturbing their replacements',async()=>{
  const old=deferred<string>(),replacement=deferred<string>();let calls=0;
  const read=createDetailCache(async()=>++calls===1?old.promise:calls===2?'fresh':replacement.promise);
  const first=read('card');await tick();expect(await read('card',true)).toBe('fresh');
  const second=read('card');await tick();expect(calls).toBe(3);
  old.resolve('old');expect(await first).toBe('old');
  const duplicate=read('card');expect(duplicate).toBe(second);replacement.resolve('current');
  expect(await second).toBe('current');expect(await read('card')).toBe('current');expect(calls).toBe(3);
});

test('a failed fresh metadata read cannot allow an older pending result back into the cache',async()=>{
  const old=deferred<string>();let calls=0;
  const read=createDetailCache(async()=>{calls++;if(calls===1)return old.promise;if(calls===2)throw Error('fresh failed');return 'current';});
  const first=read('card');await tick();await expect(read('card',true)).rejects.toThrow('fresh failed');
  old.resolve('old');await first;expect(await read('card')).toBe('current');expect(calls).toBe(3);
});

test('Chub discards old-account character results, even when the same token is linked again',async()=>{
  for(const nextToken of ['new-fixture','old-fixture']){
    let saved=JSON.stringify({token:'old-fixture'});const response=deferred<Response>(),started=deferred<void>();
    const access=new SourceAccess('',{get:async()=>saved,put:async(_k,v)=>{saved=v;},fetch:async(url)=>{
      if(url.includes('/api/account?'))return Response.json({username:'Linked account'});
      started.resolve();return response.promise;
    }});
    try{
      const pending=access.chubJson('https://api.chub.ai/api/characters/maker/card?full=true');await started.promise;
      await access.linkChub(nextToken);response.resolve(Response.json({node:{name:'Old response'}}));
      await expect(pending).rejects.toThrow('account changed');
    }finally{await access.close();}
  }
});

test('a stale profile check cannot overwrite a newly linked Chub status',async()=>{
  let saved=JSON.stringify({token:'old-fixture'});const response=deferred<Response>(),started=deferred<void>(),states:string[]=[];
  const access=new SourceAccess('',{get:async()=>saved,put:async(_k,v)=>{saved=v;},accountChanged:s=>states.push(s.state),fetch:async(_url,options)=>{
    if(options.headers.samwise==='new-fixture')return Response.json({username:'New account'});
    started.resolve();return response.promise;
  }});
  try{
    const check=access.account('chub');await started.promise;await access.linkChub('new-fixture');
    response.resolve(new Response('',{status:401}));await expect(check).rejects.toThrow('account changed');
    expect(states).toEqual(['signed_in']);
  }finally{await access.close();}
});

test('Saucepan discards a successful response when its account changes during the read',async()=>{
  let saved=JSON.stringify({token:'old-fixture'});const response=deferred<Response>(),started=deferred<void>();
  const access=new SourceAccess('',{get:async()=>saved,put:async()=>{},fetch:async()=>{started.resolve();return response.promise;}});
  try{
    const pending=access.json('saucepan','/api/v1/search','POST',{});await started.promise;
    saved=JSON.stringify({token:'new-fixture'});access.invalidateAccount('saucepan');response.resolve(Response.json({companions:[]}));
    await expect(pending).rejects.toThrow('account changed');
  }finally{await access.close();}
});
