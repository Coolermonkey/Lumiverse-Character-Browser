import type {SpindleFrontendContext} from 'lumiverse-spindle-types';
import type {LoginViewAccess} from '../shared/login-view';
import {sourceName,type Source} from './sources';
import {wireSourceLink} from './page-info';
import {spinnerSlot} from './loading-indicator';

export const loginViewCss=`
.jar-native.login-view{padding:10px;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;height:min(790px,calc(var(--login-viewport,100dvh) - 110px));min-height:160px;overflow:auto;width:100%;min-width:0}
.login-view *{box-sizing:border-box}.login-view [hidden]{display:none!important}
.login-view .login-toolbar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex:none}
.jar-native.login-view[data-fit=true]{height:100%;min-height:0;padding:0;gap:0;overflow:hidden}
.login-view[data-fit=true] .login-toolbar{padding:4px 9px;border-bottom:1px solid var(--lumiverse-border,#ffffff25)}
.login-view .login-identity{display:flex;flex:1;min-width:0;flex-direction:column;align-items:flex-start}
.login-view .login-title{font-size:15px;font-weight:600}
.login-view .login-identity select{flex:none;width:100%}
.login-view[data-fit=true] .login-status:not(:empty),.login-view[data-fit=true] .google-help{padding:6px 10px}
.login-view[data-fit=true] .google-help{overflow:auto}
.login-view[data-fit=true] .login-stage{min-height:0;border:0;border-radius:0}
.login-view .login-host{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.jar-native.login-view .login-touch-surface{display:block;margin:0;padding:0}.login-view .login-toolbar button{flex:none}.login-view select{min-width:0;max-width:100%;font-size:16px;flex:1}
.login-view .login-stage{position:relative;overflow:auto;min-height:60px;flex:1;background:#100d16;border:1px solid #ffffff25;border-radius:10px;overscroll-behavior:contain}
.jar-native.login-view .login-screen{display:block;float:none;width:100%;height:auto;max-width:440px;max-height:none;object-fit:contain;margin:0 auto;border:0;border-radius:0;touch-action:none;user-select:none;cursor:pointer}
.login-view button{min-width:44px;min-height:44px;padding:8px 10px;font-size:14px;touch-action:manipulation}.login-view button:disabled{opacity:.5;cursor:wait}
.login-view .login-status{flex:none;font-size:13px;line-height:1.35;margin:0;min-height:1.35em;color:var(--text-secondary,#c7becf)}.login-view .login-status[data-error=true]{color:#ffbc9b}

.login-view .login-status:empty{display:none}
.login-view .google-help{display:grid;gap:12px;line-height:1.45}
.login-view .google-help p{margin:0}
.jar-native.login-view .google-help button,.jar-native.login-view a.login-settings-link{display:flex;align-items:center;justify-content:center;text-align:center;width:100%;min-height:48px;padding:10px 14px;border-radius:9px;font:inherit;cursor:pointer}
.jar-native.login-view a.login-settings-link{border:1px solid #ffffff30;background:var(--bg-secondary,#292334);color:inherit;text-decoration:none}
.login-view .login-settings-link:focus-visible{outline:3px solid currentColor;outline-offset:2px}
.login-view .login-page{position:relative;width:100%;margin:0 auto}
.jar-native.login-view .login-screen{max-width:none}
.login-view .live-keyboard{position:absolute;display:block;margin:0;z-index:1}
.jar-native.login-view .live-keyboard input:not([type=checkbox]){width:100%;height:100%;min-height:0;margin:0;padding:0 8px;font:16px system-ui;background:#211d29;color:#fff;border:1px solid #bc9ee7;border-radius:5px;outline:none;caret-color:#fff}
.login-view .login-stage{overflow-anchor:none;touch-action:pan-y;-webkit-overflow-scrolling:touch}
.login-view .login-stage:focus-within::after{content:'';display:block;height:20px}
.jar-native.login-view .login-screen{touch-action:pan-y}

@media(max-height:550px){.jar-native.login-view{gap:4px;padding:6px}}
`;

export function createLoginView(ctx:SpindleFrontendContext,source:Source,access:LoginViewAccess,actions:{request:(command:string,args:any,timeout?:number)=>Promise<any>;cancel:(reopenEmail?:boolean)=>Promise<unknown>}){
 const modal=ctx.ui.showModal({title:'Sign in to '+sourceName(source),width:480,maxHeight:940,persistent:true});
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
 const host=add('span',sourceName(source),identity);host.className='login-host';
 const tabs=add('select','',identity);tabs.setAttribute('aria-label','Sign-in page');tabs.hidden=true;
 const cancel=add('button','Cancel',toolbar);cancel.type='button';cancel.setAttribute('aria-label','Cancel sign-in');
 const status=add('p','Opening sign-in…');status.className='login-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const retryFrame=add('button','Retry sign-in page');retryFrame.type='button';retryFrame.hidden=true;
 retryFrame.onclick=()=>{if(!polling&&!busy&&!closed&&!closing){retryFrame.hidden=true;message('Loading sign-in page…');void refresh();}};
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
 const icon=add('span','',stage);icon.setAttribute('aria-hidden','true');
 const spin=spinnerSlot(icon,ctx.components,24);spin(true);
 let firstFrame=true;
 const pageSurface=add('div','',stage);pageSurface.className='login-page';
 const touchSurface=add('label','',pageSurface);touchSurface.className='login-touch-surface';
 const screen=add('img','',touchSurface);screen.className='login-screen';screen.alt=sourceName(source)+' interactive sign-in page';screen.draggable=false;screen.hidden=true;screen.tabIndex=-1;
 screen.setAttribute('aria-label','Sign-in page. Tap a field to type or swipe to scroll.');
 const keyboardLabel=add('span','',pageSurface);keyboardLabel.className='live-keyboard';keyboardLabel.hidden=true;
 const keyboard=add('input','',keyboardLabel);keyboard.id='pulls-keyboard-'+access.id;touchSurface.htmlFor=keyboard.id;keyboard.autocomplete='off';keyboard.spellcheck=false;
 keyboard.maxLength=4096;keyboard.setAttribute('autocapitalize','none');keyboard.setAttribute('aria-label','Remote keyboard');


 let closed=false,closing=false,finished=false,busy=false,polling=false,expired=false,frame:any=null,timer:ReturnType<typeof setTimeout>|undefined;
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
  const delta=fieldTop<visibleTop+margin?fieldTop-visibleTop-margin:Math.max(0,fieldBottom-visibleBottom+margin);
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
 function message(value:string,error=false){status.textContent=value;status.dataset.error=String(error);}
 function enable(){tabs.disabled=busy;retryFrame.disabled=busy||polling;screen.setAttribute('aria-busy',String(busy));}
 async function dispatch(value:any){await actions.request('login-input',{...access,input:{frameId:frame?.id,...value}});}
 async function act(value:any,success='Page updated.'){
  if(closed||busy||(!frame&&value.kind!=='select'))return false;
  busy=true;enable();message('Sending to the sign-in page…');
  try{await dispatch(value);if(!closed)message(success);return true;}
  catch(error){if(!closed)message((error as Error).message,true);return false;}
  finally{busy=false;if(!closed){enable();void refresh();}}
 }
 type Field={id?:string;group?:number;filled?:boolean;x:number;y:number;right:number;bottom:number;password:boolean;email:boolean};
 type Target={id:string;page:string;field:Field;index:number;dirty:boolean;pendingEdit?:{value:string}};
 // Local drafts belong only to a specific native input in this sign-in session.
 const drafts=new Map<string,string>();
 let draftForm:string|undefined;
 let target:Target|undefined, sequence=0, editTimer:ReturnType<typeof setTimeout>|undefined;
 let ordered=Promise.resolve(), version=0, composing=false;
 function resetKeyboard(){
  clearTimeout(editTimer);target=undefined;keyboard.value='';keyboard.blur();keyboardLabel.hidden=true;composing=false;
  scheduleLayout();
 }
 function stopTyping(){
  version++;resetKeyboard();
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
 function positionKeyboard(field:Field){
  keyboardLabel.style.left=field.x*100+'%';
  keyboardLabel.style.top=field.y*100+'%';
  keyboardLabel.style.width=(field.right-field.x)*100+'%';
  keyboardLabel.style.height=(field.bottom-field.y)*100+'%';
 }
 function nextInputIndex(index:number){
  const fields:Field[]=frame?.fields||[];
  const field=fields[index];
  if(!field||(field.group===undefined&&field.password))return -1;
  return fields.findIndex((candidate,i)=>i>index&&candidate.group===field.group);
 }
 function focusField(field:Field,index:number,x:number,y:number){
  flush();resetKeyboard();
  const current:Target={id:'field-'+(++sequence),page:frame.pageId,field,index,dirty:false};
  target=current;positionKeyboard(field);keyboard.type=field.password?'password':'text';
  keyboard.inputMode=field.email?'email':'text';
  keyboard.setAttribute('enterkeyhint',nextInputIndex(index)>=0?'next':'go');
  const draft=field.id?drafts.get(field.id):undefined;
  keyboard.value=draft??'';keyboard.placeholder=field.filled&&draft===undefined?'Type to replace':'';
  keyboardLabel.hidden=false;
  keyboard.focus({preventScroll:true});scheduleLayout();
  const frameId=frame.id;
  schedule(async()=>{
   await dispatch({kind:'touch-focus',editorId:current.id,fieldId:field.id,expectedText:draft,x,y,frameId});
   if(target===current)message('');
  });
 }
 keyboard.oninput=()=>{if(target){target.dirty=true;if(target.field.id)drafts.set(target.field.id,keyboard.value);if(!composing){clearTimeout(editTimer);editTimer=setTimeout(flush,160);}}};
 keyboard.addEventListener('compositionstart',()=>{composing=true;clearTimeout(editTimer);});
 keyboard.addEventListener('compositionend',()=>{composing=false;if(target){target.dirty=true;clearTimeout(editTimer);editTimer=setTimeout(flush,160);}});
 keyboard.onkeydown=event=>{
  if(event.key!=='Enter'||event.isComposing||composing||!target)return;
  event.preventDefault();
  const current=target,nextIndex=nextInputIndex(current.index),nextField=frame?.fields?.[nextIndex];
  if(nextField)focusField(nextField,nextIndex,(nextField.x+nextField.right)/2,(nextField.y+nextField.bottom)/2);
  else{flush();resetKeyboard();schedule(async()=>{await dispatch({kind:'touch-enter',editorId:current.id});await refresh();});}
 };
 keyboard.onfocus=scheduleLayout;
 keyboard.onblur=()=>{if(!composing)flush();scheduleLayout();};
 function touchAction(value:any){
  flush();resetKeyboard();
  schedule(async()=>{if(!await act(value,''))stopTyping();});
 }
 tabs.onchange=()=>touchAction({kind:'select',pageId:tabs.value});
 // A native click follows a tap but is suppressed when the phone pans.
 // Focus the rendered input in that trusted click, before sending the RPC.
 screen.onclick=event=>{
  if(!frame||closed||closing){event.preventDefault();return;}
  const box=screen.getBoundingClientRect();
  if(!box.width||!box.height)return;
  const x=Math.max(0,Math.min(1,(event.clientX-box.left)/box.width));
  const y=Math.max(0,Math.min(1,(event.clientY-box.top)/box.height));
  const index=frame.fields?.findIndex((f:Field)=>x>=f.x&&x<=f.right&&y>=f.y&&y<=f.bottom)??-1;
  if(index>=0){focusField(frame.fields[index],index,x,y);return;}
  event.preventDefault();
  if(!busy)touchAction({frameId:frame.id,kind:'tap',x,y});
  else message('The sign-in page is still processing your previous action. Please wait.');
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
   while(!closed&&frame&&frame.pageId===edgePage&&remaining){
    const delta=Math.max(-1200,Math.min(1200,remaining));remaining-=delta;
    await dispatch({kind:'scroll',delta});
    await refresh();
    await new Promise(resolve=>setTimeout(resolve,90));
   }
  }catch{remaining=0;}
  finally{scrollSending=false;}
 }
 function pushEdge(delta:number){
  if(!frame||busy||target||Math.abs(delta)<1)return;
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
 stage.addEventListener('wheel',event=>pushEdge(edgeDelta(event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?stage.clientHeight:1))),{passive:true});
 async function refresh(){
  clearTimeout(timer);if(closed||closing||expired||polling||busy||document.visibilityState==='hidden')return;
  polling=true;enable();
  try{
   const next=await actions.request('login-frame',frame?.imageKey?{...access,knownImage:frame.imageKey}:access,15000);if(closed||closing||busy)return;
   retryFrame.hidden=true;
   if(next.tabs){
    const selected=next.pageId,signature=JSON.stringify(next.tabs);
    if(tabs.dataset.pages!==signature){tabs.replaceChildren(...next.tabs.map((tab:any)=>{const o=document.createElement('option');o.value=tab.id;o.textContent=tab.host;return o;}));tabs.dataset.pages=signature;}
    tabs.value=selected;tabs.hidden=next.tabs.length<2;host.hidden=!tabs.hidden;host.textContent=next.tabs.find((t:any)=>t.id===selected)?.host||sourceName(source);
   }
   const google=next.tabs?.some((tab:any)=>tab.id===next.pageId&&tab.host==='accounts.google.com')===true;
   googleHelp.hidden=!google;stage.hidden=google;
   if(google){
    firstFrame=false;spin(false);
    stopTyping();drafts.clear();frame=null;screen.hidden=true;screen.removeAttribute('src');
    message(source==='janitor'?'Use your Google-linked JanitorAI account': 'Continue with Google in your browser.');
   }else if(next.ready){
    const changed=frame?.pageId!==next.pageId;
    const fields:Field[]=next.fields||[];
    if(draftForm!==next.formId){drafts.clear();draftForm=next.formId;}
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
    if(next.imageUnchanged&&(!frame?.imageKey||frame.imageKey!==next.imageKey)){frame=null;return;}
    body.dataset.touch=String(Boolean(next.fields?.length));
    if(!next.imageUnchanged)screen.src=next.image;
    if(firstFrame){
     if(typeof screen.decode==='function')await screen.decode();
     if(closed||closing||busy)return;
     firstFrame=false;spin(false);
    }
    frame=next;
    screen.hidden=false;screen.width=next.width;screen.height=next.height;
    if(changed)stage.scrollTop=0;
    if(next.externalProvider)message('For email and password, return to the '+sourceName(source)+' sign-in page. You can also close this panel and reopen sign-in.');
    else if(changed||status.dataset.error!=='true')message('');
   }
   else{spin(firstFrame&&!next.blocked);stopTyping();drafts.clear();frame=null;screen.hidden=true;screen.removeAttribute('src');message(next.blocked?'This page cannot be controlled here. Choose another sign-in tab above.':'Waiting for the sign-in page…',Boolean(next.blocked));}
  }catch(error){if(!closed&&!closing){spin(false);stopTyping();frame=null;screen.hidden=true;screen.removeAttribute('src');
   expired=/sign-in window is unavailable|has expired/i.test((error as Error).message);
   retryFrame.hidden=expired;
   message(expired?'This sign-in session ended. Close this panel and start sign-in again.':'Reconnecting… You can retry the sign-in page or cancel. Tap the field again when it returns.',true);
  }}
  finally{polling=false;if(!closed&&!closing){enable();if(!expired)timer=setTimeout(()=>void refresh(),retryFrame.hidden?900:3000);}}
 }
 const visibility=()=>{if(document.visibilityState!=='hidden')void refresh();};document.addEventListener('visibilitychange',visibility);
 function closeSignIn(reopenEmail:boolean){
  if(closed||closing)return;
  closing=true;
  modal.dismiss();
  void actions.cancel(reopenEmail).catch(()=>{});
 }
 cancel.onclick=()=>void closeSignIn(false);
 modal.onDismiss(()=>{if(closed)return;closed=true;spin(false);stopTyping();clearTimeout(timer);remaining=0;drafts.clear();screen.removeAttribute('src');frame=null;
  layoutObserver?.disconnect();if(layoutFrame!==undefined)win?.cancelAnimationFrame(layoutFrame);
  viewport?.removeEventListener('resize',scheduleLayout);viewport?.removeEventListener('scroll',scheduleLayout);win?.removeEventListener('resize',scheduleLayout);
  document.removeEventListener('visibilitychange',visibility);if(!finished&&!closing)void actions.cancel().catch(()=>{});});
 enable();void refresh();
 return {finish(){if(!closed){finished=true;modal.dismiss();}},dismiss(){if(!closed)modal.dismiss();}};
}
