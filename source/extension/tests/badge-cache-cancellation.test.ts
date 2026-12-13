import {expect,test} from 'bun:test';
import {createBadgeCache} from '../shared/badge-cache';
import {createChubGalleries} from '../shared/chub-gallery-badges';
import {currentReadWork,deferredRead,runReadWork} from '../shared/read-work';

const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const image='https://cdn.chub.ai/gallery.png';

test('a foreground Chub gallery replaces a preempted badge without inheriting its abort signal',async()=>{
  const held=Promise.withResolvers<void>(),started=Promise.withResolvers<void>();let calls=0;
  const controller=new AbortController();
  const galleries=createChubGalleries(async()=>{
    const signal=currentReadWork().signal;
    if(++calls===1){started.resolve();await held.promise;signal?.throwIfAborted();}
    return {nodes:[{primary_image_path:image,name:'Gallery image'}]};
  });
  const background=runReadWork({priority:'background',signal:controller.signal},async()=>{const result=await galleries.hasGallery(1,null,true);controller.signal.throwIfAborted();return result;}).catch(error=>error.code);
  await started.promise;
  controller.abort(deferredRead());
  expect(await runReadWork({priority:'interactive'},()=>galleries.gallery(1,null,true))).toEqual([{url:image,label:'Gallery image'}]);
  held.resolve();expect(await background).toBe('READ_DEFERRED');
  expect(await galleries.gallery(1,null,true)).toEqual([{url:image,label:'Gallery image'}]);
  expect(calls).toBe(2);
});

test('a foreground gallery already sharing a badge retries once if the background owner is paused',async()=>{
  const held=Promise.withResolvers<void>(),started=Promise.withResolvers<void>();let calls=0;
  const controller=new AbortController();
  const galleries=createChubGalleries(async()=>{
    const signal=currentReadWork().signal;
    if(++calls===1){started.resolve();await held.promise;signal?.throwIfAborted();}
    expect(signal?.aborted).not.toBe(true);
    return {nodes:[{primary_image_path:image}]};
  });
  const background=runReadWork({priority:'background',signal:controller.signal},async()=>{const result=await galleries.hasGallery(1,null,true);controller.signal.throwIfAborted();return result;}).catch(error=>error.code);
  await started.promise;
  const foreground=runReadWork({priority:'interactive'},()=>galleries.gallery(1,null,true));
  controller.abort(deferredRead());held.resolve();
  expect(await background).toBe('READ_DEFERRED');
  expect(await foreground).toEqual([{url:image,label:''}]);expect(calls).toBe(2);
});

test('preemption has no badge failure cooldown while ordinary failures retain theirs',async()=>{
  let now=0,calls=0;const cache=createBadgeCache<number>(()=>now);
  expect(await cache('paused',async()=>{calls++;throw deferredRead();})).toBeNull();
  expect(await cache('paused',async()=>{calls++;return 3;})).toBe(3);expect(calls).toBe(2);
  expect(await cache('failed',async()=>{calls++;throw Error('Provider unavailable');})).toBeNull();
  const retry=async()=>{calls++;return 4;};
  expect(await cache('failed',retry)).toBeNull();now=14999;
  expect(await cache('failed',retry)).toBeNull();expect(calls).toBe(3);
  now=15000;expect(await cache('failed',retry)).toBe(4);expect(calls).toBe(4);
});

test('retiring a canceled badge cannot remove a pending replacement or break ordinary deduplication',async()=>{
  const old=Promise.withResolvers<number>(),replacement=Promise.withResolvers<number>(),controller=new AbortController();
  const cache=createBadgeCache<number>();let calls=0;
  const before=runReadWork({priority:'background',signal:controller.signal},()=>cache('card',()=>{calls++;return old.promise;})).catch(error=>error.code);
  await tick();controller.abort(deferredRead());
  const after=cache('card',()=>{calls++;return replacement.promise;},true);await tick();
  old.reject(deferredRead());expect(await before).toBe('READ_DEFERRED');
  const joined=cache('card',async()=>{calls++;return 99;},true);
  replacement.resolve(7);expect(await after).toBe(7);expect(await joined).toBe(7);
  expect(cache.peek('card')).toBe(7);expect(calls).toBe(2);
});

test('canceling the foreground caller does not retry a shared deferred read',async()=>{
  const held=Promise.withResolvers<number>(),controller=new AbortController(),cache=createBadgeCache<number>();let calls=0;
  const background=cache('card',()=>{calls++;return held.promise;});
  const foreground=runReadWork({priority:'interactive',signal:controller.signal},()=>cache('card',async()=>{calls++;return 2;},true)).catch(error=>error.code);
  controller.abort(deferredRead());held.reject(deferredRead());
  expect(await foreground).toBe('READ_DEFERRED');expect(await background).toBeNull();expect(calls).toBe(1);
});
