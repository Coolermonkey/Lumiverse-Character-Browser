import {nativeSource,readyDownloads,markSaved,assertLoreRecoveryIdle,nativeRuntimeState,stopNativeRuntime} from './services/card-pulls/service';
import {readJson,writeJson,safeId,captures} from './services/card-pulls/store';
import {avatarInput} from './services/card-pulls/model';
import {createBrowserSetup} from './native-browser';
import {version} from '../package.json';
import {JANITOR_EXTRACTION_PROFILE} from './services/card-pulls/extraction-profile';
import {createNativeCredentials} from './native-credentials';
import {bindNativeCredentials,legacyCredentials,removeLegacyCredentials} from './services/secrets.service';
import {isSavedBenchmarkReport} from '../../extension/shared/browser-benchmark';
import {createBrowserBenchmark} from './browser-benchmark';
export {benchmarkWorker} from './browser-benchmark-runner';
export function createSourceService(user:string,sessionId:string,root:string){
 let stopped=false;
 const legacy=legacyCredentials(user);
 const credentials=createNativeCredentials(sessionId,legacy,()=>removeLegacyCredentials(user,legacy));
 bindNativeCredentials(user,credentials);
 const browser=createBrowserSetup(root,sessionId);
 const benchmark=createBrowserBenchmark(root,sessionId,{
  available:async()=>!browser.busy()&&(await browser.status()).browserReady,
  busy:()=>browser.busy()||nativeRuntimeState(user).active>0,
  load:()=>{try{const report=readJson<any>(user,'browser-benchmark.json',undefined);return isSavedBenchmarkReport(report)?report:undefined;}catch{return undefined;}},
  save:report=>writeJson(user,'browser-benchmark.json',report),
 });
 return {credentials,idle:()=>!benchmark.busy()&&!browser.busy()&&!credentials.pending&&nativeRuntimeState(user).active===0,
 async source(path:string,data:any={}){
  if(stopped)throw Error('Native extractor is stopping.');
  if(path==='/browser-benchmark-status')return benchmark.status();
  if(path==='/browser-benchmark-start')return benchmark.start();
  if(path==='/browser-benchmark-cancel')return benchmark.cancel();
  if(path==='/native-health')return {version,...await browser.status(),mode:'native',extractionProfile:JANITOR_EXTRACTION_PROFILE};
  if(path==='/native-browser-setup')return browser.start();
  if(path==='/native-browser-cancel')return browser.cancel();
  if(path==='/heartbeat')return {protocol:1,version,instanceId:sessionId,ready:readyDownloads(user)};
  if(path==='/filters'){writeJson(user,'browser-filters.json',{includeNsfw:data.includeNsfw===true});return {};}
  if(path==='/claim-save'){
   const id=safeId(data.id),capture=readJson<any>(user,'captures/'+id+'.json',null);if(!capture)throw Error('Capture no longer available.');
   assertLoreRecoveryIdle(user,id);if(data.fingerprint&&data.fingerprint!==capture.fingerprint)throw Error('The extraction changed. Reopen its review before saving.');
   if(!readJson(user,'imports/'+id+'.json',null))writeJson(user,'imports/'+id+'.json',{captureId:id,status:'interrupted'});return {};
  }
  if(path==='/receipt'){const id=safeId(data.captureId);if(!['running','done','failed','partial','interrupted'].includes(data.status))throw Error('Invalid save receipt');writeJson(user,'imports/'+id+'.json',data);return {};}
  if(path==='/save-result'){markSaved(user,safeId(data.jobId),data.receipt);return {};}
  if(path==='/avatar'){const value=readJson<any>(user,'captures/'+safeId(data.id)+'.json',null)?.character?.avatarBase64||null;avatarInput(value);return value;}
  if(path==='/pending-captures'){const rows=await captures(user);return rows.filter((row:any)=>row.source!=='janitor'&&['ready','running','interrupted'].includes(row.status)).map(row=>({captureId:row.id}));}
  return nativeSource(user,path,data);
 },async stop(){if(stopped)return;stopped=true;credentials.stop();await benchmark.stop();await browser.stop();await stopNativeRuntime(user);}};
}
