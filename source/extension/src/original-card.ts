import createDOMPurify from 'dompurify';
import {sourceImageUrl,isPlaceholderImageUrl} from './source-images';
import {staticSvgTile} from './card-ornament';
import {bindOriginalPopups} from './original-popups';
import {originalSvgImage} from './original-svg';
import {janitorAnimations} from './janitor-animations';

// Inline-style cards are kept intact, as in Lumi's creator notes. A shadow
// boundary prevents the extension's broad reading/control CSS from restyling
// them. Cards with document stylesheets still use the existing renderer.
export function hasOriginalCard(html:string){
  return html.length<=1000000&&!/<(?:style|html|head|body)\b/i.test(html)&&
    (html.match(/\bstyle\s*=/gi)?.length??0)>=3;
}

function externalUrl(raw:string,base:string){
  try{
    const url=new URL(raw,base);
    if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
    const host=url.hostname.toLowerCase();
    if(!host.includes('.')||/^\d+(?:\.\d+){3}$/.test(host)||host.startsWith('[')||/(?:^|\.)(?:localhost|local|internal|lan)$/.test(host))return null;
    return url.href;
  }catch{return null;}
}

// Retain the browser's layout vocabulary, while routing resource URLs through
// the existing image proxy. Unrecognized URL syntax fails closed; CSS strings
// cannot be used as alternate image-set/image/paint resource inputs.
export function originalCssValue(value:string,resource:(url:string)=>string|null){
  if(value.length>65536||/[\\]|\/\*|\*\//.test(value)||/\b(?:image-set|image|cross-fade|paint|element|expression)\s*\(/i.test(value))return null;
  let invalid=false;
  const pattern=/url\(\s*(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^\s"'()]*))\s*\)/gi;
  // Remove complete functions before checking for a malformed remainder.
  if(/\burl\s*\(/i.test(value.replace(pattern,'')))return null;
  const clean=value.replace(pattern,(_all,a,b,c)=>{
    const url=resource(a??b??c);
    if(!url){invalid=true;return 'none';}
    return 'url("'+url.replaceAll('"','%22')+'")';
  });
  return invalid?null:clean;
}

// Work on the browser's serialized declarations, preserving var() shorthands.
// One unsupported resource must not discard unrelated backgrounds or spacing.
export function originalCssText(value:string,resource:(url:string)=>string|null){
  const clean=originalCssValue(value,resource);
  if(clean!==null)return clean;
  if(value.length>65536)return '';
  const declarations:string[]=[];let start=0,quote='',escaped=false,comment=false;const stack:string[]=[];
  for(let i=0;i<value.length;i++){
    const char=value[i];
    if(comment){if(char==='*'&&value[i+1]==='/'){comment=false;i++;}continue;}
    if(escaped){escaped=false;continue;}
    if(char==='\\'){escaped=true;continue;}
    if(quote){if(char===quote)quote='';continue;}
    if(char==='/'&&value[i+1]==='*'){comment=true;i++;continue;}
    if(char==='"'||char==="'"){quote=char;continue;}
    if('([{'.includes(char)){stack.push(char);continue;}
    const closingIndex=')]}'.indexOf(char);
    if(closingIndex>=0){if(stack.pop()!=='([{'.charAt(closingIndex))return '';continue;}
    if(char===';'&&!stack.length){declarations.push(value.slice(start,i));start=i+1;}
  }
  if(quote||stack.length||escaped||comment)return '';
  declarations.push(value.slice(start));
  return declarations.map(part=>originalCssValue(part,resource)).filter((part):part is string=>part!==null&&!!part.trim()).join(';');
}

export function mountOriginalCard(parent:HTMLElement,html:string,base:string,source:string,onCleanup?:(cleanup:()=>void)=>void){
  if(!hasOriginalCard(html)||!parent.attachShadow)return false;
  const doc=parent.ownerDocument,win=doc.defaultView;
  if(!win)return false;
  const purifier=createDOMPurify(win);
  const fragment=purifier.sanitize(html,{
    USE_PROFILES:{html:true},RETURN_DOM_FRAGMENT:true,
    ALLOW_DATA_ATTR:false,
    FORBID_TAGS:['style','script','iframe','frame','object','embed','meta','base','link','form','audio','video','source','track','template'],
    FORBID_ATTR:['srcdoc','srcset','sizes','action','formaction','form','is','slot','autofocus','autoplay','contenteditable','popover','popovertarget','popovertargetaction','ping','download'],
  });
  if(!fragment)return false;
  const motion=win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const motionUpdates:Array<()=>void>=[];
  const resource=(raw:string)=>{
    if(isPlaceholderImageUrl(raw))return null;
    if(/^#[\w-]+$/.test(raw))return raw;
    if(/^data:image\/svg\+xml[;,]/i.test(raw))return originalSvgImage(raw,doc,!motion?.matches)??staticSvgTile(raw,doc);
    if(/^data:image\/(?:png|jpeg|gif|webp|avif);base64,[a-z\d+/=\s]+$/i.test(raw)&&raw.length<=262144)return raw.replace(/\s/g,'');
    const url=externalUrl(raw,base);return url?sourceImageUrl(url,source):null;
  };
  for(const element of fragment.querySelectorAll<HTMLElement>('*')){
    // No host extension/regex hooks, source handlers, forms or navigations.
    for(const attr of Array.from(element.attributes))if(attr.name.startsWith('on')||attr.name.startsWith('data-'))element.removeAttribute(attr.name);
    for(const attr of ['background','poster','cite'])element.removeAttribute(attr);
    if(element.localName==='img'){
      const raw=(element.getAttribute('src')||'').trim();
      const src=raw&&!raw.startsWith('#')?resource(raw):null;
      if(!src){element.remove();continue;}
      element.setAttribute('src',src);element.setAttribute('referrerpolicy','no-referrer');element.setAttribute('loading','lazy');
      if(/^data:image\/svg\+xml[;,]/i.test(raw))motionUpdates.push(()=>{const src=resource(raw);if(src)element.setAttribute('src',src);});
    }else element.removeAttribute('src');
    if(element.localName==='input'&&!['checkbox','radio','range'].includes((element as HTMLInputElement).type)){element.remove();continue;}
    if(element.localName==='button')element.setAttribute('type','button');
    if(element.hasAttribute('href')){
      const raw=element.getAttribute('href')||'';
      const href=/^#[\w-]+$/.test(raw)?raw:externalUrl(raw,base);
      if(!href)element.removeAttribute('href');
      else if(href.startsWith('#'))element.setAttribute('href',href);
      else{element.setAttribute('href',href);element.setAttribute('target','_blank');element.setAttribute('rel','noopener noreferrer');}
    }
    const css=element.style;
    css.removeProperty('behavior');css.removeProperty('-moz-binding');
    // var() shorthands enumerate empty pending longhands in real browsers.
    // Sanitize the serialized block once so fallback URLs cannot escape the
    // proxy, and already rewritten URLs cannot accidentally be proxied twice.
    const original=css.cssText;
    const clean=originalCssText(original,resource);
    if(/data:image\/svg\+xml[;,]/i.test(original))motionUpdates.push(()=>{css.cssText=originalCssText(original,resource);});
    if(!clean)element.removeAttribute('style');
    else if(clean!==css.cssText)css.cssText=clean;
  }
  const host=doc.createElement('div');host.className='cp-original-card';
  // Paint/layout containment also keeps authored fixed/absolute positioning
  // inside this card. Source CSS cannot select or modify this shadow host.
  host.style.cssText='display:flow-root;position:relative;isolation:isolate;contain:layout paint style;min-width:0;max-width:100%;overflow:auto;';
  const shadow=host.attachShadow({mode:'open'});
  const style=doc.createElement('style');
  style.textContent=`:host{font:14px/1.65 var(--lumiverse-font-family,system-ui);color:var(--lumiverse-text,#eee);overflow-wrap:break-word}*,*::before,*::after{box-sizing:border-box}p{margin:0 0 .5em}p:last-child{margin-bottom:0}img{max-width:100%;height:auto}summary,button,input[type=checkbox],input[type=radio]{cursor:pointer}a{color:inherit} :focus-visible{outline:2px solid var(--lumiverse-primary,#ad8ce8);outline-offset:2px}@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}`;
  // Datacat supplies these defaults outside the card HTML on its own site.
  // Keep them low-specificity so authored inline placement still wins.
  if(source==='datacat')style.textContent+='img{display:block;margin:1em auto;border-radius:8px}';
  // Janitor's published editor can emit a paragraph styled as a content panel.
  // Its CSS-module rules live on the site, not in the exported About HTML.
  // Match the stable module name without depending on its generated hash;
  // inline author styles still override these isolated presentation defaults.
  if(source==='janitor')style.textContent+=`
   :where(.div[class*="_characterInfoMarkdownContent_"]){display:block;white-space:normal;word-break:break-word;overflow-wrap:break-word;background:#0000007b;border:1px solid #8b5cf61a;border-radius:8px;max-width:100%;margin:0;padding:1rem;overflow:hidden;box-shadow:inset 0 1px 3px #0000004d}
   :where(p[class^="_otherInput_"],p[class*=" _otherInput_"]){background:linear-gradient(180deg,#0000004d 0%,#0003 100%);border:1px solid #ffffff1a;width:100%;color:#fffffff2;box-sizing:border-box;border-radius:8px;outline:none;margin-top:10px;padding:10px 12px;font-size:13px}
   :where(p[class^="_moderationBlock_"],p[class*=" _moderationBlock_"]){background:linear-gradient(135deg,#ef44444d 0%,#dc262614 100%);border:1px solid #ef44444d;flex-direction:column;gap:0;padding:0;display:flex}
  `;
  if(source==='janitor')style.textContent+=janitorAnimations;
  shadow.append(style,fragment);
  shadow.addEventListener('click',event=>{
    const target=event.target;
    if(!(target instanceof win.Element))return;
    const link=target.closest('a[href^="#"]');
    if(link){event.preventDefault();shadow.getElementById(link.getAttribute('href')!.slice(1))?.scrollIntoView({block:'nearest'});}
    event.stopPropagation();
  });
  parent.append(host);
  const cleanups:Array<()=>void>=[];
  if(motion&&motionUpdates.length&&onCleanup){
    const update=()=>motionUpdates.forEach(apply=>apply());
    motion.addEventListener('change',update);cleanups.push(()=>motion.removeEventListener('change',update));
  }
  if(source==='janitor')bindOriginalPopups(shadow,onCleanup?fn=>cleanups.push(fn):undefined);
  if(cleanups.length)onCleanup?.(()=>cleanups.forEach(cleanup=>cleanup()));
  return true;
}
