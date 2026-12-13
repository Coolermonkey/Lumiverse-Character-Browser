import {test,expect} from 'bun:test';
import {SourceAccess} from '../shared/source-access';
import {favoriteRequest,chubFavoriteDetails} from '../shared/card-favorite';
import {createController} from '../shared/controller';

const path='maker/example-card',projectId=7421;
const details=(liked=false,count=5)=>({errors:[],is_favorite:liked,node:{id:projectId,fullPath:path,projectSpace:'characters',is_favorite:liked,n_favorites:count}});
function fixture(fetcher?:(url:string,options:any)=>Promise<Response>){
 let liked=false,count=5,token:string|null='fixture-token';const calls:any[]=[],states:any[]=[];
 const access=new SourceAccess('unused',{get:async key=>{expect(key).toBe('card_pulls_chub_session');return token?JSON.stringify({token}):null;},put:async()=>{throw Error('Unexpected credential write');},accountChanged:s=>states.push(s),fetch:async(url,options)=>{
  calls.push({url,...options});
  if(fetcher)return fetcher(url,options);
  if(options.method!=='GET'){liked=options.method==='POST';count=liked?6:5;return new Response(null,{status:204});}
  return Response.json(details(liked,count));
 }});
 return {access,calls,states,setToken:(next:string|null)=>{token=next;}};
}

test('Chub favorites resolve the slug, use fixed authenticated operations, and confirm state with fresh reads',async()=>{
 const f=fixture();
 try{
  expect(await f.access.chubFavorite(path)).toEqual({available:true,liked:false,count:5});
  expect(await f.access.chubFavorite(path,true)).toEqual({available:true,liked:true,count:6});
  expect(await f.access.chubFavorite(path,false)).toEqual({available:true,liked:false,count:5});
  expect(f.calls.map(c=>c.method)).toEqual(['GET','GET','POST','GET','GET','DELETE','GET']);
  for(const call of f.calls){
   expect(call.url).toBe('https://gateway.chub.ai'+(call.method==='GET'?'/api/characters/'+path+'?full=true':'/api/favorites/'+projectId));
   expect(call.allowedOrigins).toEqual(['https://gateway.chub.ai']);expect(call.redirect).toBe('error');
   expect(call.headers.samwise).toBe('fixture-token');expect(call.headers['CH-API-KEY']).toBe('fixture-token');expect(call.headers['Cache-Control']).toBe('no-cache');
   expect(call.body).toBe(call.method==='POST'?'{}':undefined);
  }
 }finally{await f.access.close();}
});

test('Chub preserves an already matching favorite without sending a redundant write',async()=>{
 const f=fixture();try{
  expect(await f.access.chubFavorite(path,false)).toMatchObject({liked:false});expect(f.calls.map(c=>c.method)).toEqual(['GET']);
  await f.access.chubFavorite(path,true);const before=f.calls.length;
  expect(await f.access.chubFavorite(path,true)).toMatchObject({liked:true});expect(f.calls.slice(before).map(c=>c.method)).toEqual(['GET']);
 }finally{await f.access.close();}
});

test('Chub rejects unsupported identifiers and signed-out writes before contacting the site',async()=>{
 const f=fixture();f.setToken(null);
 try{
  expect(await f.access.chubFavorite(path)).toMatchObject({available:false,liked:null});
  await expect(f.access.chubFavorite(path,true)).rejects.toThrow('Sign in');
  for(const bad of [projectId,'7421','../account','maker/..','https://chub.ai/characters/'+path,path+'?id=3',path+'#x',path+'/extra','maker/%2f'])await expect(f.access.chubFavorite(bad,true)).rejects.toThrow();
  await expect(f.access.chubFavorite(path,'true')).rejects.toThrow();expect(f.calls).toHaveLength(0);
  expect(favoriteRequest('chub','characters/'+path,true)).toEqual({source:'chub',id:path,liked:true});
  for(const source of ['janitor','datacat','https://gateway.chub.ai'])expect(()=>favoriteRequest(source,path,true)).toThrow();
 }finally{await f.access.close();}
});

test('Chub state validation never guesses unliked or accepts another card/project',()=>{
 for(const modify of [
  (d:any)=>{delete d.is_favorite;delete d.node.is_favorite;},
  (d:any)=>{d.is_favorite='false';},(d:any)=>{d.node.is_favorite=null;},(d:any)=>{d.node.is_favorite=true;},
  (d:any)=>{d.node.id='7421';},(d:any)=>{d.node.id=0;},(d:any)=>{d.node.id=Number.MAX_SAFE_INTEGER+1;},
  (d:any)=>{d.node.fullPath='someone/another-card';},(d:any)=>{d.node.projectSpace='lorebooks';},
  (d:any)=>{d.errors=['Denied'];},(d:any)=>{d.success=false;},
 ]){const d=details();modify(d);expect(()=>chubFavoriteDetails(d,path)).toThrow('confirm');}
 expect(()=>chubFavoriteDetails(details(),path,projectId+1)).toThrow('confirm');
 const top=details();delete (top.node as any).is_favorite;expect(chubFavoriteDetails(top,path).state.liked).toBe(false);
 const inside=details();delete (inside as any).is_favorite;expect(chubFavoriteDetails(inside,path).state.liked).toBe(false);
 expect(chubFavoriteDetails(details(true,-1),path)).toEqual({projectId,state:{available:true,liked:true,count:null}});
});

test('Chub stops on rejected requests without retrying writes or falling back to another host',async()=>{
 for(const stage of ['read','write'])for(const status of [401,403,429,500,307]){
  const f=fixture(async(_url,o)=>stage==='read'||o.method!=='GET'?new Response(null,{status}):Response.json(details()));
  try{
   await expect(f.access.chubFavorite(path,true)).rejects.toThrow();
   expect(f.calls.map(c=>c.method)).toEqual(stage==='read'?['GET']:['GET','POST']);
   expect(f.states.map(s=>s.state)).toEqual(status===401?['expired']:[]);
  }finally{await f.access.close();}
 }
});

test('an uncertain Chub write is never replayed, and a later status check can confirm its result',async()=>{
 let liked=false;
 const f=fixture(async(_url,o)=>{if(o.method==='POST'){liked=true;throw Error('Connection lost after commit');}return Response.json(details(liked));});
 try{
  await expect(f.access.chubFavorite(path,true)).rejects.toThrow('Check the like status');
  expect(await f.access.chubFavorite(path)).toMatchObject({liked:true});expect(f.calls.map(c=>c.method)).toEqual(['GET','POST','GET']);
 }finally{await f.access.close();}
});

test('Chub rejects unconfirmed, malformed or mismatched readback without another mutation',async()=>{
 for(const kind of ['old-state','unreadable','different-project','different-path','missing-state','write-error','write-errors']){
  let reads=0;
  const f=fixture(async(_url,o)=>{
   if(o.method!=='GET')return Response.json(kind==='write-error'?{success:false}:kind==='write-errors'?{errors:['Rejected']}:{});
   if(++reads===1)return Response.json(details());
   if(kind==='unreadable')return new Response('<html>Blocked</html>');
   const data=details(kind!=='old-state');
   if(kind==='different-project')data.node.id++;
   if(kind==='different-path')data.node.fullPath='other/card';
   if(kind==='missing-state'){delete (data as any).is_favorite;delete (data.node as any).is_favorite;}
   return Response.json(data);
  });
  try{await expect(f.access.chubFavorite(path,true)).rejects.toThrow();expect(f.calls.map(c=>c.method)).toEqual(kind.startsWith('write-')?['GET','POST']:['GET','POST','GET']);}finally{await f.access.close();}
 }
});

test('Chub account switches invalidate pending reads and prevent writes on the previous account',async()=>{
 for(const point of ['read','write','readback']){
  let reads=0;
  const f=fixture(async(_url,o)=>{
   if(o.method==='GET'){reads++;if(point==='read'||point==='readback'&&reads===2)f.setToken('other-account');return Response.json(details(reads===2));}
   if(point==='write')f.setToken('other-account');return Response.json({});
  });
  try{await expect(f.access.chubFavorite(path,true)).rejects.toThrow('account changed');expect(f.calls.map(c=>c.method)).toEqual(point==='read'?['GET']:point==='write'?['GET','POST']:['GET','POST','GET']);expect(f.states).toEqual([]);}finally{await f.access.close();}
 }
 const f=fixture(async()=>{f.setToken('other-account');return new Response(null,{status:401});});
 try{await expect(f.access.chubFavorite(path)).rejects.toThrow('account changed');expect(f.states).toEqual([]);}finally{await f.access.close();}
});

test('Chub shutdown during the initial read prevents a subsequent mutation',async()=>{
 let finish!:(r:Response)=>void;
 const f=fixture(()=>new Promise(r=>finish=r));
 const pending=f.access.chubFavorite(path,true);
 while(!finish)await Promise.resolve();
 await f.access.close();finish(Response.json(details()));await expect(pending).rejects.toThrow('shutting down');expect(f.calls.map(c=>c.method)).toEqual(['GET']);
});

test('Chub favorite routing keeps the requesting user and strips client URLs, tokens and numeric IDs',async()=>{
 const calls:any[]=[];
 const dispatch=createController({} as any,async(user,route,body)=>{calls.push({user,route,body});return {available:true,liked:true,count:6};});
 await dispatch('owner','card-favorite',{source:'chub',id:path,liked:true,userId:'other',projectId:1,url:'https://evil.test',token:'do-not-forward'});
 await dispatch('second-owner','card-favorite',{source:'chub',id:'characters/'+path});
 expect(calls).toEqual([{user:'owner',route:'/card-favorite',body:{source:'chub',id:path,liked:true}},{user:'second-owner',route:'/card-favorite',body:{source:'chub',id:path}}]);
 await expect(dispatch('owner','card-favorite',{source:'chub',id:projectId,liked:true})).rejects.toThrow();expect(calls).toHaveLength(2);
});
