import {mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {wireError} from '../../extension/src/native-wire';
import {createNativeProtocol} from './native-protocol';
import {acquireNativeLock} from './native-lock';
import {nativeStorage} from './native-storage';
type Context={sessionId:string;userId:string;signal:AbortSignal};
// The owned benchmark child shares release code, not user profiles or sessions.
if(import.meta.main&&process.argv[2]==='--card-pulls-benchmark'){
 const directory=resolve(process.argv[3]||'');
 if(!process.argv[3]||process.env.CARD_PULLS_RUNTIME_ROOT!==directory)throw Error('Invalid benchmark workspace.');
 globalThis.fetch=async()=>{throw Error('Source requests are disabled during the local benchmark.');};
 const module=await import(new URL('./native-service.js',import.meta.url).href);
 await module.benchmarkWorker(directory);
}
export default function start(context:Context){
 let service:any,protocol:ReturnType<typeof createNativeProtocol>|undefined,initializing:Promise<any>|undefined,closing:Promise<void>|undefined,stopped=false,release:(()=>void)|undefined;
 const root=resolve(process.cwd(),'..','native-runtime');
 const diagnostic=(event:string)=>{try{mkdirSync(join(root,'logs'),{recursive:true});writeFileSync(join(root,'logs',context.sessionId+'.json'),JSON.stringify({event,sessionId:context.sessionId,at:Date.now()}));}catch{}};
 async function initialize(payload:any){
  if(stopped||context.signal.aborted)throw Error('Native extractor is stopping.');
  const {account,dataRoot,mode}=nativeStorage(root,context.userId,payload);
  release=acquireNativeLock(root,account,context.sessionId);
  mkdirSync(dataRoot,{recursive:true});
  process.env.CARD_PULLS_DATA_DIR=dataRoot;
  process.env.CARD_PULLS_RUNTIME_ROOT=root;
  process.env.LOCALAPPDATA=join(root,'runtime-cache');
  process.env.XDG_CACHE_HOME=join(root,'runtime-cache');
  // macOS resolves its browser cache from HOME rather than XDG_CACHE_HOME.
  if(process.platform==='darwin'){process.env.HOME=join(root,'runtime-home');mkdirSync(process.env.HOME,{recursive:true});}
  process.env.CARD_PULLS_GUARD_PATH=join(process.cwd(),'dist','native-assets','retrieval-guard');
  // Load only after setting durable paths; the host's HOME/LOCALAPPDATA are temporary.
  const serviceEntry=new URL('./native-service.js',import.meta.url).href;
  const module=await import(serviceEntry);
  if(stopped||context.signal.aborted)throw Error('Native extractor is stopping.');
  service=module.createSourceService(account,context.sessionId,root);
  protocol=createNativeProtocol(service.source,service.idle);
  return {storageMode:mode,credentialMigration:service.credentials.migration()};
 }
 function stop(){return closing??=(async()=>{stopped=true;protocol?.stop();diagnostic('stopping');try{await initializing?.catch(()=>{});await service?.stop();diagnostic('stopped');}finally{release?.();}})();}
 context.signal.addEventListener('abort',()=>{void stop().catch(()=>diagnostic('stop-failed'));},{once:true});
 return {async call(payload:any){
  try{
   context.signal.throwIfAborted();
   if(payload?.type==='initialize'){if(protocol)throw Error('The native extractor is already initialized.');initializing??=initialize(payload);return {data:await initializing};}
   if(!protocol)throw Error('Initialize the native extractor first.');
   if(payload?.type==='credentials-initialize'){service.credentials.activate(payload);initializing=undefined;diagnostic('ready');return {data:{ready:true}};}
   if(!service.credentials.ready)throw Error('Initialize credential storage first.');
   const result=payload?.type==='credential-ack'?(service.credentials.acknowledge(payload),{data:{}}):await protocol.call(payload);
   const writes=service.credentials.writes();
   return writes.length?{...result,credentialWrites:writes}:result;
  }catch(error){return {error:wireError(error)};}
 },stop};
}
