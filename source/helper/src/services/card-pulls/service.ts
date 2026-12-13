import {ProcessingRuntime} from './processing-runtime';
import {currentReadWork, runReadWork, assertReadActive, isDeferredRead, deferredRead} from './read-work';
import {catalogCacheKey} from './character-link';
import {datacatBookId} from './datacat-lorebook-preview';
import {chubBookId} from './chub-lorebook-preview';
import {captureDisplayName} from './model';
import {downloadedCardKeys} from './downloaded-cards';
import {version as helperVersion} from '../../../package.json';
import {createLoginViews} from './login-view';
const loginViews=createLoginViews();

import {captureMedia,createMediaIndex,infoMedia} from './card-media';
import {CardMedia,extraGallery} from './media-types';
import {createChubGalleries} from './chub-gallery-badges';
import {createBadgeCache} from './badge-cache';
import {createPreviewCache} from './preview-cache';
const previewCache=createPreviewCache();
const greetingCache=createPreviewCache();
// Reuse this runtime's own chat after cache expiry or a closed/reopened preview.
// Uncertain creation keeps the same receipt too; never silently replay its POST.
const greetingRequests=new Map<string,{user:string;requestId:string}>();
import {randomUUID} from 'node:crypto';
import {NativeExtractor,janitorUrl} from './basic-engine';
import {captures,readJson,writeJson,userDirectory,safeId,extractionOutcomes,recordOutcome,discardCapture,historyVersion} from './store';
import {extractionTimeline} from './capture-list';
import {catalogRequest} from './catalog';
import {catalogLorebookRequest,createCatalogLorebookCache} from './catalog-lorebooks';
import {createExtractionLifetime} from './extraction-lifetime';
import {createChubSource,chubRequest,chubPath} from './chub';
import {downloadFetch as safeFetch,downloadOptionalMediaFetch,downloadSafety,runDownload,assertDownload} from './download-safety-runtime';
import {downloadJanitorAvatar} from './janitor-avatar';
import {getSecret,putSecret,deleteSecret} from '../secrets.service';
import {env} from '../../env';
import {clearSiteStorage} from './sign-out';
import {SourceAccess} from './source-access';
import {DatacatClient} from './datacat-api';
import {createDatacatApiSource} from './datacat-api-source';
import {createSaucepanSource,saucepanRequest} from './saucepan';
import {createDatacatSource,datacatRequest} from './datacat';
import {uuid} from './direct-card';
import {favoriteRequest} from './card-favorite';
import {createDatacatTagCache} from './datacat-tags';
import {accountSources,accountStatus,hasConfirmedJanitorSession,savedAccountStatus,type AccountSource,type AccountStatus} from './accounts';
import {sourceJobKinds as jobKinds,sourceActionKey as siteKey,accountChangeSlots,catalogCachePrefix} from './source-actions';
function accountsFor(user:string){const saved=readJson<Record<string,AccountStatus>>(user,'accounts.json',{});return accountSources.map(source=>savedAccountStatus(source,saved[source]));}
function saveAccount(user:string,status:AccountStatus){
  lifetime.assertActive();
  const generationKey=JSON.stringify([user,status.source]);accountGenerations.set(generationKey,accountGeneration(user,status.source)+1);
  previewCache.clear(user,status.source);
  greetingCache.clear(user,status.source);
  if(status.source==='janitor')for(const [key,row]of greetingRequests)if(row.user===user)greetingRequests.delete(key);
  const prefix=catalogCachePrefix(user,status.source);
  for(const key of catalogCache.keys())if(key.startsWith(prefix))catalogCache.delete(key);
  if(status.source==='janitor')janitorMediaCache=createBadgeCache<number>(Date.now,1);
  catalogLorebooks.clear(user,status.source);
  if(status.source==='saucepan')directAdapters.get(user)?.saucepan.clearGalleryCache();
  if(status.source==='chub'){directAdapters.get(user)?.chubGalleries.clear();directAdapters.get(user)?.chub.clearFollowingCache();}
  const saved=readJson<Record<string,AccountStatus>>(user,'accounts.json',{});
  writeJson(user,'accounts.json',{...saved,[status.source]:status});
}
let browsingSession:{user:string;extractor:NativeExtractor}|null=null;
let openingSession:{user:string;ready:Promise<NativeExtractor>}|null=null;
const lifetime=createExtractionLifetime(process,process.env.LUMIVERSE_BUNDLE_READY_TOKEN,()=>{processing.stop();void loginViews.dispose();tagCache.close();void browsingSession?.extractor.closeBrowse().catch(()=>{});for(const access of connections.values())void access.close();});
export const interruptCardPulls=()=>lifetime.interrupt();
// Native host shutdown must be awaitable; the helper retains its original hooks.
export function nativeRuntimeState(user:string){return {active:[...jobs.values()].filter(row=>row.user===user&&row.job.status==='running'&&row.job.phase!=='downloaded').length+busyResources.size};}
export async function stopNativeRuntime(user:string){
  for(const {job}of jobs.values())if(job.status==='running'&&job.phase!=='downloaded'){job.cancelRequested=true;job.status='interrupted';}
  writeJson(user,'native-interruption.json',{at:Date.now(),jobs:[...jobs.values()].filter(row=>row.user===user).map(({job})=>({id:job.id,operation:job.operation,status:job.status,captureId:job.captureId,recoveryFor:job.recoveryFor}))});
  lifetime.interrupt();
  await Promise.allSettled([loginViews.dispose(),browsingSession?.extractor.closeBrowse(),...Array.from(connections.values(),access=>access.close())]);
}
const connections=new Map<string,SourceAccess>();
const directAdapters=new Map<string,{access:SourceAccess;chubGalleries:ReturnType<typeof createChubGalleries>;client:DatacatClient;chub:ReturnType<typeof createChubSource>;saucepan:ReturnType<typeof createSaucepanSource>;datacat:ReturnType<typeof createDatacatSource>}>();
function directSourcesFor(user:string){
  const existing=directAdapters.get(user);if(existing)return existing;
  let access=connections.get(user);
  if(!access){access=new SourceAccess(userDirectory(user),{get:key=>getSecret(user,key),put:(key,value)=>putSecret(user,key,value),fetch:(url,options)=>budgetFetch(user,url,options),network:action=>processing.network(user,action),accountChanged:status=>saveAccount(user,status)});connections.set(user,access);}
  const avatar=async(url:string)=>{const r=await budgetFetch(user,url,{timeoutMs:15000,maxBytes:20*1024*1024},downloadOptionalMediaFetch);const mime=(r.headers.get('content-type')||'').split(';')[0];if(!r.ok||!/^image\/(png|jpeg|jpg|webp|gif|avif)$/.test(mime))throw Error('Avatar unavailable');return 'data:'+mime+';base64,'+Buffer.from(await r.arrayBuffer()).toString('base64');};
  const client=new DatacatClient({get:key=>getSecret(user,key),put:(key,value)=>putSecret(user,key,value),fetch:(url,options)=>budgetFetch(user,url,options),optionalMediaFetch:(url,options)=>budgetFetch(user,url,options,downloadOptionalMediaFetch)});
  const result={access,client,chubGalleries:createChubGalleries(path=>access!.chubGalleryJson(path)),chub:createChubSource({json:url=>access!.chubJson(url),avatar}),saucepan:createSaucepanSource({json:(path,method,body)=>access!.json('saucepan',path,method,body),avatar}),datacat:createDatacatApiSource(client,avatar)};directAdapters.set(user,result);return result;
}
const extension='jar_card_pulls';

const datacatMediaCache=createBadgeCache<number>(Date.now,3);
let janitorMediaCache=createBadgeCache<number>(Date.now,1);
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
const processing=new ProcessingRuntime();
const accountGenerations=new Map<string,number>();
const accountGeneration=(user:string,source:string)=>accountGenerations.get(JSON.stringify([user,source]))||0;
async function budgetFetch(user:string,url:string,options:any={},fetch:typeof safeFetch=safeFetch){
  return processing.network(user,async()=>{
    const signal=currentReadWork().signal;assertReadActive();
    const response=await fetch(url,{...options,...(signal?{signal:options.signal?AbortSignal.any([signal,options.signal]):signal}:{})});
    // Keep the permit through body delivery, not merely until response headers.
    const data=response.body?await response.arrayBuffer():null;assertReadActive();
    return new Response(data,{status:response.status,statusText:response.statusText,headers:response.headers});
  });
}

function loreRecoveryJob(user:string,id:string){return [...jobs.values()].filter(entry=>entry.user===user&&entry.job.recoveryFor===id).sort((a,b)=>b.job.createdAt-a.job.createdAt)[0]?.job;}
export function assertLoreRecoveryIdle(user:string,id:string){if([...jobs.values()].some(entry=>entry.user===user&&entry.job.recoveryFor===id&&entry.job.status==='running'))throw Error('Lore recovery is still running. Wait for it to finish or cancel it before saving.');}
const catalogCache=new Map<string,{at:number;result:any}>();
const catalogLorebooks=createCatalogLorebookCache(async(user,source,ids)=>{
  lifetime.assertActive();
  const prefix=siteKey(user,source);
  if(busyResources.has(prefix+':scan')||busyResources.has(prefix+':account-transition')||
    (source==='janitor'&&janitorOwner!==null&&janitorOwner!==user))throw deferredRead();
  try{return await withSlots([prefix+':scan'],async()=>{
    if(source==='janitor'){
      janitorOwner=user;
      const cards=[];for(const id of ids){assertReadActive();cards.push(...await (await extractorFor(user)).lorebooks([id]));}return cards;
    }
    const adapter=directSourcesFor(user)[source],cards=[];
    for(const id of ids){
      lifetime.assertActive();assertReadActive();
      try{cards.push({id,hasLorebook:await adapter.lorebooks(id)});}
      catch(error){assertReadActive();if(isDeferredRead(error))throw error;cards.push({id,hasLorebook:null});}
    }
    return cards;
  });}finally{
    if(source==='janitor'&&![...jobKinds,'favorite','scan'].some(kind=>busyResources.has('janitor:'+kind)))janitorOwner=null;
  }
});
const tagOptionsCache=new Map<string,{at:number;result:any}>();
const tagCache=createDatacatTagCache((user,id)=>directSourcesFor(user).datacat.tags(id));
const busyResources=new Set<string>();
const resourceCounts=new Map<string,number>();
const pendingHeartChecks=new Set<()=>void>();
function holdResources(keys:string[]){for(const key of keys){resourceCounts.set(key,(resourceCounts.get(key)||0)+1);busyResources.add(key);}}
function releaseResources(keys:string[]){
  for(const key of keys){
    const remaining=(resourceCounts.get(key)||1)-1;
    if(remaining){resourceCounts.set(key,remaining);continue;}
    resourceCounts.delete(key);busyResources.delete(key);
    if(key==='janitor:account-change')for(const wake of pendingHeartChecks)wake();
  }
}
// Both media checks and favorites reserve the account before reaching the tab
// scheduler. Wait for an actual release without polling or holding a browser tab.
function waitForHeartCheck(signal:AbortSignal,remaining:number){
  return new Promise<void>((resolve,reject)=>{
    const cleanup=()=>{clearTimeout(timer);pendingHeartChecks.delete(wake);signal.removeEventListener('abort',abort);};
    const wake=()=>{cleanup();resolve();};
    const abort=()=>{cleanup();reject(signal.reason);};
    const timer=setTimeout(wake,remaining);
    pendingHeartChecks.add(wake);
    signal.addEventListener('abort',abort,{once:true});
    if(signal.aborted)abort();
  });
}
let janitorOwner: string | null = null;
let sequence=0;

async function withSlots<T>(keys:string[],action:()=>Promise<T>){
  if(keys.some(key=>busyResources.has(key)))throw Object.assign(Error('A site action is in progress. Let it finish and try again.'),{retryable:true});
  holdResources(keys);
  try{return await action();}finally{releaseResources(keys);}
}
async function signOut(user:string,source:AccountSource){
  lifetime.assertActive();
  if(!accountSources.includes(source))throw Error('Choose a site to sign out of.');
  return withSlots(accountChangeSlots(user,source),async()=>{
    if(source==='janitor'&&browsingSession?.user===user){
      await browsingSession.extractor.closeBrowse();browsingSession=null;
    }
    if(source==='datacat'){
      const client=directSourcesFor(user).client;
      const settings=await client.settings();
      if(settings.configured)await client.action('disconnect');
    }
    if(source==='chub')await connections.get(user)?.closeChubGallery();
    clearSiteStorage(env.dataDir,user,source);
    if(source!=='janitor'){
      await deleteSecret(user,'card_pulls_'+source+'_session');
      connections.get(user)?.invalidateAccount(source);
    }
    const status=accountStatus(source,source==='datacat'?'guest':'signed_out');
    saveAccount(user,status);
    for(const key of catalogCache.keys())if(key.startsWith(user+':'))catalogCache.delete(key);
    return status;
  });
}

async function extractorFor(user:string){
  if (browsingSession?.user === user) return browsingSession.extractor;
  if (openingSession?.user === user) return openingSession.ready;
  const ready = (async () => {
    await browsingSession?.extractor.closeBrowse();
    lifetime.assertActive();
    const saved=readJson<Record<string,AccountStatus>>(user,'accounts.json',{});
    const extractor = new NativeExtractor(userDirectory(user),undefined,60000,status=>saveAccount(user,status),url=>downloadJanitorAvatar(url,downloadOptionalMediaFetch),hasConfirmedJanitorSession(saved.janitor),helperVersion);
    browsingSession = {user,extractor};
    return extractor;
  })();
  openingSession = {user,ready};
  try { return await ready; }
  finally { if (openingSession?.ready === ready) openingSession = null; }
}

export async function nativeSource(user:string,path:string,body?:any){
  // A tab left open during an upgrade can still ask for its former preference.
  if(path==='/processing-settings'||path==='/save-processing')return {mode:'performance'};
  if(path==='/processing-activity')return processing.interaction(user,body?._client,body?.source,body?.active===true,body?.revision);
  if(path==='/cancel-read')return processing.cancel(user,body?._client,body?.readKey);
  const heartCheck=path==='/card-favorite'&&body?.source==='janitor'&&body.liked===undefined;
  if((heartCheck||['/gallery','/tag-options','/janitor-chat-greetings'].includes(path))&&body?.readKey!==undefined){
    const handle=processing.begin(user,body._client,body.readKey);
    try{return await runReadWork({priority:'interactive',signal:handle.signal},async()=>{
      assertReadActive();
      const result=await nativeSource(user,path,{...body,readKey:undefined});
      assertReadActive();return result;
    });}finally{handle.close();}
  }
  if(['/gallery','/card-favorite','/janitor-chat-greetings'].includes(path)&&currentReadWork().priority!=='interactive'){
    return runReadWork({priority:'interactive',signal:currentReadWork().signal},()=>nativeSource(user,path,body));
  }
  const backgroundSource=path==='/catalog-lorebooks'?body?.source:path==='/janitor-media-badge'?'janitor':path==='/chub-gallery-badge'?'chub':path==='/saucepan-gallery-badge'?'saucepan':null;
  if(backgroundSource&&currentReadWork().priority!=='background'){
    if(!accountSources.includes(backgroundSource))throw Error('Unsupported background source.');
    const handle=path==='/catalog-lorebooks'&&body.readKey!==undefined?processing.begin(user,body._client,body.readKey):undefined;
    try{return await processing.background(user,backgroundSource,()=>nativeSource(user,path,body),handle?.signal);}
    catch(error){
      if(isDeferredRead(error))return path==='/catalog-lorebooks'?{cards:[],deferred:true}:{media:null,hasGallery:null,deferred:true,...((error as any).waitingForBrowser&&{waitingForBrowser:true})};
      throw error;
    }finally{handle?.close();}
  }
  // Old hosts may still poll while their frontend reloads. Never hand out work.
  if(path==='/assist-poll')return null;
  if(path.startsWith('/assist-')||['/start-lore-recovery','/cancel-lore-recovery','/lore-recovery'].includes(path)||path==='/jobs'&&(body?.operation==='janitor-recover'||body?.recoveryMode!==undefined&&body.recoveryMode!=='standard'||body?.recoverLore===true||body?.recover===true||body?.benchmark===true)){
    throw Object.assign(Error('Advanced lore recovery, recovery tests, and LLM assistance are unavailable in the basic extractor.'),{code:'ADVANCED_EXTRACTION_UNAVAILABLE'});
  }
  if(path==='/card-favorite'){
    lifetime.assertActive();
    const {source,id,liked}=favoriteRequest(body?.source,body?.id,body?.liked);
    const prefix=siteKey(user,source);
    if(source==='janitor'){
      const wait=liked!==undefined&&body.waitKey!==undefined?processing.begin(user,body._client,body.waitKey):undefined;
      const signal=wait?.signal??currentReadWork().signal;
      const generation=accountGeneration(user,source);
      const check=()=>{
        lifetime.assertActive();signal?.throwIfAborted();
        if(generation!==accountGeneration(user,source))throw Error('The JanitorAI account changed. Reopen this card.');
      };
      try{
        // Reads can wait for the account. Only queue clicks behind passive
        // work, so a different account change or write cannot be replayed.
        const blocked=()=>heartCheck?busyResources.has('janitor:account-change'):
          busyResources.has('janitor:badge')||busyResources.has('janitor:greetings');
        if(signal&&(heartCheck||wait)){
          check();
          const deadline=Date.now()+30000;
          while(blocked()&&(janitorOwner===null||janitorOwner===user)){
            const remaining=deadline-Date.now();
            if(remaining<=0){
              if(heartCheck)return {available:false,liked:null,count:null,message:'Select the heart to check your JanitorAI like status.'};
              break;
            }
            await waitForHeartCheck(signal,remaining);
            check();
          }
        }
        if(liked!==undefined&&busyResources.has('janitor:greetings'))throw Error('JanitorAI is still loading greetings. Try the heart again shortly.');
        if(liked!==undefined&&busyResources.has('janitor:inspect'))throw Error('Wait for the JanitorAI extraction to finish before changing likes.');
        if(janitorOwner!==null&&janitorOwner!==user)throw Error('The JanitorAI browser is busy. Try again shortly.');
        return await withSlots(['janitor:favorite','janitor:account-change'],async()=>{
          janitorOwner=user;
          const extractor=await extractorFor(user);
          check();
          // A tab and the initial status read can also take time. Honor a
          // dismissal right up to the POST, then let the result settle.
          try{return await extractor.favorite(id,liked,()=>{check();wait?.close();});}
          finally{if(liked!==undefined)previewCache.clear(user,'janitor');}
        });
      }finally{
        wait?.close();
        if(![...jobKinds,'favorite','scan','badge'].some(kind=>busyResources.has('janitor:'+kind)))janitorOwner=null;
      }
    }
    // Heart status loads alongside the preview. Reads can tolerate account
    // changes (SourceAccess discards stale results); writes exclude them.
    const slots=source==='chub'?[prefix+':favorite',...(liked===undefined?[]:[prefix+':account-change'])]:[prefix+':account-change'];
    return withSlots(slots,()=>{
      const access=directSourcesFor(user).access;
      return source==='chub'?access.chubFavorite(id,liked):access.saucepanFavorite(id,liked);
    });
  }
  if(path==='/login-frame')return loginViews.frame(user,body);
  if(path==='/login-input')return loginViews.input(user,body,body?.input).then(()=>({sent:true}));
  if(path==='/login-cancel')return loginViews.cancel(user,body);
  if(path==='/safety')return downloadSafety().view();
  if(path==='/save-safety')return downloadSafety().configure(body?.pacing,body?.source);
  if(path==='/pause-downloads')return downloadSafety().pause(body?.paused,body?.source);
  if(path==='/resume-downloads')return downloadSafety().resume(body?.source);
  if(path==='/janitor-chat-greetings'){
    lifetime.assertActive();assertReadActive();
    const source=janitorUrl(body?.url),requestId=uuid(body?.requestId);
    const scope={user,source:'janitor',id:source.id.toLowerCase(),includeNsfw:false};
    const cached=greetingCache.peek<any>(scope);
    if(cached?.greetingItems?.length&&cached.greetingItems.length>=Math.min(cached.greetingCount,30))return cached;
    const slots=[...accountChangeSlots(user,'janitor'),'janitor:greetings'];
    // This code is returned only before taking the browser or creating a chat.
    // The frontend may wait and retry it without replaying a source-site write.
    if(pendingHeartChecks.size||slots.some(key=>busyResources.has(key)))throw Object.assign(Error('Waiting for the JanitorAI browser…'),{code:'GREETINGS_BUSY'});
    return withSlots(slots,()=>greetingCache.read(scope,async()=>{
      assertReadActive();
      const key=JSON.stringify([user,scope.id]);
      const receipt=greetingRequests.get(key)||{user,requestId};
      greetingRequests.delete(key);greetingRequests.set(key,receipt);
      while(greetingRequests.size>48)greetingRequests.delete(greetingRequests.keys().next().value!);
      const extractor=await extractorFor(user);
      const result=await extractor.chatGreetings(source.url,receipt.requestId,{
        read:()=>readJson(user,'greeting-chats.json',[]),
        write:rows=>writeJson(user,'greeting-chats.json',rows),
      });
      if(!result?.greetingItems?.length)throw Error('JanitorAI did not return any opening greetings.');
      return result;
    },!!cached,currentReadWork().signal));
  }
  if(path==='/janitor-media-badge'){
    lifetime.assertActive();const id=uuid(body?.id);
    if(janitorOwner!==null&&janitorOwner!==user||pendingHeartChecks.size||busyResources.has('janitor:account-change'))return {media:null,deferred:true};
    if(browsingSession?.user!==user)return {media:null,deferred:true,waitingForBrowser:true};
    const cache=janitorMediaCache;
    const media=await cache(JSON.stringify([user,id]),()=>withSlots(['janitor:account-change','janitor:badge'],async()=>{
      janitorOwner=user;
      try{
        const value=await browsingSession!.extractor.mediaBadge(id);
        if(value===null)throw Object.assign(deferredRead(),{waitingForBrowser:true});
        return value;
      }finally{if(![...jobKinds,'favorite','scan'].some(kind=>busyResources.has('janitor:'+kind)))janitorOwner=null;}
    }));
    lifetime.assertActive();
    return {media:cache!==janitorMediaCache?null:media===null?null:observedMedia(user,'janitor',id,media)};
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
    if(busyResources.has(siteKey(user,'chub')+':account-change'))throw Error('Chub account is changing. Retry shortly.');
    lifetime.assertActive();
    return {hasGallery:await directSourcesFor(user).chubGalleries.hasGallery(body.id,body.cover,body.includeNsfw)};
  }
  if(path==='/gallery'){
    if(body?.source==='chub'&&busyResources.has(siteKey(user,'chub')+':account-change'))throw Error('Chub account is changing. Retry shortly.');
    lifetime.assertActive();
    const chub=body.source==='chub';
    if(!chub&&body.source!=='saucepan')throw Error('Unsupported gallery source.');
    const images=chub?await directSourcesFor(user).chubGalleries.gallery(body.id,body.cover,body.includeNsfw):await directSourcesFor(user).saucepan.gallery(body.id,body.includeNsfw);
    lifetime.assertActive();
    return chub||extraGallery(images,body.cover,true)?images:[];
  }
  if(path==='/sign-out')return signOut(user,body?.source);
  if(path==='/chub-link'){lifetime.assertActive();return withSlots(accountChangeSlots(user,'chub'),()=>directSourcesFor(user).access.linkChub(body?.token));}
  if(path==='/accounts')return {accounts:accountsFor(user),datacatClient:await directSourcesFor(user).client.settings()};
  if(path==='/datacat-client'){
    lifetime.assertActive();
    if(body?.action!=='settings')previewCache.clear(user,'datacat');
    const act=()=>directSourcesFor(user).client.action(body?.action,body);
    const result=body?.action==='settings'?await act():await withSlots(accountChangeSlots(user,'datacat'),act);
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
    assertReadActive();
    if(!data?.success||!Array.isArray(data.tags))throw Error('Datacat tags are unavailable. Try again.');
    const result={tags:data.tags.slice(0,100).filter((t:any)=>Number.isSafeInteger(t.id)&&t.id>0&&typeof t.name==='string').map((t:any)=>({value:String(t.id),label:t.name.slice(0,100)}))};
    lifetime.assertActive();tagOptionsCache.set(key,{at:Date.now(),result});while(tagOptionsCache.size>100)tagOptionsCache.delete(tagOptionsCache.keys().next().value!);return result;
  }
  if(path==='/catalog-tags'){
    if(body?.source!=='datacat'||!Array.isArray(body.ids)||!body.ids.length||body.ids.length>4)throw Error('Choose up to four Datacat cards to read tags.');
    lifetime.assertActive();const ids=[...new Set<string>(body.ids.map(uuid))];
    return {cards:await Promise.all(ids.map(id=>tagCache.read(user,id)))};
  }
  if(path==='/catalog-lorebooks'){
    lifetime.assertActive();
    const request=catalogLorebookRequest(body);
    assertReadActive();
    if(busyResources.has(siteKey(user,request.source)+':account-transition'))throw deferredRead();
    const result=await catalogLorebooks.read(user,request);
    lifetime.assertActive();return result;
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
    if(body.kind==='capture'){assertLoreRecoveryIdle(user,id);return discardCapture(user,id);}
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
  if(path.startsWith('/captures/')){const id=safeId(path.slice(10));const capture=readJson<any>(user,`captures/${id}.json`,null);if(!capture)throw Error('Capture not found.');const job=loreRecoveryJob(user,id);const result={...capture,...(job?{loreRecoveryJob:{id:job.id,status:job.status,message:job.message,error:job.error,cancelRequested:job.cancelRequested,recoveryMode:job.recoveryMode}}:{})};return body?.reviewMedia?reviewWithMedia(user,result):result;}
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
    const sites = body.operation === 'accounts-check' ? accountSources : [site];
    const kind = body.operation.split('-').at(-1);
    const kinds = jobKinds.includes(kind) ? [kind] : jobKinds;
    // Account changes need all three slots. A read can overlap the owner's
    // extraction, and independent users never share a running Janitor profile.
    const resources = sites.flatMap(site => kinds.map(kind => siteKey(user,site) + ':' + kind));
    if(body.operation.endsWith('-login')||body.operation==='accounts-check'){
      for(const accountSite of sites)resources.push(siteKey(user,accountSite)+':account-change',siteKey(user,accountSite)+':account-transition',siteKey(user,accountSite)+':scan');
    }
    const readOnly=body.transient===true&&(!!catalog||kind==='info');
    const infoScope=!lorebook&&!chubBook&&!saucepanBook&&!datacatBook&&kind==='info'?{user,source:site,id:infoId||directId!,includeNsfw:readJson<any>(user,'browser-filters.json',{}).includeNsfw===true}:null;
    if(readOnly&&busyResources.has(siteKey(user,site)+':account-transition'))throw Object.assign(Error('The site account is changing.'),{code:'RESOURCE_BUSY'});
    const cachedInfo=infoScope&&body.refresh!==true?previewCache.peek<any>(infoScope):undefined;
    const generation=accountGeneration(user,site);
    if (!cachedInfo&&sites.includes('janitor') && janitorOwner !== null && janitorOwner !== user) throw Error('The JanitorAI browser is busy. Try again shortly.');
    if(site!=='janitor'&&(body.operation.endsWith('-login')||body.operation==='datacat-verify'))resources.push(user+':login-window');
    if(body.transient!==true&&kind!=='inspect')resources.push(user+':foreground');
    if(kind==='inspect'||datacatBook)resources.push('download:'+site);
    if(!cachedInfo&&resources.some(key=>busyResources.has(key)&&!(readOnly&&body.readKey&&body._client&&[siteKey(user,site)+':info',siteKey(user,site)+':browse'].includes(key))))throw Object.assign(Error('Another Character Browser action is running for this source.'),{code:readOnly?'RESOURCE_BUSY':undefined});
    if(cachedInfo)resources.length=0;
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
    const readHandle=readOnly&&body.readKey?processing.begin(user,body._client,body.readKey):undefined;
    jobs.set(job.id,{user,job});holdResources(resources);
    const keepCapture=(capture:any)=>{
      lifetime.assertActive();
      if(job.cancelRequested)return;
      assertDownload();
      if(!(typeof capture.siteTitle==='string'&&capture.siteTitle.trim())&&typeof body.cardName==='string'&&body.cardName.trim())capture.siteTitle=body.cardName.trim();
      if(job.download)job.download.name=captureDisplayName(capture);
      capture.downloadTicket=body.queueTicket;capture.queuedAt=body.queuedAt||job.createdAt;
      writeJson(user,`captures/${capture.id}.json`,capture);job.captureId=capture.id;
      if(site!=='janitor'){job.phase='downloaded';job.message='Waiting for Lumiverse to save…';}
    };
    if (!cachedInfo&&sites.includes('janitor')) janitorOwner = user;
    const run=async()=>{
      if(catalog&&body.refresh===true){
        previewCache.clear(user,site);
        catalogLorebooks.clear(user,site);
        // Drop this user's cached pages for the source together, so refreshed
        // page one is not followed by stale cached pages from the previous list.
        const prefix=user+':'+new URL(catalog.url).origin+'/';
        for(const key of catalogCache.keys())if(key.startsWith(prefix))catalogCache.delete(key);
      }
      const chub=directSourcesFor(user).chub;
      if(cachedInfo){job.info=cachedInfo;}
      else if(body.operation==='accounts-check'){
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
          job.info=await previewCache.read({user,source:directSource,id:directId!,includeNsfw},()=>directSource==='datacat'?sources.datacat.info(directId,includeNsfw,true):sources.saucepan.info(directId,includeNsfw),body.refresh===true,currentReadWork().signal);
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
        job.info=await previewCache.read({user,source:infoSource!,id:infoId,includeNsfw:readJson<{includeNsfw?:boolean}>(user,'browser-filters.json',{}).includeNsfw===true},async()=>infoSource==='chub'?chub.info(infoId):(await extractorFor(user)).info(infoId,message=>{job.message=message;}),body.refresh===true,currentReadWork().signal);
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
      if(readOnly){assertReadActive();if(accountGeneration(user,site)!==generation)throw Error('The site account changed. Reopen this card.');}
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
      job.status=job.cancelRequested?'canceled':job.phase==='downloaded'?'running':'done';
    };
    const execute=()=>((job.download||datacatBook)?runDownload(site,()=>!!job.cancelRequested,async()=>{try{return await run();}catch(error){lifetime.assertActive();throw error;}}):run());
    const completion=runReadWork({priority:readOnly?(kind==='info'?'interactive':'browse'):job.download?'download':'interactive',signal:readHandle?.signal,yieldable:readOnly&&!!catalog},execute).catch(error=>{
      if(readHandle?.signal.aborted){job.status='canceled';return;}
      if(readOnly&&catalog&&error?.code==='READ_DEFERRED'){job.status='deferred';return;}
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
      readHandle?.close();job.finishedAt=Date.now();releaseResources(resources);
      if (![...jobKinds,'favorite','scan'].some(kind => busyResources.has('janitor:' + kind))) janitorOwner = null;
    });
    if(readOnly&&(body.inlineCatalog===true||body.inlineInfo===true||cachedInfo)){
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
export function readyDownloads(user:string){return [...jobs.values()].filter(row=>row.user===user&&row.job.phase==='downloaded').map(row=>({...row.job}));}
export function markSaved(user:string,id:string,receipt:any){const entry=jobs.get(id);if(!entry||entry.user!==user)return;const job=entry.job;if(job.captureId!==receipt.captureId)throw Error('Wrong save receipt');job.saved=receipt.status==='done';job.saveStatus=receipt.status;job.saveError=receipt.error;job.status='done';job.phase=job.saved?'saved':'attention';}

