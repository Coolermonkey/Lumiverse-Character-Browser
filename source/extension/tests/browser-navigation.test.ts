import {test,expect} from 'bun:test';
import {NativeExtractor} from '../shared/basic-engine';
import {mkdtempSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const html='<script>window.mbxM.push(JSON.parse('+JSON.stringify(JSON.stringify({catalog:{pageSize:34,pageableTotalCharacters:0,characters:[]}}))+'))</script>';
test('an interrupted Firefox feed navigation retries once in a fresh tab and preserves session',async()=>{
 let closed=0,fresh=0,gotos=0;
 const old={goto:async()=>{gotos++;throw Error('goto: NS_BINDING_ABORTED');},close:async()=>{closed++;}};
 const page={goto:async()=>{gotos++;return {status:()=>200};},content:async()=>html};
 const ctx={pages:()=>[old],newPage:async()=>{fresh++;return page;}};
 const modules:any={capture:{BrowserManager:class{async withBrowser(fn:any){return fn(ctx);}async dispose(){}},requireLogin:async()=>{}}};
 const engine=new NativeExtractor(mkdtempSync(join(tmpdir(),'card-nav-')),modules);
 try {expect((await engine.browse({},()=>{})).cards).toEqual([]);expect({closed,fresh,gotos}).toEqual({closed:1,fresh:1,gotos:2});}
 finally {await engine.closeBrowse();}
});
test('unrelated browser failures are not retried and repeated aborts cannot loop',async()=>{
 for(const message of ['network failed','NS_BINDING_ABORTED']){
  let attempts=0,fresh=0;const page={goto:async()=>{attempts++;throw Error(message);},close:async()=>{}};
  const ctx={pages:()=>[page],newPage:async()=>{fresh++;return page;}};
  const engine=new NativeExtractor(mkdtempSync(join(tmpdir(),'card-nav-fail-')),{capture:{BrowserManager:class{async withBrowser(fn:any){return fn(ctx);}async dispose(){}}}} as any);
  try {await expect(engine.browse({},()=>{})).rejects.toThrow(message);expect(attempts).toBe(message==='NS_BINDING_ABORTED'?2:1);expect(fresh).toBe(message==='NS_BINDING_ABORTED'?1:0);}
  finally {await engine.closeBrowse();}
 }
});

for(const scenario of ['recover','twice','other','cancel','limited','expired']){
 test('Janitor post-login catalog navigation: '+scenario,async()=>{
  let logins=0,tabs=0,checks=0,canceled=false;
  const urls:string[]=[],reports:any[]=[];
  const first={goto:async(url:string)=>{
   urls.push(url);canceled=scenario==='cancel';
   throw Error(scenario==='other'?'Network unavailable':'goto: NS_BINDING_ABORTED\nCall log: navigating to catalog');
  }};
  const next={goto:async(url:string)=>{
   urls.push(url);if(scenario==='twice')throw Error('goto: NS_BINDING_ABORTED');
   return {status:()=>scenario==='limited'?429:200};
  },content:async()=>html};
  const ctx={pages:()=>[first],route:async()=>{},newPage:async()=>{tabs++;return next;}};
  const modules:any={capture:{BrowserManager:class{async withBrowser(fn:any){return fn(ctx);}},openLogin:async()=>{logins++;return {loggedIn:true};}},
   trigger:{authedFetch:async()=>{checks++;return {status:scenario==='expired'?401:200,body:JSON.stringify({username:'Fixture'})};}}};
  const engine=new NativeExtractor(mkdtempSync(join(tmpdir(),'post-login-')),modules,60000,s=>reports.push(s));
  const result=engine.login({attach:async()=>{},assertActive:()=>{if(canceled)throw Error('Canceled');}});
  if(scenario==='recover')expect(await result).toMatchObject({state:'signed_in',username:'Fixture'});
  else await expect(result).rejects.toThrow(({twice:'interrupted',other:'Network unavailable',cancel:'Canceled',limited:'limiting requests',expired:'could not be confirmed'} as any)[scenario]);
  expect(logins).toBe(1);expect(tabs).toBe(['other','cancel'].includes(scenario)?0:1);
  expect(urls.length).toBe(1+tabs);expect(new Set(urls).size).toBe(1);
  expect(checks).toBe(['recover','expired'].includes(scenario)?1:0);
  expect(reports.length).toBe(scenario==='recover'?1:0);
 });
}
