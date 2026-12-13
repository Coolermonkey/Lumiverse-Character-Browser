import {photoZoom} from './photo-zoom';
import {onHorizontalSwipe} from './horizontal-swipe';
export type Photo={src:string;label:string};

export function createPhotoGallery(doc:Document,mount:HTMLElement=doc.body){
  const dialog=doc.createElement('dialog');dialog.className='jar-native cp-photo-gallery';dialog.setAttribute('aria-label','Photo gallery');
  const header=doc.createElement('header');header.className='gallery-popup-header';
  const icon=(pathData:string)=>{
    const ns='http://www.w3.org/2000/svg',svg=doc.createElementNS(ns,'svg'),path=doc.createElementNS(ns,'path');
    for(const [name,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(name,value);
    path.setAttribute('d',pathData);svg.append(path);return svg;
  };
  const heading=doc.createElement('h2');heading.textContent='Photo gallery';
  heading.prepend(icon('M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M3 16l5-5 4 4 4-6 5 7 M7 7h.01'));
  const close=doc.createElement('button');close.type='button';close.append(icon('M6 6l12 12 M18 6L6 18'));close.setAttribute('aria-label','Close photo gallery');close.setAttribute('aria-keyshortcuts','Escape');header.append(heading,close);
  const viewport=doc.createElement('div');viewport.className='info-image-viewport';
  const image=doc.createElement('img');image.referrerPolicy='no-referrer';image.decoding='async';viewport.append(image);
  const message=doc.createElement('p');message.className='gallery-popup-message';message.setAttribute('role','status');
  const caption=doc.createElement('p');caption.className='gallery-popup-caption';
  const footer=doc.createElement('footer');footer.className='gallery-popup-footer';
  const previous=doc.createElement('button');previous.type='button';previous.append(icon('M15 6l-6 6 6 6'),'Previous');previous.setAttribute('aria-label','Previous photo');previous.setAttribute('aria-keyshortcuts','ArrowLeft');
  const position=doc.createElement('span');position.setAttribute('role','status');position.setAttribute('aria-live','polite');
  const next=doc.createElement('button');next.type='button';next.append('Next',icon('M9 6l6 6-6 6'));next.setAttribute('aria-label','Next photo');next.setAttribute('aria-keyshortcuts','ArrowRight');footer.append(previous,position,next);
  const tools=doc.createElement('div');tools.className='gallery-popup-tools';tools.hidden=true;
  const retry=doc.createElement('button');retry.type='button';retry.textContent='Retry photo';retry.hidden=true;
  dialog.append(header,viewport,message,retry,caption,footer,tools);mount.append(dialog);
  const zoom=photoZoom(viewport,image,tools,false);
  let photos:Photo[]=[],current=0,generation=0,origin:HTMLElement|undefined,oldOverflow='',dead=false;
  function show(index:number){
    current=(index+photos.length)%photos.length;const item=photos[current],version=++generation;
    zoom.ready(false);image.hidden=true;viewport.setAttribute('aria-busy','true');message.hidden=false;message.textContent='Loading photo…';retry.hidden=true;
    caption.textContent=item.label;position.textContent=`Photo ${current+1} of ${photos.length}`;
    previous.disabled=next.disabled=photos.length<2;image.alt=item.label;
    const settle=(ok:boolean)=>{
      if(dead||!dialog.open||version!==generation)return;
      image.hidden=!ok;message.hidden=ok;retry.hidden=ok;viewport.setAttribute('aria-busy','false');zoom.ready(ok);
      if(!ok)message.textContent='Couldn’t load this photo.';
    };
    image.onerror=()=>settle(false);
    image.onload=()=>{if(image.decode)void image.decode().then(()=>settle(true),()=>settle(false));else settle(true);};
    image.src=item.src;
  }
  function end(restoreFocus=true){
    if(!dialog.open)return;
    generation++;zoom.ready(false);viewport.setAttribute('aria-busy','false');image.onload=image.onerror=null;image.removeAttribute('src');dialog.close();
    doc.body.style.overflow=oldOverflow;if(restoreFocus&&origin?.isConnected)origin.focus({preventScroll:true});photos=[];
  }
  previous.onclick=()=>show(current-1);next.onclick=()=>show(current+1);retry.onclick=()=>show(current);close.onclick=()=>end();
  onHorizontalSwipe(viewport,step=>{if(!dead&&dialog.open&&photos.length>1)show(current+step);});
  dialog.addEventListener('cancel',event=>{event.preventDefault();end();});
  dialog.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();end();return;}
    if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.isComposing)return;
    if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
      event.preventDefault();event.stopPropagation();if(photos.length>1)show(current+(event.key==='ArrowLeft'?-1:1));
    }
  });
  // The viewer owns its wheel surface. Even at a zoom limit, no wheel event
  // should move the card underneath this separate modal.
  dialog.addEventListener('wheel',event=>{if(!event.ctrlKey&&!event.metaKey){event.preventDefault();event.stopPropagation();}},{passive:false});
  dialog.addEventListener('click',event=>{
    if(event.target!==dialog)return;
    const box=dialog.getBoundingClientRect();if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)end();
  });
  return {open(items:Photo[],index:number,trigger:HTMLElement){
    if(dead||dialog.open||!items.length)return;
    photos=items;origin=trigger;oldOverflow=doc.body.style.overflow;dialog.showModal();doc.body.style.overflow='hidden';show(index);close.focus({preventScroll:true});
  },close:end,dispose(){end(false);dead=true;zoom.dispose();dialog.remove();}};
}
