// Inline glossary terms are a button followed by a sibling panel. Janitor
// supplies the positioning and visibility in a separate Tooltip stylesheet.
function bindGlossary(root:ParentNode,refit:Array<()=>void>,onCleanup?:(cleanup:()=>void)=>void){
  let count=0,active:(()=>void)|undefined;
  for(const popup of root.querySelectorAll<HTMLElement>('span._root_l8p4e_1 > button + span._popup_l8p4e_7')){
    if(popup.hasAttribute('data-cp-popup-bound'))continue;
    const wrapper=popup.parentElement!,button=popup.previousElementSibling as HTMLButtonElement;
    const doc=popup.ownerDocument,host=(root as ShadowRoot).host;
    const reader=host?.closest('.info-scroll');
    const events=onCleanup?doc:root;
    count++;popup.dataset.cpPopupBound='';
    if(!popup.id)popup.id='cp-term-'+count;
    button.setAttribute('aria-controls',popup.id);
    wrapper.style.position='relative';
    const preferBelow=!!popup.style.top&&popup.style.top!=='auto';
    const css=popup.style;
    css.position='absolute';css.zIndex='2000';css.pointerEvents='auto';
    if(!css.left&&!css.right)css.left='50%';
    if(!css.transform&&css.left==='50%')css.transform='translateX(-50%)';
    if(!css.backgroundColor)css.backgroundColor='var(--bg-dark,#17131e)';
    if(!css.border)css.border='1px solid var(--border-color,#ad8ce8)';
    if(!css.borderRadius)css.borderRadius='6px';
    if(!css.padding)css.padding='10px';
    css.paddingRight='38px';css.overflow='auto';css.boxSizing='border-box';
    const maxWidth=css.maxWidth||'none',display=css.display,priority=css.getPropertyPriority('display');
    const close=doc.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','Close card popup');
    close.style.cssText='position:absolute;top:0;right:0;width:36px;height:36px;padding:0;border:0;background:transparent;color:inherit;font:22px/1 system-ui;cursor:pointer';
    popup.append(close);
    const fit=()=>{
      if(popup.hidden||!host)return;
      const card=host.getBoundingClientRect(),view=reader?.getBoundingClientRect()??card,anchor=button.getBoundingClientRect();
      const left=Math.max(card.left,view.left)+8,right=Math.min(card.right,view.right)-8;
      const top=Math.max(card.top,view.top)+8,bottom=Math.min(card.bottom,view.bottom)-8;
      if(right-left<48||bottom-top<48)return;
      const scale=host.offsetWidth?card.width/host.offsetWidth:1;
      const width=Math.floor((right-left)/scale)+'px';
      css.maxWidth=maxWidth==='none'?width:'min('+maxWidth+', '+width+')';
      const above=anchor.top-top,below=bottom-anchor.bottom;
      css.maxHeight=Math.max(48,Math.floor(Math.max(above,below)/scale)-8)+'px';
      css.translate='none';
      const box=popup.getBoundingClientRect();
      const down=preferBelow?below>=box.height+8*scale||below>=above:above<box.height+8*scale&&below>above;
      css.top=down?'calc(100% + 8px)':'auto';css.bottom=down?'auto':'calc(100% + 8px)';
      const placed=popup.getBoundingClientRect();
      const x=Math.max(left,Math.min(placed.left,right-placed.width))-placed.left;
      const y=Math.max(top,Math.min(placed.top,bottom-placed.height))-placed.top;
      css.translate=x/scale+'px '+y/scale+'px';
    };
    let pinned=false,restoring=false,timer:ReturnType<typeof setTimeout>|undefined;
    const outside=(event:Event)=>{if(!event.composedPath().includes(wrapper))hide();};
    const escape=(event:Event)=>{
      if((event as KeyboardEvent).key!=='Escape'||popup.hidden)return;
      event.preventDefault();event.stopPropagation();hide(wrapper.matches(':focus-within'));
    };
    function hide(restore=false){
      clearTimeout(timer);pinned=false;
      if(active===hide)active=undefined;
      popup.hidden=true;popup.inert=true;css.setProperty('display','none','important');
      button.setAttribute('aria-expanded','false');
      events.removeEventListener('pointerdown',outside,true);events.removeEventListener('keydown',escape,true);
      if(restore){restoring=true;button.focus({preventScroll:true});restoring=false;}
    }
    function show(){
      clearTimeout(timer);
      if(active===hide)return;
      active?.();active=hide;
      popup.hidden=false;popup.inert=false;
      if(display&&display!=='none')css.setProperty('display',display,priority);else css.removeProperty('display');
      button.setAttribute('aria-expanded','true');
      events.addEventListener('pointerdown',outside,true);events.addEventListener('keydown',escape,true);
      fit();
    }
    wrapper.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')show();});
    wrapper.addEventListener('pointerleave',e=>{
      if(e.pointerType==='mouse'&&!pinned)timer=setTimeout(()=>hide(),180);
    });
    wrapper.addEventListener('focusout',e=>{if(!e.relatedTarget||!('nodeType' in e.relatedTarget)||!wrapper.contains(e.relatedTarget as Node))hide();});
    button.addEventListener('focus',()=>{if(!restoring&&button.matches(':focus-visible'))show();});
    button.addEventListener('click',e=>{e.preventDefault();if(pinned)hide();else{show();pinned=true;}});
    close.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();hide(true);});
    refit.push(fit);hide();
  }
  if(count)onCleanup?.(()=>active?.());
  return count;
}

// Saved Janitor markup can contain its site's popup component without the
// accompanying stylesheet. Only adapt the observed component/DOM pairing;
// ordinary authored details and arbitrary similarly named classes stay intact.
export function bindOriginalPopups(root:ParentNode,onCleanup?:(cleanup:()=>void)=>void){
  const refit:Array<()=>void>=[];
  let count=bindGlossary(root,refit,onCleanup);
  for(const wrapper of root.querySelectorAll<HTMLElement>('._root_l8p4e_1')){
    const popup=Array.from(wrapper.querySelectorAll<HTMLElement>('._popup_l8p4e_7'))
      .find(node=>node.closest('._root_l8p4e_1')===wrapper);
    const container=popup?.parentElement;
    const control=container?.previousElementSibling;
    if(!popup||!control||control.localName!=='details'||!wrapper.contains(control)||control.parentElement!==container?.parentElement)continue;
    const details=control as HTMLDetailsElement;
    const summary=Array.from(details.children).find(node=>node.localName==='summary') as HTMLElement|undefined;
    if(!summary||popup.hasAttribute('data-cp-popup-bound'))continue;
    count++;popup.dataset.cpPopupBound='';
    if(!summary.textContent?.trim()&&!summary.hasAttribute('aria-label'))summary.setAttribute('aria-label','Open card popup '+count);
    const before={z:wrapper.style.getPropertyValue('z-index'),zPriority:wrapper.style.getPropertyPriority('z-index')};
    const close=popup.ownerDocument.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','Close card popup');
    close.style.cssText='grid-area:1/1;align-self:start;justify-self:end;position:relative;z-index:2;width:44px;height:44px;min-width:44px;margin:0;padding:0;border:0;border-radius:8px;background:#17131ee6;color:#fff;font:24px/1 system-ui;cursor:pointer;pointer-events:auto;';
    popup.append(close);
    const fit=()=>{
      // Authored placement assumes the source page's full viewport. Translate
      // just this open panel into the visible reader without moving the map.
      const host=popup.getRootNode() as ShadowRoot;
      const reader=host.host?.closest('.info-scroll');
      if(!reader)return;
      const viewport=reader.getBoundingClientRect(),card=host.host.getBoundingClientRect();
      const bounds={left:Math.max(viewport.left,card.left),right:Math.min(viewport.right,card.right),top:Math.max(viewport.top,card.top),bottom:Math.min(viewport.bottom,card.bottom)};
      const width=bounds.right-bounds.left,height=bounds.bottom-bounds.top;
      if(width<32||height<32)return;
      popup.style.setProperty('max-width',Math.floor(width-24)+'px','important');
      popup.style.setProperty('max-height',Math.floor(height-24)+'px','important');
      popup.style.translate='none';
      const box=popup.getBoundingClientRect();
      const x=Math.max(bounds.left+12,Math.min(box.left,bounds.right-12-box.width))-box.left;
      const y=Math.max(bounds.top+12,Math.min(box.top,bounds.bottom-12-box.height))-box.top;
      popup.style.translate=x+'px '+y+'px';
    };
    const sync=()=>{
      popup.inert=!details.open;
      popup.style.setProperty('visibility',details.open?'visible':'hidden','important');
      if(details.open){wrapper.style.setProperty('z-index','1');fit();}
      else if(before.z)wrapper.style.setProperty('z-index',before.z,before.zPriority);
      else wrapper.style.removeProperty('z-index');
    };
    const shut=()=>{details.open=false;sync();summary.focus({preventScroll:true});};
    close.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();shut();});
    wrapper.addEventListener('keydown',event=>{if(event.key==='Escape'&&details.open){event.preventDefault();event.stopPropagation();shut();}});
    details.addEventListener('toggle',sync);
    refit.push(()=>{if(details.open)fit();});
    sync();
  }
  const host=(root as ShadowRoot).host;
  const Resize=host?.ownerDocument.defaultView?.ResizeObserver;
  if(count&&host&&Resize&&onCleanup){
    const observer=new Resize(()=>refit.forEach(fit=>fit()));
    observer.observe(host);
    const reader=host.closest('.info-scroll');if(reader)observer.observe(reader);
    onCleanup(()=>observer.disconnect());
  }
  return count;
}
