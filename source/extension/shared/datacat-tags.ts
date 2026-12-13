export type CatalogTags={id:string;tags:string[];tagsKnown:boolean};
// Read all tags independently of the user's exclusions. Each completed request
// releases its worker immediately; one slow card cannot hold up an entire wave.
export function createDatacatTagCache(fetchTags:(user:string,id:string)=>Promise<CatalogTags>,concurrency=6,now=Date.now){
 const cache=new Map<string,{at:number;value:CatalogTags}>();
 type Task={key:string;user:string;id:string;resolve:(value:CatalogTags)=>void;promise:Promise<CatalogTags>};
 const pending=new Map<string,Task>(),queue:Task[]=[];let active=0,closed=false;
 const missing=(id:string):CatalogTags=>({id,tags:[],tagsKnown:false});
 const peek=(user:string,id:string)=>{const key=user+':'+id,entry=cache.get(key);if(entry&&now()-entry.at<600000)return entry.value;if(entry)cache.delete(key);return undefined;};
 function pump(){
  while(!closed&&active<concurrency&&queue.length){const task=queue.shift()!;active++;
   void Promise.resolve().then(()=>fetchTags(task.user,task.id)).then(value=>{
    if(closed)return missing(task.id);
    if(value.tagsKnown&&Array.isArray(value.tags)){cache.set(task.key,{at:now(),value});while(cache.size>500)cache.delete(cache.keys().next().value!);return value;}
    return missing(task.id);
   }).catch(()=>missing(task.id)).then(value=>{pending.delete(task.key);active--;task.resolve(value);pump();});
  }
 }
 function read(user:string,id:string):Promise<CatalogTags>{
  if(closed)return Promise.resolve(missing(id));const cached=peek(user,id);if(cached)return Promise.resolve(cached);
  const key=user+':'+id,existing=pending.get(key);if(existing)return existing.promise;
  if(queue.length>=96)return Promise.resolve(missing(id));
  let resolve!:(value:CatalogTags)=>void;const promise=new Promise<CatalogTags>(r=>resolve=r);
  const task={key,user,id,resolve,promise};pending.set(key,task);queue.push(task);pump();return promise;
 }
 return {read,peek,close(){closed=true;for(const task of queue.splice(0)){pending.delete(task.key);task.resolve(missing(task.id));}cache.clear();}};
}
