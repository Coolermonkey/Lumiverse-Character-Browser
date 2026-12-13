import {expect,test,spyOn} from 'bun:test';
import {catalogLorebookRequest,createCatalogLorebookCache} from '../shared/catalog-lorebooks';
import {NativeExtractor} from '../shared/basic-engine';
import {canceledRead,currentReadWork,runReadWork} from '../shared/read-work';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const a='11111111-1111-1111-1111-111111111111',b='22222222-2222-2222-2222-222222222222',c='33333333-3333-3333-3333-333333333333';

test('last canceled catalog caller stops its batch without overwriting a replacement',async()=>{
 const caller=new AbortController(),old=Promise.withResolvers<void>();
 let signal:AbortSignal|undefined,calls=0;
 const cache=createCatalogLorebookCache(async()=>{
   if(++calls===1){signal=currentReadWork().signal;await old.promise;return [{id:a,hasLorebook:false}];}
   return [{id:a,hasLorebook:true}];
 });
 const read=()=>cache.read('one',{source:'janitor',ids:[a]});
 const pending=runReadWork({priority:'background',signal:caller.signal,yieldable:true},read);
 await Promise.resolve();caller.abort(canceledRead());
 await expect(pending).rejects.toThrow('canceled');expect(signal?.aborted).toBe(true);
 try{expect((await read()).cards[0].hasLorebook).toBe(true);}finally{old.resolve();}
 await new Promise(resolve=>setTimeout(resolve,1));
 expect((await read()).cards[0].hasLorebook).toBe(true);expect(calls).toBe(2);
});

test('metadata batches validate every source identifier before any lookup',()=>{
 for(const input of [{source:'other',ids:[a]},{source:'janitor',ids:[]},{source:'janitor',ids:[a,b,c]},{source:'janitor',ids:[a,'../secret']},{source:'chub',ids:['../card']},{source:'saucepan',ids:['https://example.invalid']}])expect(()=>catalogLorebookRequest(input)).toThrow();
 expect(catalogLorebookRequest({source:'janitor',ids:[a,a]})).toEqual({source:'janitor',ids:[a]});
 expect(catalogLorebookRequest({source:'chub',ids:['author/card']})).toEqual({source:'chub',ids:['author/card']});
});

test('positive and negative metadata are cached within user/source only and bounded by TTL and size',async()=>{
 let now=0;const calls:any[]=[];
 const cache=createCatalogLorebookCache(async(user,source,ids)=>{calls.push({user,source,ids});return ids.map(id=>({id,hasLorebook:id===a}));},()=>now,{entries:2,pending:8,ttl:100});
 const read=(user:string,source='janitor',ids=[a,b])=>cache.read(user,{source,ids});
 expect(await read('one')).toEqual({cards:[{id:a,hasLorebook:true},{id:b,hasLorebook:false}]});
 await read('one');expect(calls).toHaveLength(1);
 await read('two','janitor',[a]);expect(calls).toHaveLength(2);
 await read('one','saucepan',[a]);expect(calls).toHaveLength(3);
 await read('one','janitor',[b]);expect(calls).toHaveLength(4); // evicted, never shared across users
 await read('one','janitor',[b]);expect(calls).toHaveLength(4);
 now=101;await read('one','janitor',[b]);expect(calls).toHaveLength(5);
 cache.clear('one','janitor');await read('one','janitor',[b]);expect(calls).toHaveLength(6);
});

test('failures and malformed metadata remain unknown and retry immediately',async()=>{
 let now=0,calls=0;const cache=createCatalogLorebookCache(async(_u,_s,ids)=>{calls++;if(calls===1)throw Error('HTTP 403');return ids.map(id=>({id,hasLorebook:true}));},()=>now);
 const read=()=>cache.read('one',{source:'janitor',ids:[a]});
 expect((await read()).cards[0].hasLorebook).toBeNull();expect(calls).toBe(1);
 expect((await read()).cards[0].hasLorebook).toBe(true);expect(calls).toBe(2);
 const malformed=createCatalogLorebookCache(async()=>[{id:a,hasLorebook:'false'}] as any);
 expect((await malformed.read('one',{source:'janitor',ids:[a]})).cards[0].hasLorebook).toBeNull();
});

test('in-flight requests deduplicate, stay bounded, and cannot repopulate cleared account data',async()=>{
 let release!:(rows:any[])=>void,calls=0;
 const cache=createCatalogLorebookCache(async()=>{calls++;return new Promise(resolve=>{release=resolve;});},Date.now,{entries:10,pending:2,ttl:600000});
 const first=cache.read('one',{source:'janitor',ids:[a,b]});await Promise.resolve();
 const duplicate=cache.read('one',{source:'janitor',ids:[a]});
 expect((await cache.read('two',{source:'janitor',ids:[c]})).cards[0].hasLorebook).toBeNull();expect(calls).toBe(1);
 cache.clear('one');release([{id:a,hasLorebook:true},{id:b,hasLorebook:false}]);
 expect((await first).cards.map(row=>row.hasLorebook)).toEqual([null,null]);expect((await duplicate).cards[0].hasLorebook).toBeNull();
 const fresh=cache.read('one',{source:'janitor',ids:[a]});await Promise.resolve();expect(calls).toBe(2);
 release([{id:a,hasLorebook:false}]);expect((await fresh).cards[0].hasLorebook).toBe(false);
});

test('Janitor metadata checks reuse one catalog page, request only attachment metadata, and retain unknowns',async()=>{
 const visits:string[]=[],calls:any[]=[];let loginChecks=0;
 const page={goto:async(url:string)=>{visits.push(url);return {status:()=>200};}},ctx={pages:()=>[page]};
 class BrowserManager{async withBrowser(read:any){return read(ctx);}async dispose(){}}
 const engine=new NativeExtractor(mkdtempSync(join(tmpdir(),'card-lorebook-check-')),{capture:{BrowserManager,requireLogin:async()=>{loginChecks++;}},trigger:{fetchCharacter:async(gotPage:any,id:string,limits:any)=>{expect(gotPage).toBe(page);calls.push({id,limits});if(id===b)throw Error('HTTP 403');return {scripts:[{id:'book',type:'lorebook'}]};}}} as any);
 try{
  expect(await engine.lorebooks([a,b])).toEqual([{id:a,hasLorebook:true},{id:b,hasLorebook:null}]);
  expect(visits).toHaveLength(1);expect(new URL(visits[0]).pathname).toBe('/');expect(loginChecks).toBe(1);
  expect(calls).toEqual([a,b].map(id=>({id,limits:{timeoutMs:12000,maxBytes:2*1024*1024}})));
  await expect(engine.lorebooks([a,b,c])).rejects.toThrow();expect(calls).toHaveLength(2);
 }finally{await engine.closeBrowse();}
});

function browsingFixture(){
 const visits:string[]=[],calls:string[]=[],pages:any[]=[];let loginChecks=0,disposals=0,current:any;
 const html='<script>window.mbxM.push(JSON.parse('+JSON.stringify(JSON.stringify({catalog:{pageSize:34,pageableTotalCharacters:0,characters:[]}}))+'))</script>';
 const makePage=()=>{
  const page={href:'about:blank',closed:false,ready:true,status:200,abortNext:false,unreadable:false,
   url:()=>page.href,isClosed:()=>page.closed,close:async()=>{page.closed=true;},content:async()=>html,
   evaluate:async(_read:any,expected:string)=>{if(page.unreadable)throw Error('Document unavailable');return page.ready&&page.href===expected;},
   goto:async(url:string)=>{visits.push(url);if(page.abortNext){page.abortNext=false;throw Error('NS_BINDING_ABORTED');}page.href=url;page.ready=true;page.unreadable=false;return {status:()=>page.status};},
  };pages.push(page);return page;
 };
 current=makePage();const ctx={pages:()=>[current],newPage:async()=>current=makePage()};
 class BrowserManager{async withBrowser(read:any){return read(ctx);}async dispose(){disposals++;}}
 const engine=new NativeExtractor(mkdtempSync(join(tmpdir(),'card-lorebook-reuse-')),{capture:{BrowserManager,requireLogin:async()=>{loginChecks++;}},
  trigger:{fetchCharacter:async(_page:any,id:string)=>{calls.push(id);return {name:'Card',description:'Fixture',scripts:[]};}},data:{collectGreetings:()=>['Fixture opening']},
 } as any);
 return {engine,visits,calls,pages,get page(){return current;},get loginChecks(){return loginChecks;},get disposals(){return disposals;}};
}

test('repeated metadata batches reuse the loaded page and retain periodic authentication and ordinary navigation',async()=>{
 const clock=spyOn(Date,'now').mockReturnValue(1000),f=browsingFixture();
 try{
  await f.engine.browse({search:'fixture'},()=>{});
  await f.engine.lorebooks([a,b]);await f.engine.lorebooks([c]);
  expect(f.visits).toHaveLength(1);expect(new URL(f.visits[0]).pathname).toBe('/search');expect(f.loginChecks).toBe(1);expect(f.calls).toEqual([a,b,c]);
  clock.mockReturnValue(61000);await f.engine.lorebooks([a]);expect(f.loginChecks).toBe(2);expect(f.visits).toHaveLength(1);
  await f.engine.info('https://janitorai.com/characters/'+a,()=>{});expect(f.visits).toHaveLength(2);
  await f.engine.lorebooks([b]);expect(f.visits).toHaveLength(2);
  await f.engine.browse({},()=>{});expect(f.visits).toHaveLength(3);
 }finally{await f.engine.closeBrowse();clock.mockRestore();}
});

test('metadata reuse navigates fresh, redirected, loading, unreadable, and closed pages safely',async()=>{
 const f=browsingFixture();
 try{
  f.page.href='https://janitorai.com/';await f.engine.lorebooks([a]);expect(f.visits).toHaveLength(1); // unverified starting page
  await f.engine.lorebooks([b]);expect(f.visits).toHaveLength(1);
  for(const href of ['https://untrusted.invalid/','https://janitorai.com/login','https://janitorai.com/chats/123','https://janitorai.com/arbitrary','http://janitorai.com/']){
   const count=f.visits.length;f.page.href=href;await f.engine.lorebooks([a]);expect(f.visits).toHaveLength(count+1);expect(new URL(f.visits.at(-1)!).origin).toBe('https://janitorai.com');
  }
  let count=f.visits.length;f.page.ready=false;await f.engine.lorebooks([a]);expect(f.visits).toHaveLength(++count);
  f.page.unreadable=true;await f.engine.lorebooks([a]);expect(f.visits).toHaveLength(++count);
  const closed=f.page;closed.closed=true;await f.engine.lorebooks([a]);expect(f.page).not.toBe(closed);expect(f.visits).toHaveLength(++count);
  f.page.href='https://janitorai.com/login';f.page.abortNext=true;await f.engine.lorebooks([a]);expect(f.visits).toHaveLength(count+2);
  expect(f.pages.at(-2).closed).toBe(true);
  count=f.calls.length;f.page.href='https://janitorai.com/login';f.page.status=429;
  await expect(f.engine.lorebooks([a])).rejects.toThrow('limiting requests');expect(f.calls).toHaveLength(count);expect(f.disposals).toBe(1);
 }finally{await f.engine.closeBrowse();}
});
