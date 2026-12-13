import {datacatAttachedBooks,datacatBookId,datacatLorebookDetail} from './datacat-lorebook-preview';
import {characterSearch} from './character-link';
import {creatorProfile} from './creator-profile';
import {datacatLorebookPresence} from './lorebook-presence';
import {validTokenCount} from './datacat-tokens';
import {createDetailCache} from './detail-cache';
import {CardMedia,extraGallery,imageKey} from './media-types';
import {datacatPageArtwork,infoMedia} from './card-media';
import {datacatGallery} from './gallery';
import {text,uuid,publicImage,directCard,finishCard,embeddedBook,type SourceReader} from './direct-card';
import {pageHtml,pageTags,pageGreetingInfo,pageStats} from './page-info';
import {catalogTags,validateTagFilters,contentRating} from './tags';
export function datacatImage(meta:any,size:'thumb'|'card'|'full'='full'){
  const variants=meta.avatarVariantUrls||meta.avatar_variant_urls||{};
  const sizes=size==='thumb'?[variants.thumb,variants.card]:size==='card'?[variants.card,variants.thumb]:[variants.hero,variants.original];
  const candidates=[...sizes,meta.avatarDisplayUrl,meta.avatar_display_url,meta.avatarSelfArchiveUrl,meta.avatar_self_archive_url,meta.avatar];
  for(const raw of candidates){
    if(typeof raw!=='string'||!raw)continue;
    const url=raw.startsWith('/')&&!raw.startsWith('//')?'https://datacat.run'+raw:raw.startsWith('https://')?raw:/^[a-zA-Z0-9_.-]+$/.test(raw)?'https://ella.janitorai.com/bot-avatars/'+encodeURIComponent(raw):'';
    const safe=publicImage(url,['datacat.run','media.datacat.run','ella.janitorai.com','saucepan.ai','cdn.saucepan.ai']);if(safe)return safe;
  }
  return null;
}
export function datacatRequest(input:any={}){
  const feed=input.feed??'newest',{search}=characterSearch(input.search,'datacat'),page=input.page??1;
  if(!['trending','popular','newest'].includes(feed)||!Number.isSafeInteger(page)||page<1||page>500||search.length>150)throw Error('Invalid Datacat browsing options.');
  const nsfw=input.nsfw===true,tags=validateTagFilters(input.tags,'datacat');
  const {minTotalTokens=0}=input;
  if(!validTokenCount(minTotalTokens))throw Error('Choose a non-negative whole number for minimum tokens.');
  const params=new URLSearchParams({limit:'24',offset:String((page-1)*24),skipCount:'1',minTotalTokens:String(minTotalTokens),downloadableOnly:'1',sort:feed==='popular'?'chat_count':feed==='trending'?'score':'fresh',search});
  // Datacat's source tag 1 is its SFW rating, verified via its tag catalog.
  const ids=[...new Set([...(nsfw?[]:['1']),...tags.map(t=>t.value)])];if(ids.length)params.set('tagIds',ids.join(','));
  const path='/api/characters/recent-public?'+params;
  return {source:'datacat',feed,search,page,nsfw,tags,minTotalTokens,period:'24h',path,url:'https://datacat.run'+path};
}
export function datacatBlocked(c:any){return c?.downloads_disabled===true||c?.downloadsDisabled===true||c?.deleted_by_creator_policy===true||c?.deletedByCreatorPolicy===true||c?.characterUnavailable===true||String(c?.download_access_policy||c?.downloadAccessPolicy||c?.creatorDownloadAccessPolicy||'').toUpperCase()==='DISABLE_JSON_PNG'||['dormant','deleted'].includes(String(c?.creator_lifecycle_status||c?.creatorLifecycleStatus||'').toLowerCase());}
function datacatCoverKeys(meta:any,url:string){
  const variants=meta.avatarVariantUrls||meta.avatar_variant_urls||{};
  const urls=[datacatImage(meta),meta.avatar,meta.avatarDisplayUrl,meta.avatar_display_url,meta.avatarSelfArchiveUrl,meta.avatar_self_archive_url,...Object.values(variants)];
  return [...new Set(urls.map(value=>imageKey(value,url)).filter(Boolean))];
}
function datacatGreetings(meta:any){
  const alternates=meta.alternate_greetings??meta.alternateGreetings;
  const texts=[meta.first_message??meta.firstMessage,...(Array.isArray(alternates)?alternates:[])];
  return pageGreetingInfo(texts.filter(g=>typeof g==='string').map(text=>({text})));
}
function visibleDatacatGallery(meta:any,cover:string|null,coverKeys:string[],includeNsfw:boolean){
  return datacatGallery(meta,cover).filter(image=>(includeNsfw||!image.nsfw)&&
    (image.url===cover||(!image.isCover&&!coverKeys.includes(imageKey(image.url)))));
}
function datacatListedMedia(meta:any,url:string,includeNsfw:boolean){
  const cover=datacatImage(meta);
  const coverKeys=datacatCoverKeys(meta,url);
  const gallery=visibleDatacatGallery(meta,cover,coverKeys,includeNsfw);
  const page=datacatPageArtwork(meta.rawDescription||meta.raw_description||meta.description,url,coverKeys);
  return page|(extraGallery(gallery,cover)?CardMedia.Gallery:CardMedia.None);
}

export function createDatacatSource(read:SourceReader, linkedTransfer?:(id:string)=>Promise<{data:any;meta:any;portrait:string|null}|null>, lorebookTransfer?:(id:string)=>Promise<{data:any}>){
  const cachedDetail=createDetailCache(async(id:string)=>{const d=await read.json('/api/characters/'+id);if(!d?.success||!d.character||!text(d.character.name))throw Error('Datacat did not return this card.');return {id,meta:d.character};});
  const detail=(value:unknown,fresh=false)=>cachedDetail(uuid(value),fresh);
  return {
    async lorebookPage(value:unknown,bookValue:unknown){
      const id=uuid(value);datacatBookId(bookValue);
      const meta=(await detail(id,true)).meta;
      if(datacatBlocked(meta))throw Error('The creator has disabled downloads for this card.');
      const result=lorebookTransfer?await lorebookTransfer(id):linkedTransfer?await linkedTransfer(id):await read.json('/api/characters/'+id+'/download');
      if(!result||result.success===false||!result.data)throw Error('Datacat did not provide a downloadable card.');
      return datacatLorebookDetail(id,result.data);
    },
    async lorebooks(value:unknown){return datacatLorebookPresence((await detail(value,true)).meta);},
    async tags(value:unknown){const id=uuid(value),d=await read.json('/api/characters/'+id+'?summary=1');if(!d?.success||!d.character||!Array.isArray(d.character.tags)&&!Array.isArray(d.character.custom_tags)&&!Array.isArray(d.character.customTags))throw Error('Tags are unavailable for this card.');return {id,tags:catalogTags(d.character.tags,d.character.custom_tags,d.character.customTags),tagsKnown:true};},
    async media(value:unknown,includeNsfw:boolean){
      const {id,meta}=await detail(value);
      if(datacatBlocked(meta)||meta.is_public===false||meta.isPublic===false||(!includeNsfw&&contentRating(meta.isNsfw??meta.is_nsfw,meta.is_image_nsfw)!==false))return CardMedia.None;
      const url='https://datacat.run/characters/recent/'+id;
      const chat=infoMedia({url,...datacatGreetings(meta),mediaCoverKeys:datacatCoverKeys(meta,url)});
      return datacatListedMedia(meta,url,includeNsfw)|(chat&CardMedia.Chat);
    },
    async browse(input:any){
      const o=datacatRequest(input),d=await read.json(o.path);if(!d?.success||!Array.isArray(d.characters))throw Error('Datacat returned an unexpected catalog response.');
      const cards=d.characters.slice(0,24).flatMap((c:any)=>{
        try{
          if(datacatBlocked(c))return [];
          const id=uuid(c.characterId||c.character_id),url='https://datacat.run/characters/recent/'+id;
          const mediaBadge=datacatListedMedia(c,url,o.nsfw);
          return [{id,path:id,url,hasGallery:!!(mediaBadge&CardMedia.Gallery),mediaBadge,name:text(c.name),
            creatorProfileUrl:creatorProfile('datacat',c),creator:text(c.creatorName||c.creator_name),description:text(c.description||c.rawDescription).replace(/<[^>]*>/g,' ').slice(0,900),
            avatar:datacatImage(c,'card'),thumbnail:datacatImage(c,'thumb'),tags:catalogTags(c.tags,c.custom_tags,c.customTags),
            tagsKnown:Array.isArray(c.tags)||Array.isArray(c.custom_tags)||Array.isArray(c.customTags),nsfw:contentRating(c.isNsfw??c.is_nsfw,c.is_image_nsfw),hasLorebook:datacatLorebookPresence(c)}];
        }catch{return [];}
      });
      return {...o,cards,hasMore:o.page<500&&(d.rawCount??d.characters.length)>0&&(typeof d.hasMore==='boolean'?d.hasMore:Number.isFinite(d.totalCount)&&d.totalCount>=0?d.totalCount>o.page*24:d.characters.length>=24)};
    },
    async info(value:unknown,includeNsfw=false,fresh=false){
      const {id,meta}=await detail(value,fresh),url='https://datacat.run/characters/recent/'+id;
      const avatar=datacatImage(meta),mediaCoverKeys=datacatCoverKeys(meta,url);
      return {...datacatAttachedBooks(meta,datacatBlocked(meta)),source:'datacat',gallery:visibleDatacatGallery(meta,avatar,mediaCoverKeys,includeNsfw),mediaCoverKeys,url,name:meta.name,creatorProfileUrl:creatorProfile('datacat',meta),creator:text(meta.creator_name||meta.creatorName),avatar,descriptionHtml:pageHtml(meta.description),tags:pageTags(meta.tags,meta.custom_tags,meta.customTags),...datacatGreetings(meta),stats:pageStats({Chats:meta.stats?.chat,Messages:meta.stats?.message,Favorites:meta.stats?.favoritesCount?.favoritesCount}),definitionPublic:!datacatBlocked(meta),notice:datacatBlocked(meta)?'Downloads are disabled or unavailable for this card.':''};},
    async extract(value:unknown){
      const id=uuid(value);
      const linked=await linkedTransfer?.(id);
      const meta=linked ? linked.meta : (await detail(id,true)).meta;
      if(datacatBlocked(meta))throw Error('This creator has disabled Datacat downloads or made the card unavailable. Nothing was saved.');
      // Always use Datacat's download endpoint. Never reconstruct from snapshots,
      // call its extraction service, or fall back around download verification.
      const download=linked ? {data:linked.data} : await read.json('/api/characters/'+id+'/download');
      if(download?.success===false||!download?.data)throw Error('Datacat did not provide a downloadable card. Nothing was saved.');
      const d=download.data,notes:string[]=[];
      const data={...d,name:d.name||meta.chat_name||meta.name,creator:text(meta.creator_name)||text(meta.creator?.name)||text(d.creator),extensions:{...(d.extensions||{}),datacat:{...d.extensions?.datacat,id,sourceKind:meta.primary_content_source_kind||d.extensions?.datacat?.sourceKind}}};
      // Legacy Datacat exports put the main definition into personality.
      if(!data.description&&text(data.personality)){data.description=data.personality;data.personality='';}
      const books=embeddedBook(d.character_book,data.name);
      if(!books.length&&Array.isArray(meta.scripts)&&meta.scripts.length)notes.push('Datacat’s download did not include the source’s scripts or attached lore. These are not run or recreated by Character Browser.');
      const cover=datacatImage(meta),card=directCard('datacat',id,'https://datacat.run/characters/recent/'+id,data,books,notes);
      card.siteTitle=text(meta.name).trim();
      card.mediaCoverKeys=datacatCoverKeys(meta,card.sourceUrl);card.mediaCoverUrl=cover;
      if(linked){
        if(!linked.portrait)card.notices.push('Datacat did not supply a portrait with this transfer.');
        return finishCard(card,linked.portrait,async value=>value);
      }
      return finishCard(card,cover,read.avatar);
    }
  };
}
