import {test,expect} from 'bun:test';
import {janitorLorebookPresence,chubLorebookPresence,saucepanLorebookPresence,datacatLorebookPresence} from '../shared/lorebook-presence';
import {parseCatalog} from '../shared/catalog';
import {createChubSource} from '../shared/chub';
import {createSaucepanSource} from '../shared/saucepan';
import {createDatacatSource} from '../shared/datacat';
const uuid='11111111-1111-1111-1111-111111111111';

test('Janitor attachments distinguish lorebooks from executable scripts and missing metadata',()=>{
 expect(janitorLorebookPresence({scripts:[{id:uuid,type:'lorebook'}]})).toBe(true);
 expect(janitorLorebookPresence({scripts:[]})).toBe(false);
 expect(janitorLorebookPresence({scripts:[{id:uuid,type:'advanced'},{id:'other',type:'script'}]})).toBe(false);
 for(const value of [{},{scripts:null},{scripts:'lorebook'},{scripts:[null]},{scripts:[{id:uuid}]},{scripts:[{type:'lorebook'}]}])expect(janitorLorebookPresence(value)).toBeNull();
});

test('Chub establishes linked or embedded books without treating an incomplete negative as absence',()=>{
 expect(chubLorebookPresence({related_lorebooks:[42]})).toBe(true);
 expect(chubLorebookPresence({definition:{embedded_lorebook:{entries:[]}}})).toBe(true);
 expect(chubLorebookPresence({definition:{character_book:{entries:{}}}})).toBe(true);
 expect(chubLorebookPresence({related_lorebooks:[],definition:{embedded_lorebook:null}})).toBe(false);
 for(const value of [{},{related_lorebooks:[]},{related_lorebooks:[null]},{related_lorebooks:[],definition:{}},{definition:{embedded_lorebook:{name:'Incomplete'}}}])expect(chubLorebookPresence(value)).toBeNull();
});

test('Saucepan requires the numeric attached-book count',()=>{
 expect(saucepanLorebookPresence({lorebook_count:2})).toBe(true);
 expect(saucepanLorebookPresence({lorebook_count:0})).toBe(false);
 for(const value of [undefined,null,-1,1.5,'1',false,NaN,Infinity])expect(saucepanLorebookPresence({lorebook_count:value})).toBeNull();
});

test('Datacat uses typed source attachments or explicit embedded metadata, never arbitrary scripts',()=>{
 expect(datacatLorebookPresence({scripts:[{id:uuid,type:'lorebook'}]})).toBe(true);
 expect(datacatLorebookPresence({character_book:{entries:[]}})).toBe(true);
 expect(datacatLorebookPresence({scripts:[],character_book:null})).toBe(false);
 expect(datacatLorebookPresence({scripts:[{id:uuid,type:'advanced'}]})).toBeNull();
 expect(datacatLorebookPresence({scripts:[]})).toBeNull();
 for(const fn of [janitorLorebookPresence,chubLorebookPresence,saucepanLorebookPresence,datacatLorebookPresence])expect(fn({name:'Lorebook adventure',description:'Includes lorebook!',tags:['lorebook'],hasLorebook:true})).toBeNull();
});

test('Janitor listing retains only explicit attached-book presence',()=>{
 const store={example:{pageSize:3,characters:[{id:uuid,name:'book',scripts:[{id:uuid,type:'lorebook'}]},{id:'22222222-2222-2222-2222-222222222222',name:'script',scripts:[{id:uuid,type:'advanced'}]},{id:'33333333-3333-3333-3333-333333333333',name:'unknown'}]}};
 const html='JSON.parse('+JSON.stringify(JSON.stringify(store))+')';
 expect(parseCatalog(html,1).cards.map(c=>c.hasLorebook)).toEqual([true,false,null]);
 expect(parseCatalog(html,1).cards[0]).not.toHaveProperty('scripts');
});

test('site adapters expose listing evidence and detail-only lookups without downloads or galleries',async()=>{
 const chubCalls:string[]=[],chub=createChubSource({json:async url=>{chubCalls.push(url);return url.includes('/search?')?{data:{nodes:[{fullPath:'author/card',name:'Book',related_lorebooks:[7]}]}}:{node:{name:'Book',related_lorebooks:[7]}};},avatar:async()=>{throw Error('No avatar read expected');}});
 expect((await chub.browse({})).cards[0].hasLorebook).toBe(true);expect(await chub.lorebooks('author/card')).toBe(true);
 expect(chubCalls[1]).toBe('https://api.chub.ai/api/characters/author/card?full=true');
 const sauceCalls:string[]=[],sauce=createSaucepanSource({json:async url=>{sauceCalls.push(url);return url==='/api/v1/search'?{companions:[{id:uuid,name:'Book',lorebook_count:1}]}:{companion:{id:uuid,name:'Book',lorebook_count:1}};},avatar:async()=>{throw Error('No avatar read expected');}});
 expect((await sauce.browse({})).cards[0].hasLorebook).toBe(true);expect(await sauce.lorebooks(uuid)).toBe(true);expect(sauceCalls).toEqual(['/api/v1/search','/api/v2/companions/'+uuid]);
 const catCalls:string[]=[],cat=createDatacatSource({json:async url=>{catCalls.push(url);return url.startsWith('/api/characters/recent-public?')?{success:true,characters:[{characterId:uuid,name:'Book',scripts:[{id:uuid,type:'lorebook'}]}]}:{success:true,character:{name:'Book',scripts:[{id:uuid,type:'lorebook'}]}};},avatar:async()=>{throw Error('No avatar read expected');}},async()=>{throw Error('No download transfer expected');});
 expect((await cat.browse({})).cards[0].hasLorebook).toBe(true);expect(await cat.lorebooks(uuid)).toBe(true);expect(catCalls[1]).toBe('/api/characters/'+uuid);expect(catCalls).toHaveLength(2);
});

test('unavailable detail does not turn into a false absence',async()=>{
 const read={json:async()=>{throw Error('access unavailable');},avatar:async()=>null};
 await expect(createChubSource(read).lorebooks('author/card')).rejects.toThrow('access unavailable');
 await expect(createSaucepanSource(read).lorebooks(uuid)).rejects.toThrow('access unavailable');
 await expect(createDatacatSource(read).lorebooks(uuid)).rejects.toThrow('access unavailable');
});
