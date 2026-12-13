import {favoriteRequest,type CardFavoriteState} from './card-favorite';
type Reply={status:number;body:string};
type Request=(url:string,init:any,limits:{timeoutMs:number;maxBytes:number})=>Promise<Reply>;
const origin='https://janitorai.com',base=origin+'/hampter/favorites/';
const limits={timeoutMs:12000,maxBytes:64*1024};
const signedOut=():CardFavoriteState=>({available:false,liked:null,count:null,message:'Sign in to JanitorAI to like cards.'});
function json(reply:Reply){
  if(reply.status<200||reply.status>=300)throw Error('JanitorAI could not confirm the like request (HTTP '+reply.status+'). Check the heart again.');
  try{return JSON.parse(reply.body);}catch{throw Error('JanitorAI returned an unreadable like response. Check the heart again.');}
}
// Confirmed from the site's favorites module and the user's Network captures.
// GET myfavorites/:id returns a boolean; writes return {} and need a fresh read.
export async function janitorFavorite(request:Request,value:unknown,desired?:unknown,beforeWrite=()=>{}):Promise<CardFavoriteState>{
  const {id,liked}=favoriteRequest('janitor',value,desired);
  const read=async()=>{
    const reply=await request(base+'myfavorites/'+id,{method:'GET',cache:'no-store',redirect:'error'},limits);
    if(reply.status===401)return null;
    const state=json(reply);
    if(typeof state!=='boolean')throw Error('JanitorAI did not confirm your like status. Check the heart again.');
    return state;
  };
  let state=await read();
  if(state===null){if(liked!==undefined)throw Error(signedOut().message);return signedOut();}
  if(liked!==undefined&&state!==liked){
    beforeWrite();
    const reply=await request(base+(liked?'favorite':'unfavorite'),{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({characterId:id})},limits);
    const result=json(reply);
    if(!result||typeof result!=='object'||Array.isArray(result)||result.error||result.success===false)throw Error('JanitorAI did not accept the like request. Check the heart again.');
    state=await read();
    if(state!==liked)throw Error('JanitorAI has not confirmed the updated like status. Check the heart again.');
  }
  let count:number|null=null;
  try{
    const data=json(await request(base+'character/'+id+'/count',{method:'GET',cache:'no-store',redirect:'error'},limits));
    if(Number.isSafeInteger(data?.favoritesCount)&&data.favoritesCount>=0)count=data.favoritesCount;
  }catch{/* An unavailable public count does not invalidate a confirmed heart. */}
  return {available:true,liked:state,count};
}

// The catalog browser remains read-only except for one explicitly requested
// heart write. Do not enable arbitrary hampter POSTs for a preview page.
export function allowedJanitorFavoriteWrite(url:string,method:string,body:string|null,id:string,liked:boolean){
  if(method!=='POST'||url!==base+(liked?'favorite':'unfavorite'))return false;
  try{const data=JSON.parse(body||'');return !!data&&Object.keys(data).length===1&&data.characterId===id;}catch{return false;}
}
