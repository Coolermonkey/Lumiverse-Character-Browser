import { createController } from '../shared/controller';
import { reconcileSave } from '../shared/recovery';
import { frames } from './transport';
const channel='card-pulls-v1',credential='card-pulls-helper-v1';
export function helperEndpoint(value:unknown){const url=new URL(String(value||'http://127.0.0.1:43127'));if(url.protocol!=='http:'||!['127.0.0.1','localhost'].includes(url.hostname)||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('Use the local helper address, such as http://127.0.0.1:43127.');return url.origin;}
export function createExtension(api:any,native?:{source:(user:string,path:string,body?:any)=>Promise<any>;status:(user:string)=>Promise<any>;users:()=>string[];dispose:()=>Promise<void>}){
  // Keep legacy native queues/receipts intact, but never replay them into a fresh helper.
  const userStorage={
    getJson:(path:string,options:any)=>api.userStorage.getJson('helper-v1/'+path,options),
    setJson:(path:string,value:any,options:any)=>api.userStorage.setJson('helper-v1/'+path,value,options),
    list:(path:string,user:string)=>api.userStorage.list('helper-v1/'+path,user),
    delete:(path:string,user:string)=>api.userStorage.delete('helper-v1/'+path,user),
  };
  const paired=new Set<string>(),busy=new Set<string>();let stopped=false;
  let registry=Promise.resolve();
  let installation:Promise<{id:string}>|undefined;
  function installationId(){return installation??= (async()=>{let value=await api.storage.getJson('installation.json',{fallback:null});if(!value){value={id:await api.uuid.v4()};await api.storage.setJson('installation.json',value);}return value;})().catch(error=>{installation=undefined;throw error;});}
  async function remember(user:string,add=true){registry=registry.catch(()=>{}).then(async()=>{const users=await api.storage.getJson('helper-users.json',{fallback:[]});const next=[...new Set<string>(users)];if(add&&!next.includes(user))next.push(user);await api.storage.setJson('helper-users.json',add?next:next.filter(id=>id!==user));});await registry;}
  async function config(user:string){return userStorage.getJson('helper.json',{userId:user,fallback:null});}
  async function call(user:string,route:string,payload:any,custom?:{endpoint:string;token?:string}):Promise<any>{
    const settings=custom??await config(user);if(!settings)throw Object.assign(Error('Connect the Character Browser helper in Settings → Helper.'),{code:'HELPER_UNPAIRED'});
    const endpoint=helperEndpoint(settings.endpoint),token=custom?.token??(custom?null:await api.enclave.get(credential,user));
    const response=await api.cors(endpoint+route,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(payload)}).catch(()=>{throw Object.assign(Error('Character Browser helper is unavailable. Start it on the Lumiverse server, then reconnect.'),{retryable:true,code:'HELPER_UNAVAILABLE'});});
    let result:any;try{result=JSON.parse(response.body);}catch{throw Error('The helper returned an unreadable response. Check its version.');}
    if(response.status!==200||result.error)throw Object.assign(Error(result.error||'Helper request failed.'),{code:result.code,retryable:result.retryable===true||response.status>=500});
    if(result.transfer){const {id,total}=result.transfer;if(typeof id!=='string'||!Number.isInteger(total)||total<1||total>80)throw Error('Invalid helper transfer');let text='';for(let index=0;index<total;index++){const part=await call(user,'/v1/transfer',{id,index});if(typeof part.text!=='string'||part.text.length>512000)throw Error('Invalid transfer chunk');text+=part.text;}return JSON.parse(text);}
    return result.data;
  }
  const source=(user:string,path:string,body?:any)=>native?native.source(user,path,body):call(user,'/v1/source',{path,body});
  const dirty=new Map<string,Map<string,any>>();
  async function syncReceipts(user:string){const rows=dirty.get(user);if(!rows)return;for(const [id,row]of rows){await source(user,'/receipt',row);if(rows.get(id)===row)rows.delete(id);}}
  const wrapped={permissions:api.permissions,characters:api.characters,world_books:api.world_books,userStorage:{...userStorage,setJson:async(path:string,value:any,options:any)=>{
    await userStorage.setJson(path,value,options);
    if(/^imports\/[a-zA-Z0-9_-]+\.json$/.test(path)){
      const user=options.userId,rows=dirty.get(user)??new Map();rows.set(value.captureId,value);dirty.set(user,rows);
      try{await syncReceipts(user);}catch{/* Durable Spindle receipt remains authoritative. */}
    }
  }}};
  async function inventory(user:string,capture:any,receipt:any){
    const characters:any[]=[],books:any[]=[];
    async function entries(id:string){const rows:any[]=[];for(let offset=0;;){const page=await api.world_books.entries.list(id,{userId:user,limit:100,offset});rows.push(...page.data);offset+=page.data.length;if(!page.data.length||offset>=page.total)return rows;}}
    for(let offset=0;;){const page=await api.characters.list({userId:user,limit:100,offset});for(const row of page.data){if(row.extensions?.jar_card_pulls?.captureId===capture.id||row.id===receipt.characterId){const full=await api.characters.get(row.id,user);if(full)characters.push(full);}}offset+=page.data.length;if(!page.data.length||offset>=page.total)break;}
    for(let offset=0;;){const page=await api.world_books.list({userId:user,limit:100,offset}),rows=Array.isArray(page)?page:page.data;for(const row of rows){if(row.metadata?.jar_card_pulls?.captureId===capture.id||(receipt.bookIds||[]).includes(row.id)){const full=await api.world_books.get(row.id,user);if(full)books.push({...full,entries:await entries(row.id)});}}offset+=rows.length;if(Array.isArray(page)||!rows.length||offset>=page.total)break;}
    return reconcileSave(capture,receipt,{characters,books});
  }
  const control=createController(wrapped as any,async(user,path,body)=>{
    if(path.startsWith('/recovery/'))return inventory(user,await source(user,'/captures/'+path.slice(10)),body);
    return source(user,path,body);
  });
  const recent=new Map<string,{at:number;beat:any}>(),renewing=new Map<string,Promise<any>>();
  const sentFilter=new Map<string,boolean>(),filterWrites=new Map<string,Promise<void>>();
  function syncFilter(user:string){
    const task=(filterWrites.get(user)??Promise.resolve()).catch(()=>{}).then(async()=>{
      const filters=await userStorage.getJson('browser-filters.json',{userId:user,fallback:{}});
      const value=filters.includeNsfw===true;
      if(sentFilter.get(user)===value)return;
      sentFilter.delete(user);
      await source(user,'/filters',{includeNsfw:value});sentFilter.set(user,value);
    }).finally(()=>{if(filterWrites.get(user)===task)filterWrites.delete(user);});
    filterWrites.set(user,task);return task;
  }
  function renew(user:string,force=false){
    const pending=renewing.get(user);if(pending)return pending;
    const previous=recent.get(user);
    if(!force&&previous&&Date.now()-previous.at<4000)return Promise.resolve(previous.beat);
    const task=source(user,'/heartbeat').then(async beat=>{
      if(beat.protocol!==1)throw Error('Update the helper to a compatible version.');
      if(!previous||previous.beat.instanceId!==beat.instanceId)sentFilter.delete(user);
      if(!sentFilter.has(user))await syncFilter(user);
      recent.set(user,{at:Date.now(),beat});return beat;
    }).catch(error=>{recent.delete(user);sentFilter.delete(user);throw error;})
      .finally(()=>renewing.delete(user));
    renewing.set(user,task);return task;
  }
  async function heartbeat(user:string){
    if(stopped)return;
    const beat=await renew(user,true);
    if(busy.has(user))return;busy.add(user);
    try{
      if(!paired.has(user)){
        const files=await userStorage.list('imports',user);
        for(const file of files){if(!/^[a-zA-Z0-9_-]+\.json$/.test(file))continue;const receipt=await userStorage.getJson('imports/'+file,{userId:user,fallback:null});if(receipt){const rows=dirty.get(user)??new Map();rows.set(receipt.captureId,receipt);dirty.set(user,rows);}}
        paired.add(user);
      }
      await syncReceipts(user);
      const pending=await source(user,'/pending-captures');
      const ids=[...new Set<string>([...beat.ready,...pending].map((job:any)=>job.captureId))];
      for(const id of ids){
        if(stopped)break;
        let receipt:any;
        try{receipt=await control(user,'auto-import',{id});}catch(error:any){receipt={captureId:id,status:'partial',error:String(error.message||error)};}
        if(receipt?.status==='running')continue;
        for(const job of beat.ready.filter((job:any)=>job.captureId===id))await source(user,'/save-result',{jobId:job.id,receipt});
      }
    }finally{busy.delete(user);}
  }
  // Opening a window exposes the host desktop. Check the authenticated
  // Lumiverse operator again at launch, regardless of frontend controls.
  async function desktopAllowed(user:string){
    try{return !!native&&await api.users?.getRole?.(user)==='operator';}catch{return false;}
  }
  async function dispatch(user:string,command:string,args:any={},session='backend'){
    // Ownership comes from Spindle's authenticated session, never the message payload.
    args={...args,_client:session};
    if(!user)throw Error('Sign in to Lumiverse first.');
    if(command.startsWith('assist-')||['start-lore-recovery','cancel-lore-recovery'].includes(command)||command==='start'&&(args?.operation==='janitor-recover'||args?.recoveryMode!==undefined&&args.recoveryMode!=='standard'||args?.recoverLore===true||args?.recover===true||args?.benchmark===true)){
      throw Object.assign(Error('Advanced lore recovery, recovery tests, and LLM assistance are unavailable in the basic extractor.'),{code:'ADVANCED_EXTRACTION_UNAVAILABLE'});
    }
    if(native&&command==='helper-status')return native.status(user);
    if(['browser-benchmark-status','browser-benchmark-start','browser-benchmark-cancel'].includes(command)){
      if(!native)throw Error('Browser benchmarks require native Character Browser.');
      return native.source(user,'/'+command);
    }
    if(native&&command==='helper-setup-browser')return native.source(user,'/native-browser-setup');
    if(native&&command==='helper-cancel-browser')return native.source(user,'/native-browser-cancel');
    if(command==='browser-welcome'||command==='browser-welcome-dismiss'){
      // Per-user files outlive uninstall. A normal update retains the host ID.
      const installationId=api.host?.extensionInstallationId;
      if(command==='browser-welcome'){
        const choice=await userStorage.getJson('browser-welcome.json',{userId:user,fallback:null});
        return {dismissed:!!installationId&&choice?.installationId===installationId&&choice.dismissed===true};
      }
      await userStorage.setJson('browser-welcome.json',{dismissed:true,installationId},{userId:user});
      return {dismissed:true};
    }
    if(native&&['helper-pair','helper-disconnect'].includes(command))throw Error('Native Character Browser does not require helper pairing.');
    if(command==='save-preview-layout'){
      const job=await control(user,'job',{id:args.id}).catch((error:any)=>{
        if(error?.code==='DOWNLOAD_JOB_MISSING')throw Error('This preview expired. Reopen the card and save the sample again.');
        throw error;
      });
      const info=job?.info;
      const match=/^(janitor|chub|saucepan|datacat)-info$/.exec(job?.operation||'');
      if(!match||job.status!=='done'||typeof info?.descriptionHtml!=='string'||!info.descriptionHtml.trim())throw Error('Reopen the card preview to save its description.');
      const {width,viewportWidth}=args;
      if(![width,viewportWidth].every(n=>Number.isInteger(n)&&n>=1&&n<=16384))throw Error('Open the Description tab and try again.');
      if(info.descriptionHtml.length>1000000)throw Error('This description is too large to save as a layout sample.');
      const page=new URL(info.url);
      await userStorage.setJson('diagnostics/preview-layout.json',{
        format:1,source:match[1],url:page.origin+page.pathname,width,viewportWidth,descriptionHtml:info.descriptionHtml
      },{userId:user});
      return {saved:true};
    }
    if(command==='helper-status'){const settings=await config(user);if(!settings)return {paired:false};try{const beat=await source(user,'/heartbeat');return {paired:true,connected:true,endpoint:settings.endpoint,version:beat.version};}catch(error:any){return {paired:true,connected:false,endpoint:settings.endpoint,error:error.message};}}
    if(command==='helper-pair'){
      const endpoint=helperEndpoint(args.endpoint),install=await installationId();
      const result=await call(user,'/v1/pair',{identity:install.id+':'+user,code:args.code},{endpoint});if(result.protocol!==1||!/^\w{64}$/.test(result.token))throw Error('Incompatible helper pairing response');
      await api.enclave.put(credential,result.token,user);await userStorage.setJson('helper.json',{endpoint,account:result.account},{userId:user});await remember(user);paired.delete(user);recent.delete(user);sentFilter.delete(user);await heartbeat(user);return {paired:true,connected:true,version:result.version};
    }
    if(command==='helper-disconnect'){await call(user,'/v1/unpair',{});await api.enclave.delete(credential,user);await userStorage.delete('helper.json',user);paired.delete(user);recent.delete(user);sentFilter.delete(user);await remember(user,false);return {paired:false};}
    if(command==='state')await renew(user,args.reconnect===true);
    if(command==='start'){
      if(typeof args.operation==='string'&&(args.operation.endsWith('-login')||args.operation==='datacat-verify')){
        args.remoteLogin=true;
        if(args.desktopLogin===true&&(!['janitor-login','chub-login','saucepan-login'].includes(args.operation)||!await desktopAllowed(user)))
          throw Error('Only the Lumiverse operator can open a window on this computer. Use Sign in instead.');
      }
      await renew(user,true);
    }
    if(command==='list')await syncReceipts(user);
    const result=await control(user,command,args);
    if(command==='accounts'&&await desktopAllowed(user))return {...result,desktopLogin:true};
    if(command==='job'&&result?.phase==='downloaded'&&!busy.has(user))void heartbeat(user).catch(()=>{});
    if(command==='save-filters'&&args.includeNsfw!==undefined)await syncFilter(user);
    if(command==='preview'&&result.hasAvatar)result.avatarUrl=await source(user,'/avatar',{id:args.id});
    return result;
  }
  const allowed=new Set(['helper-status','helper-pair','helper-disconnect','login-frame','login-input','login-cancel','state','list','preview','start','job','ack-job','enqueue-download','prioritize-download','cancel-extraction','delete-history','import','receipt','recover','save-filters','safety','save-safety','pause-downloads','resume-downloads','catalog-tags','tag-options','accounts','sign-out','chub-link','datacat-client','gallery','janitor-chat-greetings','chub-gallery-badge','saucepan-gallery-badge','datacat-media-badge']);
  const inFlight=new Map<string,number>();
  for(const command of ['processing-settings','save-processing','processing-activity','cancel-read'])allowed.add(command);
  for(const command of ['browser-benchmark-status','browser-benchmark-start','browser-benchmark-cancel'])allowed.add(command);
  allowed.add('assist-settings');allowed.add('assist-save');
  allowed.add('save-preview-layout');
  allowed.add('card-favorite');
  allowed.add('start-lore-recovery');
  allowed.add('cancel-lore-recovery');
  allowed.add('catalog-lorebooks');
  allowed.add('janitor-media-badge');
  allowed.add('helper-setup-browser');
  allowed.add('helper-cancel-browser');allowed.add('browser-welcome');allowed.add('browser-welcome-dismiss');
  const unsubscribe=api.onFrontendMessage((message:any,user:string,session?:string)=>{
    if(stopped||!session||!message||message.channel!==channel||typeof message.requestId!=='string'||message.requestId.length>100)return;
    const send=(value:any)=>{let packets;try{packets=frames({channel,requestId:message.requestId,...value});}catch{packets=frames({channel,requestId:message.requestId,error:'This card is too large to display. Try a smaller card.'});}for(const frame of packets)api.sendToFrontend(frame,user,{frontendSessionId:session});};
    if(!allowed.has(message.command)||!message.args||typeof message.args!=='object'||Array.isArray(message.args)){send({error:'Unsupported Character Browser request.'});return;}
    if((inFlight.get(user)||0)>=24){send({error:'Character Browser is busy. Try again shortly.',retryable:true});return;}
    inFlight.set(user,(inFlight.get(user)||0)+1);
    void dispatch(user,message.command,message.args,session).then(data=>send({data}),error=>send({error:String(error?.message||error),retryable:error?.retryable===true,code:error?.code})).catch(()=>{}).finally(()=>inFlight.set(user,Math.max(0,(inFlight.get(user)||1)-1)));
  });
  const timer=setInterval(()=>{if(stopped)return;void api.storage.getJson('helper-users.json',{fallback:[]}).then((users:string[])=>Promise.all([...new Set([...users,...(native?.users()??[])])].map(user=>heartbeat(user).catch(()=>{})))).catch(()=>{});},5000);
  return {dispatch,heartbeat,dispose(){stopped=true;clearInterval(timer);unsubscribe();return native?.dispose();}};
}

