import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createCardReview} from '../src/card-review';
import {recoveredLoreBooks} from '../shared/recovered-lore';
const card={id:'fixture',source:'chub',ready:true,hasAvatar:false,character:{name:'Review fixture',creator:'A creator',description:'  Exact description\n<img src=x onerror=bad>\n',personality:'Patient',scenario:'A quiet library',firstMessage:'',alternateGreetings:['Second {{user}}','Third'],exampleMessages:'Example',creatorNotes:'Notes',systemPrompt:'System',postHistoryInstructions:'After',tags:['Fantasy','<style>']},notices:['A source warning'],books:[{id:'public',name:'Library',kind:'public',worldInfo:{entries:[{comment:'The gate',key:['gate'],content:'Exact lore <script>bad()</script>'}]}},{id:'raw',name:'Recovered',kind:'raw',worldInfo:{entries:[{content:'Recovered text',key:[]}]}}]};
async function fixture(run:(f:any)=>void|Promise<void>,value:any=card){
 const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
 try{const root=document.createElement('div');document.body.append(root);const view=createCardReview(root,value);await run({w,root,view,tabs:[...root.querySelectorAll<HTMLButtonElement>('[role=tab]')],panels:[...root.querySelectorAll<HTMLElement>('[role=tabpanel]')]});}
 finally{(globalThis as any).document=old;await w.happyDOM.close();}
}

test('recovered names stay clean, entry counts stay concise, and inferred keys are labeled suggestions',()=>{
 const books=recoveredLoreBooks('Name(Arden)\nAge(34)\nOccupation(Cartographer)',[{id:'arden',title:'ARDEN : '}],'Travelers').books;
 return fixture(({root,w}:any)=>{
  const book=root.querySelector('.review-book');
  expect(book.querySelector('strong').textContent).toBe('Arden');
  expect(book.querySelector('.review-book-meta').textContent).toBe('1 entry');
  expect(book.textContent).not.toContain('completeness unknown');
  expect(book.textContent).not.toContain('entries import disabled');
  const contents=book.querySelector('details');contents.open=true;contents.dispatchEvent(new w.Event('toggle'));
  const entry=contents.querySelector('.review-entry');entry.open=true;entry.dispatchEvent(new w.Event('toggle'));
  expect(entry.querySelector('summary').textContent).toBe('Arden · Disabled');
  expect(entry.querySelector('p').textContent).toBe('Suggested keys: Arden');
 },{...card,books});
});
test('review exposes notices, three accessible sections and optional fields under Details',()=>fixture(({w,root,tabs,panels}:any)=>{
 expect(root.querySelector('.review-header').textContent).toContain('Chub.ai');expect(root.textContent).toContain('A creator');
 expect(root.querySelector('.review-text').textContent).toBe(card.character.description);expect(root.querySelectorAll('img,script,style')).toHaveLength(0);
 expect(root.querySelector('.review-notices').open).toBe(false);expect(root.textContent).toContain('A source warning');
 expect(root.querySelector('.review-reader>.review-notices')).not.toBeNull();
 expect(panels.map((p:any)=>p.hidden)).toEqual([false,true,true]);
 const extra=panels[0].querySelector('.review-additional');
 expect(extra.querySelector('summary').textContent).toBe('Additional details');expect(extra.open).toBe(false);
 expect(extra.querySelector('.review-field')).toBeNull();
 extra.open=true;extra.dispatchEvent(new w.Event('toggle'));
 expect([...extra.querySelectorAll('.review-text')].map((el:any)=>el.textContent)).toEqual(['Notes','Example','System','After']);
 tabs[0].dispatchEvent(new w.KeyboardEvent('keydown',{key:'End',bubbles:true,cancelable:true}));expect(document.activeElement).toBe(tabs[2]);expect(panels[2].hidden).toBe(false);
 tabs[0].click();expect(extra.open).toBe(true);
 for(const tab of tabs){expect(root.querySelector('#'+tab.getAttribute('aria-controls'))).not.toBeNull();}
}));
test('expanding creator notes renders their supported HTML once and preserves literal prompt text',async()=>{
 const creatorNotes='<p style="text-align: center"><strong>Welcome</strong></p><a href="/guide">Guide</a><details><summary>More</summary>Author text</details>';
 const prompt='Use <character> & keep {{user}}.\nSecond line.';
 const value={...card,source:'janitor-native',sourceUrl:'https://janitorai.com/characters/example',character:{name:'Example',creatorNotes,systemPrompt:prompt,exampleMessages:'  '}};
 await fixture(({root,tabs,w}:any)=>{
   tabs[0].click();
   const extra=root.querySelector('.review-additional');
   extra.open=true;extra.dispatchEvent(new w.Event('toggle'));
   const rich=extra.querySelector('.page-content');
   expect(rich.querySelector('p').style.textAlign).toBe('center');expect(rich.querySelector('strong').textContent).toBe('Welcome');
   expect(rich.querySelector('a').href).toBe('https://janitorai.com/guide');expect(rich.textContent).not.toContain('style=');
   expect(extra.querySelector('.review-text').textContent).toBe(prompt);
   expect([...extra.querySelectorAll('.review-field>h3')].map((el:any)=>el.textContent)).toEqual(['Creator notes','System prompt']);
   extra.open=false;extra.dispatchEvent(new w.Event('toggle'));extra.open=true;extra.dispatchEvent(new w.Event('toggle'));
   expect(extra.querySelector('.page-content')).toBe(rich);expect(extra.querySelectorAll('strong')).toHaveLength(1);
   expect(value.character.creatorNotes).toBe(creatorNotes);
 },value);
});
test('review greetings preserve the empty first slot, exact text and current greeting across tabs',()=>fixture(({root,tabs}:any)=>{
 tabs[1].click();expect(root.querySelector('[aria-label="Greeting number"]').value).toBe('1');expect(root.querySelector('.greeting-slide').textContent).toContain('no text');
 root.querySelector('[aria-label="Next greeting"]').click();expect(root.querySelector('.greeting-slide .review-text').textContent).toBe('Second {{user}}');
 tabs[0].click();tabs[1].click();expect(root.querySelector('[aria-label="Greeting number"]').value).toBe('2');
 expect(root.querySelectorAll('.greeting-slide')).toHaveLength(1);
}));
test('review tab keys select sections while greeting keys step once and leave number editing native',()=>fixture(({root,tabs,w}:any)=>{
 const press=(target:HTMLElement,key:string)=>target.dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
 const input=root.querySelector('[aria-label="Greeting number"]'),frame=root.querySelector('.greeting-slide');
 press(tabs[0],'ArrowRight');expect(tabs[1].getAttribute('aria-selected')).toBe('true');expect(input.value).toBe('1');
 press(frame,'ArrowRight');expect(input.value).toBe('2');
 press(frame,'ArrowRight');expect(input.value).toBe('3');
 press(input,'ArrowLeft');expect(input.value).toBe('3');
 press(root.querySelector('.review-footer'),'ArrowLeft');expect(input.value).toBe('2');
 tabs[2].click();press(tabs[2],'ArrowLeft');expect(tabs[1].getAttribute('aria-selected')).toBe('true');expect(input.value).toBe('2');
}));
test('lorebook choices survive tabs, raw entries remain marked disabled, and saved selections can be locked',()=>fixture(({root,view,tabs,w}:any)=>{
 const checks=root.querySelectorAll('input[type=checkbox]');expect([...view.selected]).toEqual(['public','raw']);
 checks[0].checked=false;checks[0].dispatchEvent(new w.Event('change'));tabs[1].click();tabs[2].click();expect([...view.selected]).toEqual(['raw']);expect(root.querySelector('.review-selection').textContent).toBe('1 selected');
 const contents=root.querySelectorAll('.review-book>details');contents[1].open=true;contents[1].dispatchEvent(new w.Event('toggle'));
 const entry=contents[1].querySelector('details');expect(entry.querySelector('summary').textContent).toContain('Disabled');entry.open=true;entry.dispatchEvent(new w.Event('toggle'));
 expect(entry.textContent).toContain('Keys: None');expect(entry.textContent).toContain('Recovered text');
 view.lock(true);expect([...checks].every((c:any)=>c.disabled)).toBe(true);view.lock(false);expect(checks[0].disabled).toBe(false);
}));
test('empty fields and absent lorebooks use clear empty states, while saved book selection is accurate',async()=>{
 await fixture(({root,tabs}:any)=>{expect(tabs).toHaveLength(3);expect(root.textContent).toContain('No lorebooks retrieved');expect(root.querySelectorAll('.review-field')).toHaveLength(1);expect(root.querySelector('.review-additional')).toBeNull();expect(root.querySelectorAll('input[type=checkbox]')).toHaveLength(0);},{...card,character:{name:'Minimal',creatorNotes:'  '},notices:[],books:[]});
 await fixture(({view,root}:any)=>{expect([...view.selected]).toEqual(['public']);expect(root.querySelectorAll('input[type=checkbox]')[1].checked).toBe(false);},{...card,receipt:{status:'done',selectedBooks:['public']}});
});

test('Janitor review starts with attached lorebooks and keeps desktop and phone navigation in sync',async()=>{
  const janitor={...card,source:'janitor-native'};
  await fixture(({tabs,panels,root,w}:any)=>{
    const picker=root.querySelector('.section-picker select');
    expect(panels[2].hidden).toBe(false);expect(picker.selectedIndex).toBe(2);
    tabs[2].dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
    expect(tabs).toHaveLength(4);expect(picker.options.length).toBe(4);
    expect(tabs[3].textContent).toStartWith('Scripts');expect(tabs[3].getAttribute('aria-selected')).toBe('true');
    expect(picker.selectedIndex).toBe(3);expect(panels.map((panel:any)=>panel.hidden)).toEqual([true,true,true,false]);
    tabs[3].dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
    expect(picker.selectedIndex).toBe(0);expect(panels[0].hidden).toBe(false);
    picker.selectedIndex=1;picker.dispatchEvent(new w.Event('change'));
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');expect(panels[1].hidden).toBe(false);
  },janitor);
  await fixture(({panels}:any)=>expect(panels[0].hidden).toBe(false),{...janitor,books:[]});
  await fixture(({panels}:any)=>expect(panels[2].hidden).toBe(false),{...janitor,books:[],loreRetrieval:{version:1,books:[{id:'missing',state:'missing'}]}});
  await fixture(({panels}:any)=>expect(panels[2].hidden).toBe(false),{...janitor,books:[],loreRecoveryJob:{id:'running',status:'running'}});
});
