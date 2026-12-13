type Request=(command:string,args?:any,timeout?:number)=>Promise<any>;
export function createBrowserOnboarding(workspace:HTMLElement,settings:HTMLElement,request:Request,changed:(finished?:boolean)=>void,showDatacat=false){
 const doc=workspace.ownerDocument;
 const make=<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,text='')=>{const n=doc.createElement(tag);n.textContent=text;parent.append(n);return n;};
 const section=make(settings,'section');section.className='browser-integration';
 settings.prepend(section);
 make(section,'h2','Browser integration');const state=make(section,'p','Checking…');state.setAttribute('role','status');
 const description=make(section,'p','Required for JanitorAI and built-in sign-in on Chub.ai and Saucepan.');
 const setup=make(section,'button','Set up browser');setup.type='button';setup.className='primary';setup.onclick=()=>open();
 const note=make(section,'small','Nothing downloads until you choose Install browser.');
 const overlay=doc.createElement('div');overlay.className='jar-native browser-onboarding';overlay.hidden=true;
 // The drawer is transformed and clipped, so fixed descendants are positioned
 // against the drawer (including its off-screen handle), not the viewport.
 doc.body.append(overlay);
 const dialog=make(overlay,'section');dialog.className='browser-setup-dialog';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label','Browser integration setup');dialog.tabIndex=-1;
 const header=make(dialog,'p','Character Browser · Getting started');header.className='setup-eyebrow';
 const heading=make(dialog,'h2'),intro=make(dialog,'p');
 const welcome=make(dialog,'section');
 make(welcome,'h3','Add browser integration');const optional=make(welcome,'span','Optional');optional.className='setup-optional';
 make(welcome,'p','JanitorAI requires the browser. You can skip setup and browse other sites with limited features.');
 const details=make(welcome,'details');details.className='cp-disclosure';make(details,'summary','Which features need it?');
 const list=make(details,'ul');
 for(const [site,text] of [
  ['JanitorAI','Required for browsing and downloads. Opening a preview with missing greetings can create a chat in your JanitorAI history. No message is sent.'],
  ['Chub.ai','Enables built-in sign-in, extra gallery images and linked lorebooks.'],
  ['Saucepan','Enables sign-in. Your account determines which cards you can access.'],
  ...(showDatacat?[['Datacat','Experimental. Account linking requires an approved client ID.']]:[]),
 ]){const item=make(list,'li');make(item,'strong',site+': ');item.append(text);}
 make(welcome,'p','The browser installs on the computer running Lumiverse, even when you use a phone.').className='muted';
 const progress=make(dialog,'section');progress.className='browser-install-progress';
 const phase=make(progress,'p'),bar=make(progress,'progress');bar.max=100;bar.setAttribute('aria-label','Browser download progress');
 const bytes=make(progress,'p');bytes.className='muted';
 const wait=make(progress,'p','Character Browser will be available once setup finishes. You can cancel at any time.');
 const error=make(dialog,'p');error.className='status error';error.setAttribute('role','alert');error.hidden=true;
 const actions=make(dialog,'div');actions.className='setup-actions';
 const install=make(actions,'button','Install browser'),later=make(actions,'button','Maybe later'),cancel=make(actions,'button','Cancel download'),continueButton=make(actions,'button','Continue to Character Browser');
 for(const b of [install,later,cancel,continueButton])b.type='button';install.className=continueButton.className='primary';
 const foot=make(dialog,'small','You can install it later in Settings.');
 let health:any,activated=false,checked=false,checking:Promise<void>|undefined,dismissed=false,dead=false,visible=false,busy=false,canceling=false,finishing=false,attempted=false,message='',previousFocus:HTMLElement|null=null;
 let timer:ReturnType<typeof setTimeout>|undefined,attentionTimer:ReturnType<typeof setTimeout>|undefined;
 function highlight(){
  if(dead)return;
  clearTimeout(attentionTimer);section.classList.remove('browser-integration-attention');
  section.scrollIntoView?.({block:'start',behavior:'instant'});
  // Restart the cue on each visit, including repeated taps from Browse.
  void section.offsetWidth;section.classList.add('browser-integration-attention');
  if(!setup.hidden)setup.focus({preventScroll:true});
  attentionTimer=setTimeout(()=>section.classList.remove('browser-integration-attention'),3000);
 }
 const installing=()=>busy||canceling||['installing','canceling'].includes(health?.browserSetup?.status);
 function render(){
  const running=installing(),ready=health?.browserReady===true&&!running;
  state.textContent=ready?'Installed':running?'Installation in progress':health?'Not installed':'Checking…';state.className=ready?'browser-installed':'';
  for(const node of [description,setup,note])node.hidden=ready;
  setup.textContent=running?'View installation':'Set up browser';
  welcome.hidden=running||ready;progress.hidden=!running&&!ready;
  const stage=health?.browserSetup?.phase;
  heading.textContent=ready?'Browser ready':canceling||health?.browserSetup?.status==='canceling'?'Canceling installation…':running?(stage==='downloading'?'Downloading browser':stage==='installing'?'Installing browser':'Preparing download…'):'Welcome to Character Browser';
  intro.textContent=ready?'Browser integration is installed and ready to use.':running?'Setting up browser integration on your Lumiverse computer.':'Find characters, explore their lorebooks and galleries, and bring your favorites into Lumiverse.';
  const downloaded=Number(health?.browserSetup?.downloaded)||0,total=Number(health?.browserSetup?.total)||0;
  const percent=total>0?Math.min(100,Math.max(0,Math.floor(downloaded/total*100))):null;
  phase.textContent=ready?'Setup complete':canceling?'Stopping the installer and cleaning up…':stage==='installing'?'Unpacking and checking files…':stage==='downloading'?(percent===null?'Downloading…':`Downloading · ${percent}%`):'Finding the browser package…';
  if(ready)bar.value=100;else if(stage==='downloading'&&percent!==null)bar.value=percent;else bar.removeAttribute('value');
  bytes.textContent=stage==='downloading'?`${(downloaded/1048576).toFixed(1)} MB${total>0?' of '+(total/1048576).toFixed(1)+' MB':''}`:'';
  wait.hidden=ready;error.hidden=!message;error.textContent=message;
  install.hidden=later.hidden=running||ready;cancel.hidden=!running;continueButton.hidden=!ready;
  install.disabled=later.disabled=continueButton.disabled=finishing;cancel.disabled=busy||canceling||health?.browserSetup?.status==='canceling';
  cancel.textContent=canceling||health?.browserSetup?.status==='canceling'?'Canceling…':stage==='installing'?'Cancel installation':'Cancel download';
  foot.hidden=running||ready;
 }
 function open(){if(dead)return;visible=true;overlay.hidden=false;previousFocus=doc.activeElement as HTMLElement;workspace.inert=true;render();dialog.focus({preventScroll:true});changed();}
 function close(){visible=false;overlay.hidden=true;workspace.inert=false;previousFocus?.focus?.({preventScroll:true});changed(true);}
 function schedule(){clearTimeout(timer);if(!dead&&installing())timer=setTimeout(()=>void refresh(),1000);}
 function update(value:any){
  if(dead||!value)return;
  // A disconnected health check cannot prove that an in-progress install stopped.
  if(!value.connected&&installing()){message=value.error||'Connection interrupted. Checking installation…';render();schedule();return;}
  health=value;
  if(value.browserSetup?.error)message=value.browserSetup.error;
  else if(installing()||value.browserReady)message='';
  if(activated&&['installing','canceling'].includes(value.browserSetup?.status)&&!visible)open();
  render();schedule();
 }
 async function refresh(){try{update(await request('helper-status'));}catch(e){message=(e as Error).message;render();schedule();}}
 async function activate(){
  if(dead)return;activated=true;
  if(checking)return checking;
  checking=(async()=>{
   try{
    if(!checked){const value=await request('browser-welcome');if(dead)return;dismissed=value.dismissed===true;checked=true;}
    await refresh();if(dead)return;
    if(!dismissed&&!health?.browserReady&&!visible)open();
   }catch(e){message=(e as Error).message;if(!dead&&!visible)open();}
   finally{checking=undefined;if(!dead)changed();}
  })();return checking;
 }
 async function finish(){
  if(finishing||installing())return;finishing=true;render();
  try{await request('browser-welcome-dismiss');if(dead)return;dismissed=checked=true;close();}
  catch(e){message='Could not save your choice. '+(e as Error).message;}
  finally{finishing=false;if(!dead)render();}
 }
 install.onclick=async()=>{
  if(installing()||dead)return;busy=true;attempted=true;message='';render();
  try{
   const status=await request('helper-status');
   if(!status.connected)throw Error(status.error||'Enable Native execution for Character Browser in Lumiverse Extensions, then try again.');
   const result=status.browserReady?status:await request('helper-setup-browser');health={...result,connected:true};
  }catch(e){message=(e as Error).message;}
  finally{busy=false;if(!dead){render();schedule();}}
 };
 cancel.onclick=async()=>{
  if(canceling||dead)return;canceling=true;message='';render();
  try{const result=await request('helper-cancel-browser',{},60000);health={...result,connected:true};attempted=false;}
  catch(e){message=(e as Error).message;}
  finally{canceling=false;if(!dead){render();schedule();}}
 };
 later.onclick=continueButton.onclick=finish;
 overlay.addEventListener('click',e=>{if(e.target===overlay){e.preventDefault();e.stopPropagation();dialog.focus();}});
 overlay.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();return;}
  if(e.key!=='Tab')return;
  const focusable=[...dialog.querySelectorAll<HTMLElement>('button:not(:disabled),summary')].filter(n=>!n.hidden&&!n.closest('[hidden]'));
  const first=focusable[0],last=focusable.at(-1);if(!first){e.preventDefault();dialog.focus();return;}
  if(e.shiftKey&&(doc.activeElement===first||doc.activeElement===dialog)){e.preventDefault();last!.focus();}
  else if(!e.shiftKey&&(doc.activeElement===last||doc.activeElement===dialog)){e.preventDefault();first.focus();}
 });
 render();
 return {activate,open,update,highlight,blocked:()=>visible||activated&&!checked,ready:()=>health?.browserReady===true,dispose(){dead=true;clearTimeout(timer);clearTimeout(attentionTimer);workspace.inert=false;overlay.remove();section.remove();}};
}

export const browserOnboardingCss=`
.jar-native.browser-onboarding{position:fixed;inset:0;width:var(--app-scaled-viewport-width,100%);height:var(--app-scaled-viewport-height,100%);z-index:10050;background:#08060de0;display:flex;align-items:center;justify-content:center;padding:20px;overflow:auto;overscroll-behavior:contain}
.jar-native.browser-onboarding[hidden]{display:none!important}.browser-onboarding .browser-setup-dialog{width:100%;min-width:0;max-width:600px;max-height:100%;overflow:auto;overscroll-behavior:contain;background:var(--bg-primary,#1c1825);border:1px solid #b69ae04d;border-radius:20px;padding:26px;box-shadow:0 24px 80px #0009;outline:none}
.browser-onboarding .setup-eyebrow{color:var(--cp-action);font-size:12px;letter-spacing:.08em;text-transform:uppercase}.browser-onboarding h2{font-size:28px;line-height:1.2;margin:16px 0}.browser-onboarding h3{display:inline-block;margin-right:12px}.browser-onboarding .setup-optional{font-size:12px;border:1px solid var(--cp-line);border-radius:16px;padding:3px 9px}
.browser-onboarding details{margin:18px 0}.browser-onboarding summary{min-height:44px}.browser-onboarding ul{padding-left:22px}.browser-onboarding li{margin:12px 0}.browser-onboarding .setup-actions{display:flex;flex-wrap:wrap;gap:12px;margin:24px 0 14px}.browser-onboarding .setup-actions button{flex:1;min-height:48px}.browser-onboarding progress{display:block;width:100%;height:14px;accent-color:var(--cp-accent);margin:20px 0}.browser-onboarding .browser-install-progress{margin:30px 0}
.jar-native .browser-integration{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;padding:14px;margin:0 0 14px;border:1px solid var(--cp-line);border-radius:10px;background:var(--cp-fill)}
.jar-native #pulls-panel-filters .browser-integration h2{font-size:16px;flex:auto}
.jar-native #pulls-panel-filters .browser-integration p{margin:0;flex-basis:100%;font-size:13px;color:var(--cp-muted)}
.jar-native #pulls-panel-filters .browser-integration [role=status]{flex:0 1 auto;border:1px solid var(--cp-line);padding:3px 9px;border-radius:16px;font-size:12px;font-weight:600;background:var(--cp-panel);color:var(--cp-text)}
.jar-native #pulls-panel-filters .browser-integration .browser-installed{color:var(--cp-success)}
.jar-native .browser-integration small{flex:1 1 210px;color:var(--cp-muted);line-height:1.5;font-size:12px}
@container pulls (max-width:480px){.jar-native .browser-integration button{width:100%}}

@media(max-width:540px){.jar-native.browser-onboarding{padding:12px}.browser-onboarding .browser-setup-dialog{padding:20px}.browser-onboarding h2{font-size:24px}}
.jar-native .browser-integration{scroll-margin-block:12px}.jar-native .browser-integration-attention{animation:jar-browser-attention .95s ease-in-out 3}
@keyframes jar-browser-attention{0%,100%{border-color:#ffffff25;box-shadow:0 0 0 0 transparent;background:transparent}45%{border-color:#f4a35b;box-shadow:0 0 0 2px #f4a35b;background:#f4a35b18}}
@media(prefers-reduced-motion:reduce){.jar-native .browser-integration-attention{animation:none;border-color:#f4a35b;box-shadow:0 0 0 2px #f4a35b;background:#f4a35b18}}
`;
