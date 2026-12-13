import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {DatacatClient} from '../shared/datacat-client';
import {datacatAccount} from '../src/datacat-account';
const id='12345678-1234-4234-8123-123456789abc';
test('verification UI shows server expiry, updates expired state, and keeps account linking separate',async()=>{
  const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
  let panel:ReturnType<typeof datacatAccount>|undefined,refreshes=0;
  try{
    const root=document.createElement('div');panel=datacatAccount(root,async()=>({}),async()=>{refreshes++;});
    panel.show({configured:true,linked:true,official:true,verificationExpiresAt:new Date(Date.now()+600000).toISOString()});
    expect(root.querySelector('.datacat-verification')!.textContent).toContain('Downloads verified until');
    panel.show({configured:true,linked:true,official:true,verificationExpiresAt:new Date(Date.now()-1).toISOString()});
    expect(root.querySelector('.datacat-verification')!.textContent).toContain('verification expired');expect(panel.linked()).toBe(true);
    w.document.dispatchEvent(new w.Event('visibilitychange'));expect(refreshes).toBe(1);
    panel.show({configured:true,linked:true,official:true,verificationExpiresAt:null});expect(root.querySelector('.datacat-verification')!.textContent).toContain('No active');
  }finally{panel?.dispose();(globalThis as any).document=old;await w.happyDOM.close();}
});
test('custom-client account linking resumes from encrypted client storage with private device code intact',async()=>{
  let stored='',now=100000;
  const io={get:async()=>stored||null,put:async(_:string,value:string)=>{stored=value;},fetch:async(url:string,options:any)=>{
    if(url.endsWith('/account-links'))return Response.json({linkId:id,deviceCode:'private-device',authorizationUriComplete:'https://datacat.run/client-link?code=public',interval:1});
    if(url.endsWith('/token')){expect(JSON.parse(options.body).deviceCode).toBe('private-device');return Response.json({accountState:'logged_in',account:{username:'Sample'},accessToken:'private-token'});}
    return Response.json({success:true,characters:[]});
  }};
  const first=new DatacatClient(io,()=>now);await first.action('configure',{clientId:'approved-test'});await first.action('account',{});
  const replacement=new DatacatClient(io,()=>now);const settings=await replacement.settings();
  expect(settings.pending?.id).toBe(id);expect(JSON.stringify(settings)).not.toContain('private-device');
  now+=1100;expect(await replacement.action('poll',{id})).toMatchObject({account:{state:'signed_in'}});
  expect(JSON.parse(stored).token).toBe('private-token');
});
test('phone controls restore a pending link and retain it through a temporary polling error',async()=>{
  const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
  let panel:any,shouldFail=true,polls=0;
  const pending={id,flow:'verification' as const,url:'https://datacat.run/client-verify?code=example',expires:Date.now()+60000,interval:3000};
  try{
    const root=document.createElement('div');
    panel=datacatAccount(root,async action=>{
      expect(action).toBe('poll');polls++;
      if(shouldFail)throw Object.assign(Error('Network unavailable'),{retryable:true});
      return {verified:true};
    },async()=>{});
    panel.show({configured:true,linked:true,official:true,pending});
    expect(root.querySelector('.datacat-open')!.getAttribute('href')).toBe(pending.url);
    w.document.dispatchEvent(new w.Event('visibilitychange'));await new Promise(r=>setTimeout(r,10));
    expect(polls).toBe(1);expect(root.querySelector('.datacat-open')!.getAttribute('href')).toBe(pending.url);
    shouldFail=false;w.document.dispatchEvent(new w.Event('visibilitychange'));await new Promise(r=>setTimeout(r,10));
    expect(root.textContent).toContain('Downloads verified');expect(root.querySelector('.datacat-open')!.getAttribute('href')).toBeNull();
  }finally{panel?.dispose();(globalThis as any).document=old;await w.happyDOM.close();}
});
