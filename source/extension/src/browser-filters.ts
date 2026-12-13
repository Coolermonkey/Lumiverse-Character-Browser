import {tagKey,validateExcludedTags} from '../shared/tags';
export function createFiltersPanel(root:HTMLElement,actions:{save:(tags:string[],includeNsfw:boolean)=>Promise<any>;changed:(tags:string[],includeNsfw:boolean)=>void;saved?:()=>void;retryLoad:()=>void}){
  const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',parent:HTMLElement=root)=>{const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;};
  let excluded:string[]=[],includeNsfw=false,ready=false,saving=false,revision=0,savedRevision=0,dead=false;
  el('h2','Browsing preferences');el('p','Your content filters and excluded tags apply to all sites and save automatically to your Lumiverse account.').className='muted';
  const status=el('p','Loading filters…');status.className='filter-save-status';status.setAttribute('role','status');
  const retry=el('button','Retry');retry.type='button';retry.hidden=true;retry.onclick=()=>ready?void persist():actions.retryLoad();
  const controls=el('fieldset');controls.className='filter-controls';controls.disabled=true;
  el('legend','Content',controls);
  const content=el('label','',controls);content.className='check content-setting';const nsfw=el('input','',content);nsfw.type='checkbox';nsfw.setAttribute('role','switch');el('span','Show NSFW cards',content);
  el('p','Include cards marked NSFW. This filter relies on site ratings, so unrated or mislabeled content may still appear.',controls).className='muted';
  nsfw.onchange=()=>{includeNsfw=nsfw.checked;revision++;actions.changed([...excluded],includeNsfw);void persist();};
  el('h3','Excluded tags',controls);
  const chips=el('div','',controls);chips.className='excluded-tags';chips.setAttribute('aria-label','Excluded tags');
  const form=el('form','',controls);form.className='filter-add';
  const label=el('label','Add excluded tags',form),input=el('input','',label);input.type='search';input.placeholder='Enter tags, separated by commas';input.maxLength=2000;
  const add=el('button','Exclude',form);add.type='submit';add.className='primary';
  const message=el('p','',controls);message.className='muted';message.setAttribute('role','status');
  const help=el('details','',controls);help.className='cp-disclosure';el('summary','How tag matching works',help);el('p','Tags match whole words or phrases, ignoring case, emoji, spaces, hyphens and underscores. For example, “male” won’t hide “female.” Selecting an excluded tag in Browse allows just that tag for the current search.',help).className='muted';
  function update(next:string[]){try{excluded=validateExcludedTags(next);revision++;actions.changed([...excluded],includeNsfw);render();void persist();}catch(e){message.textContent=(e as Error).message;}}
  function remove(key:string){update(excluded.filter(t=>tagKey(t)!==key));}
  function render(){
    chips.replaceChildren();if(!excluded.length)el('p','No tags excluded.',chips).className='muted';
    for(const tag of excluded){const b=el('button',tag+' ×',chips);b.type='button';b.className='tag-chip';b.setAttribute('aria-label','Allow '+tag);b.onclick=()=>remove(tagKey(tag));}
  }

  async function persist(){
    if(saving||!ready||dead)return;saving=true;retry.hidden=true;
    try{let changed=false;while(savedRevision!==revision&&!dead){const current=revision,snapshot=[...excluded];status.textContent='Saving…';await actions.save(snapshot,includeNsfw);savedRevision=current;changed=true;}if(!dead){status.textContent='Saved';if(changed)actions.saved?.();}}
    catch{if(!dead){status.textContent='Changes apply here, but could not be saved. Retry before closing.';retry.hidden=false;}}
    finally{saving=false;}
  }
  input.oninput=()=>{message.textContent='';};
  form.onsubmit=e=>{e.preventDefault();const raw=input.value.split(/[,\n]+/).map(t=>t.trim()).filter(Boolean);if(!raw.length)return;try{const tags=validateExcludedTags(raw);input.value='';message.textContent='';update([...excluded,...tags]);}catch(e){message.textContent=(e as Error).message;}};
  return {
    load(value:unknown,showNsfw=false){excluded=validateExcludedTags(value);includeNsfw=showNsfw===true;nsfw.checked=includeNsfw;ready=true;controls.disabled=false;status.textContent='';retry.hidden=true;actions.changed([...excluded],includeNsfw);render();},
    loadError(){status.textContent='Could not load your saved filters. Retry to start browsing.';retry.hidden=false;},
    dispose(){dead=true;},
  };
}
