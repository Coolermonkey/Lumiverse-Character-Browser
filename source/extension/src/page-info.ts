import {extraGallery} from '../shared/media-types';
import {creatorProfile,isAnonymousChubCreator} from '../shared/creator-profile';
import {createCardGallery} from './card-gallery';
import {sourceImageUrl,isPlaceholderImageUrl} from './source-images';
import {sourceHosts,sourceName,type Source} from './sources';
import {pagePresentation} from './page-presentation';
import {responsiveContent} from './responsive-content';
import {previewLoading} from './preview-loading';
import {populateTicker} from './card-ticker';
import {staticOrnament,staticSvgTile} from './card-ornament';
import {arrangeSectionTabs} from './card-section-tabs';
import {janitorGallery,attachBackdrop} from './card-source-layout';
import {saucepanSpoilers} from './saucepan-spoilers';
import {sourceTagOptions} from './source-tags';
import {createGreetingPager} from './greeting-pager';
import {createCardFavorite} from './card-favorite';
import {mountOriginalCard} from './original-card';
import {createPreviewImageViewer} from './preview-image-viewer';
import type {CardFavoriteState} from '../shared/card-favorite';
import {compactSectionPicker} from './workspace-design';
import {createLorebookPreview,attachmentPageLabel,type PreviewAttachment} from './lorebook-preview';
import type {SpindleFrontendContext} from 'lumiverse-spindle-types';

export function pageUrl(value:unknown,base?:string){
  if(typeof value!=='string'||!value.trim())return null;
  try{const u=new URL(value,base);const h=u.hostname.toLowerCase();return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&h.includes('.')&&!/^\d+(?:\.\d+){3}$/.test(h)&&!h.startsWith('[')&&!/(?:^|\.)(?:localhost|local|internal|lan)$/.test(h)?u.href:null;}catch{return null;}
}

// A comma can be part of a CDN URL. Read the URL token before its optional
// width/density descriptor, then rebuild each candidate through the image proxy.
function proxiedImageSet(value:string|null,base:string,source:string){
  if(!value||value.length>16384)return '';
  const urls=/[^\t\n\f\r ,][^\t\n\f\r ]*/g;
  const candidates:string[]=[];
  let token:RegExpExecArray|null;
  while(candidates.length<24&&(token=urls.exec(value))){
    const raw=token[0];
    let descriptor='';
    if(!raw.endsWith(',')){
      const comma=value.indexOf(',',urls.lastIndex);
      const end=comma<0?value.length:comma;
      descriptor=value.slice(urls.lastIndex,end).trim();
      urls.lastIndex=end+1;
      if(descriptor&&!/^(?:[1-9]\d*w|(?:\d+(?:\.\d+)?|\.\d+)x)$/.test(descriptor))continue;
    }
    const url=pageUrl(raw.replace(/,+$/,''),base);
    if(url&&!isPlaceholderImageUrl(url))candidates.push(sourceImageUrl(url,source)+(descriptor?' '+descriptor:''));
  }
  return candidates.join(', ');
}

export function sourcePageUrl(value:unknown,source:string,base?:string|null){
  const host=sourceHosts[source as Source];
  if(!host)return null;
  const url=pageUrl(value,base ?? undefined);
  if(!url)return null;
  const hostname=new URL(url).hostname;
  return hostname===host || hostname==='www.'+host ? url : null;
}

type SourceLinkWindow = Window & {
  __LUMIVERSE_MOBILE__?:boolean;
  __TAURI_INTERNALS__?:{invoke:(command:'open_external_url',args:{url:string})=>Promise<unknown>};
};

export function wireSourceLink(link:HTMLAnchorElement,source:string,cardUrl:unknown,fallback='Couldn’t open your browser. Copy the card address to open it manually.',desktopPopup=false){
  const doc=link.ownerDocument;
  const host=doc.defaultView as SourceLinkWindow|null;
  const bridge=host?.__TAURI_INTERNALS__;
  const listingUrl=sourcePageUrl(cardUrl,source);
  let failure:HTMLLabelElement|undefined;
  let attempt=0;
  if(typeof bridge?.invoke==='function' && !host?.__LUMIVERSE_MOBILE__ && !doc.documentElement.hasAttribute('data-tauri-mobile')){
    link.addEventListener('click',async event=>{
      if(event.defaultPrevented || event.button!==0 || !link.hasAttribute('href'))return;
      event.preventDefault();
      const url=sourcePageUrl(link.href,source);
      if(!url)return;
      const current=++attempt;
      failure?.remove();
      try{
        await bridge.invoke('open_external_url',{url});
      }catch{
        if(current!==attempt || !link.isConnected)return;
        failure=doc.createElement('label');
        failure.className='status error';
        failure.setAttribute('role','status');
        failure.textContent=fallback;
        const address=doc.createElement('input');
        address.readOnly=true;
        address.value=url;
        address.addEventListener('focus',()=>address.select());
        failure.append(address);
        link.parentElement?.after(failure);
      }
    });
  }else if(desktopPopup&&host){
    link.addEventListener('click',event=>{
      if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      if(host.__LUMIVERSE_MOBILE__||doc.documentElement.hasAttribute('data-tauri-mobile')||host.matchMedia?.('(pointer: coarse)').matches||/Mobile|Android|iPad/i.test(host.navigator.userAgent))return;
      const url=sourcePageUrl(link.getAttribute('href'),source);
      if(!url)return;
      // A blocked popup leaves the anchor's ordinary new-tab navigation intact.
      let popup:Window|null=null;
      try{
        popup=host.open('about:blank','_blank','popup,width=1040,height=800');
        if(!popup)return;
        popup.opener=null;
        const policy=popup.document.createElement('meta');policy.name='referrer';policy.content='no-referrer';popup.document.head.append(policy);
        popup.location.replace(url);event.preventDefault();
      }catch{popup?.close();}
    });
  }
  const update=(detailUrl?:unknown)=>{
    const url=sourcePageUrl(detailUrl,source,listingUrl) || listingUrl;
    if(url!==link.getAttribute('href')){
      ++attempt;
      failure?.remove();
      if(url)link.href=url;
      else link.removeAttribute('href');
    }
    link.hidden=!url;
  };
  update();
  return update;
}
let previewControlSequence=0;

function showAnchor(target:HTMLElement,field:HTMLElement){
  if(target.getAttribute('role')==='tab'&&target.getAttribute('aria-selected')!=='true')target.click();
  for(let el:HTMLElement|null=target;el&&el!==field;el=el.parentElement){
    if(el.localName==='details')(el as HTMLDetailsElement).open=true;
    if(el.hidden&&el.getAttribute('role')==='tabpanel'){
      field.ownerDocument.getElementById(el.getAttribute('aria-labelledby')||'')?.click();
    }
  }
  if(!target.hasAttribute('tabindex')&&target.tabIndex<0)target.tabIndex=-1;
  target.focus({preventScroll:true});
  const reader=field.closest<HTMLElement>('.info-scroll,.review-scroll');
  if(reader){
    const inset=reader.querySelector<HTMLElement>('.section-picker')?.getBoundingClientRect().height||0;
    reader.scrollTop+=target.getBoundingClientRect().top-reader.getBoundingClientRect().top-inset;
  }else target.scrollIntoView?.({block:'nearest'});
}

function copyPreviewControl(source:Element, target:HTMLElement){
  const input=target.localName==='input'?target as HTMLInputElement:null;
  if(input){
    input.type=source.getAttribute('type')!.toLowerCase();
    input.disabled=source.hasAttribute('disabled')||source.matches(':disabled');
    if(input.type==='checkbox')input.defaultChecked=source.hasAttribute('checked');
  }
  const attrs=input?.type==='checkbox'?[]:input?['min','max','value','step']:target.localName==='meter'?['min','max','value','low','high','optimum']:['max','value'];
  for(const attr of attrs){
    const value=source.getAttribute(attr)?.trim();
    if(!value||value.length>48)continue;
    const numeric=/^-?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)&&Number.isFinite(Number(value));
    if(numeric||(attr==='step'&&value==='any'))target.setAttribute(attr,value);
  }
  for(const attr of ['aria-label','title']){
    const value=source.getAttribute(attr)?.trim().slice(0,200);
    if(value)target.setAttribute(attr,value);
  }
}

const allowed=new Set('p div section article header footer aside main span center font marquee br hr h1 h2 h3 h4 h5 h6 strong em b i u s small mark sub sup del ins kbd blockquote ul ol li dl dt dd table caption colgroup col thead tbody tfoot tr th td pre code details summary figure figcaption picture source img a meter progress label input select optgroup option'.split(' '));
const discard=new Set('script style iframe frame object embed form button textarea template svg math link meta base video audio'.split(' '));
const pageTag=new RegExp('<(?:'+[...allowed,...discard].join('|')+')(?=[\\s/>])','i');
export function hasPageMarkup(value:string){return pageTag.test(value);}

// Rebuild reading content and local controls without adopting source handlers or forms.
export function appendPageContent(parent:HTMLElement,html:string,base:string,source='',kind:'description'|'greeting'|'listing'|'other'='description'){
  const markup=typeof html==='string'?html.slice(0,1000000):'';
  const template=document.createElement('template');template.innerHTML=markup;
  const art=new Map<string,string|null>();
  const artwork=kind==='description'&&['janitor','chub','saucepan','datacat'].includes(source)?(raw:string)=>{
    if(art.has(raw))return art.get(raw)!;
    if(art.size>=6)return null;
    const safe=pageUrl(raw,base);
    if(!safe&&!/^data:image\/svg\+xml[;,]/i.test(raw))return null;
    const url=safe?sourceImageUrl(safe,source):staticSvgTile(raw,document);
    art.set(raw,url);return url;
  }:undefined;
  const presentation=pagePresentation(template.content,artwork,source==='chub');
  const targets=new Map<Element,string>();
  const jumps=new Map<Element,string>();
  const copiedJumps=new Map<HTMLAnchorElement,string>();
  const documentUrl=pageUrl((base||'').split('#')[0],base);
  for(const link of template.content.querySelectorAll('a[href*="#"]')){
    const href=link.getAttribute('href')!.trim(),hash=href.indexOf('#');
    if(!href.slice(hash+1)||hash>0&&(!documentUrl||pageUrl(href.slice(0,hash),base)!==documentUrl))continue;
    let id:string;try{id=decodeURIComponent(href.slice(hash+1));}catch{continue;}
    const original=template.content.getElementById(id);
    if(!original)continue;
    const local=targets.get(original)||'cp-preview-anchor-'+(++previewControlSequence);
    targets.set(original,local);jumps.set(link,local);
  }
  const controls=new Map<Element,HTMLElement>();
  const labels=new Map<HTMLLabelElement,HTMLLabelElement>();
  const disclosureNames=new Map<string,string>();
  const inferBulletins=source==='janitor'&&kind==='description'&&/(?:\/{3}|\|\||[•◆]|&bull;)/.test(markup);
  let count=0,images=0,icons=0,tickers=0;
  function copy(node:Node,into:Node,depth=0){
    if(++count>12000||depth>60)return;
    if(node.nodeType===3){into.appendChild(document.createTextNode(node.textContent||''));return;}
    if(node.nodeType!==1)return;
    const original=node as Element,tag=original.tagName.toLowerCase();
    if(tag==='svg'&&original.namespaceURI==='http://www.w3.org/2000/svg'){
      if(++icons<=24){
        const icon=staticOrnament(original,document);
        if(icon)into.appendChild(icon);
      }
      return;
    }
    if(original.namespaceURI!=='http://www.w3.org/1999/xhtml'||discard.has(tag))return;
    if(tag==='input'&&!/^(range|checkbox)$/i.test(original.getAttribute('type')||''))return;
    if(!allowed.has(tag)){for(const child of original.childNodes)copy(child,into,depth+1);return;}
    const element=document.createElement(tag==='center'||tag==='marquee'?'div':tag==='font'?'span':tag);
    const anchorId=targets.get(original);if(anchorId)element.id=anchorId;
    if(tag==='select'||tag==='optgroup'||tag==='option'){
      if(tag==='optgroup'&&into.nodeName!=='SELECT'||tag==='option'&&!['SELECT','OPTGROUP'].includes(into.nodeName))return;
      for(const attr of ['label','title','aria-label']){
        if(original.hasAttribute(attr))element.setAttribute(attr,original.getAttribute(attr)!.slice(0,200));
      }
      if(original.hasAttribute('disabled'))element.setAttribute('disabled','');
      if(tag==='select'){
        controls.set(original,element);
        if(original.hasAttribute('multiple'))element.setAttribute('multiple','');
        const size=Number(original.getAttribute('size'));if(Number.isInteger(size)&&size>0)element.setAttribute('size',String(Math.min(size,12)));
      }
      if(tag==='option'){
        if(original.hasAttribute('selected'))element.setAttribute('selected','');
        if(original.hasAttribute('value'))element.setAttribute('value',original.getAttribute('value')!.slice(0,500));
      }
    }
    if(tag==='input'||tag==='meter'||tag==='progress'){
      copyPreviewControl(original,element);
      controls.set(original,element);
    }
    if(tag==='label'&&original.hasAttribute('for'))labels.set(original as HTMLLabelElement,element as HTMLLabelElement);
    const decoration=presentation.apply(original,element,into);
    const imageLabel=original.getAttribute('aria-label')?.trim();
    if(imageLabel&&original.getAttribute('role')==='img'&&['div','span','figure'].includes(tag)){
      element.setAttribute('role','img');element.setAttribute('aria-label',imageLabel.slice(0,500));
    }
    if(tag==='option'){element.textContent=original.textContent;into.appendChild(element);return;}
    const tickerContainer=/^(div|span|marquee|p|section)$/.test(tag);
    if(decoration.ticker&&tickers<8&&tickerContainer&&populateTicker(original,element,decoration.ticker)){
      tickers++;
      into.appendChild(element);
      return;
    }
    if(tag==='source'||tag==='img'){
      const picture=into.nodeName==='PICTURE';
      if(tag==='source'&&!picture)return;
      const srcset=proxiedImageSet(original.getAttribute('data-srcset'),base,source)||proxiedImageSet(original.getAttribute('srcset'),base,source);
      if(tag==='source'){
        if(!srcset)return;
        for(const attr of ['media','type']){
          const value=original.getAttribute(attr);
          if(value&&value.length>1024)return;
          if(value)element.setAttribute(attr,value);
        }
      }else{
        const src=['data-src','data-lazy-src','data-original','src'].map(key=>pageUrl(original.getAttribute(key),base)).find(url=>url&&!isPlaceholderImageUrl(url));
        if(!src&&!srcset&&!(picture&&(into as HTMLPictureElement).querySelector('source[srcset]')))return;
        if(++images>60)return;
        const img=element as HTMLImageElement;
        img.alt=original.getAttribute('alt')||'';img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';
        img.onerror=()=>img.replaceWith(document.createTextNode(img.alt));
        if(src)img.src=sourceImageUrl(src,source);
      }
      if(srcset){
        const sizes=original.getAttribute('sizes');
        if(sizes&&sizes.length<=1024)element.setAttribute('sizes',sizes);
        element.setAttribute('srcset',srcset);
      }
    }
    if(tag==='a'){const href=pageUrl(original.getAttribute('href'),base);if(href){const link=element as HTMLAnchorElement;link.href=href;link.target='_blank';link.rel='noopener noreferrer';}}
    if(tag==='a'&&jumps.has(original))copiedJumps.set(element as HTMLAnchorElement,jumps.get(original)!);
    if(tag==='details'){
      const name=original.getAttribute('name');
      if(name){
        if(!disclosureNames.has(name))disclosureNames.set(name,'cp-disclosure-'+(++previewControlSequence));
        element.setAttribute('name',disclosureNames.get(name)!);
      }
      if(original.hasAttribute('open'))element.setAttribute('open','');
    }
    if(tag==='th'||tag==='td')for(const key of ['colspan','rowspan']){const n=Number(original.getAttribute(key));if(n>0&&n<=20)element.setAttribute(key,String(n));}
    if(tag==='col'||tag==='colgroup'){
      const span=Number(original.getAttribute('span'));
      if(Number.isInteger(span)&&span>0&&span<=20)element.setAttribute('span',String(span));
    }
    if(/^(table|td|th|col|colgroup)$/.test(tag)&&!element.style.width){
      const width=original.getAttribute('width')?.trim()||'';
      if(/^\d{1,4}$/.test(width)&&+width<=1200)element.style.width=width+'px';
      else if(/^\d{1,3}(?:\.\d+)?%$/.test(width)&&parseFloat(width)<=100)element.style.width=width;
    }
    const nestedTickers=tickers;
    if(decoration.before)element.append(decoration.before);
    for(const child of original.childNodes)copy(child,element,depth+1);
    if(decoration.after)element.append(decoration.after);
    presentation.finishRing(original,element);
    if(inferBulletins&&tickerContainer&&tickers===nestedTickers&&tickers<8&&!decoration.ticker&&
       populateTicker(original,element,null,presentation.valuesFor))tickers++;
    if(source==='janitor')janitorGallery(original,element,decoration.authorScroller);
    arrangeSectionTabs(original,element,presentation.valuesFor);
    if(tag==='table'){
      const scroll=document.createElement('div');
      scroll.className='cp-table-scroll';
      scroll.append(element);
      into.appendChild(scroll);
    }else into.appendChild(element);
  }
  const backdrop=presentation.backdrop();
  if(backdrop)attachBackdrop(parent,backdrop);
  const documentStyle=document.createElement('div');
  const destination=presentation.applyDocument(documentStyle)?documentStyle:parent;
  if(destination!==parent)parent.appendChild(destination);
  if(source==='saucepan' && (kind==='description'||kind==='greeting') && typeof html==='string' && html.includes('!')){
    const staging=document.createElement('div');
    for(const child of template.content.childNodes)copy(child,staging);
    saucepanSpoilers(staging);
    while(staging.firstChild)destination.appendChild(staging.firstChild);
  }else for(const child of template.content.childNodes)copy(child,destination);
  for(const [link,id] of copiedJumps){
    const target=parent.ownerDocument.getElementById(id)||parent.querySelector<HTMLElement>('#'+id);
    if(!target||!parent.contains(target))continue;
    link.setAttribute('href','#'+id);
    link.removeAttribute('target');link.removeAttribute('rel');
    link.onclick=event=>{
      if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return;
      event.preventDefault();showAnchor(target,parent);
    };
  }
  // Associate within this card only, including labels that precede their control.
  for(const [original,label] of labels){
    const id=original.getAttribute('for');
    const sourceControl=id?template.content.getElementById(id):null;
    const control=sourceControl&&controls.get(sourceControl);
    if(control){
      if(!control.id)control.id='cp-preview-gauge-'+(++previewControlSequence);
      label.htmlFor=control.id;
    }
  }
  return presentation.media;
}

import {fitReader} from './reader-layout';
let pageSequence=0;
type LoadedGreetings={greetingItems:{title:string;html:string;locked:boolean}[];greetingCount:number;notice?:string};
export function createPageInfo(ctx:SpindleFrontendContext,card:any,source:string,actions:{favorite?:{read:()=>Promise<CardFavoriteState>;set:(liked:boolean)=>Promise<CardFavoriteState>};loadGreetings?:(signal:AbortSignal)=>Promise<LoadedGreetings>;loadLorebook?:(id:string,kind:PreviewAttachment['kind'],signal?:AbortSignal)=>Promise<any>;loadGallery?:(id:number|string,cover?:string|string[],signal?:AbortSignal)=>Promise<{url:string;label:string}[]>;includeNsfw?:boolean;extract:()=>Promise<void>;retry:()=>Promise<void>;access?:{label:string;run:()=>Promise<void>};closed:()=>void}){
  const listingCreator=typeof card.creator==='string'?card.creator.trim():'';
  const supportsOriginalLayout=source==='janitor'||source==='datacat';
  const modal=ctx.ui.showModal({title:'Card preview',width:1080,maxHeight:1000,persistent:true});
  const instance=++pageSequence;
  const responsive=responsiveContent();
  function drawContent(field:HTMLElement,html:string,url:string,kind:'listing'|'description'|'greeting'|'other'){
    responsive.render(field,()=>{
      const media=supportsOriginalLayout&&kind==='description'&&mountOriginalCard(field,html,url,source,cleanup=>responsive.track(field,cleanup))
        ?new Map<string,MediaQueryList>():appendPageContent(field,html,url,source,kind);
      if(kind==='description'||kind==='listing')imageViewer.bind(field);
      return media;
    });
  }
  const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',parent:HTMLElement=modal.root)=>{const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;};
  const body=el('div');body.className='jar-native info-popup';body.dataset.source=source;
  const releaseReader=fitReader(body);
  const cardSurface=el('div','',body);cardSurface.className='info-card-surface';
  const toolbar=el('header','',cardSurface);toolbar.className='info-preview-bar';
  const shellHeader=modal.root.parentElement?.previousElementSibling;
  if(modal.root.hasAttribute('data-spindle-modal')&&shellHeader?.querySelector('h3')?.textContent==='Card preview'){
    (shellHeader as HTMLElement).style.display='none';
    modal.root.parentElement!.style.padding='0';
    // Pass the host's zoom-aware modal height down to the reading pane.
    modal.root.parentElement!.style.maxHeight='inherit';
    modal.root.style.maxHeight='inherit';
    body.classList.add('info-shell');
  }
  el('h3','Card preview',toolbar);
  const headerActions=el('div','',toolbar);headerActions.className='info-preview-actions';
  const favoriteSlot=el('span','',headerActions);favoriteSlot.className='info-favorite-slot';
  const credit=el('a','',headerActions);credit.className='info-credit';credit.target='_blank';credit.rel='noopener noreferrer';
  const plainCredit=el('span','',headerActions);plainCredit.className='info-credit';
  const favoriteNotice=el('p','',cardSurface);favoriteNotice.className='info-favorite-status';favoriteNotice.hidden=true;favoriteNotice.setAttribute('role','status');
  const updateProfile=wireSourceLink(credit,source,null,'Couldn’t open your browser. Copy the creator’s profile address to open it manually.',true);
  function showCreator(info?:any){
    const name=(typeof info?.creator==='string'&&info.creator.trim())||listingCreator;
    const sameCreator=name.replace(/^@/,'').toLowerCase()===listingCreator.replace(/^@/,'').toLowerCase();
    const anonymous=source==='chub'&&(isAnonymousChubCreator(info)||sameCreator&&isAnonymousChubCreator(card));
    const profile=anonymous?null:creatorProfile(source,info)||(sameCreator?creatorProfile(source,card):null);
    const label=anonymous?'Anonymous':name?'@'+name.replace(/^@+/,''):'';
    credit.textContent=plainCredit.textContent=label;
    credit.setAttribute('aria-label','View '+label+' on '+sourceName(source));
    updateProfile(label?profile:null);plainCredit.hidden=!label||!!profile;
  }
  showCreator();
  const stage=el('div','',cardSurface);stage.className='info-stage';
  const content=el('div','',stage);content.className='info-scroll';content.tabIndex=0;content.setAttribute('aria-label','Character page content');
  const loading=previewLoading(ctx,stage,content);
  const imageViewer=createPreviewImageViewer(stage,content);
  const page=el('article','',content);page.className='info-page';
  const heading=el('header','',page);heading.className='info-heading';
  el('p',sourceName(source),heading).className='info-source-badge';
  const title=el('h2',card.name||'Character',heading);
  const cover=el('div','',page);cover.className='info-cover';
  const image=el('img','',cover);image.className='info-avatar';image.decoding='async';image.referrerPolicy='no-referrer';
  const zoom=el('button','Enlarge',cover);zoom.type='button';zoom.className='info-portrait-zoom';
  function portraitSize(expanded:boolean){
    page.toggleAttribute('data-expanded-portrait',expanded);
    zoom.textContent=expanded?'Reduce':'Enlarge';
    zoom.setAttribute('aria-label',expanded?'Reduce portrait':'Enlarge portrait');
  }
  zoom.onclick=()=>imageViewer.open(image);
  image.onload=()=>page.toggleAttribute('data-tall-portrait',image.naturalHeight>2*image.naturalWidth);
  function showPortrait(url:string|null){
    image.alt=title.textContent+' portrait';
    if(!url){page.dataset.withoutCover='';return;}
    const src=sourceImageUrl(url,source);
    if(image.getAttribute('src')===src)return;
    delete page.dataset.withoutCover;
    page.removeAttribute('data-tall-portrait');portraitSize(false);
    image.onerror=()=>{page.dataset.withoutCover='';};
    image.src=src;
    imageViewer.bind(cover);
  }
  const portrait=pageUrl(card.avatar,card.url);
  showPortrait(portrait);
  const metadata=el('div','',page);metadata.className='info-metadata';
  const details=el('div','',page);details.className='info-main';
  const chubListing=source==='chub';
  const status=el('p','',content);status.className='status';status.setAttribute('role','status');status.hidden=true;
  const teaser=typeof card.description==='string'?card.description.replace(/&nbsp;|&#160;|&#xa0;/gi,' '):'';
  const listingHtml=chubListing&&typeof card.descriptionHtml==='string'?card.descriptionHtml:'';
  const listingTagline=chubListing&&typeof card.tagline==='string'?card.tagline:'';
  function showTags(parent:HTMLElement,infoTags?:unknown){
    const labels=source==='saucepan'?new Map(sourceTagOptions('saucepan').map(t=>[t.value,t.label])):null;
    const tags=[...new Set([...(Array.isArray(infoTags)?infoTags:[]),...(Array.isArray(card.tags)?card.tags:[])].filter(t=>typeof t==='string').map(t=>labels?.get(t)||t))].slice(0,60);
    if(!tags.length)return;
    const group=el('div','',parent);group.className='info-tags';
    for(const tag of tags)el('span',tag,group);
  }
  function showDescription(panel:HTMLElement,html:string,url:string,shortened:boolean,listingOnly=false){
    const field=el('div','',panel);field.className='page-content';
    drawContent(field,html,url,listingOnly?'listing':'description');
    if(shortened)el('p','Showing an excerpt of the listing description.',panel).className='muted';
  }
  function showListingFallback(){
    if(details.firstChild||metadata.firstChild)return;
    const intro=listingTagline||(!listingHtml?teaser:'');
    if(intro&&!/(?:<|&lt;)\/?[a-z][\w:-]*(?:\s|\/?>|&gt;)/i.test(intro))el('p',intro,listingTagline?metadata:details).className='info-teaser';
    if(chubListing)showTags(metadata);
    if(listingHtml){
      const section=el('section','',details);section.className='info-section';
      showDescription(section,listingHtml,card.url,card.listingTruncated===true,true);
    }
  }
  const footer=el('div','',cardSurface);footer.className='row info-footer';
  const extract=el('button',source==='janitor'?'Extract':'Download',footer);extract.type='button';extract.className='primary';extract.disabled=true;
  const retry=el('button','Retry',footer);retry.type='button';retry.hidden=true;
  const access=actions.access?el('button',actions.access.label,footer):null;if(access){access.type='button';access.disabled=true;access.onclick=async()=>{access.disabled=true;try{await actions.access!.run();modal.dismiss();}catch(e){error((e as Error).message);}finally{if(!closed)access.disabled=false;}};}
  const sourceLink=el('a','Open on '+sourceName(source)+' ↗',footer);sourceLink.className='info-source-link';sourceLink.target='_blank';sourceLink.rel='noopener noreferrer';
  const updateSourceLink=wireSourceLink(sourceLink,source,card.url);
  const originalUrl=pageUrl(card.url,card.url);
  const close=el('button','Close',footer);close.type='button';close.onclick=()=>modal.dismiss();
  footer.prepend(sourceLink);
  footer.append(extract);extract.hidden=chubListing;
  let closed=false,assembling=false,canExtract=!chubListing;
  let favoriteCount:number|null=null;
  const mountFavorite=()=>['saucepan','chub','janitor'].includes(source)?createCardFavorite(favoriteSlot,favoriteNotice,sourceName(source),actions.favorite,state=>{
    favoriteCount=state.count;
    if(state.count!==null)metadata.querySelectorAll<HTMLElement>('[data-favorite-count]').forEach(el=>{el.textContent=state.count!.toLocaleString();});
  }):undefined;
  // Let Janitor load the description first. Its automatic heart check
  // should not compete with the preview and interrupt a two-tab browse.
  let favorite=source==='janitor'?undefined:mountFavorite();
  favoriteSlot.hidden=!favorite;
  let chatGreetings:LoadedGreetings|undefined,loadingGreetings=false,greetingError='';
  let automaticGreetingsAttempted=false,showVersion=0,greetingTimer:ReturnType<typeof setTimeout>|undefined;
  const greetingLifetime=new AbortController();
  let gallery:ReturnType<typeof createCardGallery>|undefined;
  let updateGreetings:(()=>void)|undefined;
  let previousFocus:HTMLElement|null=null;
  const lorebookRoot=el('div','',body);let lorebookOrigin:HTMLElement|undefined,cardScroll=0;
  const restoreCard=(focus=true)=>{
    cardSurface.hidden=false;cardSurface.inert=false;content.scrollTop=cardScroll;
    if(focus&&!body.inert)(lorebookOrigin?.isConnected?lorebookOrigin:content).focus({preventScroll:true});
    lorebookOrigin=undefined;
  };
  const lorebookPreview=createLorebookPreview(lorebookRoot,{
    source:source==='datacat'?'datacat':source==='saucepan'?'saucepan':source==='chub'?'chub':'janitor',
    load:(id,kind,signal)=>actions.loadLorebook?actions.loadLorebook(id,kind,signal):Promise.reject(Error('Attachment pages are unavailable in this preview.')),
    back:()=>restoreCard(),close:()=>modal.dismiss(),
    resolved:status=>{const label=lorebookOrigin?.querySelector('.info-lorebook-visibility');if(label&&source==='janitor')label.textContent=attachmentPageLabel(status);},
    baseUrl:(detail,listing)=>sourcePageUrl(detail,'janitor')||sourcePageUrl(listing,'janitor')||'https://janitorai.com/',
    render:(field,html,base)=>appendPageContent(field,html,base,'janitor','description'),
  });
  function openLorebook(book:PreviewAttachment,trigger:HTMLElement){
    if(closed||lorebookPreview.active||!actions.loadLorebook)return;
    imageViewer.close(false);gallery?.deactivate();cardScroll=content.scrollTop;lorebookOrigin=trigger;
    cardSurface.hidden=true;cardSurface.inert=true;lorebookPreview.open(book);
  }
  modal.onDismiss(()=>{releaseReader();closed=true;clearTimeout(greetingTimer);greetingLifetime.abort();lorebookPreview.dispose();imageViewer.dispose();favorite?.dispose();gallery?.dispose();loading.finish();responsive.clear();actions.closed();});
  const error=(message:string)=>{
    if(closed)return;
    showVersion++;clearTimeout(greetingTimer);
    imageViewer.close(false);
    if(assembling){assembling=false;gallery?.dispose();gallery=undefined;responsive.clear();metadata.replaceChildren();details.replaceChildren();}
    loading.finish();showListingFallback();
    content.prepend(status);status.hidden=false;status.textContent=message;status.className='status error';
    extract.disabled=!canExtract;if(access)access.disabled=false;retry.hidden=false;
  };
  extract.onclick=async()=>{if(!canExtract||lorebookPreview.active)return;extract.disabled=true;try{await actions.extract();if(!closed)modal.dismiss();}catch(e){error((e as Error).message);}finally{if(!closed)extract.disabled=!canExtract;}};
  retry.onclick=async()=>{
    if(closed)return;
    imageViewer.close(false);
    loading.begin();status.hidden=true;retry.hidden=true;extract.disabled=true;
    if(chubListing){canExtract=false;extract.hidden=true;}
    try{await actions.retry();}catch(e){error((e as Error).message);}
  };
  return {
    dismiss:()=>modal.dismiss(),
    setCovered(covered:boolean){if(covered){imageViewer.close(false);lorebookPreview.closeImages();}
      if(closed)return;
      if(covered)previousFocus=body.contains(document.activeElement)?document.activeElement as HTMLElement:null;
      body.inert=covered;
      if(!covered){if(lorebookPreview.active)lorebookPreview.focus();else(previousFocus?.isConnected&&!previousFocus.closest('[inert]')?previousFocus:content.inert?close:content).focus({preventScroll:true});}
    },
    error,
    show(info:any){
      if(closed)return;if(lorebookPreview.active){lorebookPreview.reset();restoreCard(false);}imageViewer.close(false);cardSurface.onkeydown=null;loading.begin();assembling=true;
      const version=++showVersion;clearTimeout(greetingTimer);
      let automaticGreetings:(()=>Promise<void>)|undefined;
      gallery?.dispose();gallery=undefined;
      responsive.clear();
      const url=pageUrl(info.url,card.url)||originalUrl||'';
      updateSourceLink(info.url);
      showCreator(info);
      if(source==='janitor'&&!favorite){favorite=mountFavorite();favoriteSlot.hidden=!favorite;}
      title.textContent=info.name||card.name||'Character';
      const avatar=pageUrl(info.avatar,url)||portrait;
      showPortrait(avatar);
      metadata.replaceChildren();details.replaceChildren();
      const tagline=(typeof info.tagline==='string'&&info.tagline.trim())||listingTagline;
      if(tagline)el('p',tagline.slice(0,1000),metadata).className='info-tagline';
      showTags(metadata,info.tags);
      const stats=(Array.isArray(info.stats)?info.stats:[]).slice(0,6).filter((s:any)=>s&&typeof s.label==='string'&&typeof s.value==='number'&&Number.isSafeInteger(s.value)&&s.value>=0);
      if(stats.length){const facts=el('dl','',metadata);facts.className='info-facts';for(const stat of stats){const fact=el('div','',facts);el('dt',stat.label.slice(0,40),fact);const value=el('dd',stat.value.toLocaleString(),fact);if(['saucepan','chub'].includes(source)&&stat.label==='Favorites'){value.dataset.favoriteCount='';if(favoriteCount!==null)value.textContent=favoriteCount.toLocaleString();}}}
      if(info.notice)el('p',info.notice,details).className='status';
      else if(chubListing&&info.definitionPublic===false)el('p','Chub did not supply a downloadable definition for this card.',details).className='status';
      const nav=el('div','',details);nav.className='info-section-tabs';nav.setAttribute('role','tablist');nav.setAttribute('aria-label','Character page sections');
      const sections:{button:HTMLButtonElement;panel:HTMLElement}[]=[];
      let galleryPanel:HTMLElement|undefined;
      let sectionSelect:HTMLSelectElement|undefined;
      const select=(index:number)=>{
        if(sectionSelect)sectionSelect.selectedIndex=index;
        sections.forEach((item,i)=>{item.panel.hidden=i!==index;item.button.tabIndex=i===index?0:-1;item.button.setAttribute('aria-selected',String(i===index));});
        if(galleryPanel===sections[index].panel)void gallery?.open();else gallery?.deactivate();
      };
      function section(label:string){
        const index=sections.length,b=el('button',label,nav);b.type='button';b.id=`card-info-${instance}-tab-${index}`;b.setAttribute('role','tab');
        const panel=el('section','',details);panel.className='info-section';panel.id=`card-info-${instance}-section-${index}`;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',b.id);b.setAttribute('aria-controls',panel.id);
        b.onclick=()=>select(index);
        sections.push({button:b,panel});return panel;
      }
      const description=section('Description');
      if(info.descriptionHtml||listingHtml)showDescription(description,info.descriptionHtml||listingHtml,url,!info.descriptionHtml&&card.listingTruncated===true,!info.descriptionHtml||info.descriptionIsListingExcerpt===true);
      else el('p','No public description was supplied.',description).className='muted';
      const greetings=Array.isArray(info.greetingItems)?info.greetingItems.slice(0,30).filter((g:any)=>g&&typeof g==='object')
        :(Array.isArray(info.greetings)?info.greetings.slice(0,30):[]).map((html:string,i:number)=>({html,title:i===0?'First greeting':`Alternate greeting ${i}`}));
      const greetingCount=Number.isSafeInteger(info.greetingCount)&&info.greetingCount>=greetings.length&&info.greetingCount<=10000?info.greetingCount:greetings.length;
      const canLoadGreetings=source==='janitor'&&!!actions.loadGreetings;
      if(greetings.length||greetingCount||canLoadGreetings){
        const label=source==='saucepan'?'Starting scenarios':'Greetings';
        const index=sections.length,panel=section(label);
        const load=canLoadGreetings?el('button','Retry loading greetings',panel):null;
        const message=load?el('p','',panel):null;
        const pager=el('div','',panel);
        const renderPager=()=>{
          const selected=Number(pager.querySelector<HTMLInputElement>('[aria-label="Greeting number"]')?.value||1)-1;
          pager.replaceChildren();
          const items=chatGreetings?.greetingItems??greetings,total=chatGreetings?.greetingCount??greetingCount;
          sections[index].button.textContent=total?label+' · '+total:label;
          if(sectionSelect)sectionSelect.options[index].textContent=sections[index].button.textContent;
          if(total>items.length)el('p',`Showing ${items.length} of ${total}. Remaining entries are not included in this preview.`,pager).className='muted';
          const anchor=el('div','',pager);anchor.className='info-greeting-anchor';anchor.setAttribute('aria-hidden','true');
          createGreetingPager(pager,items,(field,html)=>drawContent(field,html,url,'greeting'),content,anchor,cardSurface,selected);
        };
        let rendered=chatGreetings;
        const needsMore=()=>!!chatGreetings && chatGreetings.greetingItems.length<Math.min(chatGreetings.greetingCount,30);
        // A blank later scenario may be intentional. Only missing positions or
        // an unavailable opening require the chat reader; locked entries stay locked.
        const needsInitial=()=>!chatGreetings&&(greetings.length<Math.min(greetingCount,30)||
          !greetings.length||(!greetings[0].locked&&!String(greetings[0].html??'').trim()));
        renderPager();
        updateGreetings=()=>{
          if(!load||!message||closed)return;
          load.hidden=loadingGreetings||(!greetingError&&!needsMore());load.disabled=loadingGreetings;
          message.textContent=greetingError||(loadingGreetings?'Loading greetings… This can create a chat in your JanitorAI history.':
            needsMore()?'Some greetings could not be read. Retrying opens the same chat.':
            chatGreetings?'Greetings loaded from your JanitorAI chat.':needsInitial()?'Greetings load automatically after the description. This can create a chat in your JanitorAI history.':'');
          message.hidden=!message.textContent;
          message.className=greetingError?'status error':'muted';
          if(rendered!==chatGreetings){rendered=chatGreetings;renderPager();}
        };
        if(load&&message){
          load.type='button';load.className='primary';message.setAttribute('role','status');
          const loadMissing=async()=>{
            if(closed||loadingGreetings||(chatGreetings&&!needsMore()))return;
            automaticGreetingsAttempted=true;
            loadingGreetings=true;greetingError='';updateGreetings?.();
            try{
              const result=await actions.loadGreetings!(greetingLifetime.signal);
              if(closed)return;
              if(!result?.greetingItems?.length)throw Error('JanitorAI did not return any opening greetings.');
              chatGreetings=result;
            }catch(e){greetingError=(e as Error).message;}
            finally{loadingGreetings=false;if(!closed)updateGreetings?.();}
          };
          load.onclick=loadMissing;
          if(needsInitial()&&!automaticGreetingsAttempted)automaticGreetings=loadMissing;
          updateGreetings();
        }
      }
      const images=Array.isArray(info.gallery)?info.gallery.filter((image:any)=>image?.url&&(actions.includeNsfw||!image.nsfw)):[];
      const covers=source==='chub'?[...new Set<string>([...(info.galleryCovers??[]),...(card.galleryCovers??[]),avatar].filter(Boolean))]:avatar||undefined;
      const remote=info.galleryId!=null&&actions.loadGallery?(signal:AbortSignal)=>actions.loadGallery!(info.galleryId,covers,signal):undefined;
      if(remote||extraGallery(images,avatar,source==='saucepan')){
        galleryPanel=section('Gallery');
        gallery=createCardGallery(galleryPanel,details,source,images,remote,ctx.components,(items,index,trigger)=>imageViewer.openGallery(items.map(item=>({src:sourceImageUrl(item.url,source),label:item.label})),index,trigger));
      }
      if(['janitor','chub','saucepan','datacat'].includes(source)&&(Array.isArray(info.lorebooks)||Array.isArray(info.scripts)||actions.loadLorebook)){
        const attachments=section(source==='janitor'?'Lorebooks & scripts':'Lorebooks');
        if(typeof info.lorebookNotice==='string'&&info.lorebookNotice.trim())el('p',info.lorebookNotice,attachments).className='status';
        function listAttachments(kind:PreviewAttachment['kind'],items:unknown){
          const panel=el('section','',attachments),heading=kind==='script'?'Scripts':'Lorebooks',known=Array.isArray(items);
          panel.setAttribute('aria-label',heading);el('h3',heading,panel);
          const seen=new Set<string>();
          const entries:PreviewAttachment[]=known?items.filter((entry:any)=>{
            if(entry?.kind!==kind||typeof entry.id!=='string'||!entry.id.trim()||entry.id.length>200||seen.has(entry.id))return false;
            seen.add(entry.id);return true;
          }).slice(0,256):[];
          if(!entries.length)el('p',source==='datacat'?'No embedded lorebook is confirmed in the preview metadata.':known?'No '+heading.toLowerCase()+' are attached to this card.':(kind==='script'?'Script':'Lorebook')+' attachment information is unavailable.',panel).className='muted';
          else{
            const list=el('div','',panel);list.className='info-lorebooks';
            for(const entry of entries){
              const title=typeof entry.title==='string'&&entry.title.trim()?entry.title:'Untitled '+kind;
              const canOpen=entry.canOpen===true||(entry.canOpen===undefined&&entry.visibility==='public');
              const button=canOpen&&actions.loadLorebook?el('button','',list):null;
              const box=button??el('article','',list);box.dataset.kind=kind;box.className='info-lorebook-card';
              if(button){button.type='button';button.setAttribute('aria-label','Open '+kind+': '+title);}
              else box.setAttribute('aria-label',title);
              el('strong',title,box);
              if(typeof entry.description==='string'&&entry.description.trim()){
                const template=document.createElement('template');template.innerHTML=entry.description.slice(0,20000);
                template.content.querySelectorAll('script,style,iframe,object,embed').forEach(node=>node.remove());
                const description=(template.content.textContent||'').replace(/\s+/g,' ').trim();
                if(description)el('span',button&&description.length>280?description.slice(0,280)+'…':description,box).className='info-lorebook-description';
              }
              el('span',source==='saucepan'?'Attached lorebook':(source==='chub'||source==='datacat')?(entry.attachmentType==='embedded'?'Embedded lorebook':'Linked lorebook'):attachmentPageLabel(entry),box).className='info-lorebook-visibility';
              const attachment={...entry,title};
              if(button)button.onclick=()=>openLorebook(attachment,button);
            }
            if(!actions.loadLorebook)el('p',heading+' pages are unavailable in this preview.',panel).className='muted';
            if(seen.size>entries.length)el('p',`Showing ${entries.length} of ${seen.size} attached ${heading.toLowerCase()}.`,panel).className='muted';
          }
        }
        listAttachments('lorebook',info.lorebooks);
        if(source==='datacat'&&info.lorebookExportCheck===true&&actions.loadLorebook){
          const check=el('button','Check card export for lorebook',attachments);check.type='button';
          check.onclick=()=>openLorebook({id:'embedded',title:'Card lorebook',kind:'lorebook',attachmentType:'embedded',visibility:'unknown',canOpen:true},check);
        }
        if(source==='janitor')listAttachments('script',info.scripts);
      }
      if(info.definitionHtml){const field=el('div','',section('Character definition'));field.className='page-content';drawContent(field,info.definitionHtml,url,'other');}
      if(info.scenarioHtml){const field=el('div','',section('Scenario'));field.className='page-content';drawContent(field,info.scenarioHtml,url,'other');}
      sectionSelect=compactSectionPicker(nav,'Card section',sections.map(s=>s.button),select);
      select(0);status.hidden=true;content.append(status);canExtract=!(['chub','saucepan','datacat'].includes(source)&&info.definitionPublic===false);extract.disabled=!canExtract;extract.hidden=chubListing&&!canExtract;if(access)access.disabled=false;retry.hidden=true;
      assembling=false;void loading.ready(image,()=>{
        // Let the description paint first. Closing/replacing the preview before
        // this turn runs must not start a chat for a card the user has left.
        if(automaticGreetings&&!closed&&version===showVersion)greetingTimer=setTimeout(()=>{
          if(!closed&&version===showVersion)void automaticGreetings!();
        },0);
      });
    }
  };
}

