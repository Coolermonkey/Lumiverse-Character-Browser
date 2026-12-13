import {expect,test} from 'bun:test';
import {Window} from 'happy-dom';
import {createLoginView} from '../src/login-view';

async function fixture(run:(f:any)=>Promise<void>){
 const win=new Window({url:'http://localhost'}),before=globalThis.document;
 (globalThis as any).document=win.document;
 const root=document.createElement('div');document.body.append(root);
 const email={id:'page-email',group:1,x:0,y:.1,right:1,bottom:.25,email:true,password:false};
 const password={id:'page-password',group:1,x:0,y:.4,right:1,bottom:.55,email:false,password:true};
 const frame={ready:true,id:'frame',formId:'form',pageId:'page',tabs:[{id:'page',host:'saucepan.ai'}],width:440,height:620,image:'data:image/jpeg;base64,eA==',fields:[email,password]};
 let read=async():Promise<any>=>frame,send=async(_v:any)=>{},dismiss=()=>{},cancelled=0;
 const calls:any[]=[];
 const modal={root,onDismiss(fn:()=>void){dismiss=fn;},dismiss(){dismiss();}};
 const view=createLoginView({ui:{showModal:()=>modal}} as any,'saucepan',{id:'session',token:'fixture'},{
  cancel:async()=>{cancelled++;},request:async(command,args)=>{
   if(command==='login-frame')return read();
   calls.push(args.input);await send(args.input);return {sent:true};
  }
 });
 const screen=root.querySelector<HTMLImageElement>('.login-screen')!,key=root.querySelector<HTMLInputElement>('.live-keyboard input')!;
 screen.getBoundingClientRect=()=>({left:0,top:0,width:100,height:100,right:100,bottom:100} as DOMRect);
 const tap=(y:number)=>screen.dispatchEvent(new win.MouseEvent('click',{clientX:50,clientY:y}) as any);
 const type=(value:string)=>{key.value=value;key.dispatchEvent(new win.Event('input') as any);};
 const settle=()=>new Promise(resolve=>setTimeout(resolve,5));
 const refresh=async()=>{win.document.dispatchEvent(new win.Event('visibilitychange'));await settle();};
 try{
  await settle();
  await run({root,frame,key,tap,type,settle,refresh,view,calls,setRead:(fn:any)=>read=fn,setSend:(fn:any)=>send=fn,cancelled:()=>cancelled});
 }finally{view.finish();(globalThis as any).document=before;await win.happyDOM.close();}
}

test('tap away and return to a password while its first edit is still in flight',async()=>fixture(async f=>{
 let release!:()=>void;const gate=new Promise<void>(resolve=>release=resolve);
 f.setSend(async(v:any)=>{if(v.kind==='touch-edit')await gate;});
 f.tap(45);f.type('first');f.tap(82);f.tap(45);
 expect(f.key.value).toBe('first');expect(f.key.type).toBe('password');
 f.type('first added');f.tap(82);release();await f.settle();
 expect(f.calls.map((v:any)=>v.kind)).toEqual(['touch-focus','touch-edit','tap','touch-focus','touch-edit','tap']);
 expect(f.calls[3].expectedText).toBe('first');expect(f.calls[4].text).toBe('first added');
 expect(f.root.querySelector('details,.login-compose')).toBeNull();
}));

test('an unrelated page or a replacement field in the same position never inherits the draft',async()=>fixture(async f=>{
 f.tap(45);f.type('fixture');f.tap(82);await f.settle();
 f.frame.fields[1]={...f.frame.fields[1],id:'replacement',filled:true};await f.refresh();f.tap(45);
 expect(f.key.value).toBe('');expect(f.key.placeholder).toBe('Type to replace');
 f.tap(82);await f.settle();expect(f.calls.filter((v:any)=>v.kind==='touch-edit')).toHaveLength(1);
 f.frame.formId='new-form';f.frame.fields[1].id='page-password';await f.refresh();f.tap(45);expect(f.key.value).toBe('');
}));

test('a failed field confirmation drops queued edits and leaves only an inline retry',async()=>fixture(async f=>{
 f.setSend(async(v:any)=>{if(v.kind==='touch-focus')throw Error('Changed');});
 f.tap(15);f.type('fixture');f.tap(82);await f.settle();
 expect(f.calls.map((v:any)=>v.kind)).toEqual(['touch-focus']);
 expect(f.root.querySelector('.live-keyboard').hidden).toBe(true);expect(f.key.value).toBe('');
 expect(f.root.querySelector('[role=status]').textContent).toContain('Tap the field again');
 expect(f.root.querySelector('details,.login-compose')).toBeNull();
}));

test('waiting, verification and Google handoff never open the old composer',async()=>fixture(async f=>{
 for(const next of [{ready:false},{...f.frame,fields:[]},{...f.frame,tabs:[{id:'page',host:'accounts.google.com'}]}]){
  f.setRead(async()=>next);await f.refresh();
  expect(f.root.querySelector('details,.login-compose')).toBeNull();expect(f.root.querySelector('.live-keyboard').hidden).toBe(true);
 }
 expect(f.root.querySelector('.login-stage').hidden).toBe(true);
 f.root.querySelector('button[aria-label="Cancel sign-in"]').click();expect(f.cancelled()).toBe(1);
}));

test('an interrupted frame hides the stale page and allows a fresh tap after recovery',async()=>fixture(async f=>{
 f.tap(15);await f.settle();f.setRead(async()=>{throw Error('Offline');});await f.refresh();
 expect(f.root.querySelector('.login-screen').hidden).toBe(true);expect(f.key.value).toBe('');
 expect(f.root.querySelector('[role=status]').textContent).toContain('Reconnecting');
 f.setRead(async()=>f.frame);await f.refresh();f.tap(15);await f.settle();
 expect(f.root.querySelector('.live-keyboard').hidden).toBe(false);expect(f.root.querySelector('[role=status]').textContent).toBe('');
}));

test('a failed frame offers immediate retry and an expired session stops automatic requests',async()=>fixture(async f=>{
 let reads=0;
 f.setRead(async()=>{reads++;throw Error('Offline');});await f.refresh();
 const retry=[...f.root.querySelectorAll('button')].find((b:any)=>b.textContent==='Retry sign-in page')!;
 expect(retry.hidden).toBe(false);expect(retry.disabled).toBe(false);
 f.setRead(async()=>{reads++;return f.frame;});retry.click();await f.settle();
 expect(retry.hidden).toBe(true);expect(f.root.querySelector('.login-screen').hidden).toBe(false);
 f.setRead(async()=>{reads++;throw Error('This sign-in window is unavailable or has expired. Start sign-in again.');});await f.refresh();
 expect(f.root.querySelector('[role=status]').textContent).toContain('session ended');expect(retry.hidden).toBe(true);
 const count=reads;await f.refresh();expect(reads).toBe(count);
 f.root.querySelector('[aria-label="Cancel sign-in"]').click();expect(f.cancelled()).toBe(1);
}));

test('a pending remote tap reports progress instead of silently accepting more button taps',async()=>fixture(async f=>{
 let release!:()=>void;f.setSend(async()=>new Promise<void>(r=>release=r));
 f.tap(82);await f.settle();expect(f.root.querySelector('[role=status]').textContent).toContain('Sending');
 f.tap(82);expect(f.root.querySelector('[role=status]').textContent).toContain('previous action');
 expect(f.calls).toHaveLength(1);release();await f.settle();
}));

test('closing while focus is pending discards the draft and never dispatches its edit',async()=>fixture(async f=>{
 let release!:()=>void;const gate=new Promise<void>(resolve=>release=resolve);
 f.setSend(async()=>gate);f.tap(45);f.type('fixture');await f.settle();f.view.dismiss();release();await f.settle();
 expect(f.key.value).toBe('');expect(f.calls.map((v:any)=>v.kind)).toEqual(['touch-focus']);expect(f.cancelled()).toBe(1);
}));

