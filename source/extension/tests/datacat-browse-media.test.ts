import {test,expect} from 'bun:test';
import {createDatacatSource} from '../shared/datacat';
import {CardMedia,mediaLabel} from '../shared/media-types';
import {captureMedia,infoMedia} from '../shared/card-media';

const id='11111111-2222-3333-4444-555555555555';
const thumb='https://media.datacat.run/thumb.webp',card='https://media.datacat.run/card.webp';
const extra='https://media.datacat.run/scenery.webp',cover={thumb,card};
test('Datacat browse, Info and review exclude cover variants and respect gallery ratings',async()=>{
  const thumbPath='/api/media/character/'+id+'/view';
  const coverUrl='https://media.datacat.run'+thumbPath;
  const reference='/api/media/reference/'+id+'/view';
  const meta={name:'Fixture',characterId:id,is_nsfw:false,is_public:true,
    avatarVariantUrls:{hero:card,thumb:coverUrl+'?token=old'},
    firstMessage:'![portrait]('+coverUrl+'?token=new&width=100)',
    directUploadMediaAssets:[{role:'reference',url:coverUrl+'?token=second'},{role:'reference',url:reference,nsfw:true}]};
  let detailReads=0;
  const source=createDatacatSource({json:async path=>{
    if(path.includes('recent-public?'))return {success:true,characters:[meta]};
    detailReads++;return {success:true,character:meta};
  },avatar:async()=>null});
  for(const nsfw of [false,true,false]){
    const expected=nsfw?CardMedia.Gallery:0;
    expect((await source.browse({nsfw})).cards[0].mediaBadge).toBe(expected);
    expect(await source.media(id,nsfw)).toBe(expected);
    const info=await source.info(id,nsfw);
    expect(infoMedia(info)).toBe(expected);
    expect(info.gallery.map(image=>image.url)).toEqual(nsfw?[card,'https://datacat.run'+reference]:[card]);
    const saved={source:'datacat',sourceUrl:info.url,hasGallery:true,mediaCoverUrl:card,mediaCoverKeys:info.mediaCoverKeys,character:{firstMessage:meta.firstMessage}};
    expect(captureMedia(saved)).toBe(0);
    expect(captureMedia({...saved,mediaCoverKeys:undefined})).toBe(0);
    expect(captureMedia({...saved,character:{firstMessage:'![scene]('+extra+')'}})).toBe(CardMedia.Chat);
  }
  expect(detailReads).toBe(1);
});
test('Datacat discovers public page art and reference images with the listing, and offers the small portrait',async()=>{
 const rows=[
   {description:'<img src="'+thumb+'">',directUploadMediaAssets:[{role:'avatar',url:'/api/media/direct_upload/'+id+'/view'}]},
   {description:'![Scene]('+extra+')',directUploadMediaAssets:[{role:'reference',url:'/api/media/direct_upload/'+id+'/view'}]},
   {description:'[Page]('+extra+')',directUploadMediaAssets:[{role:'reference',is_locked:true,url:'/api/media/direct_upload/'+id+'/view'}]},
 ];
 const calls:string[]=[];
 const source=createDatacatSource({json:async path=>{calls.push(path);return {success:true,characters:rows.map(r=>({...r,characterId:id,name:'Card',avatarVariantUrls:cover}))};},avatar:async()=>{throw Error('Unexpected image download');}});
 const list=await source.browse({});expect(calls).toHaveLength(1);
 expect(new URL(list.url).searchParams.has('summary')).toBe(false);
 expect(list.cards.map(r=>r.mediaBadge)).toEqual([0,CardMedia.Page|CardMedia.Gallery,0]);
 expect(list.cards[0]).toMatchObject({avatar:card,thumbnail:thumb});
 expect(mediaLabel(list.cards[1].mediaBadge)).toBe('Gallery images · Page artwork');
});
test('Datacat detects greeting-only images on the public Info read and skips restricted, unrated and cover-only content',async()=>{
 let meta:any={is_nsfw:false,is_public:true,first_message:'![Scene]('+extra+')',description:'Plain text',name:'Fixture',avatarVariantUrls:cover};
 const source=createDatacatSource({json:async path=>{expect(path).toBe('/api/characters/'+id);return {success:true,character:meta};},avatar:async()=>null});
 expect(await source.media(id,false)).toBe(CardMedia.Chat);
 meta.first_message='<img src="'+thumb+'">';expect(await source.media(id,false)).toBe(0);
 meta.first_message='Hello';meta.alternate_greetings=['<img src="'+extra+'">'];expect(await source.media(id,false)).toBe(CardMedia.Chat);
 meta.alternate_greetings=[];meta.description='<img src="'+card+'">';expect(await source.media(id,false)).toBe(0);
 meta.description='![Scene]('+extra+')';meta.is_nsfw=true;expect(await source.media(id,false)).toBe(0);expect(await source.media(id,true)).toBe(CardMedia.Page);
 meta.is_public=false;expect(await source.media(id,true)).toBe(0);
 meta.is_public=true;meta.downloadsDisabled=true;expect(await source.media(id,true)).toBe(0);
});
