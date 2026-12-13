import {test,expect} from 'bun:test';
import {reconcileSave} from '../shared/recovery';
import {characterInput,entryInput} from '../src/model';
import {cleanupModel,applyCleanup} from '../shared/lore-cleanup';
import {cleanupCapture} from './lore-cleanup.test';
const capture:any={id:'capture',fingerprint:'f',ready:true,character:{name:'Fixture',firstMessage:'one',alternateGreetings:['two']},books:[{id:'a',name:'Book',kind:'public',worldInfo:{entries:{0:{content:'Lore',key:['key'],order:90}}}}]};
const receipt={name:'Fixture',status:'interrupted',selectedBooks:['a'],bookIds:[],total:1};
const book={id:'book',name:'Book',metadata:{jar_card_pulls:{sourceBook:'a'}},entries:[entryInput(capture.books[0].worldInfo.entries[0],0)]};
const card={id:'card',...characterInput(capture,['book'])};

test('interrupted cleanup saves reconcile against their persisted plan, preserving user edits',()=>{
 const {plan}=cleanupModel(cleanupCapture);plan.groups[2].name='On The Road';plan.groups[2].keys=['road'];
 const reviewed=applyCleanup(cleanupCapture,plan);
 const books=reviewed.books.map((book,index)=>({id:`book-${index}`,name:book.name,metadata:{jar_card_pulls:{sourceBook:book.id}},entries:Object.values<any>(book.worldInfo.entries).map((row,index)=>entryInput(row,index,book.kind==='raw',true))}));
 const character={id:'saved',...characterInput(reviewed,books.map(book=>book.id),true)};
 const job={status:'interrupted',selectedBooks:reviewed.books.map(book=>book.id),loreCleanup:plan,normalizedUserMacro:true,total:books.length};
 expect(reconcileSave(cleanupCapture,job,{characters:[character],books}).status).toBe('done');
 books[3].entries[0].key=['manually changed'];
 expect(reconcileSave(cleanupCapture,job,{characters:[character],books}).status).toBe('partial');
 expect(books[3].entries[0].key).toEqual(['manually changed']);
 const broken=structuredClone(plan);broken.groups.pop();
 expect(reconcileSave(cleanupCapture,{...job,loreCleanup:broken},{characters:[character],books}).status).toBe('partial');
});
test('recovery recognizes complete objects even when the crash preceded receipt IDs',()=>{const r=reconcileSave(capture,receipt,{characters:[card],books:[book]});expect(r.status).toBe('done');expect(r.bookIds).toEqual(['book']);expect(r.characterId).toBe('card');});
test('interrupted Janitor imports compare the exact placeholder style of the original save',()=>{
  const source={...capture,source:'janitor-native',character:{...capture.character,firstMessage:'Hello {user}'}};
  for(const normalized of [false,true]){
    const job=normalized?{...receipt,normalizedUserMacro:true}:receipt;
    const inventory={characters:[{...card,first_mes:normalized?'Hello {{user}}':'Hello {user}'}],books:[book]};
    expect(reconcileSave(source,job,inventory).status).toBe('done');
    inventory.characters[0].first_mes=normalized?'Hello {user}':'Hello {{user}}';
    expect(reconcileSave(source,job,inventory).status).toBe('partial');
  }
});
test('recovery allows retry only when no items remain',()=>{expect(reconcileSave(capture,receipt,{characters:[],books:[]}).status).toBe('failed');const r=reconcileSave(capture,receipt,{characters:[],books:[book]});expect(r.status).toBe('partial');expect(r.recoveryItems[0].name).toBe('Book');});
test('recovery does not silently accept edited cards, missing avatars, entries or attachments',()=>{
  for(const inventory of [{characters:[{...card,first_mes:'edited'}],books:[book]},{characters:[card],books:[{...book,entries:[]}]},{characters:[{...card,world_book_ids:[]}],books:[book]},{characters:[card,card],books:[book]}])expect(reconcileSave(capture,receipt,inventory).status).toBe('partial');
  expect(reconcileSave({...capture,character:{...capture.character,avatarBase64:'present'}},receipt,{characters:[card],books:[book]}).status).toBe('partial');
});
test('recovery cannot substitute two copies of one book for two different selected books',()=>{
  const secondSource={...capture.books[0],id:'b'};
  const duplicate={...book,id:'book-duplicate'};
  const r=reconcileSave({...capture,books:[...capture.books,secondSource]},{...receipt,selectedBooks:['a','b'],total:2},{characters:[{...card,world_book_ids:['book','book-duplicate']}],books:[book,duplicate]});
  expect(r.status).toBe('partial');
});
