import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createPageInfo} from '../src/page-info';
const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
const books=[{id:'embedded',title:'Port records',kind:'lorebook',attachmentType:'embedded',canOpen:true,visibility:'unknown'},{id:'linked-7',title:'Coast guide',kind:'lorebook',attachmentType:'linked',canOpen:true,visibility:'unknown'}];
const raw=JSON.stringify({name:'Port records',entries:{a:{name:'The harbor',keys:['Harbor'],content:'Exact harbor text.',extensions:{custom:true}}}});
const detail=(id='embedded')=>({source:'saucepan',id,title:books.find(b=>b.id===id)!.title,kind:'lorebook',rawJson:raw,entryCount:1});
async function fixture(run:(f:any)=>Promise<void>,load:((id:string)=>Promise<any>)=async id=>detail(id)){
 const win=new Window(),old=globalThis.document;(globalThis as any).document=win.document;
 const root=document.createElement('div');document.body.append(root);let dismiss=()=>{},closed=0,extracts=0;const calls:string[]=[];
 const view=createPageInfo({ui:{showModal:()=>({root,onDismiss:(f:any)=>{dismiss=f;},dismiss:()=>{closed++;dismiss();root.remove();}})}} as any,{id:'author/captain',path:'author/captain',name:'Captain',url:'https://saucepan.ai/characters/author/captain'},'saucepan',{extract:async()=>{extracts++;},retry:async()=>{},closed(){},loadLorebook:async id=>{calls.push(id);return load(id);}});
 const info={name:'Captain',definitionPublic:true,descriptionHtml:'<p>Captain description</p>',lorebooks:books};
 const button=(p:ParentNode,t:string)=>[...p.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent===t)!;
 try{view.show(info);await tick();await run({win,root,view,info,calls,button,get closed(){return closed;},get extracts(){return extracts;},get surface(){return root.querySelector('.info-card-surface')!;},get page(){return root.querySelector('.info-lorebook-view')!;},open:async(i=0)=>{button(root,'Lorebooks').click();root.querySelectorAll<HTMLButtonElement>('.info-lorebook-card')[i].click();await tick();}});}
 finally{if(!closed)view.dismiss();(globalThis as any).document=old;await win.happyDOM.close();}
}
test('Saucepan desktop tab and mobile picker open directly to Entries with exact JSON and restore Back state',()=>fixture(async f=>{
 const picker=f.surface.querySelector('.section-picker select'),index=[...picker.options].findIndex((o:any)=>o.textContent==='Lorebooks');
 expect(index).toBeGreaterThanOrEqual(0);picker.selectedIndex=index;picker.dispatchEvent(new f.win.Event('change'));
 expect(f.surface.textContent).not.toContain('Scripts');expect(f.surface.textContent).not.toContain('Page visibility');
 const boxes=f.surface.querySelectorAll('.info-lorebook-card');expect(boxes).toHaveLength(2);expect(boxes[0].textContent).toContain('Attached lorebook');expect(boxes[1].textContent).toContain('Attached lorebook');
 const scroll=f.surface.querySelector('.info-scroll');scroll.scrollTop=117;boxes[0].click();await tick();
 expect(f.surface.hidden).toBe(true);expect(f.page.hidden).toBe(false);expect(f.page.textContent).toContain('Saucepan · Lorebook');expect(f.page.querySelector('.lb-entry-prose').textContent).toBe('Exact harbor text.');
 expect([...f.page.querySelectorAll('button')].some((b:any)=>b.textContent==='About')).toBe(false);expect(f.page.textContent).not.toContain('Code visibility');
 f.button(f.page,'Raw JSON').click();expect(f.page.querySelector('pre').textContent).toBe(raw);
 f.page.querySelector('[aria-label="Back to card preview"]').click();expect(f.surface.hidden).toBe(false);expect(scroll.scrollTop).toBe(117);expect(document.activeElement).toBe(boxes[0]);expect(picker.selectedIndex).toBe(index);expect(boxes[0].textContent).toContain('Attached lorebook');
 await f.open(1);expect(f.page.querySelector('h2').textContent).toBe('Coast guide');f.page.querySelector('[aria-label="Close card preview"]').click();expect(f.closed).toBe(1);expect(f.extracts).toBe(0);expect(f.calls).toEqual(['embedded','linked-7']);
}));
test('Saucepan access failure retries in place and mismatched source data is rejected',async()=>{
 let attempt=0;await fixture(async f=>{await f.open();expect(f.page.textContent).toContain('Source denied access (403)');f.button(f.page,'Retry lorebook').click();await tick();expect(f.page.textContent).toContain('different lorebook');f.button(f.page,'Retry lorebook').click();await tick();expect(f.page.textContent).toContain('Exact harbor text.');expect(f.calls).toHaveLength(3);expect(f.extracts).toBe(0);},async()=>{attempt++;if(attempt===1)throw Error('Source denied access (403)');return attempt===2?{...detail(),source:'janitor'}:detail();});
});
test('late Saucepan lorebook reads cannot reopen after Back, Close or replacement',async()=>{
 for(const action of ['back','close','show']){let resolve!:(v:any)=>void;const pending=new Promise(yes=>resolve=yes);
  await fixture(async f=>{await f.open();if(action==='show')f.view.show({...f.info,name:'Replacement'});else f.page.querySelector('[aria-label="'+(action==='back'?'Back to card preview':'Close card preview')+'"]').click();resolve({...detail(),title:'Late title'});await tick();expect(f.page.hidden).toBe(true);expect(f.page.textContent).not.toContain('Late title');},()=>pending);
 }
});
test('Saucepan empty attachment list has an honest empty state without a Scripts section',()=>fixture(async f=>{
 f.view.show({...f.info,lorebooks:[]});await tick();f.button(f.root,'Lorebooks').click();expect(f.surface.querySelectorAll('.info-lorebook-card')).toHaveLength(0);expect(f.surface.textContent).toContain('No lorebooks are attached');expect(f.surface.textContent).not.toContain('Scripts');
}));
