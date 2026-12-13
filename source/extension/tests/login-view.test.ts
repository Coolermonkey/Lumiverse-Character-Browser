import {test,expect} from 'bun:test';
import {createLoginViews,loginPageAllowed} from '../shared/login-view';
import {allowLoginRequest} from '../shared/basic-engine';
import {NativeExtractor} from '../shared/basic-engine';
import {SourceAccess} from '../shared/source-access';
import {mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createExtension} from '../src/helper-backend';
import {signInError} from '../src/account-panel';
test('technical browser logs stay out of sign-in notices while useful account errors remain',()=>{
 expect(signInError('goto: NS_BINDING_ABORTED\nCall log: navigating to /internal')).toContain('Sign-in was interrupted');
 expect(signInError('browserType.launchPersistentContext: C:/temp/profile')).not.toContain('temp');
 expect(signInError('Check your account status.')).toBe('Check your account status.');
});
test('blank tabs and internal account checks stay hidden while a prompt is still viewable',async()=>{
 const f=fixture();
 let captures=0,kind='other';
 f.page.screenshot=async()=>{captures++;return Buffer.from('fixture');};
 (f.page as any).evaluate=async(fn:Function)=>fn.toString().includes('cardPullsViewport')?0:kind;
 const read=()=>f.views.frame('alice',f.session.access);
 try{
  await f.session.hook.attach(f.context);
  f.navigate('about:blank');expect(await read()).toEqual({ready:false,confirming:false});
  f.navigate('https://saucepan.ai/');expect((await read()).ready).toBe(false);
  expect(captures).toBe(0);
  f.navigate('https://saucepan.ai/sign-in');kind='form';expect((await read()).ready).toBe(true);
  f.navigate('https://saucepan.ai/');kind='other';expect((await read()).confirming).toBe(true);
  f.session.hook.confirming?.();f.advance(3800);
  expect((await read()).confirming).toBe(true);expect(captures).toBe(1);
  kind='prompt';expect((await read()).ready).toBe(true);expect(captures).toBe(2);
 }finally{await f.views.dispose();}
});
function fixture(){
 let clock=1000,closed=false,url='https://saucepan.ai/sign-in',cancelled=false;
 const calls:any[]=[];
 const page={url:()=>url,isClosed:()=>closed,viewportSize:()=>({width:440,height:620}),setViewportSize:async()=>{},screenshot:async()=>Buffer.from('fixture'),mouse:{click:async(...args:any[])=>{calls.push(['tap',...args]);},wheel:async(...args:any[])=>{calls.push(['wheel',...args]);}},keyboard:{insertText:async(text:string)=>{calls.push(['text',text]);},press:async(key:string)=>{calls.push(['key',key]);}}};
 const context={pages:()=>[page],on:()=>{},close:async()=>{closed=true;}};
 const views=createLoginViews(()=>clock),session=views.create('alice','saucepan',()=>{cancelled=true;});
 return {views,session,context,calls,page,advance:(n:number)=>{clock+=n;},navigate:(next:string)=>{url=next;},closed:()=>closed,cancelled:()=>cancelled};
}
test('remote sign-in requires both the owner and the temporary control token',async()=>{
 const f=fixture();try{
  await f.session.hook.attach(f.context);
  for(const [owner,token] of [['bob',f.session.access.token],['alice','0'.repeat(64)],['alice','é'.repeat(64)]]){
   const access={...f.session.access,token};await expect(f.views.frame(owner,access)).rejects.toThrow('unavailable');await expect(f.views.cancel(owner,access)).rejects.toThrow('unavailable');await expect(f.views.input(owner,access,{kind:'text',text:'x'})).rejects.toThrow('unavailable');
  }
  expect(f.closed()).toBe(false);expect(f.calls).toEqual([]);
 }finally{await f.views.dispose();}
});
test('unchanged login pixels are omitted only for viewers that already hold the image',async()=>{
 const f=fixture();try{
  await f.session.hook.attach(f.context);const first=await f.views.frame('alice',f.session.access);
  f.advance(950);const access={...f.session.access,knownImage:first.imageKey};
  const [held,fresh]=await Promise.all([f.views.frame('alice',access),f.views.frame('alice',f.session.access)]);
  expect(held.imageUnchanged).toBe(true);expect(held.image).toBeUndefined();expect(held.id).not.toBe(first.id);
  expect(fresh.image).toBe(first.image);
  f.advance(950);f.page.screenshot=async()=>Buffer.from('different');expect((await f.views.frame('alice',access)).image).not.toBe(first.image);
  f.navigate('https://accounts.google.com/');expect((await f.views.frame('alice',access)).image).toBeUndefined();
 }finally{await f.views.dispose();}
});
test('inputs are bounded to a recent frame and expose no arbitrary navigation or shortcuts',async()=>{
 const f=fixture();try{await f.session.hook.attach(f.context);const frame=await f.views.frame('alice',f.session.access);
  await f.views.input('alice',f.session.access,{frameId:frame.id,kind:'tap',x:.5,y:.5});expect(f.calls).toEqual([['tap',220,310]]);
  for(const input of [{kind:'navigate',url:'file:///C:/secret'},{kind:'key',key:'Control+L'},{kind:'tap',x:2,y:0},{kind:'scroll',delta:100000},{kind:'text',text:'x'.repeat(4097)}])await expect(f.views.input('alice',f.session.access,{frameId:frame.id,...input})).rejects.toThrow('Unsupported');
  f.navigate('https://saucepan.ai/other');await expect(f.views.input('alice',f.session.access,{frameId:frame.id,kind:'key',key:'Enter'})).rejects.toThrow('page changed');
  expect(f.calls.length).toBe(1);
 }finally{await f.views.dispose();}
});
test('unrelated pages cannot be viewed or controlled and stale frames expire',async()=>{
 const f=fixture();try{await f.session.hook.attach(f.context);const frame=await f.views.frame('alice',f.session.access);f.advance(16000);
  await expect(f.views.input('alice',f.session.access,{frameId:frame.id,kind:'key',key:'Enter'})).rejects.toThrow('page changed');
  f.navigate('https://unrelated.example/');expect((await f.views.frame('alice',f.session.access)).blocked).toBe(true);expect(f.calls).toEqual([]);
 }finally{await f.views.dispose();}
});
test('Google handoff returns the tab host without capturing a frame or reusing a previous image',async()=>{
 const f=fixture();let captures=0;
 f.page.screenshot=async()=>{captures++;return Buffer.from('fixture');};
 try{
  await f.session.hook.attach(f.context);expect((await f.views.frame('alice',f.session.access)).ready).toBe(true);
  f.navigate('https://accounts.google.com/');const handoff=await f.views.frame('alice',f.session.access);
  expect(handoff).toMatchObject({ready:false,blocked:true,tabs:[{host:'accounts.google.com'}]});
  expect(handoff).not.toHaveProperty('image');expect(captures).toBe(1);
  expect(loginPageAllowed('janitor','https://accounts.google.com/')).toBe(false);
 }finally{await f.views.dispose();}
});
test('cancel and idle expiry revoke controls and close only the owned browser',async()=>{
 const f=fixture();try{await f.session.hook.attach(f.context);await f.views.cancel('alice',f.session.access);expect(f.closed()).toBe(true);expect(f.cancelled()).toBe(true);await expect(f.views.frame('alice',f.session.access)).rejects.toThrow('unavailable');}finally{await f.views.dispose();}
 const g=fixture();try{await g.session.hook.attach(g.context);g.advance(120000);g.views.sweep();expect(g.closed()).toBe(true);expect(g.cancelled()).toBe(true);}finally{await g.views.dispose();}
});
test('cancel during startup closes a late browser, and each owner has only one sign-in',async()=>{
 const f=fixture();try{expect(()=>f.views.create('alice','janitor')).toThrow('existing sign-in');await f.views.cancel('alice',f.session.access);await expect(f.session.hook.attach(f.context)).rejects.toThrow('unavailable');expect(f.closed()).toBe(true);}finally{await f.views.dispose();}
});
test('activity cannot extend the absolute ten-minute limit',async()=>{
 const f=fixture();try{await f.session.hook.attach(f.context);for(let n=0;n<9;n++){f.advance(60000);await f.views.frame('alice',f.session.access);}f.advance(60000);await expect(f.views.frame('alice',f.session.access)).rejects.toThrow('expired');expect(f.closed()).toBe(true);}finally{await f.views.dispose();}
});
test('simultaneous cancellation and worker cleanup close Camoufox only once',async()=>{
 const f=fixture();let closes=0,release:()=>void=()=>{};const gate=new Promise<void>(resolve=>{release=resolve;});
 f.context.close=async()=>{closes++;await gate;};
 try{await f.session.hook.attach(f.context);const cancel=f.views.cancel('alice',f.session.access);const cleanup=f.context.close();expect(closes).toBe(1);release();await Promise.all([cancel,cleanup]);expect(closes).toBe(1);}finally{release();await f.views.dispose();}
});
test('Janitor mobile sign-in permits auth and challenges while rejecting generation and private hosts',()=>{
 expect(allowLoginRequest('https://fixture.supabase.co/auth/v1/token','POST')).toBe(true);
 expect(allowLoginRequest('https://challenges.cloudflare.com/cdn-cgi/challenge-platform/test','POST')).toBe(true);
 for(const url of ['https://janitorai.com/generateAlpha','https://janitorai.com/hampter/chats','https://127.0.0.1/login','https://router.local/login','http://janitorai.com/login'])expect(allowLoginRequest(url,'POST')).toBe(false);
 expect(loginPageAllowed('saucepan','https://saucepan.ai.attacker.example/')).toBe(false);
 expect(loginPageAllowed('janitor','file:///C:/secret')).toBe(false);
 expect(allowLoginRequest('https://discord.com/api/v9/auth/login','POST')).toBe(true);
 expect(allowLoginRequest('https://discord.com/api/v9/channels/1/messages','POST')).toBe(false);
 expect(loginPageAllowed('janitor','https://discord.com/channels/@me')).toBe(false);
});
for(const desktop of [false,true])test('Janitor sign-in attaches after its request guard, desktop='+desktop,async()=>{
 const events:string[]=[];let options:any,mode:any;
 const extractor=new NativeExtractor(mkdtempSync(join(tmpdir(),'remote-janitor-')),{capture:{BrowserManager:class{constructor(value:any){options=value;}async withBrowser(fn:any,value:any){mode=value.mode;return fn({route:async()=>{events.push('guard');}});}},openLogin:async()=>{events.push('login');throw Error('Fixture stop');}}} as any);
 await expect(extractor.login({desktop,attach:async()=>{events.push('attach');}})).rejects.toThrow('Fixture stop');
 expect(options.skipInitialNavigation).toBe(true);expect(mode).toBe(desktop?'visible':'remote-login');expect(events).toEqual(['guard','attach','login']);
});
test('a separate window remains cancellable but rejects remote capture and control',async()=>{
 const f=fixture();
 try{
  const session=f.views.create('bob','janitor',()=>{},true);
  await session.hook.attach(f.context);
  expect(session.access.desktop).toBe(true);expect(session.hook.desktop).toBe(true);
  await expect(f.views.frame('bob',session.access)).rejects.toThrow('separate');
  await expect(f.views.input('bob',session.access,{kind:'tap'})).rejects.toThrow('separate');
  f.advance(121000);f.views.sweep();expect(f.closed()).toBe(false);
  await f.views.cancel('bob',session.access);expect(f.closed()).toBe(true);
 }finally{await f.views.dispose();}
});
test('a capture overlapping an input cannot repopulate the image cache',async()=>{
 const f=fixture();
 try{
  await f.session.hook.attach(f.context);const first=await f.views.frame('alice',f.session.access);
  f.advance(950);let release!:(v:Buffer)=>void;
  f.page.screenshot=()=>new Promise<Buffer>(r=>release=r);
  const stale=f.views.frame('alice',f.session.access);
  await f.views.input('alice',f.session.access,{kind:'tap',frameId:first.id,x:.5,y:.5});
  release(Buffer.from('old'));expect((await stale).ready).toBe(false);
  f.page.screenshot=async()=>Buffer.from('new');
  expect((await f.views.frame('alice',f.session.access)).image).toEndWith(Buffer.from('new').toString('base64'));
 }finally{await f.views.dispose();}
});
test('the host checks operator status for every desktop login, even after advertising availability',async()=>{
 let role='operator',started=false;
 const api={onFrontendMessage:()=>()=>{},users:{getRole:async(user:string)=>{expect(user).toBe('alice');return role;}}};
 const host=createExtension(api,{source:async(_user,path)=>{if(path==='/accounts')return {accounts:[]};started=true;throw Error('Unexpected request');},status:async()=>({}),users:()=>[],dispose:async()=>{}});
 try{
  expect((await host.dispatch('alice','accounts',{})).desktopLogin).toBe(true);
  role='user';
  await expect(host.dispatch('alice','start',{operation:'janitor-login',desktopLogin:true,role:'operator'})).rejects.toThrow('operator');
  expect(started).toBe(false);
 }finally{await host.dispose();}
});
test('all direct-source remote logins attach only after verification and before navigation',async()=>{
 for(const source of ['chub','saucepan','datacat'] as const){
  const events:string[]=[];let closed=false;
  const access=new SourceAccess(mkdtempSync(join(tmpdir(),'remote-direct-')),{get:async()=>null,put:async()=>{throw Error('Unexpected write');},fetch:async()=>{throw Error('Unexpected network');},launch:async(_dir,options)=>{expect(options.headless).toBe(true);return {route:async()=>{},pages:()=>[{goto:async()=>{events.push('navigate');throw Error('Fixture stop');}}],close:async()=>{closed=true;}};},verify:async()=>{events.push('verify');}});
  try{await expect(access.login(source,()=>{},{attach:async()=>{events.push('attach');}})).rejects.toThrow('Fixture stop');expect(events).toEqual(['verify','attach','navigate']);expect(closed).toBe(true);}finally{await access.close();}
 }
});

test('a blank popup preserves the form and switches only once a destination is available',async()=>{
 const f=fixture(),access=f.session.access;
 let url='about:blank',onPage!:(page:any)=>void;
 const popup={...f.page,url:()=>url},open=[f.page];
 const read=()=>f.views.frame('alice',access);
 try{
  await f.session.hook.attach({...f.context,pages:()=>open,on:(_:string,fn:typeof onPage)=>{onPage=fn;}});
  const original=await read();
  open.push(popup);onPage(popup);f.advance(1000);
  const held=await read();expect(held.pageId).toBe(original.pageId);expect(held.tabs).toHaveLength(1);
  const tap={kind:'tap',frameId:held.id,x:.5,y:.5};
  await f.views.input('alice',access,tap);
  url='https://saucepan.ai/verify';const next=await read();
  expect(next.ready).toBe(true);expect(next.pageId).not.toBe(original.pageId);expect(next.tabs).toHaveLength(2);
  await expect(f.views.input('alice',access,tap)).rejects.toThrow('page changed');
  await f.views.input('alice',access,{kind:'select',pageId:original.pageId});
  expect((await read()).pageId).toBe(original.pageId);
  open.pop();expect((await read()).tabs).toHaveLength(1);
 }finally{await f.views.dispose();}
});
