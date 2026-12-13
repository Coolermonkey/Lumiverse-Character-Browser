import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from '../src/frontend-native';

const settle=()=>Bun.sleep(30);
async function fixture(lateFailure=false){
 const win=new Window(),previous=globalThis.document;(globalThis as any).document=win.document;
 const root=document.createElement('div');document.body.append(root);
 const listeners=new Set<Function>(),messages:any[]=[];
 let activate!:()=>void,sequence=0,permission=false,browser=false,failing=false,hold=lateFailure;
 const waiting:Function[]=[];
 const cleanup=setup({
  uuid:{v4:()=>String(++sequence)},dom:{addStyle:()=>()=>{}},
  ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>root.remove()}),
   showModal:()=>{const modal=document.createElement('div');document.body.append(modal);let close=()=>{};return {root:modal,onDismiss:(fn:any)=>{close=fn;},dismiss:()=>{modal.remove();close();}};}},
  onBackendMessage:(fn:Function)=>{listeners.add(fn);return()=>listeners.delete(fn);},
  sendToBackend:(message:any)=>{
   messages.push(message);
   const denied=!permission||failing;
   const reply=()=>{
    let data:any={},error:string|undefined,code:string|undefined;
    if(message.command==='state'){
     if(denied){error='Enable Native execution for Character Browser in Lumiverse Extensions, then check again.';code='NATIVE_PERMISSION_REQUIRED';}
     else data={filters:{includeNsfw:false}};
    }
    if(message.command==='browser-welcome')data={dismissed:false};
    if(message.command==='helper-setup-browser')browser=true;
    if(['helper-status','helper-setup-browser'].includes(message.command))data={connected:permission,browserReady:browser,browserSetup:{status:'idle'}};
    if(message.command==='accounts')data={accounts:[{source:'janitor',state:'signed_out'}]};
    if(message.command==='list')data={captures:[]};
    if(message.command==='start')data={id:'login-job',status:'running',loginView:{id:'view',token:'fixture'}};
    if(message.command==='job')data={operation:'janitor-login',status:'running'};
    for(const fn of listeners)fn({...message,data,error,code});
   };
   if(message.command==='state'&&hold)waiting.push(reply);else queueMicrotask(reply);
  }
 } as any);
 const panel=root.querySelector<HTMLElement>('#pulls-panel-janitor')!;
 const menu=root.querySelector<HTMLElement>('#pulls-account-dropdown')!;
 const button=(name:string)=>[...document.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent===name)!;
 const login=menu.querySelector<HTMLButtonElement>('[data-source=janitor] .account-login')!;
 const badge=root.querySelector<HTMLButtonElement>('.source-account-status')!;
 const release=()=>{hold=false;for(const fn of waiting.splice(0))fn();};
 activate();await settle();
 return {panel,menu,badge,login,button,release,messages,
  starts:()=>messages.filter(m=>m.command==='start'&&m.args.operation==='janitor-login'),
  async install(fail=false){
   expect(panel.classList.contains('startup-failed')).toBe(!lateFailure);
   permission=true;hold=true;failing=fail;
   button('Install browser').click();await settle();
   expect(button('Continue to Character Browser').hidden).toBe(false);
   button('Continue to Character Browser').click();await settle();
  },
  async close(){cleanup();release();globalThis.document=previous;await win.happyDOM.close();}
 };
}
for(const late of [false,true])test('browser setup opens an immediate login exactly once when startup fails '+(late?'after':'before')+' installation',async()=>{
 const f=await fixture(late);
 try{
  await f.install();
  f.badge.click();f.login.click();f.login.click();await settle();
  expect(f.starts()).toHaveLength(0);
  f.release();await settle();
  expect(f.starts()).toHaveLength(1);
  expect(document.querySelectorAll('.login-view')).toHaveLength(1);
  expect(document.querySelector('.pulls-top .status.error')?.textContent??'').not.toContain('Enable Native execution');
  expect(f.panel.classList.contains('startup-failed')).toBe(false);
  expect(f.login.textContent).not.toContain('queued');
 }finally{await f.close();}
});
test('post-install refresh restores startup without login and respects a canceled request',async()=>{
 const f=await fixture();
 try{
  await f.install();
  expect(f.messages.filter(m=>m.command==='state').length).toBeGreaterThan(1);
  f.badge.click();f.login.click();f.button('Cancel request').click();
  f.release();await settle();
  expect(f.starts()).toHaveLength(0);
  expect(f.panel.classList.contains('startup-failed')).toBe(false);
  expect(f.login.disabled).toBe(false);
 }finally{await f.close();}
});
test('a persistent startup error releases queued sign-in and reports the failure without spinning',async()=>{
 const f=await fixture();
 try{
  await f.install(true);
  f.badge.click();f.login.click();f.release();await settle();
  expect(f.login.disabled).toBe(false);
  expect(f.menu.textContent).toContain('Enable Native execution');
  expect(f.starts()).toHaveLength(0);
  expect(f.messages.filter(m=>m.command==='state')).toHaveLength(2);
 }finally{await f.close();}
});
