export function createBrowseSetup(root:HTMLElement,request:(command:string)=>Promise<any>,actions:{login:()=>Promise<any>;changed:()=>void;status?:(value:any)=>void;setup?:()=>void}){
 const add=(tag:string,text='')=>{const node=root.ownerDocument.createElement(tag);node.textContent=text;root.append(node);return node;};
 root.className='browse-setup';root.setAttribute('aria-label','JanitorAI setup');
 const heading=add('h3'),message=add('p');message.id='janitor-browser-guidance';message.setAttribute('role','status');
 const install=add('button','Open Settings') as HTMLButtonElement,login=add('button','Sign in to JanitorAI') as HTMLButtonElement,retry=add('button','Check setup') as HTMLButtonElement;
 install.className=login.className='primary';
 const note=add('small','The browser installs on the computer running Lumiverse.');note.className='muted';
 for(const button of [install,login,retry])button.type='button';
 let health:any,account='unknown',source='janitor',busy=false,dead=false,requestError='',refreshId=0,timer:ReturnType<typeof setTimeout>|undefined;
 function browserMissing(){return !health?.connected||!health?.browserReady;}
 function blocked(){return !health?.connected||!health?.browserReady||account!=='signed_in';}
 function render(){
  root.hidden=source!=='janitor'||!blocked();
  const installing=busy||health?.browserSetup?.status==='installing';
  const failed=!!requestError||health?.browserSetup?.status==='failed';
  heading.textContent=!health?'Checking browser setup…':!health.connected?'Enable the extractor':!health.browserReady?(installing?'Installing browser…':failed?'Browser installation needs attention':'Set up JanitorAI browsing'):'Sign in to browse JanitorAI';
  message.textContent=!health?'Checking the browser on your Lumiverse computer.':!health.connected?health.error||'Enable Native execution for Character Browser in Extensions.':!health.browserReady?(requestError||health.browserSetup?.error|| (installing?'Browser setup is running on your Lumiverse computer.':'JanitorAI requires the browser. Install it in Settings or choose another site.')):'Character Browser checks for an existing session when you sign in. Previewing a card with missing greetings can create a chat in your JanitorAI history. No message is sent.';
  install.hidden=!health||!browserMissing();install.disabled=installing;
  login.hidden=browserMissing();retry.hidden=!health||installing||health.connected&&!failed&&browserMissing();
  note.hidden=!health?.connected||health.browserReady||installing;
 }
 function publish(){render();actions.status?.(requestError?{...health,browserSetup:{status:'failed',error:requestError}}:busy?{...health,browserSetup:{status:'installing'}}:health);actions.changed();}
 function update(value:any){
  if(dead)return;health=value;
  if(health?.browserReady||health?.browserSetup?.status==='installing')requestError='';
  publish();clearTimeout(timer);
  if(health?.browserSetup?.status==='installing')timer=setTimeout(()=>void refresh(),1500);
 }
 async function refresh(){const id=++refreshId;try{const value=await request('helper-status');if(!dead&&id===refreshId)update(value);}catch(e){if(!dead&&id===refreshId)update({connected:false,error:(e as Error).message});}}
 install.onclick=()=>actions.setup?.();
 login.onclick=async()=>{login.disabled=true;try{await actions.login();}catch(e){message.textContent=(e as Error).message;}finally{login.disabled=false;}};
 retry.onclick=()=>void refresh();
 render();
 return {refresh,update,blocked,browserMissing,activate(){if(dead)return;void refresh();},account(value:string){account=value;render();actions.changed();},select(value:string){source=value;render();},dispose(){dead=true;refreshId++;clearTimeout(timer);}};
}

export const browseSetupCss=`
.jar-native .browse-setup{text-align:center;padding:32px 12px;max-width:460px;margin:0 auto;overflow-wrap:anywhere}
.jar-native .browse-setup h3{font-size:20px;margin:0 0 10px}.jar-native .browse-setup p{margin:0 0 20px;line-height:1.55;color:var(--text-secondary,#b8afc3)}
.jar-native .browse-setup button{min-height:44px;margin:0 4px 8px}.jar-native .browse-setup small{display:block;margin-top:6px}
.jar-native .source-panel.setup-blocked>:not(.browse-controls):not(.browse-setup):not(.browse-startup-error):not(.browse-startup-retry){display:none!important}
.jar-native .source-panel.startup-failed>.browse-setup{display:none}
.jar-native .setup-blocked .search-row,.jar-native .setup-blocked .browse-toolbar{opacity:.45}
`;
