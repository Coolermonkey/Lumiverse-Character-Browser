const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const origins:Record<string,string>={janitor:'https://janitorai.com',chub:'https://chub.ai',saucepan:'https://saucepan.ai',datacat:'https://datacat.run'};
const text=(v:unknown)=>typeof v==='string'?v.trim():'';
// Only the credited author on this card; never derive a byline from notes or the signed-in account.
export function janitorCreatorName(meta:any):string{
  for(const value of [meta?.creator_name,meta?.creator?.username]){
    const name=text(value).replace(/^@+/,'').trim();
    if(name)return name;
  }
  return '';
}
function handle(value:unknown){
  const name=text(value).replace(/^@/,'');
  return /^[\p{L}\p{M}\p{N}_.~-]{1,150}$/u.test(name)&&name!=='.'&&name!=='..'?name:'';
}

export function isAnonymousChubCreator(meta:any):boolean{
  if(!meta)return false;
  const owner=text(meta.path||meta.fullPath).replace(/^characters\//,'').split('/')[0];
  return [text(meta.creator),owner].some(name=>name.replace(/^@+/,'').toLowerCase()==='anonymous');
}

// Accept a source-supplied link only if it identifies a profile on that source.
export function creatorProfile(source:string,meta:any):string|null{
  const origin=origins[source];
  if(!origin||!meta)return null;
  if(source==='chub'&&isAnonymousChubCreator(meta))return null;
  const supplied=text(meta.creatorProfileUrl||meta.creator_profile_url);
  if(supplied)try{
    const u=new URL(supplied,origin);
    const parts=u.pathname.replace(/\/$/,'').slice(1).split('/');
    if(u.origin===origin&&!u.username&&!u.password){
      const [section,key,id]=parts;
      if(parts.length===2&&((source==='janitor'&&section==='profiles'||source==='datacat'&&section==='user')&&uuid.test(key)||
        (source==='chub'&&section==='users'||source==='saucepan'&&section==='u')&&handle(decodeURIComponent(key)))||
        parts.length===3&&source==='datacat'&&section==='creators'&&['janitor','sauce'].includes(key)&&uuid.test(id)){
        return origin+u.pathname;
      }
    }
  }catch{}
  if(source==='janitor'){
    const id=text(meta.creator_id||meta.creator?.id||meta.creatorId||meta.user_id);
    return uuid.test(id)?origin+'/profiles/'+id:null;
  }
  if(source==='datacat'){
    const raw=text(meta.creatorId||meta.creator_id||meta.sourceCreatorId||meta.source_creator_id);
    const [prefix,id]=raw.includes(':')?raw.split(':',2):['',raw];
    if(!uuid.test(id)||raw.split(':').length>2)return null;
    const kind=(prefix||text(meta.sourceKind||meta.source_kind||meta.primary_content_source_kind)||'janitor').toLowerCase();
    if(['datacat','original','direct','direct_upload'].includes(kind))return origin+'/user/'+id;
    if(['saucepan','sauce'].includes(kind))return origin+'/creators/sauce/'+id;
    return ['janitor','janitorai'].includes(kind)?origin+'/creators/janitor/'+id:null;
  }
  const name=handle(source==='chub'?(text(meta.path).split('/')[0]||meta.creator):meta.author_handle||meta.creator);
  return name?origin+(source==='chub'?'/users/':'/u/')+encodeURIComponent(name):null;
}
