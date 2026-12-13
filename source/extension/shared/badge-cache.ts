import {currentReadWork,isDeferredRead,waitForRead} from './read-work';

// Cache successful empty results as well as discoveries. A short failure
// cooldown lets a temporarily unavailable source recover.
export function createBadgeCache<T>(now=Date.now,maxPending=4,maxEntries=512){
  type Entry={value:T|null;until:number};
  type Pending={signal?:AbortSignal;promise:Promise<T>};
  const saved=new Map<string,Entry>(),pending=new Map<string,Pending>();
  function store(key:string,value:T|null,ttl:number){
    saved.delete(key);saved.set(key,{value,until:now()+ttl});
    if(saved.size>maxEntries)saved.delete(saved.keys().next().value!);
  }
  async function lookup(key:string,read:()=>Promise<T>,foreground=false):Promise<T|null>{
    const signal=currentReadWork().signal;
    for(let attempt=0;;attempt++){
      signal?.throwIfAborted();
      const cached=saved.get(key);
      if(cached&&now()<cached.until&&(cached.value!==null||!foreground))return cached.value;
      let task=pending.get(key);
      if(task?.signal?.aborted){pending.delete(key);task=undefined;}
      const joined=!!task;
      if(!task){
        if(!foreground&&pending.size>=maxPending)return null;
        const owned:Pending={signal,promise:undefined as unknown as Promise<T>};
        owned.promise=Promise.resolve().then(read).then(value=>{
          signal?.throwIfAborted();
          if(pending.get(key)===owned)store(key,value,15*60_000);
          return value;
        },error=>{
          // Pausing background work is not a provider failure. An older read
          // must also never overwrite or remove its replacement's cache entry.
          if(pending.get(key)===owned&&!signal?.aborted&&!isDeferredRead(error))store(key,null,15_000);
          throw error;
        }).finally(()=>{if(pending.get(key)===owned)pending.delete(key);});
        task=owned;pending.set(key,task);
      }
      try{return await waitForRead(task.promise,signal);}
      catch(error){
        // A foreground reader may have joined before a preview paused the
        // background owner. Retry once in this caller's uncanceled context.
        if(foreground&&joined&&attempt===0&&!signal?.aborted&&(task.signal?.aborted||isDeferredRead(error)))continue;
        if(foreground||currentReadWork().priority==='background'&&isDeferredRead(error))throw error;return null;
      }
    }
  }
  function peek(key:string):T|null{
    const entry=saved.get(key);
    return entry&&now()<entry.until?entry.value:null;
  }
  return Object.assign(lookup,{peek});
}
