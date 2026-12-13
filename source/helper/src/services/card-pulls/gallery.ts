import {publicImage,text} from './direct-card';

export type GalleryImage={url:string;label:string;nsfw?:boolean;isCover?:boolean};

export function uniqueImages(images:GalleryImage[]):GalleryImage[]{
  const seen=new Set<string>();
  return images.filter(image=>{
    if(seen.has(image.url))return false;
    seen.add(image.url);return true;
  });
}

export async function chubGallery(id:unknown,includeNsfw:boolean,read:(path:string)=>Promise<any>){
  if(typeof id!=='number'||!Number.isSafeInteger(id)||id<=0)throw Error('Invalid Chub gallery identifier.');
  // Match the character page's 48-image gallery request.
  const data=await read('gallery/project/'+id+'?limit=48&count=false');
  if(!Array.isArray(data?.nodes))throw Error('Chub did not return a readable gallery.');
  const hosts=['images.characterhub.org','avatars.charhub.io','avatars.chub.ai','cdn.chub.ai','chub.ai'];
  return uniqueImages(data.nodes.slice(0,48).flatMap((row:any)=>{
    // The public project feed is the card page's gallery. An image can belong
    // to that gallery even when its separate publication flag is false.
    if(!row||row.is_failed===true||row.is_done===false||(!includeNsfw&&row.nsfw_image))return [];
    const url=publicImage(row.primary_image_path||row.image_path||row.url,hosts);
    return url?[{url,label:text(row.name).trim().slice(0,120)}]:[];
  }));
}

export function datacatGallery(meta:any,cover:string|null):GalleryImage[]{
  const upload=meta.directUpload??meta.direct_upload;
  const assets=meta.directUploadMediaAssets??meta.direct_upload_media_assets??upload?.mediaAssets??upload?.media_assets;
  if(!Array.isArray(assets))return [];
  const images:GalleryImage[]=cover?[{url:cover,label:'Main portrait'}]:[];
  for(const asset of assets.slice(0,200)){
    if(!asset||asset.is_private===true||asset.isPrivate===true||asset.is_locked===true||asset.isLocked===true)continue;
    const isCover=typeof asset.role==='string'&&asset.role.trim().toLowerCase()==='avatar';
    if(cover&&isCover)continue;
    for(const value of [asset.mediaViewUrl,asset.media_view_url,asset.url,asset.largeUrl,asset.large_url,asset.mediumUrl,asset.medium_url,asset.originalUrl,asset.original_url]){
      if(typeof value!=='string')continue;
      const url=publicImage(value.startsWith('/')&&!value.startsWith('//')?'https://datacat.run'+value:value,['datacat.run','media.datacat.run']);
      if(!url||!/^\/api\/media\/[\w-]+\/[\da-f-]{36}\/view$/i.test(new URL(url).pathname))continue;
      images.push({url,isCover,label:text(asset.label||asset.name).slice(0,120),nsfw:!!(asset.isNsfw||asset.is_nsfw||asset.nsfw)});break;
    }
  }
  return uniqueImages(images);
}

