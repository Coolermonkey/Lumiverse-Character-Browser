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
  const press=(keyName:string,shiftKey=false)=>key.dispatchEvent(new win.KeyboardEvent('keydown',{key:keyName,shiftKey,cancelable:true}) as any);
  // happy-dom's WheelEvent omits MouseEvent modifiers.
  const wheel=(ctrlKey=false)=>root.querySelector('.login-stage')!.dispatchEvent(Object.assign(new win.WheelEvent('wheel',{deltaY:50}),{ctrlKey}) as any);
  await run({root,frame,key,tap,type,press,wheel,settle,refresh,view,calls,setRead:(fn:any)=>read=fn,setSend:(fn:any)=>send=fn,cancelled:()=>cancelled});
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
 const stage=f.root.querySelector('.login-stage');stage.scrollTop=105;
 f.tap(15);await f.settle();f.setRead(async()=>{throw Error('Offline');});await f.refresh();
 expect(f.root.querySelector('.login-screen').hidden).toBe(true);expect(f.key.value).toBe('');
 expect(f.root.querySelector('[role=status]').textContent).toContain('Reconnecting');
 stage.scrollTop=0;f.setRead(async()=>f.frame);await f.refresh();expect(stage.scrollTop).toBe(105);
 f.tap(15);await f.settle();
 expect(f.root.querySelector('.live-keyboard').hidden).toBe(false);expect(f.root.querySelector('[role=status]').textContent).toBe('');
}));

test('a tap after an edge scroll waits for the wheel input and zoom stays local',async()=>fixture(async f=>{
 let release!:()=>void;
 f.setSend(async(v:any)=>{if(v.kind==='scroll')await new Promise<void>(r=>release=r);});
 f.wheel(true);await f.settle();expect(f.calls).toHaveLength(0);
 f.wheel();await f.settle();f.tap(15);f.type('fixture');await f.settle();
 expect(f.calls.map((v:any)=>v.kind)).toEqual(['scroll']);
 release();await f.settle();expect(f.calls.map((v:any)=>v.kind)).toEqual(['scroll','touch-focus']);
 expect(f.key.value).toBe('fixture');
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
 expect(f.root.querySelector('.login-toolbar').dataset.sending).toBe('true');
 expect(f.root.querySelector('.login-status').dataset.sending).toBe('true');
 f.tap(82);expect(f.root.querySelector('[role=status]').textContent).toContain('previous action');
 expect(f.calls).toHaveLength(1);release();await f.settle();
 expect(f.root.querySelector('.login-toolbar').dataset.sending).toBe('false');
}));

test('switching fields keeps focus, restores each draft and leaves Tab free at form boundaries',async()=>fixture(async f=>{
 let blurs=0;f.key.addEventListener('blur',()=>blurs++);
 f.frame.fields.push({...f.frame.fields[0],group:2,id:'other'});
 f.tap(15);f.type('example');expect(f.press('Tab')).toBe(false);
 expect(f.key.type).toBe('password');expect(f.key.value).toBe('');
 f.type('private');expect(f.press('Tab',true)).toBe(false);
 expect(f.key.value).toBe('example');expect(f.key.getAttribute('aria-label')).toBe('Email');
 expect(f.press('Tab',true)).toBe(true);
 f.press('Enter');expect(f.key.value).toBe('private');expect(f.press('Tab')).toBe(true);
 f.tap(15);expect(blurs).toBe(0);expect(f.key.value).toBe('example');
 await f.settle();expect(f.calls.filter((v:any)=>v.kind==='touch-edit').map((v:any)=>v.text)).toEqual(['example','private']);
}));

test('a slow final edit cannot queue duplicate submits by click or Enter',async()=>fixture(async f=>{
 for(const enter of [false,true]){
  let release!:()=>void;
  f.setSend(async(v:any)=>{if(v.kind==='touch-edit')await new Promise<void>(resolve=>release=resolve);});
  f.calls.length=0;f.tap(45);f.type('fixture');
  if(enter)f.press('Enter');else f.tap(82);
  await f.settle();f.tap(82);release();await f.settle();
  expect(f.calls.map((v:any)=>v.kind)).toEqual(['touch-focus','touch-edit',enter?'touch-enter':'tap']);
 }
}));

test('a late poll cannot replace the page after a tap or delay the next frame',async()=>fixture(async f=>{
 let release!:(v:any)=>void,reads=0;
 f.setRead(async()=>++reads===1?new Promise(resolve=>release=resolve):{...f.frame,id:'current'});
 await f.refresh();f.tap(82);await f.settle();
 release({ready:false});await f.settle();
 expect(reads).toBe(2);expect(f.root.querySelector('.login-screen').hidden).toBe(false);
 f.tap(15);await f.settle();expect(f.calls.at(-1).frameId).toBe('current');
}));

test('a new form cannot keep a focused draft even if it reuses a field ID',async()=>fixture(async f=>{
 f.tap(45);f.type('fixture');await f.settle();
 f.setRead(async()=>({...f.frame,formId:'next'}));await f.refresh();
 expect(f.key.value).toBe('');expect(f.root.querySelector('.live-keyboard').hidden).toBe(true);
 f.tap(45);expect(f.key.value).toBe('');
}));

test('closing while focus is pending discards the draft and never dispatches its edit',async()=>fixture(async f=>{
 let release!:()=>void;const gate=new Promise<void>(resolve=>release=resolve);
 f.setSend(async()=>gate);f.tap(45);f.type('fixture');await f.settle();f.view.dismiss();release();await f.settle();
 expect(f.key.value).toBe('');expect(f.calls.map((v:any)=>v.kind)).toEqual(['touch-focus']);expect(f.cancelled()).toBe(1);
}));

test('a completed field stays masked until a post-edit image arrives and pending text clears on close',async()=>fixture(async f=>{
 f.tap(45);await f.settle();
 let release!:(frame:any)=>void;
 f.setRead(()=>new Promise(resolve=>release=resolve));
 f.type('private');f.tap(15);await f.settle();
 expect(f.root.querySelector('.login-draft')?.textContent).toBe('•••••••');
 expect(f.root.textContent).not.toContain('private');
 expect(f.key.value).toBe('');
 release({...f.frame,id:'updated'});await f.settle();
 expect(f.root.querySelector('.login-draft')).toBeNull();
 f.type('sample');f.tap(45);await f.settle();
 expect(f.root.querySelector('.login-draft')?.textContent).toBe('sample');
 f.view.dismiss();release(f.frame);await f.settle();
 expect(f.root.querySelector('.login-draft')).toBeNull();
}));

test('a stale poll during a field switch cannot clear the editor or pending draft',async()=>fixture(async f=>{
 f.tap(15);await f.settle();
 let reads=0;const releases:Array<(v:any)=>void>=[];
 f.setRead(()=>{reads++;return new Promise(resolve=>releases.push(resolve));});
 await f.refresh();f.type('sample');f.tap(45);await f.settle();
 releases[0]({ready:false});await f.settle();
 expect(reads).toBe(2);expect(f.key.type).toBe('password');
 expect(f.root.querySelector('.login-draft')?.textContent).toBe('sample');
 releases[1](f.frame);await f.settle();
 expect(f.root.querySelector('.login-draft')).toBeNull();
}));

test('account confirmation clears the editor without displaying or reusing the old form',async()=>fixture(async f=>{
 f.tap(45);f.type('fixture');await f.settle();
 f.setRead(async()=>({ready:false,confirming:true}));await f.refresh();
 expect(f.root.querySelector('.login-wait').textContent).toContain('Completing sign-in');
 expect(f.root.querySelector('.login-screen').hasAttribute('src')).toBe(false);
 expect(f.key.value).toBe('');
 f.setRead(async()=>f.frame);await f.refresh();
 expect(f.root.querySelector('.login-wait').hidden).toBe(true);f.tap(45);expect(f.key.value).toBe('');
}));
test('the separate-window dialog never requests images or forwards typing',async()=>{
 const win=new Window(),before=globalThis.document;(globalThis as any).document=win.document;
 try{
  for(const finish of [false,true]){
   const root=document.createElement('div');document.body.append(root);
   let dismiss=()=>{},cancels=0,requests=0;
   const modal={root,onDismiss(fn:()=>void){dismiss=fn;},dismiss(){dismiss();}};
   const view=createLoginView({ui:{showModal:()=>modal}} as any,'janitor',{id:'demo',token:'test',desktop:true},{
    request:async()=>{requests++;},cancel:async()=>{cancels++;}});
   expect(root.querySelector('img,input')).toBeNull();expect(root.textContent).toContain('separate browser');
   if(finish)view.finish();else root.querySelector('button')!.click();
   view.dismiss();expect(cancels).toBe(finish?0:1);expect(requests).toBe(0);
  }
 }finally{(globalThis as any).document=before;await win.happyDOM.close();}
});


test('a rejected password cleared by the site is editable on the first retry',async()=>fixture(async f=>{
 f.frame.fields[0].filled=true;
 f.tap(15);f.type('sample');f.tap(45);f.type('old');await f.settle();
 f.frame.fields[1].filled=false;await f.refresh();
 expect(f.key.value).toBe('old');
 f.press('Enter');await f.settle();await f.refresh();f.tap(45);await f.settle();
 expect(f.key.value).toBe('');expect(f.calls.at(-1).expectedText).toBeUndefined();
 f.tap(15);expect(f.key.value).toBe('sample');
}));

test('a second submit is suppressed after acknowledgement but other controls and corrections work',async()=>fixture(async f=>{
 f.frame.submits=[{group:1,id:3,x:0,y:.8,right:1,bottom:.9}];
 f.tap(82);await f.settle();f.tap(82);await f.settle();f.tap(70);await f.settle();
 expect(f.calls.map((v:any)=>v.y)).toEqual([.82,.7]);
 f.tap(45);f.type('new');f.press('Enter');await f.settle();f.tap(82);await f.settle();
 expect(f.calls.at(-1).kind).toBe('touch-enter');
 f.tap(45);f.type('corrected');f.tap(82);await f.settle();
 expect(f.calls.at(-1).kind).toBe('tap');
 expect(f.calls.filter((v:any)=>v.y===.82)).toHaveLength(2);
}));

test('keyboard entry waits for navigation and skips unrelated search forms',async()=>fixture(async f=>{
 f.frame.fields.unshift({...f.frame.fields[0],group:2,id:'search',email:false});
 await f.refresh();
 const entry=f.root.querySelector('.login-entry');
 expect(f.calls).toHaveLength(0);expect(entry.tabIndex).toBe(0);
 entry.focus();await f.settle();expect(f.calls.at(-1).fieldId).toBe('page-email');
 expect(entry.tabIndex).toBe(-1);f.press('Tab');await f.settle();
 expect(f.calls.at(-1).fieldId).toBe('page-password');
 f.press('Tab',true);await f.settle();expect(f.calls.at(-1).fieldId).toBe('page-email');
 expect(f.press('Tab',true)).toBe(true);
}));
