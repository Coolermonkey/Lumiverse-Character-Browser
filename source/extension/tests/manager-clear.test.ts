import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createDownloadManager,downloadManagerCss,type ManagerState,type ManagerRow} from '../src/download-manager';
import {workspaceCss} from '../src/workspace-design';
function fixture(){
 const window=new Window(),before=globalThis.document;(globalThis as any).document=window.document;
 const root=document.createElement('div');document.body.append(root);
 const manager=createDownloadManager(root,{pause:async()=>{},review:async()=>{},error:message=>{throw Error(message);}});
 const row=(key:string,state:ManagerRow['state']):ManagerRow=>({key,state,name:key,source:'chub',status:state});
 const state=(rows:ManagerRow[],active=0,waiting=0):ManagerState=>({rows,active,waiting,completed:2,total:rows.length,reviews:rows.filter(r=>r.state==='ready').length,paused:false,finished:active+waiting===0,loaded:true});
 return {root,manager,row,state,keys:()=>Array.from(root.querySelectorAll<HTMLElement>('.manager-item'),r=>r.dataset.key),clear:()=>root.querySelector<HTMLButtonElement>('.manager-clear')!,close:async()=>{manager.dispose();(globalThis as any).document=before;await window.happyDOM.close();}};
}
test('only active downloads and saves keep the ring moving, including under reduced motion',async()=>{
 const f=fixture();try{
  const toggle=f.root.querySelector('.manager-toggle')!;
  const spinning=()=>toggle.hasAttribute('data-spinning');
  expect(downloadManagerCss).toMatch(/\[data-spinning\]::before\{[^}]*animation:pulls-download-orbit [^}]*infinite/);
  expect(workspaceCss).not.toMatch(/\[data-spinning\]::before\{[^}]*animation:\s*none/);
  f.manager.show(f.state([f.row('one','queued')],0,1));expect(spinning()).toBe(false);
  for(const status of ['active','saving'] as const){
   f.manager.show(f.state([f.row('one',status),f.row('two','ready')],1));
   expect(spinning()).toBe(true);
   f.manager.setConnection('reconnecting');expect(spinning()).toBe(false);
   f.manager.setConnection('connected');expect(spinning()).toBe(true);
  }
  for(const status of ['ready','done','failed','canceled'] as const){
   f.manager.show(f.state([f.row('one',status)]));expect(spinning()).toBe(false);
  }
 }finally{await f.close();}
});
test('Clear removes only completed/canceled rows, retains work and counters, and survives polling',async()=>{
 const f=fixture();try{
  const rows=(['done','canceled','queued','active','saving','ready','failed'] as const).map(s=>f.row(s,s)),state=f.state(rows,2,1);
  f.manager.show(state);f.manager.expand(true);f.clear().click();
  expect(f.keys()).toEqual(['queued','active','saving','ready','failed']);expect(state.rows).toHaveLength(7);
  expect(f.root.querySelector('.manager-heading')!.textContent).toBe('Download manager – Downloading 2/7');
  f.manager.show(structuredClone(state));expect(f.keys()).toEqual(['queued','active','saving','ready','failed']);expect(f.clear().disabled).toBe(true);
 }finally{await f.close();}
});
test('closing a completed batch clears finished rows, keeps reviews/errors and eventually returns Idle',async()=>{
 const f=fixture();try{
  f.manager.show(f.state([f.row('saved','done'),f.row('discarded','canceled'),f.row('review','ready'),f.row('error','failed')]));
  f.manager.expand(true);f.manager.expand(false);f.manager.expand(true);expect(f.keys()).toEqual(['review','error']);
  f.manager.show(f.state([f.row('saved','done'),f.row('discarded','canceled')]));f.clear().click();
  expect(f.keys()).toEqual([]);expect(f.root.querySelector('.manager-subtitle')!.textContent).toBe('Idle');
 }finally{await f.close();}
});
test('closing an active batch does not clear it, nor does completion while already closed',async()=>{
 const f=fixture();try{
  f.manager.show(f.state([f.row('saved','done'),f.row('waiting','queued')],0,1));f.manager.expand(true);f.manager.expand(false);expect(f.keys()).toHaveLength(0);
  f.manager.show(f.state([f.row('saved','done'),f.row('waiting','done')]));expect(f.keys()).toHaveLength(0);
  f.manager.expand(true);expect(f.keys()).toHaveLength(2);f.manager.expand(false);expect(f.keys()).toHaveLength(0);
 }finally{await f.close();}
});
test('a recovered download becomes visible again and subsequent batches clear independently',async()=>{
 const f=fixture();try{
  f.manager.expand(true);f.manager.show(f.state([f.row('one','done')]));f.clear().click();expect(f.keys()).toEqual([]);
  f.manager.show(f.state([f.row('one','queued')],0,1));expect(f.keys()).toEqual(['one']);
  f.manager.show(f.state([f.row('two','done')]));expect(f.keys()).toEqual(['two']);f.clear().click();expect(f.keys()).toEqual([]);
 }finally{await f.close();}
});
test('offline cleanup is disabled and a normal reconnect preserves rows',async()=>{
 const f=fixture();try{
  const state=f.state([f.row('one','done')]);f.manager.show({...state,offline:true});expect(f.clear().disabled).toBe(true);f.manager.expand(true);f.manager.expand(false);f.manager.expand(true);expect(f.keys()).toEqual(['one']);
  f.manager.show(state);expect(f.clear().disabled).toBe(false);
 }finally{await f.close();}
});
test('open queue reuses unchanged rows, keeps their current action and reorders by ticket',async()=>{
 const f=fixture();try{
  let calls=0;const one={...f.row('one','queued'),cancel:async()=>{calls++;}},two=f.row('two','active');
  f.manager.show(f.state([one,two],1,1));expect(f.keys()).toEqual([]);f.manager.expand(true);
  const node=f.root.querySelector('[data-key="one"]')!;
  f.manager.show(f.state([two,{...one,cancel:async()=>{calls+=2;}}],1,1));
  expect(f.keys()).toEqual(['two','one']);expect(f.root.querySelector('[data-key="one"]')).toBe(node);
  node.querySelector<HTMLButtonElement>('button')!.click();expect(calls).toBe(2);
 }finally{await f.close();}
});
