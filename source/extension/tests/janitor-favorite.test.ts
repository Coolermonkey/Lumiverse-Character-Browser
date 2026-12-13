import {test,expect} from 'bun:test';
import {janitorFavorite,allowedJanitorFavoriteWrite} from '../shared/janitor-favorite';
import {janitorFavorite as helperFavorite} from '../../helper/src/services/card-pulls/janitor-favorite';
import {favoriteRequest} from '../shared/card-favorite';
import {NativeExtractor} from '../shared/basic-engine';
import {NativeExtractor as HelperExtractor} from '../../helper/src/services/card-pulls/basic-engine';
import {createController} from '../shared/controller';
const id='11111111-1111-1111-1111-111111111111',base='https://janitorai.com/hampter/favorites/';
function fixture(){
 let liked=false;const calls:any[]=[];
 const request=async(url:string,init:any,limits:any)=>{
  calls.push({url,...init,limits});
  if(init.method==='POST'){liked=url.endsWith('/favorite');return {status:201,body:'{}'};}
  return {status:200,body:JSON.stringify(url.endsWith('/count')?{favoritesCount:liked?6:5}:liked)};
 };
 return {request,calls};
}
for(const [label,favorite]of [['extension',janitorFavorite],['helper',helperFavorite]] as const){
 test(label+': Janitor hearts read fresh status, POST exact captured payload, and verify both directions',async()=>{
  const f=fixture();
  expect(await favorite(f.request,id)).toEqual({available:true,liked:false,count:5});
  expect(await favorite(f.request,id,true)).toEqual({available:true,liked:true,count:6});
  expect(await favorite(f.request,id,false)).toEqual({available:true,liked:false,count:5});
  const posts=f.calls.filter(c=>c.method==='POST');expect(posts.map(c=>c.url)).toEqual([base+'favorite',base+'unfavorite']);
  for(const call of posts)expect(JSON.parse(call.body)).toEqual({characterId:id});
  expect(f.calls.map(c=>c.method)).toEqual(['GET','GET','GET','POST','GET','GET','GET','POST','GET','GET']);
  for(const call of f.calls){expect(call.redirect).toBe('error');expect(call.limits).toEqual({timeoutMs:12000,maxBytes:65536});if(call.method==='GET')expect(call.cache).toBe('no-store');}
 });
 test(label+': unchanged hearts do not POST; missing count remains unknown',async()=>{
  const f=fixture();await favorite(f.request,id,false);expect(f.calls.every(c=>c.method==='GET')).toBe(true);
  expect(await favorite(async url=>{if(url.endsWith('/count'))throw Error('timeout');return {status:200,body:'true'};},id)).toEqual({available:true,liked:true,count:null});
 });
 test(label+': rejects unknown status and authentication failure before any write',async()=>{
  for(const body of ['{}','null','0','"false"','[]','<html>']){
   let posts=0;await expect(favorite(async(_url,init)=>{if(init.method==='POST')posts++;return {status:200,body};},id,true)).rejects.toThrow();expect(posts).toBe(0);
  }
  const loggedOut=async()=>({status:401,body:'{}'});
  expect(await favorite(loggedOut,id)).toMatchObject({available:false,liked:null});await expect(favorite(loggedOut,id,true)).rejects.toThrow('Sign in');
  await expect(favorite(async()=>({status:403,body:'blocked'}),id)).rejects.toThrow('HTTP 403');
 });
 test(label+': empty successful write response alone never confirms a heart; failed writes are not retried',async()=>{
  let posts=0;await expect(favorite(async(_url,init)=>{if(init.method==='POST'){posts++;return {status:201,body:'{}'};}return {status:200,body:'false'};},id,true)).rejects.toThrow('not confirmed');expect(posts).toBe(1);
  posts=0;await expect(favorite(async(_url,init)=>{if(init.method==='POST'){posts++;throw Error('timeout');}return {status:200,body:'false'};},id,true)).rejects.toThrow('timeout');expect(posts).toBe(1);
 });
}
test('Janitor favorite route only admits the exact selected operation and card',()=>{
 const body=JSON.stringify({characterId:id});
 expect(favoriteRequest('janitor',id,true)).toEqual({source:'janitor',id,liked:true});
 for(const bad of ['../card','https://janitorai.com/characters/'+id,'not-a-uuid'])expect(()=>favoriteRequest('janitor',bad)).toThrow();
 expect(allowedJanitorFavoriteWrite(base+'favorite','POST',body,id,true)).toBe(true);
 for(const [url,method,data]of [[base+'unfavorite','POST',body],[base+'favorite?x=1','POST',body],[base+'favorite','DELETE',body],[base+'favorite','POST','{}'],[base+'favorite','POST',JSON.stringify({characterId:id,other:true})],['https://evil.test/hampter/favorites/favorite','POST',body]])expect(allowedJanitorFavoriteWrite(url,method,data,id,true)).toBe(false);
});
for(const [label,Engine]of [['extension',NativeExtractor],['helper',HelperExtractor]] as const){
 test(label+': dismissed heart waiting for a tab or status read cannot submit',async()=>{
  let posts=0;
  const page={route:async()=>{},unroute:async()=>{}};
  const engine=new Engine('unused',{trigger:{authedFetch:async(_page:any,_url:string,init:any)=>{
    if(init.method==='POST')posts++;
    return {status:200,body:'false'};
  }}} as any);
  (engine as any).readPage=async(_url:string,_progress:any,read:any)=>read(page);
  await expect(engine.favorite(id,true,()=>{throw Error('Dismissed');})).rejects.toThrow('Dismissed');
  expect(posts).toBe(0);
 });
 test(label+': browser grants one scoped POST, removes its route, and does not replay after browser recovery',async()=>{
  let route:any,posts=0,removed=0,admitted=0,blocked=0;
  const page={route:async(_pattern:string,fn:any)=>{route=fn;},unroute:async()=>{removed++;}};
  const engine=new Engine('unused',{trigger:{authedFetch:async(_page:any,url:string,init:any)=>{
   if(init.method!=='POST')return {status:200,body:'false'};
   posts++;const attempt=()=>route({request:()=>({url:()=>url,method:()=>init.method,postData:()=>init.body}),continue:()=>{admitted++;},abort:()=>{blocked++;}});
   await attempt();await attempt();throw Error('Page closed after send');
  }}} as any);
  (engine as any).readPage=async(_url:string,_progress:any,read:any)=>{
   try{await read(page);}catch{/* Simulate CatalogSession reopening after extraction closes. */}
   return read(page);
  };
  await expect(engine.favorite(id,true)).rejects.toThrow('interrupted');expect(posts).toBe(1);expect(admitted).toBe(1);expect(blocked).toBe(1);expect(removed).toBe(1);
 });
}
test('Janitor heart controller passes only the validated operation for the authenticated user',async()=>{
 const calls:any[]=[];const controller=createController({} as any,async(user,path,body)=>{calls.push({user,path,body});return {available:true,liked:true,count:3};});
 expect(await controller('owner','card-favorite',{source:'janitor',id,liked:true,userId:'other',url:'https://evil.test',readKey:'ignored',_client:'session'})).toMatchObject({liked:true});
 expect(calls).toEqual([{user:'owner',path:'/card-favorite',body:{source:'janitor',id,liked:true}}]);
 await controller('owner','card-favorite',{source:'janitor',id,readKey:'status',_client:'session'});
 expect(calls[1]).toEqual({user:'owner',path:'/card-favorite',body:{source:'janitor',id,readKey:'status',_client:'session'}});
 await controller('owner','card-favorite',{source:'janitor',id,liked:false,waitKey:'click',_client:'session'});
 expect(calls[2]).toEqual({user:'owner',path:'/card-favorite',body:{source:'janitor',id,liked:false,waitKey:'click',_client:'session'}});
});
