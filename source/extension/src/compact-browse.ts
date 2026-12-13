// Both desktop dropdowns share one draft. Narrow panels use the same controls
// in a single editor, with the existing sticky header on phones.
type DesktopFields={tags:HTMLButtonElement;sortRow:HTMLElement;tagHeading:HTMLElement};
export function compactBrowseControls(panel:HTMLElement, header:HTMLElement, options:HTMLElement, trigger:HTMLButtonElement, edit:{
  begin:()=>void;end:(apply:boolean)=>void;canApply?:()=>boolean;desktop?:DesktopFields;
}){
  const desktop=edit.desktop,tagContainer=desktop?.tagHeading.parentElement,filterBody=desktop?.sortRow.parentElement;
  let split=false,active:HTMLButtonElement|null=null;
  const doc=panel.ownerDocument;
  const win=doc.defaultView,viewport=win?.visualViewport;
  let compact=false,lastY=0,down=0,peak=0,dismissedPointer:number|null=null;
  function reveal(){header.classList.remove('tucked');down=0;peak=0;}
  function fitOptions(){
    if(!header.classList.contains('options-open')||!win)return;
    const bottom=(viewport?.offsetTop||0)+(viewport?.height||win.innerHeight),panelBottom=panel.getBoundingClientRect().bottom;
    const bounds=options.getBoundingClientRect();
    // The viewport is measured after Lumiverse's UI zoom; CSS heights are not.
    const scale=options.offsetWidth&&bounds.width>0?bounds.width/options.offsetWidth:1;
    const available=Math.max(0,Math.min(bottom,panelBottom>0?panelBottom:bottom)-bounds.top-8);
    options.style.setProperty('--filter-available-height',(available/scale)+'px');
  }
  function setOpen(next:HTMLButtonElement|null,apply=false){
    if(next===active)return;
    const tags=!!next&&next===desktop?.tags;
    // Don't hide an invalid token field behind the tag picker.
    if(tags&&active&&edit.canApply?.()===false)return;
    active?.setAttribute('aria-expanded','false');
    active=next;
    active?.setAttribute('aria-expanded','true');
    header.classList.toggle('options-open',!!active);
    header.classList.toggle('tags-open',tags);
    title.textContent=split?'Filters':'Sort & filter';
    title.hidden=tags;
    if(desktop&&tagContainer){
      if(tags)close.before(desktop.tagHeading);
      else if(desktop.tagHeading.parentElement!==tagContainer)tagContainer.prepend(desktop.tagHeading);
    }
    if(active){edit.begin();reveal();fitOptions();}
    else edit.end(apply);
  }
  function dismiss(apply=false){
    const previous=active;
    setOpen(null,apply);previous?.focus({preventScroll:true});
  }
  trigger.onclick=()=>setOpen(active===trigger?null:trigger);
  if(desktop)desktop.tags.onclick=()=>{if(split)setOpen(active===desktop.tags?null:desktop.tags);};
  function outside(event:Event){
    dismissedPointer=null;
    if(!active)return;
    const path=event.composedPath();
    if(split&&desktop&&(path.includes(desktop.tags)||path.includes(desktop.sortRow)))return;
    if(!path.includes(options)&&!path.includes(trigger)){
      // The first outside tap dismisses the editor.
      // Do not let that same gesture open a card revealed beneath it.
      if(path.includes(panel)){
        dismissedPointer=(event as PointerEvent).pointerId;
        event.preventDefault();event.stopPropagation();
      }
      setOpen(null);
    }
  }
  function dismissedClick(event:MouseEvent){
    if(dismissedPointer===null)return;
    const pointerId=(event as PointerEvent).pointerId,matching=pointerId===undefined||pointerId===dismissedPointer;
    dismissedPointer=null;
    if(event.detail!==0&&matching){event.preventDefault();event.stopPropagation();}
  }
  function canceledPointer(){dismissedPointer=null;}
  function escape(event:KeyboardEvent){
    if(event.key!=='Escape'||event.defaultPrevented||!header.classList.contains('options-open'))return;
    event.preventDefault();dismiss();
  }
  function scrolled(){
    fitOptions();
    if(!compact||panel.hidden)return;
    const y=Math.min(Math.max(0,panel.scrollHeight-panel.clientHeight),Math.max(0,panel.scrollTop));
    const delta=y-lastY;lastY=y;
    if(y<=4){reveal();return;}
    if(!delta||header.classList.contains('options-open')||header.querySelector('[aria-expanded=true]')||
       header.contains(doc.activeElement)&&doc.activeElement?.matches(':focus-visible'))return;
    if(header.classList.contains('tucked')){
      peak=Math.max(y,peak);
      if(peak-y>=56)reveal();
    }else{
      down=delta>0?down+delta:0;
      if(y>header.offsetHeight&&down>10){header.classList.add('tucked');peak=y;}
    }
  }
  const heading=doc.createElement('div');heading.className='filter-heading';
  const title=doc.createElement('strong');title.textContent='Sort & filter';heading.append(title);
  const close=doc.createElement('button');close.type='button';close.textContent='×';close.className='filter-close';close.setAttribute('aria-label','Close without applying');
  close.onclick=()=>dismiss();heading.append(close);options.prepend(heading);
  const footer=doc.createElement('div');footer.className='filter-footer';
  const status=doc.createElement('span');status.className='filter-draft-status';status.setAttribute('role','status');footer.append(status);
  const done=doc.createElement('button');done.type='button';done.className='compact-options-done primary';done.textContent='Apply filters';
  done.onclick=()=>{if(edit.canApply?.()===false)return;dismiss(true);};footer.append(done);options.append(footer);
  doc.addEventListener('pointerdown',outside,true);doc.addEventListener('click',dismissedClick,true);doc.addEventListener('pointercancel',canceledPointer,true);
  header.addEventListener('keydown',escape);header.addEventListener('focusin',reveal);
  panel.addEventListener('scroll',scrolled,{passive:true});
  win?.addEventListener('resize',fitOptions);viewport?.addEventListener('resize',fitOptions);viewport?.addEventListener('scroll',fitOptions);
  return {
    header,
    close:()=>setOpen(null),
    setDesktop(value:boolean){
      if(!desktop||value===split)return false;
      setOpen(null);split=value;
      header.classList.toggle('split-browse',value);
      desktop.tags.hidden=!value;
      if(value)desktop.tags.before(desktop.sortRow);else filterBody?.prepend(desktop.sortRow);
      return true;
    },
    setCompact(value:boolean){if(compact===value)return;compact=value;setOpen(null);reveal();lastY=Math.max(0,panel.scrollTop);},
    dispose(){doc.removeEventListener('pointerdown',outside,true);doc.removeEventListener('click',dismissedClick,true);doc.removeEventListener('pointercancel',canceledPointer,true);panel.removeEventListener('scroll',scrolled);header.removeEventListener('keydown',escape);header.removeEventListener('focusin',reveal);win?.removeEventListener('resize',fitOptions);viewport?.removeEventListener('resize',fitOptions);viewport?.removeEventListener('scroll',fitOptions);}
  };
}
