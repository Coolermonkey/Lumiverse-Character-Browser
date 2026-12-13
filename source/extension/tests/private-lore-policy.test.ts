import {test,expect} from 'bun:test';
import policy from '../shared/public-lore/policy.js';
import {extractPublicBooks,publicCopies} from '../shared/public-lore/recovery';
import {collectPublicLore} from '../shared/public-lore/collect';
import vendor from '../shared/vendor/publiclore.js';

const entry={content:'Synthetic test lore.',key:['Lantern'],disable:true};
const privateMeta={scripts:[{id:'book',title:'Test book',type:'lorebook',is_public:false,is_code_public:false}]};
function page(record:any,status=200){return {evaluate:async(_fn:any,{u}:any)=>({status,body:u.includes('/hampter/')?JSON.stringify(record):''})};}
const response=(record:any)=>vendor.fetchPublicLorebook(page(record),'book',{title:'Test book'});
const hooks=(book:any,record?:any,recover=false)=>({download:async()=>({book,record}),sources:async()=>{throw Error('Automatic recovery must stay off');},rank:async()=>{throw Error('Automatic ranking must stay off');},publicCardText:()=>'',recover});

test('temporary local policy lifts private attachment and returned-code visibility filters',async()=>{
 expect(policy.enforceLoreVisibility).toBe(false);
 const record={id:'book',is_public:false,is_code_public:false,script:JSON.stringify([entry])};
 const result=await response(record);expect(result.accessible).toBe(true);expect(result.worldInfo.entries[0].content).toBe(entry.content);
 const found=await extractPublicBooks(privateMeta,hooks(result));expect(found[0]).toMatchObject({state:'downloaded',visibility:'private'});
 const collected=await collectPublicLore(privateMeta,'unused',async()=>result,()=>{});
 expect(collected.books[0]).toMatchObject({visibility:'private',worldInfo:{entries:{0:{content:entry.content}}}});
 expect(collected.notices.join(' ')).not.toContain('omitted');
});
test('private empty or absent exports leave recovery available because completeness is unknown',async()=>{
 for(const script of [[],undefined]){
  const result=await response({id:'book',is_public:false,is_code_public:false,script});
  const found=await extractPublicBooks(privateMeta,hooks(result,result.publicRecord));
  expect(found[0].state).toBe('unavailable');expect(found[0].entries).toHaveLength(0);
 }
});
test('private-marked structured attachment data is read without executing scripts',async()=>{
 const book={id:'book',downloadState:'private',accessible:false};
 const found=await extractPublicBooks({scripts:[{...privateMeta.scripts[0],script:[entry]}]},hooks(book));
 expect(found[0]).toMatchObject({state:'downloaded',visibility:'private',origin:'current'});
 const executable=await extractPublicBooks({scripts:[{...privateMeta.scripts[0],script:'throw new Error("never execute")'}]},hooks(book));
 expect(executable[0].state).toBe('unavailable');
});
test('source denials, rate limits and wrong-book responses remain failures',async()=>{
 for(const status of [401,403,429]){
  const book=await vendor.fetchPublicLorebook(page({id:'book',script:[entry]},status),'book');
  expect(book.accessible).toBe(false);expect(book.status).toBe(status);
  const found=await extractPublicBooks(privateMeta,hooks(book));expect(found[0].state).toBe('unavailable');
 }
 const wrong=await response({id:'other',is_public:false,is_code_public:false,script:[entry]});
 expect(wrong.accessible).toBe(false);expect((await extractPublicBooks(privateMeta,hooks(wrong)))[0].detail).toContain('different book');
});
test('manual saved-copy matching accepts private-marked records only while the local policy is lifted',async()=>{
 const copies=publicCopies({id:'book',is_public:false,is_code_public:false,script:[entry]},'fixture');expect(copies).toHaveLength(1);
 const result=await extractPublicBooks(privateMeta,{...hooks({id:'book',downloadState:'private'}),recover:true,sources:async()=>copies,rank:async()=>[{key:'Lantern',aliases:[],section:'strong'}]});
 expect(result[0]).toMatchObject({state:'partial',origin:'copy',visibility:'private'});expect(result[0].entries[0].entry).toEqual(entry);
});
test('restoring the single policy switch restores omission and rejects test-copy reuse',async()=>{
 policy.enforceLoreVisibility=true;
 try{
  const result=await extractPublicBooks(privateMeta,{...hooks(null),download:async()=>{throw Error('Must skip');}});expect(result[0].state).toBe('skipped');
  const fetched=await response({id:'book',is_public:false,is_code_public:false,script:[entry]});expect(fetched.accessible).toBe(false);expect(fetched.downloadState).toBe('private');
  expect(publicCopies({source:'janitor-native',books:[{id:'public:book',kind:'public',visibility:'private',worldInfo:{entries:[entry]}}]},'test')).toEqual([]);
  expect(publicCopies({id:'book',is_public:false,is_code_public:false,script:[entry]},'test')).toEqual([]);
 }finally{policy.enforceLoreVisibility=false;}
});
