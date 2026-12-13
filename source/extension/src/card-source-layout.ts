function classFamily(el: Element, family: string) {
  // Janitor's CSS-module build suffix changes between releases.
  return Array.from(el.classList).some(name=>name===family || name.startsWith('_'+family+'_'));
}

export function janitorGallery(original: Element, target: HTMLElement, authorScroller: boolean) {
  if (!authorScroller && !classFamily(original,'groupTabs')) return;
  if (!['p','div','section','figure'].includes(original.localName)) return;
  if (Array.from(target.childNodes).some(node=>node.nodeType===3 && node.textContent?.trim())) return;
  const slides=Array.from(target.children);
  if(slides.length<2 || !slides.every(el=>{
    if(el.localName==='img')return true;
    if(!['a','picture','figure'].includes(el.localName) || el.querySelectorAll('img').length!==1)return false;
    return Array.from(el.querySelectorAll('*')).every(child=>['picture','source','img','a','figcaption','span','strong','em'].includes(child.localName));
  }))return;
  target.classList.add('cp-swipe-gallery');
  target.tabIndex=0;
  target.setAttribute('role','region');
  target.setAttribute('aria-label','Swipeable image gallery');
}

// Only a single CSSOM-parsed image is eligible. The caller validates the URL
// and routes it through the same host image proxy used by ordinary portraits.
export function cssImage(value: string | undefined) {
  if(!value || value.length>3072)return null;
  const match=/^url\((?:"([^"\\\r\n]+)"|'([^'\\\r\n]+)'|([^\s"'()\\]+))\)$/i.exec(value.trim());
  if(!match)return null;
  return match[1]||match[2]||match[3];
}

// The CSSOM has already parsed this value. Split the image list only at
// top-level commas, preserving quoted data URIs and nested color functions.
export function backgroundLayers(value:string){
  const layers:string[]=[];
  let start=0,depth=0,quote='';
  for(let i=0;i<value.length;i++){
    const c=value[i];
    if(quote){if(c==='\\')i++;else if(c===quote)quote='';continue;}
    if(c==='"'||c==="'")quote=c;
    else if(c==='(')depth++;
    else if(c===')')depth--;
    else if(c===','&&depth===0){layers.push(value.slice(start,i).trim());start=i+1;}
    if(layers.length>5||depth<0)return [];
  }
  return quote||depth?[]:[...layers,value.slice(start).trim()];
}

export type CardBackdrop = {url:string;opacity:number;size:string;position:string;repeat:string};
export function attachBackdrop(field: HTMLElement, backdrop: CardBackdrop) {
  field.classList.add('cp-has-backdrop');
  const layer=field.ownerDocument.createElement('span');
  layer.className='cp-card-backdrop';
  layer.setAttribute('aria-hidden','true');
  layer.style.backgroundImage='url("'+backdrop.url+'")';
  layer.style.backgroundSize=backdrop.size;
  layer.style.backgroundPosition=backdrop.position;
  layer.style.backgroundRepeat=backdrop.repeat;
  layer.style.opacity=String(backdrop.opacity);
  field.prepend(layer);
}

export const sourceLayoutCss=`
.jar-native .page-content .cp-spoiler>label{position:relative;display:inline-flex;vertical-align:baseline;margin:0;cursor:pointer;align-items:center}
.cp-spoiler>label>input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:pointer}
.cp-spoiler-label{pointer-events:none;font:600 .83em/1.5 system-ui,sans-serif;padding:.08em .56em;border:1px solid #a68974;border-radius:.45em;color:#ffd6b4;background:#392b25}
.cp-spoiler>label>input:focus-visible+.cp-spoiler-label{outline:2px solid currentColor;outline-offset:2px}
.cp-spoiler-body{display:none!important}
.cp-spoiler:has(>label>input:checked)>.cp-spoiler-body{display:inline!important;margin-inline-start:.3em}
.cp-spoiler>label>input:checked+.cp-spoiler-label{opacity:.8}
.cp-spoiler-hide,.cp-spoiler>label>input:checked+.cp-spoiler-label{display:none}
.cp-spoiler>label>input:checked~.cp-spoiler-hide{display:inline}
.cp-spoiler>label>input:focus-visible~.cp-spoiler-hide{outline:2px solid currentColor;outline-offset:2px}
div.cp-spoiler:has(>label>input:checked)>.cp-spoiler-body{display:block!important;margin-inline-start:0}
.jar-native .page-content .cp-swipe-gallery{display:flex!important;flex-flow:row nowrap!important;gap:10px;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x proximity;overscroll-behavior-x:contain;scrollbar-width:thin;padding:3px 2px 8px}
.cp-swipe-gallery:focus-visible{outline:2px solid currentColor;outline-offset:-2px}
.jar-native .page-content .cp-swipe-gallery>*{display:block;flex:0 0 min(78%,280px);margin:0;scroll-snap-align:start}
.jar-native .page-content .cp-swipe-gallery img{display:block;width:100%;height:auto;margin:0;object-fit:contain}
.jar-native .page-content.cp-has-backdrop{position:relative;isolation:isolate;contain:layout paint}
.jar-native .page-content>.cp-card-backdrop{display:block;position:absolute;inset:0;z-index:-1;pointer-events:none;user-select:none;border-radius:inherit}
`;
