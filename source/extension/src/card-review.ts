import {fitReader} from './reader-layout';
import {createLoreCleanup} from './lore-cleanup';
import {createGreetingPager} from './greeting-pager';
import {appendPageContent,hasPageMarkup,sourcePageUrl} from './page-info';
import {responsiveContent} from './responsive-content';
import {sourceHosts,sourceIds,sourceName} from './sources';
import {compactSectionPicker} from './workspace-design';
import {applyCleanup} from '../shared/lore-cleanup';
import {normalizeRecoveryTestNotices} from '../shared/recovery-test-notices';
import {createScriptReview} from './script-review';
import {createLoreRetrievalSummary} from './lore-retrieval-summary';

const icons={
  inbox:'M3 14l3-9h12l3 9v5H3z M3 14h5l2 3h4l2-3h5',
  Details:'M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h6',
  Greetings:'M20 4H4v13h4v4l5-4h7z',
  Lorebooks:'M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1z M12 6v14',
  Scripts:'M8 6L2 12l6 6M16 6l6 6-6 6M14 3l-4 18',
  save:'M6 3h12v18l-6-4-6 4z M9 9h6 M12 6v6',
};
export function reviewIcon(name:keyof typeof icons){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('stroke-linecap','round');
  path.setAttribute('d',icons[name]);svg.append(path);return svg;
}
let sequence=0;
/** Presentation only. Saving is owned by the caller. */
export function createCardReview(root:HTMLElement,card:any){
  if(card.receipt?.loreCleanup&&card.receipt.status!=='failed'){
    try{card=applyCleanup(card,card.receipt.loreCleanup);}
    catch{card={...card,notices:[...(card.notices||[]),'The saved entry layout could not be reconstructed. Showing the original recovered text.']};}
  }
  const instance=++sequence,c=card.character||{},books=card.books||[];
  const responsive=responsiveContent();
  const text=(value:unknown)=>typeof value==='string'?value:'';
  const el=<K extends keyof HTMLElementTagNameMap>(tag:K,value='',parent:HTMLElement=root)=>{const node=document.createElement(tag);node.textContent=value;parent.append(node);return node;};
  root.className='jar-native review-popup';
  const releaseReader=fitReader(root,820);
  const toolbar=el('div');toolbar.className='review-toolbar';
  const title=el('strong','Review extraction',toolbar);title.prepend(reviewIcon('inbox'));
  const more=el('details','',toolbar);more.className='review-more';
  const moreSummary=el('summary','•••',more);moreSummary.setAttribute('aria-label','More review options');
  const menu=el('div','',more);menu.className='review-menu';
  const discardChoice=el('button','Discard download…',menu);discardChoice.type='button';
  const confirm=el('div','',menu);confirm.hidden=true;
  el('strong','Discard this download?',confirm);el('p','This removes the unsaved extraction from review.',confirm);
  const keep=el('button','Keep download',confirm);keep.type='button';
  function resetMenu(){confirm.hidden=true;discardChoice.hidden=false;}
  function closeMenu(){more.open=false;resetMenu();}
  more.ontoggle=()=>{if(!more.open)resetMenu();};
  discardChoice.onclick=()=>{discardChoice.hidden=true;confirm.hidden=false;keep.focus();};
  function cancelMenu(){closeMenu();moreSummary.focus();}
  keep.onclick=cancelMenu;
  more.addEventListener('keydown',event=>{if(event.key==='Escape'&&more.open){event.preventDefault();event.stopPropagation();cancelMenu();}});
  more.addEventListener('focusout',event=>{if(event.relatedTarget&&!more.contains(event.relatedTarget as Node))closeMenu();});
  root.addEventListener('pointerdown',event=>{if(!more.contains(event.target as Node))closeMenu();});
  const allowDiscard=(allowed:boolean)=>{more.hidden=!allowed;if(!allowed)closeMenu();};
  const scroll=el('div');scroll.className='review-scroll';scroll.tabIndex=0;scroll.setAttribute('aria-label','Retrieved card contents');
  const header=el('header','',scroll);header.className='review-header';
  if(card.hasAvatar&&card.avatarUrl){
    const image=el('img','',header);image.alt='';image.decoding='async';
    image.onerror=()=>image.remove();image.src=card.avatarUrl;
  }
  const heading=el('div','',header);heading.className='review-heading';
  el('p',sourceName(card.source),heading).className='review-eyebrow';
  el('h2',text(c.name)||'Unnamed character',heading);
  if(text(c.creator).trim())el('p','@'+text(c.creator).trim().replace(/^@+/,''),heading).className='review-creator';
  // Preserve the first slot even when it is empty, and every alternate's order.
  const greetings=[text(c.firstMessage),...(Array.isArray(c.alternateGreetings)?c.alternateGreetings.map(text):[])];
  if(!card.ready)el('p','This extraction needs attention before it can be saved.',heading).className='review-attention';
  // Older downloads may retain both test statuses. Show the latest recorded
  // result without rewriting the capture, its fingerprint, or saved choices.
  const reviewNotices=normalizeRecoveryTestNotices(card.notices||[],card.extractionDiagnostics);
  const workspace=el('div','',scroll);workspace.className='review-workspace';
  const nav=el('div','',workspace);nav.className='review-tabs';nav.setAttribute('role','tablist');nav.setAttribute('aria-orientation','vertical');nav.setAttribute('aria-label','Retrieved card sections');
  const reader=el('div','',workspace);reader.className='review-reader';
  if(reviewNotices.length){
    const notices=el('details','',reader);notices.className='review-notices cp-disclosure';
    el('summary',`${reviewNotices.length} extraction notice${reviewNotices.length===1?'':'s'}`,notices);
    const list=el('ul','',notices);for(const notice of reviewNotices)el('li',text(notice),list);
  }
  const sections:{button:HTMLButtonElement;panel:HTMLElement;offset:number}[]=[];let current=0;
  let sectionSelect:HTMLSelectElement|undefined;
  function select(index:number){
    if(sectionSelect)sectionSelect.selectedIndex=index;
    if(index!==current){sections[current].offset=scroll.scrollTop;current=index;}
    sections.forEach((item,i)=>{item.panel.hidden=i!==index;item.button.tabIndex=i===index?0:-1;item.button.setAttribute('aria-selected',String(i===index));});
    scroll.scrollTop=sections[index].offset;
  }
  function section(label:'Details'|'Greetings'|'Lorebooks'|'Scripts',count?:number){
    const index=sections.length,button=el('button',label,nav);button.type='button';button.id=`card-review-${instance}-tab-${index}`;button.setAttribute('role','tab');
    button.prepend(reviewIcon(label));
    if(count!==undefined){button.setAttribute('aria-label',`${label} · ${count}`);el('span',String(count),button).className='review-tab-count';}
    const panel=el('section','',reader);panel.className='review-section';panel.id=`card-review-${instance}-panel-${index}`;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',button.id);panel.tabIndex=0;button.setAttribute('aria-controls',panel.id);
    button.onclick=()=>select(index);
    sections.push({button,panel,offset:0});return panel;
  }
  function field(parent:HTMLElement,label:string,value:unknown,formatCreatorNotes=false){
    const block=el('div','',parent);block.className='review-field';el('h3',label,block);
    const content=text(value);
    if(formatCreatorNotes&&hasPageMarkup(content)){
      const source=sourceIds.find(site=>site===card.source)??'janitor';
      const base=sourcePageUrl(card.sourceUrl,source)??'https://'+sourceHosts[source]+'/';
      const body=el('div','',block);body.className='page-content';
      responsive.render(body,()=>appendPageContent(body,content,base,source));
    }else el('div',content||'Empty in source.',block).className='review-text';
  }
  const details=section('Details');el('h3','Character details',details);field(details,'Description',c.description);
  for(const [label,key]of [['Personality','personality'],['Scenario','scenario']] as const)if(text(c[key]).trim())field(details,label,c[key]);
  if(c.tags?.length){
    const tags=el('div','',details);tags.className='review-tags';tags.setAttribute('aria-label','Character tags');
    for(const tag of c.tags)el('span',text(tag),tags);
  }
  const additionalFields=[['Creator notes','creatorNotes'],['Example dialogue','exampleMessages'],['System prompt','systemPrompt'],['Post-history instructions','postHistoryInstructions']].filter(([,key])=>text(c[key]).trim());
  if(additionalFields.length){
    const additional=el('details','',details);additional.className='review-additional cp-disclosure';
    el('summary','Additional details',additional);
    additional.ontoggle=()=>{
      if(!additional.open)return;
      additional.ontoggle=null;
      for(const [label,key]of additionalFields)field(additional,label,c[key],key==='creatorNotes');
    };
  }
  const greetingPanel=section('Greetings',greetings.length);
  el('h3','Greetings',greetingPanel);
  const greetingAnchor=el('div','',greetingPanel);greetingAnchor.className='review-greeting-anchor';greetingAnchor.setAttribute('aria-hidden','true');
  createGreetingPager(greetingPanel,greetings.map((html:string,i:number)=>({html,title:i===0?'First greeting':`Alternate greeting ${i}`})),(field,value)=>{el('div',value,field).className='review-text';},scroll,greetingAnchor,root);
  const lore=section('Lorebooks',books.length),selected=new Set<string>(),checks:HTMLInputElement[]=[];
  const loreHeading=el('div','',lore);loreHeading.className='review-section-title';el('h3','Lorebooks',loreHeading);
  const summary=el('span','',loreHeading);summary.className='review-selection';summary.setAttribute('aria-live','polite');
  const loreRecoveryHost=el('div','',lore);loreRecoveryHost.className='review-recovery-host';
  createLoreRetrievalSummary(loreRecoveryHost,card);
  let cleanup:ReturnType<typeof createLoreCleanup>|undefined;
  const updateSelection=()=>{
    const compiled=card.source==='janitor-native'&&(!card.receipt||card.receipt.status==='failed'||card.receipt.loreLayout==='single-book-v1');
    const count=compiled?(selected.size?1:0):books.filter((book:any)=>book.kind!=='raw').length+(cleanup?.count||0);
    const entryCount=(cleanup?.selectedCount||0)+books.filter((book:any)=>selected.has(book.id)&&(!cleanup||book.kind!=='raw')).reduce((sum:number,book:any)=>sum+Object.values(book.worldInfo?.entries||{}).length,0);
    summary.textContent=compiled?`${entryCount} ${entryCount===1?'entry':'entries'} selected · ${count} lorebook${count===1?'':'s'}`:`${selected.size} selected`;
    if(cleanup||compiled){const tab=sections.find(section=>section.panel===lore)!.button;tab.setAttribute('aria-label',`Lorebooks · ${count}`);const badge=tab.querySelector('.review-tab-count');if(badge)badge.textContent=String(count);}
  };
  if(!books.length){
    summary.hidden=true;const empty=el('div','',lore);empty.className='review-empty';el('h3','No lorebooks retrieved',empty);el('p','Choose Save card to add the character and its greetings.',empty);
  }else{
    el('p',card.source==='janitor-native'&&(!card.receipt||card.receipt.status==='failed'||card.receipt.loreLayout==='single-book-v1')?`Selected entries will be saved in one lorebook named “${text(card.character.name)}”.`:'Choose what to attach to this card.',lore).className='muted';
    const savedSelection=card.reviewDraft?new Set(card.reviewDraft.selected):Array.isArray(card.receipt?.selectedBooks)?new Set(card.receipt.selectedBooks):null;
    const editable=card.source==='janitor-native'&&(!card.receipt||card.receipt.status==='failed')&&books.some((book:any)=>book.kind==='raw');
    if(editable){try{cleanup=createLoreCleanup(lore,card,selected,updateSelection);}catch(error){el('p',(error as Error).message,lore).className='muted';}}
    for(const book of books){
      if(cleanup&&book.kind==='raw')continue;
      const rows=Object.values(book.worldInfo?.entries||{}) as any[],item=el('article','',lore);item.className='review-book';
      const label=el('label','',item);label.className='check review-book-choice';const check=el('input','',label);check.type='checkbox';checks.push(check);
      check.checked=savedSelection?savedSelection.has(book.id)||!!card.reviewDraft&&!card.reviewDraft.bookIds.includes(book.id):true;if(check.checked)selected.add(book.id);
      const caption=el('span','',label);el('strong',text(book.name)||'Untitled lorebook',caption);
      el('span',`${rows.length} entr${rows.length===1?'y':'ies'}`,caption).className='review-book-meta';
      check.onchange=()=>{if(check.checked)selected.add(book.id);else selected.delete(book.id);updateSelection();};
      const contents=el('details','',item),toggle=el('summary','',contents);toggle.setAttribute('aria-label','View entries in '+(text(book.name)||'Untitled lorebook'));let populated=false;
      contents.ontoggle=()=>{
        if(!contents.open||populated)return;populated=true;
        for(const [i,entry]of rows.entries()){
          const entryPanel=el('details','',contents);entryPanel.className='review-entry';
          const keys=entry.key??entry.keys??[],disabled=book.kind==='raw'||!!(entry.disable??entry.disabled??(entry.enabled===false));
          el('summary',`${entry.comment||entry.name||`Entry ${i+1}`}${disabled?' · Disabled':''}`,entryPanel);
          let shown=false;entryPanel.ontoggle=()=>{
            if(!entryPanel.open||shown)return;shown=true;
            const keyText=Array.isArray(keys)?keys.join(', '):String(keys);
            const suggested=['raw','reconstructed'].includes(book.kind)&&Array.isArray(entry.extensions?.recovered_lore?.suggestedKeys)&&entry.extensions.recovered_lore.suggestedKeys.length>0;
            el('p',(suggested?'Suggested keys: ':'Keys: ')+(keyText||'None'),entryPanel).className='muted';
            el('div',text(entry.content),entryPanel).className='review-text';
          };
        }
      };
    }
    el('p','Vectorization stays off for imported entries.',lore).className='review-footnote';
  }
  updateSelection();
  if(card.source==='janitor-native'||Array.isArray(card.scripts)){
    const known=Array.isArray(card.scripts),scripts=known?card.scripts.filter((script:any)=>script&&typeof script==='object'):[];
    const panel=section('Scripts',known?scripts.length:undefined);
    if(scripts.length){
      createScriptReview(panel,scripts);
    }else{
      el('h3','Scripts',panel);
      const empty=el('div','',panel);empty.className='review-empty';
      el('h3',known?'No scripts attached':'Script details unavailable',empty);
      el('p',known?'No script attachments were detected for this card.':'This older extraction did not record attachment types. Extract the card again to refresh its scripts and lorebook counts.',empty);
    }
  }
  sectionSelect=compactSectionPicker(nav,'Review section',sections.map(s=>s.button),select);
  const hasLoreRetrieval=card.loreRetrieval?.version===1&&Array.isArray(card.loreRetrieval.books)&&card.loreRetrieval.books.length>0;
  select((books.length||hasLoreRetrieval||card.loreRecoveryJob?.status==='running')&&['janitor','janitor-native'].includes(card.source)?sections.findIndex(s=>s.panel===lore):0);
  const footer=el('footer');footer.className='review-footer';
  const receiptBox=el('div','',footer);receiptBox.className='status review-status';receiptBox.setAttribute('role','status');receiptBox.setAttribute('aria-live','polite');
  const recoveryHelp=el('p','Recheck recognizes a finished save or unlocks retry after incomplete items are removed. It never changes or deletes your cards or lorebooks.',footer);recoveryHelp.className='muted';recoveryHelp.hidden=true;
  const actions=el('div','',footer);actions.className='review-actions';
  return {selected,receiptBox,actions,recoveryHelp,loreRecoveryHost,discardActions:confirm,allowDiscard,cleanupPlan:()=>cleanup?.plan(),dispose:()=>{releaseReader();responsive.clear();cleanup?.dispose();},lock:(locked:boolean)=>{for(const check of checks)check.disabled=locked;cleanup?.lock(locked);}};
}
