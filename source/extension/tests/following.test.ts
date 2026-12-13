import {test,expect} from 'bun:test';
import {catalogRequest} from '../shared/catalog';
import {chubRequest,createChubSource} from '../shared/chub';
import {saucepanRequest,createSaucepanSource} from '../shared/saucepan';
import {SourceAccess,allowedSourcePath} from '../shared/source-access';
import {catalogCacheKey} from '../shared/character-link';
import {followingText,janitorFollowingUrl,janitorFollowingRows} from '../shared/following';
import {NativeExtractor} from '../shared/basic-engine';
import {readerHeight} from '../src/reader-layout';
const id='11111111-2222-3333-4444-555555555555';
test('Following keeps public feeds, filters and page caches distinct',()=>{
 for(const request of [catalogRequest,chubRequest,saucepanRequest]){
  const a=request({feed:'following',search:'harbor'}),b=request({feed:'following',search:'forest'});
  expect(a.feed).toBe('following');expect(catalogCacheKey(a)).not.toBe(catalogCacheKey(b));
  expect(catalogCacheKey(a)).not.toBe(catalogCacheKey(request({feed:'popular'})));
  expect(catalogCacheKey(a)).not.toBe(catalogCacheKey(request({feed:'following',page:2,search:'harbor'})));
 }
 const url=new URL(janitorFollowingUrl(2,true));expect(url.searchParams.get('following')).toBe('true');expect(url.searchParams.has('sort')).toBe(false);
 expect(janitorFollowingRows({data:[{}],size:1,total:3},1).hasMore).toBe(true);
 expect(()=>janitorFollowingRows({error:'denied'},1)).toThrow();
 expect(followingText([{name:'Harbor'},{name:'Forest'}],'HARBOR')).toEqual([{name:'Harbor'}]);
});
test('Janitor follows use authenticated reads, and never fall back to public cards',async()=>{
 const engine=new NativeExtractor('unused') as any,urls:string[]=[];let status=200,mode='ok';
 engine.readPage=async(_url:any,_progress:any,read:any)=>read({});
 engine.probeProfile=async()=>({state:'signed_in'});
 engine.modules={trigger:{authedFetch:async(_page:any,url:string)=>{urls.push(url);return {status,body:JSON.stringify(mode==='ok'?{data:[{id,name:'Harbor',creator_name:'Creator'}],size:1,total:2}:{error:'missing'})};}}};
 expect(await engine.browse({feed:'following'},()=>{})).toMatchObject({hasMore:true,cards:[{id,name:'Harbor'}]});
 expect(urls).toHaveLength(1);expect(urls[0]).toContain('following=true');
 status=401;await expect(engine.browse({feed:'following'},()=>{})).rejects.toThrow('Sign in');
 status=200;mode='invalid';await expect(engine.browse({feed:'following'},()=>{})).rejects.toThrow('Following feed');
});
test('Saucepan follows use the dedicated paged GET and filter keywords locally',async()=>{
 const calls:any[]=[];const api=createSaucepanSource({avatar:async()=>null,json:async(...args:any[])=>{calls.push(args);return {companions:[{id,name:'Harbor',author_handle:'Creator'}],total_count:72};}});
 const result=await api.browse({feed:'following',page:2,search:'forest'});
 expect(calls[0][0]).toBe('/api/v1/companions/following?limit=24&offset=24&show_nsfw=false');
 expect(result.cards).toHaveLength(0);expect(result.hasMore).toBe(true);
 expect(allowedSourcePath('saucepan',calls[0][0])).toBe(true);
 expect(allowedSourcePath('saucepan',calls[0][0],'POST')).toBe(false);
});
test('Following requests require saved credentials before network activity',async()=>{
 const calls:any[]=[];const access=new SourceAccess('unused',{get:async()=>null,put:async()=>{},fetch:async(...args:any[])=>{calls.push(args);return Response.json({});}});
 await expect(access.chubJson(chubRequest({feed:'following'}).url)).rejects.toThrow('Sign in');
 await expect(access.json('saucepan','/api/v1/companions/following?limit=24')).rejects.toThrow('Sign in');
 expect(calls).toEqual([]);
});
test('Chub excludes tag-only timeline matches and noncharacters; advances even with no matching creators',async()=>{
 const calls:string[]=[];let creator='alice';
 const api=createChubSource({avatar:async()=>null,json:async url=>{
  calls.push(url);
  if(url.includes('/account?'))return {user_name:'tester'};
  if(url.includes('/follows/'))return {follows:url.endsWith('page=1')?[{username:creator}]:[],tag_follows:[]};
  return {data:{nodes:[{fullPath:'alice/card',name:'Harbor'},{fullPath:'bob/card',name:'Tag-only hit'},{fullPath:'alice/lorebook',name:'Not a card',namespace:'lorebooks'}]},cursor:'next'};
 }});
 const first=await api.browse({feed:'following'});expect(first.cards.map(c=>c.name)).toEqual(['Harbor']);expect(first.hasMore).toBe(true);
 const count=calls.length;await api.browse({feed:'following',search:'forest'});expect(calls.length-count).toBe(1);
 api.clearFollowingCache();creator='nobody';const next=await api.browse({feed:'following'});expect(next.cards).toHaveLength(0);expect(next.hasMore).toBe(true);
});
test('Chub malformed follow lists fail instead of showing the public timeline',async()=>{
 const api=createChubSource({avatar:async()=>null,json:async url=>url.includes('/account?')?{user_name:'tester'}:url.includes('/follows/')?{}:{data:{nodes:[]}}});
 await expect(api.browse({feed:'following'})).rejects.toThrow('followed-creators list');
});
test('Reader height reserves space at normal and enlarged UI scales',()=>{
 for(const height of [320,560,900])for(const scale of [1,1.5,2])expect(readerHeight(height,scale)*scale).toBeLessThan(height);
 expect(readerHeight(1200)).toBe(900);
});
