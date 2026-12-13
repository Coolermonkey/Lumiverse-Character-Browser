import {version} from '../package.json';
import { randomUUID } from 'node:crypto';
import { env } from './env';
import { createPairing } from './pairing';
import { nativeSource,readyDownloads,markSaved,interruptCardPulls,assertLoreRecoveryIdle } from './services/card-pulls/service';
import { readJson,writeJson,safeId,captures } from './services/card-pulls/store';
import { avatarInput } from './services/card-pulls/model';

export const protocol=1;
async function body(request:Request){let total=0;const chunks:Uint8Array[]=[];const reader=request.body?.getReader();if(!reader)throw Error('Request body required');try{for(;;){const part=await reader.read();if(part.done)break;total+=part.value.length;if(total>1024*1024)throw Error('Request too large');chunks.push(part.value);}}finally{await reader.cancel().catch(()=>{});}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
export function startHelper(port=43127,now=Date.now){
  const instanceId=randomUUID();
  const pairing=createPairing(env.dataDir);
  const transfers=new Map<string,{user:string;text:string;expires:number}>();
  const leases=new Map<string,number>();
  const reply=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  function result(user:string,data:any){
    const text=JSON.stringify(data??null);
    if(text.length<=512000)return reply({data});
    for(const [key,item]of transfers)if(item.expires<Date.now())transfers.delete(key);
    if(text.length>40_000_000||[...transfers.values()].reduce((n,item)=>n+item.text.length,0)+text.length>120_000_000)throw Error('Card transfer is too large. Retry after other transfers finish.');
    const id=randomUUID();transfers.set(id,{user,text,expires:Date.now()+120000});return reply({transfer:{id,total:Math.ceil(text.length/512000)}});
  }
  const server=Bun.serve({hostname:'127.0.0.1',port,idleTimeout:60,maxRequestBodySize:1024*1024,
    async fetch(request,server){
      const url=new URL(request.url);
      // No browser-origin access or DNS-rebinding aliases. All calls arrive via Spindle.
      if(request.headers.has('origin')||!['127.0.0.1','localhost'].includes(url.hostname))return reply({error:'Use the paired Lumiverse extension.'},403);
      if(url.pathname==='/v1/status'&&request.method==='GET')return reply({protocol,version});
      if(request.method!=='POST')return reply({error:'Unsupported request'},405);
      try{
        if(url.pathname==='/v1/pair')return reply({data:pairing.pair(await body(request))});
        const token=(request.headers.get('authorization')||'').replace(/^Bearer /,''),user=pairing.authenticate(token);
        if(!user)return reply({error:'Helper is not paired. Connect it in Character Browser Settings → Helper.',code:'HELPER_UNPAIRED'},401);
        if(url.pathname==='/v1/unpair'){pairing.revoke(token);return reply({data:{}});}
        const input=await body(request);
        if(url.pathname==='/v1/transfer'){
          const transfer=transfers.get(input.id);if(!transfer||transfer.user!==user||transfer.expires<Date.now())throw Error('Transfer expired. Retry the request.');
          const index=input.index,total=Math.ceil(transfer.text.length/512000);if(!Number.isInteger(index)||index<0||index>=total)throw Error('Invalid transfer chunk');
          const text=transfer.text.slice(index*512000,(index+1)*512000);if(index===total-1)transfers.delete(input.id);return reply({data:{text}});
        }
        if(url.pathname!=='/v1/source')return reply({error:'Unknown helper endpoint'},404);
        const path=input.path,data=input.body??{};
        if(typeof path!=='string'||path.length>200)throw Error('Invalid action');
        if(path==='/janitor-chat-greetings')server.timeout(request,120);
        if(path==='/heartbeat'){leases.set(user,now()+30000);return result(user,{protocol,version,instanceId,ready:readyDownloads(user)});}
        if(path==='/filters'){writeJson(user,'browser-filters.json',{includeNsfw:data.includeNsfw===true});return result(user,{});}
        if(path==='/claim-save'){
          const id=safeId(data.id),capture=readJson<any>(user,'captures/'+id+'.json',null);if(!capture)throw Error('Capture no longer available.');
          assertLoreRecoveryIdle(user,id);
          if(data.fingerprint&&data.fingerprint!==capture.fingerprint)throw Error('The extraction changed. Reopen its review before saving.');
          if(!readJson(user,'imports/'+id+'.json',null))writeJson(user,'imports/'+id+'.json',{captureId:id,status:'interrupted'});
          return result(user,{});
        }
        if(path==='/receipt'){
          const id=safeId(data.captureId);if(!['running','done','failed','partial','interrupted'].includes(data.status))throw Error('Invalid save receipt');
          writeJson(user,'imports/'+id+'.json',data);return result(user,{});
        }
        if(path==='/save-result'){markSaved(user,safeId(data.jobId),data.receipt);return result(user,{});}
        if(path==='/avatar'){
          const value=readJson<any>(user,'captures/'+safeId(data.id)+'.json',null)?.character?.avatarBase64||null;avatarInput(value);return result(user,value);
        }
        if(path==='/pending-captures'){
          const rows=await captures(user);return result(user,rows.filter((row:any)=>row.source!=='janitor'&&['ready','running','interrupted'].includes(row.status)).map(row=>({captureId:row.id})));
        }
        if(path==='/jobs'&&(leases.get(user)||0)<now())throw Object.assign(Error('Lumiverse connection paused. Reconnecting before starting downloads.'),{retryable:true});
        return result(user,await nativeSource(user,path,data));
      }catch(error:any){return reply({error:String(error?.message||error),code:error?.code,retryable:error?.retryable===true},400);}
    },
  });
  return {server,pairing,stop(){server.stop(true);interruptCardPulls();transfers.clear();leases.clear();}};
}
if(import.meta.main){
  const port=Number(process.env.CARD_PULLS_PORT||43127);if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid helper port');
  const helper=startHelper(port);
  console.log(`Character Browser helper ${version}\nLocal address: http://127.0.0.1:${port}\nPairing code (10 minutes, one use): ${helper.pairing.code()}\nIn Character Browser, open Settings → Helper and enter this code.\nKeep this helper running while using Character Browser. Close it with Ctrl+C.`);
  const close=()=>{helper.stop();setTimeout(()=>process.exit(0),1000).unref();};process.on('SIGINT',close);process.on('SIGTERM',close);
}
