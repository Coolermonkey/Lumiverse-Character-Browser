import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createPhotoGallery} from '../src/photo-gallery';

test('full-screen touch swipes page once, wrap, and ignore vertical, short, canceled and pinch gestures',async()=>{
  const w=new Window(),d=w.document,trigger=d.createElement('button');d.body.append(trigger);
  const gallery=createPhotoGallery(d as any);
  try{
    gallery.open([{src:'/one',label:'First'},{src:'/two',label:'Second'}],0,trigger as any);
    const dialog=d.querySelector('dialog')!,surface=dialog.querySelector('.info-image-viewport')!,counter=dialog.querySelector('footer span')!;
    const touch=(x:number,y=100,id=1)=>({identifier:id,clientX:x,clientY:y});
    const event=(type:string,touches:any[],changedTouches=touches)=>{const e=new w.Event(type,{bubbles:true,cancelable:true});Object.defineProperties(e,{touches:{value:touches},changedTouches:{value:changedTouches}});surface.dispatchEvent(e);return e;};
    const swipe=(dx:number,dy=0)=>{event('touchstart',[touch(200)]);const move=event('touchmove',[touch(200+dx,100+dy)]);event('touchend',[],[touch(200+dx,100+dy)]);return move;};
    expect(swipe(-100).defaultPrevented).toBe(true);expect(counter.textContent).toBe('Photo 2 of 2');
    swipe(-100);expect(counter.textContent).toBe('Photo 1 of 2');
    swipe(100);expect(counter.textContent).toBe('Photo 2 of 2');
    expect(swipe(10,100).defaultPrevented).toBe(false);swipe(20);expect(counter.textContent).toBe('Photo 2 of 2');
    event('touchstart',[touch(200)]);event('touchcancel',[]);event('touchend',[],[touch(50)]);expect(counter.textContent).toBe('Photo 2 of 2');
    event('touchstart',[touch(200)]);event('touchstart',[touch(200),touch(250,100,2)]);event('touchmove',[touch(50)]);event('touchend',[],[touch(50)]);expect(counter.textContent).toBe('Photo 2 of 2');
    Object.defineProperty(w,'visualViewport',{configurable:true,value:{scale:2}});swipe(-100);expect(counter.textContent).toBe('Photo 2 of 2');
    Object.defineProperty(w,'visualViewport',{configurable:true,value:{scale:1}});
    gallery.close();swipe(-100);expect(dialog.open).toBe(false);
    gallery.open([{src:'/one',label:'Only photo'}],0,trigger as any);swipe(-100);expect(counter.textContent).toBe('Photo 1 of 1');
  }finally{gallery.dispose();await w.happyDOM.close();}
});

test('gallery navigation wraps, traps wheel scrolling, ignores stale loads, and restores focus on close',async()=>{
  const w=new Window(),d=w.document,trigger=d.createElement('button');d.body.append(trigger);d.body.style.overflow='auto';
  const gallery=createPhotoGallery(d as any);
  try{
    gallery.open([{src:'/one',label:'First'},{src:'/two',label:'Second'},{src:'/three',label:'Third'}],1,trigger as any);
    const dialog=d.querySelector('dialog')!,image=dialog.querySelector('img')!,counter=dialog.querySelector('footer span')!;
    expect(dialog.open).toBe(true);expect(dialog.querySelector('.info-photo-tools')).toBeNull();expect(d.body.style.overflow).toBe('hidden');expect(counter.textContent).toBe('Photo 2 of 3');
    const stale=image.onload;
    dialog.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));expect(counter.textContent).toBe('Photo 3 of 3');
    dialog.querySelector<HTMLButtonElement>('[aria-label="Next photo"]')!.click();expect(counter.textContent).toBe('Photo 1 of 3');
    dialog.querySelector<HTMLButtonElement>('[aria-label="Previous photo"]')!.click();expect(counter.textContent).toBe('Photo 3 of 3');
    const wheel=new w.WheelEvent('wheel',{deltaY:120,bubbles:true,cancelable:true});dialog.dispatchEvent(wheel);expect(wheel.defaultPrevented).toBe(true);
    image.dispatchEvent(new w.Event('error'));expect(dialog.querySelector<HTMLButtonElement>('button:last-of-type')).toBeTruthy();
    expect(dialog.textContent).toContain('Couldn’t load this photo.');
    let escaped=false;d.addEventListener('keydown',()=>escaped=true);dialog.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));expect(escaped).toBe(false);expect(dialog.open).toBe(false);expect(d.body.style.overflow).toBe('auto');expect(d.activeElement===trigger).toBe(true);
    stale?.call(image,new w.Event('load') as any);await Promise.resolve();expect(dialog.open).toBe(false);
    gallery.open([{src:'/one',label:'Only'}],0,trigger as any);expect(dialog.querySelector<HTMLButtonElement>('[aria-label="Next photo"]')!.disabled).toBe(true);
  }finally{gallery.dispose();await w.happyDOM.close();}
});
import {createPreviewImageViewer} from '../src/preview-image-viewer';
import {createCardGallery} from '../src/card-gallery';

test('preview collects visible linked and owned shadow photos, deduplicates, and disposes the scoped modal',async()=>{
  const w=new Window(),d=w.document,stage=d.createElement('div'),reader=d.createElement('div');stage.append(reader);d.body.append(stage);
  reader.innerHTML='<img src="/one" alt="First"><a href="https://example.test"><img src="/two" alt="Linked"></a><img src="/one"><div hidden><img src="/hidden"></div><details><summary>Closed</summary><img src="/closed"></details><div class="cp-original-card"></div>';
  const shadow=reader.querySelector('.cp-original-card')!.attachShadow({mode:'open'});shadow.innerHTML='<img src="/three" alt="Shadow"><div inert><img src="/inert"></div>';
  const viewer=createPreviewImageViewer(stage as any,reader as any);viewer.bind(reader as any);
  try{
    const linked=reader.querySelector('a img')!;linked.click();
    const dialog=stage.querySelector('dialog')!,image=dialog.querySelector('img')!;
    expect(dialog.parentElement===stage).toBe(true);expect(dialog.querySelector('footer span')!.textContent).toBe('Photo 2 of 3');expect(image.getAttribute('src')).toBe('/two');
    dialog.querySelector<HTMLButtonElement>('[aria-label="Next photo"]')!.click();expect(image.getAttribute('src')).toBe('/three');
    expect(reader.style.visibility).toBe('');viewer.close();expect(d.activeElement===linked).toBe(true);
    shadow.querySelector('img')!.click();expect(dialog.querySelector('footer span')!.textContent).toBe('Photo 3 of 3');
    viewer.dispose();expect(d.querySelector('dialog')).toBeNull();expect(d.body.style.overflow).toBe('');
    linked.click();expect(d.querySelector('dialog')).toBeNull();
  }finally{viewer.dispose();await w.happyDOM.close();}
});

test('Gallery tab delegates the selected photo and leaves its grid in place',async()=>{
  const w=new Window(),d=w.document,panel=d.createElement('div');d.body.append(panel);let selected:any;
  Object.defineProperty(w.HTMLImageElement.prototype,'decode',{value:()=>Promise.resolve(),configurable:true});
  const gallery=createCardGallery(panel as any,panel as any,'saucepan',[{url:'https://example.test/one',label:'One'},{url:'https://example.test/two',label:'Two'}],undefined,undefined,(items,index,trigger)=>{selected={items,index,trigger};});
  try{
    await gallery.open();const tiles=panel.querySelectorAll<HTMLButtonElement>('.card-gallery button');tiles[1].click();
    expect(selected.index).toBe(1);expect(selected.items).toHaveLength(2);expect(selected.trigger===tiles[1]).toBe(true);
    expect(panel.querySelector<HTMLElement>('.gallery-detail')!.hidden).toBe(true);expect(panel.querySelector<HTMLElement>('.card-gallery')!.hidden).toBe(false);
  }finally{gallery.dispose();await w.happyDOM.close();}
});

test('wheel zoom works with controls removed and resets between photos',async()=>{
  const w=new Window(),d=w.document,trigger=d.createElement('button');d.body.append(trigger);
  Object.defineProperty(w,'matchMedia',{value:()=>({matches:true,addEventListener(){},removeEventListener(){}})});
  const gallery=createPhotoGallery(d as any);
  try{
    gallery.open([{src:'/one',label:'One'},{src:'/two',label:'Two'}],0,trigger as any);
    const dialog=d.querySelector('dialog')!,viewport=dialog.querySelector<HTMLElement>('.info-image-viewport')!,image=dialog.querySelector('img')!;
    Object.defineProperties(viewport,{clientWidth:{value:500},clientHeight:{value:400}});
    (viewport as any).getBoundingClientRect=()=>({left:0,top:0,width:500,height:400});
    Object.defineProperties(image,{naturalWidth:{value:2000},naturalHeight:{value:3000},decode:{value:()=>Promise.resolve()}});
    image.dispatchEvent(new w.Event('load'));await Promise.resolve();
    expect(image.style.transform).toContain('scale(1)');
    const wheel=new w.WheelEvent('wheel',{deltaY:-160,bubbles:true,cancelable:true});viewport.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(true);expect(image.style.transform).not.toContain('scale(1)');expect(dialog.querySelector('[aria-label="Fit image"]')).toBeNull();
    dialog.querySelector<HTMLButtonElement>('[aria-label="Next photo"]')!.click();image.dispatchEvent(new w.Event('load'));await Promise.resolve();expect(image.style.transform).toContain('scale(1)');
  }finally{gallery.dispose();await w.happyDOM.close();}
});

test('scaled Lumiverse UI keeps wheel anchoring and drag distances in local coordinates',async()=>{
  // Relative fixture image URLs need a valid origin; about:blank emits an
  // immediate error before the test's manual load event. No image fetches run.
  const w=new Window({url:'https://example.test/'}),d=w.document,trigger=d.createElement('button');d.body.append(trigger);
  Object.defineProperty(w,'matchMedia',{value:()=>({matches:true,addEventListener(){},removeEventListener(){}})});
  const gallery=createPhotoGallery(d as any);
  try{
    gallery.open([{src:'/one',label:'One'}],0,trigger as any);
    const dialog=d.querySelector('dialog')!,viewport=dialog.querySelector<HTMLElement>('.info-image-viewport')!,image=dialog.querySelector('img')!;
    Object.defineProperties(viewport,{clientWidth:{value:500},clientHeight:{value:400}});
    (viewport as any).getBoundingClientRect=()=>({left:0,top:0,width:750,height:600});
    Object.defineProperties(image,{naturalWidth:{value:2000},naturalHeight:{value:3000},decode:{value:()=>Promise.resolve()}});
    expect(viewport.getAttribute('aria-busy')).toBe('true');image.dispatchEvent(new w.Event('load'));await Promise.resolve();expect(viewport.getAttribute('aria-busy')).toBe('false');
    const wheel=new w.WheelEvent('wheel',{deltaY:-160,bubbles:true,cancelable:true});
    // Happy DOM WheelEvent omits mouse coordinates from its constructor.
    Object.defineProperties(wheel,{clientX:{value:375},clientY:{value:375}});viewport.dispatchEvent(wheel);
    const match=image.style.transform.match(/translate\(0px,([-\d.]+)px\)/)!;
    expect(Number(match[1])).toBeCloseTo(50*(1-Math.exp(.4)),5);
    viewport.dispatchEvent(new w.PointerEvent('pointerdown',{pointerType:'mouse',pointerId:1,button:0,clientX:375,clientY:375,cancelable:true}));
    viewport.dispatchEvent(new w.PointerEvent('pointermove',{pointerType:'mouse',pointerId:1,clientX:375,clientY:435}));
    const moved=image.style.transform.match(/translate\(0px,([-\d.]+)px\)/)!;
    expect(Number(moved[1])-Number(match[1])).toBeCloseTo(40,5);
    viewport.dispatchEvent(new w.PointerEvent('pointerup',{pointerId:1}));
    expect(dialog.querySelector('[aria-keyshortcuts="ArrowLeft"]')).not.toBeNull();
  }finally{gallery.dispose();await w.happyDOM.close();}
});

