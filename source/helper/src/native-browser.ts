import {existsSync} from 'node:fs';
import {acquireNativeLock} from './native-lock';
import {installBrowserProcess} from './native-browser-process';
import {VERIFIED_BROWSER_BUILD} from './browser-integrity';

const build=VERIFIED_BROWSER_BUILD;
export type BrowserProgress={phase:'preparing'|'downloading'|'installing';downloaded?:number;total?:number};
type Dependencies={installed:()=>Promise<boolean>;install:(signal:AbortSignal,progress:(value:BrowserProgress)=>void)=>Promise<void>;lock:()=>()=>void};
export function createBrowserSetup(root:string,sessionId:string,deps?:Dependencies){
 const dependencies=deps??{
  async installed(){
   const {selectedLaunchPath}=await import('camoufox/dist/pkgman.js');
   try{return existsSync(selectedLaunchPath(build));}catch{return false;}
  },
  install:(signal:AbortSignal,progress:(value:BrowserProgress)=>void)=>installBrowserProcess(root,build,signal,progress),
  lock:()=>acquireNativeLock(root,'browser-setup',sessionId),
 };
 let pending:Promise<void>|undefined,error:string|undefined,stopped=false,controller:AbortController|undefined,progress:BrowserProgress|undefined;
 async function status(){return {browserReady:!pending&&await dependencies.installed(),browserSetup:{status:pending?(controller?.signal.aborted?'canceling':'installing'):error?'failed':'idle',...(pending?progress:{}),...(error?{error}:{})}};}
 async function start(){
  if(stopped)throw Error('Native extractor is stopping.');
  if(pending)return status();
  controller=new AbortController();const signal=controller.signal;error=undefined;progress={phase:'preparing'};
  // Set pending before any await so repeated clicks share one installation.
  pending=(async()=>{
   let release:(()=>void)|undefined;
   try{
    error=undefined;
    if(await dependencies.installed())return;
    signal.throwIfAborted();release=dependencies.lock();
    if(stopped)throw Error('Native extractor is stopping.');
    if(!await dependencies.installed())await dependencies.install(signal,value=>{if(!signal.aborted)progress=value;});
    signal.throwIfAborted();
    if(!await dependencies.installed())throw Error('Browser setup finished without a usable browser. Retry setup.');
   }catch(cause:any){if(!signal.aborted)error=cause?.message||'Browser setup failed.';}
   finally{release?.();}
  })().finally(()=>{pending=undefined;progress=undefined;});
  return status();
 }
 async function cancel(){controller?.abort();await pending;return status();}
 return {status,start,cancel,async stop(){stopped=true;await cancel();},busy:()=>!!pending};
}
