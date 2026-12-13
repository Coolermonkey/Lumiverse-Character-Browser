import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {collectPublicLore} from '../shared/public-lore/collect';
import {loreRetrieval,missingLore,mergeLoreRecovery} from '../shared/lore-retrieval';
import {createCardReview} from '../src/card-review';
import vendor from '../shared/vendor/publiclore.js';

const attachments=[{id:'lore',type:'lorebook',title:'World Lore'},{id:'s1',type:'advanced',title:'Scene logic'},{id:'s2',type:'script',title:'Turn counter'}];
const card:any={id:'capture',fingerprint:'one',source:'janitor-native',sourceUrl:'https://janitorai.com/characters/example',ready:true,character:{name:'Example'},books:[],notices:[],loreRetrieval:{version:1,books:attachments.map(ref=>({id:ref.id,title:ref.title,state:'missing'}))}};

test('one missing lorebook and two scripts produces a lorebook total of one',async()=>{
 const downloads:string[]=[];
 const result=await collectPublicLore({scripts:[...attachments,attachments[1]]},'unused',async(id)=>{downloads.push(id);return {id,downloadState:'error',status:404,error:'Unavailable'};},()=>{});
 expect(downloads).toEqual(['lore']);expect(result.books).toEqual([]);
 expect(result.scripts).toEqual([{id:'s1',title:'Scene logic'},{id:'s2',title:'Turn counter'}]);
 expect(loreRetrieval(result.outcomes).books).toEqual([{id:'lore',title:'World Lore',state:'missing'}]);
 expect(result.notices).toHaveLength(1);expect(result.notices[0]).toStartWith('World Lore');
 expect(vendor.lorebookScriptRefs({scripts:attachments}).map((ref:any)=>ref.id)).toEqual(['lore']);
});
test('returned script evidence overrides a stale lorebook attachment label',async()=>{
 const result=await collectPublicLore({scripts:[attachments[0]]},'unused',async(id)=>({id,title:'Script code',isJs:true,downloadState:'public',scriptSource:'throw new Error("never run")'}),()=>{});
 expect(result.scripts).toEqual([{id:'lore',title:'Script code'}]);
 expect(loreRetrieval(result.outcomes).books).toEqual([]);expect(result.notices).toEqual([]);expect(result.records.size).toBe(0);
});
test('fresh recovery removes legacy script failures without removing actual lorebook failures',()=>{
 const original={...card,notices:['Scene logic was omitted. Failed download.','World Lore was omitted. Failed download.']};
 const fresh={...card,scripts:attachments.slice(1).map(({id,title})=>({id,title})),loreRetrieval:{version:1,books:[card.loreRetrieval.books[0]]}};
 const result=mergeLoreRecovery(original,fresh);
 expect(missingLore(result).map((book:any)=>book.id)).toEqual(['lore']);expect(result.scripts).toEqual(fresh.scripts);
 expect(result.notices).toEqual(['World Lore was omitted. Failed download.']);
});
test('Scripts tab follows Lorebooks and does not add save selections or render markup',async()=>{
 const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
 let view:ReturnType<typeof createCardReview>|undefined;
 try{
  const root=document.createElement('div');document.body.append(root);
  view=createCardReview(root,{...card,scripts:[{id:'s1',title:'<script>not code</script>'},{id:'s2',title:'Turn counter'}]});
  const tabs=[...root.querySelectorAll<HTMLButtonElement>('[role=tab]')];
  expect(tabs.map(tab=>tab.textContent)).toEqual(['Details','Greetings1','Lorebooks0','Scripts2']);
  tabs[3].click();const panel=root.querySelector('#'+tabs[3].getAttribute('aria-controls')) as HTMLElement;
  expect(panel.hidden).toBe(false);expect(panel.textContent).toContain('<script>not code</script>');expect(panel.querySelector('script,input')).toBeNull();
  expect(view.selected.size).toBe(0);
  expect(root.querySelector<HTMLSelectElement>('.section-picker select')?.options.length).toBe(4);
 }finally{view?.dispose();(globalThis as any).document=old;await w.happyDOM.close();}
});
