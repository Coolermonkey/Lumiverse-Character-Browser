import {sourceIds,sourceName,type Source} from './sources';
import type {createDownloadSafety} from '../shared/download-safety';
export type SafetyView=ReturnType<ReturnType<typeof createDownloadSafety>['view']>;
export function safetyWaitText(state:SafetyView|null,source:Source,now=Date.now()){
  if(!state)return 'Checking download safety…';if(state.paused)return 'Downloads paused';if(state.sites[source].paused)return 'Site downloads paused';
  const site=state.sites[source],seconds=Math.max(0,Math.ceil((site.nextAt-now)/1000)),time=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  const reasons:Record<string,string>={'rate-limit':'Site requested a cooldown',verification:'Sign in or verify access, then Continue',access:'Access restricted — check the site before continuing',failures:'Repeated failures — check the site before continuing'};
  if(site.reason)return (reasons[site.reason]||'Downloads paused')+(seconds?' · '+time+' remaining':'');
  return seconds?'Next download in '+time:'Ready';
}
export const downloadSafetyCss=`
.jar-native .download-safety-warning{padding:16px;margin-bottom:16px;border:1px solid #e6a04b;border-inline-start:5px solid #f5a443;border-radius:10px;background:#e995241c;max-width:760px}
.jar-native .download-safety-warning h3{color:var(--cp-warning);margin-top:0}.jar-native .download-safety-warning .check{align-items:center;font-weight:650}
.jar-native .download-safety-warning input[type=checkbox]{accent-color:#eea34c}.jar-native .safety-off{color:var(--cp-warning);font-weight:650}
.jar-native .safety-site{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;max-width:760px;padding:12px 0;border-bottom:1px solid var(--cp-line)}
.jar-native .safety-site>div{flex:1;min-width:160px}.jar-native .safety-site p{margin:3px 0;font-size:13px}.jar-native .safety-pause{border-color:#e6a04b;color:var(--cp-warning)}
.jar-native .queue-pause{margin:6px 0;padding:6px 12px;min-height:44px;border-color:#e6a04b;color:var(--cp-warning)}.jar-native .safety-log{font-size:12px;overflow-wrap:anywhere;max-height:240px;overflow:auto}
`;
export function createDownloadSafetyPanel(root:HTMLElement,actions:{change:(command:string,args:any)=>Promise<void>;refresh:()=>Promise<void>},sources:readonly Source[]=sourceIds){
  const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',parent:HTMLElement=root)=>{const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;};
  let state:SafetyView|null=null,received=0,working=false,dead=false;
  el('h2','Download safety');
  el('p','Control when downloads start. You can still search and preview cards while downloads are paused.').className='muted';
  const warning=el('section');warning.className='download-safety-warning';el('h3','Reduce the risk of access restrictions',warning);
  const label=el('label','',warning);label.className='check';const toggle=el('input','',label);toggle.type='checkbox';toggle.setAttribute('role','switch');toggle.checked=true;toggle.disabled=true;el('span','Download pacing (recommended)',label);
  el('p','Wait at least one minute between download starts on each site. Sites can still limit requests or restrict access.',warning);
  const off=el('p','Pacing is off. Faster downloads may increase the risk of rate limits or account/IP restrictions. You accept this risk by disabling pacing.',warning);off.className='safety-off';off.hidden=true;
  el('p','Site cooldowns, access checks, verification pauses, retry limits and queue limits still apply when pacing is off.',warning).className='muted';
  const message=el('p','Loading safety settings…');message.setAttribute('role','status');
  const retry=el('button','Retry safety settings');retry.type='button';retry.hidden=true;retry.onclick=()=>void actions.refresh();
  const pause=el('button','Pause all downloads');pause.type='button';pause.className='safety-pause';pause.disabled=true;
  el('p','Pausing lets active downloads finish. One download per site can run at a time, up to four in total. Up to 20 cards can wait in the queue.').className='muted';
  const sites=new Map<Source,{status:HTMLElement;resume:HTMLButtonElement;pause:HTMLButtonElement}>();
  for(const source of sources){
    const row=el('div');row.className='safety-site';
    const text=el('div','',row);el('strong',sourceName(source),text);
    const status=el('p','Checking…',text);
    const resume=el('button','Continue '+sourceName(source),row);
    resume.type='button';resume.hidden=true;resume.onclick=()=>void run('resume-downloads',{source});
    const pause=el('button','Pause '+sourceName(source),row);
    pause.type='button';pause.disabled=true;
    pause.onclick=()=>void run('pause-downloads',{source,paused:!state?.sites[source].paused});
    sites.set(source,{status,resume,pause});
  }
  const details=el('details');details.className='cp-disclosure';el('summary','Recent safety events',details);el('p','Only source, time, response code, retry count, and event type are recorded. No card contents, URLs, or credentials.',details).className='muted';const log=el('ol','',details);log.className='safety-log';
  async function run(command:string,args:any){if(dead||working)return;working=true;render();try{await actions.change(command,args);if(!dead)message.textContent='Saved';}catch(error){if(!dead)message.textContent=(error as Error).message;}finally{working=false;if(!dead)render();}}
  toggle.onchange=()=>void run('save-safety',{pacing:toggle.checked});pause.onclick=()=>void run('pause-downloads',{paused:!state?.paused});
  function render(){if(dead)return;toggle.disabled=pause.disabled=working||!state;if(!state)return;if(!working)toggle.checked=state.pacing;off.hidden=state.pacing;pause.textContent=state.paused?'Resume downloads':'Pause all downloads';
    const now=state.now+(Date.now()-received);
    for(const source of sources){const row=sites.get(source)!,site=state.sites[source];row.status.textContent=safetyWaitText(state,source,now);row.resume.hidden=!site.reason;row.resume.disabled=working||site.cooldownUntil>now;row.pause.disabled=working;row.pause.textContent=(site.paused?'Resume ':'Pause ')+sourceName(source);}
  }
  const timer=setInterval(render,1000);
  return {show(value:SafetyView){if(dead)return;state=value;received=Date.now();if(!working)message.textContent='';retry.hidden=true;render();log.replaceChildren();for(const event of [...value.events].reverse().slice(0,20))el('li',new Date(event.at).toLocaleString()+' · '+sourceName(event.source)+' · '+event.event+(event.status?' · HTTP '+event.status:'')+(event.attempt?' · retry '+event.attempt:''),log);},error(messageText:string){if(!dead){message.textContent=messageText;retry.hidden=false;}},dispose(){dead=true;clearInterval(timer);}};
}
