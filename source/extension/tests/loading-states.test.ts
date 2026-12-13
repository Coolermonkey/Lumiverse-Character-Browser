import {expect,test} from 'bun:test';
import {Window} from 'happy-dom';
import {createBrowserPanel} from '../src/browse-panel';
import {createDownloadSafetyPanel} from '../src/download-safety-panel';
import {sourceIds} from '../src/sources';
import {setup} from './frontend-fixture';

const turn=()=>new Promise<void>(resolve=>setTimeout(resolve,8));
test('site pause controls wait for the first safety settings response, including after a failed read',async()=>{
  const win=new Window(),before=globalThis.document;
  (globalThis as any).document=win.document;
  const root=document.createElement('div'),changes:unknown[]=[];
  const panel=createDownloadSafetyPanel(root,{refresh:async()=>{},change:async(cmd,args)=>{changes.push([cmd,args]);}});
  const toggles=[...root.querySelectorAll<HTMLButtonElement>('.safety-site button:last-child')];
  try{
    expect(toggles).toHaveLength(4);
    expect(toggles.every(button=>button.disabled)).toBe(true);
    panel.error('Could not load settings');
    for(const button of toggles)button.click();
    expect(changes).toEqual([]);
    const sites=Object.fromEntries(sourceIds.map(source=>[source,{paused:true,cooldownUntil:0}]));
    panel.show({pacing:true,now:Date.now(),sites,events:[]} as any);
    expect(toggles.every(button=>!button.disabled)).toBe(true);
    toggles[0].click();
    expect(changes).toEqual([['pause-downloads',{source:sourceIds[0],paused:false}]]);
  }finally{panel.dispose();(globalThis as any).document=before;await win.happyDOM.close();}
});

function deferred<T>(){
  let resolve!:(value:T)=>void;
  const promise=new Promise<T>(done=>{resolve=done;});
  return {promise,resolve};
}

test('replacing a feed releases its per-card spinners and ignores late portrait events',async()=>{
  const win=new Window(),before=globalThis.document;
  (globalThis as any).document=win.document;
  // Start the portrait request, then deliver its events in a controlled order.
  (win as any).IntersectionObserver=undefined;
  const proto=win.HTMLImageElement.prototype;
  const originalSrc=Object.getOwnPropertyDescriptor(proto,'src');
  Object.defineProperty(proto,'src',{configurable:true,set(value:string){this.dataset.requestedSrc=value;}});
  const root=document.createElement('div');document.body.append(root);
  const requests:any[]=[];
  let mounted=0,opened=0,inspected=0;
  const panel=createBrowserPanel(root,'janitor',{
    queue:o=>requests.push(o),busy:()=>false,fail:()=>{},inspect:async()=>{inspected++;},info:async()=>{opened++;}
  },{mountSpinner:()=>{mounted++;return {destroy(){mounted--;}};}} as any);
  try{
    panel.load();expect(mounted).toBe(4);
    panel.show({...requests.at(-1),hasMore:true,cards:[{id:'a',name:'First',avatar:'https://images.test/a'}]});
    const stale=root.querySelector<HTMLImageElement>('.catalog-card img')!;
    expect(stale.closest('article')!.inert).toBe(false);expect(mounted).toBe(1);
    panel.refresh();expect(mounted).toBe(4);expect(stale.isConnected).toBe(false);
    stale.dispatchEvent(new win.Event('load') as any);expect(mounted).toBe(4);
    panel.show({...requests.at(-1),hasMore:false,cards:[{id:'b',name:'Second',avatar:'https://images.test/b'}]});
    const tile=root.querySelector<HTMLElement>('.catalog-card')!;
    expect(tile.inert).toBe(false);expect(mounted).toBe(1);
    expect(tile.hasAttribute('aria-busy')).toBe(false);
    expect(tile.querySelector('.catalog-art .catalog-tile-spinner')).toBeTruthy();
    tile.querySelector<HTMLButtonElement>('.open-card')!.click();
    tile.querySelector<HTMLButtonElement>('.card-actions button')!.click();
    expect(opened).toBe(1);expect(inspected).toBe(1);
    tile.querySelector('img')!.dispatchEvent(new win.Event('load') as any);
    expect(tile.inert).toBe(false);expect(mounted).toBe(0);
    expect(tile.querySelector('.catalog-tile-spinner')).toBeNull();
    expect(tile.querySelector('.open-card')?.textContent).toBe('Second');
    panel.refresh();expect(mounted).toBe(4);
  }finally{
    panel.dispose();
    if(originalSrc)Object.defineProperty(proto,'src',originalSrc);else Reflect.deleteProperty(proto,'src');
    (globalThis as any).document=before;await win.happyDOM.close();
  }
  expect(mounted).toBe(0);
});

test('Load more ends on the first visible match, even with other tag lookups outstanding',async()=>{
  const win=new Window(),before=globalThis.document;
  (globalThis as any).document=win.document;
  const root=document.createElement('div');document.body.append(root);
  const requests:any[]=[],batches:{ids:string[],gate:ReturnType<typeof deferred<any>>}[]=[];
  let opened='',spinners=0;
  const panel=createBrowserPanel(root,'datacat',{
    queue:options=>requests.push(options),busy:()=>false,fail:()=>{},inspect:async()=>{},
    info:async card=>{opened=card.name;},
    fetchTags:ids=>{const gate=deferred<any>();batches.push({ids,gate});return gate.promise;}
  },{mountSpinner:()=>{spinners++;return {destroy(){spinners--;}};}} as any);
  const more=root.querySelector<HTMLButtonElement>('.load-more')!;
  const skeleton=root.querySelector<HTMLElement>('.catalog-skeletons')!;
  const card=(id:string,tagsKnown=true)=>({id,name:id,tagsKnown,tags:[]});
  try{
    panel.setExcludedTags(['blocked']);panel.load();
    expect(skeleton.hidden).toBe(false);
    panel.show({...requests[0],cards:[card('existing')],hasMore:true});
    const first=root.querySelector('.catalog-card')!;
    expect(skeleton.hidden).toBe(true);
    more.click();more.click();
    expect(spinners).toBe(1);expect(more.hidden).toBe(true);expect(requests).toHaveLength(2);
    first.querySelector<HTMLButtonElement>('.open-card')!.click();expect(opened).toBe('existing');
    panel.show({...requests[1],cards:Array.from({length:8},(_,i)=>card(String(i),false)),hasMore:true});
    expect(batches.length).toBe(2);expect(spinners).toBe(1);
    function complete(batch:typeof batches[number],tag:string){
      batch.gate.resolve({cards:batch.ids.map(id=>({id,tags:[tag],tagsKnown:true}))});
    }
    complete(batches[1],'allowed');await turn();
    expect(root.querySelectorAll('.catalog-card')).toHaveLength(5);
    expect(root.querySelector('.catalog-card')).toBe(first);
    expect(spinners).toBe(0);expect(more.hidden).toBe(false);
    complete(batches[0],'blocked');await turn();
    more.click();expect(spinners).toBe(1);
    panel.error('Timed out');expect(spinners).toBe(0);expect(more.disabled).toBe(false);
    more.click();panel.show({...requests.at(-1),cards:[],hasMore:false});
    expect(spinners).toBe(0);expect(more.hidden).toBe(true);
  }finally{panel.dispose();(globalThis as any).document=before;await win.happyDOM.close();}
});

test('History waits for its first list and keeps cached rows; closing Review during fetch stays closed',async()=>{
  const win=new Window({url:'http://localhost:7860'}),before=globalThis.document,oldFetch=globalThis.fetch;
  (globalThis as any).document=win.document;
  const root=document.createElement('div');document.body.append(root);
  const captures=[{id:'pending',source:'janitor',name:'Ready card',status:'ready'}];
  let list=deferred<any>(),preview=deferred<any>();
  let previewRequests=0;
  globalThis.fetch=(async(_url:any,init:any)=>{
    const {command}=JSON.parse(init.body);
    if(command==='list')return Response.json({data:await list.promise});
    if(command==='preview'){previewRequests++;return Response.json({data:await preview.promise});}
    return Response.json({data:{}});
  }) as any;
  let historySpinners=0;
  const cleanup=setup({components:{mountSpinner(slot:HTMLElement){
    const icon=document.createElement('span');slot.append(icon);
    const history=slot.classList.contains('history-loading');
    if(history)historySpinners++;
    return {destroy(){icon.remove();if(history)historySpinners--;}};
  }},ui:{registerDrawerTab:()=>({root,onActivate:()=>()=>{},destroy(){}}),showModal:()=>{
    const node=document.createElement('div');document.body.append(node);
    let closed=()=>{};
    return {root:node,onDismiss:(fn:()=>void)=>{closed=fn;},dismiss(){node.remove();closed();}};
  }},dom:{addStyle:()=>()=>{}}} as any);
  const button=(node:ParentNode,label:string)=>[...node.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent===label)!;
  const card={id:'pending',character:{name:'Reviewed title'},books:[],notices:[],ready:true};
  try{
    root.querySelector<HTMLButtonElement>('#pulls-tab-recent')!.click();await turn();
    const spinner=root.querySelector<HTMLElement>('[role=status][aria-label="Loading history"]')!;
    expect(spinner.hidden).toBe(false);expect(historySpinners).toBe(1);
    root.querySelector<HTMLButtonElement>('#pulls-tab-browse')!.click();
    expect(spinner.hidden).toBe(true);expect(historySpinners).toBe(0);
    root.querySelector<HTMLButtonElement>('#pulls-tab-recent')!.click();
    expect(spinner.hidden).toBe(false);expect(historySpinners).toBe(1);
    list.resolve({captures});await turn();
    const row=root.querySelector<HTMLElement>('[data-capture-id="pending"]')!;
    expect(row).toBeTruthy();expect(spinner.hidden).toBe(true);expect(historySpinners).toBe(0);
    list=deferred<any>();button(row.closest('[role=tabpanel]')!,'Refresh').click();await turn();
    expect(row.isConnected).toBe(true);expect(spinner.hidden).toBe(true);
    row.querySelector<HTMLButtonElement>('[data-action=review]')!.click();
    const loading=document.querySelector<HTMLElement>('.review-loading')!;
    expect(loading.textContent).toContain('Loading retrieved card');
    button(loading.parentElement!,'Close').click();preview.resolve(card);await turn();
    expect(document.querySelector('.review-popup,.review-loading')).toBeNull();
    list.resolve({captures});await turn();
    preview=deferred<any>();row.querySelector<HTMLButtonElement>('[data-action=review]')!.click();
    preview.resolve(card);await turn();
    expect(previewRequests).toBe(2);expect(document.querySelector('.review-popup')?.textContent).toContain('Reviewed title');
  }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=before;await win.happyDOM.close();}
});
