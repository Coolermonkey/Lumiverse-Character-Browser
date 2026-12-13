import {test,expect} from 'bun:test';
import {DatacatClient,datacatClientKey} from '../shared/datacat-api';
import {createDatacatApiSource} from '../shared/datacat-api-source';
import {Window} from 'happy-dom';
import {datacatAccount} from '../src/datacat-account';
const id='12345678-1234-4234-8123-123456789abc';
const other='22345678-1234-4234-8123-123456789abc';
const token='private-account-token',device='private-device-code',lease='private-lease-token';
const meta={id,name:'Test character',sourceKind:'janitor_core',nsfw:false,totalTokens:1000,creator:{id:other,name:'Author',sourceKind:'janitor'},image:{status:'ready',url:'https://media.datacat.run/avatar.webp'},tags:['Fantasy'],clientPaths:{card:'/characters/'+id+'/card?sourceKind=janitor_core',avatar:'/characters/'+id+'/avatar?sourceKind=janitor_core'}};
function fixture(){
  let now=100000,handler:((path:string,opts:any)=>Response|Promise<Response>)|undefined;
  const store=new Map<string,string>(),requests:any[]=[];
  const io={get:async(key:string)=>store.get(key)||null,put:async(key:string,value:string)=>{store.set(key,value);},fetch:async(url:string,opts:any)=>{
    expect(new URL(url).origin).toBe('https://datacat.run');expect(opts.allowedOrigins).toEqual(['https://datacat.run']);
    requests.push({url,...opts});const path=url.replace('https://datacat.run/api/client/v1','');
    if(handler)return handler(path,opts);
    if(path==='/characters?limit=1')return Response.json({success:true,characters:[]});
    if(path==='/capabilities')return Response.json({success:true,paging:{maxPageSize:24}});
    if(path==='/account-links'||path==='/verifications')return Response.json({linkId:id,verificationId:id,deviceCode:device,authorizationUriComplete:'https://datacat.run/client-link?code=public',verificationUriComplete:'https://datacat.run/client-verify?id='+id,expiresIn:600,interval:3});
    if(path.startsWith('/account-links/')&&path.endsWith('/token'))return Response.json({accessToken:token,expiresAt:new Date(now+600000).toISOString(),accountState:'logged_in',account:{username:'Sample'}});
    if(path.startsWith('/verifications/')&&path.endsWith('/token'))return Response.json({leaseToken:lease,expiresAt:new Date(now+60000).toISOString()});
    if(path==='/account/status')return Response.json({accountState:opts.headers.Authorization?'logged_in':'unlinked',account:{username:'Sample'}});
    if(path==='/account'&&opts.method==='DELETE')return new Response(null,{status:204});
    if(path.startsWith('/characters/'+id+'/card'))return Response.json({spec:'chara_card_v2',spec_version:'2.0',data:{name:'Test character',description:'Definition',first_mes:'Hello',character_book:{entries:[{keys:['City'],content:'The city lore.'}]}}});
    if(path.startsWith('/characters/'+id+'/avatar'))return new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'image/png'}});
    if(path.startsWith('/characters/'+id))return Response.json({success:true,character:meta});
    return Response.json({success:true,characters:[meta],paging:{hasMore:false}});
  }};
  const create=()=>new DatacatClient(io,()=>now),client=create();
  const configure=()=>client.action('configure',{clientId:'approved-card-pulls'});
  const advance=(ms=3001)=>{now+=ms;};
  const login=async()=>{await configure();await client.action('account');advance();await client.action('poll',{id});};
  return {client,create,configure,login,advance,store,requests,reply:(fn:typeof handler)=>handler=fn,now:()=>now};
}

test('explicit API lorebook preview transfers the card only and keeps ordinary previews metadata-only',async()=>{
 const f=fixture();await f.configure();const source=createDatacatApiSource(f.client,async()=>{throw Error('Unexpected image download');});
 const info=await source.info(id);expect(info.lorebookExportCheck).toBe(true);
 expect(f.requests.some(r=>r.url.includes('/card?')||r.url.includes('/avatar?'))).toBe(false);
 const page=await source.lorebookPage(id,'embedded');expect(JSON.parse(page.rawJson!).entries[0].content).toBe('The city lore.');
 expect(f.requests.filter(r=>r.url.includes('/card?'))).toHaveLength(1);expect(f.requests.some(r=>r.url.includes('/avatar?'))).toBe(false);
 expect(JSON.stringify(page)).not.toContain('Definition');
});

test('unconfigured clients do not borrow an upstream ID or website token',async()=>{
  const f=fixture();f.store.set('spindle:datacat_client_v1:datacat.access_token','old-secret');
  expect(await f.client.settings()).toMatchObject({configured:false,linked:false,independent:true});
  await expect(f.client.transfer(id)).rejects.toThrow('approved');
  await expect(f.client.action('configure',{clientId:'datacat_lumiverse'})).rejects.toThrow('approved');
  expect(f.requests).toHaveLength(0);
});
test('configuration validates a scoped route, never public capabilities',async()=>{
  const f=fixture();f.reply(()=>Response.json({error:'CLIENT_API_CLIENT_NOT_APPROVED'},{status:403}));
  await expect(f.configure()).rejects.toThrow('403');expect(f.store.has(datacatClientKey)).toBe(false);
  expect(f.requests[0].url).toEndWith('/characters?limit=1');
  f.reply(()=>Response.json({success:true}));await expect(f.configure()).rejects.toThrow('catalogue access');
  f.reply(undefined);await f.configure();expect(await f.client.settings()).toMatchObject({configured:true,linked:false,hosted:true});
});
test('a rate-limited unapproved configuration is not persisted',async()=>{
  const f=fixture();f.reply(()=>Response.json({}, {status:429,headers:{'Retry-After':'60'}}));
  await expect(f.configure()).rejects.toThrow();expect(f.store.has(datacatClientKey)).toBe(false);
});
test('login persists private device codes, resumes after restart, and completes exactly once',async()=>{
  const f=fixture();await f.configure();const started=await f.client.action('account');
  expect(started).toMatchObject({flow:'account',interval:3000});expect(started.url).toContain('login=1');
  expect(JSON.stringify(started)).not.toContain(device);
  const replacement=f.create();expect((await replacement.settings()).pending?.id).toBe(id);
  const count=f.requests.length;expect(await replacement.action('poll',{id})).toMatchObject({pending:true});expect(f.requests).toHaveLength(count);
  f.advance();const completed=await replacement.action('poll',{id});expect(completed).toMatchObject({account:{state:'signed_in'}});
  expect(JSON.stringify(completed)).not.toContain(token);expect(JSON.parse(f.requests.at(-1).body)).toMatchObject({deviceCode:device});
  const after=f.requests.length;expect(await f.create().action('poll',{id})).toEqual(completed);expect(f.requests).toHaveLength(after);
});
test('verification is available without login and uses the documented purpose and exchange',async()=>{
  const f=fixture();await f.configure();await f.client.action('verification');
  expect(JSON.parse(f.requests.at(-1).body).action).toBe('character_transfer');
  expect(f.requests.at(-1).headers.Authorization).toBeUndefined();f.advance();
  expect(await f.client.action('poll',{id})).toMatchObject({verified:true});
  expect(f.requests.at(-1).url).toEndWith('/verifications/'+id+'/token');
  const state=await f.client.settings();expect(state.linked).toBe(false);expect(state.verificationExpiresAt).toBeTruthy();
  expect(JSON.stringify(state)).not.toContain(lease);
});
test('unlinked transfer retains lore and portrait and uses the advertised source paths',async()=>{
  const f=fixture();await f.configure();await f.client.action('verification');f.advance();await f.client.action('poll',{id});
  f.client.remember(meta);const adapter=createDatacatApiSource(f.client,async()=>{throw Error('No public-image fallback');});
  const result=await adapter.extract(id);
  expect(result.books).toHaveLength(1);expect(result.character.avatarBase64).toBe('data:image/png;base64,AQID');
  const calls=f.requests.slice(-3);expect(calls[0].url).toEndWith('/characters/'+id+'?sourceKind=janitor_core');
  for(const r of calls.slice(1)){expect(r.url).toContain('sourceKind=janitor_core');expect(r.headers['X-Datacat-Verification-Lease']).toBe(lease);expect(r.headers.Authorization).toBeUndefined();}
});
test('expired verification leases are not reused',async()=>{
  const f=fixture();await f.configure();await f.client.action('verification');f.advance();await f.client.action('poll',{id});f.advance(60001);
  expect((await f.client.settings()).verificationExpiresAt).toBeNull();await f.client.transfer(id);
  expect(f.requests.at(-1).headers['X-Datacat-Verification-Lease']).toBeUndefined();
});
test('creator denial and verification errors never fall back to website downloads',async()=>{
  const f=fixture();await f.configure();f.reply(()=>Response.json({character:{...meta,downloadsDisabled:true}}));
  const before=f.requests.length;await expect(f.client.transfer(id)).rejects.toThrow('disabled');expect(f.requests).toHaveLength(before+1);
  f.reply(path=>path.includes('/card')?Response.json({verificationRequired:true},{status:403}):Response.json({character:meta}));
  try{await f.client.transfer(id);throw Error('Expected denial');}catch(e){expect((e as any).code).toBe('DATACAT_VERIFICATION_REQUIRED');}
  expect(f.requests.every(r=>r.url.includes('/api/client/v1/'))).toBe(true);
});
test('advertised transfer paths cannot leave the API or substitute a different card',async()=>{
  const f=fixture();await f.configure();
  for(const path of ['https://elsewhere.example/card','/characters/'+other+'/card','/characters/'+id+'/card#extra']){
    f.reply(()=>Response.json({character:{...meta,clientPaths:{card:path}}}));await expect(f.client.transfer(id)).rejects.toThrow('invalid transfer path');
  }
  await expect(f.client.read('/account')).rejects.toThrow('discovery');
  await expect(f.client.read('/characters/'+id+'/card')).rejects.toThrow('discovery');
});
test('hosted approval URLs must match Datacat and the requested flow',async()=>{
  const f=fixture();await f.configure();
  for(const url of ['https://evil.example/client-link','https://datacat.run@evil.example/client-link','https://datacat.run/client-verify']){
    f.reply(()=>Response.json({linkId:id,deviceCode:device,authorizationUriComplete:url}));await expect(f.client.action('account')).rejects.toThrow('approval address');
  }
});
test('polling respects Retry-After across restart without losing the pending flow',async()=>{
  const f=fixture();await f.configure();await f.client.action('verification');f.advance();
  f.reply(()=>Response.json({}, {status:429,headers:{'Retry-After':'40'}}));
  try{await f.client.action('poll',{id});throw Error('Expected limit');}catch(e){expect((e as any).retryAfterMs).toBe(40000);}
  const calls=f.requests.length,restarted=f.create();f.advance(10000);
  expect(await restarted.action('poll',{id})).toEqual({pending:true,interval:30000});expect(f.requests).toHaveLength(calls);
  f.advance(30001);f.reply(undefined);expect(await restarted.action('poll',{id})).toMatchObject({verified:true});
});
test('temporary transport errors retain the pending flow, fatal expiry clears it',async()=>{
  const f=fixture();await f.configure();await f.client.action('account');f.advance();f.reply(()=>{throw Error('network');});
  await expect(f.client.action('poll',{id})).rejects.toThrow('interrupted');expect((await f.client.settings()).pending?.id).toBe(id);
  f.advance();f.reply(()=>Response.json({error:'LINK_EXPIRED'},{status:410}));await expect(f.client.action('poll',{id})).rejects.toThrow('410');expect((await f.client.settings()).pending).toBeUndefined();
});
test('cancellation and local expiry cannot exchange a token',async()=>{
  const f=fixture();await f.configure();await f.client.action('account');await f.client.action('cancel',{id});const n=f.requests.length;
  await expect(f.client.action('poll',{id})).rejects.toThrow('expired');expect(f.requests).toHaveLength(n);
  await f.client.action('account');f.advance(600001);await expect(f.client.action('poll',{id})).rejects.toThrow('expired');
});
test('disconnect revokes the account and clears tokens, lease, and in-flight approval',async()=>{
  const f=fixture();await f.login();await f.client.action('verification');f.advance();await f.client.action('poll',{id});
  await f.client.action('account');expect(await f.client.action('disconnect')).toMatchObject({linked:false,account:{state:'guest'}});
  expect(f.requests.at(-1).method).toBe('DELETE');expect(f.requests.at(-1).headers.Authorization).toBe('Bearer '+token);
  const saved=f.store.get(datacatClientKey)!;for(const secret of [token,lease,device])expect(saved).not.toContain(secret);
  await expect(f.client.action('poll',{id})).rejects.toThrow('expired');
});
test('expired account tokens are omitted and reported as expired',async()=>{
  const f=fixture();await f.login();f.advance(600001);expect((await f.client.status()).state).toBe('expired');expect((await f.client.settings()).linked).toBe(false);
  await f.client.read('/characters?limit=1');expect(f.requests.at(-1).headers.Authorization).toBeUndefined();
});
test('two users have distinct installation IDs and credential storage',async()=>{
  const a=fixture(),b=fixture();await a.login();await b.configure();await b.client.read('/characters?limit=1');
  expect(a.requests[0].headers['X-Datacat-Installation-Id']).not.toBe(b.requests[0].headers['X-Datacat-Installation-Id']);
  expect(b.requests.at(-1).headers.Authorization).toBeUndefined();expect(b.store.get(datacatClientKey)).not.toContain(token);
});
test('catalogue and profile mapping preserve authors, ratings, pagination, and source identity',async()=>{
  const f=fixture();await f.configure();const adapter=createDatacatApiSource(f.client,async()=>null as any);
  const catalog=await adapter.browse({nsfw:true});expect(catalog.cards[0]).toMatchObject({id,name:meta.name,creator:'Author',nsfw:false,creatorProfileUrl:'https://datacat.run/creators/janitor/'+other});
  expect(catalog.hasMore).toBe(false);const info=await adapter.info(id);expect(info.creator).toBe('Author');
  expect(f.requests.at(-1).url).toEndWith('?sourceKind=janitor_core');
  expect(f.requests.every(r=>!r.url.includes('/recent-public')&&!r.url.includes('/liberator')&&!r.url.includes('/download'))).toBe(true);
});
test('API page cap and explicit continuation survive local token filtering',async()=>{
  const f=fixture();await f.configure();f.reply(path=>path==='/capabilities'?Response.json({paging:{maxPageSize:12}}):Response.json({success:true,characters:[{...meta,totalTokens:10}],paging:{hasMore:true,nextOffset:24}}));
  const adapter=createDatacatApiSource(f.client,async()=>null as any),page=await adapter.browse({page:2,minTotalTokens:889});
  expect(page.cards).toHaveLength(0);expect(page.hasMore).toBe(true);const request=new URL(f.requests.at(-1).url);expect(request.searchParams.get('offset')).toBe('12');expect(request.searchParams.get('limit')).toBe('12');expect(request.searchParams.has('minTotalTokens')).toBe(false);
});
test('ambiguous character IDs cannot silently transfer a different source',async()=>{
  const f=fixture();await f.configure();f.client.remember(meta);f.client.remember({...meta,sourceKind:'saucepan'});f.client.remember(meta);
  await expect(f.client.transfer(id)).rejects.toThrow('multiple sources');
});
test('expired pending links do not trap client setup behind an invisible cancel button',async()=>{
  const f=fixture();await f.configure();await f.client.action('account');f.advance(600001);
  expect((await f.client.settings()).pending).toBeUndefined();
  await f.client.action('configure',{clientId:'replacement-approved-client'});
  expect(JSON.parse(f.store.get(datacatClientKey)!).clientId).toBe('replacement-approved-client');
});
test('a disconnect queued during a token exchange clears the late token',async()=>{
  const f=fixture();await f.configure();await f.client.action('account');f.advance();
  let release!:(r:Response)=>void;
  f.reply(path=>path.endsWith('/token')?new Promise<Response>(resolve=>{release=resolve;}):new Response(null,{status:204}));
  const poll=f.client.action('poll',{id});
  while(!release)await Promise.resolve();
  const disconnect=f.client.action('disconnect');
  release(Response.json({accessToken:token,accountState:'logged_in',account:{username:'Sample'}}));
  await poll;await disconnect;expect((await f.client.settings()).linked).toBe(false);
  expect(f.store.get(datacatClientKey)).not.toContain(token);
});
test('independent account UI offers verification without login and keeps setup available',async()=>{
  const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
  try{const root=document.createElement('div'),panel=datacatAccount(root,async()=>({}),async()=>{});panel.show({configured:true,linked:false,hosted:true});
    const button=[...root.querySelectorAll('button')].find(b=>b.textContent==='Verify downloads')!;expect(button.hidden).toBe(false);expect(panel.hosted()).toBe(true);expect(root.querySelector('details')!.hidden).toBe(false);panel.dispose();
  }finally{globalThis.document=old;await w.happyDOM.close();}
});
