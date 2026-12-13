import {canceledRead,currentReadWork,deferredRead,isDeferredRead,runReadWork,waitForRead} from './read-work';
import {chubPath,uuid} from './direct-card';

export type LorebookSource='janitor'|'chub'|'saucepan'|'datacat';
export type LorebookCard={id:string;hasLorebook:boolean|null};
export function catalogLorebookRequest(input:any){
  const source=input?.source as LorebookSource;
  if(!['janitor','chub','saucepan','datacat'].includes(source)||!Array.isArray(input?.ids)||!input.ids.length||input.ids.length>2)throw Error('Choose up to two source cards to check for lorebooks.');
  const ids=[...new Set<string>(input.ids.map(source==='chub'?chubPath:uuid))];
  return {source,ids};
}

// Only attachment presence is retained. Failed or unavailable metadata is never
// evidence of absence, and remains immediately retryable.
export function createCatalogLorebookCache(
  load:(user:string,source:LorebookSource,ids:string[])=>Promise<LorebookCard[]>,
  now=Date.now,
  limits={entries:512,pending:8,ttl:600000},
){
  type Batch={controller:AbortController;readers:number;finished:boolean};
  type Waiting={active:boolean;promise:Promise<boolean|null>;batch:Batch};
  const saved=new Map<string,{until:number;value:boolean|null}>(),pending=new Map<string,Waiting>();
  const keyOf=(user:string,source:LorebookSource,id:string)=>JSON.stringify([user,source,id]);
  function clear(user:string,source?:LorebookSource){
    // JSON tuple prefixes keep arbitrary user names from crossing boundaries.
    const matches=(key:string)=>{const parts=JSON.parse(key);return parts[0]===user&&(!source||parts[1]===source);};
    for(const key of saved.keys())if(matches(key))saved.delete(key);
    for(const [key,value]of pending)if(matches(key))value.active=false;
  }
  async function read(user:string,input:any){
    if(typeof user!=='string'||!user)throw Error('Your Lumiverse session is missing. Sign in again.');
    const {source,ids}=catalogLorebookRequest(input),tasks=new Map<string,Promise<boolean|null>>(),missing:string[]=[];
    const work=currentReadWork(),batches=new Set<Batch>();
    work.signal?.throwIfAborted();
    for(const id of ids){
      const key=keyOf(user,source,id),cached=saved.get(key),waiting=pending.get(key);
      if(cached&&cached.until>now()){saved.delete(key);saved.set(key,cached);tasks.set(id,Promise.resolve(cached.value));}
      else if(waiting&&!waiting.batch.controller.signal.aborted){
        tasks.set(id,waiting.active?waiting.promise:Promise.resolve(null));
        if(waiting.active)batches.add(waiting.batch);
      }
      else{saved.delete(key);missing.push(id);}
    }
    if(missing.length&&pending.size+missing.length>limits.pending&&work.priority==='background')throw deferredRead();
    if(missing.length&&pending.size+missing.length<=limits.pending){
      // A second tab can join an existing lookup. Only the last departing
      // caller cancels the provider request, even if the first one left.
      const owner:Batch={controller:new AbortController(),readers:0,finished:false};
      batches.add(owner);
      const signal=owner.controller.signal;
      const batch=Promise.resolve().then(()=>{
        signal.throwIfAborted();
        return runReadWork({...work,signal},()=>load(user,source,missing));
      }).catch(error=>{if(isDeferredRead(error))throw error;return [] as LorebookCard[];})
        .finally(()=>{owner.finished=true;});
      for(const id of missing){
        const key=keyOf(user,source,id),waiting:Waiting={active:true,promise:Promise.resolve(null),batch:owner};
        waiting.promise=batch.then(rows=>{
          if(!waiting.active||signal.aborted||pending.get(key)!==waiting)return null;
          const found=Array.isArray(rows)?rows.find(row=>row?.id===id):undefined,value=typeof found?.hasLorebook==='boolean'?found.hasLorebook:null;
          saved.delete(key);if(value!==null)saved.set(key,{until:now()+limits.ttl,value});
          while(saved.size>limits.entries)saved.delete(saved.keys().next().value!);
          return value;
        }).finally(()=>{if(pending.get(key)===waiting)pending.delete(key);});
        pending.set(key,waiting);tasks.set(id,waiting.promise);
      }
    }
    for(const batch of batches)batch.readers++;
    try{
      const rows=Promise.all(ids.map(async id=>({id,hasLorebook:await(tasks.get(id)??Promise.resolve(null))})));
      return {cards:await waitForRead(rows,work.signal)};
    }finally{
      for(const batch of batches)if(!--batch.readers&&!batch.finished)batch.controller.abort(canceledRead());
    }
  }
  return {read,clear};
}
