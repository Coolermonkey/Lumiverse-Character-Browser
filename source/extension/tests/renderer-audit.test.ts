import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {originalCssValue} from '../src/original-card';
import {createPreviewImageViewer} from '../src/preview-image-viewer';
import {createPageInfo} from '../src/page-info';
import {bindOriginalPopups} from '../src/original-popups';
import {responsiveContent} from '../src/responsive-content';

test('serialized CSS shorthands rewrite fallback URLs exactly once',()=>{
  const input='background:var(--a,url(https://images.example.test/a));border-image:var(--b,url(https://images.example.test/b)) 30;mask:var(--c,url(https://images.example.test/c));';
  const seen:string[]=[];
  const result=originalCssValue(input,url=>{seen.push(url);return '/api/v1/images/remote?url='+encodeURIComponent(url);})!;
  expect(seen).toHaveLength(3);expect(result.match(/\/api\/v1\/images\/remote/g)).toHaveLength(3);expect(result).not.toContain('url(https://');
  expect(originalCssValue('color:red;background:var(--a,image-set("https://example.test/x" 1x))',()=>null)).toBeNull();
});

test('srcset-only and picture-source images can enlarge without altering their source choices',async()=>{
  const w=new Window(),d=w.document,stage=d.createElement('div'),reader=d.createElement('div');stage.append(reader);d.body.append(stage);
  reader.innerHTML='<img alt="Responsive" srcset="/proxied-a 1x, /proxied-b 2x"><picture><source srcset="/proxied-c 1x"><img alt="Picture"></picture>';
  const viewer=createPreviewImageViewer(stage as any,reader as any);viewer.bind(reader as any);
  try{
    for(const image of reader.querySelectorAll('img')){
      Object.defineProperty(image,'currentSrc',{value:'/selected-proxied-image'});
      expect(image.getAttribute('role')).toBe('button');image.click();
      expect(stage.querySelector('.cp-photo-gallery img')!.getAttribute('src')).toBe('/selected-proxied-image');
      expect(reader.style.opacity).toBe('');viewer.close();expect(reader.style.opacity).toBe('');
    }
    expect(reader.querySelector('img')!.getAttribute('srcset')).toContain('/proxied-b 2x');
  }finally{viewer.dispose();await w.happyDOM.close();}
});

test('replacement content and preview errors close an enlarged image before restoring the reader',async()=>{
  const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
  const root=document.createElement('div');document.body.append(root);let dismiss=()=>{};
  const view=createPageInfo({ui:{showModal:()=>({root,onDismiss:(fn:()=>void)=>dismiss=fn,dismiss:()=>dismiss()})}} as any,{name:'Audit',url:'https://janitorai.com/characters/a'},'janitor',{extract:async()=>{},retry:async()=>{},closed:()=>{}});
  try{
    view.show({descriptionHtml:'<div style="padding:1px"><p style="color:white">Text</p><img style="width:200px" src="https://images.example.test/a" alt="Art"></div>'});
    await Promise.resolve();await Promise.resolve();
    root.querySelector('.cp-original-card')!.shadowRoot!.querySelector<HTMLElement>('img')!.click();
    expect(root.querySelector<HTMLDialogElement>('.cp-photo-gallery')!.open).toBe(true);
    view.show({descriptionHtml:'<p>Replacement text</p><img src="https://images.example.test/a" alt="Art">'});
    expect(root.querySelector<HTMLDialogElement>('.cp-photo-gallery')!.open).toBe(false);
    root.querySelector<HTMLElement>('.page-content img')!.click();view.error('Retryable error');
    expect(root.querySelector<HTMLDialogElement>('.cp-photo-gallery')!.open).toBe(false);
    expect(root.querySelector<HTMLElement>('.info-scroll')!.inert).toBe(false);
    root.querySelector<HTMLElement>('.page-content img')!.click();
    Array.from(root.querySelectorAll('button')).find(b=>b.textContent==='Retry')!.click();
    expect(root.querySelector<HTMLDialogElement>('.cp-photo-gallery')!.open).toBe(false);
    expect(root.querySelector<HTMLElement>('.info-scroll')!.inert).toBe(true);
  }finally{dismiss();globalThis.document=previous;await w.happyDOM.close();}
});

test('popup resize observation is owned by the field and disconnected on redraw and dismissal',async()=>{
  const w=new Window(),d=w.document;let observed=0,disconnected=0;
  Object.defineProperty(w,'ResizeObserver',{value:class{observe(){observed++;}disconnect(){disconnected++;}}});
  const reader=d.createElement('div');reader.className='info-scroll';const field=d.createElement('div');reader.append(field);d.body.append(reader);
  const responsive=responsiveContent();
  const draw=()=>{
    field.replaceChildren();const host=d.createElement('div');field.append(host);const shadow=host.attachShadow({mode:'open'});
    shadow.innerHTML='<div class="_root_l8p4e_1"><div><details><summary>Room</summary></details><span><span class="_popup_l8p4e_7">Panel</span></span></div></div>';
    bindOriginalPopups(shadow as any,cleanup=>responsive.track(field as any,cleanup));return new Map();
  };
  try{responsive.render(field as any,draw);expect(observed).toBe(2);responsive.render(field as any,draw);expect(disconnected).toBe(1);responsive.clear();expect(disconnected).toBe(2);responsive.clear();expect(disconnected).toBe(2);}
  finally{responsive.clear();await w.happyDOM.close();}
});
