import {expect,test} from 'bun:test';
import {ProcessingRuntime} from '../shared/processing-runtime';
import {WorkQueue,runReadWork,currentReadWork,canceledRead,isDeferredRead} from '../shared/read-work';
import {CatalogSession} from '../shared/catalog-session';
const gate=()=>Promise.withResolvers<void>();
const tick=()=>new Promise(resolve=>setTimeout(resolve,3));

test('a third page waits for a free slot even with its own lane',async()=>{
  const session=new CatalogSession(),one=gate(),two=gate();let entered=0;
  const start=(lane:string,hold:Promise<void>)=>session.read(async()=>{entered++;await hold;},async()=>{},lane);
  const tasks=[start('browse',one.promise),start('info',two.promise),start('another',Promise.resolve())];
  await tick();expect(entered).toBe(2);one.resolve();await tick();expect(entered).toBe(3);
  two.resolve();await Promise.all(tasks);
});

test('foreground work overtakes queued background work without replaying the running action',async()=>{
  const queue=new WorkQueue(()=>1),held=gate(),events:string[]=[];
  const a=queue.run(async()=>{events.push('a');await held.promise;},{priority:'background'});
  const b=queue.run(async()=>{events.push('b');},{priority:'background'});
  const c=queue.run(async()=>{events.push('clicked');},{priority:'interactive'});
  await tick();expect(events).toEqual(['a']);held.resolve();await Promise.all([a,b,c]);
  expect(events).toEqual(['a','clicked','b']);
});

test('canceling a queued read never starts it and an active cancellation keeps its permit until settled',async()=>{
  const queue=new WorkQueue(()=>1),held=gate(),controller=new AbortController();let second=0;
  const a=queue.run(()=>held.promise,{priority:'interactive'});
  const b=queue.run(async()=>{second++;},{priority:'browse',signal:controller.signal}).catch(e=>e.code);
  controller.abort(canceledRead());expect(await b).toBe('READ_CANCELED');expect(second).toBe(0);
  held.resolve();await a;await tick();expect(queue.busy).toBe(0);
});

test('lowering concurrency drains active work before admitting the next task',async()=>{
  let limit=2;const queue=new WorkQueue(()=>limit),a=gate(),b=gate();let started=false;
  const first=queue.run(()=>a.promise),second=queue.run(()=>b.promise);
  limit=1;queue.wake();const third=queue.run(async()=>{started=true;});
  a.resolve();await first;await tick();expect(started).toBe(false);
  b.resolve();await Promise.all([second,third]);expect(started).toBe(true);
});

test('an open preview lease does not stop spare-capacity background work and still expires',async()=>{
  let now=100;const runtime=new ProcessingRuntime(()=>now),entered=gate(),finish=gate();
  let signal:AbortSignal;
  const background=runtime.background('a','janitor',async()=>{signal=currentReadWork().signal!;entered.resolve();await finish.promise;return 'scan';});
  await entered.promise;runtime.interaction('b','phone','janitor',true,1);expect(runtime.paused('a','janitor')).toBe(false);
  runtime.interaction('a','phone','janitor',true,1);expect(signal!.aborted).toBe(false);
  expect(runtime.paused('a','chub')).toBe(false);expect(runtime.paused('a','janitor')).toBe(true);
  finish.resolve();expect(await background).toBe('scan');
  now+=20001;expect(runtime.paused('a','janitor')).toBe(false);
});

test('a late open cannot undo a newer close and another client can keep its lease',()=>{
  const runtime=new ProcessingRuntime();
  runtime.interaction('a','phone','janitor',true,1);runtime.interaction('a','phone','janitor',false,3);
  runtime.interaction('a','phone','janitor',true,2);expect(runtime.paused('a','janitor')).toBe(false);
  runtime.interaction('a','desktop','janitor',true,1);expect(runtime.paused('a','janitor')).toBe(true);
});

test('cancel handles cannot cross user/session boundaries; cancel-before-start is honored',()=>{
  const runtime=new ProcessingRuntime(),read=runtime.begin('a','phone','read-1');
  runtime.cancel('a','desktop','read-1');runtime.cancel('b','phone','read-1');expect(read.signal.aborted).toBe(false);
  runtime.cancel('a','phone','read-1');expect(read.signal.aborted).toBe(true);read.close();
  runtime.cancel('a','phone','read-2');const late=runtime.begin('a','phone','read-2');expect(late.signal.aborted).toBe(true);late.close();
});

test('browse and preview can make progress at the same time',async()=>{
  const session=new CatalogSession(),held=gate(),started=gate();let preview=false;
  const browse=session.read(async()=>{started.resolve();await held.promise;},async()=>{},'browse');await started.promise;
  const info=runReadWork({priority:'interactive'},()=>session.read(async()=>{preview=true;},async()=>{},'info'));
  await tick();expect(preview).toBe(true);held.resolve();await Promise.all([browse,info]);
});

test('same page lane never runs two navigations at once',async()=>{
  const session=new CatalogSession(),held=gate();let second=false;
  const a=session.read(()=>held.promise,async()=>{},'info');
  const b=session.read(async()=>{second=true;},async()=>{},'info');await tick();expect(second).toBe(false);
  held.resolve();await Promise.all([a,b]);expect(second).toBe(true);
});

test('extraction completion returns before a borrowed preview but retires its browser only after the lease',async()=>{
  const session=new CatalogSession(),ready=gate(),finish=gate(),held=gate(),reading=gate();let closed=false;
  const extraction=session.extract(async window=>{window.publish({});window.retire(async()=>{closed=true;});ready.resolve();await finish.promise;return 'capture';});
  await ready.promise;
  const preview=session.read(async()=>{throw Error('Unexpected restart');},async()=>{reading.resolve();await held.promise;return 'preview';},'info');
  await reading.promise;finish.resolve();expect(await extraction).toBe('capture');expect(closed).toBe(false);
  held.resolve();expect(await preview).toBe('preview');await tick();expect(closed).toBe(true);
});

test('canceling a preview waiting for a browser leaves the extraction running',async()=>{
  const session=new CatalogSession(),ready=gate(),finish=gate(),controller=new AbortController();let read=false;
  const extraction=session.extract(async()=>{ready.resolve();await finish.promise;return 'capture';});await ready.promise;
  const preview=runReadWork({priority:'interactive',signal:controller.signal},()=>session.read(async()=>{read=true;},async()=>{read=true;},'info')).catch(e=>e.code);
  controller.abort(canceledRead());expect(await preview).toBe('READ_CANCELED');expect(read).toBe(false);
  finish.resolve();expect(await extraction).toBe('capture');
});

test('four provider requests share a per-user budget across nested chapter workers',async()=>{
  const runtime=new ProcessingRuntime(),held=gate();let active=0,peak=0,started=0;
  const tasks=Array.from({length:8},()=>runtime.network('a',async()=>{active++;started++;peak=Math.max(peak,active);await held.promise;active--;}));
  await tick();expect(started).toBe(4);
  expect(await runtime.network('other',async()=> 'independent')).toBe('independent');
  held.resolve();await Promise.all(tasks);expect(peak).toBe(4);expect(started).toBe(8);
});
