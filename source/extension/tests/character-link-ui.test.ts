import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createBrowserPanel} from '../src/browse-panel';
import {setup} from './frontend-fixture';
const id='11111111-2222-3333-4444-555555555555';
const url='https://janitorai.com/characters/'+id;
const tick=()=>new Promise(r=>setTimeout(r,10));
async function until(check:()=>boolean){const end=Date.now()+2000;while(!check()&&Date.now()<end)await tick();expect(check()).toBe(true);}

test('link results use the existing tile and only open a preview on click; invalid links never queue',async()=>{
  const win=new Window(),old=globalThis.document;(globalThis as any).document=win.document;
  const root=document.createElement('div');document.body.append(root);
  const queued:any[]=[],opened:any[]=[],routed:any[]=[];
  const panel=createBrowserPanel(root,'janitor',{queue:o=>queued.push(o),info:async card=>{opened.push(card);},inspect:async()=>{},busy:()=>false,fail:()=>{},openCharacterLink:link=>routed.push(link)});
  const search=root.querySelector<HTMLInputElement>('form input[type=search]')!;
  const submit=(value:string)=>{search.value=value;root.querySelector('form')!.dispatchEvent(new win.Event('submit',{cancelable:true}));};
  try{
    for(const value of ['google.com','https://chub.ai/profile/creator','https://datacat.run/characters/recent/'+id]){
      submit(value);expect(queued).toHaveLength(0);expect(root.querySelector<HTMLElement>('.search-error')!.hidden).toBe(false);
    }
    submit(url+'_character-example?ref=share');expect(queued).toHaveLength(1);expect(queued[0].search).toBe(url);expect(opened).toHaveLength(0);
    expect(root.querySelector<HTMLElement>('.search-error')!.hidden).toBe(true);
    panel.show({...queued[0],hasMore:false,cards:[{id,url,name:'Link result',nsfw:false,tags:[],publicDefinition:true}]});
    expect(root.querySelectorAll('.catalog-card')).toHaveLength(1);expect(opened).toHaveLength(0);
    expect(root.textContent).toContain('Character link');expect(root.querySelector<HTMLButtonElement>('.load-more')!.hidden).toBe(true);
    root.querySelector<HTMLButtonElement>('.catalog-card button[aria-label="Info for Link result"]')!.click();expect(opened[0].id).toBe(id);
    submit('https://saucepan.ai/companion/'+id);expect(queued).toHaveLength(1);expect(routed[0].source).toBe('saucepan');
    submit('knight');expect(queued.at(-1).search).toBe('knight');
    panel.show({...queued[0],hasMore:false,cards:[{id,name:'Stale link',nsfw:false,tags:[]}]});expect(root.querySelector('.catalog-card')).toBeNull();
    root.querySelector<HTMLButtonElement>('.clear-search')!.click();expect(queued.at(-1).search).toBe('');
  }finally{panel.dispose();(globalThis as any).document=old;await win.happyDOM.close();}
});

test('linked cards retain content filters and downloaded badges',async()=>{
  const win=new Window(),old=globalThis.document;(globalThis as any).document=win.document;
  const root=document.createElement('div');document.body.append(root);let request:any;
  const panel=createBrowserPanel(root,'janitor',{queue:o=>{request=o;},info:async()=>{},inspect:async()=>{},busy:()=>false,fail:()=>{}});
  try{
    panel.searchLink(url);panel.show({...request,hasMore:false,cards:[{id,url,name:'Filtered card',nsfw:true,tags:[]}]});expect(root.querySelector('.catalog-card')).toBeNull();
    expect(root.textContent).toContain('hidden by filters');
    panel.setIncludeNsfw(true);panel.setDownloaded(['janitor:'+id]);
    panel.show({...request,hasMore:false,cards:[{id,url,name:'Filtered card',nsfw:true,tags:[]}]});
    expect(root.querySelector('.catalog-card')).not.toBeNull();expect(root.querySelector('[aria-label="Downloaded"]')).not.toBeNull();
  }finally{panel.dispose();(globalThis as any).document=old;await win.happyDOM.close();}
});

test('pasting a different source switches sites, respects the Chub notice and waits for a tile click',async()=>{
  const win=new Window(),oldDoc=globalThis.document,oldFetch=globalThis.fetch;(globalThis as any).document=win.document;
  const root=document.createElement('div');document.body.append(root);let activate=()=>{};
  const starts:any[]=[],modals:HTMLElement[]=[];
  globalThis.fetch=(async(_:any,init:any)=>{
    const {command,args}=JSON.parse(init.body);let data:any={};
    if(command==='state')data={filters:{includeNsfw:false}};
    if(command==='list')data={captures:[]};
    if(command==='start'){
      starts.push(args);
      data=args.operation.endsWith('-info')?{id:'preview',status:'done',info:{name:'Linked Chub card',url:'https://chub.ai/characters/creator/card',descriptionHtml:'<p>Preview</p>'}}:
        {id:'feed-'+starts.length,status:'done',catalog:{...args,hasMore:false,cards:args.search?[{id:'creator/card',path:'creator/card',url:args.search,name:'Linked Chub card',nsfw:false,tags:[]}]:[]}};
    }
    return Response.json({data});
  }) as any;
  const cleanup=setup({ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy(){}}),showModal:()=>{
    const modal=document.createElement('div');document.body.append(modal);modals.push(modal);let done=()=>{};
    return {root:modal,onDismiss:(fn:any)=>{done=fn;},dismiss:()=>{modal.remove();done();}};
  }},dom:{addStyle:()=>()=>{}}});
  try{
    activate();await until(()=>starts.length>0);
    const input=root.querySelector<HTMLInputElement>('#pulls-panel-janitor form input[type=search]')!;
    input.value='https://chub.ai/characters/creator/card?tracking=removed';input.closest('form')!.dispatchEvent(new win.Event('submit',{cancelable:true}));
    await until(()=>!!document.querySelector('.chub-warning-proceed'));
    expect(starts.some(s=>s.operation==='chub-browse')).toBe(false);
    document.querySelector<HTMLButtonElement>('.chub-warning-proceed')!.click();
    await until(()=>!!root.querySelector('#pulls-panel-chub .catalog-card'));
    expect(starts.filter(s=>s.operation==='chub-browse').map(s=>s.search)).toEqual(['https://chub.ai/characters/creator/card']);
    expect(root.querySelector<HTMLElement>('#pulls-panel-chub')!.hidden).toBe(false);
    expect(starts.some(s=>s.operation==='chub-info')).toBe(false);
    root.querySelector<HTMLButtonElement>('#pulls-panel-chub .catalog-card button[aria-label="Info for Linked Chub card"]')!.click();
    await until(()=>starts.some(s=>s.operation==='chub-info'));
    expect(starts.find(s=>s.operation==='chub-info').path).toBe('creator/card');
  }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await win.happyDOM.close();}
});
