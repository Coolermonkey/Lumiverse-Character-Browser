import {chubGallery,type GalleryImage} from './gallery';
import {extraGallery} from './media-types';
import {createBadgeCache} from './badge-cache';

export function createChubGalleries(read:(path:string)=>Promise<any>,now=Date.now){
  let lookup=createBadgeCache<GalleryImage[]>(now,4,96);
  async function images(id:number,includeNsfw:boolean,foreground=false){
    if(!Number.isSafeInteger(id)||id<=0)throw Error('Invalid Chub gallery identifier.');
    return lookup(id+':'+includeNsfw,()=>chubGallery(id,includeNsfw,read),foreground);
  }
  return {
    clear(){lookup=createBadgeCache<GalleryImage[]>(now,4,96);},
    async hasGallery(id:number,cover:unknown,includeNsfw:boolean){
      const rows=await images(id,includeNsfw);
      return rows===null?null:extraGallery(rows,cover,true);
    },
    async gallery(id:number,cover:unknown,includeNsfw:boolean){
      const rows=await images(id,includeNsfw,true);
      return rows&&extraGallery(rows,cover)?rows:[];
    }
  };
}
