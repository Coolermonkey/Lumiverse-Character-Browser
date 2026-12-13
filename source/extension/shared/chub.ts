import {chubExpressions} from './card-media';
import {followingText} from './following';
import {characterSearch} from './character-link';
import {chubLorebookPresence} from './lorebook-presence';
import {chubAttachedBooks,chubLorebookPage,chubPreviewCard,chubLinkedBook,chubBookId} from './chub-lorebook-preview';
import {chubPath} from './direct-card';
import {assertDownload} from './download-context';
export {chubPath};
import {createHash,randomUUID} from 'node:crypto';
import type {Capture,Book} from './model';
import {pageHtml,pageTags,pageGreetingInfo,pageStats} from './page-info';
import {catalogTags,validateTagFilters,contentRating} from './tags';
const text=(value:unknown)=>typeof value==='string'?value:'';
const plain=(value:unknown)=>text(value).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
export function chubImage(value:unknown){
  try{const u=new URL(text(value));return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['images.characterhub.org','avatars.charhub.io','avatars.chub.ai','chub.ai','cdn.chub.ai'].includes(u.hostname)?u.href:null;}catch{return null;}
}
function chubCovers(node:any){
  return [...new Set([chubImage(node.avatar_url),chubImage(node.max_res_url)].filter((url):url is string=>!!url))];
}
function chubRating(node:any,tags:string[]){
  const flag=(value:unknown)=>value==='true'||value==='1'?true:value==='false'||value==='0'?false:value;
  const primary=[node.is_nsfw,node.nsfw,node.isNsfw].map(flag);
  const labels=catalogTags(tags,node.labels).map(tag=>tag.toLowerCase());
  const explicitlySafe=primary.some(v=>v===false||v===0)||labels.includes('sfw');
  return contentRating(explicitlySafe?false:null,...primary,flag(node.nsfw_image),flag(node.is_nsfl),flag(node.nsfl),labels.includes('nsfw')||labels.includes('nsfl'));
}
export function chubRequest(input:any){
  const feed=input.feed??'trending',page=input.page??1,{search,link}=characterSearch(input.search,'chub');
  if(!['trending','popular','newest','following'].includes(feed)||!Number.isInteger(page)||page<1||page>500||(link&&page!==1))throw Error('Invalid Chub browsing options.');
  const cursor=text(input.cursor);if(cursor.length>4000)throw Error('Invalid page cursor.');
  const sort=feed==='popular'?'star_count':feed==='newest'?'created_at':search?'n_favorites':'trending';
  const nsfw=input.nsfw===true,tags=validateTagFilters(input.tags,'chub');
  const params=new URLSearchParams({namespace:'characters',search,first:'20',page:String(page),sort,asc:'false',nsfw:String(nsfw),nsfl:'false',include_forks:'true'});
  if(tags.length)params.set('topics',tags.map(t=>t.value).join(','));
  if(cursor)params.set('cursor',cursor);
  return {source:'chub',feed,search,page,nsfw,tags,cursor,url:link?'https://api.chub.ai/api/characters/'+link.id+'?full=true':feed==='following'?'https://api.chub.ai/api/timeline/v1?'+new URLSearchParams({page:String(page),first:'20',count:'false',nsfw:String(nsfw),nsfl:'false',...(cursor?{cursor}:{})}):'https://api.chub.ai/search?'+params,...(link&&{link})};
}
type Readers={json:(url:string)=>Promise<any>;avatar:(url:string)=>Promise<string|null>};
export function createChubSource(read:Readers){
  let generation=0,followed:{at:number;users:Set<string>}|null=null;
  async function followedCreators(){
    if(followed&&Date.now()-followed.at<60000)return followed.users;
    const epoch=generation,started=Date.now(),profile=await read.json('https://api.chub.ai/api/account?tokens=false');
    const username=text(profile?.user_name||profile?.username);
    if(!username||username==='You')throw Error('Sign in to Chub.ai using the account menu to view Following.');
    const users=new Set<string>();
    for(let page=1;page<=20;page++){
      if(Date.now()-started>20000)throw Error('The followed-creators list took too long. Retry Following.');
      const data=await read.json('https://api.chub.ai/api/follows/'+encodeURIComponent(username)+'?page='+page);
      if(epoch!==generation)throw Error('Chub account changed. Retry Following.');
      if(!Array.isArray(data?.follows)||!Array.isArray(data?.tag_follows))throw Error('Chub did not return its followed-creators list.');
      for(const user of data.follows){const name=text(user?.username||user?.user_name);if(name)users.add(name.toLowerCase());}
      if(!data.follows.length&&!data.tag_follows.length){followed={at:Date.now(),users};return users;}
    }
    throw Error('The followed-creators list is too large to confirm in one pass. Following is unavailable for this account.');
  }
  return {
    clearFollowingCache(){generation++;followed=null;},
    lorebookPage:(path:unknown,id:unknown)=>chubLorebookPage(path,id,read.json),
    async lorebooks(value:unknown){
      const path=chubPath(value),data=await read.json('https://api.chub.ai/api/characters/'+path+'?full=true');
      if(!data?.node||!text(data.node.name))throw Error('Chub did not return the character metadata.');
      return chubLorebookPresence(data.node);
    },
    async info(value:unknown){
      const path=chubPath(value),data=await read.json('https://api.chub.ai/api/characters/'+path+'?full=true'),node=data?.node;
      chubPreviewCard(data,path);
      const def=node.definition||{};
      // Chub's public description (also mirrored as definition.description)
      // contains creator notes; the actual character definition is personality.
      return {source:'chub',lorebooks:chubAttachedBooks(data),galleryCovers:chubCovers(node),hasChatImages:chubExpressions(def.extensions),galleryId:Number.isSafeInteger(node.id)&&node.id>0?node.id:undefined,url:'https://chub.ai/characters/'+path,name:text(node.name||def.name),creator:path.split('/')[0],avatar:chubImage(node.max_res_url)||chubImage(node.avatar_url),tagline:text(node.tagline).slice(0,1000),descriptionHtml:pageHtml(text(node.description).trim()?node.description:def.description),tags:pageTags(node.topics,def.tags),...pageGreetingInfo([def.first_message??def.first_mes,...(Array.isArray(def.alternate_greetings)?def.alternate_greetings:[])].filter(g=>typeof g==='string').map(text=>({text}))),definitionHtml:pageHtml([text(def.personality),text(def.tavern_personality)].filter(Boolean).join('\n\n')),scenarioHtml:pageHtml(def.scenario),stats:pageStats({Favorites:node.n_favorites,Chats:node.nChats,Messages:node.nMessages}),definitionPublic:!!node.definition};
    },
    async browse(input:any){
      const options=chubRequest(input),data=await read.json(options.url);
      const direct=options.link?chubPreviewCard(data,options.link.id):null;
      const rawNodes=direct?[{...direct,fullPath:options.link!.id}]:data?.data?.nodes;
      const users=options.feed==='following'&&!options.link?await followedCreators():null;
      const nodes=Array.isArray(rawNodes)&&users?rawNodes.filter((node:any)=>{try{return users.has(chubPath(node?.fullPath).split('/')[0].toLowerCase())&&!node.entries&&(!node.namespace||node.namespace==='characters');}catch{return false;}}):rawNodes;
      if(!Array.isArray(nodes))throw Error('Chub returned an unexpected catalog response. Try again shortly.');
      const cards=nodes.slice(0,users?100:20).flatMap((node:any)=>{
        try{
          const path=chubPath(node.fullPath),tags=catalogTags(node.topics);
          if(!text(node.name))return [];
          const listing=text(node.description);
          // The browse reply carries up to twenty previews. Full details use the normal page limit.
          const preview=listing.slice(0,16000);
          return [{
            id:path,path,name:text(node.name),creator:path.split('/')[0],url:'https://chub.ai/characters/'+path,
            description:plain(node.tagline||listing).slice(0,900),tagline:plain(node.tagline).slice(0,1000),
            descriptionHtml:pageHtml(preview),listingTruncated:preview.length<listing.length,
            avatar:chubImage(node.avatar_url)||chubImage(node.max_res_url),galleryCovers:chubCovers(node),
            galleryProjectId:Number.isSafeInteger(node.id)&&node.id>0?node.id:undefined,
            tags,tagsKnown:true,nsfw:chubRating(node,tags),sfwListing:options.feed!=='following'&&!options.link&&!options.nsfw,hasLorebook:chubLorebookPresence(node)
          }];
        }catch{return [];}
      });
      // The site uses the top-level paging cursor. data.cursor is an internal
      // search cursor: sending it repeats/skips relevance-ranked search results.
      const cursor=options.link?'':text(options.feed==='following'?(data.cursor||data.data?.cursor):data.cursor);
      // Search count is the number of rows on this page, not a total. A full
      // page remains pageable even when count is 20 (including later pages).
      const hasMore=!options.link&&options.page<500&&rawNodes.length>0&&(cursor?cursor!==options.cursor:options.feed==='following'||rawNodes.length>=20);
      return {...options,cards:users?followingText(cards,options.search):cards,cursor,hasMore};
    },
    async extract(value:unknown):Promise<Capture>{
      const path=chubPath(value),data=await read.json('https://api.chub.ai/api/characters/'+path+'?full=true'),node=data?.node;
      chubPreviewCard(data,path);
      if(!node||!node.definition||typeof node.definition!=='object')throw Error('Chub did not return a full character definition. Nothing was saved.');
      const def=node.definition,name=text(def.name||node.name);if(!name)throw Error('This Chub card has no name.');
      // Match Lumiverse's native Chub importer field mapping.
      const character:any={name,description:text(def.personality??def.description),personality:text(def.tavern_personality),scenario:text(def.scenario),firstMessage:text(def.first_message??def.first_mes),exampleMessages:text(def.example_dialogs??def.mes_example),creatorNotes:text(def.description??def.creator_notes),creator:path.split('/')[0],systemPrompt:text(def.system_prompt),postHistoryInstructions:text(def.post_history_instructions),alternateGreetings:def.alternate_greetings??[],tags:node.topics??def.tags??[],extensions:typeof def.extensions==='object'&&!Array.isArray(def.extensions)?def.extensions:{}};
      const books:Book[]=[],notices:string[]=[];
      const makeBook=(id:string,title:string,book:any):Book|undefined=>{
        if(book==null)return;
        if(!book.entries||typeof book.entries!=='object')throw Error('A Chub lorebook has malformed entries. Nothing was saved.');
        return {id,name:text(book.name)||title,kind:'public',worldInfo:{...book,entries:book.entries}};
      };
      const embedded=makeBook('embedded',name+' lore',def.embedded_lorebook??def.character_book);if(embedded)books.push(embedded);
      const related=Array.isArray(node.related_lorebooks)?[...new Set<string>(node.related_lorebooks.map(String))]:[];
      if(related.length>20)notices.push('Only the first 20 linked lorebooks were retrieved.');
      const selected=related.slice(0,20),results:{book?:Book;notice?:string}[]=new Array(selected.length);
      let next=0,failed=false,failure:unknown;
      // Overlap only a few independent reads. Keep attachment order, stop
      // scheduling after cancellation/rate limits, and drain reads already sent.
      const worker=async()=>{
        while(!failed){
          const slot=next++;if(slot>=selected.length)return;const id=selected[slot];
          try{
            assertDownload();chubBookId('linked-'+id);
            const ref=data.nodes?.[id],linkedPath=ref?.fullPath?chubPath(String(ref.fullPath).replace(/^lorebooks\//,'')):undefined;
            const linked=await read.json('https://api.chub.ai/api/lorebooks/'+(linkedPath||id)+'?full=true');
            assertDownload();if(failed)return;
            const {definition:book}=chubLinkedBook(linked,id,linkedPath);
            const contents=book.embedded_lorebook??book.character_book??(book.entries?book:null);
            if(!contents)throw Error('Entries unavailable');
            results[slot]={book:makeBook('linked-'+id,text(ref?.name)||text(book.name)||'Linked lorebook',contents)};
          }catch(error){
            try{assertDownload();if((error as any)?.status===429)throw error;}
            catch(blocked){if(!failed){failed=true;failure=blocked;}return;}
            results[slot]={notice:'A linked lorebook could not be retrieved (reference '+id.slice(0,80)+').'};
          }
        }
      };
      await Promise.all(Array.from({length:Math.min(3,selected.length)},()=>worker()));
      if(failed)throw failure;
      for(const result of results){
        if(result.book)books.push(result.book);
        if(result.notice)notices.push(result.notice);
      }
      assertDownload();
      const avatar=chubImage(node.max_res_url)||chubImage(node.avatar_url);
      if(avatar){try{character.avatarBase64=await read.avatar(avatar);if(!character.avatarBase64)throw Error();}catch{notices.push('The avatar could not be downloaded. Card text and lore are still available.');}}
      const result:Capture={id:randomUUID(),source:'chub',siteTitle:typeof node.name==='string'?node.name.trim():undefined,sourceUrl:'https://chub.ai/characters/'+path,chubPath:path,mediaCoverUrl:chubImage(node.max_res_url)||chubImage(node.avatar_url),createdAt:Date.now(),character,books,notices,ready:true,canCapture:false,fingerprint:''};
      result.fingerprint=createHash('sha256').update(JSON.stringify(result)).digest('hex');return result;
    }
  };
}
