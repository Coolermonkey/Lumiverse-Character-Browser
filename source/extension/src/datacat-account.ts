import {reserveDatacatTab} from './datacat-browser-tab';
type Flow = {id:string;flow:'account'|'guest'|'verification';url:string;expires?:number;interval:number};
type State = {configured:boolean; linked:boolean; official?:boolean;hosted?:boolean;accountState?:string;pending?:Flow;verificationExpiresAt?:string|null};
type Request = (action:string, args?:Record<string,unknown>)=>Promise<any>;
export const datacatAccountCss=`
.jar-native .datacat-connect,.jar-native .datacat-handoff{display:flex;flex-direction:column;gap:10px;min-width:0}
.jar-native .datacat-connect>button,.jar-native .datacat-handoff button{width:100%;min-height:44px;margin:0;align-self:stretch}
.jar-native .datacat-handoff{padding:12px;border:1px solid #b69ae0;border-radius:10px;background:#9470c51a}
.jar-native .datacat-open{display:flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:48px;width:100%;padding:12px;border:1px solid #c5a6ef;border-radius:9px;background:#7651a5;color:#fff;font:inherit;font-weight:600;line-height:1.4;text-align:center;text-decoration:none;overflow-wrap:anywhere}
.jar-native .datacat-handoff summary{cursor:pointer;font-size:13px;padding:8px 0}
.jar-native .datacat-handoff input{box-sizing:border-box;width:100%;min-width:0;margin:8px 0}
`;

export function datacatAccount(host:HTMLElement, request:Request, refresh:()=>Promise<void>,options:{verificationOnly?:boolean;separateSignOut?:boolean;onVerified?:()=>void;onAccessChanged?:()=>void;onLeaseNeeded?:(value:boolean,expiry:string)=>void}={}){
  function add<K extends keyof HTMLElementTagNameMap>(tag:K, label:string, parent:HTMLElement = host){
    const node=document.createElement(tag);
    node.textContent=label;
    parent.append(node);
    return node;
  }
  const group=add('div','');
  group.className='datacat-connect';
  group.hidden=true;
  const setup=add('details','',group);
  const setupLabel=add('summary','Set up Datacat account linking',setup);
  const application=add('a','Request a Character Browser client ID from Datacat',setup);
  application.href='https://datacat.run/creatortools/api-access';
  application.target='_blank'; application.rel='noopener noreferrer';
  const form=add('form','',setup);
  const input=add('input','',add('label','Approved Character Browser client ID',form));
  input.required=true; input.maxLength=160; input.autocomplete='off';
  const save=add('button','Save client ID',form);
  save.type='submit';
  const begin=add('button','Link Datacat account',group);
  begin.className='account-login';
  const verify=add('button','Verify downloads',group);
  const unlink=add('button','Disconnect account',group);
  for(const node of [begin,verify,unlink])node.type='button';
  const verification=add('p','',group);verification.className='datacat-verification';
  const status=add('p','',group);status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const handoff=add('div','',group);handoff.className='datacat-handoff';handoff.hidden=true;
  add('strong','Open Datacat to continue',handoff);
  const approval=add('a','',handoff);
  approval.className='datacat-open';
  approval.target='_blank'; approval.rel='noopener noreferrer'; approval.hidden=true;
  const fallback=add('details','',handoff);
  add('summary','Link not opening? Copy it to your browser',fallback);
  const address=add('input','',fallback);address.readOnly=true;address.setAttribute('aria-label','Datacat browser link');
  address.onclick=()=>address.select();
  const copy=add('button','Copy link',fallback);copy.type='button';
  copy.onclick=async()=>{
    try{await navigator.clipboard.writeText(address.value);status.textContent='Link copied. Paste it into Safari or Chrome, complete the step, then return here.';}
    catch{address.focus();address.select();status.textContent='Select and copy the link above, then paste it into Safari or Chrome.';}
  };
  const cancel=add('button','Cancel request',handoff); cancel.type='button'; cancel.hidden=true;
  let state:State={configured:false,linked:false}, dead=false, working=false;
  let timer:ReturnType<typeof setTimeout>|undefined, pending='',expires=0,checking=false,retries=0;
  let openingTab:ReturnType<typeof reserveDatacatTab>|null=null;
  let expiryTimer:ReturnType<typeof setTimeout>|undefined;
  function renderVerification(){
    clearTimeout(expiryTimer);
    const until=Date.parse(state.verificationExpiresAt||'');
    const valid=Number.isFinite(until)&&until>Date.now()+5000;
    options.onLeaseNeeded?.(state.pending?.flow==='verification'||(state.linked&&'verificationExpiresAt' in state&&!valid),state.verificationExpiresAt||'');
    if(valid){
      verification.textContent='Downloads verified until '+new Date(until).toLocaleString()+'. Datacat sets this expiry; signing in does not make verification permanent.';
      expiryTimer=setTimeout(renderVerification,Math.min(until-Date.now()-5000,60_000));
    }else{
      verification.textContent=Number.isFinite(until)?'Download verification expired. Use Verify downloads when prompted.'+(state.linked?' Your account is still linked.':''):'No active download verification. Use Verify downloads when Datacat requests a security check.';
      if(Number.isFinite(until)&&status.textContent?.startsWith('Downloads verified.'))status.textContent='';
    }
    verification.hidden=!state.configured;
  }
  function render(){
    setup.hidden=!!options.verificationOnly||state.linked||!!state.official||!!pending;
    setupLabel.textContent=state.configured?'Change client ID':'Set up Datacat account linking';
    begin.hidden=!!options.verificationOnly||!state.configured||!!pending; begin.textContent=state.linked?(state.accountState==='linked_anonymous'?'Guest connected':'Signed in'):'Link Datacat account';
    verify.hidden=(!state.configured&&!state.official)||!!pending; unlink.hidden=!!options.separateSignOut||!!options.verificationOnly||!state.linked||!!pending;
    for(const btn of [save,begin,verify,unlink])btn.disabled=working||!!pending;
    if(state.linked)begin.disabled=true;
    handoff.hidden=cancel.hidden=approval.hidden=!pending;
    renderVerification();
  }
  function clear(){clearTimeout(timer);pending='';expires=0;retries=0;approval.removeAttribute('href');address.value='';fallback.open=false;render();}
  function show(value:State){
    if(dead||!value)return;state=value;group.hidden=false;render();
    if(value.pending&&!working&&pending!==value.pending.id){
      try{adopt(value.pending);status.textContent='Resuming your Datacat request. Complete the browser step, or wait while the result is checked.';}
      catch(error){status.textContent=(error as Error).message;}
    }
  }
  async function run(action:()=>Promise<void>){
    if(dead||working)return;
    working=true;render();
    try{await action();}catch(error){if(!dead)status.textContent=(error as Error).message;}
    finally{working=false;if(!dead)render();}
  }
  async function poll(id:string){
    if(dead||pending!==id||checking)return;
    if(expires&&Date.now()>=expires){clear();status.textContent='This Datacat link expired. Start a new request.';return;}
    checking=true;
    try{
      const result=await request('poll',{id});
      if(dead||id!==pending)return;
      if(result.pending){retries=0;timer=setTimeout(()=>void poll(id),Math.max(1000,result.interval||3000));return;}
      clear();
      if(result.verificationExpiresAt)state={...state,verificationExpiresAt:result.verificationExpiresAt};
      status.textContent=result.verified?'Downloads verified. Retry Extract.':result.account?.state==='guest'?'Guest access connected.':'Account linked.';
      renderVerification();
      options.onAccessChanged?.();
      await refresh();
      if(result.verified&&!dead)options.onVerified?.();
    }catch(error){if(!dead&&pending===id){
      if((error as any)?.retryable){
        const delay=Math.min(30000,3000*2**Math.min(retries++,4));
        status.textContent='Connection interrupted. Your Datacat link is still available; checking again shortly.';
        timer=setTimeout(()=>void poll(id),delay);
      }else{clear();status.textContent=(error as Error).message;}
    }}finally{checking=false;}
  }
  function adopt(result:Flow){
    const link=new URL(result.url);
    const pathname=result.flow!=='verification'?'/client-link':'/client-verify';
    if(!['account','guest','verification'].includes(result.flow)||link.origin!=='https://datacat.run'||link.username||link.password||link.pathname!==pathname)throw Error('Invalid Datacat link.');
    clearTimeout(timer);pending=result.id;expires=result.expires||0;retries=0;
    approval.href=link.href;approval.textContent=result.flow==='guest'?'Open Datacat guest access':result.flow==='account'?'Continue to Datacat sign-in':'Open Datacat security check';
    address.value=link.href;
    render();
    timer=setTimeout(()=>void poll(result.id),Math.max(1000,result.interval||3000));
  }
  function start(flow:'account'|'verification'){
    if(dead||working)return Promise.resolve();
    if(pending){handoff.scrollIntoView?.({block:'nearest'});approval.focus();return Promise.resolve();}
    const tab=reserveDatacatTab();openingTab=tab;
    return run(async()=>{
      try{
        status.textContent='Preparing your Datacat link…';status.scrollIntoView?.({block:'nearest'});
        const result=await request(flow);
        if(dead)return;
        adopt({...result,flow:result.flow||flow});
        const opened=tab.navigate(approval.href);
        status.textContent=opened
          ? 'Datacat opened in a new browser tab. Finish there, then return to Lumiverse. This request will resume if you reload.'
          : 'Your browser did not open the new tab. Tap the highlighted Open Datacat button below, then return here when finished.';
        if(!opened){handoff.scrollIntoView?.({block:'nearest'});approval.focus({preventScroll:true});}
      }finally{tab.closeBlank();if(openingTab===tab)openingTab=null;}
    });
  }
  form.onsubmit=e=>{e.preventDefault();void run(async()=>{const value=await request('configure',{clientId:input.value});if(dead)return;input.value='';setup.open=false;show(value);status.textContent='Client ID saved.';options.onAccessChanged?.();await refresh();});};
  begin.onclick=()=>void start('account'); verify.onclick=()=>void start('verification');
  unlink.onclick=()=>void run(async()=>{const value=await request('disconnect');if(dead)return;show(value);status.textContent='Account disconnected.';options.onAccessChanged?.();await refresh();});
  cancel.onclick=()=>{const id=pending;if(!id)return;void run(async()=>{await request('cancel',{id});if(dead||pending!==id)return;clear();status.textContent='Canceled.';await refresh();});};
  const resume=()=>{if(document.hidden||dead)return;renderVerification();if(pending&&!checking){clearTimeout(timer);void poll(pending);}else if(!pending&&!working)void refresh().catch(()=>{});};
  document.addEventListener('visibilitychange',resume);
  return {show,reset(){state={configured:state.configured,official:state.official,hosted:state.hosted,linked:false};clear();status.textContent="";},linked:()=>state.linked,hosted:()=>!!state.hosted||!!state.official||state.linked,verify:()=>start('verification'),dispose(){dead=true;openingTab?.closeBlank();clearTimeout(timer);clearTimeout(expiryTimer);document.removeEventListener('visibilitychange',resume);group.remove();}};
}
