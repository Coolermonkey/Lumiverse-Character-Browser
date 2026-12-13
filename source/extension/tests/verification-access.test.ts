import {test,expect} from 'bun:test';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SourceAccess,allowVerificationRequest} from '../shared/source-access';

test('every source browser uses a separate Camoufox profile and fails closed before navigation when its guard fails',async()=>{
 const previous=process.env.CARD_PULLS_BROWSER;delete process.env.CARD_PULLS_BROWSER;
 try{
  for(const [method,source] of [['login','chub'],['login','saucepan'],['login','datacat'],['connect','saucepan'],['connect','datacat']] as const){
   let closed=false,navigated=false,verified=false;
   const access=new SourceAccess(mkdtempSync(join(tmpdir(),'all-camoufox-')),{get:async()=>JSON.stringify({token:'fixture'}),put:async()=>{throw Error('No credential writes expected');},fetch:async()=>{throw Error('No source requests expected');},launch:async directory=>{
    expect(directory.endsWith(source+'-camoufox')).toBe(true);
    return {route:async()=>{},routeWebSocket:async()=>{throw Error('Chromium hook called');},pages:()=>[{goto:async()=>{navigated=true;}}],close:async()=>{closed=true;}};
   },verify:async()=>{verified=true;throw Error('Guard failed');}});
   try{
    const run=method==='login'?access.login(source,()=>{}):access.connect(source,'11111111-1111-1111-1111-111111111111',()=>{});
    await expect(run).rejects.toThrow('Guard failed');expect(verified).toBe(true);expect(navigated).toBe(false);expect(closed).toBe(true);
   }finally{await access.close();}
  }
 }finally{if(previous===undefined)delete process.env.CARD_PULLS_BROWSER;else process.env.CARD_PULLS_BROWSER=previous;}
});

test('obsolete Chromium configuration stops before launching or creating a source session',async()=>{
 const previous=process.env.CARD_PULLS_BROWSER;process.env.CARD_PULLS_BROWSER='chromium';
 const unexpected=async()=>{throw Error('Unexpected operation');};
 const access=new SourceAccess(mkdtempSync(join(tmpdir(),'obsolete-browser-')),{get:unexpected,put:unexpected,fetch:unexpected,launch:unexpected});
 try{
  await expect(access.login('saucepan',()=>{})).rejects.toThrow('Camoufox only');
  await expect(access.connect('datacat','11111111-1111-1111-1111-111111111111',()=>{})).rejects.toThrow('Camoufox only');
 }finally{if(previous===undefined)delete process.env.CARD_PULLS_BROWSER;else process.env.CARD_PULLS_BROWSER=previous;await access.close();}
});

test('human access windows reject local and unrelated targets for all methods',()=>{
 for(const source of ['saucepan','datacat'] as const){
  for(const url of ['https://127.1/','https://192.168.1.1/','https://[::1]/','https://router.local/','https://user:pass@'+source+'.'+(source==='datacat'?'run':'ai')+'/','https://datacat.run:7860/','https://datacat.run.attacker.example/','https://unrelated.example/tracker','http://datacat.run/']){
   for(const method of ['GET','HEAD','OPTIONS','POST'])expect(allowVerificationRequest(source,url,method)).toBe(false);
  }
  expect(allowVerificationRequest(source,'https://challenges.cloudflare.com/turnstile/v0/api.js','GET')).toBe(true);
  expect(allowVerificationRequest(source,'https://challenges.cloudflare.com/cdn-cgi/challenge-platform/fixture','POST')).toBe(true);
  expect(allowVerificationRequest(source,'https://fonts.gstatic.com/font.woff2','GET')).toBe(true);
 }
 expect(allowVerificationRequest('datacat','https://datacat.run/api/character-downloads/turnstile/status?characterId=fixture','GET')).toBe(true);
 expect(allowVerificationRequest('datacat','https://datacat.run/api/character-downloads/turnstile/verify','POST')).toBe(true);
 expect(allowVerificationRequest('saucepan','https://saucepan.ai/api/v1/auth/sign_in_password','POST')).toBe(true);
 expect(allowVerificationRequest('datacat','https://datacat.run/api/character/retrieval-v2','POST')).toBe(false);
});

test('Datacat verifies its browser guard before navigation and keeps a separate Firefox profile',async()=>{
 const original=process.env.CARD_PULLS_BROWSER;process.env.CARD_PULLS_BROWSER='camoufox';
 let closed=false,navigated=false,verified=false,profile='';
 const context={route:async()=>{},routeWebSocket:async()=>{throw Error('Firefox must not use this hook');},addInitScript:async()=>{},pages:()=>[{goto:async()=>{navigated=true;}}],close:async()=>{closed=true;}};
 const access=new SourceAccess(mkdtempSync(join(tmpdir(),'verification-guard-')),{get:async()=>JSON.stringify({token:'fixture'}),put:async()=>{},fetch:async()=>{throw Error('No source requests expected');},launch:async(directory,options)=>{profile=directory;expect(options.acceptDownloads).toBe(false);expect(options.headless).toBe(false);return context;},verify:async()=>{verified=true;throw Error('Guard failed');}});
 try{await expect(access.connect('datacat','11111111-1111-1111-1111-111111111111',()=>{})).rejects.toThrow('Guard failed');expect(profile.endsWith('datacat-camoufox')).toBe(true);expect(verified).toBe(true);expect(navigated).toBe(false);expect(closed).toBe(true);}
 finally{if(original===undefined)delete process.env.CARD_PULLS_BROWSER;else process.env.CARD_PULLS_BROWSER=original;await access.close();}
});

test('verification may hand a document back to its exact source page without opening general POST access',()=>{
 const path='/characters/recent/11111111-1111-1111-1111-111111111111',url='https://datacat.run'+path+'?__cf_chl_f_tk=fixture';
 expect(allowVerificationRequest('datacat',url,'POST',path)).toBe(true);
 expect(allowVerificationRequest('datacat',url,'POST')).toBe(false);
 expect(allowVerificationRequest('datacat',url,'DELETE',path)).toBe(false);
 expect(allowVerificationRequest('datacat',url.replace('11111111-','22222222-'),'POST',path)).toBe(false);
 expect(allowVerificationRequest('datacat',url.replace('datacat.run','elsewhere.example'),'POST',path)).toBe(false);
 expect(allowVerificationRequest('datacat','https://datacat.run/api/character/retrieval-v2','POST','/api/character/retrieval-v2')).toBe(false);
 expect(allowVerificationRequest('saucepan','https://saucepan.ai/sign-in?__cf_chl_f_tk=fixture','POST','/sign-in')).toBe(true);
 expect(allowVerificationRequest('saucepan','https://saucepan.ai/api/v1/chat/text-stream','POST','/api/v1/chat/text-stream')).toBe(false);
});

test('a rejected human verification reports a safe reason and never stores success',async()=>{
 let response:(r:any)=>Promise<void>=async()=>{},closed=false,writes=0;
 const messages:string[]=[];
 const page={on:()=>{},goto:async()=>{await response({url:()=> 'https://datacat.run/api/character-downloads/turnstile/verify',ok:()=>false,json:async()=>({success:false,error:'TURNSTILE_INVALID',token:'must-not-appear'})});closed=true;}};
 const access=new SourceAccess(mkdtempSync(join(tmpdir(),'verification-error-')),{get:async()=>JSON.stringify({token:'fixture'}),put:async()=>{writes++;},fetch:async()=>{throw Error('No network');},launch:async()=>({route:async()=>{},routeWebSocket:async()=>{},addInitScript:async()=>{},pages:()=>closed?[]:[page],on:(_e:string,fn:any)=>{response=fn;},close:async()=>{closed=true;}})});
 try{await expect(access.connect('datacat','11111111-1111-1111-1111-111111111111',m=>messages.push(m))).rejects.toThrow('TURNSTILE_INVALID');expect(writes).toBe(0);expect(messages.join(' ')).not.toContain('must-not-appear');expect(messages.join(' ')).toContain('did not accept');}finally{await access.close();}
});
