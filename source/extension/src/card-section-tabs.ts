type Styles=(el:Element)=>Map<string,string>|undefined;
let sequence=0;

function sharedSlot(values:Map<string,string>|undefined){
  if(!values)return '';
  const area=(values.get('grid-area')||'').split('/').map(s=>s.trim());
  const row=values.get('grid-row-start')||area[0];
  const column=values.get('grid-column-start')||area[1];
  return row&&column&&row!=='auto'&&column!=='auto'?row+'/'+column:'';
}

// Some authors implement tabs by overlaying exclusive HTML disclosures in
// one grid cell. Their summaries are the tab labels, in source order.
export function arrangeSectionTabs(original:Element,copy:HTMLElement,styles:Styles){
  if(!['grid','inline-grid'].includes(copy.style.display)||copy.childElementCount<2||copy.childElementCount>32)return;
  const sections=Array.from(copy.children);
  if(!sections.every(el=>el.localName==='details'))return;
  if(Array.from(copy.childNodes).some(n=>n.nodeType===3&&n.textContent?.trim()))return;
  const sources=Array.from(original.children).filter(el=>el.localName==='details');
  if(sources.length!==sections.length)return;
  const name=sources[0].getAttribute('name'),slot=sharedSlot(styles(sources[0]));
  if(!name||!slot||!sources.every(el=>el.getAttribute('name')===name&&sharedSlot(styles(el))===slot))return;
  if(!sections.every(el=>el.firstElementChild?.localName==='summary'&&el.firstElementChild.textContent?.trim()
    &&!el.firstElementChild.querySelector('a,input,button,details')))return;

  const doc=copy.ownerDocument, prefix='cp-sections-'+(++sequence)+'-';
  const list=doc.createElement('div');
  list.className='cp-section-tablist';list.setAttribute('role','tablist');
  list.setAttribute('aria-label',original.getAttribute('aria-label')?.slice(0,120)||'Card sections');
  const buttons:HTMLButtonElement[]=[],panels:HTMLElement[]=[];
  const initial=Math.max(0,sources.findIndex(el=>el.hasAttribute('open')));
  function select(index:number,focus=false){
    for(let j=0;j<buttons.length;j++){
      buttons[j].tabIndex=j===index?0:-1;
      buttons[j].setAttribute('aria-selected',String(j===index));
      panels[j].hidden=j!==index;
    }
    if(focus){
      const button=buttons[index];button.focus({preventScroll:true});
      const bounds=list.getBoundingClientRect(),active=button.getBoundingClientRect();
      if(active.left<bounds.left)list.scrollLeft+=active.left-bounds.left;
      if(active.right>bounds.right)list.scrollLeft+=active.right-bounds.right;
    }
  }
  for(const [i,section] of sections.entries()){
    const summary=section.firstElementChild as HTMLElement,button=doc.createElement('button'),panel=doc.createElement('div');
    button.type='button';button.id=summary.id||prefix+'tab-'+i;panel.id=section.id||prefix+'panel-'+i;
    button.style.cssText=summary.style.cssText;
    panel.style.cssText=(section as HTMLElement).style.cssText;
    button.setAttribute('role','tab');button.setAttribute('aria-controls',panel.id);
    panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',button.id);
    while(summary.firstChild)button.append(summary.firstChild);
    summary.remove();
    // A non-interactive, empty ornament offset back over the summary is
    // the author's active-tab highlight. Keep it inside the selected tab.
    const ornament=sources[i].querySelector(':scope > summary')?.nextElementSibling;
    const visual=section.firstElementChild as HTMLElement|null;
    const css=ornament&&styles(ornament);
    if(visual&&ornament&&css?.get('pointer-events')==='none'&&css.get('margin-top')?.startsWith('-')
      &&!visual.textContent?.trim()&&!visual.querySelector('img,svg,input,a,button,details,label,select,progress,meter')){
      visual.classList.add('cp-section-highlight');visual.setAttribute('aria-hidden','true');button.append(visual);
    }
    while(section.firstChild)panel.append(section.firstChild);
    buttons.push(button);panels.push(panel);list.append(button);
    button.onclick=()=>select(i);
    button.onkeydown=event=>{
      const next=event.key==='ArrowRight'?(i+1)%sections.length:event.key==='ArrowLeft'?(i+sections.length-1)%sections.length:
        event.key==='Home'?0:event.key==='End'?sections.length-1:-1;
      if(next>=0){event.preventDefault();event.stopPropagation();select(next,true);}
    };
  }
  copy.classList.add('cp-section-tabs');copy.replaceChildren(list,...panels);select(initial);
}
