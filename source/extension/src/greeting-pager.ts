import {onHorizontalSwipe} from './horizontal-swipe';

export type GreetingPreview={title?:unknown;html?:unknown;locked?:boolean};

/** One mounted greeting at a time; navigation never extracts or changes a card. */
export function createGreetingPager(parent:HTMLElement,greetings:GreetingPreview[],render:(field:HTMLElement,html:string)=>void,scroll:HTMLElement,revealTarget?:HTMLElement,keyboardRoot?:HTMLElement,initialIndex=0){
  const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',into:HTMLElement=parent)=>{const node=document.createElement(tag);node.textContent=text;into.append(node);return node;};
  if(!greetings.length){el('p','No greeting text was included in this preview.').className='muted';return;}
  let current=0;
  const controls=el('div');controls.className='greeting-controls';controls.setAttribute('role','group');controls.setAttribute('aria-label','Greeting navigation');
  const previous=el('button','←',controls);previous.type='button';previous.setAttribute('aria-label','Previous greeting');previous.title='Previous greeting';
  const label=el('label','Greeting ',controls);label.className='greeting-jump';
  const input=el('input','',label);input.type='number';input.min='1';input.max=String(greetings.length);input.step='1';input.inputMode='numeric';input.setAttribute('aria-label','Greeting number');input.title='Enter a greeting number and press Enter';input.readOnly=greetings.length===1;
  el('span',' / '+greetings.length,label);
  const next=el('button','→',controls);next.type='button';next.setAttribute('aria-label','Next greeting');next.title='Next greeting';
  const announcement=el('span','',controls);announcement.className='greeting-announcement';announcement.setAttribute('role','status');announcement.setAttribute('aria-live','polite');announcement.setAttribute('aria-atomic','true');
  const frame=el('div');frame.className='info-greeting greeting-slide';frame.tabIndex=0;frame.setAttribute('role','group');frame.setAttribute('aria-roledescription','slide');
  const title=el('h3','',frame);title.className='greeting-title';
  const field=el('div','',frame);field.className='page-content';
  const selectedText=()=>!!document.getSelection()?.toString();
  function show(index:number,reveal=false){
    const readingOffset=scroll.scrollTop;
    current=Math.max(0,Math.min(greetings.length-1,index));const greeting=greetings[current];
    const name=typeof greeting.title==='string'&&greeting.title.trim()?greeting.title.slice(0,200):(current===0?'First greeting':`Alternate greeting ${current}`);
    input.value=String(current+1);previous.disabled=next.disabled=greetings.length===1;
    title.textContent=name+(greeting.locked?' · Locked':'');frame.setAttribute('aria-label',`Greeting ${current+1} of ${greetings.length}: ${title.textContent}`);
    field.replaceChildren();
    if(greeting.locked)el('p','This entry is locked on the source site. Its text was not retrieved.',field).className='muted';
    else if(typeof greeting.html==='string'&&greeting.html.trim())render(field,greeting.html);
    else el('p','This entry has no text in the source response.',field).className='muted';
    announcement.textContent=`Greeting ${current+1} of ${greetings.length}: ${title.textContent}`;
    if(reveal){
      // Only scroll this popup, never the Lumiverse drawer or chat behind it.
      scroll.scrollTop=Math.max(0,scroll.scrollTop+(revealTarget||controls).getBoundingClientRect().top-scroll.getBoundingClientRect().top-8);
    }else{
      // Restore after replacing the text, which can temporarily shrink the
      // scroll range. Shorter greetings naturally clamp to their own bottom.
      scroll.scrollTop=readingOffset;
    }
  }
  function go(index:number,reveal=true){const bounded=Math.max(0,Math.min(greetings.length-1,index));if(bounded!==current)show(bounded,reveal);else input.value=String(current+1);}
  const adjacent=(step:number)=>(current+step+greetings.length)%greetings.length;
  previous.onclick=()=>go(adjacent(-1));next.onclick=()=>go(adjacent(1));
  const jump=()=>{const value=input.value.trim(),number=Number(value);if(value&&Number.isSafeInteger(number))go(number-1);else input.value=String(current+1);};
  input.onchange=jump;
  input.onblur=jump;
  input.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();jump();input.blur();}else if(event.key==='Escape'){event.preventDefault();input.value=String(current+1);input.blur();}};
  (keyboardRoot||frame).onkeydown=event=>{
    if(parent.closest('[hidden]') || event.defaultPrevented || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)return;
    const target=event.target as HTMLElement|null;
    if(!target || target.closest('input, textarea, select, .cp-swipe-gallery, [role="textbox"], [contenteditable]:not([contenteditable="false"])') || selectedText())return;
    let index:number;
    if(event.key==='ArrowLeft')index=adjacent(-1);
    else if(event.key==='ArrowRight')index=adjacent(1);
    else if(target===frame && event.key==='Home')index=0;
    else if(target===frame && event.key==='End')index=greetings.length-1;
    else return;
    event.preventDefault();
    event.stopPropagation();
    go(index,false);
    // Replacing rich greeting content can remove the link that held focus.
    if(!target.isConnected){
      frame.focus({preventScroll:true});
    }
  };
  onHorizontalSwipe(frame,step=>go(adjacent(step),false));
  show(initialIndex);
}
