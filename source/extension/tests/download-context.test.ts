import {test,expect} from 'bun:test';
import {context,assertDownload,downloadResponseObserver,observeDownloadResponse,type Context} from '../shared/download-context';
test('browser restrictions affect only their active download context and retain Retry-After',async()=>{
 const ctx:Context={source:'janitor',active:true,canceled:()=>false,pending:[]};
 let observe!:(response:any)=>void;
 context.run(ctx,()=>{observe=downloadResponseObserver();});
 const response=(status:number,type='fetch',host='janitorai.com')=>({status:()=>status,url:()=>`https://${host}/resource`,request:()=>({resourceType:()=>type}),allHeaders:async()=>({'retry-after':'120'})});
 observe(response(403));observe(response(429,'fetch','unrelated.example'));expect(ctx.issue).toBeUndefined();
 observe(response(429));await Promise.all(ctx.pending);expect(ctx.issue).toEqual({status:429,retryAfter:'120'});
 expect(()=>context.run(ctx,assertDownload)).toThrow('limiting');expect(()=>assertDownload()).not.toThrow();
 ctx.active=false;ctx.issue=undefined;observe(response(429));expect(ctx.issue).toBeUndefined();
});
test('document access denials stop a download, and canceled downloads cannot save',()=>{
 const ctx:Context={source:'janitor',active:true,canceled:()=>false,pending:[]};
 context.run(ctx,()=>{observeDownloadResponse(403);expect(()=>assertDownload()).toThrow('restricted');});
 context.run({...ctx,issue:undefined,canceled:()=>true},()=>expect(()=>assertDownload()).toThrow('canceled'));
});
