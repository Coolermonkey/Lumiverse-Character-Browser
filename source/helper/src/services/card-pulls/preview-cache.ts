// Rendered card details only: never use this cache to authorize an export,
// extraction, or attachment read. Account changes invalidate pending reads too.
type Scope={user:string;source:string;id:string;includeNsfw:boolean};
export function createPreviewCache(now=Date.now,limits={entries:48,bytes:8*1024*1024,ttl:60000}){
  type Row={scope:Scope;json:string;size:number;at:number};
  const saved=new Map<string,Row>();
  const pending=new Map<string,{scope:Scope;promise:Promise<string>;signal?:AbortSignal}>();
  let bytes=0;
  const drop=(key:string)=>{const row=saved.get(key);if(row){bytes-=row.size;saved.delete(key);}};
  return {
    peek<T>(scope:Scope):T|undefined{
      const key=JSON.stringify([scope.user,scope.source,scope.id,scope.includeNsfw]),hit=saved.get(key);
      if(!hit)return;
      if(now()-hit.at>=limits.ttl){drop(key);return;}
      saved.delete(key);saved.set(key,hit);return JSON.parse(hit.json);
    },
    async read<T>(scope:Scope,load:()=>Promise<T>,fresh=false,signal?:AbortSignal):Promise<T>{
      const key=JSON.stringify([scope.user,scope.source,scope.id,scope.includeNsfw]);
      // Reap expired values even if a different card is being opened.
      for(const [id,row]of saved)if(now()-row.at>=limits.ttl)drop(id);
      if(fresh){drop(key);pending.delete(key);}
      const hit=saved.get(key);
      if(hit){saved.delete(key);saved.set(key,hit);return JSON.parse(hit.json);}
      const reading=pending.get(key);
      if(reading&&!reading.signal?.aborted&&reading.signal===signal)return JSON.parse(await reading.promise);
      const task={scope:{...scope},signal,promise:undefined as unknown as Promise<string>};
      task.promise=Promise.resolve().then(load).then(value=>{
        signal?.throwIfAborted();
        const json=JSON.stringify(value),size=json.length*2;
        if(pending.get(key)===task&&size<=limits.bytes){
          drop(key);saved.set(key,{scope:task.scope,json,size,at:now()});bytes+=size;
          while(saved.size>limits.entries||bytes>limits.bytes)drop(saved.keys().next().value!);
        }
        return json;
      }).finally(()=>{if(pending.get(key)===task)pending.delete(key);});
      pending.set(key,task);
      // Callers decorate previews with observed media; never share mutable data.
      return JSON.parse(await task.promise);
    },
    clear(user:string,source?:string){
      const matches=(scope:Scope)=>scope.user===user&&(!source||scope.source===source);
      for(const [key,row]of saved)if(matches(row.scope))drop(key);
      for(const [key,row]of pending)if(matches(row.scope))pending.delete(key);
    },
  };
}
