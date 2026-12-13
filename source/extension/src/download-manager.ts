import {sourceName,type Source} from './sources';
import type {ConnectionState} from './connection-recovery';
export type ManagerRow={key:string;name:string;source:Source;status:string;state:'queued'|'active'|'saving'|'ready'|'done'|'canceled'|'failed';cancel?:()=>Promise<void>;prioritize?:()=>Promise<void>;review?:()=>Promise<void>;retry?:()=>Promise<void>};
export type ManagerState={rows:ManagerRow[];active:number;waiting:number;completed:number;total:number;reviews:number;paused:boolean;finished:boolean;loaded:boolean;offline?:boolean;savedReview?:boolean};
export const downloadManagerCss=`
.jar-native .manager-bar{display:flex;align-items:center}.jar-native .manager-bar .manager-toggle{flex:1;min-width:0}.jar-native .manager-bar.interrupted,.jar-native .manager-bar.interrupted .manager-toggle{background:#402b34;color:#ffe0d7}.jar-native .manager-connection{color:#ffc7b6}.jar-native .manager-bar .manager-reconnect{margin-inline-end:6px;min-height:44px;flex:none;padding:4px 8px;font-size:13px}.jar-native .manager-bar [hidden]{display:none}
.jar-native.pulls-workspace{position:relative}
.jar-native .download-manager{--manager-bottom:max(12px,env(safe-area-inset-bottom));position:absolute;z-index:8;inset:0;pointer-events:none}
.jar-native .manager-bar{position:absolute;inset-inline-end:12px;bottom:var(--manager-bottom);pointer-events:auto;justify-content:flex-end;gap:6px;border-radius:12px}
.jar-native .manager-bar.interrupted{padding-inline-start:5px;background:var(--cp-raised)}
.jar-native .download-manager .manager-toggle{position:relative;display:grid;place-items:center;flex:0 0 48px;width:48px;height:48px;padding:0;border-radius:50%;border:1px solid #997dbc;background:#392b4b;color:#f1e5ff;box-shadow:0 3px 12px #0006}
.jar-native .manager-toggle .manager-heading{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.jar-native .manager-toggle .manager-symbol{font:normal 25px/1 system-ui;color:inherit}
.jar-native .manager-toggle[data-spinning]::before{content:'';position:absolute;inset:-5px;pointer-events:none;border:3px solid #554663;border-top-color:#e5d3ff;border-right-color:#bb95e8;border-radius:50%;animation:pulls-download-orbit 1.2s linear infinite}
@keyframes pulls-download-orbit{to{transform:rotate(1turn)}}
.jar-native .manager-toggle[data-signal=attention]{border-color:#e9b665;background:#4a341c;color:#ffe4aa;animation:pulls-review-pulse 1.9s ease-in-out infinite}
.jar-native .manager-toggle[data-signal=attention]::after{content:'!';position:absolute;top:-2px;right:-2px;display:grid;place-items:center;width:17px;height:17px;background:#ffd48f;color:#32210c;border-radius:50%;font:bold 12px/1 system-ui}
@keyframes pulls-review-pulse{50%{box-shadow:0 3px 12px #0007,0 0 0 5px #eab56344}}
.jar-native .manager-toggle[data-signal=done]{border-color:#76da9b;background:#204a33;color:#c7ffda;animation:pulls-done-flash .65s ease-out}
@keyframes pulls-done-flash{from{background:#45835a;box-shadow:0 0 0 4px #73d79c55}}
.jar-native .manager-drawer{position:absolute;inset-inline-end:12px;bottom:calc(var(--manager-bottom) + 58px);width:min(390px,calc(100% - 24px));max-height:calc(100% - var(--manager-bottom) - 66px);display:flex;flex-direction:column;overflow:hidden;pointer-events:auto;background:var(--cp-raised);border:1px solid var(--cp-line);border-radius:12px;box-shadow:0 8px 24px #0006}
.jar-native .manager-bar .manager-reconnect{order:-1}
.jar-native .manager-offline-label{font-size:13px;color:var(--cp-muted)}
.jar-native .download-manager:not([hidden]) ~ .source-panel,.jar-native.pulls-workspace:has(.download-manager:not([hidden])) .browse-pages>.source-panel{padding-bottom:76px}
.jar-native .manager-heading{flex:1;min-width:0;font-size:13px;line-height:1.35;overflow-wrap:anywhere}.jar-native .manager-title{font-size:15px;font-weight:600}.jar-native .manager-subtitle{color:var(--text-secondary,#b6a9c8);font-variant-numeric:tabular-nums}.jar-native .manager-symbol{color:#bc99e5;font-size:18px}.jar-native .manager-chevron{width:7px;height:7px;margin-inline:3px;flex:none;border:solid var(--text-secondary,#b6a9c8);border-width:0 1.5px 1.5px 0;transform:translateY(-2px) rotate(45deg)}.jar-native .manager-toggle[aria-expanded=true] .manager-chevron{transform:translateY(2px) rotate(225deg)}
.jar-native .manager-progress{height:3px;background:#a685ca25}.jar-native .manager-progress>div{height:100%;background:var(--cp-accent)}
.jar-native .manager-body{max-height:min(60dvh,600px);overflow:auto;overscroll-behavior:contain}.jar-native .manager-toolbar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 12px;padding:12px 15px;border-bottom:1px solid var(--cp-line)}.jar-native .manager-tools{display:flex;gap:8px;flex-wrap:wrap}.jar-native .manager-toolbar small{display:block;color:var(--text-secondary,#b6a9c8);font-size:12px}.jar-native .manager-tools button{min-height:38px;padding:6px 10px;font-size:13px}.jar-native .manager-review{background:#9470c526;border-color:#b28bdc70}
.jar-native .manager-list{margin:0;padding:0 15px;list-style:none}.jar-native .manager-item{display:grid;grid-template-columns:22px minmax(0,1fr) auto;gap:10px;align-items:center;padding:12px 0;border-bottom:1px solid var(--cp-line)}.jar-native .manager-item:last-child{border-bottom:0}.jar-native .manager-rank{font-size:12px;opacity:.7;align-self:start}.jar-native .manager-name{font-size:14px;font-weight:500;overflow-wrap:anywhere}.jar-native .manager-meta{font-size:12px;color:var(--text-secondary,#b6a9c8);margin-top:3px;overflow-wrap:anywhere}.jar-native .manager-item[data-state=active] .manager-meta{color:var(--cp-action)}.jar-native .manager-item[data-state=failed] .manager-meta{color:var(--cp-warning)}.jar-native .manager-actions{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}.jar-native .manager-actions button{min-height:36px;padding:5px 8px;font-size:12px}.jar-native .manager-actions .manager-cancel{min-width:36px;font-size:18px}
.jar-native .manager-empty{padding:24px 15px;text-align:center;font-size:13px;color:var(--text-secondary,#b6a9c8)}.jar-native .manager-notice{font-size:12px;padding:0 15px;overflow-wrap:anywhere}.jar-native .download-manager>.status{margin:0;border-radius:0;font-size:13px;padding:8px 15px;border-top:1px solid var(--cp-line)}.jar-native .history-item time{font-variant-numeric:tabular-nums}.jar-native .history-item .history-notice{color:var(--cp-warning)}
@media(max-width:540px){.jar-native .manager-item{grid-template-columns:18px minmax(0,1fr);gap:3px 8px}.jar-native .manager-actions{grid-column:2;margin-top:6px}.jar-native .manager-actions button,.jar-native .manager-tools button{min-height:44px}.jar-native .manager-actions .manager-cancel{min-width:44px}.jar-native .manager-body{max-height:55dvh}.jar-native .manager-toolbar{padding:10px 12px}.jar-native .manager-list{padding:0 12px}}
@media(max-width:350px){.jar-native .download-manager .manager-toggle{gap:4px;padding-inline:6px}}
`;
export function createDownloadManager(parent:HTMLElement,actions:{pause:()=>Promise<void>;review:()=>Promise<void>;error:(message:string)=>void;reconnect?:()=>void}){
 const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',into:HTMLElement=parent)=>{const node=document.createElement(tag);node.textContent=text;into.append(node);return node;};
 const root=el('section');root.className='download-manager';root.setAttribute('aria-label','Download manager');root.hidden=true;
 const bar=el('div','',root);bar.className='manager-bar';
 const toggle=el('button','',bar);toggle.type='button';toggle.className='manager-toggle';toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls','card-pulls-download-queue');
 const icon=el('span','↓',toggle);icon.className='manager-symbol';icon.setAttribute('aria-hidden','true');
 const heading=el('span','',toggle);heading.className='manager-heading';
 el('span','Download manager',heading).className='manager-title';
 heading.append(' – ');
 const subtitle=el('span','Loading…',heading);subtitle.className='manager-subtitle';
 const connection=el('span','',heading);connection.className='manager-connection';connection.setAttribute('aria-live','polite');connection.hidden=true;
 const offlineLabel=el('span','',bar);offlineLabel.className='manager-offline-label';offlineLabel.hidden=true;bar.prepend(offlineLabel);offlineLabel.setAttribute('aria-hidden','true');
 const reconnect=el('button','Reconnect',bar);reconnect.type='button';reconnect.hidden=true;reconnect.className='manager-reconnect';reconnect.onclick=()=>actions.reconnect?.();
 function setConnection(state:ConnectionState){
  const online=state==='connected';bar.classList.toggle('interrupted',!online);subtitle.hidden=!online;connection.hidden=online;reconnect.hidden=state!=='failed';
  connection.textContent=online?'':state==='failed'?'Offline':'Reconnecting…';
  offlineLabel.textContent=connection.textContent;offlineLabel.hidden=online;connectionState=state;
  updateIndicator();
 }
 const drawer=el('div','',root);drawer.className='manager-drawer';drawer.hidden=true;
 const progress=el('div','',drawer);progress.className='manager-progress';progress.hidden=true;progress.setAttribute('role','progressbar');progress.setAttribute('aria-label','Processed downloads');const fill=el('div','',progress);
 const body=el('div','',drawer);body.id='card-pulls-download-queue';body.className='manager-body';body.hidden=true;
 const toolbar=el('div','',body);toolbar.className='manager-toolbar';const label=el('div','Download queue',toolbar);const queueSummary=el('small','All sites · Queue order',label);queueSummary.className='manager-queue-summary';const controls=el('div','',toolbar);controls.className='manager-tools';
 const review=el('button','Review',controls);review.type='button';review.className='manager-review';review.disabled=true;const pause=el('button','Pause all',controls);pause.type='button';pause.disabled=true;
 const clear=el('button','Clear',controls);clear.type='button';clear.className='manager-clear';clear.disabled=true;clear.title='Clear finished and canceled downloads from this queue. History is kept.';
 const list=el('ol','',body);list.className='manager-list';list.setAttribute('aria-label','Downloads in queue order');const empty=el('div','No downloads queued. Choose Download or Extract on a card to add it here.',body);empty.className='manager-empty';
 const notice=el('p','',body);notice.className='manager-notice';notice.setAttribute('role','status');
 let open=false,working=false,dead=false,last:ManagerState|undefined;
 let connectionState:ConnectionState='connected',observedWork=false,showSuccess=false;
 let successTimer:ReturnType<typeof setTimeout>|undefined;
 const acknowledgedFailures=new Set<string>();
 function updateIndicator(){
  const state=last,offline=connectionState!=='connected'||!!state?.offline;
  const running=!!state?.active,queued=!!state?.waiting,reviews=state?.reviews||0;
  const failures=state?.rows.filter(row=>row.state==='failed')||[];
  for(const key of acknowledgedFailures)if(!failures.some(row=>row.key===key))acknowledgedFailures.delete(key);
  const attention=!!reviews||failures.some(row=>!acknowledgedFailures.has(row.key))||!!state?.rows.some(row=>row.retry);
  const work=running||queued||!!reviews;
  if(work||attention||offline){
    clearTimeout(successTimer);showSuccess=false;
    if(work)observedWork=true;
  }else if(state?.loaded&&observedWork){
    const saved=state.savedReview||state.rows.some(row=>row.state==='done');
    if(saved||state.rows.some(row=>row.state==='canceled'||row.state==='failed')||!state.rows.length){
      observedWork=false;
      if(saved&&!state.rows.some(row=>row.state==='canceled'||row.state==='failed')){
        showSuccess=true;
        successTimer=setTimeout(()=>{showSuccess=false;updateIndicator();},3000);
      }
    }
  }
  const signal=offline?'offline':attention?'attention':showSuccess?'done':'normal';
  toggle.dataset.signal=signal;toggle.toggleAttribute('data-spinning',running&&!offline);
  const glyph=offline?'!':showSuccess?'✓':'↓';if(icon.textContent!==glyph)icon.textContent=glyph;
  const description=offline?(connection.textContent||'Reconnecting…'):[reviews?reviews+' to review':'',running?state!.active+' active':'',queued?state!.waiting+' queued':'',attention&&!reviews?'Needs attention':'',state?.paused?'Paused':'',showSuccess?'All downloads complete':''].filter(Boolean).join(', ');
  const name='Download manager'+(description?' · '+description:'');
  if(toggle.getAttribute('aria-label')!==name){toggle.setAttribute('aria-label',name);toggle.title=name;}
  root.hidden=!(open||offline||work||attention||showSuccess);
 }
 const rendered=new Map<string,{item:HTMLElement;signature:string;row:ManagerRow}>();
 const cleared=new Set<string>();
 const finishedRow=(row:ManagerRow)=>row.state==='done'||row.state==='canceled';
 function clearFinished(){if(dead||working||!last?.loaded||last.offline)return;for(const row of last.rows)if(finishedRow(row))cleared.add(row.key);show(last);}
 clear.onclick=clearFinished;
 function expand(value:boolean){const closing=open&&!value;open=value;drawer.hidden=!value;body.hidden=!value;toggle.setAttribute('aria-expanded',String(value));
  if(closing&&last)for(const row of last.rows)if(row.state==='failed'&&!row.review&&!row.retry)acknowledgedFailures.add(row.key);
  if(closing){list.replaceChildren();rendered.clear();if(last&&!last.active&&!last.waiting)clearFinished();}
  if(open&&last)show(last);
  updateIndicator();
 }
 const doc=parent.ownerDocument;
 function outside(event:Event){if(open&&!event.composedPath().includes(root))expand(false);}
 function escape(event:KeyboardEvent){if(open&&event.key==='Escape'){event.preventDefault();expand(false);if(!root.hidden)toggle.focus({preventScroll:true});}}
 doc.addEventListener('pointerdown',outside,true);root.addEventListener('keydown',escape);
 toggle.onclick=()=>expand(!open);
 async function run(action:()=>Promise<void>){if(working||dead)return;working=true;if(last)show(last);try{await action();}catch(error){actions.error((error as Error).message);}finally{working=false;if(!dead&&last)show(last);}}
 pause.onclick=()=>void run(actions.pause);review.onclick=()=>void run(actions.review);
 function show(state:ManagerState){if(dead)return;last=state;
  // Cleanup affects this queue view only. Keep the underlying batch counters,
  // captures and History intact, and reveal a row again if its state changes.
  const present=new Map(state.rows.map(row=>[row.key,row]));
  for(const key of cleared)if(!present.has(key)||!finishedRow(present.get(key)!))cleared.delete(key);
  const rows=state.rows.filter(row=>!cleared.has(row.key)),finished=state.finished&&rows.length>0;
  const busy=state.active+state.waiting>0;
  let status='Idle';
  if(state.offline)status='Reconnecting…';
  else if(!state.loaded)status='Loading…';
  else if(state.paused)status='Paused';
  else if(state.active)status=`Downloading ${state.completed}/${state.total}`;
  else if(state.waiting)status=`${state.waiting} queued`;
  else if(state.reviews)status=`${state.reviews} to review`;
  else if(finished)status='Finished';
  if(subtitle.textContent!==status)subtitle.textContent=status;
  updateIndicator();
  const summary=busy?`All sites · ${state.active} active · ${state.waiting} queued`:'All sites · Queue order';
  if(queueSummary.textContent!==summary)queueSummary.textContent=summary;
  progress.hidden=!busy;progress.setAttribute('aria-valuemin','0');progress.setAttribute('aria-valuemax',String(state.total||1));progress.setAttribute('aria-valuenow',String(state.completed));fill.style.width=(state.total?Math.min(100,state.completed/state.total*100):0)+'%';
  review.textContent=state.reviews?`Review (${state.reviews})`:'Review';review.disabled=working||!!state.offline||!state.reviews;pause.textContent=state.paused?'Resume queue':'Pause all';pause.disabled=working||!!state.offline||!state.loaded||!busy&&!state.paused;
  clear.disabled=working||!!state.offline||!state.loaded||!rows.some(finishedRow);
  notice.textContent=state.offline?'Your queue is saved. Downloads will reconnect when Lumiverse returns.':state.paused?'New starts paused. Active downloads finish safely.':'';
  if(!open)return;
  const scrollTop=body.scrollTop,scrollLeft=body.scrollLeft;
  const focused=document.activeElement as HTMLElement|null,focusKey=list.contains(focused)?focused?.closest<HTMLElement>('[data-key]')?.dataset.key:undefined,focusAction=focused?.dataset.action;
  empty.hidden=!!rows.length;
  for(const [key,entry] of rendered)if(!present.has(key)||cleared.has(key)){entry.item.remove();rendered.delete(key);}
  rows.forEach((row,index)=>{
   const signature=JSON.stringify([row.name,row.source,row.status,row.state,!!row.prioritize,!!row.retry,!!row.review,!!row.cancel,working||!!state.offline]);
   let entry=rendered.get(row.key);
   if(entry?.signature!==signature){
    const item=document.createElement('li');item.className='manager-item';item.dataset.key=row.key;item.dataset.state=row.state;
    el('span',String(index+1),item).className='manager-rank';const copy=el('div','',item);el('div',row.name,copy).className='manager-name';el('div',sourceName(row.source)+' · '+row.status,copy).className='manager-meta';const buttons=el('div','',item);buttons.className='manager-actions';
    const add=(text:string,key:'cancel'|'prioritize'|'retry'|'review')=>{
     if(!row[key])return;
     const b=el('button',text,buttons);b.type='button';b.dataset.action=key==='prioritize'?'priority':key;b.disabled=working||!!state.offline;
     b.setAttribute('aria-label',(key==='cancel'?'Cancel':text)+' '+row.name);
     b.onclick=()=>{const action=rendered.get(row.key)?.row[key];if(action)void run(action);};
     if(key==='cancel')b.className='manager-cancel';
    };
    add('Prioritize','prioritize');add('Retry','retry');add('Review','review');add('×','cancel');
    entry?.item.replaceWith(item);entry={item,signature,row};rendered.set(row.key,entry);
   }else entry.row=row;
   const rank=entry.item.firstElementChild!;
   if(rank.textContent!==String(index+1))rank.textContent=String(index+1);
   if(list.children[index]!==entry.item)list.insertBefore(entry.item,list.children[index]??null);
  });
  if(focusKey&&focusAction){const target=Array.from(list.querySelectorAll<HTMLElement>('[data-key]')).find(e=>e.dataset.key===focusKey)?.querySelector<HTMLButtonElement>(`[data-action="${focusAction}"]`);if(target&&!target.disabled)target.focus({preventScroll:true});}
  // Preserve the user's current position on every render, including async
  // action updates. The browser clamps naturally if the list becomes shorter.
  body.scrollTop=scrollTop;body.scrollLeft=scrollLeft;
 }
 return {root,show,expand,setConnection,dispose(){dead=true;clearTimeout(successTimer);doc.removeEventListener('pointerdown',outside,true);root.removeEventListener('keydown',escape);}};
}
