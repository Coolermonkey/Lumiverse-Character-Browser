import {accountSources,type AccountSource,type AccountStatus} from '../shared/accounts';
import {sourceName} from './sources';
import {wireSourceLink} from './page-info';

export function signInError(message:string){
  if(/(?:^|\s)(?:page\.)?(?:goto|screenshot|evaluate|waitForTimeout):|NS_BINDING_ABORTED|net::ERR_|Call log:|Target page, context or browser has been closed/i.test(message)){
    return 'Sign-in was interrupted. Check your account status and try again if you’re still signed out.';
  }
  if(/browserType\.launch|launchPersistentContext|Failed to launch browser/i.test(message)){
    return 'The browser couldn’t open. Check Browser integration in Settings and try again.';
  }
  return message;
}

// The standalone helper predates the account dropdown and still names the old location in errors.
export function accountErrorMessage(message:string){
  return message
    .replace(/\bCard\s+Pulls\b/gi,'Character Browser')
    .replace(/(Log in again|Check your account|(?:Log|Sign) in to (?:JanitorAI|Chub\.ai|Saucepan|Datacat)(?: again)?) (?:in|from) Character Browser settings/gi,"$1 using the site's account status on Browse")
    .replace('Open Character Browser settings to log in to JanitorAI or verify access on your Lumiverse PC','Open the JanitorAI account status on Browse to sign in or verify access')
    .replace('Add the client ID Datacat approved for Character Browser in Settings first','Open the Datacat account status on Browse and enter your approved client ID first')
    .replace(/\b(Log|log) in\b/g,(_,verb)=>verb==='Log'?'Sign in':'sign in');
}

export function createAccountIndicator(host:HTMLElement,dropdown:HTMLElement,showSite:(site:AccountSource)=>void,onClose:()=>void){
  const badge=document.createElement('button'),text=document.createElement('span');
  badge.type='button';badge.className='source-account-status';
  dropdown.id='pulls-account-dropdown';dropdown.className='account-dropdown';dropdown.hidden=true;
  dropdown.setAttribute('role','region');badge.setAttribute('aria-controls',dropdown.id);badge.setAttribute('aria-expanded','false');
  text.setAttribute('role','status');text.setAttribute('aria-atomic','true');badge.append(text);host.append(badge);
  const statuses=new Map<AccountSource,AccountStatus>();
  let source:AccountSource='janitor',checking=true,needsLease=false,challenged=false,lease='',browserRequired=false;
  let pressedInside=false;
  const inside=(event:Event)=>event.composedPath().some(node=>node===badge||node===dropdown);
  function pointerStart(event:Event){pressedInside=inside(event);}
  function pointerCancel(){pressedInside=false;}
  function outside(event:Event){
    const beganInside=pressedInside;pressedInside=false;
    if(inside(event)||beganInside)return;
    // Dismiss on a completed tap, never on a scroll or transient mobile focus
    // change. Consume the dismissal so it cannot also open a card underneath.
    const navigation=event.composedPath().some(node=>(node as HTMLElement)?.matches?.('.site-switcher,.workspace-tabs'));
    if(!navigation){event.preventDefault();event.stopPropagation();}
    close();
  }
  function keyboardOutside(event:KeyboardEvent){if(event.key==='Tab'&&!inside(event))close();}
  function escape(event:KeyboardEvent){
    if(event.key!=='Escape'||event.defaultPrevented||event.isComposing)return;
    event.preventDefault();event.stopPropagation();close(true);
  }
  function open(){
    if(!dropdown.hidden)return;
    dropdown.setAttribute('aria-label',sourceName(source)+' account');dropdown.hidden=false;dropdown.scrollTop=0;
    badge.setAttribute('aria-expanded','true');
    host.ownerDocument.addEventListener('pointerdown',pointerStart,true);
    host.ownerDocument.addEventListener('pointercancel',pointerCancel,true);
    host.ownerDocument.addEventListener('click',outside,true);
    host.ownerDocument.addEventListener('keyup',keyboardOutside,true);
    showSite(source);
  }
  function close(focus=false){
    if(dropdown.hidden)return;
    host.ownerDocument.removeEventListener('pointerdown',pointerStart,true);
    host.ownerDocument.removeEventListener('pointercancel',pointerCancel,true);
    host.ownerDocument.removeEventListener('click',outside,true);
    host.ownerDocument.removeEventListener('keyup',keyboardOutside,true);
    pressedInside=false;
    dropdown.hidden=true;badge.setAttribute('aria-expanded','false');
    onClose();
    if(focus)badge.focus({preventScroll:true});
  }
  badge.onclick=()=>dropdown.hidden?open():close();
  badge.onkeydown=event=>{if(!dropdown.hidden)escape(event);};
  dropdown.onkeydown=escape;
  function render(){
    const state=statuses.get(source)?.state;
    let label=checking?'Checking…':'Unknown',tone='neutral';
    if(state==='signed_out'||state==='guest'){label='Signed out';tone='danger';}
    else if(state==='expired'){label='Sign in again';tone='warning';}
    else if(state==='verification_required'||(source==='datacat'&&(challenged||(state==='signed_in'&&needsLease)))){
      label=source==='datacat'?'Verify downloads':'Verify account';tone='warning';
    }else if(state==='signed_in'){label='Signed in';tone='success';}
    if(source==='janitor'&&browserRequired){label='Browser needed';tone='neutral';}
    const description=label+' · '+sourceName(source)+' account options';
    if(badge.title!==description){
      badge.title=description;badge.setAttribute('aria-label',description);
      if(text.textContent!==label)text.textContent=label;
      badge.dataset.tone=tone;
    }
  }
  render();
  return {
    open,close,isOpen:()=>!dropdown.hidden,
    browserRequired(value:boolean){browserRequired=value;render();},
    dispose(){close();badge.onclick=null;badge.onkeydown=null;dropdown.onkeydown=null;},
    select(site:AccountSource){if(site!==source)close();source=site;render();},
    show(accounts:AccountStatus[]){checking=false;for(const account of accounts)statuses.set(account.source,account);render();},
    unavailable(){checking=false;statuses.clear();render();},
    leaseNeeded(value:boolean,expiry:string){if(expiry&&expiry!==lease&&!value)challenged=false;lease=expiry;needsLease=value;render();},
    challenge(value:boolean){challenged=value;render();},
  };
}

export type AccountAction={source:AccountSource;kind:'login'|'logout';desktop?:boolean};
export function createAccountPanel(root:HTMLElement,actions:{login:(source:AccountSource,desktop?:boolean)=>Promise<void>;signOut?:(source:AccountSource)=>Promise<void>;check:()=>Promise<void>;linkChub?:(token:string)=>Promise<void>;cancelWaiting?:()=>void},sources:readonly AccountSource[]=accountSources){
  const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text:string,parent:HTMLElement)=>{const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;};
  const heading=el('div','',root);heading.className='results-header';
  const identity=el('div','',heading);identity.className='dropdown-account-heading';
  const siteName=el('strong','',identity);
  const check=el('button','Check all accounts',heading);check.type='button';
  const feedback=el('div','',root);
  const notice=el('p','',feedback);notice.className='muted';notice.setAttribute('role','status');notice.hidden=true;
  const waiting=el('div','',feedback);waiting.hidden=true;
  const waitText=el('span','',waiting);waitText.setAttribute('role','status');
  const cancelWait=el('button','Cancel request',waiting);cancelWait.type='button';cancelWait.onclick=()=>actions.cancelWaiting?.();
  let canOpenDesktop=false,busy=false,dead=false,checking:'queued'|'running'|null=null;
  const cards=new Map<AccountSource,{box:HTMLElement;status:HTMLElement;time:HTMLElement;button:HTMLButtonElement;desktop:HTMLButtonElement;logout?:HTMLButtonElement;action?:AccountAction;queued?:boolean}>();
  function renderButtons(source:AccountSource){
    const card=cards.get(source)!;
    const state=card.box.dataset.state,signedIn=state==='signed_in';
    const label=signedIn?'Signed in':state==='expired'?'Sign in again':state==='verification_required'?'Verify account':'Sign in';
    const loginText=card.action?.kind==='login'?(card.queued?'Sign-in queued…':'Opening sign-in…'):label;
    if(card.button.textContent!==loginText)card.button.textContent=loginText;
    card.button.setAttribute('aria-label',card.action?.kind==='login'?card.button.textContent:state==='verification_required'?'Verify account on '+sourceName(source):label+' to '+sourceName(source));
    card.button.disabled=signedIn||!!card.action||source==='chub'&&linking;
    card.desktop.hidden=!canOpenDesktop||source==='datacat'||signedIn;
    card.desktop.disabled=!card.desktop.hidden&&card.button.disabled;
    if(card.logout){
      card.logout.hidden=state==='signed_out'&&card.action?.kind!=='logout';
      card.logout.disabled=!!card.action||source==='chub'&&linking;
      const logoutText=card.action?.kind==='logout'?(card.queued?'Sign-out queued…':'Signing out…'):'Sign out';
      if(card.logout.textContent!==logoutText)card.logout.textContent=logoutText;
    }
  }
  function renderCheck(){
    check.disabled=busy||!!checking;
    const label=checking==='queued'?'Check queued…':checking==='running'?'Checking accounts…':'Check all accounts';
    if(check.textContent!==label)check.textContent=label;
  }
  const run=async(action:()=>Promise<void>)=>{notice.hidden=true;try{await action();}catch(e){if(!dead){notice.hidden=false;notice.textContent=(e as Error).message;}}};
  function press(source:AccountSource,kind:AccountAction['kind'],handler:()=>Promise<void>){
    const card=cards.get(source)!;
    if(card.action)return;
    const pressed={kind,source};card.action=pressed;renderButtons(source);
    void run(async()=>{
      try{await handler();}
      finally{if(!dead&&card.action===pressed){card.action=undefined;renderButtons(source);}}
    });
  }
  check.onclick=()=>{if(!busy)void run(actions.check);};
  for(const source of sources){
    const status=el('span','Not checked yet',identity);status.className='account-state';status.setAttribute('role','status');status.hidden=true;
    const box=el('div','',root);box.className='account-card';box.dataset.source=source;box.hidden=true;
    const time=el('p','',box);time.className='muted';
    const button=el('button','Sign in',box);button.type='button';button.className='account-login primary';button.setAttribute('aria-label','Sign in to '+sourceName(source));button.onclick=()=>{if(!button.disabled)press(source,'login',()=>actions.login(source));};
    const signOut=actions.signOut;
    const desktop=el('button','Sign in on the Lumiverse computer',box);
    desktop.type='button';desktop.hidden=true;desktop.className='account-desktop-login';
    desktop.title='Open a separate browser window on the computer running Lumiverse.';
    desktop.onclick=()=>{if(!desktop.hidden&&!desktop.disabled)press(source,'login',()=>actions.login(source,true));};
    const card={box,status,time,button,desktop,logout:signOut?el('button','Sign out',box):undefined};
    cards.set(source,card);
    const logout=card.logout;
    if(signOut&&logout){
      logout.type='button';
      logout.setAttribute('aria-label','Sign out of '+sourceName(source));
      logout.onclick=()=>{if(!logout.disabled)press(source,'logout',()=>signOut(source));};
    }
  }
  let linking=false,connect:HTMLButtonElement|undefined,tokenField:HTMLInputElement|undefined,chubOptions:HTMLDetailsElement|undefined;
  function clearToken(){
    if(tokenField)tokenField.value='';
    if(chubOptions)chubOptions.open=false;
  }
  if(actions.linkChub){
    const linkChub=actions.linkChub;
    const details=el('details','',cards.get('chub')!.box);details.className='cp-disclosure';
    chubOptions=details;
    el('summary','Sign in another way?',details);
    el('p','Sign in to Chub.ai in your browser. Copy an access token from the Tokens page and paste it below.',details);
    const link=el('a','Open Chub.ai’s Tokens page ↗',details);
    link.className='account-token-link';
    link.target='_blank';link.rel='noopener noreferrer';
    wireSourceLink(link,'chub','https://chub.ai/my_stages?active=tokens','Copy this address to open Chub.ai in your browser.');
    const form=el('form','',details),input=el('input','',el('label','Chub.ai access token',form));
    tokenField=input;input.required=true;input.type='password';input.autocomplete='off';input.maxLength=4096;input.spellcheck=false;
    const submit=el('button','Connect Chub.ai account',form);connect=submit;submit.type='submit';
    const result=el('p','',form);result.setAttribute('role','status');
    form.onsubmit=async event=>{
      event.preventDefault();
      if(busy||linking||!input.value.trim())return;
      linking=true;submit.disabled=true;submit.textContent='Connecting…';const token=input.value.trim();input.value='';
      renderButtons('chub');
      result.textContent='Checking the Chub.ai account…';
      try{await linkChub(token);if(!dead){result.textContent='Chub.ai account connected.';details.open=false;}}
      catch(error){if(!dead)result.textContent=(error as Error).message;}
      finally{linking=false;if(!dead){submit.disabled=busy;submit.textContent='Connect Chub.ai account';renderButtons('chub');}}
    };
  }
  return {
    clearToken,
    desktopAvailable(value:boolean){
      if(value===canOpenDesktop)return;
      canOpenDesktop=value;
      for(const site of cards.keys())renderButtons(site);
    },
    feedback,datacatBox:cards.get('datacat')?.box,
    select(source:AccountSource){
      if(source!=='chub')clearToken();
      siteName.textContent=sourceName(source);
      for(const [site,card] of cards)card.status.hidden=card.box.hidden=site!==source;
    },
    datacatMethod(configured:boolean){const button=cards.get('datacat')!.button;button.hidden=configured;},
    show(accounts:AccountStatus[]){if(dead||!Array.isArray(accounts))return;for(const account of accounts){const c=cards.get(account.source);if(!c)continue;
      const text=account.state==='signed_in'?(account.username?'Signed in as '+account.username:'Signed in · username unavailable'):account.state==='expired'?'Session expired. Sign in again.':account.state==='signed_out'?'Signed out':account.state==='guest'?'Guest access':account.state==='verification_required'?'Verify your account to continue.':account.state==='error'?'Could not check account status. Try again.':'Not checked yet';
      c.status.textContent=text;c.box.dataset.state=account.state;
      const signedIn=account.state==='signed_in';
      renderButtons(account.source);
      if(account.source==='chub'&&chubOptions){
        chubOptions.hidden=signedIn;
        if(signedIn)clearToken();
      }
      c.time.textContent=account.checkedAt>0&&account.state!=='unknown'?'Checked '+new Date(account.checkedAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):'';
    }},
    busy(value:boolean){busy=value;renderCheck();if(connect)connect.disabled=value||linking;},
    checkState(value:typeof checking){checking=value;renderCheck();},
    action(source:AccountSource,kind?:AccountAction['kind'],queued=false){
      const card=cards.get(source)!;card.action=kind?{source,kind}:undefined;card.queued=queued;renderButtons(source);
    },
    waiting(action:AccountAction|null,reason=''){
      waiting.hidden=!action;
      const message=action?sourceName(action.source)+(action.kind==='login'?' sign-in will open ':' will sign out ')+reason+'. ':'';
      if(waitText.textContent!==message)waitText.textContent=message;
    },
    error(message:string){if(!dead){notice.hidden=false;notice.textContent=message;}},
    dispose(){dead=true;clearToken();},
  };
}
