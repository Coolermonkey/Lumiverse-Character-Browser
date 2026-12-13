import {currentReadWork, withReadPage, assertReadActive, isDeferredRead, closeReadPage} from './read-work';
import {processingPolicy} from './processing-policy';
import {createHash,randomUUID} from 'node:crypto';
import {followingText,followingSignIn,janitorFollowingUrl,janitorFollowingRows} from './following';
import {favoriteRequest} from './card-favorite';
import {infoMedia} from './card-media';
import {janitorFavorite,allowedJanitorFavoriteWrite} from './janitor-favorite';
import {join} from 'node:path';
import {existsSync,mkdirSync} from 'node:fs';
import {assertDownload,downloadResponseObserver,observeDownloadResponse} from './download-context';
import {JANITOR_EXTRACTION_PROFILE} from './extraction-profile';
import type {LoginViewHook} from './login-view';
import capture from './vendor/capture.js';
import browserRuntime from './vendor/browser.js';
import trigger from './vendor/autotrigger.js';
import profiles from './vendor/profile.js';
import personas from './vendor/personas.js';
import publicLore from './vendor/publiclore.js';
import data from './vendor/character-data.js';
import separator from './vendor/separate.js';
import waiterModule from './vendor/captureWaiter.js';
import worldInfo from './vendor/worldinfo.js';
import lorePolicy from './public-lore/policy.js';
import {collectScriptSources} from './script-collection';
import {canonicalAttachmentId} from './script-source';
import {runCaptureTurn,finishCaptureRetirement} from './capture-turn';
import {startPromptRequestMonitor} from './prompt-request-monitor';
import {janitorNetworkTarget} from './network-policy';
import {catalogRequest,catalogAvatar,parseCatalog,janitorCatalogCard,allowCatalogRequest} from './catalog';
import {catalogLorebookRequest,type LorebookCard} from './catalog-lorebooks';
import {janitorLorebookPresence} from './lorebook-presence';
import {CatalogSession,type ReadWindow} from './catalog-session';
import {janitorPageInfo,pageTags} from './page-info';
import {janitorCreatorName} from './creator-profile';
import {pageGreetingRecords,reconcilePageGreetings} from './janitor-greeting-preview';
import {readChatGreetings,type GreetingReceipts} from './janitor-chat-greetings';
import {accountStatus,profileStatus,type AccountStatus} from './accounts';
import {writeExtractionDiagnostics} from './extraction-diagnostic-store';
import {janitorAttachments,needsAttachmentViewer,lorebookIdentifier,readJanitorLorebookPreview,LOREBOOK_PREVIEW_LIMITS} from './lorebook-preview';

function pageInterrupted(error:any){
  return /NS_BINDING_ABORTED|navigation[^\n]*interrupted|execution context[^\n]*destroyed|frame[^\n]*detached|(?:target page|page)[^\n]*(?:has been |was )?closed/i.test(String(error?.message||error));
}
function cleanupDetail(error:any){
  // Keep the actual browser/status failure, without ANSI logs or API response
  // bodies (which may contain account data).
  return String(error?.message||error).replace(/\x1b\[[0-9;]*m/g,'').split('\n')[0].replace(/(HTTP \d{3})[\s\S]*/,'$1').slice(0,300);
}
// Best-effort wait for the load event, then a short first-paint pause. Fakes
// and pre-load pages simply continue.
async function p_waitForLoad(p:any,settleMs:number){
  try{await p.waitForLoadState?.('load',{timeout:10000});}catch{}
  try{await p.waitForTimeout(settleMs);}catch{}
}
export function janitorUrl(value:unknown){
  let url:URL;try{url=new URL(String(value));}catch{throw Error('Paste a JanitorAI character URL.');}
  if(url.protocol!=='https:'||!['janitorai.com','www.janitorai.com'].includes(url.hostname)||url.port||url.username||url.password)throw Error('Use a normal https://janitorai.com/characters/… URL.');
  const match=url.pathname.match(/^\/characters\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})(?:[_/].*)?$/i);
  if(!match)throw Error('That is not a JanitorAI character page.');
  return {id:match[1],url:`https://janitorai.com/characters/${match[1]}`};
}

// The capture assembles a prompt only. Never let the browser forward it to a
// configured model provider, a loopback proxy, or Janitor's generation endpoint.
export function allowCaptureRequest(url:string,method:string){
  if(!janitorNetworkTarget(url))return false;
  if(['GET','HEAD','OPTIONS'].includes(method))return true;
  const parsed=new URL(url);
  if(parsed.protocol!=='https:')return false;
  if(parsed.hostname.endsWith('.supabase.co')&&parsed.pathname.startsWith('/auth/v1/'))return true;
  if(!['janitorai.com','www.janitorai.com'].includes(parsed.hostname))return false;
  if(/\/generateAlpha\/?$/.test(parsed.pathname))return true;
  if(!parsed.pathname.startsWith('/hampter/'))return false;
  return !/(?:generate|completion|inference)/i.test(parsed.pathname);
}

// Interactive remote sign-in permits authentication, never chat/generation writes.
export function allowLoginRequest(value:string,method:string,document=false){
 let url:URL;try{url=new URL(value);}catch{return false;}
 if(url.protocol!=='https:'||url.port||url.username||url.password)return false;
 const identity=['accounts.google.com','discord.com'].includes(url.hostname);
 const asset=['www.gstatic.com','ssl.gstatic.com','accounts.gstatic.com','lh3.googleusercontent.com'].includes(url.hostname);
 if(!janitorNetworkTarget(value)&&!identity&&!asset)return false;
 if(['GET','HEAD','OPTIONS'].includes(method))return true;
 if(method!=='POST')return false;
 if(url.hostname==='accounts.google.com')return true;
 if(url.hostname==='discord.com')return /^\/api\/(?:v\d+\/)?(?:auth|oauth2)(?:\/|$)/.test(url.pathname);
 if(url.hostname==='challenges.cloudflare.com')return true;
 if(url.hostname.endsWith('.supabase.co'))return url.pathname.startsWith('/auth/v1/');
 return ['janitorai.com','www.janitorai.com'].includes(url.hostname)&&(url.pathname.startsWith('/cdn-cgi/challenge-platform/')||document&&url.pathname==='/login');
}


type DirectOutcome={id:string;title:string;state:'complete'|'partial'|'missing';visibility:'public'|'private'|'unknown';detail:string};
const object=(value:unknown):value is Record<string,any>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const entryList=(value:any):any[]|undefined=>Array.isArray(value)?value:object(value)?Object.values(value):undefined;
const readableEntry=(value:any)=>object(value)&&typeof (value.content??value.text)==='string'&&!!(value.content??value.text).trim();
function currentExportRows(value:any):any[]|undefined{
  if(typeof value==='string')try{value=JSON.parse(value);}catch{return;}
  if(Array.isArray(value))return value;
  if(!object(value))return;
  return entryList(value.entries)??entryList(value.lorebook?.entries)??(Array.isArray(value.lorebook)?value.lorebook:undefined)
    ??entryList(value.worldInfo?.entries)??entryList(value.character_book?.entries)??entryList(value.data?.character_book?.entries);
}
/** Current attachments only. No cache search, ranking, inferred entries or prompt lore. */
export const DIRECT_ATTACHMENT_LIMITS=Object.freeze({maxRequests:64,requestMs:30000,totalMs:60000,responseBytes:16*1024*1024,totalBytes:32*1024*1024});
export async function collectDirectAttachments(meta:any,page:any,m:any,progress:(message:string)=>void,now=Date.now){
  const started=now();let requested=0,received=0;
  const groups=new Map<string,any[]>();
  for(const ref of Array.isArray(meta.scripts)?meta.scripts:[]){
    if(!object(ref)||!['lorebook','advanced','script'].includes(ref.type)||ref.id==null)continue;
    const id=canonicalAttachmentId(ref.id);if(!id.trim())continue;
    groups.set(id,[...(groups.get(id)||[]),ref]);
  }
  const books:any[]=[],scripts:any[]=[],outcomes:DirectOutcome[]=[],notices:string[]=[],scriptResponses=new Map<string,{status:number;body:string}>();
  for(const [id,refs]of groups){
    assertDownload();
    let title=String(refs[0].title||(refs.some(ref=>ref.type==='lorebook')?'Lorebook':'Untitled script'));
    const scriptRef=()=>({id,title,type:refs.find(ref=>['advanced','script'].includes(ref.type))?.type||'script'});
    if(!refs.some(ref=>ref.type==='lorebook')){scripts.push(scriptRef());continue;}
    let visibility:DirectOutcome['visibility']=refs.some(ref=>ref.is_public===false||ref.is_code_public===false)?'private':'unknown';
    const missing=(detail:string)=>{outcomes.push({id,title,state:'missing',visibility,detail});notices.push(title+' was omitted. '+detail);};
    if(lorePolicy.enforceLoreVisibility&&visibility==='private'){missing('The attachment marks the book or its code private.');continue;}
    progress('Reading attached lorebooks…');
    const remaining=DIRECT_ATTACHMENT_LIMITS.totalMs-Math.max(0,now()-started);
    if(requested>=DIRECT_ATTACHMENT_LIMITS.maxRequests||remaining<=0||received>=DIRECT_ATTACHMENT_LIMITS.totalBytes){
      const reason=remaining<=0?'time':received>=DIRECT_ATTACHMENT_LIMITS.totalBytes?'size':'request';
      missing('The attachment '+reason+' limit was reached. Previously downloaded books were kept; this book was not downloaded.');continue;
    }
    let book:any;
    try{
      // About-page text is a recovery discovery input; basic extraction does not fetch it.
      requested++;
      book=await m.publicLore.fetchPublicLorebook(page,id,{title,readPageDescription:async()=>null,retainScriptResponse:true,limits:{timeoutMs:Math.max(1,Math.min(DIRECT_ATTACHMENT_LIMITS.requestMs,Math.floor(remaining))),maxBytes:Math.min(DIRECT_ATTACHMENT_LIMITS.responseBytes,DIRECT_ATTACHMENT_LIMITS.totalBytes-received),strictUtf8:true}});
    }catch(error){assertDownload();missing(cleanupDetail(error));continue;}
    if(Number.isSafeInteger(book?.downloadBytes)&&book.downloadBytes>0)received+=book.downloadBytes;
    if(book?.status===429)observeDownloadResponse(429);
    assertDownload();
    if(!object(book)||canonicalAttachmentId(book.id)!==id||(book.publicRecord?.id!=null&&canonicalAttachmentId(book.publicRecord.id)!==id)){
      missing('The download identified a different or invalid book.');continue;
    }
    const record=book.publicRecord;
    title=String(book.title||title);
    if(record?.is_public===false||record?.is_code_public===false||book.isPublic===false||book.isCodePublic===false||book.downloadState==='private')visibility='private';
    else if(visibility!=='private'&&(record?.is_public===true||book.isPublic===true||refs.some(ref=>ref.is_public===true))&&(record?.is_code_public===true||book.isCodePublic===true||refs.some(ref=>ref.is_code_public===true)))visibility='public';
    if(book.isJs===true||book.attachmentKind==='script'||['advanced','script'].includes(record?.type)){
      scripts.push(scriptRef());if(book.scriptResponse)scriptResponses.set(id,book.scriptResponse);continue;
    }
    if([401,403,429].includes(book.status)){missing(cleanupDetail(book.error||('The source returned HTTP '+book.status+'.')));continue;}
    if(lorePolicy.enforceLoreVisibility&&visibility==='private'){missing('The download did not expose public book code.');continue;}
    const rows=entryList(book.worldInfo?.entries);
    if(book.downloadState==='public'&&book.accessible&&rows&&rows.every(readableEntry)){
      if(!rows.length&&visibility!=='public'){missing('No entries were supplied; completeness could not be verified.');continue;}
      books.push({id:'public:'+id,name:title,kind:'public',visibility,worldInfo:book.worldInfo});
      outcomes.push({id,title,state:'complete',visibility,detail:'Normal structured download.'});continue;
    }
    if(lorePolicy.enforceLoreVisibility&&visibility!=='public'){missing('Public access to both the book and its code could not be confirmed.');continue;}
    // The current metadata can itself carry the attached book's structured
    // export. Prefer a complete current export, otherwise the most intact one;
    // never combine editions, inspect prior captures, or infer entry content.
    let current:any[]=[],complete=false;
    for(const source of [record,...refs].filter(object)){
      if(['advanced','script'].includes(source.type))continue;
      if(lorePolicy.enforceLoreVisibility&&source!==record&&!(source.is_public===true&&source.is_code_public===true))continue;
      const raw=currentExportRows(source.script);if(!raw)continue;
      const intact=raw.filter(readableEntry);
      if(intact.length===raw.length){current=intact;complete=true;break;}
      if(intact.length>current.length)current=intact;
    }
    if(complete||current.length){
      if(!current.length&&visibility!=='public'){missing('No entries were supplied; completeness could not be verified.');continue;}
      const converted=worldInfo.buildWorldInfo(current),saved=Object.values<any>(converted.entries||{});
      if(saved.length||complete&&!current.length){
        const partial=!complete||saved.length!==current.length;
        books.push({id:'public:'+id,name:title,kind:partial?'public-partial':'public',visibility,worldInfo:converted,recovery:{source:'current',partial}});
        const detail=partial?'Some current entries were unreadable. Only intact downloaded entries were retained.':'Read the current structured export.';
        outcomes.push({id,title,state:partial?'partial':'complete',visibility,detail});notices.push(title+'. '+detail);continue;
      }
    }
    missing(cleanupDetail(book.error||'The source did not supply readable structured entries. No prompt recovery was attempted.'));
  }
  return {books,scripts,outcomes,notices,scriptResponses};
}

export class NativeExtractor {
  private readonly catalogSession = new CatalogSession<any>();
  private readPages = new Map<string, any>();
  private readyPages = new Map<any, {url: string; checkedAt: number}>();
  private readingPages = new Set<any>();
  private browseUses = 0;
  private pageRetirement:Promise<void>=Promise.resolve();
  private spareIdle: ReturnType<typeof setTimeout> | undefined;
  private browseBrowser:any=null;
  private browseIdle:ReturnType<typeof setTimeout>|undefined;
  private browseClosing:Promise<void>=Promise.resolve();
  constructor(private readonly directory:string,private readonly modules:any={capture,trigger,profiles,personas,publicLore,data,separator,waiterModule},private readonly browseIdleMs:number=processingPolicy.browserIdleMs,private readonly onAccount?:(status:AccountStatus)=>void,private readonly readAvatar?:(url:string)=>Promise<string>,private confirmedSession=false,private readonly engineVersion='unknown'){}
  private trimReadPages(){
    if(this.spareIdle!==undefined)return;
    const page=this.readPages.get('info'); if(!page||this.readingPages.has(page))return;
    const close=()=>{this.spareIdle=undefined;if(this.readPages.get('info')!==page||this.readingPages.has(page))return;this.readPages.delete('info');this.readyPages.delete(page);this.pageRetirement=this.pageRetirement.then(()=>closeReadPage(page)).catch(()=>{});};
    this.spareIdle=setTimeout(close,processingPolicy.spareTabIdleMs);
    this.spareIdle.unref?.();
  }
  private armBrowseIdle(){
    clearTimeout(this.browseIdle); if(!this.browseBrowser||this.browseUses)return;
    this.browseIdle=setTimeout(()=>{if(!this.browseUses)void this.closeBrowse().catch(()=>{});},Math.min(this.browseIdleMs,processingPolicy.browserIdleMs));this.browseIdle.unref?.();
  }
  private async probeProfile(page:any){
    let status:AccountStatus;
    try{const response=await this.modules.trigger.authedFetch(page,'https://janitorai.com/hampter/profiles/mine');let body;try{body=JSON.parse(response.body);}catch{}status=profileStatus('janitor',response.status,body,this.confirmedSession);}
    catch{status=accountStatus('janitor','error');}
    return status;
  }
  private reportAccount(status:AccountStatus){
    if(status.state==='signed_in')this.confirmedSession=true;
    if(this.confirmedSession)status.confirmedSession=true;
    this.onAccount?.(status);return status;
  }
  private async profile(page:any){
    return this.reportAccount(await this.probeProfile(page));
  }
  async account():Promise<AccountStatus>{
    try{return await this.readPage(catalogRequest().url,()=>{},page=>this.profile(page),false);}
    catch{return this.reportAccount(accountStatus('janitor','error'));}
  }
  private makeBrowser(onCapture:(value:any)=>void,allowRequest?:(url:string,method:string,resourceType?:string)=>boolean,skipInitialNavigation=false){
    mkdirSync(this.directory,{recursive:true});
    return new this.modules.capture.BrowserManager({userDataDir:browserRuntime.profileDirectory(this.directory),onCapture,allowRequest,skipInitialNavigation});
  }
  async closeBrowse(){
    clearTimeout(this.browseIdle);clearTimeout(this.spareIdle);this.spareIdle=undefined;this.browseIdle=undefined;this.readPages.clear();this.readyPages.clear();
    const browser=this.browseBrowser;this.browseBrowser=null;
    if(browser)this.browseClosing=this.browseClosing.then(async()=>{
      // A shutdown can arrive while the browser is launching. Wait for that owned
      // launch before closing it, and serialize the next launch with this close.
      try{await browser.starting;}catch{}
      await this.pageRetirement;await browser.dispose();
    });
    return this.browseClosing;
  }
  async login(remote?:LoginViewHook){
    await this.closeBrowse();
    const browser=this.makeBrowser(()=>{},undefined,!!remote);
    return browser.withBrowser(async(ctx:any)=>{
      if(remote)await ctx.route('**/*',(route:any)=>{const r=route.request();return allowLoginRequest(r.url(),r.method(),r.isNavigationRequest()&&r.resourceType()==='document')?route.continue():route.abort();});
      if(remote)await remote.attach(ctx);
      const result=await this.modules.capture.openLogin(ctx);
      if(!result.loggedIn)throw Error('JanitorAI sign-in was not completed.');
      remote?.confirming?.();
      // Verification remains visible and human-controlled; never solve a CAPTCHA.
      let page=ctx.pages()[0]||await ctx.newPage();
      // Firefox can cancel this GET when the sign-in redirect finishes.
      // Reuse the authenticated context and never restart the login flow.
      const catalogUrl=catalogRequest().url;
      for(let attempt=0;attempt<2;attempt++){
        remote?.assertActive?.();
        try{
          const response=await page.goto(catalogUrl,{waitUntil:'domcontentloaded'});
          if(response?.status?.()===429)throw Error('JanitorAI is limiting requests. Wait a little before trying again.');
          break;
        }catch(error){
          remote?.assertActive?.();
          if(!String((error as Error)?.message).includes('NS_BINDING_ABORTED'))throw error;
          if(attempt)throw Error('JanitorAI interrupted the sign-in check twice. Check your account status on Browse before signing in again.');
          page=await ctx.newPage();
        }
      }
      const deadline=Date.now()+180000;
      let checks=0;
      while(Date.now()<deadline){
        let readable=false;
        try{parseCatalog(await page.content(),1);readable=true;}catch{}
        if(readable){
          const status=await this.probeProfile(page);
          remote?.assertActive?.();
          if(status.state!=='signed_in')throw Error('JanitorAI login could not be confirmed. Check your account using the JanitorAI account status on Browse.');
          return this.reportAccount(status);
        }
        // If the catalog still needs attention, release the transition so
        // a human can complete verification even on a non-iframe prompt.
        if(++checks===3)remote?.confirming?.(false);
        await page.waitForTimeout(1500);
      }
      throw Error('Catalog access is still blocked. Complete the CAPTCHA in the sign-in window and try again.');
    },{mode:remote&&!remote.desktop?'remote-login':'visible'});
  }
  async browse(input:any,progress:(message:string)=>void){
    const request=catalogRequest(input);
    return this.readPage(request.url,progress,async(page:any)=>{
      let result;
      if(request.link){
        const meta=await this.modules.trigger.fetchCharacter(page,request.link.id);
        if(typeof meta?.id!=='string'||meta.id.toLowerCase()!==request.link.id||!meta.name||meta.is_deleted||meta.is_force_remove)throw Error('JanitorAI did not return this character. It may be private or no longer available.');
        result={cards:[janitorCatalogCard({...meta,id:request.link.id})],page:1,total:1,hasMore:false};
       }else if(request.feed==='following'){
        const status=await this.probeProfile(page);
        if(status.state!=='signed_in'){this.reportAccount(status);throw Error(followingSignIn('JanitorAI'));}
        const response=await this.modules.trigger.authedFetch(page,janitorFollowingUrl(request.page,request.nsfw),{method:'GET',headers:{accept:'application/json'}},{timeoutMs:15000,maxBytes:8*1024*1024,strictUtf8:true});
        if(response.status===401)throw Error(followingSignIn('JanitorAI'));
        if(response.status!==200)throw Error('JanitorAI Following could not be loaded ('+response.status+'). Retry shortly.');
        let data;try{data=JSON.parse(response.body);}catch{throw Error('JanitorAI did not return its Following feed.');}
        const {rows,hasMore}=janitorFollowingRows(data,request.page);
        const cards=rows.filter((c:any)=>c&&/^[a-f0-9-]{36}$/i.test(c.id)&&!c.is_deleted&&!c.is_force_remove).map(janitorCatalogCard);
        result={cards:followingText(cards,request.search),page:request.page,hasMore};
      }else result=parseCatalog(await page.content(),request.page);
      return {...result,search:request.search,feed:request.feed,period:request.period,nsfw:request.nsfw,tags:request.tags};
    },true,false,'browse');
  }
  async mediaBadge(input:string):Promise<number|null>{
    const {id}=favoriteRequest('janitor',input);
    // Optional badges reuse the browsing session; never start a browser solely
    // to decorate a tile or enter a chat to reveal unavailable content.
    if(!this.browseBrowser)return null;
    return this.readPage(catalogRequest().url,()=>{},async(page:any)=>{
      const meta=await this.modules.trigger.fetchCharacter(page,id,{timeoutMs:3500,maxBytes:2*1024*1024});
      if(typeof meta?.id!=='string'||meta.id.toLowerCase()!==id.toLowerCase())throw Error('Unconfirmed card metadata');
      return infoMedia(janitorPageInfo(meta,'https://janitorai.com/characters/'+id,this.modules.data.collectGreetings(meta,'')));
    },true,true,'browse');
  }
  async lorebooks(input:string[]){
    const {ids}=catalogLorebookRequest({source:'janitor',ids:input});
    return this.readPage(catalogRequest().url,()=>{},async(page:any)=>{
      const cards:LorebookCard[]=[];
      for(const id of ids){
        assertReadActive();
        try{
          const meta=await this.modules.trigger.fetchCharacter(page,id,{timeoutMs:12000,maxBytes:2*1024*1024});
          cards.push({id,hasLorebook:janitorLorebookPresence(meta)});
        }catch{assertReadActive();cards.push({id,hasLorebook:null});}
      }
      return cards;
    },true,true,'browse');
  }
  async chatGreetings(input:string,requestId:string,receipts:GreetingReceipts){
    const source=janitorUrl(input);
    assertReadActive();
    await this.closeBrowse();
    assertReadActive();
    const ctx=await browserRuntime.launchJanitorBrowser(browserRuntime.profileDirectory(this.directory),'background');
    const signal=currentReadWork().signal;
    let closing:Promise<void>|undefined;
    const close=()=>closing??=Promise.resolve(ctx.close());
    const abort=()=>{void close().catch(()=>{});};
    signal?.addEventListener('abort',abort,{once:true});
    try{
      assertReadActive();
      await browserRuntime.verifyInterception(ctx);
      assertReadActive();
      const result=await readChatGreetings(ctx,{...source,id:source.id.toLowerCase()},requestId,receipts,this.modules);
      assertReadActive();return result;
    }finally{signal?.removeEventListener('abort',abort);await close();}
  }
  private async attachmentViewer(page:any,meta:any,id?:string):Promise<string|undefined>{
    if(!needsAttachmentViewer(meta,id))return;
    try{
      const r=await this.modules.trigger.authedFetch(page,'https://janitorai.com/hampter/profiles/mine',{method:'GET',headers:{accept:'application/json'}},{timeoutMs:3500,maxBytes:256*1024,strictUtf8:true});
      if(r.status!==200)return;
      const profile=JSON.parse(r.body);
      if(!profile||profile.error||profile.success===false)return;
      const ids=new Set([profile.id,profile.profile?.id,profile.user?.id].filter(x=>typeof x==='string').map(x=>x.toLowerCase()));
      if(ids.size===1)return [...ids][0] as string;
    }catch{/* Unconfirmed ownership leaves non-public attachments in the list only. */}
  }
  async favorite(value:unknown,desired?:unknown,beforeWrite?:()=>void){
    const {id,liked}=favoriteRequest('janitor',value,desired);
    let writeAttempted=false;
    return this.readPage('https://janitorai.com/characters/'+id,()=>{},async(page:any)=>{
      // CatalogSession can recover a read if an extraction closes its browser.
      // A write may already have arrived: never resend it during that recovery.
      if(writeAttempted)throw Error('The like request was interrupted. Check the heart again before changing it.');
      const request=(url:string,init:any,bounds:any)=>this.modules.trigger.authedFetch(page,url,init,bounds);
      const pattern='https://janitorai.com/hampter/favorites/'+(liked?'favorite':'unfavorite');
      let writeAllowed=false;
      const route=async(route:any)=>{
        const req=route.request();
        if(writeAllowed&&allowedJanitorFavoriteWrite(req.url(),req.method(),req.postData(),id,liked!)){
          writeAllowed=false;return route.continue();
        }
        return route.abort('blockedbyclient');
      };
      if(liked!==undefined)await page.route(pattern,route);
      try{return await janitorFavorite(request,id,liked,()=>{beforeWrite?.();writeAttempted=true;writeAllowed=true;});}
      finally{if(liked!==undefined)await page.unroute(pattern,route).catch(()=>{});}
    },true,true);
  }
  async info(input:string,progress:(message:string)=>void){
    const source=janitorUrl(input);
    return this.readPage(source.url,progress,async(page:any)=>{
      const meta=await this.modules.trigger.fetchCharacter(page,source.id);
      let greetings:string[]=this.modules.data.collectGreetings(meta,'');
      if (!greetings[0]?.trim() && typeof page.evaluate === 'function') {
        const records=await page.evaluate(pageGreetingRecords,source.id).catch(()=>[]);
        for (const record of records) {
          greetings=reconcilePageGreetings(greetings,this.modules.data.collectGreetings(record,''));
          if (greetings[0]?.trim()) break;
        }
      }
      return janitorPageInfo(meta,source.url,greetings,await this.attachmentViewer(page,meta));
    });
  }
  async lorebookPage(input:string,bookId:string,progress:(message:string)=>void,kind:'lorebook'|'script'='lorebook'){
    const source=janitorUrl(input),id=lorebookIdentifier(bookId);
    return this.readPage(source.url,progress,async(page:any)=>{
      const meta=await this.modules.trigger.fetchCharacter(page,source.id,{timeoutMs:12000,maxBytes:LOREBOOK_PREVIEW_LIMITS.responseBytes});
      if(!meta||typeof meta.name!=='string'||!meta.name.trim()||typeof meta.id!=='string'||meta.id.toLowerCase()!==source.id.toLowerCase())
        throw Error('JanitorAI did not confirm the requested character. Reopen its preview and try again.');
      const lists=janitorAttachments(meta,await this.attachmentViewer(page,meta,id));
      const attachment=(kind==='script'?lists.scripts:lists.lorebooks).find(item=>item.id===id);
      if(!attachment)throw Error('This '+kind+' is not attached to the requested character. Reopen its preview to refresh the list.');
      if(!attachment.canOpen)throw Error('This '+kind+' has no page available to this account. Reopen its card preview to refresh the list.');
      if(typeof this.modules.trigger.authedFetch!=='function')throw Error('The '+kind+' preview reader is unavailable.');
      progress('Reading the attached '+kind+' page…');
      return readJanitorLorebookPreview(attachment,(url,init,limits)=>this.modules.trigger.authedFetch(page,url,init,limits));
    });
  }
  private async readPage(url:string,progress:(message:string)=>void,read:(page:any)=>Promise<any>,checkLogin=true,reuseLoadedCatalog=false,lane='info'){
    return this.catalogSession.read(
      slot => this.readCatalogPage(url, progress, read, checkLogin,reuseLoadedCatalog,slot),
      async context => {
        progress('Loading the JanitorAI page…');
        const page = await context.newPage();
        try { return await withReadPage(page,async()=>{
          await page.route('**/*', (route:any) => {
            const request = route.request();
            return allowCatalogRequest(request.url(), request.method(), request.resourceType())
              ? route.fallback() : route.abort('blockedbyclient');
          });
          const response = await page.goto(url, {waitUntil:'domcontentloaded', timeout:20000});
          if (response?.status() === 429) throw Error('JanitorAI is limiting requests. Try again shortly.');
          if (checkLogin) await this.modules.capture.requireLogin({pages: () => [page]});
          return await read(page);
        }); } finally {
          await page.close().catch(() => {});
        }
      },currentReadWork().priority==='background'?'browse':lane==='info'&&currentReadWork().priority==='interactive'?null:lane,
    );
  }
  private catalogPageUrl(page:any){
    try{
      if(typeof page.isClosed!=='function'||page.isClosed())return '';
      const url=new URL(page.url());
      if(url.protocol!=='https:'||url.username||url.password||url.port||!['janitorai.com','www.janitorai.com'].includes(url.hostname))return '';
      // Do not reuse sign-in, challenge, chat or arbitrary same-origin pages.
      if(!['/','/search'].includes(url.pathname)&&!/^\/characters\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}(?:[_/].*)?$/i.test(url.pathname))return '';
      return url.href;
    }catch{return '';}
  }
  private async readCatalogPage(url:string,progress:(message:string)=>void,read:(page:any)=>Promise<any>,checkLogin:boolean,reuseLoadedCatalog=false,lane='info'){
    clearTimeout(this.browseIdle);await this.browseClosing;await this.pageRetirement;assertReadActive();
    const browser=this.browseBrowser??(this.browseBrowser=this.makeBrowser(()=>{},allowCatalogRequest,true));
    this.browseUses++;
    let owned:any;
    try{return await browser.withBrowser(async(ctx:any)=>{
      assertReadActive();progress('Loading the JanitorAI page…');
      // Only a reader actually using the spare page renews its lifetime.
      if(lane==='info'){clearTimeout(this.spareIdle);this.spareIdle=undefined;}
      let page=this.readPages.get(lane),response;
      if(!page||page.isClosed?.()){
        page=ctx.pages().find((candidate:any)=>!candidate.isClosed?.()&&![...this.readPages.values()].includes(candidate))||await ctx.newPage();
        this.readPages.set(lane,page);
      }
      owned=page;this.readingPages.add(page);
      return withReadPage(page,async()=>{
        const state=this.readyPages.get(page),trustedUrl=this.catalogPageUrl(page);
        const reuse=reuseLoadedCatalog&&checkLogin&&!!state&&!!trustedUrl&&trustedUrl===state.url
          &&await page.evaluate((expected:string)=>location.href===expected&&document.readyState!=='loading',trustedUrl).catch(()=>false);
        if(!reuse){
          this.readyPages.delete(page);
          try{response=await page.goto(url,{waitUntil:'domcontentloaded'});}
          catch(error){
            assertReadActive();
            if(!String((error as Error).message).includes('NS_BINDING_ABORTED'))throw error;
            // Retry this read navigation once; never touch the other page's work.
            const previous=page;page=await ctx.newPage();this.readPages.set(lane,page);
            this.readingPages.delete(previous);this.readingPages.add(page);owned=page;
            await previous.close().catch(()=>{});
            return withReadPage(page,async()=>{
              const response=await page.goto(url,{waitUntil:'domcontentloaded'});
              if(response?.status()===429)throw Error('JanitorAI is limiting requests. Wait a little before loading more cards.');
              if(checkLogin)await this.modules.capture.requireLogin({pages:()=>[page]});
              if(checkLogin)this.readyPages.set(page,{url:this.catalogPageUrl(page),checkedAt:Date.now()});
              return read(page);
            });
          }
        }
        if(response?.status()===429)throw Error('JanitorAI is limiting requests. Wait a little before loading more cards.');
        if(checkLogin&&(!state||Date.now()-state.checkedAt>=60000)){
          try{await this.modules.capture.requireLogin({pages:()=>[page]});}
          catch{assertReadActive();if(this.onAccount)await this.profile(page);throw Error('Open Character Browser settings to log in to JanitorAI or verify access on your Lumiverse PC, then retry browsing.');}
        }
        if(checkLogin)this.readyPages.set(page,{url:this.catalogPageUrl(page),checkedAt:state?.checkedAt&&Date.now()-state.checkedAt<60000?state.checkedAt:Date.now()});
        return read(page);
      });
    },{mode:'background',keepOpen:true,parallelRead:true});}
    catch(error){
      if(owned){this.readyPages.delete(owned);for(const [role,page]of this.readPages)if(page===owned)this.readPages.delete(role);await owned.close?.().catch(()=>{});}
      // An intentional page cancellation keeps the browser warm for the clicked card.
      // Only an otherwise idle context may be discarded on an unexpected failure.
      if(this.browseUses===1&&!isDeferredRead(error)&&!currentReadWork().signal?.aborted)await this.closeBrowse();throw error;
    }finally{
      this.readingPages.delete(owned);this.browseUses--;
      if(this.browseBrowser===browser){this.trimReadPages();this.armBrowseIdle();}
    }
  }

  /** Advanced recovery is rejected before any browser or account action. */
  async extract(input:string,progress:(message:string)=>void,recoverLore=false,mode:string='standard'){
    if(recoverLore!==false||mode!=='standard')throw Error('Advanced lore recovery and recovery tests are not available in the basic Janitor extractor.');
    return this.catalogSession.extract(window=>this.runExtraction(input,progress,window));
  }
  private async runExtraction(input:string,progress:(message:string)=>void,window:ReadWindow<any>){
    await this.closeBrowse();
    const source=janitorUrl(input),m=this.modules,runId=randomUUID(),startedAt=Date.now();
    let definitionPublic:boolean|null=null,promptCaptureAttempted=false,captured=false,cleanupEvidence:any,downloads:any[]=[];
    const warnings=new Set<string>(),waiters=new Set<any>();
    const submissionAttempts:{phase:'definition';characters:number;sha256:string;responseCaptured:boolean;sendCompleted:boolean;startedAt:number;finishedAt?:number;failure?:string;request?:any}[]=[];
    const report=(outcome:'completed'|'failed')=>({
      schemaVersion:1,analysisVersion:'basic-extraction-v1',runId,sourceUrl:source.url,engineVersion:this.engineVersion,
      extractionProfile:{...JANITOR_EXTRACTION_PROFILE},startedAt,finishedAt:Date.now(),outcome,
      definitionPublic,promptCaptureAttempted,definitionCapture:{attempted:promptCaptureAttempted,captured},
      recoveryRequested:false,downloads,submissionAttempts,...(cleanupEvidence?{cleanup:cleanupEvidence}:{}),diagnosticWarnings:[...warnings],
    });
    let browser:any;
    const basicExtract = async(ctx:any) => {
      progress('Checking your JanitorAI sign-in…');
      // Boot evidence for capture failures: JS exceptions, console errors,
      // failed/blocked subresource requests and chat-document responses. Kept
      // small; only surfaced when extraction fails.
      const diagnostics={pageErrors:[] as string[],console:[] as string[],failed:[] as string[],responses:[] as string[]};
      const attach=(p:any)=>{
        try{
          p.on?.('pageerror',(e:any)=>{diagnostics.pageErrors.push(String(e?.message||e).slice(0,200));if(diagnostics.pageErrors.length>30)diagnostics.pageErrors.shift();});
          p.on?.('console',(msg:any)=>{try{const kind=msg?.type();if(kind==='error'||kind==='warning')diagnostics.console.push(kind+': '+String(msg.text()).slice(0,160));}catch{}if(diagnostics.console.length>20)diagnostics.console.shift();});
          p.on?.('requestfailed',(r:any)=>{try{diagnostics.failed.push(String(r.url()).slice(0,140)+' — '+String(r.failure()?.errorText||'unknown'));}catch{}if(diagnostics.failed.length>40)diagnostics.failed.shift();});
          p.on?.('response',downloadResponseObserver());
          p.on?.('response',(r:any)=>{try{const u=String(r.url());if(/janitorai\.com\/chats\//.test(u))diagnostics.responses.push(r.status()+' '+u.slice(0,120));}catch{}if(diagnostics.responses.length>10)diagnostics.responses.shift();});
        }catch{}
      };
      for(const existing of ctx.pages())attach(existing);
      // Borrowed preview pages must not contribute errors to this extraction.
      let page=ctx.pages()[0]||await ctx.newPage();
      const recoveryPath=join(this.directory,'profile-recovery.json');
      const freshPage=async()=>{
        const previous=page;page=await ctx.newPage();attach(page);
        // Settings recovery is tied to the Page object, so rebind on replacement.
        m.profiles.setRecoveryPath(page,recoveryPath);
        await previous.close().catch(()=>{});
      };
      const navigate=async(url:string)=>{
        try{const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:20000});if(response?.status){observeDownloadResponse(response.status(),await response.allHeaders?.());assertDownload();}}
        catch(error){
          if(!pageInterrupted(error))throw error;
          await freshPage();
          // Retry only this navigation, never persona/chat creation or sending.
          const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:20000});if(response?.status){observeDownloadResponse(response.status(),await response.allHeaders?.());assertDownload();}
        }
      };
      // Loading the requested card establishes the same origin/session as the
      // homepage. Avoid downloading and rendering both pages for every extract.
      await navigate(source.url);
      try{await m.capture.requireLogin(ctx);}catch{if(this.onAccount)await this.profile(page);throw Error('Log in to JanitorAI in Character Browser settings, then click Extract again. Use the in-app sign-in panel from your phone or PC.');}
      window.publish(ctx);
      progress('Reading character data and lorebooks…');
      // Metadata failure must not produce a partial save.
      const meta=await m.trigger.fetchCharacter(page,source.id);
      assertDownload();
      if(!meta||typeof meta.name!=='string'||!meta.name.trim())throw Error('JanitorAI returned incomplete character metadata. Try again after signing in.');
      if(meta.id!=null&&String(meta.id).toLowerCase()!==source.id.toLowerCase())throw Error('JanitorAI returned a different character. Reopen the card and retry.');

      definitionPublic=m.data.isCardPublic(meta);
      if(!definitionPublic&&!JANITOR_EXTRACTION_PROFILE.allowHiddenDefinition)throw Error('This Janitor extraction profile requires an exposed character definition.');
      const lore=await collectDirectAttachments(meta,page,m,progress);assertDownload();
      downloads=lore.outcomes.map(row=>({bookId:row.id,state:row.state,visibility:row.visibility,origin:'current',entries:Object.keys(lore.books.find(book=>book.id==='public:'+row.id)?.worldInfo.entries||{}).length}));
      const scripts=await collectScriptSources(lore.scripts,m.trigger.authedFetch?((url,init,limits)=>m.trigger.authedFetch(page,url,init,limits)):undefined,progress,Date.now,lore.scriptResponses);lore.scriptResponses.clear();assertDownload();
      const sourceAvatar=meta.avatar||meta.profile_image||await m.capture.getAvatarUrl(page)||'';
      const avatarUrl=catalogAvatar(sourceAvatar,1200);
      const notices:string[]=[...lore.notices];
      let avatar='',avatarError='';
      if(avatarUrl)try{avatar=this.readAvatar?await this.readAvatar(avatarUrl):await m.capture.downloadAvatar(page,avatarUrl);}
      catch(error){avatarError=cleanupDetail(error);}
      if(sourceAvatar&&!avatar)notices.push('The avatar could not be retrieved from JanitorAI. This card will save without an avatar.'+(avatarError?' '+avatarError:''));
      if(existsSync(recoveryPath))notices.push('A previous version left a JanitorAI settings recovery record. Review your settings on the original JanitorAI account.');

      assertDownload();
      let character:any=definitionPublic?m.data.buildPublicCharacter(meta,avatar):null;
      if(!definitionPublic){
        assertDownload();promptCaptureAttempted=true;
        progress('Capturing the hidden definition in a temporary chat…');
        m.profiles.setRecoveryPath(page,recoveryPath);
        cleanupEvidence={status:'setup',failures:[]};
        let snapshot:any;
        try{snapshot=await m.profiles.enterExtractionMode(page);}
        catch(error){cleanupEvidence={status:'setup-failed',failures:[],restorationHandledByAdapter:true};throw error;}
        let ownedPersona:any=null,ownedChat:string|null=null;
        const cleanup:string[]=[];
        let extractionError:any=null;
        let cleanupPageReady=true;
        const prepareCleanupPage=async(signal:AbortSignal)=>{
          const replacement=await ctx.newPage();
          if(signal.aborted){void replacement.close({runBeforeUnload:false}).catch(()=>{});return;}
          m.profiles.setRecoveryPath(replacement,recoveryPath);page=replacement;cleanupPageReady=true;
        };
        try{
          assertDownload();
          const configured=await m.profiles.getApiSettings(page);
          if(configured?.settings?.selected_proxy_config_id!==snapshot.dummyServerId||configured?.settings?.source!=='proxy'||configured?.settings?.generation_settings?.context_length!==0)throw Error('JanitorAI did not confirm the no-provider capture settings. Extraction stopped and your settings will be restored.');
          // Create an owned temporary persona; never delete an existing user persona.
          assertDownload();
          ownedPersona=await m.personas.createPersona(page,'{{user}}');
          if(!ownedPersona?.id||ownedPersona.name!=='{{user}}')throw Error('Could not confirm a temporary {{user}} persona; capture stopped to preserve placeholders.');
          assertDownload();ownedChat=await m.trigger.createChat(page,source.id,ownedPersona.id);
          const captureChat=await m.trigger.getCaptureChat(page,ownedChat,ownedPersona.id);
          browser.setPersonaOverride(ownedPersona,captureChat);
          // This full navigation loads the new API settings. Reloading again
          // can collide with Janitor's hydration/redirects in Firefox.
          await navigate(`https://janitorai.com/chats/${ownedChat}`);
          // The chat document can arrive as a blank shell (boot crash or an
          // empty serve). Wait out first paint, then re-request the document
          // once in a fresh tab — the session is untouched either way.
          const shellState=async(p:any)=>{
            try{return await p.evaluate(()=>({title:document.title,body:(document.body?document.body.innerText:'').trim(),editors:document.querySelectorAll('textarea,[contenteditable="true"],[contenteditable="plaintext-only"],[role="textbox"]').length}));}
            catch{return {title:'',body:'',editors:0};}
          };
          const isBlank=(s:any)=>!s.title&&!s.body&&!s.editors;
          await p_waitForLoad(page,3000);
          if(isBlank(await shellState(page))){
            const retry=await ctx.newPage().catch(() => null);
            if(retry){
              let loaded=false;try{await retry.goto(`https://janitorai.com/chats/${ownedChat}`,{waitUntil:'domcontentloaded',timeout:20000});loaded=true;}catch{}
              await p_waitForLoad(retry,3000);
              if(loaded&&!isBlank(await shellState(retry))){
                const previous=page;page=retry;
                // Settings recovery is tied to the Page object, so rebind on swap.
                m.profiles.setRecoveryPath(page,recoveryPath);
                await previous.close().catch(()=>{});
              }else await retry.close().catch(()=>{});
            }
          }

          assertDownload();
          const text='.',timeout=60000,attempt:typeof submissionAttempts[number]={phase:'definition',characters:1,sha256:createHash('sha256').update(text).digest('hex'),responseCaptured:false,sendCompleted:false,startedAt:Date.now()};
          submissionAttempts.push(attempt);
          const waiter=m.waiterModule.createCaptureWaiter(waiters,timeout),sendPage=page,monitor=startPromptRequestMonitor(sendPage);
          let turnFinished=false,probe:any;
          try{
            probe=await runCaptureTurn({
              timeoutMs:timeout,assertActive:assertDownload,
              send:async()=>{await m.trigger.sendMessage(sendPage,text,{});if(!turnFinished)attempt.sendCompleted=true;},
              capture:waiter.promise.then((record:any)=>{if(!turnFinished)attempt.responseCaptured=true;return record;}),
              cancelCapture:(error:unknown)=>{turnFinished=true;waiter.cancel(error);},
              // Keep a replacement tab alive before retiring the sender so
              // Camoufox cannot close its final tab before account restoration.
              stopSend:async(signal)=>{
                cleanupPageReady=false;
                try{await prepareCleanupPage(signal);}
                finally{await sendPage.close({runBeforeUnload:false});}
              },
            });
          }catch(error){
            attempt.failure=/timed out|timeout/i.test(String((error as any)?.message||error))?'timeout':/cancel/i.test(String((error as any)?.message||error))?'canceled':'send-or-capture-failed';
            waiter.cancel(error);throw error;
          }finally{turnFinished=true;monitor.dispose();attempt.request=monitor.snapshot();attempt.finishedAt=Date.now();}
          assertDownload();
          const card=m.separator.extractCard(probe.payload);
          if(!card)throw Error('JanitorAI did not expose a complete character definition in this capture. Nothing was saved to Characters.');
          const publicContents=lore.books.flatMap(book=>Object.values<any>(book.worldInfo.entries).map(row=>row.content).filter(value=>typeof value==='string'&&value.trim()));
          const built=m.data.assembleResult(probe,card,m.data.buildContextParts(meta),meta,avatar,publicContents);
          character=built.character;
          notices.push(...(m.separator.separate(probe.payload,'',publicContents).warnings||[]));
          // Incidental prompt lore is ignored. Only original structured
          // attachment downloads become books in this extractor.
          captured=true;
        }catch(error){extractionError=error;}
        finally{
          progress('Restoring JanitorAI settings and removing the temporary chat…');
          cleanupEvidence={status:'running',failures:[]};
          for(const waiter of [...waiters])waiter.cancel();browser.setPersonaOverride(null);
          // A timed-out replacement must never later overwrite the page used
          // for restoration. Retry once with a separately bounded new tab.
          if(!cleanupPageReady)try{await finishCaptureRetirement(prepareCleanupPage);}catch{}
          // Deleting the displayed chat can redirect its page mid-cleanup.
          // Leave it first. If navigation fails, still attempt each cleanup;
          // page/context failures get one fresh-tab retry below.
          if(ownedChat&&cleanupPageReady)try{await navigate(source.url);}catch{}
          const clean=async(label:string,action:()=>Promise<unknown>,settings=false)=>{
            let firstError:any;
            try{
              if(!cleanupPageReady)throw Error('A separate browser page could not be prepared for account cleanup.');
              try{if(await action()===false)throw Error('JanitorAI did not confirm deletion.');return;}
              catch(error){firstError=error;if(!pageInterrupted(error))throw error;}
              await freshPage();
              await page.goto(source.url,{waitUntil:'domcontentloaded',timeout:20000});
              if(await action()===false)throw Error('JanitorAI did not confirm deletion.');
            }catch(error){
              const detail=firstError&&firstError!==error?`${cleanupDetail(firstError)}; retry failed: ${cleanupDetail(error)}`:cleanupDetail(error);
              cleanup.push(`${label}. ${detail}${settings?' Saved settings recovery will be retried before the next extraction.':''}`);
              cleanupEvidence.failures.push(settings?'settings':label.startsWith('Temporary Janitor chat')?'chat':'persona');
            }
          };
          if(ownedChat)await clean(`Temporary Janitor chat ${ownedChat} could not be removed`,()=>m.trigger.deleteChat(page,ownedChat));
          if(ownedPersona?.id)await clean(`Temporary persona ${ownedPersona.id} could not be removed`,()=>m.personas.deletePersona(page,ownedPersona.id));
          await clean('Janitor settings could not be restored',()=>m.profiles.restoreProfile(page,snapshot),true);
          cleanupEvidence.status=cleanup.length?'failed':'restored';
        }

        notices.push(...cleanup);
        if(cleanup.length){warnings.add('account-cleanup-failed');throw Error(cleanup.join(' '));}
        if(extractionError){
          assertDownload();
          const detail=['chat responses: '+JSON.stringify(diagnostics.responses),'page errors: '+JSON.stringify(diagnostics.pageErrors.slice(-8)),'console: '+JSON.stringify(diagnostics.console.slice(-8)),'failed requests: '+JSON.stringify(diagnostics.failed.slice(-12))].join(' | ');
          throw Error([cleanupDetail(extractionError),detail].join(' '));
        }
      }
      assertDownload();
      if(!character)throw Error('No complete character definition was retrieved.');
      const author=janitorCreatorName(meta);
      character={...character,...(author?{creator:'@'+author}:{}),tags:pageTags(meta.tags,meta.custom_tags)};
      return {id:runId,source:'janitor-native',sourceUrl:source.url,siteTitle:meta.name.trim(),mediaCoverUrl:avatarUrl,character,books:lore.books,scripts,
        lorebookPageDescriptions:[],notices,ready:true,canCapture:false,captured,recoveryDiagnostics:[],
        loreRetrieval:{version:1,books:lore.outcomes.map(({id,title,state})=>({id,title,state})),attempted:false},createdAt:Date.now()};
    };
    try{
      browser=this.makeBrowser((record:any)=>{for(const waiter of [...waiters])record.error?waiter.cancel(new Error(record.error)):waiter.resolve(record);},allowCaptureRequest,true);
      window.retire(async()=>{await browser.dispose?.();});
      const result:any=await browser.withBrowser(async(ctx:any)=>{try{return await basicExtract(ctx);}finally{window.close();}},{mode:'background',keepOpen:true});
      progress('Saving extraction results and diagnostics…');
      const diagnostic=report('completed');result.extractionDiagnostics=diagnostic;result.diagnosticRunIds=[runId];
      try{writeExtractionDiagnostics(this.directory,diagnostic);}catch{result.notices.push('This extraction’s diagnostic archive could not be saved. Its report is still included in the capture.');}
      result.fingerprint=createHash('sha256').update(JSON.stringify(result)).digest('hex');return result;
    }catch(error){try{writeExtractionDiagnostics(this.directory,report('failed'));}catch{}throw error;}
    finally{for(const waiter of [...waiters])waiter.cancel();}
  }
}
