import {applyCleanup} from './lore-cleanup';
import {characterInput,importBooks,type Capture} from './model';
const equal=(a:any,b:any)=>JSON.stringify(a)===JSON.stringify(b);
// Recovery only reconciles receipts. It never deletes or edits a character/book.
export function reconcileSave(capture:Capture,receipt:any,inventory:{characters:any[];books:any[]}){
  const {characters,books}=inventory;
  const items=[...characters.map(c=>({kind:'Character',id:c.id,name:c.name})),...books.map(b=>({kind:'Lorebook',id:b.id,name:b.name}))];
  const base={...receipt,recoveryItems:items,bookIds:books.map(b=>b.id),characterId:characters.length===1?characters[0].id:null};
  if(!items.length)return {...base,status:'failed',error:'No items from this save remain. You can safely retry Save Card.'};
  const problem=(reason:string)=>({...base,status:'partial',error:reason+' Review the listed items in Characters/Lorebooks, then recheck. Nothing has been changed or deleted.'});
  if(receipt.loreCleanup){try{capture=applyCleanup(capture,receipt.loreCleanup);}catch{return problem('The saved cleanup plan no longer matches this capture.');}}
  if(characters.length!==1)return problem('This save is incomplete or has multiple matching characters.');
  const selected=receipt.selectedBooks||books.map(b=>b.metadata?.jar_card_pulls?.sourceBook);
  if(!Array.isArray(selected)||new Set(selected).size!==selected.length||selected.some((id:string)=>!capture.books.some(book=>book.id===id)))return problem('The selected source entries no longer match this capture.');
  const convertUserMacro = capture.source === 'janitor-native' && receipt.normalizedUserMacro === true;
  const expectedBooks=importBooks(capture,selected,receipt.loreLayout==='single-book-v1',convertUserMacro);
  const expectedBookIds=expectedBooks.map(({book})=>book.id);
  if(books.length!==expectedBookIds.length||new Set(expectedBookIds).size!==expectedBookIds.length)return problem('The selected lorebooks are incomplete.');
  const savedBookIds=books.map(b=>b.metadata?.jar_card_pulls?.sourceBook);
  if(new Set(savedBookIds).size!==savedBookIds.length||expectedBookIds.some((id:string)=>!savedBookIds.includes(id)))return problem('The saved lorebooks do not match the selected source books.');
  for(const book of books){
    const source=expectedBooks.find(row=>row.book.id===book.metadata?.jar_card_pulls?.sourceBook);
    if(!source)return problem('A lorebook no longer matches its source.');
    if(receipt.loreLayout==='single-book-v1'&&book.name!==source.book.name)return problem('The compiled lorebook name has changed.');
    const expected=source.rows;
    if(book.entries.length!==expected.length)return problem('A lorebook has missing or added entries.');
    const originals=new Map<string,{keys:string[];counts:Map<string,number>}>();
    const signature=(row:any,keys:string[])=>JSON.stringify(keys.map(key=>key==='exclude_greeting'?Boolean(row[key]):row[key]));
    for(const input of expected){
      const original=JSON.stringify(input.extensions.jar_card_pulls.original);
      const group=originals.get(original)??{keys:Object.keys(input).filter(k=>k!=='extensions'),counts:new Map<string,number>()};
      const key=signature(input,group.keys);
      group.counts.set(key,(group.counts.get(key)||0)+1);originals.set(original,group);
    }
    for(const row of book.entries){
      const group=originals.get(JSON.stringify(row.extensions?.jar_card_pulls?.original));
      if(!group)return problem('Lorebook source records do not match.');
      const key=signature(row,group.keys),count=group.counts.get(key)||0;
      if(!count)return problem('A lorebook has changed since extraction.');
      group.counts.set(key,count-1);
    }
  }
  if(receipt.total!=null&&books.reduce((n,b)=>n+b.entries.length,0)!==receipt.total)return problem('The saved lore entry count differs from this import.');
  const character=characters[0],expected=characterInput(capture,books.map(b=>b.id),convertUserMacro);
  for(const [key,value]of Object.entries(expected)){
    if(key==='extensions')continue;
    if(key==='world_book_ids'){if(!equal([...(character.world_book_ids||[])].sort(),[...value as string[]].sort()))return problem('The character’s lorebook attachments have changed.');}
    else if(!equal(character[key],value))return problem('The character has changed since extraction.');
  }
  if(capture.character.avatarBase64&&!character.avatar_path&&!character.image_id)return problem('The avatar did not finish saving.');
  return {...base,status:'done',error:undefined,finishedAt:Date.now(),recovered:true};
}
