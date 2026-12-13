import {sourceImageUrl} from './source-images';
import {onHorizontalSwipe} from './horizontal-swipe';
import {spinnerSlot,type SpinnerComponents} from './loading-indicator';

type GalleryImage={url:string;label:string;nsfw?:boolean};
export function createCardGallery(panel:HTMLElement,keyboardRoot:HTMLElement,source:string,initial:GalleryImage[],load?:(signal:AbortSignal)=>Promise<GalleryImage[]>,components?:SpinnerComponents,openViewer?:(items:GalleryImage[],index:number,trigger:HTMLElement)=>void){
  const add=<K extends keyof HTMLElementTagNameMap>(tag:K,parent:HTMLElement,text='')=>{
    const element=panel.ownerDocument.createElement(tag);element.textContent=text;parent.append(element);return element;
  };
  const selection=add('div',panel);
  const feedback=add('div',selection);feedback.className='gallery-loading';feedback.hidden=true;
  const grid=add('div',selection);grid.className='card-gallery';
  const detail=add('div',panel);detail.className='gallery-detail';detail.hidden=true;
  const back=add('button',detail,'Back to gallery');back.type='button';
  const position=add('span',detail);position.className='gallery-position';position.setAttribute('role','status');
  const stage=add('div',detail);stage.className='gallery-image-stage';
  const large=add('img',stage);large.decoding='async';large.referrerPolicy='no-referrer';
  const thumb=add('img',stage);thumb.alt='';thumb.hidden=true;thumb.className='gallery-image-placeholder';thumb.referrerPolicy='no-referrer';
  const imageSlot=add('span',stage);imageSlot.setAttribute('role','status');imageSlot.setAttribute('aria-label','Loading image');
  const imageSpin=spinnerSlot(imageSlot,components);
  const retryImage=add('button',detail,'Retry image');retryImage.type='button';retryImage.hidden=true;
  const listSlot=add('span',feedback);listSlot.setAttribute('aria-hidden','true');
  const listSpin=spinnerSlot(listSlot,components);
  const message=add('span',feedback);message.setAttribute('role','status');
  const retry=add('button',feedback,'Retry gallery');retry.type='button';retry.hidden=true;
  const images:GalleryImage[]=[],tiles:HTMLButtonElement[]=[];
  const seen=new Set<string>();
  let current=0,request=0,loading=false,ready=false,dead=false;
  let pending:AbortController|undefined;

  function updatePosition(){
    position.hidden=images.length<2;
    position.textContent='Image '+(current+1)+' of '+images.length;
  }
  function showImage(index:number){
    const version=++request;
    current=index;
    const item=images[index],preview=tiles[index].querySelector('img')!;
    updatePosition();retryImage.hidden=true;large.hidden=true;
    large.alt=item.label||'Image '+(index+1);
    thumb.hidden=!preview.complete||!preview.naturalWidth;
    if(!thumb.hidden)thumb.src=preview.currentSrc||preview.src;
    function settled(ok:boolean){
      if(dead||version!==request)return;
      imageSpin(false);large.hidden=!ok;retryImage.hidden=ok;
      if(ok){thumb.hidden=true;thumb.removeAttribute('src');}
    }
    imageSpin(true);
    large.onerror=()=>settled(false);
    large.onload=()=>{
      if(typeof large.decode==='function')void large.decode().then(()=>settled(true),()=>settled(false));
      else settled(true);
    };
    large.src=sourceImageUrl(item.url,source);
  }
  const step=(offset:number)=>{if(!detail.hidden&&images.length>1)showImage((current+offset+images.length)%images.length);};
  onHorizontalSwipe(stage,step);
  function keydown(event:KeyboardEvent){
    if(detail.hidden||images.length<2||panel.closest('[hidden]')||event.defaultPrevented||event.isComposing||
      event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
    if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
    if((event.target as HTMLElement|null)?.closest('input, textarea, select, [role="textbox"], [contenteditable]:not([contenteditable="false"])'))return;
    event.preventDefault();event.stopPropagation();step(event.key==='ArrowRight'?1:-1);
  }
  keyboardRoot.addEventListener('keydown',keydown);
  retryImage.onclick=()=>showImage(current);
  back.onclick=()=>{
    request++;imageSpin(false);large.onload=large.onerror=null;
    detail.hidden=true;selection.hidden=false;large.removeAttribute('src');thumb.removeAttribute('src');
    tiles[current].focus();
  };
  function addImages(items:GalleryImage[],eagerCount:number){
    for(const item of items){
      if(!item?.url||seen.has(item.url))continue;
      seen.add(item.url);
      const index=images.length,label=item.label||'Image '+(index+1);images.push(item);
      const tile=add('button',grid);tile.type='button';tile.setAttribute('aria-label','View '+label);
      const frame=add('span',tile);frame.className='gallery-thumb-wait';
      const image=add('img',frame);image.alt=label;image.loading=index<eagerCount?'eager':'lazy';image.decoding='async';image.referrerPolicy='no-referrer';
      image.onload=image.onerror=()=>frame.classList.remove('gallery-thumb-wait');
      image.src=sourceImageUrl(item.url,source);
      if(item.label)add('span',tile,item.label);
      tiles.push(tile);
      tile.onclick=()=>{
        if(dead)return;
        if(openViewer){openViewer([...images],index,tile);return;}
        selection.hidden=true;detail.hidden=false;showImage(index);back.focus();
      };
    }
    if(!detail.hidden)updatePosition();
  }
  async function open(){
    if(dead||ready||loading)return;
    const controller=new AbortController();pending=controller;
    loading=true;retry.hidden=true;
    feedback.hidden=false;message.textContent='Loading gallery…';listSpin(true);
    grid.setAttribute('aria-busy','true');
    // Fetch the first two rows eagerly, but keep every tile usable while its
    // own image loads. One slow image must not hold the entire gallery closed.
    const columns=Math.max(1,Math.floor((panel.clientWidth+12)/157));
    const eagerCount=columns*2;
    try{
      addImages(initial,eagerCount);
      grid.hidden=!images.length;
      if(load){
        const extra=await load(controller.signal);
        if(dead||controller.signal.aborted)return;
        addImages(extra,eagerCount);
      }
      if(dead||controller.signal.aborted)return;
      ready=true;feedback.hidden=images.length>0;message.textContent=images.length?'':'No gallery images are available.';
    }catch(error){
      if(dead||controller.signal.aborted)return;
      feedback.hidden=false;message.textContent=error instanceof Error?error.message:'Gallery unavailable.';retry.hidden=false;
    }finally{
      if(pending!==controller)return;
      pending=undefined;
      loading=false;listSpin(false);grid.removeAttribute('aria-busy');
      if(!dead)grid.hidden=!images.length;
    }
  }
  function deactivate(){
    pending?.abort();pending=undefined;loading=false;listSpin(false);grid.removeAttribute('aria-busy');
  }
  retry.onclick=open;
  return {open,deactivate,dispose(){
    deactivate();
    dead=true;request++;listSpin(false);imageSpin(false);large.onload=large.onerror=null;
    keyboardRoot.removeEventListener('keydown',keydown);
  }};
}
