import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createBrowserPanel} from '../src/browse-panel';
import {sourceIds,type Source} from '../src/sources';

const wait=()=>new Promise(resolve=>setTimeout(resolve,5));
const card=(id:string,hasLorebook:boolean|null=null,extra:any={})=>({id,name:id,nsfw:false,tags:[],tagsKnown:true,hasLorebook,...extra});
async function dom(run:(root:HTMLElement,w:Window)=>Promise<void>){
  const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
  const root=document.createElement('div');document.body.append(root);
  try{await run(root,w);}finally{(globalThis as any).document=old;await w.happyDOM.close();}
}
function setup(root:HTMLElement,source:Source,extra:any={}){
  const requests:any[]=[];
  const panel=createBrowserPanel(root,source,{queue:o=>requests.push(o),info:async()=>{},inspect:async()=>{},busy:()=>false,fail:()=>{},...extra});
  const filter=()=>root.querySelector<HTMLInputElement>('.lorebook-filter input')!;
  const button=(text:string)=>[...root.querySelectorAll('button')].find(button=>button.textContent===text)!;
  const names=()=>[...root.querySelectorAll('.catalog-card h3')].map(node=>node.textContent);
  const show=(cards:any[],hasMore=false,page=requests.at(-1).page)=>panel.show({...requests.at(-1),page,cards,hasMore,cursor:'next'});
  return{panel,requests,filter,button,names,show};
}

for(const source of sourceIds)test(source+' lorebook filter is local, verifies unknowns and keeps failed checks retryable',()=>dom(async(root)=>{
  const calls:string[][]=[],pending:((value:any)=>void)[]=[];
  const s=setup(root,source,{fetchLorebooks:(ids:string[])=>{calls.push(ids);return new Promise(resolve=>pending.push(resolve));}});
  try{
    s.panel.load();s.show([card('known',true),card('none',false),card('unknown'),card('failed')]);
    expect(calls).toHaveLength(0);expect(s.names()).toEqual(['known','none','unknown','failed']);
    const first=root.querySelector('.catalog-card');
    s.filter().click();expect(s.names()).toEqual(['known']);expect(root.querySelector('.catalog-card')).toBe(first);
    expect(calls).toEqual([['unknown','failed']]);expect(s.requests).toHaveLength(1);
    expect(s.requests[0]).not.toHaveProperty('lorebooksOnly');expect(root.textContent).toContain('2 checking lorebooks');
    pending.shift()!({cards:[{id:'unknown',hasLorebook:true},{id:'failed',hasLorebook:null}]});await wait();
    expect(s.names()).toEqual(['known','unknown']);expect(root.textContent).toContain('1 lorebook check unavailable');
    expect(root.textContent).toContain('1 hidden by filters');expect(s.button('Retry lorebook checks').hidden).toBe(false);
    s.button('Retry lorebook checks').click();expect(calls.at(-1)).toEqual(['failed']);
    pending.shift()!({cards:[{id:'failed',hasLorebook:false}]});await wait();
    expect(s.names()).toEqual(['known','unknown']);expect(root.textContent).toContain('2 hidden by filters');expect(s.button('Retry lorebook checks').hidden).toBe(true);
    s.filter().click();expect(s.names()).toEqual(['known','none','unknown','failed']);
    s.filter().click();expect(s.names()).toEqual(['known','unknown']);expect(calls).toHaveLength(2);
  }finally{s.panel.dispose();}
}));

test('lorebook filter is absent without a checking action and compact edits apply or cancel locally',()=>dom(async(root)=>{
  const unavailable=setup(root,'janitor');expect(unavailable.filter()).toBeNull();unavailable.panel.dispose();root.replaceChildren();
  const calls:string[][]=[];
  const s=setup(root,'janitor',{fetchLorebooks:async(ids:string[])=>{calls.push(ids);return{cards:ids.map(id=>({id,hasLorebook:true}))};}});
  try{
    s.panel.load();s.show([card('a'),card('b',false)]);s.panel.compact.setCompact(true);
    const open=root.querySelector<HTMLButtonElement>('.compact-options')!,apply=root.querySelector<HTMLButtonElement>('.compact-options-done')!;
    open.click();s.filter().click();expect(s.names()).toEqual(['a','b']);expect(calls).toHaveLength(0);
    open.click();expect(s.filter().checked).toBe(false);expect(s.names()).toEqual(['a','b']);
    open.click();s.filter().click();apply.click();await wait();
    expect(s.filter().checked).toBe(true);expect(s.names()).toEqual(['a']);expect(calls).toEqual([['a']]);expect(s.requests).toHaveLength(1);
    open.click();s.filter().click();s.panel.compact.close();expect(s.filter().checked).toBe(true);expect(s.names()).toEqual(['a']);
  }finally{s.panel.dispose();}
}));

test('safety and completed tag checks gate lorebook requests before any unchecked card is rendered',()=>dom(async(root)=>{
  const loreCalls:string[][]=[],tagCalls:string[][]=[],tagPending:((value:any)=>void)[]=[];
  const s=setup(root,'datacat',{
    fetchTags:(ids:string[])=>{tagCalls.push(ids);return new Promise(resolve=>tagPending.push(resolve));},
    fetchLorebooks:async(ids:string[])=>{loreCalls.push(ids);return{cards:ids.map(id=>({id,hasLorebook:true}))};}
  });
  try{
    s.panel.setExcludedTags(['Angst']);s.filter().click();s.panel.load();
    s.show([card('adult',null,{nsfw:true}),card('unrated',null,{nsfw:null}),card('excluded',null,{tags:['Angst']}),card('unchecked',null,{tagsKnown:false}),card('excluded-later',null,{tagsKnown:false}),card('no-lore',false,{tagsKnown:false})]);
    expect(s.names()).toEqual([]);expect(loreCalls).toEqual([]);expect(tagCalls).toEqual([['unchecked','excluded-later']]);
    tagPending[0]({cards:[{id:'unchecked',tagsKnown:true,tags:['Fantasy']},{id:'excluded-later',tagsKnown:true,tags:['Angst']}]});await wait();
    expect(loreCalls).toEqual([['unchecked']]);expect(s.names()).toEqual(['unchecked']);
  }finally{s.panel.dispose();}
}));

test('lorebook checks use one two-card batch, pause when hidden or disabled, and cache in-flight results',()=>dom(async(root)=>{
  const calls:string[][]=[],pending:((value:any)=>void)[]=[];
  const s=setup(root,'janitor',{fetchLorebooks:(ids:string[])=>{calls.push(ids);return new Promise(resolve=>pending.push(resolve));}});
  const finish=async()=>{const ids=calls.at(-1)!;pending.shift()!({cards:ids.map(id=>({id,hasLorebook:true}))});await wait();};
  try{
    s.filter().click();s.panel.load();s.panel.setActive(false);s.show(['a','b','c','d','e'].map(id=>card(id)));
    expect(calls).toHaveLength(0);s.panel.setActive(true);expect(calls).toEqual([['a','b']]);
    s.filter().click();s.filter().click();expect(calls).toHaveLength(1);
    s.filter().click();await finish();expect(calls).toHaveLength(1);expect(s.names()).toEqual(['a','b','c','d','e']);
    s.filter().click();expect(calls).toEqual([['a','b'],['c','d']]);expect(s.names()).toEqual(['a','b']);
    s.panel.setActive(false);await finish();expect(calls).toHaveLength(2);
    s.panel.setActive(true);expect(calls.at(-1)).toEqual(['e']);
    s.panel.dispose();await finish();expect(calls).toHaveLength(3);expect(s.names()).toEqual([]);
  }finally{s.panel.dispose();}
}));

test('stale lorebook replies cannot affect a refreshed card with the same ID',()=>dom(async(root)=>{
  const calls:string[][]=[],pending:((value:any)=>void)[]=[];
  const s=setup(root,'janitor',{fetchLorebooks:(ids:string[])=>{calls.push(ids);return new Promise(resolve=>pending.push(resolve));}});
  try{
    s.filter().click();s.panel.load();s.show([card('same',null,{name:'Old'})]);
    s.panel.refresh();s.show([card('same',null,{name:'New'})]);expect(calls).toHaveLength(2);
    pending.shift()!({cards:[{id:'same',hasLorebook:true}]});await wait();
    expect(s.names()).toEqual([]);expect(calls).toHaveLength(2);
    pending.shift()!({cards:[{id:'same',hasLorebook:false}]});await wait();
    expect(s.names()).toEqual([]);expect(root.textContent).toContain('No matches for these filters');
    s.filter().click();expect(s.names()).toEqual(['New']);
  }finally{s.panel.dispose();}
}));

test('a failed lorebook request stays unknown and can be retried without reloading the catalog',()=>dom(async(root)=>{
  let attempts=0;
  const s=setup(root,'janitor',{fetchLorebooks:async(ids:string[])=>{if(++attempts===1)throw Error('temporary');return{cards:ids.map(id=>({id,hasLorebook:true}))};}});
  try{
    s.filter().click();s.panel.load();s.show([card('unavailable')]);await wait();
    expect(s.names()).toEqual([]);expect(root.textContent).toContain('1 lorebook check unavailable');expect(root.textContent).not.toContain('hidden by filters');
    expect(root.textContent).not.toContain('No matches');s.button('Retry lorebook checks').click();await wait();
    expect(s.names()).toEqual(['unavailable']);expect(s.requests).toHaveLength(1);expect(attempts).toBe(2);
  }finally{s.panel.dispose();}
}));

for(const source of sourceIds)test(source+' lorebook scanning streams sparse matches across pages until twenty are visible',()=>dom(async(root)=>{
  const calls:string[][]=[],pending:((value:any)=>void)[]=[];
  const s=setup(root,source,{fetchLorebooks:(ids:string[])=>{calls.push(ids);return new Promise(resolve=>pending.push(resolve));}});
  try{
    s.filter().click();s.panel.load();
    for(let page=1;page<=10;page++){
      expect(s.requests.at(-1).page).toBe(page);
      s.show([card(page+'a'),card(page+'b'),...Array.from({length:4},(_,i)=>card(page+'no'+i,false))],true);
      expect(s.requests).toHaveLength(page);expect(root.textContent).toContain('checking lorebooks');
      pending.shift()!({cards:[{id:page+'a',hasLorebook:true},{id:page+'b',hasLorebook:true}]});await wait();
      expect(s.names()).toHaveLength(page*2);
    }
    expect(s.requests).toHaveLength(10);expect(root.textContent).toContain('60 cards scanned');
    expect(s.button('Stop searching').hidden).toBe(true);expect(s.button('Load more cards').hidden).toBe(false);
    s.button('Load more cards').click();expect(s.requests.at(-1)).toMatchObject({page:11,cursor:'next'});
    s.show(Array.from({length:20},(_,i)=>card('next'+i,true)),true);
    expect(s.names()).toHaveLength(40);expect(s.requests).toHaveLength(11);expect(s.button('Load more cards').hidden).toBe(false);
  }finally{s.panel.dispose();}
}));

test('Stop and Resume preserve the match goal and finish untried current-page cards before paging',()=>dom(async(root)=>{
  const calls:string[][]=[],pending:((value:any)=>void)[]=[];
  const s=setup(root,'janitor',{fetchLorebooks:(ids:string[])=>{calls.push(ids);return new Promise(resolve=>pending.push(resolve));}});
  const finish=async()=>{pending.shift()!({cards:calls.at(-1)!.map(id=>({id,hasLorebook:true}))});await wait();};
  try{
    s.filter().click();s.panel.load();s.show(['a','b','c','d'].map(id=>card(id)),true);
    expect(s.button('Stop searching').hidden).toBe(false);s.button('Stop searching').click();
    await finish();expect(s.names()).toEqual(['a','b']);expect(calls).toEqual([['a','b']]);expect(s.requests).toHaveLength(1);
    expect(root.textContent).toContain('Search paused');expect(root.textContent).toContain('2 not yet checked for lorebooks');
    s.button('Resume search').click();expect(calls).toEqual([['a','b'],['c','d']]);expect(root.textContent).toContain('Searching for 20 matches');
    await finish();expect(s.requests.at(-1).page).toBe(2);expect(s.names()).toEqual(['a','b','c','d']);
    s.button('Stop searching').click();s.show([card('e'),card('f')],true);expect(calls).toHaveLength(2);expect(s.requests).toHaveLength(2);
    s.button('Resume search').click();expect(calls.at(-1)).toEqual(['e','f']);await finish();
    expect(s.requests.at(-1).page).toBe(3);expect(root.textContent).toContain('Searching for 20 matches');
    s.show(Array.from({length:14},(_,i)=>card('last'+i,true)),true);expect(s.names()).toHaveLength(20);expect(s.requests).toHaveLength(3);
  }finally{s.panel.dispose();}
}));

test('reaching the goal finishes checks on the current page before Load more requests another page',()=>dom(async(root)=>{
  const calls:string[][]=[],pending:((value:any)=>void)[]=[];
  const s=setup(root,'chub',{fetchLorebooks:(ids:string[])=>{calls.push(ids);return new Promise(resolve=>pending.push(resolve));}});
  try{
    s.filter().click();s.panel.load();s.show([...Array.from({length:20},(_,i)=>card('known'+i,true)),card('a'),card('b'),card('c')],true);
    expect(s.names()).toHaveLength(20);expect(s.button('Load more cards').hidden).toBe(true);
    s.button('Load more cards').click();expect(s.requests).toHaveLength(1);
    pending.shift()!({cards:[{id:'a',hasLorebook:false},{id:'b',hasLorebook:false}]});await wait();expect(calls.at(-1)).toEqual(['c']);
    pending.shift()!({cards:[{id:'c',hasLorebook:false}]});await wait();expect(s.button('Load more cards').hidden).toBe(false);
    s.button('Load more cards').click();expect(s.requests.at(-1).page).toBe(2);expect(root.textContent).toContain('Searching for 40 matches');
  }finally{s.panel.dispose();}
}));

test('eight consecutive unavailable checks pause within the current page and Resume checks its remaining cards',()=>dom(async(root)=>{
  const calls:string[][]=[];let healthy=false;
  const s=setup(root,'janitor',{fetchLorebooks:async(ids:string[])=>{calls.push(ids);return{cards:ids.map(id=>({id,hasLorebook:healthy?true:null}))};}});
  try{
    s.filter().click();s.panel.load();s.show(Array.from({length:12},(_,i)=>card(String(i))),true);await wait();
    expect(calls).toHaveLength(4);expect(calls.flat()).toEqual(['0','1','2','3','4','5','6','7']);expect(s.requests).toHaveLength(1);
    expect(root.textContent).toContain('8 consecutive lorebook checks unavailable');expect(root.textContent).toContain('4 not yet checked for lorebooks');
    healthy=true;s.button('Resume search').click();await wait();
    expect(calls.slice(4).flat()).toEqual(['8','9','10','11']);expect(s.names()).toHaveLength(4);expect(s.requests.at(-1).page).toBe(2);
  }finally{s.panel.dispose();}
}));

test('unknown metadata on successive pages pauses promptly instead of crawling the source',()=>dom(async(root)=>{
  const s=setup(root,'janitor',{fetchLorebooks:async(ids:string[])=>({cards:ids.map(id=>({id,hasLorebook:null}))})});
  try{
    s.filter().click();s.panel.load();
    for(let page=1;page<=4;page++){expect(s.requests.at(-1).page).toBe(page);s.show([card(page+'a'),card(page+'b')],true);await wait();}
    expect(s.requests).toHaveLength(4);expect(root.textContent).toContain('8 consecutive lorebook checks unavailable');
    s.button('Resume search').click();expect(s.requests.at(-1).page).toBe(5);
    s.show(Array.from({length:20},(_,i)=>card('confirmed'+i,true)),true);expect(s.names()).toHaveLength(20);expect(s.requests).toHaveLength(5);
  }finally{s.panel.dispose();}
}));

test('new confirmed listing evidence prevents unavailable probes from stopping a productive search',()=>dom(async(root)=>{
  const s=setup(root,'janitor',{fetchLorebooks:async(ids:string[])=>({cards:ids.map(id=>({id,hasLorebook:null}))})});
  try{
    s.filter().click();s.panel.load();
    for(let page=1;page<=10;page++){
      expect(s.requests.at(-1).page).toBe(page);s.show([card(page+'a',true),card(page+'b',true),card(page+'unknown')],true);await wait();
    }
    expect(s.names()).toHaveLength(20);expect(s.requests).toHaveLength(10);expect(root.textContent).not.toContain('Search paused');
    expect(root.textContent).toContain('10 lorebook checks unavailable');
  }finally{s.panel.dispose();}
}));

test('thirty searched source pages pause with a resumable budget, while confirmed negatives are not errors',()=>dom(async(root)=>{
  const s=setup(root,'janitor',{fetchLorebooks:async(ids:string[])=>({cards:ids.map(id=>({id,hasLorebook:false}))})});
  try{
    s.filter().click();s.panel.load();
    for(let page=1;page<=30;page++){expect(s.requests.at(-1).page).toBe(page);s.show([card(String(page),false)],true);}
    expect(s.requests).toHaveLength(30);expect(root.textContent).toContain('30 source pages searched');expect(root.textContent).not.toContain('checks unavailable');
    s.button('Resume search').click();expect(s.requests.at(-1).page).toBe(31);
    s.show([card('last',true)],false);expect(s.names()).toEqual(['last']);expect(root.textContent).toContain('End of results');
    expect(s.button('Resume search').hidden).toBe(true);expect(s.button('Load more cards').hidden).toBe(true);
  }finally{s.panel.dispose();}
}));

test('three pages without new IDs pause duplicate feeds and an empty final page ends cleanly',()=>dom(async(root)=>{
  const s=setup(root,'janitor',{fetchLorebooks:async()=>({cards:[]})});
  try{
    s.filter().click();s.panel.load();s.show([card('same',false)],true);
    for(let page=2;page<=4;page++){expect(s.requests.at(-1).page).toBe(page);s.show([card('same',false)],true);}
    expect(s.requests).toHaveLength(4);expect(root.textContent).toContain('3 pages returned no new cards');expect(root.textContent).toContain('1 card scanned');
    s.button('Resume search').click();expect(s.requests.at(-1).page).toBe(5);s.show([],false);
    expect(root.textContent).toContain('End of results');expect(s.button('Resume search').hidden).toBe(true);expect(s.button('Stop searching').hidden).toBe(true);
  }finally{s.panel.dispose();}
}));

test('new searches and applied filter changes reset a stopped lorebook search',()=>dom(async(root,w)=>{
  const calls:string[][]=[];
  const s=setup(root,'janitor',{fetchLorebooks:async(ids:string[])=>{calls.push(ids);return{cards:ids.map(id=>({id,hasLorebook:true}))};}});
  try{
    s.filter().click();s.panel.load();s.button('Stop searching').click();s.show([card('before')],false);expect(calls).toHaveLength(0);
    const search=root.querySelector<HTMLInputElement>('input[type=search]')!;search.value='different';root.querySelector('form')!.dispatchEvent(new w.Event('submit',{cancelable:true}));
    s.show([card('after')],false);await wait();expect(calls).toEqual([['after']]);expect(s.names()).toEqual(['after']);
    s.panel.refresh();s.button('Stop searching').click();s.show([card('filtered')],false);expect(calls).toHaveLength(1);
    s.panel.setExcludedTags(['Angst']);await wait();expect(calls.at(-1)).toEqual(['filtered']);expect(s.names()).toEqual(['filtered']);
  }finally{s.panel.dispose();}
}));

test('catalog errors immediately stop the searching indicator and retain the page retry',()=>dom(async(root)=>{
  const s=setup(root,'janitor',{fetchLorebooks:async()=>({cards:[]})});
  try{
    s.filter().click();s.panel.load();s.show([card('found',true)],true);
    expect(s.requests.at(-1).page).toBe(2);expect(s.button('Stop searching').hidden).toBe(false);
    s.panel.error('Temporary browse failure');expect(s.button('Stop searching').hidden).toBe(true);expect(root.textContent).toContain('Temporary browse failure');
    expect(s.button('Retry JanitorAI').hidden).toBe(false);expect(s.names()).toEqual(['found']);
  }finally{s.panel.dispose();}
}));

test('overlapping catalog pages retain verified lorebook metadata and can supply newly known results',()=>dom(async(root)=>{
  const calls:string[][]=[],pending:((value:any)=>void)[]=[];
  const s=setup(root,'chub',{fetchLorebooks:(ids:string[])=>{calls.push(ids);return new Promise(resolve=>pending.push(resolve));}});
  try{
    s.filter().click();s.panel.load();s.show([card('cached'),card('from-listing')]);
    s.show([card('from-listing',true)],false,2);
    pending.shift()!({cards:[{id:'cached',hasLorebook:true},{id:'from-listing',hasLorebook:false}]});await wait();
    expect(s.names()).toEqual(['cached','from-listing']);
    const first=root.querySelector('.catalog-card');s.show([card('cached'),card('from-listing',false)],false,3);
    expect(s.names()).toEqual(['cached','from-listing']);expect(root.querySelector('.catalog-card')).toBe(first);expect(calls).toHaveLength(1);
  }finally{s.panel.dispose();}
}));
