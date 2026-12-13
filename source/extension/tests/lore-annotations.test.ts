import {test,expect} from 'bun:test';
import {cleanupModel,cleanupReview,cleanupAnnotations,applyCleanup} from '../shared/lore-cleanup';
import {importBooks,type Capture} from '../shared/model';
import {createController} from '../shared/controller';
import {reconcileSave} from '../shared/recovery';

function capture(text:string):Capture{return {id:'annotations',fingerprint:'test',ready:true,canCapture:false,
  source:'janitor-native',character:{name:'Test Card'},notices:[],books:[
    {id:'raw',kind:'raw',name:'Recovered',worldInfo:{entries:{0:{content:text,disable:true}}}},
  ]};}
const text='# Mira Vale\nMira Vale is a knight.\nAlias: Silver Finch\n\n# Royal Tavern\nRoyal Tavern is a tavern.\nMira Vale visits every evening.\n';

test('v9 analyzes disabled recovery drafts without changing their text, keys, boundaries or activation',()=>{
  const card=capture(text),original=structuredClone(card),old=cleanupModel(card,7),next=cleanupModel(card);
  expect(next.plan.version).toBe(9);
  expect(next.atoms).toEqual(old.atoms);expect(next.plan.groups).toEqual(old.plan.groups);
  const tags=cleanupAnnotations(next.atoms,next.plan);
  const person=tags.get(next.plan.groups[0].id)!,place=tags.get(next.plan.groups[1].id)!;
  expect(person).toMatchObject({subject:'Mira Vale',type:'character',aliases:['Silver Finch']});
  expect(place).toMatchObject({subject:'Royal Tavern',type:'place',references:[{targetId:person.id,role:'mentioned'}]});
  for(let i=0;i<next.plan.groups.length;i++)expect(cleanupReview(next.plan.groups[i],next.atoms,next.plan)).toEqual(cleanupReview(old.plan.groups[i],old.atoms,old.plan));
  expect(next.plan.groups[0].keys).not.toContain('Silver Finch');
  const out=applyCleanup(card,next.plan),rows=importBooks(out,next.plan.groups.map(g=>g.id),true)[0].rows;
  expect(rows[0].extensions.lore_tagger).toMatchObject({version:2,bookId:'annotations',id:person.id});
  expect(rows.map(row=>row.content).join('')).toBe(text);
  expect(card).toEqual(original);
});

test('unknown classification is advisory and cannot disable valid keys or erase a reviewed choice',()=>{
  const card=capture('# Moonlight\nMoonlight crosses the valley.\n'),{atoms,plan}=cleanupModel(card);
  expect(cleanupAnnotations(atoms,plan).get(plan.groups[0].id)?.type).toBeNull();
  expect(cleanupReview(plan.groups[0],atoms,plan)).toMatchObject({needsReview:false,enabled:true});
  plan.groups[0].name='My manual title';plan.groups[0].keys=['my trigger'];plan.groups[0].reviewed=true;plan.groups[0].activation='disabled';
  const row=applyCleanup(card,plan).books[0].worldInfo.entries[0];
  expect(row).toMatchObject({comment:'My manual title',key:['my trigger'],disable:true});
});

test('generic recovery title does not hide a subject and the suggestion stays optional',()=>{
  const card=capture('Mira Vale: a knight guarding the valley.'),{atoms,plan}=cleanupModel(card);
  plan.groups[0].name='Recovered section 1';plan.groups[0].keys=[];
  expect(cleanupAnnotations(atoms,plan).get(plan.groups[0].id)?.subject).toBe('Mira Vale');
  expect(plan.groups[0].name).toBe('Recovered section 1');expect(plan.groups[0].keys).toEqual([]);
});

test('old receipts remain annotation-free and preserve their exact format',()=>{
  const card=capture(text);
  for(const version of [1,2,3,4,5,6,7] as const){
    const {atoms,plan}=cleanupModel(card,version);
    expect(cleanupAnnotations(atoms,plan).size).toBe(0);
    for(const book of applyCleanup(card,plan).books)expect(book.worldInfo.entries[0].extensions.lore_tagger).toBeUndefined();
  }
});

test('compiled references omit deselected entries and do not mutate the capture',()=>{
  const card=capture(text),{plan}=cleanupModel(card),out=applyCleanup(card,plan),before=structuredClone(out);
  const both=importBooks(out,plan.groups.map(g=>g.id),true)[0].rows;
  expect(both[1].extensions.lore_tagger.references).toHaveLength(1);
  const single=importBooks(out,[plan.groups[1].id],true)[0].rows;
  expect(single[0].extensions.lore_tagger.references).toEqual([]);
  expect(out).toEqual(before);
});

test.each([8,9] as const)('version %s saves one annotated lorebook and reconciles an interrupted receipt without duplicates',async(version)=>{
  const card=capture(text),{plan}=cleanupModel(card,version),storage=new Map<string,any>();
  const inventory:{characters:any[];books:any[]}={characters:[],books:[]};
  const api:any={
    permissions:{has:async()=>true},
    userStorage:{getJson:async(path:string,options:any)=>structuredClone(storage.get(path)??options.fallback),
      setJson:async(path:string,value:any)=>{storage.set(path,structuredClone(value));}},
    world_books:{create:async(value:any)=>{inventory.books.push({...value,id:'book-1',entries:[]});return {id:'book-1'};},
      entries:{create:async(_id:string,value:any)=>{inventory.books[0].entries.push(structuredClone(value));return {id:'entry-'+inventory.books[0].entries.length};}}},
    characters:{create:async(value:any)=>{inventory.characters.push({...value,id:'character-1'});return {id:'character-1'};}},
  };
  const controller=createController(api,async()=>structuredClone(card));
  const request={id:card.id,fingerprint:card.fingerprint,books:plan.groups.map(g=>g.id),loreCleanup:plan};
  await controller('user','import',request);
  let receipt:any;
  for(let attempt=0;attempt<100;attempt++){
    receipt=await controller('user','receipt',{id:card.id});
    if(receipt.status!=='running')break;
    await new Promise(resolve=>setTimeout(resolve,2));
  }
  expect(receipt.status).toBe('done');expect(inventory.books).toHaveLength(1);
  expect(inventory.books[0].entries[0].extensions.lore_tagger.type).toBe('character');
  expect(inventory.books[0].entries[1].extensions.lore_tagger.references).toHaveLength(1);
  expect(reconcileSave(card,{...receipt,status:'interrupted'},inventory).status).toBe('done');
  await controller('user','import',request);expect(inventory.books).toHaveLength(1);expect(inventory.characters).toHaveLength(1);
});
