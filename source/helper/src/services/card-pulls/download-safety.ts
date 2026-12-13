export const downloadSources=['janitor','chub','saucepan','datacat'] as const;
export type DownloadSource=typeof downloadSources[number];
export const downloadQueueLimit=20,downloadIntervalMs=60_000;
export function janitorDownloadUrl(value:unknown){const url=new URL(String(value));const id=url.pathname.match(/^\/characters\/([a-f0-9-]{36})(?:[_/].*)?$/i)?.[1];if(url.origin!=='https://janitorai.com'||url.username||url.password||!id)throw Error('Choose a JanitorAI character URL.');return 'https://janitorai.com/characters/'+id.toLowerCase();}
type Site={paused:boolean;lastStart:number;cooldownUntil:number;reason:string;failures:number;batch:number};
type Event={at:number;source:DownloadSource;event:string;status?:number;attempt?:number};
export type DownloadSafetyState={revision:number;pacing:boolean;paused:boolean;sites:Record<DownloadSource,Site>;events:Event[]};
export function initialDownloadSafety():DownloadSafetyState{return {revision:0,pacing:true,paused:false,sites:Object.fromEntries(downloadSources.map(s=>[s,{paused:false,lastStart:0,cooldownUntil:0,reason:'',failures:0,batch:0}])) as Record<DownloadSource,Site>,events:[]};}
export function retryAfterTime(value:string|null|undefined,now=Date.now()){
  if(!value)return 0;
  const seconds=Number(value),date=Number.isFinite(seconds)&&seconds>=0?now+seconds*1000:Date.parse(value);
  return Number.isFinite(date)&&date>now?Math.min(date,Number.MAX_SAFE_INTEGER):0;
}
export function createDownloadSafety(read:()=>DownloadSafetyState|null,write:(state:DownloadSafetyState)=>void,now=Date.now){
  let state=structuredClone(read()??initialDownloadSafety());
  if(typeof state.pacing!=='boolean'||typeof state.paused!=='boolean'||!Number.isSafeInteger(state.revision)||!Array.isArray(state.events)||downloadSources.some(s=>!state.sites?.[s]||typeof state.sites[s].reason!=='string'||typeof state.sites[s].paused!=='boolean'||['lastStart','cooldownUntil','failures','batch'].some(k=>!Number.isFinite((state.sites[s] as any)[k])||(state.sites[s] as any)[k]<0)))throw Error('Download safety state needs repair. Downloads remain unavailable.');
  // Retire per-site opt-outs and the old count checkpoint. Keep the legacy
  // counter at zero for storage compatibility; preserve real pauses/cooldowns.
  for(const id of downloadSources){const {pacing:_legacy,...site}=state.sites[id] as Site&{pacing?:boolean};site.batch=0;if(site.reason==='batch')site.reason='';state.sites[id]=site;}
  const source=(value:unknown):DownloadSource=>{if(!downloadSources.includes(value as DownloadSource))throw Error('Choose a valid download source.');return value as DownloadSource;};
  const change=(fn:(next:DownloadSafetyState)=>void)=>{const next=structuredClone(state);fn(next);next.revision++;write(next);state=next;};
  const event=(s:DownloadSafetyState,site:DownloadSource,name:string,status?:number,attempt?:number)=>{s.events.push({at:now(),source:site,event:name,...(Number.isInteger(status)?{status}:{}),...(Number.isInteger(attempt)?{attempt}:{})});s.events=s.events.slice(-100);};
  function view(){return {...structuredClone(state),now:now(),intervalMs:downloadIntervalMs,queueLimit:downloadQueueLimit,sites:Object.fromEntries(downloadSources.map(site=>{const s=state.sites[site];return [site,{...s,nextAt:Math.max(s.cooldownUntil,state.pacing&&s.lastStart?s.lastStart+downloadIntervalMs:0),reason:s.reason}];})) as Record<DownloadSource,Site&{nextAt:number}>};}
  return {
    view,
    configure(pacing:unknown,value?:unknown){if(value!==undefined)throw Error('Pacing now uses one master control. Refresh Character Browser settings.');if(typeof pacing!=='boolean')throw Error('Choose whether extraction pacing is enabled.');change(s=>{s.pacing=pacing;});return view();},
    pause(paused:unknown,value?:unknown){if(typeof paused!=='boolean')throw Error('Choose whether downloads are paused.');const site=value===undefined?null:source(value);change(s=>{if(site)s.sites[site].paused=paused;else s.paused=paused;});return view();},
    resume(value:unknown){const site=source(value);if(state.sites[site].cooldownUntil>now())throw Error('The site cooldown has not ended. Wait for the countdown.');change(s=>{Object.assign(s.sites[site],{reason:'',failures:0,batch:0});event(s,site,'continued');});return view();},
    verified(value:unknown){const site=source(value);if(state.sites[site].reason==='verification')change(s=>{s.sites[site].reason='';event(s,site,'verification-completed');});},
    reserve(value:unknown){const site=source(value),snapshot=view(),s=snapshot.sites[site];
      if(snapshot.paused||s.paused||s.reason||s.nextAt>now())return {allowed:false,safety:snapshot};
      change(next=>{next.sites[site].lastStart=now();event(next,site,'started');});return {allowed:true,safety:view()};
    },
    success(value:unknown){const site=source(value);change(s=>{s.sites[site].failures=0;event(s,site,'completed');});},
    canceled(value:unknown){const site=source(value);change(s=>event(s,site,'canceled'));},
    retry(value:unknown,attempt:number,status?:number){const site=source(value);change(s=>event(s,site,'read-retry',status,attempt));},
    failure(value:unknown,error:any,issue?:{status:number;retryAfter?:string|null}){const site=source(value),message=String(error?.message||''),status=issue?.status??error?.status;
      change(s=>{const row=s.sites[site];row.failures++;
        if(status===429||retryAfterTime(issue?.retryAfter,now())||/limiting requests|too many requests/i.test(message)){row.cooldownUntil=Math.max(row.cooldownUntil,retryAfterTime(issue?.retryAfter,now())||now()+15*60_000);row.reason='rate-limit';}
        else if(error?.code==='DATACAT_VERIFICATION_REQUIRED'||/verification|captcha|cloudflare|security check|log in|sign in|access expired/i.test(message))row.reason='verification';
        else if(status===401||status===403||/restricted access|forbidden|declined.*403/i.test(message))row.reason='access';
        else if(row.failures>=3){row.reason='failures';row.cooldownUntil=Math.max(row.cooldownUntil,now()+5*60_000);}
        event(s,site,'failed',status);
      });
    }
  };
}
