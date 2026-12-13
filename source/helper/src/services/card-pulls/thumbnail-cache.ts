// Only public catalogue media: no source credentials or arbitrary destinations.
const hosts=['media.datacat.run','datacat.run','ella.janitorai.com','janitorai.com','janitorsunite.b-cdn.net','saucepan.ai','cdn.saucepan.ai','images.characterhub.org','avatars.charhub.io','avatars.chub.ai','chub.ai','cdn.chub.ai'];
const origins=hosts.map(host=>'https://'+host);
export function thumbnailUrl(value:string){
  const u=new URL(value);
  if(value.length>4096||u.protocol!=='https:'||u.username||u.password||u.port||!hosts.includes(u.hostname))throw Error('Unsupported thumbnail URL');
  u.hash='';return u.href;
}
export function createThumbnailCache(load:(url:string,origins:string[])=>Promise<Uint8Array>,now=Date.now,limits={concurrency:4,queued:64,entries:256,bytes:16*1024*1024,ttl:3600000}){
  const saved=new Map<string,{data:Uint8Array;at:number}>();
  const pending=new Map<string,Promise<Uint8Array>>();
  const queue:(()=>void)[]=[];let running=0,bytes=0;
  function drop(key:string){const row=saved.get(key);if(row){bytes-=row.data.byteLength;saved.delete(key);}}
  return function thumbnail(value:string):Promise<Uint8Array>{
    let key:string;try{key=thumbnailUrl(value);}catch(error){return Promise.reject(error);}
    const hit=saved.get(key);
    if(hit&&now()-hit.at<limits.ttl){saved.delete(key);saved.set(key,hit);return Promise.resolve(hit.data);}
    drop(key);
    const reading=pending.get(key);if(reading)return reading;
    if(running>=limits.concurrency&&queue.length>=limits.queued)return Promise.reject(Error('Thumbnail queue is full'));
    const result=new Promise<Uint8Array>((resolve,reject)=>{
      const start=()=>{
        running++;
        void Promise.resolve().then(()=>load(key,origins)).then(data=>{
          if(data.byteLength<=limits.bytes){
            saved.set(key,{data,at:now()});bytes+=data.byteLength;
            while(saved.size>limits.entries||bytes>limits.bytes)drop(saved.keys().next().value!);
          }
          resolve(data);
        },reject).finally(()=>{pending.delete(key);running--;queue.shift()?.();});
      };
      if(running<limits.concurrency)start();else queue.push(start);
    });
    pending.set(key,result);return result;
  };
}
