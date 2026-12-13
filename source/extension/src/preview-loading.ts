import type {SpindleFrontendContext} from 'lumiverse-spindle-types';
import {spinnerSlot} from './loading-indicator';
import {previewArtwork} from './preview-media';

// Keep the reader in layout while the first screen's artwork decodes. Hidden
// tabs and images further down the card retain their usual lazy loading.
export function previewLoading(ctx:SpindleFrontendContext,stage:HTMLElement,reader:HTMLElement){
  const doc=reader.ownerDocument;
  const panel=doc.createElement('div');
  panel.className='info-loading';
  const slot=doc.createElement('span');
  slot.setAttribute('aria-hidden','true');
  const status=doc.createElement('span');
  status.setAttribute('role','status');
  const open=doc.createElement('button');
  open.type='button';open.textContent='Show preview';open.hidden=true;
  panel.append(slot,status,open);stage.append(panel);
  const spin=spinnerSlot(slot,ctx.components,24);
  let slow:ReturnType<typeof setTimeout>|undefined;
  let generation=0;
  let onReady:(()=>void)|undefined;

  function finish(){
    generation++;
    clearTimeout(slow);
    spin(false);
    panel.hidden=true;open.hidden=true;
    reader.style.removeProperty('visibility');
    reader.style.removeProperty('opacity');
    reader.inert=false;reader.setAttribute('aria-busy','false');
    const shown=onReady;onReady=undefined;shown?.();
  }
  open.onclick=()=>{finish();reader.focus({preventScroll:true});};

  function begin(){
    onReady=undefined;
    generation++;
    clearTimeout(slow);
    reader.style.visibility='hidden';reader.style.opacity='0';reader.inert=true;reader.setAttribute('aria-busy','true');
    panel.hidden=false;open.hidden=true;status.textContent='Loading card preview…';
    spin(true);
  }

  function decode(image:HTMLImageElement){
    if(typeof image.decode!=='function')return;
    image.loading='eager';
    return image.decode().catch(()=>{}); // Broken media use the normal card fallback.
  }

  async function ready(cover:HTMLImageElement,shown?:()=>void){
    onReady=shown;
    const version=++generation;
    // The helper has finished and the complete formatted DOM is in place.
    // Only slow artwork can now hold this screen; let the reader choose.
    clearTimeout(slow);
    slow=setTimeout(()=>{
      status.textContent='Loading card artwork…';open.hidden=false;
    },6000);
    if(cover.hasAttribute('src')&&!cover.closest('[data-without-cover]'))await decode(cover);
    if(version!==generation)return;
    const bounds=reader.getBoundingClientRect();
    const pending:Promise<void>[]=[];
    const backgrounds=new Set<string>();
    if(bounds.width&&bounds.height){
      for(const element of previewArtwork(reader)){
        if(element===cover)continue;
        // Closed authored popups still have layout boxes; don't eagerly decode
        // their images just because their invisible boxes overlap the reader.
        if(element.closest('[data-cp-popup-bound][inert]'))continue;
        // An image with no intrinsic size yet can have a zero-width layout box.
        // A hidden section has no box at all.
        const box=element.getClientRects()[0];
        if(!box||box.top>=bounds.bottom||box.bottom<bounds.top||box.left>=bounds.right||box.right<bounds.left)continue;
        if(element.localName==='img'){
          const task=decode(element as HTMLImageElement);if(task)pending.push(task);
        }
        const paint=[element.style.backgroundImage,element.style.getPropertyValue('mask-image'),element.style.getPropertyValue('-webkit-mask-image')].join(',');
        for(const match of paint.matchAll(/url\("([^"]+)"\)/g)){
          const url=match[1];if(url.startsWith('data:')||backgrounds.has(url))continue;
          backgrounds.add(url);
          const art=doc.createElement('img');art.src=url;
          const task=decode(art);if(task)pending.push(task);
        }
      }
    }
    if(pending.length)await Promise.all(pending);
    if(version===generation)finish();
  }

  begin();
  return {begin,ready,finish};
}
