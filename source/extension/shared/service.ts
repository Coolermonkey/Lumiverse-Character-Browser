import {catalogCacheKey} from './character-link';
import {datacatBookId} from './datacat-lorebook-preview';
import {chubBookId} from './chub-lorebook-preview';
import {captureDisplayName} from './model';
import {downloadedCardKeys} from './downloaded-cards';
import {createLoginViews} from './login-view';
const loginViews=createLoginViews();

import {captureMedia,createMediaIndex,infoMedia} from './card-media';
import {CardMedia,extraGallery} from './media-types';
import {createChubGalleries} from './chub-gallery-badges';
import {createBadgeCache} from './badge-cache';
import {createPreviewCache} from './preview-cache';
const previewCache=createPreviewCache();
import {randomUUID} from 'node:crypto';
import {WorkerHostContentApi} from '../../spindle/worker-host-content-api';
import * as manager from '../../spindle/manager.service';
import {createController} from './controller';
import {NativeExtractor,janitorUrl} from './basic-engine';
import {captures,readJson,writeJson,userDirectory,safeId,extractionOutcomes,recordOutcome,discardCapture,historyVersion} from './store';
import {extractionTimeline} from './capture-list';
import {getDb} from '../../db/connection';
import {reconcileSave} from './recovery';
import * as bookService from '../world-books.service';
import {catalogRequest} from './catalog';
import {createExtractionLifetime} from './extraction-lifetime';
import {createChubSource,chubRequest,chubPath} from './chub';
import {downloadFetch as safeFetch,downloadOptionalMediaFetch,downloadSafety,runDownload,assertDownload} from './download-safety-runtime';
import {downloadJanitorAvatar} from './janitor-avatar';
import {getSecret,putSecret} from '../secrets.service';
import {SourceAccess} from './source-access';
import {DatacatClient} from './datacat-api';
import {createDatacatApiSource} from './datacat-api-source';
import {createSaucepanSource,saucepanRequest} from './saucepan';
import {createDatacatSource,datacatRequest} from './datacat';
import {uuid} from './direct-card';
import {createDatacatTagCache} from './datacat-tags';
import {accountSources,accountStatus,hasConfirmedJanitorSession,savedAccountStatus,type AccountStatus} from './accounts';
function accountsFor(user:string){const saved=readJson<Record<string,AccountStatus>>(user,'accounts.json',{});return accountSources.map(source=>savedAccountStatus(source,saved[source]));}
function saveAccount(user:string,status:AccountStatus){
  lifetime.assertActive();
  previewCache.clear(user,status.source);
  if(status.source==='saucepan')directAdapters.get(user)?.saucepan.clearGalleryCache();
  if(status.source==='chub'){directAdapters.get(user)?.chubGalleries.clear();directAdapters.get(user)?.chub.clearFollowingCache();}
  const saved=readJson<Record<string,AccountStatus>>(user,'accounts.json',{});
  writeJson(user,'accounts.json',{...saved,[status.source]:status});
}
let browsingSession:{user:string;extractor:NativeExtractor}|null=null;
let openingSession:{user:string;ready:Promise<NativeExtractor>}|null=null;
const lifetime=createExtractionLifetime(process,process.env.LUMIVERSE_BUNDLE_READY_TOKEN,()=>{void loginViews.dispose();tagCache.close();void browsingSession?.extractor.closeBrowse().catch(()=>{});for(const access of connections.values())void access.close();});
export const interruptCardPulls=()=>lifetime.interrupt();
const connections=new Map<string,SourceAccess>();
const directAdapters=new Map<string,{access:SourceAccess;chubGalleries:ReturnType<typeof createChubGalleries>;client:DatacatClient;chub:ReturnType<typeof createChubSource>;saucepan:ReturnType<typeof createSaucepanSource>;datacat:ReturnType<typeof createDatacatSource>}>();
function directSourcesFor(user:string){
  const existing=directAdapters.get(user);if(existing)return existing;
  let access=connections.get(user);
  if(!access){access=new SourceAccess(userDirectory(user),{get:key=>getSecret(user,key),put:(key,value)=>putSecret(user,key,value),fetch:safeFetch,accountChanged:status=>saveAccount(user,status)});connections.set(user,access);}
  const avatar=async(url:string)=>{const r=await downloadOptionalMediaFetch(url,{timeoutMs:15000,maxBytes:20*1024*1024});const mime=(r.headers.get('content-type')||'').split(';')[0];if(!r.ok||!/^image\/(png|jpeg|jpg|webp|gif|avif)$/.test(mime))throw Error('Avatar unavailable');return 'data:'+mime+';base64,'+Buffer.from(await r.arrayBuffer()).toString('base64');};
  const client=new DatacatClient({get:key=>getSecret(user,key),put:(key,value)=>putSecret(user,key,value),fetch:safeFetch,optionalMediaFetch:downloadOptionalMediaFetch});
  const result={access,client,chubGalleries:createChubGalleries(path=>access!.chubGalleryJson(path)),chub:createChubSource({json:url=>access!.chubJson(url),avatar}),saucepan:createSaucepanSource({json:(path,method,body)=>access!.json('saucepan',path,method,body),avatar}),datacat:createDatacatApiSource(client,avatar)};directAdapters.set(user,result);return result;
}
const extension='jar_card_pulls';

const datacatMediaCache=createBadgeCache<number>(Date.now,3);
const mediaIndex=createMediaIndex(user=>readJson(user,'media-badges.json',[]),(user,rows)=>writeJson(user,'media-badges.json',rows));
// Direct-source gallery badges require current, rating-filtered evidence.
// Datacat's previous saved chat observations could include alternate cover URLs.
function observedMedia(user:string,source:string,id:string|null,media=CardMedia.None){
  if(!id)return media;
  const key=(source==='datacat'?'datacat-v2':source)+':'+id;
  const mask=source==='janitor'?CardMedia.Both:CardMedia.Chat;
  return media|(mediaIndex.remember(user,key,media&mask)&mask);
}
function reviewWithMedia(user:string,capture:any){
  const source=capture.source==='janitor-native'?'janitor':capture.source;
  let id=source==='chub'?capture.chubPath:capture.sourceId;
  if(source==='janitor'){
    try{id=janitorUrl(capture.sourceUrl).id;}catch{return capture;}
  }
  if(!id||!['janitor','chub','saucepan','datacat'].includes(source))return capture;
  const mediaBadge=observedMedia(user,source,id,captureMedia(capture));
  return {...capture,mediaSource:source,mediaCardId:id,mediaBadge};
}
const jobs=new Map<string,{user:string;job:any}>();
const catalogCache=new Map<string,{at:number;result:any}>();
const tagOptionsCache=new Map<string,{at:number;result:any}>();
const tagCache=createDatacatTagCache((user,id)=>directSourcesFor(user).datacat.tags(id));
const busyResources=new Set<string>();
let janitorOwner: string | null = null;
const jobKinds = ['browse', 'info', 'inspect'] as const;
let sequence=0;

async function extractorFor(user:string){
  if (browsingSession?.user === user) return browsingSession.extractor;
  if (openingSession?.user === user) return openingSession.ready;
  const ready = (async () => {
    await browsingSession?.extractor.closeBrowse();
    lifetime.assertActive();
    const saved=readJson<Record<string,AccountStatus>>(user,'accounts.json',{});
    const extractor = new NativeExtractor(userDirectory(user),undefined,60000,status=>saveAccount(user,status),url=>downloadJanitorAvatar(url,downloadOptionalMediaFetch),hasConfirmedJanitorSession(saved.janitor));
    browsingSession = {user,extractor};
    return extractor;
  })();
  openingSession = {user,ready};
  try { return await ready; }
  finally { if (openingSession?.ready === ready) openingSession = null; }
}

function call(method:string,user:string,...args:any[]):Promise<any>{
  return new Promise((resolve,reject)=>{
    const content=new WorkerHostContentApi({manifest:{identifier:extension},hasPermission:p=>manager.hasPermission(extension,p),resolveEffectiveUserId:u=>u||null,enforceScopedUser:u=>{if(u!==user)throw Error('Wrong user.');},postResponse:response=>response.error?reject(Error(response.error)):resolve(response.result)});
    (content as any)[method]('card-pulls-'+(++sequence),...args,user);
  });
}
const api:any={
  userStorage:{getJson:async(path:string,options:any)=>readJson(options.userId,path,options.fallback),setJson:async(path:string,value:any,options:any)=>writeJson(options.userId,path,value)},
  permissions:{has:async(p:string)=>(p==='characters'||p==='world_books')&&manager.hasPermission(extension,p)},
  characters:{create:(value:any,user:string)=>call('handleCharactersCreate',user,value),setAvatar:(id:string,value:any,user:string)=>call('handleCharactersSetAvatar',user,id,value),delete:(id:string,user:string)=>call('handleCharactersDelete',user,id)},
  world_books:{create:(value:any,user:string)=>call('handleWorldBooksCreate',user,value),delete:(id:string,user:string)=>call('handleWorldBooksDelete',user,id),entries:{create:(id:string,value:any,user:string)=>call('handleWorldBookEntriesCreate',user,id,value)}},
};
async function nativeSource(user:string,path:string,body?:any){
  if(path==='/assist-poll')return null;
  if(path.startsWith('/assist-')||['/start-lore-recovery','/cancel-lore-recovery','/lore-recovery'].includes(path)||path==='/jobs'&&(body?.operation==='janitor-recover'||body?.recoveryMode!==undefined&&body.recoveryMode!=='standard'||body?.recoverLore===true||body?.recover===true||body?.benchmark===true)){
    throw Object.assign(Error('Advanced lore recovery, recovery tests, and LLM assistance are unavailable in the basic extractor.'),{code:'ADVANCED_EXTRACTION_UNAVAILABLE'});
  }
  if(path==='/login-frame')return loginViews.frame(user,body);
  if(path==='/login-input')return loginViews.input(user,body,body?.input).then(()=>({sent:true}));
  if(path==='/login-cancel')return loginViews.cancel(user,body);
  if(path==='/safety')return downloadSafety().view();
  if(path==='/save-safety')return downloadSafety().configure(body?.pacing,body?.source);
  if(path==='/pause-downloads')return downloadSafety().pause(body?.paused,body?.source);
  if(path==='/resume-downloads')return downloadSafety().resume(body?.source);
  if(path==='/janitor-chat-greetings'){
    lifetime.assertActive();
    const source=janitorUrl(body?.url),requestId=uuid(body?.requestId);
    return withSlots(jobKinds.map(kind=>'janitor:'+kind),async()=>{
      const extractor=await extractorFor(user);
      return extractor.chatGreetings(source.url,requestId,{
        read:()=>readJson(user,'greeting-chats.json',[]),
        write:rows=>writeJson(user,'greeting-chats.json',rows),
      });
    });
  }
  if(path==='/datacat-media-badge'){
    lifetime.assertActive();
    const id=uuid(body.id),includeNsfw=body.includeNsfw===true;
    const media=await datacatMediaCache(user+':'+id+':'+includeNsfw,()=>directSourcesFor(user).datacat.media(id,includeNsfw));
    return {media};
  }
  if(path==='/saucepan-gallery-badge'){
    lifetime.assertActive();
    return {hasGallery:await directSourcesFor(user).saucepan.hasGallery(body.id,body.cover,body.includeNsfw)};
  }
  if(path==='/chub-gallery-badge'){
    lifetime.assertActive();
    return {hasGallery:await directSourcesFor(user).chubGalleries.hasGallery(body.id,body.cover,body.includeNsfw)};
  }
  if(path==='/gallery'){
    lifetime.assertActive();
    const chub=body.source==='chub';
    if(!chub&&body.source!=='saucepan')throw Error('Unsupported gallery source.');
    const images=chub?await directSourcesFor(user).chubGalleries.gallery(body.id,body.cover,body.includeNsfw):await directSourcesFor(user).saucepan.gallery(body.id,body.includeNsfw);
    lifetime.assertActive();
    return chub||extraGallery(images,body.cover,true)?images:[];
  }
  if(path==='/chub-link'){lifetime.assertActive();return directSourcesFor(user).access.linkChub(body?.token);}
  if(path==='/accounts')return {accounts:accountsFor(user),datacatClient:await directSourcesFor(user).client.settings()};
  if(path==='/datacat-client'){
    lifetime.assertActive();
    if(body?.action!=='settings')previewCache.clear(user,'datacat');
    const result=await directSourcesFor(user).client.action(body?.action,body);
    if('account' in result && result.account)saveAccount(user,result.account);
    if(result.verified)downloadSafety().verified('datacat');

    return result;
  }
  if(path==='/tag-options'){
    if(body?.source!=='datacat'||typeof body.query!=='string'||body.query.length>100)throw Error('Invalid tag search.');
    lifetime.assertActive();const query=body.query.trim(),key=user+':'+query.toLowerCase(),cached=tagOptionsCache.get(key);
    if(cached&&Date.now()-cached.at<600000)return cached.result;
    const params=new URLSearchParams({limit:'100',offset:'0',sort:'count',search:query.slice(0,80)});
    const data=await directSourcesFor(user).client.read('/tags?'+params);
    if(!data?.success||!Array.isArray(data.tags))throw Error('Datacat tags are unavailable. Try again.');
    const result={tags:data.tags.slice(0,100).filter((t:any)=>Number.isSafeInteger(t.id)&&t.id>0&&typeof t.name==='string').map((t:any)=>({value:String(t.id),label:t.name.slice(0,100)}))};
    lifetime.assertActive();tagOptionsCache.set(key,{at:Date.now(),result});while(tagOptionsCache.size>100)tagOptionsCache.delete(tagOptionsCache.keys().next().value!);return result;
  }
  if(path==='/catalog-tags'){
    if(body?.source!=='datacat'||!Array.isArray(body.ids)||!body.ids.length||body.ids.length>4)throw Error('Choose up to four Datacat cards to read tags.');
    lifetime.assertActive();const ids=[...new Set<string>(body.ids.map(uuid))];
    return {cards:await Promise.all(ids.map(id=>tagCache.read(user,id)))};
  }
  if(path.startsWith('/recovery/')){
    const id=safeId(path.slice(10)),capture=readJson<any>(user,`captures/${id}.json`,null);
    if(!capture)throw Error('The source capture is unavailable. Existing items have been left untouched.');
    const db=getDb();
    const cards=db.query("SELECT id FROM characters WHERE user_id=? AND (CASE WHEN json_valid(extensions) THEN json_extract(extensions,'$.jar_card_pulls.captureId') END=? OR id=?)").all(user,id,body.characterId||'') as {id:string}[];
    const recordedBooks=Array.isArray(body.bookIds)?body.bookIds:[];
    const books=db.query("SELECT id FROM world_books WHERE user_id=? AND (CASE WHEN json_valid(metadata) THEN json_extract(metadata,'$.jar_card_pulls.captureId') END=? OR id IN (SELECT value FROM json_each(?)))").all(user,id,JSON.stringify(recordedBooks)) as {id:string}[];
    const inventory={characters:await Promise.all(cards.map(c=>call('handleCharactersGet',user,c.id))),books:books.map(b=>({...bookService.getWorldBook(user,b.id),entries:bookService.listEntries(user,b.id)}))};
    return reconcileSave(capture,body,inventory);
  }
  if(path==='/download-result'){
    const ticket=safeId(body.ticket);
    const outcome=extractionOutcomes(user).find(row=>row.downloadTicket===ticket||row.id==='queued-'+ticket||body.id&&row.id==='job-'+body.id);
    if(outcome?.status==='canceled')return {outcome:outcome.status};
    const prior=[...jobs.values()].find(entry=>entry.user===user&&entry.job.queueTicket===ticket&&entry.job.status!=='interrupted');
    if(prior)return {job:{...prior.job}};
    const rows=await captures(user),card=rows.find(row=>row.downloadTicket===ticket);
    if(card)return {captureId:card.id};
    return outcome?{outcome:outcome.status}:{};
  }
  if(path==='/captures'){
    const cards=await captures(user,body?.force===true);
    const active=[...jobs.values()].filter(entry=>entry.user===user&&entry.job.download&&entry.job.status==='running').map(({job})=>({...job.download,id:job.id,ticket:job.queueTicket,captureId:job.captureId,canceling:!!job.cancelRequested,phase:job.phase,ts:job.createdAt}));
    const version=historyVersion(user);if(body?.version===version)return {unchanged:true,version,active};
    const timeline=extractionTimeline(cards,extractionOutcomes(user),new Set(active.map(row=>'job-'+row.id)));
    return {version,captures:timeline,downloadedKeys:downloadedCardKeys(timeline),active};
  }
  if(path==='/cancel-extraction'){
    const id=safeId(body?.id);
    if(body.kind==='capture')return discardCapture(user,id);
    if(body.kind==='queued'&&['janitor','chub','datacat','saucepan'].includes(body.source)&&typeof body.name==='string'&&body.name.trim()){
      const saved=recordOutcome(user,{id:'queued-'+id,downloadTicket:id,source:body.source,name:body.name.trim().slice(0,300),status:'canceled'});
      for(const entry of jobs.values())if(entry.user===user&&entry.job.queueTicket===id&&entry.job.status==='running'&&!entry.job.captureId)entry.job.cancelRequested=true;
      return saved;
    }
    if(body.kind!=='job')throw Error('Choose an extraction to cancel.');
    const entry=jobs.get(id);
    if(!entry||entry.user!==user||!entry.job.download)throw Error('This extraction is no longer active. Refresh History.');
    const job=entry.job;
    if(job.phase==='saving')throw Error('This card is being saved to Lumiverse. Let the save finish.');
    if(job.captureId){const saved=discardCapture(user,job.captureId);job.status='canceled';return saved;}
    if(job.status==='failed'&&!job.verificationRequired)throw Error('This download has already failed.');
    const saved=recordOutcome(user,{...job.download,id:'job-'+id,downloadTicket:job.queueTicket,status:'canceled'});
    job.cancelRequested=true;
    if(job.status!=='running'){job.status='canceled';delete job.verificationRequired;}
    return saved;
  }
  if(path.startsWith('/captures/')){const id=safeId(path.slice(10));const capture=readJson<any>(user,`captures/${id}.json`,null);if(!capture)throw Error('Capture not found.');return body?.reviewMedia?reviewWithMedia(user,capture):capture;}
  if(path.startsWith('/jobs/')){
    const id=safeId(path.slice(6)),entry=jobs.get(id);
    if(!entry||entry.user!==user)throw Object.assign(Error('This job is no longer available. Checking its saved download before resuming.'),{code:'DOWNLOAD_JOB_MISSING'});return {...entry.job};
  }
  if(path==='/jobs'){
    lifetime.assertActive();
    if(!['inspect','janitor-login','browse','chub-browse','chub-inspect','janitor-info','janitor-lorebook-info','janitor-script-info','chub-lorebook-info','saucepan-lorebook-info','datacat-lorebook-info','chub-info','saucepan-browse','saucepan-info','saucepan-inspect','saucepan-login','datacat-browse','datacat-info','datacat-inspect','datacat-verify','chub-login','datacat-login','accounts-check'].includes(body?.operation))throw Error('Unsupported native extraction operation.');
    const attachmentKind=body.operation==='janitor-script-info'?'script':body.operation==='janitor-lorebook-info'?'lorebook':null;
    if((attachmentKind||body.operation==='chub-lorebook-info'||body.operation==='saucepan-lorebook-info'||body.operation==='datacat-lorebook-info')&&body.transient!==true)throw Error('Attachment pages are available as preview reads only.');
    const datacatBook=body.operation==='datacat-lorebook-info'?{path:uuid(body.path),id:datacatBookId(body.bookId)}:null;
    const saucepanBook=body.operation==='saucepan-lorebook-info'?{path:uuid(body.path),id:uuid(body.bookId)}:null;
    const chubBook=body.operation==='chub-lorebook-info'?{path:chubPath(body.path),id:chubBookId(body.bookId)}:null;
    const lorebook=attachmentKind?{url:janitorUrl(body.url).url,id:uuid(attachmentKind==='script'?body.scriptId:body.bookId),kind:attachmentKind as 'script'|'lorebook'}:null;
    if(body.operation==='datacat-login'||body.operation==='datacat-verify')throw Error('Use Datacat account linking or Verify downloads in the account panel.');
    const directSource: 'saucepan'|'datacat'|null=body.operation.startsWith('saucepan-')?'saucepan':body.operation.startsWith('datacat-')?'datacat':null;
    const directId=directSource&&['info','inspect','verify'].includes(body.operation.split('-')[1])?uuid(body.path):null;
    const infoSource=body.operation==='janitor-info'?'janitor':body.operation==='chub-info'?'chub':null;
    const infoId=infoSource==='janitor'?janitorUrl(body.url).url:infoSource==='chub'?chubPath(body.path):null;
    const url=body.operation==='inspect'?janitorUrl(body.url).url:null;
    const chubId=body.operation==='chub-inspect'?chubPath(body.path):null;
    if(body.queueTicket&&(chubId||directId||url)&&(body.operation==='inspect'||body.operation.endsWith('-inspect'))){
      const prior=[...jobs.values()].find(entry=>entry.user===user&&entry.job.queueTicket===body.queueTicket);
      if(prior)return {...prior.job};
      if(extractionOutcomes(user).some(row=>row.id==='queued-'+body.queueTicket&&row.status==='canceled'))return {queueCanceled:true};
    }
    const catalog=body.operation==='browse'?catalogRequest(body):body.operation==='chub-browse'?chubRequest(body):body.operation==='saucepan-browse'?saucepanRequest(body):body.operation==='datacat-browse'?datacatRequest(body):null;
    for(const [id,entry]of jobs)if(entry.job.status!=='running'&&Date.now()-entry.job.createdAt>3600000)jobs.delete(id);
    // A Janitor browser profile is reused. Interactive direct-source windows also share an owner.
    const site=directSource||(body.operation.startsWith('chub-')?'chub':'janitor');
    const siteKey=(source:string)=>source==='janitor'?'janitor':user+':'+source;
    const sites = body.operation === 'accounts-check' ? ['janitor','chub','datacat','saucepan'] : [site];
    const kind = body.operation.split('-').at(-1);
    const kinds = jobKinds.includes(kind) ? [kind] : jobKinds;
    // Account changes need all three slots. A read can overlap the owner's
    // extraction, and independent users never share a running Janitor profile.
    const resources = sites.flatMap(site => kinds.map(kind => siteKey(site) + ':' + kind));
    if (sites.includes('janitor') && janitorOwner !== null && janitorOwner !== user) throw Error('The JanitorAI browser is busy. Try again shortly.');
    if(site!=='janitor'&&(body.operation.endsWith('-login')||body.operation==='datacat-verify'))resources.push(user+':login-window');
    if(body.transient!==true&&kind!=='inspect')resources.push(user+':foreground');
    if(kind==='inspect'||datacatBook)resources.push('download:'+site);
    if(resources.some(key=>busyResources.has(key)))throw Error('Another Character Browser action is running for this source. Wait for it to finish.');
    while(jobs.size>=30){
      const finished=[...jobs].find(([,entry])=>entry.job.status!=='running');
      if(!finished)throw Error('Character Browser is busy. Try again shortly.');
      jobs.delete(finished[0]);
    }
    if(kind==='inspect'||datacatBook){const gate=downloadSafety().reserve(site);if(!gate.allowed)return {safetyWait:true,safety:gate.safety};}
    const job={id:randomUUID(),operation:body.operation,status:'running',createdAt:Date.now(),message:body.operation.endsWith('-login')?(body.remoteLogin===true&&!body.desktopLogin?'Complete sign-in in the panel.':'Complete sign-in on the computer running Lumiverse.'):catalog?`Loading ${directSource==='saucepan'?'Saucepan':directSource==='datacat'?'Datacat':body.operation==='chub-browse'?'Chub.ai':'JanitorAI'} cards…`:(chubBook||saucepanBook||datacatBook)?'Loading lorebook data…':lorebook?'Loading '+lorebook.kind+' page…':infoId?'Loading character page…':'Starting extraction…'} as any;
    if(kind==='inspect')job.download={source:site,name:(typeof body.cardName==='string'&&body.cardName.trim().slice(0,300))||chubId||directId||url||'Card'};
    if(job.download&&(chubId||directId||url)){
      job.download.key=site+'/'+(chubId||directId||url)!.toLowerCase();
      if(body.queueTicket)job.queueTicket=body.queueTicket;
    }
    const remote=body.remoteLogin===true&&(body.operation.endsWith('-login')||body.operation==='datacat-verify')?loginViews.create(user,site,()=>{job.cancelRequested=true;},body.desktopLogin===true):undefined;
    jobs.set(job.id,{user,job});for(const key of resources)busyResources.add(key);
    const keepCapture=(capture:any)=>{
      lifetime.assertActive();
      if(job.cancelRequested)return;
      assertDownload();
      if(!(typeof capture.siteTitle==='string'&&capture.siteTitle.trim())&&typeof body.cardName==='string'&&body.cardName.trim())capture.siteTitle=body.cardName.trim();
      if(job.download)job.download.name=captureDisplayName(capture);
      capture.downloadTicket=body.queueTicket;capture.queuedAt=body.queuedAt||job.createdAt;
      writeJson(user,`captures/${capture.id}.json`,capture);job.captureId=capture.id;
      if(site!=='janitor'){job.phase='saving';job.message='Saving to Lumiverse…';}
    };
    if (sites.includes('janitor')) janitorOwner = user;
    const run=async()=>{
      if(catalog&&body.refresh===true){
        previewCache.clear(user,site);
        // Drop this user's cached pages for the source together, so refreshed
        // page one is not followed by stale cached pages from the previous list.
        const prefix=user+':'+new URL(catalog.url).origin+'/';
        for(const key of catalogCache.keys())if(key.startsWith(prefix))catalogCache.delete(key);
      }
      const chub=directSourcesFor(user).chub;
      if(body.operation==='accounts-check'){
        job.message='Checking site accounts…';
        const sources=directSourcesFor(user);
        await Promise.all([sources.access.account('chub'),sources.access.account('saucepan'),(async()=>{
          const linked=await sources.client.status().catch(()=>accountStatus('datacat','error'));
          if(linked)saveAccount(user,linked);else await sources.access.account('datacat');
        })(),(async()=>{await (await extractorFor(user)).account();})()]);
        job.accounts=accountsFor(user);
      }else if(body.operation.endsWith('-login')){
        previewCache.clear(user,site);
        if(body.operation==='janitor-login')await (await extractorFor(user)).login(remote?.hook);
        else await directSourcesFor(user).access.login(body.operation.split('-')[0],message=>{job.message=message;},remote?.hook);
        lifetime.assertActive();job.accounts=accountsFor(user);
        if(job.accounts.some((account:AccountStatus)=>account.source===site&&account.state==='signed_in'))downloadSafety().verified(site);
        for(const key of catalogCache.keys())if(key.startsWith(user+':'))catalogCache.delete(key);
      }else if(directSource&&!saucepanBook&&!datacatBook){
        const sources=directSourcesFor(user),adapter=sources[directSource];
        if(body.operation.endsWith('-browse')){
          // Datacat can use the same listing URL for both content modes, but decorates card media differently.
          const key=user+':'+catalogCacheKey(catalog)+(directSource==='datacat'?'#nsfw='+Number(catalog!.nsfw):''),cached=catalogCache.get(key);
          if(cached&&Date.now()-cached.at<120000)job.catalog=cached.result;
          else{job.catalog=await adapter.browse(body);catalogCache.set(key,{at:Date.now(),result:job.catalog});while(catalogCache.size>20)catalogCache.delete(catalogCache.keys().next().value!);}
          if(directSource==='datacat'){
            const cards=job.catalog.cards.map((card:any)=>({...card,...tagCache.peek(user,card.id)}));
            // The SFW tag can be implicit in this URL or explicitly chosen in the picker.
            job.catalog={...job.catalog,tags:catalog!.tags,cards};
          }
        }else if(body.operation.endsWith('-info')){
          const includeNsfw=readJson<{includeNsfw?:boolean}>(user,'browser-filters.json',{}).includeNsfw===true;
          job.info=await previewCache.read({user,source:directSource,id:directId!,includeNsfw},()=>directSource==='datacat'?sources.datacat.info(directId,includeNsfw,true):sources.saucepan.info(directId,includeNsfw),body.refresh===true);
          if(directSource==='saucepan')job.info.includeNsfw=includeNsfw;
        }
        else if(body.operation.endsWith('-inspect')){
          keepCapture(await adapter.extract(directId));
        }else{
          await sources.access.connect(directSource,directId,message=>{job.message=message;},remote?.hook);
          if(directSource==='saucepan')sources.saucepan.clearGalleryCache();
          for(const key of catalogCache.keys())if(key.startsWith(user+':'))catalogCache.delete(key);
        }
        lifetime.assertActive();
      }
      else if(datacatBook){
        job.info=await directSourcesFor(user).datacat.lorebookPage(datacatBook.path,datacatBook.id);
        lifetime.assertActive();
      }
      else if(saucepanBook){
        job.info=await directSourcesFor(user).saucepan.lorebookPage(saucepanBook.path,saucepanBook.id);
        lifetime.assertActive();
      }
      else if(chubBook){
        job.info=await chub.lorebookPage(chubBook.path,chubBook.id);
        lifetime.assertActive();
      }
      else if(lorebook){
        job.info=await (await extractorFor(user)).lorebookPage(lorebook.url,lorebook.id,message=>{job.message=message;},lorebook.kind);
        lifetime.assertActive();
      }
      else if(infoId){
        job.info=await previewCache.read({user,source:infoSource!,id:infoId,includeNsfw:readJson<{includeNsfw?:boolean}>(user,'browser-filters.json',{}).includeNsfw===true},async()=>infoSource==='chub'?chub.info(infoId):(await extractorFor(user)).info(infoId,message=>{job.message=message;}),body.refresh===true);
        lifetime.assertActive();
      }
      else if(url||chubId){
        const progress=(message:string)=>{job.message=message;};
        const capture=chubId?await chub.extract(chubId):await (await extractorFor(user)).extract(url!,progress);
        keepCapture(capture);
      }
      else if(catalog){
        const key=user+':'+catalogCacheKey(catalog),cached=catalogCache.get(key);
        if(cached&&Date.now()-cached.at<120000)job.catalog=cached.result;
        else{job.catalog=body.operation==='chub-browse'?await chub.browse(body):await (await extractorFor(user)).browse(catalog as any,message=>{job.message=message;});catalogCache.set(key,{at:Date.now(),result:job.catalog});while(catalogCache.size>20)catalogCache.delete(catalogCache.keys().next().value!);}
      }else{
        const extractor=await extractorFor(user);await extractor.login();
        for(const key of catalogCache.keys())if(key.startsWith(user+':'))catalogCache.delete(key);
      }
      if(job.info&&!lorebook&&!chubBook&&!saucepanBook&&!datacatBook){
        const id=site==='janitor'?janitorUrl(job.info.url).id:(infoId||directId);
        job.info.mediaCardId=id;
        job.info.mediaBadge=observedMedia(user,site,id,infoMedia(job.info));
      }
      if(job.catalog){
        // Apply discoveries even on a catalog cache hit. Do not change the shared page.
        job.catalog={...job.catalog,cards:job.catalog.cards.map((card:any)=>({
          ...card,mediaBadge:(card.mediaBadge||0)|(card.hasGallery?CardMedia.Gallery:0)|
            observedMedia(user,site,card.id)
        }))};
      }
      job.status=job.cancelRequested?'canceled':job.phase==='saving'?'running':'done';
    };
    const completion=((job.download||datacatBook)?runDownload(site,()=>!!job.cancelRequested,async()=>{try{return await run();}catch(error){lifetime.assertActive();throw error;}}):run()).then(async()=>{
      if(job.phase!=='saving'||job.cancelRequested)return;
      lifetime.assertActive();await assertCardPullAccess();
      const receipt=await handleCardPullCommand(user,'auto-import',{id:job.captureId});
      job.saved=receipt?.status==='done';job.saveStatus=receipt?.status;
      if(!job.saved){job.saveError=receipt?.error||'The card needs attention before it can be saved.';}
      job.status='done';job.phase=job.saved?'saved':'attention';
    }).catch(error=>{
      if(job.cancelRequested){job.status='canceled';return;}
      if(error?.code==='DOWNLOAD_INTERRUPTED'){job.status='interrupted';job.error=error.message;return;}
      job.status='failed';job.error=String(error.message||error);
      if(job.captureId){job.saveError=job.error;job.phase='attention';return;}
      if((body.operation==='datacat-inspect'||datacatBook)&&error.code==='DATACAT_VERIFICATION_REQUIRED'){
        job.verificationRequired=true;job.retryPath=datacatBook?.path??directId;
        if(datacatBook)job.error='Datacat requires download verification. Use Verify downloads in the Datacat account panel, then retry this lorebook.';
      }else if(job.download){
        try{recordOutcome(user,{...job.download,id:'job-'+job.id,downloadTicket:job.queueTicket,status:'download-failed'});}
        catch{job.error+=' The download failure could not be recorded in History.';}
      }
    }).finally(()=>{
      void remote?.finish();
      job.finishedAt=Date.now();for(const key of resources)busyResources.delete(key);
      if (!jobKinds.some(kind => busyResources.has('janitor:' + kind))) janitorOwner = null;
    });
    if(catalog&&body.transient===true&&body.inlineCatalog===true){
      // A brief local wait lets fast pages ride the start reply. Slow pages
      // continue in the same job and remain available to the ordinary poller.
      let timer:ReturnType<typeof setTimeout>|undefined;
      try{await Promise.race([completion,new Promise<void>(resolve=>{timer=setTimeout(resolve,300);})]);}
      finally{clearTimeout(timer);}
    }
    return {...job,...(remote?{loginView:remote.access}:{})};
  }
  throw Error('Unsupported native source request.');
}
function insertLoreRows(user:string,book:string,rows:Record<string,any>[]){
  if(!manager.hasPermission(extension,'world_books')||!bookService.getWorldBook(user,book))throw Error('Lorebook access is unavailable.');
  const db=getDb();
  db.transaction(()=>{
    for(const row of rows){
      const entry=bookService.createEntry(user,book,row as any,{emitEvent:false});
      if(!entry)throw Error('Lorebook no longer available.');
      // Older hosts omit this flag from createEntry. Persist it within the same transaction.
      if(row.exclude_greeting&&!entry.exclude_greeting)db.query('UPDATE world_book_entries SET exclude_greeting=1 WHERE id=? AND world_book_id=?').run(entry.id,book);
    }
  })();
  bookService.emitWorldBookChanged(user,book);
}
export const handleCardPullCommand=createController(api,nativeSource,insertLoreRows);
export function getCapturedAvatar(user:string,id:string){return readJson<any>(user,`captures/${safeId(id)}.json`,null)?.character?.avatarBase64||null;}
export async function assertCardPullAccess(){
  const ext=await manager.getExtensionByIdentifier(extension);
  if(!ext?.enabled)throw Error('Enable Character Browser in Settings → Extensions first.');
  if(!manager.hasPermission(extension,'characters')||!manager.hasPermission(extension,'world_books'))throw Error('Allow Characters and World Books for Character Browser.');
}

