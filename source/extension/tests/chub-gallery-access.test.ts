import {test,expect} from 'bun:test';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ChubGalleryAccess,allowedChubGalleryRequest} from '../shared/chub-gallery-access';
import {SourceAccess} from '../shared/source-access';
import {createChubGalleries} from '../shared/chub-gallery-badges';
import {runReadWork,canceledRead} from '../shared/read-work';

const path='gallery/project/12?limit=48&count=false';
function fixture(options:{result?:any;evaluate?:any;verify?:any;navigationStatus?:number;launchWait?:Promise<void>}={}){
 const events:string[]=[],args:any[]=[];let launches=0,closed=0,route:any;
 const page={url:()=> 'https://chub.ai/',goto:async()=>{events.push('navigate');return {ok:()=>options.navigationStatus===undefined||options.navigationStatus===200};},evaluate:async(fn:any,arg:any)=>{args.push(arg);return options.evaluate?options.evaluate(fn,arg):options.result??{status:200,data:{nodes:[]}};}};
 const context={route:async(_:any,handler:any)=>{route=handler;},newPage:async()=>page,close:async()=>{closed++;events.push('close');}};
 const directory=mkdtempSync(join(tmpdir(),'chub-gallery-'));
 const deps={launch:async(dir:string,o:any)=>{launches++;expect(dir).toBe(join(directory,'source-access','chub-gallery-camoufox'));expect(o).toEqual({headless:true,serviceWorkers:'block',acceptDownloads:false});await options.launchWait;return context;},verify:async()=>{events.push('verify');await options.verify?.();}};
 return {directory,deps,events,args,get launches(){return launches;},get closed(){return closed;},get route(){return route;}};
}

test('gallery browser checks its guard before navigation and shares startup across reads',async()=>{
 const f=fixture(),access=new ChubGalleryAccess(f.directory,f.deps);
 try{
  await Promise.all([access.read(path,'first'),access.read(path,'second')]);
  expect(f.launches).toBe(1);expect(f.events).toEqual(['verify','navigate']);
  expect(f.args).toEqual([{url:'https://gateway.chub.ai/api/'+path,token:'first'},{url:'https://gateway.chub.ai/api/'+path,token:'second'}]);
 }finally{await access.close();}
 expect(f.closed).toBe(1);await expect(access.read(path)).rejects.toThrow('shutting down');
});

test('gallery requests cannot redirect credentials or trigger mutations',async()=>{
 for(const method of ['POST','PUT','PATCH','DELETE'])expect(allowedChubGalleryRequest('https://gateway.chub.ai/api/account',method)).toBe(false);
 for(const url of ['http://chub.ai/','https://chub.ai.evil.test/','https://127.0.0.1/','https://chub.ai:444/','https://user@chub.ai/','https://api.chub.ai/'])expect(allowedChubGalleryRequest(url,'GET')).toBe(false);
 expect(allowedChubGalleryRequest('https://gateway.chub.ai/api/'+path,'OPTIONS')).toBe(true);
 const f=fixture(),access=new ChubGalleryAccess(f.directory,f.deps);
 try{for(const url of ['https://evil.test/',path+'&url=https://evil.test',path.replace('/12','/0'),path.replace('/12','/../account'),path.replace('/12','/-1')])await expect(access.read(url,'secret')).rejects.toThrow('Unsupported');expect(f.launches).toBe(0);}finally{await access.close();}
});

test('failed guard and blocked navigation close their browser without a gallery fetch',async()=>{
 for(const options of [{verify:async()=>{throw Error('Guard failed');}},{navigationStatus:403}]){
  const f=fixture(options),access=new ChubGalleryAccess(f.directory,f.deps);
  try{await expect(access.read(path)).rejects.toThrow();expect(f.closed).toBe(1);expect(f.args).toHaveLength(0);if(options.verify)expect(f.events).toEqual(['verify','close']);}finally{await access.close();}
 }
});

test('shutdown during launch closes the browser before it can contact Chub',async()=>{
 let ready!:()=>void;const f=fixture({launchWait:new Promise<void>(r=>ready=r)}),access=new ChubGalleryAccess(f.directory,f.deps);
 const read=access.read(path);await Promise.resolve();await Promise.resolve();
 const closing=access.close();ready();await expect(read).rejects.toThrow('shutting down');await closing;
 expect(f.closed).toBe(1);expect(f.events).not.toContain('navigate');
});

test('canceling one gallery during shared browser startup releases its wait without closing another reader',async()=>{
 const launched=Promise.withResolvers<void>(),f=fixture({launchWait:launched.promise}),access=new ChubGalleryAccess(f.directory,f.deps),controller=new AbortController();
 try{
  const abandoned=runReadWork({priority:'interactive',signal:controller.signal},()=>access.read(path)).catch(e=>e.code);
  const remaining=access.read(path);await Promise.resolve();await Promise.resolve();controller.abort(canceledRead());
  expect(await abandoned).toBe('READ_CANCELED');expect(f.closed).toBe(0);
  launched.resolve();await remaining;expect(f.launches).toBe(1);expect(f.args).toHaveLength(1);
 }finally{launched.resolve();await access.close();}
});

test('gallery cancellation aborts its browser-side fetch while a separate read can finish',async()=>{
 const previous=globalThis.fetch,controller=new AbortController();
 const pending:{signal:AbortSignal;resolve:(response:Response)=>void}[]=[];
 globalThis.fetch=((_url:any,options:any)=>new Promise((resolve,reject)=>{
  pending.push({signal:options.signal,resolve});options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true});
 })) as any;
 const f=fixture({evaluate:(fn:any,arg:any)=>fn(arg)}),access=new ChubGalleryAccess(f.directory,f.deps);
 try{
  const abandoned=runReadWork({priority:'interactive',signal:controller.signal},()=>access.read(path)).catch(e=>e.code);
  const remaining=access.read(path);
  for(let i=0;i<100&&pending.length<2;i++)await new Promise(r=>setTimeout(r,2));expect(pending).toHaveLength(2);
  controller.abort(canceledRead());expect(await abandoned).toBe('READ_CANCELED');
  expect(pending.filter(row=>row.signal.aborted)).toHaveLength(1);
  pending.find(row=>!row.signal.aborted)!.resolve(Response.json({nodes:[]}));expect(await remaining).toEqual({nodes:[]});expect(f.closed).toBe(0);
 }finally{for(const row of pending)row.resolve(Response.json({nodes:[]}));globalThis.fetch=previous;await access.close();}
});

test('browser fetch confines authentication, forbids redirects, and bounds response size',async()=>{
 const original=globalThis.fetch;let response=Response.json({nodes:[{id:1}]}),calls=0;
 globalThis.fetch=(async(url:any,o:any)=>{calls++;expect(url).toBe('https://gateway.chub.ai/api/'+path);expect(o.credentials).toBe('omit');expect(o.redirect).toBe('error');expect(o.method).toBe('GET');expect(o.headers).toEqual({Accept:'application/json',samwise:'fixture','CH-API-KEY':'fixture'});expect(o.signal).toBeInstanceOf(AbortSignal);return response;}) as any;
 const f=fixture({evaluate:(fn:any,arg:any)=>fn(arg)}),access=new ChubGalleryAccess(f.directory,f.deps);
 try{
  expect(await access.read(path,'fixture')).toEqual({nodes:[{id:1}]});
  response=new Response('x'.repeat(12*1024*1024+1),{headers:{'Content-Type':'application/json'}});await expect(access.read(path,'fixture')).rejects.toThrow('too large');
  response=new Response('Blocked',{status:403});await expect(access.read(path,'fixture')).rejects.toThrow('(403)');
  response=new Response('Unauthorized',{status:401});await expect(access.read(path,'fixture')).rejects.toMatchObject({status:401});
  response=new Response('<html>Challenge</html>');await expect(access.read(path,'fixture')).rejects.toThrow('could not be read');expect(calls).toBe(5);
 }finally{globalThis.fetch=original;await access.close();}
});

test('gallery access uses the current account and drops responses after an account switch',async()=>{
 let token='first';const f=fixture({evaluate:async()=>{token='second';return {status:200,data:{nodes:[]}};}});
 const access=new SourceAccess(f.directory,{...f.deps,get:async()=>JSON.stringify({token}),put:async()=>{},fetch:async()=>{throw Error('No direct HTTP gallery reads');}});
 try{await expect(access.chubGalleryJson(path)).rejects.toThrow('account changed');expect(f.args[0].token).toBe('first');}finally{await access.close();}
});

test('expired gallery credentials report account state without anonymous retries',async()=>{
 const f=fixture({result:{status:401}}),states:any[]=[];
 const access=new SourceAccess(f.directory,{...f.deps,get:async()=>JSON.stringify({token:'fixture'}),put:async()=>{},fetch:async()=>{throw Error('Unexpected direct fetch');},accountChanged:s=>states.push(s)});
 try{await expect(access.chubGalleryJson(path)).rejects.toThrow('Sign in');expect(states[0].state).toBe('expired');expect(f.args).toHaveLength(1);}finally{await access.close();}
});

test('clearing an account gallery cache cannot restore an old pending result',async()=>{
 let finish!: (data:any)=>void,calls=0;
 const galleries=createChubGalleries(async()=>{calls++;return calls===1?new Promise(r=>finish=r):{nodes:[]};});
 const old=galleries.gallery(12,null,true);galleries.clear();
 expect(await galleries.gallery(12,null,true)).toEqual([]);
 finish({nodes:[{primary_image_path:'https://cdn.chub.ai/old.png'}]});await old;
 expect(await galleries.gallery(12,null,true)).toEqual([]);expect(calls).toBe(2);
});

test('linked lorebooks use authenticated browser reads without a direct HTTP attempt',async()=>{
 const f=fixture({result:{status:200,data:{node:{id:7}}}}),access=new SourceAccess(f.directory,{...f.deps,get:async()=>JSON.stringify({token:'fixture'}),put:async()=>{throw Error('No credentials written');},fetch:async()=>{throw Error('No direct HTTP lorebook attempt');}});
 try{
  expect(await access.chubJson('https://api.chub.ai/api/lorebooks/author/book?full=true')).toEqual({node:{id:7}});
  await access.chubJson('https://api.chub.ai/api/lorebooks/7?full=true');
  expect(f.args).toEqual([{url:'https://gateway.chub.ai/api/lorebooks/author/book?full=true',token:'fixture'},{url:'https://gateway.chub.ai/api/lorebooks/7?full=true',token:'fixture'}]);expect(f.launches).toBe(1);
 }finally{await access.close();}
});
test('lorebook browser path validation rejects extra parameters, traversal and unrelated endpoints before startup',async()=>{
 const f=fixture(),access=new ChubGalleryAccess(f.directory,f.deps);
 try{for(const path of ['lorebooks/a/..?full=true','lorebooks/../a?full=true','lorebooks/a/b?full=true&other=x','lorebooks/0?full=true','lorebooks/9007199254740992?full=true','lorebooks/a/b?full=false','lorebooks/a/%2f?full=true','characters/a/b?full=true','https://evil.test'])await expect(access.readLorebook(path,'secret')).rejects.toThrow('Unsupported');expect(f.launches).toBe(0);}finally{await access.close();}
});
test('lorebook 401 and 403 remain failures with no anonymous or alternate-host retry',async()=>{
 for(const status of [401,403]){
  const f=fixture({result:{status}}),states:any[]=[],access=new SourceAccess(f.directory,{...f.deps,get:async()=>JSON.stringify({token:'fixture'}),put:async()=>{},accountChanged:s=>states.push(s),fetch:async()=>{throw Error('No direct retry');}});
  try{await expect(access.chubJson('https://api.chub.ai/api/lorebooks/a/b?full=true')).rejects.toMatchObject({status});expect(f.args).toHaveLength(1);expect(f.args[0].token).toBe('fixture');expect(states.map(s=>s.state)).toEqual(status===401?['expired']:[]);}finally{await access.close();}
 }
});
test('lorebook responses are rejected after account switch; browser lifecycle remains shared with galleries',async()=>{
 let token='first';const f=fixture({evaluate:async()=>{token='second';return {status:200,data:{node:{id:7}}};}});
 const access=new SourceAccess(f.directory,{...f.deps,get:async()=>JSON.stringify({token}),put:async()=>{},fetch:async()=>{throw Error('No direct reads');}});
 try{await expect(access.chubJson('https://api.chub.ai/api/lorebooks/a/b?full=true')).rejects.toThrow('account changed');await access.chubGalleryJson(path);expect(f.launches).toBe(1);expect(f.args.map(a=>a.token)).toEqual(['first','second']);}finally{await access.close();}expect(f.closed).toBe(1);
});
