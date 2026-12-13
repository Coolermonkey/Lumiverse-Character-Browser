import {randomUUID} from 'node:crypto';
import type {AssistPrompt,AssistResponse,AssistSettings} from './recovery-assist';
import {sanitizeAssistTelemetry,type AssistTelemetry} from './recovery-assist-telemetry';
// Leave pickup/delivery headroom beyond the host's 90-second generation limit.
export function createAssistBroker(timeoutMs=110000){
 const pending=new Map<string,{user:string;id:string;request:AssistPrompt;settings:AssistSettings;claimed:boolean;claimedAt?:number;finish:(value?:AssistResponse,error?:string,telemetry?:AssistTelemetry)=>void}>();
 return {
  request(user:string,settings:AssistSettings,request:AssistPrompt,assertActive:()=>void){
   assertActive();if([...pending.values()].some(p=>p.user===user))return Promise.reject(Object.assign(Error('Assist busy'),{code:'unavailable'}));
   return new Promise<AssistResponse>((resolve,reject)=>{
    const id=randomUUID(),started=Date.now();let finished=false;
    const finish=(value?:AssistResponse,error?:string,telemetry?:AssistTelemetry)=>{if(finished)return;finished=true;clearTimeout(timer);clearInterval(check);
     const claimedAt=pending.get(id)?.claimedAt,metrics=sanitizeAssistTelemetry({...sanitizeAssistTelemetry(telemetry),brokerElapsedMs:Date.now()-started,brokerTimeoutMs:timeoutMs,...(claimedAt!==undefined?{queueWaitMs:claimedAt-started}:{})});
     pending.delete(id);if(value)resolve({...value,telemetry:metrics});else reject(Object.assign(Error('Lore assistance unavailable'),{code:error||'unavailable',telemetry:metrics}));};
    const timer=setTimeout(()=>finish(undefined,'timeout'),timeoutMs);
    const check=setInterval(()=>{try{assertActive();}catch{finish(undefined,'canceled');}},200);
    pending.set(id,{user,id,request,settings:{...settings},claimed:false,finish});
   });
  },
  poll(user:string){const rows=[...pending.values()].filter(p=>p.user===user);return {active:rows.map(p=>p.id),requests:rows.filter(p=>!p.claimed).map(p=>{p.claimed=true;p.claimedAt=Date.now();return {id:p.id,request:p.request,settings:p.settings};})};},
  complete(user:string,id:string,value:any){const row=pending.get(id);if(!row||row.user!==user)return {accepted:false};
   const telemetry=sanitizeAssistTelemetry(value?.telemetry);
   if(typeof value?.text==='string'&&value.text.length<=80000)row.finish({text:value.text,model:row.settings.model,provider:row.settings.provider},undefined,telemetry);
   else row.finish(undefined,['timeout','canceled','permission','connection','disabled','unavailable'].includes(value?.error)?value.error:'unavailable',telemetry);return {accepted:true};},
  cancel(user:string){for(const row of [...pending.values()])if(row.user===user)row.finish(undefined,'canceled');},
 };
}
