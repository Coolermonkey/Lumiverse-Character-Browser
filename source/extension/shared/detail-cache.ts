// Per-source-adapter (and thus per-user) short-lived public metadata only.
// Transfer authorization and downloadable card data never use this cache.
export function createDetailCache<T>(load:(id:string)=>Promise<T>,now=Date.now,limits={entries:24,bytes:4*1024*1024,ttl:30000}){
  const saved=new Map<string,{value:T;at:number;size:number}>();
  const pending=new Map<string,Promise<T>>();let bytes=0;
  function drop(id:string){const row=saved.get(id);if(row){bytes-=row.size;saved.delete(id);}}
  return function detail(id:string,fresh=false):Promise<T>{
    // Fresh authorization must not join an older read, or let that read put
    // superseded metadata back after the fresh response has completed.
    if(fresh){drop(id);pending.delete(id);return load(id);}
    const hit=saved.get(id);
    if(hit&&now()-hit.at<limits.ttl){saved.delete(id);saved.set(id,hit);return Promise.resolve(hit.value);}
    drop(id);
    const reading=pending.get(id);if(reading)return reading;
    const result=Promise.resolve().then(()=>load(id)).then(value=>{
      const size=JSON.stringify(value).length*2;
      if(pending.get(id)===result&&size<=limits.bytes){drop(id);saved.set(id,{value,at:now(),size});bytes+=size;while(saved.size>limits.entries||bytes>limits.bytes)drop(saved.keys().next().value!);}
      return value;
    }).finally(()=>{if(pending.get(id)===result)pending.delete(id);});
    pending.set(id,result);return result;
  };
}
