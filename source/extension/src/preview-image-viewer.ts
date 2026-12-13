import {previewRoots} from './preview-media';
import {createPhotoGallery,type Photo} from './photo-gallery';

export function createPreviewImageViewer(stage:HTMLElement,reader:HTMLElement){
  const gallery=createPhotoGallery(stage.ownerDocument,stage);
  const bound=new WeakSet<HTMLImageElement>();let dead=false;
  function hidden(image:HTMLElement){
    let node:HTMLElement|null=image;
    while(node){
      if(node.closest('[hidden],[inert],details:not([open])'))return true;
      node=(node.getRootNode() as ShadowRoot).host as HTMLElement||null;
    }
    return false;
  }
  function open(image:HTMLImageElement){
    if(dead)return;
    const photos:Photo[]=[],seen=new Map<string,number>();let selected=0;
    for(const root of previewRoots(reader))for(const candidate of root.querySelectorAll<HTMLImageElement>('img')){
      if(candidate!==image&&(!bound.has(candidate)||hidden(candidate)))continue;
      const src=candidate.currentSrc||candidate.getAttribute('src');if(!src)continue;
      let index=seen.get(src);
      if(index===undefined){index=photos.length;seen.set(src,index);photos.push({src,label:candidate.alt||'Card photo'});}
      if(candidate===image)selected=index;
    }
    // Cover portraits may live outside the scrolling description.
    const src=image.currentSrc||image.getAttribute('src');
    if(src&&!seen.has(src)){selected=photos.length;photos.push({src,label:image.alt||'Card photo'});}
    gallery.open(photos,selected,image);
  }
  return {
    open,close:gallery.close,
    openGallery(items:Photo[],index:number,trigger:HTMLElement){if(!dead)gallery.open(items,index,trigger);},
    bind(field:HTMLElement){
      for(const root of previewRoots(field))for(const image of root.querySelectorAll<HTMLImageElement>('img')){
        if(bound.has(image)||image.closest('button,summary,label')||!(image.hasAttribute('src')||image.hasAttribute('srcset')||image.closest('picture')?.querySelector('source[srcset]')))continue;
        if(image.hasAttribute('width')&&image.hasAttribute('height')&&image.width<=32&&image.height<=32)continue;
        bound.add(image);image.tabIndex=0;image.setAttribute('role','button');
        image.setAttribute('aria-label',image.alt?'Open '+image.alt+' in gallery':'Open photo gallery');image.style.cursor='zoom-in';
        image.addEventListener('click',event=>{
          if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
          event.preventDefault();event.stopPropagation();open(image);
        });
        image.addEventListener('keydown',event=>{
          if(!['Enter',' '].includes(event.key)||event.repeat||event.ctrlKey||event.metaKey||event.altKey)return;
          event.preventDefault();event.stopPropagation();open(image);
        });
      }
    },
    dispose(){dead=true;gallery.dispose();}
  };
}
