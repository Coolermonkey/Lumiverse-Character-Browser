import type {LoginViewHook} from './login-view';
import {randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {mkdirSync} from 'node:fs';
import {uuid} from './direct-card';
import {followingSignIn} from './following';
import {favoriteRequest,saucepanFavoriteState,chubFavoriteDetails,type CardFavoriteState} from './card-favorite';
import browserRuntime from './vendor/browser';
import {ChubGalleryAccess} from './chub-gallery-access';
import {accountStatus,profileStatus,type AccountSource,type AccountStatus} from './accounts';
import {observeDownloadResponse} from './download-context';
export type DirectSource='saucepan'|'datacat';
type LoginSource=Exclude<AccountSource,'janitor'>;
const origins={saucepan:'https://saucepan.ai',datacat:'https://datacat.run',chub:'https://chub.ai'};
const names={saucepan:'Saucepan',datacat:'Datacat'};
type Dependencies={network?:<T>(action:()=>Promise<T>)=>Promise<T>;get:(key:string)=>Promise<string|null>;put:(key:string,value:string)=>Promise<void>;fetch:(url:string,options:any)=>Promise<Response>;launch?:(directory:string,options:any)=>Promise<any>;verify?:(context:any)=>Promise<void>;accountChanged?:(status:AccountStatus)=>void};
export function allowedSourcePath(source:DirectSource,path:string,method='GET'){
  if(!path.startsWith('/api/')||path.includes('\\'))return false;
  let u:URL;try{u=new URL(path,origins[source]);}catch{return false;}
  if(u.origin!==origins[source])return false;
  const id='[a-f0-9-]{36}';
  return source==='saucepan'?(method==='POST'&&['/api/v1/search','/api/v1/companions/unlocked-portraits-batch'].includes(u.pathname)||method==='GET'&&(u.pathname==='/api/v1/companions/following'||new RegExp('^/api/v2/companions/'+id+'(?:/lorebooks)?$','i').test(u.pathname)||u.pathname==='/api/v1/companion/definition'||new RegExp('^/api/v2/lorebooks/'+id+'(?:/chapters(?:/[0-9]+)?)?$','i').test(u.pathname))):(method==='GET'&&(u.pathname==='/api/characters/recent-public'||u.pathname==='/api/tags/faceted'||new RegExp('^/api/characters/'+id+'(?:/download)?$','i').test(u.pathname)));
}
export function allowVerificationRequest(source:LoginSource,value:string,method:string,navigationPath?:string){
  let u:URL;try{u=new URL(value);}catch{return false;}if(u.protocol!=='https:'||u.username||u.password||u.port)return false;
  const host=new URL(origins[source]).hostname;
  const resources=['challenges.cloudflare.com','fonts.googleapis.com','fonts.gstatic.com','cdnjs.cloudflare.com','cdn.jsdelivr.net'];
  if(u.hostname!==host&&!u.hostname.endsWith('.'+host)&&!resources.includes(u.hostname)&&!(source==='datacat'&&u.hostname==='ella.janitorai.com'))return false;
  if(['GET','HEAD','OPTIONS'].includes(method))return true;
  if(u.hostname==='challenges.cloudflare.com')return true;
  // Chub's password form uses ro.chub.ai. Older clients use the gateway.
  if(source==='chub'&&method==='POST'&&u.pathname==='/authentication/login')
    return u.origin==='https://ro.chub.ai'||u.origin==='https://gateway.chub.ai';
  if(source==='chub'&&u.origin==='https://gateway.chub.ai')return u.pathname.startsWith('/cdn-cgi/challenge-platform/');
  if(u.origin!==origins[source])return false;
  if(u.pathname.startsWith('/cdn-cgi/challenge-platform/'))return true;
  // A completed interstitial can submit a form back to the original page.
  // Permit only a document navigation to the exact read-only access page;
  // this does not authorize fetch/XHR posts, chat APIs, or other destinations.
  if(method==='POST'&&u.pathname===navigationPath&&(source==='saucepan'?navigationPath==='/sign-in':navigationPath==='/login'||source==='datacat'&&/^\/characters\/recent\/[a-f0-9-]{36}$/.test(navigationPath)))return true;
  if(source==='chub')return false;
  if(source==='saucepan')return method==='POST'&&(u.pathname.startsWith('/api/v1/auth/')||u.pathname==='/api/v1/search');
  return method==='POST'&&(u.pathname.startsWith('/api/auth/')||u.pathname==='/api/liberator/identify'||u.pathname==='/api/character-downloads/turnstile/verify');
}
function isGuestSession(auth:any){
  return auth?.kind==='guest'||(!auth?.kind&&!!auth?.device&&!Object.hasOwn(auth,'cookie'));
}
export class SourceAccess{
  private browser:any=null;
  private launching:Promise<any>|null=null;
  private stopped=false;
  private guestPending:Promise<any>|null=null;
  private galleryBrowser:ChubGalleryAccess|null=null;
  private accountEpoch=new Map<LoginSource,number>();
  constructor(private readonly directory:string,private readonly deps:Dependencies){}
  private launchAccountWindow(directory:string,remote?:LoginViewHook){
    if(!this.deps.launch)return browserRuntime.launchJanitorBrowser(directory,remote&&!remote.desktop?'remote-login':'visible');
    return this.deps.launch(directory,{
      headless:!!remote&&!remote.desktop,serviceWorkers:'block',acceptDownloads:false,
      ...(remote&&!remote.desktop?{viewport:{width:440,height:620},deviceScaleFactor:2}:{viewport:{width:1100,height:800}}),
    });
  }
  private key(source:LoginSource){return 'card_pulls_'+source+'_session';}
  private async credentials(source:LoginSource){const value=await this.deps.get(this.key(source));return value?JSON.parse(value):null;}
  invalidateAccount(source:LoginSource){this.accountEpoch.set(source,(this.accountEpoch.get(source)||0)+1);}
  private async save(source:LoginSource,value:any,remote?:LoginViewHook){remote?.assertActive?.();await this.deps.put(this.key(source),JSON.stringify(value));this.invalidateAccount(source);}
  private async currentAccount(source:LoginSource,auth:any,epoch:number){
    const current=await this.credentials(source);
    return !this.stopped&&epoch===(this.accountEpoch.get(source)||0)&&auth?.token===current?.token;
  }
  private async assertAccount(source:LoginSource,auth:any,epoch:number){
    if(!await this.currentAccount(source,auth,epoch))throw Error((source==='chub'?'Chub':names[source])+' account changed. Reopen the content to try again.');
  }
  private report(status:AccountStatus){this.deps.accountChanged?.(status);return status;}
  private async probe(source:LoginSource,auth:any):Promise<AccountStatus>{
    if(!auth?.token)return accountStatus(source,source==='datacat'?'guest':'signed_out');
    const url=source==='chub'?'https://gateway.chub.ai/api/account?tokens=false':source==='saucepan'?origins.saucepan+'/api/v1/users/me':origins.datacat+'/api/auth/verify';
    const headers:Record<string,string>={Accept:'application/json'};
    if(source==='chub'){headers.samwise=auth.token;headers['CH-API-KEY']=auth.token;}
    else if(source==='saucepan')headers.Authorization='Bearer '+auth.token;
    else headers['Content-Type']='application/json';
    try{
      const r=await this.deps.fetch(url,{method:source==='datacat'?'POST':'GET',headers,...(source==='datacat'?{body:JSON.stringify({token:auth.token})}:{}),allowedOrigins:[new URL(url).origin],timeoutMs:10000,maxBytes:1_000_000});
      const guest=source==='datacat'&&isGuestSession(auth);
      const status=profileStatus(source,r.status,await r.json().catch(()=>null),!guest);
      return guest&&status.state==='signed_out'?accountStatus(source,'guest'):status;
    }
    catch{return accountStatus(source,'error');}
  }
  async account(source:LoginSource){
    const auth=await this.credentials(source),epoch=this.accountEpoch.get(source)||0;
    const status=await this.probe(source,auth);
    await this.assertAccount(source,auth,epoch);return this.report(status);
  }
  async linkChub(value:unknown){
    if(typeof value!=='string'||!value.length||value.length>4096||/[^!-~]/.test(value))throw Error('Enter the token from Chub’s Tokens page.');
    const auth={token:value,kind:'account'};
    const status=await this.probe('chub',auth);
    if(status.state!=='signed_in')throw Error(status.state==='expired'?'Chub rejected this token. Copy a current token from Chub and try again.':'Chub could not confirm an account for this token. Check the token and try again.');
    if(this.stopped)throw Error('Lumiverse is shutting down.');
    await this.save('chub',auth);
    return this.report(status);
  }
  async chubJson(url:string){
    if(this.stopped)throw Error('Lumiverse is shutting down.');
    const u=new URL(url);if(u.origin!=='https://api.chub.ai'||u.username||u.password)throw Error('Unsupported Chub request.');
    // Linked lorebooks require the same native-browser transport as galleries.
    // Choose it before making a request, retaining the current account.
    if(u.pathname.startsWith('/api/lorebooks/')){
      if(u.hash)throw Error('Unsupported Chub lorebook request.');
      return this.chubBrowserJson(u.pathname.slice(5)+u.search,'lorebook');
    }
    // Search lives on api.chub.ai; full character reads use Chub's gateway.
    // Select the endpoint up front. A denied gateway request is not retried
    // without credentials or against another host.
    const target=new URL(u.href);
    const followingPath=/^\/api\/(?:account$|timeline\/v1$|follows\/[^/]+$)/.test(target.pathname);
    if(followingPath||/^\/api\/(?:characters|lorebooks)\//.test(target.pathname))target.hostname='gateway.chub.ai';
    const auth=await this.credentials('chub'),epoch=this.accountEpoch.get('chub')||0,headers:Record<string,string>={Accept:'application/json'};
    if(followingPath&&!auth?.token)throw Error(followingSignIn('Chub.ai'));
    if(auth?.token){headers.samwise=auth.token;headers['CH-API-KEY']=auth.token;}
    const r=await this.deps.fetch(target.href,{headers,allowedOrigins:[target.origin],timeoutMs:20000,maxBytes:12*1024*1024});
    await this.assertAccount('chub',auth,epoch);
    if(r.status===401){
      if(auth?.token===(await this.credentials('chub'))?.token){
        this.report(accountStatus('chub',auth?.token?'expired':'signed_out'));
      }
      throw Error(auth?.token?'Log in to Chub.ai again in Character Browser settings.':'Sign in to Chub.ai in Character Browser settings to access this content.');
    }
    if(r.status===403&&u.pathname.startsWith('/api/characters/')){
      throw Object.assign(Error('Chub denied access to this card’s full details (403).'),{status:403});
    }
    if(!r.ok)throw Error('Chub is unavailable ('+r.status+'). Try again shortly.');
    const data=await r.json();await this.assertAccount('chub',auth,epoch);return data;
  }
  async chubGalleryJson(path:string){return this.chubBrowserJson(path,'gallery');}
  private async chubBrowserJson(path:string,kind:'gallery'|'lorebook'){
    if(this.stopped)throw Error('Lumiverse is shutting down.');
    const auth=await this.credentials('chub'),epoch=this.accountEpoch.get('chub')||0;
    const browser=this.galleryBrowser??=new ChubGalleryAccess(this.directory,this.deps);
    try{
      const data=await (kind==='lorebook'?browser.readLorebook(path,auth?.token):browser.read(path,auth?.token));
      await this.assertAccount('chub',auth,epoch);
      return data;
    }catch(error){
      if((error as any)?.status===429)observeDownloadResponse(429);
      if((error as any)?.status===401&&await this.currentAccount('chub',auth,epoch))this.report(accountStatus('chub',auth?.token?'expired':'signed_out'));
      throw error;
    }
  }
  async closeChubGallery(){const browser=this.galleryBrowser;this.galleryBrowser=null;await browser?.close();}
  async login(source:LoginSource,progress:(message:string)=>void,remote?:LoginViewHook){
    if(this.stopped)throw Error('Lumiverse is shutting down.');
    browserRuntime.browserChoice();
    const directory=join(this.directory,'source-access',source+'-camoufox');
    mkdirSync(directory,{recursive:true});
    this.launching=this.launchAccountWindow(directory,remote);
    const context=await this.launching;this.browser=context;this.launching=null;
    const navigationPath=source==='saucepan'?'/sign-in':'/login';
    try{
      if(this.stopped)throw Error('Lumiverse is shutting down.');
      await context.route('**/*',(route:any)=>{const r=route.request();return allowVerificationRequest(source,r.url(),r.method(),r.isNavigationRequest?.()&&r.resourceType?.()==='document'?navigationPath:undefined)?route.continue():route.abort();});
      if(this.deps.verify)await this.deps.verify(context);else if(!this.deps.launch)await browserRuntime.verifyInterception(context);
      if(remote)await remote.attach(context);
      const page=context.pages()[0]||await context.newPage();
      progress('Log in to '+(source==='chub'?'Chub.ai':source==='datacat'?'Datacat':'Saucepan')+(remote&&!remote.desktop?' in the sign-in panel. Complete any human verification there.':' in the window on your Lumiverse PC. Complete any human verification there.'));
      await page.goto(origins[source]+navigationPath,{waitUntil:'domcontentloaded',timeout:45000});
      const deadline=Date.now()+300000;let lastToken='',lastCheck=0;
      while(Date.now()<deadline&&!this.stopped){
        if(!context.pages().length)throw Error('The sign-in window was closed before sign-in finished.');
        const auth=await page.evaluate(({source,origin}:any)=>{
          if(location.origin!==origin)return null;
          const token=localStorage.getItem(source==='chub'?'URQL_TOKEN':source==='saucepan'?'hallucination/auth_token':'liberator_session_token');
          return token?{token,...(source==='datacat'?{device:localStorage.getItem('liberator_device_token')}:{} )}:null;
        },{source,origin:origins[source]}).catch(()=>null);
        if(auth?.token&&(auth.token!==lastToken||Date.now()-lastCheck>=10000)){
          lastToken=auth.token;lastCheck=Date.now();const lastStatus=await this.probe(source,auth);
          if(lastStatus.state==='signed_in'){
            remote?.confirming?.();
            if(this.stopped)throw Error('Lumiverse is shutting down.');
            if(source==='datacat'){const cookies=await context.cookies(origins.datacat+'/api/');auth.cookie=cookies.map((c:any)=>c.name+'='+c.value).join('; ');}
            await this.save(source,{...auth,kind:'account'},remote);return this.report(lastStatus);
          }
        }
        await new Promise(r=>setTimeout(r,1000));
      }
      throw Error('Login was not confirmed. Complete sign-in in the source window and try again.');
    }finally{if(this.browser===context)this.browser=null;await context.close().catch(()=>{});}
  }
  private async guest(rejectedToken?:string){
    if(this.guestPending)return this.guestPending;
    this.guestPending=this.loadGuest(rejectedToken).finally(()=>{this.guestPending=null;});return this.guestPending;
  }
  private async loadGuest(rejectedToken?:string){
    let saved=await this.credentials('datacat');if(saved?.token&&saved.token!==rejectedToken)return saved;
    const device='anon_'+randomBytes(16).toString('hex')+'_'+Date.now().toString(36);
    const r=await this.deps.fetch(origins.datacat+'/api/liberator/identify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({deviceToken:device}),allowedOrigins:[origins.datacat],timeoutMs:20000,maxBytes:1_000_000});
    const data=await r.json().catch(()=>null);if(!r.ok||!data?.success||typeof data.sessionToken!=='string')throw Error('Datacat could not start its guest browsing session. Try again shortly.');
    const current=await this.credentials('datacat');
    if(current?.token&&current.token!==saved?.token)return current;
    saved={token:data.sessionToken,device,kind:'guest'};await this.save('datacat',saved);return saved;
  }
  async chubFavorite(value:unknown,desired?:unknown):Promise<CardFavoriteState>{
    const {id,liked}=favoriteRequest('chub',value,desired);
    if(this.stopped)throw Error('Character Browser is shutting down.');
    const auth=await this.credentials('chub'),epoch=this.accountEpoch.get('chub')||0;
    if(!auth?.token){
      const message='Sign in to Chub.ai using its account status on Browse to like this card.';
      if(liked!==undefined)throw Error(message);
      return {available:false,liked:null,count:null,message};
    }
    const assertCurrent=async()=>{
      if(this.stopped)throw Error('Character Browser is shutting down.');
      await this.assertAccount('chub',auth,epoch);
      if(this.stopped)throw Error('Character Browser is shutting down.');
    };
    // These fixed operations are separate from browsing/gallery permissions.
    // No redirects, automatic retries, anonymous fallback or client URLs.
    const request=async(path:string,method:'GET'|'POST'|'DELETE'='GET')=>{
      await assertCurrent();
      let response:Response;
      try{
        response=await this.deps.fetch('https://gateway.chub.ai'+path,{
          method,redirect:'error',headers:{Accept:'application/json',samwise:auth.token,'CH-API-KEY':auth.token,'Cache-Control':'no-cache',...(method==='POST'?{'Content-Type':'application/json'}:{})},
          ...(method==='POST'?{body:'{}'}:{}),allowedOrigins:['https://gateway.chub.ai'],timeoutMs:10000,maxBytes:12*1024*1024,
        });
      }catch{throw Error('Chub could not confirm this action. Check the like status before trying again.');}
      await assertCurrent();
      if(response.status===401){this.report(accountStatus('chub','expired'));throw Error('Sign in to Chub.ai again using its account status on Browse.');}
      if(response.status===403)throw Error('Chub did not allow this action (403). Check that your Chub account can access this card.');
      if(response.status===429)throw Error('Chub is limiting requests. Wait before trying again.');
      if(!response.ok)throw Error('Chub could not confirm this action ('+response.status+'). Check the like status before trying again.');
      return response;
    };
    const read=async(projectId?:number)=>{
      const response=await request('/api/characters/'+id+'?full=true');
      const result=chubFavoriteDetails(await response.json().catch(()=>null),id,projectId);
      await assertCurrent();return result;
    };
    const before=await read();
    if(liked===undefined||before.state.liked===liked)return before.state;
    const response=await request('/api/favorites/'+before.projectId,liked?'POST':'DELETE');
    const result=await response.json().catch(()=>null);
    if(result?.success===false||result?.error||(Array.isArray(result?.errors)?result.errors.length:result?.errors))throw Error('Chub did not accept the like change. Check its status before trying again.');
    const after=await read(before.projectId);
    if(after.state.liked!==liked)throw Error('Chub has not confirmed the like change. Check its status again.');
    return after.state;
  }
  async saucepanFavorite(value:unknown,desired?:unknown):Promise<CardFavoriteState>{
    const {id,liked}=favoriteRequest('saucepan',value,desired);
    if(this.stopped)throw Error('Character Browser is shutting down.');
    const auth=await this.credentials('saucepan'),epoch=this.accountEpoch.get('saucepan')||0;
    if(!auth?.token){
      const message='Sign in to Saucepan using its account status on Browse to like this card.';
      if(liked!==undefined)throw Error(message);
      return {available:false,liked:null,count:null,message};
    }
    // Keep these writes separate from the read-only browsing allowlist. The
    // endpoint, source, token and request body cannot be supplied by the frontend.
    const request=async(path:string,method='GET',body?:object)=>{
      if(this.stopped)throw Error('Character Browser is shutting down.');
      await this.assertAccount('saucepan',auth,epoch);
      const response=await this.deps.fetch(origins.saucepan+path,{
        method,headers:{Accept:'application/json',Authorization:'Bearer '+auth.token,...(body?{'Content-Type':'application/json'}:{})},
        ...(body?{body:JSON.stringify(body)}:{}),allowedOrigins:[origins.saucepan],timeoutMs:10000,maxBytes:4*1024*1024,
      });
      await this.assertAccount('saucepan',auth,epoch);
      if(response.status===401){
        this.report(accountStatus('saucepan','expired'));
        throw Error('Sign in to Saucepan again using its account status on Browse.');
      }
      if(response.status===403)throw Error('Saucepan did not allow this action. Check that your Saucepan account is verified and can access this card.');
      if(response.status===429)throw Error('Saucepan is limiting requests. Wait before trying again.');
      if(!response.ok)throw Error('Saucepan could not confirm this action ('+response.status+'). Check the like status before trying again.');
      return response;
    };
    if(liked!==undefined){
      const response=await request('/api/v1/companions/favorite',liked?'POST':'DELETE',{companion_id:id});
      const result=await response.json().catch(()=>null);
      if(result?.success===false||result?.error)throw Error('Saucepan did not accept the like change. Check its status before trying again.');
    }
    const response=await request('/api/v2/companions/'+id);
    const state=saucepanFavoriteState(await response.json().catch(()=>null),id);
    await this.assertAccount('saucepan',auth,epoch);
    if(liked!==undefined&&state.liked!==liked)throw Error('Saucepan has not confirmed the like change. Check its status again.');
    return state;
  }
  async json(source:DirectSource,path:string,method:'GET'|'POST'='GET',body?:any,retried=false):Promise<any>{
    if(this.stopped)throw Error('Lumiverse is shutting down.');
    if(!allowedSourcePath(source,path,method))throw Error('Unsupported source request.');
    const auth=source==='datacat'?await this.guest():await this.credentials(source),epoch=this.accountEpoch.get(source)||0,headers:Record<string,string>={Accept:'application/json'};
    if(source==='saucepan'&&new URL(path,origins.saucepan).pathname==='/api/v1/companions/following'&&!auth?.token)throw Error(followingSignIn('Saucepan'));
    if(source==='saucepan'&&auth?.token)headers.Authorization='Bearer '+auth.token;
    if(source==='datacat'){headers['X-Session-Token']=auth.token;if(auth.device)headers['X-Device-Token']=auth.device;if(auth.cookie)headers.Cookie=auth.cookie;}
    if(body)headers['Content-Type']='application/json';
    const r=await this.deps.fetch(origins[source]+path,{method,headers,body:body?JSON.stringify(body):undefined,allowedOrigins:[origins[source]],timeoutMs:25000,maxBytes:16*1024*1024});
    const data=await r.json().catch(()=>null);
    await this.assertAccount(source,auth,epoch);
    if(source==='datacat'&&(data?.error==='CHARACTER_DOWNLOAD_TURNSTILE_REQUIRED'||String(data?.error||'').startsWith('TURNSTILE_')))throw Error('Datacat requires human verification. Open this card’s Info popup, choose Verify downloads, then retry Extract.');
    const guestSession=source==='datacat'&&isGuestSession(auth);
    if(source==='datacat'&&r.status===401&&!retried&&guestSession){
      await this.guest(auth.token);
      return this.json(source,path,method,body,true);
    }
    if(r.status===401&&source==='saucepan'&&!auth?.token&&path==='/api/v1/companions/unlocked-portraits-batch')throw Error('Sign in to Saucepan in Character Browser settings to view additional portraits.');
    if(r.status===401){
      const hadAccount=!!auth?.token&&!guestSession;
      if(auth?.token===(await this.credentials(source))?.token){
        this.report(accountStatus(source,hadAccount?'expired':source==='datacat'?'guest':'signed_out'));
      }
      throw Error(hadAccount?'Log in to '+names[source]+' again in Character Browser settings.':'Sign in to '+names[source]+' in Character Browser settings to access this content.');
    }
    if(r.status===403&&source==='saucepan'&&path==='/api/v1/search'&&!auth?.token)throw Error('This Saucepan view could not be loaded as a guest. Log in to Saucepan in Character Browser settings, then retry browsing.');
    if(r.status===403)throw Error(names[source]+' has restricted access to this card. Nothing was saved.');
    if(r.status===429)throw Error(names[source]+' is limiting requests. Wait a little before trying again.');
    if(!r.ok||!data)throw Error(names[source]+' returned an unavailable or unreadable response ('+r.status+').');return data;
  }
  async connect(source:DirectSource,reference:unknown,progress:(message:string)=>void,remote?:LoginViewHook){
    if(this.stopped)throw Error('Lumiverse is shutting down.');
    browserRuntime.browserChoice();
    const id=source==='datacat'?uuid(reference):null;
    const auth=source==='datacat'?await this.guest():await this.credentials(source);
    const navigationPath=source==='saucepan'?'/sign-in':'/characters/recent/'+id;
    const directory=join(this.directory,'source-access',source+'-camoufox');mkdirSync(directory,{recursive:true});
    this.launching=this.launchAccountWindow(directory,remote);
    const context=await this.launching;this.browser=context;this.launching=null;
    try{
      if(this.stopped)throw Error('Lumiverse is shutting down.');
      await context.route('**/*',(route:any)=>{
        const request=route.request(),document=request.isNavigationRequest?.()&&request.resourceType?.()==='document';
        return allowVerificationRequest(source,request.url(),request.method(),document?navigationPath:undefined)?route.continue():route.abort();
      });
      // Camoufox's verified native guard covers page and worker sockets.
      if(this.deps.verify)await this.deps.verify(context);
      else if(!this.deps.launch)await browserRuntime.verifyInterception(context);
      if(source==='datacat')await context.addInitScript(({token,device}:any)=>{if(location.origin==='https://datacat.run'){if(!localStorage.getItem('liberator_session_token'))localStorage.setItem('liberator_session_token',token);if(device&&!localStorage.getItem('liberator_device_token'))localStorage.setItem('liberator_device_token',device);}},auth);
      if(remote)await remote.attach(context);
      const page=context.pages()[0]||await context.newPage();
      let verified=false,verificationError='';
      page.on?.('console',(message:any)=>{
        const text=message.text();
        if(!text.includes('[CharacterDownload] Turnstile widget error'))return;
        verificationError='Datacat’s human-verification widget could not complete. Close this window and retry Verify downloads; no card has been imported.';
        progress(verificationError);
      });
      if(source==='datacat')context.on('response',async(response:any)=>{
        try{const u=new URL(response.url());if(u.origin!==origins.datacat)return;
          if(u.pathname==='/api/character-downloads/turnstile/verify'){const data=await response.json();if(response.ok()&&data?.success&&data.verified!==false)verified=true;else{const code=typeof data?.error==='string'&&/^[A-Z_0-9]{1,80}$/.test(data.error)?' ('+data.error+')':'';verificationError='Datacat did not accept the human verification'+code+'. Retry the check in its window, or close it and try again.';progress(verificationError);}}
          if(u.pathname==='/api/characters/'+id+'/download'&&response.ok())verified=true;
        }catch{}
      });
      progress(remote?'Complete sign-in or human verification in the sign-in panel.':source==='saucepan'?'Sign in to Saucepan in the window on your Lumiverse PC.':'On your Lumiverse PC, use Datacat’s Download JSON or PNG button for this card and complete its human verification. Then return here and retry Extract.');
      await page.goto(origins[source]+navigationPath,{waitUntil:'domcontentloaded',timeout:45000});
      const deadline=Date.now()+300000;
      while(Date.now()<deadline&&!this.stopped){
        if(!context.pages().length)throw Error(verificationError||'The source window was closed. Use the access button to try again.');
        if(source==='saucepan'){
          const token=await page.evaluate(()=>location.origin==='https://saucepan.ai'?localStorage.getItem('hallucination/auth_token'):null).catch(()=>null);
          if(token){const r=await this.deps.fetch(origins.saucepan+'/api/v1/users/me',{headers:{Authorization:'Bearer '+token},allowedOrigins:[origins.saucepan],timeoutMs:10000,maxBytes:1_000_000});if(r.ok){await this.save(source,{token},remote);return {signedIn:true};}}
        }else if(verified){
          const session=await page.evaluate(()=>({token:localStorage.getItem('liberator_session_token'),device:localStorage.getItem('liberator_device_token')}));
          if(!session.token)throw Error('Datacat verification finished without a session. Please try again.');
          // Verification cookies can be scoped to /api. Asking for the site
          // root drops those cookies before the subsequent download request.
          const cookies=await context.cookies(origins.datacat+'/api/characters/'+id+'/download');const cookie=cookies.map((c:any)=>c.name+'='+c.value).join('; ');
          await this.save(source,{...session,cookie,kind:session.token===auth.token?(auth.kind??(Object.hasOwn(auth,'cookie')?'account':'guest')):'account'},remote);return {signedIn:true};
        }
        await new Promise(r=>setTimeout(r,1000));
      }
      throw Error(verificationError||'Source sign-in or verification was not completed. Nothing was imported.');
    }finally{if(this.browser===context)this.browser=null;await context.close().catch(()=>{});}
  }
  async close(){this.stopped=true;await this.closeChubGallery();const context=this.browser||await this.launching?.catch(()=>null);if(context)await context.close().catch(()=>{});this.browser=null;}
}
