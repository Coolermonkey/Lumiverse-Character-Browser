import {test,expect} from 'bun:test';
import {WorkQueue,currentReadWork,runReadWork,canceledRead} from '../shared/read-work';
import {CatalogSession} from '../shared/catalog-session';
import {ProcessingRuntime} from '../shared/processing-runtime';
import {NativeExtractor} from '../shared/basic-engine';
const gate=()=>Promise.withResolvers<void>();
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
function untilAborted(){return new Promise<never>((_,reject)=>{
  const signal=currentReadWork().signal!;
  if(signal.aborted)reject(signal.reason);
  else signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
});}

test('a scan yields a single occupied slot, keeps cleanup exclusive, then resumes automatically',async()=>{
  const queue=new WorkQueue(()=>1),started=gate(),cleanup=gate(),preview=gate(),events:string[]=[];let steps=0;
  const scan=queue.run(async()=>{
    events.push('scan-'+(++steps));
    if(steps===1){started.resolve();try{await untilAborted();}finally{events.push('cleaning');await cleanup.promise;}}
    return 'page two';
  },{priority:'browse',yieldable:true});
  await started.promise;
  const selected=queue.run(async()=>{events.push('preview');await preview.promise;},{priority:'interactive'});
  await tick();expect(events).toEqual(['scan-1','cleaning']);
  cleanup.resolve();await tick();expect(events).toEqual(['scan-1','cleaning','preview']);
  preview.resolve();await selected;expect(await scan).toBe('page two');
  expect(events).toEqual(['scan-1','cleaning','preview','scan-2']);
});

test('a spare page lets scan and preview overlap without restarting the scan',async()=>{
  const queue=new WorkQueue(()=>2),scanDone=gate(),started=gate();let count=0;let signal:AbortSignal;
  const scan=queue.run(async()=>{count++;signal=currentReadWork().signal!;started.resolve();await scanDone.promise;},{priority:'browse',yieldable:true},{key:'browse'});
  await started.promise;await queue.run(async()=>{}, {priority:'interactive'},{key:'info'});
  expect(count).toBe(1);expect(signal!.aborted).toBe(false);scanDone.resolve();await scan;
});

for(const first of ['preview','book'])test('Janitor lends the scan tab to a third foreground request until '+first+' finishes',async()=>{
  const engine=new NativeExtractor('unused') as any;
  const holds={preview:gate(),book:gate()},endScan=gate(),cleanup=gate();
  const active=new Map<string,string>(),events:string[]=[];
  let scans=0;
  engine.readCatalogPage=async(name:string,_progress:any,_read:any,_login:boolean,_reuse:boolean,slot:string)=>{
    if(active.has(slot))throw Error('Two simultaneous reads on '+slot);
    active.set(slot,name);events.push(name+'@'+slot);
    try{
      if(name==='scan'){
        if(++scans===1){try{await untilAborted();}finally{events.push('yield');await cleanup.promise;}}
        else await endScan.promise;
      }else await holds[name as keyof typeof holds].promise;
    }finally{active.delete(slot);}
  };
  const start=(name:string)=>runReadWork(name==='scan'?{priority:'browse',yieldable:true}:{priority:'interactive'},
    ()=>engine.readPage(name,()=>{},async()=>{},false,false,name==='scan'?'browse':'info'));
  const scan=start('scan'),preview=start('preview');await tick();
  expect(events).toEqual(['scan@browse','preview@info']);
  const book=start('book');await tick();
  expect(events).toEqual(['scan@browse','preview@info','yield']);
  cleanup.resolve();await tick();
  expect(events.at(-1)).toBe('book@browse');expect(active.size).toBe(2);
  holds[first as keyof typeof holds].resolve();await tick();
  expect(events.at(-1)).toBe(first==='preview'?'scan@info':'scan@browse');
  expect(active.size).toBe(2);expect(scans).toBe(2);
  endScan.resolve();holds.preview.resolve();holds.book.resolve();await Promise.all([scan,preview,book]);
  expect(active.size).toBe(0);
});

test('background checks use a spare request slot and defer without a transport timeout when full',async()=>{
  const runtime=new ProcessingRuntime(),one=gate(),two=gate();
  const a=runReadWork({priority:'interactive'},()=>runtime.network('owner',()=>one.promise));
  expect(await runtime.background('owner','chub',()=>runtime.network('owner',async()=> 'badge'))).toBe('badge');
  const others=Array.from({length:3},()=>runReadWork({priority:'download'},()=>runtime.network('owner',()=>two.promise)));
  expect(await runtime.background('owner','chub',()=>runtime.network('owner',async()=> 'never')).catch(e=>e.code)).toBe('READ_DEFERRED');
  one.resolve();two.resolve();await Promise.all([a,...others]);
  expect(await runtime.background('owner','chub',()=>runtime.network('owner',async()=> 'resumed'))).toBe('resumed');
});

test('an occupied foreground lane does not unnecessarily interrupt a scan on another page',async()=>{
  const queue=new WorkQueue(()=>2),scanDone=gate(),previewDone=gate();let scanSignal:AbortSignal;
  const scan=queue.run(async()=>{scanSignal=currentReadWork().signal!;await scanDone.promise;},{priority:'browse',yieldable:true},{key:'browse'});
  const first=queue.run(()=>previewDone.promise,{priority:'interactive'},{key:'info'});
  const second=queue.run(async()=>{}, {priority:'interactive'},{key:'info'});
  await tick();expect(scanSignal!.aborted).toBe(false);previewDone.resolve();await Promise.all([first,second]);scanDone.resolve();await scan;
});

test('a shared page lane yields even when another tab exists',async()=>{
  const queue=new WorkQueue(()=>2),started=gate();let count=0;
  const scan=queue.run(async()=>{if(++count===1){started.resolve();await untilAborted();}return 7;},{priority:'background',yieldable:true},{key:'browse'});
  await started.promise;await queue.run(async()=>{}, {priority:'interactive'},{key:'browse'});
  expect(await scan).toBe(7);expect(count).toBe(2);
});

test('closing a queued scan while it is yielding never revives it',async()=>{
  const queue=new WorkQueue(()=>1),started=gate(),hold=gate(),controller=new AbortController();let count=0;
  const scan=queue.run(async()=>{count++;started.resolve();await untilAborted();},{priority:'browse',yieldable:true,signal:controller.signal}).catch(e=>e.code);
  await started.promise;const foreground=queue.run(()=>hold.promise,{priority:'interactive'});
  await tick();controller.abort(canceledRead());expect(await scan).toBe('READ_CANCELED');
  hold.resolve();await foreground;await tick();expect(count).toBe(1);
});

test('nested request/page queues unwind together before resuming the scan',async()=>{
  const pages=new WorkQueue(()=>1),network=new WorkQueue(()=>2),started=gate();let steps=0;
  const scan=pages.run(()=>network.run(async()=>{if(++steps===1){started.resolve();await untilAborted();}return 'cards';}),{priority:'browse',yieldable:true});
  await started.promise;expect(await pages.run(async()=> 'preview',{priority:'interactive'})).toBe('preview');
  expect(await scan).toBe('cards');await tick();expect(network.busy+pages.busy).toBe(0);expect(steps).toBe(2);
});

test('a download takes precedence over a scan but is never replayed for a preview',async()=>{
  const queue=new WorkQueue(()=>1),started=gate(),finish=gate(),events:string[]=[];let scans=0,writes=0;
  const scan=queue.run(async()=>{if(++scans===1){started.resolve();await untilAborted();}events.push('scan');},{priority:'browse',yieldable:true});
  await started.promise;
  const download=queue.run(async()=>{writes++;events.push('download');await finish.promise;},{priority:'download'});
  await tick();const preview=queue.run(async()=>{events.push('preview');},{priority:'interactive'});
  await tick();expect(events).toEqual(['download']);finish.resolve();await Promise.all([scan,download,preview]);
  expect(writes).toBe(1);expect(events).toEqual(['download','preview','scan']);
});

test('extraction yields a scan and accepts a resumed read in the right context',async()=>{
  const session=new CatalogSession<object>(),started=gate(),ready=gate(),finish=gate();let resumed=false;
  const first=runReadWork({priority:'browse',yieldable:true},()=>session.read(async()=>{started.resolve();await untilAborted();},async()=>{})).catch(e=>e.code);
  await started.promise;
  const extraction=session.extract(async window=>{window.publish({});ready.resolve();await finish.promise;return 'saved';});
  expect(await first).toBe('READ_DEFERRED');await ready.promise;
  const scan=runReadWork({priority:'browse',yieldable:true},()=>session.read(async()=>{resumed=true;return 'standalone';},async()=>{resumed=true;return 'borrowed';}));
  await tick();expect(resumed).toBe(true);finish.resolve();expect(await extraction).toBe('saved');
  expect(await scan).toBe('borrowed');
});
