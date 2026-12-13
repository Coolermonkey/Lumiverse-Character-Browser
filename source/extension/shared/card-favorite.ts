import {chubPath,uuid} from './direct-card';

export type CardFavoriteState={available:boolean;liked:boolean|null;count:number|null;message?:string};
export function favoriteRequest(source:unknown,id:unknown,liked?:unknown){
  if(source!=='saucepan'&&source!=='chub'&&source!=='janitor')throw Error('Liking is not available for this site yet.');
  if(liked!==undefined&&typeof liked!=='boolean')throw Error('Choose whether to like this card.');
  return {source,id:source==='chub'?chubPath(id):uuid(id),liked:liked as boolean|undefined};
}
export function saucepanFavoriteState(data:any,id:string):CardFavoriteState{
  const card=data?.companion;
  if(!card||card.id!==id||typeof card.is_favorited!=='boolean')throw Error('Saucepan did not confirm your like status. Try checking again.');
  return {available:true,liked:card.is_favorited,count:Number.isSafeInteger(card.favorite_count)&&card.favorite_count>=0?card.favorite_count:null};
}

// Chub's card read binds the public path to the numeric project used by its
// favorite endpoint. Never accept an unrelated project ID from the frontend.
export function chubFavoriteDetails(data:any,path:string,expectedProjectId?:number):{projectId:number;state:CardFavoriteState}{
  const fail=()=>{throw Error('Chub did not confirm your like status. Try checking again.');};
  const node=data?.node;
  if(data?.error||data?.success===false||(Array.isArray(data?.errors)?data.errors.length:data?.errors))return fail();
  if(!node||!Number.isSafeInteger(node.id)||node.id<1||expectedProjectId!==undefined&&node.id!==expectedProjectId)return fail();
  if(typeof node.fullPath!=='string'||node.projectSpace!=null&&node.projectSpace!=='characters')return fail();
  try{if(chubPath(node.fullPath)!==chubPath(path))return fail();}catch{return fail();}
  const top=data.is_favorite,inside=node.is_favorite;
  if(top!==undefined&&typeof top!=='boolean'||inside!==undefined&&typeof inside!=='boolean')return fail();
  if(typeof top!=='boolean'&&typeof inside!=='boolean'||typeof top==='boolean'&&typeof inside==='boolean'&&top!==inside)return fail();
  return {projectId:node.id,state:{available:true,liked:typeof top==='boolean'?top:inside,count:Number.isSafeInteger(node.n_favorites)&&node.n_favorites>=0?node.n_favorites:null}};
}
