import {assistInstruction,validAssistPrompt} from '../shared/recovery-assist';
import {mapAssistInstruction} from '../shared/recovery-map-assist';
import {crossPassageAssistInstruction} from '../shared/recovery-cross-passage-assist';
import {providerAssistTelemetry,sanitizeAssistTelemetry,type AssistTelemetry} from '../shared/recovery-assist-telemetry';

// Generation remains in Lumiverse's extension host. The native extractor never
// receives provider credentials or accesses the user's default connection.
export function createRecoveryAssistHost(api:any,source:(user:string,path:string,body?:any)=>Promise<any>,timeoutMs=90000){
 const polling=new Set<string>(),running=new Map<string,{user:string;controller:AbortController}>();let stopped=false;
 async function allowed(){return !!api.connections?.list&&!!api.generate?.raw&&await api.permissions.has('generation');}
 function abortUser(user:string){for(const item of running.values())if(item.user===user)item.controller.abort();}
 async function settings(user:string){
  const saved=await source(user,'/assist-settings');
  if(!await allowed())return {...saved,connections:[],available:false,message:'Enable Generation for Character Browser in Lumiverse Extensions to choose a model connection.'};
  const connections=await api.connections.list(user);
  return {...saved,available:true,connections:connections.map((c:any)=>({id:c.id,name:c.name,model:c.model,provider:c.provider}))};
 }
 async function save(user:string,input:any){
  if(!['off','initial','both'].includes(input?.mode))throw Error('Choose an assistance mode.');
  let connection:any=null;
  if(input.mode!=='off'){
   if(!await allowed())throw Error('Enable Generation for Character Browser in Lumiverse Extensions first.');
   if(typeof input.connectionId!=='string'||!input.connectionId)throw Error('Choose a model connection.');
   connection=await api.connections.get(input.connectionId,user);if(!connection)throw Error('That model connection is no longer available.');
  }
  abortUser(user);
  await source(user,'/assist-save',{mode:input.mode,connectionId:connection?.id||'',model:connection?.model||'',provider:connection?.provider||''});
  return settings(user);
 }
 async function generate(user:string,task:any){
  const key=user+':'+task.id;if(running.has(key)||stopped)return;
  const controller=new AbortController();running.set(key,{user,controller});
  let timer:ReturnType<typeof setTimeout>|undefined;
  const started=Date.now();let generationStarted:number|undefined,generationElapsedMs:number|undefined,providerMetrics:AssistTelemetry={};
  const telemetry=()=>sanitizeAssistTelemetry({...providerMetrics,timeoutMs,hostElapsedMs:Date.now()-started,
   ...(generationStarted!==undefined?{requestedReasoningSource:'inherit',generationElapsedMs:generationElapsedMs??Date.now()-generationStarted}:{})});
  try{
   if(!validAssistPrompt(task.request)||typeof task.settings?.connectionId!=='string')throw Object.assign(Error(),{code:'unavailable'});
   if(!await allowed())throw Object.assign(Error(),{code:'permission'});
   const current=await source(user,'/assist-settings');
   if(current.mode==='off'||current.connectionId!==task.settings.connectionId||current.mode==='initial'&&task.request.phase==='follow-up')throw Object.assign(Error(),{code:'disabled'});
   const connection=await api.connections.get(task.settings.connectionId,user);
   if(!connection||connection.model!==task.settings.model||connection.provider!==task.settings.provider)throw Object.assign(Error(),{code:'connection'});
   if(stopped||controller.signal.aborted)throw Object.assign(Error(),{code:'canceled'});
   const abort=new Promise<never>((_,reject)=>{controller.signal.addEventListener('abort',()=>reject(Object.assign(Error(),{code:'canceled'})),{once:true});});
   const timeout=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{reject(Object.assign(Error(),{code:'timeout'}));controller.abort();},timeoutMs);});
   generationStarted=Date.now();
   const result:any=await Promise.race([api.generate.raw({type:'raw',userId:user,connection_id:connection.id,model:connection.model,provider:connection.provider,
    messages:[{role:'system',content:task.request.task==='connect-observed-passages-v1'?crossPassageAssistInstruction:task.request.task==='expand-evidence-map-v1'?mapAssistInstruction:assistInstruction},{role:'user',content:JSON.stringify(task.request)}],
    parameters:{temperature:0,max_tokens:10000},reasoning:{source:'inherit'},signal:controller.signal}),timeout,abort]);
   generationElapsedMs=Date.now()-generationStarted;providerMetrics=providerAssistTelemetry(result);
   if(stopped||controller.signal.aborted)throw Object.assign(Error(),{code:'canceled'});
   // Never accept a truncated reply or model reasoning as the JSON result.
   if(typeof result?.content!=='string'||result.content.length>80000||['length','max_tokens','MAX_TOKENS'].includes(result.finish_reason))throw Object.assign(Error(),{code:'unavailable'});
   await source(user,'/assist-result',{id:task.id,text:result.content,telemetry:telemetry()});
  }catch(error:any){if(!stopped)await source(user,'/assist-result',{id:task.id,error:['timeout','canceled','permission','connection','disabled'].includes(error?.code)?error.code:'unavailable',telemetry:telemetry()}).catch(()=>{});}
  finally{if(timer)clearTimeout(timer);running.delete(key);}
 }
 async function poll(user:string){
  if(stopped||polling.has(user))return;polling.add(user);
  try{const result=await source(user,'/assist-poll');if(stopped)return;
   const active=new Set(result.active||[]);for(const [key,item]of running)if(item.user===user&&!active.has(key.slice(user.length+1)))item.controller.abort();
   for(const task of (result.requests||[]).slice(0,1))void generate(user,task);
  }finally{polling.delete(user);}
 }
 return {settings,save,poll,dispose(){stopped=true;for(const item of running.values())item.controller.abort();}};
}
