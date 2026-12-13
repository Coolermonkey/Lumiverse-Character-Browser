export enum CardMedia { None=0, Gallery=1, Chat=2, Both=3, Page=4 }

export function mediaLabel(media:number){
  const types:string[]=[];
  if(media&CardMedia.Gallery)types.push('Gallery images');
  if(media&CardMedia.Chat)types.push('Chat images');
  if(media&CardMedia.Page)types.push('Page artwork');
  return media===CardMedia.Both?'Gallery and chat images':types.join(' · ');
}

export function imageKey(value:unknown,base?:string){
  if(typeof value!=='string'||!value.trim()||/^#/.test(value.trim()))return '';
  try{
    const url=new URL(value,base);
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return '';
    url.hash='';
    // Datacat can issue a fresh signature for the same published media asset.
    if(['https://datacat.run','https://media.datacat.run'].includes(url.origin)&&/^\/api\/media\/[\w-]+\/[\da-f-]{36}\/view$/i.test(url.pathname))url.searchParams.delete('token');
    for(const size of ['width','height','quality'])url.searchParams.delete(size);
    if(url.hostname==='saucepan.ai')url.pathname=url.pathname.replace(/^(\/cdn\/[^/]+)\/(?:card|highres)$/,'$1');
    return url.href;
  }catch{return '';}
}

export function extraGallery(images:unknown,cover:unknown,requireKnownCoverForSingle=false){
  if(!Array.isArray(images)||!images.length)return false;
  const covers=new Set((Array.isArray(cover)?cover:[cover]).map(value=>imageKey(value)).filter(Boolean));
  if(requireKnownCoverForSingle&&!covers.size){
    const keys=new Set(images.filter(item=>!item?.isCover).map(item=>imageKey(item?.url)).filter(Boolean));
    return keys.size>1;
  }
  return images.some(item=>{
    const url=imageKey(item?.url);
    return !item?.isCover&&!!url&&!covers.has(url);
  });
}
