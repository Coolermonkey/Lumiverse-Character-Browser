import {test,expect} from 'bun:test';
import {createThumbnailCache,thumbnailUrl} from '../shared/thumbnail-cache';
import {createDetailCache} from '../shared/detail-cache';
import {createDatacatSource} from '../shared/datacat';
import {sourceThumbnailUrl,sourceImageUrl} from '../src/source-images';
import {createDatacatPortraits} from '../src/datacat-portraits';
import {Window} from 'happy-dom';
const url=(i:number)=>'https://media.datacat.run/'+i+'.webp';
const settle=()=>new Promise(r=>setTimeout(r,0));
test('thumbnail work coalesces identical URLs, bounds concurrency, caches and evicts by bytes',async()=>{
  let time=0,calls=0;const finish:(()=>void)[]=[];
  const read=createThumbnailCache(async()=>{calls++;await new Promise<void>(resolve=>finish.push(resolve));return new Uint8Array(4);},()=>time,{concurrency:1,queued:1,entries:5,bytes:4,ttl:100});
  const first=read(url(1)),duplicate=read(url(1)),second=read(url(2));expect(first).toBe(duplicate);
  await expect(read(url(3))).rejects.toThrow('queue');await settle();expect(calls).toBe(1);
  finish.shift()!();await first;await settle();expect(calls).toBe(2);finish.shift()!();await second;await settle();
  await read(url(2));expect(calls).toBe(2);
  const evicted=read(url(1));await settle();expect(calls).toBe(3);finish.shift()!();await evicted;await settle();
  time=101;const expired=read(url(1));await settle();expect(calls).toBe(4);finish.shift()!();await expired;
});
test('thumbnail failures can retry and destinations cannot escape the public media allowlist',async()=>{
  let calls=0;const read=createThumbnailCache(async(_url,origins)=>{expect(origins).toContain('https://media.datacat.run');if(++calls===1)throw Error('offline');return new Uint8Array(1);});
  await expect(read(url(1))).rejects.toThrow('offline');await settle();await read(url(1));expect(calls).toBe(2);
  for(const value of ['http://media.datacat.run/a','https://media.datacat.run.evil.test/a','https://user:password@media.datacat.run/a','https://127.0.0.1/a','https://media.datacat.run:8080/a','data:image/png;base64,x'])expect(()=>thumbnailUrl(value)).toThrow();
});
test('metadata reads coalesce, expire, stay adapter-scoped, and fresh authorization bypasses cache',async()=>{
  let count=0,time=0;const load=async()=>({revision:++count});
  const read=createDetailCache(load,()=>time,{entries:1,bytes:200,ttl:100});
  const [a,b]=await Promise.all([read('a'),read('a')]);expect(a).toBe(b);expect(count).toBe(1);
  expect((await read('a')).revision).toBe(1);expect((await read('a',true)).revision).toBe(2);
  await read('a');await read('b');await read('a');expect(count).toBe(5);
  time=101;await read('a');expect(count).toBe(6);
  await createDetailCache(load)('a');expect(count).toBe(7);
});
test('Datacat badges and Info share detail but extraction checks fresh download restrictions',async()=>{
  let reads=0,blocked=false;const id='11111111-2222-3333-4444-555555555555';
  const source=createDatacatSource({json:async path=>{expect(path).not.toContain('/download');reads++;return{success:true,character:{name:'Fixture',is_nsfw:false,is_public:true,downloadsDisabled:blocked}};},avatar:async()=>null});
  await Promise.all([source.media(id,false),source.info(id)]);await source.info(id);expect(reads).toBe(1);
  blocked=true;await expect(source.extract(id)).rejects.toThrow('disabled');expect(reads).toBe(2);
});
test('all catalogue sources use the stock media proxy and preserve source URLs',()=>{
  for(const [source,image] of [['datacat',url(1)],['janitor','https://ella.janitorai.com/bot-avatars/test'],['saucepan','https://saucepan.ai/cdn/test/card'],['chub','https://avatars.chub.ai/test']]){
    expect(sourceThumbnailUrl(image,source)).toStartWith('/api/v1/images/remote?url=');
    expect(sourceImageUrl(image,source)).not.toContain('card-pulls/thumbnail');
  }
});
test('portrait loading uses viewport clipping, waits for visibility, and retains original fallback',async()=>{
  const win=new Window();let callback:any,options:any;const observed=new Set<Element>();
  (win as any).IntersectionObserver=class{constructor(fn:any,opts:any){callback=fn;options=opts;}observe(e:Element){observed.add(e);}unobserve(e:Element){observed.delete(e);}disconnect(){observed.clear();}};
  const root=win.document.createElement('div'),tile=win.document.createElement('article'),img=win.document.createElement('img');root.append(tile);tile.append(img);win.document.body.append(root);
  // Model image events explicitly; Happy DOM cannot fetch our authenticated host.
  let assigned='';Object.defineProperty(img,'src',{get:()=>assigned,set:(value:string)=>{assigned=value;}});
  const portraits=createDatacatPortraits(root as any);let settled=0;
  try{
    portraits.add(tile as any,img as any,url(1),url(2),()=>settled++);
    expect(options.root).toBeUndefined();expect(assigned).toBe('');
    callback([{target:tile,isIntersecting:false}]);expect(assigned).toBe('');
    callback([{target:tile,isIntersecting:true}]);expect(assigned).toStartWith('/api/v1/images/remote?');expect(observed.size).toBe(0);
    img.dispatchEvent(new win.Event('error'));expect(assigned).toBe(sourceImageUrl(url(2),'datacat'));
    img.dispatchEvent(new win.Event('load'));expect(settled).toBe(1);
  }finally{portraits.clear();await win.happyDOM.close();}
});

