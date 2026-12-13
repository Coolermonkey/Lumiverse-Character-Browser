import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createExtension} from '../src/helper-backend';
import {createNativeClient} from '../src/native-client';
import {setup} from '../src/frontend-native';

test('welcome follows the authenticated user and installation through upgrades and reinstalls',async()=>{
 const choices=new Map<string,any>([['alice',{dismissed:true}]]);
 async function run(id:string,user:string,command='browser-welcome'){
  const extension=createExtension({
   host:{extensionInstallationId:id},onFrontendMessage:()=>()=>{},
   userStorage:{
    getJson:async(path:string,{userId}:any)=>{expect(path).toBe('helper-v1/browser-welcome.json');return choices.get(userId);},
    setJson:async(path:string,value:any,{userId}:any)=>{expect(path).toBe('helper-v1/browser-welcome.json');choices.set(userId,value);},
   },
  });
  try{return (await extension.dispatch(user,command,{installationId:'spoofed'})).dismissed;}
  finally{await extension.dispose();}
 }
 expect(await run('first','alice')).toBe(false);
 expect(await run('first','alice','browser-welcome-dismiss')).toBe(true);
 expect(await run('first','alice')).toBe(true);
 expect(await run('first','bob')).toBe(false);
 expect(await run('second','alice')).toBe(false);
 expect(await run('second','alice','browser-welcome-dismiss')).toBe(true);
 expect(await run('second','alice')).toBe(true);
});

async function orphan(mode:string){
 const record={account:'legacy',endpoint:'http://localhost:43127'},removed:string[]=[],sessionId='test';
 const secrets=new Map<string,string>();
 let reads=0,stats=0;
 const client=createNativeClient({
  host:{capabilities:{'native-runners-v1':1}},permissions:{has:()=>true},uuid:{v4:()=>sessionId},
  storage:{getJson:async()=>mode==='migrated'?{id:'keep'}:null,stat:async()=>({exists:++stats>1&&mode==='restored'})},
  userStorage:{
   getJson:async()=>++reads>1&&mode==='changed'?{...record,account:'new'}:record,
   delete:async(path:string,user:string)=>{if(mode==='read-only')throw Error('Read only');removed.push(user+'/'+path);},
  },
  enclave:{get:async(key:string)=>secrets.get(key)??null,put:async(key:string,value:string)=>secrets.set(key,value)},
  nativeRunners:{start:async()=>({sessionId,stop:async()=>{},call:async(message:any)=>{
   if(message.type==='initialize')return {data:{storageMode:mode==='migrated'?'migrated':'fresh',credentialMigration:{version:1,sessionId,values:{chub:null,saucepan:null}}}};
   if(message.type==='credentials-initialize'&&mode==='failed')throw Error('Failed activation');
   return message.type==='begin'?{data:{data:{mode:'native'}}}:{data:{}};
  }})},
 });
 try{expect((await client.status('alice')).connected).toBe(mode!=='failed');return removed;}
 finally{await client.dispose();}
}
test('only a confirmed orphan is removed after native setup succeeds',async()=>{
 expect(await orphan('fresh')).toEqual(['alice/helper-v1/helper.json']);
 for(const mode of ['migrated','failed','changed','restored','read-only'])expect(await orphan(mode)).toEqual([]);
});

test('a visible restored drawer shows welcome without an activation event and never auto-installs',async()=>{
 const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
 const root=document.createElement('div');document.body.append(root);
 let notify:any,sequence=0,activate:any;
 (w as any).IntersectionObserver=class{
  constructor(private fn:Function){}
  observe(node:HTMLElement){if(node===root)notify=this.fn;}
  unobserve(){}disconnect(){}
 };
 const calls:string[]=[],listeners=new Set<Function>();
 const cleanup=setup({uuid:{v4:()=>String(++sequence)},dom:{addStyle:()=>()=>{}},
  ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>root.remove()})},
  onBackendMessage:(fn:Function)=>{listeners.add(fn);return()=>listeners.delete(fn);},
  sendToBackend:(message:any)=>{calls.push(message.command);queueMicrotask(()=>{
   const responses:any={'helper-status':{connected:true,browserReady:false,browserSetup:{status:'idle'}},
    'browser-welcome':{dismissed:false},state:{filters:{}},accounts:{accounts:[]},list:{captures:[]}};
   for(const fn of listeners)fn({...message,data:responses[message.command]??{}});
  });},
 } as any);
 try{
  const overlay=document.querySelector<HTMLElement>('.browser-onboarding')!;
  notify([{target:root,isIntersecting:false,intersectionRatio:0}]);await Bun.sleep(25);
  expect(overlay.hidden).toBe(true);
  notify([{target:root,isIntersecting:true,intersectionRatio:1}]);await Bun.sleep(25);
  expect(overlay.hidden).toBe(false);expect(overlay.querySelector('h2')?.textContent).toBe('Welcome to Character Browser');
  activate();await Bun.sleep(25);
  expect(calls.filter(c=>c==='browser-welcome')).toHaveLength(1);
  expect(calls).not.toContain('helper-setup-browser');
 }finally{cleanup();(globalThis as any).document=previous;await w.happyDOM.close();}
});
