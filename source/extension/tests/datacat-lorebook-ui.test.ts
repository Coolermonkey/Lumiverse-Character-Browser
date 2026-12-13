import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createPageInfo} from '../src/page-info';
const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
const raw=JSON.stringify({name:'City archive',entries:[{name:'Harbor',content:'Harbor lore.'}]});
const book={id:'embedded',title:'City archive',kind:'lorebook',attachmentType:'embedded',canOpen:true,visibility:'unknown'};
const detail=()=>({source:'datacat',id:'embedded',kind:'lorebook',title:'City archive',entryCount:1,rawJson:raw});
async function fixture(run:(f:any)=>Promise<void>,load:()=>Promise<any>=async()=>detail()){
 const win=new Window(),old=globalThis.document;(globalThis as any).document=win.document;
 const root=document.createElement('div');document.body.append(root);let dismissed=()=>{},closed=0,extracts=0,reads=0;
 const view=createPageInfo({ui:{showModal:()=>({root,onDismiss:(f:any)=>dismissed=f,dismiss:()=>{closed++;dismissed();}})}} as any,{id:'11111111-1111-4111-8111-111111111111',name:'Card',url:'https://datacat.run/characters/recent/11111111-1111-4111-8111-111111111111'},'datacat',{extract:async()=>{extracts++;},retry:async()=>{},closed(){},loadLorebook:async()=>{reads++;return load();}});
 const info={name:'Card',definitionPublic:true,lorebooks:[book]};
 const button=(p:ParentNode,t:string)=>[...p.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent===t)!;
 try{view.show(info);await tick();await run({win,root,view,info,button,get reads(){return reads;},get extracts(){return extracts;},get closed(){return closed;},get surface(){return root.querySelector('.info-card-surface')!;},get page(){return root.querySelector('.info-lorebook-view')!;},open:async()=>{button(root,'Lorebooks').click();root.querySelector<HTMLButtonElement>('.info-lorebook-card')!.click();await tick();}});}
 finally{if(!closed)view.dismiss();(globalThis as any).document=old;await win.happyDOM.close();}
}
test('Datacat desktop and mobile lorebook navigation preserves the card and shows Entries/JSON without About',()=>fixture(async f=>{
 const picker=f.surface.querySelector('.section-picker select'),index=[...picker.options].findIndex((o:any)=>o.textContent==='Lorebooks');expect(index).toBeGreaterThanOrEqual(0);
 picker.selectedIndex=index;picker.dispatchEvent(new f.win.Event('change'));const scroll=f.surface.querySelector('.info-scroll');scroll.scrollTop=113;
 const box=f.surface.querySelector('.info-lorebook-card');expect(box.textContent).toContain('Embedded lorebook');expect(f.reads).toBe(0);box.click();await tick();
 expect(f.page.textContent).toContain('Datacat · Lorebook');expect(f.page.querySelector('.lb-entry-prose').textContent).toBe('Harbor lore.');expect(f.surface.hidden).toBe(true);expect(f.page.querySelector('[role="tablist"]')).toBeNull();expect(f.page.textContent).not.toContain('visibility');
 f.button(f.page,'Raw JSON').click();expect(f.page.querySelector('pre').textContent).toBe(raw);
 f.page.querySelector('[aria-label="Back to card preview"]').click();expect(scroll.scrollTop).toBe(113);expect(picker.selectedIndex).toBe(index);expect(document.activeElement).toBe(box);
 await f.open();f.page.querySelector('[aria-label="Close card preview"]').click();expect(f.closed).toBe(1);expect(f.extracts).toBe(0);
}));
test('Datacat unknown metadata offers an explicit export check without claiming an attached book',()=>fixture(async f=>{
 f.view.show({...f.info,lorebooks:[],lorebookExportCheck:true});await tick();f.button(f.root,'Lorebooks').click();
 expect(f.surface.querySelector('.info-lorebook-card')).toBeNull();expect(f.reads).toBe(0);
 f.button(f.surface,'Check card export for lorebook').click();await tick();expect(f.reads).toBe(1);expect(f.page.textContent).toContain('does not include an embedded lorebook');expect(f.page.querySelector('pre')).toBeNull();expect(f.extracts).toBe(0);
},async()=>({source:'datacat',id:'embedded',title:'Card',kind:'lorebook',notice:'This export does not include an embedded lorebook.'})));
test('Datacat source-only attachments are not clickable and do not run scripts',()=>fixture(async f=>{
 f.view.show({...f.info,lorebooks:[{...book,id:'source-abc',attachmentType:'linked',canOpen:false,description:'<script>bad()</script>Source only'}]});await tick();f.button(f.root,'Lorebooks').click();
 const row=f.surface.querySelector('.info-lorebook-card');expect(row.tagName).toBe('ARTICLE');expect(row.textContent).not.toContain('bad()');expect(f.surface.textContent).not.toContain('Scripts');expect(f.reads).toBe(0);
}));
test('Datacat verification errors and wrong-source results retry in place',async()=>{
 let attempts=0;await fixture(async f=>{await f.open();expect(f.page.textContent).toContain('Verify downloads');f.button(f.page,'Retry lorebook').click();await tick();expect(f.page.textContent).toContain('different lorebook');f.button(f.page,'Retry lorebook').click();await tick();expect(f.page.textContent).toContain('Harbor lore.');},async()=>{attempts++;if(attempts===1)throw Error('Use Verify downloads');return attempts===2?{...detail(),source:'janitor'}:detail();});
});
test('late Datacat lorebook responses cannot reopen a closed or replaced view',async()=>{
 for(const action of ['back','close','replace']){let resolve!:(v:any)=>void;const pending=new Promise(yes=>resolve=yes);
  await fixture(async f=>{await f.open();if(action==='replace')f.view.show(f.info);else f.page.querySelector('[aria-label="'+(action==='back'?'Back to card preview':'Close card preview')+'"]').click();resolve(detail());await tick();expect(f.page.hidden).toBe(true);expect(f.page.textContent).not.toContain('Harbor lore.');},()=>pending);
 }
});
