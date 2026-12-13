import {test,expect} from 'bun:test';
import data from '../shared/vendor/character-data.js';
import {janitorPageInfo} from '../shared/page-info';
import {pageGreetingRecords,reconcilePageGreetings} from '../shared/janitor-greeting-preview';
import {createCardReview} from '../src/card-review';
import {createPageInfo} from '../src/page-info';
import {Window} from 'happy-dom';
const primary='  Initial greeting for {{user}}.\nKeep this line.  ',alternate='An alternate greeting';
const url='https://janitorai.com/characters/11111111-1111-1111-1111-111111111111';
test('explicit primary precedes alternate-only arrays and keeps its exact text',()=>{
 const meta={first_message:primary,first_messages:[alternate,'Another alternate'],alternate_greetings:[alternate]};
 expect(data.collectGreetings(meta,'Captured fallback')).toEqual([primary,alternate,'Another alternate']);
 expect(data.buildPublicCharacter(meta,'')).toMatchObject({firstMessage:primary,alternateGreetings:[alternate,'Another alternate']});
 expect(data.collectGreetings({first_messages:[primary,alternate],first_message:primary.trim()},'')).toEqual([primary.trim(),alternate]);
});
test('captured primary fills an omitted or hidden primary instead of being discarded for an alternate',()=>{
 for(const first_messages of [[alternate],['',alternate]]){
  const meta={name:'Fixture',showdefinition:false,first_messages};
  expect(data.collectGreetings(meta,primary)).toEqual([primary,alternate]);
  const result=data.assembleResult({payload:{messages:[{role:'assistant',content:primary}]}},'Definition',{},meta,'',[]);
  expect(result.character.firstMessage).toBe(primary.trim());expect(result.character.alternateGreetings).toEqual([alternate]);
 }
});
test('structured greeting text is read without coercing malformed values',()=>{
 expect(data.collectGreetings({first_message:{message:primary},first_messages:[{text:alternate},{content:'Third'},null,42,{}]},'')).toEqual([primary,alternate,'Third','']);
 expect(data.collectGreetings({},'')).toEqual([]);
 expect(data.collectGreetings({first_messages:['',alternate]},'')).toEqual(['',alternate]);
 expect(data.collectGreetings({first_messages:[{},alternate,'']},'')).toEqual(['',alternate,'']);
});
test('mirror fields do not collapse two equal alternates or a final blank scenario',()=>{
 const expected=[primary,alternate,alternate,''];
 for(const meta of [
  {first_mes:primary,alternate_greetings:[alternate,alternate,'']},
  {firstMessage:primary,firstMessages:[primary,alternate,alternate,{message:''}],alternateGreetings:[alternate,alternate,'']},
  {first_messages:[{first_message:primary},{content:alternate},alternate,'']},
  {first_message:primary,first_messages:[alternate,alternate,''],alternate_greetings:[alternate,alternate,'']},
 ]) expect(data.collectGreetings(meta,'')).toEqual(expected);
 expect(data.collectGreetings({alternate_greetings:[alternate,'']},'')).toEqual(['',alternate,'']);
 expect(data.collectGreetings({first_messages:[primary,alternate,'Write your own scenario.']},'')).toEqual([primary,alternate,'Write your own scenario.']);
});
test('opening text can come from the public record of the same card',async()=>{
 const id=url.split('/').pop()!;
 const w=new Window({url}),previousDocument=globalThis.document;
 const addStore=(store:unknown)=>{
  const script=w.document.createElement('script');
  script.type='text/plain';
  script.textContent='window.mbxM.push(JSON.parse('+JSON.stringify(JSON.stringify(store))+'))';
  w.document.head.append(script);
 };
 try{
  (globalThis as any).document=w.document;
  addStore({catalog:{characters:[{id:'other',first_message:'Wrong character'}]}});
  addStore({account:{notes:{id,first_message:'Unrelated text'}}});
  addStore({detail:{character:{id,name:'Fixture',first_messages:[primary,alternate,'Third',''],personality:'Other field'}}});
  const records=pageGreetingRecords(id);
  expect(records).toEqual([{first_messages:[primary,alternate,'Third','']}]);
  const page=data.collectGreetings(records[0],'');
  expect(reconcilePageGreetings(['',alternate,'Third',''],page)).toEqual([primary,alternate,'Third','']);
  expect(reconcilePageGreetings(['',primary,alternate,'Third'],page)).toEqual([primary,alternate,'Third','']);
  expect(reconcilePageGreetings(['',primary,alternate,'Third'],[primary,alternate,'Third','Your scenario here.'])).toEqual([primary,alternate,'Third','Your scenario here.']);
  expect(reconcilePageGreetings(['','Different alternate','Third',''],page)).toEqual(['','Different alternate','Third','']);
  expect(reconcilePageGreetings(['',alternate,'Third',''],['',alternate,'Third',''])).toEqual(['',alternate,'Third','']);
  expect(reconcilePageGreetings(['',alternate],[])).toEqual(['',alternate]);
  expect(pageGreetingRecords('22222222-2222-2222-2222-222222222222')).toEqual([]);
 }finally{(globalThis as any).document=previousDocument;await w.happyDOM.close();}
});
test('Janitor Info and Review display the primary first and retain each alternate',async()=>{
 const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
 try{
  const meta={name:'Fixture',first_message:{message:primary},first_messages:[alternate,'Third',''],showdefinition:true,personality:'Definition'};
  const infoRoot=document.createElement('div'),reviewRoot=document.createElement('div');document.body.append(infoRoot,reviewRoot);
  const info=createPageInfo({ui:{showModal:()=>({root:infoRoot,dismiss(){},onDismiss(){}})}} as any,{url},'janitor',{extract:async()=>{},retry:async()=>{},closed(){}});
  info.show(janitorPageInfo(meta,url,data.collectGreetings(meta,'')));
  createCardReview(reviewRoot,{source:'janitor',ready:true,character:data.buildPublicCharacter(meta,''),books:[]});
  for(const root of [infoRoot,reviewRoot]){
   [...root.querySelectorAll<HTMLButtonElement>('[role=tab]')].find(t=>t.textContent?.startsWith('Greetings'))!.click();
   const slide=()=>root.querySelector('.greeting-slide')!.textContent!;
   expect(slide()).toContain('Initial greeting for {{user}}.');expect(slide()).not.toContain(alternate);
   root.querySelector<HTMLButtonElement>('[aria-label="Next greeting"]')!.click();expect(slide()).toContain(alternate);
   root.querySelector<HTMLButtonElement>('[aria-label="Next greeting"]')!.click();expect(slide()).toContain('Third');
   root.querySelector<HTMLButtonElement>('[aria-label="Next greeting"]')!.click();expect(slide()).toContain('This entry has no text');
   expect(root.querySelector('.greeting-slide')?.getAttribute('aria-label')).toContain('Greeting 4 of 4');
   root.querySelector<HTMLButtonElement>('[aria-label="Next greeting"]')!.click();expect(slide()).toContain('Initial greeting for {{user}}.');
  }
  expect(reviewRoot.querySelector('.review-text')!.textContent).toBe('Definition');
 }finally{(globalThis as any).document=previous;await w.happyDOM.close();}
});
