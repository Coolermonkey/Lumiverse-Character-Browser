import {spawn} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,renameSync,existsSync} from 'node:fs';
import {join,resolve,relative,dirname,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {BrowserProgress} from './native-browser';

// A separate process makes cancellation interrupt synchronous zip extraction.
// Only a verified, complete version is published into the shared browser cache.
export async function installBrowserProcess(root:string,build:string,signal:AbortSignal,progress:(value:BrowserProgress)=>void){
 signal.throwIfAborted();
 const base=resolve(root,'browser-installs');mkdirSync(base,{recursive:true});
 const stage=mkdtempSync(join(base,'setup-'));const temp=join(stage,'tmp');mkdirSync(temp);
 try{
  let versionPath='',failure='';
  await new Promise<void>((done,reject)=>{
   const child=spawn(process.execPath,[fileURLToPath(new URL('./native-browser-worker.mjs',import.meta.url)),build],{
    windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,LOCALAPPDATA:join(stage,'cache'),XDG_CACHE_HOME:join(stage,'cache'),HOME:join(stage,'home'),TMPDIR:temp,TEMP:temp,TMP:temp},
   });
   let buffered='',expired=false;
   const abort=()=>{child.kill('SIGKILL');};
   const timer=setTimeout(()=>{expired=true;abort();},15*60*1000);
   signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
   child.stdout.on('data',chunk=>{
    buffered+=String(chunk);
    let end:number;while((end=buffered.indexOf('\n'))>=0){
     const line=buffered.slice(0,end);buffered=buffered.slice(end+1);
     if(!line.startsWith('CARD_PULLS_SETUP '))continue;
     try{const value=JSON.parse(line.slice(17));
      if(value.complete)versionPath=value.complete;
      else if(value.error)failure=value.error;
      else if(['preparing','downloading','installing'].includes(value.phase))progress(value);
     }catch{}
    }
    if(buffered.length>8192)buffered='';
   });
   child.stderr.on('data',()=>{});
   child.once('error',error=>{clearTimeout(timer);signal.removeEventListener('abort',abort);reject(error);});
   child.once('close',code=>{clearTimeout(timer);signal.removeEventListener('abort',abort);
    if(signal.aborted)reject(signal.reason);
    else if(expired)reject(Error('Browser installation timed out. Please retry.'));
    else if(code!==0||!versionPath)reject(Error(failure||'Browser installation failed. Please retry.'));
    else done();
   });
  });
  signal.throwIfAborted();
  const {INSTALL_DIR}=await import('camoufox/dist/paths.js');
  const source=resolve(stage,versionPath),rel=relative(stage,source);
  if(!rel||rel.startsWith('..')||isAbsolute(rel)||!existsSync(join(source,'version.json')))throw Error('Invalid browser installation result.');
  const segments=rel.split(/[\\/]/),index=segments.lastIndexOf('browsers');
  if(index<0||segments.length!==index+3)throw Error('Invalid browser version directory.');
  const target=resolve(INSTALL_DIR,...segments.slice(index));
  const targetRel=relative(resolve(INSTALL_DIR),target);
  if(targetRel.startsWith('..')||isAbsolute(targetRel))throw Error('Invalid browser destination.');
  mkdirSync(dirname(target),{recursive:true});
  if(existsSync(target))rmSync(target,{recursive:true,force:true});
  renameSync(source,target);
 }finally{
  const rel=relative(base,stage);
  if(rel&&!rel.startsWith('..')&&!isAbsolute(rel))rmSync(stage,{recursive:true,force:true,maxRetries:5,retryDelay:100});
 }
}
