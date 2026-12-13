import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createBrowserPanel} from '../src/browse-panel';
import {createFiltersPanel} from '../src/browser-filters';
import {createTagPicker} from '../src/tag-picker';
import {catalogRequest,parseCatalog} from '../shared/catalog';
import {chubRequest,createChubSource} from '../shared/chub';
import {saucepanRequest,createSaucepanSource} from '../shared/saucepan';
import {datacatRequest,createDatacatSource} from '../shared/datacat';
import {validateTagFilters,contentRating} from '../shared/tags';
import {sourceTagOptions} from '../src/source-tags';
const wait=()=>new Promise(r=>setTimeout(r,10));
async function dom(run:(root:HTMLElement,w:Window)=>Promise<void>){const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;const root=document.createElement('div');document.body.append(root);try{await run(root,w);}finally{(globalThis as any).document=old;await w.happyDOM.close();}}
const tag=(value:string,label=value)=>({value,label});

test('source requests apply SFW defaults and every selected tag without sending excluded tags',()=>{
 const jan=catalogRequest({search:'forest',tags:[tag('2','Female'),tag('custom:slow burn','slow burn')]});
 const ju=new URL(jan.url);expect(ju.searchParams.get('mode')).toBe('sfw');expect(ju.searchParams.get('tag_id')).toBe('2');expect(ju.searchParams.get('custom_tags')).toBe('slow burn');
 expect(new URL(catalogRequest({nsfw:true}).url).searchParams.get('view')).toBe('all');
 const chub=chubRequest({tags:[tag('Female'),tag('Fantasy')]});expect(new URL(chub.url).searchParams.get('topics')).toBe('Female,Fantasy');expect(chub.nsfw).toBe(false);
 expect(saucepanRequest({tags:[tag('female','Female'),tag('fantasy','Fantasy')]}).body).toMatchObject({tags:['female','fantasy'],match_all_tags:true,excluded_tags:[],sus:false,extra_spicy:false});
 expect(saucepanRequest({nsfw:true}).body).toMatchObject({sus:true,extra_spicy:null});
 expect(new URL(datacatRequest({tags:[tag('8','Fantasy')]}).url).searchParams.get('tagIds')).toBe('1,8');
 expect(new URL(datacatRequest({nsfw:true,tags:[tag('8','Fantasy')]}).url).searchParams.get('tagIds')).toBe('8');
 for(const source of ['janitor','chub','saucepan','datacat'])expect(()=>validateTagFilters(Array(21).fill(tag('2','Female')),source)).toThrow();
 for(const bad of [tag('1,2'),tag('bad id'),tag('../2')])expect(()=>validateTagFilters([bad],'datacat')).toThrow();
 expect(sourceTagOptions('janitor').find(t=>t.value==='2')?.label).toBe('Female');expect(sourceTagOptions('saucepan').some(t=>t.value==='female')).toBe(true);
});

test('catalogs mark adult and unknown content for filtering before rendering any image',async()=>{
 expect(contentRating(undefined,false)).toBe(null);expect(contentRating(false,true)).toBe(true);
 const id='11111111-1111-1111-1111-111111111111',avatar=async()=>null;
 const html='<script>JSON.parse('+JSON.stringify(JSON.stringify({store:{pageSize:1,characters:[{id,name:'Fixture',showdefinition:true,is_nsfw:true}]}}))+')</script>';
 expect(parseCatalog(html,1).cards[0].nsfw).toBe(true);
 const chub=await createChubSource({avatar,json:async()=>({data:{nodes:[{name:'A',fullPath:'a/b',topics:['NSFW']},{name:'Unknown',fullPath:'a/c'}]}})}).browse({});expect(chub.cards.map(c=>c.nsfw)).toEqual([true,null]);
 const sauce=await createSaucepanSource({avatar,json:async()=>({companions:[{id,name:'A',sus:false,very_sus:true}]})}).browse({});expect(sauce.cards[0].nsfw).toBe(true);
 const data=await createDatacatSource({avatar,json:async()=>({success:true,characters:[{characterId:id,name:'A',isNsfw:false}]})}).browse({});expect(data.cards[0].nsfw).toBe(false);
});

test('NSFW preference loads safely, saves with exclusions, and survives overlapping edits',()=>dom(async(root,w)=>{
 const saved:any[]=[],changes:any[]=[],pending:(()=>void)[]=[];
 const panel=createFiltersPanel(root,{save:async(tags,includeNsfw)=>{saved.push({tags,includeNsfw});await new Promise<void>(r=>pending.push(r));},changed:(tags,includeNsfw)=>changes.push({tags,includeNsfw}),retryLoad:()=>{}});
 try{panel.load(['Angst'],true);const toggle=root.querySelector<HTMLInputElement>('[role=switch]')!;expect(toggle.checked).toBe(true);toggle.click();
  expect(changes.at(-1)).toEqual({tags:['Angst'],includeNsfw:false});root.querySelector<HTMLInputElement>('input[type=search]')!.value='Male';root.querySelector('form')!.dispatchEvent(new w.Event('submit',{cancelable:true}));pending.shift()!();await wait();
  expect(saved).toEqual([{tags:['Angst'],includeNsfw:false},{tags:['Angst','Male'],includeNsfw:false}]);pending.shift()!();await wait();expect(root.textContent).toContain('Saved');
 }finally{panel.dispose();}
}));

test('tag editor applies once, requires all tags, resets paging and rejects stale content results',()=>dom(async(root,w)=>{
 const queued:any[]=[];const panel=createBrowserPanel(root,'chub',{queue:o=>queued.push(o),info:async()=>{},inspect:async()=>{},busy:()=>false,fail:()=>{}});
 const show=(request:any,cards:any[],hasMore=false)=>panel.show({...request,cards,hasMore});
 try{
  panel.load();show(queued.at(-1),[{id:'safe',name:'Safe',tags:['Female','Fantasy'],nsfw:false},{id:'adult',name:'Adult',tags:['Female','Fantasy'],nsfw:true},{id:'unknown',name:'Unknown',tags:['Female'],nsfw:null}]);
  expect(root.querySelectorAll('.catalog-card')).toHaveLength(1);
  panel.setIncludeNsfw(true);const old=queued.at(-1);show(old,[{id:'first',name:'First',tags:['Female','Fantasy'],nsfw:true}],true);
  const trigger=root.querySelector<HTMLButtonElement>('.compact-options')!,apply=root.querySelector<HTMLButtonElement>('.compact-options-done')!;
  trigger.click();const input=root.querySelector<HTMLInputElement>('.tag-search-field input')!;
  for(const value of ['Female','Fantasy']){input.value=value;input.dispatchEvent(new w.Event('input'));root.querySelector<HTMLInputElement>('.include-tag-options input[data-value="'+value+'"]')!.click();}
  expect(queued).toHaveLength(2);apply.click();expect(queued).toHaveLength(3);
  expect(queued.at(-1)).toMatchObject({page:1,feed:'trending',nsfw:true,tags:[tag('Female'),tag('Fantasy')]});
  show(old,[{id:'stale',name:'Stale',tags:[],nsfw:false}]);expect(root.querySelectorAll('.catalog-card')).toHaveLength(0);
  show(queued.at(-1),[{id:'all',name:'All',tags:['Female','Fantasy'],nsfw:false},{id:'one',name:'One',tags:['Female'],nsfw:false}]);expect(root.querySelectorAll('.catalog-card')).toHaveLength(1);expect(root.querySelector('.catalog-card h3')!.textContent).toBe('All');
  panel.setExcludedTags(['💫 FANTASY','Mystery']);
  const samples=[
    {id:'allowed',name:'Allowed',tags:['Female','Fantasy'],nsfw:false},
    {id:'excluded',name:'Excluded',tags:['Female','Fantasy','Mystery'],nsfw:false},
  ];
  show(queued.at(-1),samples);expect([...root.querySelectorAll('.catalog-card h3')].map(n=>n.textContent)).toEqual(['Allowed']);
  trigger.click();root.querySelector<HTMLButtonElement>('[aria-label="Remove required tag Fantasy"]')!.click();apply.click();
  show(queued.at(-1),samples);expect(root.querySelectorAll('.catalog-card')).toHaveLength(0);
  expect(queued.at(-1).feed).toBe('trending');
  panel.setIncludeNsfw(false);expect(root.querySelectorAll('.catalog-card')).toHaveLength(0);expect(queued.at(-1).tags).toHaveLength(1);expect(queued.at(-1).nsfw).toBe(false);
 }finally{panel.dispose();}
}));

test('opening the filter editor leaves the tag field and keyboard alone',()=>dom(async(root,w)=>{
 const picker=createTagPicker(root,document.createElement('div'),'saucepan',{changed:()=>{}});
 try{picker.activate();const input=root.querySelector<HTMLInputElement>('input[type=search]')!;expect(document.activeElement).not.toBe(input);input.value='Female';input.dispatchEvent(new w.Event('input'));expect(input.value).toBe('Female');expect(root.querySelector('input[data-value=female]')).not.toBeNull();}finally{picker.dispose();}
}));

test('Datacat tag picker retries failed loads and ignores replies after closing',()=>dom(async(root,w)=>{
 const chips=document.createElement('div');root.append(chips);let resolve:(v:any)=>void=()=>{},fail=true;const selected:any[]=[];
 const picker=createTagPicker(root,chips,'datacat',{changed:tags=>selected.push(tags),fetch:async()=>{if(fail)throw Error('temporary');return new Promise(r=>resolve=r);}});
 try{
  picker.activate();const input=root.querySelector<HTMLInputElement>('input[type=search]')!;input.value='Fantasy';input.dispatchEvent(new w.Event('input'));await new Promise(r=>setTimeout(r,330));expect(root.textContent).toContain('More tags could not be loaded');
  fail=false;[...root.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent==='Retry tags')!.click();picker.deactivate();resolve({tags:[tag('9','Stale')]});await wait();expect(root.textContent).not.toContain('Stale');
  picker.activate();input.value='Fantasy';input.dispatchEvent(new w.Event('input'));await new Promise(r=>setTimeout(r,330));resolve({tags:[tag('9','Fantasy')]});await wait();root.querySelector<HTMLInputElement>('input[data-value="9"]')!.click();expect(selected.at(-1)).toEqual([tag('9','Fantasy')]);
 }finally{picker.dispose();}
}));
