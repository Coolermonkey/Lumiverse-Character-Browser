import {expect,test} from 'bun:test';
import {captureMedia,createMediaIndex,infoMedia} from '../shared/card-media';
import {CardMedia,extraGallery} from '../shared/media-types';
import {createChubSource} from '../shared/chub';
import {createSaucepanSource} from '../shared/saucepan';
import {createDatacatSource} from '../shared/datacat';

const base='https://example.org/card',avatar=base+'/cover.png';
const image='<img src="https://example.org/card/scene.png">';
test('real embedded images count in chat fields but promotional art, code, locks and avatar variants do not',()=>{
  const info={url:base,avatar,descriptionHtml:image,galleryId:99,greetingItems:[{locked:true,html:image},{html:'<img src="'+avatar+'?width=20">'}]};
  expect(infoMedia(info)).toBe(CardMedia.None);
  expect(infoMedia({...info,definitionHtml:'<!-- '+image+' -->'})).toBe(CardMedia.None);
  expect(infoMedia({...info,scenarioHtml:'<img src="javascript:example">'})).toBe(CardMedia.None);
  expect(infoMedia({...info,gallery:[{url:avatar}],greetings:[image]})).toBe(CardMedia.Chat);
  expect(infoMedia({...info,gallery:[{url:base+'/side.png'}],greetingItems:[{html:image}]})).toBe(CardMedia.Both);
  expect(extraGallery([{url:base+'/side.png',isCover:true}],null)).toBe(false);
  const capture={sourceUrl:base,character:{creatorNotes:image,exampleMessages:'`![fake](https://example.org/fake.png)`'},books:[]};
  expect(captureMedia(capture)).toBe(CardMedia.None);
  expect(captureMedia({...capture,hasGallery:true,mediaCoverUrl:avatar,character:{firstMessage:'<img src="'+avatar+'">'}})).toBe(CardMedia.Gallery);
  expect(captureMedia({...capture,hasGallery:true,character:{firstMessage:image}})).toBe(CardMedia.Both);
  expect(captureMedia({...capture,character:{alternateGreetings:['One','![Scene](/scene.webp)']}})).toBe(CardMedia.Chat);
  expect(captureMedia({...capture,books:[{worldInfo:{entries:{zero:{content:'[ordinary link](https://example.org/image.png)'}}}}]})).toBe(CardMedia.None);
  expect(captureMedia({...capture,books:[{worldInfo:{entries:[{content:image}]}}]})).toBe(CardMedia.Chat);
  expect(captureMedia({...capture,character:{extensions:{chub:{expressions:{expressions:{happy:'https://example.org/happy.webp'}}}}}})).toBe(CardMedia.Chat);
});

test('catalog sources recognize native signals in a single listing request and ignore cover-only results',async()=>{
  const id='11111111-1111-1111-1111-111111111111';
  let calls=0;
  function reader(response:any){return {avatar:async()=>{throw Error('Unexpected image fetch');},json:async()=>{calls++;return response;}};}
  const chub=createChubSource(reader({data:{nodes:[{id:7,name:'A',fullPath:'author/a',hasGallery:true},{id:8,name:'B',fullPath:'author/b'}]}}));
  const chubCards=(await chub.browse({})).cards;
  expect(chubCards.map(c=>c.galleryProjectId)).toEqual([7,8]);
  expect(chubCards.every(card=>!('hasGallery' in card))).toBe(true);
  const saucepan=createSaucepanSource(reader({companions:[{id,name:'A',portrait_count:3},{id,name:'B',portrait_count:0},{id,name:'C',portrait_count:1,hide_portrait_count:true}]}));
  const saucepanCards=(await saucepan.browse({})).cards;
  expect(saucepanCards.map(c=>c.hasGallery)).toEqual([false,false,false]);
  expect(saucepanCards.map(c=>c.galleryLookupId)).toEqual([id,undefined,undefined]);
  expect(captureMedia({source:'saucepan',hasGallery:true})).toBe(CardMedia.None);
  const url='/api/media/reference/'+id+'/view';
  const cards=['reference','avatar'].map(role=>({characterId:id,name:'A',directUploadMediaAssets:[{role,url}]}));
  const datacat=createDatacatSource(reader({success:true,characters:cards}));
  expect((await datacat.browse({})).cards.map(c=>c.hasGallery)).toEqual([true,false]);
  expect(calls).toBe(3);
});

test('learned badges combine, persist, expire and stay scoped to a source and user',()=>{
  const disk=new Map<string,unknown>();let at=1_800_000_000_000,writes=0,reads=0;
  const create=()=>createMediaIndex(user=>{reads++;return disk.get(user);},(user,rows)=>{writes++;disk.set(user,rows);},()=>at);
  let index=create();
  index.remember('a','janitor:abc',CardMedia.Chat);
  index.remember('a','janitor:abc',CardMedia.Chat);
  expect(index.remember('a','janitor:abc',CardMedia.Gallery)).toBe(CardMedia.Both);
  expect(writes).toBe(2);expect(reads).toBe(1);
  index=create();
  expect(index.get('a','janitor:abc')).toBe(CardMedia.Both);
  expect(index.get('b','janitor:abc')).toBe(CardMedia.None);
  expect(index.get('a','datacat:abc')).toBe(CardMedia.None);
  at+=31*86400_000;expect(index.get('a','janitor:abc')).toBe(CardMedia.None);
  expect(create().get('a','janitor:abc')).toBe(CardMedia.None);
});
