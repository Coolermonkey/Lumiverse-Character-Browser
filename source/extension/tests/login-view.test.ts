import {test,expect} from 'bun:test';
import {createLoginViews,loginPageAllowed} from '../shared/login-view';
import {allowLoginRequest} from '../shared/basic-engine';
import {NativeExtractor} from '../shared/basic-engine';
import {SourceAccess} from '../shared/source-access';
import {mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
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
test('Janitor remote sign-in starts headless and attaches after its request guard',async()=>{
 const events:string[]=[];let options:any,mode:any;
 const extractor=new NativeExtractor(mkdtempSync(join(tmpdir(),'remote-janitor-')),{capture:{BrowserManager:class{constructor(value:any){options=value;}async withBrowser(fn:any,value:any){mode=value.mode;return fn({route:async()=>{events.push('guard');}});}},openLogin:async()=>{events.push('login');throw Error('Fixture stop');}}} as any);
 await expect(extractor.login({attach:async()=>{events.push('attach');}})).rejects.toThrow('Fixture stop');
 expect(options.skipInitialNavigation).toBe(true);expect(mode).toBe('remote-login');expect(events).toEqual(['guard','attach','login']);
});
test('all direct-source remote logins attach only after verification and before navigation',async()=>{
 for(const source of ['chub','saucepan','datacat'] as const){
  const events:string[]=[];let closed=false;
  const access=new SourceAccess(mkdtempSync(join(tmpdir(),'remote-direct-')),{get:async()=>null,put:async()=>{throw Error('Unexpected write');},fetch:async()=>{throw Error('Unexpected network');},launch:async(_dir,options)=>{expect(options.headless).toBe(true);return {route:async()=>{},pages:()=>[{goto:async()=>{events.push('navigate');throw Error('Fixture stop');}}],close:async()=>{closed=true;}};},verify:async()=>{events.push('verify');}});
  try{await expect(access.login(source,()=>{},{attach:async()=>{events.push('attach');}})).rejects.toThrow('Fixture stop');expect(events).toEqual(['verify','attach','navigate']);expect(closed).toBe(true);}finally{await access.close();}
 }
});
