import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createCardGallery} from '../src/card-gallery';
import {createTagPicker} from '../src/tag-picker';
import {createHelperTransport} from '../src/helper-transport';
import {cancelableRead} from '../src/cancelable-read';
import {frames} from '../src/transport';
import {createBadgeCache} from '../shared/badge-cache';
import {runReadWork,canceledRead} from '../shared/read-work';
import {createController} from '../shared/controller';
import {createPageInfo} from '../src/page-info';
const tick=()=>new Promise(r=>setTimeout(r,10));

test('leaving a gallery aborts its request and a late old reply cannot replace the reopened gallery',async()=>{
  const w=new Window(),root=w.document.createElement('div');w.document.body.append(root);
  const calls:{signal:AbortSignal;resolve:(rows:any[])=>void}[]=[];
  const gallery=createCardGallery(root as any,root as any,'chub',[],signal=>new Promise(resolve=>calls.push({signal,resolve})));
  try{
    const old=gallery.open();expect(calls).toHaveLength(1);gallery.deactivate();expect(calls[0].signal.aborted).toBe(true);
    const current=gallery.open();expect(calls).toHaveLength(2);
    calls[0].resolve([{url:'https://cdn.chub.ai/old.png',label:'Old'}]);await old;
    expect(root.textContent).not.toContain('Old');expect(root.querySelector('.card-gallery')!.getAttribute('aria-busy')).toBe('true');
    calls[1].resolve([{url:'https://cdn.chub.ai/new.png',label:'New'}]);await current;
    expect(root.textContent).toContain('New');expect(root.textContent).not.toContain('Old');
  }finally{gallery.dispose();await w.happyDOM.close();}
});

test('disposing a gallery aborts the request and does not expose a cancellation error',async()=>{
  const w=new Window(),root=w.document.createElement('div');let signal:AbortSignal;
  const gallery=createCardGallery(root as any,root as any,'saucepan',[],s=>{signal=s;return new Promise((_,reject)=>s.addEventListener('abort',()=>reject(s.reason),{once:true}));});
  try{const pending=gallery.open();gallery.dispose();await pending;expect(signal!.aborted).toBe(true);expect(root.textContent).not.toContain('aborted');}
  finally{gallery.dispose();await w.happyDOM.close();}
});

test('desktop section tabs and the mobile section picker cancel an abandoned gallery',async()=>{
  const w=new Window(),oldDocument=globalThis.document;(globalThis as any).document=w.document;
  const root=document.createElement('div');document.body.append(root);let dismiss=()=>{};const signals:AbortSignal[]=[];
  const preview=createPageInfo({ui:{showModal:()=>({root,onDismiss:(fn:()=>void)=>dismiss=fn,dismiss:()=>dismiss()})}} as any,{name:'Harbor',path:'writer/harbor'},'chub',{
    extract:async()=>{},retry:async()=>{},closed:()=>{},loadGallery:async(_id,_cover,signal)=>{signals.push(signal!);return new Promise((_,reject)=>signal!.addEventListener('abort',()=>reject(signal!.reason),{once:true}));},
  });
  try{
    preview.show({name:'Harbor',descriptionHtml:'<p>Harbor</p>',galleryId:7});
    await tick();
    [...root.querySelectorAll<HTMLButtonElement>('.info-section-tabs button')].find(b=>b.textContent==='Gallery')!.click();
    await tick();expect(signals).toHaveLength(1);
    const picker=root.querySelector<HTMLSelectElement>('.section-picker select')!;
    expect(picker).not.toBeNull();picker.selectedIndex=0;picker.dispatchEvent(new w.Event('change'));
    expect(signals[0].aborted).toBe(true);
    [...root.querySelectorAll<HTMLButtonElement>('.info-section-tabs button')].find(b=>b.textContent==='Gallery')!.click();await tick();
    expect(signals).toHaveLength(2);dismiss();expect(signals[1].aborted).toBe(true);
  }finally{dismiss();globalThis.document=oldDocument;await w.happyDOM.close();}
});

test('tag searches abort on replacement, selection and closing without requesting keyboard focus',async()=>{
  const w=new Window(),root=w.document.createElement('div'),chips=w.document.createElement('div');w.document.body.append(root);
  const calls:{query:string;signal:AbortSignal;resolve:(data:any)=>void}[]=[];
  const picker=createTagPicker(root as any,chips as any,'chub',{changed:()=>{},fetch:(query,signal)=>new Promise(resolve=>calls.push({query,signal,resolve}))});
  const input=root.querySelector<HTMLInputElement>('input[type=search]')!;
  const search=async(value:string)=>{input.value=value;input.dispatchEvent(new w.Event('input'));await new Promise(r=>setTimeout(r,320));};
  try{
    picker.activate();await search('harbor');await search('castle');expect(calls[0].signal.aborted).toBe(true);
    calls[0].resolve({tags:[{value:'old',label:'harbor old'}]});await tick();expect(root.textContent).not.toContain('harbor old');
    (root.querySelector('.add-custom-tag') as HTMLButtonElement).click();expect(calls[1].signal.aborted).toBe(true);expect(w.document.activeElement).not.toBe(input);
    await search('forest');picker.deactivate();expect(calls[2].signal.aborted).toBe(true);
    calls[1].resolve({tags:[]});calls[2].resolve({tags:[]});await tick();expect(root.textContent).not.toContain('could not be loaded');
  }finally{picker.dispose();await w.happyDOM.close();}
});

test('cancelable RPC sends one scoped cancel, settles promptly, and discards partial/late transfers',async()=>{
  let receive:(message:any)=>void=()=>{},sequence=0;const sent:any[]=[];
  const transport=createHelperTransport({uuid:{v4:()=>String(++sequence)},onBackendMessage:(fn:any)=>{receive=fn;return()=>{};},sendToBackend:(m:any)=>sent.push(m)});
  const controller=new AbortController();
  try{
    const pending=cancelableRead(transport.request,()=> 'gallery-read','gallery',{source:'chub',id:7},controller.signal).catch(error=>error);
    const fragments=frames({...sent[0],data:{large:'x'.repeat(200000)}});receive(fragments[0]);
    controller.abort();expect((await pending).name).toBe('AbortError');
    expect(sent.filter(row=>row.command==='cancel-read')).toHaveLength(1);expect(sent[1].args).toEqual({readKey:'gallery-read'});
    receive(fragments[1]);receive({...sent[1],data:{canceled:true}});
    // No stale reassembly slots remain occupied by canceled reads.
    for(let i=0;i<5;i++){
      const next=new AbortController(),read=transport.request('gallery',{},60000,next.signal).catch(e=>e);
      receive(frames({...sent.at(-1),data:'x'.repeat(200000)})[0]);next.abort();expect((await read).name).toBe('AbortError');
    }
    const state=transport.request('state');receive({...sent.at(-1),data:{ready:true}});expect(await state).toEqual({ready:true});
    const count=sent.length;await expect(cancelableRead(transport.request,()=> 'never','tag-options',{},controller.signal)).rejects.toThrow();expect(sent).toHaveLength(count);
  }finally{transport.dispose();}
});

test('canceling a joined gallery returns promptly without canceling another reader or poisoning cache',async()=>{
  const cache=createBadgeCache<number>(),held=Promise.withResolvers<number>(),controller=new AbortController();let calls=0;
  const owner=cache('gallery',()=>{calls++;return held.promise;},true);
  const joined=runReadWork({priority:'interactive',signal:controller.signal},()=>cache('gallery',async()=>99,true)).catch(e=>e.code);
  controller.abort(canceledRead());expect(await joined).toBe('READ_CANCELED');expect(calls).toBe(1);
  held.resolve(7);expect(await owner).toBe(7);expect(cache.peek('gallery')).toBe(7);
});

test('gallery controller forwards the authenticated read lifetime without changing image policy',async()=>{
  const calls:any[]=[];
  const handle=createController({userStorage:{getJson:async(_path:any,opts:any)=>opts.fallback}} as any,async(user,path,body)=>{calls.push({user,path,body});return [];});
  await handle('owner','gallery',{source:'chub',id:7,includeNsfw:true,readKey:'gallery',_client:'authenticated-session'});
  expect(calls).toEqual([{user:'owner',path:'/gallery',body:{source:'chub',id:7,cover:null,includeNsfw:false,readKey:'gallery',_client:'authenticated-session'}}]);
});
