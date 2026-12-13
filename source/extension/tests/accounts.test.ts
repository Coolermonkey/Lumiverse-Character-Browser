import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {profileStatus,accountStatus,hasConfirmedJanitorSession,savedAccountStatus,type AccountStatus} from '../shared/accounts';
import {SourceAccess,allowVerificationRequest} from '../shared/source-access';
import {accountErrorMessage,createAccountPanel,createAccountIndicator} from '../src/account-panel';
import {NativeExtractor} from '../shared/basic-engine';
import {savedAccountStatus as nativeSavedAccountStatus} from '../../helper/src/services/card-pulls/accounts';

test('fresh accounts are signed out while saved sessions and failed checks retain their state',()=>{
 for(const read of [savedAccountStatus,nativeSavedAccountStatus]){
  for(const source of ['janitor','chub','saucepan','datacat'] as const){
   expect(read(source).state).toBe('signed_out');
   for(const state of ['signed_in','signed_out','error','unknown','verification_required'] as const){
    const saved=accountStatus(source,state);expect(read(source,saved)).toEqual(saved);
   }
  }
  expect(read('janitor',{...accountStatus('janitor','expired'),confirmedSession:true}).state).toBe('expired');
  expect(read('janitor',accountStatus('janitor','expired')).state).toBe('signed_out');
 }
});

test('a Chub token from the external Google login is validated before replacing the saved account',async()=>{
  const stored=new Map<string,string>(),requests:any[]=[];
  let accepted=false;
  const access=new SourceAccess('unused',{get:async key=>stored.get(key)||null,put:async(key,value)=>{stored.set(key,value);},fetch:async(url,options)=>{
    requests.push({url,options});
    return accepted?Response.json({user_name:'Chub fixture'}):new Response('',{status:401});
  }});
  stored.set('card_pulls_chub_session','previous');
  await expect(access.linkChub('invalid\ninput')).rejects.toThrow('Enter the token');
  expect(requests).toHaveLength(0);
  await expect(access.linkChub('fixture-rejected')).rejects.toThrow('rejected');
  expect(stored.get('card_pulls_chub_session')).toBe('previous');
  accepted=true;
  const status=await access.linkChub('fixture-valid');
  expect(status).toMatchObject({source:'chub',state:'signed_in',username:'Chub fixture'});
  expect(JSON.stringify(status)).not.toContain('fixture-valid');
  expect(requests.at(-1)).toMatchObject({url:'https://gateway.chub.ai/api/account?tokens=false',options:{method:'GET',allowedOrigins:['https://gateway.chub.ai'],headers:{'CH-API-KEY':'fixture-valid'}}});
  expect(JSON.parse(stored.get('card_pulls_chub_session')!)).toMatchObject({token:'fixture-valid'});
});

test('each account has a named sign-out button and ignores a second tap while pending',async()=>{
  const w=new Window(),before=globalThis.document;(globalThis as any).document=w.document;
  const calls:string[]=[];let finish!:()=>void;
  const root=document.createElement('div');
  const panel=createAccountPanel(root,{login:async()=>{},check:async()=>{},signOut:async site=>{
    calls.push(site);await new Promise<void>(resolve=>{finish=resolve;});
  }});
  try{
    for(const site of ['janitor','chub','saucepan','datacat']){
      const button=root.querySelector<HTMLButtonElement>('[data-source="'+site+'"] button[aria-label^="Sign out of "]')!;
      button.click();button.click();expect(button.disabled).toBe(true);
      finish();await new Promise(resolve=>setTimeout(resolve,0));expect(button.disabled).toBe(false);
    }
    expect(calls).toEqual(['janitor','chub','saucepan','datacat']);
  }finally{panel.dispose();(globalThis as any).document=before;await w.happyDOM.close();}
});

test('Google connection opens the official Chub token page and clears the submitted token',async()=>{
  const w=new Window(),before=globalThis.document;(globalThis as any).document=w.document;
  const root=document.createElement('div');document.body.append(root);let submitted='';
  const panel=createAccountPanel(root,{login:async()=>{},check:async()=>{},linkChub:async token=>{submitted=token;}});
  try{
    const box=root.querySelector('[data-source=chub]')!;
    expect(box.querySelector('summary')!.textContent).toBe('Sign in another way?');
    expect(box.querySelector('a')!.href).toBe('https://chub.ai/my_stages?active=tokens');
    expect(box.querySelector('a')!.target).toBe('_blank');
    const input=box.querySelector('input')!;expect(input.type).toBe('password');
    input.value='fixture-token';box.querySelector('form')!.dispatchEvent(new w.Event('submit',{cancelable:true}) as any);
    await Promise.resolve();expect(submitted).toBe('fixture-token');expect(input.value).toBe('');
    expect(box.textContent).toContain('Chub.ai account connected.');
  }finally{panel.dispose();(globalThis as any).document=before;await w.happyDOM.close();}
});

test('account menu survives touch focus changes and scrolling, and consumes outside card taps',async()=>{
 const w=new Window(),before=globalThis.document;(globalThis as any).document=w.document;
 const host=document.createElement('div'),dropdown=document.createElement('section'),card=document.createElement('button');
 document.body.append(host,dropdown,card);let opened=0,links=0;
 card.onclick=()=>{opened++;};
 const link=document.createElement('a');link.href='https://chub.ai/';link.onclick=e=>{e.preventDefault();links++;};dropdown.append(link);
 const indicator=createAccountIndicator(host,dropdown,()=>{},()=>{});
 try{
  indicator.open();
  link.dispatchEvent(new w.PointerEvent('pointerdown',{bubbles:true,composed:true}) as any);
  document.body.dispatchEvent(new w.FocusEvent('focusin',{bubbles:true,composed:true}) as any);
  expect(indicator.isOpen()).toBe(true);link.click();expect(links).toBe(1);expect(indicator.isOpen()).toBe(true);
  card.dispatchEvent(new w.PointerEvent('pointerdown',{bubbles:true}) as any);
  card.dispatchEvent(new w.PointerEvent('pointercancel',{bubbles:true}) as any);
  expect(indicator.isOpen()).toBe(true);
  card.dispatchEvent(new w.PointerEvent('pointerdown',{bubbles:true}) as any);card.click();
  expect(indicator.isOpen()).toBe(false);expect(opened).toBe(0);card.click();expect(opened).toBe(1);
  indicator.open();card.dispatchEvent(new w.KeyboardEvent('keyup',{key:'Tab',bubbles:true}) as any);expect(indicator.isOpen()).toBe(false);
  indicator.open();indicator.dispose();card.click();expect(opened).toBe(2);
 }finally{indicator.dispose();(globalThis as any).document=before;await w.happyDOM.close();}
});

test('connecting a Chub token prevents overlapping password login and sign-out and releases on error',async()=>{
 const w=new Window(),before=globalThis.document;(globalThis as any).document=w.document;
 const root=document.createElement('div');document.body.append(root);let reject!:(error:Error)=>void,links=0,other=0;
 const panel=createAccountPanel(root,{login:async()=>{other++;},signOut:async()=>{other++;},check:async()=>{},linkChub:async()=>{links++;await new Promise<void>((_,r)=>{reject=r;});}});
 try{
  panel.select('chub');const box=root.querySelector('[data-source=chub]')!,input=box.querySelector('input')!,form=box.querySelector('form')!;
  input.value='fixture';form.dispatchEvent(new w.Event('submit',{cancelable:true}) as any);
  for(const button of box.querySelectorAll<HTMLButtonElement>('button'))button.click();
  expect(links).toBe(1);expect(other).toBe(0);expect(form.textContent).toContain('Connecting…');
  reject(Error('Token rejected'));await new Promise(r=>setTimeout(r,0));
  expect(form.textContent).toContain('Token rejected');expect(box.querySelectorAll('button:disabled').length).toBe(0);
 }finally{panel.dispose();(globalThis as any).document=before;await w.happyDOM.close();}
});

test('account responses distinguish authenticated, anonymous, expired, gated and temporarily unavailable',()=>{
 for(const source of ['janitor','chub','saucepan'] as const){
  const result=profileStatus(source,200,{user:{user_name:'Fixture',email:'private',token:'secret'}});
  expect(result).toMatchObject({source,state:'signed_in',username:'Fixture'});expect(JSON.stringify(result)).not.toMatch(/secret|private/);
  expect(profileStatus(source,401,{}).state).toBe('expired');expect(profileStatus(source,403,{}).state).toBe('verification_required');
  for(const code of [429,500,503])expect(profileStatus(source,code,{}).state).toBe('error');
 }
 expect(profileStatus('datacat',200,{success:true,valid:true,user:{username:'Cat'}})).toMatchObject({state:'signed_in',username:'Cat'});
 expect(profileStatus('datacat',200,{valid:false,reason:'anonymous'}).state).toBe('guest');
 expect(profileStatus('datacat',200,{valid:false,reason:'expired'}).state).toBe('expired');
 expect(profileStatus('chub',200,{user_name:'default_user'}).state).not.toBe('signed_in');
 expect(accountStatus('chub','expired','Old username')).not.toHaveProperty('username');
});

test('Chub login permits its account form and rejects generation, billing and API-key creation',()=>{
 expect(allowVerificationRequest('chub','https://gateway.chub.ai/authentication/login','POST')).toBe(true);
 expect(allowVerificationRequest('chub','https://gateway.chub.ai/api/account?tokens=false','GET')).toBe(true);
 for(const path of ['/api/account/tokens/core','/api/core/chats','/live','/api/subscribe'])expect(allowVerificationRequest('chub','https://gateway.chub.ai'+path,'POST')).toBe(false);
 for(const url of ['https://127.0.0.1/','http://chub.ai/','https://chub.ai.evil.example/','https://chub.ai:7860/'])expect(allowVerificationRequest('chub',url,'GET')).toBe(false);
});

for(const source of ['chub','saucepan','datacat'] as const)test(source+' login stores only a confirmed account and returns no credentials',async()=>{
 const puts:any[]=[],events:any[]=[],requests:any[]=[];let closed=false,guard=false;
 const profile=source==='datacat'?{success:true,valid:true,user:{username:'Test User'}}:{username:'Test User'};
 const page={goto:async()=>{expect(guard).toBe(true);},evaluate:async()=>({token:'test-secret',device:'device'})};
 const access=new SourceAccess(mkdtempSync(join(tmpdir(),'account-test-')),{get:async()=>null,put:async(...args)=>{puts.push(args);},accountChanged:s=>events.push(s),fetch:async(url,options)=>{requests.push({url,options});return Response.json(profile);},launch:async()=>({pages:()=>[page],route:async()=>{},routeWebSocket:async()=>{},cookies:async()=>[{name:'clearance',value:'secret-cookie'}],close:async()=>{closed=true;}}),verify:async()=>{guard=true;}});
 const result=await access.login(source,()=>{});expect(result).toMatchObject({state:'signed_in',username:'Test User'});expect(puts).toHaveLength(1);expect(puts[0][0]).toBe('card_pulls_'+source+'_session');expect(closed).toBe(true);
 expect(JSON.stringify([events,result])).not.toMatch(/test-secret|secret-cookie|device/);
 const request=requests[0];expect(request.options.allowedOrigins).toEqual([new URL(request.url).origin]);if(source==='chub')expect(request.url).toContain('tokens=false');await access.close();
});

test('canceling a sign-in during the profile check keeps a late success out of the vault',async()=>{
 const {createLoginViews}=await import('../shared/login-view');
 const views=createLoginViews(),session=views.create('user','saucepan');
 let writes=0;const changes:AccountStatus[]=[];
 const page={goto:async()=>{},setViewportSize:async()=>{},evaluate:async()=>({token:'fixture'})};
 const access=new SourceAccess(mkdtempSync(join(tmpdir(),'cancel-profile-')),{
   launch:async()=>({pages:()=>[page],on:()=>{},route:async()=>{},close:async()=>{}}),verify:async()=>{},
   get:async()=>null,put:async()=>{writes++;},accountChanged:s=>changes.push(s),fetch:async()=>{
     await views.cancel('user',session.access);
     return Response.json({username:'Fixture'});
   },
 });
 try{await expect(access.login('saucepan',()=>{},session.hook)).rejects.toThrow('unavailable');expect(writes).toBe(0);expect(changes).toEqual([]);}
 finally{await access.close();await views.dispose();}
});

test('a guest token does not confirm account login and closing the window does not save it',async()=>{
 let probes=0,writes=0;
 const page={goto:async()=>{},evaluate:async()=>({token:'guest-token'})};
 const access=new SourceAccess(mkdtempSync(join(tmpdir(),'account-guest-')),{get:async()=>null,put:async()=>{writes++;},fetch:async()=>{probes++;return Response.json({valid:false,reason:'anonymous'});},launch:async()=>({pages:()=>probes?[]:[page],route:async()=>{},routeWebSocket:async()=>{},close:async()=>{}})});
 await expect(access.login('datacat',()=>{})).rejects.toThrow('window was closed');expect(writes).toBe(0);await access.close();
});

test('account checks are read-only and credential-free states do not create a guest session',async()=>{
 let requests=0;const changes:any[]=[];
 const access=new SourceAccess('',{get:async()=>null,put:async()=>{throw Error('Unexpected write');},fetch:async()=>{requests++;throw Error('offline');},accountChanged:s=>changes.push(s)});
 expect((await access.account('chub')).state).toBe('signed_out');expect((await access.account('datacat')).state).toBe('guest');expect(requests).toBe(0);
 const offline=new SourceAccess('',{get:async()=>JSON.stringify({token:'fixture'}),put:async()=>{},fetch:async()=>{throw Error('offline');}});
 expect((await offline.account('saucepan')).state).toBe('error');await access.close();await offline.close();
});

test('Chub credential requests cannot leave its API and rejection signals expired login',async()=>{
 let calls=0;const statuses:any[]=[];
 const access=new SourceAccess('',{get:async()=>JSON.stringify({token:'fixture'}),put:async()=>{},accountChanged:s=>statuses.push(s),fetch:async(url,o)=>{calls++;expect(o.allowedOrigins).toEqual(['https://api.chub.ai']);expect(o.headers.samwise).toBe('fixture');return new Response('',{status:401});}});
 await expect(access.chubJson('https://evil.example/search')).rejects.toThrow('Unsupported');expect(calls).toBe(0);
 await expect(access.chubJson('https://api.chub.ai/search')).rejects.toThrow('Log in to Chub.ai again');expect(statuses[0].state).toBe('expired');await access.close();
});

test('Chub rejects a private request after sign-out without marking the session expired',async()=>{
 const states:string[]=[];
 const access=new SourceAccess('',{get:async()=>null,put:async()=>{},accountChanged:s=>states.push(s.state),fetch:async(_url,o)=>{
  expect(o.headers.samwise).toBeUndefined();expect(o.headers['CH-API-KEY']).toBeUndefined();
  return new Response('',{status:401});
 }});
 await expect(access.chubJson('https://api.chub.ai/api/characters/fixture/private')).rejects.toThrow('Sign in to Chub.ai');
 expect(states).toEqual(['signed_out']);await access.close();
});

test('a late Chub rejection cannot overwrite a sign-out completed during the request',async()=>{
 let stored:string|null=JSON.stringify({token:'fixture'});const states:string[]=[];
 const access=new SourceAccess('',{get:async()=>stored,put:async()=>{},accountChanged:s=>states.push(s.state),fetch:async()=>{
  stored=null;return new Response('',{status:401});
 }});
 await expect(access.chubJson('https://api.chub.ai/search')).rejects.toThrow();
 expect(states).toEqual([]);await access.close();
});

test('Janitor reads the fixed profile response body and reports failed checks without claiming expiry',async()=>{
 let status=200,body=JSON.stringify({username:'Janitor User'});const events:any[]=[];
 const page={goto:async()=>({status:()=>200})};const ctx={pages:()=>[page]};
 const engine=new NativeExtractor(mkdtempSync(join(tmpdir(),'janitor-account-')),{capture:{BrowserManager:class{withBrowser(read:any){return read(ctx);}dispose(){}}},trigger:{authedFetch:async(_p:any,url:string)=>{expect(url).toBe('https://janitorai.com/hampter/profiles/mine');return {status,body};}}},60000,s=>events.push(s));
 try{expect(await engine.account()).toMatchObject({username:'Janitor User',state:'signed_in'});status=401;expect((await engine.account()).state).toBe('expired');status=200;body='<html>Gate</html>';expect((await engine.account()).state).toBe('error');}finally{await engine.closeBrowse();}
});

test('canceling a first Janitor login leaves Log in available; a confirmed session can expire across restarts',async()=>{
 const {createLoginViews}=await import('../shared/login-view');
 const views=createLoginViews(),directory=mkdtempSync(join(tmpdir(),'janitor-cancel-'));
 let status=401,saved:AccountStatus|undefined,session=views.create('fixture','janitor');
 const feed='<script>JSON.parse('+JSON.stringify(JSON.stringify({feed:{characters:[],pageSize:10}}))+')</script>';
 const page={goto:async()=>({status:()=>200}),content:async()=>feed,setViewportSize:async()=>{}};
 const makeEngine=()=>new NativeExtractor(directory,{
   capture:{BrowserManager:class{withBrowser(run:any){return run({pages:()=>[page],route:async()=>{},on:()=>{},close:async()=>{}});}dispose(){}},
     openLogin:async()=>({loggedIn:true})},
   trigger:{authedFetch:async()=>{
     if(cancelOnResponse)await views.cancel('fixture',session.access);
     return {status,body:JSON.stringify(status===200?{username:'Fixture'}:{})};
   }}
 },60000,s=>{saved=s;},undefined,hasConfirmedJanitorSession(saved));
 let cancelOnResponse=false,engine=makeEngine();
 try{
   expect((await engine.account()).state).toBe('signed_out');
   const before=saved;
   cancelOnResponse=true;status=200;
   await expect(engine.login(session.hook)).rejects.toThrow('unavailable');
   expect(saved).toBe(before);
   cancelOnResponse=false;status=401;
   expect((await engine.account()).state).toBe('signed_out');
   session=views.create('fixture','janitor');status=200;
   expect((await engine.login(session.hook)).state).toBe('signed_in');await session.finish();
   status=503;expect((await engine.account()).state).toBe('error');
   await engine.closeBrowse();engine=makeEngine();status=401;
   expect((await engine.account()).state).toBe('expired');
   session=views.create('fixture','janitor');cancelOnResponse=true;
   await expect(engine.login(session.hook)).rejects.toThrow('unavailable');
   expect(savedAccountStatus('janitor',saved).state).toBe('expired');
   saved=accountStatus('janitor','signed_out');await engine.closeBrowse();engine=makeEngine();cancelOnResponse=false;
   expect((await engine.account()).state).toBe('signed_out');
   expect(savedAccountStatus('janitor',accountStatus('janitor','expired')).state).toBe('signed_out');
   expect(hasConfirmedJanitorSession(accountStatus('janitor','signed_in'))).toBe(true);
 }finally{await engine.closeBrowse();await views.dispose();}
});

test('a 401 on Saucepan or Datacat guest browsing does not expire an account',async()=>{
 let credential:any=null;const states:string[]=[];
 const access=new SourceAccess('unused',{get:async()=>credential&&JSON.stringify(credential),
   put:async(_key,v)=>{credential=JSON.parse(v);},accountChanged:s=>states.push(s.state),
   fetch:async url=>url.endsWith('/identify')?Response.json({success:true,sessionToken:'new-guest'}):new Response('{}',{status:401})});
 try{
   await expect(access.json('saucepan','/api/v1/search','POST',{})).rejects.toThrow('Sign in to Saucepan');
   credential={kind:'account',token:'fixture'};await expect(access.json('saucepan','/api/v1/search','POST',{})).rejects.toThrow('again');
   credential={device:'legacy-guest',token:'guest'};
   expect((await access.account('datacat')).state).toBe('guest');
   await expect(access.json('datacat','/api/characters/recent-public')).rejects.toThrow('Sign in to Datacat');
   credential={kind:'account',token:'fixture'};expect((await access.account('datacat')).state).toBe('expired');
   expect(states).toEqual(['signed_out','expired','guest','guest','expired']);
 }finally{await access.close();}
});

test('account UI shows all four optional logins, safe usernames, expiry and temporary errors',async()=>{
 const w=new Window(),before=globalThis.document;(globalThis as any).document=w.document;const root=document.createElement('div');document.body.append(root);const logins:string[]=[];
 const panel=createAccountPanel(root,{login:async s=>{logins.push(s);},check:async()=>{}});
 try{expect(root.querySelectorAll('.account-card')).toHaveLength(4);panel.show([accountStatus('janitor','signed_in','<img src=x onerror=alert(1)>'),accountStatus('chub','expired'),accountStatus('saucepan','error'),accountStatus('datacat','guest')]);
  expect(root.querySelector('img')).toBeNull();expect(root.textContent).toContain('Signed in as <img');expect(root.textContent).toContain('Session expired. Sign in again.');expect(root.textContent).toContain('Could not check account status');
  const signedIn=root.querySelector<HTMLButtonElement>('[data-source=janitor] button')!;
  expect(signedIn.textContent).toBe('Signed in');expect(signedIn.disabled).toBe(true);
  for(const b of root.querySelectorAll<HTMLButtonElement>('.account-card button'))b.click();await Promise.resolve();expect(logins).toEqual(['chub','saucepan','datacat']);
  panel.busy(true);expect(root.querySelector<HTMLButtonElement>('.results-header button')!.disabled).toBe(true);
  expect([...root.querySelectorAll<HTMLButtonElement>('.account-card button:disabled')]).toEqual([signedIn]);
  panel.show([accountStatus('janitor','expired')]);expect(signedIn.disabled).toBe(false);expect(signedIn.textContent).toBe('Sign in again');
 }finally{panel.dispose();(globalThis as any).document=before;await w.happyDOM.close();}
});

test('legacy helper errors point to sign-in from Browse',()=>{
  const previousName=['Card','Pulls'].join(' ');
  expect(accountErrorMessage('Enable '+previousName+' in Settings.')).toBe('Enable Character Browser in Settings.');
  expect(accountErrorMessage('Log in to Saucepan in '+previousName+' settings.')).toBe("Sign in to Saucepan using the site's account status on Browse.");
  expect(accountErrorMessage('Log in to Saucepan in Character Browser settings.')).toBe("Sign in to Saucepan using the site's account status on Browse.");
  expect(accountErrorMessage('Open Character Browser settings to log in to JanitorAI or verify access on your Lumiverse PC.')).toBe('Open the JanitorAI account status on Browse to sign in or verify access.');
});

test('Chub sign-in accepts the current form endpoint and keeps other writes blocked',()=>{
 const origin='https://ro.chub.ai';
 expect(allowVerificationRequest('chub',origin+'/authentication/token','GET')).toBe(true);
 expect(allowVerificationRequest('chub',origin+'/authentication/login','OPTIONS')).toBe(true);
 expect(allowVerificationRequest('chub',origin+'/authentication/login','POST')).toBe(true);
 for(const path of ['/authentication/login/extra','/authentication/token','/authentication/reset','/api/account/tokens/core','/api/core/chats','/api/subscribe','/cdn-cgi/challenge-platform/']){
   expect(allowVerificationRequest('chub',origin+path,'POST')).toBe(false);
 }
 for(const host of ['http://ro.chub.ai','https://ro.chub.ai:8000','https://ro.chub.ai.example','https://other.chub.ai','https://api.chub.ai']){
   expect(allowVerificationRequest('chub',host+'/authentication/login','POST')).toBe(false);
 }
 expect(allowVerificationRequest('chub',origin+'/authentication/login','PUT')).toBe(false);
 expect(allowVerificationRequest('saucepan',origin+'/authentication/login','POST')).toBe(false);
});
