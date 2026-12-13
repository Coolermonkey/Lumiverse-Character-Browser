import {responsiveContent} from './responsive-content';
import {hasOriginalCard,mountOriginalCard} from './original-card';
import {createPreviewImageViewer} from './preview-image-viewer';
import {compactSectionPicker} from './workspace-design';
import {mountLorebookEntries} from './lorebook-entries';

export type PreviewLorebook={id:string;title:string;description?:string;url?:string;canOpen?:boolean;attachmentType?:'embedded'|'linked';codePublic?:boolean;visibility:'public'|'private'|'unknown';kind:'lorebook'};
export type PreviewAttachment=Omit<PreviewLorebook,'kind'> & {kind:'lorebook'|'script'};
type LorebookDetail={codePublic?:boolean;kind?:'script'|'lorebook';source:'janitor'|'chub'|'saucepan'|'datacat';id:string;title:string;url:string;descriptionHtml:string;rawJson?:string;rawSource?:string;entryCount?:number;notice?:string;visibility:'public'|'private'|'unknown';pageAvailable:boolean};
let sequence=0;

/** Page access and authored code visibility are independent permissions. */
export function attachmentPageLabel(value:{visibility?:string}){
 return value.visibility==='public'?'Page public':value.visibility==='private'?'Page private':'Page visibility unknown';
}
export function attachmentVisibilityLabel(value:{visibility?:string;codePublic?:boolean}){
 const page=attachmentPageLabel(value);
 const code=value.codePublic===true?'Code public':value.codePublic===false?'Code private':'Code visibility unknown';
 return page+' · '+code;
}

// Preserve authored inline layout, but remove active content before handing it
// to the existing isolated renderer and its own URL/CSS/DOMPurify checks.
function originalMarkup(doc:Document,html:string){
 const template=doc.createElement('template');template.innerHTML=html.slice(0,1000000);
 const forbidden=new Set('script style iframe frame object embed meta base link form audio video source track template'.split(' '));
 const attributes=new Set('srcdoc srcset sizes action formaction form is slot autofocus autoplay contenteditable popover popovertarget popovertargetaction ping download'.split(' '));
 for(const node of template.content.querySelectorAll('*')){
  if(node.namespaceURI!=='http://www.w3.org/1999/xhtml'||forbidden.has(node.localName)){node.remove();continue;}
  for(const attribute of Array.from(node.attributes))if(attribute.name.startsWith('on')||attributes.has(attribute.name))node.removeAttribute(attribute.name);
 }
 return template.innerHTML;
}

/** An internal reading view, not another modal or an external navigation. */
export function createLorebookPreview(root:HTMLElement,actions:{
 source?:'janitor'|'chub'|'saucepan'|'datacat';
 load:(id:string,kind:PreviewAttachment['kind'],signal?:AbortSignal)=>Promise<any>;back:()=>void;close:()=>void;
 resolved?:(status:{visibility:PreviewAttachment['visibility'];codePublic?:boolean})=>void;
 baseUrl:(detailUrl:unknown,listingUrl:unknown)=>string;
 render:(field:HTMLElement,html:string,base:string)=>Map<string,MediaQueryList>;
}){
 const doc=root.ownerDocument,instance=++sequence;
 const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',parent:HTMLElement=root)=>{const node=doc.createElement(tag);node.textContent=text;parent.append(node);return node;};
 root.className='info-lorebook-view';root.hidden=true;
 const toolbar=el('header');toolbar.className='lorebook-toolbar';
 const back=el('button','← Back to card preview',toolbar);back.type='button';back.setAttribute('aria-label','Back to card preview');
 const close=el('button','Close',toolbar);close.type='button';close.setAttribute('aria-label','Close card preview');
 const stage=el('div');stage.className='lorebook-stage';
 const reader=el('div','',stage);reader.className='info-scroll lorebook-reader';reader.tabIndex=0;reader.setAttribute('aria-label','Lorebook page content');
 const responsive=responsiveContent(),viewer=createPreviewImageViewer(stage,reader);
 let dead=false,active=false,generation=0,current:PreviewAttachment|undefined;
 function reset(){pending?.controller.abort();pending=undefined;generation++;active=false;root.hidden=true;viewer.close(false);responsive.clear();reader.replaceChildren();reader.removeAttribute('aria-busy');}
 function heading(title:string){
  const label=current?.kind==='script'?'Script':'Lorebook';
  reader.setAttribute('aria-label',label+' page content');
  const header=el('header','',reader);header.className='lorebook-heading';
  el('p',(actions.source==='datacat'?'Datacat':actions.source==='chub'?'Chub.ai':actions.source==='saucepan'?'Saucepan':'JanitorAI')+' · '+label,header).className='info-source-badge';
  const name=el('h2',title||label,header);name.tabIndex=-1;return {header,name};
 }
 function render(detail:LorebookDetail,book:PreviewAttachment,focusHeading:boolean){
  const script=book.kind==='script',label=script?'Script':'Lorebook';
  responsive.clear();reader.replaceChildren();reader.setAttribute('aria-busy','false');
  const {header,name}=heading(typeof detail.title==='string'&&detail.title.trim()?detail.title:book.title);
  const metadata=el('p','',header);metadata.className='muted lorebook-metadata';
  const codePublic=detail.codePublic===false||book.codePublic===false?false:detail.codePublic??book.codePublic;
  const visibility=attachmentVisibilityLabel({visibility:detail.visibility,codePublic});
  const count=!script&&Number.isSafeInteger(detail.entryCount)&&detail.entryCount!>=0?`${detail.entryCount} entr${detail.entryCount===1?'y':'ies'}`:'';
  if(actions.source==='chub'||actions.source==='saucepan'||actions.source==='datacat'){
   metadata.textContent=[actions.source==='saucepan'?'Attached lorebook':book.attachmentType==='embedded'?'Embedded lorebook':'Linked lorebook',count].filter(Boolean).join(' · ');
   if(typeof detail.notice==='string'&&detail.notice.trim())el('p',detail.notice,reader).className='status';
   const data=el('section','',reader);data.className='info-section lorebook-section';data.setAttribute('aria-label','Lorebook data');
   el('h3','Lorebook data',data);
   if(typeof detail.rawJson==='string'&&detail.rawJson.trim())mountLorebookEntries(data,detail.rawJson);
   else el('p','Lorebook data is unavailable from '+(actions.source==='datacat'?'Datacat.':actions.source==='saucepan'?'Saucepan.':'Chub.'),data).className='muted';
   reader.scrollTop=0;
   if(focusHeading&&!root.closest('[inert]'))name.focus({preventScroll:true});
   return;
  }
  metadata.textContent=[visibility,count].filter(Boolean).join(' · ');
  if(typeof detail.notice==='string'&&detail.notice.trim()){const notice=el('p',detail.notice,reader);notice.className='status';notice.setAttribute('role','status');}
  const nav=el('div','',reader);nav.className='info-section-tabs';nav.setAttribute('role','tablist');nav.setAttribute('aria-label',label+' sections');
  const sections:{button:HTMLButtonElement;panel:HTMLElement;scroll:number}[]=[];let selected=0,picker:HTMLSelectElement|undefined;
  let mountData:(()=>void)|undefined;
  function select(index:number){
   if(!sections[index])return;
   if(index!==selected){sections[selected].scroll=reader.scrollTop;selected=index;}
   sections.forEach((item,i)=>{item.panel.hidden=i!==index;item.button.tabIndex=i===index?0:-1;item.button.setAttribute('aria-selected',String(i===index));});
   if(picker)picker.selectedIndex=index;
   if(index===1&&mountData){mountData();mountData=undefined;}
   reader.scrollTop=sections[index].scroll;
  }
  function section(label:string){
   const index=sections.length,button=el('button',label,nav);button.type='button';button.id=`lorebook-${instance}-tab-${index}`;button.setAttribute('role','tab');
   const panel=el('section','',reader);panel.className='info-section lorebook-section';panel.id=`lorebook-${instance}-section-${index}`;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',button.id);panel.tabIndex=0;button.setAttribute('aria-controls',panel.id);
   button.onclick=()=>select(index);sections.push({button,panel,scroll:0});return panel;
  }
  const about=section('About'),raw=section(script?'Script source':'Lorebook data');
  const rawText=script?(book.visibility!=='private'&&book.codePublic!==false&&detail.visibility==='public'&&detail.codePublic===true?detail.rawSource:undefined):detail.rawJson;
  const html=typeof detail.descriptionHtml==='string'?detail.descriptionHtml:'';
  const available=detail.pageAvailable===true&&!!html.trim(),hasRaw=typeof rawText==='string'&&!!rawText.trim();
  if(available){
   const originalHtml=hasOriginalCard(html)?originalMarkup(doc,html):'';
   const original=hasOriginalCard(originalHtml);
   const field=el('div','',about);field.className='page-content';
   const base=actions.baseUrl(detail.url,book.url);
   responsive.render(field,()=>{
    const media=original&&mountOriginalCard(field,originalHtml,base,'janitor',cleanup=>responsive.track(field,cleanup))?new Map<string,MediaQueryList>():actions.render(field,html,base);
    viewer.bind(field);return media;
   });
  }else el('p','About content is unavailable for this '+book.kind+'.',about).className='muted';
  if(hasRaw&&!script){mountData=()=>mountLorebookEntries(raw,rawText!);}
  else if(hasRaw){
   el('p','JavaScript',raw).className='muted';
   const code=el('pre',rawText!,raw);code.className='lorebook-raw';code.tabIndex=0;code.setAttribute('aria-label','Script source code');
  }else el('p',codePublic===false?'The creator has kept this '+book.kind+'’s code private.':script?'Public source code is unavailable for this script.':'Raw lorebook data was not available from the source.',raw).className='muted';
  picker=compactSectionPicker(nav,label+' section',sections.map(item=>item.button),select);
  select(!available&&hasRaw?1:0);reader.scrollTop=0;
  if(focusHeading&&!root.closest('[inert]'))name.focus({preventScroll:true});
 }
 // Each selection owns its read; returning or switching cancels unused work.
 let pending:{book:PreviewAttachment;controller:AbortController;result:Promise<any>}|undefined;
 async function readAttachment(book:PreviewAttachment,version:number){
  pending?.controller.abort();
  const controller=new AbortController();
  const request={book,controller,result:Promise.resolve().then(()=>{
   controller.signal.throwIfAborted();return actions.load(book.id,book.kind,controller.signal);
  })};
  pending=request;
  try{return await request.result;}finally{if(pending===request)pending=undefined;}
 }
 function showListing(book:PreviewAttachment){
  if(typeof book.description!=='string'||!book.description.trim())return false;
  // Already visible in the parent list. Keep this literal until the richer About page arrives.
  const section=el('section','',reader);section.className='info-section lorebook-section';section.setAttribute('aria-label','About');
  el('p',book.description.slice(0,1200),section).className='lorebook-summary';
  return true;
 }
 async function load(book:PreviewAttachment){
  const version=++generation;viewer.close(false);responsive.clear();reader.replaceChildren();reader.scrollTop=0;reader.setAttribute('aria-busy','true');
  const {name}=heading(book.title),listed=showListing(book);
  const status=el('p',listed?'Loading details…':'Loading '+book.kind+'…',reader);status.className=listed?'muted':'status';status.setAttribute('role','status');
  if(!root.closest('[inert]'))name.focus({preventScroll:true});
  try{
   const detail=await readAttachment(book,version);
   if(dead||!active||version!==generation)return;
   if(!detail||detail.source!==(actions.source??'janitor')||detail.id!==book.id||(detail.kind??'lorebook')!==book.kind)throw Error('The source returned a different '+book.kind+'. Please retry.');
   const focusHeading=doc.activeElement===name||doc.activeElement===reader||doc.activeElement===doc.body;
   render(detail,book,focusHeading);
   actions.resolved?.({visibility:detail.visibility,codePublic:detail.codePublic===false||book.codePublic===false?false:detail.codePublic??book.codePublic});
  }catch(error){
   if(dead||!active||version!==generation)return;
   const focusHeading=doc.activeElement===name||doc.activeElement===reader||doc.activeElement===doc.body;
   viewer.close(false);responsive.clear();reader.replaceChildren();reader.setAttribute('aria-busy','false');
   const failedHeading=heading(book.title).name;showListing(book);
   const failure=el('p',(error as Error)?.message||'The '+book.kind+' could not be loaded.',reader);failure.className='status error';failure.setAttribute('role','status');
   const retry=el('button','Retry '+book.kind,reader);retry.type='button';retry.onclick=()=>{if(active&&current===book)void load(book);};
   if(focusHeading&&!root.closest('[inert]'))failedHeading.focus({preventScroll:true});
  }
 }
 back.onclick=()=>{if(!active)return;reset();actions.back();};
 close.onclick=()=>{if(!active)return;reset();actions.close();};
 root.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!event.defaultPrevented&&active){event.preventDefault();event.stopPropagation();reset();actions.close();}
 });
 return {
  open(book:PreviewAttachment){if(dead)return;current=book;active=true;root.hidden=false;void load(book);},
  reset,closeImages:()=>viewer.close(false),
  focus(){if(active)reader.focus({preventScroll:true});},
  get active(){return active;},
  dispose(){if(dead)return;reset();dead=true;viewer.dispose();},
 };
}
