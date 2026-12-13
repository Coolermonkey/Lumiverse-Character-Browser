// Legacy UI scenario fixtures still describe command responses as fetch handlers.
// Adapt those test handlers to the actual Spindle messaging transport.
import {setup as realSetup} from '../src/frontend';
import {setupWorkspace} from '../src/frontend-native';
let sequence=0;
export function setup(ctx:any,showDatacat=false){
  const listeners=new Set<(value:any)=>void>();
  const mount=showDatacat?(context:Parameters<typeof realSetup>[0])=>setupWorkspace(context,{showDatacat:true}):realSetup;
  return mount({...ctx,uuid:{v4:()=>`fixture-${++sequence}`},onBackendMessage:(fn:any)=>{listeners.add(fn);return()=>listeners.delete(fn);},sendToBackend:(message:any)=>{
    if(message.command==='helper-status'){queueMicrotask(()=>{for(const fn of listeners)fn({...message,data:{paired:true,connected:true,browserReady:true,version:'fixture'}});});return;}
    void globalThis.fetch('/api/v1/card-pulls/command',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({command:message.command,args:message.args})}).then(async response=>{const value=await response.json() as any;if(message.command==="accounts"&&value.data&&!Array.isArray(value.data.accounts))value.data.accounts=[{source:"janitor",state:"signed_in"}];for(const fn of listeners)fn({...message,...value});},error=>{for(const fn of listeners)fn({...message,error:String(error.message||error),retryable:true});});
  }});
}

