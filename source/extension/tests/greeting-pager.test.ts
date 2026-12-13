import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createGreetingPager,type GreetingPreview} from '../src/greeting-pager';

const entries: GreetingPreview[]=[{title:'First greeting',html:'One'},{title:'Alternate greeting 1',html:'Two'},{title:'A named beginning',html:'Three'}];
async function fixture(run:(f:any)=>void|Promise<void>,items=entries){
 const w=new Window(),oldDoc=globalThis.document,oldStyle=globalThis.getComputedStyle;
 (globalThis as any).document=w.document;(globalThis as any).getComputedStyle=w.getComputedStyle.bind(w);
 const scroll=document.createElement('div'),panel=document.createElement('section');scroll.append(panel);document.body.append(scroll);let renders=0;
 const rendered:string[]=[];
 try{
  createGreetingPager(panel,items,(field,html)=>{renders++;rendered.push(html);field.innerHTML='<p>'+html+'</p><a href="https://example.test">Link</a><pre>Code</pre>';},scroll);
  const frame=panel.querySelector('.greeting-slide'),input=panel.querySelector('input'),previous=panel.querySelector('[aria-label="Previous greeting"]'),next=panel.querySelector('[aria-label="Next greeting"]');
  const touch=(target:HTMLElement,type:string,x:number,y:number,count=1)=>{const event=new w.Event(type,{bubbles:true,cancelable:true});const touches=Array.from({length:count},(_,i)=>({identifier:i,clientX:x+i*15,clientY:y+i*15}));Object.defineProperties(event,{touches:{value:type==='touchend'?[]:touches},changedTouches:{value:touches}});target.dispatchEvent(event);return event;};
  await run({w,scroll,panel,frame,input,previous,next,touch,rendered,getRenders:()=>renders});
 }finally{(globalThis as any).document=oldDoc;(globalThis as any).getComputedStyle=oldStyle;await w.happyDOM.close();}
}
test('first greeting opens immediately, arrows wrap and only the active greeting is rendered',()=>fixture(({input,previous,next,panel,getRenders,rendered}:any)=>{
 expect(input.value).toBe('1');expect(previous.disabled).toBe(false);expect(next.disabled).toBe(false);expect(getRenders()).toBe(1);expect(panel.textContent).not.toContain('Two');
 next.click();expect(input.value).toBe('2');expect(rendered).toEqual(['One','Two']);expect(panel.querySelectorAll('.greeting-slide')).toHaveLength(1);expect(panel.textContent).not.toContain('One');
 next.click();expect(input.value).toBe('3');expect(next.disabled).toBe(false);next.click();expect(input.value).toBe('1');previous.click();expect(input.value).toBe('3');
}));
test('number jumping waits for commit, accepts Enter, clamps ranges and recovers invalid input',()=>fixture(({input,panel,w}:any)=>{
 input.value='3';input.dispatchEvent(new w.Event('input'));expect(panel.querySelector('.greeting-title').textContent).toBe('First greeting');
 input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));expect(panel.querySelector('.greeting-title').textContent).toBe('A named beginning');
 for(const [value,expected] of [['99','3'],['0','1'],['1.5','1'],['','1']]){input.value=value;input.dispatchEvent(new w.Event('change'));expect(input.value).toBe(expected);}
 input.value='2';input.dispatchEvent(new w.Event('blur'));expect(input.value).toBe('2');input.value='3';input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape'}));expect(input.value).toBe('2');
}));
test('touch swipes change greetings while vertical, short, multi-touch and cancelled gestures do not',()=>fixture(({touch,frame,input}:any)=>{
 touch(frame,'touchstart',240,100);expect(touch(frame,'touchmove',130,106).defaultPrevented).toBe(true);touch(frame,'touchend',100,108);expect(input.value).toBe('2');
 touch(frame,'touchstart',100,100);touch(frame,'touchmove',210,104);touch(frame,'touchend',240,107);expect(input.value).toBe('1');
 touch(frame,'touchstart',240,100);expect(touch(frame,'touchmove',230,160).defaultPrevented).toBe(false);touch(frame,'touchend',100,200);expect(input.value).toBe('1');
 touch(frame,'touchstart',240,100);touch(frame,'touchend',215,100);expect(input.value).toBe('1');
 touch(frame,'touchstart',240,100);touch(frame,'touchstart',240,100,2);touch(frame,'touchend',100,100);expect(input.value).toBe('1');
 touch(frame,'touchstart',240,100);touch(frame,'touchcancel',200,100);touch(frame,'touchend',100,100);expect(input.value).toBe('1');
}));
test('links, code scrolling and text selection do not turn into greeting swipes',()=>fixture(({touch,frame,input}:any)=>{
 for(const target of [frame.querySelector('a'),frame.querySelector('pre')]){touch(target,'touchstart',240,100);expect(touch(target,'touchmove',130,100).defaultPrevented).toBe(false);touch(target,'touchend',100,100);expect(input.value).toBe('1');}
 const range=document.createRange();range.selectNodeContents(frame.querySelector('p'));document.getSelection()!.addRange(range);
 touch(frame,'touchstart',240,100);touch(frame,'touchend',100,100);expect(input.value).toBe('1');
}));

test('swipes keep the popup reading position while explicit navigation reveals the controls',()=>fixture(({touch,frame,input,scroll,panel,previous}:any)=>{
 scroll.getBoundingClientRect=()=>({top:100});
 panel.querySelector('.greeting-controls').getBoundingClientRect=()=>({top:500-scroll.scrollTop});
 scroll.scrollTop=1200;
 touch(frame,'touchstart',240,100);touch(frame,'touchmove',130,100);touch(frame,'touchend',100,100);
 expect(input.value).toBe('2');expect(scroll.scrollTop).toBe(1200);
 touch(frame,'touchstart',100,100);touch(frame,'touchmove',210,100);touch(frame,'touchend',240,100);
 expect(input.value).toBe('1');expect(scroll.scrollTop).toBe(1200);
 touch(frame,'touchstart',240,100);touch(frame,'touchend',100,100);
 previous.click();expect(input.value).toBe('1');expect(scroll.scrollTop).toBe(392);
}));
test('locked and empty entries keep their original slot and single/empty previews remain usable',async()=>{
 await fixture(({input,next,panel}:any)=>{expect(input.value).toBe('1');expect(panel.textContent).toContain('Original · Locked');expect(panel.textContent).not.toContain('Secret');next.click();expect(panel.textContent).toContain('no text');next.click();expect(panel.textContent).toContain('Three');},[{title:'Original',html:'Secret',locked:true},{html:''},entries[2]]);
 await fixture(({input,previous,next}:any)=>{expect(input.readOnly).toBe(true);expect(previous.disabled).toBe(true);expect(next.disabled).toBe(true);},[entries[0]]);
 await fixture(({input,panel}:any)=>{expect(input).toBeNull();expect(panel.textContent).toContain('No greeting text');},[]);
});
test('keyboard navigation stays within the greeting region',()=>fixture(({frame,input,w,panel}:any)=>{
 frame.dispatchEvent(new w.KeyboardEvent('keydown',{key:'End',bubbles:true}));expect(input.value).toBe('3');expect(panel.querySelector('[role=status]').textContent).toContain('Greeting 3 of 3');
 frame.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowLeft'}));expect(input.value).toBe('2');frame.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Home'}));expect(input.value).toBe('1');
 input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'End',bubbles:true}));expect(input.value).toBe('1');
}));
