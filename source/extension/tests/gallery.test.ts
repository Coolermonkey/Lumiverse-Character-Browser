import {expect,test} from 'bun:test';
import {Window} from 'happy-dom';
import {createPageInfo} from '../src/page-info';
import {createCardGallery} from '../src/card-gallery';
import {chubGallery,datacatGallery} from '../shared/gallery';
import {createSaucepanSource} from '../shared/saucepan';
const id='99999999-aaaa-bbbb-cccc-000000000001',other='99999999-aaaa-bbbb-cccc-000000000002';
const main='https://saucepan.ai/cdn/'+id+'/highres',alt='https://saucepan.ai/cdn/'+other+'/highres';

test('gallery tiles stay usable with a stalled thumbnail and later rows remain lazy',async()=>{
 const w=new Window(),root=w.document.createElement('section');
 w.document.body.append(root);
 const original=w.HTMLImageElement.prototype.decode;
 w.HTMLImageElement.prototype.decode=()=>new Promise<void>(()=>{});
 const entries=['Broken','Delayed','Later'].map((label,i)=>({label,url:main+'?'+i}));
 const panel=root as unknown as HTMLElement;
 const gallery=createCardGallery(panel,panel,'saucepan',entries);
 try{
   await gallery.open();const grid=panel.querySelector<HTMLElement>('.card-gallery')!;
   expect(grid.hidden).toBe(false);
   grid.querySelector<HTMLImageElement>('img')!.dispatchEvent(new w.Event('error') as any);
   grid.querySelectorAll('button')[1].click();expect(panel.querySelector<HTMLElement>('.gallery-detail')!.hidden).toBe(false);
   expect(grid.querySelector<HTMLImageElement>('img[alt=Later]')!.loading).toBe('lazy');
   expect(grid.hidden).toBe(false);expect(panel.querySelector<HTMLElement>('.gallery-loading')!.hidden).toBe(true);
   expect(grid.querySelectorAll('button')).toHaveLength(3);
 }finally{gallery.dispose();w.HTMLImageElement.prototype.decode=original;await w.happyDOM.close();}
});
test('gallery metadata can arrive later without disabling photos already available',async()=>{
 const w=new Window(),root=w.document.createElement('section');w.document.body.append(root);
 const remote=Promise.withResolvers<{url:string;label:string}[]>();let selected=-1;
 const panel=root as unknown as HTMLElement;
 const gallery=createCardGallery(panel,panel,'saucepan',[{url:main,label:'Available'}],()=>remote.promise,undefined,(_items,index)=>{selected=index;});
 try{
   const loading=gallery.open(),grid=panel.querySelector<HTMLElement>('.card-gallery')!;
   expect(grid.hidden).toBe(false);grid.querySelector('button')!.click();expect(selected).toBe(0);
   remote.resolve([{url:alt,label:'Extra'}]);await loading;
   expect(grid.querySelectorAll('button')).toHaveLength(2);
 }finally{remote.resolve([]);gallery.dispose();await w.happyDOM.close();}
});
test('Saucepan count hints resolve to eligible extra portraits and Info reuses the account lookup',async()=>{
  const meta={id,name:'Fixture',image:{id},portrait_count:3,portraits:[]};
  const locked={image:{id:other.replace(/2$/,'3')},is_locked:true};
  let reads=0;
  const source=createSaucepanSource({avatar:async()=>null,json:async path=>{
    if(path.endsWith('/search'))return {companions:[meta]};
    if(path.endsWith('/unlocked-portraits-batch')){
      reads++;return {items:[{companion_id:id,portraits:[{image:{id}},locked,{image:{id:other},very_sus:true}]}]};
    }
    return {companion:meta};
  }});
  const [card]=(await source.browse({})).cards;
  expect(card.hasGallery).toBe(false);expect(card.galleryLookupId).toBe(id);expect(reads).toBe(0);
  for(const includeNsfw of [false,true,false]){
    const checked=await source.hasGallery(id,card.avatar,includeNsfw),info=await source.info(id,includeNsfw);
    expect(checked).toBe(includeNsfw);expect(info.hasGallery).toBe(includeNsfw);
    expect(info.galleryId).toBeUndefined();
    expect(info.gallery.map(p=>p.url)).toEqual(includeNsfw?[main,alt]:[]);
  }
  expect(reads).toBe(1);
  source.clearGalleryCache();
  expect(await source.hasGallery(id,card.avatar,false)).toBe(false);expect(reads).toBe(2);
});
test('Saucepan keeps timeouts and missing batch items retryable, and accepts a confirmed empty list',async()=>{
  let reads=0;
  const meta={id,name:'Fixture',image:{id},portrait_count:1};
  const source=createSaucepanSource({avatar:async()=>null,json:async path=>{
    if(!path.endsWith('/unlocked-portraits-batch'))return {companion:meta};
    if(++reads===1)throw Error('Timed out');
    if(reads===2)return {items:[]};
    return {items:[{companion_id:id,portraits:[]}]};
  }});
  expect(await source.hasGallery(id,main,false)).toBeNull();
  const info=await source.info(id);
  expect(info.galleryId).toBe(id);expect(info.hasGallery).toBe(false);
  expect(reads).toBe(1);
  await expect(source.gallery(id,false)).rejects.toThrow('requested portrait list');
  expect(await source.gallery(id,false)).toEqual([]);
  expect(await source.hasGallery(id,main,false)).toBe(false);expect(reads).toBe(3);
});
test('complete Saucepan metadata settles cover-only and inline galleries without another request',async()=>{
  const row={id,name:'Fixture',image:{id},portrait_count:2,unlocked_portraits:true,
    portraits:[{image:main.replace('/highres','/card')},{image:alt+'/locked',is_locked:true}]};
  let batchReads=0;
  const source=createSaucepanSource({avatar:async()=>null,json:async path=>{
    if(path.endsWith('/unlocked-portraits-batch')){batchReads++;throw Error('Unexpected lookup');}
    return path.endsWith('/search')?{companions:[row]}:{companion:row};
  }});
  for(const extra of [false,true]){
    if(extra){row.portraits.push({image:alt});row.portrait_count++;}
    const card=(await source.browse({})).cards[0],info=await source.info(id);
    expect(card.hasGallery).toBe(extra);expect(info.hasGallery).toBe(extra);
    expect(card.galleryLookupId).toBeUndefined();expect(info.galleryId).toBeUndefined();
  }
  expect(batchReads).toBe(0);
});
test('Chub uses public project membership, honors ratings, drops failed images and deduplicates',async()=>{
 const url='https://images.characterhub.org/gallery/main.webp',nsfw='https://images.characterhub.org/gallery/extra.webp';
 const read=async(path:string)=>{expect(path).toBe('gallery/project/83?limit=48&count=false');return {nodes:[{primary_image_path:url,is_published:false},{image_path:url},{url:nsfw,nsfw_image:true},{url:url+'2',is_failed:true},{url:'https://private.test/a'}]};};
 expect((await chubGallery(83,false,read)).map(i=>i.url)).toEqual([url]);
 expect((await chubGallery(83,true,read)).map(i=>i.url)).toEqual([url,nsfw]);
 await expect(chubGallery('../bad',true,read)).rejects.toThrow();
});
test('Saucepan keeps the main image first, exposes gallery-only or unlocked rows, and uses the authorized list for missing portraits',async()=>{
 const meta:any={name:'Sample',image:{id},unlocked_portraits:false,portraits:[{image:{id:other},name:'Night',gallery_only:true},{image:{id},gallery_only:true},{image:{id:other.replace('002','003')},name:'Locked'}]};
 const reader=createSaucepanSource({json:async(path,method,body)=>{if(method==='POST'){expect(body).toEqual({companion_ids:[id]});return {items:[{companion_id:id,portraits:[{image:{id:other},name:'Bonus'},{image:{id},very_sus:true}]}]};}return {companion:meta};},avatar:async()=>null});
 const page=await reader.info(id);
 expect(page.avatar).toBe(main);expect(page.gallery.map(p=>p.url)).toEqual([main,alt]);expect(page.galleryId).toBeUndefined();
 delete meta.image;expect((await reader.info(id)).avatar).toBe(alt);
 meta.portraits=[];meta.portrait_count=2;expect((await reader.info(id)).galleryId).toBe(id);
 expect((await reader.gallery(id,false)).map(i=>i.url)).toEqual([alt]);
 const filled=await reader.info(id);expect(filled.galleryId).toBeUndefined();expect(filled.hasGallery).toBe(false);
});
test('Datacat uses published upload media and treats avatar variants as a single portrait',()=>{
 const url='/api/media/character/'+id+'/view';
 expect(datacatGallery({avatarVariantUrls:{thumb:'a',hero:'b'}},main)).toEqual([]);
 const items=datacatGallery({direct_upload:{media_assets:[{role:'avatar',url},{role:'reference',mediaViewUrl:url},{role:'reference',url},{url:'https://example.org/external.png'}]}},main);
 expect(items.map(i=>i.url)).toEqual([main,'https://datacat.run'+url]);
});
test('Info loads images on opening Gallery, retries independent failures, enlarges and restores focus, and retains greetings',async()=>{
 const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
 try{const root=document.createElement('div');document.body.append(root);let calls=0;
 const view=createPageInfo({ui:{showModal:()=>({root,dismiss(){},onDismiss(){}})}} as any,{url:'https://chub.ai/characters/a/b'},'chub',{closed(){},retry:async()=>{},extract:async()=>{},loadGallery:async()=>{if(++calls===1)throw Error('Temporarily unavailable');return [{url:alt,label:'Night'}];}});
 view.show({name:'Tester',galleryId:1,greetings:['One','Two']});
 const tab=(text:string)=>[...root.querySelectorAll<HTMLButtonElement>('button[role=tab]')].find(t=>t.textContent.startsWith(text))!;
 const turn=()=>new Promise(r=>setTimeout(r,0));expect(calls).toBe(0);expect(root.querySelector('.card-gallery img')).toBeNull();
 tab('Gallery').click();await turn();expect(root.textContent).toContain('Temporarily unavailable');
 [...root.querySelectorAll('button')].find(b=>b.textContent==='Retry gallery')!.click();await turn();
 const tile=root.querySelector<HTMLButtonElement>('.card-gallery button')!;tile.click();expect(tile.closest('[hidden]')).toBeNull();expect(root.querySelector<HTMLDialogElement>('.cp-photo-gallery')!.open).toBe(true);
 const singleKey=new w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true});
 root.querySelector('.cp-photo-gallery button')!.dispatchEvent(singleKey as any);
 expect(singleKey.defaultPrevented).toBe(true);
 root.querySelector<HTMLButtonElement>('.cp-photo-gallery button')!.click();expect(document.activeElement).toBe(tile);
 tab('Greetings').click();const number=root.querySelector('input')!;root.querySelector('.greeting-slide')!.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}) as any);expect(number.value).toBe('2');
 tab('Gallery').click();expect(calls).toBe(2);tab('Greetings').click();expect(number.value).toBe('2');
 }finally{(globalThis as any).document=old;await w.happyDOM.close();}
});

test('gallery arrows act inside the popup and return focus to the originating tile',async()=>{
 const w=new Window(),saved=globalThis.document;(globalThis as any).document=w.document;
 try{
   const root=document.createElement('div');document.body.append(root);
   const view=createPageInfo({ui:{showModal:()=>({root,dismiss(){},onDismiss(){}})}} as any,{url:'https://chub.ai/characters/a/b'},'chub',{closed(){},retry:async()=>{},extract:async()=>{}});
   view.show({name:'Tester',greetings:['One','Two'],gallery:[{url:main,label:'One'},{url:alt,label:'Two'},{url:alt+'?3',label:'Three'}]});
   const tab=(name:string)=>[...root.querySelectorAll<HTMLButtonElement>('[role=tab]')].find(el=>el.textContent.startsWith(name))!;
   function arrow(target:Element,key:string,shiftKey=false){
     const event=new w.KeyboardEvent('keydown',{key,shiftKey,bubbles:true,cancelable:true});target.dispatchEvent(event as any);return event.defaultPrevented;
   }
   tab('Gallery').click();await new Promise(resolve=>setTimeout(resolve,0));
   const tiles=root.querySelectorAll<HTMLButtonElement>('.card-gallery button'),back=root.querySelector<HTMLButtonElement>('.cp-photo-gallery button')!;
   const image=root.querySelector<HTMLImageElement>('.cp-photo-gallery img')!;
   expect(arrow(tiles[2],'ArrowRight')).toBe(false);
   tiles[2].click();expect(image.alt).toBe('Three');
   expect(arrow(back,'ArrowLeft',true)).toBe(false);expect(image.alt).toBe('Three');
   expect(arrow(back,'ArrowRight')).toBe(true);expect(image.alt).toBe('One');
   expect(arrow(back,'ArrowLeft')).toBe(true);expect(image.alt).toBe('Three');
   back.click();expect(document.activeElement).toBe(tiles[2]);tab('Greetings').click();arrow(root.querySelector('.greeting-slide')!,'ArrowRight');
   expect(root.querySelector('input')!.value).toBe('2');expect(image.alt).toBe('Three');
   tab('Gallery').click();tiles[2].click();arrow(back,'ArrowLeft');expect(image.alt).toBe('Two');
   back.click();expect(document.activeElement).toBe(tiles[2]);expect(arrow(tiles[2],'ArrowLeft')).toBe(false);
 }finally{(globalThis as any).document=saved;await w.happyDOM.close();}
});
