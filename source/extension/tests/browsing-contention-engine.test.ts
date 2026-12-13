import {test,expect} from 'bun:test';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ChubGalleryAccess} from '../shared/chub-gallery-access';
import {CatalogSession} from '../shared/catalog-session';
import {NativeExtractor} from '../shared/basic-engine';
import {runReadWork,currentReadWork} from '../shared/read-work';
const directory=mkdtempSync(join(tmpdir(),'pulls-page-audit-'));
const turn=()=>new Promise(resolve=>setTimeout(resolve,0));

test('two read tabs keep the preview and resume the scan on whichever tab returns first',async()=>{
  const session=new CatalogSession<any>();
  const scanReady=Promise.withResolvers<void>(),done=Promise.withResolvers<void>();
  const occupied=new Set<string>();let peak=0,attempts=0;
  const enter=(scan:boolean,read:(slot:string)=>Promise<void>)=>runReadWork({priority:scan?'browse':'interactive',yieldable:scan},
    ()=>session.read(async slot=>{
      expect(occupied.has(slot)).toBe(false);occupied.add(slot);peak=Math.max(peak,occupied.size);
      try{await read(slot);}finally{occupied.delete(slot);}
    },async()=>{throw Error('Unexpected extraction');},scan?'browse':null));
  const task=enter(true,async()=>{
    attempts++;scanReady.resolve();
    await Promise.race([done.promise,new Promise((_,reject)=>{
      const s=currentReadWork().signal!;s.addEventListener('abort',()=>reject(s.reason),{once:true});
    })]);
  });
  await scanReady.promise;
  for(let i=0;i<20;i++){
    const fg=[0,1].map(()=>({running:Promise.withResolvers<void>(),gate:Promise.withResolvers<void>()}));
    const start=(index:number)=>enter(false,async()=>{fg[index].running.resolve();await fg[index].gate.promise;});
    const a=start(0);await fg[0].running.promise;expect(attempts).toBe(i+1);
    const b=start(1);await fg[1].running.promise;expect(occupied.size).toBe(2);
    fg[i%2].gate.resolve();await turn();expect(attempts).toBe(i+2);expect(occupied.size).toBe(2);
    fg[1-i%2].gate.resolve();await Promise.all([a,b]);await turn();
  }
  done.resolve();await task;expect(peak).toBe(2);expect(occupied.size).toBe(0);
});
test('after a closed Chub page the next gallery and lorebook share a new session',async()=>{
  let launches=0,closed=false;
  const access=new ChubGalleryAccess(directory,{launch:async()=>{
    launches++;closed=false;
    const page={isClosed:()=>closed,url:()=> 'https://chub.ai/',goto:async()=>({ok:()=>true}),
      evaluate:async()=>{if(closed)throw Error('Target page, context or browser has been closed');return {status:200,data:{nodes:[]}};}};
    return {route:async()=>{},newPage:async()=>page,close:async()=>{closed=true;}};
  }});
  try{
    const gallery=()=>access.read('gallery/project/12?limit=48&count=false');
    await gallery();closed=true;
    await expect(gallery()).rejects.toThrow('closed');
    await Promise.all([access.readLorebook('lorebooks/23?full=true'),gallery()]);
    expect(launches).toBe(2);
  }finally{await access.close();}
});
test('unrelated browse traffic never restarts the idle preview tab clock',async()=>{
  const timers=new Map<any,{at:number,cb:()=>void}>();let now=0;
  const realSet=globalThis.setTimeout,realClear=globalThis.clearTimeout;
  globalThis.setTimeout=((cb:any,ms:number,...rest:any[])=>{
    if(ms!==30000&&ms!==60000)return realSet(cb,ms,...rest);
    const id={unref(){}};timers.set(id,{at:now+ms,cb});return id;
  }) as any;
  globalThis.clearTimeout=((id:any)=>{if(!timers.delete(id))realClear(id);}) as any;
  function advance(time:number){now=time;for(const [id,t] of timers)if(t.at<=now){timers.delete(id);t.cb();}}
  const pages:any[]=[];
  const ctx={pages:()=>pages.filter(p=>!p.closed),newPage:async()=>{
    const page={closed:false,context:()=>ctx,isClosed:()=>page.closed,close:async()=>{page.closed=true;},goto:async()=>({status:()=>200})};
    pages.push(page);return page;
  }};
  class BrowserManager{async withBrowser(fn:any){return fn(ctx);}async dispose(){}}
  const engine=new NativeExtractor(directory,{capture:{BrowserManager}} as any) as any;
  const read=(lane:string)=>engine.readPage('https://janitorai.com/',()=>{},async(page:any)=>page,false,false,lane);
  try{
    await read('browse');const spare=await read('info');
    expect(ctx.pages()).toHaveLength(2);
    advance(20000);const main=await read('browse');expect(main).not.toBe(spare);
    advance(29999);expect(spare.isClosed()).toBe(false);
    advance(30000);await engine.pageRetirement;
    expect(spare.isClosed()).toBe(true);expect(main.isClosed()).toBe(false);
    const next=await read('info');advance(50000);expect(await read('info')).toBe(next);
    advance(60000);await engine.pageRetirement;expect(next.isClosed()).toBe(false);
    advance(80000);await engine.pageRetirement;expect(next.isClosed()).toBe(true);
  }finally{globalThis.setTimeout=realSet;globalThis.clearTimeout=realClear;await engine.closeBrowse();}
});
