// A breakpoint can change the structure of a card as well as its styles.
// Rebuild only the affected field, preserving its local reading controls.
function readingState(field:HTMLElement){
  const details=Array.from(field.querySelectorAll('details'),el=>el.open);
  const inputs=Array.from(field.querySelectorAll('input'),el=>({type:el.type,checked:el.checked,value:el.value}));
  const menus=Array.from(field.querySelectorAll('select'),el=>Array.from(el.options,o=>o.selected));
  const tabs=Array.from(field.querySelectorAll('[role=tablist]'),list=>Array.from(list.children).findIndex(el=>el.getAttribute('aria-selected')==='true'));
  const focusable='a[href],button,input,select,summary,[tabindex]';
  const focus=Array.from(field.querySelectorAll(focusable)).findIndex(el=>el===field.ownerDocument.activeElement);
  return ()=>{
    field.querySelectorAll('[role=tablist]').forEach((list,i)=>{
      const tab=list.children[tabs[i]] as HTMLElement|undefined;
      if(tab&&tab.getAttribute('aria-selected')!=='true')tab.click();
    });
    field.querySelectorAll('details').forEach((el,i)=>{if(details[i]!==undefined)el.open=details[i];});
    field.querySelectorAll('input').forEach((el,i)=>{
      const saved=inputs[i];if(!saved||saved.type!==el.type)return;
      if(el.type==='checkbox')el.checked=saved.checked;else el.value=saved.value;
    });
    field.querySelectorAll('select').forEach((el,i)=>{
      if(menus[i])Array.from(el.options).forEach((o,j)=>o.selected=!!menus[i][j]);
    });
    if(focus>=0)field.querySelectorAll<HTMLElement>(focusable)[focus]?.focus({preventScroll:true});
  };
}

export function responsiveContent(){
  const cleanups=new Map<HTMLElement,()=>void>();
  function render(field:HTMLElement,draw:()=>Map<string,MediaQueryList>){
    cleanups.get(field)?.();
    cleanups.delete(field);
    const media=draw();
    if(!media.size)return;
    const conditions=Array.from(media.values());
    const matches=conditions.map(condition=>condition.matches);
    const first=field.firstChild;
    function stop(){
      for(const condition of conditions)condition.removeEventListener('change',change);
      cleanups.delete(field);
    }
    function change(){
      if(conditions.every((condition,i)=>condition.matches===matches[i]))return;
      stop();
      // Paging to an empty or locked greeting can replace the same field.
      if(!field.isConnected||field.firstChild!==first)return;
      const restore=readingState(field);
      field.replaceChildren();field.classList.remove('cp-has-backdrop');
      render(field,draw);
      restore();
    }
    for(const condition of conditions)condition.addEventListener('change',change);
    cleanups.set(field,stop);
  }
  return {render,track(field:HTMLElement,cleanup:()=>void){cleanups.set(field,cleanup);},clear(){for(const stop of cleanups.values())stop();cleanups.clear();}};
}
