// Share archive reads across tabs and invalidate immediately after local writes.
// The bounded TTL also notices files changed by external repair tools.
export function createCaptureCache<T>(load:(key:string)=>Promise<T>,now=Date.now,ttl=60_000){
 type Entry={generation:number;loadedAt:number;value?:T;pending?:Promise<T>};
 const entries=new Map<string,Entry>();
 const entry=(key:string)=>{let item=entries.get(key);if(!item){item={generation:0,loadedAt:0};entries.set(key,item);}return item;};
 function invalidate(key:string){const item=entry(key);item.generation++;item.value=undefined;}
 function update(key:string,change:(value:T)=>T|undefined){
  const item=entries.get(key);if(!item)return;
  if(item.pending||item.value===undefined||now()-item.loadedAt>=ttl){invalidate(key);return;}
  item.value=change(item.value);
 }
 async function get(key:string):Promise<T>{
  const item=entry(key);
  if(item.value!==undefined&&now()-item.loadedAt<ttl)return item.value;
  if(item.pending){await item.pending;return get(key);}
  const generation=item.generation;
  const task=load(key).then(value=>{if(generation===item.generation){item.value=value;item.loadedAt=now();}return value;}).finally(()=>{if(item.pending===task)item.pending=undefined;});
  item.pending=task;
  const value=await task;
  return generation===item.generation?value:get(key);
 }
 return {get,invalidate,update};
}
