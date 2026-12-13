import {createSaucepanLorebookPreview} from './saucepan-lorebook-preview';
import {followingText} from './following';
import {characterSearch} from './character-link';
import {extraGallery,imageKey} from './media-types';
import {saucepanLorebookPresence} from './lorebook-presence';
import {createBadgeCache} from './badge-cache';
import {uniqueImages,type GalleryImage} from './gallery';
import {text,uuid,publicImage,directCard,finishCard,type SourceReader} from './direct-card';
import {pageHtml,pageTags,pageGreetingInfo,pageStats} from './page-info';
import {catalogTags,validateTagFilters,contentRating} from './tags';
export function saucepanImage(value:any,size:'card'|'highres'='highres'){const id=typeof value==='object'?value?.id:value;try{return 'https://saucepan.ai/cdn/'+uuid(id)+'/'+size;}catch{return publicImage(value,['saucepan.ai','cdn.saucepan.ai']);}}
function portraitImages(rows:unknown,unlocked:boolean):GalleryImage[]{
  if(!Array.isArray(rows))return [];
  return uniqueImages(rows.slice(0,200).flatMap(p=>{
    if(!p||p.is_locked===true||(!unlocked && p.gallery_only!==true))return [];
    const url=saucepanImage(p.image);
    return url?[{url,label:text(p.name||p.caption).trim().slice(0,120),nsfw:contentRating(p.sus,p.very_sus)===true}]:[];
  }));
}
function saucepanCover(meta:any,portraits=portraitImages(meta.portraits,meta.unlocked_portraits===true)){
  return saucepanImage(meta.image)||portraits[0]?.url||null;
}
function listedPortraits(meta:any,includeNsfw:boolean){
  const portraits=portraitImages(meta.portraits,meta.unlocked_portraits===true);
  const visible=portraits.filter(p=>includeNsfw||!p.nsfw);
  const cover=saucepanCover(meta,visible);
  const locked=Array.isArray(meta.portraits)?meta.portraits.slice(0,200).filter((p:{is_locked?:boolean}|null)=>p?.is_locked===true).length:0;
  const incomplete=meta.hide_portrait_count!==true&&Number.isSafeInteger(meta.portrait_count)&&meta.portrait_count>portraits.length+locked;
  return {visible,cover,incomplete};
}
export function saucepanRequest(input:any={}){
  const feed=input.feed??'trending',page=input.page??1,nsfw=input.nsfw===true,{search,link}=characterSearch(input.search,'saucepan');
  if(!['trending','popular','newest','following'].includes(feed)||!Number.isSafeInteger(page)||page<1||page>500||(link&&page!==1))throw Error('Invalid Saucepan browsing options.');
  const tags=validateTagFilters(input.tags,'saucepan');
  const body={text_search:search||null,tags:tags.map(t=>t.value),excluded_tags:[],fandom_tags:[],excluded_fandom_tags:[],match_all_fandom_tags:false,limit:24,offset:(page-1)*24,sus:nsfw,extra_spicy:nsfw?null:false,order_by:feed==='popular'?'popularity':feed==='newest'?'created':'trending',asc:false,posted_at_from:null,posted_at_to:null,match_all_tags:true,hide_hidden_content:false,open_definition_only:true};
  return {source:'saucepan',feed,search,page,nsfw,tags,period:'24h',body,url:link?'https://saucepan.ai/api/v2/companions/'+link.id:feed==='following'?'https://saucepan.ai/api/v1/companions/following?'+new URLSearchParams({limit:'24',offset:String((page-1)*24),show_nsfw:String(nsfw)}):'https://saucepan.ai/api/v1/search#'+JSON.stringify(body),...(link&&{link})};
}
// This is the site's public text-fragment wire format, not a chat/prompt capture.
// Only content returned by the normal public/authorized endpoints is assembled.
export function saucepanText(value:any):string{
  if(typeof value==='string')return value;
  if(!value||!Array.isArray(value.fragments)||!Number.isInteger(value.mask))throw Error('Saucepan returned an unreadable text section. Nothing was saved.');
  if(value.version!==undefined&&value.version!==1)throw Error('Saucepan returned an unsupported text format. Nothing was saved.');
  if(value.fragments.length>50000)throw Error('Saucepan text section is too large.');
  const rotate=(n:number,b:number)=>(n<<b|n>>>(32-b))>>>0,mask=value.mask>>>0;
  const parts=value.fragments.flatMap((f:any)=>{
    if(typeof f?.text!=='string'||!Number.isInteger(f.key)||!Number.isInteger(f.proof))throw Error('Saucepan returned an unreadable text fragment. Nothing was saved.');
    const slot=(f.key^mask)>>>0;let hash=(2166136261^rotate(mask,7)^rotate(slot,13))>>>0;
    for(const byte of new TextEncoder().encode(f.text))hash=Math.imul(hash^byte,16777619)>>>0;
    return hash===(f.proof>>>0)?[{slot,text:f.text}]:[];
  });
  const result=parts.sort((a:any,b:any)=>a.slot-b.slot).map((p:any)=>p.text).join('');
  // The v1 format pads empty fields with decoys too. Zero valid fragments
  // therefore means empty text, as in Saucepan's own reader, not corruption.
  if(result.length>2_000_000)throw Error('Saucepan text section is too large.');return result;
}
export function createSaucepanSource(read:SourceReader){
  const lorebookPreview=createSaucepanLorebookPreview(read,saucepanText);
  let portraitCache=createBadgeCache<GalleryImage[]>(Date.now,2,64);
  async function unlockedPortraits(value:unknown,includeNsfw:boolean,foreground:boolean){
    const id=uuid(value),cache=portraitCache;
    const rows=await cache(id,async()=>{
      const result=await read.json('/api/v1/companions/unlocked-portraits-batch','POST',{companion_ids:[id]});
      const item=Array.isArray(result?.items)?result.items.find((row:any)=>row?.companion_id===id):null;
      if(!Array.isArray(item?.portraits))throw Error('Saucepan did not return the requested portrait list.');
      return portraitImages(item.portraits,true);
    },foreground);
    if(cache!==portraitCache)throw Error('Saucepan access changed. Retry the gallery.');
    return rows?.filter(p=>includeNsfw||!p.nsfw)??null;
  }
  async function detail(value:unknown){const id=uuid(value),result=await read.json('/api/v2/companions/'+id);if(!result?.companion||!text(result.companion.name||result.companion.display_name))throw Error('Saucepan did not return this companion.');return {id,meta:result.companion};}
  function greetings(meta:any){return (meta.starting_scenarios_fragments||[]).map((s:any)=>({locked:s.is_locked===true,text:s.is_locked===true||!s.message?'':saucepanText(s.message)}));}
  return {
    lorebookPage:lorebookPreview.page,
    async lorebooks(value:unknown){return saucepanLorebookPresence((await detail(value)).meta);},
    clearGalleryCache(){portraitCache=createBadgeCache<GalleryImage[]>(Date.now,2,64);},
    async hasGallery(value:unknown,cover:unknown,includeNsfw:boolean){
      const rows=await unlockedPortraits(value,includeNsfw,false);
      return rows===null?null:extraGallery(rows,cover,true);
    },
    async gallery(value:unknown,includeNsfw:boolean){
      return (await unlockedPortraits(value,includeNsfw,true))??[];
    },
    async browse(input:any){const opts=saucepanRequest(input);
      let data;
      if(opts.link){
        const {id,meta}=await detail(opts.link.id);
        if(meta.id!=null&&uuid(meta.id)!==id)throw Error('Saucepan returned a different companion.');
        data={companions:[{...meta,id}],total_count:1};
      }else data=opts.feed==='following'?await read.json(new URL(opts.url).pathname+new URL(opts.url).search):await read.json('/api/v1/search','POST',opts.body);
      if(!Array.isArray(data?.companions))throw Error('Saucepan returned an unexpected catalog response.');const cards=data.companions.slice(0,24).flatMap((c:any)=>{try{const id=uuid(c.id),portraits=listedPortraits(c,opts.nsfw);
      const hasGallery=extraGallery(portraits.visible,portraits.cover,true);
      return [{id,path:id,hasGallery,galleryLookupId:portraits.incomplete&&!hasGallery?id:undefined,url:'https://saucepan.ai/companion/'+id,name:text(c.display_name||c.name),creator:text(c.author_handle),description:text(c.short_description),avatar:saucepanImage(c.image,'card')||portraits.cover,tags:catalogTags(c.tags,c.fandom_tags),tagsKnown:true,nsfw:contentRating(c.sus,c.very_sus),hasLorebook:saucepanLorebookPresence(c)}];}catch{return [];}});return {...opts,cards:opts.feed==='following'&&!opts.link?followingText(cards,opts.search):cards,hasMore:opts.page<500&&data.companions.length>0&&(Number.isFinite(data.total_count)&&data.total_count>=0?data.total_count>opts.page*24:data.companions.length>=24)};},
    async info(value:unknown,includeNsfw=false){const {id,meta}=await detail(value);
      let lorebooks:any[]|undefined=meta.lorebook_count===0?[]:undefined,lorebookNotice='';
      if(Number(meta.lorebook_count)>0){try{const result=await lorebookPreview.list(id);lorebooks=result.lorebooks.length||!result.notice?result.lorebooks:undefined;lorebookNotice=result.notice;}catch(error){lorebooks=undefined;lorebookNotice='The attached lorebook list could not be loaded. '+((error as Error).message||'Retry the card preview.');}}
      const starting=Array.isArray(meta.starting_scenarios_fragments)?meta.starting_scenarios_fragments:[];
      const listed=listedPortraits(meta,includeNsfw);
      let visible=listed.visible,galleryId:string|undefined;
      if(listed.incomplete){
        const known=portraitCache.peek(id);
        if(known===null)galleryId=id;
        else visible=[...visible,...known.filter(p=>includeNsfw||!p.nsfw)];
      }
      const cover=listed.cover||visible[0]?.url||null,coverKey=imageKey(cover);
      const seen=new Set<string>();
      const gallery:GalleryImage[]=[];
      for(const image of visible){
        const key=imageKey(image.url);if(seen.has(key))continue;seen.add(key);
        if(key===coverKey)gallery.unshift({...image,label:image.label||'Main portrait'});
        else gallery.push(image);
      }
      const hasGallery=extraGallery(gallery,cover,true);
      return {lorebooks,lorebookNotice,gallery:hasGallery?gallery:[],hasGallery,galleryId,source:'saucepan',url:'https://saucepan.ai/companion/'+id,name:text(meta.display_name||meta.name),creator:text(meta.author_handle),avatar:cover,tagline:text(meta.short_description).slice(0,1000),descriptionIsListingExcerpt:!meta.full_description_fragments,descriptionHtml:pageHtml(meta.full_description_fragments?saucepanText(meta.full_description_fragments):meta.short_description),tags:pageTags(meta.tags,meta.fandom_tags),...pageGreetingInfo(starting.slice(0,30).map((s:any,i:number)=>({title:text(s.title)||`Starting scenario ${i+1}`,locked:s.is_locked===true,text:s.is_locked===true||!s.message?'':saucepanText(s.message)})),Math.max(starting.length,Number.isSafeInteger(meta.scenario_count)?meta.scenario_count:0)),stats:pageStats({Favorites:meta.favorite_count,Chats:meta.chat_count,Lorebooks:meta.lorebook_count}),definitionPublic:meta.open_definition===true,notice:meta.open_definition===false?'The creator has locked this definition. It cannot be imported.':''};},
    async extract(value:unknown){
      const {id,meta}=await detail(value);
      if(meta.open_definition!==true)throw Error('This Saucepan definition is locked or unavailable. Nothing was saved.');
      const definition=await read.json('/api/v1/companion/definition?companion_id='+id);
      if(!Array.isArray(definition?.sections))throw Error('Saucepan did not return the definition sections. Nothing was saved.');
      const sections=new Map<string,string>();for(const s of definition.sections){if(text(s?.title)&&s.content)sections.set(s.title,saucepanText(s.content));}
      const starting=meta.starting_scenarios_fragments??[];
      if(!Array.isArray(starting)||starting.some((s:any)=>!s||(!s.is_locked&&s.message==null)))throw Error('Saucepan omitted the text of a greeting. Retry the extraction before saving.');
      const g=greetings(meta);if(meta.locked_starting_message||g.some((s:any)=>s.locked)||Number(meta.scenario_count)>g.length)throw Error('Saucepan did not provide every greeting. Sign in and check this companion’s access before trying again. Nothing was saved.');
      const notes:string[]=[];
      if(Number(meta.lorebook_count)>0)notes.push('This companion has '+meta.lorebook_count+' attached Saucepan lorebook(s). They are not included in the definition download.');
      if(meta.has_playbook)notes.push('Saucepan playbooks require its own chat engine and are not included.');
      const data={name:meta.name||meta.display_name,description:sections.get('Companion Core'),first_mes:g[0]?.text||'',alternate_greetings:g.slice(1).map((s:any)=>s.text),mes_example:sections.get('Example Dialogue'),system_prompt:sections.get('Advanced Prompt'),post_history_instructions:sections.get('Response Formatting Instructions'),creator_notes:meta.full_description_fragments?saucepanText(meta.full_description_fragments):'',creator:meta.author_handle,tags:meta.tags,extensions:{saucepan:{id,definitionSections:Object.fromEntries(sections),greetingTitles:(meta.starting_scenarios_fragments||[]).map((s:any)=>text(s.title))}}};
      const portraits=portraitImages(meta.portraits,meta.unlocked_portraits===true),cover=saucepanCover(meta,portraits);
      const card=directCard('saucepan',id,'https://saucepan.ai/companion/'+id,data,[],notes);
      card.siteTitle=text(meta.display_name).trim()||text(meta.name).trim();
      card.mediaCoverUrl=cover;
      return finishCard(card,cover,read.avatar);
    }
  };
}
