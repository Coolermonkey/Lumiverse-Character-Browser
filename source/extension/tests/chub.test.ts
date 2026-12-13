import {test,expect} from 'bun:test';
import {chubPath,chubImage,chubRequest,createChubSource} from '../shared/chub';
import {characterInput,entryInput,entries} from '../shared/model';
test('Chub requests stay on the public catalog and validate paths, options and images',()=>{
  for(const bad of ['../foo','abc/..','x/y/z','x/y?admin=1','x/%2fsecret','https://evil.test/x','a\\b/c'])expect(()=>chubPath(bad)).toThrow();
  expect(chubPath('characters/creator/card-abc')).toBe('creator/card-abc');
  for(const bad of ['http://127.0.0.1/avatar','https://avatars.charhub.io.evil.test/x','https://a@avatars.charhub.io/x','javascript:alert(1)'])expect(chubImage(bad)).toBeNull();
  const req=chubRequest({feed:'trending',search:'a&nsfl=true',page:2,cursor:'a&b'}),url=new URL(req.url);
  expect(url.origin).toBe('https://api.chub.ai');expect(url.searchParams.get('sort')).toBe('n_favorites');expect(url.searchParams.get('nsfl')).toBe('false');expect(url.searchParams.get('search')).toBe('a&nsfl=true');expect(url.searchParams.get('cursor')).toBe('a&b');
  for(const input of [{feed:'arbitrary'},{page:0},{page:1.1},{search:'a'.repeat(151)}])expect(()=>chubRequest(input)).toThrow();
});
test('Chub catalog normalizes safe tiles, distinguishes paging and rejects malformed responses',async()=>{
  const api=createChubSource({json:async()=>({data:{nodes:[{name:'Card',fullPath:'a/b',description:'<script>bad()</script> text',avatar_url:'https://evil.test/image'},{name:'bad',fullPath:'../x'}]},cursor:'next'}),avatar:async()=>null});
  const result=await api.browse({feed:'popular'});expect(result.cards).toHaveLength(1);expect(result.cards[0].avatar).toBeNull();expect(result.cards[0].description).not.toContain('<');expect(result.hasMore).toBe(true);expect(result.cursor).toBe('next');
  const broken=createChubSource({json:async()=>({error:'broken'}),avatar:async()=>null});expect(broken.browse({})).rejects.toThrow();
});
test('Chub preview retains primary and alternate greetings, full card fields and selected lore rules',async()=>{
  const requests:string[]=[];
  const api=createChubSource({json:async url=>{requests.push(url);return url.includes('/lorebooks/')?{node:{id:3,fullPath:'author/book',definition:{name:'Linked',entries:[{keys:['linked'],content:'Linked fact',enabled:false}]}}}:{node:{name:'Fixture',topics:['tag'],related_lorebooks:[3,4],max_res_url:'https://avatars.charhub.io/a/b/avatar.webp',definition:{name:'Chat name',personality:'Description',tavern_personality:'Personality',description:'Creator notes',first_message:'Primary',alternate_greetings:['Second','Third'],example_dialogs:'Examples',system_prompt:'System',post_history_instructions:'After',extensions:{custom:'retained'},embedded_lorebook:{entries:[{keys:['lore'],content:'Embedded fact',insertion_order:0,enabled:true,extensions:{probability:0,depth:0}}]}}},nodes:{3:{fullPath:'author/book'},4:{fullPath:'../bad'}}};},avatar:async()=> 'data:image/png;base64,aGVsbG8='});
  const capture=await api.extract('author/fixture'),card=characterInput(capture,['book1']);
  expect(card).toMatchObject({first_mes:'Primary',alternate_greetings:['Second','Third'],description:'Description',personality:'Personality',creator_notes:'Creator notes',creator:'author',system_prompt:'System',post_history_instructions:'After',world_book_ids:['book1']});
  expect(capture.siteTitle).toBe('Fixture');expect(card.name).toBe('Chat name');expect(card.extensions.custom).toBe('retained');expect(card.extensions._lumiverse_chub_slug).toBe('author/fixture');expect(capture.books).toHaveLength(2);expect(capture.notices).toHaveLength(1);
  expect(entryInput(entries(capture.books[0])[0],0)).toMatchObject({key:['lore'],probability:0,depth:0,order_value:0,disabled:false,vectorized:false});expect(entryInput(entries(capture.books[1])[0],0).disabled).toBe(true);
  expect(requests.every(url=>url.startsWith('https://api.chub.ai/api/'))).toBe(true);expect(requests.some(url=>url.includes('..'))).toBe(false);
});
test('Chub refuses missing full definitions and malformed lore rather than saving a partial card',async()=>{
  const empty=createChubSource({json:async()=>({node:{name:'Summary only'}}),avatar:async()=>null});expect(empty.extract('a/b')).rejects.toThrow('full character');
  const malformed=createChubSource({json:async()=>({node:{name:'Bad lore',definition:{embedded_lorebook:{entries:null}}}}),avatar:async()=>null});expect(malformed.extract('a/b')).rejects.toThrow('malformed');
});

test('ordinary topics do not establish a rating and one character definition is used once',async()=>{
 const json=async(url:string)=>url.includes('?full=')?{node:{name:'Fixture',definition:{personality:'Unique definition'}}}:{data:{nodes:[{fullPath:'a/b',name:'Fixture',topics:['Fantasy']}]}};
 const source=createChubSource({json,avatar:async()=>null});
 expect((await source.browse({})).cards[0].nsfw).toBeNull();
 const {character}=await source.extract('a/b');expect(character.description).toBe('Unique definition');expect(character.personality).toBe('');
});
