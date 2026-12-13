import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createDatacatVerification} from '../src/datacat-verification';
import {setup} from './frontend-fixture';
import {createDownloadSafety} from '../shared/download-safety';
const wait=()=>new Promise(r=>setTimeout(r,20));
const id='11111111-2222-4333-8444-555555555555';
function modalContext(doc:Document){
  return {ui:{showModal:()=>{
    const root=doc.createElement('div');root.className='test-modal';doc.body.append(root);let done=()=>{},closed=false;
    return {root,onDismiss:(fn:()=>void)=>{done=fn;},dismiss:()=>{if(closed)return;closed=true;root.remove();done();}};
  }}} as any;
}
for(const scenario of ['complete','close','busy'] as const)test('verification prompt '+scenario+' keeps verification explicit and retries at most once',async()=>{
  const w=new Window(),oldDoc=globalThis.document,oldWindow=globalThis.window;(globalThis as any).document=w.document;
  const events:string[]=[];(globalThis as any).window={open:()=>{events.push('open');return null;}};
  let verified=false,retries=0,closed=0;const requests:string[]=[];
  const popup=createDatacatVerification(modalContext(document),{
    request:async action=>{requests.push(action);if(action==='settings')return{configured:true,linked:true,official:true};if(action==='verification')return{id,flow:'verification',url:'https://datacat.run/client-verify?code=public',interval:1000,expires:Date.now()+60000};if(action==='poll')return verified?{verified:true,verificationExpiresAt:new Date(Date.now()+600000).toISOString()}:{pending:true,interval:1000};return{};},
    refresh:async()=>{},retry:async()=>{retries++;if(scenario==='busy'&&retries===1)throw Error('Another extraction is running.');},closed:()=>closed++
  });
  try{
    await wait();expect(requests).toEqual(['settings']);expect(events).toEqual([]);expect(retries).toBe(0);
    const verify=[...document.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent==='Verify downloads')!;verify.click();await wait();
    expect(events).toEqual(['open']);expect(document.querySelector('.datacat-open')!.getAttribute('href')).toContain('datacat.run/client-verify');
    if(scenario==='close')popup.dismiss();
    verified=true;document.dispatchEvent(new w.Event('visibilitychange'));await wait();
    if(scenario==='close'){expect(retries).toBe(0);return;}
    expect(retries).toBe(1);
    if(scenario==='busy'){
      expect(document.querySelector('.test-modal')!.textContent).toContain('Another extraction');
      [...document.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent==='Retry extraction')!.click();await wait();expect(retries).toBe(2);
      expect(requests.filter(x=>x==='verification')).toHaveLength(1);
    }
    expect(document.querySelector('.test-modal')).toBeNull();expect(closed).toBe(1);
    document.dispatchEvent(new w.Event('visibilitychange'));await wait();expect(retries).toBe(scenario==='busy'?2:1);
  }finally{popup.dismiss();(globalThis as any).document=oldDoc;(globalThis as any).window=oldWindow;await w.happyDOM.close();}
});

for(const [showDatacat,gated] of [[true,true],[true,false],[false,true]])test('failed Extract '+(!showDatacat?'leaves verification closed when Datacat is hidden':gated?'offers verification and resumes the exact card':'does not turn ordinary errors into verification'),async()=>{
  const w=new Window(),oldDoc=globalThis.document,oldWindow=globalThis.window,oldFetch=globalThis.fetch;(globalThis as any).document=w.document;(globalThis as any).window={open:()=>null};
  const ctx=modalContext(document),root=document.createElement('div');document.body.append(root);const starts:any[]=[],commands:string[]=[];
  const safety=createDownloadSafety(()=>null,()=>{});safety.configure(false);let revision=0;const waiting:any[]=[];
  ctx.ui.registerDrawerTab=()=>({root,onActivate:()=>()=>{},destroy:()=>root.remove()});ctx.dom={addStyle:()=>()=>{}};
  globalThis.fetch=(async(_url:any,init:any)=>{
    const {command,args}=JSON.parse(init.body);commands.push(command);let data:any={};
    if(command==='state')data={downloads:{datacat:{id:'failed',source:'datacat',name:'Fixture',key:'datacat/'+id}},filters:{excludedTags:[],includeNsfw:false}};
    if(command==='safety')data=safety.view();
    if(command==='enqueue-download'){waiting.push({...args,key:args.source+'/'+args.target.toLowerCase()});data={queue:{revision:++revision,waiting}};}
    if(command==='accounts')data={accounts:[],datacatClient:{configured:true,linked:true,official:true}};
    if(command==='job')data=args.id==='failed'?{operation:'datacat-inspect',status:'failed',error:gated?'Security check required':'Creator disabled downloads',...(gated?{verificationRequired:true,retryPath:id}:{})}:{operation:'datacat-inspect',status:'running'};
    if(command==='start'){starts.push(args);waiting.splice(0);data={id:'retry',queue:{revision:++revision,waiting}};}
    if(command==='datacat-client')data=args.action==='settings'?{configured:true,linked:true,official:true}:args.action==='verification'?{id,flow:'verification',url:'https://datacat.run/client-verify?code=public',interval:1000,expires:Date.now()+60000}:{verified:true};
    return Response.json({data});
  }) as any;
  const cleanup=setup(ctx,showDatacat);
  try{
    await wait();await wait();expect(starts).toHaveLength(0);
    if(!showDatacat)expect(commands).not.toContain('datacat-client');
    if(!showDatacat||!gated){expect(document.querySelector('.test-modal')).toBeNull();return;}
    expect(document.querySelector('.test-modal')!.textContent).toContain('security check');
    [...document.querySelectorAll<HTMLButtonElement>('.test-modal button')].find(b=>b.textContent==='Verify downloads')!.click();await wait();
    document.dispatchEvent(new w.Event('visibilitychange'));await wait();await wait();
    expect(starts).toHaveLength(1);expect(starts[0]).toMatchObject({operation:'datacat-inspect',path:id});expect(commands).not.toContain('import');
  }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;(globalThis as any).window=oldWindow;await w.happyDOM.close();}
});

