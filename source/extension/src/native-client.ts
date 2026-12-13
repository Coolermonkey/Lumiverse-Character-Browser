import {CHUNK_CHARS,MAX_CHARS,checksum,unwrap,validateTransfer} from './native-wire';
import {createCredentialHost} from './credential-host';
type Handle={sessionId:string;call:(payload:any)=>Promise<any>;stop:()=>Promise<void>};
type Session={handle:Handle;started:number;tail:Promise<any>;pending:number;active:number;lastUsed:number;stopping?:Promise<void>;credentials?:ReturnType<typeof createCredentialHost>;credentialWrite?:Promise<unknown>};
const permission='native_execution',LEASE_RESERVE=18*60_000;
const helperFile='helper-v1/helper.json';
// Spindle has no uninstall callback. Retire an orphan only after the runner
// confirms a fresh profile and credential setup completes. A changed record
// or an installation restored during startup must be left alone.
async function retireOrphan(api:any,user:string,original:any){
 if(typeof original?.account!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(original.account)||
    Object.keys(original).some(key=>key!=='account'&&key!=='endpoint'))return;
 try{
  if((await api.storage.stat('installation.json')).exists!==false)return;
  const current=await api.userStorage.getJson(helperFile,{userId:user,fallback:null});
  if(JSON.stringify(current)===JSON.stringify(original))await api.userStorage.delete(helperFile,user);
 }catch{/* Retry on the next session. Cleanup must not block a working profile. */}
}
export function createNativeClient(api:any,now=Date.now,pause=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms))){
 const sessions=new Map<string,Session>(),starting=new Map<string,Promise<Session>>(),retiring=new Map<string,Promise<void>>();let disposed=false;
 function supported(){return !!api.nativeRunners&&api.host?.capabilities?.['native-runners-v1']===1;}
 function ready(){if(disposed)throw Error('Character Browser is closing.');if(!supported())throw Object.assign(Error('Restart the updated Lumiverse to enable native Character Browser.'),{code:'NATIVE_HOST_REQUIRED'});if(!api.permissions.has(permission))throw Object.assign(Error('Enable Native execution for Character Browser in Lumiverse Extensions, then check again.'),{code:'NATIVE_PERMISSION_REQUIRED'});}
 async function exchange(s:Session,payload:any){
  s.pending++;
  const task=s.tail.catch(()=>{}).then(async()=>{
   ready();if(s.stopping)throw Error('Native runner session is closing.');
   const original=await s.handle.call(payload);let reply=original,rounds=0;
   while(reply?.credentialWrites!==undefined){
    const writes=reply.credentialWrites;
    if(!s.credentials||!Array.isArray(writes)||!writes.length||writes.length>2||++rounds>8)throw Error('Native runner protocol failed: invalid credential exchange.');
    // Direct handle calls stay inside the serialized transport exchange. Calling
    // exchange() recursively would deadlock while a native job awaits its write.
    for(const request of writes){
     let ack;const writing=s.credentials.write(request);s.credentialWrite=writing;
     try{ack=await writing;}catch{throw Error('Native runner protocol failed: invalid credential exchange.');}
     finally{if(s.credentialWrite===writing)s.credentialWrite=undefined;}
     ready();if(s.stopping)throw Error('Native runner session is closing.');
     reply=await s.handle.call({type:'credential-ack',...ack});unwrap(reply);
    }
   }
   if(original&&typeof original==='object'){const {credentialWrites,...clean}=original;return clean;}
   return original;
  });
  s.tail=task.catch(()=>{});try{return await task;}finally{s.pending--;s.lastUsed=now();}
 }
 async function close(user:string,s:Session){
  // A delayed failure can belong to a runner that has already been replaced.
  const current=sessions.get(user)===s;
  if(current)sessions.delete(user);
  s.credentials?.stop();
  // Retire only after in-flight enclave writes settle. Otherwise an old runner
  // could persist a token after its replacement has loaded a newer snapshot.
  const stopped=s.stopping??=Promise.allSettled([s.handle.stop(),s.credentialWrite]).then(()=>{});
  if(current)retiring.set(user,stopped);
  try{await stopped;}finally{if(current&&retiring.get(user)===stopped)retiring.delete(user);}
 }
 async function get(user:string){
  ready();if(starting.has(user))return starting.get(user)!;
  const task=(async()=>{
   // stop() releases both the host slot and the account's profile lock.
   const stopped=retiring.get(user);if(stopped)await stopped;
   ready();
   let existing=sessions.get(user);
   if(existing&&now()-existing.started>=LEASE_RESERVE&&existing.active===0&&existing.pending===0){
    const idle=await exchange(existing,{type:'idle'}).catch(()=>({idle:true}));
    if(idle.idle){await close(user,existing);existing=undefined;}
   }
   if(existing)return existing;
   if(!api.enclave?.get||!api.enclave?.put)throw Object.assign(Error('Update Lumiverse to use Character Browser secure credential storage.'),{code:'NATIVE_HOST_REQUIRED'});
   if(sessions.size>=2){
    const candidates=[...sessions].sort((a,b)=>a[1].lastUsed-b[1].lastUsed);
    for(const [owner,candidate]of candidates){
     if(candidate.active||candidate.pending||sessions.get(owner)!==candidate)continue;
     const idle=await exchange(candidate,{type:'idle'}).catch(()=>({idle:true}));
     // A background job can make one candidate busy while another is idle.
     // Recheck in-flight calls because the idle probe itself is asynchronous.
     if(idle.idle&&!candidate.active&&!candidate.pending&&sessions.get(owner)===candidate){await close(owner,candidate);break;}
    }
   }
   const handle:Handle=await api.nativeRunners.start({runnerId:'card-pulls',userId:user});
   const s:Session={handle,started:now(),tail:Promise.resolve(),pending:0,active:0,lastUsed:now()};
   s.credentials=createCredentialHost(api.enclave,user,handle.sessionId,()=>!disposed&&!s.stopping&&api.permissions.has(permission));
   try{
    const settings=await api.userStorage.getJson(helperFile,{userId:user,fallback:null});
    const install=await api.storage.getJson('installation.json',{fallback:null});
    // Uninstall removes extension storage but can leave per-user helper settings.
    // getJson also falls back on parse errors. Require a confirmed missing file.
    const installationMissing=settings?.account!=null&&install===null&&
     (await api.storage.stat?.('installation.json'))?.exists===false;
    const initialized=unwrap(await exchange(s,{type:'initialize',expectedAccount:settings?.account??null,legacyInstallation:install?.id??null,installationMissing}));
    const records=await s.credentials.initialize(initialized?.credentialMigration);
    unwrap(await exchange(s,{type:'credentials-initialize',sessionId:handle.sessionId,records}));
    if(!disposed&&installationMissing&&initialized?.storageMode==='fresh')await retireOrphan(api,user,settings);
    if(disposed){await handle.stop();throw Error('Character Browser is closing.');}
    sessions.set(user,s);return s;
   }catch(error){s.credentials.stop();await handle.stop().catch(()=>{});throw error;}
  })();starting.set(user,task);try{return await task;}finally{starting.delete(user);}
 }
 async function source(user:string,path:string,body:any={}){
  const s=await get(user);s.active++;
  let operation:string|undefined;
  try{
   const text=JSON.stringify({path,body:body??{}});if(text.length>MAX_CHARS)throw Error('Native request is too large.');
   const requestId=await api.uuid.v4();
   if(text.length>CHUNK_CHARS){
    unwrap(await exchange(s,{type:'upload',id:requestId,total:Math.ceil(text.length/CHUNK_CHARS),characters:text.length,checksum:checksum(text)}));
    for(let index=0;index<Math.ceil(text.length/CHUNK_CHARS);index++)unwrap(await exchange(s,{type:'upload-part',id:requestId,index,text:text.slice(index*CHUNK_CHARS,(index+1)*CHUNK_CHARS)}));
   }
   operation=requestId;
   let result=unwrap(await exchange(s,{type:'begin',id:requestId,...(text.length>CHUNK_CHARS?{uploaded:true}:{request:{path,body:body??{}}})}));
   const deadline=now()+120_000;
   while(result?.pending){if(now()>deadline)throw Object.assign(Error('The native request is still running. Refresh its saved state before retrying.'),{code:'NATIVE_REQUEST_PENDING'});await pause(100);result=unwrap(await exchange(s,{type:'poll',id:requestId}));}
   if(result?.transfer){
    const transfer=validateTransfer(result.transfer);let joined='';
    for(let index=0;index<transfer.total;index++){const part=unwrap(await exchange(s,{type:'chunk',id:transfer.id,index}));if(part?.index!==index||typeof part.text!=='string'||part.text.length>CHUNK_CHARS)throw Error('Invalid native transfer chunk.');joined+=part.text;}
    if(joined.length!==transfer.characters||checksum(joined)!==transfer.checksum)throw Error('Incomplete native transfer.');
    result=JSON.parse(joined);
   }
   return unwrap(result);
  }catch(error:any){
   if(/Native runner (?:exited|session|lease|call timed out|closed|protocol)/i.test(error?.message||'')){await close(user,s);throw Object.assign(Error('The native extractor restarted. Refresh to check saved progress before retrying.'),{code:'CONNECTION_INTERRUPTED',retryable:true});}
   throw error;
  }finally{s.active--;if(operation)await exchange(s,{type:'release',id:operation}).catch(()=>{});}
 }
 async function status(user:string){
  try{ready();const state=await source(user,'/native-health');return {native:true,paired:true,connected:true,...state};}
  catch(error:any){return {native:true,paired:true,connected:false,error:error.message,code:error.code};}
 }
 return {source,status,users:()=>[...new Set([...sessions.keys(),...starting.keys()])],async dispose(){disposed=true;await Promise.all([...sessions].map(([user,s])=>close(user,s)));await Promise.allSettled([...retiring.values(),...starting.values()]);}};
}
