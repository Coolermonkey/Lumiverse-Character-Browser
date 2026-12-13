import {expect,test} from 'bun:test';
import {createChubGalleries} from '../shared/chub-gallery-badges';
import {createChubSource} from '../shared/chub';
import {captureMedia,infoMedia} from '../shared/card-media';

const cover='https://images.characterhub.org/gallery/cover.webp';
const other='https://images.characterhub.org/gallery/other.webp';
test('a listing hint and two cover renditions cannot badge a Chub gallery, including after a rating change',async()=>{
  const thumb='https://avatars.chub.ai/fixture-thumb.webp';
  const node={name:'Card',id:12,fullPath:'creator/card',hasGallery:true,avatar_url:thumb,max_res_url:cover};
  const source=createChubSource({json:async url=>url.includes('/search?')?{data:{nodes:[node]}}:{node},avatar:async()=>null});
  const [card]=(await source.browse({})).cards;
  const info=await source.info(card.path);
  expect(infoMedia(info)).toBe(0);
  expect(captureMedia({source:'chub',hasGallery:true})).toBe(0);
  expect(card.galleryCovers).toEqual([thumb,cover]);
  let reads=0;
  const galleries=createChubGalleries(async()=>{
    reads++;
    return {nodes:[{url:thumb},{url:cover+'?width=300'},{url:other,nsfw_image:true}]};
  });
  expect(await galleries.hasGallery(12,card.galleryCovers,false)).toBe(false);
  expect(await galleries.gallery(12,info.galleryCovers,false)).toEqual([]);
  expect(await galleries.hasGallery(12,card.galleryCovers,true)).toBe(true);
  expect((await galleries.gallery(12,info.galleryCovers,true)).map(i=>i.url)).toContain(other);
  expect(await galleries.hasGallery(12,card.galleryCovers,false)).toBe(false);
  expect(reads).toBe(2);
});
test('opening a Chub gallery can retry immediately after a failed background check',async()=>{
  let attempts=0;
  const galleries=createChubGalleries(async()=>{
    if(++attempts===1)throw Error('Temporary failure');
    return {nodes:[{url:other}]};
  });
  expect(await galleries.hasGallery(12,cover,false)).toBeNull();
  expect((await galleries.gallery(12,cover,false)).map(i=>i.url)).toEqual([other]);
  expect(await galleries.hasGallery(12,cover,false)).toBe(true);
  expect(attempts).toBe(2);
});
test('Chub badge checks reuse public metadata and apply cover and rating per request',async()=>{
  let reads=0,now=0;
  const {hasGallery:check}=createChubGalleries(async path=>{
    expect(path).toBe('gallery/project/12?limit=48&count=false');reads++;
    return {nodes:[{url:cover+'?width=480'},{url:other,nsfw_image:true},{url:other,is_failed:true}]};
  },()=>now);
  expect(await Promise.all([check(12,cover,false),check(12,other,false)])).toEqual([false,true]);
  expect(reads).toBe(1);
  expect(await check(12,cover,true)).toBe(true);
  expect(await check(12,other,true)).toBe(true);
  expect(await check(12,cover,false)).toBe(false);
  expect(reads).toBe(2);
  now+=16*60_000;await check(12,cover,false);expect(reads).toBe(3);
  await expect(check(-1,null,false)).rejects.toThrow();expect(reads).toBe(3);
});
test('empty galleries are cached and an upstream failure can recover',async()=>{
  let now=0,reads=0;
  const {hasGallery:check}=createChubGalleries(async()=>{
    if(++reads===1)throw Error('Unavailable');
    return {nodes:reads===2?[]:[{url:other}]};
  },()=>now);
  expect(await check(1,null,false)).toBeNull();
  expect(await check(1,null,false)).toBeNull();
  now+=20_000;expect(await check(1,null,false)).toBe(false);
  expect(await check(1,null,false)).toBe(false);expect(reads).toBe(2);
  now+=16*60_000;expect(await check(1,null,false)).toBe(false);
  expect(await check(1,cover,false)).toBe(true);
});
test('concurrent browser sessions share checks and cannot flood Chub',async()=>{
  let reads=0,unblock!:()=>void;
  const gate=new Promise<void>(done=>{unblock=done;});
  const {hasGallery:check}=createChubGalleries(async()=>{reads++;await gate;return {nodes:[]};});
  const checking=[1,2,3,4,1].map(id=>check(id,null,false));
  expect(await check(5,null,false)).toBeNull();expect(reads).toBe(4);
  unblock();expect(await Promise.all(checking)).toEqual([false,false,false,false,false]);
  expect(await check(5,null,false)).toBe(false);expect(reads).toBe(5);
});
