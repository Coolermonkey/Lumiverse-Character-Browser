import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createBrowserPanel,type BrowseOptions} from '../src/browse-panel';
import {sourceIds} from '../src/sources';
import {catalogRequest} from '../shared/catalog';
import {chubRequest} from '../shared/chub';
import {saucepanRequest} from '../shared/saucepan';
import {datacatRequest} from '../shared/datacat';
import {sourceTagOptions} from '../src/source-tags';
import {tagKey} from '../shared/tags';

const tick=()=>new Promise(r=>setTimeout(r,0));
const requests={janitor:catalogRequest,chub:chubRequest,saucepan:saucepanRequest,datacat:datacatRequest};
for(const source of sourceIds)for(const mobile of [false,true])test(`${source}: selected tags survive ${mobile?'mobile':'desktop'} sorting, late results and paging`,async()=>{
  const win=new Window(),oldDoc=globalThis.document;(globalThis as any).document=win.document;
  const root=document.createElement('div');document.body.append(root);
  const queued:BrowseOptions[]=[];
  const tags=source==='datacat'?[{value:'21',label:'Adventure'},{value:'22',label:'Fantasy'}]:sourceTagOptions(source).sort((a,b)=>a.label.localeCompare(b.label)).slice(0,2);
  const panel=createBrowserPanel(root,source,{queue:o=>queued.push(o),info:async()=>{},inspect:async()=>{},fail:()=>{},busy:()=>false,fetchTagOptions:source==='datacat'?async()=>({tags}):undefined});
  const trigger=root.querySelector<HTMLButtonElement>('.compact-options')!,apply=root.querySelector<HTMLButtonElement>('.compact-options-done')!;
  const sort=root.querySelector<HTMLSelectElement>('.sort-select')!;
  const choose=(value:string)=>{sort.value=value;sort.dispatchEvent(new win.Event('change'));};
  const selected=()=>[...root.querySelectorAll<HTMLButtonElement>('.tag-chip')].map(input=>input.dataset.value).sort();
  const searchTag=async(label:string)=>{const input=root.querySelector<HTMLInputElement>('.tag-search-field input')!;input.value=label;input.dispatchEvent(new win.Event('input'));if(source==='datacat')await new Promise(r=>setTimeout(r,330));};
  const chips=()=>[...root.querySelectorAll<HTMLButtonElement>('.tag-chip')].map(chip=>chip.getAttribute('aria-label'));
  const assertTags=(options:BrowseOptions)=>{
    expect(options.tags).toEqual(tags);expect(requests[source](options).tags).toEqual(tags);
    expect(chips()).toEqual(tags.map(tag=>'Remove required tag '+tag.label));
  };
  try{
    panel.compact.setCompact(mobile);panel.setIncludeNsfw(true);
    trigger.click();
    for(const tag of tags){await searchTag(tag.label);root.querySelector<HTMLInputElement>(`.include-tag-options input[data-value="${tag.value}"]`)!.click();}
    expect(queued).toHaveLength(0);apply.click();
    assertTags(queued.at(-1)!);
    const initial=queued.at(-1)!;
    for(const feed of [...root.querySelectorAll<HTMLOptionElement>('.sort-select option')].map(o=>o.value).reverse().concat('trending')){
      const before=queued.length;
      trigger.click();
      choose(feed);
      expect(queued).toHaveLength(before);apply.click();
      const current=queued.at(-1)!;expect(current.feed).toBe(feed);assertTags(current);
      expect(selected()).toEqual(tags.map(t=>t.value).sort());
    }
    // A delayed response from the previous sort must not replace the new view.
    trigger.click();choose('popular');apply.click();
    const current=queued.at(-1)!;
    panel.show({...initial,cards:[{id:'old',name:'Old sort',tags:tags.map(t=>t.label),nsfw:false}],hasMore:false});
    expect(root.querySelector('.catalog-card')).toBeNull();assertTags(current);
    panel.show({...current,cards:[{id:'both',name:'Both tags',tags:tags.map(t=>t.label),nsfw:false},{id:'one',name:'Only one tag',tags:[tags[0].label],nsfw:false}],hasMore:true});
    expect([...root.querySelectorAll('.catalog-card h3')].map(n=>n.textContent)).toEqual(['Both tags']);
    const paged=queued.at(-1)!;assertTags(paged);expect(paged.page).toBe(2);
    // Different source results and switching away cannot rewrite this selection.
    panel.setActive(false);panel.setActive(true);assertTags(queued.at(-1)!);
    {
      trigger.click();choose('trending');trigger.click();
      expect(sort.value).toBe('popular');assertTags(queued.at(-1)!);
    }
    // Only an explicit tag removal changes the applied set.
    trigger.click();root.querySelector<HTMLButtonElement>('.tag-chip')!.click();apply.click();
    expect(queued.at(-1)!.tags).toEqual([tags[1]]);
    expect(tagKey(tags[0].label)).not.toBe(tagKey(tags[1].label));
  }finally{panel.dispose();(globalThis as any).document=oldDoc;await win.happyDOM.close();}
});

for(const mobile of [false,true])test(`Janitor custom and built-in tags survive Weekly, Popular and 24h on ${mobile?'mobile':'desktop'}`,async()=>{
  const win=new Window(),oldDoc=globalThis.document;(globalThis as any).document=win.document;
  const root=document.createElement('div');document.body.append(root);const queued:BrowseOptions[]=[];
  const panel=createBrowserPanel(root,'janitor',{queue:o=>queued.push(o),info:async()=>{},inspect:async()=>{},fail:()=>{},busy:()=>false});
  const trigger=root.querySelector<HTMLButtonElement>('.compact-options')!,apply=root.querySelector<HTMLButtonElement>('.compact-options-done')!;
  const sort=root.querySelector<HTMLSelectElement>('.sort-select')!;
  try{
    panel.compact.setCompact(mobile);trigger.click();
    const input=root.querySelector<HTMLInputElement>('.tag-search-field input')!;input.value='Female';input.dispatchEvent(new win.Event('input'));
    const first=root.querySelector<HTMLInputElement>('.include-tag-options input')!;first.click();const builtin=first.dataset.value!;
    input.value='Quiet harbor';input.dispatchEvent(new win.Event('input'));
    root.querySelector<HTMLButtonElement>('.add-custom-tag')!.click();
    apply.click();
    const expected=queued.at(-1)!.tags;
    for(const [feed,period] of [['trending','week'],['popular','24h'],['trending','24h']]){
      trigger.click();sort.value=feed;sort.dispatchEvent(new win.Event('change'));
      if(feed==='trending')root.querySelector<HTMLButtonElement>(period==='week'?'.feed-options button[aria-pressed="false"]':'.feed-options button[aria-label="24 hours"]')!.click();
      apply.click();
      const current=queued.at(-1)!;expect(current).toMatchObject({feed,period,tags:expected});
      const url=new URL(catalogRequest(current).url);expect(url.searchParams.get('tag_id')).toBe(builtin);expect(url.searchParams.get('custom_tags')).toBe('Quiet harbor');
      expect(root.querySelectorAll('.tag-chip')).toHaveLength(2);
    }
  }finally{panel.dispose();(globalThis as any).document=oldDoc;await win.happyDOM.close();}
});
