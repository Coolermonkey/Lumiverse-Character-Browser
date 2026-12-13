import {assertDownload,observeDownloadResponse} from './download-context';
import {SCRIPT_LIMITS,canonicalAttachmentId,discoverScriptRefs,parseScriptResponse,scriptFailure} from './script-source';

type Request=(url:string,init:{method:string;headers:Record<string,string>},limits:{timeoutMs:number;maxBytes:number;strictUtf8:boolean})=>Promise<{status:number;body:string}>;

/** Collect only attachments already classified as scripts. This uses the same
 * authenticated, bounded page request as lore downloads, never prompt recovery.
 * Request cancellation is bounded by the page transport's actual abort timer. */
export async function collectScriptSources(attachments:{id:string;title?:string;type?:string}[],request:Request|undefined,progress:(message:string)=>void,now=Date.now,downloaded:ReadonlyMap<string,{status:number;body:string}>=new Map()){
  const unique=new Map<string,typeof attachments[number]>();
  for(const ref of attachments){const id=canonicalAttachmentId(ref.id);if(!unique.has(id))unique.set(id,{id,title:ref.title,type:ref.type});}
  const refs=discoverScriptRefs({scripts:[...unique.values()].map(ref=>({...ref,type:ref.type==='advanced'?'advanced':'script'}))});
  const valid=new Map(refs.map(ref=>[ref.id,ref])),indices=new Map<string,number>();
  // Reserve room for every attachment's result, including skipped/invalid rows,
  // JSON escaping, separators and timestamps. Never return the original raw refs.
  const rows:any[]=[...unique.values()].map((ref,index)=>{
    indices.set(ref.id,index);const found=valid.get(ref.id);
    return found?{...scriptFailure(found,'skipped','storage-limit'),fetchedAt:now()}:{id:ref.id.slice(0,200),title:String(ref.title||'Untitled script').slice(0,300),state:'invalid',reason:'The attachment has an invalid script identifier.'};
  });
  const storedSize=(value:any)=>new TextEncoder().encode(JSON.stringify(value)).byteLength;
  let requested=0,spent=0,totalBytes=0,storedBytes=storedSize(rows);
  if(storedBytes>SCRIPT_LIMITS.totalStoredBytes)throw Error('Too many script references to store safely.');
  for(const ref of refs){
    assertDownload();
    let result;
    const held=downloaded.get(ref.id);
    if(held)result=await parseScriptResponse(ref,held);
    else if(!request)result=scriptFailure(ref,'skipped','reader-unavailable');
    else if(requested>=SCRIPT_LIMITS.maxScripts)result=scriptFailure(ref,'skipped','request-limit');
    else if(spent>=SCRIPT_LIMITS.totalMs)result=scriptFailure(ref,'skipped','time-limit');
    else if(totalBytes>=SCRIPT_LIMITS.totalSourceBytes)result=scriptFailure(ref,'skipped','storage-limit');
    else{
      progress(`Reading attached script ${requested+1} of ${refs.length}…`);
      const started=now();requested++;
      try{
        const response=await request(`https://janitorai.com/hampter/script/${ref.id}`,
          {method:'GET',headers:{accept:'application/json'}},
          {timeoutMs:Math.max(1,Math.min(SCRIPT_LIMITS.requestMs,SCRIPT_LIMITS.totalMs-spent)),maxBytes:SCRIPT_LIMITS.responseBytes,strictUtf8:true});
        if(response?.status===429){observeDownloadResponse(429);throw Object.assign(Error('Source is limiting requests.'),{status:429});}
        assertDownload();
        result=await parseScriptResponse(ref,response);
      }catch(error:any){
        assertDownload();
        // A rate limit follows the existing queue cooldown rather than making
        // more attachment requests. Never retain transport error bodies.
        if(error?.status===429)throw error;
        const message=String(error?.message||'');
        if(message.includes('AUTHED_FETCH_')&&/(?:httpStatus=429\b|_HTTP_429\b)/.test(message)){
          observeDownloadResponse(429);assertDownload();
          throw Object.assign(Error('Source is limiting requests.'),{status:429});
        }
        result=message.includes('AUTHED_FETCH_TIMEOUT')?scriptFailure(ref,'timeout','timeout'):
          message.includes('AUTHED_FETCH_TOO_LARGE')?scriptFailure(ref,'too-large','response-too-large'):
          scriptFailure(ref,'unavailable','request-failed');
      }finally{spent+=Math.max(0,now()-started);}
    }
    assertDownload();
    const index=indices.get(ref.id)!,previous=storedSize(rows[index]);
    let candidate={...result,fetchedAt:now()},size=storedSize(candidate);
    if(totalBytes+(candidate.source?.bytes||0)>SCRIPT_LIMITS.totalSourceBytes||storedBytes-previous+size>SCRIPT_LIMITS.totalStoredBytes){
      candidate={...scriptFailure(ref,'skipped','storage-limit'),fetchedAt:rows[index].fetchedAt};size=storedSize(candidate);
    }
    totalBytes+=candidate.source?.bytes||0;storedBytes+=size-previous;rows[index]=candidate;
  }
  return rows;
}

/** Lore recovery does not fetch scripts again. Keep source already held by this
 * extraction while updating its attachment list; removed refs stay removed. */
export function preserveScriptSources(previous:any,fresh:any){
  if(!Array.isArray(fresh))return previous;
  const held=new Map((Array.isArray(previous)?previous:[]).map((row:any)=>[String(row.id).toLowerCase(),row]));
  return fresh.map((row:any)=>{
    const old:any=held.get(String(row.id).toLowerCase());
    return row.state===undefined&&old?{...structuredClone(old),...row}:row;
  });
}
