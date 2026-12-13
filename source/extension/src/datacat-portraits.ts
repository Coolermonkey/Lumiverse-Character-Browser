import {sourceImageUrl,sourceThumbnailUrl} from './source-images';

// Keep offscreen portraits out of the request queue until the user approaches
// their row. Public thumbnails and fallbacks use Lumiverse's image proxy.
export function createDatacatPortraits(root:HTMLElement,source='datacat'){
  const window=root.ownerDocument.defaultView;
  const waiting=new Map<Element,()=>void>();
  const observer=window?.IntersectionObserver?new window.IntersectionObserver(entries=>{
    for(const entry of entries){
      if(!entry.isIntersecting)continue;
      const start=waiting.get(entry.target);
      waiting.delete(entry.target);observer?.unobserve(entry.target);start?.();
    }
  },{rootMargin:'128px 0px'}):null;
  return {
    add(tile:HTMLElement,img:HTMLImageElement,thumb:string|null,card:string,onSettled:()=>void,onStart?:()=>void){
      img.width=192;img.height=240;img.style.height='auto';
      const full=sourceImageUrl(card,source);
      const small=sourceThumbnailUrl(thumb||card,source)||full;
      if(!small){img.remove();queueMicrotask(onSettled);return;}
      const start=()=>{
        let fallback=full!==small&&!!full;
        const finish=()=>{img.onload=img.onerror=null;onSettled();};
        onStart?.();
        img.onload=finish;
        img.onerror=()=>{
          if(fallback&&tile.isConnected){fallback=false;img.src=full;return;}
          img.remove();finish();
        };
        img.loading=observer?'eager':'lazy';
        img.src=small;
      };
      if(observer){waiting.set(tile,start);observer.observe(tile);}else start();
    },
    forget(tile:Element){observer?.unobserve(tile);waiting.delete(tile);},
    clear(){observer?.disconnect();waiting.clear();}
  };
}
