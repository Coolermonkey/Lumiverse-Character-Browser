import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {bindOriginalPopups} from '../src/original-popups';
import {mountOriginalCard} from '../src/original-card';

const term=(name:string)=>'<span class="_root_l8p4e_1" style="display:inline-flex"><button type="button" style="cursor:help">'+name+'<span>?</span></button><span class="_popup_l8p4e_7" style="display:grid;--bg-dark:#17131e;width:240px">Description</span></span>';
test('Janitor inline terms start collapsed and only one tooltip is open at a time',async()=>{
 const win=new Window(),doc=win.document;
 doc.body.innerHTML=term('First')+term('Second');
 try{
  expect(bindOriginalPopups(doc as any)).toBe(2);
  expect(bindOriginalPopups(doc as any)).toBe(0);
  const [a,b]=doc.querySelectorAll<HTMLButtonElement>('._root_l8p4e_1 > button');
  const [one,two]=doc.querySelectorAll<HTMLElement>('._popup_l8p4e_7');
  expect(one.hidden&&two.hidden).toBe(true);expect(one.style.display).toBe('none');
  expect(a.getAttribute('aria-expanded')).toBe('false');
  a.querySelector('span')!.click();
  expect(one.inert).toBe(false);expect(one.style.display).toBe('grid');
  expect(a.getAttribute('aria-controls')).toBe(one.id);
  b.click();expect(one.hidden).toBe(true);expect(two.hidden).toBe(false);
  b.click();expect(two.hidden).toBe(true);
  b.click();two.querySelector('button')!.click();
  expect(two.hidden).toBe(true);expect(doc.activeElement===b).toBe(true);
 }finally{await win.happyDOM.close();}
});

test('sanitized inline tooltips support Escape, outside press and preview cleanup',async()=>{
 const w=new Window(),doc=w.document,root=doc.createElement('section');doc.body.append(root);
 const cleanup:Array<()=>void>=[];
 try{
  expect(mountOriginalCard(root as any,'<div><p>See '+term('Term')+'</p></div>','https://janitorai.com/characters/test','janitor',fn=>cleanup.push(fn))).toBe(true);
  const shadow=root.firstElementChild!.shadowRoot!,button=shadow.querySelector('button')!,popup=shadow.querySelector<HTMLElement>('._popup_l8p4e_7')!;
  expect(popup.hidden).toBe(true);
  button.click();expect(popup.hidden).toBe(false);
  doc.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));expect(popup.hidden).toBe(true);
  button.click();doc.body.dispatchEvent(new w.Event('pointerdown',{bubbles:true}));expect(popup.hidden).toBe(true);
  button.click();expect(cleanup).toHaveLength(1);cleanup[0]();expect(popup.hidden).toBe(true);
 }finally{await w.happyDOM.close();}
});

test('unrelated buttons, unrelated popup classes and other providers keep their content',async()=>{
 const w=new Window(),doc=w.document;
 try{
  doc.body.innerHTML=term('Label').replace('button','strong').replace('/button','/strong')+term('Other').replace('_root_l8p4e_1','another-root');
  expect(bindOriginalPopups(doc as any)).toBe(0);
  const root=doc.createElement('section');
  expect(mountOriginalCard(root as any,'<div><p>See '+term('Other')+'</p></div>','https://chub.ai/characters/test','chub')).toBe(true);
  expect(root.firstElementChild!.shadowRoot!.querySelector<HTMLElement>('._popup_l8p4e_7')!.hidden).toBe(false);
 }finally{await w.happyDOM.close();}
});

test('saved-site popup stays hidden until its disclosure opens, closes with focus restored, and binds once',async()=>{
  const win=new Window(),doc=win.document;
  doc.body.innerHTML='<div class="_root_l8p4e_1"><div><details name="rooms"><summary><i></i></summary><i></i></details><span><span class="_popup_l8p4e_7" style="display:grid"><p>Room</p></span></span></div></div>';
  const popup=doc.querySelector<HTMLElement>('._popup_l8p4e_7')!,details=doc.querySelector('details')!,summary=doc.querySelector('summary')!;
  try{
    expect(bindOriginalPopups(doc as any)).toBe(1);expect(bindOriginalPopups(doc as any)).toBe(0);
    expect(popup.style.visibility).toBe('hidden');expect(popup.inert).toBe(true);expect(popup.style.display).toBe('grid');
    details.open=true;details.dispatchEvent(new win.Event('toggle'));
    expect(popup.style.visibility).toBe('visible');expect(popup.inert).toBe(false);
    popup.querySelector('button')!.click();expect(details.open).toBe(false);expect(popup.inert).toBe(true);expect(doc.activeElement===summary).toBe(true);
    details.open=true;details.dispatchEvent(new win.Event('toggle'));summary.dispatchEvent(new win.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    expect(details.open).toBe(false);expect(popup.style.visibility).toBe('hidden');
  }finally{await win.happyDOM.close();}
});

test('ordinary disclosures and unmatched popup shapes are not changed',async()=>{
  const win=new Window(),doc=win.document;
  doc.body.innerHTML='<details open><summary>Ordinary</summary><span>Text</span></details><div class="_root_l8p4e_1"><span class="_popup_l8p4e_7">No controlling disclosure</span></div>';
  try{expect(bindOriginalPopups(doc as any)).toBe(0);expect(doc.querySelector('details')!.open).toBe(true);expect(doc.querySelector('button')).toBeNull();}
  finally{await win.happyDOM.close();}
});
