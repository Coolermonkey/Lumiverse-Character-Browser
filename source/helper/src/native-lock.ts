import {mkdirSync,readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
export function acquireNativeLock(root:string,account:string,sessionId:string){
 const dir=join(root,'locks');mkdirSync(dir,{recursive:true});const path=join(dir,account+'.json');
 const owns=()=>{try{return JSON.parse(readFileSync(path,'utf8')).sessionId===sessionId;}catch{return false;}};
 const claim=()=>writeFileSync(path,JSON.stringify({pid:process.pid,sessionId}),{flag:'wx',mode:0o600});
 try{claim();}catch(error:any){
  if(error.code!=='EEXIST')throw error;
  let prior:any;try{prior=JSON.parse(readFileSync(path,'utf8'));}catch{throw Error('Native profile lock is unreadable. Restore or inspect it before starting.');}
  if(!Number.isInteger(prior.pid)||prior.pid<=0)throw Error('Invalid native profile lock.');
  let alive=true;try{process.kill(prior.pid,0);}catch(e:any){if(e.code==='ESRCH')alive=false;}
  if(alive)throw Object.assign(Error('This account already has a native extractor running. Wait for it to stop.'),{code:'NATIVE_PROFILE_BUSY'});
  // Recheck ownership before removing a stale record.
  if(readFileSync(path,'utf8')!==JSON.stringify(prior))throw Error('Native profile lock changed. Retry.');
  unlinkSync(path);claim();
 }
 return ()=>{if(owns())unlinkSync(path);};
}
