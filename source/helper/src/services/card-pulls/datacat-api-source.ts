import {DatacatClient} from './datacat-api';
import {createDatacatSource} from './datacat';

// Adapt the documented camelCase models to Character Browser' shared card renderer.
// Missing website-only fields remain missing; ordinary card previews never download files; explicit lorebook reads use the authorized export.
export function datacatApiCharacter(c:any){
  return {...c,characterId:c.id,creatorName:c.creator?.name,creator_name:c.creator?.name,
    creator_id:c.creator?.ref||c.creator?.id,creator_ref:c.creator?.ref,chat_name:c.chatName,
    creatorProfileUrl:c.creator?.id&&c.creator?.sourceKind==='janitor'?'https://datacat.run/creators/janitor/'+c.creator.id:undefined,
    primary_content_source_kind:c.sourceKind,isNsfw:c.nsfw,
    avatarDisplayUrl:c.image?.url||c.avatarUrl,
    stats:{...c.stats,chat:c.stats?.chats,message:c.stats?.messages}};
}
export function createDatacatApiSource(client:DatacatClient,avatar:(url:string)=>Promise<string>){
  let capabilities:Promise<any>|undefined;
  const limits=()=>capabilities??=client.read('/capabilities').catch(error=>{capabilities=undefined;throw error;});
  const source=createDatacatSource({avatar,json:async(path)=>{
    const url=new URL(path,'https://datacat.run');
    if(url.pathname==='/api/characters/recent-public'){
      const caps=await limits(),params=new URLSearchParams();
      const pageSize=Math.max(1,Math.min(24,Number(caps.paging?.maxPageSize)||24));
      for(const key of ['search','tagIds','sort']){const value=url.searchParams.get(key);if(value)params.set(key,key==='search'?value.slice(0,120):value);}
      params.set('limit',String(pageSize));params.set('offset',String(Number(url.searchParams.get('offset')||0)/24*pageSize));
      const result=await client.read('/characters?'+params);
      if(!Array.isArray(result.characters)||typeof result.paging?.hasMore!=='boolean')throw Error('Datacat returned an unexpected catalog response.');
      const minimum=Number(url.searchParams.get('minTotalTokens')||0);
      const characters=result.characters.flatMap((c:any)=>{
        client.remember(c);
        if(minimum>0&&(!Number.isFinite(c.totalTokens)||c.totalTokens<minimum))return [];
        return [datacatApiCharacter(c)];
      });
      return {success:true,characters,rawCount:result.characters.length,hasMore:result.paging.hasMore};
    }
    const match=/^\/api\/characters\/([a-f0-9-]{36})$/i.exec(url.pathname);
    if(!match)throw Error('Unsupported Datacat preview request.');
    const result=await client.profile(match[1]);
    if(!result.character||result.character.id!==match[1])throw Error('Datacat did not return this card.');
    client.remember(result.character);
    return {...result,character:datacatApiCharacter(result.character)};
  }},async id=>{const result=await client.transfer(id);return {...result,meta:datacatApiCharacter(result.meta)};},id=>client.transfer(id,{portrait:false}));
  return source;
}
