import {creatorProfile} from './creator-profile';
import {characterSearch} from './character-link';
import {janitorLorebookPresence} from './lorebook-presence';
import {janitorNetworkTarget} from './network-policy';
import {catalogTags,validateTagFilters,contentRating} from './tags';
const origin='https://janitorai.com';
export function catalogRequest(input:any={}){
  const {search,link}=characterSearch(input.search,'janitor');
  const page=input.page==null?1:Number(input.page);
  const feed=input.feed??'trending';
  const requestedPeriod=input.period??'24h';
  if(!['trending','popular','following'].includes(feed)||!['24h','week'].includes(requestedPeriod))throw Error('Choose Trending, Popular, or Following.');
  const period=feed==='popular'?'24h':requestedPeriod;
  if(!Number.isSafeInteger(page)||page<1||page>300||(link&&page!==1))throw Error('Choose a valid catalog page.');
  const nsfw=input.nsfw===true,tags=validateTagFilters(input.tags,'janitor');
  const sourceFeed=feed==='popular'?'popular':period==='week'?'trending':'trending24';
  // Match the site's Home segments; keyword searches use its corresponding sort.
  const url=new URL(search||tags.length?'/search':'/',origin);
  if(search||tags.length){url.searchParams.set('mode',nsfw?'all':'sfw');url.searchParams.set('sort',sourceFeed);url.searchParams.set('search',search);}
  else{url.searchParams.set('segment',sourceFeed);url.searchParams.set('view',nsfw?'all':'sfw');}
  const ids=tags.filter(t=>!t.value.startsWith('custom:')).map(t=>t.value),custom=tags.filter(t=>t.value.startsWith('custom:')).map(t=>t.value.slice(7));
  if(ids.length)url.searchParams.set('tag_id',ids.join(','));if(custom.length)url.searchParams.set('custom_tags',custom.join(','));
  url.searchParams.set('page',String(page));
  return {url:link?.url||(feed==='following'?'https://janitorai.com/?segment=following&page='+page+'&view='+(nsfw?'all':'sfw'):url.href),page,search,feed,period,nsfw,tags,...(link&&{link})};
}
export function catalogAvatar(value:unknown,width=320){
  if(typeof value!=='string'||!value||value.length>2048)return null;
  // JanitorAI also serves bot avatars from its named media CDN; exact host only.
  try{const url=new URL(/^https:\/\//i.test(value)?value:`https://ella.janitorai.com/bot-avatars/${encodeURIComponent(value)}?width=${width}`);return url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&(url.hostname==='janitorai.com'||url.hostname.endsWith('.janitorai.com')||url.hostname==='janitorsunite.b-cdn.net')?url.href:null;}catch{return null;}
}
export function parseCatalog(html:string,page:number){
  if(html.length>25_000_000)throw Error('The catalog response was too large. Try a narrower search.');
  for(const match of html.matchAll(/JSON\.parse\("((?:[^"\\]|\\.)*)"\)/g)){
    let store:any;try{store=JSON.parse(JSON.parse('"'+match[1]+'"'));}catch{continue;}
    if(!store||typeof store!=='object')continue;
    for(const value of Object.values(store) as any[]){
      if(!value||!Array.isArray(value.characters)||!Number.isFinite(value.pageSize))continue;
      const listed=value.characters.filter((c:any)=>c&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(c.id)&&!c.is_deleted&&!c.is_force_remove);
      const cards=listed.slice(0,100).map(janitorCatalogCard);
      const size=Math.max(1,value.pageSize),limit=value.paginationLimit||10000;
      const hasTotal=Number.isFinite(value.pageableTotalCharacters);
      const total=hasTotal?Math.max(0,value.pageableTotalCharacters):(page-1)*size+value.characters.length;
      const hasMore=page<300 && value.characters.length>0 && page*size<limit
        && (hasTotal?page*size<total:value.characters.length>=size);
      return {cards,page,total,hasMore};
    }
  }
  throw Error('JanitorAI did not provide the catalog. Use Sign in / verify access on your PC to complete any CAPTCHA, then retry.');
}
export function janitorCatalogCard(c:any){
  return {
    creatorProfileUrl:creatorProfile('janitor',c),id:c.id,name:typeof c.name==='string'?c.name.slice(0,300):'Untitled',creator:typeof c.creator_name==='string'?c.creator_name.slice(0,150):'',
    description:typeof c.description==='string'?c.description.replace(/<[^>]*>/g,' ').slice(0,1800):'',
    avatar:catalogAvatar(c.avatar),url:origin+'/characters/'+c.id,publicDefinition:c.showdefinition===true||c.showdefinition===1,
    tags:catalogTags(c.tags,c.custom_tags),tagsKnown:true,nsfw:contentRating(c.is_nsfw,c.is_image_nsfw),hasLorebook:janitorLorebookPresence(c),
  };
}
export function allowCatalogRequest(url:string,method:string,resourceType?:string){
  if(!janitorNetworkTarget(url))return false;
  // The panel loads its own thumbnails. The background catalog browser only
  // needs page data and session scripts, not a second copy of all media/fonts.
  if(['image','media','font'].includes(resourceType||''))return false;
  if(['GET','HEAD','OPTIONS'].includes(method))return true;
  const parsed=new URL(url);return parsed.protocol==='https:'&&parsed.hostname.endsWith('.supabase.co')&&parsed.pathname.startsWith('/auth/v1/');
}
