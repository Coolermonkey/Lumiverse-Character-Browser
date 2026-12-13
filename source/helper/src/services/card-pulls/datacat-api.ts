// Independent Character Browser implementation of Datacat's published Client API v1.
// Contract: https://datacat.run/client-api-v1.openapi.json
import {randomUUID} from 'node:crypto';
import {accountStatus} from './accounts';
import {uuid} from './direct-card';
import {datacatBlocked} from './datacat';
import {publicFlow,type DatacatFlow} from './datacat-flow';
export const datacatClientKey='card_pulls_datacat_api_v1';
const origin='https://datacat.run';
type State={clientId:string;installationId:string;token?:string;tokenExpiresAt?:number;accountState?:string;lease?:string;leaseExpiresAt?:number;pending?:DatacatFlow;completed?:{id:string;expires:number;result:any};retryAt?:number};
type IO={get(key:string):Promise<string|null>;put(key:string,value:string):Promise<void>;fetch(url:string,options:any):Promise<Response>;optionalMediaFetch?(url:string,options:any):Promise<Response>};
function failure(message:string,code:string,status=0,retryAfterMs=0){return Object.assign(Error(message),{code,status,retryable:status===429||status>=500||code==='DATACAT_NETWORK',retryAfterMs});}
function expiry(value:unknown){const n=Date.parse(String(value||''));return Number.isFinite(n)?n:0;}
function delay(header:string|null,now:number){if(!header)return 0;const n=Number(header);return Number.isFinite(n)&&n>=0?n*1000:Math.max(0,expiry(header)-now);}
function sourceQuery(sourceKind?:string){return sourceKind?'?'+new URLSearchParams({sourceKind}):'';}
export class DatacatClient {
  private tail:Promise<unknown>=Promise.resolve();
  private sources=new Map<string,string>();
  constructor(private io:IO,private now=Date.now){}
  // Serialize per-user state changes, so disconnect cannot race a token exchange.
  private run<T>(work:()=>Promise<T>):Promise<T>{const task=this.tail.then(work);this.tail=task.catch(()=>{});return task;}
  private async load():Promise<State|null>{const raw=await this.io.get(datacatClientKey);if(!raw)return null;const s=JSON.parse(raw);if(!s||typeof s.clientId!=='string'||typeof s.installationId!=='string')throw Error('Datacat settings are invalid.');return s;}
  private save(s:State){return this.io.put(datacatClientKey,JSON.stringify(s));}
  private async required(){const s=await this.load();if(!s)throw failure('Add the client ID approved for Character Browser in Datacat settings.','DATACAT_NOT_CONFIGURED');return s;}
  private token(s:State){return s.token&&(!s.tokenExpiresAt||s.tokenExpiresAt>this.now())?s.token:undefined;}
  private view(s:State|null){return {configured:!!s,linked:!!s&&!!this.token(s),hosted:!!s,independent:true,accountState:s?.accountState||'unlinked',verificationExpiresAt:s?.lease&&(s.leaseExpiresAt||0)>this.now()?new Date(s.leaseExpiresAt!).toISOString():null,...(s?.pending&&s.pending.expires>this.now()?{pending:publicFlow(s.pending)}:{})};}
  settings(){return this.run(async()=>this.view(await this.load()));}
  private async request(s:State,path:string,body?:object,method=body?'POST':'GET',optionalMedia=false){
    if(!/^\/(?:capabilities|characters(?:\/[a-f0-9-]{36}(?:\/(?:card|avatar))?)?|fresh|tags|account(?:\/status)?|account-links(?:\/[a-f0-9-]{36}\/token)?|verifications(?:\/[a-f0-9-]{36}(?:\/token)?)?)(?:\?[^#\\\s]*)?$/i.test(path))throw Error('Unsupported Datacat API request.');
    if(s.retryAt&&s.retryAt>this.now())throw failure('Datacat requested a waiting period. Try again shortly.','DATACAT_RATE_LIMIT',429,s.retryAt-this.now());
    const headers:Record<string,string>={Accept:/\/avatar(?:\?|$)/.test(path)?'image/*':'application/json','X-Datacat-Client-Id':s.clientId,'X-Datacat-Installation-Id':s.installationId,'X-Datacat-Client':'Character Browser/independent-1'};
    const token=this.token(s);if(token)headers.Authorization='Bearer '+token;
    const transfer=/\/(card|avatar)(?:\?|$)/.test(path);
    if(transfer&&s.lease&&(s.leaseExpiresAt||0)>this.now())headers['X-Datacat-Verification-Lease']=s.lease;
    if(body)headers['Content-Type']='application/json';
    let response:Response;
    try{response=await (optionalMedia&&this.io.optionalMediaFetch?this.io.optionalMediaFetch.bind(this.io):this.io.fetch.bind(this.io))(origin+'/api/client/v1'+path,{method,headers,body:body?JSON.stringify(body):undefined,allowedOrigins:[origin],timeoutMs:25000,maxBytes:transfer?20*1024*1024:4*1024*1024});}
    catch(error){if((error as any)?.code||(error as any)?.status||(error as any)?.retryable)throw error;throw failure('Datacat connection interrupted. Try again shortly.','DATACAT_NETWORK');}
    if(response.status===429||response.status>=500){
      const wait=delay(response.headers.get('Retry-After'),this.now())||(response.status===429?3000:0);
      if(wait){s.retryAt=this.now()+wait;const saved=await this.load();if(saved?.clientId===s.clientId&&saved.installationId===s.installationId)await this.save(s);}
      await response.body?.cancel();throw failure('Datacat is temporarily unavailable or limiting requests. Try again shortly.','DATACAT_RATE_LIMIT',response.status,wait);
    }
    return response;
  }
  private async json(response:Response):Promise<any>{
    const data=await response.json().catch(()=>null);
    if(response.ok&&data&&typeof data==='object'&&!Array.isArray(data)&&data.success!==false)return data;
    const code=typeof data?.error==='string'?data.error:'';
    if(response.status===409&&['LINK_PENDING','VERIFICATION_PENDING'].includes(code))return {pending:true};
    if(data?.verificationRequired===true||data?.securityCheckRequired===true||code==='CLIENT_VERIFICATION_REQUIRED')throw failure('Datacat requires a security check before this card can be extracted.','DATACAT_VERIFICATION_REQUIRED',response.status);
    if(response.status===401)throw failure('Datacat access expired. Link your account again.','DATACAT_AUTH_REQUIRED',401);
    if(response.status===403)throw failure('Datacat has not approved this client or the required permission (403).','DATACAT_SCOPE_REQUIRED',403);
    throw failure('Datacat declined the request (HTTP '+response.status+').','DATACAT_REQUEST_FAILED',response.status);
  }
  private account(data:any){if(data.accountState==='logged_in'&&data.account)return accountStatus('datacat','signed_in',data.account.username||data.account.displayName);return accountStatus('datacat',['linked_anonymous','unlinked'].includes(data.accountState)?'guest':'expired');}
  status(){return this.run(async()=>{
    const s=await this.load();if(!s)return accountStatus('datacat','guest');if(s.token&&!this.token(s))return accountStatus('datacat','expired');
    const response=await this.request(s,'/account/status');if(response.status===401){s.tokenExpiresAt=this.now()-1;await this.save(s);return accountStatus('datacat','expired');}return this.account(await this.json(response));
  });}
  read(path:string){return this.run(async()=>{if(!/^\/(characters(?:\/[a-f0-9-]{36})?|tags|fresh|capabilities)(?:\?|$)/i.test(path))throw Error('Unsupported Datacat discovery request.');return this.json(await this.request(await this.required(),path));});}
  remember(c:any){if(typeof c?.id!=='string'||typeof c.sourceKind!=='string')return;const previous=this.sources.get(c.id);this.sources.set(c.id,previous!==undefined&&previous!==c.sourceKind?'':c.sourceKind);while(this.sources.size>2000)this.sources.delete(this.sources.keys().next().value!);}
  private source(id:string){const source=this.sources.get(id);if(source==='')throw Error('Datacat returned this ID for multiple sources. Select the card on the original site.');return source;}
  profile(idValue:string){const id=uuid(idValue);return this.read('/characters/'+id+sourceQuery(this.source(id)));}
  action(action:unknown,input:any={}){return this.run(async()=>{
    if(action==='settings')return this.view(await this.load());
    if(action==='configure'){
      const clientId=typeof input.clientId==='string'?input.clientId.trim():'';
      if(!/^[a-z0-9._-]{1,160}$/i.test(clientId)||clientId.toLowerCase()==='datacat_lumiverse')throw Error('Enter the client ID Datacat approved for Character Browser.');
      const previous=await this.load();if(previous?.clientId===clientId)return this.view(previous);
      if(previous&&(this.token(previous)||previous.pending&&previous.pending.expires>this.now()))throw Error('Disconnect the account and cancel any pending request before changing the client ID.');
      const s:State={clientId,installationId:randomUUID()};
      // Capabilities is public: only a scoped route can validate app approval.
      const result=await this.json(await this.request(s,'/characters?limit=1'));
      if(!Array.isArray(result.characters))throw Error('Datacat did not confirm catalogue access.');
      await this.save(s);this.sources.clear();return this.view(s);
    }
    const s=await this.required();
    if(action==='disconnect'){
      if(this.token(s)){const r=await this.request(s,'/account',undefined,'DELETE');if(!r.ok&&r.status!==401)await this.json(r);}
      const cleared={clientId:s.clientId,installationId:s.installationId};await this.save(cleared);this.sources.clear();return {...this.view(cleared),account:accountStatus('datacat','guest')};
    }
    if(action==='cancel'){if(s.pending&&s.pending.id!==input.id)throw Error('This Datacat request was replaced.');delete s.pending;delete s.completed;await this.save(s);return {cancelled:true};}
    if(action==='account'||action==='guest'||action==='verification'){
      if(s.pending&&s.pending.expires>this.now())return publicFlow(s.pending);
      const verification=action==='verification';
      const data=await this.json(await this.request(s,verification?'/verifications':'/account-links',{installationId:s.installationId,clientName:'Character Browser',clientVersion:'independent-1',...(verification?{action:'character_transfer'}:{})}));
      let url:URL;try{url=new URL(verification?data.verificationUriComplete:data.authorizationUriComplete);}catch{throw Error('Datacat returned an invalid approval address.');}
      if(url.origin!==origin||url.username||url.password||url.pathname!==(verification?'/client-verify':'/client-link'))throw Error('Datacat returned an invalid approval address.');
      if(!verification){for(const key of ['login','anonymous','switch'])url.searchParams.delete(key);url.searchParams.set(action==='guest'?'anonymous':'login','1');if(s.token)url.searchParams.set('switch','1');}
      if(typeof data.deviceCode!=='string'||!data.deviceCode)throw Error('Datacat did not issue a device code.');
      const seconds=Number(data.interval??3),duration=Number(data.expiresIn??600);
      if(!Number.isFinite(seconds)||seconds<1||seconds>600||!Number.isFinite(duration)||duration<=0||duration>3600)throw Error('Datacat returned invalid authorization timing.');
      s.pending={id:uuid(verification?data.verificationId:data.linkId),flow:action,url:url.href,device:data.deviceCode,interval:seconds*1000,expires:this.now()+duration*1000,next:this.now()+seconds*1000};
      delete s.completed;await this.save(s);return publicFlow(s.pending);
    }
    if(action!=='poll')throw Error('Unsupported Datacat action.');
    if(s.completed?.id===input.id&&s.completed.expires>this.now())return s.completed.result;
    const flow=s.pending;if(!flow||flow.id!==input.id||flow.expires<=this.now())throw Error('This Datacat request expired or was replaced. Start again.');
    const wait=Math.max(flow.next,s.retryAt||0)-this.now();if(wait>0)return {pending:true,interval:wait};
    flow.next=this.now()+flow.interval;await this.save(s);
    try{
      const account=flow.flow!=='verification';
      const data=await this.json(await this.request(s,(account?'/account-links/':'/verifications/')+flow.id+'/token',{deviceCode:flow.device,installationId:s.installationId}));
      if(data.pending)return {pending:true,interval:flow.interval};
      let result:any;
      if(account){
        if(typeof data.accessToken!=='string'||!data.accessToken||!['logged_in','linked_anonymous'].includes(data.accountState)||flow.flow==='account'&&data.accountState!=='logged_in'||data.accountState==='logged_in'&&!data.account)throw Error('Datacat did not confirm the requested signed-in account.');
        if(data.expiresAt!==undefined&&expiry(data.expiresAt)<=this.now())throw Error('Datacat returned an expired account token.');
        s.token=data.accessToken;s.tokenExpiresAt=expiry(data.expiresAt)||undefined;s.accountState=data.accountState;
        delete s.lease;delete s.leaseExpiresAt;this.sources.clear();result={account:this.account(data)};
      }else{
        if(typeof data.leaseToken!=='string'||!data.leaseToken||expiry(data.expiresAt)<=this.now())throw Error('Datacat did not issue a valid verification lease.');
        s.lease=data.leaseToken;s.leaseExpiresAt=expiry(data.expiresAt);result={verified:true,verificationExpiresAt:new Date(s.leaseExpiresAt).toISOString()};
      }
      delete s.pending;s.completed={id:flow.id,expires:this.now()+600000,result};await this.save(s);return result;
    }catch(error){if(!(error as any)?.retryable){delete s.pending;await this.save(s);}throw error;}
  });}
  transfer(idValue:string,options:{portrait?:boolean}={}){return this.run(async()=>{
    const s=await this.required(),id=uuid(idValue),profile=await this.json(await this.request(s,'/characters/'+id+sourceQuery(this.source(id))));
    const meta=profile.character;if(meta?.id!==id)throw Error('Datacat did not return the requested character.');
    if(datacatBlocked(meta))throw Error('The creator has disabled downloads for this card.');
    const path=(kind:'card'|'avatar')=>{const p=meta.clientPaths?.[kind];if(typeof p!=='string')return null;if(p.split('?')[0]!=='/characters/'+id+'/'+kind||/[\\#\s]/.test(p))throw Error('Datacat returned an invalid transfer path.');return p;};
    const cardPath=path('card');if(!cardPath)throw Error('Datacat has not made this card available for transfer.');
    const exported=await this.json(await this.request(s,cardPath));
    if(exported.spec!=='chara_card_v2'||!exported.data||typeof exported.data.name!=='string')throw Error('Datacat returned an unsupported character card.');
    let portrait:string|null=null;const avatarPath=options.portrait===false?null:path('avatar');
    if(avatarPath&&meta.image?.status!=='unavailable'){
      // The authorized card is already complete. A denied/missing portrait is
      // optional; never retry it through another endpoint or public-image URL.
      const response=await this.request(s,avatarPath,undefined,'GET',true);
      if(!response.ok){
        if(![401,403,404].includes(response.status))await this.json(response);
        await response.body?.cancel();
      }
      const mime=(response.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase();
      if(response.ok){if(!/^image\/(png|jpeg|gif|webp|avif)$/.test(mime))throw Error('Datacat returned an invalid portrait.');portrait='data:'+mime+';base64,'+Buffer.from(await response.arrayBuffer()).toString('base64');}
    }
    return {data:exported.data,meta,portrait};
  });}
}
