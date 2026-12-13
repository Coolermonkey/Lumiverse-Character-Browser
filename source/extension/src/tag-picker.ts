import {catalogTags,tagKey,validateTagFilters,type TagFilter} from '../shared/tags';
import {sourceTagOptions} from './source-tags';
import {sourceName,type Source} from './sources';

/** Search relevance wins over selection state and alphabetical ordering. */
export function rankTagOptions(tags:TagFilter[],search:string,selected:ReadonlySet<string>=new Set()):TagFilter[]{
  const query=tagKey(search);
  if(!query)return [...tags].sort((a,b)=>Number(selected.has(b.value))-Number(selected.has(a.value))||a.label.localeCompare(b.label));
  return tags.map(tag=>{
    const key=tagKey(tag.label),at=key.indexOf(query);
    const wordPrefix=tag.label.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u).some(word=>word.startsWith(query));
    const rank=key===query?0:key.startsWith(query)?1:wordPrefix?2:3;
    return {tag,key,at,rank};
  }).filter(row=>row.at>=0).sort((a,b)=>a.rank-b.rank||a.at-b.at||a.key.length-b.key.length||a.tag.label.localeCompare(b.tag.label)).map(row=>row.tag);
}

export function createTagPicker(parent:HTMLElement,chips:HTMLElement,source:Source,actions:{changed:(tags:TagFilter[])=>void;fetch?:(query:string,signal:AbortSignal)=>Promise<{tags:TagFilter[]}>}){
  const doc=parent.ownerDocument;
  const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',into:HTMLElement=parent)=>{const node=doc.createElement(tag);node.textContent=text;into.append(node);return node;};
  const picker=el('section');picker.className='include-tag-picker';picker.setAttribute('aria-label',sourceName(source)+' tags');
  const button=(text:string,run:()=>void,into:HTMLElement=picker)=>{const b=el('button',text,into);b.type='button';b.onclick=run;return b;};
  const toolbar=el('div','',picker);toolbar.className='tag-menu-actions';
  const title=el('strong','Tags',toolbar),count=el('span','',title);count.className='tag-selection-count';
  // Clearing the last chip disables Clear. Keep Escape in the editor without reopening the keyboard.
  title.tabIndex=-1;
  const clear=button('Clear tags',()=>{if(commit([])){render();title.focus({preventScroll:true});}},toolbar);
  picker.append(chips);
  const hint=el('p','Match all selected tags',picker);hint.className='muted tag-match-hint';
  const label=el('label','',picker);label.className='tag-search-field';
  const input=el('input','',label);input.type='search';input.maxLength=90;input.placeholder='Type to find tags…';input.autocomplete='off';input.setAttribute('aria-label','Find '+sourceName(source)+' tags');
  const status=el('p','',picker);status.className='muted tag-search-status';status.setAttribute('role','status');
  const list=el('div','',picker);list.className='include-tag-options';list.setAttribute('role','group');list.setAttribute('aria-label','Matching tags');list.hidden=true;
  const add=button('Use this tag',()=>{
    const label=input.value.trim();if(!tagKey(label))return;
    choose({value:source==='janitor'?'custom:'+label:label,label});
  });add.className='add-custom-tag';add.hidden=true;
  const retry=button('Retry tags',()=>void loadOptions());retry.hidden=true;
  const known=new Map(sourceTagOptions(source).map(t=>[t.value,t]));
  const cache=new Map<string,TagFilter[]>();
  let selected:TagFilter[]=[],remote:TagFilter[]=[],active=false,dead=false,generation=0,timer:ReturnType<typeof setTimeout>|undefined;
  let pending:AbortController|undefined;
  function invalidate(){generation++;clearTimeout(timer);pending?.abort();pending=undefined;retry.hidden=true;}
  function commit(tags:TagFilter[]):boolean{
    try{
      const next=validateTagFilters(tags,source);
      if(JSON.stringify(next)!==JSON.stringify(selected)){actions.changed([...next]);selected=next;}
      paintChips();return true;
    }catch(e){status.textContent=(e as Error).message;return false;}
  }
  function paintChips(){
    count.textContent=' · '+selected.length+' selected';chips.replaceChildren();chips.hidden=!selected.length;clear.disabled=!selected.length;
    for(const tag of selected){
      const chip=button(tag.label+' ×',()=>{
        if(commit(selected.filter(t=>t.value!==tag.value))){render();(chips.querySelector<HTMLButtonElement>('button')||title).focus({preventScroll:true});}
      },chips);chip.className='tag-chip';chip.dataset.value=tag.value;chip.setAttribute('aria-label','Remove required tag '+tag.label);
    }
  }
  function choose(tag:TagFilter){
    if(!active||dead)return;
    if(!commit([...selected,tag])){renderChecks();return;}
    invalidate();input.value='';remote=[];render();
    // A completed selection focuses a non-editable control. Focusing the
    // search input here would reopen mobile software keyboards.
    [...chips.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.dataset.value===tag.value)?.focus({preventScroll:true});
  }
  function renderChecks(){for(const input of list.querySelectorAll<HTMLInputElement>('input'))input.checked=selected.some(t=>t.value===input.dataset.value);}
  function render(){
    const query=tagKey(input.value);
    if(!query||!active){list.replaceChildren();list.hidden=true;add.hidden=true;status.textContent='Type to see matching tags.';return;}
    const all=new Map([...known,...remote.map(t=>[t.value,t] as const),...selected.map(t=>[t.value,t] as const)]);
    const values=new Set(selected.map(t=>t.value));
    const matches=rankTagOptions([...all.values()],input.value).filter(t=>!values.has(t.value)),visible=matches.slice(0,100);
    // Reuse rows during remote search updates so keyboard focus stays stable.
    const rows=new Map([...list.querySelectorAll<HTMLLabelElement>('label.check')].map(row=>[row.querySelector<HTMLInputElement>('input')!.dataset.value,row]));
    for(const [index,tag]of visible.entries()){
      let row=rows.get(tag.value);
      if(!row){row=doc.createElement('label');row.className='check';const check=el('input','',row);check.type='checkbox';check.dataset.value=tag.value;el('span',tag.label,row);}
      const check=row.querySelector<HTMLInputElement>('input')!;check.checked=false;check.onchange=()=>choose(tag);
      row.querySelector('span')!.textContent=tag.label;
      if(list.children[index]!==row)list.insertBefore(row,list.children[index]||null);
      rows.delete(tag.value);
    }
    for(const row of rows.values())row.remove();
    list.hidden=!visible.length;
    add.hidden=!['janitor','chub'].includes(source)||[...all.values()].some(t=>tagKey(t.label)===query)||input.value.includes(',');add.textContent='Use “'+input.value.trim()+'”';
    status.textContent=matches.length>100?'Showing 100 matches. Keep typing to narrow them.':matches.length?matches.length+' matching '+(matches.length===1?'tag':'tags'):'No new matching tags.';
  }
  async function loadOptions(){
    const query=input.value.trim();if(!actions.fetch||dead||!active||!tagKey(query))return;
    pending?.abort();pending=undefined;
    const id=++generation;retry.hidden=true;
    if(cache.has(query)){remote=cache.get(query)!;render();return;}
    const controller=new AbortController();pending=controller;
    status.textContent='Finding tags…';
    try{
      const result=await actions.fetch(query,controller.signal);if(dead||!active||id!==generation||controller.signal.aborted)return;
      if(!Array.isArray(result.tags))throw Error('Invalid tag list');
      remote=result.tags.filter(t=>t&&typeof t.label==='string'&&typeof t.value==='string').map(t=>({value:t.value,label:catalogTags([t.label])[0]})).filter(t=>t.label);
      cache.set(query,remote);while(cache.size>30)cache.delete(cache.keys().next().value!);render();
    }catch{if(!dead&&active&&id===generation&&!controller.signal.aborted){status.textContent='More tags could not be loaded.';retry.hidden=false;}}
    finally{if(pending===controller)pending=undefined;}
  }
  input.oninput=()=>{invalidate();remote=[];list.scrollTop=0;render();if(actions.fetch&&tagKey(input.value))timer=setTimeout(()=>void loadOptions(),300);};
  input.onkeydown=e=>{
    if(e.key==='Enter'){e.preventDefault();e.stopPropagation();}
    if(e.key==='Escape'&&input.value){e.preventDefault();e.stopPropagation();invalidate();input.value='';remote=[];render();}
  };
  paintChips();render();
  return {
    heading:toolbar,
    activate(){active=true;invalidate();input.value='';remote=[];render();},
    deactivate(){active=false;invalidate();input.value='';remote=[];render();},
    restore(tags:TagFilter[]){selected=[...tags];paintChips();render();},
    observe(tags:string[]){if(source!=='chub'&&source!=='janitor')return;for(const label of catalogTags(tags)){if([...known.values()].some(t=>tagKey(t.label)===tagKey(label)))continue;if(known.size>=2000)break;const value=source==='janitor'?'custom:'+label:label;known.set(value,{value,label});}},
    dispose(){dead=true;active=false;invalidate();},
  };
}
