import {disclosureCss} from './reader-layout';
import {createDeveloperSettings,developerSettingsCss} from './developer-settings';
import {createHelperTransport} from './helper-transport';
import {cancelableRead,setJanitorFavorite} from './cancelable-read';
import {loadJanitorGreetings} from './automatic-greetings';
import {createNativePanel} from './native-panel';
import {createBrowseSetup,browseSetupCss} from './browse-setup';
import {createBrowserOnboarding,browserOnboardingCss} from './browser-onboarding';
import {createLoginView,loginViewCss} from './login-view';
import {createChubWarning} from './chub-warning';
import {createDownloadManager,downloadManagerCss,type ManagerRow} from './download-manager';
import {connectionInterrupted,createConnectionRecovery} from './connection-recovery';
import {createDownloadSafetyPanel,downloadSafetyCss,safetyWaitText,type SafetyView} from './download-safety-panel';
import {janitorDownloadUrl} from '../shared/download-safety';
import {CardMedia,extraGallery} from '../shared/media-types';
import {sourceIds as allSources,sourceName,browseOperation,inspectOperation,operationSource} from './sources';
import {createBrowserPanel,browseKey,type Source,type BrowseOptions} from './browse-panel';
import {createPageInfo} from './page-info';
import {loadingCss,spinnerSlot} from './loading-indicator';
import {historyCard} from './history-card';
import {frontendPollDelay,historyState,type HistoryCategory} from './frontend-policies';
import {observePanelVisibility} from './panel-visibility';
import {pageInfoCss} from './page-info-style';
import {createCardReview,reviewIcon} from './card-review';
import {cardReviewCss} from './card-review-style';
import {createFiltersPanel} from './browser-filters';
import {accountErrorMessage,signInError,createAccountPanel,createAccountIndicator,type AccountAction} from './account-panel';
import type {AccountStatus} from '../shared/accounts';
import {datacatAccount,datacatAccountCss} from './datacat-account';
import {workspaceCss,sectionSwitcher,enableTabKeys} from './workspace-design';
import {createDatacatVerification} from './datacat-verification';
import type {SpindleFrontendContext,SpindleModalHandle} from 'lumiverse-spindle-types';
const css=`
#pulls-panel-recent>section{margin-block:20px 28px}#pulls-panel-recent>section>h2{font-size:18px;margin:0}#pulls-panel-recent .history-item{flex-wrap:wrap;gap:6px 10px}#pulls-panel-recent .history-item>div{flex-basis:180px}
#pulls-panel-recent .history-filters{display:flex;flex-wrap:wrap;align-items:center;gap:4px 16px;min-width:0;margin:8px 0;padding:0;border:0}
#pulls-panel-recent .history-filters label{display:inline-flex;align-items:center;gap:6px;min-height:44px;margin:0}
#pulls-panel-recent .history-filters select{width:auto}
.jar-native{font:inherit;color:var(--text-primary,#eee);padding:16px;line-height:1.5;overflow:auto;min-width:0;box-sizing:border-box}.jar-native *{box-sizing:border-box}
.jar-native h2{font-size:21px;margin:0 0 8px;overflow-wrap:anywhere}.jar-native h3{font-size:16px;margin:16px 0 8px}.jar-native p{margin:8px 0 12px}.jar-native .muted{opacity:.75;font-size:13px}
.jar-native label{display:block;margin:10px 0}.jar-native input:not([type=checkbox]),.jar-native select{width:100%;display:block;min-height:46px;background:var(--bg-secondary,#211d29);color:inherit;border:1px solid #ffffff30;border-radius:9px;padding:10px;font:inherit}
.jar-native button{font:inherit;min-height:44px;padding:9px 14px;border:1px solid #ffffff30;border-radius:9px;background:var(--bg-secondary,#292334);color:inherit;cursor:pointer}.jar-native button.primary{background:#8056bc;color:#fff}.jar-native button:disabled{opacity:.5;cursor:wait}
.jar-native .row{display:flex;flex-wrap:wrap;gap:9px;margin:12px 0}.jar-native .status{white-space:pre-wrap;overflow-wrap:anywhere;background:#9470c51f;border-radius:9px;padding:12px;margin:12px 0}.jar-native .error{background:#cb574126;color:#ffbaa8}
.jar-native summary{cursor:pointer;min-height:40px;padding:9px 0;overflow-wrap:anywhere}.jar-native details{border-bottom:1px solid #ffffff20}.jar-native pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;font-size:14px;max-height:340px;overflow:auto;border-left:2px solid #9470c5;padding:10px;margin:6px 0 14px}
.jar-native .check{display:flex;align-items:flex-start;gap:10px;min-height:44px}.jar-native input[type=checkbox]{width:20px;height:20px;flex-shrink:0;accent-color:#a17bdb}.jar-native img{max-width:120px;max-height:160px;object-fit:cover;border-radius:9px;float:right;margin:0 0 12px 14px}
.jar-native :focus-visible{outline:2px solid #b69ae0;outline-offset:3px}.jar-native [hidden]{display:none!important}.jar-native .review-footer{position:sticky;bottom:0;background:var(--bg-primary,#18141f);padding:12px 0;margin-top:16px;border-top:1px solid #ffffff20;clear:both}
.jar-native .catalog{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(155px,100%),1fr));gap:12px;margin:12px 0}.jar-native .catalog-card{min-width:0;border:1px solid #ffffff25;border-radius:10px;padding:10px;overflow-wrap:anywhere}.jar-native .catalog-card img{float:none;margin:0;width:100%;max-width:none;max-height:none;aspect-ratio:4/5;object-fit:cover}.jar-native .catalog-card h3{margin:8px 0}.jar-native .catalog-card p{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;font-size:13px}.jar-native .catalog-card button{width:100%;padding:8px 4px}.jar-native .catalog-card a{display:block;color:#c5a6ef;margin:8px 0;font-size:13px}
.jar-native .catalog-art{position:relative}
.jar-native .downloaded-badge{position:absolute;top:5px;left:5px;z-index:2;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;border:1px solid #9ce8b7;background:#16733e;color:#fff;font-size:20px;font-weight:800;line-height:1;box-shadow:0 1px 5px #0008;user-select:none}
.jar-native .catalog-art:has(.downloaded-badge):not(:has(img)){min-height:38px}
.jar-native .catalog-art:empty{display:none}.jar-native .catalog-card .media-badge{position:absolute;inset:4px 4px auto auto;width:auto;min-height:36px;min-width:36px;padding:4px 7px;border:1px solid #ffffff45;border-radius:8px;background:#19171ddd;color:white;line-height:1.25}.jar-native .media-badge span{display:none;font-size:12px;margin-inline-start:5px}.jar-native .media-badge[aria-expanded=true] span{display:inline}.jar-native .catalog-card .media-badge:only-child{position:static;float:right}
.jar-native .feed-options{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0}.jar-native .feed-options button[aria-pressed=true]{background:#8056bc;border-color:#b99cde;color:white}.jar-native .feed-heading{font-size:18px}.jar-native .catalog[aria-busy=true]{min-height:70px}
.jar-native.pulls-workspace{padding:0;display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden}.jar-native .pulls-top{flex:none;padding:12px 16px 0;border-bottom:1px solid #ffffff20;background:var(--bg-primary,#15121c)}
.jar-native .source-tabs{display:flex;gap:6px;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:thin}.jar-native .source-tabs button{flex:1 0 auto;min-width:100px;border-color:transparent;background:transparent;border-radius:9px 9px 0 0;font-size:14px}.jar-native .source-tabs [aria-selected=true]{background:#9470c526;color:#d5b8ff;border-bottom:3px solid #a77fdd}
.jar-native .source-tabs small{display:block;font-size:0.78em;line-height:1.2;font-weight:normal}
.jar-native .source-tabs .filter-tab{position:relative;flex:0 0 46px;min-width:46px;padding:7px;font-size:24px;line-height:1}.jar-native .filter-controls{margin:16px 0;padding:0;border:0;min-width:0}.jar-native .filter-controls legend{font-weight:600;font-size:16px}.jar-native .excluded-tags{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}.jar-native .tag-chip{font-size:13px;background:#9470c526;overflow-wrap:anywhere;max-width:100%}.jar-native .filter-add{display:flex;align-items:flex-end;gap:8px;margin:16px 0}.jar-native .filter-add label{flex:1;min-width:0;margin:0;font-size:13px}.jar-native .filter-add input{margin-top:5px}.jar-native .tag-choices{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(200px,100%),1fr));gap:4px 16px}.jar-native .tag-choices .check{margin:0;align-items:center;overflow-wrap:anywhere}.jar-native .filter-save-status{font-size:13px;color:var(--text-secondary,#c5b1e2)}
.jar-native .source-panel{overflow:auto;flex:1;min-height:0;padding:16px;overscroll-behavior:contain;scrollbar-gutter:stable}.jar-native .account{margin-bottom:16px}.jar-native .account summary{font-size:13px;opacity:.8}
.jar-native .browse-toolbar{display:flex;align-items:center;flex-wrap:wrap;gap:8px 16px}.jar-native .browse-toolbar .feed-options{margin:0}.jar-native .browse-toolbar label{margin:0;font-size:12px;display:flex;gap:7px;align-items:center;min-width:0;max-width:100%}.jar-native .browse-toolbar select{width:auto;min-width:0;max-width:100%;padding:8px;min-height:44px}.jar-native .browse-toolbar .sort-select{min-width:150px}.jar-native .browse-toolbar .lorebook-filter{min-height:44px;cursor:pointer}
.jar-native .search-row{position:relative;display:flex;gap:8px;margin:12px 0}.jar-native .search-row input:not([type=checkbox]){flex:1;min-width:0}.jar-native .results-header{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:12px}.jar-native .results-header h3,.jar-native .results-header h2{margin:0}.jar-native .results-header button{background:transparent;font-size:13px}.jar-native .catalog{grid-template-columns:repeat(auto-fill,minmax(min(190px,100%),1fr))}.jar-native .catalog-card{display:flex;flex-direction:column;background:#ffffff04}.jar-native .catalog-card h3{font-size:15px;line-height:1.35}.jar-native .catalog-card p{margin:8px 0}.jar-native .catalog-card a{margin-top:auto;padding-top:8px}.jar-native .load-more{display:block;margin:18px auto;width:min(100%,320px)}
.jar-native .history-item{display:flex;align-items:center;gap:12px;padding:14px 0;border-bottom:1px solid #ffffff20}.jar-native .history-item>div{min-width:0;flex:1}.jar-native .history-item h3{margin:0;overflow-wrap:anywhere}.jar-native .history-item p{margin:5px 0}.jar-native .status:empty{display:none}
.jar-native .search-field{position:relative;flex:1;min-width:0}.jar-native .search-field input{padding-right:44px}.jar-native .search-field input::-webkit-search-cancel-button{display:none}.jar-native .clear-search{position:absolute;right:1px;top:1px;width:42px;padding:0;background:transparent;border:0;font-size:22px}
.jar-native .card-actions{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:auto;padding-top:12px}.jar-native .card-actions a,.jar-native .card-actions button{display:flex;align-items:center;justify-content:center;min-width:0;min-height:44px;padding:8px 4px;font:inherit;font-size:14px;line-height:1.3;text-align:center;white-space:nowrap}.jar-native .card-actions a{margin:0;border:1px solid #ffffff30;border-radius:9px;background:var(--bg-secondary,#292334);color:inherit;text-decoration:none}
.jar-native.info-popup{overflow:hidden}.jar-native .info-scroll{max-height:min(65dvh,650px,max(80px,calc(100dvh - 230px)));overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere;padding:2px 8px 12px 2px}.jar-native .info-footer{margin:12px 0 0;padding-top:12px;border-top:1px solid #ffffff20}.jar-native .info-tags{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 16px}.jar-native .info-tags span{background:#9470c526;border-radius:12px;padding:3px 9px;font-size:12px}.jar-native .page-content{clear:both;overflow-wrap:anywhere}.jar-native .page-content img{float:none;display:block;margin:12px auto;max-width:100%;max-height:1200px;height:auto}.jar-native .page-content pre{overflow:auto;max-height:none}.jar-native .page-content table{max-width:100%;display:block;overflow:auto}.jar-native .page-content a{color:#c5a6ef}

.jar-native .included-tags{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.jar-native .content-setting{align-items:center}.jar-native .content-setting input{width:24px;height:24px}.jar-native .source-panel .search-row>.primary{flex:none}
.jar-native .account-card{display:flex;flex-direction:column;min-width:0;padding:14px;border:1px solid #ffffff25;border-radius:12px;background:#9470c50c;overflow-wrap:anywhere}.jar-native .account-card h3{margin:0 0 6px}.jar-native .account-card p{font-size:13px;margin:6px 0}.jar-native .account-card button{margin-top:auto;align-self:flex-start;max-width:100%;font-size:13px;padding:8px 12px}.jar-native .account-card[data-state=signed_in]{border-color:#8dc7a94d}.jar-native .account-card[data-state=expired],.jar-native .account-card[data-state=verification_required]{border-color:#e5a47770}
@media(max-width:540px){.jar-native .source-panel{padding:12px}.jar-native .pulls-top{padding:8px 8px 0}.jar-native .source-tabs button{padding:9px 5px;font-size:13px}.jar-native .catalog{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.jar-native .catalog-card{padding:8px}.jar-native .catalog-card h3{font-size:14px}.jar-native .feed-options button{padding:8px 11px}.jar-native .search-row{flex-wrap:wrap}.jar-native .search-row input:not([type=checkbox]){flex-basis:60%}}
`;
export function setup(ctx:SpindleFrontendContext){
  return setupWorkspace(ctx,{showDatacat:false});
}

// Only setup is exported by the extension entry point. Keep all integrations
// available to the regression suite while Datacat is out of beta navigation.
export function setupWorkspace(ctx:SpindleFrontendContext,{showDatacat}:{showDatacat:boolean}){
  const sourceIds=allSources.filter(site=>showDatacat||site!=='datacat');
  const tab=ctx.ui.registerDrawerTab({id:'pulls',title:'Character Browser',shortName:'Cards',description:'Browse JanitorAI, Chub.ai and Saucepan. Review cards and save them with lorebooks in Lumiverse.',keywords:[...sourceIds.map(sourceName),'lorebooks','JAR','extract','import','browse'],iconSvg:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 6v9m-4-4 4 4 4-4M7 18h10"/></svg>'});
  // The host's tab mount has a height, but the extension-owned wrapper does not.
  // Complete that height chain so our contained panels have a real scroll range.
  Object.assign(tab.root.style,{height:'100%',minHeight:'0',overflow:'hidden'});
  // A restored drawer can already be selected before onActivate subscribes.
  const panelVisibility=observePanelVisibility(tab.root,()=>{
    if(!disposed&&!opened&&panelVisibility.visible())activatePulls();
  });
  const removeStyle=ctx.dom.addStyle(css+disclosureCss+developerSettingsCss+loginViewCss+pageInfoCss+datacatAccountCss+workspaceCss+cardReviewCss+downloadSafetyCss+downloadManagerCss+loadingCss+browserOnboardingCss+browseSetupCss);const root=document.createElement('div');root.className='jar-native';tab.root.append(root);
  const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',parent:HTMLElement=root)=>{const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;};
  let disposed=false,activeJob:string|null=null,importId:string|null=null,polling=false,pollFailed=false,starting=false,initialized=false,modal:SpindleModalHandle|null=null,reviewId:string|null=null,receiptBox:HTMLElement|null=null;
  let syncReviewControls:((receipt:any)=>void)|null=null;
  let infoPopup:ReturnType<typeof createPageInfo>|null=null,infoJob:string|null=null;
  const helperTransport=createHelperTransport(ctx);
  let connectionGeneration=0;
  const startupTimeout=5000;
  async function request(command:string,args:any={},timeout?:number,signal?:AbortSignal){
    const generation=connectionGeneration;
    try{
      const result=await helperTransport.request(command,args,timeout,signal);
      if((command==='job'||command==='start'||command==='helper-status')&&typeof result?.error==='string')result.error=accountErrorMessage(result.error);
      if((result?.operation||args.operation)?.endsWith?.('-login')&&typeof result?.error==='string')result.error=signInError(result.error);
      if(command==='janitor-chat-greetings')resourcesFreed();
      if((command==='card-favorite'||command==='catalog-lorebooks')&&args.source==='janitor'&&!result?.deferred)browsers.janitor.wakeMedia();
      if(['catalog-lorebooks','janitor-media-badge','chub-gallery-badge','saucepan-gallery-badge'].includes(command)&&result?.deferred!==true)resourcesFreed();
      return result;
    }catch(error){
      if(command==='janitor-chat-greetings'&&(error as any)?.code!=='GREETINGS_BUSY')resourcesFreed();
      if(signal?.aborted)throw error;
      if(!disposed&&generation===connectionGeneration&&connectionInterrupted(error))recovery.interrupt();
      if(error instanceof Error)error.message=accountErrorMessage(args.operation?.endsWith?.('-login')?signInError(error.message):error.message);
      throw error;
    }finally{
      if(['gallery','tag-options','card-favorite','sign-out','chub-link','cancel-read'].includes(command))resourcesFreed();
    }
  }
  root.classList.add('pulls-workspace');
  const top=el('div');top.className='pulls-top';
  const destinations=el('div','',top);destinations.className='workspace-tabs';destinations.setAttribute('role','tablist');destinations.setAttribute('aria-label','Character Browser');
  const browseTab=el('button','Browse',destinations);browseTab.type='button';browseTab.id='pulls-tab-browse';browseTab.setAttribute('role','tab');browseTab.setAttribute('aria-controls','pulls-browser');
  const browserPane=el('section');browserPane.id='pulls-browser';browserPane.setAttribute('role','tabpanel');browserPane.setAttribute('aria-labelledby',browseTab.id);
  const sourceBar=el('div','',browserPane);sourceBar.className='site-switcher';
  const sourceLabel=el('label','Source',sourceBar);sourceLabel.className='site-select';
  const picker=el('select','',sourceLabel);picker.setAttribute('aria-label','Card source');
  const tabs=el('div','',sourceBar);tabs.className='source-tabs';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Card sources');
  const browsePages=el('div','',browserPane);browsePages.className='browse-pages';
  const accountDropdown=el('section','',browsePages);
  const indicator=createAccountIndicator(sourceBar,accountDropdown,source=>{
    accountPanel.select(source);
    void readAccounts(true);
  },()=>{
    accountPanel.clearToken();
    if(accountCheckPending){accountCheckPending=false;accountPanel.checkState(null);}
    cancelWaitingAccount();
  });
  const status=el('div','',top);status.className='status';status.hidden=true;status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  let statusTimer:ReturnType<typeof setTimeout>|undefined;
  const say=(text:string,error=false)=>{if(error&&connectionInterrupted({message:text}))return;clearTimeout(statusTimer);status.hidden=!text;status.textContent=text;status.className='status'+(error?' error':'');if(text&&!error)statusTimer=setTimeout(()=>{if(!disposed)status.hidden=true;},8000);};
  const downloadManager=createDownloadManager(root,{pause:async()=>{acceptSafety(await request('pause-downloads',{paused:!safety?.paused}));wakePoll();},review:async()=>{const next=pendingReviews()[0];if(next)await review(next.id);},reconnect:()=>recovery.retry(),error:message=>say(message,true)});
  const recovery=createConnectionRecovery(()=>helperTransport.request('state',{reconnect:true},startupTimeout),state=>{
    connectionGeneration++;downloadManager.setConnection(state);
    if(state!=='connected'){
      needsState=true;pollFailed=true;
      for(const read of reads.values())read.resumed=true;
      helperTransport.interruptReads();showQueue();
      if(state==='failed'&&!browseReady)showStartupError('Couldn’t connect to Character Browser. Retry to load cards.');
    }
  },state=>{
    pollFailed=false;needsState=false;
    wakeReads();
    if(!initialized)void initialize(state);
    else{
      // Finish checking a known foreground job, including a cancellation whose reply was lost.
      if(activeJob)syncDownloads(state);else restoreDownloads(state);
      if(opened&&isBrowser(selectedTab))browsers[selectedTab].load();
      void readAccounts();refreshRecent();void flushBrowse();void flushInfo();wakePoll();
    }
  });
  const queueErrors=el('details','',top);queueErrors.hidden=true;
  const errorHeading=el('summary','',queueErrors),errorList=el('ul','',queueErrors);
  errorList.style.maxHeight='18vh';errorList.style.overflowY='auto';
  function downloadError(name:string,message:string){
    el('li',name+' — '+message,errorList);
    if(errorList.children.length>10)errorList.firstElementChild?.remove();
    errorHeading.textContent='Download issues ('+errorList.children.length+')';queueErrors.hidden=false;
  }
  const button=(parent:HTMLElement,text:string,action:()=>Promise<any>,primary=false)=>{const b=el('button',text,parent);b.type='button';if(primary)b.className='primary';b.onclick=async()=>{b.disabled=true;try{await action();}catch(e){say((e as Error).message,true);if(receiptBox)receiptBox.textContent=(e as Error).message;}finally{if(!disposed)b.disabled=false;}};return b;};
  type View=Source|'recent'|'filters';
  const panels={} as Record<View,HTMLElement>,tabButtons={} as Record<View,HTMLButtonElement>;
  let selectedTab:View='janitor',lastSource:Source='janitor',opened=false,pendingChubSelection=false,browseReady=false;
  let initializing=false,startupFailed=false,deferredState:any,retryAfterSetup=false;
  function retryFailedStartup(){
    if(disposed||!startupFailed||initializing)return;
    if(recovery.active)recovery.retry();else void initialize();
  }
  const chubWarning=createChubWarning(ctx,()=>selectTab('chub'));
  const isBrowser=(view:View):view is Source=>sourceIds.includes(view as Source);
  const pendingBrowse=new Map<Source,BrowseOptions>();let activeBrowse:BrowseOptions|null=null;
  type ReadJob={signal?:AbortSignal;offAbort?:()=>void;readKey?:string;refresh?:boolean;id?:string;options?:BrowseOptions;card?:any;popup?:ReturnType<typeof createPageInfo>;resumed?:boolean;detail?:{resolve:(info:any)=>void;reject:(error:Error)=>void}};
  type ActiveRead=ReadJob & {source:Source;resume?:()=>void;starting?:boolean;checking?:boolean;retryDelay?:number;timer?:ReturnType<typeof setTimeout>};
  const reads=new Map<string,ActiveRead>();
  let capacityWakeQueued=false;
  function resourcesFreed(){
    if(disposed||capacityWakeQueued)return;
    capacityWakeQueued=true;
    queueMicrotask(()=>{
      capacityWakeQueued=false;if(disposed||recovery.active)return;
      // Account transitions first, then requested details, then automatic work.
      void flushAccountAction();void flushAccountCheck();
      for(const read of [...reads.values()].sort((a,b)=>Number(!!b.popup)-Number(!!a.popup)))if(!read.id)read.resume?.();
      void flushInfo();void drainDownloads();syncBackground();
      for(const source of sourceIds)browsers[source]?.wakeBackground();
      void flushBrowse();
    });
  }
  const browseKeyFor = (source:Source) => source + ':browse';
  const infoKeyFor = (source:Source) => source + ':info';
  let pendingInfo: {refresh?:boolean;source:Source; card:any; popup:ReturnType<typeof createPageInfo>} | null = null;
  let foregroundOperation: string | null = null;
  function canRead(source:Source){
    if(!sourceIds.includes(source)||onboarding.blocked())return false;
    if(starting)return false;
    if(source==='janitor'&&browseSetup.blocked())return false;
    if(accountCheckPending)return false;
    if(source==='chub'&&!showNsfwImages&&!chubWarning.accepted())return false;
    if(pendingAccount?.source===source||runningAccount?.source===source)return false;
    if (!activeJob) return true;
    if (!foregroundOperation || foregroundOperation === 'accounts-check') return false;
    return foregroundOperation === inspectOperation(operationSource(foregroundOperation)) || operationSource(foregroundOperation) !== source;
  }
  const tabIds=[...sourceIds,'recent','filters'] as const;
  for(const source of tabIds){const name=source==='recent'?'History':source==='filters'?'Settings':sourceName(source);
    const site=isBrowser(source);
    if(site)el('option',name+(source==='datacat'?' · Experimental':''),picker).value=source;
    const b=el('button',source==='recent'?'History':name,site?tabs:destinations);b.type='button';b.id='pulls-tab-'+source;b.setAttribute('role','tab');b.setAttribute('aria-controls','pulls-panel-'+source);tabButtons[source]=b;
    if(source==='datacat'){
      const label=el('small','Experimental',b);
      label.id=b.id+'-status';
      b.setAttribute('aria-label',name);
      b.setAttribute('aria-describedby',label.id);
    }
    if(source==='filters'){b.title='Character Browser settings';b.setAttribute('aria-label','Settings');b.className='filter-tab';b.replaceChildren();const gear=el('span','⚙︎',b);gear.setAttribute('aria-hidden','true');}
    const panel=el('section','',site?browsePages:root);panel.className='source-panel';panel.id='pulls-panel-'+source;panel.tabIndex=0;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',b.id);panels[source]=panel;
    b.onclick=()=>selectTab(source);
  }
  enableTabKeys(destinations);enableTabKeys(tabs);
  picker.onchange=()=>selectTab(picker.value as Source);
  browseTab.onclick=()=>selectTab(lastSource);
  let loginView:ReturnType<typeof createLoginView>|null=null;
  const start=async(operation:string,args:any={})=>{
    if(activeJob||starting)throw Error('A Character Browser action is still running.');
    starting=true;accountPanel.busy(true);
    const login=operation.endsWith('-login');
    let opening:ReturnType<typeof createLoginView>|undefined,canceled=false;
    let cancelSession:((reopen?:boolean)=>Promise<void>)|undefined;
    try{
      // Show one dialog immediately. A cancellation before the helper replies
      // still owns the late session and must close it without painting a frame.
      if(login&&!args.desktopLogin&&ctx.ui.showModal){
        indicator.close(true);loginView?.finish();
        opening=loginView=createLoginView(ctx,operationSource(operation),null,{
          request,onEnded:wakePoll,cancel:async reopen=>{
            canceled=true;
            if(cancelSession)await cancelSession(reopen);
          }
        });
      }
      const job=await request('start',{operation,...((login||operation==='datacat-verify')?{remoteLogin:true}:{}),...args});
      if(disposed){if(job.loginView)void cancelLogin(job.loginView).catch(()=>{});return;}
      if(job.loginView){
        cancelSession=async reopenEmail=>{
          if(activeJob!==job.id)return;
          loginView=null;
          if(reopenEmail&&!disposed){if(selectedTab==='janitor')indicator.open();pendingAccount={source:'janitor',kind:'login'};}
          clearCancelRetry();
          try{await cancelLogin(job.loginView);}
          catch{
            if(disposed||activeJob!==job.id)return;
            if(selectedTab===operationSource(operation))indicator.open();
            const retry=el('div','Could not confirm sign-in cancellation. ',accountPanel.feedback);
            retry.setAttribute('role','alert');accountPanel.feedback.prepend(retry);
            const button=el('button','Retry cancel',retry);button.type='button';
            button.onclick=async()=>{
              if(button.disabled||activeJob!==job.id)return;
              button.disabled=true;
              try{await cancelLogin(job.loginView);retry.remove();}
              catch{button.disabled=false;}
            };
            cancelRetry=retry;
          }
        };
        if(opening){if(!canceled)opening.connect(job.loginView);}
        else{
          indicator.close(true);loginView?.finish();
          loginView=createLoginView(ctx,operationSource(operation),job.loginView,{request,cancel:cancelSession,onEnded:wakePoll});
        }
      }else if(opening){opening.finish();loginView=null;}
      acceptQueue(job.queue);
      if(job.safetyWait){acceptSafety(job.safety);return job;}
      if(job.queueChanged)return job;
      activeJob=job.id;foregroundOperation=operation;
      if(operation.endsWith('-info'))infoJob=job.id;
      if(canceled&&cancelSession)void cancelSession();
      say(login?'':job.message||'Starting…');wakePoll();return job;
    }catch(error){
      if(opening){
        opening.finish();loginView=null;
        if(disposed||canceled)return;
        if(selectedTab===operationSource(operation))indicator.open();
      }
      throw error;
    }finally{starting=false;resourcesFreed();if(!disposed)accountPanel.busy(!!activeJob);}
  };
  async function cancelLogin(access:any){try{await request('login-cancel',access);}finally{if(!disposed)wakePoll();}}
  const browsers={} as Record<Source,ReturnType<typeof createBrowserPanel>>;
  let showNsfwImages=false;
  let verificationPopup:ReturnType<typeof createDatacatVerification>|null=null;
  type Download={source:Source;target:string;key:string;name:string;ticket:string;resumeCount?:number;canceling?:boolean};
  let waiting:Download[]=[],queueRevision=-1,claiming='',closingVerification=false;
  const pausedTickets=new Set<string>(),downloads=new Map<Source,ActiveDownload&{key?:string}>();
  let draining=false,safety:SafetyView|null=null,safetyReceived=0,safetyReadAt=0;
  const safetyNow=()=>safety?safety.now+Date.now()-safetyReceived:Date.now();
  function acceptSafety(value:SafetyView){if(disposed||!value?.sites||safety&&value.revision<safety.revision)return;safety=value;safetyReceived=Date.now();safetyPanel.show(value);showQueue();}
  async function readSafety(force=false){if(!force&&Date.now()-safetyReadAt<1200)return;safetyReadAt=Date.now();try{acceptSafety(await request('safety'));}catch(error){safety=null;safetyPanel.error((error as Error).message);showQueue();}}
  const pendingKeys=new Set<string>();
  let enqueueTail=Promise.resolve();
  function acceptQueue(queue:{revision:number;waiting:Download[];batch?:any}|undefined){
    if(!queue||queue.revision<=queueRevision)return;
    queueRevision=queue.revision;if(queue.batch!==undefined)downloadBatch=queue.batch;
    waiting=queue.waiting.map(item=>({...item,canceling:cancelRequests.has(item.ticket)}));
    showQueue();
  }
  let current:{source:Source;key:string;name:string}|null=null,needsState=false;
  const busyStart=(message:string)=>/another .*action|browser is busy|Character Browser is busy/i.test(message);
  type ActiveDownload={id:string;source:Source;name:string;ticket?:string;queuedAt?:number;phase?:string;captureId?:string;canceling?:boolean};
  let observed:ActiveDownload|null=null,verification:ActiveDownload|null=null;
  const downloadChecks=new Map<string,{checking:boolean;timer?:ReturnType<typeof setTimeout>}>();
  // A state/list request started before acknowledgement may arrive afterward.
  const completedDownloads=new Set<string>();
  let downloadBatch:any=null,managerLoaded=false,hadActivity=false,sessionFinished=false;
  const trackedReviews=new Set<string>();
  function pendingReviews(){const saving=new Set([...downloads.values(),...serverActive].filter(row=>row.phase==='saving').map(row=>row.captureId));return captures.filter(card=>!card.corrupt&&card.reviewable!==false&&!saving.has(card.id)&&['ready','partial','interrupted','failed','review'].includes(card.status||'ready')).sort((a,b)=>(a.queuedAt||a.ts)-(b.queuedAt||b.ts));}
  function showQueue(){
    const live=new Map(serverActive.map(job=>[job.id,job]));for(const job of downloads.values())live.set(job.id,job);
    if(verification)live.set(verification.id,verification);
    const saving=captures.filter(card=>card.status==='running'&&!Array.from(live.values()).some(job=>job.captureId===card.id)),busy=live.size+waiting.length+saving.length>0,reviews=pendingReviews();
    if(busy)hadActivity=true;else if(hadActivity){sessionFinished=true;hadActivity=false;}
    for(const card of reviews)trackedReviews.add(card.id);
    const rows:ManagerRow[]=[],usedTickets=new Set<string>(),usedJobs=new Set<string>(),usedCards=new Set<string>();
    const make=(entry:any):ManagerRow=>{
      const queued=waiting.find(item=>item.ticket===entry.ticket),job=Array.from(live.values()).find(item=>item.id===entry.jobId||item.ticket&&item.ticket===entry.ticket),card=captures.find(item=>item.id===entry.captureId||item.downloadTicket&&item.downloadTicket===entry.ticket);
      if(entry.ticket)usedTickets.add(entry.ticket);if(job)usedJobs.add(job.id);if(card)usedCards.add(card.id);
      const row:ManagerRow={key:entry.ticket||entry.jobId||entry.captureId,name:entry.name,source:entry.source,state:'done',status:'Finished'};
      if(queued){row.state='queued';row.status=pausedTickets.has(queued.ticket)?'Could not start':live.size&&Array.from(live.values()).some(job=>job.source===queued.source)?'Waiting for '+sourceName(queued.source):safetyWaitText(safety,queued.source,safetyNow());if(row.status==='Ready')row.status=queued.resumeCount?'Resuming after interruption':'Queued';if(queued.canceling)row.status='Cancellation pending';
        row.cancel=()=>cancelWaiting(queued);
        if(waiting[0]?.ticket!==queued.ticket)row.prioritize=async()=>{const result=await request('prioritize-download',{ticket:queued.ticket});acceptQueue(result.queue);wakePoll();};
        if(pausedTickets.has(queued.ticket))row.retry=async()=>{pausedTickets.delete(queued.ticket);await drainDownloads();};
      }else if(job){row.state=job.phase==='saving'?'saving':'active';row.status=job.id===verification?.id?'Waiting for verification':job.canceling?'Canceling':row.state==='saving'?'Saving to Lumiverse':'Downloading';if(!job.canceling&&row.state!=='saving')row.cancel=async()=>{if(job.id===verification?.id)verificationPopup?.dismiss();else await cancelJob(job.id);};
      }else if(card){
        row.status=card.status==='done'?'Saved to Lumiverse':card.status==='running'?'Saving to Lumiverse':card.status==='canceled'?'Canceled':card.status==='ready'?'Ready to review':'Needs attention';row.state=card.status==='done'?'done':card.status==='running'?'saving':card.status==='canceled'?'canceled':card.status==='ready'?'ready':'failed';
        if(reviews.some(item=>item.id===card.id)){row.review=()=>review(card.id);if(card.status==='ready')row.cancel=()=>discard(card.id);}
      }else if(entry.status==='queued'||entry.status==='running'){
        row.state=entry.status==='queued'?'queued':'active';row.status=entry.status==='queued'?'Queued':'Starting download';
      }else if(entry.status==='canceled'){row.state='canceled';row.status='Canceled';}else if(entry.status==='failed'||entry.error){row.state='failed';row.status='Download failed';}
      return row;
    };
    const batchItems=downloadBatch?.items||[];
    for(const card of [...reviews,...saving].filter(card=>!batchItems.some((item:any)=>item.captureId===card.id||item.ticket===card.downloadTicket)))rows.push(make({captureId:card.id,name:card.name,source:card.source}));
    // A review can finish after a different batch has started, including one
    // restored on this device. Keep its actual outcome for the completion signal.
    let savedReview=false;
    for(const id of trackedReviews){
      const card=captures.find(item=>item.id===id);
      if(card?.status==='done'){savedReview=true;sessionFinished=true;}
      if(!card||card.status==='done'||card.status==='canceled')trackedReviews.delete(id);
    }
    if(busy||sessionFinished||reviews.length)for(const item of batchItems)rows.push(make(item));
    for(const job of live.values())if(!usedJobs.has(job.id))rows.push(make({...job,jobId:job.id}));
    for(const item of waiting)if(!usedTickets.has(item.ticket))rows.push(make(item));
    const terminal=batchItems.filter((item:any)=>!waiting.some(row=>row.ticket===item.ticket)&&!Array.from(live.values()).some(row=>row.id===item.jobId||row.ticket===item.ticket)).length;
    const active=rows.filter(row=>row.state==='active'||row.state==='saving').length,queued=rows.filter(row=>row.state==='queued').length;
    downloadManager.show({rows,active,waiting:queued,completed:terminal,total:Math.max(batchItems.length,active+queued),reviews:reviews.length,paused:!!safety?.paused,finished:!busy&&(sessionFinished||reviews.length>0),savedReview,loaded:managerLoaded,offline:pollFailed});
    if(selectedTab==='recent')renderHistory();
  }
  async function discard(id:string){await request('cancel-extraction',{kind:'capture',id});if(reviewId===id)modal?.dismiss();await loadList();}
  async function drainDownloads(){
    if(disposed||recovery.active||!initialized||draining||needsState||!safety||safety.paused||accountCheckPending)return;
    draining=true;
    try{for(const source of [...new Set(waiting.map(item=>item.source))]){
      if(disposed||recovery.active||needsState||!safety||safety.paused||accountCheckPending)break;
      const site=safety.sites[source];
      if(pendingAccount?.source===source||runningAccount?.source===source||downloads.has(source)||site.paused||site.reason||site.nextAt>safetyNow()||source==='datacat'&&verificationPopup)continue;
      const item=waiting.find(row=>row.source===source);
      if(!item||item.canceling||pausedTickets.has(item.ticket))continue;
      claiming=item.ticket;showQueue();syncBackground();
      try{
        const job=await request('start',{operation:inspectOperation(source),cardName:item.name,...(source==='janitor'?{url:item.target}:{path:item.target}),queueTicket:item.ticket});
        if(disposed)return;
        acceptQueue(job.queue);
        if(job.safetyWait)acceptSafety(job.safety);
        else if(job.queueChanged)needsState=true;
        else {downloads.set(source,{...item,id:job.id});pollDownloads();await readSafety(true);}
      }catch(error){
        if(disposed)return;
        const message=(error as Error).message;
        if(busyStart(message)||(error as any).retryable)needsState=true;
        else{pausedTickets.add(item.ticket);downloadError(item.name,message);say(message,true);}
      }finally{claiming='';if(!disposed){showQueue();syncBackground();void flushBrowse();}}
    }}finally{draining=false;}
  }
  // Each download owns its status timer, just like catalog reads. Account,
  // safety, history and other sites' requests must not delay completion.
  function pollDownloads(wake=false){
    if(disposed||recovery.active)return;
    for(const download of downloads.values()){
      if(completedDownloads.has(download.id))continue;
      let check=downloadChecks.get(download.id);
      if(!check){check={checking:false};downloadChecks.set(download.id,check);void checkDownload(download,check);}
      else if(wake||!check.checking&&!check.timer)void checkDownload(download,check);
    }
  }
  async function checkDownload(download:ActiveDownload,check:{checking:boolean;timer?:ReturnType<typeof setTimeout>}){
    const current=()=>!disposed&&downloadChecks.get(download.id)===check&&downloads.get(download.source)?.id===download.id&&!completedDownloads.has(download.id);
    if(check.checking)return;
    clearTimeout(check.timer);check.timer=undefined;
    if(!current()){if(downloadChecks.get(download.id)===check)downloadChecks.delete(download.id);return;}
    if(recovery.active)return;
    check.checking=true;
    try{
      let job:any;
      try{job=await request('job',{id:download.id});}
      catch(error){if((error as any).code==='DOWNLOAD_JOB_MISSING'||String((error as Error).message).includes('no longer available'))job={status:'failed',error:(error as Error).message};else throw error;}
      if(!current())return;
      if(job.status==='running'){
        Object.assign(downloads.get(download.source)!,{canceling:!!job.cancelRequested,phase:job.phase,captureId:job.captureId});
        showQueue();return;
      }
      const verify=showDatacat&&download.source==='datacat'&&job.status==='failed'&&job.verificationRequired===true&&typeof job.retryPath==='string';
      const acknowledged=verify?null:await request('ack-job',{id:download.id});
      if(disposed)return;
      completedDownloads.add(download.id);
      while(completedDownloads.size>128)completedDownloads.delete(completedDownloads.values().next().value!);
      if(downloads.get(download.source)?.id===download.id)downloads.delete(download.source);
      serverActive=serverActive.filter(item=>item.id!==download.id);
      if(acknowledged)acceptQueue(acknowledged.queue);
      if(acknowledged?.resumed||acknowledged?.recovered){say(acknowledged.resumed?download.name+' will resume automatically.':'');await loadList();await readSafety(true);return;}
      if(verify&&!verificationPopup)verifyExtraction(job.retryPath,download.id,download.name);
      else if(job.status==='failed'){downloadError(download.name,job.error||'Extraction failed.');void readAccounts();}
      else if(job.status==='canceled')say(download.name+' canceled.');
      else if(job.saveError)downloadError(download.name,job.saveError);
      else if(job.captureId)say('');
      await loadList();
      await readSafety(true);
    }catch(error){
      if(!disposed&&!connectionInterrupted(error))say((error as Error).message,true);
    }finally{
      check.checking=false;
      if(current()){
        if(!recovery.active)check.timer=setTimeout(()=>void checkDownload(download,check),1500);
      }else if(downloadChecks.get(download.id)===check){downloadChecks.delete(download.id);resourcesFreed();}
      if(!disposed){showQueue();syncBackground();void flushBrowse();void flushInfo();void drainDownloads();void flushAccountAction();void flushAccountCheck();}
    }
  }
  function verifyExtraction(path:string,jobId:string,name:string){
    if(disposed)return;
    indicator.challenge(true);
    verificationPopup?.dismiss();
    verification={id:jobId,source:'datacat',name};let retried=false;
    const popup=createDatacatVerification(ctx,{
      request:(action,args)=>request('datacat-client',{action,...args}),refresh:readAccounts,
      retry:async()=>{indicator.challenge(false);acceptQueue((await request('ack-job',{id:jobId}))?.queue);downloads.delete('datacat');await readSafety(true);await inspectCard('datacat',{path,name});retried=true;},
      closed:()=>{if(verificationPopup===popup){
        verificationPopup=null;verification=null;
        if(!activeJob&&!starting)current=null;
        if(!retried&&!disposed&&!starting){
          closingVerification=true;needsState=true;
          void cancelJob(jobId).then(()=>request('ack-job',{id:jobId})).then(result=>acceptQueue(result?.queue)).catch(error=>say(error.message,true)).finally(()=>{closingVerification=false;if(!disposed)wakePoll();});
        }
        if(!disposed){showQueue();void drainDownloads();}
      }}
    });verificationPopup=popup;
  }
  async function inspectCard(source:Source,card:any){
    const raw=String((source==='janitor'?card.url:card.path)||'').trim();
    const target=source==='janitor'?janitorDownloadUrl(raw):raw;
    if(!target)throw Error('Choose a card or paste a character URL.');
    const busy=!!(activeJob||starting||current||pendingKeys.size||waiting.some(item=>!item.canceling)||verificationPopup||needsState);
    const key=source+'/'+target.toLowerCase(),name=String(card.name||target);
    if([...downloads.values()].some(item=>item.key===key)||pendingKeys.has(key)||waiting.some(item=>item.key===key)){say(name+' is already in the download queue.');return;}
    const ticket=Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
    pendingKeys.add(key);
    const save=enqueueTail.then(()=>{if(!disposed)return request('enqueue-download',{source,target,name,ticket});});
    enqueueTail=save.then(()=>{},()=>{});
    const result=await save.finally(()=>pendingKeys.delete(key));
    if(disposed)return;
    acceptQueue(result.queue);
    if(result.duplicate)say(name+' is already in the download queue.');
    else say('');
    await drainDownloads();
  }
  function noteInfoMedia(source:Source,info:any){
    if(!sourceIds.includes(source))return;
    if(source==='saucepan'&&typeof info.includeNsfw==='boolean'&&info.includeNsfw!==showNsfwImages){
      browsers[source].noteMedia(info.mediaCardId,info.mediaBadge&CardMedia.Chat);
      return;
    }
    const gallery=source==='saucepan'&&info.galleryId==null?info.hasGallery:undefined;
    browsers[source].noteMedia(info.mediaCardId,info.mediaBadge,gallery);
  }
  let previewSource:Source|null=null,activityRevision=0,handoff=false;
  function syncBackground(){
    for(const source of sourceIds)browsers[source]?.setBackgroundPaused(!panelVisibility.visible()||!canRead(source));
  }
  function publishActivity(active:boolean){
    if(!previewSource)return;
    const source=previewSource,revision=++activityRevision;
    // Activity is advisory. A lost acknowledgement must not block a read
    // or trigger connection recovery for a healthy drawer.
    void helperTransport.request('processing-activity',{source,active,revision},5000).catch(()=>{});
  }
  function cancelRead(key:string,read:ActiveRead){
    if(reads.get(key)===read)reads.delete(key);
    clearTimeout(read.timer);read.offAbort?.();read.detail?.reject(Error('This read was canceled.'));
    if(read.readKey)void request('cancel-read',{readKey:read.readKey}).catch(()=>{});
    resourcesFreed();
  }
  async function openInfo(source:Source,card:any){
    if(!sourceIds.includes(source))return;
    if(source==='chub'&&!showNsfwImages&&!chubWarning.request(()=>{void openInfo(source,card);}))return;
    handoff=true;infoPopup?.dismiss();handoff=false;infoJob=null;previewSource=source;publishActivity(true);
    const load=async(refresh=false)=>{ pendingInfo={source,card,popup,refresh}; await flushInfo(); };
    const includeNsfw=showNsfwImages;
    const heartLifetime=new AbortController();
    let greetingRequestId:string|undefined;
    const popup=createPageInfo(ctx,card,source,{extract:()=>inspectCard(source,card),retry:()=>load(true),includeNsfw,
      favorite:['saucepan','chub','janitor'].includes(source)?{
        read:()=>source==='janitor'
          ?cancelableRead(request,()=>ctx.uuid.v4(),'card-favorite',{source,id:card.id},heartLifetime.signal)
          :request('card-favorite',{source,id:card.id}),
        set:liked=>source==='janitor'
          ?setJanitorFavorite(request,()=>ctx.uuid.v4(),card.id,liked,heartLifetime.signal)
          :request('card-favorite',{source,id:card.id,liked}),
      }:undefined,
      loadLorebook:['janitor','chub','saucepan','datacat'].includes(source)?(id,kind,signal)=>new Promise((resolve,reject)=>{
        if(disposed||infoPopup!==popup){reject(Error('This card preview is closed.'));return;}
        void startRead(source,source==='datacat'?'datacat-lorebook-info':source==='saucepan'?'saucepan-lorebook-info':source==='chub'?'chub-lorebook-info':kind==='script'?'janitor-script-info':'janitor-lorebook-info',source!=='janitor'?{path:card.path||card.id,bookId:id}:{url:card.url,...(kind==='script'?{scriptId:id}:{bookId:id})},{popup,card,signal,detail:{resolve,reject}}).catch(reject);
      }):undefined,
      loadGreetings:source==='janitor'?(signal)=>{
        if(!ctx.uuid)throw Error('Update Lumiverse to use its frontend UUID helper.');
        greetingRequestId??=ctx.uuid.v4();
        return loadJanitorGreetings(request,()=>ctx.uuid.v4(),card.url,greetingRequestId,signal);
      }:undefined,
      loadGallery:async(id,cover,signal)=>{
      const rows=await cancelableRead(request,()=>ctx.uuid.v4(),'gallery',{source,id,cover},signal);
      const images=source==='saucepan'&&!includeNsfw?rows.filter((image:any)=>!image.nsfw):rows;
      if(!disposed&&includeNsfw===showNsfwImages&&infoPopup===popup&&extraGallery(images,cover,true))browsers[source].noteMedia(card.id,CardMedia.Gallery);
      return images;
    },access:source==='datacat'?{label:'Verify downloads',run:async()=>{
      if(linkedAccount?.hosted()){popup.dismiss();selectTab('datacat');indicator.open();await linkedAccount.verify();}
      else await start('datacat-verify',{path:card.path});
    }}:undefined,closed:()=>{heartLifetime.abort();if(infoPopup===popup){for(const [key,read]of reads)if(read.popup===popup)cancelRead(key,read);infoPopup=null;infoJob=null;pendingInfo=null;resourcesFreed();if(!handoff){publishActivity(false);previewSource=null;syncBackground();void flushBrowse();}}}});infoPopup=popup;syncBackground();
    try{await load();}catch(e){popup.error((e as Error).message);}
  }
  for(const source of sourceIds)browsers[source]=createBrowserPanel(panels[source],source,{
    openCharacterLink:link=>{
      if(!sourceIds.includes(link.source))return;
      // Queue first so accepting a source warning or finishing sign-in resumes
      // this lookup, rather than loading that site's default feed.
      browsers[link.source].searchLink(link.url);
      selectTab(link.source,false);
      void flushBrowse();
    },
    busy:()=>reads.has(browseKeyFor(source))||!canRead(source),
    retryStartup:()=>{if(recovery.active)recovery.retry();else void initialize();},
    fail:message=>say(message,true),
    info:card=>openInfo(source,card),
    inspect:card=>inspectCard(source,card),
    checkGallery:source==='chub'||source==='saucepan'?async(id,cover)=>!canRead(source)||source==='chub'&&!onboarding.ready()?undefined:await request(source+'-gallery-badge',{id,cover,includeNsfw:showNsfwImages}).then(result=>result.deferred?undefined:result.hasGallery??null):undefined,
    checkDatacatMedia:source==='datacat'?async id=>!canRead(source)?undefined:(await request('datacat-media-badge',{id})).media??null:undefined,
    checkJanitorMedia:source==='janitor'?async id=>{
      // Inactive sources retain queued refreshes until selected. Those queues
      // and unrelated source reads must not starve visible Janitor badges.
      if(!canRead(source)||reads.has(browseKeyFor(source))||pendingBrowse.has(source))return undefined;
      const result=await request('janitor-media-badge',{id});
      return result.waitingForBrowser?'idle':result.deferred===true?undefined:result.media??null;
    }:undefined,
    fetchTags:source==='datacat'?ids=>request('catalog-tags',{source:'datacat',ids}):undefined,
    fetchLorebooks:(ids,signal)=>cancelableRead(request,()=>ctx.uuid.v4(),'catalog-lorebooks',{source,ids},signal),
    saveDatacatTokens:value=>request('save-filters',{datacatTokens:value}),
    fetchTagOptions:source==='datacat'?(query,signal)=>cancelableRead(request,()=>ctx.uuid.v4(),'tag-options',{source,query},signal):undefined,
    queue:options=>{
      if(disposed)return;
      const reading=reads.get(browseKeyFor(source))?.options;
      if(!options.refresh&&reading&&browseKey(reading)===browseKey(options)&&reading.page===options.page&&!pendingBrowse.get(source)?.refresh){pendingBrowse.delete(source);return;}
      const obsolete=reads.get(browseKeyFor(source));
      if(obsolete?.options&&(options.refresh||browseKey(obsolete.options)!==browseKey(options)||obsolete.options.page!==options.page))cancelRead(browseKeyFor(source),obsolete);
      pendingBrowse.set(source,options);
      if(startupFailed&&!initializing){
        startupFailed=false;
        if(recovery.active)recovery.retry();else void initialize();
      }else queueMicrotask(()=>{void flushBrowse();});
    }
  },ctx.components);
  let accountCheckPending=false;
  let janitorSetupBlocked=true;
  const setupRoot=document.createElement('section');browsers.janitor.compact.header.after(setupRoot);
  const browseSetup=createBrowseSetup(setupRoot,request,{
    login:async()=>{indicator.open();await requestAccountAction('janitor','login');},
    setup:()=>{selectTab('filters');onboarding.highlight();},
    status:value=>{nativePanel.update(value);onboarding.update(value);},
    changed:()=>{
      const blocked=browseSetup.blocked(),resume=janitorSetupBlocked&&!blocked;janitorSetupBlocked=blocked;
      browsers.janitor.setSetupBlocked(blocked);indicator.browserRequired(browseSetup.browserMissing());
      if(blocked&&!startupFailed&&!reads.has(browseKeyFor('janitor')))browsers.janitor.setupNeeded();
      else queueMicrotask(()=>{
        if(resume&&opened&&browseReady&&!startupFailed&&!pendingBrowse.has('janitor')&&!reads.has(browseKeyFor('janitor')))browsers.janitor.load();
        void flushBrowse();
      });
    }
  });
  browsers.janitor.setSetupBlocked(true);indicator.browserRequired(true);
  const helperPane=document.createElement('section'),preferencesPane=document.createElement('section'),safetyPane=document.createElement('section'),developerPane=document.createElement('section');
  sectionSwitcher(panels.filters,'Settings sections',[['Browsing',preferencesPane],['Safety',safetyPane],['Extractor',helperPane],['Developer',developerPane]]);
  const developerSettings=createDeveloperSettings(developerPane,request);
  const onboarding=createBrowserOnboarding(root,panels.filters,request,finished=>{
    if(finished&&!disposed){
      // The first state read can precede the native permission grant. A ready
      // browser alone doesn't restore filters, jobs or the account queue.
      if(initializing&&!browseReady)retryAfterSetup=true;
      else if(startupFailed)retryFailedStartup();
      else if(browseReady&&onboarding.ready())void readAccounts();
    }
    queueMicrotask(()=>{if(!disposed){void browseSetup.refresh();void flushBrowse();}});
  },showDatacat);
  const activityTimer=setInterval(()=>{if(disposed)return;syncBackground();if(infoPopup&&panelVisibility.visible())publishActivity(true);},5000);
  const nativePanel=createNativePanel(helperPane,request,()=>{void initialize();},value=>browseSetup.update(value));
  const safetyPanel=createDownloadSafetyPanel(safetyPane,{refresh:()=>readSafety(true),change:async(command,args)=>{acceptSafety(await request(command,args));wakePoll();}},sourceIds);
  const accountStates=new Map<Source,string>();
  function refreshSources(sources:Iterable<Source>){if(!disposed)for(const source of sources)browsers[source]?.refresh();}
  function showAccounts(accounts:AccountStatus[],force?:Source){
    if(!Array.isArray(accounts)||disposed)return;
    const changed=new Set<Source>(force?[force]:[]);
    for(const account of accounts){
      if(!sourceIds.includes(account.source))continue;
      const state=JSON.stringify([account.state,account.username||'']);
      if(accountStates.has(account.source)&&accountStates.get(account.source)!==state)changed.add(account.source);
      accountStates.set(account.source,state);
      if(account.source==='janitor')browseSetup.account(account.state);
    }
    accountPanel.show(accounts);indicator.show(accounts);refreshSources(changed);
  }
  let accountRead=0;
  let pendingAccount:AccountAction|null=null,runningAccount:AccountAction|null=null;
  let cancelRetry:HTMLElement|null=null;
  function clearCancelRetry(){cancelRetry?.remove();cancelRetry=null;}
  function cancelWaitingAccount(){
    if(pendingAccount)accountPanel.action(pendingAccount.source);
    pendingAccount=null;accountPanel.waiting(null);resourcesFreed();
  }
  function accountWaitReason(action:AccountAction){
    const source=action.source;
    if(recovery.active)return 'when the connection returns';
    if(!browseReady)return 'when Character Browser is ready';
    if(starting||runningAccount)return 'when the current Character Browser action finishes';
    if(activeJob&&(action.kind==='login'||!foregroundOperation||foregroundOperation==='accounts-check'||operationSource(foregroundOperation)===source)){
      if(foregroundOperation==='accounts-check')return 'after the account check finishes';
      if(foregroundOperation?.endsWith('-login'))return 'when the previous sign-in finishes or expires';
      return 'when the current Character Browser action finishes';
    }
    if([...reads.values()].some(read=>read.source===source&&(read.id||read.starting)))return 'after the current card request finishes';
    if(downloads.has(source)||waiting.some(item=>item.ticket===claiming&&item.source===source))return 'after the current download finishes';
    return '';
  }
  async function flushAccountAction(){
    if(!pendingAccount||disposed)return;
    const action=pendingAccount;
    if(selectedTab!==action.source||!indicator.isOpen()){cancelWaitingAccount();return;}
    const reason=accountWaitReason(action);
    if(reason){accountPanel.action(action.source,action.kind,true);accountPanel.waiting(action,reason);return;}
    pendingAccount=null;runningAccount=action;
    accountPanel.waiting(null);accountPanel.action(action.source,action.kind);
    try{
      if(action.kind==='login')await start(action.source+'-login',action.desktop?{desktopLogin:true}:{});
      else{
        const status=await request('sign-out',{source:action.source});
        if(disposed)return;
        accountRead++;
        if(action.source==='datacat'){linkedAccount?.reset();indicator.challenge(false);}
        showAccounts([status],action.source);
        void readAccounts();
      }
    }catch(error){if(!disposed)accountPanel.error((error as Error).message);}
    finally{
      runningAccount=null;resourcesFreed();
      if(!disposed){accountPanel.action(action.source);void flushAccountAction();void flushAccountCheck();void flushBrowse();void flushInfo();}
    }
  }
  function requestAccountAction(source:Source,kind:AccountAction['kind'],desktop=false){
    if(kind==='login'&&source!=='datacat'&&!onboarding.ready()){indicator.close();onboarding.open();return Promise.resolve();}
    pendingAccount={source,kind,desktop};
    retryFailedStartup();
    const result=flushAccountAction();
    if(pendingAccount&&!recovery.active)wakePoll();
    return result;
  }
  const accountPanel=createAccountPanel(accountDropdown,{
    login:(source,desktop)=>requestAccountAction(source,'login',desktop),signOut:source=>requestAccountAction(source,'logout'),
    cancelWaiting:cancelWaitingAccount,check:async()=>{
      accountCheckPending=true;accountPanel.checkState('queued');retryFailedStartup();await flushAccountCheck();
    },linkChub:async token=>{
      const action:AccountAction={source:'chub',kind:'login'},reason=accountWaitReason(action);
      if(reason)throw Error('Connect your Chub.ai token '+reason+'. It has not been submitted.');
      runningAccount=action;
      try{const status=await request('chub-link',{token});if(disposed)return;accountRead++;showAccounts([status],'chub');void readAccounts();}
      finally{runningAccount=null;resourcesFreed();if(!disposed){void flushAccountAction();void flushAccountCheck();void flushBrowse();void flushInfo();void drainDownloads();}}
    }
  },sourceIds);
  const linkedAccount=accountPanel.datacatBox&&datacatAccount(accountPanel.datacatBox,(action,args)=>request('datacat-client',{action,...args}),readAccounts,{separateSignOut:true,onLeaseNeeded:indicator.leaseNeeded,onVerified:()=>indicator.challenge(false),onAccessChanged:()=>refreshSources(['datacat'])});
  let accountReadTask:Promise<void>|undefined;
  function readAccounts(sharePending=false){
    if(sharePending&&accountReadTask)return accountReadTask;
    const seq=++accountRead;
    const task=request('accounts').then(data=>{
      if(disposed||seq!==accountRead)return;
      const client=ctx.client?.getInfo?.();
      const local=['localhost','127.0.0.1','[::1]'].includes(document.location.hostname);
      accountPanel.desktopAvailable(data.desktopLogin===true&&!client?.isMobile&&(client?.kind==='desktop'||local));
      if(linkedAccount&&data.datacatClient){linkedAccount.show(data.datacatClient);accountPanel.datacatMethod(data.datacatClient.independent||data.datacatClient.configured);}
      showAccounts(data.accounts);
    }).catch(e=>{if(!disposed&&seq===accountRead){indicator.unavailable();accountPanel.error(e.message);}})
      .finally(()=>{if(accountReadTask===task)accountReadTask=undefined;});
    accountReadTask=task;return task;
  }
  async function flushAccountCheck(){
    if(disposed||!initialized||needsState||recovery.active||!indicator.isOpen()||!accountCheckPending)return;
    if([...reads.values()].some(read=>read.id||read.starting)||downloads.size||claiming||pendingAccount||runningAccount||starting||activeJob)return;
    accountCheckPending=false;accountPanel.checkState('running');
    try{await start('accounts-check');}catch(e){accountPanel.error((e as Error).message);accountPanel.checkState(null);}
  }
  const filterPanel=createFiltersPanel(preferencesPane,{save:(excludedTags,includeNsfw)=>request('save-filters',{excludedTags,includeNsfw}),changed:(tags,includeNsfw)=>{showNsfwImages=includeNsfw;for(const source of sourceIds){browsers[source].setIncludeNsfw(includeNsfw);browsers[source].setExcludedTags(tags);}},saved:()=>refreshSources(sourceIds),retryLoad:()=>{void initialize();}});
  async function flushInfo(){
    if(!pendingInfo||disposed||recovery.active)return;
    const {source,card,popup,refresh}=pendingInfo;
    if(!canRead(source)||reads.has(infoKeyFor(source)))return;
    pendingInfo=null;
    try { await startRead(source,source+'-info',{url:card.url,path:card.path,refresh},{popup,card,refresh}); }
    catch(error){if(infoPopup===popup){if(connectionInterrupted(error)){pendingInfo={source,card,popup,refresh};if(!recovery.active)void flushInfo();}else popup.error((error as Error).message);}}
  }
  async function startRead(source:Source,operation:string,args:any,options:ReadJob){
    const key=options.popup?infoKeyFor(source):browseKeyFor(source);
    const read:ActiveRead={...options,source,readKey:ctx.uuid?.v4()??'read-'+Date.now()+'-'+Math.random().toString(36).slice(2)};
    if(options.popup&&reads.has(key))cancelRead(key,reads.get(key)!);
    if(reads.has(key))throw Error('This page is still loading.');
    reads.set(key,read);
    const abort=()=>cancelRead(key,read);
    options.signal?.addEventListener('abort',abort,{once:true});read.offAbort=()=>options.signal?.removeEventListener('abort',abort);
    const fail=(error:Error)=>{
      if(disposed||reads.get(key)!==read)return;
      reads.delete(key);read.offAbort?.();resourcesFreed();
      if(read.detail)read.detail.reject(error);
      else if(read.popup&&infoPopup===read.popup)read.popup.error(error.message);
      else if(read.options)browsers[source].error(error.message);
    };
    // Completion signals wake these immediately. Backoff is only a fallback
    // for work on another client or a missed completion, not the normal path.
    const schedule=()=>{
      clearTimeout(read.timer);const delay=read.retryDelay??1500;
      read.retryDelay=Math.min(delay*2,6000);
      read.timer=setTimeout(()=>{void attempt().catch(fail);},delay);
    };
    const attempt=async()=>{
      let reconnect=false;
      if(disposed||reads.get(key)!==read||read.starting)return;
      if(options.signal?.aborted){abort();return;}
      // A scheduled retry may outlive the tab that requested it. Park it
      // alongside new searches so a replacement query can supersede it.
      if(options.options&&(!panelVisibility.visible()||!opened||selectedTab!==source)){
        clearTimeout(read.timer);read.offAbort?.();reads.delete(key);
        if(!pendingBrowse.has(source))pendingBrowse.set(source,options.options);
        return;
      }
      // Connection/account contention is queued work, not a failed attachment.
      if(recovery.active||!canRead(source)){schedule();return;}
      try{
        read.starting=true;
        const job=await request('start',{...args,operation,transient:true,readKey:read.readKey,...(options.options?{inlineCatalog:true}:{inlineInfo:true})});
        if(disposed||reads.get(key)!==read)return;
        if(job.safetyWait){acceptSafety(job.safety);throw Error(safetyWaitText(job.safety,source,safetyNow())+'. Retry this lorebook when downloads are ready.');}
        read.id=job.id;
        if(['done','failed','canceled','deferred'].includes(job.status)){
          finishRead(key,read,job);
          void flushBrowse();
        }else void checkRead(key,read);
      }catch(error){
        if(reads.get(key)!==read)return;
        if((error as any).code==='RESOURCE_BUSY'){schedule();return;}
        if(connectionInterrupted(error)){
          reconnect=true;
          void request('cancel-read',{readKey:read.readKey}).catch(()=>{});
          read.readKey=ctx.uuid?.v4()??'read-'+Date.now()+'-'+Math.random().toString(36).slice(2);
          schedule();return;
        }
        fail(error as Error);
      }finally{read.starting=false;void flushAccountAction();void flushAccountCheck();if(reconnect&&!recovery.active)read.resume?.();}
    };
    read.resume=()=>{if(read.starting||read.id)return;clearTimeout(read.timer);read.retryDelay=undefined;void attempt().catch(fail);};
    await attempt();
  }

  function finishRead(key:string,read:ReadJob & {source:Source},job:any){
    if(disposed||reads.get(key)!==read||job.status==='running')return;
    reads.delete(key);read.offAbort?.();resourcesFreed();
    const source=read.source;
    if(job.status==='deferred'&&read.options){
      if(!pendingBrowse.has(source))pendingBrowse.set(source,read.options);
      return;
    }
    if(read.detail){
      if(job.status==='done'&&job.info)read.detail.resolve(job.info);
      else read.detail.reject(Error(job.error||'The source returned no lorebook page.'));
      return;
    }
    if(job.status==='failed'){
      if(read.popup){if(infoPopup===read.popup)read.popup.error(job.error);}
      else if(!pendingBrowse.has(source))browsers[source]?.error(job.error);
      return;
    }
    if(source==='janitor'&&job.status==='done'&&(job.catalog||job.info))browsers.janitor.wakeMedia();
    if(job.catalog&&!pendingBrowse.has(source)){
      const result={...job.catalog,source},requested=read.options;
      // An already-running host can still have a page cached with the previous filter metadata.
      if(source==='datacat'&&requested&&browseKey(result)!==browseKey(requested)){
        if(requested.minTotalTokens && result.minTotalTokens===undefined)browsers[source].error('Reload the updated Character Browser extension to browse with a token minimum.');
        else if(requested.refresh)browsers[source].error('Datacat returned a page for different filters. Retry this page.');
        else pendingBrowse.set(source,{...requested,refresh:true});
      }else browsers[source].show(result);
    }
    if(job.info){
      noteInfoMedia(source,job.info);
      if(read.popup&&infoPopup===read.popup){
        try{read.popup.show(job.info);}
        catch{read.popup.error('Could not display this card preview.');}
      }
    }else if(read.popup&&infoPopup===read.popup){
      read.popup.error('The source returned no card details.');
    }
  }
  // Poll each existing read independently. A slow history, download or other
  // site's response must not hold up a completed catalog.
  async function checkRead(key:string,read:ActiveRead){
    if(disposed||recovery.active||reads.get(key)!==read||!read.id||read.checking)return;
    clearTimeout(read.timer);read.checking=true;
    try{
      finishRead(key,read,await request('job',{id:read.id}));
    }catch(error){
      if(connectionInterrupted(error)||disposed||reads.get(key)!==read)return;
      if(read.resumed&&((error as any).code==='DOWNLOAD_JOB_MISSING'||(error as Error).message.includes('no longer available'))){
        reads.delete(key);
        if(read.options&&!pendingBrowse.has(read.source))pendingBrowse.set(read.source,read.options);
        if(read.detail)read.detail.reject(Error('The lorebook request expired after reconnecting. Retry this lorebook page.'));
        else if(read.popup&&read.popup===infoPopup)pendingInfo={source:read.source,card:read.card,popup:read.popup,refresh:read.refresh};
      }else finishRead(key,read,{status:'failed',error:(error as Error).message});
    }finally{
      read.checking=false;
      if(!disposed&&!recovery.active){
        if(reads.get(key)===read)read.timer=setTimeout(()=>void checkRead(key,read),300);
        else {void flushAccountAction();void flushAccountCheck();void flushInfo();void flushBrowse();}
      }
    }
  }
  function wakeReads(){for(const [key,read] of reads){if(read.id)void checkRead(key,read);else read.resume?.();}}
  async function flushBrowse(){
    if(disposed||recovery.active||!panelVisibility.visible()||!opened||!browseReady||!isBrowser(selectedTab)||reads.has(browseKeyFor(selectedTab))||!canRead(selectedTab))return;
    const source=selectedTab,options=pendingBrowse.get(source);if(!options)return;
    if(source==='janitor'&&browseSetup.blocked()){browsers.janitor.setupNeeded();return;}
    pendingBrowse.delete(source);
    try{await startRead(source,browseOperation(source),options,{options});}catch(e){if(!disposed&&!pendingBrowse.has(source)){if(connectionInterrupted(e))pendingBrowse.set(source,options);else browsers[source].error((e as Error).message);}void flushBrowse();}
  }
  let compactSource:Source|null=null;
  function placeBrowseHeader(){
    const width=root.getBoundingClientRect().width;
    const narrow=width>0&&width<=560;
    const next=narrow&&isBrowser(selectedTab)?selectedTab:null;
    // A desktop drawer can be narrower than the window. Keep the combined
    // picker there and on touch-only devices, including landscape phones.
    if(isBrowser(selectedTab))browsers[selectedTab].setDesktop(width>=760&&!winForLayout?.matchMedia?.('(pointer: coarse) and (hover: none)').matches);
    root.classList.toggle('compact-browse',narrow);
    if(next===compactSource)return;
    const previous=compactSource;compactSource=next;
    if(previous)browsers[previous].compact.setCompact(false);
    if(next){
      const focusPicker=picker===root.ownerDocument.activeElement;
      browsers[next].compact.header.prepend(sourceBar);sourceBar.append(accountDropdown);
      browsers[next].compact.setCompact(true);
      if(focusPicker)picker.focus({preventScroll:true});
    }else{
      browserPane.prepend(sourceBar);browsePages.prepend(accountDropdown);
    }
  }
  const winForLayout=root.ownerDocument.defaultView;
  const widthObserver=winForLayout?.ResizeObserver?new winForLayout.ResizeObserver(placeBrowseHeader):null;
  if(widthObserver)widthObserver.observe(root);
  else winForLayout?.addEventListener('resize',placeBrowseHeader);
  function selectTab(source:View,load=true){
    if(!tabIds.includes(source)){picker.value=lastSource;return;}
    // Wait for the saved content setting before deciding whether to warn.
    pendingChubSelection=source==='chub'&&!browseReady;
    if(pendingChubSelection){picker.value=lastSource;return;}
    if(source==='chub'&&!showNsfwImages&&!chubWarning.request()){picker.value=lastSource;return;}
    if(source!==selectedTab){
      indicator.close();
      if(selectedTab==='recent')spinHistory(false);
    }
    selectedTab=source;
    browseSetup.select(source);
    const browsing=isBrowser(source);browserPane.hidden=!browsing;browseTab.tabIndex=browsing?0:-1;browseTab.setAttribute('aria-selected',String(browsing));
    if(browsing){
      lastSource=source;picker.value=source;indicator.select(source);
    }
    for(const site of sourceIds)browsers[site].setActive(site===source);syncBackground();
    for(const key of tabIds){panels[key].hidden=key!==source;tabButtons[key].setAttribute('aria-selected',String(key===source));tabButtons[key].tabIndex=key===source?0:-1;}
    placeBrowseHeader();
    if(load){opened=true;if(source==='recent'){renderHistory();void loadList().catch(e=>say(e.message,true));}else if(isBrowser(source))browsers[source].load();void flushBrowse();}
  }
  const historyHeader=el('div','',panels.recent);historyHeader.className='results-header';el('h2','Download history',historyHeader);button(historyHeader,'Refresh',()=>loadList(true));
  const historySearch=el('input','',panels.recent);historySearch.type='search';historySearch.placeholder='Find a download';historySearch.setAttribute('aria-label','Search download history');
  function recentSection(title:string,style:string){
    const section=el('section','',panels.recent),heading=el('h2',title,section);
    heading.id='pulls-'+style;section.setAttribute('aria-labelledby',heading.id);
    const list=el('div','',section);list.className=style;return list;
  }
  const historyList=recentSection('All downloads','history-list');
  let captures:any[]=[],serverActive:ActiveDownload[]=[],historyLimit=50,listRequest=0,lastListAt=0,historyDataRevision=0,historyRenderKey='';
  let listVersion:string|undefined,listFingerprint='';
  let historyLoadError='';
  const historyFilters=document.createElement('fieldset');
  historyFilters.className='history-filters';
  historyFilters.setAttribute('aria-label','Filter download history');
  historyList.before(historyFilters);
  const historyHeading=historyFilters.previousElementSibling as HTMLElement;
  const historyLoading=document.createElement('div');historyLoading.className='history-loading';
  historyLoading.setAttribute('role','status');historyLoading.setAttribute('aria-label','Loading history');
  historyList.before(historyLoading);
  const spinHistory=spinnerSlot(historyLoading,ctx.components,24);
  const historyHead=document.createElement('div');historyHead.className='history-head';historyHeading.before(historyHead);historyHead.append(historyHeading);
  const filtersButton=el('button','Filters',historyHead);filtersButton.type='button';
  historyFilters.id='pulls-history-options';historyFilters.hidden=true;filtersButton.setAttribute('aria-expanded','false');filtersButton.setAttribute('aria-controls',historyFilters.id);
  filtersButton.onclick=()=>{historyFilters.hidden=!historyFilters.hidden;filtersButton.setAttribute('aria-expanded',String(!historyFilters.hidden));};
  const filterSummary=el('p','',historyHead);filterSummary.className='history-filter-summary muted';filterSummary.hidden=true;
  function historyToggle(text:string){
    const label=el('label','',historyFilters),input=el('input','',label);
    input.type='checkbox';input.checked=true;label.append(text);
    return input;
  }
  const showCompleted=historyToggle('Completed'),showCanceled=historyToggle('Canceled'),showFailed=historyToggle('Failed downloads'),showPending=historyToggle('Needs review');
  const periodLabel=el('label','Time range',historyFilters),period=el('select','',periodLabel);
  for(const [value,text] of [['0','All time'],['1','Last 24 hours'],['7','Last 7 days']]){
    el('option',text,period).value=value;
  }
  historyFilters.onchange=()=>{
    const selected=[showCompleted,showCanceled,showFailed,showPending].filter(input=>input.checked).map(input=>input.parentElement!.textContent);
    const summary=selected.length===4?[]:selected.length?selected:['No statuses'];
    if(period.value!=='0')summary.push(period.selectedOptions[0].textContent);
    filterSummary.textContent=summary.join(' · ');filterSummary.hidden=!summary.length;
    historyLimit=50;renderHistory();
  };
  const cancelRequests=new Set<string>();
  async function cancelWaiting(item:Download){
    if(cancelRequests.has(item.ticket))return;
    cancelRequests.add(item.ticket);item.canceling=true;showQueue();
    try{
      const result=await request('cancel-extraction',{kind:'queued',id:item.ticket,source:item.source,name:item.name,persisted:true});
      acceptQueue(result.queue);
      await loadList();
    }finally{cancelRequests.delete(item.ticket);if(!disposed){showQueue();void drainDownloads();}}
  }
  async function cancelJob(id:string){
    if(cancelRequests.has(id))return;
    cancelRequests.add(id);
    try{
      await request('cancel-extraction',{kind:'job',id});
      if(observed?.id===id)observed.canceling=true;
      if(!disposed)await loadList();
      if(!disposed)wakePoll();
    }finally{cancelRequests.delete(id);if(!disposed&&selectedTab==='recent')renderHistory();}
  }
  function renderHistory(){
    if(disposed||selectedTab!=='recent')return;
    const pending=!managerLoaded&&!historyLoadError;
    spinHistory(pending);
    const renderKey=JSON.stringify([managerLoaded,historyLoadError,historyDataRevision,historySearch.value,historyLimit,period.value,showCompleted.checked,showCanceled.checked,showFailed.checked,showPending.checked]);
    if(renderKey===historyRenderKey)return;historyRenderKey=renderKey;
    historyList.setAttribute('aria-busy',String(pending));
    if(!managerLoaded){
      historyList.replaceChildren();
      if(historyLoadError){
        const notice=el('p',historyLoadError,historyList);
        notice.setAttribute('role','status');notice.className='status error';
      }
      return;
    }
    const focused=document.activeElement as HTMLElement|null,focusedRow=focused?.closest<HTMLElement>('.history-item');
    const focusId=historyList.contains(focused)?focusedRow?.dataset.captureId:undefined,focusAction=focused?.dataset.action;
    const focusIndex=focusedRow?Array.from(historyList.children).indexOf(focusedRow):-1;
    const scrollTop=panels.recent.scrollTop,scrollLeft=panels.recent.scrollLeft;
    const nextList=document.createElement('div');
    const query=historySearch.value.trim().toLowerCase(),matches=(row:{name:string})=>row.name.toLowerCase().includes(query);
    function row(parent:HTMLElement,card:{name:string;source?:string;ts?:number},status:string){
      const item=el('article','',parent);item.className='history-item';
      const info=el('div','',item);el('h3',card.name,info);
      el('p',[card.source?sourceName(card.source):'',status,card.ts?new Date(card.ts).toLocaleString():''].filter(Boolean).join(' · '),info).className='muted';
      return item;
    }
    function captureRow(parent:HTMLElement,card:any){
      const item=row(parent,card,historyState(card.status,card.corrupt).label);item.dataset.captureId=card.id;
      if(!card.corrupt&&card.reviewable!==false){
        if(card.status==='done'){
          const original=historyCard(card);
          if(original&&sourceIds.includes(original.source))button(item,'Details',()=>openInfo(original.source,original)).dataset.action='details';
          else button(item,'Saved details',()=>review(card.id)).dataset.action='details';
        }else button(item,'Review',()=>review(card.id)).dataset.action='review';
        if((card.status||'ready')==='ready')button(item,'Discard',()=>discard(card.id)).dataset.action='discard';
        if(card.noticeCount)el('p',card.noticeCount+' download notice'+(card.noticeCount===1?'':'s'),item).className='history-notice muted';
      }
      if(card.corrupt||['done','canceled','download-failed'].includes(card.status)){
        const remove=button(item,'×',async()=>{
          const index=Array.from(historyList.children).indexOf(item);
          await request('delete-history',{id:card.id,status:card.corrupt?'unreadable':card.status,ts:card.ts||0});
          await loadList(true);
          if(selectedTab==='recent'&&document.activeElement===document.body){
            const remaining=historyList.querySelectorAll<HTMLButtonElement>('.remove-history');
            (remaining[Math.min(index,remaining.length-1)]||filtersButton).focus({preventScroll:true});
          }
        });
        remove.dataset.action='delete';remove.className='remove-history';remove.title='Remove from history';remove.setAttribute('aria-label','Remove '+card.name+' from history');
      }
    }
    const records=captures.filter(matches).sort((a,b)=>(b.ts||0)-(a.ts||0));
    const days=Number(period.value),now=Date.now(),cutoff=now-days*86_400_000;
    const enabled:Record<HistoryCategory,boolean>={completed:showCompleted.checked,canceled:showCanceled.checked,failed:showFailed.checked,review:showPending.checked};
    const past=records.filter(card=>{
      if(!enabled[historyState(card.status,card.corrupt).category])return false;
      return !days||(Number.isFinite(card.ts)&&card.ts>0&&card.ts>=cutoff&&card.ts<=now);
    });
    for(const card of past.slice(0,historyLimit))captureRow(nextList,card);
    if(past.length>historyLimit)button(nextList,'Show more downloads',async()=>{historyLimit+=50;renderHistory();});
    if(!nextList.childElementCount){
      const filtering=query||days||!showCompleted.checked||!showCanceled.checked||!showFailed.checked||!showPending.checked;
      el('p',filtering?'No downloads match. Try a different search or clear the filters.':'No downloads yet. Choose a card in Browse to get started.',nextList).className='muted';
    }
    historyList.replaceChildren(...Array.from(nextList.childNodes));
    if(focusId&&focusAction){
      const rows=Array.from(historyList.querySelectorAll<HTMLElement>('.history-item'));
      const row=rows.find(item=>item.dataset.captureId===focusId);
      const action=row?Array.from(row.querySelectorAll<HTMLButtonElement>('button')).find(b=>b.dataset.action===focusAction):undefined;
      (action||rows[Math.min(focusIndex,rows.length-1)]?.querySelector<HTMLButtonElement>('button')||filtersButton).focus({preventScroll:true});
    }
    panels.recent.scrollTop=scrollTop;panels.recent.scrollLeft=scrollLeft;
  }
  historySearch.oninput=()=>{historyLimit=50;renderHistory();};
  async function loadList(force=false){
    // History deletions live outside the native capture revision. Clear the
    // token before awaiting, so a newer background read also gets fresh rows.
    if(force)listVersion=undefined;
    const seq=++listRequest;
    if(force&&historyLoadError){historyLoadError='';renderHistory();}
    let data;
    try{data=await request('list',{version:force?undefined:listVersion,force});}
    catch(error){
      if(!disposed&&seq===listRequest&&!managerLoaded){historyLoadError='Could not load history. Use Refresh to try again.';renderHistory();}
      throw error;
    }
    if(disposed||seq!==listRequest)return;
    historyLoadError='';
    if(!data.unchanged)for(const source of sourceIds)browsers[source].setDownloaded(data.downloadedKeys||[]);
    if(!data.unchanged){const fingerprint=JSON.stringify(data.captures||[]);if(fingerprint!==listFingerprint){captures=data.captures||[];listFingerprint=fingerprint;historyDataRevision++;}}
    listVersion=data.version;serverActive=(data.active||[]).filter((job:ActiveDownload)=>!completedDownloads.has(job.id));lastListAt=Date.now();managerLoaded=true;acceptQueue(data.queue);showQueue();renderHistory();
  }
  selectTab('janitor',false);
  function showReceipt(receipt:any,id=reviewId){
    if(!receiptBox||id!==reviewId)return;
    syncReviewControls?.(receipt);
    if(!receipt)return;
    receiptBox.dataset.state=receipt.status;
    if(receipt.status==='running'){receiptBox.textContent=`Saving ${receipt.name}… ${receipt.progress} of ${receipt.total||'…'} lore entries.`;return;}
    if(receipt.status==='done'){receiptBox.textContent=`Saved ${receipt.name} to Characters with ${receipt.bookIds.length} attached lorebook(s).`;return;}
    receiptBox.textContent=(receipt.status==='failed'?'Save can be retried. ':'This save needs review before another attempt. ')+(receipt.error||'')+(receipt.recoveryItems?.length?'\n'+receipt.recoveryItems.map((item:any)=>`${item.kind}: ${item.name} (${item.id})`).join('\n'):(receipt.characterId?`\nCharacter: ${receipt.characterId}`:'')+(receipt.bookIds?.length?`\nLorebooks: ${receipt.bookIds.join(', ')}`:''));
  }
  async function review(id:string,draft?:any){
    modal?.dismiss();modal=ctx.ui.showModal({title:'Review extraction',width:900,maxHeight:900,persistent:true});
    const coveredInfo = infoPopup;
    coveredInfo?.setCovered(true);
    let body=document.createElement('div');body.className='jar-native';modal.root.append(body);reviewId=id;
    const reviewModal=modal;
    const loading=el('div','',body);loading.className='review-loading';loading.setAttribute('role','status');
    const icon=el('span','',loading);icon.setAttribute('aria-hidden','true');
    const spin=spinnerSlot(icon,ctx.components,24);spin(true);
    const message=el('span','Loading retrieved card…',loading);
    const close=button(body,'Close',async()=>reviewModal.dismiss());
    let disposeReview:(()=>void)|undefined;
    modal.onDismiss(()=>{spin(false);disposeReview?.();if(modal===reviewModal){modal=null;reviewId=null;receiptBox=null;syncReviewControls=null;if(coveredInfo===infoPopup)coveredInfo?.setCovered(false);}});
    close.focus({preventScroll:true});
    let card;
    try{card=await request('preview',{id});}
    catch(error){
      if(disposed||modal!==reviewModal)return;
      spin(false);message.textContent=(error as Error).message||'Could not load the retrieved card.';
      button(body,'Retry',()=>review(id));return;
    }
    if(disposed||modal!==reviewModal)return;
    spin(false);
    if(sourceIds.includes(card.mediaSource))browsers[card.mediaSource as Source].noteMedia(card.mediaCardId,card.mediaBadge);
    renderCard(card,draft);
    function renderCard(card:any,draft?:any){
    const nextBody=document.createElement('div');
    if(draft)card.reviewDraft=draft;
    let saving=false;
    const view=createCardReview(nextBody,card),{selected,recoveryHelp}=view;
    const slot=reviewModal.root,hostHeader=slot.parentElement?.previousElementSibling;
    if(slot.hasAttribute('data-spindle-modal')&&hostHeader?.querySelector('h3')?.textContent==='Review extraction'){
      (hostHeader as HTMLElement).style.display='none';slot.parentElement!.style.padding='0';slot.parentElement!.style.maxHeight='inherit';slot.style.maxHeight='inherit';
    }
    const footer=view.actions;
    const save=button(footer,'Save card',async()=>{
      saving=true;view.lock(true);view.allowDiscard(false);
      let receipt:any;try{receipt=await request('import',{id:card.id,fingerprint:card.fingerprint,loreCleanup:view.cleanupPlan(),books:[...selected]});}catch(error){saving=false;view.lock(false);view.allowDiscard(!card.receipt);view.receiptBox.dataset.state='failed';view.receiptBox.textContent=(error as Error).message;say((error as Error).message,true);return;}
      saving=false;
      if(modal===reviewModal)showReceipt(receipt,id);
      if(receipt.status==='running'){importId=id;save.hidden=true;say('');}
      else if(receipt.status==='done'){save.hidden=true;say('');}
      await loadList();
    },true);
    save.prepend(reviewIcon('save'));
    if(card.receipt?.status==='running')importId=id;
    const recheck=button(footer,'Recheck interrupted save',async()=>{const result=await request('recover',{id});if(modal===reviewModal)showReceipt(result,id);if(result.status==='done')say(`${result.name} was saved successfully. No duplicate was created.`);else if(result.status==='failed')say('The incomplete items are gone. You can retry Save card.');await loadList();});
    recheck.className='review-recheck';
    const syncControls=(receipt:any)=>{
      card.receipt=receipt;
      save.disabled=!card.ready||saving;save.hidden=!!receipt&&receipt.status!=='failed';
      recheck.hidden=recoveryHelp.hidden=!['partial','interrupted'].includes(receipt?.status);
      view.lock(saving||!!receipt&&receipt.status!=='failed');
      view.allowDiscard(!receipt&&!saving);
      if(!receipt){
        view.receiptBox.dataset.state=card.ready?'ready':'incomplete';
        view.receiptBox.textContent=card.ready?'Ready to save':'Extraction incomplete';
      }
    };
    button(footer,'Close',async()=>reviewModal.dismiss());
    button(view.discardActions,'Discard download',async()=>{
      save.disabled=true;view.lock(true);
      try{await discard(card.id);}catch(error){save.disabled=!card.ready;view.lock(false);throw error;}
    });
    disposeReview?.();body.replaceWith(nextBody);body=nextBody;
    disposeReview=()=>view.dispose();
    receiptBox=view.receiptBox;syncReviewControls=syncControls;showReceipt(card.receipt,id);
    body.tabIndex=-1;
    body.focus({preventScroll:true});
    }
  }
  async function poll(){
    if(disposed||polling||recovery.active)return;polling=true;
    let checkingJob:string|null=null;
    try{
      if(activeJob){checkingJob=activeJob;const job=await request('job',{id:activeJob});checkingJob=null;
        if(disposed)return;
        if(job.operation)foregroundOperation=job.operation;
        if(job.status==='running'){
          if(job.download&&(observed?.id!==activeJob||observed?.canceling!==!!job.cancelRequested)){
            observed={...job.download,id:activeJob,canceling:!!job.cancelRequested};if(selectedTab==='recent')renderHistory();
          }
          if(!foregroundOperation?.endsWith('-login'))say(job.cancelRequested?'Canceling the current extraction…':job.message||'Extracting…');
        }
        else{
          const completedJob=activeJob;
          const verify=showDatacat&&job.operation==='datacat-inspect'&&job.status==='failed'&&job.verificationRequired===true&&typeof job.retryPath==='string';
          if(!verify){const result=await request('ack-job',{id:activeJob});acceptQueue(result?.queue);}
          activeJob=null;foregroundOperation=null;resourcesFreed();
          if(job.operation==='accounts-check')accountPanel.checkState(null);
          clearCancelRetry();loginView?.finish();loginView=null;
          observed=null;serverActive=serverActive.filter(item=>item.id!==completedJob);
          const finished=current;
          if(!verify)current=null;
          showQueue();
          const source:Source=job.operation?operationSource(job.operation):activeBrowse?.source||'janitor';activeBrowse=null;
          if(job.status==='canceled'){say(job.operation?.endsWith('-login')||job.operation==='datacat-verify'?'Sign-in canceled.':'Extraction canceled.');}
          else if(job.status==='failed'){say(job.error,true);if(completedJob===infoJob){infoPopup?.error(job.error);infoJob=null;}if((job.operation==='browse'||job.operation?.endsWith('-browse'))&&!pendingBrowse.has(source))browsers[source]?.error(job.error);
            if(verify)verifyExtraction(job.retryPath,completedJob,finished?.name||job.download?.name||job.retryPath);
            else if(finished)downloadError(finished.name,job.error||'Extraction failed.');
          }
          else if(job.accounts){accountRead++;showAccounts(job.accounts,job.operation?.endsWith('-login')?source:undefined);say(job.operation==='accounts-check'?'Account status checked.':'Signed in.');}
          else if(job.info){noteInfoMedia(source,job.info);if(completedJob===infoJob){infoPopup?.show(job.info);infoJob=null;}say('');}
          else if(job.catalog){if(!pendingBrowse.has(source))browsers[source]?.show({...job.catalog,source});say('');if(opened&&isBrowser(selectedTab))browsers[selectedTab].load();}
          else{if(job.captureId)say((finished?.name||job.download?.name||'Your card')+' is ready to review in the download manager.');else say('Access verified. Choose a card, then select Extract.');}
          if(selectedTab==='recent'&&(job.captureId||job.download||finished||job.status==='canceled'))await loadList();
          if(job.operation==='datacat-inspect'&&job.captureId)indicator.challenge(false);
          if(job.operation==='datacat-verify'&&job.status==='done')refreshSources(['datacat']);
          if(job.status==='failed'||job.accounts||job.operation==='datacat-verify')void readAccounts();accountPanel.busy(false);
        }
      }
      await flushAccountAction();
      await readSafety();
      if(!draining&&!closingVerification){const state=await request('state');if(disposed)return;syncDownloads(state);needsState=false;}
      pollDownloads();
      if(Date.now()-lastListAt>3000)await loadList();
      if(needsState&&!closingVerification&&!activeJob&&!starting){
        const state=await request('state');
        if(disposed)return;
        restoreDownloads(state);foregroundOperation=null;needsState=false;
      }
      if(!activeJob&&selectedTab==='recent'&&serverActive.length){
        const job=await request('job',{id:serverActive[0].id}).catch(error=>{if(String(error.message).includes('no longer available'))return null;throw error;});
        if(!job||job.status!=='running'||!!job.cancelRequested!==!!serverActive[0]?.canceling)await loadList();
      }
      if(importId){const receipt=await request('receipt',{id:importId});if(reviewId===importId)showReceipt(receipt);if(receipt?.status!=='running'){importId=null;void loadList().catch(()=>{});say(receipt?.status==='done'?'':receipt?.error||'Save status unavailable.',receipt?.status!=='done');}}
      if(!recovery.active)pollFailed=false;showQueue();
    }catch(e){pollFailed=true;showQueue();say((e as Error).message,true);if(checkingJob&&activeJob===checkingJob&&((e as any).code==='DOWNLOAD_JOB_MISSING'||(e as Error).message.includes('no longer available'))){clearCancelRetry();loginView?.finish();loginView=null;await request('ack-job',{id:checkingJob}).catch(()=>{});if(activeJob===infoJob){infoPopup?.error((e as Error).message);infoJob=null;}if(activeBrowse)browsers[activeBrowse.source].error((e as Error).message);if(current)downloadError(current.name,(e as Error).message);serverActive=serverActive.filter(row=>row.id!==activeJob);observed=null;current=null;activeJob=null;foregroundOperation=null;accountPanel.checkState(null);activeBrowse=null;showQueue();await flushAccountAction();}}
    finally{polling=false;if(!disposed)accountPanel.busy(!!activeJob||starting);void drainDownloads();void flushAccountAction();void flushInfo();void flushAccountCheck();void flushBrowse();}
  }
  let timer:ReturnType<typeof setTimeout>,ticking=false,pollAgain=false;
  async function tick(){
    if(disposed)return;
    if(ticking){pollAgain=true;return;}
    ticking=true;
    try{
      if(initializing)void flushBrowse();
      else if(!startupFailed)await poll();
    }finally{
      ticking=false;clearTimeout(timer);
      const workPending=!!(activeJob||starting||reads.size||importId||downloads.size||waiting.length||serverActive.length||needsState||pendingAccount);
      if(!disposed)timer=setTimeout(tick,frontendPollDelay({again:pollAgain,urgentRead:!!(activeBrowse||infoJob),failed:pollFailed,visible:opened&&panelVisibility.visible(),workPending}));
      pollAgain=false;
    }
  }
  function wakePoll(){clearTimeout(timer);pollDownloads(true);void tick();}
  const refreshRecent=()=>{if(selectedTab==='recent')void loadList().catch(error=>say(error.message,true));};
  const win=document.defaultView;
  let backgrounded=document.visibilityState==='hidden';
  function resume(){
    if(disposed)return;
    if(!recovery.active){for(const read of reads.values())read.resumed=true;helperTransport.interruptReads();}
    recovery.retry(true);
  }
  const visibility=()=>{
    if(document.visibilityState==='hidden'){backgrounded=true;syncBackground();if(infoPopup)publishActivity(false);return;}
    syncBackground();if(infoPopup)publishActivity(true);
    if(backgrounded){backgrounded=false;resume();}
    else if(!recovery.active){refreshRecent();wakePoll();}
  };
  const pageShow=(e:PageTransitionEvent)=>{if(e.persisted){backgrounded=false;resume();}};
  const offline=()=>recovery.interrupt();
  document.addEventListener('visibilitychange',visibility);win?.addEventListener('pageshow',pageShow);win?.addEventListener('online',resume);win?.addEventListener('offline',offline);
  function activatePulls(){
    opened=true;panelVisibility.activated();syncBackground();void onboarding.activate();browseSetup.activate();
    if(isBrowser(selectedTab))browsers[selectedTab].load();
    if(recovery.active){recovery.retry();return;}
    wakeReads();if(initialized)void readAccounts();refreshRecent();wakePoll();void flushBrowse();
  }
  const offActivation=tab.onActivate(activatePulls);
  function showStartupError(message:string){
    startupFailed=true;
    if(pendingAccount||accountCheckPending){
      cancelWaitingAccount();accountCheckPending=false;accountPanel.checkState(null);accountPanel.error(message);
    }
    indicator.unavailable();filterPanel.loadError();
    const sources=new Set(pendingBrowse.keys());if(isBrowser(selectedTab))sources.add(selectedTab);
    for(const source of sources)browsers[source].error(message,true);
    pendingBrowse.clear();
  }
  function restoreDownloads(state:any){
    if(!starting){activeJob=state.currentDownload?null:state.jobId||null;}
    syncDownloads(state);
  }
  function syncDownloads(state:any){
    if(state.queue&&state.queue.revision<queueRevision)return;
    if(state.downloads)downloads.clear();
    for(const [source,item] of Object.entries(state.downloads||{}))if(allSources.includes(source as Source)&&(item as any)?.id&&(item as any).id!==verification?.id&&!completedDownloads.has((item as any).id))downloads.set(source as Source,item as any);
    if(state.jobId&&state.currentDownload?.source&&!completedDownloads.has(state.jobId))downloads.set(state.currentDownload.source,{...state.currentDownload,id:state.jobId});
    acceptQueue(state.queue);showQueue();pollDownloads();
  }
  async function initialize(restoredState?:any){
    if(initializing){if(restoredState)deferredState=restoredState;return;}
    initializing=true;initialized=false;browseReady=false;startupFailed=false;
    for(const source of sourceIds)browsers[source].clearStartupError();
    try{
      const state=restoredState??await request('state',{},startupTimeout);if(disposed)return;
      browsers.datacat?.loadDatacatTokens(state.filters?.datacatTokens);
      filterPanel.load(state.filters?.excludedTags||[],state.filters?.includeNsfw===true);
      restoreDownloads(state);
      void browseSetup.refresh();void readAccounts(true);
      browseReady=true;
      void flushAccountAction();
      if(pendingChubSelection)selectTab('chub');
      if(opened&&isBrowser(selectedTab))browsers[selectedTab].load();
      void flushBrowse();
      accountPanel.busy(!!activeJob);void readAccounts(true);
      await Promise.all([loadList().catch(e=>say((e as Error).message,true)),readSafety(true)]);
      if(disposed)return;
      const savedImport=state.importId||state.captureId;
      if(savedImport){
        const receipt=await request('receipt',{id:savedImport});
        if(receipt?.status==='running')importId=savedImport;
        else if(['partial','interrupted'].includes(receipt?.status))say('A save needs attention in the download manager.');
      }
    }catch(e){
      if(disposed)return;
      if(!browseReady&&(e as any).retryable===true&&!recovery.active)recovery.interrupt();
      if(!recovery.active){
        if(browseReady)say((e as Error).message,true);
        else if(!retryAfterSetup)showStartupError((e as Error).message);
      }
    }
    finally{
      initializing=false;initialized=browseReady;
      const retrySetup=retryAfterSetup;retryAfterSetup=false;
      if(deferredState){const snapshot=deferredState;deferredState=undefined;if(!disposed&&!initialized){void initialize(snapshot);return;}}
      if(retrySetup&&!disposed&&!initialized&&!recovery.active){void initialize();return;}
      if(!disposed){void flushAccountCheck();void flushBrowse();wakePoll();}
    }
  }
  void initialize();
  return()=>{clearInterval(activityTimer);publishActivity(false);developerSettings.dispose();for(const [key,read]of reads)cancelRead(key,read);panelVisibility.dispose();widthObserver?.disconnect();winForLayout?.removeEventListener('resize',placeBrowseHeader);indicator.dispose();recovery.dispose();for(const read of reads.values()){clearTimeout(read.timer);read.detail?.reject(Error('Character Browser is closed.'));}reads.clear();win?.removeEventListener('pageshow',pageShow);win?.removeEventListener('online',resume);win?.removeEventListener('offline',offline);
    disposed=true;for(const check of downloadChecks.values())clearTimeout(check.timer);downloadChecks.clear();onboarding.dispose();browseSetup.dispose();spinHistory(false);loginView?.dismiss();loginView=null;chubWarning.dispose();clearTimeout(timer);clearTimeout(statusTimer);verificationPopup?.dismiss();downloadManager.dispose();safetyPanel.dispose();linkedAccount?.dispose();accountPanel.dispose();filterPanel.dispose();for(const source of sourceIds)browsers[source].dispose();infoPopup?.dismiss();helperTransport.dispose();document.removeEventListener('visibilitychange',visibility);offActivation();modal?.dismiss();removeStyle();tab.destroy();};
}

