import {test,expect} from 'bun:test';
import {createChubSource} from '../shared/chub';
import {chubBookId,chubLorebookPage} from '../shared/chub-lorebook-preview';
import {readFileSync} from 'node:fs';
const embedded={name:'Port records',scan_depth:4,extensions:{custom:'kept'},entries:{a:{keys:['Harbor'],content:'Harbor fact',enabled:false}}};
const card=()=>({node:{name:'Captain',fullPath:'author/captain',definition:{character_book:embedded},related_lorebooks:[7,'7',8,-1,'../9']},nodes:{7:{name:'Coast guide',fullPath:'lorebooks/author/coast'},8:{name:'Weather'}}});
test('Chub listing uses one metadata read, names embedded and linked books, and deduplicates IDs',async()=>{
 const calls:string[]=[];const source=createChubSource({json:async url=>{calls.push(url);return card();},avatar:async()=>{throw Error('No avatar download');}});
 const result=await source.info('author/captain');
 expect(result.lorebooks.map(b=>[b.id,b.title,b.attachmentType])).toEqual([['embedded','Port records','embedded'],['linked-7','Coast guide','linked'],['linked-8','Weather','linked']]);
 expect(result.lorebooks.every(b=>b.canOpen)).toBe(true);expect(calls).toEqual(['https://api.chub.ai/api/characters/author/captain?full=true']);
});
test('embedded preview preserves all fields and map entries without fetching other books',async()=>{
 const calls:string[]=[];const result=await chubLorebookPage('author/captain','embedded',async url=>{calls.push(url);return card();});
 expect(result).toMatchObject({source:'chub',id:'embedded',title:'Port records',entryCount:1,pageAvailable:false});
 expect(JSON.parse(result.rawJson)).toEqual(embedded);expect(calls).toHaveLength(1);
 const empty=card();empty.node.definition.character_book={...embedded,entries:{}};
 expect((await chubLorebookPage('author/captain','embedded',async()=>empty)).entryCount).toBe(0);
});
test('linked preview rechecks membership and reads only the selected book by known path or ID',async()=>{
 for(const id of ['linked-7','linked-8']){
  const calls:string[]=[];const linked={node:{id:Number(id.slice(7)),fullPath:'author/'+(id==='linked-7'?'coast':'weather'),name:'Authored title',definition:{entries:[{content:'Linked fact'}],extensions:{retained:true}}}};
  const result=await chubLorebookPage('author/captain',id,async url=>{calls.push(url);return calls.length===1?card():linked;});
  expect(result.title).toBe('Authored title');expect(JSON.parse(result.rawJson)).toEqual(linked.node.definition);
  expect(calls[1]).toBe('https://api.chub.ai/api/lorebooks/'+(id==='linked-7'?'author/coast':'8')+'?full=true');expect(calls).toHaveLength(2);
 }
 let reads=0;await expect(chubLorebookPage('author/captain','linked-9',async()=>{reads++;return card();})).rejects.toThrow('no longer attached');expect(reads).toBe(1);
});
test('invalid targets, wrong identities and inaccessible data cannot be displayed as a valid book',async()=>{
 for(const id of ['linked-0','linked-01','linked-9007199254740992','linked-7/../8','https://evil.test','7',null])expect(()=>chubBookId(id)).toThrow();
 await expect(chubLorebookPage('author/captain','embedded',async()=>({...card(),node:{...card().node,fullPath:'other/card'}}))).rejects.toThrow('different character');
 for(const node of [{id:8,definition:embedded},{id:7,fullPath:'other/book',definition:embedded},{definition:embedded},{id:7}]){
  let reads=0;await expect(chubLorebookPage('author/captain','linked-7',async()=>++reads===1?card():{node})).rejects.toThrow();expect(reads).toBe(2);
 }
 for(const status of [401,403,429]){let reads=0;await expect(chubLorebookPage('author/captain','linked-7',async()=>{if(++reads===1)return card();throw Error('Source '+status);})).rejects.toThrow('Source '+status);expect(reads).toBe(2);}
});
test('malformed and oversized exports fail explicitly; valid empty books are supported',async()=>{
 for(const book of [{entries:null},{entries:[{}]},{entries:Array.from({length:10001},()=>({content:'x'}))},{entries:[{content:'x'.repeat(8*1024*1024)}]}]){
  const data=card();data.node.definition.character_book=book as any;
  await expect(chubLorebookPage('author/captain','embedded',async()=>data)).rejects.toThrow();
 }
});
test('helper and embedded source implementations match',()=>{
 for(const name of ['chub.ts','chub-lorebook-preview.ts','controller.ts'])expect(readFileSync(new URL('../shared/'+name,import.meta.url),'utf8')).toBe(readFileSync(new URL('../../helper/src/services/card-pulls/'+name,import.meta.url),'utf8'));
});
