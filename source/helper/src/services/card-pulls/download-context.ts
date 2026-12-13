import {AsyncLocalStorage} from 'node:async_hooks';
import type {DownloadSource} from './download-safety';
export type Context={source:DownloadSource;canceled:()=>boolean;issue?:{status:number;retryAfter?:string|null};active:boolean;pending:Promise<unknown>[]};
export const context=new AsyncLocalStorage<Context>();
export function issueError(issue:NonNullable<Context['issue']>){return Object.assign(Error(issue.status===429?'The source is limiting requests. Downloads are paused.':'The source restricted this request. Check access before continuing downloads.'),{status:issue.status});}
export function assertDownload(){const ctx=context.getStore();if(ctx?.canceled())throw Error('Download canceled.');if(ctx?.issue)throw issueError(ctx.issue);}
export function observeDownloadResponse(status:number,headers?:Record<string,string>){
  const ctx=context.getStore();if(ctx&&[401,403,429].includes(status)&&(!ctx.issue||status===429))ctx.issue={status,retryAfter:headers?.['retry-after']};
}
// Browser response headers can be asynchronous. Capture the extraction context
// when attaching the listener, so another tab cannot lose its cooldown signal.
export function downloadResponseObserver(){const ctx=context.getStore();return (response:any)=>{
  if(!ctx?.active)return;
  const status=response.status();if(![401,403,429].includes(status))return;
  let host='';try{host=new URL(response.url()).hostname;}catch{return;}
  if(host!=='janitorai.com'&&!host.endsWith('.janitorai.com'))return;
  // Optional images/lore can legitimately be private. Only a main-document
  // denial or a rate limit blocks the entire extraction.
  if(status!==429&&response.request?.().resourceType?.()!=='document')return;
  if(!ctx.issue||status===429)ctx.issue={status};
  const pending=Promise.resolve(response.allHeaders?.()??response.headers?.()??{}).then(headers=>{const issue=ctx.issue;if(issue&&issue.status===status)issue.retryAfter=headers['retry-after'];}).catch(()=>{});ctx.pending.push(pending);
};}
