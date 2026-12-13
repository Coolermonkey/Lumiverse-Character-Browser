import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {photoZoom} from '../src/photo-zoom';

async function fixture(desktop:boolean,run:(v:any)=>void){
  const w=new Window(),d=w.document;const media={matches:desktop,addEventListener(){},removeEventListener(){}};
  Object.defineProperty(w,'matchMedia',{value:()=>media});
  const viewport=d.createElement('div'),image=d.createElement('img'),toolbar=d.createElement('div');
  d.body.append(toolbar,viewport);viewport.append(image);
  Object.defineProperties(viewport,{clientWidth:{value:500},clientHeight:{value:400}});
  (viewport as any).getBoundingClientRect=()=>({left:0,top:0,width:500,height:400});
  Object.defineProperties(image,{naturalWidth:{value:2000},naturalHeight:{value:3000}});
  const zoom=photoZoom(viewport as any,image as any,toolbar as any);zoom.ready(true);
  try{run({w,d,viewport,image,toolbar,zoom,media});}finally{zoom.dispose();await w.happyDOM.close();}
}

test('desktop photo starts fitted, wheel zooms within limits, drag pans, and Fit resets',()=>fixture(true,({w,viewport,image,toolbar})=>{
  expect(parseFloat(image.style.height)).toBe(400);expect(parseFloat(image.style.width)).toBeCloseTo(266.667,2);
  const wheel=new w.WheelEvent('wheel',{deltaY:-160,clientX:250,clientY:200,cancelable:true});viewport.dispatchEvent(wheel);
  expect(wheel.defaultPrevented).toBe(true);expect(toolbar.textContent).toContain('149%');
  viewport.dispatchEvent(new w.PointerEvent('pointerdown',{pointerType:'mouse',pointerId:1,button:0,clientX:250,clientY:200,cancelable:true}));
  viewport.dispatchEvent(new w.PointerEvent('pointermove',{pointerType:'mouse',pointerId:1,clientX:250,clientY:240}));
  expect(image.style.transform).toContain('translate(0px,40px)');viewport.dispatchEvent(new w.PointerEvent('pointerup',{pointerId:1}));
  for(let i=0;i<30;i++)viewport.dispatchEvent(new w.WheelEvent('wheel',{deltaY:-160,cancelable:true}));
  expect(toolbar.textContent).toContain('400%');expect(toolbar.querySelector('[aria-label="Zoom in"]').disabled).toBe(true);
  toolbar.querySelector('[aria-label="Fit image"]').click();expect(toolbar.textContent).toContain('100%');expect(image.style.transform).toContain('translate(0px,0px) scale(1)');
  for(let i=0;i<30;i++)viewport.dispatchEvent(new w.WheelEvent('wheel',{deltaY:160,cancelable:true}));
  expect(toolbar.textContent).toContain('25%');
}));

test('mobile and browser-zoom gestures keep their normal behavior; reopening and cleanup reset zoom',async()=>{
  await fixture(false,({w,viewport,toolbar})=>{
    const event=new w.WheelEvent('wheel',{deltaY:-160,cancelable:true});viewport.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);expect(toolbar.querySelector('.info-photo-tools').hidden).toBe(true);
  });
  await fixture(true,({w,viewport,toolbar,zoom})=>{
    const browserZoom=new w.WheelEvent('wheel',{deltaY:-160,cancelable:true});
    // Happy DOM's WheelEvent constructor does not copy modifier fields.
    Object.defineProperty(browserZoom,'ctrlKey',{value:true});viewport.dispatchEvent(browserZoom);
    expect(browserZoom.defaultPrevented).toBe(false);expect(toolbar.textContent).toContain('100%');
    toolbar.querySelector('[aria-label="Zoom in"]').click();expect(toolbar.textContent).toContain('125%');
    zoom.ready(false);zoom.ready(true);expect(toolbar.textContent).toContain('100%');
    viewport.dispatchEvent(new w.KeyboardEvent('keydown',{key:'+',bubbles:true,cancelable:true}));expect(toolbar.textContent).toContain('125%');
    viewport.dispatchEvent(new w.KeyboardEvent('keydown',{key:'0',bubbles:true,cancelable:true}));expect(toolbar.textContent).toContain('100%');
    zoom.dispose();const event=new w.WheelEvent('wheel',{deltaY:-160,cancelable:true});viewport.dispatchEvent(event);expect(event.defaultPrevented).toBe(false);
  });
});
