import {test,expect} from 'bun:test';
import {catalogRequest,parseCatalog,allowCatalogRequest,catalogAvatar} from '../shared/catalog';
import {NativeExtractor} from '../shared/basic-engine';
import {tmpdir} from 'node:os';
import {mkdtempSync} from 'node:fs';
import {join} from 'node:path';
const embedded=(data:any)=>'<script>window.mbxM.push(JSON.parse('+JSON.stringify(JSON.stringify({'changing-store-id':data}))+'))</script>';
test('catalog uses only the known source path and encodes search input',()=>{const request=catalogRequest({search:'a & b? <tag>',page:2});const url=new URL(request.url);expect(url.origin+url.pathname).toBe('https://janitorai.com/search');expect(url.searchParams.get('search')).toBe('a & b? <tag>');expect(url.searchParams.get('page')).toBe('2');for(const page of [-1,0,301,1.5])expect(()=>catalogRequest({page})).toThrow();});
test('empty searches use the real home feeds and cache keys distinguish both trending periods',()=>{
  const day=catalogRequest(),week=catalogRequest({feed:'trending',period:'week',page:2}),popular=catalogRequest({feed:'popular',period:'week'});
  expect(new URL(day.url).pathname).toBe('/');expect(new URL(day.url).searchParams.get('segment')).toBe('trending24');
  expect(new URL(week.url).searchParams.get('segment')).toBe('trending');expect(new URL(week.url).searchParams.get('page')).toBe('2');
  expect(new URL(popular.url).searchParams.get('segment')).toBe('popular');expect(popular.period).toBe('24h');
  expect(new Set([day.url,week.url,popular.url]).size).toBe(3);
  expect(new URL(catalogRequest({feed:'trending',period:'week',search:'knight'}).url).searchParams.get('sort')).toBe('trending');
  expect(()=>catalogRequest({feed:'other'})).toThrow();expect(()=>catalogRequest({period:'month'})).toThrow();
});
test('catalog parser keeps only safe summary data and handles changing store IDs',()=>{
  const result=parseCatalog(embedded({pageSize:1,pageableTotalCharacters:4,characters:[{id:'11111111-1111-1111-1111-111111111111',name:'Example',showdefinition:true,description:'<b>Text</b>',avatar:'https://evil.invalid/pixel',creator_name:'Creator',privateField:'never return'}]}),1);
  expect(result.hasMore).toBe(true);expect(result.cards[0].avatar).toBeNull();expect(result.cards[0].description).toBe(' Text ');expect(result.cards[0]).not.toHaveProperty('privateField');
  expect(parseCatalog(embedded({pageSize:34,pageableTotalCharacters:0,characters:[]}),1).hasMore).toBe(false);
});
test('catalog detects CAPTCHA/unavailable pages and cannot submit generation or chat requests',()=>{
  expect(()=>parseCatalog('<title>Verify you are human</title>',1)).toThrow('CAPTCHA');
  for(const url of ['https://janitorai.com/generateAlpha','https://janitorai.com/hampter/chats','https://api.openai.com/v1/chat/completions'])expect(allowCatalogRequest(url,'POST')).toBe(false);
  expect(allowCatalogRequest('https://janitorai.com/search?page=2','GET')).toBe(true);
  for(const type of ['image','media','font'])expect(allowCatalogRequest('https://ella.janitorai.com/a','GET',type)).toBe(false);
  expect(allowCatalogRequest('https://janitorai.com/home.js','GET','script')).toBe(true);
});
test('Janitor frontend bundle CDN loads read-only in the catalog browser; unknown CDN hosts stay blocked',()=>{
  expect(allowCatalogRequest('https://frontend-production-assets.b-cdn.net/index-CnR0XE2a.js','GET','script')).toBe(true);
  expect(allowCatalogRequest('https://evil.b-cdn.net/index.js','GET','script')).toBe(false);
  expect(allowCatalogRequest('https://frontend-production-assets.b-cdn.net/upload','POST')).toBe(false);
});
test('bot avatars resolve from Janitor media CDN by exact host only',()=>{
  expect(catalogAvatar('https://janitorsunite.b-cdn.net/avatars/ecjo.webp?width=100')).toBe('https://janitorsunite.b-cdn.net/avatars/ecjo.webp?width=100');
  expect(catalogAvatar('https://evil.b-cdn.net/avatars/x.webp')).toBeNull();
});

test('Janitor lists all definition visibility states and pages by source counts',()=>{
  const rows=[false,0,null,undefined,'false','0','true',true,1].map((flag,i)=>({
    id:'11111111-1111-1111-1111-'+String(i).padStart(12,'0'),name:String(i),showdefinition:flag,
  }));
  const page=(characters:any[],pageSize:number,pageNumber:number,extra={})=>
    parseCatalog(embedded({pageSize,characters,...extra}),pageNumber);
  const mixed=page(rows,9,1,{pageableTotalCharacters:9});
  expect(mixed.cards.map(c=>c.name)).toEqual(rows.map(c=>c.name));
  expect(mixed.cards.map(c=>c.publicDefinition)).toEqual([false,false,false,false,false,false,false,true,true]);
  expect(mixed).toMatchObject({hasMore:false});
  expect(page(rows.slice(0,2),2,1)).toMatchObject({hasMore:true});
  expect(page(rows.slice(0,2),2,1).cards).toHaveLength(2);
  expect(page([],2,2)).toMatchObject({cards:[],hasMore:false});
  expect(page(rows.slice(0,2),2,2,{pageableTotalCharacters:4})).toMatchObject({hasMore:false});
});
test('sign-in waits for human catalog verification instead of closing on an API session alone',async()=>{
  let checks=0,waits=0,mode='';
  const page={goto:async()=>{},content:async()=>++checks===1?'<title>Complete CAPTCHA</title>':embedded({pageSize:34,pageableTotalCharacters:0,characters:[]}),waitForTimeout:async()=>{waits++;}};
  const ctx={pages:()=>[page]};
  const modules:any={trigger:{authedFetch:async()=>({status:200,body:JSON.stringify({username:'Fixture'})})},capture:{BrowserManager:class{async withBrowser(fn:any,options:any){mode=options.mode;return fn(ctx);}},openLogin:async()=>({loggedIn:true})}};
  const engine=new NativeExtractor(mkdtempSync(join(tmpdir(),'card-login-')),modules);
  expect(await engine.login()).toMatchObject({state:'signed_in',username:'Fixture'});expect(mode).toBe('visible');expect(waits).toBe(1);expect(checks).toBe(2);
});
