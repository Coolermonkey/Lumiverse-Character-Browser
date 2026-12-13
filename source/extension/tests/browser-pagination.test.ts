import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createBrowserPanel} from '../src/browse-panel';
import {sourceIds} from '../src/sources';
import {createChubSource} from '../shared/chub';
import {createSaucepanSource} from '../shared/saucepan';
import {createDatacatSource} from '../shared/datacat';
import {parseCatalog} from '../shared/catalog';
import {SourceAccess} from '../shared/source-access';
const id='11111111-1111-1111-1111-111111111111',avatar=async()=>null;
for(const source of sourceIds)test(source+' overlapping pages reconcile ratings and excluded tags in place',async()=>{
 const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
 const root=document.createElement('div');const requests:any[]=[];
 const panel=createBrowserPanel(root,source,{queue:o=>requests.push(o),info:async()=>{},inspect:async()=>{},busy:()=>false,fail:()=>{}});
 try{
  const card=(id:string,nsfw:boolean|null,tags:string[]=[])=>({id,name:id,nsfw,tags,tagsKnown:true,sfwListing:source==='chub'});
  const show=(page:number,cards:any[])=>panel.show({...requests[0],page,cards,hasMore:false});
  const names=()=>Array.from(root.querySelectorAll('.catalog-card h3'),node=>node.textContent);
  panel.setExcludedTags(['excluded']);panel.load();
  show(1,[card('first',false),card('rating',source==='chub'?null:false),card('tags',false),card('last',false)]);
  const firstTile=root.querySelector('.catalog-card');
  expect(names()).toEqual(['first','rating','tags','last']);
  show(2,[card('tags',false,['excluded']),card('rating',true),card('new',false)]);
  expect(names()).toEqual(['first','last','new']);
  show(3,[card('rating',null),card('tags',false),card('first',false)]);
  expect(names()).toEqual(['first','last','new']);expect(root.querySelector('.catalog-card')).toBe(firstTile);
 }finally{panel.dispose();(globalThis as any).document=previous;await w.happyDOM.close();}
});
test('Chub SFW search displays unrated results from the filtered feed and skips a fully hidden page',async()=>{
 const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
 const root=document.createElement('div'),requests:any[]=[];
 const panel=createBrowserPanel(root,'chub',{queue:o=>requests.push(o),info:async()=>{},inspect:async()=>{},busy:()=>false,fail:()=>{}});
 const reader=createChubSource({avatar,json:async url=>{
   const p=new URL(url).searchParams;
   expect(p.get('nsfw')).toBe('false');expect(p.get('nsfl')).toBe('false');
   const nodes=p.get('page')==='1'?Array.from({length:20},(_,i)=>({fullPath:'a/m'+i,name:'Hidden',topics:[{name:'NSFW'}]})):
     [{fullPath:'a/visible',name:'From SFW feed',topics:['Fantasy']},{fullPath:'a/adult',name:'Adult thumbnail',nsfw_image:true},
      {fullPath:'a/contradiction',name:'Label conflict',is_nsfw:false,nsfl:'true'},{fullPath:'a/excluded',name:'Excluded',topics:['Angst']}];
   return {data:{nodes,count:24}};
 }});
 try{
   panel.setExcludedTags(['Angst']);panel.load();
   panel.show(await reader.browse(requests[0]));
   expect(requests.map(o=>o.page)).toEqual([1,2]);expect(root.querySelectorAll('.catalog-card')).toHaveLength(0);
   const response=await reader.browse(requests[1]);
   expect(response.cards[0]).toMatchObject({nsfw:null,sfwListing:true});
   panel.show(response);
   expect([...root.querySelectorAll('.catalog-card h3')].map(el=>el.textContent)).toEqual(['From SFW feed']);
   expect(requests).toHaveLength(2);
   panel.setIncludeNsfw(true);panel.setIncludeNsfw(false);
   panel.show({...requests.at(-1),cards:[{...response.cards[0],sfwListing:false}],hasMore:false});
   expect(root.querySelectorAll('.catalog-card')).toHaveLength(0);expect(root.textContent).toContain('No matches');
 }finally{panel.dispose();(globalThis as any).document=previous;await w.happyDOM.close();}
});
test('Saucepan guest browse failures explain how to sign in without claiming a card import failed',async()=>{
 const access=new SourceAccess('unused',{get:async()=>null,put:async()=>{},fetch:async()=>Response.json({error:'Forbidden'},{status:403})});
 await expect(access.json('saucepan','/api/v1/search','POST',{})).rejects.toThrow('Log in to Saucepan in Character Browser settings');await access.close();
});
test('Chub ignores internal search cursors and stops at the actual last or empty page',async()=>{
 let response:any={data:{count:20,nodes:Array.from({length:20},(_,i)=>({fullPath:'a/b'+i,name:'B'})),cursor:'internal-search-cursor'}};
 const reader=createChubSource({avatar,json:async()=>response});
 expect(await reader.browse({page:1})).toMatchObject({cursor:'',hasMore:true});
 response={data:{count:1,nodes:[{fullPath:'a/last',name:'Last'}],cursor:'internal-search-cursor'}};
 expect(await reader.browse({page:2})).toMatchObject({cursor:'',hasMore:false});
 response={data:{count:999,nodes:[],cursor:'internal-search-cursor'}};expect((await reader.browse({page:2})).hasMore).toBe(false);
 response={cursor:'public-next',data:{count:1,nodes:[{fullPath:'a/b',name:'B'}]}};expect(await reader.browse({page:1})).toMatchObject({cursor:'public-next',hasMore:true});
 expect((await reader.browse({page:500})).hasMore).toBe(false);
});

test('Chub per-page counts keep Load more visible and the next page appends cards',async()=>{
 const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
 const root=document.createElement('div'),requests:any[]=[];
 const panel=createBrowserPanel(root,'chub',{queue:o=>requests.push(o),info:async()=>{},inspect:async()=>{},busy:()=>false,fail:()=>{}});
 const reader=createChubSource({avatar,json:async url=>{
   const params=new URL(url).searchParams,page=Number(params.get('page'));
   expect(params.has('cursor')).toBe(false);
   const nodes=page<3?Array.from({length:20},(_,i)=>({fullPath:'fixture/card'+(page*20+i),name:'Card '+(page*20+i),topics:[],is_nsfw:false})):[];
   // Shape observed on the public catalog: count is this page's row count.
   return {data:{count:nodes.length,nodes,page,previous_cursor:null,cursor:'internal-'+page}};
 }});
 try{
   panel.load();panel.show(await reader.browse(requests[0]));
   const more=root.querySelector<HTMLButtonElement>('.load-more')!;
   expect(more.hidden).toBe(false);expect(root.querySelectorAll('.catalog-card')).toHaveLength(20);
   more.click();expect(requests.at(-1).page).toBe(2);
   panel.show(await reader.browse(requests.at(-1)));
   expect(more.hidden).toBe(false);expect(root.querySelectorAll('.catalog-card')).toHaveLength(40);
   more.click();expect(requests.at(-1).page).toBe(3);
   panel.show(await reader.browse(requests.at(-1)));
   expect(more.hidden).toBe(true);expect(root.querySelectorAll('.catalog-card')).toHaveLength(40);
 }finally{panel.dispose();(globalThis as any).document=previous;await w.happyDOM.close();}
});
test('source pagination honors explicit end markers, raw page counts, empty pages and request caps',async()=>{
 let data:any={success:true,totalCount:999,hasMore:false,characters:[{characterId:id,name:'B'}]};
 const cat=createDatacatSource({avatar,json:async()=>data});expect((await cat.browse({page:1})).hasMore).toBe(false);
 data.hasMore=true;data.characters=[];expect((await cat.browse({page:2})).hasMore).toBe(false);
 data.characters=[{characterId:id,name:'B',downloadsDisabled:true}];expect(await cat.browse({page:2})).toMatchObject({cards:[],hasMore:true});expect((await cat.browse({page:500})).hasMore).toBe(false);
 let sauce:any={total_count:25,companions:[{id,name:'B'}]};const pan=createSaucepanSource({avatar,json:async()=>sauce});
 expect((await pan.browse({page:1})).hasMore).toBe(true);expect((await pan.browse({page:2})).hasMore).toBe(false);
 sauce={total_count:99999,companions:[]};expect((await pan.browse({page:2})).hasMore).toBe(false);
 sauce.companions=[{id,name:'B'}];expect((await pan.browse({page:500})).hasMore).toBe(false);
 const html='<script>JSON.parse('+JSON.stringify(JSON.stringify({store:{pageSize:1,pageableTotalCharacters:999,paginationLimit:999,characters:[{id,name:'Hidden',is_deleted:true}]}}))+')</script>';
 expect(parseCatalog(html,1)).toMatchObject({cards:[],hasMore:true});expect(parseCatalog(html,300).hasMore).toBe(false);
});
test('Janitor shows hidden and unmarked definitions without scanning extra pages',async()=>{
 const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
 const requests: any[]=[],root=document.createElement('div');
 const panel=createBrowserPanel(root,'janitor',{queue:o=>requests.push(o),info:async()=>{},inspect:async()=>{},busy:()=>false,fail:()=>{}});
 const show=(cards:any[],hasMore:boolean,skippedDefinitions=false)=>panel.show({...requests.at(-1),cards,hasMore,skippedDefinitions});
 const visible=()=>[...root.querySelectorAll('.catalog-card h3')].map(e=>e.textContent);
 try {
   panel.load();show([{id:'unknown',name:'Unknown'},{id:'closed',name:'Closed',publicDefinition:false}],true);
   expect(visible()).toEqual(['Unknown','Closed']);expect(requests).toHaveLength(1);
   expect(root.textContent).not.toContain('Finding more matching cards');
   panel.setActive(false);panel.setActive(true);expect(requests).toHaveLength(1);
   root.querySelector<HTMLButtonElement>('.load-more')!.click();expect(requests.at(-1).page).toBe(2);
   show([{id:'a',name:'Public A',publicDefinition:true},{id:'b',name:'Public B',publicDefinition:true}],false);
   expect(visible()).toEqual(['Unknown','Closed','Public A','Public B']);expect(root.querySelector<HTMLButtonElement>('.load-more')!.hidden).toBe(true);
   root.querySelector<HTMLInputElement>('input[type=search]')!.value='new';
   root.querySelector('form')!.dispatchEvent(new w.Event('submit',{cancelable:true}));
   expect(requests.at(-1)).toMatchObject({page:1,search:'new',feed:'trending'});
   show([],false,true);expect(visible()).toEqual([]);expect(root.textContent).toContain('No cards found');
 }finally{panel.dispose();(globalThis as any).document=previous;await w.happyDOM.close();}
});

for(const source of sourceIds)test(source+' paging preserves order, deduplicates overlaps, retries failures and resets filters/cursors',async()=>{
 const window=new Window(),before=globalThis.document;(globalThis as any).document=window.document;
 try{
  const root=document.createElement('div'),queued:any[]=[];
  const panel=createBrowserPanel(root,source,{queue:o=>queued.push(o),info:async()=>{},inspect:async()=>{},busy:()=>false,fail:()=>{}});
  const button=(s:string)=>[...root.querySelectorAll('button')].find(b=>b.textContent===s)!;
  const show=(ids:string[],hasMore=true,cursor='next')=>panel.show({...queued.at(-1),cards:ids.map(id=>({id,name:id,publicDefinition:true})),hasMore,cursor});
  panel.load();const first={...queued.at(-1)};show(['a','b']);button('Load more cards').click();expect(queued.at(-1)).toMatchObject({...first,page:2,cursor:'next'});
  show(['b','c'],true,'third');expect([...root.querySelectorAll('.catalog-card h3')].map(e=>e.textContent)).toEqual(['a','b','c']);
  button('Load more cards').click();panel.error('Temporary error');button('Load more cards').click();expect(queued.at(-1)).toMatchObject({page:3,cursor:'third'});expect(root.querySelectorAll('.catalog-card')).toHaveLength(3);
  const oldPage={...queued.at(-1),cards:[{id:'stale',name:'stale'}],hasMore:true};
  const sort=root.querySelector<HTMLSelectElement>('.sort-select')!;sort.value=first.feed==='popular'?'trending':'popular';sort.dispatchEvent(new window.Event('change'));
  expect(queued.at(-1)).toMatchObject({page:1,cursor:undefined});panel.show(oldPage);expect(root.querySelectorAll('.catalog-card')).toHaveLength(0);
  show(['new'],false);expect(button('Load more cards').hidden).toBe(true);
  const input=root.querySelector<HTMLInputElement>('input[type=search]')!;input.value=' test ';root.querySelector('form')!.dispatchEvent(new window.Event('submit',{cancelable:true}));expect(queued.at(-1)).toMatchObject({feed:'popular',search:'test',page:1,cursor:undefined});show(['search']);
  expect(root.querySelector('.refresh-catalog')).toBeNull();panel.refresh();expect(queued.at(-1)).toMatchObject({refresh:true,page:1,search:'test',cursor:undefined});show(['refreshed']);
  button('×').click();expect(queued.at(-1)).toMatchObject({search:'',page:1,cursor:undefined});
 }finally{(globalThis as any).document=before;await window.happyDOM.close();}
});

for(const source of sourceIds)test(source+' keeps the selected sort when submitting, replacing or clearing a search',async()=>{
 const w=new Window(),before=globalThis.document;(globalThis as any).document=w.document;
 const root=document.createElement('div'),queued:any[]=[];
 const panel=createBrowserPanel(root,source,{queue:o=>queued.push(o),info:async()=>{},inspect:async()=>{},busy:()=>false,fail:()=>{}});
 try{
  const input=root.querySelector<HTMLInputElement>('input[type=search]')!,sort=root.querySelector<HTMLSelectElement>('.sort-select')!;
  const search=(query:string)=>{input.value=query;root.querySelector('form')!.dispatchEvent(new w.Event('submit',{cancelable:true}));};
  panel.load();expect(queued.at(-1).feed).toBe(source==='datacat'?'newest':'trending');
  const initial=sort.value;
  search('ranger');expect(queued.at(-1)).toMatchObject({feed:initial,search:'ranger',page:1,cursor:undefined});
  const chosen=source==='janitor'?'popular':'newest';
  sort.value=chosen;sort.dispatchEvent(new w.Event('change'));search('ranger');expect(queued.at(-1).feed).toBe(chosen);
  search('castle');expect(queued.at(-1)).toMatchObject({feed:chosen,search:'castle',page:1,cursor:undefined});
  root.querySelector<HTMLButtonElement>('.clear-search')!.click();expect(queued.at(-1)).toMatchObject({feed:chosen,search:''});expect(sort.value).toBe(chosen);
 }finally{panel.dispose();(globalThis as any).document=before;await w.happyDOM.close();}
});
