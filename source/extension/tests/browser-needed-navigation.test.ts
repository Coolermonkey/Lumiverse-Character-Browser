import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from '../src/frontend-native';
import {savedAccountStatus,type AccountStatus} from '../shared/accounts';

test('installed browser waits for Janitor sign-in without loading placeholders, then loads once',async()=>{
 const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
 const root=document.createElement('div');document.body.append(root);
 let activate=()=>{},sequence=0,saved:AccountStatus|undefined;
 const calls:any[]=[],listeners=new Set<(value:any)=>void>();
 const cleanup=setup({uuid:{v4:()=>String(++sequence)},dom:{addStyle:()=>()=>{}},
  ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>root.remove()})},
  onBackendMessage:(fn:any)=>{listeners.add(fn);return()=>listeners.delete(fn);},
  sendToBackend:(message:any)=>{calls.push(message);queueMicrotask(()=>{
   let data:any={};
   if(message.command==='helper-status')data={connected:true,browserReady:true,browserSetup:{status:'idle'}};
   if(message.command==='browser-welcome')data={dismissed:true};
   if(message.command==='state')data={filters:{includeNsfw:true}};
   if(message.command==='accounts')data={accounts:[savedAccountStatus('janitor',saved)]};
   if(message.command==='list')data={captures:[]};
   if(message.command==='start')data={id:message.id,status:'done',catalog:{...message.args,cards:[{id:'a',name:'Loaded',tags:[],nsfw:false}],hasMore:false}};
   for(const listener of listeners)listener({...message,data});
  });}
 } as any);
 const settle=()=>Bun.sleep(25);
 const janitorStarts=()=>calls.filter(c=>c.command==='start'&&c.args.operation==='browse');
 try{
  activate();await settle();
  const panel=root.querySelector<HTMLElement>('#pulls-panel-janitor')!,search=panel.querySelector<HTMLInputElement>('input[type=search]')!;
  const skeleton=panel.querySelector<HTMLElement>('.catalog-skeletons')!,catalog=panel.querySelector<HTMLElement>('.catalog')!;
  const badge=root.querySelector<HTMLElement>('.source-account-status')!;
  expect(badge.textContent).toBe('Signed out');expect(badge.dataset.tone).toBe('danger');
  const logout=root.querySelector<HTMLButtonElement>('[aria-label="Sign out of JanitorAI"]')!;
  expect(logout.hidden).toBe(true);
  function expectWaitingForSignIn(){
   expect(search.disabled).toBe(true);expect(search.form!.inert).toBe(true);
   expect(panel.querySelector<HTMLButtonElement>('.compact-options')!.disabled).toBe(true);
   expect(skeleton.hidden).toBe(true);expect(catalog.getAttribute('aria-busy')).toBe('false');
   expect([...panel.querySelectorAll('[aria-live]')].some(el=>el.textContent?.includes('Loading'))).toBe(false);
   const login=[...panel.querySelectorAll<HTMLButtonElement>('.browse-setup button')].find(b=>b.textContent==='Sign in to JanitorAI')!;
   expect(login.hidden).toBe(false);expect(login.disabled).toBe(false);
  }
  expectWaitingForSignIn();expect(janitorStarts()).toHaveLength(0);
  for(const state of ['unknown','signed_out','expired','error'] as const){
   saved={source:'janitor',state,checkedAt:1};activate();await settle();
   root.querySelector<HTMLButtonElement>('#pulls-tab-recent')!.click();root.querySelector<HTMLButtonElement>('#pulls-tab-browse')!.click();
   // Even a synthetic form submission cannot queue a request before sign-in.
   search.form!.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}) as any);
   await settle();expectWaitingForSignIn();expect(janitorStarts()).toHaveLength(0);
  }
  badge.click();await settle();expect(root.querySelector<HTMLElement>('.account-dropdown')!.hidden).toBe(false);
  expect(root.querySelector<HTMLButtonElement>('[data-source=janitor] .account-login')!.disabled).toBe(false);
  root.querySelector<HTMLButtonElement>('#pulls-tab-saucepan')!.click();await settle();
  expect(root.querySelector('#pulls-panel-saucepan .catalog-card h3')?.textContent).toBe('Loaded');
  root.querySelector<HTMLButtonElement>('#pulls-tab-janitor')!.click();await settle();expectWaitingForSignIn();
  saved={source:'janitor',state:'signed_in',checkedAt:2};activate();await settle();
  expect(search.disabled).toBe(false);expect(panel.querySelector<HTMLElement>('.browse-setup')!.hidden).toBe(true);
  expect(logout.hidden).toBe(false);
  expect(panel.querySelector('.catalog-card h3')?.textContent).toBe('Loaded');expect(janitorStarts()).toHaveLength(1);
  expect(badge.textContent).toBe('Signed in');expect(badge.dataset.tone).toBe('success');
 }finally{cleanup();(globalThis as any).document=previous;await w.happyDOM.close();}
});

test('missing browser disables only Janitor search, links to Settings, and recovers after installation',async()=>{
 const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
 const root=document.createElement('div');document.body.append(root);
 let activate=()=>{},sequence=0,ready=false,signedIn=false;
 const calls:any[]=[],listeners=new Set<(value:any)=>void>();
 const cleanup=setup({uuid:{v4:()=>String(++sequence)},dom:{addStyle:()=>()=>{}},
  ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>root.remove()})},
  onBackendMessage:(fn:any)=>{listeners.add(fn);return()=>listeners.delete(fn);},
  sendToBackend:(message:any)=>{calls.push(message);queueMicrotask(()=>{
   let data:any={};
   if(message.command==='helper-status')data={connected:true,browserReady:ready,browserSetup:{status:'idle'}};
   if(message.command==='browser-welcome')data={dismissed:true};
   if(message.command==='state')data={filters:{includeNsfw:true}};
   if(message.command==='accounts')data={accounts:[{source:'janitor',state:signedIn?'signed_in':'signed_out'}]};
   if(message.command==='list')data={captures:[]};
   if(message.command==='start')data={id:message.id,status:'done',catalog:{...message.args,cards:[{id:'a',name:'Loaded',tags:[],nsfw:false}],hasMore:false}};
   for(const listener of listeners)listener({...message,data});
  });}
 } as any);
 const settle=()=>Bun.sleep(25);
 try{
  activate();await settle();
  const panel=root.querySelector<HTMLElement>('#pulls-panel-janitor')!,search=panel.querySelector<HTMLInputElement>('input[type=search]')!;
  const notice=panel.querySelector<HTMLElement>('.browse-setup')!;
  expect(search.disabled).toBe(true);expect(search.form!.inert).toBe(true);
  expect(panel.querySelector<HTMLButtonElement>('.compact-options')!.disabled).toBe(true);
  expect(notice.previousElementSibling).toBe(panel.querySelector('.browse-controls'));
  expect(notice.hidden).toBe(false);expect(root.querySelector('[aria-label="Card source"]')!.hasAttribute('disabled')).toBe(false);
  expect(root.querySelector('.source-account-status')!.textContent).toBe('Browser needed');
  expect(calls.some(c=>c.command==='start'&&c.args.operation==='browse')).toBe(false);
  const link=[...notice.querySelectorAll('button')].find(b=>b.textContent==='Open Settings')!;link.click();
  const settings=root.querySelector<HTMLElement>('#pulls-panel-filters')!;
  expect(settings.hidden).toBe(false);
  expect(settings.querySelector('.browser-integration-attention')).not.toBeNull();
  expect(document.activeElement?.textContent).toBe('Set up browser');
  expect(document.querySelector<HTMLElement>('.browser-onboarding')!.hidden).toBe(true);
  root.querySelector<HTMLButtonElement>('#pulls-tab-recent')!.click();expect(root.querySelector<HTMLElement>('#pulls-panel-recent')!.hidden).toBe(false);
  root.querySelector<HTMLButtonElement>('#pulls-tab-saucepan')!.click();await settle();
  expect(root.querySelector<HTMLInputElement>('#pulls-panel-saucepan input[type=search]')!.disabled).toBe(false);
  expect(root.querySelector('#pulls-panel-saucepan .catalog-card h3')?.textContent).toBe('Loaded');
  root.querySelector<HTMLButtonElement>('#pulls-tab-janitor')!.click();await settle();expect(search.disabled).toBe(true);
  // A saved account does not authorize requests until the browser is available.
  signedIn=true;activate();await settle();expect(search.disabled).toBe(true);
  expect(calls.some(c=>c.command==='start'&&c.args.operation==='browse')).toBe(false);
  ready=true;activate();await settle();
  expect(search.disabled).toBe(false);expect(search.form!.inert).toBe(false);expect(notice.hidden).toBe(true);
  expect(panel.querySelector('.catalog-card h3')?.textContent).toBe('Loaded');
  expect(calls.filter(c=>c.command==='start'&&c.args.operation==='browse')).toHaveLength(1);
  expect(calls.some(c=>c.command==='helper-setup-browser')).toBe(false);
 }finally{cleanup();(globalThis as any).document=previous;await w.happyDOM.close();}
});
