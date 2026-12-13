import {randomUUID} from 'node:crypto';
import {currentReadWork, assertReadActive, waitForRead} from './read-work';
import {processingPolicy} from './processing-policy';
import {join} from 'node:path';
import {mkdirSync} from 'node:fs';
import browserRuntime from './vendor/browser';

const origin='https://gateway.chub.ai';
type Dependencies={network?:<T>(action:()=>Promise<T>)=>Promise<T>;launch?:(directory:string,options:any)=>Promise<any>;verify?:(context:any)=>Promise<void>};

// This browser serves gallery and linked lorebook reads. Never copy the login profile or put
// credentials in page storage. Each fetch gets the current user's token.
export function allowedChubGalleryRequest(value:string,method:string){
  if(!['GET','HEAD','OPTIONS'].includes(method))return false;
  let u:URL;try{u=new URL(value);}catch{return false;}
  if(u.protocol!=='https:'||u.username||u.password||u.port)return false;
  return u.origin==='https://chub.ai'||u.origin===origin;
}

export class ChubGalleryAccess{
  private opening:Promise<{context:any;page:any}>|null=null;
  private stopped=false;
  private closing:Promise<void>=Promise.resolve();
  private active=0;
  private idle:ReturnType<typeof setTimeout>|null=null;
  constructor(private directory:string,private deps:Dependencies={}){}
  private async start(){
    await this.closing;
    if(this.stopped)throw Error('Character Browser is shutting down.');
    browserRuntime.browserChoice();
    const directory=join(this.directory,'source-access','chub-gallery-camoufox');
    mkdirSync(directory,{recursive:true});
    const context=await (this.deps.launch?this.deps.launch(directory,{headless:true,serviceWorkers:'block',acceptDownloads:false}):browserRuntime.launchJanitorBrowser(directory,'headless'));
    try{
      if(this.stopped)throw Error('Character Browser is shutting down.');
      if(this.deps.verify)await this.deps.verify(context);
      else if(!this.deps.launch)await browserRuntime.verifyInterception(context);
      await context.route('**/*',(route:any)=>{const r=route.request();return allowedChubGalleryRequest(r.url(),r.method())?route.continue():route.abort();});
      const page=await context.newPage();
      const response=await page.goto('https://chub.ai/',{waitUntil:'domcontentloaded',timeout:30000});
      if(!response?.ok()||new URL(page.url()).origin!=='https://chub.ai')throw Error('Chub blocked the content browser. Open Chub.ai to check access, then retry.');
      if(this.stopped)throw Error('Character Browser is shutting down.');
      return {context,page};
    }catch(error){await context.close().catch(()=>{});throw error;}
  }
  async read(path:string,token?:string){
    if(this.stopped)throw Error('Character Browser is shutting down.');
    if(!/^gallery\/project\/[1-9][0-9]*\?limit=48&count=false$/.test(path))throw Error('Unsupported Chub gallery request.');
    return this.scheduledContent(path,token,'gallery');
  }
  async readLorebook(path:string,token?:string){
    const match=/^lorebooks\/([\w.-]{1,150}\/[\w.-]{1,250}|[1-9][0-9]{0,15})\?full=true$/.exec(path);
    if(!match||match[1].split('/').some(part=>part==='.'||part==='..')||(!match[1].includes('/')&&!Number.isSafeInteger(Number(match[1]))))throw Error('Unsupported Chub lorebook request.');
    return this.scheduledContent(path,token,'lorebook');
  }
  private scheduledContent(path:string,token:string|undefined,kind:'gallery'|'lorebook'){
    return this.deps.network?this.deps.network(()=>this.readContent(path,token,kind)):this.readContent(path,token,kind);
  }
  private async readContent(path:string,token:string|undefined,kind:'gallery'|'lorebook'){
    assertReadActive();
    if(this.stopped)throw Error('Character Browser is shutting down.');
    if(this.idle){clearTimeout(this.idle);this.idle=null;}
    this.active++;
    let session:typeof this.opening=null;
    try{
      if(!this.opening){
        const task=this.start();this.opening=task;
        // A dead page must not poison the next gallery or lorebook read.
        // A late close from a retired session cannot retire its replacement.
        const retire=()=>{if(this.opening===task)void this.release();};
        void task.then(({context,page})=>{
          if(this.opening!==task)return;
          page.once?.('crash',retire);page.once?.('close',retire);context.once?.('close',retire);
        },()=>{if(this.opening===task)this.opening=null;});
      }
      session=this.opening;
      const {page}=await waitForRead(session,currentReadWork().signal);
      if(page.isClosed?.()){
        if(this.opening===session)void this.release();
        throw Error('The Chub browser page closed. Retry to reopen it.');
      }
      if(this.stopped)throw Error('Character Browser is shutting down.');
      assertReadActive();
      const signal=currentReadWork().signal,requestId=signal?randomUUID():undefined;
      let abortTask:Promise<any>|undefined;
      const abort=()=>{abortTask=page.evaluate((id:string)=>{
        const host=globalThis as any,requests:Map<string,AbortController|null>=host.__cardPullsReads??=new Map();
        const controller=requests.get(id);if(controller)controller.abort();else requests.set(id,null);
      },requestId).catch(()=>{});};
      signal?.addEventListener('abort',abort,{once:true});
      let result:any;
      try{signal?.throwIfAborted();result=await page.evaluate(async({url,token,requestId}:any)=>{
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
        const host=globalThis as any,requests:Map<string,AbortController|null>=host.__cardPullsReads??=new Map();
        if(requestId){if(requests.has(requestId)&&requests.get(requestId)===null)controller.abort();requests.set(requestId,controller);}
        try{
          const headers:Record<string,string>={Accept:'application/json'};
          if(token){headers.samwise=token;headers['CH-API-KEY']=token;}
          const r=await fetch(url,{method:'GET',headers,credentials:'omit',redirect:'error',signal:controller.signal});
          if(!r.ok){await r.body?.cancel();return {status:r.status};}
          if(!(r.headers.get('content-type')||'').includes('application/json')){await r.body?.cancel();return {error:'unreadable'};}
          const reader=r.body?.getReader();if(!reader)return {error:'unreadable'};
          const decoder=new TextDecoder();let text='',bytes=0;
          while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>12*1024*1024){await reader.cancel();return {error:'large'};}text+=decoder.decode(value,{stream:true});}
          text+=decoder.decode();
          return {status:r.status,data:JSON.parse(text)};
        }catch{return {error:'unavailable'};}finally{clearTimeout(timer);if(requestId)requests.delete(requestId);}
      },{url:origin+'/api/'+path,token,requestId});}
      finally{signal?.removeEventListener('abort',abort);if(abortTask){await abortTask;await page.evaluate((id:string)=>(globalThis as any).__cardPullsReads?.delete(id),requestId).catch(()=>{});}}
      assertReadActive();
      if(this.stopped)throw Error('Character Browser is shutting down.');
      if(result.status===401)throw Object.assign(Error((token?'Sign in to Chub.ai again':'Sign in to Chub.ai')+' in Character Browser settings to view this '+kind+'.'),{status:401});
      if(result.status===403)throw Object.assign(Error('Chub denied access to this '+kind+' (403). Check that it opens on Chub.ai, then retry.'),{status:403});
      if(result.status===429)throw Object.assign(Error('Chub is limiting '+kind+' requests. Wait a little before retrying.'),{status:429});
      if(result.error==='large')throw Error('Chub returned a '+kind+' response that is too large.');
      if(!result.data)throw Error('Chub’s '+kind+' could not be read'+(result.status?' ('+result.status+')':'')+'. Try again shortly.');
      return result.data;
    }catch(error){
      // Some browser exits reject evaluate before a close event is delivered.
      if(session&&this.opening===session&&/Target (?:page, context or browser has been closed|closed)|page crashed|browser has been closed/i.test(String((error as Error)?.message)))void this.release();
      throw error;
    }finally{
      this.active--;
      if(!this.active&&!this.stopped&&this.opening){
        this.idle=setTimeout(()=>{this.idle=null;void this.release();},processingPolicy.browserIdleMs);
        this.idle.unref?.();
      }
    }
  }
  private release(){const task=this.opening;this.opening=null;return this.closing=this.closing.then(async()=>{const session=await task?.catch(()=>null);await session?.context.close().catch(()=>{});});}
  async close(){this.stopped=true;if(this.idle)clearTimeout(this.idle);this.idle=null;await this.release();}
}
