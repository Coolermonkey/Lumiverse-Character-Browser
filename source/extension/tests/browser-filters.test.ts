import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createBrowserPanel} from '../src/browse-panel';
import {createFiltersPanel} from '../src/browser-filters';
import {sourceIds} from '../src/sources';
import {catalogTags,tagKey,validateExcludedTags} from '../shared/tags';
import {parseCatalog} from '../shared/catalog';
import {createChubSource} from '../shared/chub';
import {createSaucepanSource} from '../shared/saucepan';
import {createDatacatSource,datacatRequest} from '../shared/datacat';
const wait=()=>new Promise(r=>setTimeout(r,5)),id='11111111-1111-1111-1111-111111111111',avatar=async()=>null;
async function dom(run:(root:HTMLElement,w:Window)=>Promise<void>){const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;const root=document.createElement('div');document.body.append(root);try{await run(root,w);}finally{(globalThis as any).document=old;await w.happyDOM.close();}}

test('Datacat token filter applies, cancels, persists and keeps search and paging on the same cutoff',()=>dom(async(root,w)=>{
 const requests:any[]=[],saved:any[]=[];
 const panel=createBrowserPanel(root,'datacat',{queue:q=>requests.push(q),saveDatacatTokens:async v=>{saved.push(v);},info:async()=>{},inspect:async()=>{},busy:()=>false,fail:()=>{}});
 const field=root.querySelector<HTMLInputElement>('.datacat-token-filter input[type=number]')!;
 const enabled=root.querySelector<HTMLInputElement>('.datacat-token-filter input[type=checkbox]')!;
 const open=root.querySelector<HTMLButtonElement>('.compact-options')!,apply=root.querySelector<HTMLButtonElement>('.compact-options-done')!;
 const edit=(n:string)=>{field.value=n;field.dispatchEvent(new w.Event('change'));};
 try{
   panel.load();expect(requests[0].minTotalTokens).toBe(889);
   open.click();edit('400');open.click();expect(field.value).toBe('889');expect(saved).toHaveLength(0);
   open.click();edit('-3');apply.click();expect(open.getAttribute('aria-expanded')).toBe('true');expect(requests).toHaveLength(1);
   edit('400');apply.click();expect(saved.at(-1)).toEqual({enabled:true,minimum:400});expect(requests.at(-1).minTotalTokens).toBe(400);
   panel.show({...requests[0],hasMore:false,cards:[{id:'stale',name:'Wrong threshold'}]});
   expect(root.querySelector('.catalog-card')).toBeNull();
   const search=root.querySelector<HTMLInputElement>('form input[type=search]')!;search.value='example';
   root.querySelector('form')!.dispatchEvent(new w.Event('submit',{cancelable:true}));
   const result=datacatRequest(requests.at(-1));expect(new URL(result.url).searchParams.get('minTotalTokens')).toBe('400');
   panel.show({...result,cards:[{id:'eligible',name:'Eligible card',nsfw:false}],hasMore:true});
   root.querySelector<HTMLButtonElement>('.load-more')!.click();
   expect(requests.at(-1)).toMatchObject({page:2,minTotalTokens:400,search:'example'});
   enabled.click();expect(field.disabled).toBe(true);expect(requests.at(-1)).toMatchObject({page:1,minTotalTokens:0});
   expect(datacatRequest(requests.at(-1)).url).toContain('downloadableOnly=1');
   panel.loadDatacatTokens({enabled:false,minimum:1800});enabled.click();
   expect(requests.at(-1).minTotalTokens).toBe(1800);
   edit('1000');expect(requests.at(-1).minTotalTokens).toBe(1000);
   for(const n of [-1,1.5,'889',null])expect(()=>datacatRequest({minTotalTokens:n})).toThrow();
 }finally{panel.dispose();}
}));

test('tag matching normalizes decoration and separators without substring matching',()=>{
 expect(tagKey(' 👤 Any-POV ')).toBe(tagKey('#any_pov'));expect(tagKey('Male')).not.toBe(tagKey('Female'));
 expect(catalogTags([{name:'👭 Multiple',slug:'multiplepeople'},{name:'👩 Female',slug:'female'}],['FEMALE',' slow_burn ','slow-burn'],null)).toEqual(['Multiple','multiplepeople','Female','slow_burn']);
 expect(validateExcludedTags(['#Angst','angst','👩 Female'])).toEqual(['Angst','Female']);
 for(const input of [null,'male',[{}],['!!!'],['a'.repeat(101)],Array(201).fill('tag')])expect(()=>validateExcludedTags(input)).toThrow();
});

test('every catalog exposes full tags, including Janitor built-ins and tags after the sixth',async()=>{
 const tags=Array.from({length:12},(_,i)=>'custom'+i);
 const html='<script>JSON.parse('+JSON.stringify(JSON.stringify({store:{pageSize:1,pageableTotalCharacters:1,characters:[{id,name:'Card',showdefinition:true,tags:[{name:'👩 Female',slug:'female'}],custom_tags:tags}]}}))+')</script>';
 expect(parseCatalog(html,1).cards[0]).toMatchObject({tags:['Female',...tags],tagsKnown:true});
 const chub=await createChubSource({avatar,json:async()=>({data:{nodes:[{fullPath:'test/card',name:'Card',topics:tags}]}})}).browse({});expect(chub.cards[0].tags).toEqual(tags);
 const sauce=await createSaucepanSource({avatar,json:async()=>({companions:[{id,name:'Card',tags,fandom_tags:['Fandom']}],total_count:1})}).browse({});expect(sauce.cards[0].tags).toEqual([...tags,'Fandom']);
 let data:any={success:true,characters:[{characterId:id,name:'Card'}]};const requests:string[]=[];
 const cat=createDatacatSource({avatar,json:async(path)=>{requests.push(path);return data;}});
 expect((await cat.browse({})).cards[0].tagsKnown).toBe(false);
 data={success:true,character:{tags:[{name:'👩 Female',slug:'female'}],custom_tags:tags}};
 expect(await cat.tags(id)).toEqual({id,tags:['Female',...tags],tagsKnown:true});expect(requests.at(-1)).toBe('/api/characters/'+id+'?summary=1');
 data={success:true,character:{}};await expect(cat.tags(id)).rejects.toThrow('Tags are unavailable');
 expect(requests.every(p=>!p.includes('/download')&&!p.includes('retrieval'))).toBe(true);
});

for(const source of sourceIds)test(source+' exclusions preserve paging/order and change locally without reloading the catalog',()=>dom(async(root,w)=>{
 const queued:any[]=[];const panel=createBrowserPanel(root,source,{queue:o=>queued.push(o),info:async()=>{},inspect:async()=>{},busy:()=>false,fail:()=>{}});
 const names=()=>[...root.querySelectorAll('.catalog-card h3')].map(n=>n.textContent);
 const show=(cards:any[],hasMore=true)=>panel.show({...queued.at(-1),cards:cards.map(c=>({...c,publicDefinition:true})),hasMore,cursor:'next'});
 panel.setExcludedTags(['angst']);panel.load();show([{id:'1',name:'First',tags:['💔 ANGST']},{id:'2',name:'Second',tags:['angst']}]);
 expect(names()).toEqual([]);const more=root.querySelector<HTMLButtonElement>('.load-more')!;expect(more.disabled).toBe(true);expect(root.textContent).toContain('Finding more matching cards');expect(queued.at(-1)).toMatchObject({page:2,cursor:'next'});
 show([{id:'2',name:'Duplicate',tags:[]},{id:'3',name:'Third',tags:['Female']}],false);expect(names()).toEqual(['Third']);expect(more.hidden).toBe(true);
 const change=(tags:string[])=>panel.setExcludedTags(tags);
 change([]);expect(names()).toEqual(['First','Second','Third']);expect(queued).toHaveLength(2);
 change(['Male']);expect(names()).toEqual(['First','Second','Third']);change(['female']);expect(names()).toEqual(['First','Second']);
 const sort=root.querySelector<HTMLSelectElement>('select')!;sort.value='popular';sort.dispatchEvent(new w.Event('change'));show([{id:'4',name:'Fresh',tags:['female']}]);expect(names()).toEqual([]);panel.dispose();
}));

for(const source of sourceIds)test(source+' stops after three extra filtered pages and resumes from the next page',()=>dom(async(root)=>{
 const queued:any[]=[];const panel=createBrowserPanel(root,source,{queue:o=>queued.push(o),info:async()=>{},inspect:async()=>{},busy:()=>false,fail:()=>{}});
 try{
   panel.setExcludedTags(['Mystery']);panel.load();
   for(const page of [1,2,3,4]){
     expect(queued.at(-1).page).toBe(page);
     panel.show({...queued.at(-1),cards:[{id:String(page),name:'Hidden',tags:['Mystery'],nsfw:false}],hasMore:true});
   }
   expect(queued).toHaveLength(4);expect(root.textContent).toContain('Load more to continue');
   root.querySelector<HTMLButtonElement>('.load-more')!.click();
   expect(queued.at(-1).page).toBe(5);
   panel.show({...queued.at(-1),cards:[{id:'match',name:'Match',tags:['Fantasy'],nsfw:false}],hasMore:false});
   expect(root.querySelector('.catalog-card h3')?.textContent).toBe('Match');
 }finally{panel.dispose();}
}));

test('Datacat withholds unchecked cards, batches tags and permits retry without leaking excluded images',()=>dom(async(root)=>{
 const queued:any[]=[],calls:string[][]=[],resolves:((v:any)=>void)[]=[];
 const panel=createBrowserPanel(root,'datacat',{queue:o=>queued.push(o),info:async()=>{},inspect:async()=>{},busy:()=>false,fail:()=>{},fetchTags:ids=>{calls.push(ids);return new Promise(r=>resolves.push(r));}});
 panel.setExcludedTags(['angst']);panel.load();panel.show({...queued[0],cards:Array.from({length:5},(_,i)=>({id:String(i),name:String(i),avatar:'/image',tags:[],tagsKnown:false})),hasMore:true});
 expect(root.querySelectorAll('img')).toHaveLength(0);expect(calls).toEqual([['0','1','2','3'],['4']]);
 resolves[0]({cards:[{id:'0',tagsKnown:true,tags:['angst']},{id:'1',tagsKnown:true,tags:['fluff']},{id:'2',tagsKnown:true,tags:[]}]});await wait();expect(root.querySelectorAll('.catalog-card')).toHaveLength(2);
 const info=root.querySelector<HTMLButtonElement>('.card-actions button')!;info.focus();resolves[1]({cards:[{id:'4',tagsKnown:true,tags:[]}]});await wait();expect(document.activeElement).toBe(info);
 const retry=[...root.querySelectorAll('button')].find(b=>b.textContent==='Retry missing tags')!;expect(retry.hidden).toBe(false);retry.click();expect(calls[2]).toEqual(['3']);resolves[2]({cards:[{id:'3',tagsKnown:true,tags:['angst']}]});await wait();expect(retry.hidden).toBe(true);expect(root.querySelectorAll('.catalog-card')).toHaveLength(3);
 panel.dispose();
}));

test('Datacat ignores old tag replies after a new sort and stops loading after disposal',()=>dom(async(root,w)=>{
 const queued:any[]=[],resolves:((v:any)=>void)[]=[];
 const panel=createBrowserPanel(root,'datacat',{queue:o=>queued.push(o),info:async()=>{},inspect:async()=>{},busy:()=>false,fail:()=>{},fetchTags:()=>new Promise(r=>resolves.push(r))});
 const show=(name:string)=>panel.show({...queued.at(-1),cards:[{id:'same',name,tags:[],tagsKnown:false}],hasMore:false});
 panel.setExcludedTags(['angst']);panel.load();show('Old');const sort=root.querySelector<HTMLSelectElement>('select')!;sort.value='popular';sort.dispatchEvent(new w.Event('change'));show('New');
 resolves[0]({cards:[{id:'same',tagsKnown:true,tags:[]}]});await wait();expect(root.querySelectorAll('.catalog-card')).toHaveLength(0);expect(resolves).toHaveLength(2);
 panel.dispose();resolves[1]({cards:[{id:'same',tagsKnown:true,tags:[]}]});await wait();expect(root.querySelectorAll('.catalog-card')).toHaveLength(0);
}));

test('filter choices persist in order, normalize manual input, retain focus and allow retry after a failed save',()=>dom(async(root,w)=>{
 const saved:string[][]=[],changed:string[][]=[];let fail=true,refreshes=0;const pending:((v:any)=>void)[]=[];
 const panel=createFiltersPanel(root,{save:async tags=>{saved.push(tags);if(fail)throw Error('offline');return new Promise(r=>pending.push(r));},changed:tags=>changed.push(tags),saved:()=>refreshes++,retryLoad:()=>{}});
 panel.load(['angst']);
 const input=root.querySelector<HTMLInputElement>('input[type=search]')!;input.value='#FEMALE, female';root.querySelector('form')!.dispatchEvent(new w.Event('submit',{cancelable:true}));await wait();expect(changed.at(-1)).toEqual(['angst','FEMALE']);expect(saved).toEqual([['angst','FEMALE']]);expect(root.textContent).toContain('could not be saved');
 expect(refreshes).toBe(0);fail=false;const retry=[...root.querySelectorAll('button')].find(b=>b.textContent==='Retry')!;retry.click();
 input.value='Male';input.focus();root.querySelector('form')!.dispatchEvent(new w.Event('submit',{cancelable:true}));expect(document.activeElement).toBe(input);expect(saved).toHaveLength(2);
 pending[0]({});await wait();expect(refreshes).toBe(0);expect(saved.at(-1)).toEqual(['angst','FEMALE','Male']);pending[1]({});await wait();expect(root.querySelector('.filter-save-status')!.textContent).toBe('Saved');expect(refreshes).toBe(1);
 panel.dispose();
}));
