import type {SpindleFrontendContext} from 'lumiverse-spindle-types';
import type {LoginViewAccess} from '../shared/login-view';
import {sourceName,type Source} from './sources';
import {wireSourceLink} from './page-info';
import {spinnerSlot} from './loading-indicator';

export const loginViewCss=`
.jar-native.login-view{position:relative;padding:10px;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;height:min(790px,calc(var(--login-viewport,100dvh) - 110px));min-height:160px;overflow:auto;width:100%;min-width:0}
.login-view *{box-sizing:border-box}.login-view [hidden]{display:none!important}
.login-view .login-toolbar{position:relative;display:flex;align-items:center;justify-content:space-between;gap:8px;flex:none}
.login-view .login-toolbar::after{content:'';position:absolute;inset:auto 0 -1px;height:2px;background:var(--cp-accent,#bc9ee7);opacity:0;pointer-events:none}
.login-view .login-toolbar[data-sending=true]::after{opacity:1;transition:opacity .12s ease .32s}
@media(prefers-reduced-motion:reduce){.login-view .login-toolbar[data-sending=true]::after{transition-duration:0s}}
.jar-native.login-view[data-fit=true]{height:100%;min-height:0;padding:0;gap:0;overflow:hidden}
.login-view[data-fit=true] .login-toolbar{padding:4px 9px;border-bottom:1px solid var(--lumiverse-border,#ffffff25)}
.login-view .login-identity{display:flex;flex:1;min-width:0;flex-direction:column;align-items:flex-start}
.login-view .login-title{font-size:15px;font-weight:600}
.login-view .login-identity select{flex:none;width:100%}
.login-view[data-fit=true] .login-status:not(:empty),.login-view[data-fit=true] .google-help{padding:6px 10px}
.login-view[data-fit=true] .google-help{overflow:auto}
.login-view[data-fit=true] .login-stage{min-height:0;border:0;border-radius:0}
.login-view .login-host{font-size:13px;color:var(--cp-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%;min-width:0}
.jar-native.login-view .login-touch-surface{display:block;margin:0;padding:0}.login-view .login-toolbar button{flex:none}.login-view select{min-width:0;max-width:100%;font-size:16px;flex:1}
.login-view .login-stage{position:relative;overflow:auto;min-height:60px;flex:1;background:var(--cp-panel,#15131b);border:1px solid #ffffff25;border-radius:10px;overscroll-behavior:contain}
.login-view .login-wait{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:16px;padding:24px;text-align:center;color:var(--cp-muted,#c7becf);font-size:15px}
.login-view .login-wait .cp-spinner{color:var(--cp-accent,#bc9ee7)}
.jar-native.login-view .login-wait .cp-spinner:empty::before{width:26px;height:26px;border-width:3px}
.login-view .login-page{container-type:inline-size}
@media(prefers-reduced-motion:no-preference){
 .login-view .login-page:not([hidden]){animation:cb-signin-ready .14s ease-out}
 @keyframes cb-signin-ready{from{opacity:0}to{opacity:1}}
}
@media(prefers-reduced-motion:reduce){.jar-native.login-view .login-wait .cp-spinner:empty::before{animation:none}}
.jar-native.login-view .login-screen{display:block;float:none;width:100%;height:auto;max-width:none;max-height:none;object-fit:contain;margin:0 auto;border:0;border-radius:0;touch-action:pan-y;user-select:none;cursor:pointer}
.jar-native.login-view .login-screen[aria-busy=true]{cursor:progress}
.login-view button{min-width:44px;min-height:44px;padding:8px 10px;font-size:14px;touch-action:manipulation}.login-view button:disabled{opacity:.5;cursor:wait}
.login-view .login-status{flex:none;font-size:13px;line-height:1.35;margin:0;min-height:1.35em;color:var(--text-secondary,#c7becf)}.login-view .login-status[data-error=true]{color:#ffbc9b}

.login-view .login-entry{position:absolute;width:1px;height:1px;clip-path:inset(50%);pointer-events:none}
.login-view .login-status[data-overlay=true][data-error=true]{position:absolute;z-index:5;bottom:8px;left:8px;right:8px;padding:6px 10px;border-radius:6px;background:var(--cp-panel,#15131b);pointer-events:none}
.login-view .login-status:empty{display:none}
.login-view .login-status[data-sending=true],.login-view[data-waiting=true] .login-status{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;pointer-events:none}
.login-view .google-help{display:grid;gap:12px;line-height:1.45}
.login-view .google-help p{margin:0}
.jar-native.login-view .google-help button,.jar-native.login-view a.login-settings-link{display:flex;align-items:center;justify-content:center;text-align:center;width:100%;min-height:48px;padding:10px 14px;border-radius:9px;font:inherit;cursor:pointer}
.jar-native.login-view a.login-settings-link{border:1px solid #ffffff30;background:var(--bg-secondary,#292334);color:inherit;text-decoration:none}
.login-view .login-settings-link:focus-visible{outline:3px solid currentColor;outline-offset:2px}
.login-view .login-page{position:relative;width:100%;margin:0 auto}
.login-view .live-keyboard{position:absolute;display:block;margin:0;z-index:1}
.login-view .login-draft{position:absolute;display:flex;align-items:center;overflow:hidden;pointer-events:none;white-space:pre;user-select:none}
.jar-native.login-view .login-draft,.jar-native.login-view .live-keyboard input:not([type=checkbox]){
 padding:0 var(--field-padding,10px);font:var(--field-size,16px) system-ui;
 background:var(--field-bg,var(--cp-raised,#211d29));color:var(--field-fg,var(--cp-text,#fff));
 border:1px solid transparent;border-radius:var(--field-radius,8px)
}
.jar-native.login-view .live-keyboard input:not([type=checkbox]){width:100%;height:100%;min-height:0;margin:0;outline:none;caret-color:currentColor;border-color:var(--cp-accent,#bc9ee7)}
.jar-native.login-view .live-keyboard input::placeholder{color:inherit;opacity:.7}
.jar-native.login-view .live-keyboard input::-ms-reveal{display:none}
.jar-native.login-view .live-keyboard input::-ms-clear{display:none}
@media(pointer:coarse){.jar-native.login-view .live-keyboard input:not([type=checkbox]),.jar-native.login-view .login-draft{font-size:max(16px,var(--field-size,16px))}}
.login-view .login-stage{overflow-anchor:none;touch-action:pan-y;-webkit-overflow-scrolling:touch}

@media(max-height:550px){.jar-native.login-view{gap:4px;padding:6px}}
`;

export function createLoginView(ctx:SpindleFrontendContext,source:Source,access:LoginViewAccess|null,actions:{request:(command:string,args:any,timeout?:number)=>Promise<any>;cancel:(reopenEmail?:boolean)=>Promise<unknown>;onEnded?:()=>void}){
 const modal=ctx.ui.showModal({title:'Sign in to '+sourceName(source),width:480,maxHeight:access?.desktop?360:940,persistent:true});
 if(access?.desktop){
  const panel=document.createElement('div');panel.className='jar-native google-help';
  const info=document.createElement('p');info.setAttribute('role','status');
  info.textContent='Finish signing in to '+sourceName(source)+' in the separate browser window on the computer running Lumiverse. This dialog closes when your account is confirmed.';
  const hint=document.createElement('p');hint.className='muted';
  hint.textContent='If no window appears, cancel and choose Sign in to use the panel here.';
  const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel sign-in';
  panel.append(info,hint,cancel);modal.root.append(panel);
  let finished=false,closed=false;
  const dismiss=()=>{if(!closed)modal.dismiss();};
  cancel.onclick=dismiss;
  modal.onDismiss(()=>{
   if(closed)return;
   closed=true;
   if(!finished)void actions.cancel().catch(()=>{});
  });
  return {finish(){finished=true;dismiss();},dismiss,connect(){ /* Already connected. */ }};
 }
 const body=document.createElement('div');body.className='jar-native login-view';modal.root.append(body);
 const add=<K extends keyof HTMLElementTagNameMap>(tag:K,value:string,parent:HTMLElement=body)=>{const n=document.createElement(tag);n.textContent=value;parent.append(n);return n;};
 const toolbar=add('div','');toolbar.className='login-toolbar';
 const identity=add('div','',toolbar);identity.className='login-identity';
 // Spindle supplies a title-only header for persistent dialogs. Consolidate
 // this dialog's title and controls only when its own shell is recognizable.
 const wrap=modal.root.parentElement,header=wrap?.previousElementSibling;
 if(modal.root.hasAttribute('data-spindle-modal')&&wrap?.parentElement&&header?.querySelector('h3')?.textContent==='Sign in to '+sourceName(source)){
  (header as HTMLElement).style.display='none';
  Object.assign(wrap.parentElement.style,{height:'100%'});
  Object.assign(wrap.style,{padding:'0',minHeight:'0',overflow:'hidden',display:'flex',flexDirection:'column'});
  Object.assign(modal.root.style,{flex:'1',minHeight:'0'});
  body.dataset.fit='true';
  add('strong','Sign in to '+sourceName(source),identity).className='login-title';
 }
 const domain={janitor:'janitorai.com',saucepan:'saucepan.ai',chub:'chub.ai',datacat:'datacat.run'}[source];
 const host=add('span',domain,identity);host.className='login-host';
 const tabs=add('select','',identity);tabs.setAttribute('aria-label','Sign-in page');tabs.hidden=true;
 const cancel=add('button','Cancel',toolbar);cancel.type='button';cancel.setAttribute('aria-label','Cancel sign-in');
 const status=add('p','Opening sign-in…');status.className='login-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const retryFrame=add('button','Retry sign-in page');retryFrame.type='button';retryFrame.hidden=true;
 retryFrame.onclick=()=>{if(!polling&&!busy&&!closed&&!closing){retryFrame.hidden=true;showWait('Reconnecting…');void refresh();}};
 const googleHelp=add('div','');googleHelp.className='google-help';googleHelp.hidden=true;
 const instructions={
  chub:'Sign in to Chub.ai in your browser. Close this panel and open the Chub.ai account menu in Browse. Choose “Sign in another way?” to connect with an access token.',
  datacat:'Close this panel, choose Datacat on Browse, and tap its account status. Choose Link Datacat account to open Datacat in your browser.',
  saucepan:'Close this panel and use a sign-in method offered directly by Saucepan.'
 };
 if(source==='janitor'){
  add('p','Enter the email linked to your JanitorAI account in the Email field, then enter your JanitorAI password.',googleHelp);
  const email=add('button','Use email and password',googleHelp);email.type='button';email.className='primary';
  email.onclick=()=>{
   if(busy||closing||closed)return;
   const siteTab=Array.from(tabs.options).find(tab=>['janitorai.com','www.janitorai.com'].includes(tab.text));
   if(siteTab)void act({kind:'select',pageId:siteTab.value},'Opening email sign-in…');
   else void closeSignIn(true);
  };
  const setup=add('p','',googleHelp);
  add('strong','Haven’t set a JanitorAI password yet? ',setup);
  setup.append('Open account settings, sign in with Google if prompted, then create a password under Security. Return here and choose Use email and password.');
 }else add('p',instructions[source],googleHelp);
 if(source==='janitor'||source==='chub'){
  const link=add('a',source==='chub'?'Open Chub.ai’s Tokens page':'Open JanitorAI account settings',googleHelp);
  link.className='login-settings-link';
  link.target='_blank';link.rel='noopener noreferrer';
  wireSourceLink(link,source,source==='chub'?'https://chub.ai/my_stages?active=tokens':'https://janitorai.com/profile-settings','Open this address in your browser.');
 }
 const stage=add('div','');stage.className='login-stage';
 const wait=add('div','',stage);wait.className='login-wait';wait.setAttribute('aria-hidden','true');
 const icon=add('span','',wait);
 const waitLabel=add('span','',wait);
 const spin=spinnerSlot(icon,ctx.components,24);spin(true);
 let firstFrame=true;
 const pageSurface=add('div','',stage);pageSurface.className='login-page';
 const entry=add('span','',pageSurface);entry.className='login-entry';entry.tabIndex=-1;
 entry.setAttribute('aria-label','Enter sign-in fields');
 const touchSurface=add('label','',pageSurface);touchSurface.className='login-touch-surface';
 const screen=add('img','',touchSurface);screen.className='login-screen';screen.alt=sourceName(source)+' interactive sign-in page';screen.draggable=false;screen.hidden=true;
 screen.setAttribute('aria-label','Sign-in page. Tap a field to type or swipe to scroll.');
 const keyboardLabel=add('span','',pageSurface);keyboardLabel.className='live-keyboard';keyboardLabel.hidden=true;
 const keyboard=add('input','',keyboardLabel);keyboard.autocomplete='off';keyboard.spellcheck=false;
 keyboard.maxLength=4096;keyboard.setAttribute('autocapitalize','none');keyboard.setAttribute('aria-label','Remote keyboard');


 let closed=false,closing=false,finished=false,busy=false,polling=false,expired=false,frame:any=null,timer:ReturnType<typeof setTimeout>|undefined;
 let refreshPending=false,queuedPress=false,revision=0,inFlight=false,activeUntil=0;
 let endTimer:ReturnType<typeof setTimeout>|undefined;
 const opening='Opening '+sourceName(source)+'…';
 function showWait(label:string){
  body.dataset.waiting='true';wait.hidden=false;pageSurface.hidden=true;spin(true);
  if(waitLabel.textContent!==label)waitLabel.textContent=label;
  message(label);
 }
 function hideWait(){
  body.dataset.waiting='false';wait.hidden=true;spin(false);
 }
 const win=document.defaultView,viewport=win?.visualViewport;
 let layoutFrame:number|undefined;
 function fitFocusedField(){
  layoutFrame=undefined;
  if(closed||!win)return;
  const height=viewport?.height??win.innerHeight,top=viewport?.offsetTop??0;
  if(height<=0)return;
  body.style.setProperty('--login-viewport',height+'px');
  const inline=!keyboardLabel.hidden&&keyboard.matches(':focus');
  if(!inline){body.style.removeProperty('max-height');return;}
  // The phone keyboard can cover part of a full-height Spindle modal. Fit the
  // form to the visible area before measuring the editor, including Lumi's zoom.
  const panel=body.getBoundingClientRect(),scale=panel.width/body.offsetWidth||1;
  const bottom=top+height;
  body.style.maxHeight=Math.max(0,Math.floor((bottom-panel.top)/scale))+'px';
  const clip=stage.getBoundingClientRect();
  const visibleTop=Math.max(clip.top,top),visibleBottom=Math.min(clip.bottom,bottom);
  if(visibleBottom<=visibleTop)return;
  const {top:fieldTop,bottom:fieldBottom}=keyboard.getBoundingClientRect();
  const margin=Math.min(20*scale,Math.max(0,(visibleBottom-visibleTop-(fieldBottom-fieldTop))/2));
  // Do not nudge a fully visible field just to give it extra padding.
  const delta=fieldTop<visibleTop?fieldTop-visibleTop-margin:fieldBottom>visibleBottom?fieldBottom-visibleBottom+margin:0;
  if(Math.abs(delta)>=1)stage.scrollTop+=delta/scale;
 }
 function scheduleLayout(){
  if(!closed&&win&&layoutFrame===undefined)layoutFrame=win.requestAnimationFrame(fitFocusedField);
 }
 viewport?.addEventListener('resize',scheduleLayout);viewport?.addEventListener('scroll',scheduleLayout);
 win?.addEventListener('resize',scheduleLayout);
 const layoutObserver=win?.ResizeObserver?new win.ResizeObserver(scheduleLayout):undefined;
 layoutObserver?.observe(stage);layoutObserver?.observe(pageSurface);
 scheduleLayout();
 function message(value:string,error=false,sending=false){
  status.dataset.sending=toolbar.dataset.sending=String(sending);
  status.dataset.error=String(error);status.dataset.overlay=String(error&&!!frame&&!screen.hidden);
  if(status.textContent!==value)status.textContent=value;
 }
 function enable(){tabs.disabled=busy;retryFrame.disabled=busy||polling;screen.setAttribute('aria-busy',String(busy));}
 // Only paint a capture made after the most recent input finished. Multiple
 // queued edits share one follow-up capture without blocking the input queue.
 async function dispatch(value:any){
  revision++;inFlight=true;
  try{await actions.request('login-input',{...access,input:{frameId:frame?.id,...value}});}
  finally{
   inFlight=false;activeUntil=Date.now()+1800;
   if(!closed&&!closing&&!busy){
    if(polling)refreshPending=true;
    else{clearTimeout(timer);timer=setTimeout(()=>void refresh(),0);}
   }
  }
 }
 async function act(value:any,success='Page updated.'){
  if(closed||busy||(!frame&&value.kind!=='select'))return false;
  busy=true;enable();message('Sending to the sign-in page…',false,true);
  try{await dispatch(value);if(!closed)message(success);return true;}
  catch(error){
   if(!closed){
    const text=(error as Error).message;
    if(actions.onEnded&&/sign-in window is unavailable|has expired/i.test(text))actions.onEnded();
    else message(/previous input|slow down/i.test(text)?'Please wait a moment and try again.':'The page changed. Try that action again.',true);
   }
   return false;
  }
  finally{
   busy=false;
   if(!closed){
    enable();
    // A capture started before this action can arrive after it completes.
    // Discard that capture and request the current page immediately.
    if(polling)refreshPending=true;
    else void refresh();
   }
  }
 }
 type Field={id?:string;group?:number;filled?:boolean;x:number;y:number;right:number;bottom:number;password:boolean;email:boolean;
  metrics?:{bg?:number[];fg?:number[];size:number;radius:number;padding:number}};
 type Target={id:string;page:string;field:Field;index:number;dirty:boolean;pendingEdit?:{value:string}};
 // Local drafts belong only to a specific native input in this sign-in session.
 const drafts=new Map<string,string>();
 type Submit={group?:number;id?:number};
 let lastSubmit:(Submit&{page:string;form:string;until:number})|undefined;
 const pendingFields=new Map<string,HTMLElement>();
 function clearPending(){
  for(const node of pendingFields.values())node.remove();
  pendingFields.clear();
 }
 function holdField(){
  const field=target?.field;
  if(!field?.id||!drafts.has(field.id))return;
  // The previous screenshot may still show an empty input. Bridge that gap
  // until a post-edit frame is decoded. Never insert a password into text.
  const node=add('span',field.password?'•'.repeat(Math.min(32,keyboard.value.length)):keyboard.value,pageSurface);
  node.className='login-draft';node.setAttribute('aria-hidden','true');
  positionKeyboard(field,node);
  pendingFields.get(field.id)?.remove();pendingFields.set(field.id,node);
 }
 let draftForm:string|undefined;
 let target:Target|undefined, sequence=0, editTimer:ReturnType<typeof setTimeout>|undefined;
 let ordered=Promise.resolve(), version=0, composing=false;
 function resetKeyboard(){
  entry.tabIndex=frame?.fields?.length?0:-1;
  clearTimeout(editTimer);target=undefined;keyboard.value='';keyboard.blur();keyboardLabel.hidden=true;composing=false;
  scheduleLayout();
 }
 function stopTyping(){
  version++;queuedPress=false;clearPending();resetKeyboard();
 }
 function schedule(action:()=>Promise<void>){
  const generation=version;
  ordered=ordered.then(async()=>{
   if(closed||generation!==version)return;
   try{await action();}
   catch{if(!closed&&generation===version){stopTyping();drafts.clear();message('The sign-in page changed or the input could not be confirmed. Tap the field again to continue.',true);}}
  });
 }
 function flush(){
  clearTimeout(editTimer);
  const current=target;
  if(!current?.dirty)return;
  current.dirty=false;
  // A slow connection only needs the latest unsent value for this field.
  if(current.pendingEdit){current.pendingEdit.value=keyboard.value;return;}
  const edit={value:keyboard.value};
  current.pendingEdit=edit;
  schedule(async()=>{
   current.pendingEdit=undefined;
   if(frame?.pageId!==current.page)throw Error('Page changed');
   await dispatch({kind:'touch-edit',editorId:current.id,text:edit.value});
  });
 }
 function positionKeyboard(field:Field,node:HTMLElement=keyboardLabel){
  node.style.left=field.x*100+'%';
  node.style.top=field.y*100+'%';
  node.style.width=(field.right-field.x)*100+'%';
  node.style.height=(field.bottom-field.y)*100+'%';
  const m=field.metrics;
  const channel=(rgb?:number[])=>Array.isArray(rgb)&&rgb.length===3&&rgb.every(v=>Number.isInteger(v)&&v>=0&&v<=255)?'rgb('+rgb.join(',')+')':'';
  const bg=channel(m?.bg),fg=channel(m?.fg);
  node.style.setProperty('--field-bg',bg&&fg?bg:'');
  node.style.setProperty('--field-fg',bg&&fg?fg:'');
  const scaled=(value:number|undefined,min:number,max:number)=>typeof value==='number'&&Number.isFinite(value)?
    Math.min(max,Math.max(min,value))*100/(frame?.width||440)+'cqw':'';
  node.style.setProperty('--field-size',scaled(m?.size,13,22));
  node.style.setProperty('--field-padding',scaled(m?.padding,2,48));
  node.style.setProperty('--field-radius',scaled(m?.radius,0,30));
 }
 function nextInputIndex(index:number,direction=1){
  const fields:Field[]=frame?.fields||[];
  const field=fields[index];
  if(!field||(field.group===undefined&&direction>0&&field.password))return -1;
  for(let i=index+direction;i>=0&&i<fields.length;i+=direction){
   if(fields[i].group===field.group)return i;
  }
  return -1;
 }
 function focusField(field:Field,index:number,x:number,y:number){
  // Reuse the focused editor so switching fields keeps the mobile keyboard
  // open. Clear its contents before changing a password editor to plain text.
  revision++;remaining=0;flush();holdField();keyboard.value='';composing=false;queuedPress=false;
  if(field.id){pendingFields.get(field.id)?.remove();pendingFields.delete(field.id);}
  const current:Target={id:'field-'+(++sequence),page:frame.pageId,field,index,dirty:false};
  entry.tabIndex=-1;target=current;positionKeyboard(field);keyboard.type=field.password?'password':'text';
  keyboard.inputMode=field.email?'email':'text';
  keyboard.setAttribute('aria-label',field.password?'Password':field.email?'Email':'Sign-in field');
  keyboard.setAttribute('enterkeyhint',nextInputIndex(index)>=0?'next':'go');
  const draft=field.id?drafts.get(field.id):undefined;
  keyboard.value=draft??'';keyboard.placeholder=field.filled&&draft===undefined?'Type to replace':'';
  keyboardLabel.hidden=false;
  if(!keyboard.matches(':focus'))keyboard.focus({preventScroll:true});
  scheduleLayout();
  const frameId=frame.id;
  schedule(async()=>{
   await dispatch({kind:'touch-focus',editorId:current.id,fieldId:field.id,expectedText:draft,x,y,frameId});
   if(target===current)message('');
  });
 }
 // Only keyboard navigation enters the form. Rendering a frame never focuses
 // the editor or brings up the phone keyboard.
 entry.onfocus=()=>{
  if(target||busy||queuedPress||closed||closing||screen.hidden||!frame)return;
  const fields:Field[]=frame.fields||[];
  const primary=fields.find(f=>f.password)??fields.find(f=>f.email)??fields[0];
  if(!primary)return;
  const index=fields.findIndex(f=>f.group===primary.group);
  const first=fields[index];
  focusField(first,index,(first.x+first.right)/2,(first.y+first.bottom)/2);
 };
 keyboard.oninput=()=>{if(target){lastSubmit=undefined;target.dirty=true;if(target.field.id)drafts.set(target.field.id,keyboard.value);if(!composing){clearTimeout(editTimer);editTimer=setTimeout(flush,160);}}};
 keyboard.addEventListener('compositionstart',()=>{composing=true;clearTimeout(editTimer);});
 keyboard.addEventListener('compositionend',()=>{composing=false;if(target){lastSubmit=undefined;target.dirty=true;clearTimeout(editTimer);editTimer=setTimeout(flush,160);}});
 keyboard.onkeydown=event=>{
  if(!target||event.isComposing||composing||event.altKey||event.metaKey||event.ctrlKey)return;
  const tab=event.key==='Tab';
  if(!tab&&event.key!=='Enter')return;
  const current=target,nextIndex=nextInputIndex(current.index,tab&&event.shiftKey?-1:1),nextField=frame?.fields?.[nextIndex];
  if(tab&&!nextField)return;
  event.preventDefault();
  if(nextField)focusField(nextField,nextIndex,(nextField.x+nextField.right)/2,(nextField.y+nextField.bottom)/2);
  else touchAction({kind:'touch-enter',editorId:current.id},{group:current.field.group});
 };
 keyboard.onfocus=scheduleLayout;
 keyboard.onblur=()=>{if(!composing)flush();scheduleLayout();};
 function touchAction(value:any,submit?:Submit){
  // Edits can still be in flight when the user presses Submit twice.
  if(queuedPress||busy)return;
  // Acknowledging a click can be much faster than validating the form.
  // Enter uses the form's default submit. Keep other buttons available.
  if(submit&&lastSubmit&&lastSubmit.until>Date.now()&&lastSubmit.page===frame.pageId&&
     lastSubmit.form===frame.formId&&lastSubmit.group===submit.group&&
     (submit.id===undefined||lastSubmit.id===undefined||lastSubmit.id===submit.id))return;
  const form=frame?.formId,page=frame?.pageId;
  revision++;remaining=0;queuedPress=true;flush();holdField();resetKeyboard();
  schedule(async()=>{
   queuedPress=false;
   if(!await act(value,'')){stopTyping();return;}
   if(submit)lastSubmit={...submit,page,form,until:Date.now()+750};
  });
 }
 tabs.onchange=()=>touchAction({kind:'select',pageId:tabs.value});
 // Prevent the image taking focus between pointer down and the trusted click.
 // Leave touchstart alone so swiping still pans the sign-in page.
 screen.onmousedown=event=>{if(event.button===0)event.preventDefault();};
 // A native click follows a tap but is suppressed when the phone pans.
 // Focus the rendered input in that trusted click, before sending the RPC.
 screen.onclick=event=>{
  if(!frame||closed||closing){event.preventDefault();return;}
  const box=screen.getBoundingClientRect();
  if(!box.width||!box.height)return;
  const x=Math.max(0,Math.min(1,(event.clientX-box.left)/box.width));
  const y=Math.max(0,Math.min(1,(event.clientY-box.top)/box.height));
  const index=frame.fields?.findIndex((f:Field)=>x>=f.x&&x<=f.right&&y>=f.y&&y<=f.bottom)??-1;
  if(index>=0&&!busy){focusField(frame.fields[index],index,x,y);return;}
  event.preventDefault();
  const submit=frame.submits?.find((b:Submit&Pick<Field,'x'|'y'|'right'|'bottom'>)=>x>=b.x&&x<=b.right&&y>=b.y&&y<=b.bottom);
  if(!busy)touchAction({frameId:frame.id,kind:'tap',x,y},submit?{id:submit.id,group:submit.group}:undefined);
  else message('The sign-in page is still processing your previous action. Please wait.',false,true);
 };
 // Native scrolling handles the captured page, including momentum. Only
 // overflow beyond its edge is forwarded to the remote scroll container.
 let remaining=0,scrollSending=false,edgePage='',lastTouchY:number|undefined;
 function edgeDelta(delta:number){
  const room=delta>0?stage.scrollHeight-stage.clientHeight-stage.scrollTop:stage.scrollTop;
  return Math.sign(delta)*Math.max(0,Math.abs(delta)-Math.max(0,room));
 }
 async function drainEdge(){
  if(scrollSending||closed||busy||!frame||!remaining)return;
  scrollSending=true;
  try{
   while(!closed&&!closing&&!target&&!busy&&!queuedPress&&frame&&frame.pageId===edgePage&&remaining){
    const delta=Math.max(-1200,Math.min(1200,remaining));remaining-=delta;
    // The helper accepts one input at a time. A tap just after a swipe must
    // wait for the wheel event, but never for the next screenshot or pause.
    const page=edgePage;
    const wheel=ordered.then(async()=>{
     if(!closed&&!closing&&!target&&!busy&&!queuedPress&&frame?.pageId===page)await dispatch({kind:'scroll',delta});
    });
    ordered=wheel.catch(()=>{});
    await wheel;
    if(target||busy||queuedPress)return;
    await new Promise(resolve=>setTimeout(resolve,90));
   }
  }catch{remaining=0;}
  finally{scrollSending=false;}
 }
 function pushEdge(delta:number){
  if(!frame||busy||queuedPress||target||Math.abs(delta)<1)return;
  if(edgePage!==frame.pageId)remaining=0;
  edgePage=frame.pageId;
  remaining=Math.max(-2400,Math.min(2400,remaining+delta*frame.height/Math.max(1,screen.getBoundingClientRect().height)));
  void drainEdge();
 }
 stage.addEventListener('touchstart',event=>{lastTouchY=event.touches.length===1?event.touches[0].clientY:undefined;},{passive:true});
 stage.addEventListener('touchmove',event=>{
  if(lastTouchY===undefined||event.touches.length!==1)return;
  const y=event.touches[0].clientY,delta=lastTouchY-y;lastTouchY=y;
  pushEdge(edgeDelta(delta));
 },{passive:true});
 stage.addEventListener('touchend',()=>{lastTouchY=undefined;},{passive:true});
 stage.addEventListener('touchcancel',()=>{lastTouchY=undefined;},{passive:true});
 stage.addEventListener('wheel',event=>{
  if(!event.ctrlKey)pushEdge(edgeDelta(event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?stage.clientHeight:1)));
 },{passive:true});
 let interrupted:{page:string;form:string;top:number}|undefined;
 async function refresh(){
  clearTimeout(timer);if(!access||closed||closing||expired||polling||busy||inFlight||queuedPress||document.visibilityState==='hidden')return;
  const captureRevision=revision;
  const stale=()=>closed||closing||busy||inFlight||refreshPending||revision!==captureRevision;
  polling=true;enable();
  try{
   const next=await actions.request('login-frame',frame?.imageKey?{...access,knownImage:frame.imageKey}:access,15000);
   if(stale())return;
   if(!next.ready&&!next.blocked&&!next.tabs?.some((t:any)=>t.id===next.pageId&&t.host==='accounts.google.com')){
    retryFrame.hidden=true;googleHelp.hidden=true;stage.hidden=false;
    if(frame){stopTyping();drafts.clear();frame=null;screen.hidden=true;screen.removeAttribute('src');}
    showWait(next.confirming?'Completing sign-in…':firstFrame?opening:'Loading…');
    return;
   }
   if(next.imageUnchanged&&(!frame?.imageKey||frame.imageKey!==next.imageKey)){
    if(frame)frame={...frame,imageKey:undefined};
    refreshPending=true;return;
   }
   if(next.ready&&!next.imageUnchanged&&next.image&&typeof screen.decode==='function'){
    // Decode off screen so the hit targets, editor and image change together.
    const buffer=document.createElement('img');buffer.src=next.image;
    await buffer.decode();
    if(stale())return;
   }
   retryFrame.hidden=true;
   if(next.tabs){
    const selected=next.pageId,signature=JSON.stringify(next.tabs);
    if(tabs.dataset.pages!==signature){tabs.replaceChildren(...next.tabs.map((tab:any)=>{const o=document.createElement('option');o.value=tab.id;o.textContent=tab.host;return o;}));tabs.dataset.pages=signature;}
    tabs.value=selected;tabs.hidden=next.tabs.length<2;host.hidden=!tabs.hidden;host.textContent=next.tabs.find((t:any)=>t.id===selected)?.host||sourceName(source);
   }
   const google=next.tabs?.some((tab:any)=>tab.id===next.pageId&&tab.host==='accounts.google.com')===true;
   googleHelp.hidden=!google;stage.hidden=google;
   if(google){
    interrupted=undefined;
    firstFrame=false;hideWait();
    stopTyping();drafts.clear();frame=null;screen.hidden=true;screen.removeAttribute('src');
    message(source==='janitor'?'Use your Google-linked JanitorAI account': 'Continue with Google in your browser.');
   }else if(next.ready){
    const changed=frame?.pageId!==next.pageId;
    const fields:Field[]=next.fields||[];
    if(changed||draftForm!==next.formId){
     if(target)stopTyping();
     drafts.clear();draftForm=next.formId;
    }
    // Only a confirmed post-edit frame can retire a draft. An empty field
    // while typing may still be waiting for its debounced edit.
    for(const field of fields){
     if(field.id&&field.filled===false&&field.id!==target?.field.id)drafts.delete(field.id);
    }
    if(target){
     const previous=target.field;
     let index=target.index;
     // A responsive header can add or remove a search box while the keyboard is open.
     // Keep the same editor only if its type and on-screen bounds still identify it.
     if(previous.id)index=fields.findIndex(f=>f.id===previous.id);
     else if(fields.length!==frame?.fields?.length){
      index=fields.findIndex(f=>f.password===previous.password&&f.email===previous.email&&
       Math.abs(f.x-previous.x)<0.003&&Math.abs(f.y-previous.y)<0.003&&
       Math.abs(f.right-previous.right)<0.003&&Math.abs(f.bottom-previous.bottom)<0.003);
     }
     const field=fields[index];
     if(changed||!field||field.password!==previous.password||field.email!==previous.email)stopTyping();
     else{target.index=index;target.field=field;positionKeyboard(field);if(field.y!==previous.y||field.bottom!==previous.bottom)scheduleLayout();}
    }
    body.dataset.touch=String(Boolean(next.fields?.length));
    if(!next.imageUnchanged)screen.src=next.image;
    clearPending();
    if(firstFrame||screen.hidden){firstFrame=false;hideWait();}
    pageSurface.hidden=false;
    frame=next;entry.tabIndex=fields.length&&!target?0:-1;
    screen.hidden=false;screen.width=next.width;screen.height=next.height;
    if(changed)stage.scrollTop=interrupted&&interrupted.page===next.pageId&&interrupted.form===next.formId?interrupted.top:0;
    interrupted=undefined;
    if(next.externalProvider)message('For email and password, return to the '+sourceName(source)+' sign-in page. You can also close this panel and reopen sign-in.');
    else if(changed||status.dataset.error!=='true')message('');
   }
   else{interrupted=undefined;hideWait();stopTyping();drafts.clear();frame=null;screen.hidden=true;screen.removeAttribute('src');message(tabs.hidden?'This sign-in method is unavailable here. Cancel and try another method.':'Choose another sign-in page above to continue.',true);}
  }catch(error){if(!stale()){
   if(frame?.formId)interrupted={page:frame.pageId,form:frame.formId,top:stage.scrollTop};
   stopTyping();drafts.clear();frame=null;screen.hidden=true;screen.removeAttribute('src');
   expired=/sign-in window is unavailable|has expired/i.test((error as Error).message);
   retryFrame.hidden=expired;
   const ended=()=>{hideWait();message('This sign-in session ended. Close this panel and start sign-in again.',true);};
   // The browser can close just before the job reports success. Ask for the
   // job result immediately and only show expiry if it really stays open.
   if(expired&&actions.onEnded){
    showWait('Completing sign-in…');endTimer=setTimeout(ended,2500);actions.onEnded();
   }else if(expired)ended();
   else{hideWait();message('Reconnecting… Retry now or wait a moment.',true);}
  }}
  finally{
   polling=false;
   if(!closed&&!closing){
    enable();
    if(refreshPending){refreshPending=false;void refresh();}
    else if(!expired)timer=setTimeout(()=>void refresh(),!retryFrame.hidden?3000:!wait.hidden||Date.now()<activeUntil?300:1250);
   }
  }
 }
 const visibility=()=>{if(document.visibilityState!=='hidden')void refresh();};document.addEventListener('visibilitychange',visibility);
 function closeSignIn(reopenEmail:boolean){
  if(closed||closing)return;
  closing=true;
  modal.dismiss();
  void actions.cancel(reopenEmail).catch(()=>{});
 }
 cancel.onclick=()=>void closeSignIn(false);
 modal.onDismiss(()=>{if(closed)return;closed=true;spin(false);stopTyping();clearTimeout(timer);clearTimeout(endTimer);remaining=0;drafts.clear();screen.removeAttribute('src');frame=null;
  layoutObserver?.disconnect();if(layoutFrame!==undefined)win?.cancelAnimationFrame(layoutFrame);
  viewport?.removeEventListener('resize',scheduleLayout);viewport?.removeEventListener('scroll',scheduleLayout);win?.removeEventListener('resize',scheduleLayout);
  document.removeEventListener('visibilitychange',visibility);if(!finished&&!closing)void actions.cancel().catch(()=>{});});
 function connect(session:LoginViewAccess){
  if(closed||closing)return;
  access=session;keyboard.id='pulls-keyboard-'+session.id;touchSurface.htmlFor=keyboard.id;
  void refresh();
 }
 showWait(opening);enable();if(access)connect(access);
 return {connect,finish(){if(!closed){finished=true;modal.dismiss();}},dismiss(){if(!closed)modal.dismiss();}};
}
