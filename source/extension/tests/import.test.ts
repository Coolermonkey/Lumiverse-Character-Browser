import {test,expect} from 'bun:test';
import {createController} from '../src/controller';
import {entryInput,characterInput,avatarInput,preview,type Capture} from '../src/model';
import {frames,Reassembler} from '../src/transport';
import {cleanupModel,cleanupReview} from '../shared/lore-cleanup';
import {cleanupCapture} from './lore-cleanup.test';
export const capture:Capture={id:'saved-1',fingerprint:'version1',source:'inspect',sourceUrl:'https://janitorai.com/characters/11111111-1111-1111-1111-111111111111',ready:true,canCapture:true,notices:[],character:{name:'Fixture',description:'Original {{char}}\n[Brackets]',firstMessage:'PRIMARY',alternateGreetings:['ALT ONE','ALT TWO',''],tags:['one']},books:[{id:'public:book',kind:'public',name:'Book',worldInfo:{entries:{0:{key:['name'],content:'Lore',disable:true,depth:0,probability:0,useProbability:false,cooldown:2}}}},{id:'raw',kind:'raw',name:'Raw lore',worldInfo:{entries:{0:{key:[],content:'Unknown key text'}}}}]};
export function harness(options:any={}){
  const storage=new Map<string,any>(),secrets=new Map<string,string>(),calls:any[]=[];
  let n=0;
  const api:any={
    userStorage:{getJson:async(p:string,o:any)=>structuredClone(storage.get(o.userId+':'+p)??o.fallback),setJson:async(p:string,v:any,o:any)=>{storage.set(o.userId+':'+p,structuredClone(v));}},
    enclave:{get:async(k:string,u:string)=>secrets.get(u+':'+k),has:async(k:string,u:string)=>secrets.has(u+':'+k),put:async(k:string,v:string,u:string)=>{secrets.set(u+':'+k,v);},delete:async(k:string,u:string)=>secrets.delete(u+':'+k)},
    permissions:{has:async()=>options.permission!==false},
    cors:async(url:string,init:any)=>{
      expect(url.startsWith('http://127.0.0.1:4577/api/lumiverse/')).toBe(true);expect(init.headers.Authorization).toBe('Bearer '+'a'.repeat(64));
      return {status:200,body:JSON.stringify(url.endsWith('/status')?{version:1,modelCalls:false}:options.capture||capture)};
    },
    world_books:{create:async(v:any,u:string)=>{const id='b'+(++n);calls.push(['book',u,v,id]);return {id};},delete:async(id:string,u:string)=>{calls.push(['deleteBook',u,id]);if(options.failCleanup)throw Error('denied');},entries:{create:async(id:string,v:any,u:string)=>{calls.push(['entry',u,id,v]);if(options.failEntry)throw Error('entry failure');return {id:'e'+(++n)};}}},
    characters:{create:async(v:any,u:string)=>{calls.push(['character',u,v]);return {id:'char-created'};},setAvatar:async(id:string,v:any,u:string)=>{calls.push(['avatar',u,id,v]);if(options.failAvatar)throw Error('avatar failure');},delete:async(id:string,u:string)=>{calls.push(['deleteCharacter',u,id]);}},
  };
  const handle=createController(api, async()=>structuredClone(options.capture||capture));
  return {handle,api,storage,secrets,calls,pair:async()=>{}};
}
async function finish(h:any,id='saved-1'){
  for(let n=0;n<100;n++){const r=await h.handle('alice','receipt',{id});if(r?.status!=='running')return r;await new Promise(r=>setTimeout(r,2));}throw Error('Import did not finish');
}
const args={id:'saved-1',fingerprint:'version1',books:['public:book','raw']};

test('Janitor byline reaches character creation independently of the creator notes',async()=>{
  const source={...capture,source:'janitor-native',character:{...capture.character,creator:'@HarborAuthor',creatorNotes:'<p>Unsigned page.</p>'}};
  const h=harness({capture:source});
  await h.handle('alice','import',{...args,books:[]});
  expect((await finish(h)).status).toBe('done');
  expect(h.calls.find(row=>row[0]==='character')[2]).toMatchObject({creator:'@HarborAuthor',creator_notes:'<p>Unsigned page.</p>',extensions:{jar_card_pulls:{sourceUrl:capture.sourceUrl}}});
  expect(characterInput({...source,character:{name:'Legacy',creatorNotes:'Credits @Illustrator'}},[])).not.toHaveProperty('creator');
});

test('cleanup edits compile into one card-named book while the receipt and preview preserve the saved grouping',async()=>{
 const source=structuredClone(cleanupCapture),h=harness({capture:source}),{atoms,plan}=cleanupModel(source);
 expect(plan.groups[2].keys).toEqual([]);expect(cleanupReview(plan.groups[2],atoms,plan)).toMatchObject({needsReview:true,enabled:false});
 plan.groups[2].name='On The Road';plan.groups[2].keys=['road','lantern'];
 const selected=['public',...plan.groups.map(group=>group.id)];
 await h.handle('alice','import',{id:source.id,fingerprint:source.fingerprint,books:selected,loreCleanup:plan});
 const receipt=await finish(h,source.id);expect(receipt.status).toBe('done');expect(receipt.loreCleanup).toEqual(plan);
 const books=h.calls.filter(c=>c[0]==='book');expect(books.map(c=>c[2].name)).toEqual(['Travelers']);
 expect(receipt.loreLayout).toBe('single-book-v1');expect(receipt.bookIds).toEqual([books[0][3]]);
 const entryCalls=h.calls.filter(c=>c[0]==='entry');expect(entryCalls).toHaveLength(4);
 expect(entryCalls.every(c=>c[2]===books[0][3])).toBe(true);
 const rows=h.calls.filter(c=>c[0]==='entry').map(c=>c[3]);
 expect(rows.map(row=>row.extensions.jar_card_pulls.sourceBook.name)).toEqual(['Public book','Arden Vale','Beacon','On The Road']);
 expect(h.calls.find(c=>c[0]==='character')[2].world_book_ids).toEqual(receipt.bookIds);
 expect(rows[3]).toMatchObject({key:['road','lantern'],disabled:false,extensions:{lore_cleanup:{activation:'auto',needsReview:false}}});
 expect(rows[1].content).toContain('{{user}}');
 const shown=await h.handle('alice','preview',{id:source.id});
 expect(shown.books.map((b:any)=>b.id)).toEqual(selected);expect(shown.books[3].name).toBe('On The Road');expect(shown.receipt.loreCleanup).toEqual(plan);
 expect(source.books[1].worldInfo.entries[0].content).toContain('{user}');expect(source.books[1].name).toBe('Raw');
});

test('invalid cleanup plans and stale previews cause no host writes',async()=>{
 const source=structuredClone(cleanupCapture),{plan}=cleanupModel(source);
 const broken=structuredClone(plan);broken.groups[0].parts.push(plan.groups[1].parts[0]);
 for(const request of [{fingerprint:source.fingerprint,loreCleanup:broken},{fingerprint:'stale',loreCleanup:plan}]){
  const h=harness({capture:source});
  await expect(h.handle('alice','import',{id:source.id,books:plan.groups.map(g=>g.id),...request})).rejects.toThrow();expect(h.calls).toEqual([]);
 }
});

test('failed cleanup imports retain their plan and can be retried without changing the capture',async()=>{
 const source=structuredClone(cleanupCapture),h=harness({capture:source,failEntry:true}),{plan}=cleanupModel(source);
 plan.groups[0].name='Edited name';
 await h.handle('alice','import',{id:source.id,fingerprint:source.fingerprint,books:[plan.groups[0].id],loreCleanup:plan});
 const receipt=await finish(h,source.id);expect(receipt.status).toBe('failed');expect(receipt.loreCleanup).toEqual(plan);
 const shown=await h.handle('alice','preview',{id:source.id});expect(shown.books.map((b:any)=>b.id)).toEqual(['public','raw']);expect(shown.receipt.loreCleanup).toEqual(plan);
});
test('all greetings stay ordered; first greeting is never replaced by an alternate',()=>{
  const card=characterInput(capture,[]);expect(card.first_mes).toBe('PRIMARY');expect(card.alternate_greetings).toEqual(['ALT ONE','ALT TWO','']);
  expect(characterInput({...capture,character:{...capture.character,firstMessage:''}},[]).first_mes).toBe('');
});
test('Janitor review and Save Card agree on the user macro, preserve source records and leave tags and keys literal', async () => {
  const source = structuredClone(capture);
  source.source = 'janitor-native';
  const text = String.raw`Nick greets {User} and {{user}}. {{{user}}} \{user} {user_id} {char}`;
  const expected = String.raw`Nick greets {{user}} and {{user}}. {{{user}}} \{user} {user_id} {char}`;
  for (const field of ['description','personality','scenario','firstMessage','exampleMessages','creatorNotes']) source.character[field] = text;
  source.character.alternateGreetings = ['', '{user}{{user}}', text];
  source.character.tags = ['{user}'];
  const row = {key:['{user}'], content:text};
  source.books[0].worldInfo.entries = {'17':row};
  source.books[1].worldInfo.entries = [row];
  const h = harness({capture:source});
  const shown = await h.handle('alice','preview',{id:source.id});
  await h.handle('alice','import',args);
  expect((await finish(h)).status).toBe('done');
  const saved = h.calls.find(c=>c[0]==='character')[2];
  for (const [view,stored] of [['description','description'],['personality','personality'],['scenario','scenario'],['firstMessage','first_mes'],['exampleMessages','mes_example'],['creatorNotes','creator_notes']]) {
    expect(shown.character[view]).toBe(expected); expect(saved[stored]).toBe(expected);
  }
  expect(saved.alternate_greetings).toEqual(['','{{user}}{{user}}',expected]);
  expect(shown.character.alternateGreetings).toEqual(saved.alternate_greetings);
  expect(saved.tags).toEqual(['{user}']);
  expect(shown.books[0].worldInfo.entries['17'].content).toBe(expected);
  expect(shown.books[1].worldInfo.entries[0].content).toBe(expected);
  for (const [, , , entry] of h.calls.filter(c=>c[0]==='entry')) {
    expect(entry.content).toBe(expected); expect(entry.key).toEqual(['{user}']);
    expect(entry.extensions.jar_card_pulls.original).toEqual(row);
  }
  expect(source.character.firstMessage).toBe(text);
  for (const other of ['chub','saucepan','datacat']) {
    const untouched={...source, source:other};
    expect(preview(untouched).character.firstMessage).toBe(text);
    expect(characterInput(untouched,[]).first_mes).toBe(text);
  }
});
test('entry rules preserve false, zero and disabled; raw text and vectors stay off',()=>{
  const row=entryInput(capture.books[0].worldInfo.entries[0],0);expect(row).toMatchObject({disabled:true,depth:0,probability:0,use_probability:false,cooldown:2,vectorized:false});
  expect(entryInput({content:'x',vectorized:true,role:2,group:'g'},3,true)).toMatchObject({disabled:true,role:'assistant',group_name:'g',extensions:{jar_card_pulls:{vectorizationHeld:true}}});
});
test('preview omits avatar bytes, but import validates them',()=>{const c={...capture,character:{...capture.character,avatarBase64:'data:image/png;base64,YQ=='}};expect(preview(c).character.avatarBase64).toBeUndefined();expect(avatarInput(c.character.avatarBase64)?.data).toEqual(new Uint8Array([97]));expect(()=>avatarInput('https://evil/image')).toThrow();});
test('import creates a character and attaches only selected books under the authenticated user',async()=>{
  const h=harness();await h.pair();await h.handle('alice','import',args);const r=await finish(h);expect(r.status).toBe('done');
  expect(h.calls.find(x=>x[0]==='character')[2]).toMatchObject({first_mes:'PRIMARY',alternate_greetings:['ALT ONE','ALT TWO',''],world_book_ids:r.bookIds});
  expect(h.calls.every(x=>x[1]==='alice')).toBe(true);expect(h.calls.filter(x=>x[0]==='entry').every(x=>x[3].vectorized===false)).toBe(true);
  expect(await h.handle('bob','receipt',{id:'saved-1'})).toBeNull();expect((await h.handle('bob','state')).captureId).toBeUndefined();
});
test('repeat import and reconnect cannot create duplicates',async()=>{const h=harness();await h.pair();await h.handle('alice','import',args);await finish(h);await h.handle('alice','import',args);const restarted=createController(h.api,async()=>structuredClone(capture));await restarted('alice','import',args);expect(h.calls.filter(x=>x[0]==='character').length).toBe(1);});
test('concurrent clicks create at most one import',async()=>{const h=harness();await h.pair();await Promise.allSettled([h.handle('alice','import',args),h.handle('alice','import',args)]);await finish(h);expect(h.calls.filter(x=>x[0]==='character').length).toBe(1);});
test('changed source, unready card, unsupported books, denied permission make no mutations',async()=>{
  for(const options of [{capture:{...capture,fingerprint:'changed'}},{capture:{...capture,ready:false}},{permission:false}]){const h=harness(options);await h.pair();await expect(h.handle('alice','import',args)).rejects.toThrow();expect(h.calls).toEqual([]);}
  const h=harness();await h.pair();await expect(h.handle('alice','import',{...args,books:['unknown']})).rejects.toThrow();expect(h.calls).toEqual([]);
});
test('malformed card data is rejected before any book is created',async()=>{const h=harness({capture:{...capture,character:{...capture.character,alternateGreetings:['okay',7]}}});await h.pair();await h.handle('alice','import',args);expect((await finish(h)).status).toBe('failed');expect(h.calls).toEqual([]);});
test('entry failure rolls back only new items and permits a retry',async()=>{const h=harness({failEntry:true});await h.pair();await h.handle('alice','import',args);const r=await finish(h);expect(r.status).toBe('failed');expect(r.bookIds).toEqual([]);expect(h.calls.filter(x=>x[0]==='deleteBook').length).toBe(1);expect(h.calls.some(x=>x[0]==='character')).toBe(false);});
test('avatar failure rolls back new character and books',async()=>{const h=harness({failAvatar:true,capture:{...capture,character:{...capture.character,avatarBase64:'data:image/png;base64,YQ=='}}});await h.pair();await h.handle('alice','import',args);expect((await finish(h)).status).toBe('failed');expect(h.calls.some(x=>x[0]==='deleteCharacter')).toBe(true);});
test('failed cleanup is visible and blocks repeated imports',async()=>{const h=harness({failEntry:true,failCleanup:true});await h.pair();await h.handle('alice','import',args);expect((await finish(h)).status).toBe('partial');await h.handle('alice','import',args);expect(h.calls.filter(x=>x[0]==='book').length).toBe(1);});
test('restart marks in-progress receipts interrupted instead of starting over',async()=>{const h=harness();h.storage.set('alice:imports/saved-1.json',{status:'running',bookIds:['created-before-restart']});const r=await h.handle('alice','import',args);expect(r.status).toBe('interrupted');expect(h.calls).toEqual([]);});
test('the saved import pointer survives reviewing another capture and reopening the controller',async()=>{
  const h=harness();await h.handle('alice','import',args);await finish(h);
  await h.handle('alice','preview',{id:'another-preview'});
  const restarted=createController(h.api,async()=>structuredClone(capture));
  expect(await restarted('alice','state')).toMatchObject({captureId:'another-preview',importId:'saved-1'});
});
test('backend never accepts generation or arbitrary proxy commands',async()=>{const h=harness();await expect(h.handle('alice','generate',{url:'https://example.com'})).rejects.toThrow();await expect(h.handle('alice','start',{operation:'build'})).rejects.toThrow();await expect(h.handle('alice','preview',{id:'../../settings'})).rejects.toThrow();});
test('large previews reassemble exactly and reject missing/out-of-order fragments',()=>{const value={requestId:'one',greeting:'🙂'.repeat(250000)},parts=frames(value),reader=new Reassembler();let out;for(const part of parts)out=reader.accept(part);expect(out).toEqual(value);const broken=new Reassembler();expect(()=>broken.accept(parts[1])).toThrow();});

