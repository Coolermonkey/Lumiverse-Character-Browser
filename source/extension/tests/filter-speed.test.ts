import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createDatacatTagCache} from '../shared/datacat-tags';
import {createDatacatSource} from '../shared/datacat';
import {saucepanRequest} from '../shared/saucepan';
import {SourceAccess} from '../shared/source-access';
import {createBrowserPanel,browseKey} from '../src/browse-panel';
import {createFiltersPanel} from '../src/browser-filters';
const wait=()=>new Promise(r=>setTimeout(r,5));
const id='33333333-3333-3333-3333-333333333333';
async function dom(run:(root:HTMLElement,w:Window)=>Promise<void>){const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;const root=document.createElement('div');document.body.append(root);try{await run(root,w);}finally{(globalThis as any).document=old;await w.happyDOM.close();}}

test('Datacat tag cache pipelines bounded requests without waiting for a slow card, and isolates users',async()=>{
 let active=0,maxActive=0,time=0;const calls:string[]=[],resolve=new Map<string,(v:any)=>void>();
 const cache=createDatacatTagCache(async(user,id)=>{active++;maxActive=Math.max(active,maxActive);calls.push(user+id);return new Promise<any>(r=>resolve.set(user+id,r)).finally(()=>active--);},2,()=>time);
 for(const id of ['1','2','3','4'])void cache.read('a',id);await wait();expect(calls).toEqual(['a1','a2']);
 const repeated=cache.read('a','2');resolve.get('a2')!({id:'2',tags:['Fluff'],tagsKnown:true});await repeated;await wait();expect(calls).toEqual(['a1','a2','a3']);expect(maxActive).toBe(2);
 resolve.get('a3')!({id:'3',tags:[],tagsKnown:true});await wait();resolve.get('a4')!({id:'4',tags:[],tagsKnown:true});resolve.get('a1')!({id:'1',tags:[],tagsKnown:true});await wait();
 await cache.read('a','2');expect(calls).toHaveLength(4);const other=cache.read('b','2');await wait();resolve.get('b2')!({id:'2',tags:[],tagsKnown:true});await other;expect(calls).toHaveLength(5);
 time=600001;expect(cache.peek('a','2')).toBeUndefined();const fresh=cache.read('a','2');await wait();resolve.get('a2')!({id:'2',tags:['Updated'],tagsKnown:true});await fresh;expect(cache.peek('a','2')?.tags).toEqual(['Updated']);cache.close();
});

test('missing tags stay unknown and can retry; shutdown releases queued reads without caching late results',async()=>{
 let failed=true;const cache=createDatacatTagCache(async(_u,id)=>{if(failed)throw Error('offline');return {id,tags:['Fluff'],tagsKnown:true};});expect((await cache.read('a','1')).tagsKnown).toBe(false);failed=false;expect((await cache.read('a','1')).tagsKnown).toBe(true);cache.close();
 let resolve:(v:any)=>void=()=>{};const closing=createDatacatTagCache(async()=>new Promise<any>(r=>resolve=r),1);const one=closing.read('a','1'),two=closing.read('a','2');await wait();closing.close();expect((await two).tagsKnown).toBe(false);resolve({id:'1',tags:[],tagsKnown:true});expect((await one).tagsKnown).toBe(false);expect(closing.peek('a','1')).toBeUndefined();
});

test('exclusions never change Datacat or Saucepan source requests, including old clients sending them',async()=>{
 const paths:string[]=[];const adapter=createDatacatSource({avatar:async()=>null,json:async path=>{paths.push(path);return {success:true,characters:[{characterId:id,name:'Card'}],hasMore:true};}});
 for(const excludedTags of [[],['Male'],['Fluff','Angst'],['custom']]){
  const result=await adapter.browse({excludedTags});expect(result.cards[0]).not.toHaveProperty('excludedTagsApplied');expect(result.cards[0].tagsKnown).toBe(false);
  expect(saucepanRequest({excludedTags}).body.excluded_tags).toEqual([]);
 }
 expect(new Set(paths).size).toBe(1);expect(paths).toHaveLength(4);expect(paths.some(p=>/blockedTag|faceted|\/download(?:\?|$)/.test(p))).toBe(false);
});

test('parallel Datacat requests bootstrap only one guest session',async()=>{
 let guests=0;const saved=new Map<string,string>();const access=new SourceAccess('unused',{get:async k=>saved.get(k)||null,put:async(k,v)=>{saved.set(k,v);},fetch:async url=>{if(url.endsWith('/identify')){guests++;await wait();return Response.json({success:true,sessionToken:'fixture'});}return Response.json({success:true,tags:[]});}});
 await Promise.all([1,2,3,4].map(()=>access.json('datacat','/api/characters/'+id+'?summary=1')));expect(guests).toBe(1);await access.close();
});

test('Datacat reads missing tags only for the first filter and reuses them across arbitrary filters',()=>dom(async(root)=>{
 const queued:any[]=[],lookups:string[][]=[];const panel=createBrowserPanel(root,'datacat',{queue:o=>queued.push(o),busy:()=>false,fail:()=>{},info:async()=>{},inspect:async()=>{},fetchTags:async ids=>{lookups.push(ids);return {cards:ids.map(id=>({id,tags:['Fluff','Custom tag'],tagsKnown:true}))};}});
 panel.load();const first={...queued[0],cards:[{id,name:'Card',tags:[],tagsKnown:false}],hasMore:false};panel.show(first);expect(root.querySelectorAll('.catalog-card')).toHaveLength(1);await wait();expect(lookups).toHaveLength(0);
 for(const [tags,count]of [[['Fluff'],0],[['Angst'],1],[['custom_tag'],0],[[],1]] as const){panel.setExcludedTags([...tags]);await wait();expect(root.querySelectorAll('.catalog-card')).toHaveLength(count);}
 expect(lookups).toHaveLength(1);expect(queued).toHaveLength(1);expect(queued[0]).not.toHaveProperty('excludedTags');expect(browseKey({...first,excludedTags:['Male']})).toBe(browseKey({...first,excludedTags:[]}));panel.dispose();
}));

test('a slow Datacat tag batch does not block later batches or a newly loaded page',()=>dom(async(root)=>{
 const queued:any[]=[],calls:string[][]=[],resolves:((v:any)=>void)[]=[];const panel=createBrowserPanel(root,'datacat',{queue:o=>queued.push(o),busy:()=>false,fail:()=>{},info:async()=>{},inspect:async()=>{},fetchTags:ids=>{calls.push(ids);return new Promise(r=>resolves.push(r));}});
 panel.setExcludedTags(['Angst']);panel.load();const show=(page:number,start:number,n:number)=>panel.show({...queued[0],page,cards:Array.from({length:n},(_,i)=>({id:String(start+i),name:String(start+i),tags:[],tagsKnown:false})),hasMore:true});
 show(1,0,12);expect(calls).toHaveLength(2);const complete=async(n:number)=>{resolves[n]({cards:calls[n].map(id=>({id,tags:['Fluff'],tagsKnown:true}))});await wait();};
 await complete(1);expect(calls).toHaveLength(3);await complete(2);expect(root.querySelectorAll('.catalog-card')).toHaveLength(8);
 show(2,12,4);expect(calls).toHaveLength(4);await complete(3);expect(root.querySelectorAll('.catalog-card')).toHaveLength(12);await complete(0);expect(root.querySelectorAll('.catalog-card')).toHaveLength(16);panel.dispose();
}));

test('Saucepan fills at least twenty visible cards per click, preserving order through short filtered pages',()=>dom(async(root)=>{
 const queued:any[]=[];const panel=createBrowserPanel(root,'saucepan',{queue:o=>queued.push(o),busy:()=>false,fail:()=>{},info:async()=>{},inspect:async()=>{}});
 panel.setExcludedTags(['Angst']);panel.load();
 const show=(page:number,hasMore=true)=>panel.show({...queued.at(-1),page,hasMore,cards:Array.from({length:24},(_,i)=>({id:page+'-'+i,name:page+'-'+i,tags:i<6?['Fluff']:['Angst']}))});
 for(let p=1;p<=4;p++){expect(queued.at(-1).page).toBe(p);show(p);}
 expect(root.querySelectorAll('.catalog-card')).toHaveLength(24);expect(queued).toHaveLength(4);expect([...root.querySelectorAll('.catalog-card h3')].map(e=>e.textContent)).toEqual([1,2,3,4].flatMap(p=>Array.from({length:6},(_,i)=>p+'-'+i)));
 root.querySelector<HTMLButtonElement>('.load-more')!.click();for(let p=5;p<=8;p++)show(p);expect(root.querySelectorAll('.catalog-card')).toHaveLength(48);expect(queued).toHaveLength(8);
 root.querySelector<HTMLButtonElement>('.load-more')!.click();show(9,false);expect(root.querySelectorAll('.catalog-card')).toHaveLength(54);expect(root.querySelector<HTMLButtonElement>('.load-more')!.hidden).toBe(true);panel.dispose();
}));

test('Saucepan bounds empty-page filling and preserves retry after a failed additional page',()=>dom(async(root)=>{
 const queued:any[]=[];const panel=createBrowserPanel(root,'saucepan',{queue:o=>queued.push(o),busy:()=>false,fail:()=>{},info:async()=>{},inspect:async()=>{}});panel.load();
 for(let page=1;page<=4;page++)panel.show({...queued.at(-1),cards:[],hasMore:true});
 expect(queued.map(request=>request.page)).toEqual([1,2,3,4]);expect(root.textContent).toContain('Few matches');
 const more=root.querySelector<HTMLButtonElement>('.load-more')!;more.click();expect(queued.at(-1).page).toBe(5);panel.error('Temporary failure');more.click();expect(queued.at(-1).page).toBe(5);panel.dispose();
}));

test('settings omit suggested tags and retain manual exclusions',()=>dom(async(root,w)=>{
 const changes:string[][]=[];const filters=createFiltersPanel(root,{save:async()=>{},changed:tags=>changes.push(tags),retryLoad:()=>{}});filters.load(['Existing']);
 expect(root.textContent).not.toContain('Suggested tags');expect(root.querySelector('.tag-suggestions')).toBeNull();
 const input=root.querySelector<HTMLInputElement>('input[type=search]')!;input.value='Unique custom tag';root.querySelector('form')!.dispatchEvent(new w.Event('submit',{cancelable:true}));
 expect(changes.at(-1)).toEqual(['Existing','Unique custom tag']);filters.dispose();
}));

test('expired guest sessions renew once; confirmed accounts require login',async()=>{
 for(const kind of ['guest','account']){
  let saved=JSON.stringify({kind,token:'expired',device:'device'}),renewals=0;
  const access=new SourceAccess('unused',{get:async()=>saved,put:async(_,v)=>{saved=v;},fetch:async(url,opts)=>{
   if(url.endsWith('/identify')){renewals++;return Response.json({success:true,sessionToken:'fresh'});}
   return opts.headers['X-Session-Token']==='fresh'?Response.json({success:true}):Response.json({},{status:401});
  }});
  const read=()=>access.json('datacat','/api/characters/recent-public');
  if(kind==='guest'){expect(await Promise.all([read(),read()])).toEqual([{success:true},{success:true}]);expect(renewals).toBe(1);}
  else {await expect(read()).rejects.toThrow('Log in');expect(renewals).toBe(0);}
  await access.close();
 }
});
