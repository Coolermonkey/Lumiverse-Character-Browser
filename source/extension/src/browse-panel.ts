import {CardMedia,mediaLabel} from '../shared/media-types';
import {characterSearch,type CharacterLink} from '../shared/character-link';
import {mediaBadgeIcon} from './media-badge-icon';
import {downloadedCardKey} from '../shared/downloaded-cards';
import {createDatacatPortraits} from './datacat-portraits';
import {createDatacatTokenFilter} from './datacat-token-filter';
import type {DatacatTokens} from '../shared/datacat-tokens';
import {createTagPicker} from './tag-picker';
import {compactBrowseControls} from './compact-browse';
import {createVisibleGalleryBadges} from './visible-gallery-badges';
import {sourceName,type Source} from './sources';
import {spinnerSlot,type SpinnerComponents} from './loading-indicator';
import {catalogTags,tagKey,type TagFilter} from '../shared/tags';
export type {Source} from './sources';
export type BrowseOptions={source:Source;feed:string;period:string;search:string;page:number;nsfw:boolean;tags?:TagFilter[];cursor?:string;refresh?:boolean;minTotalTokens?:number};
export const browseKey=(o:any)=>JSON.stringify([o.source||'janitor',o.feed,o.feed==='popular'?'24h':o.period||'24h',o.search||'',!!o.nsfw,(o.tags||[]).map((t:TagFilter)=>t.value).sort(),...(o.source==='datacat'?[o.minTotalTokens??0]:[])]);
function cardCount(count:number){return count+' '+(count===1?'card':'cards');}
export function createBrowserPanel(parent:HTMLElement,source:Source,actions:{openCharacterLink?:(link:CharacterLink)=>void;queue:(o:BrowseOptions)=>void;info:(card:any)=>Promise<void>;inspect:(card:any)=>Promise<void>;busy:()=>boolean;fail:(message:string)=>void;retryStartup?:()=>void;saveDatacatTokens?:(value:DatacatTokens)=>Promise<unknown>;checkDatacatMedia?:(id:string)=>Promise<number|null|undefined>;checkJanitorMedia?:(id:string)=>Promise<number|null|undefined|'idle'>;checkGallery?:(id:number|string,cover:string|string[]|null)=>Promise<boolean|null|undefined>;fetchTags?:(ids:string[])=>Promise<any>;fetchLorebooks?:(ids:string[],signal:AbortSignal)=>Promise<{cards:{id:string;hasLorebook:boolean|null}[];deferred?:boolean}>;fetchTagOptions?:(query:string,signal:AbortSignal)=>Promise<{tags:TagFilter[]}>},components?:SpinnerComponents){
  const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',into:HTMLElement=parent)=>{const n=document.createElement(tag);n.textContent=text;into.append(n);return n;};
  const name=sourceName(source),feedOptions=source==='janitor'?[['trending','Trending'],['popular','Popular']]:source==='datacat'?[['newest','Newest first'],['trending','Highly rated'],['popular','Chat count']]:[['trending','Trending'],['popular','Popular'],['newest','Newest first']];
  if(source!=='datacat')feedOptions.push(['following','Following']);
  let feed=source==='datacat'?'newest':'trending',period='24h',submitted='',loaded=false,page=0,cursor='',loading=false,loadedKey='',includeNsfw=false;let included:TagFilter[]=[];
  let lorebooksOnly=false,lorebookWorker:AbortController|undefined;
  let lorebookPause:'user'|'unavailable'|'repeated'|'budget'|null=null,lorebookUnknownStreak=0,lorebookRepeatedPages=0;
  let draft:{feed:string;period:string;tags:TagFilter[];lorebooksOnly:boolean}|null=null;
  type Row={card:any;tagKeys:Set<string>;known:boolean;failed:boolean;reading:boolean;lorebookFailed:boolean;lorebookReading:boolean;tile:HTMLElement|null};
  let requiredKeys=new Set<string>();
  const rows=new Map<string,Row>();let excluded=new Set<string>(),tagWorkers=0,dead=false,errorMessage='';
  let backgroundPaused=false,lorebookRetry:ReturnType<typeof setTimeout>|undefined;
  let lorebookDeferDelay=1500;
  const workActive=()=>activeView&&!backgroundPaused;
  let activeView=true,setupBlocked=false,startupFailure=false;
  const disabledBeforeSetup=new Map<HTMLInputElement|HTMLButtonElement|HTMLSelectElement,boolean>();
  let downloadedKeys=new Set<string>();
  const galleryChecks=actions.checkGallery||actions.checkDatacatMedia||actions.checkJanitorMedia?createVisibleGalleryBadges(parent,source==='chub'?2:1):null;
  const portraits=createDatacatPortraits(parent,source);
  const pendingPortraits=new Map<HTMLElement,ReturnType<typeof spinnerSlot>>();
  function releaseTile(tile:HTMLElement){
    pendingPortraits.get(tile)?.(false);pendingPortraits.delete(tile);
  }
  function cancelLorebookBatch(){
    clearTimeout(lorebookRetry);lorebookRetry=undefined;lorebookDeferDelay=1500;
    const worker=lorebookWorker;lorebookWorker=undefined;
    if(!worker)return;
    worker.abort();
    for(const row of rows.values())row.lorebookReading=false;
  }
  function clearTiles(){
    cancelLorebookBatch();
    for(const tile of pendingPortraits.keys())releaseTile(tile);
    galleryChecks?.clear();portraits.clear();catalog.replaceChildren();rows.clear();
  }
  let hasMore=false,visibleAtStart=0,goal=20,autoPages=0,tagGeneration=0;
  const blocked=(row:Row)=>{
    // Chub can omit the individual rating even on its server-filtered SFW feed.
    const fromSfwFeed=source==='chub'&&row.card.sfwListing===true;
    if(!includeNsfw&&(row.card.nsfw===true||(row.card.nsfw===null&&!fromSfwFeed)))return true;
    if(lorebooksOnly&&row.card.hasLorebook===false)return true;
    for(const key of row.tagKeys)if(excluded.has(key)&&!requiredKeys.has(key))return true;
    if(row.known)for(const key of requiredKeys)if(!row.tagKeys.has(key))return true;
    return false;
  };
  const needsTags=(row:Row)=>!row.known&&(excluded.size>0||included.length>0);
  const needsLorebooks=(row:Row)=>lorebooksOnly&&typeof row.card.hasLorebook!=='boolean';
  function mergeTags(row:Row,tags:string[],known:boolean){
    for(const tag of tags){
      const key=tagKey(tag);
      if(!row.tagKeys.has(key)){row.card.tags.push(tag);row.tagKeys.add(key);}
    }
    if(known){row.known=true;row.card.tagsKnown=true;row.failed=false;}
  }
  const visibleCount=()=>[...rows.values()].filter(r=>!blocked(r)&&!needsTags(r)&&!needsLorebooks(r)).length;
  const hasLorebookWork=()=>[...rows.values()].some(row=>!blocked(row)&&
    (needsTags(row)?!!actions.fetchTags&&!row.failed:needsLorebooks(row)&&!row.lorebookFailed));
  const lorebookSearching=()=>lorebooksOnly&&!lorebookPause&&workActive()&&!dead&&!errorMessage&&
    (loading||loaded&&(hasLorebookWork()||hasMore&&visibleCount()<goal));
  const controls=el('div');controls.className='browse-controls';
  const toolbar=el('div','',controls);toolbar.className='browse-toolbar';toolbar.id='pulls-options-'+source;
  const filterBody=el('div','',toolbar);filterBody.className='filter-body';
  const sortRow=el('div','',filterBody);sortRow.className='filter-sort-row';
  const sortLabel=el('label','Sort by',sortRow);sortLabel.className='sort-field';
  const sort=el('select','',sortLabel);sort.className='sort-select';sort.setAttribute('aria-label',name+' sort');
  for(const [value,label]of feedOptions)el('option',label,sort).value=value;
  const trending=sort.querySelector<HTMLOptionElement>('option[value="trending"]');
  const chubTrending=source==='chub'?trending:null;
  // The two desktop labels select the existing Janitor feed and period.
  // Keep UI-only values out of requests, pagination and cache keys.
  const weeklyValue='trending-week';
  const weeklyOption=document.createElement('option');
  weeklyOption.value=weeklyValue;weeklyOption.textContent='Trending this week';
  function setDesktop(enabled:boolean){
    if(!compact.setDesktop(enabled))return;
    if(source==='janitor'&&trending){
      trending.textContent=enabled?'Trending today':'Trending';
      if(enabled)trending.after(weeklyOption);else weeklyOption.remove();
    }
    filters();
  }
  sort.onchange=()=>{
    const weekly=source==='janitor'&&!tagsButton.hidden&&sort.value===weeklyValue;
    const nextFeed=weekly?'trending':sort.value;
    if(!feedOptions.some(([value])=>value===nextFeed))return;
    const nextPeriod=source==='janitor'&&!tagsButton.hidden&&nextFeed==='trending'
      ?(weekly?'week':'24h'):(draft?.period??period);
    if(draft){draft.feed=nextFeed;draft.period=nextPeriod;filters();return;}
    if(feed===nextFeed&&period===nextPeriod)return;
    feed=nextFeed;period=nextPeriod;filters();queue();
  };
  const btn=(parent:HTMLElement,label:string,fn:()=>void)=>{const b=el('button',label,parent);b.type='button';b.onclick=fn;return b;};
  const periods=el('div','',sortRow);periods.className='feed-options';periods.setAttribute('role','group');periods.setAttribute('aria-label','Trending period');
  el('span','Time range',periods).className='compact-period-label';
  function selectPeriod(value:string){if(draft){draft.period=value;filters();}else{period=value;filters();queue();}}
  const day=btn(periods,'24h',()=>selectPeriod('24h')),week=btn(periods,'Weekly',()=>selectPeriod('week'));day.setAttribute('aria-label','24 hours');
  const form=el('form','',controls);form.className='search-row';form.setAttribute('role','search');form.setAttribute('aria-label',name+' character search');
  toolbar.before(form);
  const searchField=el('div','',form);searchField.className='search-field';
  const search=el('input','',searchField);search.type='search';search.maxLength=2048;search.placeholder='Search or paste link';search.setAttribute('aria-label','Search '+name+' characters');
  const searchError=el('p','',controls);searchError.className='search-error';searchError.setAttribute('role','alert');searchError.hidden=true;
  search.oninput=()=>{searchError.hidden=true;search.removeAttribute('aria-invalid');};
  const selectedTags=el('div');selectedTags.className='included-tags';selectedTags.setAttribute('aria-label',name+' required tags');
  const tagPicker=createTagPicker(filterBody,selectedTags,source,{fetch:actions.fetchTagOptions,changed:tags=>{
    if(draft){draft.tags=tags;filters();return;}
    included=tags;
    requiredKeys=new Set(tags.map(tag=>tagKey(tag.label)));
    filters();
    queue();
  }});
  const submit=el('button','Search',form);submit.type='submit';submit.className='primary';
  const tokenFilter=source==='datacat'?createDatacatTokenFilter(filterBody,()=>!!draft,()=>{filters();queue();},value=>{
    void actions.saveDatacatTokens?.(value).catch(()=>actions.fail('Datacat’s token filter applies to this visit, but the preference could not be saved.'));
  }):null;
  const lorebookLabel=actions.fetchLorebooks?el('label','',filterBody):null;
  if(lorebookLabel)lorebookLabel.className='lorebook-filter';
  if(lorebookLabel)sortRow.after(lorebookLabel);
  const lorebookFilter=lorebookLabel?el('input','',lorebookLabel):null;
  if(lorebookFilter){
    lorebookFilter.type='checkbox';
    el('span','Only cards with lorebooks',lorebookLabel!);
    lorebookFilter.onchange=()=>{
      if(draft){draft.lorebooksOnly=lorebookFilter.checked;filters();return;}
      lorebooksOnly=lorebookFilter.checked;applyLorebookFilter();
    };
  }
  search.enterKeyHint='search';
  const tagsButton=el('button','Tags',form);tagsButton.type='button';tagsButton.className='desktop-tags';tagsButton.hidden=true;
  tagsButton.setAttribute('aria-controls',toolbar.id);tagsButton.setAttribute('aria-expanded','false');
  const optionsButton=el('button','Filters',form);optionsButton.type='button';optionsButton.className='compact-options';
  optionsButton.setAttribute('aria-controls',toolbar.id);optionsButton.setAttribute('aria-expanded','false');
  function submitSearch(){
    let parsed:ReturnType<typeof characterSearch>;
    try{parsed=characterSearch(search.value);}
    catch(error){searchError.textContent=(error as Error).message;searchError.hidden=false;search.setAttribute('aria-invalid','true');return;}
    compact.close();
    searchError.hidden=true;search.removeAttribute('aria-invalid');
    if(parsed.link&&parsed.link.source!==source){
      if(actions.openCharacterLink)actions.openCharacterLink(parsed.link);
      else{searchError.textContent='Switch to the character’s site to search this link.';searchError.hidden=false;}
      return;
    }
    submitted=parsed.search;search.value=submitted;
    if(chubTrending)chubTrending.textContent=submitted&&!parsed.link?'Most favorited':'Trending';
    filters();
    queue();
  }
  const clear=btn(searchField,'×',()=>{search.value='';submitSearch();});clear.className='clear-search';clear.setAttribute('aria-label','Clear search');clear.hidden=true;
  form.onsubmit=event=>{event.preventDefault();submitSearch();};
  const header=el('div');header.className='results-header';const heading=el('h3','',header);
  const compact=compactBrowseControls(parent,controls,toolbar,optionsButton,{
    canApply:()=>tokenFilter?.valid()??true,
    desktop:{tags:tagsButton,sortRow,tagHeading:tagPicker.heading},
    begin(){
      draft??={feed,period,tags:included,lorebooksOnly};
      if(tagsButton.hidden||tagsButton.getAttribute('aria-expanded')==='true')tagPicker.activate();
      else tagPicker.deactivate();
      filterBody.scrollTop=0;filters();
    },
    end(apply){
      if(!draft)return;
      tagPicker.deactivate();
      const next=draft;draft=null;
      const tokensChanged=apply&&tokenFilter?.apply();
      if(!apply)tokenFilter?.reset();
      const changed=next.feed!==feed||next.period!==period||next.tags!==included;
      const lorebooksChanged=next.lorebooksOnly!==lorebooksOnly;
      if(apply){feed=next.feed;period=next.period;included=next.tags;lorebooksOnly=next.lorebooksOnly;requiredKeys=new Set(included.map(tag=>tagKey(tag.label)));}
      else if(next.tags!==included)tagPicker.restore(included);
      filters();if(apply&&(changed||tokensChanged))queue();
      else if(apply&&lorebooksChanged)applyLorebookFilter();
    }
  });
  header.classList.add('feed-title');
  const followingNote=el('p','Following: cards from creators you follow. Keywords and tags filter the feed pages you load.',header.parentElement!);followingNote.className='muted following-note';followingNote.hidden=true;
  const summary=el('p','',parent);summary.className='muted';summary.setAttribute('aria-live','polite');
  const lorebookSearchActions=el('div');lorebookSearchActions.className='lorebook-search-actions';lorebookSearchActions.hidden=true;
  const stopLorebookSearch=btn(lorebookSearchActions,'Stop searching',()=>pauseLorebookSearch('user'));
  const resumeLorebookSearch=btn(lorebookSearchActions,'Resume search',()=>{
    resetLorebookSearch();paint();loadTags();loadLorebooks();fillPage();
  });
  const catalog=el('div');catalog.className='catalog';catalog.setAttribute('aria-label',name+' cards');
  const placeholders=el('div');placeholders.className='catalog catalog-skeletons';placeholders.setAttribute('aria-hidden','true');placeholders.hidden=true;
  const initialSpinners=Array.from({length:4},()=>{
    const slot=el('span','',el('div','',placeholders));slot.className='catalog-tile-spinner';
    return spinnerSlot(slot,components);
  });
  const more=btn(parent,'Load more cards',()=>{if(!loading&&!waiting&&hasMore&&!(lorebooksOnly&&(lorebookPause||lorebookSearching())))queue(page+1);});more.className='load-more';more.hidden=true;
  const slot=el('span');slot.className='catalog-more-spinner';slot.setAttribute('role','status');slot.setAttribute('aria-label','Loading more cards');
  const spin=spinnerSlot(slot,components);
  let waiting:'initial'|'more'|null=null;
  const existingTiles=new Set<HTMLElement>();
  function syncLoading(){
    placeholders.hidden=waiting!=='initial';
    for(const show of initialSpinners)show(!placeholders.hidden&&activeView);
    const searching=lorebookSearching(),canResume=lorebooksOnly&&!!lorebookPause&&(loading||hasMore||hasLorebookWork());
    stopLorebookSearch.hidden=!searching;resumeLorebookSearch.hidden=!canResume;
    lorebookSearchActions.hidden=!searching&&!canResume;
    more.hidden=!hasMore||waiting!==null||lorebooksOnly&&(searching||canResume);
    more.disabled=loading||waiting!==null;
    spin(waiting==='more'&&activeView);
    catalog.setAttribute('aria-busy',String(loading||waiting!==null));
    if(!waiting)existingTiles.clear();
  }
  const retryTags=btn(parent,'Retry missing tags',()=>{for(const row of rows.values())row.failed=false;void loadTags();});retryTags.hidden=true;
  const retryLorebooks=btn(parent,'Retry lorebook checks',()=>{
    for(const row of rows.values())row.lorebookFailed=false;
    resetLorebookSearch();
    paint();loadLorebooks();fillPage();
  });retryLorebooks.hidden=true;
  const retryPage=btn(parent,'Retry '+name,()=>{
    if(startupFailure&&actions.retryStartup){actions.retryStartup();return;}
    queue(loaded?page+1:1);
  });retryPage.hidden=true;
  function filters(){
    followingNote.hidden=feed!=='following'||!!characterSearch(submitted).link;
    const split=!tagsButton.hidden,shownFeed=draft?.feed??feed,shownPeriod=draft?.period??period;
    const janitorTrending=source==='janitor'&&shownFeed==='trending';
    sort.value=split&&janitorTrending&&shownPeriod==='week'?weeklyValue:shownFeed;
    periods.hidden=split||!janitorTrending;
    day.setAttribute('aria-pressed',String(shownPeriod==='24h'));week.setAttribute('aria-pressed',String(shownPeriod==='week'));
    sortRow.classList.toggle('single-sort',periods.hidden);
    if(lorebookFilter)lorebookFilter.checked=draft?.lorebooksOnly??lorebooksOnly;
    const changed=!!draft&&(draft.feed!==feed||draft.period!==period||JSON.stringify(draft.tags)!==JSON.stringify(included)||draft.lorebooksOnly!==lorebooksOnly);
    const draftStatus=toolbar.querySelector('.filter-draft-status');if(draftStatus)draftStatus.textContent=changed?'Changes not applied':'No changes';
    const tagCount=split&&draft?draft.tags.length:included.length;
    const count=tagCount?' · '+tagCount:'';
    tagsButton.textContent='Tags'+count;
    tagsButton.setAttribute('aria-label',name+' tags, '+tagCount+' selected');
    tagsButton.title=(draft?.tags??included).map(tag=>tag.label).join(', ')||'Filter by tags';
    optionsButton.textContent='Filters'+(split?'':count);
    if(draft)return;
    const label=sort.options[sort.selectedIndex]?.textContent||feed;
    const selection=[label,...(periods.hidden?[]:[period==='week'?'Weekly':'24h']),...(included.length?[included.length+(included.length===1?' tag':' tags')]:[]),...(tokenFilter?.floor()?[tokenFilter.floor()+'+ tokens']:[]),...(lorebooksOnly?['With lorebooks']:[])].join(' · ');
    optionsButton.title=selection;
    optionsButton.setAttribute('aria-label',(split?'Filter ':'Sort & filter ')+name+' cards, '+selection);
  }
  function title(){const label=feedOptions.find(([value])=>value===feed)![1];return submitted?'Search results':source==='janitor'&&feed==='trending'?label+' · '+(period==='week'?'Weekly':'24 hours'):label;}
  function resetLorebookSearch(){lorebookPause=null;lorebookUnknownStreak=0;lorebookRepeatedPages=0;autoPages=0;}
  function pauseLorebookSearch(reason:NonNullable<typeof lorebookPause>){
    if(!lorebooksOnly||dead)return;
    lorebookPause=reason;waiting=null;paint();syncLoading();
  }
  function applyLorebookFilter(){
    resetLorebookSearch();visibleAtStart=0;goal=Math.max(20,visibleCount());
    filters();paint();loadTags();loadLorebooks();fillPage();
  }
  function options(next=1):BrowseOptions{return{source,feed,period:feed==='popular'?'24h':period,search:submitted,page:next,nsfw:includeNsfw,tags:included,cursor:next>1?cursor:undefined,...(tokenFilter&&{minTotalTokens:tokenFilter.floor()})};}
  function queue(next=1,refresh=false,automatic=false){
    if(setupBlocked){setupNeeded();return;}
    loading=true;errorMessage='';retryPage.hidden=true;catalog.setAttribute('aria-busy','true');
    more.disabled=true;clear.hidden=!submitted;heading.textContent=title();
    if(!automatic){
      resetLorebookSearch();
      visibleAtStart=next===1?0:visibleCount();
      goal=visibleAtStart+20;
      waiting=next===1?'initial':'more';
      existingTiles.clear();
      if(waiting==='more')for(const tile of catalog.children)existingTiles.add(tile as HTMLElement);
    }
    if(next===1){
      loaded=false;page=0;cursor='';hasMore=false;tagGeneration++;tagWorkers=0;
      clearTiles();more.hidden=true;retryTags.hidden=true;retryLorebooks.hidden=true;
    }
    syncLoading();
    summary.textContent=automatic?`${cardCount(visibleCount())} shown · Finding more matching cards…`:next>1?'Loading more cards…':'Loading '+title().toLowerCase()+'…';
    if(lorebooksOnly&&loaded)paint();
    actions.queue({...options(next),...(refresh?{refresh:true}:{})});
  }
  function autoFill(){
    if (!loaded || loading || !hasMore || dead || !workActive() || errorMessage) return;
    if(lorebooksOnly&&lorebookPause)return;
    const shown=visibleCount();
    const emptyFilteredPage=shown<=visibleAtStart&&(excluded.size>0||included.length>0||!includeNsfw);
    if(!lorebooksOnly&&source!=='saucepan'&&!included.length&&!emptyFilteredPage)return;
    if(shown>=goal||[...rows.values()].some(r=>!blocked(r)&&((needsTags(r)&&(!lorebooksOnly||!r.failed))||(needsLorebooks(r)&&!needsTags(r)&&!r.lorebookFailed))))return;
    // Seek a useful page of confirmed matches, with a resumable ceiling for
    // sparse feeds. Ordinary browsing retains its existing paging limits.
    const limit=lorebooksOnly?29:source==='janitor'||emptyFilteredPage?3:10;
    if(autoPages<limit){autoPages++;queue(page+1,false,true);}
    else if(lorebooksOnly)pauseLorebookSearch('budget');
    else if(!summary.textContent?.includes('Load more to continue.')) summary.textContent+=' · Few matches. Load more to continue.';
  }
  function fillPage(){
    if(lorebooksOnly&&lorebookPause){waiting=null;syncLoading();return;}
    autoFill();
    if(waiting&&loaded&&!loading&&workActive()&&![...rows.values()].some(row=>!blocked(row)&&((actions.fetchTags&&needsTags(row)&&!row.failed)||(!needsTags(row)&&needsLorebooks(row)&&!row.lorebookFailed)))){
      waiting=null;syncLoading();
    }
    syncLoading();
  }
  function updateBadge(art:HTMLElement,media:number){
    let badge=art.querySelector<HTMLButtonElement>('.media-badge');
    if(!media){badge?.remove();return;}
    if(!badge){
      badge=btn(art,'',()=>{badge!.setAttribute('aria-expanded',String(badge!.getAttribute('aria-expanded')!=='true'));});
      badge.className='media-badge';badge.setAttribute('aria-expanded','false');
      badge.onblur=()=>badge!.setAttribute('aria-expanded','false');
      el('span','',badge);
    }
    const label=mediaLabel(media);
    badge.querySelector('svg')?.remove();badge.prepend(mediaBadgeIcon(parent.ownerDocument,media));
    badge.title=label;badge.setAttribute('aria-label',label);badge.lastElementChild!.textContent=label;
  }
  function updateDownloaded(tile:HTMLElement,card:any){
    const key=downloadedCardKey(source,card),present=!!key&&downloadedKeys.has(key);
    const old=tile.querySelector('.downloaded-badge');
    if(!present){old?.remove();return;}
    if(old)return;
    const badge=el('span','✓',tile.querySelector<HTMLElement>('.catalog-art')!);
    badge.className='downloaded-badge';badge.title='Downloaded';
    badge.setAttribute('role','img');badge.setAttribute('aria-label','Downloaded');
  }
  function tileFor(card:any){
    const tile=document.createElement('article');tile.className='catalog-card';
    const art=el('div','',tile);art.className='catalog-art';
    const applyMedia=(media:number)=>{
      card.mediaBadge=(card.mediaBadge||0)|(card.hasGallery?CardMedia.Gallery:0)|media;
      updateBadge(art,card.mediaBadge);
    };
    const watchDatacat=()=>{
      if(source!=='datacat'||card.mediaBadge===(CardMedia.Both|CardMedia.Page)||dead||!galleryChecks||!actions.checkDatacatMedia||!tile.isConnected||rows.get(card.id)?.tile!==tile)return;
      const check=actions.checkDatacatMedia;
      galleryChecks.watch(tile,()=>check(card.id),applyMedia);
    };
    if(card.avatar||card.thumbnail){
      const img=el('img','',art);img.alt=card.name;img.decoding='async';img.referrerPolicy='no-referrer';
      const slot=el('span','',art);slot.className='catalog-tile-spinner';slot.setAttribute('aria-hidden','true');
      const show=spinnerSlot(slot,components);
      art.setAttribute('aria-busy','true');
      pendingPortraits.set(tile,show);
      portraits.add(tile,img,card.thumbnail,card.avatar||card.thumbnail,()=>{
        if(!pendingPortraits.has(tile))return;
        releaseTile(tile);slot.remove();art.removeAttribute('aria-busy');
        if(waiting==='more'&&tile.parentElement===catalog&&!existingTiles.has(tile)){waiting=null;syncLoading();}
        watchDatacat();
      },()=>show(true));
    }else if(source==='datacat')queueMicrotask(watchDatacat);
    const galleryId=source==='saucepan'?card.galleryLookupId:card.galleryProjectId;
    const canCheck=source==='saucepan'?typeof galleryId==='string':Number.isSafeInteger(galleryId)&&galleryId>0;
    if(canCheck&&galleryChecks&&actions.checkGallery&&!card.hasGallery&&!(card.mediaBadge&CardMedia.Gallery)){
      const check=actions.checkGallery;
      galleryChecks.watch(tile,async()=>{
        const found=await check(galleryId,card.galleryCovers??card.avatar??null);
        return found==null?found:found?CardMedia.Gallery:CardMedia.None;
      },applyMedia);
    }
    if(source==='janitor'&&actions.checkJanitorMedia&&galleryChecks&&!(card.mediaBadge&CardMedia.Chat)){
      galleryChecks.watch(tile,()=>actions.checkJanitorMedia!(card.id),applyMedia);
    }
    updateBadge(art,card.mediaBadge||(card.hasGallery?CardMedia.Gallery:0));
    updateDownloaded(tile,card);
    const title=el('h3','',tile);
    const info=btn(title,card.name,()=>{void actions.info(card).catch(e=>actions.fail(e.message));});info.className='open-card';info.setAttribute('aria-label','Info for '+card.name);
    art.onclick=event=>{if((event.target as Element).closest('.media-badge'))return;info.click();};
    if(card.creator)el('div','By '+card.creator,tile).className='muted';el('p',card.description||'',tile);
    const controls=el('div','',tile);controls.className='card-actions';
    const extract=btn(controls,source==='janitor'?'Extract':'Download',()=>{extract.disabled=true;void actions.inspect(card).catch(e=>actions.fail(e.message)).finally(()=>{extract.disabled=false;});});extract.className='primary';return tile;
  }
  function paint(){
    if(dead)return;let shown=0,hidden=0,checking=0,failed=0,lorebookChecking=0,lorebookFailed=0;const visible:HTMLElement[]=[];
    for(const row of rows.values()){
      const isBlocked=blocked(row),waiting=needsTags(row);
      if(row.failed)failed++;
      if(isBlocked||waiting){row.tile=null;if(isBlocked)hidden++;else checking++;continue;}
      if(needsLorebooks(row)){row.tile=null;if(row.lorebookFailed)lorebookFailed++;else lorebookChecking++;continue;}
      shown++;row.tile??=tileFor(row.card);visible.push(row.tile);
    }
    // Leave unchanged tiles attached: tag batches must not reset focus or scrolling.
    const keep=new Set(visible);
    for(const child of [...catalog.children]){
      const tile=child as HTMLElement;
      if(keep.has(tile))continue;
      galleryChecks?.forget(tile);portraits.forget(tile);releaseTile(tile);tile.remove();
    }
    let next=catalog.firstElementChild;for(const tile of visible){if(tile===next)next=next.nextElementSibling;else catalog.insertBefore(tile,next);}
    if(waiting&&visible.some(tile=>!existingTiles.has(tile))){waiting=null;syncLoading();}
    retryTags.hidden=!failed;
    retryLorebooks.hidden=!lorebookFailed;
    if(errorMessage)summary.textContent=errorMessage;
    else if(loaded){const checkingLabel=lorebookPause||!activeView?'not yet checked for lorebooks':'checking lorebooks';
      const parts=[`${cardCount(shown)} shown`,...(lorebooksOnly?[`${cardCount(rows.size)} scanned`]:[]),...(hidden?[`${hidden} hidden by filters`]:[]),...(checking?[`${checking} ${failed?'waiting for tags (retry available)':'checking tags'}`]:[]),...(lorebookChecking?[`${lorebookChecking} ${checkingLabel}`]:[]),...(lorebookFailed?[`${lorebookFailed} lorebook ${lorebookFailed===1?'check':'checks'} unavailable (retry available)`]:[]),sourceName(source)];
      const linked=!!characterSearch(submitted).link;
      summary.textContent=rows.size||lorebooksOnly?parts.join(' · ')+(linked?' · Character link':submitted?' · matching “'+submitted+'”':'')+(source==='chub'&&feed==='trending'&&submitted&&!linked?' · sorted by favorites':''):feed==='following'?'No matching cards on this feed page. '+(hasMore?'Load more to continue.':'Follow creators on '+name+' or adjust your filters.'):'No cards found. Try different keywords or filters.';
      if((source==='chub'||lorebooksOnly)&&!shown&&hidden&&!checking&&!lorebookChecking&&!lorebookFailed&&!hasMore)summary.textContent+=' · No matches for these filters.';
      if(lorebooksOnly){
        if(lorebookPause&&(loading||hasMore||hasLorebookWork())){
          const reason=lorebookPause==='budget'?'30 source pages searched':lorebookPause==='unavailable'?'8 consecutive lorebook checks unavailable':lorebookPause==='repeated'?'3 pages returned no new cards':'stopped';
          summary.textContent+=` · Search paused (${reason}). Resume search to continue.`;
        }else if(lorebookSearching())summary.textContent+=` · Searching for ${goal} matches…`;
        else if(!hasMore&&!loading&&!hasLorebookWork())summary.textContent+=' · End of results.';
      }
    }
    syncLoading();
  }
  const pendingTags=(row:Row)=>workActive()&&!(lorebooksOnly&&lorebookPause)&&needsTags(row)&&!blocked(row)&&!row.failed&&!row.reading;
  function loadTags(){
    const fetchTags=actions.fetchTags;if(!fetchTags||dead)return;
    const generation=tagGeneration;
    const worker=async()=>{while(!dead&&generation===tagGeneration){const batch=[...rows.values()].filter(pendingTags).slice(0,4);if(!batch.length)break;
      for(const row of batch)row.reading=true;
      let result:any;try{result=await fetchTags(batch.map(r=>r.card.id));}catch{result={cards:[]};}
      if(dead||generation!==tagGeneration)break;
      const discovered:string[]=[];
      for(const row of batch){if(rows.get(row.card.id)!==row)continue;const found=Array.isArray(result?.cards)?result.cards.find((c:any)=>c.id===row.card.id):undefined;
        row.reading=false;
        if(found?.tagsKnown&&Array.isArray(found.tags)){
          const tags=catalogTags(found.tags);mergeTags(row,tags,true);discovered.push(...tags);
        }else row.failed=!row.known;
      }tagPicker.observe(discovered);paint();loadLorebooks();fillPage();
    }};
    // Two independently advancing batches avoid a slow card stalling all tag
    // loading. The host bounds actual source requests across tabs and users.
    while(tagWorkers<2&&[...rows.values()].some(pendingTags)){
      tagWorkers++;void worker().finally(()=>{if(generation===tagGeneration){tagWorkers--;loadTags();}});
    }
  }
  const pendingLorebooks=(row:Row)=>workActive()&&!lorebookPause&&needsLorebooks(row)&&!blocked(row)&&!needsTags(row)&&!row.lorebookFailed&&!row.lorebookReading;
  function loadLorebooks(){
    const fetchLorebooks=actions.fetchLorebooks;
    if(!fetchLorebooks||dead||!workActive()||!lorebooksOnly||lorebookPause||lorebookWorker||lorebookRetry||![...rows.values()].some(pendingLorebooks))return;
    const generation=tagGeneration,worker=new AbortController();
    lorebookWorker=worker;
    void(async()=>{
      while(!dead&&generation===tagGeneration&&workActive()&&lorebooksOnly&&!lorebookPause){
        const batch=[...rows.values()].filter(pendingLorebooks).slice(0,2);if(!batch.length)break;
        for(const row of batch)row.lorebookReading=true;
        let result:Awaited<ReturnType<typeof fetchLorebooks>>|undefined;
        try{result=await fetchLorebooks(batch.map(row=>row.card.id),worker.signal);}catch{}
        if(worker.signal.aborted||dead||generation!==tagGeneration)break;
        if(result?.deferred){
          for(const row of batch)row.lorebookReading=false;
          if(workActive())lorebookRetry=setTimeout(()=>{lorebookRetry=undefined;loadLorebooks();},lorebookDeferDelay);
          lorebookDeferDelay=Math.min(lorebookDeferDelay*2,6000);
          break;
        }
        lorebookDeferDelay=1500;
        for(const row of batch){
          if(rows.get(row.card.id)!==row)continue;
          row.lorebookReading=false;
          const found=Array.isArray(result?.cards)?result.cards.find(card=>card.id===row.card.id):undefined;
          if(typeof row.card.hasLorebook!=='boolean'&&typeof found?.hasLorebook==='boolean')row.card.hasLorebook=found.hasLorebook;
          row.lorebookFailed=typeof row.card.hasLorebook!=='boolean';
          lorebookUnknownStreak=row.lorebookFailed?lorebookUnknownStreak+1:0;
          if(lorebooksOnly&&!lorebookPause&&lorebookUnknownStreak>=8){lorebookPause='unavailable';waiting=null;}
        }
        paint();fillPage();
      }
    })().finally(()=>{
      if(lorebookWorker!==worker)return;
      lorebookWorker=undefined;loadLorebooks();
    });
  }
  function setupNeeded(){
    loading=false;waiting=null;syncLoading();catalog.setAttribute('aria-busy','false');
    if(startupFailure)return;
    errorMessage='';retryPage.hidden=true;summary.textContent='';
  }
  filters();heading.textContent=title();
  return {
    compact,
    setDesktop,
    searchLink(url:string){search.value=url;submitSearch();},
    setSetupBlocked(value:boolean){
      if(setupBlocked===value)return;
      setupBlocked=value;parent.classList.toggle('setup-blocked',value);
      compact.close();controls.classList.remove('tucked');
      // The source picker lives in controls on mobile. Disable only search and
      // filters until browser setup and sign-in are complete. Account options
      // and site switching must remain available.
      for(const group of [form,toolbar,selectedTags])group.inert=value;
      for(const input of [...form.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('input,button,select'),...toolbar.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('input,button,select')]){
        if(value){disabledBeforeSetup.set(input,input.disabled);input.disabled=true;}
        else if(disabledBeforeSetup.has(input))input.disabled=disabledBeforeSetup.get(input)!;
      }
      if(value){search.setAttribute('aria-describedby','janitor-browser-guidance');setupNeeded();}
      else{disabledBeforeSetup.clear();search.removeAttribute('aria-describedby');}
    },
    setDownloaded(keys:Iterable<string>){
      downloadedKeys=new Set(keys);
      for(const row of rows.values())if(row.tile)updateDownloaded(row.tile,row.card);
    },
    loadDatacatTokens(value:unknown){if(tokenFilter?.load(value)){filters();if(loaded||loading)queue();}},
    noteMedia(id:string,media:number,confirmedGallery?:boolean){
      if(!media&&confirmedGallery===undefined)return;
      const row=rows.get(id);if(!row)return;
      if(confirmedGallery!==undefined){
        row.card.hasGallery=confirmedGallery;
        row.card.galleryLookupId=undefined;
        row.card.mediaBadge=(row.card.mediaBadge||0)&~CardMedia.Gallery;
        if(row.tile)galleryChecks?.forget(row.tile);
      }
      row.card.mediaBadge=(row.card.mediaBadge||0)|(row.card.hasGallery?CardMedia.Gallery:0)|media;
      const art=row.tile?.querySelector<HTMLElement>('.catalog-art');
      if(art)updateBadge(art,row.card.mediaBadge);
    },
    load(){if(!dead&&!loaded&&!loading)queue();},
    refresh(){if(!dead)queue(1,true);},
    error(message:string,startup=false){
      startupFailure=startup;parent.classList.toggle('startup-failed',startup);
      summary.classList.toggle('browse-startup-error',startup);retryPage.classList.toggle('browse-startup-retry',startup);
      loading=false;waiting=null;errorMessage=message;syncLoading();retryPage.hidden=false;summary.textContent=message;
    },
    clearStartupError(){
      if(!startupFailure)return;
      startupFailure=false;parent.classList.remove('startup-failed');summary.classList.remove('browse-startup-error');retryPage.classList.remove('browse-startup-retry');setupNeeded();
    },
    setupNeeded,
    setExcludedTags(tags:string[]){
      const next=new Set(tags.map(tagKey));
      const changed=next.size!==excluded.size||[...next].some(k=>!excluded.has(k));
      excluded=next;
      if(changed){resetLorebookSearch();visibleAtStart=0;goal=Math.max(20,visibleCount());}
      paint();void loadTags();loadLorebooks();if(changed)fillPage();
    },
    setIncludeNsfw(value:boolean){const next=value===true;if(next===includeNsfw)return;includeNsfw=next;if(loaded||loading)queue();},
    setActive(value:boolean){activeView=value;if(!value)compact.close();paint();syncLoading();galleryChecks?.setActive(value&&!backgroundPaused);if(value){loadTags();loadLorebooks();fillPage();}},
    setBackgroundPaused(value:boolean){
      if(backgroundPaused===value)return;backgroundPaused=value;
      clearTimeout(lorebookRetry);lorebookRetry=undefined;
      galleryChecks?.setActive(activeView&&!value);
      if(!value&&activeView){loadTags();loadLorebooks();fillPage();}
    },
    wakeMedia(){galleryChecks?.browserReady();},
    wakeBackground(){
      if(dead||!workActive())return;
      galleryChecks?.wake();
      if(lorebookRetry){clearTimeout(lorebookRetry);lorebookRetry=undefined;lorebookDeferDelay=1500;loadLorebooks();}
    },
    dispose(){dead=true;clearTimeout(lorebookRetry);compact.dispose();spin(false);for(const show of initialSpinners)show(false);existingTiles.clear();clearTiles();galleryChecks?.dispose();tagPicker.dispose();},
    show(result:any){
      if(browseKey(result)!==browseKey(options()))return;
      if(result.page===1||loadedKey!==browseKey(result)){tagGeneration++;tagWorkers=0;clearTiles();}
      loaded=true;loading=false;errorMessage='';page=result.page;cursor=result.cursor||'';loadedKey=browseKey(result);catalog.setAttribute('aria-busy','false');
      const before=rows.size;let confirmedListing=false;
      const discovered:string[]=[];for(const card of result.cards){
        const tags=catalogTags(card.tags),known=card.tagsKnown!==false&&(Array.isArray(card.tags)||source!=='datacat');
        const previous=rows.get(card.id);
        if(typeof card.hasLorebook==='boolean'&&(!previous||typeof previous.card.hasLorebook!=='boolean'))confirmedListing=true;
        if(previous){
          if(card.nsfw===true||(previous.card.nsfw!==true&&card.nsfw===false))previous.card.nsfw=card.nsfw;
          if(card.sfwListing===true)previous.card.sfwListing=true;
          if(card.hasLorebook===true||(typeof previous.card.hasLorebook!=='boolean'&&card.hasLorebook===false)){previous.card.hasLorebook=card.hasLorebook;previous.lorebookFailed=false;}
          mergeTags(previous,tags,known);
        }else{
          rows.set(card.id,{card:{...card,tags},tagKeys:new Set(tags.map(tagKey)),known,failed:false,reading:false,lorebookFailed:false,lorebookReading:false,tile:null});
        }
        discovered.push(...tags);
      }
      hasMore=!!result.hasMore;
      if(lorebooksOnly){
        if(confirmedListing)lorebookUnknownStreak=0;
        lorebookRepeatedPages=rows.size===before?lorebookRepeatedPages+1:0;
        if(hasMore&&!lorebookPause&&lorebookRepeatedPages>=3){lorebookPause='repeated';waiting=null;}
      }
      tagPicker.observe(discovered);paint();syncLoading();void loadTags();loadLorebooks();fillPage();
    }
  };
}
