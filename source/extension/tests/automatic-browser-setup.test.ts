import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from '../src/frontend-native';

test('real frontend waits for explicit install, shares progress with settings and keeps unsigned-in browsing idle',async()=>{
 const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
 const root=document.createElement('div');document.body.append(root);
 let activate=()=>{},sequence=0,installs=0,browseStarts=0,ready=false,installing=false;
 const listeners=new Set<(value:any)=>void>();
 const cleanup=setup({uuid:{v4:()=>String(++sequence)},dom:{addStyle:()=>()=>{}},
  ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>root.remove()})},
  onBackendMessage:(fn:any)=>{listeners.add(fn);return()=>listeners.delete(fn);},
  sendToBackend:(message:any)=>queueMicrotask(()=>{
   let data:any={};
   if(message.command==='helper-status')data={connected:true,browserReady:ready,version:'fixture',browserSetup:{status:installing?'installing':'idle'}};
   if(message.command==='helper-setup-browser'){installs++;installing=true;data={browserReady:false,browserSetup:{status:'installing'}};}
   if(message.command==='accounts')data={accounts:[{source:'janitor',state:'unknown'}]};
   if(message.command==='list')data={captures:[]};
   if(message.command==='start'&&message.args.operation==='browse')browseStarts++;
   for(const listener of listeners)listener({...message,data});
  })
 } as any);
 try{
  await Bun.sleep(20);expect(installs).toBe(0);
  activate();activate();await Bun.sleep(20);expect(installs).toBe(0);expect(browseStarts).toBe(0);
  const install=[...document.querySelectorAll<HTMLButtonElement>('.browser-onboarding button')].find(b=>b.textContent==='Install browser')!;install.click();await Bun.sleep(20);expect(installs).toBe(1);
  const settings=root.querySelector('#pulls-panel-filters')!;
  expect(settings.textContent).toContain('Installation in progress');
  expect(document.querySelector('.browser-onboarding')?.textContent).toContain('Preparing download');
  ready=true;installing=false;activate();await Bun.sleep(20);
  expect(installs).toBe(1);expect(settings.textContent).toContain('Ready · fixture');
  expect(root.querySelector('.browse-setup')?.textContent).toContain('Sign in to browse JanitorAI');expect(browseStarts).toBe(0);
 }finally{cleanup();(globalThis as any).document=previous;await w.happyDOM.close();}
});
