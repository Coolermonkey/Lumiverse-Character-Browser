import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {env} from '../../env';
import {safeFetch} from '../../utils/safe-fetch';
import {createDownloadSafety,retryAfterTime,type DownloadSource} from './download-safety';
const directory=join(env.dataDir,'card-pulls-safety'),file=join(directory,'state.json');
let instance:ReturnType<typeof createDownloadSafety>|undefined;
export function downloadSafety(){return instance??=createDownloadSafety(()=>existsSync(file)?JSON.parse(readFileSync(file,'utf8')):null,state=>{mkdirSync(directory,{recursive:true});const tmp=file+'.'+randomUUID()+'.tmp';writeFileSync(tmp,JSON.stringify(state));renameSync(tmp,file);});}
import {context,issueError,assertDownload,observeDownloadResponse} from './download-context';
export {assertDownload} from './download-context';
export const downloadFetch:typeof safeFetch=(...args)=>fetchDownload(args,false);
// Optional image denial must not invalidate an already authorized definition.
// Keep the same safe transport, cancellation, retries and rate-limit handling.
export const downloadOptionalMediaFetch:typeof safeFetch=(...args)=>fetchDownload(args,true);
async function fetchDownload(args:Parameters<typeof safeFetch>,optionalMedia:boolean):Promise<Response>{
  const ctx=context.getStore();if(!ctx)return safeFetch(...args);
  const method=String(args[1]?.method||'GET').toUpperCase();
  for(let attempt=0;;attempt++){
    assertDownload();
    let response:Response;
    try{response=await safeFetch(...args);}catch(error){
      if(method!=='GET'||attempt>=2||!(/timeout|timed out|fetch failed|connection|network|socket/i.test(String((error as Error).message))))throw error;
      downloadSafety().retry(ctx.source,attempt+1);await new Promise(resolve=>setTimeout(resolve,attempt===0?2000:5000));continue;
    }
    if(!optionalMedia||![401,403].includes(response.status)||retryAfterTime(response.headers.get('retry-after')))observeDownloadResponse(response.status,Object.fromEntries(response.headers));
    if(response.status===429)throw issueError(ctx.issue!);
    if(response.status>=500&&retryAfterTime(response.headers.get('retry-after'))){ctx.issue={status:response.status,retryAfter:response.headers.get('retry-after')};throw Object.assign(Error('The source requested a waiting period. Downloads are paused.'),{status:response.status});}
    if(method==='GET'&&response.status>=500&&attempt<2){await response.body?.cancel();downloadSafety().retry(ctx.source,attempt+1,response.status);await new Promise(resolve=>setTimeout(resolve,attempt===0?2000:5000));continue;}
    return response;
  }
};
export async function runDownload<T>(source:DownloadSource,canceled:()=>boolean,run:()=>Promise<T>){
  return context.run({source,canceled,active:true,pending:[]},async()=>{
    try{const result=await run();await Promise.all(context.getStore()!.pending);assertDownload();downloadSafety().success(source);return result;}
    catch(error){const ctx=context.getStore()!;await Promise.all(ctx.pending);if(canceled())downloadSafety().canceled(source);else if(ctx.issue || !['DOWNLOAD_INTERRUPTED','JANITOR_PRIVATE_DEFINITION'].includes((error as any)?.code))downloadSafety().failure(source,error,ctx.issue);throw error;}
    finally{context.getStore()!.active=false;}
  });
}
