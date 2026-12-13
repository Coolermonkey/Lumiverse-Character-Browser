import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {compactBrowseControls} from '../src/compact-browse';
import {createTagPicker} from '../src/tag-picker';

async function dom(run:(w:Window,panel:HTMLElement,header:HTMLElement,options:HTMLElement,trigger:HTMLButtonElement)=>Promise<void>){
 const w=new Window(),doc=w.document,panel=doc.createElement('div'),header=doc.createElement('header'),options=doc.createElement('div'),trigger=doc.createElement('button');
 doc.body.append(panel);panel.append(header);header.append(trigger,options);
 try{await run(w,panel as any,header as any,options as any,trigger as any);}finally{await w.happyDOM.close();}
}

test('Apply commits the tag draft on the completed click without opening a card',()=>dom(async(w,panel,header,options,trigger)=>{
 let draft:any[]=[],applied:any[]=[],opens=0;
 const picker=createTagPicker(options,w.document.createElement('div') as any,'chub',{changed:tags=>draft=tags});
 const control=compactBrowseControls(panel,header,options,trigger,{begin:()=>picker.activate(),end:apply=>{picker.deactivate();if(apply)applied=draft;else draft=[];}});
 const card=w.document.createElement('button');card.onclick=()=>opens++;panel.append(card as any);
 control.setCompact(true);trigger.click();
 const input=options.querySelector<HTMLInputElement>('input[type=search]')!;input.value='Fantasy';input.dispatchEvent(new w.Event('input'));
 try{
  options.querySelector<HTMLInputElement>('.include-tag-options input')!.click();
  const done=options.querySelector<HTMLButtonElement>('.compact-options-done')!;
  options.scrollTop=220;
  done.dispatchEvent(new w.PointerEvent('pointerdown',{bubbles:true,composed:true,pointerId:10}));
  // Collapsing here moves Apply (and can expose a card) before pointerup/click.
  expect(trigger.getAttribute('aria-expanded')).toBe('true');expect(options.scrollTop).toBe(220);
  done.dispatchEvent(new w.PointerEvent('pointerup',{bubbles:true,composed:true,pointerId:10}));
  done.dispatchEvent(new w.PointerEvent('click',{bubbles:true,composed:true,pointerId:10,detail:1}));
  expect(applied).toHaveLength(1);expect(trigger.getAttribute('aria-expanded')).toBe('false');expect(opens).toBe(0);
 }finally{picker.dispose();control.dispose();}
}));

test('compact outside tap dismisses without activating a card underneath',()=>dom(async(w,panel,header,options,trigger)=>{
 let clicks=0;const card=w.document.createElement('button');card.onclick=()=>clicks++;panel.append(card as any);
 const control=compactBrowseControls(panel,header,options,trigger,{begin:()=>{},end:()=>{}});control.setCompact(true);trigger.click();
 try{
  card.dispatchEvent(new w.PointerEvent('pointerdown',{bubbles:true,cancelable:true,composed:true,pointerId:7}));
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  card.dispatchEvent(new w.PointerEvent('click',{bubbles:true,cancelable:true,composed:true,pointerId:7,detail:1}));expect(clicks).toBe(0);
  card.dispatchEvent(new w.PointerEvent('pointerdown',{bubbles:true,pointerId:8}));card.dispatchEvent(new w.MouseEvent('click',{bubbles:true,detail:1}));expect(clicks).toBe(1);
 }finally{control.dispose();}
}));

test('taps and scrolls within the open controls retain draft, scroll and open state',()=>dom(async(w,panel,header,options,trigger)=>{
 let ends=0;const check=w.document.createElement('input');check.type='checkbox';options.append(check as any);
 const control=compactBrowseControls(panel,header,options,trigger,{begin:()=>{},end:()=>ends++});control.setCompact(true);trigger.click();
 try{
  options.scrollTop=180;panel.scrollTop=450;
  check.dispatchEvent(new w.PointerEvent('pointerdown',{bubbles:true,composed:true,pointerId:3}));check.click();
  panel.dispatchEvent(new w.Event('scroll'));control.setCompact(true);
  expect(check.checked).toBe(true);expect(trigger.getAttribute('aria-expanded')).toBe('true');expect(options.scrollTop).toBe(180);expect(ends).toBe(0);
  expect(header.classList.contains('tucked')).toBe(false);
 }finally{control.dispose();}
}));

test('canceled outside gesture does not swallow a later keyboard activation',()=>dom(async(w,panel,header,options,trigger)=>{
 let clicks=0;const card=w.document.createElement('button');card.onclick=()=>clicks++;panel.append(card as any);
 const control=compactBrowseControls(panel,header,options,trigger,{begin:()=>{},end:()=>{}});control.setCompact(true);trigger.click();
 try{card.dispatchEvent(new w.PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerId:4}));card.dispatchEvent(new w.PointerEvent('pointercancel',{bubbles:true,pointerId:4}));card.click();expect(clicks).toBe(1);}finally{control.dispose();}
}));
